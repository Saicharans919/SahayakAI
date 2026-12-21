import { formatPaise, type CanvasLocale } from "../founder_canvas/model";
import { timingCopy } from "./copy";
import { ReceiptTwoPaymentDays } from "./receipt-two-payment-days";
import type { Payment, ReceiptTiming, TimingAction, TimingEdit } from "./model";

const id = (suffix: string) => "local-founder-timing-" + suffix;
const button = "min-h-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2 text-left font-semibold break-words";
const input = "w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 min-h-[48px] text-base";

export function ReceiptCashTiming({ panel, locale, payment, knownUpfront, onAction }: {
  panel: ReceiptTiming; locale: CanvasLocale; payment: Payment;
  knownUpfront: boolean; onAction: (action: TimingAction) => void;
}) {
  const c = timingCopy[locale], { draft, result, issue } = panel;
  const set = (edit: TimingEdit) => onAction({ type: "editTiming", edit });
  const collection = draft.collection, other = draft.otherFunds;
  const settlement = result && "settlement" in result ? result.settlement : null;
  const showWhenDue = payment === "partial" || payment === "unpaid";
  const money = (field: "agreed" | "received" | "other", label: string, value: string) =>
    <div className="space-y-1">
      <label htmlFor={id(field)} className="block font-semibold">{label}</label>
      <input id={id(field)} data-testid={id(field)} className={input} type="text" inputMode="decimal" maxLength={10}
        autoComplete="off" spellCheck={false} value={value} aria-invalid={issue === field || undefined}
        onChange={event => set({ field, value: { text: event.currentTarget.value, locale } })} />
    </div>;
  const day = (field: "outstandingDueDay" | "nextSpendDay", label: string, value: string) =>
    <div className="space-y-1">
      <label htmlFor={id(field)} className="block font-semibold">{label}</label>
      <input id={id(field)} data-testid={id(field)} className={input} type="date" autoComplete="off"
        value={value} aria-invalid={issue === field || undefined}
        onChange={event => set({ field, value: event.currentTarget.value })} />
    </div>;
  const option = (key: string, label: string, pressed: boolean, edit: TimingEdit) =>
    <button type="button" className={button} key={key} data-testid={id(key)} aria-pressed={pressed}
      onClick={() => set(edit)}>{label}</button>;
  const metric = (field: string, label: string, paise: number) =>
    <p data-testid={id(field)}><strong>{label}:</strong> {formatPaise(paise, locale)}</p>;

  return <section id={id("section")} data-testid={id("section")} aria-label={c.open}
    className="space-y-3 rounded-xl border border-borderSubtle p-3">
    <p className="text-sm">{c.intro}</p>
    <form noValidate className="space-y-3" onSubmit={event => { event.preventDefault(); onAction({ type: "reviewTiming" }); }}>
      {money("agreed", c.agreed, draft.agreed?.text ?? "")}
      <fieldset className="space-y-2">
        <legend className="font-semibold">{c.collection}</legend>
        <div className="flex flex-wrap gap-2">
          {option("collection-unknown", c.unknown, collection.state === "unknown", { field: "collection", value: "unknown", locale })}
          {option("collection-none", c.none, collection.state === "explicitlyNone", { field: "collection", value: "explicitlyNone", locale })}
          {option("collection-received", c.received, collection.state === "received", { field: "collection", value: "received", locale })}
        </div>
      </fieldset>
      {collection.state === "received" && money("received", c.receivedAmount, collection.amount.text)}
      {showWhenDue && day("outstandingDueDay", c.due, draft.outstandingDueDay)}
      {knownUpfront && <label className="flex min-h-[48px] items-start gap-2 py-2">
        <input type="checkbox" className="mt-1 size-5" data-testid={id("sameBatch")}
          checked={draft.sameBatchUpfrontConfirmed} onChange={event => set({ field: "sameBatch", value: event.currentTarget.checked })} />
        <span>{c.sameBatch}</span>
      </label>}
      {knownUpfront && draft.sameBatchUpfrontConfirmed && <>
        {day("nextSpendDay", c.spendDay, draft.nextSpendDay)}
        {draft.nextSpendDay && <>
          {collection.state === "received" && <fieldset className="space-y-2">
            <legend className="font-semibold">{c.availability}</legend>
            <div className="flex flex-wrap gap-2">
              {option("available-unknown", c.unknown, collection.availability.state === "unknown", { field: "availability", value: "unknown" })}
              {option("available-yes", c.spendable, collection.availability.state === "availableByDay", { field: "availability", value: "availableByDay" })}
              {option("available-no", c.notSpendable, collection.availability.state === "unavailableByDay", { field: "availability", value: "unavailableByDay" })}
            </div>
          </fieldset>}
          <label className="flex min-h-[48px] items-start gap-2 py-2">
            <input type="checkbox" className="mt-1 size-5" data-testid={id("confirm-other")}
              checked={other.state === "confirmed"} onChange={event => set({ field: "confirmOther", value: event.currentTarget.checked, locale })} />
            <span>{c.fundsAttestation}</span>
          </label>
          {other.state === "confirmed" && money("other", c.funds, other.amount.text)}
        </>}
      </>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={button + " bg-primarySoft"} data-testid={id("review")}>{c.review}</button>
        <button type="button" className={button} data-testid={id("edit-outcome")} onClick={() => onAction({ type: "editTimingOutcome" })}>{c.editOutcome}</button>
      </div>
    </form>
    {issue && <p role="alert" data-testid={id("issue")}>{c.invalid}</p>}
    {result && <div className="space-y-1" aria-live="polite" data-testid={id("result")} data-state={result.state}>
      {settlement && <>
        {metric("agreed-result", c.agreedResult, settlement.agreedPaise)}
        {metric("received-result", c.gotResult, settlement.receivedPaise)}
        {metric("due-result", c.outstandingResult, settlement.outstandingPaise)}
        {settlement.outstandingPaise > 0 && <p>
          {settlement.outstandingDueDay && <>{c.due}: {settlement.outstandingDueDay}. </>}{c.outstandingNote}
        </p>}
      </>}
      {result.state === "invalid" && <p>{c.invalid}</p>}
      {(result.state === "stale" || result.state === "notEligible") && <p>{c.notCurrent}</p>}
      {result.state === "needsCheck" && <p>{c.checks[result.next]}</p>}
      {result.state === "noUpfrontCost" && <p>{c.noUpfront}</p>}
      {result.state === "reviewed" && <>
        {metric("required", c.required, result.requiredPaise)}
        {metric("spendable-payment", c.counted, result.countedReceivedPaise)}
        {metric("spendable-other", c.otherCounted, result.otherSpendablePaise)}
        {metric("gap", c.gap, result.shortfallPaise)}
        <p>{result.shortfallPaise > 0 ? c.shorter : c.enough}</p>
      </>}
    </div>}
    {result?.state === "reviewed" && <ReceiptTwoPaymentDays
      key={`${locale}:${result.review.caseRevision}:${result.review.outcomeRevision}:${result.review.timingRevision}`}
      first={{ day: result.nextSpendDay, paise: result.requiredPaise }} locale={locale} />}
  </section>;
}
