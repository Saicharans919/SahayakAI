import { useState } from "react";
import type { CanvasLocale } from "../founder_canvas/model";
import { formatPaise } from "../../i18n/localNumbers";
import { paymentDaysCopy } from "./two-payment-days-copy";
import { reviewTwoPaymentDays, type FirstPayment, type TwoPaymentDaysCheck } from "./two-payment-days";

const id = (suffix: string) => "local-founder-second-day-" + suffix;
const button = "min-h-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2 text-left font-semibold break-words";
const input = "w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 min-h-[48px] text-base";

type Draft = Readonly<{ opening: string; later: string; laterDay: string; confirmed: boolean }>;
type FormState = Readonly<{ open: false }> |
  Readonly<{ open: true; draft: Draft; result: TwoPaymentDaysCheck | null }>;

export function ReceiptTwoPaymentDays({ first, locale }: { first: FirstPayment; locale: CanvasLocale }) {
  const [form, setForm] = useState<FormState>({ open: false });
  const c = paymentDaysCopy[locale];
  // Every control belongs to one draft or closed disclosure. Recheck the
  // captured identity against the queued state, so hidden/replaced controls
  // cannot act on a newer draft even in the same React batch.
  function currentOnly(transition: (current: FormState) => FormState) {
    setForm(current => {
      const same = form.open && current.open ? current.draft === form.draft : current === form;
      return same ? transition(current) : current;
    });
  }
  const toggle = <button type="button" className={button} data-testid={id("toggle")} aria-expanded={form.open}
    aria-controls={form.open ? id("form") : undefined} onClick={() => currentOnly(current => current.open
      ? { open: false }
      : { open: true, draft: { opening: "", later: "", laterDay: "", confirmed: false }, result: null })}>
    {form.open ? c.close : c.open}
  </button>;

  if (!form.open) return <div className="space-y-3">{toggle}</div>;
  const { draft, result } = form;
  const edit = (field: "opening" | "later" | "laterDay", value: string) => currentOnly(current => current.open
    ? { ...current, draft: { ...current.draft, [field]: value, confirmed: false }, result: null } : current);
  const bad = (field: "opening" | "later" | "laterDay") => result?.state === "invalid" &&
    (result.field === field || (field === "laterDay" && result.field === "order")) || undefined;
  const money = (field: "opening" | "later") => <div className="space-y-1">
    <label htmlFor={id(field)} className="block font-semibold">{c[field]}</label>
    <input id={id(field)} data-testid={id(field)} className={input} type="text" inputMode="decimal" maxLength={10}
      autoComplete="off" spellCheck={false} value={draft[field]} aria-invalid={bad(field)}
      onChange={event => edit(field, event.currentTarget.value)} />
  </div>;
  return <div className="space-y-3">{toggle}
  <form id={id("form")} data-testid={id("form")} noValidate className="space-y-3 rounded-xl border border-borderSubtle p-3"
    onSubmit={event => {
      event.preventDefault();
      currentOnly(current => current.open ? { ...current, result: reviewTwoPaymentDays(first, {
        opening: { text: draft.opening, locale }, later: { text: draft.later, locale },
        laterDay: draft.laterDay, confirmed: draft.confirmed,
      }) } : current);
    }}>
    <p className="text-sm">{c.intro}</p>
    <p data-testid={id("first-cost")}><strong>{c.firstCost}:</strong>{" "}
      <time dateTime={first.day}>{first.day}</time>, {formatPaise(first.paise, locale)}</p>
    {money("opening")}
    {money("later")}
    <div className="space-y-1">
      <label htmlFor={id("laterDay")} className="block font-semibold">{c.laterDay}</label>
      <input id={id("laterDay")} data-testid={id("laterDay")} className={input} type="date"
        autoComplete="off" value={draft.laterDay} aria-invalid={bad("laterDay")}
        onChange={event => edit("laterDay", event.currentTarget.value)} />
    </div>
    <label className="flex min-h-[48px] items-start gap-2 py-2">
      <input type="checkbox" className="mt-1 size-5" data-testid={id("confirm")} checked={draft.confirmed}
        onChange={event => {
          const confirmed = event.currentTarget.checked;
          currentOnly(current => current.open
            ? { ...current, draft: { ...current.draft, confirmed }, result: null }
            : current);
        }} />
      <span>{c.confirm}</span>
    </label>
    <button type="submit" className={button + " bg-primarySoft"} data-testid={id("review")}>{c.review}</button>
    <div aria-live="polite">
      {result && <div data-testid={id("result")} data-state={result.state} className="space-y-1">
        {result.state === "invalid" && <p>{c.invalid[result.field]}</p>}
        {result.state === "needsCheck" && <p>{c.missing[result.next]}</p>}
        {result.state === "reviewed" && (result.firstShortfall ? <>
          <p data-testid={id("first-gap")}><strong>{c.firstGap}:</strong>{" "}
            <time dateTime={result.firstShortfall.day}>{result.firstShortfall.day}</time>, {formatPaise(result.firstShortfall.paise, locale)}</p>
          <p data-testid={id("peak-gap")}><strong>{c.peakGap}:</strong> {formatPaise(result.peakShortfallPaise, locale)}</p>
          <p>{c.lowerOrWait}</p>
        </> : <p>{c.noGap}</p>)}
      </div>}
    </div>
  </form></div>;
}
