import { useLayoutEffect, useMemo, useRef, useState } from "react";

type Language = "en" | "te" | "hi";
type Topic = "micro" | "street" | "other";

// Fixed, public, link-only references. No official text, rule conditions,
// programme availability, entitlement or benefits copied into the product.
// The user's selected topic is a question, not a screened eligibility result.
// Sources opened/read as public references 2027-01-02:
// Udyam information page; live MSME ESDP programme information page;
// India Code's live Street Vendors Act (2014) details page; MoHUA's 27 Aug 2026 PIB release.
// Dates identify a publication or Act year, not current rule verification.
const urls = {
  udyam: "https://udyamregistration.gov.in/Important.aspx",
  esdp: "https://www.msme.gov.in/offerings/schemes-and-services/details/entrepreneurship-and-skill-development-programs-gzMxMTMtQWa",
  vending: "https://indiacode.gov.in/act/46b66bc7-71fa-4675-ad77-372ac3ef875e/details",
  svanidhi: "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2303797&lang=2&reg=48",
} as const;
type Card = keyof typeof urls;

const copy = {
  en: {
    title: "Start with your kind of work",
    choose: "What would you like to read about?",
    note: "These are official information references, not a list of schemes you qualify for. Ask the authority about current local rules, eligibility and availability. Your choices stay on this screen.",
    micro: "Starting or running a small business: registration or training",
    street: "I sell or plan to sell at a street or public place",
    other: "Another kind of work, or not sure",
    noChoice: "Choose one topic to see information and questions to ask.",
    otherNote: "We have no specific information card for this choice. You can browse the official websites below or ask your local authority.",
    borrow: "I also want to read about borrowing (optional)",
    clear: "Clear my choice",
    ask: "What to ask",
    source: "Official source",
    link: "Open official information",
    cards: {
      udyam: {title: "Udyam registration", source: "Ministry of MSME — Udyam information page",
        ask: "For the work I do, is Udyam relevant? What details or documents should I check, and are there separate local permissions to ask about?"},
      esdp: {title: "Entrepreneurship and Skill Development Programme (ESDP)", source: "Ministry of MSME — official ESDP programme information page",
        ask: "Is there training for my kind of work near my area? Who can attend, when and where is it held, and what would it cost?"},
      vending: {title: "Street Vendors Act, 2014 (Act information)", source: "India Code — official Act details, Act 7 of 2014",
        ask: "At the place where I actually vend, which current local rules, authority and papers should I check? Do I need to ask about any local permission before starting?"},
      svanidhi: {title: "PM SVANidhi — borrowing information", source: "Ministry of Housing and Urban Affairs — PIB release, 27 August 2026",
        ask: "Before I consider borrowing, does the scheme currently cover the place where I actually vend? What evidence should I show, and what would the total repayment, due dates and charges be?"}
    }
  },
  te: {
    title: "మీరు చేసే పని నుంచి మొదలుపెట్టండి",
    choose: "దేని గురించి తెలుసుకోవాలనుకుంటున్నారు?",
    note: "ఇవి అధికారిక సమాచారం ఉన్న లింకులు మాత్రమే. మీకు ఈ పథకాలు వస్తాయని కాదు. ఇప్పటి స్థానిక నియమాలు, అర్హత, అందుబాటు గురించి అధికారులను అడగండి. మీరు ఎంచుకున్న వివరాలు ఈ తెరపైనే ఉంటాయి.",
    micro: "చిన్న వ్యాపారం మొదలుపెట్టడం లేదా నడపడం: రిజిస్ట్రేషన్, శిక్షణ",
    street: "రోడ్డు పక్కన లేదా బహిరంగ ప్రదేశంలో అమ్ముతాను లేదా అమ్మాలనుకుంటున్నాను",
    other: "వేరే పని లేదా ఇంకా తెలియదు",
    noChoice: "సమాచారం, అడగాల్సిన ప్రశ్నలు చూడడానికి ఒక విషయం ఎంచుకోండి.",
    otherNote: "ఈ ఎంపిక కోసం ప్రత్యేక సమాచారం లేదు. కింద ఉన్న ప్రభుత్వ వెబ్‌సైట్లు చూడవచ్చు లేదా స్థానిక అధికారులను అడగవచ్చు.",
    borrow: "రుణం గురించి కూడా తెలుసుకోవాలనుకుంటున్నాను (మీ ఇష్టం)",
    clear: "నా ఎంపిక తీసేయండి",
    ask: "ఏం అడగాలి",
    source: "అధికారిక సమాచారం",
    link: "ప్రభుత్వ సమాచారం తెరవండి",
    cards: {
      udyam: {title: "Udyam (ఉద్యమ్) రిజిస్ట్రేషన్", source: "MSME మంత్రిత్వ శాఖ — ఉద్యమ్ సమాచారం",
        ask: "నేను చేసే పనికి ఉద్యమ్ రిజిస్ట్రేషన్ ఉపయోగపడుతుందా? ఏ వివరాలు, పత్రాలు చూడాలి? స్థానికంగా వేరే అనుమతుల గురించి అడగాలా?"},
      esdp: {title: "ESDP (వ్యాపారం, నైపుణ్య శిక్షణ కార్యక్రమం)", source: "MSME మంత్రిత్వ శాఖ — ESDP కార్యక్రమం అధికారిక సమాచారం",
        ask: "నేను చేసే పనికి నా ప్రాంతం దగ్గర శిక్షణ ఉందా? ఎవరు చేరవచ్చు? ఎప్పుడు, ఎక్కడ ఉంటుంది? ఎంత ఖర్చు అవుతుంది?"},
      vending: {title: "వీధి వ్యాపారుల చట్టం, 2014 (చట్టం వివరాలు)", source: "India Code — 2014 నాటి చట్టం 7, అధికారిక వివరాలు",
        ask: "నేను నిజంగా అమ్మే చోట ఇప్పటి స్థానిక నియమాలు ఏమిటి? ఏ కార్యాలయాన్ని అడగాలి, ఏ పత్రాలు చూడాలి? పని మొదలుపెట్టే ముందు ఏదైనా అనుమతి గురించి అడగాలా?"},
      svanidhi: {title: "PM SVANidhi — రుణ సమాచారం", source: "గృహ నిర్మాణం, పట్టణ వ్యవహారాల మంత్రిత్వ శాఖ — PIB ప్రకటన, 27 ఆగస్టు 2026",
        ask: "రుణం గురించి ఆలోచించే ముందు, నేను నిజంగా అమ్మే చోట ఈ పథకం ప్రస్తుతం ఉందా? ఏ ఆధారాలు చూపాలి? రుణం తీసుకుంటే మొత్తంగా ఎంత చెల్లించాలి, గడువులు, ఖర్చులు ఏమిటి?"}
    }
  },
  hi: {
    title: "आपके काम से शुरुआत करें",
    choose: "किस बारे में जानकारी चाहिए?",
    note: "ये सिर्फ़ सरकारी जानकारी के लिंक हैं, उन योजनाओं की सूची नहीं जिनके लिए आप पात्र हैं। मौजूदा स्थानीय नियम, पात्रता और उपलब्धता संबंधित अधिकारी से पूछें। आपके चुनाव इसी स्क्रीन पर रहते हैं।",
    micro: "छोटा कारोबार शुरू करना या चलाना: रजिस्ट्रेशन या ट्रेनिंग",
    street: "मैं सड़क या सार्वजनिक जगह पर बेचता/बेचती हूँ या बेचना चाहता/चाहती हूँ",
    other: "कोई दूसरा काम या अभी पता नहीं",
    noChoice: "जानकारी और पूछने वाले सवाल देखने के लिए एक विषय चुनें।",
    otherNote: "इस चुनाव के लिए हमारे पास कोई खास जानकारी नहीं है। नीचे सरकारी वेबसाइटें देखें या स्थानीय अधिकारी से पूछें।",
    borrow: "मैं कर्ज़ के बारे में भी जानना चाहता/चाहती हूँ (ज़रूरी नहीं)",
    clear: "मेरा चुनाव हटाएँ",
    ask: "क्या पूछें",
    source: "सरकारी स्रोत",
    link: "सरकारी जानकारी खोलें",
    cards: {
      udyam: {title: "उद्यम रजिस्ट्रेशन (Udyam)", source: "MSME मंत्रालय — उद्यम जानकारी वाला पेज",
        ask: "मेरे काम के लिए उद्यम रजिस्ट्रेशन उपयोगी है क्या? कौन-सी जानकारी या कागज़ देखने हैं? क्या अलग से स्थानीय अनुमति के बारे में भी पूछना है?"},
      esdp: {title: "ESDP (कारोबार और कौशल प्रशिक्षण कार्यक्रम)", source: "MSME मंत्रालय — ESDP कार्यक्रम की सरकारी जानकारी",
        ask: "मेरे काम के लिए पास में ट्रेनिंग है क्या? कौन आ सकता है? कब, कहाँ होगी और कितना खर्च होगा?"},
      vending: {title: "पथ विक्रेता अधिनियम, 2014 (कानून की जानकारी)", source: "India Code — 2014 का अधिनियम 7, सरकारी जानकारी",
        ask: "मैं जिस जगह असल में सामान बेचता/बेचती हूँ, वहाँ मौजूदा स्थानीय नियम, दफ़्तर और कागज़ कौन से हैं? शुरू करने से पहले किसी स्थानीय अनुमति के बारे में पूछना है क्या?"},
      svanidhi: {title: "PM SVANidhi — कर्ज़ की जानकारी", source: "आवासन और शहरी कार्य मंत्रालय — PIB विज्ञप्ति, 27 अगस्त 2026",
        ask: "कर्ज़ लेने पर विचार करने से पहले, मैं जिस जगह असल में बेचता/बेचती हूँ वहाँ यह योजना अभी उपलब्ध है क्या? कौन सा प्रमाण दिखाना होगा? कर्ज़ लेने पर कुल भुगतान, किस्त की तारीखें और शुल्क क्या होंगे?"}
    }
  },
} as const;

type Choice = { scope: object; topic: Topic | null; borrow: boolean };

export function SchemeTopicDirectory({language, visit, currentVisit}: {
  language: Language; visit: object; currentVisit: () => boolean;
}) {
  const c=copy[language];
  const blank=useMemo<Choice>(()=>({scope:{},topic:null,borrow:false}),[language,visit]);
  const [issued,setIssued]=useState<Choice | null>(null);
  const choice=issued?.scope===blank.scope?issued:blank;
  const live=useRef<Choice | null>(null);
  useLayoutEffect(()=>{
    live.current=blank;
    return ()=>{live.current=null;};
  },[blank]);
  const active=()=>currentVisit()&&live.current===choice;
  function select(topic: Topic | null) {
    if(!active()||topic===choice.topic)return;
    const next={...blank,topic,borrow:false};
    live.current=next;setIssued(next);
  }
  function borrowing(value: boolean) {
    if(!active()||choice.topic!=="street"||value===choice.borrow)return;
    const next={...choice,borrow:value};
    live.current=next;setIssued(next);
  }
  const card=(id:Card)=><article key={id} data-testid={"official-source-card-"+id} className="min-w-0 space-y-2 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3">
    <h4 className="font-bold text-ink">{c.cards[id].title}</h4>
    <p data-testid={"official-source-provenance-"+id} className="text-sm text-inkMuted">{c.source}: {c.cards[id].source}</p>
    <p data-testid={"official-source-ask-"+id}><strong>{c.ask}: </strong>{c.cards[id].ask}</p>
    <a data-testid={"official-source-link-"+id} href={urls[id]} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
      onClick={event=>{if(!active())event.preventDefault();}}
      className="inline-flex min-h-[48px] items-center break-words font-bold text-primary underline">{c.link}</a>
  </article>;
  return <section data-testid="official-source-topic-directory" lang={language} className="min-w-0 space-y-3 rounded-xl border border-borderSubtle p-3">
    <h3 className="font-extrabold text-ink">{c.title}</h3>
    <p role="note" className="text-sm">{c.note}</p>
    <fieldset className="grid min-w-0 gap-2">
      <legend className="font-semibold">{c.choose}</legend>
      {(["micro","street","other"] as const).map(topic=><button key={topic} type="button"
        data-testid={"official-source-topic-"+topic} aria-pressed={choice.topic===topic} onClick={()=>select(topic)}
        className={"min-h-[48px] rounded-xl border px-3 py-2 text-left font-semibold "+(choice.topic===topic?"border-primary bg-primarySoft text-primary":"border-borderStrong bg-surfaceRaised text-ink")}>{c[topic]}</button>)}
    </fieldset>
    {choice.topic===null&&<p role="status">{c.noChoice}</p>}
    {choice.topic==="other"&&<p role="status" data-testid="official-source-topic-no-match">{c.otherNote}</p>}
    {choice.topic==="micro"&&<div className="grid min-w-0 gap-2 sm:grid-cols-2">{card("udyam")}{card("esdp")}</div>}
    {choice.topic==="street"&&<div className="space-y-2">
      {card("vending")}
      <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" className="h-[48px] w-[48px] min-h-[48px] min-w-[48px] shrink-0 cursor-pointer accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" data-testid="official-source-street-borrowing"
        checked={choice.borrow} onChange={event=>borrowing(event.currentTarget.checked)}/>{c.borrow}</label>
      {choice.borrow&&card("svanidhi")}
    </div>}
    {choice.topic!==null&&<button type="button" data-testid="official-source-topic-clear" onClick={()=>select(null)}
      className="min-h-[48px] rounded-xl border border-borderStrong px-3 py-2 font-semibold text-ink">{c.clear}</button>}
  </section>;
}
