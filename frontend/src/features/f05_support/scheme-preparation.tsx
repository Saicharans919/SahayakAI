import { WrittenFinanceTerms } from "./written-finance-terms";
import { useId, useRef, useState } from "react";
import type { Language } from "../../i18n";

const schemePreparationCopy = {
  en: {
    title: "Registration and finance questions",
    intro: "No current rules have been checked for your business. We can't say what applies or whether you qualify.",
    local: "These optional answers stay on this screen. Nothing is sent or saved.",
    region: "Where do you do this work?",
    regionReadback: "Work state you entered",
    shop: "Do you work from a commercial shop?",
    vendor: "Do you sell as a street vendor?",
    unknown: "Not sure / not entered", yes: "Yes", no: "No",
    regions: { andhra: "Andhra Pradesh", telangana: "Telangana", other: "Another state or union territory (not specified)" },
    topic: "What question would you like to prepare?", registration: "Registration", finance: "Finance",
    question: "A question to write down",
    registrationQuestion: "For my kind of work and where I do it, what registration, if any, should I check before starting?",
    financeQuestion: "If I choose to look at finance, what would I pay in total, and what documents would I need to show?",
  },
  te: {
    title: "రిజిస్ట్రేషన్, డబ్బు సాయం గురించి ప్రశ్నలు",
    intro: "మీ వ్యాపారానికి ఇప్పటి నియమాలు ఏవో పరిశీలించలేదు. ఏది వర్తిస్తుందో, మీకు అర్హత ఉందో చెప్పలేం.",
    local: "ఈ సమాధానాలు ఇవ్వడం మీ ఇష్టం. ఇవి ఈ తెరపైనే ఉంటాయి. ఎక్కడికీ పంపం, దాచం.",
    region: "మీరు ఈ పని ఎక్కడ చేస్తారు?",
    regionReadback: "మీరు చెప్పిన పని చేసే రాష్ట్రం",
    shop: "మీరు వ్యాపార దుకాణం నుంచి పని చేస్తారా?",
    vendor: "వీధిలో వస్తువులు అమ్ముతారా?",
    unknown: "తెలియదు / చెప్పలేదు", yes: "అవును", no: "కాదు",
    regions: { andhra: "ఆంధ్రప్రదేశ్", telangana: "తెలంగాణ", other: "మరో రాష్ట్రం లేదా కేంద్ర పాలిత ప్రాంతం (పేరు చెప్పలేదు)" },
    topic: "ఏ విషయం గురించి ప్రశ్న సిద్ధం చేసుకోవాలి?", registration: "రిజిస్ట్రేషన్", finance: "డబ్బు సాయం",
    question: "రాసి పెట్టుకోవడానికి ఒక ప్రశ్న",
    registrationQuestion: "నేను చేసే పనికి, నేను పని చేసే చోట, మొదలుపెట్టే ముందు ఏదైనా రిజిస్ట్రేషన్ కావాలా?",
    financeQuestion: "డబ్బు సాయం గురించి తెలుసుకోవాలనుకుంటే, మొత్తంగా ఎంత చెల్లించాలి, ఏ పత్రాలు చూపించాలి?",
  },
  hi: {
    title: "रजिस्ट्रेशन और पैसों से जुड़े सवाल",
    intro: "आपके काम पर आज कौन-से नियम लागू होते हैं, इसकी जाँच नहीं हुई है। हम नहीं कह सकते कि आप पात्र हैं या नहीं।",
    local: "जवाब देना ज़रूरी नहीं है। जवाब इसी स्क्रीन पर रहते हैं। हम इन्हें भेजते या सहेजते नहीं हैं।",
    region: "आप यह काम कहाँ करते हैं?",
    regionReadback: "काम का राज्य, जैसा आपने बताया",
    shop: "क्या आप दुकान से काम करते हैं?",
    vendor: "क्या आप सड़क पर सामान बेचते हैं?",
    unknown: "पता नहीं / नहीं बताया", yes: "हाँ", no: "नहीं",
    regions: { andhra: "आंध्र प्रदेश", telangana: "तेलंगाना", other: "कोई और राज्य या केंद्र शासित प्रदेश (नाम नहीं बताया)" },
    topic: "किस बारे में सवाल तैयार करना है?", registration: "रजिस्ट्रेशन", finance: "पैसों की व्यवस्था",
    question: "लिखकर रखने के लिए एक सवाल",
    registrationQuestion: "मैं जहाँ और जिस तरह काम करता हूँ, वहाँ शुरू करने से पहले क्या किसी रजिस्ट्रेशन के बारे में पता करना चाहिए?",
    financeQuestion: "अगर मैं पैसों की व्यवस्था के विकल्प देखूँ, तो कुल कितना चुकाना होगा और कौन-से दस्तावेज़ दिखाने होंगे?",
  },
} as const;

type WorkRegion = "unknown" | "andhra" | "telangana" | "other";
type WorkAnswer = "unknown" | "yes" | "no";

function schemeLocale(language: Language) {
  return language === "te" || language === "hi" ? language : "en";
}

export function SchemePreparation({ language, hideAmounts, financeVisit, financeCurrent }: { language: Language; hideAmounts: boolean; financeVisit?: object; financeCurrent?: () => boolean }) {
  const locale = schemeLocale(language);
  const c = schemePreparationCopy[locale];
  const regionId = useId();
  const shopId = useId();
  const vendorId = useId();
  const topicId = useId();
  const [region, setRegion] = useState<WorkRegion>("unknown");
  const [shop, setShop] = useState<WorkAnswer>("unknown");
  const [vendor, setVendor] = useState<WorkAnswer>("unknown");
  const [topic, setTopic] = useState<"registration" | "finance">("registration");
  const topicEpoch = useRef(0);
  const [topicVisit, setTopicVisit] = useState(0);
  const selectClass = "min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink";

  function answer(raw: string): WorkAnswer {
    return raw === "yes" || raw === "no" ? raw : "unknown";
  }
  function fact(id: string, field: "shop" | "vendor", value: WorkAnswer, setValue: (v: WorkAnswer) => void) {
    return <div className="space-y-1">
      <label className="block font-semibold" htmlFor={id}>{c[field]}</label>
      <select className={selectClass} id={id} data-testid={`f05-scheme-${field}`} value={value}
        onChange={event => setValue(answer(event.currentTarget.value))}>
        <option value="unknown">{c.unknown}</option>
        <option value="yes">{c.yes}</option>
        <option value="no">{c.no}</option>
      </select>
    </div>;
  }

  return <section data-testid="f05-scheme-preparation" lang={locale}
    className="min-w-0 space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
    <p data-testid="f05-scheme-not-checked" className="font-semibold text-ink">{c.intro}</p>
    {!hideAmounts && <>
      <p className="text-sm text-inkMuted">{c.local}</p>
      <div className="space-y-1">
        <label className="block font-semibold" htmlFor={regionId}>{c.region}</label>
        <select id={regionId} data-testid="f05-scheme-region" className={selectClass} value={region}
          onChange={event => {
            const value = event.currentTarget.value;
            setRegion(value === "andhra" || value === "telangana" || value === "other" ? value : "unknown");
          }}>
          <option value="unknown">{c.unknown}</option>
          <option value="andhra">{c.regions.andhra}</option>
          <option value="telangana">{c.regions.telangana}</option>
          <option value="other">{c.regions.other}</option>
        </select>
        <p data-testid="f05-scheme-region-entered" className="text-sm text-inkMuted">
          {c.regionReadback}: {region === "unknown" ? c.unknown : c.regions[region]}
        </p>
      </div>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        {fact(shopId, "shop", shop, setShop)}
        {fact(vendorId, "vendor", vendor, setVendor)}
      </div>
      <div className="space-y-1">
        <label className="block font-semibold" htmlFor={topicId}>{c.topic}</label>
        <select id={topicId} data-testid="f05-scheme-topic" className={selectClass} value={topic}
          onChange={event => {
            const next = event.currentTarget.value === "finance" ? "finance" : "registration";
            if (next !== topic) { setTopicVisit(++topicEpoch.current); setTopic(next); }
          }}>
          <option value="registration">{c.registration}</option>
          <option value="finance">{c.finance}</option>
        </select>
      </div>
    </>}
    <div className="space-y-1 rounded-xl bg-surfaceSubtle p-3.5">
      <h2 className="font-bold text-ink">{c.question}</h2>
      <p data-testid="f05-scheme-question">{topic === "registration" ? c.registrationQuestion : c.financeQuestion}</p>
    </div>
    {topic === "finance" && !hideAmounts && financeVisit && financeCurrent &&
      <WrittenFinanceTerms key={topicVisit} locale={locale} visit={financeVisit}
        current={() => topicEpoch.current === topicVisit && financeCurrent()} />}
  </section>;
}

export function localSchemeHeading(language: Language) {
  const locale = schemeLocale(language);
  return { locale, text: schemePreparationCopy[locale].title };
}
