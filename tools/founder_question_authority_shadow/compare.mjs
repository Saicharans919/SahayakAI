import { pathToFileURL } from "node:url";
import { guideFounderQuestion } from "../../frontend/src/features/founder_canvas/business-question-model.ts";
import { founderQuestionIntake } from "../../frontend/src/features/founder_canvas/question-engine/intake.js";
import { contrastCases } from "../founder_language_contrast_eval/fixtures.mjs";
import { heldOut } from "./held-out.mjs";

// Exact punctuation proposal made before the disjoint set was authored.
// No new words, inference, normalization or call from the product. A dot
// inside 17.25 is not a separator; a question mark anywhere prevents a veto
// but does not confer authority. This intentionally tests the crude rule.
export function hasStatementOnlyBoundary(raw) {
  return !/[?？]/u.test(raw) && raw.trim().split(/[.!;।！？…]+(?=\s)/u).filter(part => part.trim() !== "").length > 1;
}

const project = guide => guide.kind !== "practice" ? "abstain" :
  guide.next === "firstCustomer" ? "firstCustomer" : "otherPractice";

export function observeGuidePair(raw) {
  let initialClue;
  const guide = guideFounderQuestion({
    question: raw, idea: "Fictional pencil case repair", buyer: "Fictional market shoppers",
  }, input => {
    const clue = founderQuestionIntake(input);
    initialClue ??= clue;
    return clue;
  });
  const before = project(guide);
  const canonicalFirstCustomer = initialClue?.intent === "first_customer" &&
    initialClue.matchedIntents.length === 1 && initialClue.matchedIntents[0] === "first_customer";
  // A shadow can only withhold the one studied prior route. Do not alter the
  // guide object, relabel another route, or call any fallback on the new grade.
  const vetoed = before === "firstCustomer" && canonicalFirstCustomer && hasStatementOnlyBoundary(raw);
  return Object.freeze({ before, after: vetoed ? "abstain" : before, vetoed });
}

const totals = () => ({
  n: 0, clearAcquisition: 0, clearNoPromotion: 0, ambiguous: 0,
  before: { tp: 0, fp: 0, fn: 0, tn: 0, abstain: 0 },
  after: { tp: 0, fp: 0, fn: 0, tn: 0, abstain: 0 },
  avoidedFalsePromotions: 0, newMisses: 0,
});

function measure(counter, intent, pair) {
  counter.n++;
  counter[intent]++;
  for (const version of ["before", "after"]) {
    const target = counter[version], given = pair[version];
    const suggested = given === "firstCustomer";
    if (intent === "clearAcquisition") target[suggested ? "tp" : "fn"]++;
    else target[suggested ? "fp" : "tn"]++;
    if (given === "abstain") target.abstain++;
  }
  if (pair.vetoed) {
    if (intent === "clearAcquisition") counter.newMisses++;
    else counter.avoidedFalsePromotions++;
  }
}

function compare(rows) {
  const total = totals(), slices = Object.create(null), scenarios = Object.create(null);
  for (const { raw, intent, slice, scenario } of rows) {
    const pair = observeGuidePair(raw);
    measure(total, intent, pair);
    measure(slices[slice] ??= totals(), intent, pair);
    if (scenario) measure(scenarios[scenario] ??= totals(), intent, pair);
  }
  return { total, slices, scenarios };
}

export function report() {
  const original = compare(contrastCases.map(f => ({ raw: f.raw, slice: f.slice, intent: f.gold.intent })));
  const disjoint = compare(heldOut);
  return {
    method: "sameGuideOutputComparedWithUnwiredPunctuationShadow",
    scope: "syntheticOfflineNotProductOrLanguageReadiness",
    recommendation: disjoint.total.newMisses || original.total.newMisses ? "doNotShip" : "insufficientForRelease",
    original,
    disjoint,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 2) {
    console.error("Run without arguments; the shadow comparison only executes fixed synthetic inputs.");
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify(report(), null, 2));
  }
}
