import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

import { recapNextStepDelta } from "./recap-next-step-delta.mjs";
import { assameseFounderCanvasDraft } from "./as.mjs";
import { bengaliFounderCanvasDraft } from "./bn.mjs";
import { gujaratiFounderCanvasDraft } from "./gu.mjs";
import { kannadaFounderCanvasDraft } from "./kn.mjs";
import { malayalamFounderCanvasDraft } from "./ml.mjs";
import { marathiFounderCanvasDraft } from "./mr.mjs";
import { odiaFounderCanvasDraft } from "./or.mjs";
import { punjabiFounderCanvasDraft } from "./pa.mjs";
import { tamilFounderCanvasPlanQuestionDraft } from "./ta-plan-question.mjs";

const prior = {
  as: assameseFounderCanvasDraft, bn: bengaliFounderCanvasDraft, gu: gujaratiFounderCanvasDraft,
  kn: kannadaFounderCanvasDraft, ml: malayalamFounderCanvasDraft, mr: marathiFounderCanvasDraft,
  or: odiaFounderCanvasDraft, pa: punjabiFounderCanvasDraft, ta: tamilFounderCanvasPlanQuestionDraft,
};
const script = {
  as: /\p{Script=Bengali}/u, bn: /\p{Script=Bengali}/u, gu: /\p{Script=Gujarati}/u,
  kn: /\p{Script=Kannada}/u, ml: /\p{Script=Malayalam}/u, mr: /\p{Script=Devanagari}/u,
  or: /\p{Script=Oriya}/u, pa: /\p{Script=Gurmukhi}/u, ta: /\p{Script=Tamil}/u,
};
const scope = "frontend/src/features/founder_canvas/";
const before = "f8f5c4708cdf3e7a842333a707352a8ff2db85a0";
const pin = "21da493208319c5f143567dba06575102203ffa4";
const docsPin = "bc678df314e09bc1692544b5603cf8f45c448215";
const copyFile = "plan-review-copy.ts";
const keys = value => Object.keys(value).sort();
const deltaKeys = ["pickBuyer", "pickSignal"];
const active = ["en", "hi", "te"];
const repo = realpathSync(fileURLToPath(new URL("../../../../..", import.meta.url)));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
const noConfig = path.join(git, "copy-review-no-global-config");
if (realpathSync(git) !== git || realpathSync(objects) !== objects ||
    existsSync(path.join(git, "commondir")) || existsSync(path.join(objects, "info", "alternates")) ||
    existsSync(noConfig)) throw new Error("Expected this project's Git store");
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: noConfig, GIT_NO_REPLACE_OBJECTS: "1",
  GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
function read(revision, file) {
  assert.ok((revision === before && file === copyFile) ||
    (revision === pin && [copyFile, "plan-review.tsx", "plan-review-model.ts"].includes(file)) ||
    (revision === docsPin && file === "locale-review/FOUNDER_COPY_COVERAGE.md"), "Unknown pin/path");
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + scope + file],
    { cwd: repo, env, encoding: "utf8", maxBuffer: 80_000 });
}
function planCopy(revision) {
  const body = read(revision, copyFile).trimEnd();
  const prefix = "export const planReviewCopy = ";
  const suffix = " as const;";
  assert.ok(body.startsWith(prefix) && body.endsWith(suffix));
  return runInNewContext("(" + body.slice(prefix.length, -suffix.length) + ")", {}, {
    timeout: 1000, contextCodeGeneration: { strings: false, wasm: false },
  });
}

test("21da493 changes only the two documented existing Plan Review phrases", () => {
  const earlier = planCopy(before);
  const later = planCopy(pin);
  assert.deepEqual(keys(earlier), active);
  assert.deepEqual(keys(later), active);
  for (const locale of active) {
    assert.deepEqual(keys(earlier[locale]), keys(later[locale]));
    assert.equal(keys(later[locale]).length, 24);
    assert.deepEqual(keys(later[locale]).filter(key => earlier[locale][key] !== later[locale][key]), deltaKeys);
  }
  assert.match(later.en.pickBuyer, /Notice who runs into the problem.+don’t have to pick a buyer yet/u);
  assert.match(later.en.pickSignal, /Without buying anything, practice showing your example.+one thing you’d watch for/u);
  assert.match(read(docsPin, "locale-review/FOUNDER_COPY_COVERAGE.md"),
    /planReview\.pickBuyer.+planReview\.pickSignal.+21da493.+without adding a binding/u);
});

test("exactly eighteen direct-script replacements, frozen and distinct from earlier localized drafts", () => {
  const target = planCopy(pin);
  assert.ok(Object.isFrozen(recapNextStepDelta));
  assert.deepEqual(keys(recapNextStepDelta), keys(script));
  let count = 0;
  for (const [locale, delta] of Object.entries(recapNextStepDelta)) {
    assert.ok(Object.isFrozen(delta) && Object.isFrozen(delta.planReview));
    assert.deepEqual(keys(delta), ["planReview"], locale);
    assert.deepEqual(keys(delta.planReview), deltaKeys, locale);
    assert.notEqual(delta.planReview.pickBuyer, delta.planReview.pickSignal, locale);
    for (const [key, text] of Object.entries(delta.planReview)) {
      const which = locale + "/" + key;
      assert.ok(typeof text === "string" && text.trim() === text && script[locale].test(text), which);
      assert.ok([...text].every(char => !/\p{Letter}/u.test(char) || script[locale].test(char)), which);
      assert.doesNotMatch(text, /[\p{Nd}₹{}]|\uFFFD|\?\?\?|%[ds]/u, which);
      const old = prior[locale].copies.planReview[key];
      assert.ok(typeof old === "string" && old.trim(), which);
      assert.notEqual(text, old, which);
      for (const lang of active) assert.notEqual(text, target[lang][key], which);
      if (locale === "as") {
        assert.doesNotMatch(text, /\u09B0/u, which);
        assert.notEqual(text, recapNextStepDelta.bn.planReview[key], which);
      }
      if (locale === "bn") assert.doesNotMatch(text, /[\u09F0\u09F1]/u, which);
      count++;
    }
  }
  assert.equal(count, 18);
});

test("draft meaning distinguishes noticing who faces a problem from a no-purchase rehearsal", () => {
  // Draft review anchors, not independent native-language verification.
  const meaning = {
    as: [/অসুবিধাটো কোনে পায়.+এতিয়াই ক্ৰেতা বাছিব নালাগে/u, /একো নিকিনাকৈ.+অনুশীলন.+এটা কথা বাছি/u],
    bn: [/কারা সেই সমস্যায় পড়েন.+এখনই কাকে বিক্রি করবেন.+ঠিক করতে হবে না/u, /কিছু না কিনেই.+অনুশীলন.+একটা বিষয় ঠিক/u],
    gu: [/મુશ્કેલી.+કોને પડે.+ખરીદદાર પસંદ કરવાની જરૂર નથી/u, /કંઈ ખરીદ્યા વગર.+અભ્યાસ.+કઈ એક વાત/u],
    kn: [/ತೊಂದರೆ ಯಾರಿಗೆ.+ಈಗಲೇ ಖರೀದಿದಾರರನ್ನು ಆರಿಸಬೇಕಿಲ್ಲ/u, /ಏನನ್ನೂ ಕೊಳ್ಳದೆ.+ಅಭ್ಯಾಸ.+ಒಂದು ವಿಷಯ ಆರಿಸಿ/u],
    ml: [/ബുദ്ധിമുട്ട് ആർക്കാണ്.+ആരാണ് വാങ്ങുക.+തീരുമാനിക്കേണ്ടതില്ല/u, /ഒന്നും വാങ്ങാതെ.+പരിശീലിക്കൂ.+ഒരു കാര്യം തിരഞ്ഞെടുക്കൂ/u],
    mr: [/अडचण नेमकी कोणाला.+आत्ताच ग्राहक निवडायची गरज नाही/u, /काहीही विकत न घेता.+सराव.+एका गोष्टीकडे लक्ष/u],
    or: [/ଅସୁବିଧା.+କିଏ ପଡ଼ୁଛନ୍ତି.+କ୍ରେତା ବାଛିବା ଦରକାର ନାହିଁ/u, /କିଛି ନ କିଣି.+ଅଭ୍ୟାସ.+ଗୋଟିଏ କଥାକୁ ଧ୍ୟାନ/u],
    pa: [/ਔਖਿਆਈ.+ਕਿਸ ਨੂੰ ਆਉਂਦੀ ਹੈ.+ਖ਼ਰੀਦਦਾਰ ਚੁਣਨਾ ਜ਼ਰੂਰੀ ਨਹੀਂ/u, /ਕੁਝ ਵੀ ਖ਼ਰੀਦੇ ਬਿਨਾਂ.+ਅਭਿਆਸ.+ਇੱਕ ਗੱਲ ਵੱਲ ਧਿਆਨ/u],
    ta: [/சிக்கல் யாருக்கு.+யார் வாங்குவார் என்று இப்போதே முடிவு செய்ய வேண்டியதில்லை/u, /எதையும் வாங்காமல்.+பயிற்சி.+ஒரு விஷயத்தைத் தேர்ந்தெடுங்கள்/u],
  };
  for (const [locale, [buyer, signal]] of Object.entries(meaning)) {
    assert.match(recapNextStepDelta[locale].planReview.pickBuyer, buyer, locale);
    assert.match(recapNextStepDelta[locale].planReview.pickSignal, signal, locale);
  }
});

test("the pinned panel shows the two next-step messages, not a route or a cost condition", () => {
  const model = read(pin, "plan-review-model.ts");
  const panel = read(pin, "plan-review.tsx");
  assert.match(model, /const next = reviewed \? "watchSignal" : accepted\.source\.buyer \? "pickSignal" : "pickBuyer";/u);
  assert.match(panel, /id\("next"\)\} data-next=\{view\.next\}[\s\S]+?: c\[view\.next\]\}/u);
  assert.doesNotMatch(model + panel, /recapNextStepDelta|recap-next-step-delta/u);
});
