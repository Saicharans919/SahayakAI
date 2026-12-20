import { useEffect, useRef } from "react";
import type { CanvasLocale } from "./model";
import { planReviewCopy } from "./plan-review-copy";
import { planReviewSignalCopy } from "./plan-review-signal-copy";
import { operatingPlanCopy } from "./operating-plan-copy";
import { firstCustomerCopy } from "./customer-copy";
import { FieldChecklist } from "./plan-review-takeaway";
import { PostTestLearning } from "./plan-review-learning";
import type { CustomerDecision } from "./customer-model";
import type { OperatingDraft } from "./operating-plan-model";
import type { PlanReview, UndecidedPlanReview } from "./plan-review-model";

const id = (part: string) => "founder-canvas-plan-review-" + part;
const button = "min-h-[48px] max-w-full break-words rounded-xl border border-borderStrong px-4 py-2 text-left font-semibold";

type Labels<T> = Readonly<Record<keyof T, string>>;
export type PlanReviewLabels = Labels<typeof planReviewCopy.en>;
export type OperatingReviewLabels = Labels<typeof operatingPlanCopy.en>;

type SharedProps = {
  operatingStatus: OperatingDraft["status"] | "notStarted";
  onIdea: () => void; onTrial: () => void; onCustomer: () => void;
  onOperating?: () => void; onEstimate?: () => void; onSkip: () => void;
};

type DecisionLabels = Readonly<Record<CustomerDecision, string>>;
type SignalReviewLabels = Labels<typeof planReviewSignalCopy.en>;
type PanelProps = SharedProps & (
  | { view: UndecidedPlanReview; decisionLabels?: never }
  | { view: PlanReview; decisionLabels: DecisionLabels }
);

export function FounderPlanReview({ locale, ...props }: SharedProps & { locale: CanvasLocale; view: PlanReview }) {
  const { notSureNext, pauseNext } = firstCustomerCopy[locale];
  const showChecklist = props.view.fields !== null && props.view.reviewed &&
    !props.view.signalNeedsReview && props.view.next === "watchSignal";
  return <>
    <FounderPlanReviewPanel {...props} copy={planReviewCopy[locale]} operatingCopy={operatingPlanCopy[locale]}
      signalReviewLabels={planReviewSignalCopy[locale]} decisionLabels={{ notSure: notSureNext, pause: pauseNext }} />
    {showChecklist && <FieldChecklist key={locale} locale={locale} />}
    {showChecklist && <PostTestLearning key={"learning:" + locale} locale={locale} />}
  </>;
}

// Same markup for both the live Canvas and the isolated synthetic copy review.
// This panel accepts neither a locale nor a route or translation fallback.
export function FounderPlanReviewPanel({
  view, operatingStatus, onIdea, onTrial, onCustomer, onOperating, onEstimate, onSkip, copy: c, operatingCopy, decisionLabels,
  signalReviewLabels,
}: PanelProps & { copy: PlanReviewLabels; operatingCopy: OperatingReviewLabels; signalReviewLabels?: SignalReviewLabels }) {
  const status = useRef<HTMLElement>(null);
  const skipping = useRef(false);
  const signalState = view.reviewed ? "reviewed" : view.signalNeedsReview ? "review-again" : "not-reviewed";
  const next = view.next === "notSure" || view.next === "pause" ? decisionLabels?.[view.next]
    : view.signalNeedsReview ? signalReviewLabels?.next : c[view.next];
  useEffect(() => {
    if (view.costs === "skipped" && skipping.current) {
      status.current?.focus();
      skipping.current = false;
    }
  }, [view.costs]);
  return (
    <div data-testid={id("view")} className="min-w-0 space-y-4">
      <p className="text-sm text-inkMuted">{c.note}</p>
      {!view.fields && <p data-testid={id("hidden")} role="status">{c.hidden}</p>}
      <dl className="space-y-3 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3">
        {view.fields && <>
          <div><dt className="font-bold">{c.idea}</dt>
            <dd className="whitespace-pre-wrap" data-testid={id("idea")}>{view.fields.idea}</dd></div>
          <div><dt className="font-bold">{c.trial}</dt>
            <dd className="whitespace-pre-wrap" data-testid={id("trial")}>{view.fields.trial}</dd></div>
        </>}
        {(!view.signalNeedsReview || signalReviewLabels) && <div>
          <dt className="font-bold">{view.signalNeedsReview ? signalReviewLabels?.label : c.signal}</dt>
          <dd data-testid={id("signal")} data-status={view.reviewed ? "reviewed" : "not-reviewed"}
            data-signal-state={signalState}>
            {view.reviewed ? <>
              {view.fields?.signal && <p className="whitespace-pre-wrap" data-testid={id("signal-text")}>{view.fields.signal}</p>}
              <p className="text-sm">{c.planned}</p>
            </> : view.signalNeedsReview ? signalReviewLabels?.status : c.noSignal}
          </dd>
        </div>}
        <div>
          <dt className="font-bold">{c.costs}</dt>
          <dd ref={status} tabIndex={-1} role="status" data-testid={id("cost-status")} data-status={view.costs}>{c[view.costs]}</dd>
        </div>
        <div>
          <dt className="font-bold">{operatingCopy.statusLabel}</dt>
          <dd data-testid={id("operating-status")} data-status={operatingStatus}>{operatingCopy[operatingStatus]}</dd>
        </div>
      </dl>
      <div data-testid={id("next")} data-next={view.next}>
        <h2 className="font-bold">{c.next}</h2>
        {next && <p>{next}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={onTrial} data-testid={id("edit-trial")}>{c.editTrial}</button>
        <button type="button" className={button} onClick={onIdea} data-testid={id("edit-idea")}>{c.editIdea}</button>
        <button type="button" className={button} onClick={onCustomer} data-testid={id("customer")}>{c.customer}</button>
        {onOperating && <button type="button" className={button} onClick={onOperating}
          data-testid={id("operating")}>{operatingCopy.entry}</button>}
        {onEstimate && <button type="button" className={button} onClick={onEstimate} data-testid={id("estimate")}>{c.estimate}</button>}
        {(view.costs === "notStarted" || view.costs === "incomplete") &&
          <button type="button" className={button} onClick={() => { skipping.current = true; onSkip(); }}
            data-testid={id("skip")}>{c.skip}</button>}
      </div>
    </div>
  );
}
