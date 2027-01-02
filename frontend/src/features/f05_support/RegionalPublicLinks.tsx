import { useLayoutEffect, useRef, useState } from "react";

type Language = "en" | "te" | "hi";

// Public directory choices only. These are not civic keys or reviewed evidence.
// Official link-only sources checked 2026-12-29; no authority or permission claim.
const entries = [
  { id: "hyd", en: "Hyderabad district, Telangana", te: "హైదరాబాద్ జిల్లా, తెలంగాణ", hi: "हैदराबाद ज़िला, तेलंगाना", url: "https://hyderabad.telangana.gov.in/economy/" },
  { id: "wgl", en: "Warangal district, Telangana", te: "వరంగల్ జిల్లా, తెలంగాణ", hi: "वारंगल ज़िला, तेलंगाना", url: "https://warangal.telangana.gov.in/industries/" },
  { id: "hnm", en: "Hanumakonda district, Telangana", te: "హనుమకొండ జిల్లా, తెలంగాణ", hi: "हनुमकोंडा ज़िला, तेलंगाना", url: "https://ipass.telangana.gov.in/Industries/keyContacts1.aspx" },
  { id: "vja", en: "Vijayawada Municipal Corporation area, Andhra Pradesh", te: "విజయవాడ నగరపాలక సంస్థ పరిధి, ఆంధ్రప్రదేశ్", hi: "विजयवाड़ा नगर निगम का इलाका, आंध्र प्रदेश", url: "https://vijayawada.cdma.ap.gov.in/ulbprofile/vijayawada/services/" },
  { id: "mkp", en: "Markapur Municipality area, Andhra Pradesh", te: "మార్కాపురం పురపాలక సంఘం పరిధి, ఆంధ్రప్రదేశ్", hi: "मार्कापुर नगरपालिका का इलाका, आंध्र प्रदेश", url: "https://markapur.cdma.ap.gov.in/ulbprofile/markapur/services" },
  { id: "knl", en: "Kurnool district, Andhra Pradesh", te: "కర్నూలు జిల్లా, ఆంధ్రప్రదేశ్", hi: "कर्नूल ज़िला, आंध्र प्रदेश", url: "https://kurnool.ap.gov.in/industries/" },
] as const;
const copy = {
  en: { title: "Find a government website", question: "Where do you actually work? Choose the exact district or municipal area, not where you sell or deliver.", choose: "Choose the work area", unsure: "Not sure or another area", confirm: "This is the area where I work", link: "Open public government page", note: "This is a link to check information, not confirmation of the right office, fees, eligibility or permission. Check with the local authority before going or paying." },
  te: { title: "ప్రభుత్వ వెబ్‌సైట్ చూడండి", question: "మీరు పని చేసేది ఏ జిల్లాలో లేదా ఏ నగర/పురపాలక సంస్థ పరిధిలో? అమ్మే లేదా సరుకు ఇచ్చే చోటు కాదు.", choose: "పని చేసే ప్రాంతం ఎంచుకోండి", unsure: "ఇంకా తెలియదు లేదా వేరే ప్రాంతం", confirm: "నేను పని చేసేది ఈ ప్రాంతంలోనే", link: "ప్రభుత్వ వెబ్‌పేజీ తెరవండి", note: "ఇది వివరాలు తెలుసుకోవడానికి మాత్రమే. సరైన కార్యాలయం, ఫీజు, అర్హత, అనుమతి నిర్ధారణ కాలేదు. వెళ్లే ముందు లేదా డబ్బు ఇచ్చే ముందు స్థానిక అధికారులను అడగండి." },
  hi: { title: "सरकारी वेबसाइट देखें", question: "आप काम किस ज़िले या किस नगर निकाय के इलाके में करते हैं? जहाँ बेचते हैं या सामान पहुँचाते हैं, वह जगह नहीं।", choose: "काम का इलाका चुनें", unsure: "पता नहीं या कोई और इलाका", confirm: "मैं इसी इलाके में काम करता/करती हूँ", link: "सरकारी वेबपेज खोलें", note: "यह सिर्फ़ जानकारी देखने का लिंक है। सही दफ़्तर, शुल्क, पात्रता या अनुमति की पुष्टि नहीं हुई है। जाने या पैसे देने से पहले स्थानीय निकाय से पूछें।" },
} as const;

const markapurEstablishment = { ...entries[4], url: "https://markapur.cdma.ap.gov.in/services" } as const;
// Deliberately separate from the Kurnool *district* directory entry.
const kurnoolCity = { id: "knl-city", en: "Kurnool Municipal Corporation limits", te: "కర్నూలు నగరపాలక సంస్థ పరిధి", hi: "कर्नूल नगर निगम की सीमा", url: "https://kurnool.cdma.ap.gov.in/ulbprofile/kurnool/services/" } as const;
const kurnoolCopy = {
  en: { want: "I want to ask about local permission for this work", ask: "Ask the corporation which office can advise you about your work and premises. This link does not confirm that you need a licence.", link: "Open Kurnool Municipal Corporation services", source: "Source: Kurnool Municipal Corporation services, Andhra Pradesh. Website checked: 2027-01-01." },
  te: { want: "ఈ పనికి స్థానిక అనుమతి గురించి అడగాలి", ask: "మీరు చేసే పని, పని చేసే చోటు గురించి ఏ కార్యాలయంలో అడగాలో నగరపాలక సంస్థను అడగండి. ఈ లింకు ఉందని లైసెన్సు తప్పనిసరి అని కాదు.", link: "కర్నూలు నగరపాలక సంస్థ సేవలు చూడండి", source: "సమాచారం: కర్నూలు నగరపాలక సంస్థ సేవలు, ఆంధ్రప్రదేశ్. వెబ్‌సైట్ చూసిన తేదీ: 2027-01-01." },
  hi: { want: "मुझे इस काम की स्थानीय अनुमति के बारे में पूछना है", ask: "नगर निगम से पूछें कि अपने काम और काम की जगह के बारे में किस दफ़्तर से बात करें। इस लिंक से यह तय नहीं होता कि लाइसेंस चाहिए।", link: "कर्नूल नगर निगम की सेवाएँ देखें", source: "स्रोत: कर्नूल नगर निगम की सेवाएँ, आंध्र प्रदेश। वेबसाइट देखी गई: 2027-01-01." },
} as const;

const establishmentAreas = [
  markapurEstablishment, kurnoolCity,
  ...entries.filter(entry => ["vja", "hyd", "wgl", "hnm"].includes(entry.id)),
] as const;
const districtDirectory = "https://ipass.telangana.gov.in/Industries/keyContacts1.aspx";

const districtCopy = {
  en: {want: "I want to ask the district industries office about starting this work",
    ask: "Find your work district in the directory. Ask: “Which office handles my work location and activity? What should I check before visiting?” A district listing does not confirm municipal permission or support.",
    link: "Open Telangana’s district industries directory", source: "Source: Telangana Industries Department. Website checked: 2027-01-01."},
  te: {want: "ఈ పని మొదలుపెట్టడం గురించి జిల్లా పరిశ్రమల కార్యాలయాన్ని అడగాలి",
    ask: "జాబితాలో మీరు పని చేసే జిల్లాను చూడండి. “నేను ఈ చోట ఈ పని చేస్తాను. ఏ కార్యాలయాన్ని అడగాలి? అక్కడికి వెళ్లే ముందు ఏం తెలుసుకోవాలి?” అని అడగండి. జాబితాలో జిల్లా పేరు ఉన్నంత మాత్రాన అనుమతి లేదా సహాయం లభిస్తుందని కాదు.",
    link: "తెలంగాణ జిల్లా పరిశ్రమల కార్యాలయాల జాబితా చూడండి", source: "సమాచారం: తెలంగాణ పరిశ్రమల శాఖ. వెబ్‌సైట్ చూసిన తేదీ: 2027-01-01."},
  hi: {want: "यह काम शुरू करने के बारे में ज़िला उद्योग कार्यालय से पूछना है",
    ask: "सूची में वह ज़िला देखें जहाँ आप काम करेंगे। पूछें: “मेरे काम और काम की जगह के लिए किस दफ़्तर से बात करूँ? वहाँ जाने से पहले क्या पता करूँ?” सूची में ज़िले का नाम होने से स्थानीय अनुमति या मदद तय नहीं होती।",
    link: "तेलंगाना के ज़िला उद्योग कार्यालयों की सूची देखें", source: "स्रोत: तेलंगाना उद्योग विभाग। वेबसाइट देखी गई: 2027-01-01."},
} as const;
const vijayawadaCopy = {
  en: {...kurnoolCopy.en, link: "Open Vijayawada Municipal Corporation services", source: "Source: Vijayawada Municipal Corporation services, Andhra Pradesh. Website checked: 2027-01-01."},
  te: {...kurnoolCopy.te, link: "విజయవాడ నగరపాలక సంస్థ సేవలు చూడండి", source: "సమాచారం: విజయవాడ నగరపాలక సంస్థ సేవలు, ఆంధ్రప్రదేశ్. వెబ్‌సైట్ చూసిన తేదీ: 2027-01-01."},
  hi: {...kurnoolCopy.hi, link: "विजयवाड़ा नगर निगम की सेवाएँ देखें", source: "स्रोत: विजयवाड़ा नगर निगम की सेवाएँ, आंध्र प्रदेश। वेबसाइट देखी गई: 2027-01-01."},
} as const;

function ScopedInquiry({language, area, current}: {
  language: Language; area: typeof establishmentAreas[number]; current: () => boolean;
}) {
  const kurnool = area.id === "knl-city";
  const municipal = kurnool || area.id === "vja";
  const c = (kurnool ? kurnoolCopy : municipal ? vijayawadaCopy : districtCopy)[language];
  const href = municipal ? area.url : districtDirectory;
  const prefix = kurnool ? "regional-kurnool" : "regional-" + area.id + "-inquiry";
  const [interest, setInterest] = useState<object | null>(null);
  const token = useRef<object | null>(null);
  return <div className="space-y-1">
    <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" className="h-[48px] w-[48px] min-h-[48px] min-w-[48px] shrink-0 cursor-pointer accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" data-testid={prefix + "-choice"} checked={interest !== null}
      onChange={event => {
        if (!current() || token.current !== interest) return;
        token.current = event.currentTarget.checked ? {} : null;
        setInterest(token.current);
      }}/>{c.want}</label>
    {interest && <><p>{c.ask}</p><p data-testid={prefix + "-source"} className="text-sm">{c.source}</p>
      <a href={href} data-testid={prefix + "-link"} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
        className="min-h-[48px] inline-flex items-center font-bold underline"
        onClick={event => { if (!current() || token.current !== interest) event.preventDefault(); }}>{c.link}</a></>}
  </div>;
}
const establishmentCopy = {
  en: { title: "Check before launching (optional)", question: "Where will you actually do the work in this plan? For a municipal question, choose the exact town limits. For a district office, choose the work district, not where you live, sell or deliver. If the work area has changed, edit the plan first.",
    source: "Source: Markapur Municipality, Government of Andhra Pradesh — Trade License services. Website checked: 2026-12-31.",
    ask: "Ask whether your premises and work activity need municipal trade permission before starting. The service page does not establish that you need a licence.",
    unsureAsk: "If your work area is different or unknown, ask the local authority which office and requirements apply before starting.",
    support: "I want to ask about a self-help group or business training",
    supportAsk: "Ask the Andhra Pradesh urban livelihoods department whether there is suitable training or group support near your work area. Local availability and eligibility are not confirmed.",
    supportSource: "Source: AP MEPMA (state urban livelihoods department). Website checked: 2026-12-31.", supportLink: "Open official AP MEPMA information",
    food: "This work includes preparing or selling food", foodAsk: "Check what food-business rules, if any, apply to this activity on the FSSAI website.",
    foodSource: "Source: FSSAI, FoSCoS website. Website checked: 2026-12-31.", foodLink: "Open official food-business information" },
  te: { title: "పని మొదలుపెట్టే ముందు తెలుసుకోండి (మీ ఇష్టం)", question: "ఈ ప్లాన్‌లో మీరు పని చేసేది ఎక్కడ? పట్టణ అనుమతుల కోసం ఆ పట్టణ సంస్థ పరిధిని, జిల్లా కార్యాలయం కోసం పని చేసే జిల్లాను ఎంచుకోండి. మీరు ఉండే చోటు, అమ్మే చోటు లేదా సరుకు ఇచ్చే చోటు కాదు. పని చేసే ప్రాంతం మారితే ముందు ప్లాన్ మార్చండి.",
    source: "సమాచారం: మార్కాపురం పురపాలక సంఘం, ఆంధ్రప్రదేశ్ ప్రభుత్వం — ట్రేడ్ లైసెన్స్ సేవలు. వెబ్‌సైట్ చూసిన తేదీ: 2026-12-31.",
    ask: "ఈ చోట, ఈ పని మొదలుపెట్టడానికి పురపాలక సంఘం అనుమతి అవసరమా అని అడగండి. ఈ వెబ్‌పేజీ చూసినంత మాత్రాన లైసెన్స్ తప్పనిసరి అని కాదు.",
    unsureAsk: "పని చేసే ప్రాంతం వేరైనా, తెలియకపోయినా పని మొదలుపెట్టే ముందు ఏ కార్యాలయంలో అడగాలో, ఏం అవసరమో స్థానిక అధికారులను అడగండి.",
    support: "స్వయం సహాయక సంఘం లేదా వ్యాపార శిక్షణ గురించి తెలుసుకోవాలి",
    supportAsk: "మీరు పని చేసే ప్రాంతానికి దగ్గరలో మీకు సరిపోయే శిక్షణ లేదా సంఘం సహాయం ఉందా అని ఆంధ్రప్రదేశ్ పట్టణ జీవనోపాధి శాఖలో అడగండి. అక్కడ సేవ ఉందో, మీకు అర్హత ఉందో నిర్ధారణ కాలేదు.",
    supportSource: "సమాచారం: ఆంధ్రప్రదేశ్ MEPMA (పట్టణ జీవనోపాధి శాఖ). వెబ్‌సైట్ చూసిన తేదీ: 2026-12-31.", supportLink: "AP MEPMA అధికారిక సమాచారం చూడండి",
    food: "ఈ పనిలో ఆహారం తయారు చేయడం లేదా అమ్మడం ఉంది", foodAsk: "ఈ పనికి ఆహార వ్యాపార నిబంధనలు ఏవైనా వర్తిస్తాయో FSSAI వెబ్‌సైట్‌లో చూడండి.",
    foodSource: "సమాచారం: FSSAI, FoSCoS వెబ్‌సైట్. చూసిన తేదీ: 2026-12-31.", foodLink: "ఆహార వ్యాపారం అధికారిక వివరాలు చూడండి" },
  hi: { title: "काम शुरू करने से पहले जाँचें (ज़रूरी नहीं)", question: "इस प्लान में आप असल में कहाँ काम करेंगे? नगरपालिका से पूछने के लिए उसकी सीमा चुनें। ज़िला दफ़्तर से पूछने के लिए काम का ज़िला चुनें, रहने, बेचने या सामान पहुँचाने की जगह नहीं। अगर काम की जगह बदल गई है तो पहले प्लान बदलें।",
    source: "स्रोत: मार्कापुर नगरपालिका, आंध्र प्रदेश सरकार — ट्रेड लाइसेंस सेवाएँ। वेबसाइट देखी गई: 2026-12-31.",
    ask: "पूछें कि इस जगह और इस काम को शुरू करने से पहले नगरपालिका की व्यापार अनुमति चाहिए या नहीं। इस वेबपेज से यह साबित नहीं होता कि लाइसेंस चाहिए।",
    unsureAsk: "काम का इलाका अलग है या पता नहीं, तो शुरू करने से पहले स्थानीय अधिकारी से पूछें कि किस दफ़्तर में जाना है और क्या ज़रूरी है।",
    support: "मैं स्वयं सहायता समूह या कारोबार की ट्रेनिंग के बारे में पूछना चाहता/चाहती हूँ",
    supportAsk: "आंध्र प्रदेश के शहरी आजीविका विभाग से पूछें कि काम की जगह के पास आपके लिए कोई ट्रेनिंग या समूह की मदद है या नहीं। स्थानीय सेवा और पात्रता की पुष्टि नहीं हुई है।",
    supportSource: "स्रोत: AP MEPMA (राज्य शहरी आजीविका विभाग)। वेबसाइट देखी गई: 2026-12-31.", supportLink: "AP MEPMA की आधिकारिक जानकारी खोलें",
    food: "इस काम में खाना बनाना या बेचना शामिल है", foodAsk: "इस काम पर खाने के कारोबार के कौन से नियम, अगर कोई हैं, लागू होते हैं, FSSAI की वेबसाइट पर जाँचें।",
    foodSource: "स्रोत: FSSAI, FoSCoS वेबसाइट। वेबसाइट देखी गई: 2026-12-31.", foodLink: "खाने के कारोबार की आधिकारिक जानकारी खोलें" },
} as const;

const schemeDirectoryCopy = {
  en: {title: "Find local government websites", question: "Choose exactly where you do this business work, not where you live, sell or deliver. You can choose another or unknown area. Food information is a separate choice."},
  te: {title: "స్థానిక ప్రభుత్వ వెబ్‌సైట్లు చూడండి", question: "మీరు ఈ వ్యాపారం చేసే ప్రాంతాన్ని ఎంచుకోండి. మీరు ఉండే చోటు, అమ్మే చోటు లేదా సరుకు ఇచ్చే చోటు కాదు. తెలియకపోయినా, వేరే ప్రాంతమైనా ఎంచుకోవచ్చు. ఆహార వ్యాపార వివరాలు వేరుగా చూడవచ్చు."},
  hi: {title: "स्थानीय सरकारी वेबसाइटें देखें", question: "जहाँ आप यह कारोबार करते हैं, वही इलाका चुनें, जहाँ रहते हैं, बेचते हैं या सामान पहुँचाते हैं वह नहीं। दूसरा इलाका या पता नहीं भी चुन सकते हैं। खाने के कारोबार की जानकारी अलग से चुनें।"},
} as const;

export function RegionalPublicLinks({language, visit, currentVisit, purpose, savedWorkAreaLabel, openRequest}: {language: Language; visit: object; currentVisit: () => boolean; purpose?: "establishment" | "schemes"; savedWorkAreaLabel?: string | null; openRequest?: object}) {
  const c = copy[language];
  const schemeDirectory = purpose === "schemes";
  const establishment = purpose === "establishment" || schemeDirectory;
  const localCopy = establishmentCopy[language];
  // The Schemes directory also preserves the prior district-only Kurnool
  // information route; it must never be mistaken for its municipal scope.
  const options = schemeDirectory ? [...establishmentAreas, entries[5]] as const : establishment ? establishmentAreas : entries;
  // A full exact menu label from a re-confirmed saved case is only a draft.
  // Never infer a city/district from free text, PIN, partial name or Test label.
  const exactSaved = schemeDirectory && typeof savedWorkAreaLabel==="string"
    ? options.filter(entry=>entry.en===savedWorkAreaLabel||entry.te===savedWorkAreaLabel||entry.hi===savedWorkAreaLabel):[];
  const savedDraft = exactSaved.length===1?exactSaved[0].id:"";
  const savedDraftCopy = {
    en:"Draft choice from the saved work-place label, not a location check. Confirm you actually work here.",
    te:"సేవ్ చేసిన పని చోటు పేరు నుంచి ఎంచుకున్నది మాత్రమే. ప్రాంతాన్ని తనిఖీ చేయలేదు. మీరు నిజంగా ఇక్కడే పని చేస్తారో నిర్ధారించండి.",
    hi:"सेव की गई काम की जगह के नाम से लिया चुनाव है, जगह की जाँच नहीं हुई। पुष्टि करें कि आप सच में यहाँ काम करते हैं।",
  } as const;
  const detailsRef = useRef<HTMLDetailsElement | null>(null);
  const areaRef = useRef<HTMLSelectElement | null>(null), requestSeen = useRef<object | null>(null);
  const [chosen, setChosen] = useState<{id: string}>({id: ""});
  const [confirmed, setConfirmed] = useState<{id: string} | null>(null);
  const live = useRef(false);
  const [food, setFood] = useState<object | null>(null);
  const foodCurrent = useRef<object | null>(null);
  const [support, setSupport] = useState<object | null>(null);
  const supportCurrent = useRef<object | null>(null);
  const currentChoice = useRef(chosen);
  const currentConfirmation = useRef<{id: string} | null>(null);
  const selection = options.find(entry => entry.id === chosen.id);
  const clear = () => {
    const blank = {id: ""}; currentChoice.current = blank; currentConfirmation.current = null;
    foodCurrent.current=null;setFood(null);
    supportCurrent.current=null;setSupport(null);
    setChosen(blank); setConfirmed(null);
  };
  useLayoutEffect(() => {
    live.current = true;
    const blank = {id: savedDraft}; currentChoice.current = blank; currentConfirmation.current = null;
    foodCurrent.current=null;setFood(null);
    supportCurrent.current=null;setSupport(null);
    setChosen(blank); setConfirmed(null);
    return () => { live.current = false; currentConfirmation.current = null; foodCurrent.current=null; supportCurrent.current=null; };
  }, [language, visit, purpose, savedDraft]);
  // An explicit setup-navigation request reveals the existing controls only.
  // It never chooses an area, confirms one, or checks the separate food box.
  useLayoutEffect(() => {
    if (purpose !== "establishment" || !openRequest || requestSeen.current === openRequest || !detailsRef.current) return;
    requestSeen.current = openRequest;
    detailsRef.current.open = true;
    areaRef.current?.focus();
  }, [openRequest, purpose]);
  const active = () => live.current && currentVisit() && (!establishment || detailsRef.current?.open === true);
  const canShow = selection && confirmed === chosen && currentChoice.current === chosen && active();
  const markapur = selection?.id === markapurEstablishment.id;
  const kurnoolDistrict = schemeDirectory && selection?.id === "knl";
  return <details ref={detailsRef} open={schemeDirectory || undefined} data-testid="regional-public-links" className="rounded-xl border border-borderSubtle p-3 space-y-2"
    onToggle={event => { if (!event.currentTarget.open) clear(); }}>
    <summary className="min-h-[48px] font-bold cursor-pointer flex items-center">{schemeDirectory ? schemeDirectoryCopy[language].title : establishment ? localCopy.title : c.title}</summary>
    <p>{schemeDirectory ? schemeDirectoryCopy[language].question : establishment ? localCopy.question : c.question}</p>
    <label className="block space-y-1">{c.choose}
      <select ref={areaRef} data-testid="regional-public-area" className="w-full min-h-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-ink"
        value={chosen.id} onChange={event => {
          if (!active()) return;
          const next = event.currentTarget.value;
          if (next !== "" && next !== "unsure" && !options.some(entry => entry.id === next)) return;
          const draft = {id: next}; currentChoice.current = draft; currentConfirmation.current = null;
          foodCurrent.current=null;setFood(null);
          supportCurrent.current=null;setSupport(null);
          setChosen(draft); setConfirmed(null);
        }}>
        <option value="">{c.choose}</option>
        <option value="unsure">{c.unsure}</option>
        {options.map(entry => <option key={entry.id} value={entry.id}>{entry[language]}</option>)}
      </select>
    </label>
    {savedDraft && chosen.id===savedDraft && !canShow && <p data-testid="regional-saved-work-draft" role="note">{savedDraftCopy[language]}</p>}
    {selection && !canShow && <button type="button" className="min-h-[48px] rounded-xl border border-borderStrong px-3 py-2 font-bold" data-testid="regional-public-confirm"
      onClick={() => { if (active() && currentChoice.current === chosen) {currentConfirmation.current = chosen; setConfirmed(chosen);} }}>{c.confirm}</button>}
    {canShow && establishment && !markapur && !kurnoolDistrict && <ScopedInquiry key={selection.id} area={selection} language={language}
      current={() => active() && currentChoice.current === confirmed && currentConfirmation.current === confirmed}/>}
    {canShow && (!establishment || markapur || kurnoolDistrict) && <>{establishment && markapur && <div className="space-y-1">
      <p className="font-semibold">{localCopy.ask}</p>
      <p data-testid="regional-establishment-source" className="text-sm">{localCopy.source}</p>
    </div>}<p role="note">{c.note}</p>
      <a data-testid="regional-public-link" href={selection.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
        className="min-h-[48px] inline-flex items-center font-bold underline"
        onClick={event => { if (!active() || currentChoice.current !== confirmed || currentConfirmation.current !== confirmed) event.preventDefault(); }}>{c.link}</a>
      {establishment && markapur && <div className="space-y-1 border-t border-borderSubtle pt-2">
        <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" className="h-[48px] w-[48px] min-h-[48px] min-w-[48px] shrink-0 cursor-pointer accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" data-testid="regional-mepma-choice" checked={support !== null}
          onChange={event => {
            if (!active() || currentChoice.current !== confirmed || currentConfirmation.current !== confirmed || supportCurrent.current !== support) return;
            supportCurrent.current=event.currentTarget.checked ? {} : null;setSupport(supportCurrent.current);
          }}/>{localCopy.support}</label>
        {support && <><p>{localCopy.supportAsk}</p><p data-testid="regional-mepma-source" className="text-sm">{localCopy.supportSource}</p>
          <a data-testid="regional-mepma-link" href="https://www.apmepma.gov.in/" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
            className="min-h-[48px] inline-flex items-center font-bold underline"
            onClick={event => { if (!active() || currentChoice.current !== confirmed || currentConfirmation.current !== confirmed || supportCurrent.current !== support) event.preventDefault(); }}>{localCopy.supportLink}</a></>}
      </div>}</>}
      {establishment && chosen.id === "unsure" && <p>{localCopy.unsureAsk}</p>}
      {establishment && <div className="space-y-1 border-t border-borderSubtle pt-2">
        <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" className="h-[48px] w-[48px] min-h-[48px] min-w-[48px] shrink-0 cursor-pointer accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" data-testid="regional-food-choice" checked={food !== null}
          onChange={event => {
            if (!active() || currentChoice.current !== chosen || foodCurrent.current !== food) return;
            foodCurrent.current=event.currentTarget.checked ? {} : null;setFood(foodCurrent.current);
          }}/>{localCopy.food}</label>
        {food && <><p>{localCopy.foodAsk}</p><p className="text-sm">{localCopy.foodSource}</p><p role="note">{c.note}</p>
          <a data-testid="regional-food-link" href="https://foscos.fssai.gov.in/" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
            className="min-h-[48px] inline-flex items-center font-bold underline"
            onClick={event => { if (!active() || currentChoice.current !== chosen || foodCurrent.current !== food) event.preventDefault(); }}>{localCopy.foodLink}</a></>}
      </div>}
  </details>;
}
