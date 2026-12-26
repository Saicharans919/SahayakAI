import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { compileFunction, runInNewContext } from "node:vm";
import ts from "typescript";

import { assameseFounderCanvasDraft as draft } from "./as.mjs";
import { bengaliFounderCanvasDraft as bengaliDraft } from "./bn.mjs";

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

test("196 exact Assamese copy keys for the actual React pin; shared digits are not Bengali fallback", () => {
  const easternNagari = /\p{Script=Bengali}/u;
  assert.equal(draft.locale, "as");
  assert.equal(draft.localeName, "অসমীয়া");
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
        assert.ok(text && text.trim() === text && easternNagari.test(text), scope + "/" + key);
        assert.ok([...prose].filter(ch => /\p{Letter}/u.test(ch)).every(ch => easternNagari.test(ch)), key);
        assert.doesNotMatch(prose, /[{}]|\uFFFD|\?\?\?|%[ds]|\b(?:TODO|placeholder|TBD)\b/iu, key);
        assert.doesNotMatch(prose, /\u09B0/u, key); // Bengali ra is not the Assamese ra in this draft.
        assert.notEqual(text, bengaliDraft.copies[scope][key], "No Bengali wording substitution for " + scope + "/" + key);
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
  assert.notEqual(host.openFounderCanvas, bengaliDraft.copies.host.openFounderCanvas);
  assert.match(canvas.note, /সাজি লোৱা.+পঠিওৱা/u);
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

test("exact {n}, unknown cost, explicit zero and optional scope agree with the pinned model", () => {
  assert.equal(new Set([canvas.sell, canvas.work, canvas.delivery]).size, 3);
  assert.match(canvas.note, /সাজি লোৱা তথ্যৰে কৰা অনুশীলন.+পঠিওৱা বা ৰাখি থোৱা নহয়/u);
  assert.match(canvas.privacy, /নাম, যোগাযোগৰ তথ্য বা সম্পূৰ্ণ ঠিকনা নিদিব/u);
  assert.match(canvas.assumption, /স্থানীয় দাম বা সঁচা খৰচ নহয়.+খালী ৰাখক.+খুজিলেহে 0/u);
  assert.match(canvas.partial, /খালী ৰখা খৰচ শূন্য নহয়/u);
  assert.match(canvas.moneyError, /100\.05.+বেছি হ’লে দুটা অংক/u);
  assert.equal(canvas.costRowFor.replace("{n}", "003"), "মুঠ (003 এককৰ বাবে)");
  assert.equal(canvas.costRowFor.replace("{n}", "০০৩"), "মুঠ (০০৩ এককৰ বাবে)");
  assert.equal(numbers.exactNumber(n("০০৩", "as"), "quantity").value, 3);
  assert.equal(numbers.exactNumber(n("০০৩", "bn"), "quantity").value, 3); // Shared glyphs, no Bengali copy lookup.
  assert.equal(numbers.exactNumber(n("১০০.০৫", "as"), "rupees").value, 10005);
  assert.equal(numbers.exactNumber(n("১0০.০৫", "as"), "rupees").status, "invalid");
  assert.equal(model.exactNumber(n("৩"), "quantity").status, "invalid");
  const money = text => model.exactNumber(n(text), "rupees");
  const qty = model.exactNumber(n("003"), "quantity");
  const row = { id: 1, phase: "perTrialUnit", unit: "পেকেট", item: "অনুশীলনৰ কাগজ", amount: n("0") };
  const result = patch => model.estimateWithAddedCosts(money("0"), qty, money("100.05"), [{ ...row, ...patch }], "পেকেট");
  assert.equal(result({}).totalPaise, 30015);
  assert.equal(result({ amount: n("") }).totalPaise, null);
  assert.equal(result({ amount: n("") }).lines[0].missing, "amountMissing");
  assert.equal(result({ unit: "কিলো" }).lines[0].missing, "unitMismatch");
});

test("written price remains unchecked; whole quantity, expiry and separately stated charges stay distinct", () => {
  assert.match(writtenQuote.note, /দাম বিচৰা বা সঁচা বুলি নিশ্চিত কৰা নহয়/u);
  assert.match(writtenQuote.outcome, /দামটো নিশ্চিত কৰা হোৱা নাই.+খৰচৰ আনুমানিক হিচাপ সলনি হোৱা নাই/u);
  assert.match(writtenQuote.unknown, /লিখা নাই বা নিশ্চিত নহওঁ/u);
  assert.match(writtenQuote.zeroHint, /বেলেগ খৰচ নাই.+থাকিলেহে 0/u);
  assert.match(writtenQuote.validThrough, /সেই দিনটোও ধৰি/u);
  assert.match(writtenQuote.expired, /শেষ তাৰিখ পাৰ হ’ল/u);
  const scope = { item: "নমুনাৰ মোনা", spec: "সৰু জোখ", unit: "পেকেট", quantity: n("3"), delivery: "কাগজৰ বজাৰ" };
  const terms = {
    asOf: "2026-10-19", issued: "2026-10-18", validThrough: "2026-10-19", basis: "perUnit",
    price: n("100.05"), tax: { mode: "included", amount: n("") }, freight: { mode: "additional", amount: n("0") },
  };
  const check = (changes, offer = scope) => quotes.reviewWrittenQuote(scope, offer, { ...terms, ...changes });
  assert.equal(check({}).totalPaise, 30015);
  assert.equal(check({ basis: "wholeLot" }).totalPaise, 10005);
  assert.equal(check({}, { ...scope, delivery: "বেলেগ বজাৰ" }).reason, "mismatch");
  assert.equal(check({ validThrough: "" }).reason, "dateNeeded");
  assert.equal(check({ asOf: "2026-10-20" }).reason, "expired");
  assert.equal(check({ freight: { mode: "additional", amount: n("") } }).reason, "amountNeeded");
  assert.equal(check({ freight: { mode: "unknown", amount: n("0") } }).reason, "chargeNeeded");
  assert.doesNotMatch(quoteView, /\b(?:onApply|setEstimate|fetch|localStorage|apiClient)\b/u);
});

test("customer and Plan Review keep chosen signals separate from actual demand or stored costs", () => {
  assert.match(firstCustomer.caution, /কোনোবাই কিনিব বুলি ইয়াৰ পৰা প্ৰমাণ নহয়/u);
  assert.match(firstCustomer.noSpend, /একো কিনিব বা কাকো বাৰ্তা পঠিয়াব নালাগে/u);
  assert.match(firstCustomer.reviewAgain, /গ্ৰাহকৰ দলটো সলনি হ’ল.+আকৌ চাওক/u);
  assert.match(planReview.planned, /ঘটিছে বুলি দেখা নাই/u);
  assert.match(planReview.watchSignal, /চাহিদাৰ প্ৰমাণ নহয়/u);
  assert.match(planReview.entered, /টকাৰ পৰিমাণবোৰ ৰাখি থোৱা নাই/u);
  const scope = { idea: "সাধু কোৱা পুতলাৰ কাগজৰ হাত", trial: "এটা সৰু নমুনা দেখুওৱা", buyer: "সাধু শুনিবলৈ অহা মানুহ" };
  let d = customers.openCustomerDraft(scope, null);
  d = customers.editCustomerField(d, "watch", "মানুহবোৰে কি জানিব খোজে লক্ষ্য কৰিম");
  d = customers.editCustomerField(d, "signal", "নমুনাটো কি কামত লাগিব ক’ব পাৰিছে");
  const confirmed = customers.confirmCustomerPlan(d);
  assert.equal(confirmed.ok, true);
  assert.equal(plan.buildPlanReview(scope, confirmed.draft, "notStarted", false).next, "watchSignal");
  assert.equal(plan.buildPlanReview(scope, confirmed.draft, "incomplete", false).next, "checkCosts");
  assert.equal(plan.buildPlanReview(scope, confirmed.draft, "skipped", true).fields, null);
  assert.notEqual(plan.buildPlanReview({ ...scope, trial: "নতুন নমুনা" }, confirmed.draft, "notStarted", false).next, "watchSignal");
});

test("a bounded offline question remains one explicit choice, not a localized quote or an action", () => {
  assert.match(question.notAnswer, /আপোনাৰ প্ৰশ্নৰ উত্তৰ নহয়/u);
  assert.match(question.evidence, /এতিয়াৰ, পৰীক্ষা কৰি নিশ্চিত কৰা তথ্য লাগিব/u);
  assert.match(question.firstCustomer, /আপোনাৰ বাবে গ্ৰাহক বিচাৰি দিয়া নহয়/u);
  assert.match(question.writtenQuoteTerms, /আপোনাৰ এলেকাৰ এতিয়াৰ দাম ক’ব নোৱাৰি.+নিশ্চিত হোৱা বুলি ধৰি নল’ব/u);
  assert.match(question.trialQuote, /আগতে খৰচ লিখিব নালাগে/u);
  assert.equal(questions.founderQuestionLimit, 300);
  const guide = typed => questions.guideFounderQuestion({
    idea: "কাগজৰ সৰু মোনা", buyer: "", question: typed, locale: "en",
  }, founderQuestionIntake);
  assert.equal(guide("What are the current local prices for sample packs?").kind, "localPriceUnavailable");
  assert.deepEqual(guide("sample@example.invalid"), { kind: "blocked", issue: "private" });
  const heldOut = "কাগজখনৰ চুকটো ভিতৰলৈ ভাঁজ কৰিলে মোনাটো ভালকৈ বহিব নে?";
  assert.equal(guide(heldOut).kind, "cannotAnswerOffline");
  assert.equal(guide(heldOut).question, heldOut);
});

test("Operating Plan keeps work and handover separate; self-review does not mark work done", () => {
  assert.match(operatingPlan.note, /সাজি লোৱা আখৰা.+কাম কৰা নাই, একো পঠিওৱা বা হাতত দিয়া হোৱা নাই/u);
  assert.match(operatingPlan.areaHelp, /নাম, ঠিকনা বা পিন ক’ড নিদিব.+ঠাই দুটা বেলেগ/u);
  assert.match(operatingPlan.self_reviewed, /নিজে আখৰাৰ পৰিকল্পনাটো চাইছে.+শেষ হৈছে বুলি ধৰা হোৱা নাই/u);
  assert.equal(new Set([operatingPlan.notStarted, operatingPlan.unchecked, operatingPlan.skipped,
    operatingPlan.self_reviewed]).size, 4);
  const scope = { idea: "পুৰণি কাপোৰৰ মোনা", trial: "এটা নমুনা ভাঁজ কৰি দেখুওৱা", revision: 0 };
  let d = operations.openOperatingPlan(scope);
  assert.equal(operations.reviewOperatingPlan(scope, d).issue.reason, "missing_step");
  d = operations.editOperatingField(d, "prepare", "কাপোৰ জুখি ৰাখিম").draft;
  d = operations.editOperatingField(d, "response", "বেলেগ সময় চাম").draft;
  assert.equal(operations.reviewOperatingPlan(scope, d).issue.reason, "interruption_needed");
  d = operations.editOperatingField(d, "interruption", "সময় কম পৰিল").draft;
  d = operations.editOperatingField(d, "workArea", "কাগজৰ বজাৰ").draft;
  const checked = operations.reviewOperatingPlan(scope, d);
  assert.equal(checked.draft.status, "self_reviewed");
  assert.deepEqual(checked.draft.review.areas, { work: "কাগজৰ বজাৰ", handover: null });
  assert.equal(operations.reviewOperatingPlan({ ...scope, revision: 1 }, checked.draft).issue.reason, "scope_changed");
  assert.equal(operations.skipOperatingPlan(checked.draft).review, null);
  assert.ok(Object.values(operations.clearOperatingPlan(checked.draft).fields).every(text => text === ""));
});

test("review-only tables never register Assamese, fall back, or make a non-copy readiness claim", () => {
  assert.deepEqual(keys(draft), ["copies", "locale", "localeName", "lookup", "numberExampleScope", "scope", "sourceRevision", "status"]);
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copies) && Object.values(draft.copies).every(Object.isFrozen));
  for (const args of [["canvas", "self_reviewed"], ["question", "constructor"], ["__proto__", "toString"],
    ["question", undefined], [undefined, "title"], ["evidence", "title"]]) {
    assert.deepEqual(draft.lookup(...args), { status: "unavailable", text: null });
  }
  assert.deepEqual(model.canvasLocales, ["te", "hi", "en"]);
  assert.equal(model.isCanvasLocale("as"), false);
  assert.doesNotMatch(shell + view + customerView + quoteView + planView + questionView + opView,
    /\blocale-review\b|\bbengaliFounderCanvasDraft\b/u);
});
