export const decisionBasisVersion = "local-decision-basis-v1" as const;
export type CostGrade = "assumption" | "noSpend" | "unknown" | "notApplied";
export type PracticeOutcomeGrade = "cancelled" | "missed" | "unknownHandover" | "unsettled" | "paidInPractice";
export type ChangeCondition = "resource" | "timeOrQuantity" | "upfrontCost" | "availableFunds"
  | "buyerNeed" | "handover" | "payment" | "freshPractice" | "nextSpendDay" | "salesRecovery";
type Scope = Readonly<{ caseRevision: number; displayRevision: number }>;
export type DecisionBasis =
  | (Scope & Readonly<{ version: typeof decisionBasisVersion; evidence: "noneAdmitted"; phase: "review";
      quantity: "founderReviewed" | "unknown"; cost: Exclude<CostGrade, "notApplied">; condition: ChangeCondition }>)
  | (Scope & Readonly<{ version: typeof decisionBasisVersion; evidence: "noneAdmitted"; phase: "receipt";
      outcomeRevision: number; quantity: "founderReviewed" | "unknown"; cost: CostGrade;
      outcome: PracticeOutcomeGrade; condition: ChangeCondition }>);

type ReportedPlan = Readonly<{
  quantityKnown: boolean; capacityKnown: boolean;
  resourceHold: boolean; binding: "time" | "cash" | "both" | "neither" | "unknown";
  cost: Exclude<CostGrade, "notApplied">; fundsKnown: boolean; salesHold?: boolean;
}>;
type ReportedOutcome = Readonly<{ revision: number; status: PracticeOutcomeGrade; needsDatedReview: boolean }>;

/**
 * Only call from the owner of the current accepted practice case. This is a
 * read-only view of provenance grades, not another receipt or evidence input.
 * It has no place for names, measurements, currency values, or reference IDs.
 */
export function projectDecisionBasis(scope: Scope, plan: ReportedPlan, outcome?: ReportedOutcome): DecisionBasis {
  const common = { version: decisionBasisVersion, caseRevision: scope.caseRevision, displayRevision: scope.displayRevision,
    evidence: "noneAdmitted" as const, quantity: plan.quantityKnown ? "founderReviewed" as const : "unknown" as const };
  if (!outcome) {
    const condition = plan.resourceHold ? "resource" : !plan.quantityKnown || !plan.capacityKnown ||
      plan.binding === "time" || plan.binding === "both" ? "timeOrQuantity" : plan.binding === "cash" || plan.cost === "unknown"
      ? "upfrontCost" : plan.cost === "assumption" && !plan.fundsKnown ? "availableFunds" : plan.salesHold ? "salesRecovery" : "buyerNeed";
    return { ...common, phase: "review", cost: plan.cost, condition };
  }
  const condition = outcome.status === "cancelled" ? "freshPractice" : outcome.needsDatedReview ? "nextSpendDay"
    : outcome.status === "missed" || outcome.status === "unknownHandover" ? "handover" : "payment";
  return { ...common, phase: "receipt", outcomeRevision: outcome.revision, outcome: outcome.status,
    cost: outcome.status === "cancelled" ? "notApplied" : plan.cost, condition };
}
