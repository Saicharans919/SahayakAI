import { useLayoutEffect, useRef } from "react";
import { RegionalPublicLinks } from "./RegionalPublicLinks";
import { SchemeTopicDirectory } from "./SchemeTopicDirectory";

type Language = "en" | "te" | "hi";

// Explicit, independent public-navigation choices only. Source links (not legal,
// eligibility, fee, benefit or intake claims): blueprint-v3 reference, research
// dossier and policy corpus source register. No application URLs or form fields.
const destinations = {
  schemes: "https://www.myscheme.gov.in/search",
  registration: "https://udyamregistration.gov.in/Important.aspx",
  finance: "https://www.financialservices.gov.in/jansamarth",
} as const;

const copy = {
  en: {
    title: "Find government scheme information",
    intro: "We have not checked which schemes or rules apply to your business. Choose an official information website below. The later question form only helps prepare a question; it does not search for schemes. Nothing from your business is sent when you open a link.",
    otherSources: "Browse other official websites",
    schemes: "Find schemes on myScheme", registration: "Read about Udyam registration",
    finance: "Read about JanSamarth (only if you want to explore borrowing)",
    next: "These are separate websites and may not always load. If one does not open, use the question below and ask the relevant authority. You choose what to check; SahayakAI does not apply for you or decide your eligibility.",
    test: "In this test, do not enter IDs, OTPs or bank details on another site or submit an application.",
  },
  te: {
    title: "ప్రభుత్వ పథకాల వివరాలు తెలుసుకోండి",
    intro: "మీ వ్యాపారానికి ఏ పథకాలు, నియమాలు వర్తిస్తాయో ఇంకా తనిఖీ చేయలేదు. సమాచారం కోసం కింద ఒక అధికారిక వెబ్‌సైట్ ఎంచుకోండి. ఆ తర్వాత ఉన్న ఫారం ప్రశ్న సిద్ధం చేసుకోవడానికి మాత్రమే; పథకాలు వెతకదు. లింకు తెరిచినప్పుడు మీ వ్యాపార వివరాలను పంపం.",
    otherSources: "ఇతర ప్రభుత్వ వెబ్‌సైట్లు చూడండి",
    schemes: "myScheme లో పథకాలు వెతకండి", registration: "ఉద్యం రిజిస్ట్రేషన్ గురించి తెలుసుకోండి",
    finance: "రుణం గురించి తెలుసుకోవాలనుకుంటే JanSamarth చూడండి",
    next: "ఇవి వేరే వెబ్‌సైట్లు. ఒక్కోసారి తెరుచుకోకపోవచ్చు. తెరుచుకోకపోతే కింద ఉన్న ప్రశ్న రాసుకుని సంబంధిత అధికారులను అడగండి. ఏది చూడాలో మీరే ఎంచుకోండి. సహాయక్‌ఏఐ మీ తరఫున దరఖాస్తు చేయదు, మీ అర్హతను నిర్ణయించదు.",
    test: "ఈ టెస్ట్‌లో వేరే వెబ్‌సైట్‌లో గుర్తింపు సంఖ్యలు, OTPలు లేదా బ్యాంకు వివరాలు ఇవ్వవద్దు. దరఖాస్తు పంపవద్దు.",
  },
  hi: {
    title: "सरकारी योजनाओं की जानकारी देखें",
    intro: "आपके कारोबार पर कौन सी योजनाएँ या नियम लागू होते हैं, यह अभी जाँचा नहीं गया है। नीचे सरकारी जानकारी के लिए कोई वेबसाइट चुनें। इसके बाद वाला फ़ॉर्म सिर्फ़ सवाल तैयार करने के लिए है; उससे योजनाओं की खोज नहीं होती। लिंक खोलने पर आपके कारोबार की जानकारी नहीं भेजी जाती।",
    otherSources: "दूसरी सरकारी वेबसाइटें देखें",
    schemes: "myScheme पर योजनाएँ खोजें", registration: "उद्यम रजिस्ट्रेशन की जानकारी देखें",
    finance: "कर्ज़ के बारे में जानना चाहें तो JanSamarth की जानकारी देखें",
    next: "ये लिंक दूसरी वेबसाइट खोलते हैं; हो सकता है कोई साइट न खुले। ऐसा हो तो नीचे वाला सवाल लिखकर संबंधित अधिकारी से पूछें। क्या देखना है आप चुनें। सहायकएआई आपकी ओर से आवेदन नहीं करता और पात्रता तय नहीं करता।",
    test: "इस टेस्ट में किसी दूसरी वेबसाइट पर पहचान नंबर, ओटीपी या बैंक की जानकारी न दें और आवेदन जमा न करें।",
  },
} as const;

export function SchemePublicNavigation({ language, visit, currentVisit }: {
  language: Language; visit: object; currentVisit: () => boolean;
}) {
  const c = copy[language];
  const live = useRef<object | null>(null);
  useLayoutEffect(() => { live.current = visit; return () => { if (live.current === visit) live.current = null; }; }, [visit]);
  const active = () => live.current === visit && currentVisit();
  return <section lang={language} data-testid="f05-official-navigation" className="min-w-0 space-y-3 rounded-2xl border border-borderStrong bg-surfaceRaised p-4">
    <h2 className="text-lg font-extrabold text-ink">{c.title}</h2>
    <p role="note">{c.intro}</p>
    <SchemeTopicDirectory language={language} visit={visit} currentVisit={active} />
    <h3 className="font-bold text-ink">{c.otherSources}</h3>
    <div className="grid gap-2">
      {(Object.keys(destinations) as Array<keyof typeof destinations>).map(key =>
        <a key={key} data-testid={"f05-official-" + key} href={destinations[key]}
          target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
          onClick={event => { if (!active()) event.preventDefault(); }}
          className="min-h-[48px] flex items-center rounded-xl border border-borderStrong px-3 py-2 text-primary font-bold underline">
          {c[key]}
        </a>)}
    </div>
    <p className="text-sm text-inkMuted">{c.next}</p>
    {import.meta.env.VITE_RENDER_AUTH_TEST === "true" && <p role="note" className="text-sm text-inkMuted">{c.test}</p>}
    <RegionalPublicLinks language={language} visit={visit} currentVisit={active} purpose="schemes" />
  </section>;
}
