"use strict";

// Defensive regression only. The fixtures are all-zero placeholders, never
// real IDs, and assertions check only the privacy outcome and UI clearing.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const test = require("node:test");
const vm = require("node:vm");
const { JSDOM } = createRequire(path.join(__dirname, "../package.json"))("jsdom");

const fileText = filename => fs.readFileSync(path.join(__dirname, filename), "utf8");
function classic(filename) {
  const source = fileText(filename);
  const cjs = { exports: {} };
  vm.compileFunction(source, ["module"], { filename })(cjs);
  return { source, api: cjs.exports };
}
const intake = classic("intake.js");
const operations = classic("operations.js");
const { api: local } = classic("../locale-readiness/local-numbers.js");
const { api: packs } = classic("../locale-readiness/packs.js");
const base = Object.freeze({
  idea: "Fictional paper hinge repairs",
  question: "How should I organize my workflow?",
  buyer: "People repairing a mock prop",
  locality: "Fictional south market",
});
const workflow = Object.freeze({
  fictional: true, idea: base.idea, question: base.question, buyer: base.buyer,
  sellingLocality: "Fictional south market", operatingLocality: "Fictional folding room",
});
const zeroFor = locale => String.fromCodePoint(local.localeDigits[locale].zero);
const zeros = (locale, separator = " ") => Array(3).fill(zeroFor(locale).repeat(4)).join(separator);
const markerFor = (locale, sep) => "Fictional ID: " + zeros(locale, sep);
const clearFacts = (result, field) => {
  assert.equal(result.status, "clarify", field);
  assert.equal(result.intent, "privacy", field);
  assert.equal(result.nextStep, "remove_personal_information", field);
  assert.equal(result.facts[field], null, field);
  assert.deepEqual(result.matchedIntents, [], field);
};
const clearPlan = result => {
  assert.equal(result.status, "clarify");
  assert.equal(result.reason, "personal_detail_not_used");
  assert.equal(result.facts, null);
  assert.equal(result.question, null);
  assert.equal(result.exception, null);
  assert.deepEqual(result.proposals, []);
};

test("both self-contained inspection maps agree exactly with every non-ASCII planned digit", () => {
  assert.deepEqual(local.localeCodes, packs.plannedLocales);
  for (const { source } of [intake, operations]) {
    const found = [...source.matchAll(/  const inspectionDigits = (\/\[[^\]\n]+\]\/gu;\r?\n  const inspectPrivacy = [\s\S]*?)\r?\n  (?:\/\/ Limited|const privateText)/gu)];
    assert.equal(found.length, 1);
    const inspect = vm.runInNewContext("(() => { const inspectionDigits = " + found[0][1] +
      "\nreturn inspectPrivacy; })()");
    for (const locale of packs.plannedLocales) {
      const start = local.localeDigits[locale].zero;
      const digits = Array.from({ length: 10 }, (_, i) => String.fromCodePoint(start + i)).join("");
      assert.equal(inspect(digits), "0123456789", locale);
    }
    assert.equal(inspect(" -.( )/@abc"), " -.( )/@abc"); // inspection never removes separators or prose
  }
});

test("ASCII and all planned scripts take the existing intake privacy route with every legacy ID separator", () => {
  for (const locale of packs.plannedLocales) {
    for (const separator of [" ", "-", ""]) {
      const synthetic = markerFor(locale, separator);
      for (const field of ["idea", "question", "buyer", "locality"]) {
        const question = "What are the current wholesale prices?";
        const input = { ...base, question, [field]: synthetic };
        const output = intake.api.intake(input);
        clearFacts(output, field);
        assert.equal(JSON.stringify(output).includes(zeros(locale, separator)), false);
        assert.equal(input[field], synthetic); // a pure guard never mutates the caller
      }
    }
  }
  // The blocked question would otherwise have been a ready, operational cue.
  const blocked = intake.api.intake({ ...base, question: base.question + " " + markerFor("te") });
  clearFacts(blocked, "question");
  assert.equal(blocked.facts.idea, base.idea);
});

test("the separate operations guard covers context, stage edits and exception details across planned scripts", () => {
  const previous = operations.api.plan(workflow);
  assert.equal(previous.status, "draft");
  for (const locale of packs.plannedLocales) {
    for (const sep of [" ", "-", ""]) {
      const synthetic = markerFor(locale, sep);
      for (const field of ["idea", "question", "buyer", "sellingLocality", "operatingLocality"]) {
        clearPlan(operations.api.plan({ ...workflow, [field]: synthetic, previous }));
      }
      for (const field of ["label", "notes"]) {
        clearPlan(operations.api.plan({ ...workflow, previous,
          stages: [{ id: "finish", label: "Finish a fictional order", notes: "Try a pretend handover", [field]: synthetic }] }));
      }
      clearPlan(operations.api.plan({ ...workflow, previous, exception: { kind: "delivery", detail: synthetic } }));
    }
  }
  // The existing explicit stop action still takes precedence and returns no context.
  const stopped = operations.api.plan({ ...workflow, previous, stop: true, idea: markerFor("hi") });
  assert.equal(stopped.status, "stopped");
  assert.equal(stopped.reason, "cleared");
  assert.equal(stopped.facts, null);
  assert.deepEqual(stopped.proposals, []);
});

test("ordinary localized quantities, clock times, and short amounts keep exact authored text", () => {
  for (const locale of packs.plannedLocales) {
    const zero = local.localeDigits[locale].zero;
    const spell = text => text.replace(/[0-9]/gu, value => String.fromCodePoint(zero + Number(value)));
    const ordinary = spell("  Workflow for 12 boxes at 17:00; sample cost ₹1,250.50; quantity 0.\n");
    const output = intake.api.intake({ ...base, question: ordinary });
    assert.equal(output.status, "ready", locale);
    assert.equal(output.intent, "operating_plan", locale);
    assert.equal(output.facts.question, ordinary, locale);
    const rehearsal = operations.api.plan({ ...workflow, question: ordinary, exception: { kind: "delivery", detail: ordinary } });
    assert.equal(rehearsal.status, "draft", locale);
    assert.equal(rehearsal.question, ordinary, locale);
    assert.equal(rehearsal.exception.detail, ordinary, locale);
  }
});

function entry() {
  const dom = new JSDOM(fileText("index.html"), { runScripts: "outside-only", url: "file:///offline-guard/index.html" });
  const w = dom.window;
  const touches = [];
  const d = w.document;
  // No resource loader. A probe records unexpected attempts, without forwarding them.
  for (const key of ["localStorage", "sessionStorage", "indexedDB", "caches", "SpeechRecognition"]) {
    Object.defineProperty(w, key, { configurable: true, get() {
      touches.push(key);
      throw new Error("Unexpected API");
    } });
  }
  w.fetch = () => { touches.push("fetch"); throw new Error("Unexpected API"); };
  w.XMLHttpRequest.prototype.open = () => { touches.push("xhr"); throw new Error("Unexpected API"); };
  const approved = new Set(["typed-clear-intent.js", "vernacular-clues.js", "intake.js", "operations.js", "operations-view.js", "next-step.js",
    "evidence-checklist.js", "evidence-view.js", "evidence-record.js", "evidence-record-view.js",
    "first-order-close.js", "first-order-close-view.js", "app.js"]);
  const scripts = [...d.querySelectorAll("script[defer][src]")].map(el => el.getAttribute("src"));
  assert.equal(scripts.at(-1), "app.js");
  assert.equal(new Set(scripts).size, scripts.length);
  for (const file of scripts) {
    assert.ok(approved.has(file), "Unexpected local review script");
    w.eval(fileText(file));
  }
  const q = selector => d.querySelector(selector);
  const visible = selector => Boolean(q(selector) && !q(selector).closest("[hidden]"));
  const set = (selector, value) => {
    q(selector).value = value;
    q(selector).dispatchEvent(new w.Event("input", { bubbles: true }));
  };
  const submit = (id, button) => assert.equal(q(id).dispatchEvent(new w.SubmitEvent("submit",
    { bubbles: true, cancelable: true, submitter: button ? q(button) : undefined })), false);
  const hiddenCompanions = () => {
    for (const selector of ["#open-operations", "#open-evidence-checklist", "#open-first-order-close",
      "#first-order-close-panel", "#quote-practice", "#cost-practice", "#first-customer-practice"]) {
      assert.equal(visible(selector), false, selector);
    }
  };
  function start(question = base.question) {
    for (const [selector, text] of Object.entries({
      "#business": base.idea, "#initial-question": question, "#buyer": base.buyer,
      "#selling-locality": workflow.sellingLocality, "#operating-locality": workflow.operatingLocality,
    })) set(selector, text);
    submit("#intake-form", "#ask-business");
    assert.equal(q("#response").dataset.intent, "operating_plan");
    q("#open-operations").click();
    assert.equal(visible("#open-first-order-close"), true);
    q("#open-first-order-close").click();
    assert.equal(visible("#first-order-close-panel"), true);
  }
  const noMarker = (placeholder) => {
    assert.equal(d.body.textContent.includes(placeholder), false);
    assert.equal([...d.querySelectorAll("input,textarea")].some(node => node.value.includes(placeholder)), false);
  };
  return { dom, d, q, visible, set, submit, start, hiddenCompanions, noMarker, touches };
}

test("offline DOM: private initial question or explicit place is removed from input and readback", () => {
  for (const [field, locale] of [["#initial-question", "te"], ["#operating-locality", "hi"], ["#selling-locality", "bn"]]) {
    const x = entry();
    try {
      x.set("#business", base.idea);
      x.set("#buyer", base.buyer);
      x.set("#initial-question", "What are the current wholesale prices?");
      const placeholder = zeros(locale);
      x.set(field, markerFor(locale));
      x.submit("#intake-form", "#ask-business");
      assert.equal(x.q("#response").dataset.state, "clarify");
      assert.equal(x.q("#response").dataset.intent, "privacy");
      assert.equal(x.q(field).value, "");
      assert.equal(x.q("#business-readback").textContent, base.idea);
      x.noMarker(placeholder);
      x.hiddenCompanions();
      assert.deepEqual(x.touches, []);
    } finally { x.dom.window.close(); }
  }
});

test("offline DOM: rejecting a private follow-up keeps only the safe initial field and retires old results", () => {
  const x = entry();
  try {
    const authored = "  How should I organize my workflow for ౩ boxes at ౧౭:౩౦?  ";
    x.start(authored);
    assert.equal(x.q("#question-readback").textContent, authored);
    const placeholder = zeros("te");
    x.set("#followup", "What are the current wholesale prices? " + markerFor("te"));
    assert.equal(x.visible("#first-order-close-panel"), false, "typing must retire a pending practice");
    x.submit("#followup-form", "#ask-followup");
    assert.equal(x.q("#response").dataset.intent, "privacy");
    assert.equal(x.q("#followup").value, "");
    assert.equal(x.q("#initial-question").value, authored);
    assert.equal(x.q("#question-readback").textContent, "");
    assert.equal(x.q("#question-readback").hidden, true);
    assert.equal(x.q('[data-operations-view="active"]'), null);
    x.hiddenCompanions();
    x.noMarker(placeholder);
    x.q("#reset").click();
    assert.equal(x.q("#response").hidden, true);
    assert.equal(x.q("#initial-question").value, "");
    assert.deepEqual(x.touches, []);
  } finally { x.dom.window.close(); }
});

test("offline DOM: do not preserve a current initial field that fails its independent privacy check", () => {
  const x = entry();
  try {
    x.start();
    // Simulate a field value already present at submit, independently of the
    // remembered question. The two placeholders contain no real information.
    x.q("#initial-question").value = markerFor("hi", "-");
    x.set("#followup", markerFor("te"));
    x.submit("#followup-form", "#ask-followup");
    assert.equal(x.q("#response").dataset.intent, "privacy");
    assert.equal(x.q("#initial-question").value, "");
    assert.equal(x.q("#followup").value, "");
    assert.equal(x.q("#question-readback").textContent, "");
    x.noMarker(zeros("hi", "-"));
    x.noMarker(zeros("te"));
    x.hiddenCompanions();
    assert.deepEqual(x.touches, []);
  } finally { x.dom.window.close(); }
});

test("offline DOM: a rejected Finish edit never enters the operating draft or reopens a first-order sample", () => {
  const x = entry();
  try {
    x.start();
    const safeNote = "Fictional enclosure stays on the paper mockup.";
    const note = '[data-op-note="finish"]';
    const stage = '[data-op-form="stage-finish"]';
    x.set(note, safeNote);
    x.submit(stage);
    assert.equal(x.q(note).value, safeNote);
    x.q("#open-first-order-close").click();
    assert.equal(x.visible("#first-order-close-panel"), true);
    const placeholder = zeros("hi", "-");
    x.set(note, markerFor("hi", "-"));
    assert.equal(x.visible("#first-order-close-panel"), false);
    x.submit(stage);
    assert.equal(x.q(note).value, safeNote);
    assert.equal(x.visible("#open-first-order-close"), false);
    assert.equal(x.visible("#open-evidence-checklist"), false);
    assert.equal(x.d.activeElement.dataset.opFocus, "error");
    x.noMarker(placeholder);
    assert.deepEqual(x.touches, []);
  } finally { x.dom.window.close(); }
});
