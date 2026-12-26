import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

import { writerDeltaSouth as draft } from "./writer-delta-south.mjs";

const folder = "frontend/src/features/founder_canvas/";
const prior = "5ac0993e505fe1f28ef55759e3cfdca383fef536";
const soloPin = "82c26e9220a1da9a4327bf6c2a8ba16369ac4f7a";
const writerPin = "b358dce480dd424942a7e91d3d0871fced02ab66";
const writerKeys = [
  "writerHelpOpen", "writerHelpPrompt", "writerHelpLooking", "writerHelpExisting", "writerHelpUnsure",
  "writerHelpLookingNote", "writerHelpExistingNote", "writerHelpUnsureNote",
].sort();
const keys = value => Object.keys(value).sort();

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
function readPin(pin, file) {
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", pin + ":" + folder + file],
    { cwd: repo, env, encoding: "utf8", maxBuffer: 120_000 });
}
function record(node, readValue) {
  assert.ok(ts.isObjectLiteralExpression(node));
  const values = Object.create(null);
  for (const property of node.properties) {
    assert.ok(ts.isPropertyAssignment(property) && ts.isIdentifier(property.name));
    const key = property.name.text;
    assert.ok(!Object.hasOwn(values, key), key);
    values[key] = readValue(property.initializer);
  }
  return values;
}
function copyAt(pin, file, binding) {
  const source = ts.createSourceFile(file, readPin(pin, file), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  assert.deepEqual(source.parseDiagnostics, []);
  assert.equal(source.statements.length, 1);
  const [statement] = source.statements;
  assert.ok(ts.isVariableStatement(statement) && statement.modifiers.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword));
  assert.equal(statement.declarationList.declarations.length, 1);
  const [declaration] = statement.declarationList.declarations;
  assert.ok(ts.isIdentifier(declaration.name) && ts.isAsExpression(declaration.initializer));
  assert.equal(declaration.name.text, binding);
  const dictionaries = record(declaration.initializer.expression, locale => record(locale, value => {
    assert.ok(ts.isStringLiteral(value));
    return value.text;
  }));
  assert.deepEqual(keys(dictionaries), ["en", "hi", "te"]);
  return dictionaries;
}
const prohibitedMarker = /[\p{Number}\p{C}{}<>]|\uFFFD|%[ds]|\?{3}|\b(?:TODO|TBD|placeholder)\b/iu;
function literalCopy(text, label, locale) {
  assert.ok(typeof text === "string" && text.length && text === text.trim(), label);
  // Existing pinned Telugu copy uses a non-joiner for valid script shaping.
  assert.doesNotMatch(locale === "te" ? text.replaceAll("\u200C", "") : text, prohibitedMarker, label);
}

test("actual active copy pins add exactly eight writer keys and revise only the existing noSpend value", () => {
  const questionBefore = copyAt(soloPin, "business-question-copy.ts", "businessQuestionCopy");
  const questionAfter = copyAt(writerPin, "business-question-copy.ts", "businessQuestionCopy");
  const customerBefore = copyAt(prior, "customer-copy.ts", "firstCustomerCopy");
  const customerAfter = copyAt(soloPin, "customer-copy.ts", "firstCustomerCopy");
  assert.deepEqual(copyAt(writerPin, "customer-copy.ts", "firstCustomerCopy"), customerAfter);
  for (const locale of keys(questionBefore)) {
    assert.deepEqual(keys(questionAfter[locale]).filter(key => !Object.hasOwn(questionBefore[locale], key)), writerKeys);
    for (const key of keys(questionBefore[locale])) assert.equal(questionAfter[locale][key], questionBefore[locale][key], locale + "/" + key);
    assert.deepEqual(keys(customerAfter[locale]), keys(customerBefore[locale]));
    assert.deepEqual(keys(customerAfter[locale]).filter(key => customerAfter[locale][key] !== customerBefore[locale][key]), ["noSpend"]);
    for (const key of writerKeys) literalCopy(questionAfter[locale][key], locale + "/" + key, locale);
    literalCopy(customerAfter[locale].noSpend, locale + "/noSpend", locale);
  }
  assert.match(customerAfter.en.noSpend, /one sentence.*quick sketch.*on your own.*choose a buyer, buy anything or send a message/u);
});

test("pins the genuine blank-editor, no-fill wording aid and the existing solo rehearsal binding", () => {
  const view = readPin(writerPin, "business-question.tsx");
  const parts = view.split("function CustomerQuestionWritingHelp(");
  assert.equal(parts.length, 2);
  const tips = parts[1].split("export function FounderBusinessQuestion(")[0];
  assert.match(tips, /type="button"/u);
  assert.match(tips, /type="radio"/u);
  assert.match(tips, /useState<WriterRole \| null>\(null\)/u);
  for (const key of writerKeys) assert.ok(tips.includes("c." + key), key);
  assert.doesNotMatch(tips, /onCheck|onFollow|setQuestion|<textarea|<a\b|fetch\(/u);
  assert.match(view, /open && value === "" && guide === null && writerHelpRevision !== undefined/u);
  const customerView = readPin(soloPin, "customer.tsx");
  assert.match(customerView, /\{c\.noSpend\}/u);
  assert.match(customerView, /\{noSpendRehearsal\("h3"\)\}/u);
});

const boundaries = {
  ta: { script: /\p{Script=Tamil}/u, existing: /ஏற்கெனவே வந்த ஆர்டரை/u, private: /தனிப்பட்ட விவரங்களைச் சேர்க்காமல்/u,
    leave: /காலியாக விடலாம்/u, form: /ஒரு வாக்கியத்தில்.*படம்/u, solo: /தனியாகவே/u,
    noAction: /வாங்குபவரைத் தேர்ந்தெடுக்கவோ, எதையும் வாங்கவோ, யாருக்கும் செய்தி அனுப்பவோ வேண்டியதில்லை/u },
  kn: { script: /\p{Script=Kannada}/u, existing: /ಈಗಾಗಲೇ ಬಂದ ಆರ್ಡರ್/u, private: /ವೈಯಕ್ತಿಕ ವಿವರಗಳನ್ನು ಕೊಡದೆ/u,
    leave: /ಖಾಲಿ ಬಿಡಬಹುದು/u, form: /ಒಂದು ವಾಕ್ಯದಲ್ಲಿ.*ಚಿತ್ರ/u, solo: /ನೀವೇ ಮಾಡಬಹುದು/u,
    noAction: /ಕೊಳ್ಳುವವರನ್ನು ಆರಿಸಬೇಕಿಲ್ಲ, ಏನನ್ನೂ ಕೊಳ್ಳಬೇಕಿಲ್ಲ, ಯಾರಿಗೂ ಸಂದೇಶ ಕಳಿಸಬೇಕಿಲ್ಲ/u },
  ml: { script: /\p{Script=Malayalam}/u, existing: /ഇതിനകം കിട്ടിയ ഒരു ഓർഡറിനെ/u, private: /സ്വകാര്യ വിവരങ്ങൾ ചേർക്കാതെ/u,
    leave: /ഒഴിച്ചിടാം/u, form: /ഒരു വാക്യത്തിൽ.*ചിത്രം/u, solo: /ഒറ്റയ്ക്ക് ചെയ്യാം/u,
    noAction: /വാങ്ങുന്നയാളെ തിരഞ്ഞെടുക്കേണ്ടതില്ല.*ഒന്നും വാങ്ങുകയോ ആർക്കെങ്കിലും സന്ദേശം അയയ്ക്കുകയോ വേണ്ട/u },
  mr: { script: /\p{Script=Devanagari}/u, existing: /आधीच आलेल्या ऑर्डर/u, private: /वैयक्तिक माहिती न देता/u,
    leave: /रिकामं ठेवू शकता/u, form: /एका वाक्यात.*चित्र/u, solo: /स्वतःच करू शकता/u,
    noAction: /ग्राहक निवडायची, काही विकत घ्यायची किंवा कुणाला संदेश पाठवायची गरज नाही/u },
};

test("only the four inactive own-script deltas exist, with exact keys and no fallbacks or placeholders", () => {
  assert.ok(Object.isFrozen(draft));
  assert.deepEqual(keys(draft), keys(boundaries));
  for (const [locale, surfaces] of Object.entries(draft)) {
    assert.ok(Object.isFrozen(surfaces));
    assert.deepEqual(keys(surfaces), ["firstCustomer", "question"]);
    assert.deepEqual(keys(surfaces.question), writerKeys);
    assert.deepEqual(keys(surfaces.firstCustomer), ["noSpend"]);
    for (const [surface, strings] of Object.entries(surfaces)) {
      assert.ok(Object.isFrozen(strings));
      for (const [key, text] of Object.entries(strings)) {
        const label = locale + "/" + surface + "/" + key;
        literalCopy(text, label, locale);
        const letters = [...text].filter(char => /[\p{Letter}\p{Mark}]/u.test(char));
        assert.ok(letters.length && letters.every(char => boundaries[locale].script.test(char)), label);
      }
    }
  }
});

test("the wording distinguishes an existing order, leaving the editor blank, and solo rehearsal without buyer, purchase or message", () => {
  for (const [locale, { question, firstCustomer }] of Object.entries(draft)) {
    const expected = boundaries[locale];
    assert.equal(new Set([question.writerHelpLooking, question.writerHelpExisting, question.writerHelpUnsure]).size, 3);
    assert.match(question.writerHelpExisting, expected.existing);
    assert.match(question.writerHelpExistingNote, expected.private);
    assert.match(question.writerHelpUnsureNote, expected.leave);
    assert.match(firstCustomer.noSpend, expected.form);
    assert.match(firstCustomer.noSpend, expected.solo);
    assert.match(firstCustomer.noSpend, expected.noAction);
  }
});
