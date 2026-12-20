import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  checkFulfilmentReadiness, handoverModes, readinessAmounts,
  type HandoverMode, type ReadinessAmount, type ReadinessReview,
} from "./model";

export type ReadinessLocale = "en" | "hi" | "te";
const en = {
  entry: "Check time for a practice order",
  title: "Will this practice handover fit?",
  overview: "Use made-up numbers for one order or service. Count only time left after your other commitments. This does not accept an order or confirm a handover.",
  handover: "Practice handover",
  choices: { pickup: "Pickup", delivery: "Delivery", visit: "Service visit" },
  fields: {
    quantity: "Units or visits",
    minutesPerUnit: "Work minutes per unit or visit",
    handoverMinutes: "Extra minutes in all for packing, handover or travel",
    freeMinutes: "Free minutes by the planned finish",
  },
  blank: "Not sure yet",
  hint: "Use whole numbers. Leave an unknown amount blank. Use 0 only if there is no extra time needed or no free time left.",
  review: "Check the time",
  close: "Close and clear",
  missing: "Choose or enter this for the practice check.",
  invalid: "Check this entry. Use 1 to 500 units, and up to 1,440 whole minutes for each time entry.",
  fits: "The time fits this practice plan.",
  short: "This practice plan needs more time.",
  total: "Total minutes needed",
  gap: "Extra minutes needed",
  next: "Try a smaller quantity or allow more time in the practice plan.",
  note: "Still check the real handover separately. Nothing was saved or scheduled.",
};
export const readinessCopy: Record<ReadinessLocale, typeof en> = {
  en,
  te: {
    entry: "ఊహా ఆర్డర్‌కు సమయం చూడండి",
    title: "ఊహించిన పని సమయానికి అప్పగించగలరా?",
    overview: "ఒక ఊహా ఆర్డర్ లేదా సేవ కోసం ఉదాహరణ అంకెలు వాడండి. ముందే ఒప్పుకున్న పనులు పోగా మిగిలిన సమయమే లెక్కలో పెట్టండి. ఇది ఆర్డర్‌ను తీసుకోవడం లేదా అప్పగించే సమయాన్ని ఖరారు చేయడం కాదు.",
    handover: "ఎలా అప్పగిస్తారని ఊహించాలి?",
    choices: { pickup: "వాళ్లే వచ్చి తీసుకోవడం", delivery: "డెలివరీ", visit: "సేవ కోసం వెళ్లడం" },
    fields: {
      quantity: "వస్తువులు లేదా వెళ్లాల్సిన సార్లు",
      minutesPerUnit: "ఒక్క వస్తువు లేదా ఒక్కసారి పనికి పట్టే నిమిషాలు",
      handoverMinutes: "ప్యాకింగ్, అప్పగించడం లేదా ప్రయాణానికి అదనంగా పట్టే మొత్తం నిమిషాలు",
      freeMinutes: "అనుకున్న పని ముగిసేలోపు మిగిలిన నిమిషాలు",
    },
    blank: "ఇంకా తెలియదు",
    hint: "పూర్ణ సంఖ్యల్లో రాయండి. తెలియకపోతే ఖాళీగా ఉంచండి. అదనపు సమయం అవసరం లేకపోతే లేదా ఖాళీ సమయం లేకపోతే మాత్రమే 0 రాయండి.",
    review: "సమయం సరిపోతుందో చూడండి",
    close: "మూసేసి లెక్క తీసేయండి",
    missing: "ఈ ఊహా లెక్క కోసం ఇక్కడ ఎంచుకోండి లేదా రాయండి.",
    invalid: "మళ్లీ చూసుకోండి. పరిమాణం 1 నుంచి 500 వరకు, సమయం ఒక్కో చోట 1,440 నిమిషాల వరకు పూర్ణ సంఖ్యల్లో రాయండి.",
    fits: "ఈ ఊహా పనికి సమయం సరిపోతుంది.",
    short: "ఈ ఊహా పనికి ఇంకాస్త సమయం కావాలి.",
    total: "మొత్తం కావాల్సిన నిమిషాలు",
    gap: "ఇంకా కావాల్సిన నిమిషాలు",
    next: "ఊహా లెక్కలో పరిమాణం తగ్గించండి లేదా ఎక్కువ సమయం పెట్టి చూడండి.",
    note: "నిజంగా పని అప్పగించే వివరాలు విడిగా చూసుకోండి. ఏదీ సేవ్ లేదా బుక్ కాలేదు.",
  },
  hi: {
    entry: "अभ्यास के ऑर्डर का समय देखें",
    title: "क्या इस अभ्यास के लिए समय काफ़ी है?",
    overview: "एक काल्पनिक ऑर्डर या सेवा के लिए उदाहरण की संख्याएँ लिखें। पहले से तय काम के बाद बचा समय ही गिनें। इससे कोई ऑर्डर या सामान देने का समय तय नहीं होता।",
    handover: "अभ्यास में सामान या सेवा कैसे देंगे?",
    choices: { pickup: "आकर ले जाना", delivery: "डिलीवरी", visit: "सेवा देने जाना" },
    fields: {
      quantity: "सामान की गिनती या सेवा के लिए कितनी बार जाना है",
      minutesPerUnit: "एक सामान या एक बार के काम में लगने वाले मिनट",
      handoverMinutes: "पैकिंग, सामान देने या आने-जाने के कुल अतिरिक्त मिनट",
      freeMinutes: "काम पूरा करने के सोचे हुए समय तक बचे मिनट",
    },
    blank: "अभी पता नहीं",
    hint: "पूरी संख्याएँ लिखें। पता न हो तो खाली छोड़ें। अतिरिक्त समय न लगे या कोई समय न बचा हो तभी 0 लिखें।",
    review: "समय जाँचें",
    close: "बंद करें और हिसाब हटाएँ",
    missing: "अभ्यास की जाँच के लिए यहाँ चुनें या लिखें।",
    invalid: "फिर देखें। संख्या 1 से 500 तक और हर समय की जगह 1,440 तक पूरे मिनट लिखें।",
    fits: "इस अभ्यास के लिए समय काफ़ी है।",
    short: "इस अभ्यास के लिए और समय चाहिए।",
    total: "कुल ज़रूरी मिनट",
    gap: "और कितने मिनट चाहिए",
    next: "अभ्यास में कम सामान या ज़्यादा समय रखकर देखें।",
    note: "असल में सामान देने या सेवा का समय अलग से जाँचें। कुछ भी सेव या बुक नहीं हुआ।",
  },
};

const id = (part: string) => "fulfilment-readiness-" + part;
const control = "min-h-[48px] min-w-[48px] max-w-full rounded-xl border border-borderStrong px-3 py-2 text-base";
const fieldControl = control + " w-full";
const button = control + " whitespace-normal break-words text-start font-semibold";
type Entry = { text: string; invalid: boolean };

export default function FulfilmentReadiness({ locale, masked = false }: { locale: ReadinessLocale; masked?: boolean }) {
  if (masked) return null;
  return <PrivateExercise key={locale} locale={locale} />;
}

function PrivateExercise({ locale }: { locale: ReadinessLocale }) {
  const [open, setOpen] = useState(false);
  const uid = useId();
  const entry = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const discard = () => setOpen(false);
    const onVisibility = () => { if (document.visibilityState !== "visible") discard(); };
    const onRestore = (event: PageTransitionEvent) => { if (event.persisted) discard(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", discard);
    window.addEventListener("pageshow", onRestore);
    window.addEventListener("popstate", discard);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", discard);
      window.removeEventListener("pageshow", onRestore);
      window.removeEventListener("popstate", discard);
    };
  }, []);
  const c = readinessCopy[locale];
  return <section lang={locale} className="space-y-2" data-testid={id("preview")}>
    <button type="button" ref={entry} data-testid={id("open")} aria-expanded={open} aria-controls={open ? uid : undefined}
      className={button} onClick={() => setOpen(value => document.visibilityState === "visible" && !value)}>{c.entry}</button>
    {open && <Exercise locale={locale} uid={uid} close={() => {
      setOpen(false);
      entry.current?.focus();
    }} />}
  </section>;
}

function Exercise({ locale, uid, close }: { locale: ReadinessLocale; uid: string; close: () => void }) {
  const c = readinessCopy[locale];
  const heading = useRef<HTMLHeadingElement>(null);
  const summary = useRef<HTMLHeadingElement>(null);
  const [handover, setHandover] = useState<HandoverMode | "">("");
  const [draft, setDraft] = useState<Partial<Record<ReadinessAmount, Entry>>>({});
  const [review, setReview] = useState<ReadinessReview | null>(null);
  const inputs = useRef<Partial<Record<ReadinessAmount | "handover", HTMLElement>>>({});
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (review?.status === "missing" || review?.status === "invalid") inputs.current[review.field]?.focus();
    else if (review) summary.current?.focus();
  }, [review]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const rejected = readinessAmounts.find(field => draft[field]?.invalid);
    if (rejected) {
      setReview({ status: "invalid", field: rejected });
      return;
    }
    const value = (field: ReadinessAmount) => ({ text: draft[field]?.text ?? "", locale });
    setReview(checkFulfilmentReadiness({
      handover,
      quantity: value("quantity"),
      minutesPerUnit: value("minutesPerUnit"),
      handoverMinutes: value("handoverMinutes"),
      freeMinutes: value("freeMinutes"),
    }));
  }
  const handoverIssue = review?.status === "missing" && review.field === "handover";
  return <section id={uid} aria-labelledby={uid + "-title"} className="min-w-0 space-y-3 rounded-xl border p-3" data-testid={id("panel")}>
    <h3 id={uid + "-title"} ref={heading} tabIndex={-1}>{c.title}</h3>
    <p>{c.overview}</p>
    <form className="space-y-3" autoComplete="off" noValidate onSubmit={submit}>
      <label className="block space-y-1">
        <span className="block">{c.handover}</span>
        <select ref={el => { if (el) inputs.current.handover = el; }} className={fieldControl}
          data-testid={id("handover")} value={handover} aria-invalid={handoverIssue || undefined}
          aria-describedby={handoverIssue ? uid + "-handover-issue" : undefined}
          onChange={event => {
            const next = handoverModes.find(mode => mode === event.currentTarget.value) ?? "";
            if (next === handover) return;
            setHandover(next);
            // The extra time described the prior handover, even if it was explicitly zero.
            setDraft(previous => {
              if (!Object.hasOwn(previous, "handoverMinutes")) return previous;
              const remaining = { ...previous };
              delete remaining.handoverMinutes;
              return remaining;
            });
            setReview(previous => previous &&
              (previous.status === "missing" || previous.status === "invalid") &&
              previous.field !== "handover" && previous.field !== "handoverMinutes" ? previous : null);
          }}>
          <option value="">{c.blank}</option>
          {handoverModes.map(mode => <option key={mode} value={mode}>{c.choices[mode]}</option>)}
        </select>
      </label>
      {handoverIssue && <p id={uid + "-handover-issue"} role="alert">{c.missing}</p>}
      <p id={uid + "-hint"}>{c.hint}</p>
      {readinessAmounts.map(field => {
        const fieldId = uid + "-" + field;
        const issue = review && (review.status === "missing" || review.status === "invalid") && review.field === field ? review.status : null;
        const message = draft[field]?.invalid || issue === "invalid" ? c.invalid : issue === "missing" ? c.missing : null;
        return <div key={field} className="min-w-0 space-y-1">
          <label htmlFor={fieldId} className="block">{c.fields[field]}</label>
          <input id={fieldId} ref={el => { if (el) inputs.current[field] = el; }} data-testid={id(field)} className={fieldControl}
            type="text" inputMode="numeric" autoComplete="off" spellCheck={false} value={draft[field]?.text ?? ""}
            aria-describedby={uid + "-hint" + (message ? " " + fieldId + "-issue" : "")} aria-invalid={Boolean(message) || undefined}
            onChange={event => {
              const text = event.currentTarget.value;
              const invalid = text.length > 4 || !/^[\p{Nd}]*$/u.test(text);
              setDraft(previous => ({ ...previous, [field]: { text: invalid ? "" : text, invalid } }));
              setReview(null);
            }} />
          {message && <p id={fieldId + "-issue"} role="alert">{message}</p>}
        </div>;
      })}
      <button type="submit" className={button} data-testid={id("review")}>{c.review}</button>
    </form>
    {review && (review.status === "fits" || review.status === "short") && (
      <div className="space-y-2" data-testid={id("result")} data-status={review.status}>
        <h4 ref={summary} tabIndex={-1}>{c[review.status]}</h4>
        <dl>
          <dt>{c.total}</dt><dd data-testid={id("total")}>{review.requiredMinutes}</dd>
          {review.status === "short" && <><dt>{c.gap}</dt><dd data-testid={id("gap")}>{review.shortfallMinutes}</dd></>}
        </dl>
        {review.status === "short" && <p>{c.next}</p>}
        <p>{c.note}</p>
      </div>
    )}
    <button type="button" className={button} data-testid={id("close")} onClick={close}>{c.close}</button>
  </section>;
}
