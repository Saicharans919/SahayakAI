const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { buildReport } = require("../locale-delta.cjs");

const sourceRevision = "e3db06e84173add4e729f2d411f8b1966588c01a";
const repo = path.resolve(__dirname, "..", "..", "..");
const fromPinnedSource = (file) => execFileSync("git", [
  "show", `${sourceRevision}:frontend/open-business-intake/${file}`,
], { cwd: repo, encoding: "utf8" });
const app = fromPinnedSource("app.js");
const index = fromPinnedSource("index.html");
const copyLiteral = app.match(/const copy = ({[\s\S]*?\n  });\r?\n  const examples/);
const exampleLiteral = app.match(/const examples = (\[[\s\S]*?\n  \]);/);
assert.ok(copyLiteral && exampleLiteral, "review the pinned copy schema before changing this draft");
const pinnedCopy = vm.runInNewContext(`(${copyLiteral[1]})`);
const pinnedExamples = vm.runInNewContext(`(${exampleLiteral[1]})`);

const file = path.join(__dirname, "ta.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const ta = cjs.exports;
const tamil = /\p{Script=Tamil}/u;
const noPlaceholder = /(?:\uFFFD|\?\?\?|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("exactly all 72 pinned app.js copy keys match, including all route prefixes", () => {
  assert.equal(ta.sourceRevision, sourceRevision);
  assert.equal(ta.locale, "ta");
  assert.equal(ta.surface, "open-business-intake");
  assert.equal(Object.keys(pinnedCopy).length, 72);
  assert.deepEqual(Object.keys(ta.copy).sort(), Object.keys(pinnedCopy).sort());
  for (const [key, group] of Object.entries(pinnedCopy)) {
    const translated = ta.copy[key];
    assert.equal(typeof translated, "string", key);
    assert.ok(translated.trim() && tamil.test(translated), key);
    assert.ok(!noPlaceholder.test(translated), key);
    assert.doesNotMatch(translated, /[A-Za-z]/u, key);
    assert.ok(!group.includes(translated), `unexpected fallback: ${key}`);
  }
  for (const prefix of ["ask_", "evidence_", "step_"]) {
    assert.ok(Object.keys(ta.copy).some((key) => key.startsWith(prefix)));
  }
});

test("every index data-copy label, all five examples, and static no-script notice are available", () => {
  const domCopy = [...new Set([...index.matchAll(/data-copy="([^"]+)"/g)].map((match) => match[1]))];
  assert.equal(domCopy.length, 27);
  assert.ok(domCopy.every((key) => Object.hasOwn(ta.copy, key)));
  assert.equal(ta.examples.length, pinnedExamples.length);
  assert.equal(ta.examples.length, 5);
  for (const [i, translated] of ta.examples.entries()) {
    assert.ok(tamil.test(translated) && !noPlaceholder.test(translated));
    assert.doesNotMatch(translated, /[A-Za-z]/u);
    assert.ok(!pinnedExamples[i].includes(translated));
  }
  assert.match(index, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/);
  assert.match(ta.staticCopy.noScript, /JavaScript தேவை\./u);
  assert.ok(tamil.test(ta.staticCopy.noScript) && tamil.test(ta.localeName));
});

test("no unknown key, prototype property or arbitrary language fallback is returned", () => {
  for (const key of ["not_known", "ask_unexpected", "__proto__", "constructor", null, {}, "language ", "te"]) {
    assert.deepEqual(ta.lookup(key), { status: "unavailable", text: null });
  }
  assert.deepEqual(ta.lookup("unavailableTitle"), {
    status: "draft_text", text: ta.copy.unavailableTitle,
  });
  assert.deepEqual(ta.lookup("unavailableBody"), {
    status: "draft_text", text: ta.copy.unavailableBody,
  });
});

test("integrated source separates the generic question area, explicit places, embedded rehearsal and both tabs", () => {
  const inventory = buildReport();
  assert.equal(inventory.integratedRevision, sourceRevision);
  assert.equal(inventory.intake.integratedKeyCount, 72);
  assert.equal(inventory.intake.markerKeys.to, 27);
  assert.deepEqual(inventory.intake.added, [
    "customerPractice", "operatingLocality", "operationsHint", "operationsOpen", "sellingLocality",
  ]);
  assert.match(app, /companion\('quote-handoff',/);
  assert.match(app, /companion\('customer-handoff',/);
  assert.match(app, /hint\.textContent=T\('quoteNewTab'\)/);
  assert.match(index, /data-copy="operationsOpen"/);
  assert.match(ta.copy.locality, /கேள்வி.+பகுதி/u);
  assert.match(ta.copy.ask_operating_locality, /கேள்வி.+ஊர்.+சந்தை/u);
  assert.match(ta.copy.sellingLocality, /விற்கும் அல்லது ஒப்படைக்கும்.+தெரிந்தால்/u);
  assert.match(ta.copy.operatingLocality, /வேலை செய்யும் பகுதி.+தெரிந்தால்/u);
  assert.match(ta.copy.operationsHint, /இதே பக்கத்தில்.+ஆர்டர்.+ஒப்படைப்பதோ.+பணம்.+நடக்காது/u);
  assert.doesNotMatch(ta.copy.operationsHint, /தாவல்/u);
  assert.match(ta.copy.customerPractice, /முதல் வாடிக்கையாளர்.+ஒத்திகை/u);
  assert.match(ta.copy.quoteNewTab, /புதிய தாவலில்.+அனுப்பப்படாது/u);
});

test("privacy, unknown data, evidence, no demand, and quote-tab separation remain explicit", () => {
  assert.match(ta.copy.privacy, /கற்பனை.+பெயர்.+தொலைபேசி.+முகவரி.+வேண்டாம்/u);
  assert.match(ta.copy.boundary, /இணையத்துக்கு அனுப்பாது.+நேரடி ஆலோசனை கிடைக்காது.+அழிந்துவிடும்/u);
  assert.match(ta.copy.planningNote, /ஆதாரம் அல்ல/u);
  assert.match(ta.copy.evidenceNote, /விலைகள்.+அலுவலக.+விதிகள்.+தகுதி.+சரிபார்க்க முடியாது/u);
  assert.match(ta.copy.skipped, /ஊகிக்க மாட்டோம்/u);
  assert.match(ta.copy.quoteNewTab, /அனுப்பப்படாது/u);
  assert.match(ta.copy.step_list_setup_and_recurring_inputs_without_prices, /தெரியாத விலைகளை நிரப்ப வேண்டாம்/u);
  assert.match(ta.copy.scopeNote, /பாதுகாப்பான கேள்வி/u);
});

test("copy-only draft is reviewable in a browser but exposes no release or active picker flags", () => {
  const browser = vm.createContext({});
  vm.runInContext(source, browser);
  const draft = browser.OpenBusinessTamilDraft;
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(ta.copy));
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.examples));
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  assert.doesNotMatch(index, /<option\s+value="ta"/);
  assert.doesNotMatch(index, /drafts\/ta\.js/);
});
