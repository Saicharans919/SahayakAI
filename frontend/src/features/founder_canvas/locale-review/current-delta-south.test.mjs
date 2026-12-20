import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

import { currentDeltaSouth as draft } from "./current-delta-south.mjs";
import { tamilFounderCanvasOperatingDraft as tamil } from "./ta-operating-plan.mjs";
import { kannadaFounderCanvasQuestionOperatingDraft as kannada } from "./kn-question-operating.mjs";
import { malayalamFounderCanvasDraft as malayalam } from "./ml.mjs";
import { marathiFounderCanvasDraft as marathi } from "./mr.mjs";

const folder = "frontend/src/features/founder_canvas/";
const expected = {
  question: {
    file: "business-question-copy.ts", binding: "businessQuestionCopy",
    before: "6ef5966fed6c41f5518a76f1d7388d3b526aa517", pin: "0ce896aff62d45b9e93f75e393b15961044b07a6",
    keys: ["trialOperating"],
  },
  firstCustomer: {
    file: "customer-copy.ts", binding: "firstCustomerCopy",
    before: "f4b1af81771639edd7975f7773c6df681d470f95", pin: "25210330c947730a3ab166e8d419d320b1470eac",
    keys: ["decisionPrompt", "changeOneThing", "notSure", "pause", "notSureNext", "pauseNext"],
  },
  writtenQuote: {
    file: "written-quote-copy.ts", binding: "writtenQuoteCopy",
    before: "d411739851ca7f70eda5a7c8341ded6d640b44ad", pin: "158666a5a10984b1897f7a8ef590e8a39c4da551",
    keys: ["pairStart", "pairNote", "pairA", "pairB", "pairNext", "pairCheck", "pairClear", "pairTie", "pairExpired"],
  },
};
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
function readPinned({ before, pin, file }, prior) {
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob",
    (prior ? before : pin) + ":" + folder + file], { cwd: repo, env, encoding: "utf8", maxBuffer: 120_000 });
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
function readDictionary(entry, prior) {
  const source = ts.createSourceFile(entry.file, readPinned(entry, prior), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  assert.deepEqual(source.parseDiagnostics, []);
  assert.equal(source.statements.length, 1);
  const [statement] = source.statements;
  assert.ok(ts.isVariableStatement(statement));
  assert.ok(statement.modifiers.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword));
  assert.equal(statement.declarationList.declarations.length, 1);
  const [declaration] = statement.declarationList.declarations;
  assert.ok(ts.isIdentifier(declaration.name));
  assert.equal(declaration.name.text, entry.binding);
  assert.ok(ts.isAsExpression(declaration.initializer));
  return record(declaration.initializer.expression, locale => record(locale, value => {
    assert.ok(ts.isStringLiteral(value));
    return value.text;
  }));
}

const keys = mapping => Object.keys(mapping).sort();
const scripts = {
  ta: /\p{Script=Tamil}/u, kn: /\p{Script=Kannada}/u,
  ml: /\p{Script=Malayalam}/u, mr: /\p{Script=Devanagari}/u,
};
const base = { ta: tamil, kn: kannada, ml: malayalam, mr: marathi };
const neutral = {
  ta: { optional: /விரும்பினால்/u, uncertain: /முடிவு செய்யவில்லை/u, pause: /வேண்டியதில்லை/u,
    madeUp: /கற்பனை/u, unverified: /சரிபார்க்கவில்லை/u, expired: /தேதி கடந்துவிட்டது/u, equal: /சமம்/u },
  kn: { optional: /ಬೇಕಿದ್ದರೆ/u, uncertain: /ತೀರ್ಮಾನಿಸಿಲ್ಲ/u, pause: /ಮಾಡಬೇಕಾಗಿಲ್ಲ/u,
    madeUp: /ಕಲ್ಪಿತ/u, unverified: /ಖಚಿತಪಡಿಸುವುದಿಲ್ಲ/u, expired: /ದಿನಾಂಕ ಕಳೆದಿದೆ/u, equal: /ಸಮವಾಗಿವೆ/u },
  ml: { optional: /വേണമെങ്കിൽ/u, uncertain: /തീരുമാനിച്ചിട്ടില്ല/u, pause: /ചെയ്യേണ്ടതില്ല/u,
    madeUp: /സങ്കൽപ്പ/u, unverified: /ശരിവയ്ക്കുന്നില്ല/u, expired: /തീയതി കഴിഞ്ഞു/u, equal: /തുല്യമാണ്/u },
  mr: { optional: /हवं तर/u, uncertain: /ठरलेलं नाही/u, pause: /गरज नाही/u,
    madeUp: /(?:कल्पन|काल्पनिक)/u, unverified: /खात्री होत नाही/u, expired: /तारीख उलटली/u, equal: /सारख्या/u },
};
const literalTokens = { pairA: ["A"], pairB: ["B"], pairNext: ["B"] };
const prohibitedMarker = /[{}<>\uFFFD\u202A-\u202E\u2066-\u2069]|%[ds]|\?{3}|\b(?:TODO|TBD|placeholder)\b|\p{Number}/iu;

test("pins only the exact 1 + 6 + 9 added active keys, without changing any earlier binding", () => {
  for (const { keys: additions, ...entry } of Object.values(expected)) {
    const before = readDictionary(entry, true);
    const pinned = readDictionary(entry, false);
    assert.deepEqual(keys(before), ["en", "hi", "te"]);
    assert.deepEqual(keys(pinned), ["en", "hi", "te"]);
    for (const locale of keys(pinned)) {
      assert.deepEqual(keys(pinned[locale]).filter(key => !Object.hasOwn(before[locale], key)), [...additions].sort());
      for (const [key, text] of Object.entries(before[locale])) assert.equal(pinned[locale][key], text, locale + "/" + key);
      for (const key of additions) {
        assert.notEqual(pinned[locale][key], "");
        assert.doesNotMatch(pinned[locale][key], prohibitedMarker);
        assert.deepEqual(pinned[locale][key].match(/\b[AB]\b/g) ?? [], literalTokens[key] ?? []);
      }
    }
  }
});

test("four inactive drafts have exactly the new keys, all frozen and in their own scripts except fixed A/B markers", () => {
  assert.ok(Object.isFrozen(draft));
  assert.deepEqual(keys(draft), ["kn", "ml", "mr", "ta"]);
  for (const [locale, sets] of Object.entries(draft)) {
    const ownScript = scripts[locale];
    assert.ok(Object.isFrozen(sets), locale);
    assert.deepEqual(keys(sets), keys(expected));
    let count = 0;
    for (const [surface, set] of Object.entries(sets)) {
      assert.ok(Object.isFrozen(set), locale + "/" + surface);
      assert.deepEqual(keys(set), [...expected[surface].keys].sort());
      for (const [key, text] of Object.entries(set)) {
        assert.ok(typeof text === "string" && text.trim() === text && ownScript.test(text), locale + "/" + key);
        assert.doesNotMatch(text, prohibitedMarker, locale + "/" + key);
        assert.deepEqual(text.match(/[A-Za-z]/g) ?? [], literalTokens[key] ?? [], locale + "/" + key);
        const localLetters = [...text].filter(char => /\p{Letter}/u.test(char) && !/[AB]/u.test(char));
        assert.ok(localLetters.length && localLetters.every(char => ownScript.test(char)), locale + "/" + key);
      }
      count += keys(set).length;
    }
    assert.equal(count, 16);
  }
});

test("trial cue uses the existing named step; choices remain optional, uncertain or paused; pair language stays fictional", () => {
  for (const [locale, { question, firstCustomer, writtenQuote }] of Object.entries(draft)) {
    const knownEntry = base[locale].copies.operatingPlan.entry.split(" (")[0];
    const meaning = neutral[locale];
    assert.ok(question.trialOperating.includes("«" + knownEntry + "»"), locale);
    assert.match(firstCustomer.decisionPrompt, meaning.optional);
    assert.match(firstCustomer.notSure, meaning.uncertain);
    assert.match(firstCustomer.notSureNext, meaning.uncertain);
    assert.match(firstCustomer.pauseNext, meaning.pause);
    assert.notEqual(firstCustomer.notSure, firstCustomer.pause);
    assert.match(writtenQuote.pairStart, meaning.madeUp);
    assert.match(writtenQuote.pairNote, meaning.madeUp);
    assert.match(writtenQuote.pairNote, meaning.unverified);
    assert.match(writtenQuote.pairExpired, meaning.expired);
    assert.match(writtenQuote.pairTie, meaning.equal);
  }
});
