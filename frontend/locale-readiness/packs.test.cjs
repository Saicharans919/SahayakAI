const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const filename = path.join(__dirname, "packs.js");
const script = fs.readFileSync(filename, "utf8");
const cjs = { exports: {} };
vm.compileFunction(script, ["module"], { filename })(cjs);
const { evaluate, plannedLocales } = cjs.exports;

const surface = "founder-canvas";
const surfaceRevision = "wave-fixture-2";
const requiredKeys = ["welcome", "continue", "privacy"];
const keyset = [...requiredKeys].sort().join("|");
const kinds = {
  nativeCopy: ["native_human_review", ["allRequiredCopy", "everydayLanguage", "meaningAndPrivacy"]],
  cli: ["offline_cli", ["keyCoverage", "placeholderParity", "journeyContracts"]],
  rendered: ["cli_driven_rendered_browser", ["narrow", "wide", "enlargedText", "legibleScript", "keyboardJourney"]],
  tts: ["offline_on_device", ["correctLanguage", "intelligibleSpeech", "offline", "stopControl"]],
  asr: ["offline_on_device", ["correctLanguage", "representativeUtterances", "offline", "permissionDenialFallback"]],
};
const sample = {
  ta: { welcome: "வணக்கம்", continue: "தொடரவும்", privacy: "மாதிரித் தரவு மட்டும்" },
  kn: { welcome: "ನಮಸ್ಕಾರ", continue: "ಮುಂದುವರಿಸಿ", privacy: "ಮಾದರಿ ಮಾಹಿತಿ ಮಾತ್ರ" },
  te: { welcome: "నమస్కారం", continue: "కొనసాగించండి", privacy: "నమూనా సమాచారం మాత్రమే" },
  hi: { welcome: "नमस्ते", continue: "आगे बढ़ें", privacy: "केवल नमूना जानकारी" },
  en: { welcome: "Hello", continue: "Continue", privacy: "Sample information only" },
};
function fixture(locale) {
  // All review receipts here are synthetic test data, not actual signoffs.
  const packRevision = `fixture-pack-${locale}-1`;
  return {
    locale, surface, surfaceRevision, packRevision,
    strings: { ...(sample[locale] || {
      welcome: "fixture wording", continue: "fixture control", privacy: "fixture notice",
    }) },
    flags: { pack: true, text: true, tts: true, asr: true },
    evidence: Object.fromEntries(Object.entries(kinds).map(([name, [method, observed]]) =>
      [name, {
        method, surface, surfaceRevision, locale, packRevision, keyset,
        status: "verified", artifactRef: `fictional-proof-${name}`, runner: "browser",
        checks: Object.fromEntries(observed.map((check) => [check, true])),
      }])),
  };
}
const run = (packs, extras = {}) => evaluate({ surface, surfaceRevision, requiredKeys, packs, ...extras });

test("registry inventory is all 12 planned packs, alphabetic rather than priority", () => {
  const file = path.join(__dirname, "..", "..", "backend", "app", "services", "blueprint",
    "feature_register.v1.json");
  const register = JSON.parse(fs.readFileSync(file, "utf8"));
  const fromRegister = register.rows.map((row) => row[0]).filter((key) => key.startsWith("enable_locale_"))
    .map((key) => key.slice("enable_locale_".length)).sort();
  assert.deepEqual(plannedLocales, fromRegister);
  assert.equal(plannedLocales.length, 12);
  assert.deepEqual(run({}).releasedLocales, []);
});

test("all 12 use identical end-to-end gates: complete Tamil/Kannada equal completed priority packs", () => {
  const all = Object.fromEntries(plannedLocales.map((locale) => [locale, fixture(locale)]));
  const result = run(all, { requestedLocale: "ta" });
  assert.deepEqual(result.releasedLocales, plannedLocales);
  for (const locale of plannedLocales) assert.deepEqual(result.packs[locale], result.packs.te);
  assert.deepEqual(result.selection, {
    requestedLocale: "ta", selectedLocale: "ta", mode: "requested", textReady: true,
    localTtsReady: true, localAsrReady: true, reselectForSpeech: false,
  });
});

test("partial Tamil, Kannada and Telugu do not appear released or selectable", () => {
  const ta = fixture("ta");
  const kn = fixture("kn");
  const te = fixture("te");
  delete ta.strings.continue;
  delete kn.evidence.nativeCopy;
  delete te.evidence.asr;
  const result = run({ ta, kn, te }, { requestedLocale: "ta" });
  assert.deepEqual(result.releasedLocales, []);
  assert.equal(result.packs.ta.completeText, false);
  assert.equal(result.packs.kn.completeText, true);
  assert.equal(result.packs.kn.nativeCopyVerified, false);
  assert.equal(result.packs.te.textReady, true);
  assert.equal(result.packs.te.asrReady, false);
  assert.equal(result.selection.selectedLocale, null);
});

test("proof is not a placeholder string or model copy claim; all required keys have own text", () => {
  for (const string of ["", "  ", "TODO", "NOT_TRANSLATED", "\uFFFD", null]) {
    const pack = fixture("ta");
    pack.strings.continue = string;
    assert.equal(run({ ta: pack }).packs.ta.completeText, false);
  }
  const model = fixture("ta");
  model.evidence.nativeCopy.method = "model_assertion";
  assert.equal(run({ ta: model }).packs.ta.nativeCopyVerified, false);
  const inherited = fixture("ta");
  inherited.strings = Object.create(sample.ta);
  assert.equal(run({ ta: inherited }).packs.ta.completeText, false);
});

test("CLI schema proof alone is not rendered browser proof; all rendered checks are mandatory", () => {
  const cliOnly = fixture("te");
  cliOnly.evidence.rendered.method = "offline_cli";
  const first = run({ te: cliOnly });
  assert.equal(first.packs.te.cliVerified, true);
  assert.equal(first.packs.te.renderedLayoutVerified, false);
  assert.deepEqual(first.releasedLocales, []);
  for (const missing of kinds.rendered[1]) {
    const incomplete = fixture("hi");
    incomplete.evidence.rendered.checks[missing] = undefined;
    assert.equal(run({ hi: incomplete }).packs.hi.released, false);
  }
  const browser = fixture("ta");
  browser.evidence.rendered.method = "rendered_browser";
  assert.equal(run({ ta: browser }).packs.ta.renderedLayoutVerified, true);
});

test("exact release, locale and surface proof bindings fail closed when stale or copied", () => {
  for (const [field, wrong] of [
    ["locale", "kn"], ["surface", "other-surface"], ["surfaceRevision", "fixture-1"],
    ["packRevision", "fixture-old"], ["keyset", "wrong-missing-one-key"], ["artifactRef", ""],
    ["status", "pending"],
  ]) {
    const copy = fixture("ta");
    copy.evidence.nativeCopy[field] = wrong;
    const result = run({ ta: copy });
    assert.equal(result.packs.ta.nativeCopyVerified, false);
    assert.equal(result.packs.ta.released, false);
  }
  const foreign = fixture("en");
  foreign.surface = "other-surface";
  assert.equal(run({ en: foreign }).packs.en.inScope, false);
  assert.deepEqual(run({ ta: fixture("ta") }, { surfaceRevision: "next" }).releasedLocales, []);
});

test("changed required text keys invalidate proof; unspecified, duplicated or sparse keys close surface", () => {
  const pack = fixture("hi");
  pack.strings.more = "और जानकारी";
  const result = run({ hi: pack }, { requiredKeys: [...requiredKeys, "more"] });
  assert.equal(result.packs.hi.completeText, true);
  assert.equal(result.packs.hi.nativeCopyVerified, false);
  assert.equal(result.packs.hi.released, false);
  for (const requiredKeys of [undefined, [], ["welcome", "welcome"], ["welcome", "bad|join"], Array(1)]) {
    const invalid = run({ hi: pack }, { requiredKeys });
    assert.equal(invalid.surface, null);
    assert.deepEqual(invalid.releasedLocales, []);
  }
  assert.equal(run({ hi: fixture("hi") }, { requiredKeys: [...requiredKeys].reverse() }).packs.hi.released, true);
});

test("text and independent TTS/ASR proof are separate, with no cloud or inferred speech", () => {
  const ttsOnly = fixture("en");
  delete ttsOnly.evidence.asr;
  const asrOnly = fixture("hi");
  delete asrOnly.evidence.tts;
  const cloud = fixture("te");
  cloud.evidence.tts.method = "cloud";
  cloud.evidence.asr.checks.offline = false;
  const res = run({ en: ttsOnly, hi: asrOnly, te: cloud }, { requestedLocale: "en" });
  for (const lc of ["en", "hi", "te"]) assert.equal(res.packs[lc].textReady, true);
  assert.equal(res.packs.en.ttsReady, true);
  assert.equal(res.packs.en.asrReady, false);
  assert.equal(res.packs.hi.ttsReady, false);
  assert.equal(res.packs.hi.asrReady, true);
  assert.equal(res.packs.te.localTtsVerified, false);
  assert.equal(res.packs.te.localAsrVerified, false);
  assert.equal(res.selection.localTtsReady, false);
  assert.equal(res.selection.localAsrReady, false);
  assert.deepEqual(res.releasedLocales, []);
});

test("all feature flags must be exactly true, even with fully verified language evidence", () => {
  for (const flag of ["pack", "text", "tts", "asr"]) {
    for (const value of [false, undefined, "true", 1]) {
      const pack = fixture("ta");
      pack.flags[flag] = value;
      const output = run({ ta: pack }).packs.ta;
      assert.equal(output.textReady, true);
      assert.equal(output.flags[flag], false);
      assert.equal(output.released, false);
    }
  }
});

test("fallback is explicit and only to released te/hi/en on the same surface; never switches speech", () => {
  const packs = { te: fixture("te"), ta: fixture("ta") };
  assert.equal(run(packs, { requestedLocale: "xx" }).selection.selectedLocale, null);
  assert.equal(run(packs, { requestedLocale: "kn", fallbackLocale: "ta" }).selection.selectedLocale, null);
  assert.equal(run(packs, { requestedLocale: "kn", fallbackLocale: "hi" }).selection.selectedLocale, null);
  assert.deepEqual(run(packs, { requestedLocale: "xx", fallbackLocale: "te" }).selection, {
    requestedLocale: null, selectedLocale: "te", mode: "explicit_fallback", textReady: true,
    localTtsReady: false, localAsrReady: false, reselectForSpeech: true,
  });
  assert.equal(run(packs, { requestedLocale: "te-IN" }).selection.selectedLocale, null);
  assert.equal(run(packs, { requestedLocale: "ta", fallbackLocale: "te" }).selection.mode, "requested");
  assert.equal(run(packs, { surface: "different", requestedLocale: "kn", fallbackLocale: "te" })
    .selection.selectedLocale, null);
});

test("standalone browser global equals tested CJS and leaves authored context untouched", () => {
  const browser = vm.createContext({});
  vm.runInContext(script, browser);
  const draft = { idea: "Untranslated founder idea", locality: "Example only" };
  const input = { surface, surfaceRevision, requiredKeys, packs: { hi: fixture("hi") },
    authoredContext: draft, requestedLocale: "hi" };
  const result = browser.LocaleReadiness.evaluate(input);
  assert.equal(JSON.stringify(result), JSON.stringify(evaluate(input)));
  assert.equal(Object.isFrozen(result.packs.hi.flags), true);
  assert.deepEqual(draft, { idea: "Untranslated founder idea", locality: "Example only" });
  assert.ok(!JSON.stringify(result).includes(draft.idea));
});
