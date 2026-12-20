import { useId, useState } from "react";
import type { CanvasLocale } from "./model";

export const policyVerificationCopy = {
  en: {
    open: "What should I verify? (optional)",
    prompt: "Choose this topic only if it matches your question.",
    topic: "Business permits or licences",
    boundary: "This is a checklist, not a decision about whether you need permission. Nothing is entered or sent here.",
    activity: "Check what exact activity the source covers, not just the business label.",
    place: "Check which area and type of operating place it covers. Where you do the work can differ from where you sell.",
    source: "Check when the official information took effect and which activities or situations it applies to.",
  },
  te: {
    open: "ఏం తనిఖీ చేసుకోవాలి? (కావాలంటే)",
    prompt: "మీ ప్రశ్నకు సరిపోతేనే ఈ విషయాన్ని ఎంచుకోండి.",
    topic: "వ్యాపారానికి అనుమతులు లేదా లైసెన్సులు",
    boundary: "ఇవి చూసుకోవాల్సిన విషయాలు మాత్రమే. అనుమతి కావాలా వద్దా అని ఇది చెప్పదు. ఇక్కడ ఏదీ రాయాల్సిన పని లేదు, ఏదీ పంపం.",
    activity: "వ్యాపారం పేరే కాకుండా, మీరు చేసే పని ఆ సమాచారంలో ఉందో చూసుకోండి.",
    place: "పని చేసే ఏ ప్రాంతానికి, ఏ రకం చోటుకు అది వర్తిస్తుందో చూసుకోండి. పని చేసే చోటూ, అమ్మే చోటూ వేరు కావచ్చు.",
    source: "అధికారిక సమాచారం ఎప్పటి నుంచి అమల్లో ఉందో, ఏ పనులకు లేదా పరిస్థితులకు వర్తిస్తుందో చూసుకోండి.",
  },
  hi: {
    open: "क्या जाँचें? (ज़रूरी नहीं)",
    prompt: "यह विषय आपके सवाल से मेल खाए, तभी चुनें।",
    topic: "कारोबार की अनुमति या लाइसेंस",
    boundary: "यह बस जाँचने की सूची है। इससे तय नहीं होता कि अनुमति चाहिए या नहीं। यहाँ कुछ भरना या भेजना नहीं है।",
    activity: "सिर्फ़ कारोबार का नाम नहीं, देखें कि जानकारी में आपका कौन-सा काम शामिल है।",
    place: "देखें कि यह किस इलाके और काम करने की किस तरह की जगह पर लागू होती है। काम करने और बेचने की जगह अलग हो सकती हैं।",
    source: "देखें कि आधिकारिक जानकारी कब से लागू है और किन कामों या स्थितियों पर लागू होती है।",
  },
} as const;

const id = (part: string) => "founder-canvas-question-policy-verification-" + part;

export function PolicyVerificationHelp({ locale, receipt }: { locale: CanvasLocale; receipt: object }) {
  const copy = policyVerificationCopy[locale];
  const panel = useId();
  const [choice, setChoice] = useState<Readonly<{ receipt: object; topic: boolean }> | null>(null);
  const current = choice?.receipt === receipt ? choice : null;
  return <div className="min-w-0 space-y-2" data-testid={id("view")}>
    <button type="button" aria-expanded={!!current} aria-controls={panel} data-testid={id("toggle")}
      className="min-h-[48px] max-w-full break-words text-left font-semibold underline underline-offset-2"
      onClick={() => setChoice(current ? null : { receipt, topic: false })}>{copy.open}</button>
    <div id={panel} hidden={!current} className="space-y-2">
      {current && <>
        <p id={panel + "-prompt"}>{copy.prompt}</p>
        <label className="flex min-h-[48px] min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-borderStrong px-3 py-2">
          <input type="checkbox" checked={current.topic} aria-describedby={panel + "-prompt"}
            className="h-5 w-5 shrink-0" data-testid={id("topic")}
            onChange={event => setChoice({ receipt, topic: event.target.checked })} />
          <span className="min-w-0 break-words">{copy.topic}</span>
        </label>
        <div aria-live="polite">
          {current.topic && <div className="space-y-2" data-testid={id("result")}>
            <p>{copy.boundary}</p>
            <ul className="list-disc space-y-1 break-words ps-5">
              <li>{copy.activity}</li>
              <li>{copy.place}</li>
              <li>{copy.source}</li>
            </ul>
          </div>}
        </div>
      </>}
    </div>
  </div>;
}
