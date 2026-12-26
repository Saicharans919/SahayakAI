import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { compileFunction, runInNewContext } from "node:vm";
import ts from "typescript";

import { tamilFounderCanvasDraft as base } from "./ta.mjs";
import { tamilFounderCanvasWrittenQuoteDraft as quoteDraft } from "./ta-written-quote.mjs";
import { tamilFounderCanvasPlanQuestionDraft as draft } from "./ta-plan-question.mjs";

const pin = "1371c7f5391ea8f46a6af72b9c7b02890b94f82e";
const basePin = "998de7b645b55b21f5b640ae94fb71517186364e";
const quotePin = "666e01ba14f9a32f64b8a259d834554fa99ed2f5";
const dir = "frontend/src/features/founder_canvas/";
const shellPath = "frontend/src/App.tsx";
const numbersPath = "frontend/src/i18n/localNumbers.ts";
const files = new Set([
  ...["copy.ts", "customer-copy.ts", "written-quote-copy.ts", "plan-review-copy.ts",
    "business-question-copy.ts", "index.tsx", "customer.tsx", "plan-review.tsx", "business-question.tsx",
    "model.ts", "customer-model.ts", "plan-review-model.ts", "business-question-model.ts",
    "question-engine/intake.js", "question-engine/vernacular-clues.js"].map(file => dir + file),
  shellPath, numbersPath,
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
function read(pathname, revision = pin) {
  assert.ok(
    (revision === pin && files.has(pathname)) ||
    (revision === basePin && [dir + "copy.ts", dir + "customer-copy.ts", shellPath].includes(pathname)) ||
    (revision === quotePin && pathname === dir + "written-quote-copy.ts"), pathname,
  );
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + pathname], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
function dictionary(file, name, revision = pin) {
  const code = read(dir + file, revision).trimEnd();
  const lead = "export const " + name + " = ";
  assert.ok(code.startsWith(lead) && code.endsWith(" as const;"));
  return runInNewContext("(" + code.slice(lead.length, -" as const;".length) + ")", {}, { timeout: 1000 });
}
function load(pathname, depend = {}) {
  const { outputText, diagnostics } = ts.transpileModule(read(pathname), {
    fileName: pathname, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  assert.deepEqual(diagnostics, []);
  const out = {};
  compileFunction(outputText, ["exports", "require"], { filename: pathname })(out, specifier => {
    assert.ok(Object.hasOwn(depend, specifier), "Unexpected dependency " + specifier);
    return depend[specifier];
  });
  return out;
}

const priorCanvas = dictionary("copy.ts", "canvasCopy", basePin);
const currentCanvas = dictionary("copy.ts", "canvasCopy");
const priorCustomer = dictionary("customer-copy.ts", "firstCustomerCopy", basePin);
const currentCustomer = dictionary("customer-copy.ts", "firstCustomerCopy");
const priorQuote = dictionary("written-quote-copy.ts", "writtenQuoteCopy", quotePin);
const currentQuote = dictionary("written-quote-copy.ts", "writtenQuoteCopy");
const currentPlans = dictionary("plan-review-copy.ts", "planReviewCopy");
const currentQuestions = dictionary("business-question-copy.ts", "businessQuestionCopy");

const { canvasDelta, customerDelta, planReview, question } = draft.copies;
const shell = read(shellPath);
const host = read(dir + "index.tsx");
const customerView = read(dir + "customer.tsx");
const planView = read(dir + "plan-review.tsx");
const questionView = read(dir + "business-question.tsx");
const numbers = load(numbersPath);
const model = load(dir + "model.ts", { "../../i18n/localNumbers.ts": numbers });
const customer = load(dir + "customer-model.ts", { "./model.ts": model });
const { buildPlanReview } = load(dir + "plan-review-model.ts", {
  "./customer-model.ts": customer, "./model.ts": model,
});
const { founderQuestionLimit, guideFounderQuestion } = load(dir + "business-question-model.ts", { "./model.ts": model });
const clues = load(dir + "question-engine/vernacular-clues.js");
const { founderQuestionIntake } = load(dir + "question-engine/intake.js", { "./vernacular-clues.js": clues });

const keys = obj => Object.keys(obj).sort();
const tamil = /\p{Script=Tamil}/u;
const locales = ["en", "hi", "te"];

function entryMarkup(source) {
  const start = source.indexOf('data-testid="open-founder-canvas"');
  assert.ok(start >= 0);
  return source.slice(start, source.indexOf("</button>", start));
}

test("exact 49-string delta; all 118 previous string keys survive with no drift in the three source locales", () => {
  assert.equal(draft.locale, "ta");
  assert.equal(draft.localeName, "தமிழ்");
  assert.equal(draft.sourceRevision, pin);
  assert.deepEqual(draft.priorDrafts, { baseCopy: basePin, writtenQuote: quotePin });
  assert.equal(base.sourceRevision, basePin);
  assert.equal(quoteDraft.sourceRevision, quotePin);
  assert.deepEqual(keys(draft.copies), ["canvasDelta", "customerDelta", "planReview", "question"]);
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.equal(draft.scope, "react_founder_canvas_plan_question_and_two_copy_additions_only");
  assert.deepEqual(entryMarkup(shell), entryMarkup(read(shellPath, basePin)));
  for (const current of [currentCanvas, currentCustomer, currentQuote, currentPlans, currentQuestions]) {
    assert.deepEqual(keys(current), locales);
  }
  for (const locale of locales) {
    for (const [before, after, copy, additions, baseline, latest, translated] of [
      [priorCanvas, currentCanvas, canvasDelta, ["costRowFor"], 56, 57, base.copies.canvas],
      [priorCustomer, currentCustomer, customerDelta, ["reviewAgain"], 17, 18, base.copies.firstCustomer],
      [priorQuote, currentQuote, {}, [], 44, 44, quoteDraft.copy],
    ]) {
      assert.equal(Object.keys(before[locale]).length, baseline);
      assert.equal(Object.keys(after[locale]).length, latest);
      assert.deepEqual(keys(before[locale]), keys(translated));
      assert.deepEqual(keys(after[locale]).filter(key => !Object.hasOwn(before[locale], key)), additions);
      assert.deepEqual(keys(copy), additions);
      for (const key of keys(before[locale])) assert.equal(after[locale][key], before[locale][key], locale + "/" + key);
    }
    assert.equal(Object.keys(currentPlans[locale]).length, 24);
    assert.equal(Object.keys(currentQuestions[locale]).length, 23);
    assert.deepEqual(keys(planReview), keys(currentPlans[locale]));
    assert.deepEqual(keys(question), keys(currentQuestions[locale]));
  }
  const previous = Object.values(base.copies).reduce((sum, table) => sum + Object.keys(table).length, 0)
    + Object.keys(quoteDraft.copy).length;
  const added = Object.values(draft.copies).reduce((sum, table) => sum + Object.keys(table).length, 0);
  assert.equal(previous, 118);
  assert.equal(added, 49);
  assert.equal(previous + added, 167);
});

test("Tamil copy has no untranslated fallback; the exact {n} template is the only interpolation", () => {
  for (const [scope, source] of [
    ["canvasDelta", currentCanvas], ["customerDelta", currentCustomer],
    ["planReview", currentPlans], ["question", currentQuestions],
  ]) for (const [key, text] of Object.entries(draft.copies[scope])) {
    assert.ok(text && text === text.trim() && tamil.test(text), scope + "/" + key);
    const words = key === "costRowFor" ? text.replace("{n}", "") : text;
    assert.ok([...words].filter(ch => /\p{Letter}/u.test(ch)).every(ch => tamil.test(ch)), key);
    assert.doesNotMatch(text, /(?:\uFFFD|\?\?\?|%[ds]|\b(?:TODO|placeholder|TBD)\b)/iu, key);
    const placeholders = key === "costRowFor" ? ["{n}"] : [];
    assert.deepEqual(text.match(/\{[^}]*\}/gu) ?? [], placeholders, key);
    assert.doesNotMatch(text.replace("{n}", ""), /[{}]/u, key);
    for (const locale of locales) {
      assert.notEqual(text, source[locale][key], key);
      assert.deepEqual(source[locale][key].match(/\{[^}]*\}/gu) ?? [], placeholders, locale + "/" + key);
    }
    assert.deepEqual(draft.lookup(scope, key), { status: "draft_text", text });
  }
  assert.match(host, /line\.phase === "perTrialUnit" && <>\{c\.costRowFor\.replace\("\{n\}", quantity\.text\)\}: /u);
  const quantity = "003";
  assert.equal(canvasDelta.costRowFor.replace("{n}", quantity), "003-க்கான மொத்தம்");
  assert.equal(model.exactNumber({ text: quantity, locale: "en" }, "quantity").value, 3);
  assert.match(host, /lineResult\.paise === null \? c\[lineResult\.missing \?\? "amountMissing"\]/u);
  assert.doesNotMatch(questionView + planView, /\bplaceholder\s*[:=]/u);
});

test("question bindings support typed use, bounded input and explicit next-step choice, not a voice or price feature", () => {
  const direct = [...questionView.matchAll(/\bc\.(\w+)/gu)].map(match => match[1]);
  assert.deepEqual([...new Set([...direct, "firstCustomer", "assumptionEstimate", "mixed", "unrelated", "evidence"])].sort(), keys(question));
  assert.match(host, /!hideAmounts && <FounderBusinessQuestion/u);
  assert.match(host, /onChange=\{editQuestion\} onCheck=\{checkQuestion\} onFollow=\{followQuestion\} onAddIdea=\{focusQuestionIdea\}/u);
  assert.match(questionView, /<label htmlFor=\{id\("input"\)\}/u);
  assert.match(questionView, /<textarea[\s\S]*?maxLength=\{founderQuestionLimit\}/u);
  assert.match(questionView, /aria-describedby=\{id\("hint"\) \+ \(guide\?\.kind === "blocked" \? " " \+ id\("error"\) : ""\)\}/u);
  assert.match(questionView, /if \(guide\?\.kind === "blocked"\) input\.current\?\.focus\(\);\s+else if \(guide\) outcome\.current\?\.focus\(\)/u);
  assert.match(questionView, /onClick=\{\(\) => \{ onChange\(""\); input\.current\?\.focus\(\); \}\}/u);
  assert.match(questionView, /tabIndex=\{-1\} className="space-y-2 rounded-xl/u);
  assert.match(questionView, /canvasCopy\[locale\]\[guide\.issue\]/u);
  assert.match(questionView, /next && !needsIdea && <button type="button"[^>]+onClick=\{onFollow\}/u);
  assert.match(question.note, /கற்பனை விவரங்களைப் பயன்படுத்துங்கள்.+பெயர், தொடர்பு விவரம், முழு முகவரி வேண்டாம்/u);
  assert.match(question.notAnswer, /பயிற்சிக்கான ஒரு யோசனை மட்டுமே.+பதில் அல்ல/u);
  assert.match(question.offline, /இணையமில்லா பயிற்சியில் இதற்குப் பதில் சொல்ல முடியாது/u);
  assert.match(question.evidence, /சரிபார்க்கப்பட்ட தகவல் தேவை/u);
  assert.match(question.unknown, /கேள்வி இல்லாமலும் தொடரலாம்/u);
  assert.match(question.firstCustomer, /வாங்குபவர்களைக் கண்டுபிடித்துத் தராது/u);
  assert.match(question.assumptionEstimate, /என்ன விலை வைக்க வேண்டும் என்றோ.+உங்கள் பகுதியில் என்ன விலை என்றோ இது சொல்லாது/u);
  assert.match(question.writtenQuoteTerms, /இப்போது என்ன விலை என்று சொல்ல முடியாது.+சரிபார்க்கப்பட்ட விலை என்று எடுத்துக்கொள்ள வேண்டாம்/u);
  assert.ok(question.trialEstimate.includes(base.copies.canvas.estimate.replace(" (விரும்பினால்)", "")));
  assert.ok(question.trialQuote.includes(quoteDraft.copy.entry.replace(" (விரும்பினால்)", "")));
  assert.match(question.trialQuote, /முதலில் செலவுகளை எழுத வேண்டியதில்லை/u);
});

test("actual pinned question core keeps exact authored wording, enforces 300, and withholds answers and figures", () => {
  const input = { idea: "Fit reversible clips on a practice cover", buyer: "Fictional learners" };
  const guide = (q, edits = {}, engine = founderQuestionIntake) => guideFounderQuestion({ ...input, ...edits, question: q }, engine);
  assert.equal(founderQuestionLimit, 300);
  assert.deepEqual(guide(" ".repeat(3), {}, () => { throw new Error("Blank must not call engine"); }), { kind: "empty" });
  assert.equal(guide("x".repeat(300)).question.length, 300);
  assert.deepEqual(guide("x".repeat(301)), { kind: "blocked", issue: "format" });
  assert.deepEqual(guide("Use sample@\nexample.invalid"), { kind: "blocked", issue: "private" });
  const unknown = "  எந்த மாதிரியைக் காட்டினால் நல்லது?\nஇன்னும் முடிவு செய்யவில்லை.  ";
  assert.deepEqual(guide(unknown), { kind: "cannotAnswerOffline", question: unknown, reason: "unrecognized" });
  const local = "What are the local prices for an invented pack?";
  assert.deepEqual(guide(local), { kind: "localPriceUnavailable", question: local, next: "writtenQuoteTerms" });
  for (const testCase of [
    ["How can I reach my first customer?", "firstCustomer"],
    ["शुरू करने में कितना खर्च लगेगा?", "assumptionEstimate"],
  ]) {
    const result = guide(testCase[0]);
    assert.equal(result.kind, "practice");
    assert.equal(result.next, testCase[1]);
    assert.deepEqual(keys(result), ["buyerMissing", "kind", "next", "question"]);
  }
  assert.equal(guide("What should I charge?", { idea: "" }).kind, "addIdea");
  assert.equal(guide("What loan do I qualify for?").reason, "evidence");
  assert.equal(guide("How do I find my first customer and what are the local prices?").reason, "mixed");
  assert.deepEqual(guide(local, {}, null), { kind: "cannotAnswerOffline", question: local, reason: "unavailable" });
});

test("customer re-review, Plan Review masking and progress use the actual pinned state, not verified outcomes", () => {
  assert.match(customerView, /draft\.reviewAgain && <p[^>]+role="status"[\s\S]*?\{c\.reviewAgain\}/u);
  assert.match(customerDelta.reviewAgain, /முயற்சியோ வாங்குபவர் குழுவோ மாறிவிட்டது.+எதைக் காட்டுவது, எதைக் கவனிப்பது என்பதை மீண்டும்/u);
  assert.match(planView, /c\[view\.costs\]/u);
  assert.match(planView, /c\[view\.next\]/u);
  assert.match(planView, /tabIndex=\{-1\} role="status" data-testid=\{id\("cost-status"\)\}/u);
  assert.match(planView, /if \(view\.costs === "skipped" && skipping\.current\)[\s\S]+?status\.current\?\.focus\(\)/u);
  assert.match(host, /onEstimate=\{hideAmounts \? undefined : openEstimate\}/u);
  assert.match(planReview.note, /கற்பனைத் திட்டம்.+யாராவது வாங்கினார்கள் என்றோ.+செலவையும் சரிபார்த்துவிட்டோம் என்றோ.+தெரியாது/u);
  assert.match(planReview.incomplete, /தெரியாத செலவுகள் பூஜ்யம் அல்ல/u);
  assert.match(planReview.entered, /தொகைகள் சேமிக்கப்படவில்லை/u);
  assert.match(planReview.planned, /இனிமேல் கவனிக்க வேண்டியது.+ஏற்கெனவே பார்த்தது அல்ல/u);
  assert.match(planReview.hidden, /திட்டத்தில் தொகைகள் இருக்கலாம்.+திட்ட விவரங்களும் மறைக்கப்பட்டுள்ளன/u);

  const scope = { idea: "மாதிரி 99", trial: "கைப்பிடியைக் காட்டுங்கள்", buyer: "கற்பனைச் சந்தைக்கு வருபவர்கள்" };
  const fresh = customer.openCustomerDraft(scope, null);
  const before = customer.editCustomerField(customer.editCustomerField(fresh, "watch", "என்ன கேட்கிறார்கள்"),
    "signal", "ஒருவர் அதன் பயனைச் சொல்கிறார்");
  const accepted = customer.confirmCustomerPlan(before).draft;
  for (const change of [{ trial: "சின்ன ஓவியத்தைக் காட்டுங்கள்" }, { buyer: "கற்பனைப் பழுதுபார்ப்பவர்கள்" }]) {
    const changed = { ...scope, ...change };
    const stale = customer.openCustomerDraft(changed, accepted);
    assert.equal(stale.reviewAgain, true);
    assert.equal(stale.plan, null);
    assert.equal(buildPlanReview(changed, stale, "notStarted", false).reviewed, false);
  }
  assert.equal(buildPlanReview(scope, accepted, "entered", false).next, "watchSignal");
  assert.equal(buildPlanReview(scope, accepted, "incomplete", false).next, "checkCosts");
  assert.equal(buildPlanReview(scope, null, "skipped", false).costs, "skipped");
  assert.equal(buildPlanReview({ ...scope, buyer: "" }, null, "notStarted", false).next, "pickBuyer");
  assert.equal(buildPlanReview(scope, null, "notStarted", false).next, "pickSignal");
  const masked = buildPlanReview(scope, accepted, "entered", true);
  assert.deepEqual(masked, { fields: null, reviewed: true, costs: "entered", next: "watchSignal" });
  assert.doesNotMatch(JSON.stringify(masked), /99|paise|quote|amount/u);
});

test("unreleased Tamil copy has no broad surface, operating-plan keys, integration or language/voice switches", () => {
  assert.deepEqual(model.canvasLocales, ["te", "hi", "en"]);
  assert.match(shell, /import\.meta\.env\.VITE_ENABLE_FOUNDER_CANVAS === "true"/u);
  assert.match(shell, /language === "te" \|\| language === "hi" \|\| language === "en"/u);
  assert.doesNotMatch(shell + host + customerView + planView + questionView, /locale-review|tamilFounderCanvasPlanQuestionDraft|OperatingPlanPractice/u);
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copies) && Object.isFrozen(draft.priorDrafts));
  for (const table of Object.values(draft.copies)) assert.ok(Object.isFrozen(table));
  const unavailable = { status: "unavailable", text: null };
  for (const [surface, key] of [
    ["canvasDelta", "title"], ["customerDelta", "entry"], ["canvas", "costRowFor"],
    ["question", "private"], ["question", "chooseOperating"], ["operatingPlan", "title"],
    ["writtenQuote", "entry"], ["planReview", "costRowFor"], ["ta", "entry"],
    ["constructor", "title"], ["question", "__proto__"], ["question", null],
  ]) assert.deepEqual(draft.lookup(surface, key), unavailable);
  for (const key of ["released", "enabled", "nativeReviewProof", "browserReady", "imeReady", "ttsReady", "asrReady"])
    assert.equal(Object.hasOwn(draft, key), false);
});
