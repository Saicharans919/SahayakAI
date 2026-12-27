import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Language } from "../../i18n";
import { exactNumber, formatPaise } from "../../i18n/localNumbers";

import beta from "../../i18n/beta-bill-manual.json";
const copy = {
  ...beta,
  en: {
    open: "Check a paper bill without uploading",
    title: "Private check of a paper bill",
    attest: "I made this whole payment once today, for my business. I have not recorded it yet.",
    transfer: "Review this payment as an expense",
    explain: "Only the paid amount goes to the expense editor. Its draft may be backed up on this device. Nothing is recorded until you separately confirm there.",
    dayChanged: "The day changed. Check the bill and the payment date again.",
    intro: "Type only the three amounts. Do not enter names, addresses or identifiers. This paper check does not upload or save the bill.",
    total: "Total printed on this bill (₹)",
    paid: "Already paid for this same bill (₹)",
    printedDue: "Amount printed as due (₹)",
    terms: "Do these amounts belong to the same bill, with no credits, refunds or extra charges?",
    choose: "Choose one",
    confirmed: "Yes: same bill and no adjustments",
    unsure: "Not sure, different bill, or adjustments apply",
    review: "Compare the three amounts",
    close: "Close and clear this check",
    missing: "Enter all three amounts. Enter zero only if that amount is really zero.",
    termsMissing: "Check that these are for the same bill and no credits, refunds or extra charges apply before comparing.",
    invalid: "Enter amounts in rupees, with no sign or currency symbol and at most two decimal digits.",
    overpaid: "The amount already paid is greater than the printed total. Check the paper bill and any adjustments first.",
    expected: "The total minus what you entered as paid",
    stated: "The due amount you read on the bill",
    above: "The printed due is higher by",
    below: "The printed due is lower by",
    equal: "Your figures match this calculation.",
    check: "Check that difference on the paper bill before drawing a conclusion.",
    privateOnly: "This is arithmetic on the numbers you entered, not proof of a debt or payment and not a recommendation to pay.",
  },
  te: {
    open: "అప్‌లోడ్ చేయకుండా కాగితం బిల్లును చూడండి",
    title: "కాగితం బిల్లు లెక్క మీ కోసం",
    attest: "ఈ మొత్తం నా వ్యాపారం కోసం ఈరోజు ఒకేసారి చెల్లించాను. ఖర్చుగా ఇంకా నమోదు చేయలేదు.",
    transfer: "ఈ చెల్లింపును ఖర్చుగా చూసుకుంటాను",
    explain: "మీరు చెల్లించిన మొత్తం మాత్రమే ఖర్చు పేజీకి వెళ్తుంది. ముసాయిదా ఈ ఫోన్లో దాచవచ్చు. అక్కడ మీరు ఖరారు చేసే వరకు ఖర్చు నమోదు కాదు.",
    dayChanged: "రోజు మారింది. బిల్లు, చెల్లించిన తేదీ మళ్లీ చూడండి.",
    intro: "మూడు మొత్తాలు మాత్రమే రాయండి. పేర్లు, చిరునామాలు లేదా గుర్తింపు సంఖ్యలు రాయవద్దు. ఈ లెక్క కోసం బిల్లు అప్‌లోడ్ కాదు, సేవ్ కాదు.",
    total: "బిల్లులో ముద్రించిన మొత్తం (₹)",
    paid: "ఇదే బిల్లుకు ఇప్పటికే చెల్లించిన మొత్తం (₹)",
    printedDue: "చెల్లించాల్సినదిగా బిల్లులో ముద్రించిన మొత్తం (₹)",
    terms: "ఈ మొత్తాలన్నీ ఒకే బిల్లులోవేనా? జమలు, తిరిగి ఇచ్చిన డబ్బు లేదా అదనపు ఛార్జీలు లేవా?",
    choose: "ఒకటి ఎంచుకోండి",
    confirmed: "అవును: ఒకే బిల్లు, వేరే సర్దుబాట్లు లేవు",
    unsure: "తెలియదు, వేరే బిల్లు లేదా సర్దుబాట్లు ఉన్నాయి",
    review: "మూడు మొత్తాలను పోల్చండి",
    close: "మూసి ఈ లెక్కను తీసేయండి",
    missing: "మూడు మొత్తాలూ ఇవ్వండి. నిజంగా ఏమీ లేకపోతేనే సున్నా ఇవ్వండి.",
    termsMissing: "పోల్చే ముందు ఇవి ఒకే బిల్లుకు చెందినవా, జమలు, తిరిగి ఇచ్చిన డబ్బు లేదా అదనపు ఛార్జీలు లేవా చూడండి.",
    invalid: "రూపాయల మొత్తాన్ని గుర్తు లేకుండా ఇవ్వండి. దశాంశం తర్వాత రెండు అంకెల వరకు ఇవ్వవచ్చు.",
    overpaid: "ఇప్పటికే చెల్లించిన మొత్తం బిల్లులోని మొత్తం కంటే ఎక్కువ. ముందుగా కాగితం బిల్లు, సర్దుబాట్లు చూడండి.",
    expected: "మీరు చెల్లించానని ఇచ్చిన మొత్తాన్ని మొత్తం నుంచి తీసేస్తే",
    stated: "బిల్లులో చెల్లించాల్సినదిగా మీరు చదివిన మొత్తం",
    above: "బిల్లులో చెల్లించాల్సిన మొత్తం ఇంత ఎక్కువగా ఉంది",
    below: "బిల్లులో చెల్లించాల్సిన మొత్తం ఇంత తక్కువగా ఉంది",
    equal: "మీరు ఇచ్చిన మొత్తాలు ఈ లెక్కతో సరిపోతున్నాయి.",
    check: "ఒక నిర్ణయానికి వచ్చే ముందు కాగితం బిల్లులో ఈ తేడా చూడండి.",
    privateOnly: "ఇది మీరు ఇచ్చిన అంకెల లెక్క మాత్రమే. బాకీకి, చెల్లింపుకు రుజువు కాదు. చెల్లించమని చెప్పడం కాదు.",
  },
  hi: {
    open: "अपलोड किए बिना कागज़ का बिल जाँचें",
    title: "कागज़ के बिल की निजी जाँच",
    attest: "मैंने यह पूरी रकम आज अपने काम के लिए एक ही बार चुकाई है। मैंने यह खर्च अभी दर्ज नहीं किया है।",
    transfer: "इस भुगतान को खर्च के रूप में देखें",
    explain: "सिर्फ चुकाई गई रकम खर्च वाले पन्ने पर जाएगी। उसका मसौदा इस डिवाइस पर सहेजा जा सकता है। वहाँ अलग से पुष्टि करने तक खर्च दर्ज नहीं होगा।",
    dayChanged: "दिन बदल गया है। बिल और भुगतान की तारीख फिर जाँचें।",
    intro: "सिर्फ तीन रकम भरें। नाम, पता या पहचान नंबर न लिखें। इस जाँच में बिल अपलोड या सेव नहीं होता।",
    total: "इस बिल पर छपी कुल रकम (₹)",
    paid: "इसी बिल के लिए पहले से चुकाई रकम (₹)",
    printedDue: "बिल पर बाकी के तौर पर छपी रकम (₹)",
    terms: "क्या तीनों रकम इसी बिल की हैं, बिना किसी जमा, वापसी या अतिरिक्त शुल्क के?",
    choose: "एक चुनें",
    confirmed: "हाँ: एक ही बिल है और कोई बदलाव नहीं",
    unsure: "पता नहीं, अलग बिल है या रकम में बदलाव है",
    review: "तीनों रकम की तुलना करें",
    close: "जाँच बंद करें और रकम हटाएँ",
    missing: "तीनों रकम भरें। शून्य तभी भरें जब रकम सच में शून्य हो।",
    termsMissing: "तुलना से पहले जाँचें कि ये रकम एक ही बिल की हैं और कोई जमा, वापसी या अतिरिक्त शुल्क नहीं है।",
    invalid: "रकम रुपये में भरें, चिह्न के बिना। दशमलव के बाद अधिकतम दो अंक भरें।",
    overpaid: "पहले से चुकाई रकम छपी कुल रकम से ज़्यादा है। पहले कागज़ के बिल और रकम में किसी बदलाव को जाँचें।",
    expected: "कुल रकम में से आपके बताए भुगतान को घटाने पर",
    stated: "बिल पर बाकी के रूप में आपने जो रकम पढ़ी",
    above: "छपी बाकी रकम इतनी ज़्यादा है",
    below: "छपी बाकी रकम इतनी कम है",
    equal: "आपकी भरी रकम इस गणना से मेल खाती हैं।",
    check: "नतीजा निकालने से पहले कागज़ के बिल पर यह अंतर जाँचें।",
    privateOnly: "यह आपकी भरी रकम की गणना है। यह बकाया या भुगतान का सबूत नहीं है, न ही भुगतान करने की सलाह है।",
  },
} as const;

function locale(language: Language) {
  return language;
}
export function billManualOpen(language: Language) {
  return copy[locale(language)].open;
}

type Terms = "" | "confirmed" | "unsure";
const fields = ["total", "paid", "printedDue"] as const;
type Field = typeof fields[number];
type BillAmounts = Record<Field, string>;
type Check = { issue: "missing" | "termsMissing" | "invalid" | "overpaid" } |
  { paid: number; expected: number; printed: number; difference: number };

function comparePaperBill(raw: BillAmounts, terms: Terms, language: Language): Check {
  if (terms !== "confirmed") return { issue: "termsMissing" };
  const sums = fields.map(field => exactNumber({ text: raw[field], locale: language }, "rupees"));
  if (sums.some(sum => sum.status === "missing")) return { issue: "missing" };
  const [total, paid, printed] = sums.map(sum => sum.value);
  if (total === null || paid === null || printed === null) return { issue: "invalid" };
  if (paid > total) return { issue: "overpaid" };
  const expected = total - paid;
  return { paid, expected, printed, difference: printed - expected };
}

type Draft = BillAmounts & { terms: Terms; check: Check | null; handedOff: boolean };
export function BillManualCheck({ language, isCurrent, onDismiss, onPrepare }: {
  language: Language; isCurrent: () => boolean; onDismiss: () => void; onPrepare?: (paidPaise: number) => void;
}) {
  const lang = locale(language);
  const c = copy[lang];
  const heading = useId();
  const [draft, setDraft] = useState<Draft>({ total: "", paid: "", printedDue: "", terms: "", check: null, handedOff: false });
  const issued = useRef<Draft | null>(null);
  useLayoutEffect(() => {
    issued.current = draft;
    return () => { issued.current = null; };
  }, [draft]);
  const isLive = () => isCurrent() && issued.current === draft;
  function change(parts: Partial<Draft>) {
    if (!isLive()) return;
    const next = { ...draft, check: null, handedOff: false, ...parts };
    issued.current = next;
    setDraft(next);
  }
  const field = (key: Field) => (
    <label key={key} className="block space-y-1 text-sm font-semibold">{c[key]}
      <input data-testid={"bill-manual-" + key} type="text" inputMode="decimal" autoComplete="off"
        maxLength={32} value={draft[key]} onChange={event => change({ [key]: event.currentTarget.value, terms: "" })}
        className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base text-ink" />
    </label>
  );

  return <section lang={lang} data-testid="bill-manual-card" aria-labelledby={heading}
    className="space-y-3 rounded-2xl border border-borderStrong bg-surfaceRaised p-4">
    <h2 id={heading} className="text-base font-bold">{c.title}</h2>
    <p className="text-sm text-inkMuted">{c.intro}</p>
    <div className="grid gap-2 sm:grid-cols-3">{fields.map(field)}</div>
    <label className="block space-y-1 text-sm font-semibold">{c.terms}
      <select data-testid="bill-manual-terms" value={draft.terms}
        className="min-h-[48px] w-full rounded-xl border border-borderStrong px-3 py-2 text-base"
        onChange={event => {
          const terms = event.currentTarget.value;
          if (terms === "" || terms === "confirmed" || terms === "unsure") change({ terms });
        }}>
        <option value="">{c.choose}</option>
        <option value="confirmed">{c.confirmed}</option>
        <option value="unsure">{c.unsure}</option>
      </select>
    </label>
    <div className="flex flex-wrap gap-2">
      <button type="button" data-testid="bill-manual-review" className="min-h-[48px] rounded-xl bg-primary px-4 py-2 font-bold text-primaryInk"
        onClick={() => { if (isLive()) change({ check: comparePaperBill(draft, draft.terms, language), handedOff: draft.handedOff }); }}>{c.review}</button>
      <button type="button" data-testid="bill-manual-dismiss" className="min-h-[48px] rounded-xl border border-borderStrong px-4 py-2 font-bold"
        onClick={() => { if (isLive()) { issued.current = null; onDismiss(); } }}>{c.close}</button>
    </div>
    {draft.check && ("issue" in draft.check
      ? <p role="status" data-testid="bill-manual-clarify" data-reason={draft.check.issue}>{c[draft.check.issue]}</p>
      : <div role="status" data-testid="bill-manual-result"
          data-direction={draft.check.difference > 0 ? "above" : draft.check.difference < 0 ? "below" : "match"}
          className="space-y-1 rounded-xl bg-surfaceSubtle p-3">
          <p>{c.expected}: <strong data-testid="bill-manual-expected">{formatPaise(draft.check.expected, language)}</strong></p>
          <p>{c.stated}: <strong data-testid="bill-manual-printed">{formatPaise(draft.check.printed, language)}</strong></p>
          {draft.check.difference === 0 ? <p>{c.equal}</p> : <>
            <p>{c[draft.check.difference > 0 ? "above" : "below"]}:{" "}
              <strong data-testid="bill-manual-difference">{formatPaise(Math.abs(draft.check.difference), language)}</strong></p>
            <p>{c.check}</p>
          </>}
          <p>{c.privateOnly}</p>
          {onPrepare && !draft.handedOff && draft.check.difference === 0 && draft.check.paid > 0 &&
            <UsePaidAmount language={language} reviewed={draft.check} isCurrent={isLive} onUse={() => {
              if (!isLive() || !draft.check || !("paid" in draft.check) || draft.handedOff) return;
              const { paid } = draft.check;
              change({ check: draft.check, handedOff: true });
              onPrepare(paid);
            }} />}
        </div>)}
  </section>;
}


function UsePaidAmount({ language, reviewed, isCurrent, onUse }: {
  language: Language; reviewed: object; isCurrent: () => boolean; onUse: () => void;
}) {
  const c = copy[locale(language)];
  const start = useMemo(() => ({ reviewed, day: null as string | null }), [reviewed]);
  const [stored, setIntent] = useState<typeof start | null>(null);
  const intent = stored?.reviewed === reviewed ? stored : start;
  const latest = useRef<typeof start | null>(null);
  const [changedDay, setChangedDay] = useState(false);
  useLayoutEffect(() => {
    latest.current = start;
    return () => { latest.current = null; };
  }, [start]);
  const confirmed = intent.day !== null;
  return <div className="space-y-2 border-t border-borderSubtle pt-3">
    <p>{c.explain}</p>
    <label className="flex min-h-[48px] items-center gap-2">
      <input type="checkbox" data-testid="bill-paid-attest-today" checked={confirmed} onChange={e => {
        if (!isCurrent() || latest.current !== intent) return;
        const next = { reviewed, day: e.currentTarget.checked ? new Date().toDateString() : null };
        latest.current = next; setIntent(next); setChangedDay(false);
      }} />{c.attest}
    </label>
    <button type="button" data-testid="bill-paid-prepare" disabled={!confirmed}
      className="min-h-[48px] rounded-xl border border-primary px-4 py-2 font-bold disabled:opacity-50"
      onClick={() => {
        if (!isCurrent() || !confirmed || latest.current !== intent) return;
        const cleared = { reviewed, day: null };
        latest.current = cleared; setIntent(cleared);
        if (intent.day !== new Date().toDateString()) { setChangedDay(true); return; }
        onUse();
      }}>{c.transfer}</button>
    {changedDay && <p role="status">{c.dayChanged}</p>}
  </div>;
}
