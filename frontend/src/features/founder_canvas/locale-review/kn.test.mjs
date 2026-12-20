import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { compileFunction, runInNewContext } from "node:vm";
import ts from "typescript";

import { kannadaFounderCanvasDraft as draft } from "./kn.mjs";

const pin = "207cadf90240e1bd1c006c6e0848fd027776b182";
const base = "frontend/src/features/founder_canvas/";
const shell = "frontend/src/App.tsx";
const allowed = new Set([
  shell, ...["copy.ts", "model.ts", "index.tsx", "customer-copy.ts", "customer-model.ts", "customer.tsx",
    "written-quote-copy.ts", "written-quote-model.ts", "written-quote.tsx",
    "plan-review-copy.ts", "plan-review-model.ts", "plan-review.tsx"].map(file => base + file),
]);
const repo = realpathSync(fileURLToPath(new URL("../../../../..", import.meta.url)));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
if (realpathSync(git) !== git || realpathSync(objects) !== objects ||
    existsSync(path.join(git, "commondir")) ||
    existsSync(path.join(objects, "info", "alternates"))) throw new Error("Expected this project's Git store");
const env = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(git, "copy-review-no-global-config"),
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
function read(file) {
  assert.ok(allowed.has(file), file);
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
function compile(file, depend = {}) {
  const { outputText, diagnostics } = ts.transpileModule(read(base + file), {
    fileName: file, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  assert.deepEqual(diagnostics, []);
  const out = {};
  compileFunction(outputText, ["exports", "require"], { filename: file })(out, specifier => {
    assert.ok(Object.hasOwn(depend, specifier), "Unexpected dependency " + specifier);
    return depend[specifier];
  });
  return out;
}
const keys = table => Object.keys(table).sort();
const kn = /\p{Script=Kannada}/u;
const { host, canvas, firstCustomer, writtenQuote, planReview } = draft.copies;
const hostJs = read(shell);
const view = read(base + "index.tsx");
const customerView = read(base + "customer.tsx");
const quoteView = read(base + "written-quote.tsx");
const planView = read(base + "plan-review.tsx");
const model = compile("model.ts");
const customerModel = compile("customer-model.ts", { "./model.ts": model });
const quoteModel = compile("written-quote-model.ts", { "./model.ts": model });
const planModel = compile("plan-review-model.ts", {
  "./model.ts": model, "./customer-model.ts": customerModel,
});

const scopeMap = {
  canvas: ["copy.ts", "canvasCopy", 56],
  firstCustomer: ["customer-copy.ts", "firstCustomerCopy", 17],
  writtenQuote: ["written-quote-copy.ts", "writtenQuoteCopy", 44],
  planReview: ["plan-review-copy.ts", "planReviewCopy", 24],
};
const n = text => ({ text, locale: "en" });

test("142 distinct Kannada copy keys across four pinned React dictionaries and one shell entry", () => {
  assert.equal(draft.locale, "kn");
  assert.equal(draft.localeName, "ಕನ್ನಡ");
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.equal(draft.sourceRevision, pin);
  assert.equal(draft.scope, "react_founder_canvas_intake_customer_cost_quote_and_plan_copy_only");
  assert.deepEqual(keys(draft.copies), [...Object.keys(scopeMap), "host"].sort());
  let count = 0;
  for (const [scope, [file, name, expected]] of Object.entries(scopeMap)) {
    const original = dictionary(file, name);
    assert.deepEqual(keys(original), ["en", "hi", "te"]);
    const localized = draft.copies[scope];
    assert.equal(Object.keys(localized).length, expected);
    for (const fallback of Object.values(original)) {
      assert.deepEqual(keys(localized), keys(fallback), scope);
      for (const [key, value] of Object.entries(localized)) {
        assert.ok(value && value === value.trim() && kn.test(value), scope + "/" + key);
        assert.ok([...value].filter(char => /\p{Letter}/u.test(char)).every(char => kn.test(char)), key);
        assert.doesNotMatch(value, /(?:\uFFFD|\?\?\?|\{[^}]+\}|%[ds]|\b(?:TODO|placeholder|TBD)\b)/iu, key);
        assert.notEqual(value, fallback[key], key);
        assert.deepEqual(draft.lookup(scope, key), { status: "draft_text", text: value });
      }
    }
    count += expected;
  }
  assert.match(hostJs, /data-testid="open-founder-canvas"[\s\S]+?"Try a small business plan"/u);
  assert.deepEqual(keys(host), ["openFounderCanvas"]);
  assert.equal(host.openFounderCanvas, canvas.title);
  assert.deepEqual(draft.lookup("host", "openFounderCanvas"), { status: "draft_text", text: canvas.title });
  assert.equal(count + Object.keys(host).length, 142);
});

test("the actual pinned source binds headings, optional views, direction, field errors, focus and numeric keyboard hints", () => {
  for (const [matches, table] of [
    [view.matchAll(/\bc\.(\w+)/gu), canvas], [view.matchAll(/\bfc\.(\w+)/gu), firstCustomer],
    [view.matchAll(/\breviewCopy\.(\w+)/gu), planReview],
    [customerView.matchAll(/\bc\.(\w+)/gu), firstCustomer],
    [quoteView.matchAll(/\bc\.(\w+)/gu), writtenQuote],
    [planView.matchAll(/\bc\.(\w+)/gu), planReview],
  ]) for (const [, key] of matches) assert.equal(typeof table[key], "string", key);
  assert.match(view, /reviewCopy\.entry/u);
  assert.match(view, /reviewCopy\.title/u);
  assert.match(view, /const roleFields = \["buyer", "sell", "work", "delivery"\]/u);
  assert.match(view, /inputMode=\{field === "qty" \? "numeric" : "decimal"\}/u);
  assert.match(view, /inputMode=\{field === "amount" \? "decimal" : undefined\}/u);
  assert.match(view, /if \(focusNewCost !== null\)[^\n]+focus\(\)/u);
  assert.match(view, /aria-label=\{c\.removeCost \+ " " \+ \(index \+ 1\)\}/u);
  assert.match(view, /step === "cost" && !hideAmounts && <WrittenQuotePractice locale=\{locale\} \/>/u);
  assert.match(customerView, /"aria-describedby": \[hint && hook\(field \+ "-hint"\), invalid && hook\(field \+ "-error"\)/u);
  assert.match(customerView, /canvasCopy\[locale\]\[issue\.reason\]/u);
  assert.match(quoteView, /canvasCopy\[locale\]\[reason\] : c\[reason\]/u);
  assert.match(quoteView, /request\.quantity\.text : request\[field\]/u);
  assert.match(quoteView, /type="date"/u);
  assert.equal([...quoteView.matchAll(/inputMode="decimal"/gu)].length, 2);
  assert.match(quoteView, /"aria-describedby": invalid \? fieldId \+ "-check" : undefined/u);
  assert.match(quoteView, /data-stage=\{stage\}/u);
  assert.match(quoteView, /if \(result\) outcome\.current\?\.focus\(\)/u);
  assert.match(planView, /c\[view\.costs\]/u);
  assert.match(planView, /c\[view\.next\]/u);
  assert.match(planView, /tabIndex=\{-1\} role="status" data-testid=\{id\("cost-status"\)\}/u);
  assert.match(planView, /if \(view\.costs === "skipped" && skipping\.current\)[\s\S]*?status\.current\?\.focus\(\)/u);
  assert.match(view, /onEstimate=\{hideAmounts \? undefined : openEstimate\}/u);
  assert.doesNotMatch(view + customerView + quoteView + planView, /\bplaceholder\s*[:=]/u);
});

test("intake keeps distinct areas, optional trials and customer work, with no private data, purchases or demand", () => {
  assert.match(canvas.note, /ಕಲ್ಪಿತ ಅಭ್ಯಾಸ ಮಾತ್ರ.+ಏನನ್ನೂ ಕಳುಹಿಸುವುದಿಲ್ಲ, ಉಳಿಸುವುದಿಲ್ಲ/u);
  assert.match(canvas.privacy, /ಕಲ್ಪಿತ ಗುಂಪು, ಊರು ಅಥವಾ ಮಾರುಕಟ್ಟೆ.+ಹೆಸರು, ಸಂಪರ್ಕದ ವಿವರ ಅಥವಾ ಪೂರ್ಣ ವಿಳಾಸ ಬೇಡ/u);
  assert.match(canvas.private, /ವಿವರವನ್ನು ತೆಗೆದುಹಾಕಿದ್ದೇವೆ.+ಪೂರ್ಣ ವಿಳಾಸ ಇಲ್ಲದ ಕಲ್ಪಿತ ವಿವರ/u);
  assert.equal(new Set([canvas.sell, canvas.work, canvas.delivery]).size, 3);
  for (const key of [canvas.context, canvas.qty, canvas.costUnit, canvas.estimate,
    firstCustomer.entry, writtenQuote.entry, planReview.entry]) assert.match(key, /\(ಬೇಕಿದ್ದರೆ\)/u);
  const scope = { idea: "ಚೀಲದ ಹಿಡಿ ಸರಿಪಡಿಸುವುದು", trial: "ಒಂದು ಮಾದರಿ ತೋರಿಸಿ\nಹಿಡಿಯನ್ನು ಹೇಗೆ ಜೋಡಿಸುವುದು ಎಂದು ಹೇಳಿ", buyer: "" };
  const started = customerModel.openCustomerDraft(scope, null);
  assert.equal(started.fields.show, scope.trial);
  assert.equal(started.plan, null);
  assert.deepEqual(customerModel.confirmCustomerPlan(started).issue, { field: "buyer", reason: "missing" });
  const rejected = customerModel.confirmCustomerPlan(
    customerModel.editCustomerField(started, "buyer", "sample@example.invalid"),
  );
  assert.equal(rejected.issue.reason, "private");
  assert.equal(rejected.draft.fields.buyer, "");
  assert.match(firstCustomer.intro, /ಯೋಜನೆ ಮಾತ್ರ.+ಏನನ್ನೂ ಕಳುಹಿಸುವುದಿಲ್ಲ/u);
  assert.match(firstCustomer.caution, /ಖರೀದಿಸುತ್ತಾರೆ ಅನ್ನುವುದಕ್ಕೆ ಇದು ಸಾಕ್ಷಿಯಲ್ಲ/u);
  assert.match(firstCustomer.noSpend, /ಖರೀದಿಸುವ ಅಥವಾ ಯಾರಿಗೂ ಸಂದೇಶ ಕಳುಹಿಸುವ ಅಗತ್ಯವಿಲ್ಲ/u);
});

test("intake and itemized-cost copy follows the pinned numeric convention; missing amounts never count as zero", () => {
  const money = text => model.exactNumber(n(text), "rupees");
  const qty = text => model.exactNumber(n(text), "quantity");
  const baseRow = { id: 1, phase: "perTrialUnit", unit: "ಪ್ಯಾಕ್", item: "ನಮೂನೆಯ ಕಾಗದ", amount: n("0") };
  const estimate = (patch, quantity = qty("3")) =>
    model.estimateWithAddedCosts(money("0"), quantity, money("100.05"), [{ ...baseRow, ...patch }], "ಪ್ಯಾಕ್");
  assert.equal(estimate({}).totalPaise, 30015);
  const blank = estimate({ amount: n("") });
  assert.equal(blank.totalPaise, null);
  assert.equal(blank.trialPaise, 30015);
  assert.equal(blank.trialPartial, true);
  assert.equal(blank.lines[0].missing, "amountMissing");
  assert.equal(estimate({ unit: "ಕಿಲೋ" }).lines[0].missing, "unitMismatch");
  assert.equal(estimate({ item: "" }).lines[0].missing, "nameMissing");
  assert.equal(estimate({}, qty("")).lines[0].missing, "quantityMissing");
  assert.equal(qty("500").value, 500);
  assert.equal(qty("501").status, "invalid");
  assert.equal(qty("೩").status, "invalid");  // Exact pinned English path, not activated Kannada.
  assert.equal(money("100.005").status, "invalid");
  assert.equal(model.maxAddedCosts, 3);
  assert.match(canvas.partial, /ಪೂರ್ಣ ಮೊತ್ತ ಇನ್ನೂ ಗೊತ್ತಿಲ್ಲ.+ಖಾಲಿ ಬಿಟ್ಟ ಖರ್ಚು ಸೊನ್ನೆಯಲ್ಲ/u);
  assert.match(canvas.assumption, /ಸ್ಥಳೀಯ ಬೆಲೆಗಳೂ ಅಲ್ಲ, ನಿಜವಾದ ಖರ್ಚೂ ಅಲ್ಲ.+ಖರ್ಚೇ ಇಲ್ಲ ಅಂದರೆ ಮಾತ್ರ 0/u);
  assert.match(canvas.unitHint, /ಖಾಲಿ ಬಿಡಿ.+ಘಟಕವನ್ನೇ.+ಬೇರೆ ಘಟಕಕ್ಕೆ ಬದಲಿಸಿ ಲೆಕ್ಕ ಹಾಕುವುದಿಲ್ಲ/u);
  assert.match(canvas.costLimit, /ಮೂರು ಖರ್ಚುಗಳವರೆಗೆ/u);
  assert.match(canvas.wholeError, /1 ರಿಂದ 500.+0–9/u);
  assert.match(canvas.moneyError, /100\.05.+ಎರಡು ಅಂಕೆಗಳವರೆಗೆ/u);
  assert.doesNotMatch(canvas.wholeError + canvas.moneyError, /[೦-೯]/u);
});

test("the quote is unverified, separate from the estimate, and local scope, dates and charges are never guessed", () => {
  const scope = { item: "ಮಾದರಿ ಚೀಲ", spec: "ಚಿಕ್ಕ ಗಾತ್ರ", unit: "ಪ್ಯಾಕ್", quantity: n("3"), delivery: "ಕಲ್ಪಿತ ಮಾರುಕಟ್ಟೆ" };
  const day = "2026-10-19";
  const terms = {
    asOf: day, issued: "2026-10-18", validThrough: day, basis: "perUnit", price: n("100.05"),
    tax: { mode: "included", amount: n("") }, freight: { mode: "additional", amount: n("0") },
  };
  const review = (changes, offer = scope) => quoteModel.reviewWrittenQuote(scope, offer, { ...terms, ...changes });
  assert.equal(writtenQuote.item, canvas.costItem);
  assert.match(writtenQuote.request, /ನೀವು ಏನು ಕೇಳಿದ್ದೀರಿ/u);
  assert.match(writtenQuote.offer, /ಬರೆದು ಕೊಟ್ಟ ಬೆಲೆ ವಿವರ/u);
  assert.match(writtenQuote.note, /ಹೆಸರು, ಸಂಪರ್ಕದ ವಿವರ ಅಥವಾ ಪೂರ್ಣ ವಿಳಾಸ ಬೇಡ.+ಖಚಿತಪಡಿಸುವುದೂ ಇಲ್ಲ/u);
  assert.match(writtenQuote.outcome, /ಖಚಿತಪಡಿಸಿದ ಬೆಲೆಯಲ್ಲ.+ಅಂದಾಜು ಬದಲಾಗಿಲ್ಲ/u);
  assert.match(writtenQuote.included, /ಬೆಲೆಯಲ್ಲೇ ಸೇರಿದೆ/u);
  assert.match(writtenQuote.zeroHint, /ಬೇರೆ ಖರ್ಚಿಲ್ಲ.+ಸ್ಪಷ್ಟವಾಗಿ ಬರೆದಿದ್ದರೆ ಮಾತ್ರ 0/u);
  assert.match(writtenQuote.unknown, /ಬರೆದಿಲ್ಲ ಅಥವಾ ಗೊತ್ತಿಲ್ಲ/u);
  assert.match(writtenQuote.validThrough, /ಆ ದಿನವೂ ಸೇರಿದೆ/u);
  assert.match(writtenQuote.dateNeeded, /ದಿನಾಂಕ ನೋಡಿ ಬರೆಯಿರಿ/u);
  assert.match(writtenQuote.expired, /ಅವಧಿ ಮುಗಿದಿದೆ/u);
  for (const [field, value] of [["unit", "ಕಿಲೋ"], ["delivery", "ಬೇರೆ ಕಲ್ಪಿತ ಮಾರುಕಟ್ಟೆ"]]) {
    assert.deepEqual(review({}, { ...scope, [field]: value }), {
      state: "check", section: "offer", field, reason: "mismatch",
    });
  }
  assert.equal(review({}).totalPaise, 30015);
  assert.equal(review({ basis: "wholeLot" }).totalPaise, 10005);
  assert.equal(review({ validThrough: "" }).reason, "dateNeeded");
  assert.equal(review({ asOf: "2026-10-20" }).reason, "expired");
  assert.equal(review({ freight: { mode: "unknown", amount: n("0") } }).reason, "chargeNeeded");
  assert.equal(review({ freight: { mode: "additional", amount: n("") } }).reason, "amountNeeded");
  assert.doesNotMatch(quoteView, /\b(?:onApply|setEstimate|fetch|localStorage|sessionStorage|apiClient)\b/u);
});

test("Plan Review distinct progress, next actions and masking are copied from the pinned real state machine", () => {
  const scope = { idea: "ಚೀಲ ಸರಿಪಡಿಸುವುದು 99", trial: "ಹಿಡಿ ತೋರಿಸಿ", buyer: "" };
  const project = (buyer, customer, costs, masked = false) =>
    planModel.buildPlanReview({ ...scope, buyer }, customer, costs, masked);
  assert.equal(project("", null, "notStarted").next, "pickBuyer");
  const buyers = "ಕಲ್ಪಿತ ಮಾರುಕಟ್ಟೆಗೆ ಬರುವವರು";
  assert.equal(project(buyers, null, "skipped").next, "pickSignal");
  const d = customerModel.openCustomerDraft({ ...scope, buyer: buyers }, null);
  const watched = customerModel.editCustomerField(d, "watch", "ಅವರು ಏನು ಕೇಳುತ್ತಾರೆ");
  const signaled = customerModel.editCustomerField(watched, "signal", "ಒಬ್ಬರು ಉಪಯೋಗವನ್ನು ಹೇಳುತ್ತಾರೆ");
  const reviewed = customerModel.confirmCustomerPlan(signaled).draft;
  assert.equal(project(buyers, signaled, "entered").reviewed, false);
  assert.equal(project(buyers, reviewed, "entered").next, "watchSignal");
  assert.equal(project(buyers, reviewed, "incomplete").next, "checkCosts");
  const masked = project(buyers, reviewed, "entered", true);
  assert.equal(masked.fields, null);
  assert.doesNotMatch(JSON.stringify(masked), /99|paise|amount|quote/i);
  const progress = ["notStarted", "incomplete", "entered", "skipped"];
  const nextActions = ["pickBuyer", "pickSignal", "watchSignal", "checkCosts"];
  assert.equal(new Set(progress.map(key => planReview[key])).size, 4);
  assert.equal(new Set(nextActions.map(key => planReview[key])).size, 4);
  assert.match(planReview.incomplete, /ಗೊತ್ತಿಲ್ಲದ ಖರ್ಚು ಸೊನ್ನೆಯಲ್ಲ/u);
  assert.match(planReview.entered, /ಅಭ್ಯಾಸಕ್ಕಾಗಿ.+ಮೊತ್ತಗಳನ್ನು ಉಳಿಸಿಲ್ಲ/u);
  assert.match(planReview.hidden, /ಯೋಜನೆಯ ಬರಹದಲ್ಲಿ ಮೊತ್ತ ಇರಬಹುದು.+ಮರೆಮಾಡಿದ್ದೇವೆ/u);
  assert.match(planReview.planned, /ಗಮನಿಸಬೇಕಾದದ್ದು.+ಈಗಾಗಲೇ ಕಂಡದ್ದಲ್ಲ/u);
  assert.match(planReview.watchSignal, /ಬೇಡಿಕೆ ಇದೆ ಅನ್ನುವುದಕ್ಕೆ ಸಾಕ್ಷಿಯಲ್ಲ/u);
  assert.match(planReview.note, /ಖರೀದಿಸಿದ್ದಾರೆ ಅಥವಾ ಯಾವುದಾದರೂ ಖರ್ಚನ್ನು ಖಚಿತಪಡಿಸಲಾಗಿದೆ.+ಸಾಕ್ಷಿಯಲ್ಲ/u);
});

test("strict frozen draft provides no fallback, business-question copy, locale activation or hardware claims", () => {
  assert.equal(draft.numberExampleScope, "ascii_examples_only");
  assert.deepEqual(model.canvasLocales, ["te", "hi", "en"]);
  assert.match(hostJs, /import\.meta\.env\.VITE_ENABLE_FOUNDER_CANVAS === "true"/u);
  assert.match(hostJs, /language === "te" \|\| language === "hi" \|\| language === "en"/u);
  assert.doesNotMatch(hostJs + view + customerView + quoteView + planView, /locale-review|kannadaFounderCanvasDraft|business-question/u);
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copies));
  for (const table of Object.values(draft.copies)) assert.ok(Object.isFrozen(table));
  const unavailable = { status: "unavailable", text: null };
  for (const [scope, key] of [
    ["host", "title"], ["canvas", "entry"], ["firstCustomer", "private"], ["writtenQuote", "private"],
    ["planReview", "openFounderCanvas"], ["businessQuestion", "entry"], ["en", "title"], ["kn", "title"],
    ["constructor", "title"], ["canvas", "__proto__"], [null, "title"], ["canvas", null],
  ]) assert.deepEqual(draft.lookup(scope, key), unavailable);
  for (const key of ["released", "enabled", "nativeReviewProof", "browserReady", "imeReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
});
