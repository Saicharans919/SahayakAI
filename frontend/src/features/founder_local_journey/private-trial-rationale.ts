export const trialProposalVersion = "local-private-trial-proposal-v1" as const;
export type ToolBasis = "available" | "unavailable" | "unsure" | "notReported";
export type TrialBuyerBasis = "notReviewed" | "unknown" | "hypothesis" | "observedWorkaround" | "observedOther";
export type TrialInputs = Readonly<{ tool: ToolBasis; buyer: TrialBuyerBasis }>;
type ReviewScope = Readonly<{ caseRevision: number; displayRevision: number }>;

export type PaperStep = "planWithoutTool" | "compareWorkaround" | "writeOneQuestion" | "nameOneMissingFact";
export type TrialRationale = Readonly<{
  reason: "toolUnavailable" | "toolUnsure" | "availableWithWorkaround" | "buyerObservation" | "buyerHypothesis" | "buyerUnknown";
  next: PaperStep;
}>;
export type PrivateTrialReview = Readonly<{ token: symbol; scope: ReviewScope; inputs: TrialInputs }>;
export type SyntheticTrialProposal = Readonly<{
  version: typeof trialProposalVersion; reviewToken: symbol; next: PaperStep;
}>;
export type SyntheticTrialCheck =
  | Readonly<{ state: "invalid" | "stale" | "notAllowed" }>
  | Readonly<{ state: "accepted"; rationale: TrialRationale }>;

/**
 * An in-process review pin, not a transport DTO, permission, evidence or
 * model call. Even equal numeric revisions in another session get a new token.
 * The adapter boundary receives only typed constraint grades, never case text.
 */
export function makePrivateTrialReview(scope: ReviewScope, inputs: TrialInputs): PrivateTrialReview {
  return Object.freeze({
    token: Symbol(),
    scope: Object.freeze({ caseRevision: scope.caseRevision, displayRevision: scope.displayRevision }),
    inputs: Object.freeze({ tool: inputs.tool, buyer: inputs.buyer }),
  });
}

export function deterministicTrialRationale(review: PrivateTrialReview): TrialRationale {
  const { tool, buyer } = review.inputs;
  if (tool === "unavailable") return { reason: "toolUnavailable", next: "planWithoutTool" };
  if (tool === "unsure") return { reason: "toolUnsure", next: "planWithoutTool" };
  if (tool === "available" && buyer === "observedWorkaround")
    return { reason: "availableWithWorkaround", next: "compareWorkaround" };
  if (buyer === "observedWorkaround" || buyer === "observedOther")
    return { reason: "buyerObservation", next: "writeOneQuestion" };
  if (buyer === "hypothesis") return { reason: "buyerHypothesis", next: "writeOneQuestion" };
  return { reason: "buyerUnknown", next: "nameOneMissingFact" };
}

// Pure, synthetic-only entry point. Production calls the deterministic
// function directly. There is no text field, source claim, action or sender.
export function checkSyntheticTrialProposal(review: PrivateTrialReview, proposed: unknown): SyntheticTrialCheck {
  if (typeof proposed !== "object" || proposed === null || Array.isArray(proposed)) return { state: "invalid" };
  const prototype = Object.getPrototypeOf(proposed);
  if (prototype !== Object.prototype && prototype !== null) return { state: "invalid" };
  const keys = Reflect.ownKeys(proposed);
  if (keys.length !== 3 || keys.some(key => key !== "version" && key !== "reviewToken" && key !== "next"))
    return { state: "invalid" };
  const data = (key: keyof SyntheticTrialProposal): unknown => Object.getOwnPropertyDescriptor(proposed, key)?.value;
  const token = data("reviewToken"), next = data("next");
  if (data("version") !== trialProposalVersion || typeof token !== "symbol" ||
      (next !== "planWithoutTool" && next !== "compareWorkaround" && next !== "writeOneQuestion" && next !== "nameOneMissingFact"))
    return { state: "invalid" };
  if (token !== review.token) return { state: "stale" };
  const fallback = deterministicTrialRationale(review);
  if (next === fallback.next) return { state: "accepted", rationale: fallback };
  // With the reported workaround and tool available, writing a question is
  // also safe. A limiting tool state must never yield this alternative.
  if (fallback.reason === "availableWithWorkaround" && next === "writeOneQuestion")
    return { state: "accepted", rationale: { reason: fallback.reason, next } };
  return { state: "notAllowed" };
}
