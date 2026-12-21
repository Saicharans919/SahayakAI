import { useLayoutEffect, useRef, useState } from "react";
import type { CanvasLocale } from "../founder_canvas/model";
import { formatPaise } from "../../i18n/localNumbers";
import { currentProcurementQuoteReader } from "./procurement-quote-port";
import { checkPurchaseText, checkReviewedPurchase, confirmPurchase, emptyPurchase, purchaseFields, purchaseLimits,
  recommendTrialCost, sameCheckedLine, type ConfirmedPurchase, type PurchaseCostCheck, type PurchaseDraft, type PurchaseField,
  type TrialCostBasis } from "./reviewed-cost-line";
import { trialCostCopy } from "./trial-cost-copy";
import { FirstCycleEstimate } from "./first-cycle-estimate-view";
import type { FirstCycleAuthority } from "./first-cycle-estimate";
import { blankFounderQuote, reviewFounderWrittenQuote, type FounderQuoteCheck, type FounderQuoteDraft } from "./founder-written-quote";
import { FounderWrittenQuoteForm } from "./founder-written-quote-view";

const id = (part: string) => "local-founder-purchase-" + part;
const btn = "rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-left min-h-[48px]";
const input = "w-full rounded-xl border border-borderStrong px-3 py-2 min-h-[48px]";
type Checked = Readonly<{ request: ConfirmedPurchase; result: PurchaseCostCheck; accepted: boolean }>;
type Panel = Readonly<{
  open: boolean; draft: PurchaseDraft; issue: boolean; checked: Checked | null;
  founderOpen: boolean; founderDraft: FounderQuoteDraft; founderChecked: FounderQuoteCheck | null;
}>;
const clean: Panel = { open: false, draft: emptyPurchase, issue: false, checked: null,
  founderOpen: false, founderDraft: blankFounderQuote, founderChecked: null };

export function ReviewedPurchaseLine({ locale, basis, isCurrent, onNoSpend, cycleSelected, reviewCurrent, estimateRevision,
    onCycleReview, salesSelected, onSelectSales, outputUnit }: {
  locale: CanvasLocale; basis: TrialCostBasis; isCurrent: () => boolean; onNoSpend?: () => void;
  cycleSelected: boolean; reviewCurrent: boolean; estimateRevision: number; onCycleReview: (authority: FirstCycleAuthority | null) => void;
  salesSelected: boolean; onSelectSales: () => void; outputUnit: string | null;
}) {
  const [panel, setPanel] = useState<Panel>(clean);
  const lease = useRef<Panel | null>(null);
  useLayoutEffect(() => {
    lease.current = panel;
    return () => { lease.current = null; };
  }, [panel]);
  const c = trialCostCopy[locale];
  function update(project: () => Panel, publish = true) {
    if (lease.current !== panel || !isCurrent()) return;
    const next = project();
    lease.current = next;
    setPanel(next);
    if (publish && cycleSelected && (next.draft !== panel.draft || panel.checked?.accepted && next.checked !== panel.checked ||
        panel.founderChecked?.status === "ready" && next.founderChecked !== panel.founderChecked))
      onCycleReview(null);
  }
  const change = (field: PurchaseField, raw: string) => update(() => {
    const value = checkPurchaseText(field, raw);
    return { ...panel, draft: { ...panel.draft, [field]: value ?? "" }, issue: value === null, checked: null,
      founderDraft: blankFounderQuote, founderChecked: null };
  });
  const checked = panel.checked;
  const comparable = checked?.result.status === "comparable" ? checked.result : null;
  const accepted = checked?.accepted ? comparable : null;
  const founder = panel.founderChecked?.status === "ready" ? panel.founderChecked.preview : null;
  const next = recommendTrialCost(basis, accepted);
  const amount = (paise: number | null) => paise === null ? c.unknown : formatPaise(paise, locale);

  return <div className="space-y-2" data-testid={id("check")}>
    <button type="button" className={btn} data-testid={id("toggle")} aria-expanded={panel.open}
      aria-controls={panel.open ? id("body") : undefined}
      onClick={() => update(() => panel.open ? { ...clean } : { ...clean, open: true })}>
      {panel.open ? c.close : c.open}
    </button>
    {panel.open && <div id={id("body")} className="space-y-2 border-t border-borderSubtle pt-3">
      <p data-testid={id("founder-estimate")} data-status={basis.cash.assumedTotalPaise === null ? "unknown" : "founderAssumption"}>
        <strong>{c.estimate}:</strong> {amount(basis.cash.assumedTotalPaise)}
      </p>
      <p data-testid={id("reported-cash")}><strong>{c.cash}:</strong> {amount(basis.cash.reportedPaise)}</p>
      {!basis.cash.noSpend && basis.asOf && <form className="space-y-2" noValidate onSubmit={event => {
        event.preventDefault();
        update(() => {
          const request = confirmPurchase(basis, panel.draft, locale);
          if ("status" in request) return { ...panel, checked: null, issue: true };
          return { ...panel, issue: false, checked: {
            request, result: checkReviewedPurchase(request, currentProcurementQuoteReader), accepted: false,
          } };
        });
      }}>
        <p className="text-sm">{c.help}</p>
        {purchaseFields.map(field => <div key={field} className="space-y-1">
          <label className="block" htmlFor={id(field)}>{c.fields[field]}</label>
          <input type="text" id={id(field)} data-testid={id(field)} className={input} autoComplete="off" spellCheck={false}
            inputMode={field === "quantity" ? "numeric" : undefined} maxLength={purchaseLimits[field]}
            value={panel.draft[field]} onChange={event => change(field, event.currentTarget.value)} />
        </div>)}
        <button type="submit" className={btn} data-testid={id("review")}>{c.check}</button>
      </form>}
      {panel.issue && <p role="alert">{c.invalid}</p>}
      {comparable && checked ? <div className="space-y-1" data-testid={id("line")}
        data-status={checked.accepted ? "accepted" : "preview"}>
        <p><strong>{c.quote}</strong>{checked.accepted && <> · {c.accepted}</>}</p>
        <p><strong>{c.source}:</strong> {comparable.sourceRef} · <strong>{c.reviewedDate}:</strong>{" "}
          <time dateTime={comparable.sourceReviewedOn}>{comparable.sourceReviewedOn}</time></p>
        <p><strong>{c.checkDay}:</strong> <time dateTime={checked.request.asOf}>{checked.request.asOf}</time> ·{" "}
          <strong>{c.validThrough}:</strong> <time dateTime={comparable.validThrough}>{comparable.validThrough}</time></p>
        <p>{c.priced}: {amount(comparable.goodsPaise)} · {c.tax}: {amount(comparable.taxPaise)} · {c.freight}: {amount(comparable.freightPaise)}</p>
        <p data-testid={id("landed")}><strong>{c.landed}:</strong> {amount(comparable.landedPaise)}</p>
        {!checked.accepted && <button type="button" className={btn} data-testid={id("use")}
          onClick={() => update(() => {
            const current = checkReviewedPurchase(checked.request, currentProcurementQuoteReader);
            return { ...panel, checked: sameCheckedLine(comparable, current)
              ? { ...checked, accepted: true, result: current } : {
                ...checked, accepted: false, result: { status: "unknown", reason: "notComparable" },
              } };
          })}>{c.use}</button>}
      </div> : <p data-testid={id("evidence")} data-status="unknown">{c.unavailable}</p>}
      {!basis.cash.noSpend && basis.asOf && <FounderWrittenQuoteForm locale={locale} asOf={basis.asOf}
        purchase={panel.draft} open={panel.founderOpen} draft={panel.founderDraft} checked={panel.founderChecked}
        onToggle={() => update(() => ({ ...panel, founderOpen: !panel.founderOpen, founderDraft: blankFounderQuote, founderChecked: null }))}
        onEdit={edit => update(() => {
          const termsChanged = !Object.hasOwn(edit, "exactMatch") && !Object.hasOwn(edit, "whollyDue");
          return { ...panel, founderChecked: null, founderDraft: { ...panel.founderDraft,
            ...(termsChanged ? { exactMatch: false, whollyDue: false } : {}), ...edit } };
        })}
        onReview={() => update(() => {
          const request = confirmPurchase(basis, panel.draft, locale);
          const founderChecked = "status" in request ? { status: "check", issue: "scope" } as const
            : reviewFounderWrittenQuote(basis, request, panel.founderDraft, locale);
          return { ...panel, founderChecked };
        })} />}
      <p data-testid={id("verified-total")} data-status="unknown">{c.totalUnverified}</p>
      {!cycleSelected && <p role="status" data-testid={id("next")} data-next={next}>{c.next[next]}</p>}
      {onNoSpend && !accepted && <button type="button" className={btn} data-testid={id("no-spend")} onClick={() => update(() => {
        onNoSpend();
        return { ...clean };
      })}>{c.noSpendAction}</button>}
    </div>}
    <FirstCycleEstimate locale={locale} basis={basis} purchase={panel.draft}
      estimateRevision={estimateRevision} reviewCurrent={reviewCurrent} onCycleReview={onCycleReview}
      salesSelected={salesSelected} onSelectSales={onSelectSales} outputUnit={outputUnit}
      founder={founder} accepted={accepted && checked ? { request: checked.request, line: accepted } : null}
      isCurrent={() => lease.current === panel && isCurrent()}
      retireQuote={kind => update(() => kind === "founderQuote" ? { ...panel, founderChecked: null } : { ...panel, checked: null }, false)} />
  </div>;
}
