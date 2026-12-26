// Read-only inventory for one React source pin. Not an i18n runtime or release check.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

export const sourcePin = "709e9b82f0bf94d13a692e7cbc2e90b7611f7347";
const base = "frontend/src/features/founder_canvas/";
const shell = "frontend/src/App.tsx";
const featureRegister = "backend/app/services/blueprint/feature_register.v1.json";
const surfaces = {
  host: [shell, null, 1],
  canvas: [base + "copy.ts", "canvasCopy", 57],
  firstCustomer: [base + "customer-copy.ts", "firstCustomerCopy", 18],
  writtenQuote: [base + "written-quote-copy.ts", "writtenQuoteCopy", 44],
  planReview: [base + "plan-review-copy.ts", "planReviewCopy", 24],
  question: [base + "business-question-copy.ts", "businessQuestionCopy", 23],
  operatingPlan: [base + "operating-plan-copy.ts", "operatingPlanCopy", 29],
};
const active = ["te", "hi", "en"];
const localeCodes = ["as", "bn", "en", "gu", "hi", "kn", "ml", "mr", "or", "pa", "ta", "te"];
const common = { host: "host", canvas: "canvas", firstCustomer: "firstCustomer" };
const throughPlan = { ...common, writtenQuote: "writtenQuote", planReview: "planReview" };

// Add new reviewed *inventory inputs* here explicitly, with their exact source pins
// and test pair. Inclusion in this manifest never enables the language.
const drafts = [
  ["ta", "ta", "tamilFounderCanvasDraft", "998de7b645b55b21f5b640ae94fb71517186364e", common],
  ["ta", "ta-written-quote", "tamilFounderCanvasWrittenQuoteDraft", "666e01ba14f9a32f64b8a259d834554fa99ed2f5", null],
  ["ta", "ta-plan-question", "tamilFounderCanvasPlanQuestionDraft", "1371c7f5391ea8f46a6af72b9c7b02890b94f82e",
    { canvas: "canvasDelta", firstCustomer: "customerDelta", planReview: "planReview", question: "question" }],
  ["ta", "ta-operating-plan", "tamilFounderCanvasOperatingDraft", sourcePin, { operatingPlan: "operatingPlan" }],
  ["kn", "kn", "kannadaFounderCanvasDraft", "207cadf90240e1bd1c006c6e0848fd027776b182", throughPlan],
  ["kn", "kn-question-operating", "kannadaFounderCanvasQuestionOperatingDraft", sourcePin,
    { canvas: "canvasDelta", firstCustomer: "customerDelta", question: "question", operatingPlan: "operatingPlan" }],
  ["ml", "ml", "malayalamFounderCanvasDraft", "b5e3a8561b18b7064aa1bf115f09ca594ff4d826",
    { ...throughPlan, question: "question", operatingPlan: "operatingPlan" }],
  ["mr", "mr", "marathiFounderCanvasDraft", sourcePin, { ...throughPlan, question: "question", operatingPlan: "operatingPlan" }],
  ["bn", "bn", "bengaliFounderCanvasDraft", sourcePin, { ...throughPlan, question: "question", operatingPlan: "operatingPlan" }],
  ["gu", "gu", "gujaratiFounderCanvasDraft", sourcePin, { ...throughPlan, question: "question", operatingPlan: "operatingPlan" }],
  ["as", "as", "assameseFounderCanvasDraft", sourcePin, { ...throughPlan, question: "question", operatingPlan: "operatingPlan" }],
  ["or", "or", "odiaFounderCanvasDraft", sourcePin, { ...throughPlan, question: "question", operatingPlan: "operatingPlan" }],
  ["pa", "pa", "punjabiFounderCanvasDraft", sourcePin, { ...throughPlan, question: "question", operatingPlan: "operatingPlan" }],
];
// These verified additive review pairs are newer than the React baseline.
// Pin only its exact LF-normalized source/test bytes, not the live checkout.
const verifiedAdditions = Object.freeze({
  bn: Object.freeze({
    draft: "ee62554dfdc35d785cb587784a8ef81504c21cc408128e34397ae3fdb9337d81",
    test: "7b4beb98c264476b559d1d33ea9f24c8c319a5fbebfb4c48f6d4012f98b3ecab",
  }),
  gu: Object.freeze({
    draft: "59b2450b1564d921c658678d1ab3dce80ee4f72d1017fc8098bc11d9c93a425e",
    test: "f493dd82b29a0e9b6e0368dcebc90c1d212822ccc66a37cb6acca39f262ae2be",
  }),
  as: Object.freeze({
    draft: "ab61c0f290ff8365b33377f77378c709c22088f1802c35ad62ec0d532eea3156",
    test: "1ff163b331edf5beebd2428402b9b0743aebc443ed02404216bbfe53151c8d90",
  }),
  or: Object.freeze({
    draft: "07d5fe1ae23873e8aac55c006b6ba602d1eaacce72e1201b62937da0a894884f",
    test: "500167e6eb1d022924e93e51c3af3ca642b516701209b4c1c21a8c2d9068cc92",
  }),
  pa: Object.freeze({
    draft: "ab1eacc9fd6f8d6a416d9c4396103b43fcb222ccb5e86ba4ab9aba5addb8f5f7",
    test: "3f9a694c6af094dd41c7545ea8c093ca3e4938e3734a77a1d7bfdd37765c5ec8",
  }),
  mr: Object.freeze({
    draft: "fcc504902bebbf3002683329ea9060496a7eb0cd91bc14f81b14868685c71697",
    test: "5594f0aa058e19405e6740394eb68df15a9acb841752ded91bd164f072d1c717",
  }),
  "kn-question-operating": Object.freeze({
    draft: "f158a1e67e1718675ccb30c226b5e414dfabaf3e44b42673b3881a7a55e5917a",
    test: "65d92bef143e49e492f257c5b9d10f1b4dd64ca08f8bc36bc3a5386d59e193b4",
  }),
  "ta-operating-plan": Object.freeze({
    draft: "382b78bee851a6d6d398f0fba8a383c37aa88bf3eab9af393e8107e5418cdd15",
    test: "b965dfc618f3a88417c05121b1132e0c61fdf7c3c2a13ac5e37ba61e8fb6f0f0",
  }),
});
const keys = value => Object.keys(value).sort();
const sameKeys = (a, b) => JSON.stringify(keys(a)) === JSON.stringify([...b].sort());
function requireMatch(condition, detail) {
  if (!condition) throw new Error("Coverage evidence changed: " + detail);
}
const repo = realpathSync(fileURLToPath(new URL("../../../../..", import.meta.url)));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
const blankConfig = path.join(git, "copy-review-no-global-config");
function makeReader() {
  requireMatch(realpathSync(git) === git && realpathSync(objects) === objects &&
    !existsSync(path.join(git, "commondir")) && !existsSync(path.join(objects, "info", "alternates")) &&
    !existsSync(blankConfig), "expected the project's local object store");
  const allowed = new Map([[sourcePin, new Set([
    ...Object.values(surfaces).map(([file]) => file), featureRegister, base + "model.ts",
    ...drafts.flatMap(([, stem]) => [base + "locale-review/" + stem + ".mjs", base + "locale-review/" + stem + ".test.mjs"]),
  ])]]);
  for (const [, , , pin, mapping] of drafts) {
    const paths = allowed.get(pin) ?? new Set();
    for (const surface of Object.keys(mapping ?? { writtenQuote: "copy" })) paths.add(surfaces[surface][0]);
    allowed.set(pin, paths);
  }
  const memo = new Map();
  const env = {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
    GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: blankConfig,
    GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
  };
  return (pin, file) => {
    requireMatch(allowed.get(pin)?.has(file), "pin/path not in manifest");
    const reference = pin + ":" + file;
    if (!memo.has(reference)) memo.set(reference, execFileSync("git",
      ["--no-pager", "--git-dir=" + git, "cat-file", "blob", reference], { cwd: repo, env, encoding: "utf8", maxBuffer: 350_000 }));
    return memo.get(reference);
  };
}


function readDraftBlob(read, stem, kind) {
  requireMatch(drafts.some(([, name]) => name === stem) && (kind === "draft" || kind === "test"),
    "unknown draft pair");
  const file = base + "locale-review/" + stem + (kind === "draft" ? ".mjs" : ".test.mjs");
  const expected = Object.hasOwn(verifiedAdditions, stem) ? verifiedAdditions[stem][kind] : undefined;
  if (expected === undefined) return read(sourcePin, file);
  const location = path.join(repo, file);
  requireMatch(realpathSync(location) === location && statSync(location).isFile() && statSync(location).size <= 100_000,
    "expected named verified addition in this project");
  const text = readFileSync(location, "utf8").replace(/\r\n/g, "\n");
  requireMatch(createHash("sha256").update(text, "utf8").digest("hex") === expected, file + " bytes changed");
  return text;
}

// Read literal objects only; never import/evaluate a translation, JSX, model,
// arbitrary filename, historical demo or caller-selected commit.
function parse(source, file) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  requireMatch(!ast.parseDiagnostics.length, file);
  const declarations = new Map();
  for (const line of ast.statements) if (ts.isVariableStatement(line) && (line.declarationList.flags & ts.NodeFlags.Const)) {
    for (const item of line.declarationList.declarations) if (ts.isIdentifier(item.name)) {
      declarations.set(item.name.text, item.initializer);
    }
  }
  const name = node => (ts.isIdentifier(node) || ts.isStringLiteral(node)) ? node.text : null;
  function resolve(node, depth = 0) {
    requireMatch(node && depth < 20, "nonliteral or cyclic binding in " + file);
    if (ts.isIdentifier(node)) return resolve(declarations.get(node.text), depth + 1);
    if (ts.isAsExpression(node)) return resolve(node.expression, depth + 1);
    if (ts.isCallExpression(node) && node.expression.getText(ast) === "Object.freeze" && node.arguments.length === 1) {
      return resolve(node.arguments[0], depth + 1);
    }
    return node;
  }
  function property(node, key) {
    const resolved = resolve(node);
    requireMatch(ts.isObjectLiteralExpression(resolved), "expected dictionary in " + file);
    const found = resolved.properties.filter(item => item.name && name(item.name) === key);
    requireMatch(found.length === 1, key + " in " + file);
    const [item] = found;
    if (ts.isPropertyAssignment(item)) return item.initializer;
    requireMatch(ts.isShorthandPropertyAssignment(item), "nonliteral property in " + file);
    return item.name;
  }
  function literal(input, depth = 0) {
    requireMatch(depth < 20, "nested reference in " + file);
    const node = resolve(input);
    if (ts.isStringLiteral(node)) return node.text;
    if (ts.isArrayLiteralExpression(node)) return node.elements.map(item => literal(item, depth + 1));
    if (ts.isPropertyAccessExpression(node)) return literal(property(node.expression, node.name.text), depth + 1);
    requireMatch(ts.isObjectLiteralExpression(node), "nonliteral value in " + file);
    const out = Object.create(null);
    for (const item of node.properties) {
      const key = item.name && name(item.name);
      requireMatch(key && !Object.hasOwn(out, key), "duplicate or unsupported key in " + file);
      out[key] = literal(property(node, key), depth + 1);
    }
    return out;
  }
  return { ast, literal, property, binding: key => declarations.get(key) };
}

function homeStrings(parsed) {
  const buttons = [];
  function visit(node) {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(parsed.ast) === "button" &&
      node.openingElement.attributes.properties.some(item => ts.isJsxAttribute(item) &&
        item.name.getText(parsed.ast) === "data-testid" && item.initializer &&
        ts.isStringLiteral(item.initializer) && item.initializer.text === "open-founder-canvas")) buttons.push(node);
    ts.forEachChild(node, visit);
  }
  visit(parsed.ast);
  requireMatch(buttons.length === 1, "exact Home entry");
  const parts = buttons[0].children.filter(child => !ts.isJsxText(child) || child.getText(parsed.ast).trim());
  const expression = parts[0]?.expression;
  requireMatch(parts.length === 1 && expression && ts.isConditionalExpression(expression) &&
    expression.condition.getText(parsed.ast) === 'canvasLocale === "te"' &&
    ts.isConditionalExpression(expression.whenFalse) &&
    expression.whenFalse.condition.getText(parsed.ast) === 'canvasLocale === "hi"', "Home locale branch");
  return {
    en: { openFounderCanvas: parsed.literal(expression.whenFalse.whenFalse) },
    hi: { openFounderCanvas: parsed.literal(expression.whenFalse.whenTrue) },
    te: { openFounderCanvas: parsed.literal(expression.whenTrue) },
  };
}

const slots = text => text.match(/\{[^}]*\}/gu) ?? [];
export function copyKeyStatus(text, sourceBefore, sourceNow) {
  if (text === undefined) return "not_drafted";
  const samples = active.map(locale => sourceNow?.[locale]);
  if (typeof text !== "string" || !text.trim() || /\uFFFD/u.test(text) ||
    (sourceBefore && samples.includes(text)) || // No silent reuse of a source-language line.
    samples.some((sample, index) => typeof sample !== "string" ||
      JSON.stringify(slots(sample)) !== JSON.stringify(slots(text)) ||
      (sourceBefore && sourceBefore[active[index]] !== sample)) ||
    text.replace(/\{[^}]*\}/gu, "").match(/[{}]/u)) return "needs_recheck";
  return sourceBefore ? "inactive_draft" : "internal_active_text";
}

export function buildFounderCopyCoverage() {
  const read = makeReader();
  const model = parse(read(sourcePin, base + "model.ts"), base + "model.ts");
  requireMatch(JSON.stringify(model.literal(model.binding("canvasLocales"))) === JSON.stringify(active) &&
    read(sourcePin, shell).includes('VITE_ENABLE_FOUNDER_CANVAS === "true"'), "active internal locale gate");
  const registry = JSON.parse(read(sourcePin, featureRegister));
  requireMatch(registry.schema === "sahayak.feature-register.v1" && registry.columns[0] === "key", "feature register");
  const codes = registry.rows.map(row => row[0]).filter(key => key.startsWith("enable_locale_"))
    .map(key => key.slice("enable_locale_".length)).sort();
  requireMatch(JSON.stringify(codes) === JSON.stringify(localeCodes), "planned twelve locale codes");

  const tables = new Map();
  function sourceTable(pin, surface) {
    const id = pin + ":" + surface;
    if (!tables.has(id)) {
      const [file, binding, count] = surfaces[surface];
      const parsed = parse(read(pin, file), file);
      const table = binding ? parsed.literal(parsed.binding(binding)) : homeStrings(parsed);
      requireMatch(sameKeys(table, active) && active.every(locale =>
        sameKeys(table[locale], keys(table.en)) &&
        Object.values(table[locale]).every(text => typeof text === "string" && text.trim()) &&
        (pin !== sourcePin || keys(table[locale]).length === count)), surface + " schema");
      tables.set(id, table);
    }
    return tables.get(id);
  }

  const contributed = new Map();
  const provenance = new Map();
  for (const [locale, stem, binding, pin, mapping] of drafts) {
    const file = base + "locale-review/" + stem + ".mjs";
    const test = base + "locale-review/" + stem + ".test.mjs";
    const manifest = parse(readDraftBlob(read, stem, "draft"), file);
    const entry = manifest.binding(binding);
    const stat = key => manifest.literal(manifest.property(entry, key));
    requireMatch(stat("locale") === locale && stat("sourceRevision") === pin &&
      stat("status") === "unreviewed_copy_draft" && readDraftBlob(read, stem, "test").includes("./" + stem + ".mjs"),
    file + " metadata and pinned test pair");
    const maps = mapping ? stat("copies") : { copy: stat("copy") };
    const desired = mapping ?? { writtenQuote: "copy" };
    requireMatch(sameKeys(maps, Object.values(desired)), file + " declared scope");
    for (const [surface, part] of Object.entries(desired)) {
      const before = sourceTable(pin, surface);
      const now = sourceTable(sourcePin, surface);
      for (const [key, text] of Object.entries(maps[part])) {
        const item = locale + ":" + surface + ":" + key;
        requireMatch(!contributed.has(item) && Object.hasOwn(before.en, key) && Object.hasOwn(now.en, key),
          item + " duplicate or retired source key");
        contributed.set(item, { text, before: Object.fromEntries(active.map(lang => [lang, before[lang][key]])) });
      }
    }
    const pair = { sourceRevision: pin, draft: file, test };
    if (Object.hasOwn(verifiedAdditions, stem)) pair.pairSha256 = verifiedAdditions[stem];
    provenance.set(locale, [...(provenance.get(locale) ?? []), pair]);
  }

  const rows = codes.map(locale => {
    const renderedInternally = active.includes(locale);
    const bySurface = Object.fromEntries(Object.entries(surfaces).map(([surface, [, , expected]]) => {
      const now = sourceTable(sourcePin, surface);
      const missing = [], recheck = [];
      for (const key of keys(now.en)) {
        const draft = contributed.get(locale + ":" + surface + ":" + key);
        const text = renderedInternally ? now[locale][key] : draft?.text;
        const status = copyKeyStatus(text, draft?.before, Object.fromEntries(active.map(lang => [lang, now[lang][key]])));
        if (status === "not_drafted") missing.push(key);
        if (status === "needs_recheck") recheck.push(key);
      }
      return [surface, { expected, present: expected - missing.length - recheck.length, missing, recheck }];
    }));
    const totals = Object.values(bySurface);
    return {
      locale, copyClass: renderedInternally ? "internal_active_text" : provenance.has(locale) ? "unreviewed_inactive_draft" : "not_drafted",
      present: totals.reduce((sum, row) => sum + row.present, 0),
      missing: totals.reduce((sum, row) => sum + row.missing.length, 0),
      recheck: totals.reduce((sum, row) => sum + row.recheck.length, 0),
      bySurface, draftSources: provenance.get(locale) ?? [],
      nonCopyEvidence: {
        routing: renderedInternally ? "limited_offline_synthetic_coverage" : "not_established_here",
        nativeReview: "not_established_here", deviceIme: "not_established_here", assistiveTechnology: "not_established_here",
        voiceRecognition: "not_established_here", voicePlayback: "not_established_here",
      },
    };
  });
  return {
    sourcePin, scope: "react_founder_canvas_copy_audit_only",
    expectedPerLocale: Object.values(surfaces).reduce((sum, [, , count]) => sum + count, 0),
    rows,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  process.stdout.write(JSON.stringify(buildFounderCopyCoverage(), null, 2) + "\n");
}
