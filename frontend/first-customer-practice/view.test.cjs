"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { JSDOM, ResourceLoader } = require("jsdom");
function loadCommonJS(file) {
  const sandbox = vm.createContext({ module: { exports: {} } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, file), "utf8"), sandbox, { filename: file });
  return sandbox.module.exports;
}

const api = loadCommonJS("view.js");
const { plan } = loadCommonJS("test-plan.js");

function input(extra = {}) {
  return {
    fictional: true, idea: "Bicycle puncture repair",
    question: "Would a tyre repair after work help?", sellingLocality: "Fictional public square",
    buyer: "People with a flat tyre", buyerNeed: "After a shift", usualWay: "Repair it themselves",
    offerUnit: "One puncture repair", channel: "Fictional local handover",
    capacity: "Both time slots for the sample",
    variable: "time", options: { a: { time: "17:00" }, b: { time: "18:30" } },
    fit: { a: { buyer: "mismatch", capacity: "fits" }, b: { buyer: "fits", capacity: "fits" } },
    repairable: true,
    ...extra,
  };
}

class DenyResources extends ResourceLoader {
  fetch(url) { throw new Error("Unexpected request: " + url); }
}

function setup(options = {}, source = api) {
  const dom = new JSDOM("<!doctype html><html><body><main></main></body></html>", {
    url: "https://example.test/",
    runScripts: "outside-only",
    resources: new DenyResources(),
  });
  const { window } = dom;
  const fail = (label) => () => { throw new Error("Unexpected " + label); };
  Object.defineProperty(window, "fetch", { configurable: true, value: fail("fetch") });
  Object.defineProperty(window, "indexedDB", { configurable: true, get: fail("IndexedDB access") });
  Object.defineProperty(window, "navigator", { configurable: true, get: fail("navigator access") });
  for (const key of ["localStorage", "sessionStorage"]) {
    Object.defineProperty(window, key, { configurable: true, get: fail(key + " access") });
  }
  Object.defineProperty(window, "XMLHttpRequest", { configurable: true, value: fail("XHR") });
  const host = window.document.querySelector("main");
  const mounted = source.mount(host, { input: input(), planner: plan, ...options });
  const element = (key) => host.querySelector('[data-practice-action="' + key + '"]');
  const click = (key) => {
    const button = element(key);
    assert.ok(button, "Missing button " + key);
    button.click();
  };
  return { dom, host, mounted, element, click };
}

test("standalone custom idea uses one-variable fiction, never buyer records", () => {
  const { dom, host, mounted, element, click } = setup({ lang: "te-IN" });
  try {
    assert.equal(host.firstElementChild.lang, "te");
    assert.match(host.textContent, /17:00/);
    assert.match(host.textContent, /18:30/);
    assert.doesNotMatch(host.textContent, /Bicycle|public square|tyre|shift/iu);
    assert.equal(host.querySelectorAll("input,textarea,a,img,iframe,[aria-pressed]").length, 0);
    assert.equal(element("a").style.minHeight, "48px");
    assert.equal(mounted.snapshot().decision, "unknown");
    click("a");
    assert.equal(mounted.snapshot().decision, "revise");
    assert.equal(dom.window.document.activeElement.tagName, "H3");
    click("compare_again");
    click("b");
    assert.equal(mounted.snapshot().decision, "revise");
    assert.equal(mounted.snapshot().reason, "safe_exception_answer_missing");
    assert.ok(!element("roleplay"));
    click("missed_handover");
    assert.ok(!element("missed_handover"));
    click("roleplay");
    assert.equal(mounted.snapshot().decision, "practise");
    assert.match(host.textContent, /అమ్మకం జరగలేదు/u);
    assert.doesNotMatch(host.textContent, /proof of demand|Option B|Buy now/i);
  } finally { mounted.destroy(); dom.window.close(); }
});

test("neutral alternatives are real exits; no sample upsell from preferred usual way", () => {
  const { dom, host, mounted, element, click } = setup({ lang: "hi" });
  try {
    assert.equal(host.firstElementChild.lang, "hi");
    assert.match(element("usual").textContent, /हमेशा वाला तरीका/u);
    click("usual");
    assert.equal(mounted.snapshot().decision, "pause");
    assert.equal(mounted.snapshot().reason, "keep_usual_or_neither");
    assert.equal(element("try_example"), null);
    click("compare_again");
    click("neither");
    assert.equal(mounted.snapshot().decision, "pause");
    click("compare_again");
    click("not_sure");
    assert.equal(mounted.snapshot().decision, "unknown");
    click("try_example");
    assert.match(host.textContent, /काल्पनिक ग्राहक/u);
    assert.ok(element("b"));
  } finally { mounted.destroy(); dom.window.close(); }
});

test("missing facts, out-of-scope route and real-looking input do not imply fit", () => {
  const session = setup({ input: input({ sellingLocality: "", inputIdentity: "not forwarded" }) });
  const { dom, host, click, mounted, element } = session;
  try {
    assert.equal(mounted.snapshot().decision, "unknown");
    assert.match(host.textContent, /Where would you serve them/);
    assert.equal(element("a"), null);
    click("try_example");
    assert.match(host.textContent, /mock buyer/);
    click("b");
    click("out_of_scope");
    click("stop_unavailable");
    assert.equal(mounted.snapshot().cleared, true);
    assert.equal(mounted.update(input()), false);
  } finally { mounted.destroy(); dom.window.close(); }

  for (const seed of [input({ fictional: false }), input({ safety: "prohibited" })]) {
    const view = setup({ input: seed });
    try {
      assert.equal(view.mounted.snapshot().decision, "pause");
      assert.equal(view.element("a"), null);
      assert.equal(view.element("try_example"), null);
      assert.ok(view.element("clear"));
    } finally { view.mounted.destroy(); view.dom.window.close(); }
  }
});

test("updated scenario drops selections, and detached controls cannot act on a new case", () => {
  const { dom, host, mounted, element, click } = setup();
  try {
    const oldA = element("a");
    click("b");
    click("missed_handover");
    const oldRoleplay = element("roleplay");
    mounted.update(input({
      idea: "Small-café counter pickup",
      fit: { b: { buyer: "fits", capacity: "unknown" } },
      options: { a: { time: "14:00" }, b: { time: "15:00" } },
    }), { lang: "hi-IN" });
    oldA.click();
    oldRoleplay.click();
    assert.match(host.textContent, /14:00/);
    assert.equal(mounted.snapshot().reason, "no_mock_response");
    click("b");
    assert.equal(mounted.snapshot().decision, "unknown");
    assert.equal(element("roleplay"), null);
    click("clear");
    assert.equal(mounted.snapshot().cleared, true);
    assert.match(host.textContent, /कुछ भी सहेजा नहीं गया/u);
    assert.equal(host.querySelectorAll("button").length, 0);
    assert.doesNotMatch(host.textContent, /14:00|15:00|café/iu);
    assert.equal(mounted.update(input()), false);
  } finally { mounted.destroy(); dom.window.close(); }
  assert.equal(host.childElementCount, 0);
});

test("projection and view fail closed, ignore unexpected metadata and HTML", () => {
  const calls = [];
  const payload = "<img src=x onerror=alert(1)>";
  const mockPlanner = (value) => {
    calls.push(value);
    return {
      fictional: true, evidence: "none", status: "practise", reason: "approved",
      comparison: { variable: "handover", a: payload, b: "Raw name and private door" },
      facts: { private: "synthetic secret" }, clarification: payload,
      tool: payload, sale: true,
    };
  };
  const { dom, host, mounted, element } = setup({
    input: input({ sellerId: "never received" }), planner: mockPlanner,
    labels: { a: "pointOne", b: payload }, lang: "en",
  });
  try {
    assert.equal(mounted.snapshot().decision, "unknown");
    assert.equal(element("a").textContent, "Option A: First sample point");
    assert.equal(element("b").textContent, "Option B");
    assert.ok(!Object.hasOwn(calls[0], "sellerId"));
    assert.doesNotMatch(host.innerHTML, /never received|synthetic secret|Raw name|onerror|approved/iu);
    assert.match(host.textContent, /not proof of demand or a sale/);
  } finally { mounted.destroy(); dom.window.close(); }

  const invalidResults = [
    { status: "practise", fictional: true, evidence: "official", reason: "fictional_example_fits" },
    { status: "saved", fictional: true, evidence: "none", reason: "fictional_example_fits" },
    { status: "practise", fictional: false, evidence: "none", reason: "fictional_example_fits" },
    null,
  ];
  for (const result of invalidResults) {
    assert.equal(api.project(result).decision, "unknown");
    assert.equal(api.project(result).hasComparison, false);
  }
  const failed = setup({ planner() { throw new Error("DO NOT show internal text"); } });
  try {
    assert.equal(failed.mounted.snapshot().decision, "unknown");
    assert.doesNotMatch(failed.host.textContent, /internal text/u);
  } finally { failed.mounted.destroy(); failed.dom.window.close(); }
});

test("classic browser script picks up the local planner; arbitrary idea does not change rule", () => {
  const sandbox = vm.createContext({});
  for (const file of ["test-plan.js", "view.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, file), "utf8"), sandbox, { filename: file });
  }
  for (const idea of ["Tea stall", "Café", "Farmer's vegetable basket", "Bicycle repair", "Any other idea"]) {
    const { dom, mounted, click } = setup({ input: input({ idea }), planner: undefined }, sandbox.FirstCustomerPracticeView);
    try {
      click("b");
      click("refusal");
      click("sketch");
      assert.equal(mounted.snapshot().decision, "practise", idea);
    } finally { mounted.destroy(); dom.window.close(); }
  }
});

test("stop emits a no-payload local clear; remount invalidates earlier controls", () => {
  const { dom, host, mounted, click, element } = setup();
  try {
    const old = element("b");
    const observed = [];
    host.parentElement.addEventListener("first-customer-practice-clear", (event) => {
      observed.push(event.detail);
      assert.equal(mounted.snapshot().cleared, true);
    });
    click("clear");
    assert.deepEqual(observed, [undefined]);
    const replacement = api.mount(host, { input: input(), planner: plan });
    old.click();
    mounted.destroy();
    assert.equal(replacement.snapshot().reason, "no_mock_response");
    assert.ok(element("b"));
    replacement.destroy();
    assert.equal(host.childElementCount, 0);
  } finally { dom.window.close(); }
});

test("language-only changes preserve fictional choice without reusing prior DOM", () => {
  const { dom, host, mounted, click, element } = setup();
  try {
    click("b");
    click("refusal");
    const old = element("sketch");
    assert.equal(mounted.setLocale("te-IN"), true);
    old.click();
    assert.equal(mounted.snapshot().reason, "safe_exception_answer_missing");
    assert.equal(host.firstElementChild.lang, "te");
    assert.match(element("sketch").textContent, /పనులు/u);
    click("sketch");
    assert.equal(mounted.snapshot().decision, "practise");
    assert.equal(mounted.setLocale("hi-IN"), true);
    assert.equal(mounted.snapshot().decision, "practise");
    assert.match(host.textContent, /सिर्फ़ अभ्यास/u);
  } finally { mounted.destroy(); dom.window.close(); }
});

test("focus announces the current result or question, not a generic heading", () => {
  const { dom, host, mounted, click } = setup();
  try {
    const currentHeading = () => dom.window.document.activeElement.textContent;
    const groupName = () => host.querySelector("fieldset")?.getAttribute("aria-label");
    assert.equal(host.querySelector("h2").textContent, "First customer practice");
    assert.equal(groupName(), "Which option works in this example?");
    click("a");
    assert.equal(currentHeading(), "Change one thing and compare again.");
    click("compare_again");
    assert.equal(currentHeading(), groupName());
    click("b");
    assert.equal(currentHeading(), "What could go wrong?");
    assert.equal(groupName(), currentHeading());
    click("missed_handover");
    assert.equal(currentHeading(), "What can you do without spending?");
    assert.equal(groupName(), currentHeading());
    click("sketch");
    assert.equal(currentHeading(), "This example fits. Try a dry run only.");
    assert.equal(host.querySelectorAll("h3").length, 1);
    assert.ok(!host.querySelector("fieldset"));
  } finally { mounted.destroy(); dom.window.close(); }
});
