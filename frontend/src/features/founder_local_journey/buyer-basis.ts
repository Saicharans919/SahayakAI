import type { Intent } from "./case-packet.ts";

export const buyerBasisVersion = "local-founder-buyer-basis-v1" as const;
export const observedBuyerSignals = ["repeatedQuestion", "existingWorkaround", "directFeedback"] as const;
export type BuyerObservation = typeof observedBuyerSignals[number];

// The future route owns these monotonically increasing dependency revisions.
// They identify local draft scope, not a customer, place, public fact, or permission.
// A change and undo to activity, selling scope, or offer MUST use newer revisions.
export type BuyerCaseScope = Readonly<{
  caseRevision: number;
  activityRevision: number;
  sellRevision: number;
  offerRevision: number;
  intent: Intent;
}>;
export type BuyerBasis =
  | Readonly<{ state: "unknown" }>
  | Readonly<{ state: "founderHypothesis" }>
  | Readonly<{ state: "founderObserved"; signal: BuyerObservation }>;
export type BuyerBasisDraft = Readonly<{ scope: BuyerCaseScope; basis: BuyerBasis }>;

const unknownCheck = {
  critique: "noticeCurrentAlternative",
  discover: "noticeOneRepeatedTask",
  operate: "replayMostRecentRelevantStep",
} as const;
const hypothesisCheck = {
  critique: "sketchBeforeAfterWithoutSpending",
  discover: "compareTwoUsesOfSameAbility",
  operate: "rehearseOneSmallChangePrivately",
} as const;
const observedCheck = {
  repeatedQuestion: {
    critique: "testIfOfferAnswersRepeatedQuestion",
    discover: "compareOneAbilityToRepeatedQuestion",
    operate: "practiseAnsweringRepeatedQuestion",
  },
  existingWorkaround: {
    critique: "compareIdeaAgainstObservedWorkaround",
    discover: "findOneStepAbilityCouldSimplify",
    operate: "rehearseOneChangeToObservedWorkaround",
  },
  directFeedback: {
    critique: "sketchResponseToOneObservedConcern",
    discover: "compareOneAbilityToObservedConcern",
    operate: "rehearseOneChangeForObservedConcern",
  },
} as const;
type Value<X> = X[keyof X];
export type BuyerValidationCheck =
  | Value<typeof unknownCheck>
  | Value<typeof hypothesisCheck>
  | Value<Value<typeof observedCheck>>;

export type BuyerBasisReview =
  | Readonly<{ state: "stale" | "invalid" }>
  | Readonly<{ state: "reviewed"; version: typeof buyerBasisVersion;
      scope: BuyerCaseScope; basis: BuyerBasis; sourceStatus: "notDemandEvidence";
      next: Readonly<{ kind: "privateNoSpendCheck"; check: BuyerValidationCheck }> }>;

function own(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return Object.getOwnPropertyDescriptor(value, key)?.value;
}
const revision = (value: unknown, minimum: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= minimum;

function readScope(raw: unknown): BuyerCaseScope | null {
  const caseRevision = own(raw, "caseRevision"), activityRevision = own(raw, "activityRevision"),
    sellRevision = own(raw, "sellRevision"), offerRevision = own(raw, "offerRevision"), intent = own(raw, "intent");
  if (!revision(caseRevision, 1) || !revision(activityRevision, 0) || !revision(sellRevision, 0) || !revision(offerRevision, 0) ||
      (intent !== "critique" && intent !== "discover" && intent !== "operate")) return null;
  return { caseRevision, activityRevision, sellRevision, offerRevision, intent };
}

function readBasis(raw: unknown): BuyerBasis | null {
  const state = own(raw, "state");
  if (state === "unknown" || state === "founderHypothesis") return { state };
  if (state !== "founderObserved") return null;
  const signal = own(raw, "signal");
  if (signal !== "repeatedQuestion" && signal !== "existingWorkaround" && signal !== "directFeedback") return null;
  return { state, signal };
}

function sameDependencies(left: BuyerCaseScope, right: BuyerCaseScope) {
  return left.intent === right.intent && left.activityRevision === right.activityRevision &&
    left.sellRevision === right.sellRevision && left.offerRevision === right.offerRevision;
}

/** Keep only the unreviewed edit after an independent case change. */
export function retainBuyerBasisDraft(current: BuyerCaseScope, draft: BuyerBasisDraft): BuyerBasisDraft | null {
  const active = readScope(current), previous = readScope(own(draft, "scope"));
  if (!active || !previous || previous.caseRevision > active.caseRevision || !sameDependencies(previous, active)) return null;
  const basis = readBasis(own(draft, "basis"));
  return basis ? { scope: active, basis } : null;
}

/**
 * Called by the route after a deliberate local review; never sends an action.
 * Own structured fields only. No identities, quote text, inferred demand,
 * marketing category or public evidence can be copied into the result.
 */
export function reviewBuyerBasis(current: BuyerCaseScope, draft: BuyerBasisDraft): BuyerBasisReview {
  const active = readScope(current), selected = readScope(own(draft, "scope"));
  if (!active || !selected) return { state: "invalid" };
  if (active.caseRevision !== selected.caseRevision || !sameDependencies(active, selected)) return { state: "stale" };
  const basis = readBasis(own(draft, "basis"));
  if (!basis) return { state: "invalid" };
  const check = basis.state === "unknown" ? unknownCheck[active.intent]
    : basis.state === "founderHypothesis" ? hypothesisCheck[active.intent]
    : observedCheck[basis.signal][active.intent];
  return { state: "reviewed", version: buyerBasisVersion, scope: active, basis, sourceStatus: "notDemandEvidence",
    next: { kind: "privateNoSpendCheck", check } };
}
