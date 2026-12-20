import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { compileFunction, runInNewContext } from "node:vm";
import ts from "typescript";

import { tamilFounderCanvasDraft as shared } from "./ta.mjs";
import { tamilFounderCanvasWrittenQuoteDraft as draft } from "./ta-written-quote.mjs";

const pin = "666e01ba14f9a32f64b8a259d834554fa99ed2f5";
const basePin = "e7307c097dfc83f65439b6b7c5f1246ea92a1908";
const prefix = "frontend/src/features/founder_canvas/";
const files = [
  "frontend/src/App.tsx", ...["index.tsx", "copy.ts", "model.ts", "written-quote-copy.ts",
    "written-quote.tsx", "written-quote-model.ts"].map(file => prefix + file),
];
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
function read(file, rev = pin) {
  assert.ok((rev === pin && files.includes(file)) || (rev === basePin && file === prefix + "locale-review/ta.mjs"));
  return execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", rev + ":" + file], {
    cwd: repo, env, encoding: "utf8", maxBuffer: 200_000,
  });
}
function dictionary(file, binding) {
  const source = read(prefix + file).trimEnd();
  const lead = "export const " + binding + " = ";
  assert.ok(source.startsWith(lead) && source.endsWith(" as const;"));
  return runInNewContext("(" + source.slice(lead.length, -" as const;".length) + ")", {}, { timeout: 1000 });
}
function compile(file, dependencies = {}) {
  const { outputText, diagnostics } = ts.transpileModule(read(prefix + file), {
    fileName: file, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  assert.deepEqual(diagnostics, []);
  const out = {};
  compileFunction(outputText, ["exports", "require"], { filename: file })(out, name => {
    assert.ok(Object.hasOwn(dependencies, name), "Unexpected dependency " + name);
    return dependencies[name];
  });
  return out;
}
const { copy } = draft;
const keys = table => Object.keys(table).sort();
const quote = read(prefix + "written-quote.tsx");
const host = read(prefix + "index.tsx");
const shell = read("frontend/src/App.tsx");
const adaptedNumbers = compile("model.ts");
const { matchQuoteScopes, quoteFields, reviewQuoteRequest, reviewWrittenQuote } =
  compile("written-quote-model.ts", { "./model.ts": adaptedNumbers });
const original = dictionary("written-quote-copy.ts", "writtenQuoteCopy");
const inherited = dictionary("copy.ts", "canvasCopy");
const tamil = /\p{Script=Tamil}/u;
const n = (text, locale = "en") => ({ text, locale });
const scope = {
  item: "மாதிரிப் பை", spec: "சின்னப் பை", unit: "பொட்டலம்",
  quantity: n("3"), delivery: "கற்பனைச் சந்தை",
};
const day = "2026-10-19";
const terms = {
  asOf: day, issued: "2026-10-18", validThrough: day,
  basis: "perUnit", price: n("100.05"),
  tax: { mode: "included", amount: n("") }, freight: { mode: "additional", amount: n("0") },
};

test("exactly 44 pinned written-quote copy keys; four inherited errors remain with the existing 74-string draft", () => {
  assert.equal(draft.locale, "ta");
  assert.equal(draft.localeName, "தமிழ்");
  assert.equal(draft.sourceRevision, pin);
  assert.equal(draft.sharedCopyRevision, basePin);
  assert.equal(draft.scope, "react_founder_canvas_written_quote_copy_only");
  assert.equal(draft.status, "unreviewed_copy_draft");
  assert.equal(draft.numberExampleScope, shared.numberExampleScope);
  assert.deepEqual(keys(original), ["en", "hi", "te"]);
  assert.equal(Object.keys(copy).length, 44);

  const inheritedSource = read(prefix + "locale-review/ta.mjs", basePin);
  const rewritten = inheritedSource.replace("export const tamilFounderCanvasDraft =", "const tamilFounderCanvasDraft =");
  const pinnedShared = compileFunction(rewritten + "\nreturn tamilFounderCanvasDraft;", [])();
  const genericReasons = ["missing", "format", "private", "unsupported"];
  for (const locale of keys(original)) {
    assert.deepEqual(keys(copy), keys(original[locale]), locale);
    for (const key of genericReasons) assert.equal(typeof inherited[locale][key], "string", key);
    for (const [key, value] of Object.entries(copy)) {
      assert.ok(value && value === value.trim() && tamil.test(value), key);
      assert.ok([...value].filter(char => /\p{Letter}/u.test(char)).every(char => tamil.test(char)), key);
      assert.doesNotMatch(value, /(?:\uFFFD|\?\?\?|\{[^}]+\}|%[ds]|\b(?:TODO|placeholder|TBD)\b)/iu, key);
      assert.notEqual(value, original[locale][key], key);
      assert.deepEqual(draft.lookup(key), { status: "draft_text", text: value }, key);
    }
  }
  assert.equal(copy.item, shared.copies.canvas.costItem);
  assert.match(copy.unit, /எண்ணும் அலகு/u);
  for (const key of genericReasons) {
    assert.equal(shared.lookup("canvas", key).text, pinnedShared.copies.canvas[key]);
    assert.deepEqual(draft.lookup(key), { status: "unavailable", text: null });
  }
});

test("pinned React panel binds every review string; stage roles and keyboard targets stay distinct", () => {
  assert.match(quote, /writtenQuoteCopy\[locale\]\.entry/u);
  assert.match(quote, /const c = writtenQuoteCopy\[locale\]/u);
  assert.match(quote, /writtenQuoteCopy\[locale\]\.entry[\s\S]*?open && <QuoteDraft locale=\{locale\}/u);
  assert.match(quote, /type Stage = "request" \| "offer" \| "terms"/u);
  assert.match(quote, /data-stage=\{stage\}/u);
  assert.match(quote, /tabIndex=\{-1\} className="text-lg font-extrabold">\{c\[stage\]\}/u);
  assert.match(quote, /stage === "offer" && <details>[\s\S]*?request\.quantity\.text : request\[field\]/u);
  assert.match(quote, /stage === "request" \? request : offer/u);
  assert.match(quote, /"aria-describedby": invalid \? fieldId \+ "-check" : undefined/u);
  assert.match(quote, /reason === "missing" \|\| reason === "format" \|\| reason === "private" \|\| reason === "unsupported"[\s\S]*?canvasCopy\[locale\]\[reason\] : c\[reason\]/u);
  assert.match(quote, /role="alert" data-testid=\{id\("next-check"\)\}/u);
  assert.match(quote, /id\(issue\.section \+ "-" \+ issue\.field\)\)\?\.focus\(\)/u);
  assert.match(quote, /type="date"/u);
  assert.match(quote, /inputMode=\{field === "quantity" \? "numeric" : undefined\}/u);
  assert.equal([...quote.matchAll(/inputMode="decimal"/gu)].length, 2);
  assert.doesNotMatch(quote, /\bplaceholder\s*[:=]/u);
  assert.match(quote, /setTerms\(emptyTerms\(locale\)\);\s+setIssue\(null\);\s+setResult\(null\)/u);
  assert.match(quote, /if \(result\) outcome\.current\?\.focus\(\)/u);
  assert.match(quote, /<button type="button" className=\{button\} data-testid=\{id\("clear"\)\} onClick=\{clear\}>\{c\.clear\}/u);
  assert.match(quote, /value="perUnit">\{c\.perUnit\}/u);
  assert.match(quote, /value="wholeLot">\{c\.wholeLot\}/u);
  assert.match(quote, /value="unknown">\{c\.unknown\}[\s\S]*?value="included">\{c\.included\}[\s\S]*?value="additional">\{c\.additional\}/u);

  const explicit = [...quote.matchAll(/\bc\.(\w+)/gu)].map(match => match[1]);
  const dynamic = [
    "entry", "request", "offer", "terms", ...quoteFields, "asOf", "issued", "validThrough",
    "tax", "freight", "taxAmount", "freightAmount", "mismatch", "invalidQuantity",
    "dateNeeded", "dateInvalid", "dateOrder", "dateFuture", "expired", "basisNeeded",
    "amountNeeded", "amountInvalid", "chargeNeeded",
  ];
  assert.deepEqual([...new Set([...explicit, ...dynamic])].sort(), keys(copy));
});

test("scope mismatch identifies what was asked for versus what was written without filling an estimate", () => {
  assert.match(copy.request, /நீங்கள் என்ன கேட்டீர்கள்/u);
  assert.match(copy.offer, /எழுதிக் கொடுத்த விலை விவரத்தில் என்ன/u);
  assert.match(copy.delivery, /^கொண்டு சேர்க்க வேண்டிய ஊர் அல்லது சந்தைப் பகுதி$/u);
  assert.match(copy.mismatch, /நீங்கள் கேட்டதும் விலை விவரத்தில் இருப்பதும் ஒன்றாக இல்லை.+மொத்தத்தைக் காட்ட முடியாது/u);
  assert.match(copy.note, /கற்பனையான.+அடையாளத் தகவல்களை நீக்கிவிடுங்கள்.+பெயர், தொடர்பு விவரம், முழு முகவரி வேண்டாம்.+விலை தேடவோ சரிபார்க்கவோ மாட்டோம்/u);
  assert.match(copy.outcome, /நீங்கள் எழுதிய விவரங்களின் கணக்கு மட்டுமே.+சரிபார்க்கப்பட்ட விலை அல்ல.+செலவு மதிப்பீடு மாறவில்லை/u);
  assert.match(copy.entry, /\(விரும்பினால்\)/u);
  assert.deepEqual(matchQuoteScopes(scope, { ...scope }), { state: "match", quantity: 3 });
  for (const [field, value] of [
    ["delivery", "வேறொரு கற்பனைச் சந்தை"], ["unit", "கிலோ"],
    ["quantity", n("4")], ["item", "மாதிரிப் பெட்டி"], ["spec", "பெரிய பை"],
  ]) {
    const result = reviewWrittenQuote(scope, { ...scope, [field]: value }, terms);
    assert.deepEqual(result, { state: "check", section: "offer", field, reason: "mismatch" });
    assert.equal("totalPaise" in result, false);
  }
  assert.equal(reviewWrittenQuote(scope, { ...scope, delivery: "" }, terms).reason, "missing");
  assert.equal(reviewQuoteRequest({ ...scope, item: "sample@example.invalid" }).reason, "private");
  for (const token of ["0", "501", "௩", " 3", "3.0"]) {
    assert.equal(reviewWrittenQuote(scope, { ...scope, quantity: n(token) }, terms).reason, "invalidQuantity");
  }
  assert.match(host, /\{step === "cost" && !hideAmounts && <WrittenQuotePractice locale=\{locale\} \/>\}/u);
  assert.doesNotMatch(quote, /\b(?:onApply|setEstimate|fetch|localStorage|sessionStorage|apiClient)\b/u);
});

test("missing, invalid, reversed, future and expired dates each retain their own localized reason", () => {
  const verify = patch => reviewWrittenQuote(scope, scope, { ...terms, ...patch });
  for (const [patch, field, reason] of [
    [{ asOf: "" }, "asOf", "dateNeeded"],
    [{ issued: "" }, "issued", "dateNeeded"],
    [{ validThrough: "" }, "validThrough", "dateNeeded"],
    [{ validThrough: "2026-09-31" }, "validThrough", "dateInvalid"],
    [{ validThrough: "2026-10-17" }, "validThrough", "dateOrder"],
    [{ asOf: "2026-10-17" }, "issued", "dateFuture"],
    [{ asOf: "2026-10-20" }, "validThrough", "expired"],
  ]) {
    assert.deepEqual(verify(patch), { state: "check", section: "terms", field, reason });
    assert.equal(draft.lookup(reason).status, "draft_text");
  }
  assert.equal(verify({ asOf: day }).state, "ready");
  assert.match(copy.validThrough, /அந்தத் தேதியும் சேரும்/u);
  assert.match(copy.dateNeeded, /இந்தத் தேதியைப் பார்த்து எழுதுங்கள்/u);
  assert.match(copy.expired, /செல்லும் தேதி கடந்துவிட்டது/u);
  assert.equal(new Set([copy.dateNeeded, copy.dateInvalid, copy.dateOrder, copy.dateFuture, copy.expired]).size, 5);
});

test("per-unit and whole-quantity prices, included charges, explicit zero and unlisted fees stay distinct", () => {
  const verify = patch => reviewWrittenQuote(scope, scope, { ...terms, ...patch });
  assert.deepEqual(verify({}), { state: "ready", goodsPaise: 30015, taxAddedPaise: 0, freightAddedPaise: 0, totalPaise: 30015 });
  assert.equal(verify({ basis: "wholeLot" }).goodsPaise, 10005);
  assert.equal(verify({ freight: { mode: "additional", amount: n("0.01") } }).totalPaise, 30016);
  assert.equal(verify({ price: n("0") }).totalPaise, 0);
  assert.equal(verify({ price: n("") }).reason, "amountNeeded");
  assert.equal(verify({ price: n("௧௦௦.௦௫") }).reason, "amountInvalid");
  assert.equal(verify({ basis: "" }).reason, "basisNeeded");
  assert.deepEqual(verify({ freight: { mode: "unknown", amount: n("") } }),
    { state: "check", section: "terms", field: "freight", reason: "chargeNeeded" });
  assert.deepEqual(verify({ freight: { mode: "additional", amount: n("") } }),
    { state: "check", section: "terms", field: "freightAmount", reason: "amountNeeded" });
  assert.equal(verify({ tax: { mode: "unknown", amount: n("0") } }).reason, "chargeNeeded");
  assert.notEqual(copy.perUnit, copy.wholeLot);
  assert.match(copy.perUnit, /ஒவ்வொன்றுக்கும் விலை/u);
  assert.match(copy.wholeLot, /முழு அளவுக்கும் சேர்த்து/u);
  assert.match(copy.included, /ஏற்கெனவே விலையில் சேர்த்திருக்கிறார்கள்/u);
  assert.match(copy.additional, /தனியாகச் சேர்க்க வேண்டும்/u);
  assert.match(copy.unknown, /எழுதவில்லை அல்லது தெரியவில்லை/u);
  assert.match(copy.zeroHint, /தனியாகச் செலவு இல்லை.+தெளிவாக எழுதியிருந்தால் மட்டும் 0 எழுதுங்கள்/u);
  assert.match(copy.amountNeeded, /காலியாக இருப்பது பூஜ்யம் அல்ல/u);
  for (const key of ["taxAmount", "freightAmount"]) assert.match(copy[key], /^முழு அளவ(?:ுக்கும்|ையும்)/u);
  assert.match(copy.invalidQuantity, /1 முதல் 500.+0–9/u);
  assert.match(copy.amountInvalid, /0–9.+புள்ளிக்குப் பின் இரண்டு இலக்கங்கள் வரை/u);
  assert.doesNotMatch(copy.invalidQuantity + copy.amountInvalid, /[௦-௯]/u);
});

test("Tamil written-quote copy is frozen, not a picker, permission, speech or price integration", () => {
  assert.deepEqual(adaptedNumbers.canvasLocales, ["te", "hi", "en"]);
  assert.match(shell, /import\.meta\.env\.VITE_ENABLE_FOUNDER_CANVAS === "true"/u);
  assert.match(shell, /language === "te" \|\| language === "hi" \|\| language === "en"/u);
  assert.doesNotMatch(shell + host + quote, /locale-review|tamilFounderCanvasWrittenQuoteDraft/u);
  assert.ok(Object.isFrozen(draft) && Object.isFrozen(copy));
  for (const key of [null, "title", "private", "invalidQuantity.ta", "plan", "openFounderCanvas", "__proto__", "constructor"])
    assert.deepEqual(draft.lookup(key), { status: "unavailable", text: null });
  for (const key of ["released", "enabled", "nativeReviewProof", "browserReady", "imeReady", "ttsReady", "asrReady", "publisherVerified"])
    assert.equal(Object.hasOwn(draft, key), false);
});
