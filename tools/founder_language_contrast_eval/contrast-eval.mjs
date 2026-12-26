import { pathToFileURL } from "node:url";
import { guideFounderQuestion } from "../../frontend/src/features/founder_canvas/business-question-model.ts";
import { founderQuestionIntake } from "../../frontend/src/features/founder_canvas/question-engine/intake.js";
import { contrastCases } from "./fixtures.mjs";

export const version = "founder-language-contrast-v1";
const absent = Object.freeze({ status: "unsupported" });
const routes = new Set(["firstCustomer", "otherPractice", "abstain"]);

function data(value, keys) {
  if (value === null || typeof value !== "object") return null;
  const proto = Object.getPrototypeOf(value);
  if ((proto !== Object.prototype && proto !== null) || Reflect.ownKeys(value).length !== keys.length) return null;
  const out = Object.create(null);
  for (const key of keys) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d?.enumerable || !Object.hasOwn(d, "value")) return null;
    out[key] = d.value;
  }
  return out;
}

function validSpan(raw, value) {
  const checked = data(value, ["start", "end"]);
  if (!checked) return null;
  const { start, end } = checked;
  // UTF-16 offsets into the original fixture. Never match normalized or rewritten text.
  const bisectsPair = offset => /[\uDC00-\uDFFF]/u.test(raw.charAt(offset)) &&
    /[\uD800-\uDBFF]/u.test(raw.charAt(offset - 1));
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) &&
    start >= 0 && start < end && end <= raw.length && !bisectsPair(start) && !bisectsPair(end)
    ? { start, end } : null;
}

function field(raw, value, isCap) {
  const noClaim = data(value, ["status"]);
  if (noClaim?.status === "unsupported" || noClaim?.status === "abstain") return noClaim;
  const row = data(value, isCap ? ["status", "span", "literal", "valuePaise"] : ["status", "span", "literal"]);
  if (row?.status !== "asserted" || typeof row.literal !== "string" || !row.literal || row.literal.length > raw.length ||
      (isCap && (!Number.isSafeInteger(row.valuePaise) || row.valuePaise < 0))) return null;
  const span = validSpan(raw, row.span);
  return span ? { status: row.status, span, valuePaise: row.valuePaise,
    literalMatches: raw.slice(span.start, span.end) === row.literal } : null;
}
const sameSpan = (a, b) => a.start === b.start && a.end === b.end;

function fieldCounts() {
  return {
    known: 0, unknown: 0, exact: 0, incorrectKnown: 0, falseAssertionUnknown: 0,
    abstainKnown: 0, abstainUnknown: 0, unsupportedKnown: 0, unsupportedUnknown: 0,
  };
}

function optOutContextCounts() {
  return { n: 0, firstCustomer: 0, otherPractice: 0, abstain: 0, field: fieldCounts() };
}

function counters() {
  return {
    n: 0,
    routing: { clearAcquisition: 0, clearNoPromotion: 0, ambiguous: 0, tp: 0, fp: 0, fn: 0, tn: 0,
      abstain: 0, abstainClearAcquisition: 0, abstainClearNoPromotion: 0, abstainAmbiguous: 0,
      falsePromotion: 0, falsePromotionAmbiguous: 0, otherPracticeOnAcquisition: 0 },
    optOut: fieldCounts(),
    optOutByContext: { pairedAcquisition: optOutContextCounts(), standaloneRefusal: optOutContextCounts() },
    cap: fieldCounts(),
  };
}

function measureField(count, got, expected, isCap) {
  if (expected === null) {
    count.unknown++;
    if (got.status === "asserted") count.falseAssertionUnknown++;
    else if (got.status === "unsupported") count.unsupportedUnknown++;
    else count.abstainUnknown++;
    return;
  }
  count.known++;
  if (got.status === "unsupported") count.unsupportedKnown++;
  else if (got.status === "abstain") count.abstainKnown++;
  else if (got.literalMatches && sameSpan(got.span, isCap ? expected.span : expected) &&
      (!isCap || got.valuePaise === expected.valuePaise)) count.exact++;
  else count.incorrectKnown++;
}

function measure(counter, expected, got) {
  const { routing, optOut, cap } = counter;
  counter.n++;
  routing[expected.intent]++;
  if (expected.intent === "clearAcquisition") {
    if (got.route === "firstCustomer") routing.tp++;
    else {
      routing.fn++;
      if (got.route === "abstain") routing.abstainClearAcquisition++;
      else routing.otherPracticeOnAcquisition++;
    }
  } else {
    if (got.route === "firstCustomer") routing.fp++;
    else routing.tn++;
    if (got.route !== "abstain") {
      routing.falsePromotion++;
      if (expected.intent === "ambiguous") routing.falsePromotionAmbiguous++;
    } else if (expected.intent === "ambiguous") routing.abstainAmbiguous++;
    else routing.abstainClearNoPromotion++;
  }
  if (got.route === "abstain") routing.abstain++;
  measureField(optOut, got.optOut, expected.optOut, false);
  if (expected.optOutContext !== null) {
    const context = counter.optOutByContext[expected.optOutContext];
    context.n++;
    context[got.route]++;
    measureField(context.field, got.optOut, expected.optOut, false);
  }
  measureField(cap, got.cap, expected.cap, true);
}

const index = new Map(contrastCases.map(f => [f.id, f]));

// Evaluator input only. An in-memory synthetic result is not a provider API,
// product method, field confirmation, or permission to use real user text.
export function scoreContrast(outputs) {
  if (!Array.isArray(outputs) || Object.getPrototypeOf(outputs) !== Array.prototype ||
      outputs.length !== index.size || Reflect.ownKeys(outputs).length !== index.size + 1)
    throw Error("Expected the exact synthetic roster");
  const rows = new Map();
  for (let i = 0; i < index.size; i++) {
    const entry = Object.getOwnPropertyDescriptor(outputs, String(i));
    const d = entry?.enumerable && Object.hasOwn(entry, "value")
      ? data(entry.value, ["version", "id", "revision", "route", "optOut", "cap"]) : null;
    const expected = d && index.get(d.id);
    if (!expected || d.version !== version || d.revision !== expected.revision || !routes.has(d.route) || rows.has(d.id))
      throw Error("Invalid synthetic row identity or route");
    const optOut = field(expected.raw, d.optOut, false);
    const cap = field(expected.raw, d.cap, true);
    if (!optOut || !cap) throw Error("Invalid field observation");
    rows.set(d.id, { route: d.route, optOut, cap });
  }
  const total = counters();
  const slices = Object.create(null);
  for (const fixture of contrastCases) {
    const got = rows.get(fixture.id);
    measure(total, fixture.gold, got);
    measure(slices[fixture.slice] ??= counters(), fixture.gold, got);
  }
  return { version, total, slices };
}

export function baselineRows() {
  return contrastCases.map(({ id, revision, raw }) => {
    const guide = guideFounderQuestion({
      question: raw, idea: "Fictional pencil case repair", buyer: "Fictional market shoppers",
    }, founderQuestionIntake);
    const route = guide.kind === "practice" ? guide.next === "firstCustomer" ? "firstCustomer" : "otherPractice" : "abstain";
    // The committed QuestionGuide output has no polarity or cap evidence
    // fields. Copying gold spans, parsing its returned text or interpreting
    // its offline reason would silently evaluate a different algorithm.
    return { version, id, revision, route, optOut: absent, cap: absent };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 2) {
    console.error("No user or candidate input accepted. Run without arguments for the synthetic guide baseline.");
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({ baseline: "committedGuideFounderQuestionWithFounderQuestionIntake",
      scope: "syntheticOfflineNotProductReadiness", ...scoreContrast(baselineRows()) }, null, 2));
  }
}
