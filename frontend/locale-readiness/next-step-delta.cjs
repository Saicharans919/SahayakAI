"use strict";

/* Copy review only. Read a finite set of exact Git blobs; never load a pinned
 * runtime script, inspect user/fixture answers, or activate a language. */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { compareCopy, reviewEarlierCopy } = require("./locale-delta.cjs");

const root = path.resolve(__dirname, "..", "..");
const baselineRevision = "e3db06e84173add4e729f2d411f8b1966588c01a";
const nextRevision = "34aa9ede99c0995cf18471111c4ddb78ca053a25";
const locales = ["te", "hi", "en"];
const sorted = values => [...values].sort();
const unique = values => sorted(new Set(values));

const intake = "frontend/open-business-intake/app.js";
const intakeHTML = "frontend/open-business-intake/index.html";
const quote = [
  "frontend/local-quote-preview/app.js", "frontend/local-quote-preview/index.html",
  "frontend/local-quote-preview/quote.js",
];
const customer = [
  "frontend/first-customer-practice/app.js", "frontend/first-customer-practice/index.html",
  "frontend/first-customer-practice/view.js", "frontend/first-customer-practice/test-plan.js",
];
const operations = ["frontend/open-business-intake/operations-view.js", "frontend/open-business-intake/operations.js"];
const costHost = "frontend/business-cost-practice/app.js";
const costHTML = "frontend/business-cost-practice/index.html";
const costView = "frontend/business-cost-practice/cost-view.js";
const digits = "frontend/locale-readiness/local-numbers.js";
const draftLocales = ["kn", "ml", "ta"];
const draftFiles = draftLocales.map(key => "frontend/locale-readiness/drafts/" + key + ".js");
const common = [intake, intakeHTML, ...quote, ...customer, ...operations];
const scope = Object.freeze({
  baseline: { revision: baselineRevision, files: Object.freeze(common) },
  next: { revision: nextRevision, files: Object.freeze([...common, costHost, costHTML, costView, digits, ...draftFiles]) },
});

function snapshots() {
  const repo = fs.realpathSync(root);
  const git = path.join(repo, ".git");
  const objects = path.join(git, "objects");
  if (!fs.lstatSync(git).isDirectory() || fs.realpathSync(git) !== git ||
      !fs.lstatSync(objects).isDirectory() || fs.realpathSync(objects) !== objects ||
      fs.existsSync(path.join(objects, "info", "alternates"))) {
    throw new Error("Expected the real project Git object store without alternates");
  }
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (/^GIT_/i.test(key)) delete env[key];
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(git, "next-step-no-global-config"),
    GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0",
    GIT_OPTIONAL_LOCKS: "0",
  });
  return Object.fromEntries(Object.entries(scope).map(([label, record]) => [
    label, Object.fromEntries(record.files.map(file => [
      file, execFileSync("git", [
        "--no-pager", "--git-dir=" + git, "cat-file", "blob", record.revision + ":" + file,
      ], { cwd: repo, env, encoding: "utf8", maxBuffer: 200_000 }),
    ])),
  ]));
}

// The reviewed source files use a static object with ASCII keys and either
// arrays of three string literals or a single draft string. Refuse any other
// expression. This scanner is not a JS evaluator or a general-purpose lexer.
function readCopy(source, draft = false) {
  const position = [...source.matchAll(/(?:^|\n)[\t ]*const[\t ]+copy[\t ]*=[\t ]*(Object\.freeze\()?\{/g)];
  if (position.length !== 1) throw new Error("Expected one static copy declaration");
  let cursor = position[0].index + position[0][0].length;
  const wrapped = Boolean(position[0][1]);
  const fail = () => { throw new Error("Unexpected static copy syntax near byte " + cursor); };
  const space = () => {
    while (cursor < source.length && /\s/u.test(source[cursor])) cursor++;
  };
  const take = token => {
    space();
    if (!source.startsWith(token, cursor)) return false;
    cursor += token.length;
    return true;
  };
  const expect = token => { if (!take(token)) fail(); };
  function text() {
    space();
    const mark = source[cursor++];
    if (mark !== "'" && mark !== '"') fail();
    let output = "";
    while (cursor < source.length) {
      const ch = source[cursor++];
      if (ch === mark) return output;
      if (ch === "\n" || ch === "\r") fail();
      if (ch !== "\\") { output += ch; continue; }
      const escape = source[cursor++];
      if (escape === mark || escape === "\\" || escape === "'" || escape === '"') output += escape;
      else if (escape === "n") output += "\n";
      else if (escape === "t") output += "\t";
      else if (escape === "u") {
        const code = source.slice(cursor, cursor + 4);
        if (!/^[0-9A-Fa-f]{4}$/.test(code)) fail();
        output += String.fromCharCode(Number.parseInt(code, 16));
        cursor += 4;
      } else fail();
    }
    return fail();
  }
  const copy = Object.create(null);
  while (!take("}")) {
    space();
    const found = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(source.slice(cursor));
    if (!found) fail();
    const key = found[0];
    if (Object.hasOwn(copy, key) || ["__proto__", "constructor", "prototype"].includes(key)) fail();
    cursor += key.length;
    expect(":");
    if (draft) copy[key] = text();
    else {
      expect("[");
      const labels = locales.map((language, index) => {
        if (index) expect(",");
        return [language, text()];
      });
      expect("]");
      if (!labels.every(([, label]) => label.trim())) fail();
      copy[key] = Object.fromEntries(labels);
    }
    if (take("}")) break;
    expect(",");
  }
  if (wrapped) expect(")");
  expect(";");
  return copy;
}

function htmlKeys(source, attr) {
  return unique([...source.matchAll(new RegExp("\\b" + attr + '="([A-Za-z][A-Za-z0-9_]*)"', "g"))]
    .map(match => match[1]));
}
const arrayDelta = (before, after) => ({
  baseline: before.length, next: after.length,
  added: after.filter(key => !before.includes(key)),
  removed: before.filter(key => !after.includes(key)),
});
const dictionaryInventory = (copy) => ({ keyCount: Object.keys(copy).length, keys: sorted(Object.keys(copy)) });

function citation(source, path, snippet) {
  const index = source.indexOf(snippet);
  if (index < 0) throw new Error("Re-review missing source anchor in " + path);
  return { file: path, line: source.slice(0, index).split("\n").length };
}

function numericAudit(next, copy) {
  const source = next[digits];
  const cost = next[costView];
  const scripts = [...source.matchAll(/^[\t ]{4}([a-z]{2}): (?:[a-z]+|script\("[a-z]+", (?:latn|0x[0-9A-Fa-f]+)\)),?$/gm)]
    .map(match => match[1]);
  const expected = ["as", "bn", "en", "gu", "hi", "kn", "ml", "mr", "or", "pa", "ta", "te"];
  if (JSON.stringify(sorted(scripts)) !== JSON.stringify(expected)) throw new Error("Recheck parser locale mapping");
  const keys = ["numberQuantityHint", "numberRupeesHint", "numberQuantity", "numberRupees",
    "numberSwitch", "numberPositive", "stale"];
  return {
    parserLocaleCodes: sorted(scripts), costCopyLocalesAtPin: locales,
    numberLabels: keys.map(key => ({ key, english: copy[key].en })),
    reviewItems: [
      { keys: ["numberQuantityHint", "numberQuantity"], concern: "Units accept whole numbers 1–500. Translate the prompt and show accepted ASCII or the selected local digit script without suggesting mixed digits or fractional units.",
        at: citation(cost, costView, "quantity: Object.freeze({min:1,max:500})") },
      { keys: ["numberRupeesHint", "numberRupees"], concern: "Rupees use one accepted script and an ASCII decimal dot, at most two decimal places, up to 999999.99, without grouping, ₹ sign, sign characters or whitespace. Do not localize examples to a punctuation form the parser rejects.",
        at: citation(source, digits, 'if (character === ".")') },
      { keys: ["landed", "known", "firstCycle", "gap"], concern: "Result display uses en-IN currency grouping while input forbids grouping and ₹. Review readable localized totals and do not suggest copying the displayed amount as raw input or claim output digit parity.",
        at: citation(cost, costView, 'new Intl.NumberFormat("en-IN"') },
      { keys: ["numberQuantity", "numberRupees", "needed", "fundsUnknown", "fundsZero", "numberPositive"], concern: "Required blank currently shares a field-kind correction prompt with invalid input; optional blank remains unknown. Only explicitly entered zero/selected ₹0 is zero; the positive contribution route must be greater than zero. Keep household cash out.",
        at: citation(cost, costView, 'if(parsed.status==="invalid"||(required&&parsed.status==="missing"))') },
      { keys: ["numberSwitch", "stale"], concern: "A language change preserves raw edit text and holds incompatible/unparseable tokens instead of silently reinterpreting them. Retest edit, re-apply, clear and revisiting the pending value.",
        at: citation(cost, costView, 'parseNumber(kind,c.value,nextLanguage).status==="invalid"') },
      { keys: ["numberQuantityHint", "numberRupeesHint", "numberQuantity", "numberRupees", "numberPositive", "numberSwitch"], concern: "Check the named field, its associated hint/error, alert and first-invalid focus in every locale. Exercise quantity, quote, charge and optional contribution failures without navigating away or losing other authored values.",
        at: citation(cost, costView, 'input.setAttribute("aria-describedby",hintId+" "+hintId+"-error")') },
    ],
  };
}

function buildReport() {
  const { baseline, next } = snapshots();
  const beforeIntake = readCopy(baseline[intake]);
  const afterIntake = readCopy(next[intake]);
  const hostCopy = readCopy(next[costHost]);
  const viewCopy = readCopy(next[costView]);
  const introBindings = htmlKeys(next[costHTML], "data-t");
  const baselineBindings = htmlKeys(baseline[intakeHTML], "data-copy");
  const nextBindings = htmlKeys(next[intakeHTML], "data-copy");
  if (!introBindings.every(key => Object.hasOwn(hostCopy, key)) ||
      !nextBindings.every(key => Object.hasOwn(afterIntake, key))) {
    throw new Error("A localized markup binding is missing from the pinned table");
  }
  const delta = compareCopy(beforeIntake, afterIntake);
  const inventory = (files) => ({
    files, sourceBlobsUnchanged: files.every(file => baseline[file] === next[file]),
    review: "Separate surface, not localized or reviewed by intake/cost key parity.",
  });
  const companionSurfaces = [
    "cost-host", "cost-view", "first-customer-shell", "first-customer-widget",
    "local-quote-preview", "operating-rehearsal",
  ];
  const earlierIntakeDrafts = Object.fromEntries(draftFiles.map((file, i) => {
    const copy = readCopy(next[file], true);
    const pinned = next[file].match(/sourceRevision:\s*"([a-f0-9]{40})"/);
    if (pinned?.[1] !== baselineRevision) throw new Error("Earlier draft stamp differs from historical scope");
    const draft = { draftRevision: pinned[1], draftKeys: Object.keys(copy) };
    return [draftLocales[i], {
      baseline: reviewEarlierCopy(draft, baselineRevision, Object.keys(beforeIntake), []),
      nextIntakeAndBundle: reviewEarlierCopy(draft, nextRevision, Object.keys(afterIntake), companionSurfaces),
    }];
  }));
  return {
    status: "static_copy_delta_not_release_evidence",
    baselineRevision, nextRevision,
    sourceScope: Object.fromEntries(Object.entries(scope).map(([name, seed]) => [name, sorted(seed.files)])),
    openIntake: {
      ...delta, htmlBindings: arrayDelta(baselineBindings, nextBindings),
      newEnglishCopy: delta.added.map(key => ({ key, english: afterIntake[key].en })),
      contextualReReview: [
        { keys: ["cueReview", "cueReviewed", "cue_offerKey", "cue_buyerKey", "cue_sellingKey", "cue_operatingKey"], concern: "Review changed roles, not authorization or conservation of an unchanged quote. Read the localized list and acknowledge review; focus the changed cue or response heading without losing the draft.",
          at: citation(next[intake], intake, "decision.workflow?.acknowledge") },
        { keys: ["cueAskBuyer", "cueNoSpend", "cueMissingCost", "nextAction", "planningNote"], concern: "Buyer group is a hypothesis, price checks remain unverified, and the no-spend rehearsal is not customer demand. Recheck the existing next-action heading when the specific cue replaces its generic description.",
          at: citation(next[intake], intake, "text=T(['cost_plan','pricing_plan']") },
        { keys: ["estimatePractice", "estimateHint", "quoteTools", "quotePractice", "quoteNewTab", "customerPractice"], concern: "A blank estimate opens with no transfers; separate quote comparison is behind its disclosure; first customer remains optional. Re-review the unchanged quote/copy handoff text in the new navigation context. A visit is never proof of quote, sale, or available cash.",
          at: citation(next[intake], intake, "estimateAllowed,'estimateHint'") },
      ],
    },
    cost: {
      baseline: "not present in the earlier snapshot", activeLanguageEvidence: "not assessed",
      host: {
        ...dictionaryInventory(hostCopy), htmlBindings: introBindings, placeholderKeys: ["ideaHint"],
        noScriptPresent: /<noscript\b[\s\S]*?<\/noscript>/i.test(next[costHTML]),
      },
      view: dictionaryInventory(viewCopy),
      review: "All these keys are newly in scope, not translated for the planned locales by the older intake draft.",
      numeric: numericAudit(next, viewCopy),
    },
    otherSurfaces: {
      quote: inventory(quote), firstCustomer: inventory(customer), operations: inventory(operations),
    },
    earlierIntakeDrafts,
    nextRevisionChecklist: [
      "Pin the tested candidate; check the twelve added intake strings and the changed use of existing handoff/help labels.",
      "Review cost host and cost view as distinct drafts: translate prompts, unknown/write boundaries, every error, terms, totals and optional cash separately.",
      "On the actual enabled locale, test accepted Latin and local digits, mixed or unsupported script, missing versus explicit zero, decimal dot, no commas/signs, and held text on language switch. Inspect display/input mismatch, associated errors and focus.",
      "Keep quote, first-customer host/widget and operating rehearsal as separate locale review rows. Before any promotion, obtain independent native copy, keyboard/render, device and speech evidence for actual scope.",
    ],
  };
}

module.exports = Object.freeze({ buildReport, readCopy });
if (require.main === module) {
  if (process.argv.length !== 2) throw new Error("This review accepts no revisions, file names or arguments.");
  process.stdout.write(JSON.stringify(buildReport(), null, 2) + "\n");
}
