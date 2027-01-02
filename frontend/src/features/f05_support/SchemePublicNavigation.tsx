import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { RegionalPublicLinks } from "./RegionalPublicLinks";
import { SchemeTopicDirectory } from "./SchemeTopicDirectory";
import { safeCaseText } from "../founder_local_journey/case-packet";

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

// The caller supplies only the persisted selected case after verifying the
// current owner, generation and case revision. This is local readback, never
// an admitted official work-area key or a programme match.
export type SavedCaseSchemeScope = Readonly<{
  id: string; revision: number; ownerId: string; ownerGeneration: number;
  label: string; businessCategory: string;
  workAreaLabel: string | null;
}>;
type ContextReadback = { label: string; workAreaLabel: string | null; revision: number };
function readback(scope: SavedCaseSchemeScope): ContextReadback | null {
  if (!scope || typeof scope.id !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u.test(scope.id) ||
      !Number.isSafeInteger(scope.revision) || scope.revision < 1 ||
      typeof scope.ownerId !== "string" || !scope.ownerId || scope.ownerId.length>128 ||
      !Number.isSafeInteger(scope.ownerGeneration) || scope.ownerGeneration<0 ||
      typeof scope.businessCategory !== "string" || !/^[a-z0-9_-]{1,64}$/u.test(scope.businessCategory) ||
      typeof scope.label !== "string" || !scope.label.trim() || scope.label.trim() !== scope.label || /[\r\n]/u.test(scope.label)) return null;
  const label=safeCaseText("offer",scope.label);
  if(!label.ok || label.value !== scope.label) return null;
  if(scope.workAreaLabel!==null){
    if(typeof scope.workAreaLabel!=="string"||!scope.workAreaLabel.trim()||scope.workAreaLabel.trim()!==scope.workAreaLabel) return null;
    const area=safeCaseText("work",scope.workAreaLabel);
    if(!area.ok||area.value!==scope.workAreaLabel) return null;
  }
  return {label:label.value,workAreaLabel:scope.workAreaLabel,revision:scope.revision};
}
const caseCopy = {
  en: {title:"Continue with your saved business",source:"Source: your saved plan",revision:"Version",work:"Work place as you wrote it",unknown:"Not entered",
    note:"These are your own saved details, not verified government information or a finding that a scheme applies. You do not need to type them again. If you want local information, confirm the actual district or town limits. Nothing is sent to official websites.",
    confirm:"Use these saved details",confirmed:"Using the saved plan as context only. Choose the information you want to read.",
    clear:"Stop using these details",held:"Could not confirm the saved plan details for this check. Go back to your plan and choose the current one. No scheme information has been matched."},
  te: {title:"సేవ్ చేసిన వ్యాపార ప్లాన్‌తో కొనసాగండి",source:"మూలం: మీరు సేవ్ చేసిన ప్లాన్",revision:"మార్పు సంఖ్య",work:"మీరు రాసిన పని చేసే చోటు",unknown:"ఇంకా రాయలేదు",
    note:"ఇవి మీరు సేవ్ చేసిన వివరాలు మాత్రమే. ప్రభుత్వం తనిఖీ చేసిన వివరాలు కాదు, మీకు పథకం వస్తుందని కాదు. మళ్లీ టైప్ చేయాల్సిన అవసరం లేదు. స్థానిక సమాచారం కావాలంటే నిజంగా పని చేసే జిల్లా లేదా పట్టణ పరిధిని నిర్ధారించండి. ప్రభుత్వ వెబ్‌సైట్లకు ఏ వివరాలూ పంపం.",
    confirm:"సేవ్ చేసిన ఈ వివరాలు వాడండి",confirmed:"సేవ్ చేసిన ప్లాన్‌ను సమాచారం కోసం మాత్రమే వాడుతున్నాం. ఏ వివరాలు చూడాలో ఎంచుకోండి.",
    clear:"ఈ వివరాలు వాడడం ఆపండి",held:"ఈ తనిఖీకి సేవ్ చేసిన ప్లాన్ వివరాలు నిర్ధారించలేకపోయాం. మీ ప్లాన్‌కు తిరిగి వెళ్లి ఇప్పటి ప్లాన్ ఎంచుకోండి. ఏ పథకం వర్తిస్తుందో నిర్ణయించలేదు."},
  hi: {title:"सेव किए कारोबार के साथ आगे बढ़ें",source:"स्रोत: आपका सेव किया प्लान",revision:"संस्करण",work:"आपने जो काम की जगह लिखी",unknown:"अभी नहीं लिखा",
    note:"ये आपकी खुद की सेव की गई जानकारी है, सरकार से जाँची हुई जानकारी या किसी योजना का फैसला नहीं। दोबारा लिखने की ज़रूरत नहीं। स्थानीय जानकारी के लिए असल ज़िला या नगर सीमा की पुष्टि करें। सरकारी वेबसाइटों पर कोई जानकारी नहीं भेजी जाती।",
    confirm:"ये सेव की हुई जानकारी इस्तेमाल करें",confirmed:"सेव किए प्लान को केवल संदर्भ की तरह इस्तेमाल कर रहे हैं। क्या पढ़ना है चुनें।",
    clear:"इस जानकारी का इस्तेमाल रोकें",held:"इस जाँच के लिए सेव किया प्लान पक्का नहीं हुआ। अपने प्लान पर वापस जाएँ और मौजूदा प्लान चुनें। किसी योजना का मिलान नहीं हुआ।"},
} as const;
type Disclosure = Readonly<{ basis:object; phase:"unconfirmed"|"confirmed"; navVisit:object }>;

export function SchemePublicNavigation({ language, visit, currentVisit, savedCaseScope }: {
  language: Language; visit: object; currentVisit: () => boolean; savedCaseScope?: SavedCaseSchemeScope;
}) {
  const c = copy[language], w = caseCopy[language];
  const hasCase=savedCaseScope!==undefined;
  const context=hasCase?readback(savedCaseScope):null;
  const blank=useMemo<Disclosure>(()=>({basis:{},phase:"unconfirmed",navVisit:{}}),
    [visit,language,hasCase,savedCaseScope?.id,savedCaseScope?.revision,savedCaseScope?.ownerId,savedCaseScope?.ownerGeneration,savedCaseScope?.label,savedCaseScope?.businessCategory,savedCaseScope?.workAreaLabel]);
  const [issued,setIssued]=useState<Disclosure|null>(null);
  const disclosure=issued?.basis===blank.basis?issued:blank;
  const live=useRef<Disclosure|null>(null);
  useLayoutEffect(()=>{live.current=blank;return()=>{live.current=null;}},[blank]);
  const current=()=>live.current===disclosure&&currentVisit();
  function change(phase:Disclosure["phase"]){
    if(!hasCase||!context||!current()||disclosure.phase===phase)return;
    const next={basis:blank.basis,phase,navVisit:{}};
    live.current=next;setIssued(next);
  }
  const show=!hasCase||context!==null&&disclosure.phase==="confirmed";
  const active=()=>current()&&show;
  const childVisit=hasCase?disclosure.navVisit:visit;
  return <section lang={language} data-testid="f05-official-navigation" className="min-w-0 space-y-3 rounded-2xl border border-borderStrong bg-surfaceRaised p-4">
    <h2 className="text-lg font-extrabold text-ink">{c.title}</h2>
    <p role="note">{c.intro}</p>
    {hasCase&&<section data-testid="official-source-saved-case-context" className="space-y-2 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3">
      <h3 className="font-bold text-ink">{w.title}</h3>
      {!context?<p role="status" data-testid="official-source-case-context-held">{w.held}</p>:<>
        <p data-testid="official-source-case-label" className="font-semibold">{w.source}: {context.label}</p>
        <p className="text-sm">{w.revision}: {context.revision}</p>
        <p data-testid="official-source-case-work-area">{w.work}: {context.workAreaLabel??w.unknown}</p>
        <p role="note" className="text-sm">{w.note}</p>
        {disclosure.phase==="confirmed"?<>
          <p role="status" data-testid="official-source-case-confirmed">{w.confirmed}</p>
          <button type="button" data-testid="official-source-case-clear" className="min-h-[48px] rounded-xl border border-borderStrong px-3 font-semibold" onClick={()=>change("unconfirmed")}>{w.clear}</button>
        </>:<button type="button" data-testid="official-source-case-confirm" className="min-h-[48px] rounded-xl border border-primary bg-primarySoft px-3 font-bold text-primary" onClick={()=>change("confirmed")}>{w.confirm}</button>}
      </>}
    </section>}
    {show&&<>
    <SchemeTopicDirectory language={language} visit={childVisit} currentVisit={active} />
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
    <RegionalPublicLinks language={language} visit={childVisit} currentVisit={active} purpose="schemes"
      savedWorkAreaLabel={hasCase?context?.workAreaLabel:undefined} />
    </>}
  </section>;
}
