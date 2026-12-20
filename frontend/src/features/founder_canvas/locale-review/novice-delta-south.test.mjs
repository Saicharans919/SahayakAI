import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

import { noviceDeltaSouth as draft } from "./novice-delta-south.mjs";
import { tamilFounderCanvasWrittenQuoteDraft as ta } from "./ta-written-quote.mjs";
import { kannadaFounderCanvasDraft as kn } from "./kn.mjs";
import { malayalamFounderCanvasDraft as ml } from "./ml.mjs";
import { marathiFounderCanvasDraft as mr } from "./mr.mjs";

const base = "3034fbb2d13fbd4d9e4e33139bc50805e05478d2";
const capacityPin = "6567504bba77926f7e219a7103b12223a142e442";
const pricePin = "8659046c3060d84ce617df49aa082b626bd6775f";
const beginnerPin = "3678fdae48a74221b7e25bd0635869d96899456e";
const quotePin = "d4f72a3a2147bb5c435f3f99262b3209f80ff3ec";
const reviewPin = "afeb8b0a32afbd810c53cf49b479f462c816c4c6";
const folder = "frontend/src/features/founder_canvas/";
const capacityFile = "trial-capacity-copy.ts";
const questionFile = "business-question-copy.ts";
const beginnerFile = "idea-discovery-copy.ts";
const additions = {
  trialCapacity: ["entry", "prompt", "help", "authored", "prepare"],
  question: ["priceUnavailable", "priceRoleLegend", "priceRoleBuy", "priceRoleSell", "priceRoleUnsure",
    "priceSellIntro", "priceSellMarket", "priceSellProduct", "priceSellTrade", "priceUnsureNote"],
  ideaDiscovery: ["open", "prompt", "privacy", "show", "observe", "sketch", "neither",
    "observeStep", "sketchStep", "fallback", "writeIdea", "private", "format", "unsupported"],
};
const revised = { question: ["trialQuote"], planReview: ["entry"] };
const keys = value => Object.keys(value).sort();
const textMarker = /[\p{Number}\p{C}{}<>]|\uFFFD|%[ds]|\?{3}|\b(?:TODO|TBD|placeholder)\b/iu;

const repo = realpathSync(fileURLToPath(new URL("../../../../..", import.meta.url)));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
const blankConfig = path.join(git, "copy-review-no-global-config");
assert.equal(realpathSync(git), git);
assert.equal(realpathSync(objects), objects);
assert.ok(!existsSync(path.join(git, "commondir")) && !existsSync(path.join(objects, "info", "alternates")));
assert.ok(!existsSync(blankConfig));
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: blankConfig, GIT_NO_REPLACE_OBJECTS: "1",
  GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
function localGit(...args) {
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, ...args],
    { cwd: repo, env, encoding: "utf8", maxBuffer: 120_000 });
}
function record(node, valueOf) {
  assert.ok(ts.isObjectLiteralExpression(node));
  const values = Object.create(null);
  for (const property of node.properties) {
    assert.ok(ts.isPropertyAssignment(property) && ts.isIdentifier(property.name));
    const key = property.name.text;
    assert.ok(!Object.hasOwn(values, key), key);
    values[key] = valueOf(property.initializer);
  }
  return values;
}
function copyAt(revision, file, binding) {
  const source = ts.createSourceFile(file, localGit("cat-file", "blob", revision + ":" + folder + file),
    ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  assert.deepEqual(source.parseDiagnostics, []);
  const [statement, ...rest] = source.statements.filter(item => ts.isVariableStatement(item));
  assert.equal(rest.length, 0);
  assert.ok(statement.modifiers.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword));
  assert.equal(statement.declarationList.declarations.length, 1);
  const [declaration] = statement.declarationList.declarations;
  assert.ok(ts.isIdentifier(declaration.name));
  assert.equal(declaration.name.text, binding);
  const value = ts.isAsExpression(declaration.initializer) ? declaration.initializer.expression : declaration.initializer;
  const copies = record(value, locale => record(locale, value => {
    assert.ok(ts.isStringLiteral(value));
    return value.text;
  }));
  assert.deepEqual(keys(copies), ["en", "hi", "te"]);
  return copies;
}
function assertActiveText(surface, locale, mapping, names) {
  for (const key of names) {
    const text = mapping[key];
    assert.ok(typeof text === "string" && text.length > 0 && text.trim() === text, surface + "/" + locale + "/" + key);
    // The pinned Telugu copy uses non-joiners for script shaping. Preserve them, not other controls.
    const lintText = locale === "te" ? text.replaceAll("\u200C", "") : text;
    assert.doesNotMatch(lintText, textMarker, surface + "/" + locale + "/" + key);
  }
}

test("pins exactly 5 capacity and 14 beginner additions plus 10 price-role additions", () => {
  assert.equal(localGit("ls-tree", "--full-tree", base, "--", folder + capacityFile), "");
  assert.equal(localGit("ls-tree", "--full-tree", pricePin, "--", folder + beginnerFile), "");
  const previousQuestion = copyAt(capacityPin, questionFile, "businessQuestionCopy");
  const roleQuestion = copyAt(pricePin, questionFile, "businessQuestionCopy");
  const capacity = copyAt(capacityPin, capacityFile, "trialCapacityCopy");
  const beginner = copyAt(beginnerPin, beginnerFile, "discoveryCopy");
  for (const locale of keys(previousQuestion)) {
    assert.deepEqual(keys(capacity[locale]), [...additions.trialCapacity].sort());
    assert.deepEqual(keys(beginner[locale]), [...additions.ideaDiscovery].sort());
    assert.deepEqual(keys(roleQuestion[locale]).filter(key => !Object.hasOwn(previousQuestion[locale], key)), [...additions.question].sort());
    for (const key of keys(previousQuestion[locale])) assert.equal(roleQuestion[locale][key], previousQuestion[locale][key], locale + "/" + key);
    assertActiveText("trialCapacity", locale, capacity[locale], additions.trialCapacity);
    assertActiveText("question", locale, roleQuestion[locale], additions.question);
    assertActiveText("ideaDiscovery", locale, beginner[locale], additions.ideaDiscovery);
  }
});

test("pins just the trialQuote revision at d4f72a3", () => {
  const before = copyAt(beginnerPin, questionFile, "businessQuestionCopy");
  const after = copyAt(quotePin, questionFile, "businessQuestionCopy");
  for (const locale of keys(before)) {
    assert.deepEqual(keys(after[locale]), keys(before[locale]));
    assert.deepEqual(keys(after[locale]).filter(key => after[locale][key] !== before[locale][key]), revised.question);
    assertActiveText("question", locale, after[locale], revised.question);
  }
  assert.match(before.en.trialQuote, /Sketch costs/u);
  assert.doesNotMatch(after.en.trialQuote, /Sketch costs/u);
  assert.match(after.en.trialQuote, /quantity separately; trial quantity and costs aren’t needed/u);
});

test("pins only the existing Plan Review entry at afeb8b0, bound once to the same Trial action", () => {
  const before = copyAt(quotePin, "plan-review-copy.ts", "planReviewCopy");
  const after = copyAt(reviewPin, "plan-review-copy.ts", "planReviewCopy");
  for (const locale of keys(before)) {
    assert.deepEqual(keys(after[locale]), keys(before[locale]));
    assert.deepEqual(keys(after[locale]).filter(key => after[locale][key] !== before[locale][key]), revised.planReview);
    assertActiveText("planReview", locale, after[locale], revised.planReview);
  }
  assert.equal(before.en.entry, "Review my plan (optional)");
  assert.equal(after.en.entry, "Review this trial");
  for (const pin of [quotePin, reviewPin]) {
    const view = localGit("cat-file", "blob", pin + ":" + folder + "index.tsx");
    assert.equal([...view.matchAll(/\{reviewCopy\.entry\}/gu)].length, 1);
    const line = view.split(/\r?\n/u).find(value => value.includes('{id("next-review")}'));
    assert.ok(line?.includes("{reviewCopy.entry}") && line.includes(pin === reviewPin ? 'type="submit"' : 'type="button"'));
  }
});

const meaning = {
  ta: { script: /\p{Script=Tamil}/u, fictional: /கற்பனை/u, unverified: /சரிபார்க்கவில்லை/u,
    unavailable: /சரிபார்த்த தகவல் என்னிடம் இல்லை/u, anytime: /முடிவு செய்ய வேண்டியதில்லை/u,
    noNeed: /வேண்டியதில்லை/u, noSame: /ஒன்றல்ல/u, marketScope: /விற்க நினைக்கும் சந்தை.*தேதி/u,
    delivery: /யார் எடுத்துச் செல்வார்/u, paper: /காகிதத்தில்/u, independent: /அளவை அங்கே தனியாக.*அளவோ செலவோ/u,
    noCostPath: /செலவைக் கணக்கிட்டுப்/u, plan: /முயற்சி.*திட்டத்தைப் பாருங்கள்/u, optional: /விரும்பினால்/u, quoteEntry: ta.copy.entry },
  kn: { script: /\p{Script=Kannada}/u, fictional: /ಕಲ್ಪಿತ/u, unverified: /ಪರಿಶೀಲಿಸಿಲ್ಲ/u,
    unavailable: /ಪರಿಶೀಲಿಸಿದ ಮಾಹಿತಿ ನನ್ನ ಬಳಿ ಇಲ್ಲ/u, anytime: /ತೀರ್ಮಾನಿಸಬೇಕಿಲ್ಲ/u,
    noNeed: /ಬೇಕಿಲ್ಲ/u, noSame: /ಒಂದೇ ಅಲ್ಲ/u, marketScope: /ಮಾರಲು ಯೋಚಿಸಿರುವ ಮಾರುಕಟ್ಟೆ.*ದಿನಾಂಕ/u,
    delivery: /ಯಾರು ತೆಗೆದುಕೊಂಡು ಹೋಗುತ್ತಾರೆ/u, paper: /ಕಾಗದದಲ್ಲಿ/u, independent: /ಪ್ರಮಾಣವನ್ನು ಅಲ್ಲೇ ಪ್ರತ್ಯೇಕವಾಗಿ.*ಪ್ರಮಾಣ ಅಥವಾ ಖರ್ಚನ್ನು/u,
    noCostPath: /ಖರ್ಚು ಎಷ್ಟಾಗಬಹುದು/u, plan: /ಪ್ರಯತ್ನ.*ಯೋಜನೆಯನ್ನು ನೋಡಿ/u, optional: /ಬೇಕಿದ್ದರೆ/u, quoteEntry: kn.copies.writtenQuote.entry },
  ml: { script: /\p{Script=Malayalam}/u, fictional: /സങ്കൽപ്പ/u, unverified: /പരിശോധിച്ചിട്ടില്ല/u,
    unavailable: /ഉറപ്പിച്ച വിവരം എന്റെ പക്കലില്ല/u, anytime: /തീരുമാനിക്കേണ്ടതില്ല/u,
    noNeed: /േണ്ടതില്ല/u, noSame: /ഒന്നല്ല/u, marketScope: /വിൽക്കാൻ ഉദ്ദേശിക്കുന്ന ചന്ത.*തീയതി/u,
    delivery: /ആരാണ് കൊണ്ടുപോകുക/u, paper: /കടലാസിൽ/u, independent: /അളവ് അവിടെ പ്രത്യേകം.*അളവോ ചെലവോ/u,
    noCostPath: /ചെലവ് ഏകദേശം കണക്കാക്ക/u, plan: /പരീക്ഷണത്തിന്റെ പദ്ധതി നോക്കൂ/u, optional: /വേണമെങ്കിൽ/u, quoteEntry: ml.copies.writtenQuote.entry },
  mr: { script: /\p{Script=Devanagari}/u, fictional: /कल्पनेतले/u, unverified: /तपासलेली नाही/u,
    unavailable: /खात्रीशीर भाव माझ्याकडे नाही/u, anytime: /ठरवायची गरज नाही/u,
    noNeed: /गरज नाही/u, noSame: /वेगळे आहेत/u, marketScope: /विकायचा विचार.*भाव नोंदवलेली तारीख/u,
    delivery: /माल कोण घेऊन जाईल/u, paper: /कागदावर/u, independent: /प्रमाण तिथे वेगळं.*प्रमाण किंवा खर्च/u,
    noCostPath: /खर्चाचा अंदाज काढा/u, plan: /प्रयोगाचा बेत पाहा/u, optional: /हवं (?:तर|असल्यास)/u, quoteEntry: mr.copies.writtenQuote.entry },
};

test("inactive overlay is exactly 29 additions plus two revisions per locale, frozen and in its own script", () => {
  assert.ok(Object.isFrozen(draft));
  assert.deepEqual(keys(draft), keys(meaning));
  for (const [locale, surfaces] of Object.entries(draft)) {
    assert.ok(Object.isFrozen(surfaces), locale);
    assert.deepEqual(keys(surfaces), keys({ ...additions, ...revised }));
    let count = 0;
    for (const [surface, mapping] of Object.entries(surfaces)) {
      assert.ok(Object.isFrozen(mapping), locale + "/" + surface);
      const expected = [...(additions[surface] ?? []), ...(revised[surface] ?? [])].sort();
      assert.deepEqual(keys(mapping), expected, locale + "/" + surface);
      assertActiveText(surface, locale, mapping, expected);
      for (const [key, text] of Object.entries(mapping)) {
        const letters = [...text].filter(ch => /[\p{Letter}\p{Mark}]/u.test(ch));
        assert.ok(letters.length && letters.every(ch => meaning[locale].script.test(ch)), locale + "/" + surface + "/" + key);
      }
      count += expected.length;
    }
    assert.equal(count, 31);
  }
});

test("fictional capacity, no-price abstention, separate collection terms and optional paper-only next steps remain explicit", () => {
  for (const [locale, { trialCapacity, question, ideaDiscovery, planReview }] of Object.entries(draft)) {
    const expected = meaning[locale];
    assert.match(trialCapacity.help, expected.fictional);
    assert.match(trialCapacity.authored, expected.unverified);
    assert.match(question.priceUnavailable, expected.unavailable);
    assert.equal(new Set([question.priceRoleBuy, question.priceRoleSell, question.priceRoleUnsure]).size, 3);
    assert.match(question.priceUnsureNote, expected.anytime);
    assert.match(question.priceUnsureNote, expected.noSame);
    assert.match(question.priceSellMarket, expected.marketScope);
    assert.match(question.priceSellTrade, expected.delivery);
    assert.match(ideaDiscovery.sketchStep, expected.paper);
    assert.match(ideaDiscovery.fallback, expected.noNeed);
    assert.match(ideaDiscovery.observeStep, expected.noNeed);
    const quoteLabel = expected.quoteEntry.split(" (")[0];
    assert.ok(question.trialQuote.includes("«" + quoteLabel + "»"), locale);
    assert.match(question.trialQuote, expected.independent);
    assert.match(question.trialQuote, expected.noNeed);
    assert.doesNotMatch(question.trialQuote, expected.noCostPath);
    assert.match(planReview.entry, expected.plan);
    assert.doesNotMatch(planReview.entry, expected.optional);
  }
});
