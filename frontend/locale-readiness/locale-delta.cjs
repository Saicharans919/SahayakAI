"use strict";

/* Read-only review inventory, not a locale compiler, renderer, or readiness gate.
 * Read only exact, allowlisted Git blobs from the project. Do not evaluate any
 * script from those blobs. No worktree/user data, network, or file output. */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const repo = path.resolve(__dirname, "..", "..");
const baselineRevision = "c717468a817cc30026ba9c9a83124bbeaf43ac92";
const integratedRevision = "e3db06e84173add4e729f2d411f8b1966588c01a";
const triad = ["te", "hi", "en"];
const sorted = (values) => [...values].sort();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const unique = (values) => sorted(new Set(values));
const records = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

const app = "frontend/open-business-intake/app.js";
const html = "frontend/open-business-intake/index.html";
const quoteApp = "frontend/local-quote-preview/app.js";
const quoteHtml = "frontend/local-quote-preview/index.html";
const quoteEngine = "frontend/local-quote-preview/quote.js";
const customerApp = "frontend/first-customer-practice/app.js";
const customerHtml = "frontend/first-customer-practice/index.html";
const customerView = "frontend/first-customer-practice/view.js";
const operationsView = "frontend/open-business-intake/operations-view.js";
const operationsEngine = "frontend/open-business-intake/operations.js";
const earlierTamil = "frontend/locale-readiness/drafts/ta.js";

const allowed = Object.freeze({
  baseline: Object.freeze({
    revision: baselineRevision, files: Object.freeze([app, html, quoteApp, quoteHtml, quoteEngine]),
  }),
  integrated: Object.freeze({
    revision: integratedRevision,
    files: Object.freeze([
      app, html, quoteApp, quoteHtml, quoteEngine, customerApp, customerHtml, customerView,
      operationsView, operationsEngine, earlierTamil,
    ]),
  }),
});

function projectBlobs() {
  // The live checkout is never used as the copy source. Fail closed on an
  // unexpected Git directory or on alternate object directories.
  const root = fs.realpathSync(repo);
  const git = path.join(root, ".git");
  const objects = path.join(git, "objects");
  if (!fs.lstatSync(git).isDirectory() || fs.realpathSync(git) !== git ||
      !fs.lstatSync(objects).isDirectory() || fs.realpathSync(objects) !== objects ||
      fs.existsSync(path.join(git, "objects", "info", "alternates"))) {
    throw new Error("Review requires the real project Git object store without alternates");
  }
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (/^GIT_/i.test(key)) delete env[key];
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(git, "locale-review-no-global-config"),
    GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0",
    GIT_OPTIONAL_LOCKS: "0",
  });
  return Object.fromEntries(Object.entries(allowed).map(([version, { revision, files }]) => [
    version, Object.fromEntries(files.map(file => [
      file, execFileSync("git", [
        "--no-pager", "--git-dir=" + git, "cat-file", "blob", revision + ":" + file,
      ], { cwd: root, env, encoding: "utf8", maxBuffer: 200_000 }),
    ])),
  ]));
}

// Only accept static declarations made of strings, arrays, and plain maps.
// This is not a general JS parser; added syntax should prompt human review.
function declaration(text, name) {
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) throw new Error("Invalid declaration name");
  const anchor = new RegExp("(?:^|\\n)[\\t ]*const[\\t ]+" + name + "[\\t ]*=[\\t ]*", "g");
  const matches = [...text.matchAll(anchor)];
  if (matches.length !== 1) throw new Error("Expected one static declaration: " + name);
  let offset = matches[0].index + matches[0][0].length;
  const fail = () => { throw new Error("Review unsupported literal syntax in " + name + " near " + offset); };
  function skip() {
    for (;;) {
      const whitespace = /^\s+/.exec(text.slice(offset));
      if (whitespace) offset += whitespace[0].length;
      if (text.startsWith("//", offset)) {
        const end = text.indexOf("\n", offset);
        if (end < 0) fail();
        offset = end + 1;
      } else if (text.startsWith("/*", offset)) {
        const end = text.indexOf("*/", offset + 2);
        if (end < 0) fail();
        offset = end + 2;
      } else return;
    }
  }
  function take(token) {
    skip();
    if (!text.startsWith(token, offset)) return false;
    offset += token.length;
    return true;
  }
  const read = (token) => { if (!take(token)) fail(); };
  function string() {
    skip();
    const quote = text[offset++];
    if (quote !== "'" && quote !== '"') fail();
    let value = "";
    while (offset < text.length) {
      const letter = text[offset++];
      if (letter === quote) return value;
      if (letter === "\n" || letter === "\r") fail();
      if (letter !== "\\") { value += letter; continue; }
      const next = text[offset++];
      const simple = { n: "\n", r: "\r", t: "\t", '"': '"', "'": "'", "\\": "\\" };
      if (Object.hasOwn(simple, next)) { value += simple[next]; continue; }
      if (next === "u" || next === "x") {
        const count = next === "u" ? 4 : 2;
        const code = text.slice(offset, offset + count);
        if (code.length !== count || !/^[0-9A-Fa-f]+$/.test(code)) fail();
        offset += count;
        value += String.fromCharCode(Number.parseInt(code, 16));
        continue;
      }
      fail();
    }
    return fail();
  }
  function property() {
    skip();
    if (text[offset] === "'" || text[offset] === '"') return string();
    const token = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(text.slice(offset));
    if (!token) fail();
    offset += token[0].length;
    return token[0];
  }
  function literal(depth = 0) {
    if (depth > 5) fail();
    skip();
    if (text[offset] === "'" || text[offset] === '"') return string();
    if (take("[")) {
      const list = [];
      while (!take("]")) {
        list.push(literal(depth + 1));
        if (take("]")) break;
        read(",");
      }
      return list;
    }
    if (take("{")) {
      const result = Object.create(null);
      while (!take("}")) {
        const key = property();
        if (Object.hasOwn(result, key) || ["__proto__", "constructor", "prototype"].includes(key)) fail();
        read(":");
        result[key] = literal(depth + 1);
        if (take("}")) break;
        read(",");
      }
      return result;
    }
    return fail();
  }
  const wrapped = take("Object.freeze(");
  const result = literal();
  if (wrapped) read(")");
  read(";");
  return result;
}

function dictionary(source, name, order, layout = "array") {
  const body = declaration(source, name);
  if (!records(body)) throw new Error("Expected keyed source labels: " + name);
  return Object.fromEntries(sorted(Object.keys(body)).map(key => {
    const cell = layout === "pipes" && typeof body[key] === "string" ? body[key].split("|") : body[key];
    if (!Array.isArray(cell) || cell.length !== order.length ||
        !cell.every(value => typeof value === "string" && value.trim())) {
      throw new Error("Review invalid dictionary entry: " + key);
    }
    return [key, Object.fromEntries(order.map((locale, i) => [locale, cell[i]]))];
  }));
}

function compareCopy(before, after) {
  const base = sorted(Object.keys(before)), next = sorted(Object.keys(after));
  const added = next.filter(key => !Object.hasOwn(before, key));
  const removed = base.filter(key => !Object.hasOwn(after, key));
  const changed = next.filter(key => Object.hasOwn(before, key)).flatMap(key => {
    const locales = unique([...Object.keys(before[key]), ...Object.keys(after[key])])
      .filter(locale => before[key][locale] !== after[key][locale]);
    return locales.length ? [{
      key, changedLocales: locales, englishLiteralChanged: locales.includes("en"),
      ...(locales.includes("en") ? {
        beforeEnglish: before[key].en ?? null, afterEnglish: after[key].en ?? null,
      } : {}),
    }] : [];
  });
  return {
    baselineKeyCount: base.length, integratedKeyCount: next.length, added, removed, changed,
    englishTextReReview: unique([...added, ...changed.filter(row => row.englishLiteralChanged).map(row => row.key)]),
  };
}

function htmlKeys(source, attr) {
  const pattern = new RegExp("\\b" + attr + '="([A-Za-z][A-Za-z0-9_]*)"', "g");
  return unique([...source.matchAll(pattern)].map(match => match[1]));
}

function keyDelta(left, right) {
  return { from: left.length, to: right.length,
    added: right.filter(key => !left.includes(key)), removed: left.filter(key => !right.includes(key)) };
}

function noScript(source) {
  const match = source.match(/<noscript\b[^>]*>([\s\S]*?)<\/noscript>/iu);
  if (!match) return null;
  return match[1].replace(/<[^>]*>/g, "").trim().replace(/\s+/gu, " ");
}

function reviewEarlierCopy({ draftRevision, draftKeys }, targetRevision, neededKeys, companionSurfaces) {
  const missingKeys = sorted(neededKeys.filter(key => !draftKeys.includes(key)));
  const staleKeys = sorted(draftKeys.filter(key => !neededKeys.includes(key)));
  return {
    exactTargetKeyset: missingKeys.length === 0 && staleKeys.length === 0,
    sameRevision: draftRevision === targetRevision,
    missingKeys, staleKeys, companionSurfaces: sorted(companionSurfaces),
    result: "review_required",
    certifiesLatestBundle: false,
  };
}

const contextReview = Object.freeze([
  {
    keys: ["locality", "localityPlaceholder", "ask_operating_locality", "optionalDetails"],
    change: "Generic intake locality is for the current question; explicit selling/handover and operating/local work areas are separate and optional. Do not imply home address, jurisdiction or a shared location.",
  },
  {
    keys: ["quotePractice", "quoteNewTab", "customerPractice"],
    change: "The same no-input-transfer wording covers both optional tabs, with gated quote and first-customer routes. The embedded operations rehearsal is not a tab and can use accepted fictional context in current memory.",
  },
  {
    keys: ["planningNote", "privacyNote", "operationsHint"],
    change: "Opening, editing or clearing an operating rehearsal must not imply a sale, money, delivery, demand evidence, a saved record or a real action.",
  },
]);

function buildReport() {
  const { baseline, integrated } = projectBlobs();
  const before = dictionary(baseline[app], "copy", triad);
  const after = dictionary(integrated[app], "copy", triad);
  const leftHtml = htmlKeys(baseline[html], "data-copy");
  const rightHtml = htmlKeys(integrated[html], "data-copy");
  const beforeExamples = declaration(baseline[app], "examples");
  const afterExamples = declaration(integrated[app], "examples");
  const draft = declaration(integrated[earlierTamil], "copy");
  if (!records(draft) || !integrated[earlierTamil].includes('sourceRevision: "' + baselineRevision + '"')) {
    throw new Error("Earlier draft evidence does not bind to the baseline scope");
  }
  const customerShell = dictionary(integrated[customerApp], "C", triad);
  const customerWidget = dictionary(integrated[customerView], "copy", ["en", "te", "hi"]);
  const customerFields = Object.fromEntries(Object.entries(declaration(integrated[customerApp], "samples"))
    .map(([key, list]) => [key, list.length]));
  const customerDOM = unique([
    ...htmlKeys(integrated[customerHtml], "data-t"), ...htmlKeys(integrated[customerHtml], "data-aria-t"),
  ]);
  const operationsCopy = dictionary(integrated[operationsView], "copy", triad);
  const quoteCopy = dictionary(integrated[quoteApp], "C", triad, "pipes");
  if (!rightHtml.every(key => Object.hasOwn(after, key)) ||
      !customerDOM.every(key => Object.hasOwn(customerShell, key))) {
    throw new Error("An HTML localization binding is not represented in the expected dictionary");
  }
  const companion = ["first-customer-shell", "first-customer-widget", "local-quote-preview", "operating-rehearsal"];
  return {
    reviewStatus: "copy_inventory_only_unreviewed",
    baselineRevision, integratedRevision,
    sourceScope: Object.fromEntries(Object.entries(allowed).map(([key, value]) => [key, sorted(value.files)])),
    intake: {
      ...compareCopy(before, after),
      markerKeys: keyDelta(leftHtml, rightHtml),
      sampleChips: { baseline: beforeExamples.length, integrated: afterExamples.length, same: same(beforeExamples, afterExamples) },
      noScriptChanged: noScript(baseline[html]) !== noScript(integrated[html]),
      addedEnglishWording: sorted(Object.keys(after)).filter(key => !Object.hasOwn(before, key))
        .map(key => ({ key, english: after[key].en })),
      contextReview,
    },
    otherSurfaces: {
      "first-customer-shell": {
        source: customerApp, keyCount: Object.keys(customerShell).length,
        htmlBindingCount: customerDOM.length, fictionalSampleFieldsByLocale: customerFields,
        noScriptPresent: noScript(integrated[customerHtml]) !== null,
        review: "New since baseline. Check labels, decline/unknown paths, optional sample, format hints, screen-reader status and no-demand language.",
      },
      "first-customer-widget": {
        source: customerView, keyCount: Object.keys(customerWidget).length,
        review: "New since baseline. Check exact next question/outcome focus, exception, safe fallback, clear and non-echo of raw text.",
      },
      "operating-rehearsal": {
        source: operationsView, engine: operationsEngine, keyCount: Object.keys(operationsCopy).length,
        review: "New since baseline. Distinguish unverified input, proposed steps, review changes, unknown values and actions that are never completed.",
      },
      "local-quote-preview": {
        source: quoteApp, keyCount: Object.keys(quoteCopy).length,
        inputBlobsUnchanged: [quoteApp, quoteHtml, quoteEngine].every(file => baseline[file] === integrated[file]),
        noScriptPresent: noScript(integrated[quoteHtml]) !== null,
        review: "Bundled but separate even when unchanged. Review locale-specific item/pack, quantity, date, delivered terms, unknown versus zero, and fictional-only cost.",
      },
    },
    earlierTamilIntakeKeyset: {
      draftKeyCount: Object.keys(draft).length,
      baseline: reviewEarlierCopy({ draftRevision: baselineRevision, draftKeys: Object.keys(draft) },
        baselineRevision, Object.keys(before), []),
      integratedBundle: reviewEarlierCopy({ draftRevision: baselineRevision, draftKeys: Object.keys(draft) },
        integratedRevision, Object.keys(after), companion),
    },
    nextRevisionChecklist: [
      "Pin the precise candidate and update intake keys plus contextual strings; native language review is separate from a complete keyset.",
      "Keep first-customer shell/widget, operating rehearsal and quote in separate review rows even when bundled.",
      "Check narrow and wide scripted flows, missing/skip/stop/reset/privacy states, no data transfer, and distinct operating/selling/delivery area terms.",
      "Run device/accessibility, independent native-copy, ASR and TTS gates separately before making any readiness claim or exposing a new language.",
    ],
  };
}

module.exports = Object.freeze({ buildReport, compareCopy, reviewEarlierCopy });
if (require.main === module) {
  if (process.argv.length !== 2) throw new Error("This inventory accepts no revisions, file names or other arguments.");
  process.stdout.write(JSON.stringify(buildReport(), null, 2) + "\n");
}
