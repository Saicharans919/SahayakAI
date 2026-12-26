import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { handoverModes, type HandoverMode } from "../fulfilment_readiness/model";
import {
  advanceFirstHandover, closedHandoverFrame, firstHandoverScope, overheadModes,
  type FirstHandoverBasis, type FirstHandoverCommand, type FirstHandoverFrame, type OverheadMode,
} from "./model";

type Locale = "en" | "te" | "hi";
type HandoverControl = Readonly<{ frame: FirstHandoverFrame; send: (command: FirstHandoverCommand) => void }>;
export const firstHandoverHoldCopy = {
  en: { pending: "Check the time for this handover before continuing. You can edit or choose paper practice.",
    short: "This handover needs more time. Revise the plan, check again, or choose paper practice." },
  te: { pending: "ముందుకు వెళ్లే ముందు అందజేయడానికి సమయం చూసుకోండి. ప్రణాళిక మార్చవచ్చు లేదా కాగితంపై సాధన చేయవచ్చు.",
    short: "అందజేయడానికి ఇంకా సమయం కావాలి. ప్రణాళిక మార్చండి, మళ్లీ లెక్క చూడండి లేదా కాగితంపై సాధన చేయండి." },
  hi: { pending: "आगे बढ़ने से पहले सामान या सेवा देने का समय जाँचें। योजना बदल सकते हैं या कागज़ पर अभ्यास कर सकते हैं।",
    short: "सामान या सेवा देने के लिए और समय चाहिए। योजना बदलें, फिर जाँचें या कागज़ पर अभ्यास करें।" },
} as const;
const id = (part: string) => "first-handover-" + part;
const button = "min-h-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-start font-semibold break-words";
const input = "min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2";
type Words = Readonly<{
  open: string; close: string; intro: string; reviewed: string; mode: string;
  modes: Readonly<Record<HandoverMode, string>>; overhead: string; overheads: Readonly<Record<OverheadMode, string>>;
  extra: string; free: string; confirm: string; review: string; missing: string; invalid: string;
  costSeparate: string; required: string; added: string; short: string; fits: string; next: string;
}>;
const copy: Readonly<Record<Locale, Words>> = {
  en: {
    open: "Check time for the first handover", close: "Close and clear", intro: "Use this reviewed quantity. Check one day after other commitments. This does not confirm service, accept an order or book a time.",
    reviewed: "Reviewed work: units × minutes per unit", mode: "How would the first handover happen?",
    modes: { pickup: "Buyer pickup", delivery: "Delivery", visit: "Service visit" },
    overhead: "How are packing, travel and handover minutes counted?",
    overheads: { separate: "They need extra time", included: "Already included in the reviewed minutes", none: "No extra time needed" },
    extra: "Additional whole minutes for this handover", free: "Whole minutes you actually have left that day",
    confirm: "That is the time I have left for this work and handover on the same day.",
    review: "Check the time", missing: "This part is unknown. Check it before choosing this plan.",
    invalid: "Check the minutes. Use whole numbers up to 1,440; for no extra time choose that option explicitly.",
    costSeparate: "This checks time only, not cost, spending, delivery coverage or an actual handover.",
    required: "Total minutes needed", added: "Additional handover minutes counted", short: "Minutes short",
    fits: "The time fits these assumptions.", next: "Try a smaller quantity, allow more time or review a different handover.",
  },
  te: {
    open: "మొదటిసారి అందజేయడానికి సమయం చూడండి", close: "మూసి వివరాలు తొలగించండి",
    intro: "ఇప్పటికే చూసిన పరిమాణాన్ని వాడండి. ఇతర పనులు పోగా ఒక రోజులో సమయం చూడండి. దీంతో సేవ నిర్ధారణ కాదు, ఆర్డర్ లేదా సమయం ఖరారు కాదు.",
    reviewed: "చూసిన పని: యూనిట్లు × ఒక్క యూనిట్‌కు నిమిషాలు", mode: "మొదటిసారి ఎలా అందజేస్తారు?",
    modes: { pickup: "కొనేవారు తీసుకెళ్తారు", delivery: "డెలివరీ", visit: "సేవ కోసం వెళ్లడం" },
    overhead: "ప్యాకింగ్, ప్రయాణం, అందజేత సమయాన్ని ఎలా లెక్కపెట్టాలి?",
    overheads: { separate: "అదనపు సమయం కావాలి", included: "ఇప్పటికే చూసిన నిమిషాల్లో ఉంది", none: "అదనపు సమయం వద్దు" },
    extra: "అందజేయడానికి అదనపు నిమిషాలు", free: "ఆ రోజు నిజంగా మిగిలిన నిమిషాలు",
    confirm: "ఆ రోజే ఈ పని చేసి అందజేయడానికి నాకు మిగిలిన సమయం ఇదే.",
    review: "సమయం చూడండి", missing: "ఈ వివరాలు ఇంకా తెలియవు. ప్రణాళిక ఎంచుకునే ముందు చూసుకోండి.",
    invalid: "నిమిషాలు సరిచూడండి. 1,440 వరకు పూర్తి సంఖ్యలు ఇవ్వండి. అదనపు సమయం లేకపోతే ఆ ఎంపికను నొక్కండి.",
    costSeparate: "ఇది సమయం గురించి మాత్రమే. ఖర్చు, డెలివరీ అందుబాటు లేదా నిజమైన అందజేతను నిర్ధారించదు.",
    required: "మొత్తం కావాల్సిన నిమిషాలు", added: "లెక్కలో చేరిన అదనపు నిమిషాలు", short: "ఇంకా కావాల్సిన నిమిషాలు",
    fits: "ఈ వివరాల ప్రకారం సమయం సరిపోతుంది.", next: "పరిమాణం తగ్గించండి, ఎక్కువ సమయం పెట్టుకోండి లేదా అందజేసే విధానం మార్చి చూడండి.",
  },
  hi: {
    open: "पहली बार सामान देने का समय जाँचें", close: "बंद करें और विवरण हटाएँ",
    intro: "पहले जाँची गई मात्रा लें। बाकी कामों के बाद एक दिन का समय देखें। इससे सेवा, ऑर्डर या समय पक्का नहीं होता।",
    reviewed: "जाँचा गया काम: इकाइयाँ × हर इकाई के मिनट", mode: "पहली बार सामान या सेवा कैसे देंगे?",
    modes: { pickup: "खरीदार खुद ले जाए", delivery: "डिलीवरी", visit: "सेवा के लिए जाना" },
    overhead: "पैकिंग, आने-जाने और सामान देने के मिनट कैसे गिने जाएँ?",
    overheads: { separate: "अलग से समय लगेगा", included: "जाँचे गए मिनटों में पहले से शामिल है", none: "अलग से समय नहीं लगेगा" },
    extra: "सामान या सेवा देने के लिए पूरे अतिरिक्त मिनट", free: "उस दिन सच में बचे हुए पूरे मिनट",
    confirm: "यह समय उसी दिन काम करने और सामान या सेवा देने के लिए मेरे पास बचा है।",
    review: "समय जाँचें", missing: "यह जानकारी अभी नहीं है। योजना चुनने से पहले जाँचें।",
    invalid: "सही मिनट डालें। 1,440 तक पूरी संख्या लिखें। अतिरिक्त समय नहीं है तो वही विकल्प चुनें।",
    costSeparate: "यह सिर्फ़ समय की जाँच है, खर्च, डिलीवरी की सुविधा या असली लेन-देन की नहीं।",
    required: "कुल मिनट चाहिए", added: "जोड़े गए अतिरिक्त मिनट", short: "जितने मिनट कम हैं",
    fits: "इन बातों के आधार पर समय पूरा है।", next: "मात्रा कम करें, ज़्यादा समय रखें या देने का दूसरा तरीका जाँचें।",
  },
};

export function FirstHandoverPlan({ basis, locale, masked = false, control }: {
  basis: FirstHandoverBasis | null; locale: Locale; masked?: boolean; control?: HandoverControl;
}) {
  if (!basis || masked) return null;
  return <PrivateHandover key={locale + ":" + firstHandoverScope(basis)} basis={basis} locale={locale} control={control} />;
}

function PrivateHandover({ basis, locale, control }: { basis: FirstHandoverBasis; locale: Locale; control?: HandoverControl }) {
  const [standalone, setFrame] = useState(closedHandoverFrame);
  const queued = useRef(standalone), mounted = useRef(false);
  const frame = control?.frame ?? standalone;
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const isControlled = control !== undefined;
  useEffect(() => {
    // The surrounding Local Journey already clears its reducer on lifecycle events.
    if (isControlled) return;
    const clear = () => {
      const fresh = closedHandoverFrame();
      queued.current = fresh;
      setFrame(fresh);
    };
    const visibility = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("pagehide", clear);
    window.addEventListener("popstate", clear);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("popstate", clear);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [isControlled]);
  const c = copy[locale], d = frame.draft, checked = frame.result;
  const fieldLabel = { reviewedProduction: c.reviewed, handover: c.mode, overhead: c.overhead, extraMinutes: c.extra,
    sameDayFreeMinutes: c.free, confirmSameDay: c.confirm };
  const act = (command: FirstHandoverCommand) => {
    if (!mounted.current) return;
    if (control) { control.send(command); return; }
    if (queued.current !== frame) return;
    const next = advanceFirstHandover(frame, basis, command);
    if (next === frame) return;
    queued.current = next;
    setFrame(next);
  };
  const numeric = (field: "extraMinutes" | "sameDayFreeMinutes", title: string) => <label className="block space-y-1">
    <span className="font-semibold">{title}</span>
    <input type="text" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={4}
      className={input} value={d[field]?.text ?? ""} data-testid={id(field)}
      aria-invalid={checked?.status === "invalid" && checked.field === field || undefined}
      onChange={event => act({ type: "number", field, value: { text: event.currentTarget.value, locale } })} />
  </label>;
  const number = (n: number) => new Intl.NumberFormat(locale).format(n);
  return <section className="space-y-3" data-testid={id("root")}>
    <button type="button" className={button} aria-expanded={frame.open} data-testid={id("toggle")}
      onClick={() => act({ type: "toggle" })}>{frame.open ? c.close : c.open}</button>
    {frame.open && <section aria-label={c.open} className="space-y-3 rounded-xl border border-borderSubtle p-3" data-testid={id("panel")}>
      <p>{c.intro}</p>
      {basis.quantity !== null && basis.minutesPerUnit !== null &&
        <p data-testid={id("reviewed")}>{c.reviewed}: {number(basis.quantity)} × {number(basis.minutesPerUnit)}</p>}
      <fieldset className="space-y-2">
        <legend className="font-semibold">{c.mode}</legend>
        <div className="flex flex-wrap gap-2">{handoverModes.map(mode =>
          <button type="button" key={mode} className={button} aria-pressed={d.handover === mode} data-testid={id(mode)}
            onClick={() => act({ type: "method", value: mode })}>{c.modes[mode]}</button>)}</div>
      </fieldset>
      {d.handover && <fieldset className="space-y-2">
        <legend className="font-semibold">{c.overhead}</legend>
        <div className="flex flex-wrap gap-2">{overheadModes.map(mode =>
          <button type="button" key={mode} className={button} aria-pressed={d.overhead === mode} data-testid={id(mode)}
            onClick={() => act({ type: "overhead", value: mode })}>{c.overheads[mode]}</button>)}</div>
      </fieldset>}
      {d.overhead === "separate" && numeric("extraMinutes", c.extra)}
      {numeric("sameDayFreeMinutes", c.free)}
      <label className="flex min-h-[48px] items-start gap-2 py-2">
        <input type="checkbox" className="mt-1 size-5" checked={d.confirmsSameDay} data-testid={id("confirm")}
          onChange={event => act({ type: "confirmDay", value: event.currentTarget.checked })} />
        <span>{c.confirm}</span>
      </label>
      <button type="button" className={button + " bg-primarySoft"} data-testid={id("review")}
        onClick={() => act({ type: "review" })}>{c.review}</button>
      {checked && <div role="status" className="space-y-1" data-testid={id("result")} data-state={checked.status}>
        {"field" in checked ?
          <p data-field={checked.field}><strong>{fieldLabel[checked.field]}</strong>{" "}{checked.status === "missing" ? c.missing : c.invalid}</p>
          : <>
            <p data-testid={id("total")}>{c.required}: {number(checked.requiredMinutes)}</p>
            <p data-testid={id("added")}>{c.added}: {number(checked.addedMinutes)}</p>
            {checked.status === "short" ? <>
              <p data-testid={id("gap")}>{c.short}: {number(checked.shortfallMinutes)}</p>
              <p>{c.next}</p>
            </> : <p>{c.fits}</p>}
            <p>{c.costSeparate}</p>
          </>}
      </div>}
    </section>}
  </section>;
}
