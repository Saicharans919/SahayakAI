const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sourceRevision = "34aa9ede99c0995cf18471111c4ddb78ca053a25";
const sourcePath = "frontend/business-cost-practice";
const repo = path.resolve(__dirname, "..", "..", "..");
const fromPinned = (name) => execFileSync("git", ["show", `${sourceRevision}:${sourcePath}/${name}`], {
  cwd: repo, encoding: "utf8",
});
const app = fromPinned("app.js");
const index = fromPinned("index.html");
const literal = app.match(/const copy = ({[\s\S]*?\n  });\r?\n  const id/);
assert.ok(literal, "review the delivered host copy literal before updating this draft");
const pinnedCopy = vm.runInNewContext(`(${literal[1]})`);
const file = path.join(__dirname, "ta-cost-shell.js");
const source = fs.readFileSync(file, "utf8");
const cjs = { exports: {} };
vm.compileFunction(source, ["module"], { filename: file })(cjs);
const draft = cjs.exports;
const tamil = /\p{Script=Tamil}/u;
const placeholder = /(?:\uFFFD|\?\?\?|\b(?:TODO|TBD|placeholder|lorem ipsum|untranslated)\b)/iu;

test("all 23 copy keys match the exact delivered host app without including the cost view", () => {
  assert.equal(draft.sourceRevision, sourceRevision);
  assert.equal(draft.locale, "ta");
  assert.equal(draft.localeName, "தமிழ்");
  assert.equal(draft.surface, "business-cost-shell");
  assert.equal(Object.keys(pinnedCopy).length, 23);
  assert.deepEqual(Object.keys(draft.copy).sort(), Object.keys(pinnedCopy).sort());
  for (const [key, sourceStrings] of Object.entries(pinnedCopy)) {
    const translated = draft.copy[key];
    assert.ok(translated.trim() && tamil.test(translated), key);
    assert.doesNotMatch(translated, placeholder, key);
    assert.doesNotMatch(translated, /[A-Za-z]/u, key);
    assert.ok(!sourceStrings.includes(translated), `unexpected fallback text for ${key}`);
  }
  assert.equal(Object.hasOwn(draft.copy, "numberRupeesHint"), false);
  assert.equal(Object.hasOwn(draft.copy, "chooseQuote"), false);
  assert.match(app, /BusinessCostPracticeView\.mount\(/u);
});

test("15 bound HTML labels, titles, idea placeholder, and no-script notice have explicit copy", () => {
  const bound = [...new Set([...index.matchAll(/\bdata-t="([^"]+)"/gu)].map((m) => m[1]))];
  assert.equal(bound.length, 15);
  assert.ok(bound.every((key) => draft.lookup(key).status === "draft_text"));
  assert.match(index, /<title>SahayakAI<\/title>/u);
  assert.equal(draft.staticCopy.initialDocumentTitle, "SahayakAI");
  assert.match(app, /document\.title = 'SahayakAI \| '\+T\('tag'\)/u);
  assert.equal(draft.staticCopy.localizedDocumentTitle, "SahayakAI | " + draft.copy.tag);
  assert.match(app, /idea\.placeholder = T\('ideaHint'\)/u);
  assert.match(draft.copy.ideaHint, /உதாரணம்.+வாடகைக்கு/u);
  assert.match(draft.copy.exampleIdea, /வாடகைக்கு/u);
  assert.match(index, /<noscript>[\s\S]*?JavaScript[\s\S]*?<\/noscript>/u);
  assert.match(draft.staticCopy.noScript, /JavaScript தேவை/u);
});

test("host entry, labels, errors, clear, and announcement retain focus-associated copy", () => {
  assert.match(index, /aria-describedby="idea-help privacy"/u);
  assert.match(index, /id="form-error" role="alert"/u);
  assert.match(index, /id="announcement" class="sr-only" role="status" aria-live="polite"/u);
  assert.match(index, /id="work-title" tabindex="-1" data-t="workTitle"/u);
  assert.match(app, /id\('work-title'\)\.focus\(\)/u);
  assert.match(app, /idea\.focus\(\)/u);
  for (const key of ["idea", "ideaHelp", "privacy", "needed", "private", "invalid", "notLoaded",
    "cleared", "edited", "reset", "workTitle"]) {
    assert.ok(tamil.test(draft.lookup(key).text));
  }
  assert.match(draft.copy.private, /அழிக்கப்பட்டது.+எதையும் சேர்க்காமல்/u);
  assert.match(draft.copy.notLoaded, /அவை இருந்த கோப்புறைகளிலேயே.+மீண்டும் திறக்கவும்/u);
  assert.match(draft.copy.cleared, /விவரங்கள் அழிக்கப்பட்டன.+எதுவும் சேமிக்கப்படவில்லை/u);
  assert.match(draft.copy.edited, /முந்தைய பயிற்சிச் செலவுகள் அழிக்கப்பட்டன/u);
});

test("one visible host hint covers exact chosen quotes, unknown fees, digit policy, and optional post-estimate cash", () => {
  assert.match(index, /id="work-hint" class="work-hint" data-t="workHint"/u);
  assert.match(app, /typeof globalThis\.LocalNumbers\?\.parseQuantity !== 'function'/u);
  assert.match(app, /typeof globalThis\.LocalNumbers\?\.parseRupees !== 'function'/u);
  assert.match(draft.copy.workHint, /தெரியாத.+காலியாக.+தெரியாதது பூஜ்யம் அல்ல/u);
  assert.match(draft.copy.workHint, /விவரங்கள் பொருந்தி நீங்கள் தேர்ந்தெடுத்த கற்பனை விலைகள் மட்டுமே/u);
  assert.match(draft.copy.workHint, /வரியோ போக்குவரத்துச் செலவோ தெரியவில்லை என்றால் முழுத் தொகை இன்னும் தெரியவில்லை/u);
  assert.match(draft.copy.workHint, /12\.50 அல்லது ௧௨\.௫௦.+ஒரே வகை இலக்கங்களை/u);
  assert.match(draft.copy.workHint, /கமா, \+, − வேண்டாம்/u);
  assert.match(draft.copy.workHint, /மதிப்பீடு முழுமையான பிறகே, விரும்பினால்.+கற்பனைப் பணத்துடன்/u);
  assert.match(draft.copy.notice, /கற்பனை.+உண்மையான விலைகளோ, செலவுகளோ, பில்களோ அல்ல/u);
  assert.match(draft.copy.privacy, /பெயர்.+தொலைபேசி.+முகவரி.+கணக்கு.+வேண்டாம்/u);
  assert.match(draft.copy.limits, /சேமிக்கப்படாது.+அனுப்பப்படாது.+செலுத்தப்படாது.+அழிந்துவிடும்/u);
});

test("unknown keys cannot echo or fall back; browser draft is inert with no release and picker changes", () => {
  for (const key of ["unknown-from-view", "__proto__", "constructor", "ta", "tag ", null, {}]) {
    assert.deepEqual(draft.lookup(key), { status: "unavailable", text: null });
  }
  const browser = vm.createContext({});
  vm.runInContext(source, browser);
  const visible = browser.BusinessCostShellTamilDraft;
  assert.equal(JSON.stringify(visible.copy), JSON.stringify(draft.copy));
  assert.equal(visible.status, "unreviewed_copy_draft");
  assert.ok(Object.isFrozen(visible) && Object.isFrozen(visible.copy) && Object.isFrozen(visible.staticCopy));
  for (const key of ["released", "flags", "enabled", "nativeReviewProof", "ttsReady", "asrReady"]) {
    assert.equal(Object.hasOwn(visible, key), false);
  }
  assert.doesNotMatch(index, /<option\s+value="ta"|ta-cost-shell\.js/);
  assert.match(app, /const locales = \['te','hi','en'\]/u);
});
