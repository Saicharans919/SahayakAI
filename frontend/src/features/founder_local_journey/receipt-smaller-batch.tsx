import { formatPaise, type CanvasLocale } from "../founder_canvas/model";
import { alternativeCopy } from "./copy";
import type { AlternativeAction, AlternativePanel } from "./model";
import type { AlternativeNumberField } from "./smaller-batch-alternative";

const id = (suffix: string) => "local-founder-alternative-" + suffix;
const btn = "min-h-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2 text-left font-semibold break-words";
const input = "w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 min-h-[48px] text-base";

export function ReceiptSmallerBatch({ locale, panel, day, confirmedSpendable, onAction }: {
  locale: CanvasLocale; panel: AlternativePanel; day: string; confirmedSpendable: number; onAction: (action: AlternativeAction) => void;
}) {
  const { draft, result, issue } = panel;
  const c = alternativeCopy[locale];
  const numeric = (field: AlternativeNumberField, label: string, money = false) =>
    <div className="space-y-1">
      <label htmlFor={id(field)} className="block font-semibold">{label}</label>
      <input id={id(field)} data-testid={id(field)} className={input} type="text"
        inputMode={money ? "decimal" : "numeric"} maxLength={10} autoComplete="off" spellCheck={false}
        value={draft[field]?.text ?? ""} aria-invalid={issue === field || result?.state === "invalid" && result.field === field || undefined}
        onChange={event => onAction({ type: "editAlternative", edit: { field, value: { text: event.currentTarget.value, locale } } })} />
    </div>;
  const confirm = (field: "confirmLotUpfront" | "confirmSameDaySpendable", label: string) =>
    <label className="flex min-h-[48px] items-start gap-2 py-2">
      <input type="checkbox" className="mt-1 size-5" data-testid={id(field)} checked={draft[field]}
        onChange={event => onAction({ type: "editAlternative", edit: { field, value: event.currentTarget.checked } })} />
      <span>{label}</span>
    </label>;
  return <section id={id("section")} data-testid={id("section")} aria-label={c.title}
    className="space-y-3 rounded-xl border border-borderStrong p-3">
    <p>{c.intro}</p>
    <form noValidate className="space-y-3" onSubmit={event => { event.preventDefault(); onAction({ type: "reviewAlternative" }); }}>
      {numeric("quantity", c.quantity)}
      {numeric("availableMinutes", c.available)}
      {numeric("minutesPerUnit", c.each)}
      {numeric("lotUpfront", c.lotCost, true)}
      {confirm("confirmLotUpfront", c.confirmCost)}
      {confirm("confirmSameDaySpendable", c.confirmFunds + " " + formatPaise(confirmedSpendable, locale) + " · " + day)}
      <button type="submit" className={btn + " bg-primarySoft"} data-testid={id("review")}>{c.review}</button>
    </form>
    {issue && <p role="alert" data-testid={id("issue")}>{c.invalid}</p>}
    {result && <div aria-live="polite" data-testid={id("result")} data-state={result.state}
      data-binding={result.state === "reviewed" ? result.binding : undefined}>
      {result.state === "invalid" && <p>{c.invalid}</p>}
      {(result.state === "needsCheck" || result.state === "stale" || result.state === "notEligible") && <p>{c.unknown}</p>}
      {result.state === "reviewed" && <>
        <p data-testid={id("capacity")}><strong>{c.capacity}:</strong> {new Intl.NumberFormat(locale).format(result.capacity)}</p>
        <p data-testid={id("cost")}><strong>{c.smallerCost}:</strong> {formatPaise(result.lotUpfrontPaise, locale)}</p>
        {result.shortfallPaise !== null && <p data-testid={id("gap")}><strong>{c.gap}:</strong> {formatPaise(result.shortfallPaise, locale)}</p>}
        <p>{result.binding === "neither" ? c.fits : result.binding === "cash" ? c.money : c[result.binding]}</p>
      </>}
    </div>}
    <div className="flex flex-wrap gap-2">
      {result?.state === "reviewed" && result.binding === "neither" &&
        <button type="button" className={btn + " bg-primarySoft"} data-testid={id("start")} onClick={() => onAction({ type: "startAlternative" })}>{c.start}</button>}
      <button type="button" className={btn} data-testid={id("cancel")} onClick={() => onAction({ type: "cancelAlternative" })}>{c.cancel}</button>
      <button type="button" className={btn} data-testid={id("wait")} onClick={() => onAction({ type: "waitAlternative" })}>{c.wait}</button>
    </div>
  </section>;
}
