import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { compileFunction, runInNewContext } from "node:vm";
import ts from "typescript";

import { kannadaFounderCanvasDraft as prior } from "./kn.mjs";
import { kannadaFounderCanvasQuestionOperatingDraft as draft } from "./kn-question-operating.mjs";

const pin = "709e9b82f0bf94d13a692e7cbc2e90b7611f7347";
const priorPin = "207cadf90240e1bd1c006c6e0848fd027776b182";
const base = "frontend/src/features/founder_canvas/";
const numbersPath = "frontend/src/i18n/localNumbers.ts";
const shellPath = "frontend/src/App.tsx";
const dictionaries = {
  canvas: ["copy.ts", "canvasCopy"], firstCustomer: ["customer-copy.ts", "firstCustomerCopy"],
  writtenQuote: ["written-quote-copy.ts", "writtenQuoteCopy"], planReview: ["plan-review-copy.ts", "planReviewCopy"],
  question: ["business-question-copy.ts", "businessQuestionCopy"], operatingPlan: ["operating-plan-copy.ts", "operatingPlanCopy"],
};
const stable = new Set([shellPath, ...["canvas", "firstCustomer", "writtenQuote", "planReview"].map(scope => base + dictionaries[scope][0])]);
const paths = new Set([numbersPath, shellPath, ...[
  ...Object.values(dictionaries).map(([file]) => file),
  "locale-review/kn.mjs", "model.ts", "customer-model.ts", "business-question-model.ts", "operating-plan-model.ts",
  "question-engine/intake.js", "question-engine/vernacular-clues.js",
  "index.tsx", "customer.tsx", "plan-review.tsx", "business-question.tsx", "operating-plan.tsx",
].map(file => base + file)]);
const repo = realpathSync(fileURLToPath(new URL("../../../../..", import.meta.url)));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
const blankConfig = path.join(git, "copy-review-no-global-config");
if (realpathSync(git) !== git || realpathSync(objects) !== objects ||
    existsSync(path.join(git, "commondir")) || existsSync(path.join(objects, "info", "alternates")) ||
    existsSync(blankConfig)) throw new Error("Expected this project's Git store");
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: blankConfig,
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
function read(file, revision = pin) {
  assert.ok((revision === pin && paths.has(file)) || (revision === priorPin && stable.has(file)), file);
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
function dictionary(scope, revision = pin) {
  const [file, name] = dictionaries[scope];
  const code = read(base + file, revision).trimEnd();
  const lead = "export const " + name + " = ";
  assert.ok(code.startsWith(lead) && code.endsWith(" as const;"));
  return runInNewContext("(" + code.slice(lead.length, -" as const;".length) + ")", {}, { timeout: 1000 });
}
function load(file, deps = {}) {
  const { outputText, diagnostics } = ts.transpileModule(read(file), {
    fileName: file, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  assert.deepEqual(diagnostics, []);
  const out = {};
  compileFunction(outputText, ["exports", "require"], { filename: file })(out, specifier => {
    assert.ok(Object.hasOwn(deps, specifier), "Unexpected dependency " + specifier);
    return deps[specifier];
  });
  return out;
}

const keys = obj => Object.keys(obj).sort();
const { canvasDelta, customerDelta, question, operatingPlan } = draft.copies;
const view = read(base + "index.tsx");
const customerView = read(base + "customer.tsx");
const planView = read(base + "plan-review.tsx");
const questionView = read(base + "business-question.tsx");
const opView = read(base + "operating-plan.tsx");
const numbers = load(numbersPath);
const model = load(base + "model.ts", { "../../i18n/localNumbers.ts": numbers });
const deps = { "./model.ts": model };
const customer = load(base + "customer-model.ts", deps);
const operations = load(base + "operating-plan-model.ts", deps);
const questions = load(base + "business-question-model.ts", deps);
const clues = load(base + "question-engine/vernacular-clues.js");
const { founderQuestionIntake } = load(base + "question-engine/intake.js", { "./vernacular-clues.js": clues });
const locales = ["en", "hi", "te"];

test("54 exact current React delta keys: existing 142 Kannada keys and source strings stay intact", () => {
  assert.equal(draft.locale, "kn");
  assert.equal(draft.localeName, "ಕನ್ನಡ");
  assert.equal(draft.sourceRevision, pin);
  assert.equal(draft.priorRevision, priorPin);
  assert.equal(prior.sourceRevision, priorPin);
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.equal(draft.scope, "react_founder_canvas_question_operating_and_two_copy_additions_only");
  const baseFile = readFileSync(new URL("./kn.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.equal(baseFile, read(base + "locale-review/kn.mjs").replace(/\r\n/g, "\n"));
  assert.deepEqual(keys(draft.copies), ["canvasDelta", "customerDelta", "operatingPlan", "question"]);
  const baseCount = Object.values(prior.copies).reduce((sum, table) => sum + keys(table).length, 0);
  const deltaCount = Object.values(draft.copies).reduce((sum, table) => sum + keys(table).length, 0);
  assert.deepEqual([baseCount, deltaCount, baseCount + deltaCount], [142, 54, 196]);
  function homeLabel(revision) {
    const shell = read(shellPath, revision);
    return shell.slice(shell.indexOf('{canvasLocale === "te" ?'), shell.indexOf("</button>", shell.indexOf('data-testid="open-founder-canvas"')));
  }
  assert.equal(homeLabel(pin), homeLabel(priorPin));
  for (const [scope, added] of [
    ["canvas", canvasDelta], ["firstCustomer", customerDelta], ["writtenQuote", {}], ["planReview", {}],
  ]) {
    const old = dictionary(scope, priorPin);
    const latest = dictionary(scope);
    for (const locale of locales) {
      assert.deepEqual(keys(old[locale]), keys(prior.copies[scope]));
      assert.deepEqual(keys(latest[locale]).filter(key => !Object.hasOwn(old[locale], key)), keys(added));
      for (const key of keys(old[locale])) assert.equal(latest[locale][key], old[locale][key], locale + "/" + scope + "/" + key);
    }
  }
  assert.deepEqual(keys(canvasDelta), ["costRowFor"]);
  assert.deepEqual(keys(customerDelta), ["reviewAgain"]);
  const kn = /\p{Script=Kannada}/u;
  for (const [scope, surface, expected, exact] of [
    ["canvasDelta", "canvas", 1, false], ["customerDelta", "firstCustomer", 1, false],
    ["question", "question", 23, true], ["operatingPlan", "operatingPlan", 29, true],
  ]) {
    const original = dictionary(surface);
    const local = draft.copies[scope];
    assert.equal(keys(local).length, expected);
    assert.deepEqual(keys(original), locales);
    for (const [key, text] of Object.entries(local)) {
      assert.ok(text && text.trim() === text && kn.test(text), key);
      const tokens = key === "costRowFor" ? ["{n}"] : [];
      assert.deepEqual(text.match(/\{[^}]*\}/gu) ?? [], tokens);
      const prose = text.replace("{n}", "");
      assert.ok([...prose].filter(char => /\p{Letter}/u.test(char)).every(char => kn.test(char)), key);
      assert.doesNotMatch(prose, /[{}]|\uFFFD|\?\?\?|%[ds]/u, key);
      for (const lang of locales) {
        assert.equal(typeof original[lang][key], "string", key);
        assert.notEqual(text, original[lang][key], key);
        assert.deepEqual(original[lang][key].match(/\{[^}]*\}/gu) ?? [], tokens);
        if (exact) assert.deepEqual(keys(original[lang]), keys(local));
      }
      assert.deepEqual(draft.lookup(scope, key), { status: "draft_text", text });
    }
  }
});

test("the cost label preserves the same literal token and customer re-review needs a fresh check", () => {
  assert.match(view, /c\.costRowFor\.replace\("\{n\}", quantity\.text\)/u);
  assert.match(view, /lineResult\.paise === null \? c\[lineResult\.missing \?\? "amountMissing"\]/u);
  assert.equal(canvasDelta.costRowFor.replace("{n}", "003"), "ಒಟ್ಟು (003 ಘಟಕಗಳಿಗೆ)");
  assert.equal(canvasDelta.costRowFor.replace("{n}", "೦೦೩"), "ಒಟ್ಟು (೦೦೩ ಘಟಕಗಳಿಗೆ)");
  assert.equal(numbers.exactNumber({ text: "೦೦೩", locale: "kn" }, "quantity").value, 3);
  assert.equal(model.exactNumber({ text: "೦೦೩", locale: "en" }, "quantity").status, "invalid");
  assert.match(customerView, /draft\.reviewAgain && <p[^>]+>\{c\.reviewAgain\}/u);
  assert.match(customerDelta.reviewAgain, /ಪ್ರಯತ್ನ ಅಥವಾ ಖರೀದಿಸುವವರ ಗುಂಪು ಬದಲಾಗಿದೆ.+ಮತ್ತೆ ನೋಡಿ/u);
  const input = { idea: "ಕಾಗದದ ಚೀಲ", trial: "ಒಂದು ಮಾದರಿ ತೋರಿಸಿ", buyer: "ಕಲ್ಪಿತ ಗುಂಪು" };
  let d = customer.openCustomerDraft(input, null);
  d = customer.editCustomerField(d, "watch", "ಏನು ಕೇಳುತ್ತಾರೆ ಎಂದು ನೋಡಿ");
  d = customer.editCustomerField(d, "signal", "ಮಾದರಿ ಯಾವುದಕ್ಕೆಂದು ಹೇಳುತ್ತಾರೆ");
  const confirmed = customer.confirmCustomerPlan(d);
  assert.equal(confirmed.ok, true);
  const changed = customer.openCustomerDraft({ ...input, buyer: "ಬೇರೆ ಕಲ್ಪಿತ ಗುಂಪು" }, confirmed.draft);
  assert.equal(changed.reviewAgain, true);
  assert.equal(changed.plan, null);
});

test("typed-question bindings preserve explicit choice, offline uncertainty, and no price or buyer claim", () => {
  assert.deepEqual([...new Set([...questionView.matchAll(/\bc\.(\w+)/gu)].map(([, key]) => key)
    .concat(["firstCustomer", "assumptionEstimate", "mixed", "unrelated", "evidence"]))].sort(), keys(question));
  assert.match(view, /!hideAmounts && <FounderBusinessQuestion/u);
  assert.match(questionView, /<textarea[\s\S]+?maxLength=\{founderQuestionLimit\}/u);
  assert.match(questionView, /aria-describedby=\{id\("hint"\) \+ \(guide\?\.kind === "blocked" \? " " \+ id\("error"\) : ""\)\}/u);
  assert.match(questionView, /if \(guide\?\.kind === "blocked"\) input\.current\?\.focus\(\);\s*else if \(guide\) outcome\.current\?\.focus\(\)/u);
  assert.match(questionView, /onClick=\{\(\) => \{ onChange\(""\); input\.current\?\.focus\(\); \}\}/u);
  assert.match(questionView, /next && !needsIdea && <button type="button"[^>]+onClick=\{onFollow\}/u);
  assert.match(question.note, /ನಿಜವಾದ ಹೆಸರು, ಸಂಪರ್ಕದ ವಿವರ ಅಥವಾ ಪೂರ್ಣ ವಿಳಾಸ ಬೇಡ/u);
  assert.match(question.notAnswer, /ಅಭ್ಯಾಸಕ್ಕೆ ಒಂದು ಸಲಹೆ ಮಾತ್ರ.+ಉತ್ತರವಲ್ಲ/u);
  assert.match(question.evidence, /ಈಗಿನ, ಪರಿಶೀಲಿಸಿದ ಮಾಹಿತಿ ಬೇಕು/u);
  assert.match(question.firstCustomer, /ಖರೀದಿಸುವವರನ್ನು ಹುಡುಕಿಕೊಡುವುದಿಲ್ಲ/u);
  assert.match(question.writtenQuoteTerms, /ಈಗಿನ ಸ್ಥಳೀಯ ಬೆಲೆ ಹೇಳಲು ಆಗುವುದಿಲ್ಲ.+ಖಚಿತಪಡಿಸಿದ ಬೆಲೆ ಎಂದುಕೊಳ್ಳಬೇಡಿ/u);
  assert.match(question.trialQuote, /ಮೊದಲು ಖರ್ಚುಗಳನ್ನು ಬರೆಯಬೇಕಿಲ್ಲ/u);
  assert.equal(questions.founderQuestionLimit, 300);
  const guide = typed => questions.guideFounderQuestion({
    idea: "ಕಾಗದದಿಂದ ಸಣ್ಣ ಹಿಡಿಕೆ ತಯಾರಿಸುವುದು", buyer: "", question: typed, locale: "en",
  }, founderQuestionIntake);
  assert.equal(guide("What are the current local prices for sample packs?").kind, "localPriceUnavailable");
  assert.deepEqual(guide("sample@example.invalid"), { kind: "blocked", issue: "private" });
  const heldOut = "ಕಾಗದದ ಅಂಚನ್ನು ಒಳಕ್ಕೆ ಮಡಚಿದರೆ ಚೆನ್ನಾಗಿರುತ್ತದಾ?";
  assert.equal(guide(heldOut).kind, "cannotAnswerOffline");
  assert.equal(guide(heldOut).question, heldOut);
});

test("operating review distinguishes optional places, missing details, stale checks, skip and real completion", () => {
  const direct = [...opView.matchAll(/\bc\.(\w+)/gu), ...(view + planView).matchAll(/\boperatingCopy\.(\w+)/gu)]
    .map(([, key]) => key);
  const dynamic = [...operations.operatingFields, "missing_step", "interruption_needed", "scope_unavailable",
    "scope_changed", "skipped", "unknown_field", "notStarted", "unchecked"];
  assert.deepEqual([...new Set([...direct, ...dynamic])].sort(), keys(operatingPlan));
  assert.match(opView, /"aria-describedby": \[formatArea && id\("area-help"\), error && id\(key \+ "-error"\)/u);
  assert.match(opView, /\? canvasCopy\[locale\]\[reason\] : c\[reason\]/u);
  assert.match(opView, /if \(reviewed\) title\.current\?\.focus\(\)/u);
  assert.match(opView, /id\("prepare"\)\)\?\.focus\(\)/u);
  assert.match(opView, /onChange\(skipOperatingPlan\(draft\)\);\s*onBack\(\)/u);
  assert.match(view, /data-testid=\{id\("reset"\)\} onClick=\{clear\}/u);
  assert.match(view, /setOperatingDraft\(null\)/u);
  assert.match(planView, /operatingCopy\[operatingStatus\]/u);
  assert.match(operatingPlan.note, /ಕಲ್ಪಿತ ಅಭ್ಯಾಸ ಮಾತ್ರ.+ಮಾಡಿಲ್ಲ, ಏನನ್ನೂ ಕಳುಹಿಸಿಲ್ಲ ಅಥವಾ ಕೊಟ್ಟಿಲ್ಲ/u);
  assert.match(operatingPlan.areaHelp, /ಹೆಸರೂ, ವಿಳಾಸ ಅಥವಾ ಪಿನ್ ಕೋಡ್ ಬೇಡ.+ಬೇರೆಬೇರೆಯಾಗಿರಬಹುದು/u);
  assert.match(operatingPlan.self_reviewed, /ನೀವೇ ಯೋಜನೆಯನ್ನು ನೋಡಿದ್ದೀರಿ.+ಮುಗಿದಿದೆ ಎಂದು ಗುರುತಿಸಿಲ್ಲ/u);
  assert.notEqual(operatingPlan.workArea, operatingPlan.handoverArea);
  assert.equal(new Set([operatingPlan.notSet, operatingPlan.notStarted, operatingPlan.unchecked,
    operatingPlan.self_reviewed, operatingPlan.skipped]).size, 5);
  const scope = { idea: "ಹಳೆಯ ಬಟ್ಟೆಯಿಂದ ಚೀಲ", trial: "ಮಡಚಿ ತೋರಿಸಿ", revision: 0 };
  const blank = operations.openOperatingPlan(scope);
  assert.equal(operations.reviewOperatingPlan(scope, blank).issue.reason, "missing_step");
  let d = operations.editOperatingField(blank, "prepare", "ಬಟ್ಟೆಯನ್ನು ಅಳತೆ ಮಾಡಿ ಇಡಿ").draft;
  d = operations.editOperatingField(d, "response", "ಬೇರೆ ಸಮಯ ನೋಡಿ").draft;
  assert.equal(operations.reviewOperatingPlan(scope, d).issue.reason, "interruption_needed");
  d = operations.editOperatingField(d, "interruption", "ಸಮಯ ಸಿಗಲಿಲ್ಲ").draft;
  d = operations.editOperatingField(d, "workArea", "ಕಲ್ಪಿತ ಮಾರುಕಟ್ಟೆ").draft;
  const reviewed = operations.reviewOperatingPlan(scope, d);
  assert.equal(reviewed.draft.status, "self_reviewed");
  assert.deepEqual(reviewed.draft.review.areas, { work: "ಕಲ್ಪಿತ ಮಾರುಕಟ್ಟೆ", handover: null });
  assert.equal(operations.reviewOperatingPlan({ ...scope, revision: 1 }, reviewed.draft).issue.reason, "scope_changed");
  assert.equal(operations.skipOperatingPlan(reviewed.draft).review, null);
  assert.ok(Object.values(operations.clearOperatingPlan(reviewed.draft).fields).every(text => text === ""));
});

test("the Kannada delta is inert, and rejects cross-dictionary, inherited and missing keys without fallback", () => {
  assert.deepEqual(keys(draft), ["copies", "locale", "localeName", "lookup", "priorRevision", "scope", "sourceRevision", "status"]);
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copies) && Object.values(draft.copies).every(Object.isFrozen));
  const unavailable = { status: "unavailable", text: null };
  for (const args of [["canvasDelta", "format"], ["operatingPlan", "constructor"], ["operatingPlan", "completed"],
    ["question", null], ["__proto__", "toString"], [null, "title"]]) assert.deepEqual(draft.lookup(...args), unavailable);
  assert.equal(model.isCanvasLocale("kn"), false);
  assert.doesNotMatch(view + customerView + questionView + opView + planView,
    /\blocale-review\b|\bkannadaFounderCanvasQuestionOperatingDraft\b|\bplaceholder\s*[:=]/u);
});
