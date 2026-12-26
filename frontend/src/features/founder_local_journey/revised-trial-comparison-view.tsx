import { useState } from "react";
import { formatPaise, type CanvasLocale } from "../founder_canvas/model";
import { compareRevisedTrial, type TrialComparisonOption } from "./revised-trial-comparison";

type Comparison = ReturnType<typeof compareRevisedTrial>;
type Direction = "lower" | "same" | "higher";
type LocalCopy = Readonly<{
  title: string; earlier: string; revised: string; day: string; confirm: string; boundary: string;
  total: string; average: string; quantity: string; cashGap: string; capGap: string;
  origin: Readonly<Record<"founderEstimate" | "includesFounderWrittenQuote", string>>;
  totalDirection: Readonly<Record<Direction, string>>;
  unitDirection: Readonly<Record<Direction, string>>;
  missing: Readonly<Record<Exclude<Comparison["state"], "compared">, string>>;
}>;

const copy: Readonly<Record<CanvasLocale, LocalCopy>> = {
  en: {
    title: "Original and revised trial costs", earlier: "Original review · historical only", revised: "Current revised review",
    day: "Separate estimates checked for the same date",
    confirm: "These use comparable output units and cover the same kinds of upfront costs, using the same selling and delivery assumptions.",
    boundary: "These are cost scenarios, not actual costs, sales or proof of demand. The original is not restored. To try this revision, use its current checks or edit it again.",
    total: "Estimated upfront total", average: "Approximate upfront cost per unit", quantity: "Planned units",
    cashGap: "Gap against confirmed cash", capGap: "Amount over spending cap",
    origin: { founderEstimate: "Founder-entered estimates", includesFounderWrittenQuote: "Includes a founder-entered quote, not independently verified" },
    totalDirection: { lower: "The revision costs less upfront in total.", same: "The two upfront totals match.", higher: "The revision costs more upfront in total." },
    unitDirection: { lower: "Its average cost per unit is lower.", same: "Its average cost per unit is the same.", higher: "Its average cost per unit is higher." },
    missing: {
      missingOriginal: "No comparable original cost review is available. You can still review the current trial on its own.",
      missingRevised: "Review a complete itemized cost for the revision and state its selling route before comparing.",
      differentDate: "The reviews use different dates. Don’t use them to compare costs or cash on the same day.",
      differentUnitOrChannel: "The output unit or selling route differs. These figures would not be like-for-like.",
      limitsUnknown: "Both reviews need a separately stated cap and confirmed available cash. Blank figures are not zero.",
      differentLimits: "The cash or spending cap differs. Compare only under the same cash and cap assumptions.",
      confirmSameScope: "Confirm that the two reviews cover comparable costs and units before comparing.",
    },
  },
  te: {
    title: "మొదటి ప్రయత్నం, మార్చిన ప్రయత్నం ఖర్చులు", earlier: "మొదటి లెక్క · పాతది మాత్రమే", revised: "ఇప్పుడు మార్చి చూసిన లెక్క",
    day: "ఒకే తేదీకి విడివిడిగా చూసిన లెక్కలు",
    confirm: "రెండు లెక్కల్లో ఒకే రకమైన యూనిట్లు, ముందే పెట్టాల్సిన ఒకే రకమైన ఖర్చులు ఉన్నాయి. అమ్మకం, అందజేత షరతులు ఒకేలా ఉన్నాయి.",
    boundary: "ఇవి ఖర్చు అంచనాలు మాత్రమే. నిజమైన ఖర్చు, అమ్మకాలు లేదా గిరాకీకి రుజువు కాదు. పాత లెక్కను తిరిగి వాడటం లేదు. మార్చిన ప్రయత్నం చేయాలంటే ఇప్పుడు ఉన్న తనిఖీలు పూర్తి చేయండి లేదా మళ్లీ మార్చండి.",
    total: "ముందే పెట్టాల్సిన అంచనా మొత్తం", average: "ఒక్క యూనిట్‌కు సుమారు ముందస్తు ఖర్చు", quantity: "అనుకున్న యూనిట్లు",
    cashGap: "ఉందని చెప్పిన డబ్బుతో పోలిస్తే లోటు", capGap: "ఖర్చు పరిమితికి మించిన మొత్తం",
    origin: { founderEstimate: "మీరు ఇచ్చిన అంచనాలు", includesFounderWrittenQuote: "మీరు నమోదు చేసిన ధర వివరాలు ఉన్నాయి; వాటిని వేరుగా నిర్ధారించలేదు" },
    totalDirection: { lower: "మార్చిన లెక్కలో ముందస్తు మొత్తం తక్కువ.", same: "రెండు ముందస్తు మొత్తాలు సమానం.", higher: "మార్చిన లెక్కలో ముందస్తు మొత్తం ఎక్కువ." },
    unitDirection: { lower: "ఒక్క యూనిట్‌కు సగటు ఖర్చు తక్కువ.", same: "ఒక్క యూనిట్‌కు సగటు ఖర్చు సమానం.", higher: "ఒక్క యూనిట్‌కు సగటు ఖర్చు ఎక్కువ." },
    missing: {
      missingOriginal: "పోల్చడానికి మొదటి ఖర్చు లెక్క అందుబాటులో లేదు. ఇప్పటి ప్రయత్నాన్ని విడిగా చూసుకోవచ్చు.",
      missingRevised: "పోల్చడానికి ముందు మార్చిన ప్రయత్నం ఖర్చుల పూర్తి లెక్క చూసి, అమ్మకం మార్గాన్ని చెప్పండి.",
      differentDate: "లెక్కల తేదీలు వేరు. ఒకే రోజు ఖర్చు లేదా చేతిలో డబ్బును పోల్చడానికి ఇవి సరిపోవు.",
      differentUnitOrChannel: "యూనిట్ లేదా అమ్మకం మార్గం వేరు. ఈ లెక్కలను నేరుగా పోల్చలేం.",
      limitsUnknown: "రెండు లెక్కల్లో ఖర్చు పరిమితి, ఉందని మీకు తెలిసిన డబ్బు విడిగా కావాలి. ఖాళీ అంటే సున్నా కాదు.",
      differentLimits: "చేతిలో డబ్బు లేదా ఖర్చు పరిమితి వేరు. అవి ఒకేలా ఉన్నప్పుడే నేరుగా పోల్చండి.",
      confirmSameScope: "పోల్చే ముందు రెండు లెక్కల్లో ఖర్చుల రకం, యూనిట్లు సరిపోతాయో చెప్పండి.",
    },
  },
  hi: {
    title: "पहले और बदले हुए प्रयास की लागत", earlier: "पहली जाँच · सिर्फ़ पुराना हिसाब", revised: "बदले हुए प्रयास का नया हिसाब",
    day: "एक ही तारीख के लिए अलग-अलग जाँचे गए अनुमान",
    confirm: "दोनों में एक जैसी इकाई और उसी तरह के शुरुआती खर्च हैं। बिक्री और सामान पहुँचाने की शर्तें भी समान हैं।",
    boundary: "ये लागत के अनुमान हैं, असली खर्च, बिक्री या माँग का प्रमाण नहीं। पुरानी योजना वापस नहीं आती। बदले हुए प्रयास के लिए नई जाँच पूरी करें या उसे फिर बदलें।",
    total: "अनुमानित कुल शुरुआती लागत", average: "हर इकाई की लगभग शुरुआती लागत", quantity: "योजना में इकाइयाँ",
    cashGap: "बताए गए उपलब्ध पैसों में कमी", capGap: "खर्च की सीमा से ऊपर की रकम",
    origin: { founderEstimate: "आपके दिए अनुमान", includesFounderWrittenQuote: "आपके डाले लिखित भाव शामिल हैं; उनकी स्वतंत्र जाँच नहीं हुई" },
    totalDirection: { lower: "बदले प्रयास का कुल शुरुआती खर्च कम है।", same: "दोनों का कुल शुरुआती खर्च समान है।", higher: "बदले प्रयास का कुल शुरुआती खर्च ज़्यादा है।" },
    unitDirection: { lower: "हर इकाई की औसत लागत कम है।", same: "हर इकाई की औसत लागत समान है।", higher: "हर इकाई की औसत लागत ज़्यादा है।" },
    missing: {
      missingOriginal: "तुलना लायक पहला हिसाब उपलब्ध नहीं है। इस बार की योजना अलग से जाँच सकते हैं।",
      missingRevised: "तुलना से पहले नई योजना के सभी खर्च जाँचें और बिक्री का तरीका बताएँ।",
      differentDate: "हिसाब अलग तारीखों का है। एक दिन के खर्च या उपलब्ध पैसों की तुलना इनके आधार पर न करें।",
      differentUnitOrChannel: "इकाई या बिक्री का तरीका अलग है। इन आँकड़ों की सीधी तुलना नहीं हो सकती।",
      limitsUnknown: "दोनों हिसाब में अलग से खर्च की सीमा और पक्के उपलब्ध पैसे चाहिए। खाली का मतलब शून्य नहीं।",
      differentLimits: "उपलब्ध पैसे या खर्च की सीमा अलग है। इनकी सीधी तुलना तभी करें जब ये समान हों।",
      confirmSameScope: "तुलना से पहले पक्का करें कि दोनों में खर्च के प्रकार और इकाइयाँ एक जैसी हैं।",
    },
  },
};

const id = (key: string) => "local-founder-revised-comparison-" + key;

export function RevisedTrialComparison({ original, revised, locale }: {
  original: TrialComparisonOption | null; revised: TrialComparisonOption | null; locale: CanvasLocale;
}) {
  const [scopeConfirmed, confirmScope] = useState(false);
  const checked = compareRevisedTrial(original, revised, scopeConfirmed), c = copy[locale];
  const rows = checked.state === "compared" ? [{ key: "original", label: c.earlier, ...checked.original },
    { key: "revised", label: c.revised, ...checked.revised }] : [];
  return <section aria-label={c.title} className="space-y-3 rounded-xl border border-borderSubtle p-3"
    data-testid={id("section")} data-state={checked.state}>
    <h3 className="font-semibold">{c.title}</h3>
    <p className="text-sm">{c.boundary}</p>
    {(checked.state === "confirmSameScope" || checked.state === "compared") &&
      <label className="flex min-h-[48px] items-start gap-2 py-2">
        <input type="checkbox" className="mt-1 size-5" data-testid={id("confirm-scope")}
          checked={scopeConfirmed} onChange={event => confirmScope(event.currentTarget.checked)} />
        <span>{c.confirm}</span>
      </label>}
    {checked.state === "compared" ? <>
      <p>{c.day}: <time dateTime={checked.day}>{checked.day}</time></p>
      <div className="grid gap-2 sm:grid-cols-2">
        {rows.map(row => <div className="space-y-1 rounded-xl border border-borderSubtle p-2"
          key={row.key} data-testid={id(row.key)} data-origin={row.origin}>
          <h4 className="font-semibold">{row.label}</h4>
          <p className="text-sm">{c.origin[row.origin]}</p>
          <p>{c.quantity}: {new Intl.NumberFormat(locale).format(row.quantity)} {checked.unit}</p>
          <p>{c.total}: {formatPaise(row.totalPaise, locale)}</p>
          <p>{c.average}: {formatPaise(row.approximatePerOutputPaise, locale)}</p>
          <p>{c.cashGap}: {formatPaise(row.cashGapPaise, locale)}</p>
          <p>{c.capGap}: {formatPaise(row.capGapPaise, locale)}</p>
        </div>)}
      </div>
      <p role="status" data-testid={id("tradeoff")} data-total={checked.total} data-unit={checked.perOutput}>
        {c.totalDirection[checked.total]} {c.unitDirection[checked.perOutput]}
      </p>
    </> : <p role="status">{c.missing[checked.state]}</p>}
  </section>;
}
