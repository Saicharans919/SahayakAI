import { formatPaise, type CanvasLocale } from "../founder_canvas/model";
import { timingCopy } from "./copy";
import { ReceiptTwoPaymentDays } from "./receipt-two-payment-days";
import type { Payment, ReceiptTiming, TimingAction, TimingEdit } from "./model";
import type { FirstCycleScenarioCost } from "./first-cycle-estimate";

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
      <fieldset className="max-w-full min-w-0 space-y-2">
        <legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{c.collection}</legend>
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
          {collection.state === "received" && <fieldset className="max-w-full min-w-0 space-y-2">
            <legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{c.availability}</legend>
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

const datedId = (suffix: string) => "local-founder-dated-cycle-" + suffix;
type DatedCopy = Readonly<{
  open: string; close: string; intro: string; sameCycle: string; day: string; after: string; attest: string;
  funds: string; review: string; invalid: string; invalidDay: string; required: string; counted: string;
  gap: string; short: string; covered: string;
  checks: Readonly<Record<"confirmSameCycle" | "chooseLaterDay" | "confirmSpendable" | "enterSpendable", string>>;
}>;

export const datedCycleCashCopy: Readonly<Record<CanvasLocale, DatedCopy>> = {
  en: {
    open: "Check cash for a later cycle", close: "Close dated cash check",
    intro: "Use the reviewed first-cycle estimate as a what-if for the same offer, quantity and selling terms. A later cycle may cost more or less. This does not change the practice receipt or approve spending.",
    sameCycle: "Use this estimated cost for one later cycle on the same terms.",
    day: "Day you would need this money", after: "Choose a day after the estimate’s review date:",
    attest: "I already have this money and can set it aside for that day. Don’t include money owed, expected sales, committed funds or any payment from the practice receipt.",
    funds: "Money already available for that day (₹)", review: "Check this day",
    invalid: "Enter a valid amount or leave it blank if you don’t know yet.", invalidDay: "Choose a valid later date.",
    required: "Estimated cost for the same cycle", counted: "Money you said is available", gap: "Still needed on that day",
    short: "Pause or revise the plan before assuming you can cover that day.",
    covered: "This amount covers the estimate for that day only, if those terms stay the same. It is not approval to spend.",
    checks: { confirmSameCycle: "Confirm that you want to use the same terms for this scenario.",
      chooseLaterDay: "Choose the later day you’re planning for.",
      confirmSpendable: "Confirm the money you already have and can set aside for that day.",
      enterSpendable: "Enter the amount, or enter 0 only if you know none is available." },
  },
  te: {
    open: "తర్వాతి విడతకు డబ్బు సరిపోతుందో చూడండి", close: "తేదీ వారీ లెక్కను మూసేయండి",
    intro: "అదే వస్తువు లేదా సేవ, పరిమాణం, అమ్మకం షరతులతో తర్వాతి విడత ఎలా ఉంటుందో చూడటానికి మొదటి విడత అంచనాను వాడండి. అసలు ఖర్చు మారవచ్చు. దీంతో సాధన రసీదు మారదు. ఇది ఖర్చు చేయడానికి అనుమతి కాదు.",
    sameCycle: "అదే షరతులతో తర్వాతి ఒక విడతకు ఈ ఖర్చు అంచనాను వాడండి.",
    day: "మీకు ఈ డబ్బు అవసరమయ్యే తేదీ", after: "అంచనా చూసిన తేదీ తర్వాతి రోజును ఎంచుకోండి:",
    attest: "ఈ డబ్బు నా దగ్గర ఇప్పుడే ఉంది, ఆ తేదీ కోసం పక్కన పెట్టగలను. రావాల్సిన డబ్బు, వస్తాయని అనుకున్న అమ్మకాల డబ్బు, వేరే ఖర్చుకు పక్కన పెట్టిన డబ్బు, సాధన రసీదులోని డబ్బు కలపకండి.",
    funds: "ఆ తేదీ కోసం ఇప్పుడు ఉన్న డబ్బు (₹)", review: "ఆ తేదీకి లెక్క చూడండి",
    invalid: "సరైన మొత్తం ఇవ్వండి. తెలియకపోతే ఖాళీగా ఉంచండి.", invalidDay: "సరైన తర్వాతి తేదీని ఎంచుకోండి.",
    required: "అదే విడతకు అంచనా ఖర్చు", counted: "ఉందని మీరు చెప్పిన డబ్బు", gap: "ఆ తేదీకి ఇంకా కావాల్సిన డబ్బు",
    short: "ఆ తేదీకి డబ్బు సరిపోతుందనుకునే ముందు ఆగండి లేదా ప్రణాళిక మార్చండి.",
    covered: "షరతులు మారకపోతే ఆ తేదీకి మాత్రమే ఈ డబ్బు అంచనా ఖర్చుకు సరిపోతుంది. ఇది ఖర్చు చేయడానికి అనుమతి కాదు.",
    checks: { confirmSameCycle: "ఈ లెక్కకు అదే షరతులు వాడాలో చెప్పండి.", chooseLaterDay: "మీరు ప్లాన్ చేస్తున్న తర్వాతి తేదీని ఎంచుకోండి.",
      confirmSpendable: "మీ దగ్గర ఇప్పుడు ఉండి ఆ తేదీకి పక్కన పెట్టగల డబ్బును నిర్ధారించండి.",
      enterSpendable: "మొత్తం ఇవ్వండి. ఏమీ లేదని మీకు తెలిస్తే మాత్రమే 0 ఇవ్వండి." },
  },
  hi: {
    open: "अगले चक्र के लिए पैसे जाँचें", close: "तारीख का हिसाब बंद करें",
    intro: "उसी सामान या सेवा, मात्रा और बिक्री की शर्तों पर अगले चक्र का हिसाब देखने के लिए पहले चक्र का जाँचा हुआ अनुमान लें। बाद का खर्च बदल सकता है। इससे अभ्यास की रसीद नहीं बदलती और खर्च की मंज़ूरी नहीं मिलती।",
    sameCycle: "अगले एक चक्र के लिए उन्हीं शर्तों पर यह खर्च मानें।",
    day: "किस तारीख को ये पैसे चाहिए होंगे?", after: "अनुमान जाँचने की तारीख के बाद का दिन चुनें:",
    attest: "ये पैसे अभी मेरे पास हैं और उस तारीख के लिए अलग रख सकता या सकती हूँ। बकाया, उम्मीद की बिक्री, दूसरे काम के लिए रखे पैसे या अभ्यास की रसीद का भुगतान न जोड़ें।",
    funds: "उस तारीख के लिए अभी मौजूद पैसे (₹)", review: "इस तारीख का हिसाब देखें",
    invalid: "सही रकम डालें। नहीं पता तो खाली छोड़ें।", invalidDay: "बाद की सही तारीख चुनें।",
    required: "उसी चक्र का अनुमानित खर्च", counted: "आपके बताए उपलब्ध पैसे", gap: "उस दिन के लिए अभी और चाहिए",
    short: "उस दिन के पैसे पूरे मानने से पहले रुकें या योजना बदलें।",
    covered: "शर्तें वही रहीं तो केवल उस दिन के लिए इस अनुमान का खर्च पूरा है। यह खर्च की मंज़ूरी नहीं है।",
    checks: { confirmSameCycle: "बताएँ कि इस हिसाब में वही शर्तें लेनी हैं।", chooseLaterDay: "जिस अगले दिन की योजना है उसे चुनें।",
      confirmSpendable: "पक्का करें कि ये पैसे अभी आपके पास हैं और उस दिन के लिए अलग रख सकते हैं।",
      enterSpendable: "रकम डालें। 0 तभी डालें जब पक्का हो कि पैसे नहीं हैं।" },
  },
};

export function DatedCycleCashTiming({ panel, locale, cost, onAction }: {
  panel: ReceiptTiming; locale: CanvasLocale; cost: FirstCycleScenarioCost; onAction: (action: TimingAction) => void;
}) {
  const c = datedCycleCashCopy[locale], { draft, result, issue } = panel;
  const edit = (change: TimingEdit) => onAction({ type: "editTiming", edit: change });
  const funds = draft.otherFunds;
  const invalidDay = issue === "nextSpendDay" || result?.state === "invalid" && result.field === "nextSpendDay";
  const invalidFunds = issue === "other" || result?.state === "invalid" && result.field === "otherFunds";
  const metric = (field: string, label: string, paise: number) =>
    <p data-testid={datedId(field)}><strong>{label}:</strong> {formatPaise(paise, locale)}</p>;
  return <section id={datedId("section")} data-testid={datedId("section")} aria-label={c.open}
    className="space-y-3 rounded-xl border border-borderSubtle p-3">
    <p className="text-sm">{c.intro}</p>
    {metric("required", c.required, cost.upfrontPaise)}
    <form noValidate className="space-y-3" onSubmit={event => { event.preventDefault(); onAction({ type: "reviewTiming" }); }}>
      <label className="flex min-h-[48px] items-start gap-2 py-2">
        <input type="checkbox" className="mt-1 size-5" data-testid={datedId("same-cycle")}
          checked={draft.sameBatchUpfrontConfirmed} onChange={event => edit({ field: "sameBatch", value: event.currentTarget.checked })} />
        <span>{c.sameCycle}</span>
      </label>
      {draft.sameBatchUpfrontConfirmed && <>
        <div className="space-y-1">
          <label htmlFor={datedId("day")} className="block font-semibold">{c.day}</label>
          {cost.asOf && <p id={datedId("review-day")}>{c.after} {cost.asOf}</p>}
          <input id={datedId("day")} data-testid={datedId("day")} className={input} type="date" autoComplete="off"
            aria-describedby={cost.asOf ? datedId("review-day") : undefined} aria-invalid={invalidDay || undefined}
            value={draft.nextSpendDay} onChange={event => edit({ field: "nextSpendDay", value: event.currentTarget.value })} />
        </div>
        {draft.nextSpendDay && <>
          <label className="flex min-h-[48px] items-start gap-2 py-2">
            <input type="checkbox" className="mt-1 size-5" data-testid={datedId("confirm-funds")}
              checked={funds.state === "confirmed"}
              onChange={event => edit({ field: "confirmOther", value: event.currentTarget.checked, locale })} />
            <span>{c.attest}</span>
          </label>
          {funds.state === "confirmed" && <div className="space-y-1">
            <label htmlFor={datedId("funds")} className="block font-semibold">{c.funds}</label>
            <input id={datedId("funds")} data-testid={datedId("funds")} className={input} type="text" inputMode="decimal" maxLength={10}
              autoComplete="off" spellCheck={false} value={funds.amount.text} aria-invalid={invalidFunds || undefined}
              onChange={event => edit({ field: "other", value: { text: event.currentTarget.value, locale } })} />
          </div>}
        </>}
      </>}
      <button type="submit" className={button + " bg-primarySoft"} data-testid={datedId("review")}>{c.review}</button>
    </form>
    {issue && <p role="alert">{invalidDay ? c.invalidDay : c.invalid}</p>}
    {result && <div aria-live="polite" className="space-y-1" data-testid={datedId("result")} data-state={result.state}>
      {result.state === "invalid" && <p>{invalidDay ? c.invalidDay : c.invalid}</p>}
      {result.state === "cycleNeedsCheck" && <p>{c.checks[result.next]}</p>}
      {result.state === "cycleReviewed" && <>
        {metric("counted", c.counted, result.confirmedSpendablePaise)}
        {metric("gap", c.gap, result.shortfallPaise)}
        <p>{result.shortfallPaise > 0 ? c.short : c.covered}</p>
      </>}
    </div>}
  </section>;
}
