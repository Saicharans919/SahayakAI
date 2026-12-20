import { openCustomerDraft, type CustomerDraft } from "./customer-model.ts";
import { authoredText } from "./model.ts";

// A progress label only, never amounts, quote terms, or an actual expense.
export type CostProgress = "notStarted" | "incomplete" | "entered" | "skipped";
export type ReviewScope = Readonly<{ idea: string; trial: string; buyer: string }>;

export function buildPlanReview(
  scope: ReviewScope, customer: CustomerDraft | null, costs: CostProgress, hideAmounts: boolean,
) {
  // Reuse the customer layer's accepted-scope validation. A changed scope
  // always drops its prior reviewed signal rather than promoting draft text.
  const accepted = openCustomerDraft(scope, customer);
  if (!accepted) return null;
  const signal = authoredText(accepted.plan?.signal ?? "", 120, true);
  const reviewed = signal.ok;
  const next = costs === "incomplete" ? "checkCosts"
    : reviewed ? "watchSignal" : accepted.source.buyer ? "pickSignal" : "pickBuyer";
  return {
    fields: hideAmounts ? null : {
      idea: accepted.source.idea, trial: accepted.source.trial, signal: signal.ok ? signal.value : null,
    },
    reviewed,
    costs,
    next,
  } as const;
}

export type PlanReview = NonNullable<ReturnType<typeof buildPlanReview>>;
