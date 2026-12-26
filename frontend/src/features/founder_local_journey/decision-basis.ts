import { resolveNextCheck, type NextCheck, type NextCheckSelector } from "./next-check-proposal.ts";
import type { CustomerResult } from "./buyer-basis.ts";
import { createDecisionPacketHandoff, type DecisionPacketSource, type LocalDecisionPacket } from "./decision-packet.ts";

export const decisionBasisVersion = "local-decision-basis-v1" as const;
export type CostGrade = "assumption" | "noSpend" | "unknown" | "notApplied";
export type PracticeOutcomeGrade = "cancelled" | "missed" | "unknownHandover" | "unsettled" | "paidInPractice";
export type CurrentDecisionHold = "overCap" | "overCash" | "overBoth" |
  "estimateIncomplete" | "estimateReviewRequired" | "estimateLimitsUnknown" |
  "firstHandoverShort" | "firstHandoverPending" | "laterCashNeeded";
export type ChangeCondition = CurrentDecisionHold | "resource" | "timeOrQuantity" | "upfrontCost" | "availableFunds"
  | "buyerNeed" | "handover" | "payment" | "freshPractice" | "nextSpendDay" | "salesRecovery";
type Scope = Readonly<{ caseRevision: number; displayRevision: number }>;
type CustomerCue = Readonly<Pick<CustomerResult, "basis" | "next">>;
export type CanonicalDecisionBasis =
  | (Scope & Readonly<{ version: typeof decisionBasisVersion; evidence: "noneAdmitted"; phase: "review";
      quantity: "founderReviewed" | "unknown"; cost: Exclude<CostGrade, "notApplied">; condition: ChangeCondition; customer?: CustomerCue }>)
  | (Scope & Readonly<{ version: typeof decisionBasisVersion; evidence: "noneAdmitted"; phase: "receipt";
      outcomeRevision: number; quantity: "founderReviewed" | "unknown"; cost: CostGrade;
      outcome: PracticeOutcomeGrade; condition: ChangeCondition }>);

export type DecisionBasis = CanonicalDecisionBasis & Readonly<{ nextCheck: NextCheck }>;

// Synthetic source lifecycle is display-only. It cannot escalate the packet\u0027s
// evidence grade beyond noneAdmitted or grant a purchase or payment action.
export type FixtureEvidenceDisclosure = "fixtureCurrent" | "fixtureRetired";
export function fixtureEvidenceDisclosure(hasCurrentQuote: boolean, sourceRetired: boolean): FixtureEvidenceDisclosure | undefined {
  return sourceRetired ? "fixtureRetired" : hasCurrentQuote ? "fixtureCurrent" : undefined;
}

function currentHold(packet: LocalDecisionPacket): CurrentDecisionHold | null {
  const { firstCycle: cycle, firstHandover: handover } = packet;
  if (handover === "short") return "firstHandoverShort";
  if (cycle === "overCap" || cycle === "overCash" || cycle === "overBoth") return cycle;
  if (handover === "pending") return "firstHandoverPending";
  if (cycle === "reviewRequired") return "estimateReviewRequired";
  if (cycle === "incomplete") return "estimateIncomplete";
  if (cycle === "needLimits") return "estimateLimitsUnknown";
  if (cycle === "laterCashNeeded") return "laterCashNeeded";
  return null;
}

/** Deterministic, display-only adapter for the validated local packet. */
function projectDecisionBasis(packet: LocalDecisionPacket): CanonicalDecisionBasis {
  const common = { version: decisionBasisVersion, caseRevision: packet.caseRevision, displayRevision: packet.displayRevision,
    evidence: packet.publicEvidence, quantity: packet.quantity };
  const cycle = packet.firstCycle;
  const salesHold = cycle === "salesUnknown" || cycle === "fullCannotCover" || cycle === "paidUnitsShort";
  const binding = cycle === "notSelected" ? packet.legacyBinding : cycle === "fitsThisCycle" || salesHold ? "neither"
    : cycle === "reduceForTime" ? "time" : cycle === "overCash" || cycle === "overCap" || cycle === "overBoth" ? "cash" : "unknown";
  const cost = cycle === "notSelected" ? packet.legacyCost
    : cycle === "reviewRequired" || cycle === "incomplete" ? "unknown" : "assumption";
  const fundsKnown = cycle === "notSelected" ? packet.legacyFunds === "founderStated" : cycle === "fitsThisCycle" || salesHold;
  const hold = cost === "noSpend" ? null : currentHold(packet);

  if (packet.practiceOutcome === null) {
    const condition = packet.resourceHold ? "resource" : hold ?? (
      packet.quantity === "unknown" || packet.capacity === "unknown" || binding === "time" || binding === "both" ? "timeOrQuantity"
        : binding === "cash" || cost === "unknown" ? "upfrontCost"
        : cost === "assumption" && !fundsKnown ? "availableFunds" : salesHold ? "salesRecovery" : "buyerNeed");
    return { ...common, phase: "review", cost, condition,
      ...(!hold && packet.customerBasis !== "notReviewed" && packet.customerNext !== null ?
        { customer: { basis: packet.customerBasis, next: packet.customerNext } } : {}) };
  }
  // A reported cancellation and an existing dated-cash hold keep precedence.
  // Paper outcomes do not inherit paid-cycle constraints.
  const outcome = packet.practiceOutcome;
  const condition = outcome === "cancelled" ? "freshPractice" : packet.datedCash === "reviewRequired" ? "nextSpendDay"
    : hold ?? (outcome === "missed" || outcome === "unknownHandover" ? "handover" : "payment");
  return { ...common, phase: "receipt", outcomeRevision: packet.outcomeRevision, outcome,
    cost: outcome === "cancelled" ? "notApplied" : cost, condition };
}

export function createLocalDecisionBasis<Owner>(readCurrent: (owner: Owner) => DecisionPacketSource | null, select?: NextCheckSelector) {
  return createDecisionPacketHandoff(readCurrent, packet => {
    const basis = projectDecisionBasis(packet);
    return { ...basis, nextCheck: resolveNextCheck(packet.intent, basis, select) };
  });
}
