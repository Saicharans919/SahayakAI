const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sourceRevision = "c717468a817cc30026ba9c9a83124bbeaf43ac92";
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

test("exactly all 67 pinned app.js copy keys match, including all route prefixes", () => {
  assert.equal(ta.sourceRevision, sourceRevision);
  assert.equal(ta.locale, "ta");
  assert.equal(ta.surface, "open-business-intake");
  assert.equal(Object.keys(pinnedCopy).length, 67);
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
  assert.equal(domCopy.length, 23);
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
