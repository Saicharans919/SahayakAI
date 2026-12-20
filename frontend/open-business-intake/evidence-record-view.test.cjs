"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");
const core = fs.readFileSync(path.join(__dirname, "evidence-record.js"), "utf8");
const source = fs.readFileSync(path.join(__dirname, "evidence-record-view.js"), "utf8");

function boot(t, { loadCore = true, options = { fictional: true, language: "en" } } = {}) {
  const dom = new JSDOM('<main id="host"></main><button id="outside">Outside</button>', {
    runScripts: "outside-only", url: "file:///written-quote-practice.html",
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  const forbidden = name => () => { assert.fail("unexpected live operation: " + name); };
  for (const name of ["fetch", "XMLHttpRequest", "localStorage", "sessionStorage", "indexedDB", "Audio", "WebSocket"]) {
    Object.defineProperty(window, name, { configurable: true, get: forbidden(name) });
  }
  Object.defineProperty(window.navigator, "sendBeacon", { get: forbidden("sendBeacon") });
  Object.defineProperty(window.navigator, "mediaDevices", { get: forbidden("mediaDevices") });
  const calls = [];
  if (loadCore) {
    window.eval(core);
    const real = window.OpenBusinessEvidenceRecord;
    window.OpenBusinessEvidenceRecord = Object.freeze({
      fixtureIds: real.fixtureIds,
      review(scope) {
        calls.push(JSON.parse(JSON.stringify(scope)));
        return real.review(scope);
      },
    });
  }
  window.eval(source);
  const doc = window.document;
  const host = doc.getElementById("host");
  const mount = (settings = options, node = host) => window.OpenBusinessEvidenceRecordView.mount(node, settings);
  const api = mount();
  const q = pattern => host.querySelector(pattern);
  const result = () => q("article[data-written-quote-result]:not([hidden])");
  const field = key => q('[data-written-quote-field="' + key + '"]');
  const button = key => q('[data-written-quote-action="' + key + '"]');
  const select = (key, value, event = "change") => {
    const ctrl = field(key);
    ctrl.value = value;
    ctrl.dispatchEvent(new window.Event(event, { bubbles: true }));
  };
  const submit = (id = "written_sample_a") => { select("fixtureId", id); button("review").click(); };
  const finding = key => q('[data-written-quote-next="' + key + '"]');
  const fee = key => q('[data-written-quote-fee="' + key + '"]');
  return { doc, window, api, host, mount, q, result, field, button, select, submit, finding, fee, calls };
}

test("an explicit fictional mount and local core are required; no default review", t => {
  const { host, mount, result, field, button, calls } = boot(t, { options: { language: "en" } });
  assert.equal(host.hidden, true);
  assert.equal(host.children.length, 0);
  mount({ fictional: 1, language: "en" });
  assert.equal(host.hidden, true);
  mount({ fictional: true, language: "en" });
  assert.equal(host.hidden, false);
  assert.equal(field("fixtureId").value, "");
  assert.equal(button("review").disabled, true);
  button("review").click();
  assert.equal(result(), null);
  assert.equal(calls.length, 0);
  assert.match(host.textContent, /Fictional samples only/);
});

test("a missing dependency fails closed with no mounted UI", t => {
  const { api, host, calls } = boot(t, { loadCore: false });
  api.setLanguage("hi");
  api.clear();
  assert.equal(host.hidden, true);
  assert.equal(host.children.length, 0);
  assert.equal(calls.length, 0);
});

test("selecting a sample only prepares the form; the button gives one strict core request", t => {
  const { select, calls, button, result } = boot(t);
  select("fixtureId", "written_sample_a");
  assert.equal(result(), null);
  assert.equal(calls.length, 0);
  button("review").click();
  assert.ok(result());
  assert.deepEqual(calls, [{
    fictional: true, selected: true, fixtureId: "written_sample_a",
    scope: { revision: 1, itemRef: "sample_item_a", specRef: "sample_spec_a", unit: "pack", quantity: 3,
      destinationRole: "delivery", destinationId: "sample_delivery", asOf: "2026-01-15" },
  }]);
});

test("a full sample stays unverified and explicit written zero is never treated as missing", t => {
  const { doc, q, result, fee, submit } = boot(t);
  submit();
  assert.equal(result()?.dataset.writtenQuoteResult, "not_verified");
  assert.equal(doc.activeElement, q("[data-written-quote-focus=result]"));
  assert.match(result().textContent, /Nothing verified/);
  assert.match(result().textContent, /three packs/);
  assert.match(result().textContent, /10 to 31 January/);
  assert.equal(q("[data-written-quote-next]"), null);
  assert.match(result().textContent, /No missing detail in this sample/);
  assert.equal(fee("tax").dataset.feeState, "included");
  assert.match(fee("tax").textContent, /not free/);
  assert.equal(fee("transport").dataset.feeState, "quoted_zero");
  assert.match(fee("transport").textContent, /Explicitly written as zero/);
});

test("the alternate sample shows a single unanswered delivery-fee question, not zero", t => {
  const { submit, result, q, fee, finding } = boot(t);
  submit("written_sample_b");
  assert.equal(result()?.dataset.writtenQuoteResult, "not_verified");
  assert.equal(fee("tax").dataset.feeState, "quoted_nonzero");
  assert.equal(fee("transport").dataset.feeState, "unknown");
  assert.match(fee("transport").textContent, /Not stated.*Don’t treat this as zero/);
  assert.ok(finding("delivery-fee"));
  assert.equal(q("article").querySelectorAll("[data-written-quote-next]").length, 1);
  assert.doesNotMatch(result().textContent, /Explicitly written as zero|No missing detail/);
});

for (const role of ["selling", "operating", ""]) {
  test("delivery is not inferred for role " + (role || "unknown"), t => {
    const { select, submit, result, q, finding } = boot(t);
    select("destinationRole", role);
    submit("written_sample_b");
    assert.equal(result()?.dataset.writtenQuoteResult, "not_verified");
    assert.equal(q("[data-written-quote-role]").dataset.writtenQuoteRole, role ? "mismatch" : "unknown");
    assert.equal(q("[data-written-quote-role]").dataset.writtenQuoteArea, "not_checked");
    assert.match(q("[data-written-quote-role]").textContent, /delivery area was not checked/);
    assert.ok(finding("role"));
    assert.equal(finding("delivery-fee"), null);
    assert.equal(finding("area"), null);
  });
}

test("exact delivery area and practice date are independent and only one next check is shown", t => {
  const { select, submit, button, result, finding } = boot(t);
  select("destinationId", "sample_operating");
  select("asOf", "2026-02-01");
  submit("written_sample_b");
  assert.ok(finding("area"));
  assert.equal(finding("date"), null);
  select("destinationId", "sample_delivery");
  assert.equal(result(), null);
  button("review").click();
  assert.ok(finding("date"));
  assert.equal(finding("delivery-fee"), null);
});

test("change and undo discard results immediately without moving the editor focus", t => {
  const { doc, host, select, submit, field, q, result, button, calls } = boot(t);
  submit();
  field("destinationRole").focus();
  select("destinationRole", "selling", "input");
  assert.equal(doc.activeElement, field("destinationRole"));
  assert.equal(result(), null);
  assert.equal(q("[data-written-quote-fee]"), null);
  assert.doesNotMatch(host.textContent, /valid 10|Explicitly written as zero/i);
  assert.match(q("[role=status]").textContent, /Selection changed/);
  select("destinationRole", "delivery");
  assert.equal(result(), null);
  assert.equal(calls.length, 1);
  button("review").click();
  assert.ok(result());
  assert.ok(calls[1].scope.revision > calls[0].scope.revision);
});

test("sample change retires the previous card and does not start a fresh review", t => {
  const { select, submit, result, calls, button } = boot(t);
  submit();
  select("fixtureId", "written_sample_b");
  assert.equal(result(), null);
  assert.equal(calls.length, 1);
  button("review").click();
  assert.equal(calls[1].fixtureId, "written_sample_b");
});

test("Back drops the card and Clear resets the selections, with accessible focus", t => {
  const { api, doc, q, submit, result, select, field, button, calls } = boot(t);
  submit();
  const detachedBack = button("back");
  detachedBack.click();
  assert.equal(result(), null);
  assert.equal(doc.activeElement, field("fixtureId"));
  assert.match(q("[role=status]").textContent, /Nothing was verified/);
  select("destinationRole", "operating");
  submit("written_sample_b");
  detachedBack.click();
  assert.ok(result(), "a stale detached control cannot clear a new result");
  button("clear").click();
  assert.equal(result(), null);
  assert.equal(doc.activeElement, field("fixtureId"));
  assert.equal(field("fixtureId").value, "");
  assert.equal(field("destinationRole").value, "delivery");
  assert.equal(button("review").disabled, true);
  assert.match(q("[role=status]").textContent, /Practice cleared/);
  assert.equal(calls.length, 2);
  api.clear();
  assert.equal(result(), null);
});

test("remount destroys the old view and destroyed APIs cannot revive it", t => {
  const { api, host, mount, result, submit } = boot(t);
  submit();
  const newer = mount({ fictional: true, language: "hi-IN" });
  assert.equal(result(), null);
  api.clear();
  api.destroy();
  api.setLanguage("en");
  assert.equal(host.querySelector("section").lang, "hi");
  newer.destroy();
  newer.setLanguage("en");
  assert.equal(host.hidden, true);
  assert.equal(host.children.length, 0);
});

test("language switching preserves only the local choices, result, disclosure, and useful focus", t => {
  const { api, doc, host, q, submit, select, field, fee, calls } = boot(t);
  q("details").open = true;
  select("asOf", "2026-02-01");
  field("asOf").focus();
  api.setLanguage("te-IN");
  assert.equal(host.querySelector("section").lang, "te");
  assert.match(host.textContent, /\p{Script=Telugu}/u);
  assert.equal(q("details").open, true);
  assert.equal(field("asOf").value, "2026-02-01");
  assert.equal(doc.activeElement, field("asOf"));
  submit("written_sample_b");
  api.setLanguage("hi-IN");
  assert.equal(host.querySelector("section").lang, "hi");
  assert.match(fee("transport").textContent, /\p{Script=Devanagari}/u);
  assert.equal(fee("transport").dataset.feeState, "unknown");
  assert.equal(doc.activeElement, q("[data-written-quote-focus=result]"));
  assert.equal(calls.length, 1, "translation is not a fresh check");
  doc.getElementById("outside").focus();
  api.setLanguage("en");
  assert.equal(doc.activeElement.id, "outside");
});

test("unexpected input and founder data do not enter DOM or cross the core boundary", t => {
  const options = { fictional: true, language: '"><img src="https://invalid.example">' };
  Object.defineProperty(options, "founderDraft", { get() { assert.fail("founder draft read"); } });
  const { doc, host, field, select, button, result, calls } = boot(t, { options });
  assert.equal(host.querySelector("section").lang, "te");
  const bad = doc.createElement("option");
  bad.value = '<a href="https://invalid.example">arbitrary</a>';
  field("destinationId").append(bad);
  select("destinationId", bad.value);
  select("fixtureId", "written_sample_b");
  button("review").click();
  assert.ok(result());
  assert.equal(calls[0].scope.destinationId, null);
  assert.doesNotMatch(JSON.stringify(calls), /invalid\.example|arbitrary|founderDraft/);
  assert.doesNotMatch(host.textContent, /invalid\.example|arbitrary|founderDraft/);
  assert.equal(host.querySelector("input, textarea, a, img, iframe, audio, video"), null);
  assert.doesNotMatch(result().textContent, /₹|paise|estimate|total|cash|eligibility/i);
});

test("fixture item, specification, unit, and quantity are exact and blank stays unknown", t => {
  const { submit, result, select, finding, q, button } = boot(t);
  const cases = [
    ["itemRef","sample_item_b","item"], ["specRef","sample_spec_b","specification"],
    ["unit","kg","unit"], ["unit","item","unit"], ["quantity","4","quantity"],
  ];
  for (const [key, value, marker] of cases) {
    for (const [choice, expected] of [[value,"mismatch"],["","unknown"]]) {
      button("clear").click();
      select(key, choice);
      submit();
      assert.equal(result()?.dataset.writtenQuoteCompleteness, "incomplete");
      assert.equal(q('[data-written-quote-check="' + marker + '"]').dataset.checkState, expected);
      assert.ok(finding(marker));
      if (marker === "unit") assert.match(finding(marker).textContent, /not been converted/);
    }
  }
});

test("the written date endpoints are inclusive and distinct from current real evidence", t => {
  const { submit, result, select, q, finding, button } = boot(t);
  for (const [date, state] of [
    ["2026-01-10","current_in_rehearsal"], ["2026-01-31","current_in_rehearsal"],
    ["2026-01-09","not_yet_valid"], ["2026-02-01","expired"], ["","unknown"],
  ]) {
    button("clear").click();
    select("asOf", date);
    submit();
    assert.equal(q("[data-written-quote-dates]").dataset.writtenQuoteDates, state);
    assert.equal(result()?.dataset.writtenQuoteResult, "not_verified");
    assert.equal(Boolean(finding("date")), state !== "current_in_rehearsal");
    assert.match(result().textContent, /Dispatch from example area C, delivery to example area A/);
    assert.ok(q("[data-written-quote-requested]"));
  }
});
