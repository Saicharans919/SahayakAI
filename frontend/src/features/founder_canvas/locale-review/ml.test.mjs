import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { compileFunction, runInNewContext } from "node:vm";
import ts from "typescript";

import { malayalamFounderCanvasDraft as draft } from "./ml.mjs";

const pin = "b5e3a8561b18b7064aa1bf115f09ca594ff4d826";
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
  "index.tsx", "customer.tsx", "written-quote.tsx", "plan-review.tsx", "business-question.tsx",
  "operating-plan.tsx", "model.ts", "customer-model.ts", "written-quote-model.ts", "plan-review-model.ts",
  "business-question-model.ts", "operating-plan-model.ts", "question-engine/intake.js",
  "question-engine/vernacular-clues.js",
].map(file => base + file)]);
const repo = realpathSync(fileURLToPath(new URL("../../../../..", import.meta.url)));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
if (realpathSync(git) !== git || realpathSync(objects) !== objects ||
    existsSync(path.join(git, "commondir")) || existsSync(path.join(objects, "info", "alternates"))) {
  throw new Error("Expected this project's Git store");
}
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(git, "copy-review-no-global-config"),
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
function read(file) {
  assert.ok(paths.has(file), file);
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", pin + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
function dictionary(file, name) {
  const code = read(base + file).trimEnd();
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

const { host, canvas, firstCustomer, writtenQuote, planReview, question, operatingPlan } = draft.copies;
const shell = read(shellPath);
const view = read(base + "index.tsx");
const customerView = read(base + "customer.tsx");
const quoteView = read(base + "written-quote.tsx");
const planView = read(base + "plan-review.tsx");
const questionView = read(base + "business-question.tsx");
const operatingView = read(base + "operating-plan.tsx");
const numbers = load(numbersPath);
const model = load(base + "model.ts", { "../../i18n/localNumbers.ts": numbers });
const deps = { "./model.ts": model };
const customer = load(base + "customer-model.ts", deps);
const quotes = load(base + "written-quote-model.ts", deps);
const operations = load(base + "operating-plan-model.ts", deps);
const plan = load(base + "plan-review-model.ts", { ...deps, "./customer-model.ts": customer });
const questions = load(base + "business-question-model.ts", deps);
const clues = load(base + "question-engine/vernacular-clues.js");
const { founderQuestionIntake } = load(base + "question-engine/intake.js", { "./vernacular-clues.js": clues });

const keys = table => Object.keys(table).sort();
const ml = /\p{Script=Malayalam}/u;
const n = (text, locale = "en") => ({ text, locale });
const has = (table, key, expected) => {
  const result = draft.lookup(table, key);
  assert.equal(result.status, "draft_text", table + "/" + key);
  assert.match(result.text, expected, table + "/" + key);
};

test("196 Malayalam keys: exact dictionaries for all six React surfaces and the Home entry", () => {
  assert.equal(draft.locale, "ml");
  assert.equal(draft.localeName, "മലയാളം");
  assert.equal(draft.sourceRevision, pin);
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.equal(draft.scope, "react_founder_canvas_intake_customer_cost_quote_plan_question_and_operating_copy_only");
  assert.equal(draft.numberExampleScope, "ascii_examples_only");
  assert.deepEqual(keys(draft.copies), [...Object.keys(scopes), "host"].sort());
  let count = 0;
  for (const [scope, [file, name, expected]] of Object.entries(scopes)) {
    const dictionaryAtPin = dictionary(file, name);
    const localized = draft.copies[scope];
    assert.deepEqual(keys(dictionaryAtPin), ["en", "hi", "te"]);
    assert.equal(keys(localized).length, expected);
    for (const table of Object.values(dictionaryAtPin)) {
      assert.deepEqual(keys(localized), keys(table), scope);
      for (const [key, text] of Object.entries(localized)) {
        assert.ok(text && text === text.trim() && ml.test(text), scope + "/" + key);
        const tokens = scope === "canvas" && key === "costRowFor" ? ["{n}"] : [];
        assert.deepEqual(text.match(/\{[^}]*\}/gu) ?? [], tokens, key);
        assert.deepEqual(table[key].match(/\{[^}]*\}/gu) ?? [], tokens, key);
        const prose = text.replace("{n}", "");
        assert.ok([...prose].filter(ch => /\p{Letter}/u.test(ch)).every(ch => ml.test(ch)), key);
        assert.doesNotMatch(prose, /\uFFFD|\?\?\?|[{}]|%[ds]|\b(?:TODO|placeholder|TBD)\b/iu, key);
        assert.notEqual(text, table[key], key);
        assert.deepEqual(draft.lookup(scope, key), { status: "draft_text", text });
      }
    }
    count += expected;
  }
  assert.deepEqual(keys(host), ["openFounderCanvas"]);
  assert.equal(host.openFounderCanvas, canvas.title);
  assert.deepEqual(draft.lookup("host", "openFounderCanvas"), { status: "draft_text", text: canvas.title });
  assert.match(shell, /data-testid="open-founder-canvas"[\s\S]+?"Try a small business plan"/u);
  assert.equal(count + keys(host).length, 196);
});

test("pinned labels, dynamic states, keyboard hints, focus and clearing bind to the draft namespaces", () => {
  for (const [source, expression, table] of [
    [view, /\bc\.(\w+)/gu, canvas], [view, /\bfc\.(\w+)/gu, firstCustomer],
    [view, /\breviewCopy\.(\w+)/gu, planReview],
    [view + planView, /\boperatingCopy\.(\w+)/gu, operatingPlan],
    [customerView, /\bc\.(\w+)/gu, firstCustomer],
    [quoteView, /\bc\.(\w+)/gu, writtenQuote],
    [planView, /\bc\.(\w+)/gu, planReview],
    [questionView, /\bc\.(\w+)/gu, question],
    [operatingView, /\bc\.(\w+)/gu, operatingPlan],
  ]) for (const [, key] of source.matchAll(expression)) assert.equal(typeof table[key], "string", key);
  assert.match(view, /const roleFields = \["buyer", "sell", "work", "delivery"\]/u);
  assert.match(view, /inputMode=\{field === "qty" \? "numeric" : "decimal"\}/u);
  assert.match(view, /inputMode=\{field === "amount" \? "decimal" : undefined\}/u);
  assert.match(view, /c\.costRowFor\.replace\("\{n\}", quantity\.text\)/u);
  assert.match(view, /if \(focusNewCost !== null\)[^\n]+focus\(\)/u);
  assert.match(view, /aria-label=\{c\.removeCost \+ " " \+ \(index \+ 1\)\}/u);
  assert.match(view, /!hideAmounts && <FounderBusinessQuestion/u);
  assert.match(view, /step === "cost" && !hideAmounts && <WrittenQuotePractice locale=\{locale\}/u);
  assert.match(customerView, /"aria-describedby": \[hint && hook\(field \+ "-hint"\), invalid && hook\(field \+ "-error"\)/u);
  assert.match(quoteView, /"aria-describedby": invalid \? fieldId \+ "-check" : undefined/u);
  assert.match(quoteView, /type="date"/u);
  assert.equal([...quoteView.matchAll(/inputMode="decimal"/gu)].length, 2);
  assert.match(quoteView, /if \(result\) outcome\.current\?\.focus\(\)/u);
  assert.match(questionView, /<textarea[\s\S]+?maxLength=\{founderQuestionLimit\}/u);
  assert.match(questionView, /if \(guide\?\.kind === "blocked"\) input\.current\?\.focus\(\);\s*else if \(guide\) outcome\.current\?\.focus\(\)/u);
  assert.match(questionView, /onClick=\{\(\) => \{ onChange\(""\); input\.current\?\.focus\(\); \}\}/u);
  assert.match(questionView, /next && !needsIdea && <button type="button"[^>]+onClick=\{onFollow\}/u);
  assert.match(planView, /tabIndex=\{-1\} role="status" data-testid=\{id\("cost-status"\)\}/u);
  assert.match(planView, /operatingCopy\[operatingStatus\]/u);
  assert.match(operatingView, /"aria-describedby": \[formatArea && id\("area-help"\), error && id\(key \+ "-error"\)/u);
  assert.match(operatingView, /if \(reviewed\) title\.current\?\.focus\(\)/u);
  assert.match(operatingView, /id\("prepare"\)\)\?\.focus\(\)/u);
  assert.match(operatingView, /issue\?\.field === null && <p role="alert"/u);
  assert.match(operatingView, /onChange\(skipOperatingPlan\(draft\)\)/u);
  assert.doesNotMatch([view, customerView, quoteView, planView, questionView, operatingView].join(""),
    /\bplaceholder\s*[:=]/u);
});

test("small-cost words keep unknown apart from zero; interpolation preserves exactly what was typed", () => {
  assert.equal(new Set([canvas.sell, canvas.work, canvas.delivery]).size, 3);
  has("canvas", "note", /സങ്കൽപ്പിച്ചുള്ള പരിശീലനം മാത്രം.+അയയ്ക്കുകയോ സൂക്ഷിക്കുകയോ ഇല്ല/u);
  has("canvas", "assumption", /നാട്ടിലെ വിലയോ യഥാർഥ ചെലവോ അല്ല.+അറിയില്ലെങ്കിൽ ഒഴിച്ചിടൂ.+മാത്രം 0/u);
  has("canvas", "partial", /ഒഴിച്ചിട്ട ചെലവ് പൂജ്യമല്ല/u);
  has("canvas", "unitHint", /അതേ യൂണിറ്റ്.+വേറെ യൂണിറ്റിലേക്ക് മാറ്റി കണക്കാക്കില്ല/u);
  has("canvas", "wholeError", /1 മുതൽ 500/u);
  has("canvas", "moneyError", /100\.05.+രണ്ട് അക്കങ്ങൾ.+കോമയും വേണ്ട/u);
  assert.doesNotMatch(canvas.wholeError + canvas.moneyError, /[൦-൯]/u);
  assert.equal(canvas.costRowFor.replace("{n}", "003"), "ആകെ (003 യൂണിറ്റിന്)");
  assert.equal(canvas.costRowFor.replace("{n}", "൦൦൩"), "ആകെ (൦൦൩ യൂണിറ്റിന്)");
  assert.equal(numbers.exactNumber(n("൦൦൩", "ml"), "quantity").value, 3);
  assert.equal(numbers.exactNumber(n("൧൦൦.൦൫", "ml"), "rupees").value, 10005);
  assert.equal(numbers.exactNumber(n("൧0൦.൦൫", "ml"), "rupees").status, "invalid");
  assert.equal(model.exactNumber(n("൩"), "quantity").status, "invalid"); // Not an active Malayalam field.
  const money = text => model.exactNumber(n(text), "rupees");
  const qty = model.exactNumber(n("003"), "quantity");
  const row = { id: 1, phase: "perTrialUnit", unit: "പാക്കറ്റ്", item: "മാതൃകപ്പേപ്പർ", amount: n("0") };
  const calculate = patch => model.estimateWithAddedCosts(money("0"), qty, money("100.05"),
    [{ ...row, ...patch }], "പാക്കറ്റ്");
  assert.equal(calculate({}).totalPaise, 30015);
  assert.equal(calculate({ amount: n("") }).totalPaise, null);
  assert.equal(calculate({ amount: n("") }).lines[0].missing, "amountMissing");
  assert.equal(calculate({ unit: "കിലോ" }).lines[0].missing, "unitMismatch");
  assert.equal(model.maxAddedCosts, 3);
});

test("the quote is unchecked evidence; missing versus explicit charges, dates and scope remain separate", () => {
  assert.equal(writtenQuote.item, canvas.costItem);
  for (const [key, wording] of [
    ["note", /വില കണ്ടെത്തുകയോ ശരിവയ്ക്കുകയോ ചെയ്യില്ല/u], ["outcome", /വില ശരിവെച്ചിട്ടില്ല.+മാറിയിട്ടില്ല/u],
    ["unknown", /എഴുതിയിട്ടില്ല.+ഉറപ്പില്ല/u], ["included", /വിലയിൽ നേരത്തേ ഉൾപ്പെടുത്തിയിട്ടുണ്ട്/u],
    ["zeroHint", /അധിക ചാർജ് ഇല്ലെന്ന്.+മാത്രം 0/u], ["mismatch", /ഒത്തുപോകുന്നില്ല.+ഇനിയും കണക്കാക്കിയിട്ടില്ല/u],
    ["validThrough", /ഈ തീയതിയും ഉൾപ്പെടെ/u], ["expired", /അവസാന തീയതി കഴിഞ്ഞു/u],
    ["amountNeeded", /ഒഴിച്ചിട്ടാൽ അത് പൂജ്യമല്ല/u],
  ]) has("writtenQuote", key, wording);
  const scope = { item: "മാതൃകാ ബാഗ്", spec: "ചെറിയ വലുപ്പം", unit: "പാക്കറ്റ്", quantity: n("3"), delivery: "കടലാസ് ചന്ത" };
  const terms = {
    asOf: "2026-10-19", issued: "2026-10-18", validThrough: "2026-10-19", basis: "perUnit",
    price: n("100.05"), tax: { mode: "included", amount: n("") }, freight: { mode: "additional", amount: n("0") },
  };
  const check = (changes, offer = scope) => quotes.reviewWrittenQuote(scope, offer, { ...terms, ...changes });
  assert.equal(check({}).totalPaise, 30015);
  assert.equal(check({ basis: "wholeLot" }).totalPaise, 10005);
  assert.equal(check({}, { ...scope, delivery: "പേനച്ചന്ത" }).reason, "mismatch");
  assert.equal(check({ validThrough: "" }).reason, "dateNeeded");
  assert.equal(check({ asOf: "2026-10-20" }).reason, "expired");
  assert.equal(check({ freight: { mode: "additional", amount: n("") } }).reason, "amountNeeded");
  assert.equal(check({ freight: { mode: "unknown", amount: n("0") } }).reason, "chargeNeeded");
  assert.doesNotMatch(quoteView, /\b(?:onApply|setEstimate|fetch|localStorage|apiClient)\b/u);
});

test("first-customer and plan review copy separates useful clues from observations, demand, and completed work", () => {
  has("firstCustomer", "caution", /ആരെങ്കിലും വാങ്ങുമെന്ന് ഇതുകൊണ്ട് തെളിയില്ല/u);
  has("firstCustomer", "reviewAgain", /മാറി.+വീണ്ടും നോക്കൂ/u);
  has("firstCustomer", "noSpend", /ഒന്നും വാങ്ങുകയോ ആർക്കെങ്കിലും സന്ദേശം അയയ്ക്കുകയോ വേണ്ട/u);
  has("planReview", "planned", /കണ്ടതായി അർഥമില്ല/u);
  has("planReview", "watchSignal", /ആവശ്യക്കാരുണ്ടെന്നതിന് അത് തെളിവല്ല/u);
  has("planReview", "hidden", /പദ്ധതിയുടെ എഴുത്തും മറയ്ക്കും/u);
  const scope = {
    idea: "കഥകൾക്കായി ശബ്ദമില്ലാത്ത ചെറിയ കളിപ്പാട്ടങ്ങൾ",
    trial: "മടക്കി വയ്ക്കാവുന്ന മാതൃക കാണിക്കുക",
    buyer: "മാതൃക കാണാനെത്തുന്നവർ",
  };
  let d = customer.openCustomerDraft(scope, null);
  d = customer.editCustomerField(d, "watch", "ആദ്യം എന്താണ് ചോദിക്കുന്നത്");
  d = customer.editCustomerField(d, "signal", "മാതൃക എന്തിനാണെന്ന് പറഞ്ഞുതരുന്നു");
  const accepted = customer.confirmCustomerPlan(d);
  assert.equal(accepted.ok, true);
  assert.equal(plan.buildPlanReview(scope, accepted.draft, "notStarted", false).next, "watchSignal");
  assert.equal(plan.buildPlanReview(scope, accepted.draft, "incomplete", false).next, "checkCosts");
  assert.equal(plan.buildPlanReview(scope, accepted.draft, "skipped", true).fields, null);
  assert.notEqual(plan.buildPlanReview({ ...scope, trial: "പുതിയ മാതൃക" }, accepted.draft, "notStarted", false).next, "watchSignal");
});

test("the typed question abstains on current evidence; draft text is not Malayalam intent support", () => {
  has("question", "note", /പേരും ബന്ധപ്പെടാനുള്ള വിവരവും കൃത്യമായ വിലാസവും വേണ്ട/u);
  has("question", "notAnswer", /ചോദ്യത്തിനുള്ള ഉത്തരമല്ല/u);
  has("question", "evidence", /പരിശോധിച്ചുറപ്പിച്ച വിവരം വേണം/u);
  has("question", "writtenQuoteTerms", /ഇപ്പോഴത്തെ വില പറയാനാവില്ല.+ശരിവെച്ച വിലയായി കാണരുത്/u);
  has("question", "trialQuote", /ആദ്യം ചെലവുകൾ എഴുതേണ്ടതില്ല/u);
  assert.equal(questions.founderQuestionLimit, 300);
  const demo = (typed, locale = "en") => questions.guideFounderQuestion({
    idea: "കടലാസ് കൊണ്ട് കെട്ടിവയ്ക്കാവുന്ന മാതൃക", buyer: "", question: typed, locale,
  }, founderQuestionIntake);
  assert.equal(demo("What are the current local prices for sample packs?").kind, "localPriceUnavailable");
  assert.deepEqual(demo("sample@example.invalid"), { kind: "blocked", issue: "private" });
  const heldOut = "ഇതിന്റെ വക്കിൽ ഒരു മടക്ക് കൊടുത്താൽ നന്നാകുമോ?";
  const answer = demo(heldOut);
  assert.equal(answer.kind, "cannotAnswerOffline");
  assert.equal(answer.question, heldOut);
});

test("operating copy distinguishes skipped, unchecked and self-reviewed; a scope edit drops the result", () => {
  has("operatingPlan", "note", /ഒന്നും ചെയ്തിട്ടില്ല, അയച്ചിട്ടില്ല, കൈമാറിയിട്ടുമില്ല/u);
  has("operatingPlan", "areaHelp", /വിലാസമോ പിൻകോഡോ വേണ്ട.+വേറെ സ്ഥലങ്ങളാകാം/u);
  has("operatingPlan", "self_reviewed", /നിങ്ങൾ തന്നെ പരിശോധിച്ചു.+പൂർത്തിയായതായി രേഖപ്പെടുത്തിയിട്ടില്ല/u);
  assert.equal(new Set([operatingPlan.notStarted, operatingPlan.unchecked, operatingPlan.skipped, operatingPlan.self_reviewed]).size, 4);
  assert.equal(new Set([operatingPlan.workArea, operatingPlan.handoverArea]).size, 2);
  const scope = { idea: "പഴയ തുണിയിൽ നിന്ന് ചെറിയ ബാഗ്", trial: "ഒന്ന് മടക്കി കാണിക്കുക", revision: 0 };
  const start = operations.openOperatingPlan(scope);
  assert.equal(start.status, "unchecked");
  assert.equal(operations.reviewOperatingPlan(scope, start).issue.reason, "missing_step");
  let d = operations.editOperatingField(start, "prepare", "തുണി അളന്നുവയ്ക്കുക").draft;
  d = operations.editOperatingField(d, "response", "വേറെ സമയം നോക്കുക").draft;
  assert.equal(operations.reviewOperatingPlan(scope, d).issue.reason, "interruption_needed");
  d = operations.editOperatingField(d, "interruption", "സമയം കിട്ടുന്നില്ല").draft;
  d = operations.editOperatingField(d, "workArea", "കടലാസ് ചന്ത").draft;
  const review = operations.reviewOperatingPlan(scope, d);
  assert.equal(review.draft.status, "self_reviewed");
  assert.deepEqual(review.draft.review.areas, { work: "കടലാസ് ചന്ത", handover: null });
  assert.equal(review.draft.review.steps.handover, null);
  assert.equal(operations.reviewOperatingPlan({ ...scope, revision: 1 }, review.draft).issue.reason, "scope_changed");
  assert.equal(operations.skipOperatingPlan(review.draft).review, null);
  assert.ok(Object.values(operations.clearOperatingPlan(review.draft).fields).every(value => value === ""));
});

test("the pack has no release flag, fallback, side effect or runtime inclusion", () => {
  assert.deepEqual(keys(draft), ["copies", "locale", "localeName", "lookup", "numberExampleScope", "scope", "sourceRevision", "status"]);
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copies));
  assert.ok(Object.values(draft.copies).every(Object.isFrozen));
  const noCopy = { status: "unavailable", text: null };
  for (const args of [
    ["firstCustomer", "self_reviewed"], ["unknown", "title"], ["__proto__", "toString"],
    ["canvas", "constructor"], ["evidence", "title"], [undefined, null], ["question", {}],
  ]) assert.deepEqual(draft.lookup(...args), noCopy);
  assert.deepEqual(model.canvasLocales, ["te", "hi", "en"]);
  assert.equal(model.isCanvasLocale("ml"), false);
  assert.match(shell, /VITE_ENABLE_FOUNDER_CANVAS === "true"/u);
  assert.doesNotMatch([shell, view, customerView, planView, quoteView, questionView, operatingView].join(""),
    /\blocale-review\b|\bmalayalamFounderCanvasDraft\b/u);
});
