import { customerDecision, customerLimits, openCustomerDraft, type CustomerDecision, type CustomerDraft } from "./customer-model.ts";
import { authoredText } from "./model.ts";

// A progress label only, never amounts, quote terms, or an actual expense.
export type CostProgress = "notStarted" | "incomplete" | "entered" | "skipped";
export type ReviewScope = Readonly<{ idea: string; trial: string; buyer: string }>;

type OrdinaryNext = "checkCosts" | "watchSignal" | "pickSignal" | "pickBuyer";
type ReviewSummary = Readonly<{
  fields: Readonly<{ idea: string; trial: string; signal: string | null }> | null;
  reviewed: boolean;
  signalNeedsReview?: true;
  costs: CostProgress;
}>;
export type UndecidedPlanReview = ReviewSummary & Readonly<{ next: OrdinaryNext }>;
export type PlanReview = UndecidedPlanReview | (ReviewSummary & Readonly<{ next: CustomerDecision }>);


export function buildPlanReview(
  scope: ReviewScope, customer: CustomerDraft | null, costs: CostProgress, hideAmounts: boolean,
): PlanReview | null {
  // Reuse the customer layer's accepted-scope validation. A changed scope
  // always drops its prior reviewed signal rather than promoting draft text.
  const accepted = openCustomerDraft(scope, customer);
  if (!accepted) return null;
  const signal = authoredText(accepted.plan?.signal ?? "", customerLimits.signal, true);
  const reviewed = signal.ok;
  // This status never carries retained text. It is only relevant while this
  // view is showing the founder's plan, not while Hide Amounts is on.
  const signalNeedsReview = !hideAmounts && !reviewed && accepted.reviewAgain &&
    authoredText(accepted.fields.signal, customerLimits.signal, true).ok;
  const summary: ReviewSummary = {
    fields: hideAmounts ? null : {
      idea: accepted.source.idea, trial: accepted.source.trial, signal: signal.ok ? signal.value : null,
    },
    reviewed,
    ...(signalNeedsReview ? { signalNeedsReview: true } : {}),
    costs,
  };
  const selected = !hideAmounts ? customerDecision(accepted) : null;
  if (selected) return { ...summary, next: selected };
  // An optional estimate reports its status separately; it cannot replace a first-customer step.
  const next = reviewed ? "watchSignal" : accepted.source.buyer ? "pickSignal" : "pickBuyer";
  return { ...summary, next };
}
