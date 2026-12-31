import { useState } from "react";
import { BuyerReplyRehearsal } from "./buyer-reply-rehearsal";
import type { CanvasLocale } from "../founder_canvas/model";
import { customerFindings, customerHypotheses, observedBuyerSignals, type BuyerBasis } from "./buyer-basis";
import { formatPaise } from "../../i18n/localNumbers";
import { customerCheckCopy, reportedBuyerPriceCopy, revisedTrialCopy } from "./customer-check-copy";
import { caseTextLimits } from "./case-packet";
import { buyerCopy } from "./copy";
import { contextualBuyerInquiry } from "./buyer-inquiry-copy";
import type { AcceptedBuyerCheck, BuyerAction, CustomerAction, CustomerDraft, KnownSuggestion } from "./model";

const id = (suffix: string) => "local-founder-buyer-" + suffix;
const customerId = (suffix: string) => "local-founder-customer-" + suffix;
const customerInput = "w-full min-h-[48px] rounded-xl border border-borderStrong px-3 py-2";
const btn = "min-h-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2 text-left font-semibold break-words";

export function BuyerBasisCheck({ reviewed, locale, earlySuggestion }: { reviewed: AcceptedBuyerCheck; locale: CanvasLocale; earlySuggestion?: KnownSuggestion | null }) {
  const c = buyerCopy[locale];
  const inquiry = earlySuggestion === undefined ? null : contextualBuyerInquiry(locale, earlySuggestion);
  return <div className="space-y-1" data-testid={id("result")} data-basis={reviewed.basis.state}
    data-check={reviewed.next.check} data-source-status={reviewed.sourceStatus} aria-live="polite">
    <p><strong>{c.checkTitle}:</strong> {inquiry?.question ?? c.checks[reviewed.next.check]}</p>
    {inquiry && <>
      <p data-testid={id("basis-next")}>{c.checks[reviewed.next.check]}</p>
      <p data-testid={id("change-criterion")}>{inquiry.criterion}</p>
    </>}
    <p className="text-sm">{c.notDemand}</p>
  </div>;
}

export function BuyerBasisPanel({ basis, check, locale, earlySuggestion, rehearseReply = false, onAction }: {
  basis: BuyerBasis; check: AcceptedBuyerCheck | null; locale: CanvasLocale; earlySuggestion?: KnownSuggestion | null; rehearseReply?: boolean; onAction: (action: BuyerAction) => void;
}) {
  const c = buyerCopy[locale];
  const [showSignals, setShowSignals] = useState(basis.state === "founderObserved");
  const select = (value: BuyerBasis) => onAction({ type: "selectBuyer", basis: value });
  return <section id={id("panel")} data-testid={id("panel")} aria-label={c.title} className="space-y-3 rounded-xl border border-borderSubtle p-3">
    <p className="text-sm">{c.intro}</p>
    <fieldset className="max-w-full min-w-0 space-y-2">
      <legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{c.basis}</legend>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} data-testid={id("unknown")} aria-pressed={!showSignals && basis.state === "unknown"}
          onClick={() => { setShowSignals(false); select({ state: "unknown" }); }}>{c.unknown}</button>
        <button type="button" className={btn} data-testid={id("hypothesis")} aria-pressed={!showSignals && basis.state === "founderHypothesis"}
          onClick={() => { setShowSignals(false); select({ state: "founderHypothesis" }); }}>{c.hypothesis}</button>
        <button type="button" className={btn} data-testid={id("observed")} aria-pressed={showSignals || basis.state === "founderObserved"}
          onClick={() => { setShowSignals(true); select({ state: "unknown" }); }}>{c.observed}</button>
      </div>
      {(showSignals || basis.state === "founderObserved") && <div className="flex flex-wrap gap-2">
        {observedBuyerSignals.map(signal => <button type="button" key={signal} className={btn}
          data-testid={id(signal)} aria-pressed={basis.state === "founderObserved" && basis.signal === signal}
          onClick={() => select({ state: "founderObserved", signal })}>{c.signals[signal]}</button>)}
      </div>}
    </fieldset>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={btn + " bg-primarySoft"} data-testid={id("review")}
        disabled={showSignals && basis.state !== "founderObserved"}
        onClick={() => onAction({ type: "reviewBuyer" })}>{c.review}</button>
      <button type="button" className={btn} data-testid={id("close")} onClick={() => onAction({ type: "closeBuyer" })}>{c.close}</button>
    </div>
    {check && <BuyerBasisCheck locale={locale} reviewed={check} earlySuggestion={earlySuggestion} />}
    {check && rehearseReply &&
      <BuyerReplyRehearsal key={[locale, check.scope.caseRevision, check.next.check].join(":")} locale={locale} />}
  </section>;
}

export function CustomerValidationPanel({ locale, offer, unit, draft, onAction }: {
  locale: CanvasLocale; offer: string; unit: string; draft: CustomerDraft | null; onAction: (action: CustomerAction) => void;
}) {
  const c = customerCheckCopy[locale], revision = revisedTrialCopy[locale], reportedCopy = reportedBuyerPriceCopy[locale];
  if (!draft) return <button type="button" className={btn} data-testid={customerId("open")}
    onClick={() => onAction({ type: "openCustomerCheck" })}>{c.open}</button>;
  if (draft.revisionDraft) {
    const authored = draft.revisionDraft;
    return <section className="space-y-3 rounded-xl border border-borderSubtle p-3" aria-label={revision.title}
      data-testid={customerId("revision")}>
      <h2 className="font-semibold">{revision.title}</h2>
      <p>{revision.intro}</p>
      <p><strong>{c.unit}:</strong> {unit}</p>
      <label className="block" htmlFor={customerId("revision-offer")}>{revision.offer}</label>
      <textarea id={customerId("revision-offer")} data-testid={customerId("revision-offer")} className={customerInput}
        rows={2} maxLength={caseTextLimits.offer} autoComplete="off" spellCheck={false} value={authored.offer}
        onChange={event => onAction({ type: "editRevisedTrial", field: "offer", value: event.currentTarget.value, locale })} />
      {(["quantity", "price"] as const).map(field => <div key={field}>
        <label className="block" htmlFor={customerId("revision-" + field)}>{revision[field]}</label>
        <input id={customerId("revision-" + field)} data-testid={customerId("revision-" + field)} className={customerInput}
          maxLength={10} autoComplete="off" inputMode={field === "price" ? "decimal" : "numeric"}
          value={authored[field]?.text ?? ""}
          onChange={event => onAction({ type: "editRevisedTrial", field, value: event.currentTarget.value, locale })} />
      </div>)}
      {authored.issue && <p role="status" data-testid={customerId("revision-issue")}>{revision.issues[authored.issue]}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn + " bg-primarySoft"} data-testid={customerId("revision-create")}
          onClick={() => onAction({ type: "createRevisedTrial" })}>{revision.create}</button>
        <button type="button" className={btn} data-testid={customerId("revision-back")}
          onClick={() => onAction({ type: "cancelRevisedTrial" })}>{revision.back}</button>
      </div>
    </section>;
  }
  const reported = draft.finding === "observedNotAtPrice" ? draft.reportedPrice : null;
  const readback = reported?.readback;
  return <section className="space-y-3 rounded-xl border border-borderSubtle p-3" aria-label={c.title} data-testid={customerId("panel")}>
    <h2 className="font-semibold">{c.title}</h2>
    <p>{c.guard}</p>
    <p className="break-words"><strong>{c.offer}:</strong> {offer}</p>
    <p className="break-words"><strong>{c.unit}:</strong> {unit}</p>
    <fieldset className="max-w-full min-w-0 space-y-2">
      <legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{c.hypothesis}</legend>
      <div className="flex flex-wrap gap-2">
        {customerHypotheses.map(value => <button type="button" key={value} className={btn}
          data-testid={customerId("hypothesis-" + value)} aria-pressed={draft.hypothesis === value}
          onClick={() => onAction({ type: "customerHypothesis", value })}>{c.hypotheses[value]}</button>)}
      </div>
    </fieldset>
    <div className="space-y-1">
      <label className="block" htmlFor={customerId("price")}>{c.price}</label>
      <input id={customerId("price")} data-testid={customerId("price")} className={customerInput}
        inputMode="decimal" autoComplete="off" maxLength={10} value={draft.price?.text ?? ""} aria-invalid={draft.priceRejected || undefined}
        onChange={event => onAction({ type: "customerPrice", value: { text: event.currentTarget.value, locale } })} />
      {draft.priceRejected && <p role="status">{c.amountIssue}</p>}
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={btn} data-testid={customerId("review-question")}
        disabled={!draft.hypothesis || !draft.price?.text || draft.priceRejected}
        onClick={() => onAction({ type: "reviewCustomerQuestion" })}>{c.check}</button>
      <button type="button" className={btn} data-testid={customerId("close")}
        onClick={() => onAction({ type: "closeCustomerCheck" })}>{c.close}</button>
    </div>
    {draft.questionPaise !== null && draft.hypothesis && <>
      <div className="space-y-1 rounded-xl bg-surfaceSubtle p-3" data-testid={customerId("question")} role="status">
        <p><strong>{c.question}:</strong> {formatPaise(draft.questionPaise, locale)} / {unit}</p>
        <p>{c.prompts[draft.hypothesis]}</p>
      </div>
      <fieldset className="max-w-full min-w-0 space-y-2">
        <legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{c.result}</legend>
        <div className="flex flex-wrap gap-2">
          {customerFindings.map(value => <button type="button" key={value} className={btn} data-testid={customerId("finding-" + value)}
            aria-pressed={draft.finding === value} onClick={() => onAction({ type: "customerFinding", value })}>
            {c.findings[value]}
          </button>)}
        </div>
      </fieldset>
      {draft.finding === "observedNotAtPrice" && <div className="space-y-2">
        <button type="button" className={btn} data-testid={customerId("reported-price-toggle")} aria-expanded={!!reported}
          aria-controls={reported ? customerId("reported-price-fields") : undefined}
          onClick={() => onAction({ type: "toggleReportedBuyerPrice" })}>{reported ? reportedCopy.skip : reportedCopy.open}</button>
        {reported && <fieldset id={customerId("reported-price-fields")} className="max-w-full min-w-0 space-y-2">
          <p>{reportedCopy.private}</p>
          <label className="block" htmlFor={customerId("reported-price")}>{reportedCopy.amount} / {unit}</label>
          <input id={customerId("reported-price")} data-testid={customerId("reported-price")} className={customerInput}
            inputMode="decimal" autoComplete="off" maxLength={10} value={reported.draft.price?.text ?? ""}
            aria-invalid={reported.draft.priceRejected || undefined} onChange={event => onAction({
              type: "editReportedBuyerPrice", edit: { field: "price", value: { text: event.currentTarget.value, locale } },
            })} />
          <label className="block" htmlFor={customerId("reported-day")}>{reportedCopy.day}</label>
          <input id={customerId("reported-day")} data-testid={customerId("reported-day")} className={customerInput}
            type="date" value={reported.draft.observedOn} onChange={event => onAction({
              type: "editReportedBuyerPrice", edit: { field: "observedOn", value: event.currentTarget.value },
            })} />
          <label className="flex min-h-[48px] items-start gap-2">
            <input type="checkbox" className="mt-1 size-5" data-testid={customerId("reported-confirm")}
              checked={reported.draft.sameScope} onChange={event => onAction({
                type: "editReportedBuyerPrice", edit: { field: "sameScope", value: event.currentTarget.checked },
              })} />
            <span>{reportedCopy.confirm}</span>
          </label>
        </fieldset>}
      </div>}
      <button type="button" className={btn + " bg-primarySoft"} data-testid={customerId("review-finding")} disabled={draft.finding === null}
        onClick={() => onAction({ type: "reviewCustomerFinding" })}>{c.review}</button>
      {draft.result && <div className="space-y-2" data-testid={customerId("result")} role="status"
        data-basis={draft.result.basis} data-evidence={draft.result.evidence} data-next={draft.result.next}>
        {!readback || readback.state === "check" ? <p>{c.next[draft.result.next]}</p> : null}
        {readback?.state === "check" && <p data-testid={customerId("reported-result")} data-status="check" data-reason={readback.reason}>
          {reportedCopy[readback.reason === "amount" ? "amountQuestion" : readback.reason === "day" ? "dayQuestion"
            : readback.reason === "scope" ? "scopeQuestion" : "costQuestion"]}
        </p>}
        {readback?.state === "reviewed" && <div className="space-y-1" data-testid={customerId("reported-result")}
          data-status={readback.outcome}>
          <p><strong>{reportedCopy.title}:</strong> {formatPaise(readback.unitPricePaise, locale)} / {unit}</p>
          <p data-testid={customerId("reported-cost")}>{reportedCopy.cost}: {formatPaise(readback.reviewedCostPaise, locale)}</p>
          <p data-testid={customerId("reported-upper")}>{reportedCopy.upper}: {formatPaise(readback.allPaidUpperPaise, locale)}</p>
          {readback.shortfallPaise > 0 && <p data-testid={customerId("reported-gap")}>
            {reportedCopy.gap}: {formatPaise(readback.shortfallPaise, locale)}
          </p>}
          <p>{reportedCopy[readback.outcome]}</p>
          <p>{reportedCopy.boundary}</p>
          {readback.unitPricePaise !== draft.questionPaise && <button type="button" className={btn}
            data-testid={customerId("use-reported-price")} onClick={() => onAction({ type: "useReportedBuyerPrice" })}>
            {reportedCopy.use}
          </button>}
        </div>}
        <button type="button" className={btn} data-testid={customerId("next")}
          onClick={() => onAction({ type: "actOnCustomerFinding" })}>
          {draft.result.next === "revisePrice" || draft.result.next === "reviseOffer" || draft.result.next === "reviewSmaller"
            ? revision.prepare : c.act[draft.result.next]}
        </button>
      </div>}
    </>}
  </section>;
}
