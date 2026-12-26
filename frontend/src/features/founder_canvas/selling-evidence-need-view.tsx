import { useLayoutEffect, useRef, useState } from "react";
import { blankSellingDraft, buyerFields, checkSellingLiteral, reportFields, reviewSellingEvidenceNeed,
  sellingLiteralField, sellingLiteralLimits, sellingNeedChoices, sellingNeedKinds, type SellingDraft, type SellingEvidenceNeed,
  type SellingNeedField, type SellingNeedKind, type SellingNeedResult } from "./selling-evidence-need.ts";
import type { CanvasLocale } from "./model";

const copy = {
  en: {
    title: "Prepare a private price check", choice: "What are you trying to check?",
    modes: { wholesale: "An earlier wholesale market report", buyerTerms: "Terms for a possible sale to a buyer" },
    note: "Use words you choose, without names of people, contacts, links or prices. This stays on this screen.",
    pick: "Choose one", review: "Review this check", pause: "Pause and clear this check",
    missing: "Still to check:", conflict: "This does not match the check:", withheld: "Use a plain label without contacts, links or prices:",
    scope: "Which one check do you want to make?",
    fields: {
      dayKind: "Is the date the day trading took place or the day the report was posted?",
      tradeDay: "What day did trading take place?", asOfDay: "As of what day are you checking the report?",
      asOfStatus: "Is this the date your check is for?", market: "Which market, as named in the report?",
      commodity: "Which commodity?", form: "In what form (such as fresh or dried)?", grade: "Which grade?",
      unit: "What is the exact unit?", statistic: "Which price column do you want to check?",
      sameRow: "Do these details all refer to the same row?", sellingArea: "Which area would you sell in?",
      offer: "What exactly would you offer?", payment: "When would the buyer pay?",
      deductions: "Would the buyer subtract any fees or other amounts?", collection: "Who would pick up or deliver the goods?",
    },
    options: {
      trading: "The day trading took place", posted: "The day the report was posted", unsure: "Not sure",
      confirmed: "Yes, use this as-of date",
      min: "Minimum", max: "Maximum", modal: "Modal (the report’s typical price column)",
      same: "Same row", different: "Different rows", atHandover: "When the goods are handed over", later: "Later",
      noneStated: "No deductions stated", deductionsStated: "Deductions stated; details to check",
      buyerPickup: "Buyer would pick up", sellerDelivery: "Seller would deliver",
    },
    chronology: {
      checkingDayUnavailable: "This device's local date isn't available. Leave this historical check open rather than guessing.",
      asOfInFuture: "Your as-of date is after this device's local date. Which date is this check actually for?",
      tradeAfterAsOf: "Trading is dated after the day you are checking from. Which date needs correcting?",
    },
    absent: "No reviewed record here. No price or buyer term has been verified.",
    report: "Paper check: look for one report row that matches these exact details. Use the trading day, not the posting day. A wholesale report is not a buyer’s offer.",
    buyer: "Paper check: write one question about what you would actually receive per unit, after deductions and when, and check who would collect. These are possible terms, not a market price or commitment.",
  },
  te: {
    title: "ధరను చూసుకోవడానికి మీకోసం ఒక చెక్", choice: "మీరు ఏది చూసుకోవాలనుకుంటున్నారు?",
    modes: { wholesale: "ఇంతకుముందు వచ్చిన టోకు మార్కెట్ నివేదిక", buyerTerms: "కొనేవారితో జరగవచ్చని అనుకుంటున్న అమ్మకపు షరతులు" },
    note: "మీ మాటల్లో రాయండి. వ్యక్తుల పేర్లు, ఫోన్ నంబర్లు, లింకులు లేదా ధరలు వద్దు. ఇవి ఈ తెరలోనే ఉంటాయి.",
    pick: "ఒకటి ఎంచుకోండి", review: "ఈ చెక్‌ను చూడండి", pause: "ఆపి ఈ వివరాలు తీసేయండి",
    missing: "ఇంకా తెలుసుకోవాల్సింది:", conflict: "ఈ వివరాలు చెక్‌కు సరిపోవు:", withheld: "ఫోన్ నంబర్లు, లింకులు లేదా ధరలు లేకుండా సాదాగా రాయండి:",
    scope: "మీరు చేయాలనుకుంటున్న ఒక చెక్ ఏది?",
    fields: {
      dayKind: "ఈ తేదీ కొనుగోళ్లు, అమ్మకాలు జరిగిన రోజుదా, నివేదిక పెట్టిన రోజుదా?",
      tradeDay: "కొనుగోళ్లు, అమ్మకాలు ఏ రోజు జరిగాయి?", asOfDay: "మీరు ఏ తేదీ వరకు ఉన్న సమాచారాన్ని చూస్తున్నారు?",
      asOfStatus: "మీ చెక్ ఈ తేదీ వరకేనని నిర్ధారిస్తారా?", market: "నివేదికలో మార్కెట్ పేరు ఏమిటి?",
      commodity: "ఏ సరుకు?", form: "ఏ రూపంలో? ఉదాహరణకు తాజాదా, ఎండబెట్టినదా?", grade: "ఏ గ్రేడ్?",
      unit: "ఏ కొలతలో?", statistic: "ధరల పట్టికలో ఏ కాలమ్ చూడాలి?",
      sameRow: "ఈ వివరాలన్నీ పట్టికలో ఒకే వరుసలో ఉన్నాయా?", sellingArea: "ఏ ప్రాంతంలో అమ్మాలనుకుంటున్నారు?",
      offer: "మీరు ఏమి అమ్మాలనుకుంటున్నారు?", payment: "కొనేవారు ఎప్పుడు డబ్బు ఇస్తారు?",
      deductions: "కొనేవారు ఫీజు లేదా ఇంకేదైనా మొత్తం తగ్గిస్తారా?", collection: "సరుకు ఎవరు తీసుకెళ్తారు లేదా అందిస్తారు?",
    },
    options: {
      trading: "కొనుగోళ్లు, అమ్మకాలు జరిగిన రోజు", posted: "నివేదిక పెట్టిన రోజు", unsure: "ఖచ్చితంగా తెలియదు",
      confirmed: "అవును, ఈ తేదీ వరకే",
      min: "కనిష్ఠ ధర", max: "గరిష్ఠ ధర", modal: "ఎక్కువగా నమోదైన ధర (మోడల్)",
      same: "ఒకే వరుస", different: "వేర్వేరు వరుసలు", atHandover: "సరుకు ఇచ్చినప్పుడు", later: "తర్వాత",
      noneStated: "తగ్గింపుల గురించి చెప్పలేదు", deductionsStated: "తగ్గింపులు చెప్పారు; వివరాలు తెలుసుకోవాలి",
      buyerPickup: "కొనేవారు తీసుకెళ్తారు", sellerDelivery: "అమ్మేవారు అందిస్తారు",
    },
    chronology: {
      checkingDayUnavailable: "ఈ పరికరంలో స్థానిక తేదీ తెలియడం లేదు. ఊహించకుండా ఈ చెక్‌ను ఆపండి.",
      asOfInFuture: "మీరు పెట్టిన తేదీ ఈ పరికరంలోని స్థానిక తేదీ తర్వాత ఉంది. మీరు నిజంగా ఏ తేదీ వరకు చూడాలనుకుంటున్నారు?",
      tradeAfterAsOf: "కొనుగోళ్లు, అమ్మకాలు జరిగిన తేదీ మీరు చూసే తేదీ తర్వాత ఉంది. ఏ తేదీని సరిచేయాలి?",
    },
    absent: "ఇక్కడ చూసి నిర్ధారించిన రికార్డు లేదు. ధర లేదా కొనేవారి షరతులు నిర్ధారించలేదు.",
    report: "కాగితంపై చెక్: ఈ వివరాలన్నీ సరిపోయే ఒక వరుసను నివేదికలో చూడండి. నివేదిక పెట్టిన తేదీ కాదు, అమ్మకాలు జరిగిన తేదీ చూడండి. టోకు నివేదిక కొనేవారు ఇచ్చే ధర కాదు.",
    buyer: "కాగితంపై చెక్: ఒక్క కొలతకు తగ్గింపుల తర్వాత ఎంత చేతికి వస్తుంది, ఎప్పుడు వస్తుంది, సరుకు ఎవరు తీసుకెళ్తారు అన్నది రాసుకోండి. ఇవి కేవలం సాధ్యమైన షరతులు; మార్కెట్ ధర లేదా ఒప్పందం కాదు.",
  },
  hi: {
    title: "दाम जाँचने के लिए अपने लिए तैयारी करें", choice: "आप क्या जाँचना चाहते हैं?",
    modes: { wholesale: "थोक मंडी की पिछली रिपोर्ट", buyerTerms: "किसी खरीदार को बेचने की संभावित शर्तें" },
    note: "अपने शब्द लिखें। किसी व्यक्ति का नाम, संपर्क, लिंक या रकम न लिखें। यह इसी स्क्रीन पर रहता है।",
    pick: "एक चुनें", review: "यह जाँच देखें", pause: "रुकें और यह जाँच साफ़ करें",
    missing: "यह अभी पूछना है:", conflict: "यह बात जाँच से मेल नहीं खाती:", withheld: "संपर्क, लिंक या दाम के बिना सीधे शब्द लिखें:",
    scope: "आप कौन-सी एक जाँच करना चाहते हैं?",
    fields: {
      dayKind: "तारीख कारोबार के दिन की है या रिपोर्ट डालने के दिन की?",
      tradeDay: "किस दिन खरीद-बिक्री हुई?", asOfDay: "आप किस तारीख तक की जानकारी जाँच रहे हैं?",
      asOfStatus: "क्या यह जाँच इसी तारीख तक की है?", market: "रिपोर्ट में मंडी का नाम क्या है?",
      commodity: "कौन-सा माल?", form: "किस रूप में, जैसे ताज़ा या सूखा?", grade: "कौन-सा ग्रेड?",
      unit: "ठीक किस माप में?", statistic: "दाम की कौन-सी जानकारी देखनी है?",
      sameRow: "क्या ये सारी बातें रिपोर्ट की एक ही पंक्ति की हैं?", sellingArea: "आप किस इलाके में बेचना चाहेंगे?",
      offer: "आप ठीक क्या बेचना चाहेंगे?", payment: "खरीदार पैसे कब देगा?",
      deductions: "क्या खरीदार कोई शुल्क या रकम काटेगा?", collection: "माल कौन ले जाएगा या पहुँचाएगा?",
    },
    options: {
      trading: "जिस दिन खरीद-बिक्री हुई", posted: "जिस दिन रिपोर्ट डाली गई", unsure: "पता नहीं",
      confirmed: "हाँ, इसी तारीख तक",
      min: "सबसे कम", max: "सबसे ज़्यादा", modal: "सबसे ज़्यादा दर्ज हुआ दाम (मोडल)",
      same: "एक ही पंक्ति", different: "अलग-अलग पंक्तियाँ", atHandover: "माल मिलने पर", later: "बाद में",
      noneStated: "कोई कटौती नहीं बताई गई", deductionsStated: "कटौती बताई गई; लिखी बात जाँचनी है",
      buyerPickup: "खरीदार ले जाएगा", sellerDelivery: "बेचने वाला पहुँचाएगा",
    },
    chronology: {
      checkingDayUnavailable: "इस डिवाइस की स्थानीय तारीख नहीं मिल रही। अंदाज़ा लगाने के बजाय इस जाँच को छोड़ दें।",
      asOfInFuture: "आपकी लिखी तारीख इस डिवाइस की स्थानीय तारीख के बाद है। आप असल में किस तारीख तक जाँच रहे हैं?",
      tradeAfterAsOf: "खरीद-बिक्री की तारीख आपकी जाँच वाली तारीख के बाद है। कौन-सी तारीख ठीक करनी है?",
    },
    absent: "यहाँ जाँचा हुआ कोई रिकॉर्ड नहीं है। न दाम की पुष्टि हुई है, न खरीदार की शर्तों की।",
    report: "कागज़ पर जाँच: रिपोर्ट में इन सब बातों से मेल खाती एक पंक्ति ढूँढें। रिपोर्ट डालने की नहीं, खरीद-बिक्री की तारीख देखें। थोक रिपोर्ट किसी खरीदार का प्रस्ताव नहीं है।",
    buyer: "कागज़ पर जाँच: कटौती के बाद एक इकाई पर असल में कितना और कब मिलेगा, और माल कौन ले जाएगा? एक सवाल लिखें। ये संभावित शर्तें हैं, मंडी का भाव या कोई वादा नहीं।",
  },
} as const;
type Copy = typeof copy[CanvasLocale];
const id = (part: string) => "founder-canvas-question-selling-" + part;
const button = "min-h-[48px] max-w-full break-words rounded-xl border border-borderStrong px-4 py-2 text-left font-semibold";
const input = "min-h-[48px] w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3";
type Frame = Readonly<{
  kind: SellingNeedKind | null; draft: SellingDraft; withheld: ReadonlySet<SellingNeedField>; result: SellingNeedResult | null;
}>;
function emptyFrame(kind: SellingNeedKind | null = null): Frame {
  return { kind, draft: blankSellingDraft, withheld: new Set(), result: null };
}

function NeedReadback({ need, c }: { need: SellingEvidenceNeed; c: Copy }) {
  const report = need.claim === "historicalWholesaleReport";
  const fields: readonly (readonly [SellingNeedField, string])[] = report
    ? [["tradeDay", need.tradeDay], ["asOfDay", need.asOfDay], ["market", need.market], ["commodity", need.commodity], ["form", need.form],
      ["grade", need.grade], ["unit", need.unit], ["statistic", c.options[need.statistic]]]
    : [["sellingArea", need.sellingArea], ["offer", need.offer], ["unit", need.unit], ["payment", c.options[need.payment]],
      ["deductions", c.options[need.deductions]], ["collection", c.options[need.collection]]];
  return <>
    <p>{c.absent}</p>
    <dl>{fields.map(([field, value]) => <div className="min-w-0" key={field}>
      <dt className="font-semibold">{c.fields[field]}</dt>
      <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]" data-testid={id("read-" + field)}>{value}</dd>
    </div>)}</dl>
    <p data-testid={id("paper-brief")}>{report ? c.report : c.buyer}</p>
  </>;
}

// Only the visible host reads its device's current local civil day. This
// guard never supplies a founder's as-of day or verifies a report.
function localCheckingDay(): string | null {
  try {
    const clock = new Date();
    const year = clock.getFullYear(), month = clock.getMonth() + 1, day = clock.getDate();
    if (!Number.isInteger(year) || year < 1 || year > 9999 || !Number.isInteger(month) || !Number.isInteger(day)) return null;
    return [String(year).padStart(4, "0"), String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
  } catch {
    return null;
  }
}

// Owns a private, disposable side draft; the initial question or app
// navigation never enters this model. Nothing is sent or copied elsewhere.
export function SellingEvidenceNeedView({ locale, current }: { locale: CanvasLocale; current: () => boolean }) {
  const c = copy[locale];
  const [frame, setFrame] = useState<Frame>(() => emptyFrame());
  const active = useRef<object | null>(null);
  const token = {};
  useLayoutEffect(() => {
    active.current = token;
    return () => { active.current = null; };
  }, [token]);
  function update(next: Frame) {
    if (active.current !== token || !current()) return;
    active.current = null;
    setFrame(next);
  }
  function edit(field: SellingNeedField, raw: string) {
    const withheld = new Set(frame.withheld);
    let value = raw;
    if (sellingLiteralField(field)) {
      const checked = checkSellingLiteral(field, raw);
      if (checked.ok) {
        value = checked.value;
        withheld.delete(field);
      } else {
        value = "";
        withheld.add(field);
      }
    }
    const updated = { ...frame.draft, [field]: value,
      ...(field === "asOfDay" && value !== frame.draft.asOfDay ? { asOfStatus: "" } : {}) };
    update({ ...frame, draft: updated, withheld, result: null });
  }
  function review() {
    if (active.current !== token || !current() || !kind || !fields) return;
    update({ ...frame, result: reviewSellingEvidenceNeed(kind,
      Object.fromEntries(fields.map(field => [field, draft[field]])),
      { withheld: frame.withheld, checkingDay: kind === "wholesale" ? localCheckingDay() : null }) });
  }
  const { kind, draft, result } = frame;
  const fields = kind === "wholesale" ? reportFields : kind === "buyerTerms" ? buyerFields : null;
  return <section data-testid={id("panel")} className="min-w-0 space-y-2 rounded-xl border border-borderSubtle p-3"
    aria-label={c.title}
    onKeyDown={event => {
      // This is inside the existing Idea form, but Enter here must never
      // submit that enclosing form or take the founder to a trial.
      if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault();
    }}>
    <h3 className="font-semibold">{c.title}</h3>
    <p className="text-sm">{c.note}</p>
    <fieldset className="min-w-0 space-y-2">
      <legend>{c.choice}</legend>
      <div className="flex flex-wrap gap-2">{sellingNeedKinds.map(next =>
        <button key={next} type="button" className={button} data-testid={id("mode-" + next)} aria-pressed={kind === next}
          onClick={() => { if (kind !== next) update(emptyFrame(next)); }}>{c.modes[next]}</button>
      )}</div>
    </fieldset>
    {kind && fields && <>
      <div className="min-w-0 space-y-2">
        {fields.map(field => {
          const label = c.fields[field], test = id("field-" + field);
          const dayField = field === "tradeDay" || field === "asOfDay";
          return <label className="block min-w-0 break-words" key={field}>{label}
            {dayField || sellingLiteralField(field)
              ? <input className={input} data-testid={test} type={dayField ? "date" : "text"}
                autoComplete="off" spellCheck={false} maxLength={sellingLiteralField(field) ? sellingLiteralLimits[field] : undefined}
                value={draft[field]} onChange={event => edit(field, event.target.value)} />
              : <select className={input} data-testid={test} value={draft[field]} onChange={event => edit(field, event.target.value)}>
                <option value="">{c.pick}</option>
                {sellingNeedChoices[field].map(option => <option key={option} value={option}>{c.options[option]}</option>)}
              </select>}
          </label>;
        })}
      </div>
      <button className={button} type="button" data-testid={id("review")} onClick={review}>{c.review}</button>
      <button className={button} type="button" data-testid={id("pause")} onClick={() => update(emptyFrame())}>{c.pause}</button>
      <div role="status" className="min-w-0 space-y-2">
        {result?.state === "ask" && <p data-testid={id("next-question")} data-field={result.field} data-issue={result.issue}
          data-reason={result.reason}>
          {result.reason ? c.chronology[result.reason] : <>{c[result.issue]} {result.field === "scope" ? c.scope : c.fields[result.field]}</>}
        </p>}
        {result?.state === "noReviewedRecord" && <div className="min-w-0 space-y-2" data-testid={id("readback")}
          data-claim={result.need.claim} data-evidence={result.need.publicEvidence}>
          <NeedReadback need={result.need} c={c} />
        </div>}
      </div>
    </>}
  </section>;
}
