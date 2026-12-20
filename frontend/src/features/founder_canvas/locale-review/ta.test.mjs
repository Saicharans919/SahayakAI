import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { compileFunction, runInNewContext } from "node:vm";
import ts from "typescript";

import { tamilFounderCanvasDraft as draft } from "./ta.mjs";

const pin = "998de7b645b55b21f5b640ae94fb71517186364e";
const feature = "frontend/src/features/founder_canvas/";
const hostPath = "frontend/src/App.tsx";
const allowed = new Set([
  hostPath, ...["copy.ts", "customer-copy.ts", "index.tsx", "customer.tsx",
    "model.ts", "customer-model.ts"].map(file => feature + file),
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
function blob(file) {
  assert.ok(allowed.has(file), "read only named pinned inputs");
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", pin + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
function dictionaries(file, binding) {
  const source = blob(feature + file);
  const prefix = "export const " + binding + " = ";
  assert.ok(source.startsWith(prefix) && source.trimEnd().endsWith(" as const;"));
  const literal = source.trimEnd().slice(prefix.length, -" as const;".length);
  return runInNewContext("(" + literal + ")", {}, { timeout: 1000 });
}
function loadPureModule(file, dependencies = {}) {
  const source = blob(feature + file);
  const translated = ts.transpileModule(source, {
    fileName: file, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  assert.deepEqual(translated.diagnostics, []);
  const result = { exports: {} };
  const onlyPinned = specifier => {
    assert.ok(Object.hasOwn(dependencies, specifier), "unexpected dependency " + specifier);
    return dependencies[specifier];
  };
  compileFunction(translated.outputText, ["exports", "require"], { filename: file })(result.exports, onlyPinned);
  return result.exports;
}

const { host, canvas, firstCustomer } = draft.copies;
const hostSource = blob(hostPath);
const canvasSource = blob(feature + "index.tsx");
const customerSource = blob(feature + "customer.tsx");
const originals = {
  host: {
    en: { openFounderCanvas: "Try a small business plan" },
    te: { openFounderCanvas: "చిన్నగా బిజినెస్ ప్లాన్ చేసి చూద్దాం" },
    hi: { openFounderCanvas: "छोटा कारोबार सोचकर देखें" },
  },
  canvas: dictionaries("copy.ts", "canvasCopy"),
  firstCustomer: dictionaries("customer-copy.ts", "firstCustomerCopy"),
};
const expectedCounts = { host: 1, canvas: 56, firstCustomer: 17 };
const keys = obj => Object.keys(obj).sort();
const tamil = /\p{Script=Tamil}/u;

test("pinned React shell, intake/itemized-cost and first-customer copy have exact namespaces and key parity", () => {
  assert.equal(draft.locale, "ta");
  assert.equal(draft.localeName, "தமிழ்");
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.equal(draft.sourceRevision, pin);
  assert.equal(draft.scope, "react_founder_canvas_intake_customer_and_itemized_cost_copy_only");
  assert.deepEqual(keys(draft.copies), keys(expectedCounts));
  for (const [scope, count] of Object.entries(expectedCounts)) {
    const translated = draft.copies[scope];
    assert.equal(Object.keys(translated).length, count, scope);
    assert.deepEqual(keys(originals[scope]), ["en", "hi", "te"]);
    for (const original of Object.values(originals[scope])) {
      assert.deepEqual(keys(translated), keys(original), scope);
      for (const [key, value] of Object.entries(translated)) {
        assert.equal(typeof value, "string", key);
        assert.ok(value === value.trim() && tamil.test(value), key);
        assert.ok([...value].filter(char => /\p{Letter}/u.test(char)).every(char => tamil.test(char)), key);
        assert.doesNotMatch(value, /(?:\uFFFD|\?\?\?|\{[^}]+\}|%[ds]|\b(?:TODO|placeholder|TBD)\b)/iu, key);
        assert.notEqual(value, original[key], key);
        assert.deepEqual(draft.lookup(scope, key), { status: "draft_text", text: value });
      }
    }
  }
  const entryMarkup = hostSource.slice(hostSource.indexOf('data-testid="open-founder-canvas"'));
  assert.ok(entryMarkup.startsWith('data-testid="open-founder-canvas"'));
  const entry = entryMarkup.slice(0, entryMarkup.indexOf("</button>"));
  for (const locale of ["en", "te", "hi"]) assert.ok(entry.includes(originals.host[locale].openFounderCanvas));
  assert.equal(host.openFounderCanvas, canvas.title);
});

test("copy is bound to current React labels, errors, hints, focus and row ordinal; pinned inputs have no placeholders", () => {
  assert.match(canvasSource, /const c = canvasCopy\[locale\]/u);
  assert.match(canvasSource, /const fc = firstCustomerCopy\[locale\]/u);
  assert.match(customerSource, /const c = firstCustomerCopy\[locale\]/u);
  for (const [used, table] of [
    [canvasSource.matchAll(/\bc\.(\w+)/gu), canvas],
    [canvasSource.matchAll(/\bfc\.(\w+)/gu), firstCustomer],
    [customerSource.matchAll(/\bc\.(\w+)/gu), firstCustomer],
  ]) for (const [, key] of used) assert.equal(typeof table[key], "string", key);

  assert.doesNotMatch(canvasSource + customerSource, /\bplaceholder\s*[:=]/u);
  assert.match(canvasSource, /textInput\("idea", true\)/u);
  assert.match(canvasSource, /inputMode=\{field === "qty" \? "numeric" : "decimal"\}/u);
  assert.match(canvasSource, /inputMode=\{field === "amount" \? "decimal" : undefined\}/u);
  assert.match(canvasSource, /"aria-required": field === "idea" \|\| field === "trial" \|\| undefined/u);
  assert.match(canvasSource, /"aria-describedby": invalid \? id\(field \+ "-error"\) : undefined/u);
  assert.match(canvasSource, /if \(focusNewCost !== null\)[^\n]+focus\(\)/u);
  assert.match(canvasSource, /requestAnimationFrame\(\(\) => addCostButton\.current\?\.focus\(\)\)/u);
  assert.match(canvasSource, /c\.costRow\} \{new Intl\.NumberFormat\(locale\)\.format\(index \+ 1\)/u);
  assert.match(canvasSource, /aria-label=\{c\.removeCost \+ " " \+ \(index \+ 1\)\}/u);
  assert.match(canvasSource, /aria-describedby=\{addedCosts\.length >= maxAddedCosts \? id\("cost-limit"\)/u);
  assert.match(canvasSource, /tabIndex=\{-1\} className="rounded-xl border border-borderSubtle/u);
  assert.match(customerSource, /'?\bconst hint = field === "show" \? c\.reuse : field === "watch" \? c\.watchHint : field === "signal" \? c\.signalHint/u);
  assert.match(customerSource, /"aria-describedby": \[hint && hook\(field \+ "-hint"\), invalid && hook\(field \+ "-error"\)/u);
  assert.match(customerSource, /canvasCopy\[locale\]\[issue\.reason\]/u);
  assert.match(customerSource, /summary\.current\?\.focus\(\)/u);
});

test("Tamil wording keeps roles, optional paths, privacy and no outreach separate", () => {
  assert.match(canvas.note, /கற்பனைப் பயிற்சி மட்டுமே.+அனுப்பவோ சேமிக்கவோ மாட்டோம்/u);
  assert.match(canvas.adult, /வயது வந்தவர்.+கற்பனை விவரங்களை மட்டுமே/u);
  assert.match(canvas.privacy, /கற்பனையான.+பெயர், தொடர்பு விவரம், முழு முகவரி வேண்டாம்/u);
  assert.match(canvas.private, /விவரம் நீக்கப்பட்டது.+முழு முகவரியோ இல்லாத/u);
  assert.match(canvas.unsupported, /விவரம் நீக்கப்பட்டது.+சட்டத்துக்கு உட்பட்ட/u);
  assert.match(canvas.reset, /பயிற்சி விவரங்களை அழித்துவிடுங்கள்/u);
  assert.equal(new Set([canvas.sell, canvas.work, canvas.delivery]).size, 3);
  for (const label of [canvas.context, canvas.qty, canvas.estimate, canvas.costUnit, firstCustomer.entry])
    assert.match(label, /\(விரும்பினால்\)/u);
  assert.match(firstCustomer.intro, /திட்டம் மட்டுமே.+எதையும் அனுப்ப மாட்டோம்/u);
  assert.match(firstCustomer.caution, /வாங்குவார்கள் என்பதற்கு இது ஆதாரம் அல்ல/u);
  assert.match(firstCustomer.noSpend, /வாங்கவோ யாருக்கும் செய்தி அனுப்பவோ தேவையில்லை/u);
  assert.match(canvas.assumption, /உள்ளூர் விலையோ உண்மையான செலவோ அல்ல/u);
  assert.match(canvas.masked, /தொகைகள் மறைக்கப்பட்டுள்ளன.+அப்படியே இருக்கும்/u);
});

test("draft's conservative ASCII examples and partial results agree with the actual pinned pure calculator", () => {
  const { canvasLocales, exactNumber, estimateWithAddedCosts, maxAddedCosts } = loadPureModule("model.ts");
  assert.deepEqual(canvasLocales, ["te", "hi", "en"]);
  assert.equal(draft.numberExampleScope, "ascii_examples_only");
  const parse = (text, kind) => exactNumber({ text, locale: "en" }, kind);
  const money = text => parse(text, "rupees");
  const quantity = text => parse(text, "quantity");
  assert.equal(quantity("1").value, 1);
  assert.equal(quantity("500").value, 500);
  for (const value of ["0", "501", "3.0", "௩"]) assert.equal(quantity(value).status, "invalid");
  assert.deepEqual(money(""), { status: "missing", value: null, reason: "missing_input" });
  assert.deepEqual(money("0"), { status: "ok", value: 0, reason: null });
  assert.equal(money("100.05").value, 10005);
  for (const value of ["100.005", "₹100", "1,000.00", "௧௦௦.௦௫", "௧0.05"]) {
    assert.equal(money(value).status, "invalid");
  }
  assert.match(canvas.wholeError, /1 முதல் 500 வரை ஒரு முழு எண்.+0–9 இலக்கங்களை மட்டும்/u);
  assert.match(canvas.moneyError, /0–9 இலக்கங்களை மட்டும்.+100\.05.+இரண்டு இலக்கங்கள் வரை.+காற்புள்ளி/u);
  assert.doesNotMatch(canvas.wholeError + canvas.moneyError, /[௦-௯]/u);
  assert.equal(maxAddedCosts, 3);
  assert.match(canvas.costLimit, /மூன்று செலவுகள் வரை/u);

  const one = { id: 1, phase: "oneTime", item: "மாதிரிப் பெட்டி", unit: "", amount: { text: "10", locale: "en" } };
  const per = { id: 2, phase: "perTrialUnit", item: "காகிதம்", unit: "பொட்டலம்", amount: { text: "0.05", locale: "en" } };
  const row = (edits, qty = quantity("3"), first = money("0")) =>
    estimateWithAddedCosts(first, qty, money("100.05"), [one, { ...per, ...edits }], "பொட்டலம்");
  assert.equal(row({}).totalPaise, 31030);
  assert.equal(row({ unit: "" }).totalPaise, 31030);
  const blank = row({ amount: { text: "", locale: "en" } });
  const zero = row({ amount: { text: "0", locale: "en" } });
  assert.equal(blank.lines[1].missing, "amountMissing");
  assert.equal(blank.totalPaise, null);
  assert.equal(blank.trialPaise, 30015);
  assert.equal(blank.trialPartial, true);
  assert.equal(zero.lines[1].paise, 0);
  assert.equal(zero.totalPaise, 31015);
  assert.equal(row({ item: "" }).lines[1].missing, "nameMissing");
  assert.equal(row({ unit: "கிலோ" }).lines[1].missing, "unitMismatch");
  assert.equal(row({}, quantity("")).lines[1].missing, "quantityMissing");
  assert.equal(row({}, quantity("3"), money("")).setupPartial, true);
  assert.match(canvas.partial, /முழுச் செலவு இன்னும் தெரியவில்லை.+காலியாக விட்ட செலவு பூஜ்யம் அல்ல/u);
  assert.match(canvas.amountMissing, /செலவு இல்லையென்றால் மட்டும் 0/u);
  assert.match(canvas.unitHint, /காலியாக விடுங்கள்.+அதே அலகை.+வேறு அலகுக்கு மாற்றிக் கணக்கிட மாட்டோம்/u);
  for (const reason of ["amountMissing", "nameMissing", "quantityMissing", "unitMismatch"]) {
    assert.equal(draft.lookup("canvas", reason).status, "draft_text");
  }
});

test("pinned first-customer result is a plan, not captured demand; edit invalidates it", () => {
  const model = loadPureModule("model.ts");
  const { openCustomerDraft, editCustomerField, confirmCustomerPlan, customerFields } =
    loadPureModule("customer-model.ts", { "./model.ts": model });
  const context = {
    idea: "பள்ளிப் பையின் கைப்பிடியைச் சரி செய்யலாம்",
    trial: "கைப்பிடியின் மாதிரியைக் காட்டுங்கள்\nஒரு சின்ன விளக்கம் சொல்லுங்கள்",
    buyer: "",
  };
  const started = openCustomerDraft(context, null);
  assert.deepEqual(customerFields, ["show", "buyer", "watch", "signal"]);
  assert.equal(started.fields.show, context.trial);
  assert.equal(started.plan, null);
  assert.equal(confirmCustomerPlan(started).issue.reason, "missing");
  assert.equal(confirmCustomerPlan(started).issue.field, "buyer");
  const drafted = editCustomerField(editCustomerField(editCustomerField(started,
    "buyer", "கற்பனைச் சந்தைக்கு வருபவர்கள்"), "watch", "கைப்பிடி பற்றி என்ன கேட்கிறார்கள்"),
    "signal", "மாதிரி எதற்குப் பயன்படுகிறது என்று ஒருவர் சொல்கிறார்");
  const reviewed = confirmCustomerPlan(drafted);
  assert.equal(reviewed.ok, true);
  assert.deepEqual(keys(reviewed.draft.plan), keys(drafted.fields));
  assert.equal(editCustomerField(reviewed.draft, "signal", "").plan, null);
  const rejected = confirmCustomerPlan(editCustomerField(drafted, "buyer", "sample@example.invalid"));
  assert.equal(rejected.issue.reason, "private");
  assert.equal(rejected.draft.fields.buyer, "");
  assert.equal(rejected.draft.plan, null);
  assert.match(firstCustomer.plan, /கற்பனைத் திட்டம்/u);
  assert.match(firstCustomer.caution, /ஆதாரம் அல்ல/u);
});

test("review-only export cannot activate Tamil, fall back to another surface, or cover the later quote lane", () => {
  assert.match(hostSource, /import\.meta\.env\.VITE_ENABLE_FOUNDER_CANVAS === "true"\s+\? lazy/u);
  assert.match(hostSource, /language === "te" \|\| language === "hi" \|\| language === "en" \? language : null/u);
  assert.match(hostSource, /if \(view === "founder-canvas" && !canvasAllowed\) resetHome\(\)/u);
  assert.doesNotMatch(hostSource + canvasSource + customerSource, /locale-review|tamilFounderCanvasDraft|written-quote-copy/u);
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(draft.copies));
  for (const value of Object.values(draft.copies)) assert.ok(Object.isFrozen(value));
  for (const key of ["released", "enabled", "nativeReviewProof", "browserReady", "ttsReady", "asrReady", "imeReady"])
    assert.equal(Object.hasOwn(draft, key), false);
  const unavailable = { status: "unavailable", text: null };
  for (const [surface, key] of [
    ["host", "title"], ["canvas", "openFounderCanvas"], ["firstCustomer", "private"], ["canvas", "entry"],
    ["canvas", "writtenQuoteOpen"], ["writtenQuote", "title"], ["ta", "costAmount"], ["en", "title"],
    ["canvas", "__proto__"], ["constructor", "reset"], [null, "title"], ["canvas", null],
  ]) assert.deepEqual(draft.lookup(surface, key), unavailable);
});
