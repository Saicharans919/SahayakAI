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

export function RegionalPublicLinks({language, visit, currentVisit}: {language: Language; visit: object; currentVisit: () => boolean}) {
  const c = copy[language];
  const [chosen, setChosen] = useState<{id: string}>({id: ""});
  const [confirmed, setConfirmed] = useState<{id: string} | null>(null);
  const live = useRef(false);
  const currentChoice = useRef(chosen);
  const currentConfirmation = useRef<{id: string} | null>(null);
  const selection = entries.find(entry => entry.id === chosen.id);
  const clear = () => {
    const blank = {id: ""}; currentChoice.current = blank; currentConfirmation.current = null;
    setChosen(blank); setConfirmed(null);
  };
  useLayoutEffect(() => {
    live.current = true;
    const blank = {id: ""}; currentChoice.current = blank; currentConfirmation.current = null;
    setChosen(blank); setConfirmed(null);
    return () => { live.current = false; currentConfirmation.current = null; };
  }, [language, visit]);
  const active = () => live.current && currentVisit();
  const canShow = selection && confirmed === chosen && currentChoice.current === chosen && active();
  return <details data-testid="regional-public-links" className="rounded-xl border border-borderSubtle p-3 space-y-2"
    onToggle={event => { if (!event.currentTarget.open) clear(); }}>
    <summary className="min-h-[48px] font-bold cursor-pointer flex items-center">{c.title}</summary>
    <p>{c.question}</p>
    <label className="block space-y-1">{c.choose}
      <select data-testid="regional-public-area" className="w-full min-h-[48px] rounded-xl border border-borderStrong px-3 py-2"
        value={chosen.id} onChange={event => {
          if (!active()) return;
          const next = event.currentTarget.value;
          if (next !== "" && next !== "unsure" && !entries.some(entry => entry.id === next)) return;
          const draft = {id: next}; currentChoice.current = draft; currentConfirmation.current = null;
          setChosen(draft); setConfirmed(null);
        }}>
        <option value="">{c.choose}</option>
        <option value="unsure">{c.unsure}</option>
        {entries.map(entry => <option key={entry.id} value={entry.id}>{entry[language]}</option>)}
      </select>
    </label>
    {selection && !canShow && <button type="button" className="min-h-[48px] rounded-xl border border-borderStrong px-3 py-2 font-bold" data-testid="regional-public-confirm"
      onClick={() => { if (active() && currentChoice.current === chosen) {currentConfirmation.current = chosen; setConfirmed(chosen);} }}>{c.confirm}</button>}
    {canShow && <><p role="note">{c.note}</p>
      <a data-testid="regional-public-link" href={selection.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
        className="min-h-[48px] inline-flex items-center font-bold underline"
        onClick={event => { if (!active() || currentChoice.current !== confirmed || currentConfirmation.current !== confirmed) event.preventDefault(); }}>{c.link}</a></>}
  </details>;
}
