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

const file = path.join(__dirname, "kn.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const kn = cjs.exports;
const kannada = /\p{Script=Kannada}/u;
const noPlaceholder = /(?:\uFFFD|\?\?\?|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all 72 pinned app.js copy keys match and no translated value falls back", () => {
  assert.equal(kn.sourceRevision, sourceRevision);
  assert.equal(kn.locale, "kn");
  assert.equal(kn.surface, "open-business-intake");
  assert.equal(Object.keys(pinnedCopy).length, 72);
  assert.deepEqual(Object.keys(kn.copy).sort(), Object.keys(pinnedCopy).sort());
  for (const [key, group] of Object.entries(pinnedCopy)) {
    const translated = kn.copy[key];
    assert.equal(typeof translated, "string", key);
    assert.ok(translated.trim() && kannada.test(translated), key);
    assert.ok(!noPlaceholder.test(translated), key);
    assert.doesNotMatch(translated, /[A-Za-z]/u, key);
    assert.ok(!group.includes(translated), `unexpected fallback: ${key}`);
  }
  for (const prefix of ["ask_", "evidence_", "step_"]) {
    assert.ok(Object.keys(kn.copy).some((key) => key.startsWith(prefix)));
  }
});

test("27 bound index labels, all five examples, Kannada endonym and no-script notice are present", () => {
  const domCopy = [...new Set([...index.matchAll(/data-copy="([^"]+)"/g)].map((match) => match[1]))];
  assert.equal(domCopy.length, 27);
  assert.ok(domCopy.every((key) => Object.hasOwn(kn.copy, key)));
  assert.equal(kn.examples.length, pinnedExamples.length);
  assert.equal(kn.examples.length, 5);
  for (const [i, translated] of kn.examples.entries()) {
    assert.ok(kannada.test(translated) && !noPlaceholder.test(translated));
    assert.doesNotMatch(translated, /[A-Za-z]/u);
    assert.ok(!pinnedExamples[i].includes(translated));
  }
  assert.match(index, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/);
  assert.match(kn.staticCopy.noScript, /JavaScript ಬೇಕು\./u);
  assert.equal(kn.localeName, "ಕನ್ನಡ");
});

test("unknown keys, prototype keys, and arbitrary locale names never return fallback text", () => {
  for (const key of ["not_known", "ask_unexpected", "__proto__", "constructor", null, {}, "language ", "te"]) {
    assert.deepEqual(kn.lookup(key), { status: "unavailable", text: null });
  }
  assert.deepEqual(kn.lookup("unavailableTitle"), {
    status: "draft_text", text: kn.copy.unavailableTitle,
  });
  assert.deepEqual(kn.lookup("unavailableBody"), {
    status: "draft_text", text: kn.copy.unavailableBody,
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
  assert.match(kn.copy.locality, /ಪ್ರಶ್ನೆ.+ಪ್ರದೇಶ/u);
  assert.match(kn.copy.ask_operating_locality, /ಪ್ರಶ್ನೆಗೆ.+ಊರು.+ಮಾರುಕಟ್ಟೆ/u);
  assert.match(kn.copy.sellingLocality, /ಮಾರುವ ಅಥವಾ ಒಪ್ಪಿಸುವ.+ಗೊತ್ತಿದ್ದರೆ/u);
  assert.match(kn.copy.operatingLocality, /ಕೆಲಸ ಮಾಡುವ ಪ್ರದೇಶ.+ಗೊತ್ತಿದ್ದರೆ/u);
  assert.match(kn.copy.operationsHint, /ಇದೇ ಪುಟದಲ್ಲಿ.+ಆರ್ಡರ್.+ಒಪ್ಪಿಸುವುದಿಲ್ಲ.+ಹಣ ಪಾವತಿಸುವುದಿಲ್ಲ/u);
  assert.doesNotMatch(kn.copy.operationsHint, /ಟ್ಯಾಬ್/u);
  assert.match(kn.copy.customerPractice, /ಮೊದಲ ಗ್ರಾಹಕರ.+ಅಭ್ಯಾಸ/u);
  assert.match(kn.copy.quoteNewTab, /ಹೊಸ ಟ್ಯಾಬ್‌ನಲ್ಲಿ.+ಅಭ್ಯಾಸಕ್ಕೆ ಹೋಗುವುದಿಲ್ಲ/u);
});

test("privacy, unavailable facts, no inferred demand, and no quote-tab transfer remain explicit", () => {
  assert.match(kn.copy.privacy, /ಕಲ್ಪಿತ.+ಹೆಸರು.+ಫೋನ್.+ವಿಳಾಸ.+ಬರೆಯಬೇಡಿ/u);
  assert.match(kn.copy.boundary, /ಇಂಟರ್ನೆಟ್‌ಗೆ ಕಳುಹಿಸುವುದಿಲ್ಲ.+ನೇರ ಸಲಹೆಯಲ್ಲ.+ಅಳಿಯುತ್ತದೆ/u);
  assert.match(kn.copy.planningNote, /ಸಾಕ್ಷಿಯಲ್ಲ/u);
  assert.match(kn.copy.evidenceNote, /ಬೆಲೆ.+ಕಚೇರಿ.+ನಿಯಮ.+ಅರ್ಹತೆ.+ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ/u);
  assert.match(kn.copy.skipped, /ಊಹೆ ಮಾಡುವುದಿಲ್ಲ/u);
  assert.match(kn.copy.quoteNewTab, /ಆ ಅಭ್ಯಾಸಕ್ಕೆ ಹೋಗುವುದಿಲ್ಲ/u);
  assert.match(kn.copy.step_list_setup_and_recurring_inputs_without_prices, /ಗೊತ್ತಿಲ್ಲದ ಬೆಲೆಗಳನ್ನು ಖಾಲಿ ಬಿಡಿ/u);
  assert.match(kn.copy.scopeNote, /ಸುರಕ್ಷಿತವಾದ ಬೇರೆ ಪ್ರಶ್ನೆ/u);
});

test("no live release or proof flags; browser draft has the same inert copy as CommonJS", () => {
  const browser = vm.createContext({});
  vm.runInContext(source, browser);
  const draft = browser.OpenBusinessKannadaDraft;
  assert.equal(JSON.stringify(draft.copy), JSON.stringify(kn.copy));
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copy) && Object.isFrozen(draft.examples));
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(draft, key), false);
  }
  assert.doesNotMatch(index, /<option\s+value="kn"/);
  assert.doesNotMatch(index, /drafts\/kn\.js/);
});
