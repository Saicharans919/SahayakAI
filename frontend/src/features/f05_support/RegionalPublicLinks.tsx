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
const establishmentCopy = {
  en: { title: "Check before launching (optional)", question: "For this plan, is the actual work inside Markapur municipal limits? Choose the work area, not where you sell or deliver. If your work area differs from this plan, edit the plan first.",
    source: "Source: Markapur Municipality, Government of Andhra Pradesh — Trade License services. Website checked: 2026-12-31.",
    ask: "Ask whether your premises and work activity need municipal trade permission before starting. The service page does not establish that you need a licence.",
    unsureAsk: "If your work area is different or unknown, ask the local authority which office and requirements apply before starting.",
    support: "I want to ask about a self-help group or business training",
    supportAsk: "Ask the Andhra Pradesh urban livelihoods department whether there is suitable training or group support near your work area. Local availability and eligibility are not confirmed.",
    supportSource: "Source: AP MEPMA (state urban livelihoods department). Website checked: 2026-12-31.", supportLink: "Open official AP MEPMA information",
    food: "This work includes preparing or selling food", foodAsk: "Check what food-business rules, if any, apply to this activity on the FSSAI website.",
    foodSource: "Source: FSSAI, FoSCoS website. Website checked: 2026-12-31.", foodLink: "Open official food-business information" },
  te: { title: "పని మొదలుపెట్టే ముందు తెలుసుకోండి (మీ ఇష్టం)", question: "ఈ ప్లాన్‌లో పని చేసేది నిజంగా మార్కాపురం పురపాలక సంఘం పరిధిలోనేనా? అమ్మే చోటు, సరుకు ఇచ్చే చోటు కాదు. పని చేసే ప్రాంతం ప్లాన్‌లో చెప్పిన దానికి వేరైతే ముందు ప్లాన్ మార్చండి.",
    source: "సమాచారం: మార్కాపురం పురపాలక సంఘం, ఆంధ్రప్రదేశ్ ప్రభుత్వం — ట్రేడ్ లైసెన్స్ సేవలు. వెబ్‌సైట్ చూసిన తేదీ: 2026-12-31.",
    ask: "ఈ చోట, ఈ పని మొదలుపెట్టడానికి పురపాలక సంఘం అనుమతి అవసరమా అని అడగండి. ఈ వెబ్‌పేజీ చూసినంత మాత్రాన లైసెన్స్ తప్పనిసరి అని కాదు.",
    unsureAsk: "పని చేసే ప్రాంతం వేరైనా, తెలియకపోయినా పని మొదలుపెట్టే ముందు ఏ కార్యాలయంలో అడగాలో, ఏం అవసరమో స్థానిక అధికారులను అడగండి.",
    support: "స్వయం సహాయక సంఘం లేదా వ్యాపార శిక్షణ గురించి తెలుసుకోవాలి",
    supportAsk: "మీరు పని చేసే ప్రాంతానికి దగ్గరలో మీకు సరిపోయే శిక్షణ లేదా సంఘం సహాయం ఉందా అని ఆంధ్రప్రదేశ్ పట్టణ జీవనోపాధి శాఖలో అడగండి. అక్కడ సేవ ఉందో, మీకు అర్హత ఉందో నిర్ధారణ కాలేదు.",
    supportSource: "సమాచారం: ఆంధ్రప్రదేశ్ MEPMA (పట్టణ జీవనోపాధి శాఖ). వెబ్‌సైట్ చూసిన తేదీ: 2026-12-31.", supportLink: "AP MEPMA అధికారిక సమాచారం చూడండి",
    food: "ఈ పనిలో ఆహారం తయారు చేయడం లేదా అమ్మడం ఉంది", foodAsk: "ఈ పనికి ఆహార వ్యాపార నిబంధనలు ఏవైనా వర్తిస్తాయో FSSAI వెబ్‌సైట్‌లో చూడండి.",
    foodSource: "సమాచారం: FSSAI, FoSCoS వెబ్‌సైట్. చూసిన తేదీ: 2026-12-31.", foodLink: "ఆహార వ్యాపారం అధికారిక వివరాలు చూడండి" },
  hi: { title: "काम शुरू करने से पहले जाँचें (ज़रूरी नहीं)", question: "इस प्लान में काम करने की जगह सच में मार्कापुर नगरपालिका की सीमा के अंदर है? जहाँ बेचते हैं या सामान पहुँचाते हैं, वह जगह नहीं। अगर काम की जगह प्लान से अलग है तो पहले प्लान बदलें।",
    source: "स्रोत: मार्कापुर नगरपालिका, आंध्र प्रदेश सरकार — ट्रेड लाइसेंस सेवाएँ। वेबसाइट देखी गई: 2026-12-31.",
    ask: "पूछें कि इस जगह और इस काम को शुरू करने से पहले नगरपालिका की व्यापार अनुमति चाहिए या नहीं। इस वेबपेज से यह साबित नहीं होता कि लाइसेंस चाहिए।",
    unsureAsk: "काम का इलाका अलग है या पता नहीं, तो शुरू करने से पहले स्थानीय अधिकारी से पूछें कि किस दफ़्तर में जाना है और क्या ज़रूरी है।",
    support: "मैं स्वयं सहायता समूह या कारोबार की ट्रेनिंग के बारे में पूछना चाहता/चाहती हूँ",
    supportAsk: "आंध्र प्रदेश के शहरी आजीविका विभाग से पूछें कि काम की जगह के पास आपके लिए कोई ट्रेनिंग या समूह की मदद है या नहीं। स्थानीय सेवा और पात्रता की पुष्टि नहीं हुई है।",
    supportSource: "स्रोत: AP MEPMA (राज्य शहरी आजीविका विभाग)। वेबसाइट देखी गई: 2026-12-31.", supportLink: "AP MEPMA की आधिकारिक जानकारी खोलें",
    food: "इस काम में खाना बनाना या बेचना शामिल है", foodAsk: "इस काम पर खाने के कारोबार के कौन से नियम, अगर कोई हैं, लागू होते हैं, FSSAI की वेबसाइट पर जाँचें।",
    foodSource: "स्रोत: FSSAI, FoSCoS वेबसाइट। वेबसाइट देखी गई: 2026-12-31.", foodLink: "खाने के कारोबार की आधिकारिक जानकारी खोलें" },
} as const;

export function RegionalPublicLinks({language, visit, currentVisit, purpose}: {language: Language; visit: object; currentVisit: () => boolean; purpose?: "establishment"}) {
  const c = copy[language];
  const establishment = purpose === "establishment";
  const localCopy = establishmentCopy[language];
  const options = establishment ? [markapurEstablishment] : entries;
  const detailsRef = useRef<HTMLDetailsElement | null>(null);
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
    const blank = {id: ""}; currentChoice.current = blank; currentConfirmation.current = null;
    foodCurrent.current=null;setFood(null);
    supportCurrent.current=null;setSupport(null);
    setChosen(blank); setConfirmed(null);
    return () => { live.current = false; currentConfirmation.current = null; foodCurrent.current=null; supportCurrent.current=null; };
  }, [language, visit, purpose]);
  const active = () => live.current && currentVisit() && (!establishment || detailsRef.current?.open === true);
  const canShow = selection && confirmed === chosen && currentChoice.current === chosen && active();
  return <details ref={detailsRef} data-testid="regional-public-links" className="rounded-xl border border-borderSubtle p-3 space-y-2"
    onToggle={event => { if (!event.currentTarget.open) clear(); }}>
    <summary className="min-h-[48px] font-bold cursor-pointer flex items-center">{establishment ? localCopy.title : c.title}</summary>
    <p>{establishment ? localCopy.question : c.question}</p>
    <label className="block space-y-1">{c.choose}
      <select data-testid="regional-public-area" className="w-full min-h-[48px] rounded-xl border border-borderStrong px-3 py-2"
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
    {selection && !canShow && <button type="button" className="min-h-[48px] rounded-xl border border-borderStrong px-3 py-2 font-bold" data-testid="regional-public-confirm"
      onClick={() => { if (active() && currentChoice.current === chosen) {currentConfirmation.current = chosen; setConfirmed(chosen);} }}>{c.confirm}</button>}
    {canShow && <>{establishment && <div className="space-y-1">
      <p className="font-semibold">{localCopy.ask}</p>
      <p data-testid="regional-establishment-source" className="text-sm">{localCopy.source}</p>
    </div>}<p role="note">{c.note}</p>
      <a data-testid="regional-public-link" href={selection.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
        className="min-h-[48px] inline-flex items-center font-bold underline"
        onClick={event => { if (!active() || currentChoice.current !== confirmed || currentConfirmation.current !== confirmed) event.preventDefault(); }}>{c.link}</a>
      {establishment && <div className="space-y-1 border-t border-borderSubtle pt-2">
        <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid="regional-mepma-choice" checked={support !== null}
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
        <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid="regional-food-choice" checked={food !== null}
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
