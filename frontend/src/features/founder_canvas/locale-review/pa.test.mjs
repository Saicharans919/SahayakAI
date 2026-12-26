import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { compileFunction, runInNewContext } from "node:vm";
import ts from "typescript";

import { punjabiFounderCanvasDraft as draft } from "./pa.mjs";

const pin = "709e9b82f0bf94d13a692e7cbc2e90b7611f7347";
const base = "frontend/src/features/founder_canvas/";
const shellPath = "frontend/src/App.tsx";
const numbersPath = "frontend/src/i18n/localNumbers.ts";
const scopes = {
  canvas: ["copy.ts", "canvasCopy", 57],
  firstCustomer: ["customer-copy.ts", "firstCustomerCopy", 18],
  writtenQuote: ["written-quote-copy.ts", "writtenQuoteCopy", 44],
  planReview: ["plan-review-copy.ts", "planReviewCopy", 24],
  question: ["business-question-copy.ts", "businessQuestionCopy", 23],
  operatingPlan: ["operating-plan-copy.ts", "operatingPlanCopy", 29],
};
const paths = new Set([shellPath, numbersPath, ...[
  ...Object.values(scopes).map(([file]) => file),
  "model.ts", "customer-model.ts", "written-quote-model.ts", "plan-review-model.ts",
  "business-question-model.ts", "operating-plan-model.ts", "question-engine/intake.js", "question-engine/vernacular-clues.js",
  "index.tsx", "customer.tsx", "written-quote.tsx", "plan-review.tsx", "business-question.tsx", "operating-plan.tsx",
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
function read(file) {
  assert.ok(paths.has(file), file);
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", pin + ":" + file],
    { cwd: repo, env, encoding: "utf8", maxBuffer: 200_000 });
}
function dictionary(file, name) {
  const body = read(base + file).trimEnd();
  const prefix = "export const " + name + " = ";
  assert.ok(body.startsWith(prefix) && body.endsWith(" as const;"));
  return runInNewContext("(" + body.slice(prefix.length, -" as const;".length) + ")", {}, { timeout: 1000 });
}
function load(file, deps = {}) {
  const { outputText, diagnostics } = ts.transpileModule(read(file), {
    fileName: file, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  assert.deepEqual(diagnostics, []);
  const out = {};
  compileFunction(outputText, ["exports", "require"], { filename: file })(out, specifier => {
    assert.ok(Object.hasOwn(deps, specifier), specifier);
    return deps[specifier];
  });
  return out;
}

const keys = table => Object.keys(table).sort();
const { host, canvas, firstCustomer, writtenQuote, planReview, question, operatingPlan } = draft.copies;
const shell = read(shellPath);
const view = read(base + "index.tsx");
const customerView = read(base + "customer.tsx");
const quoteView = read(base + "written-quote.tsx");
const planView = read(base + "plan-review.tsx");
const questionView = read(base + "business-question.tsx");
const opView = read(base + "operating-plan.tsx");
const numbers = load(numbersPath);
const model = load(base + "model.ts", { "../../i18n/localNumbers.ts": numbers });
const deps = { "./model.ts": model };
const customers = load(base + "customer-model.ts", deps);
const quotes = load(base + "written-quote-model.ts", deps);
const plan = load(base + "plan-review-model.ts", { ...deps, "./customer-model.ts": customers });
const questions = load(base + "business-question-model.ts", deps);
const operations = load(base + "operating-plan-model.ts", deps);
const clues = load(base + "question-engine/vernacular-clues.js");
const { founderQuestionIntake } = load(base + "question-engine/intake.js", { "./vernacular-clues.js": clues });
const n = (text, locale = "en") => ({ text, locale });

test("196 exact pinned React copy keys, with Gurmukhi Punjabi and exact tokens", () => {
  const gurmukhi = /\p{Script=Gurmukhi}/u;
  assert.equal(draft.locale, "pa");
  assert.equal(draft.localeName, "ਪੰਜਾਬੀ");
  assert.equal(draft.sourceRevision, pin);
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.equal(draft.scope, "react_founder_canvas_intake_customer_cost_quote_plan_question_and_operating_copy_only");
  assert.equal(draft.numberExampleScope, "ascii_examples_only");
  assert.deepEqual(keys(draft.copies), [...Object.keys(scopes), "host"].sort());
  let total = 0;
  for (const [scope, [file, binding, count]] of Object.entries(scopes)) {
    const current = dictionary(file, binding);
    const localized = draft.copies[scope];
    assert.deepEqual(keys(current), ["en", "hi", "te"]);
    assert.equal(keys(localized).length, count);
    for (const [locale, original] of Object.entries(current)) {
      assert.deepEqual(keys(original), keys(localized), scope + "/" + locale);
      for (const [key, text] of Object.entries(localized)) {
        const placeholders = key === "costRowFor" && scope === "canvas" ? ["{n}"] : [];
        const prose = text.replace("{n}", "");
        assert.ok(text && text.trim() === text && gurmukhi.test(prose), scope + "/" + key);
        assert.ok([...prose].filter(ch => /\p{Letter}/u.test(ch)).every(ch => gurmukhi.test(ch)), scope + "/" + key);
        assert.doesNotMatch(prose, /[{}]|\uFFFD|\?\?\?|%[ds]|\b(?:TODO|placeholder|TBD)\b/iu, key);
        assert.deepEqual(text.match(/\{[^}]*\}/gu) ?? [], placeholders);
        assert.deepEqual(original[key].match(/\{[^}]*\}/gu) ?? [], placeholders);
        assert.notEqual(text, original[key], scope + "/" + key + "/" + locale);
        assert.deepEqual(draft.lookup(scope, key), { status: "draft_text", text });
      }
    }
    total += count;
  }
  assert.deepEqual(keys(host), ["openFounderCanvas"]);
  assert.equal(host.openFounderCanvas, canvas.title);
  assert.match(shell, /data-testid="open-founder-canvas"[\s\S]+?"Try a small business plan"/u);
  assert.equal(total + keys(host).length, 196);
});

test("actual React labels, keyboard modes, error focus and explicit follow-up controls are covered", () => {
  for (const [src, pattern, table] of [
    [view, /\bc\.(\w+)/gu, canvas], [view, /\bfc\.(\w+)/gu, firstCustomer],
    [view, /\breviewCopy\.(\w+)/gu, planReview], [view + planView, /\boperatingCopy\.(\w+)/gu, operatingPlan],
    [customerView, /\bc\.(\w+)/gu, firstCustomer], [quoteView, /\bc\.(\w+)/gu, writtenQuote],
    [planView, /\bc\.(\w+)/gu, planReview], [questionView, /\bc\.(\w+)/gu, question],
    [opView, /\bc\.(\w+)/gu, operatingPlan],
  ]) for (const [, key] of src.matchAll(pattern)) assert.equal(typeof table[key], "string", key);
  assert.match(view, /const roleFields = \["buyer", "sell", "work", "delivery"\]/u);
  assert.match(view, /inputMode=\{field === "qty" \? "numeric" : "decimal"\}/u);
  assert.match(view, /inputMode=\{field === "amount" \? "decimal" : undefined\}/u);
  assert.match(view, /aria-label=\{c\.removeCost \+ " " \+ \(index \+ 1\)\}/u);
  assert.match(view, /c\.costRowFor\.replace\("\{n\}", quantity\.text\)/u);
  assert.match(customerView, /"aria-describedby": \[hint && hook\(field \+ "-hint"\), invalid && hook\(field \+ "-error"\)/u);
  assert.match(quoteView, /type="date"/u);
  assert.equal([...quoteView.matchAll(/inputMode="decimal"/gu)].length, 2);
  assert.match(quoteView, /if \(result\) outcome\.current\?\.focus\(\)/u);
  assert.match(questionView, /<textarea[\s\S]+?maxLength=\{founderQuestionLimit\}/u);
  assert.match(questionView, /if \(guide\?\.kind === "blocked"\) input\.current\?\.focus\(\);\s*else if \(guide\) outcome\.current\?\.focus\(\)/u);
  assert.match(questionView, /onClick=\{\(\) => \{ onChange\(""\); input\.current\?\.focus\(\); \}\}/u);
  assert.match(questionView, /next && !needsIdea && <button type="button"[^>]+onClick=\{onFollow\}/u);
  assert.match(planView, /tabIndex=\{-1\} role="status" data-testid=\{id\("cost-status"\)\}/u);
  assert.match(planView, /operatingCopy\[operatingStatus\]/u);
  assert.match(opView, /"aria-describedby": \[formatArea && id\("area-help"\), error && id\(key \+ "-error"\)/u);
  assert.match(opView, /if \(reviewed\) title\.current\?\.focus\(\)/u);
  assert.match(opView, /id\("prepare"\)\)\?\.focus\(\)/u);
  assert.match(opView, /onChange\(skipOperatingPlan\(draft\)\)/u);
  assert.match(view, /data-testid=\{id\("reset"\)\} onClick=\{clear\}/u);
  assert.doesNotMatch([view, customerView, quoteView, planView, questionView, opView].join(""), /\bplaceholder\s*[:=]/u);
});

test("privacy, uncertainty, optional scope, structured mask and explicit zero agree with the pinned estimate", () => {
  assert.equal(new Set([canvas.sell, canvas.work, canvas.delivery]).size, 3);
  assert.match(canvas.note, /ਕਲਪਨਾ ਦਾ ਅਭਿਆਸ.+ਭੇਜਿਆ ਜਾਂ ਸੰਭਾਲਿਆ ਨਹੀਂ ਜਾਂਦਾ/u);
  assert.match(canvas.adult, /ਮੈਂ ਬਾਲਗ ਹਾਂ/u);
  assert.match(canvas.privacy, /ਅਸਲੀ ਨਾਂ, ਸੰਪਰਕ ਦੀ ਜਾਣਕਾਰੀ ਜਾਂ ਪੂਰਾ ਪਤਾ ਨਾ ਦਿਓ/u);
  assert.match(canvas.estimate, /ਜੇ ਚਾਹੋ/u);
  assert.match(canvas.assumption, /ਸਥਾਨਕ ਭਾਅ ਜਾਂ ਅਸਲੀ ਖ਼ਰਚੇ ਨਹੀਂ ਹਨ.+ਖ਼ਾਲੀ ਛੱਡੋ.+0 ਤਾਂ ਹੀ/u);
  assert.match(canvas.partial, /ਖ਼ਾਲੀ ਰਕਮ ਦਾ ਮਤਲਬ ਸਿਫ਼ਰ ਨਹੀਂ/u);
  assert.match(canvas.amountMissing, /ਪਤਾ ਨਹੀਂ.+ਖ਼ਰਚਾ ਨਹੀਂ ਹੈ ਤਾਂ 0/u);
  assert.match(canvas.masked, /ਰਕਮਾਂ ਲੁਕੀਆਂ ਹਨ.+ਰੱਖ ਸਕਦੇ ਹੋ/u);
  assert.match(canvas.moneyError, /100\.05.+ਵੱਧ ਤੋਂ ਵੱਧ ਦੋ ਅੰਕ.+ਅੰਕ ਇਕੱਠੇ ਨਾ ਵਰਤੋ/u);
  assert.match(canvas.wholeError, /1 ਤੋਂ 500.+ਅੰਕ ਨਾ ਮਿਲਾਓ/u);
  assert.equal(canvas.costRowFor.replace("{n}", "003"), "ਕੁੱਲ (003 ਇਕਾਈਆਂ ਲਈ)");
  assert.equal(canvas.costRowFor.replace("{n}", "੦੦੩"), "ਕੁੱਲ (੦੦੩ ਇਕਾਈਆਂ ਲਈ)");
  // The separate parser has number fixtures for pa. It neither activates this
  // review draft nor demonstrates a usable IME, rendered app, or speech.
  assert.equal(numbers.exactNumber(n("੦੦੩", "pa"), "quantity").value, 3);
  assert.equal(numbers.exactNumber(n("੧੦੦.੦੫", "pa"), "rupees").value, 10005);
  assert.equal(numbers.exactNumber(n("੧0੦.੦੫", "pa"), "rupees").reason, "mixed_digit_scripts");
  assert.equal(numbers.exactNumber(n("१००.०५", "pa"), "rupees").status, "invalid");
  assert.equal(model.exactNumber(n("੩"), "quantity").status, "invalid");
  const money = text => model.exactNumber(n(text), "rupees");
  const qty = model.exactNumber(n("003"), "quantity");
  const row = { id: 1, phase: "perTrialUnit", unit: "ਪੈਕਟ", item: "ਅਭਿਆਸ ਦਾ ਕਾਗਜ਼", amount: n("0") };
  const result = patch => model.estimateWithAddedCosts(money("0"), qty, money("100.05"), [{ ...row, ...patch }], "ਪੈਕਟ");
  assert.equal(result({}).totalPaise, 30015);
  assert.equal(result({ amount: n("") }).totalPaise, null);
  assert.equal(result({ amount: n("") }).lines[0].missing, "amountMissing");
  assert.equal(result({ unit: "ਕਿਲੋ" }).lines[0].missing, "unitMismatch");
});

test("written quote has no verified price; exact scope, inclusive validity, and stated charges stay separate", () => {
  assert.match(writtenQuote.note, /ਨਾ ਭਾਅ ਲੱਭਿਆ ਜਾਂਦਾ ਹੈ, ਨਾ ਉਸ ਦੀ ਤਸਦੀਕ ਹੁੰਦੀ ਹੈ/u);
  assert.match(writtenQuote.outcome, /ਭਾਅ ਦੀ ਤਸਦੀਕ ਨਹੀਂ ਹੋਈ.+ਖ਼ਰਚੇ ਦਾ ਅੰਦਾਜ਼ਾ ਨਹੀਂ ਬਦਲਿਆ/u);
  assert.match(writtenQuote.unknown, /ਲਿਖਿਆ ਨਹੀਂ ਜਾਂ ਪੱਕਾ ਪਤਾ ਨਹੀਂ/u);
  assert.match(writtenQuote.zeroHint, /0 ਤਾਂ ਹੀ.+ਕੋਈ ਵੱਖਰਾ ਖ਼ਰਚਾ ਨਹੀਂ/u);
  assert.match(writtenQuote.validThrough, /ਇਹ ਤਾਰੀਖ਼ ਵੀ ਸ਼ਾਮਲ ਹੈ/u);
  assert.match(writtenQuote.expired, /ਆਖ਼ਰੀ ਤਾਰੀਖ਼ ਲੰਘ ਗਈ ਹੈ/u);
  assert.match(writtenQuote.taxAmount, /ਸਾਰੀ ਮਾਤਰਾ ਉੱਤੇ ਵੱਖਰਾ/u);
  assert.match(writtenQuote.freightAmount, /ਸਾਰੀ ਮਾਤਰਾ ਪਹੁੰਚਾਉਣ ਦਾ ਵੱਖਰਾ/u);
  assert.match(writtenQuote.amountNeeded, /ਖ਼ਾਲੀ ਖ਼ਾਨੇ ਦਾ ਮਤਲਬ ਸਿਫ਼ਰ ਨਹੀਂ/u);
  const scope = { item: "ਕਾਗਜ਼ ਦੀ ਥੈਲੀ", spec: "ਛੋਟਾ ਆਕਾਰ", unit: "ਪੈਕਟ", quantity: n("3"), delivery: "ਕਲਪਨਾ ਦਾ ਬਾਜ਼ਾਰ" };
  const terms = {
    asOf: "2026-10-19", issued: "2026-10-18", validThrough: "2026-10-19", basis: "perUnit",
    price: n("100.05"), tax: { mode: "included", amount: n("") }, freight: { mode: "additional", amount: n("0") },
  };
  const check = (changes, offer = scope) => quotes.reviewWrittenQuote(scope, offer, { ...terms, ...changes });
  assert.equal(check({}).totalPaise, 30015);
  assert.equal(check({ basis: "wholeLot" }).totalPaise, 10005);
  assert.equal(check({}, { ...scope, delivery: "ਦੂਜਾ ਬਾਜ਼ਾਰ" }).reason, "mismatch");
  assert.equal(check({ validThrough: "" }).reason, "dateNeeded");
  assert.equal(check({ asOf: "2026-10-20" }).reason, "expired");
  assert.equal(check({ freight: { mode: "additional", amount: n("") } }).reason, "amountNeeded");
  assert.equal(check({ freight: { mode: "unknown", amount: n("0") } }).reason, "chargeNeeded");
  assert.doesNotMatch(quoteView, /\b(?:onApply|setEstimate|fetch|localStorage|apiClient)\b/u);
});

test("customer and Plan Review distinguish a future signal from observed demand, show re-review, and mask text", () => {
  assert.match(firstCustomer.caution, /ਇਸ ਗੱਲ ਦਾ ਸਬੂਤ ਨਹੀਂ ਕਿ ਕੋਈ ਖ਼ਰੀਦੇਗਾ/u);
  assert.match(firstCustomer.noSpend, /ਖ਼ਰੀਦਣ ਜਾਂ ਕਿਸੇ ਨੂੰ ਸੁਨੇਹਾ ਭੇਜਣ ਦੀ ਲੋੜ ਨਹੀਂ/u);
  assert.match(firstCustomer.reviewAgain, /ਗਰੁੱਪ ਬਦਲ ਗਿਆ ਹੈ.+ਦੁਬਾਰਾ ਵੇਖੋ/u);
  assert.match(planReview.planned, /ਅੱਗੇ ਧਿਆਨ.+ਅਜੇ ਇਹ ਹੁੰਦੀ ਨਹੀਂ ਵੇਖੀ/u);
  assert.match(planReview.watchSignal, /ਮੰਗ ਹੋਣ ਦਾ ਸਬੂਤ ਨਹੀਂ/u);
  assert.match(planReview.entered, /ਰਕਮਾਂ ਸੰਭਾਲੀਆਂ ਨਹੀਂ ਗਈਆਂ/u);
  assert.match(planReview.hidden, /ਰਕਮਾਂ ਲੁਕੀਆਂ ਹਨ.+ਯੋਜਨਾ ਵਿੱਚ ਲਿਖਿਆ ਵੀ ਲੁਕਿਆ/u);
  const scope = { idea: "ਰੀਹਰਸਲ ਲਈ ਕਾਗਜ਼ ਦਾ ਨਮੂਨਾ", trial: "ਛੋਟੀ ਥੈਲੀ ਦਿਖਾਓ", buyer: "ਅਭਿਆਸ ਵਾਲਾ ਗਰੁੱਪ" };
  let d = customers.openCustomerDraft(scope, null);
  d = customers.editCustomerField(d, "watch", "ਵੇਖੋ ਕਿ ਲੋਕ ਕੀ ਪੁੱਛਦੇ ਹਨ");
  d = customers.editCustomerField(d, "signal", "ਕੋਈ ਨਮੂਨੇ ਦਾ ਕੰਮ ਦੱਸ ਸਕੇ");
  const confirmed = customers.confirmCustomerPlan(d);
  assert.equal(confirmed.ok, true);
  assert.equal(plan.buildPlanReview(scope, confirmed.draft, "notStarted", false).next, "watchSignal");
  assert.equal(plan.buildPlanReview(scope, confirmed.draft, "incomplete", false).next, "checkCosts");
  assert.equal(plan.buildPlanReview(scope, confirmed.draft, "skipped", true).fields, null);
  assert.notEqual(plan.buildPlanReview({ ...scope, trial: "ਨਵਾਂ ਨਮੂਨਾ" }, confirmed.draft, "notStarted", false).next, "watchSignal");
});

test("question copy preserves one explicit practice choice and a current-evidence boundary; no Punjabi routing claim", () => {
  assert.match(question.notAnswer, /ਸਵਾਲ ਦਾ ਜਵਾਬ ਨਹੀਂ/u);
  assert.match(question.evidence, /ਮੌਜੂਦਾ, ਤਸਦੀਕ ਕੀਤੀ ਜਾਣਕਾਰੀ ਚਾਹੀਦੀ ਹੈ/u);
  assert.match(question.firstCustomer, /ਤੁਹਾਡੇ ਲਈ ਗਾਹਕ ਨਹੀਂ ਲੱਭੇ ਜਾਣਗੇ/u);
  assert.match(question.writtenQuoteTerms, /ਮੌਜੂਦਾ ਭਾਅ ਨਹੀਂ ਦੱਸ ਸਕਦੇ.+ਤਸਦੀਕ ਕੀਤਾ ਭਾਅ ਨਾ ਸਮਝੋ/u);
  assert.match(question.trialQuote, /ਪਹਿਲਾਂ ਖ਼ਰਚੇ ਭਰਨ ਦੀ ਲੋੜ ਨਹੀਂ/u);
  assert.match(question.addIdea, /ਵਿਚਾਰ ਲਿਖੋ.+ਸਵਾਲ ਦੁਬਾਰਾ ਵੇਖੋ/u);
  assert.equal(questions.founderQuestionLimit, 300);
  const guide = typed => questions.guideFounderQuestion({
    idea: "ਅਭਿਆਸ ਲਈ ਕਾਗਜ਼ ਦੀ ਥੈਲੀ", buyer: "", question: typed, locale: "en",
  }, founderQuestionIntake);
  assert.equal(guide("What are the current local prices for practice packs?").kind, "localPriceUnavailable");
  assert.deepEqual(guide("sample@example.invalid"), { kind: "blocked", issue: "private" });
  const unsupportedLocaleCase = "ਜੇ ਕਾਗਜ਼ ਦੀ ਕੰਨੀ ਅੰਦਰ ਵੱਲ ਮੋੜੀਏ ਤਾਂ ਥੈਲੀ ਠੀਕ ਬੈਠੇਗੀ?";
  assert.equal(guide(unsupportedLocaleCase).kind, "cannotAnswerOffline");
  assert.equal(guide(unsupportedLocaleCase).question, unsupportedLocaleCase);
});

test("Operating Plan separates place roles, unchecked work and self-review from completion", () => {
  assert.match(operatingPlan.note, /ਕਲਪਨਾ ਦਾ ਅਭਿਆਸ.+ਕੰਮ ਨਹੀਂ ਕੀਤਾ ਗਿਆ.+ਕਿਸੇ ਨੂੰ ਦਿੱਤਾ ਨਹੀਂ ਗਿਆ/u);
  assert.match(operatingPlan.areaHelp, /ਨਾਂ, ਪਤਾ ਜਾਂ ਪਿੰਨ ਕੋਡ ਨਾ ਦਿਓ.+ਥਾਵਾਂ ਵੱਖਰੀਆਂ/u);
  assert.match(operatingPlan.self_reviewed, /ਯੋਜਨਾ ਆਪ ਵੇਖੀ ਹੈ.+ਕਦਮ ਪੂਰਾ ਹੋਇਆ ਨਹੀਂ ਮੰਨਿਆ/u);
  assert.equal(new Set([operatingPlan.notStarted, operatingPlan.unchecked, operatingPlan.skipped,
    operatingPlan.self_reviewed]).size, 4);
  const scope = { idea: "ਪੁਰਾਣੇ ਕੱਪੜੇ ਦੀ ਥੈਲੀ", trial: "ਪੁਰਾਣਾ ਨਮੂਨਾ ਦਿਖਾਓ", revision: 0 };
  let d = operations.openOperatingPlan(scope, null);
  assert.equal(operations.reviewOperatingPlan(scope, d).issue.reason, "missing_step");
  d = operations.editOperatingField(d, "prepare", "ਕੱਪੜਾ ਤਿਆਰ ਰੱਖੋ").draft;
  d = operations.editOperatingField(d, "response", "ਫਿਰ ਤੋਂ ਵਕਤ ਤੈਅ ਕਰੋ").draft;
  assert.equal(operations.reviewOperatingPlan(scope, d).issue.reason, "interruption_needed");
  d = operations.editOperatingField(d, "interruption", "ਵਕਤ ਘੱਟ ਪੈ ਗਿਆ").draft;
  d = operations.editOperatingField(d, "workArea", "ਕਲਪਨਾ ਦਾ ਬਾਜ਼ਾਰ").draft;
  const checked = operations.reviewOperatingPlan(scope, d);
  assert.equal(checked.draft.status, "self_reviewed");
  assert.deepEqual(checked.draft.review.areas, { work: "ਕਲਪਨਾ ਦਾ ਬਾਜ਼ਾਰ", handover: null });
  assert.equal(operations.reviewOperatingPlan({ ...scope, revision: 1 }, checked.draft).issue.reason, "scope_changed");
  assert.equal(operations.skipOperatingPlan(checked.draft).review, null);
  assert.ok(Object.values(operations.clearOperatingPlan(checked.draft).fields).every(text => text === ""));
});

test("Punjabi draft cannot register, fall back by locale or surface, or make a readiness claim", () => {
  assert.deepEqual(keys(draft), ["copies", "locale", "localeName", "lookup", "numberExampleScope", "scope", "sourceRevision", "status"]);
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copies) && Object.values(draft.copies).every(Object.isFrozen));
  for (const args of [["canvas", "self_reviewed"], ["question", "constructor"], ["__proto__", "toString"],
    ["question", undefined], [null, "title"], ["evidence", "title"], ["pnb", "title"], ["hi", "title"]]) {
    assert.deepEqual(draft.lookup(...args), { status: "unavailable", text: null });
  }
  assert.deepEqual(model.canvasLocales, ["te", "hi", "en"]);
  assert.equal(model.isCanvasLocale("pa"), false);
  assert.doesNotMatch(shell + view + customerView + quoteView + planView + questionView + opView,
    /\blocale-review\b|\bpunjabiFounderCanvasDraft\b/u);
});
