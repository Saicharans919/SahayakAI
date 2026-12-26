
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { Language } from "../../i18n";
import { safeOfflineText } from "../../offline/privacy";

const copy = {
  en: {
    title: "Plan a paper trial", unknown: "Not sure / leave blank", offer: "What might you offer? (optional)",
    who: "Who might need it?", household: "A household", shop: "A local shop or small business",
    channel: "How might it reach them?", direct: "Direct collection", delivery: "Delivery to the buyer",
    area: "Which area are you thinking of for handover? (optional)",
    optional: "Just the offer or area name. No contact details, addresses, or prices.",
    bad: "Leave out prices, contact details, links or addresses. Short names only.",
    notChecked: "Selling rules and permissions haven’t been checked here. A paper trial does not open paid orders.",
    paper: "Paper trial", pause: "Pause", paused: "Paused. Nothing was started or saved.",
    question: "One buyer question to write on paper",
    basicQuestion: "What would you use this kind of offer for, and what do you use now?",
    shopQuestion: "What is one thing your shop would need from this kind of offer that it doesn’t get today?",
    directQuestion: "If you needed this, what would make collection easy or hard for you?",
    deliveryQuestion: "If you needed this, what would matter most to you about delivery?",
    boundary: "Keep the question on paper for now. Don’t send anything, take orders or spend money. This is not proof of demand.",
    earlier: "Previously saved pilot", asRecorded: "Status as recorded, not approval to sell now.",
    statuses: { active: "Marked active", draft: "Marked draft", completed: "Marked complete", paused: "Marked paused", cancelled: "Marked cancelled" },
    statusUnknown: "Recorded status not understood",
  },
  te: {
    title: "ముందు కాగితంపై ప్రయత్నించండి", unknown: "తెలియదు / ఖాళీగా ఉంచండి", offer: "ఏది అందించాలని అనుకుంటున్నారు? (ఇష్టం ఉంటే)",
    who: "ఇది ఎవరికి అవసరం ఉండొచ్చు?", household: "ఒక కుటుంబానికి", shop: "స్థానిక దుకాణం లేదా చిన్న వ్యాపారానికి",
    channel: "వారి దగ్గరకు ఎలా చేరవచ్చు?", direct: "వారే వచ్చి తీసుకోవడం", delivery: "కొనేవారి దగ్గరకు చేర్చడం",
    area: "అందించడానికి ఏ ప్రాంతం అనుకుంటున్నారు? (ఇష్టం ఉంటే)",
    optional: "అందించే వస్తువు, సేవ లేదా ప్రాంతం పేరు మాత్రమే. సంప్రదింపు వివరాలు, చిరునామా లేదా ధర వద్దు.",
    bad: "ధరలు, సంప్రదింపు వివరాలు, లింకులు, చిరునామాలు వద్దు. చిన్న పేరు మాత్రమే రాయండి.",
    notChecked: "అమ్మకానికి సంబంధించిన నియమాలు, అనుమతులు ఇక్కడ పరిశీలించలేదు. కాగితంపై చేసే ఈ ప్రయత్నంతో చెల్లింపు ఆర్డర్లు మొదలు కావు.",
    paper: "కాగితంపై ప్రయత్నం", pause: "ఆపండి", paused: "ఆపాం. ఏదీ మొదలుపెట్టలేదు, దాచలేదు.",
    question: "కాగితంపై రాసుకోవడానికి కొనేవారిని అడిగే ఒక ప్రశ్న",
    basicQuestion: "ఇలాంటిది మీకు దేనికి ఉపయోగపడుతుంది? ఇప్పుడు దానికి ఏమి వాడుతున్నారు?",
    shopQuestion: "ఇలాంటిది మీ దుకాణానికి ఇస్తే, ఇప్పుడు దొరకని వాటిలో ఏది ముఖ్యంగా కావాలి?",
    directQuestion: "ఇది మీకు అవసరమైతే, వచ్చి తీసుకోవడంలో ఏది సులువుగా లేదా కష్టంగా ఉంటుంది?",
    deliveryQuestion: "ఇది మీకు అవసరమైతే, మీ దగ్గరకు చేర్చేటప్పుడు మీకు ఏది ముఖ్యం?",
    boundary: "ప్రస్తుతానికి ప్రశ్న కాగితంపైనే ఉంచండి. ఏదీ పంపొద్దు, ఆర్డర్లు తీసుకోవద్దు, ఖర్చు చేయొద్దు. ఇది గిరాకీకి ఆధారం కాదు.",
    earlier: "ముందు సేవ్ చేసిన చిన్న ప్రయత్నం", asRecorded: "ఇది అప్పట్లో నమోదు చేసిన స్థితి మాత్రమే. ఇప్పుడు అమ్మడానికి అనుమతి కాదు.",
    statuses: { active: "నడుస్తున్నట్లు నమోదు", draft: "ముసాయిదాగా నమోదు", completed: "పూర్తయినట్లు నమోదు", paused: "ఆపినట్లు నమోదు", cancelled: "రద్దైనట్లు నమోదు" },
    statusUnknown: "నమోదైన స్థితి స్పష్టంగా లేదు",
  },
  hi: {
    title: "काग़ज़ पर छोटा परीक्षण सोचें", unknown: "पता नहीं / खाली छोड़ें", offer: "आप क्या देना चाहेंगे? (ज़रूरी नहीं)",
    who: "इसकी ज़रूरत किसे हो सकती है?", household: "किसी परिवार को", shop: "किसी स्थानीय दुकान या छोटे कारोबार को",
    channel: "यह उनके पास कैसे पहुँचेगा?", direct: "वे ख़ुद आकर लें", delivery: "खरीदार तक पहुँचाना",
    area: "देने के लिए कौन-सा इलाक़ा सोच रहे हैं? (ज़रूरी नहीं)",
    optional: "बस चीज़, सेवा या इलाक़े का नाम। संपर्क, पते या दाम न लिखें।",
    bad: "दाम, संपर्क, लिंक या पते न लिखें। सिर्फ़ छोटा नाम लिखें।",
    notChecked: "बेचने के नियमों और अनुमतियों की यहाँ जाँच नहीं हुई है। काग़ज़ के परीक्षण से पैसे वाले ऑर्डर शुरू नहीं होते।",
    paper: "काग़ज़ पर परीक्षण", pause: "रुकें", paused: "रुक गए। कुछ शुरू या सहेजा नहीं गया।",
    question: "काग़ज़ पर लिखने के लिए खरीदार से पूछने वाला एक सवाल",
    basicQuestion: "ऐसी चीज़ या सेवा आप किस काम के लिए इस्तेमाल करेंगे? उस काम के लिए अभी क्या करते हैं?",
    shopQuestion: "ऐसी चीज़ या सेवा में आपकी दुकान को क्या चाहिए जो अभी नहीं मिलता?",
    directQuestion: "अगर इसकी ज़रूरत हो, तो ख़ुद आकर लेने में क्या आसान या मुश्किल होगा?",
    deliveryQuestion: "अगर इसकी ज़रूरत हो, तो इसे आप तक पहुँचाने में आपके लिए सबसे ज़रूरी बात क्या होगी?",
    boundary: "फ़िलहाल सवाल काग़ज़ पर ही रखें। कुछ न भेजें, ऑर्डर न लें और पैसे न ख़र्च करें। इससे माँग साबित नहीं होती।",
    earlier: "पहले से सहेजा गया छोटा परीक्षण", asRecorded: "यह दर्ज स्थिति है, अभी बेचने की मंज़ूरी नहीं।",
    statuses: { active: "चलता हुआ दर्ज", draft: "मसौदा दर्ज", completed: "पूरा दर्ज", paused: "रुका हुआ दर्ज", cancelled: "रद्द दर्ज" },
    statusUnknown: "दर्ज स्थिति समझ में नहीं आई",
  },
} as const;

function localeFor(language: Language) { return language === "te" || language === "hi" ? language : "en"; }
type Scope = { offer: string; buyer: "" | "household" | "shop"; channel: "" | "direct" | "delivery"; area: string };
const empty = (): Scope => ({ offer: "", buyer: "", channel: "", area: "" });
type ShortText = "offer" | "area";
// No contact-like text, amounts or addresses in this short, app-local readback.
function labelAllowed(value: string) {
  return value.length <= 80 && /^[\p{L}\p{M} .,'’()&-]*$/u.test(value) &&
    !/(?:\bwww\b|\.(?:com|org|net|in)\b)/iu.test(value) &&
    safeOfflineText(value, 80) === value.trim();
}

export function PaperTrial({ language }: { language: Language }) {
  const locale = localeFor(language);
  const c = copy[locale];
  const id = useId();
  const [draft, setDraft] = useState<Scope>(empty);
  const [invalid, setInvalid] = useState<Partial<Record<ShortText, boolean>>>({});
  const hasInvalid = !!invalid.offer || !!invalid.area;
  const [step, setStep] = useState<"paper" | "paused" | null>(null);
  const serial = useRef(0);
  const [revision, setRevision] = useState(0);
  const live = useRef(false);
  useLayoutEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  useEffect(() => {
    const clear = () => {
      setRevision(++serial.current);
      setDraft(empty());
      setInvalid({});
      setStep(null);
    };
    const visibility = () => { if (document.visibilityState !== "visible") clear(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", clear);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", clear);
    };
  }, []);

  function change() {
    if (!live.current || serial.current !== revision || document.visibilityState !== "visible") return false;
    setRevision(++serial.current);
    return true;
  }
  function edit<K extends keyof Scope>(field: K, value: Scope[K]) {
    if (!change()) return;
    const denied = (field === "offer" || field === "area") && !labelAllowed(value);
    setDraft(previous => ({ ...previous, [field]: denied ? "" : value }));
    if (field === "offer" || field === "area") {
      setInvalid(previous => ({ ...previous, [field]: denied }));
    }
    setStep(null);
  }
  function decide(next: "paper" | "paused") {
    if (!change()) return;
    if (next === "paused") {
      setDraft(empty());
      setInvalid({});
    } else if (hasInvalid) return;
    setStep(next);
  }
  const control = "min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2";
  const question = draft.channel === "delivery" ? c.deliveryQuestion : draft.channel === "direct" ? c.directQuestion
    : draft.buyer === "shop" ? c.shopQuestion : c.basicQuestion;
  return <section lang={locale} data-testid="f02-compliance-card" className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
    <h3 className="text-base font-bold text-ink">{c.title}</h3>
    <p data-testid="f02-paper-not-checked" className="text-sm font-semibold text-ink">{c.notChecked}</p>
    <p className="text-sm text-inkMuted">{c.optional}</p>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      {(["offer", "area"] as const).map(field => <div key={field} className="space-y-1">
        <label htmlFor={id + field} className="block text-sm font-semibold">{c[field]}</label>
        <input id={id + field} value={draft[field]} data-testid={"f02-paper-" + field} className={control}
          aria-invalid={invalid[field] ? true : undefined} aria-describedby={invalid[field] ? id + "error" : undefined}
          autoComplete="off" spellCheck={false}
          onChange={event => edit(field, event.currentTarget.value)} />
      </div>)}
      <div className="space-y-1">
        <label htmlFor={id + "buyer"} className="block text-sm font-semibold">{c.who}</label>
        <select id={id + "buyer"} value={draft.buyer} data-testid="f02-paper-buyer" className={control} onChange={event => {
          const value = event.currentTarget.value;
          edit("buyer", value === "shop" || value === "household" ? value : "");
        }}>
          <option value="">{c.unknown}</option><option value="household">{c.household}</option><option value="shop">{c.shop}</option>
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor={id + "channel"} className="block text-sm font-semibold">{c.channel}</label>
        <select id={id + "channel"} value={draft.channel} data-testid="f02-paper-channel" className={control} onChange={event => {
          const value = event.currentTarget.value;
          edit("channel", value === "direct" || value === "delivery" ? value : "");
        }}>
          <option value="">{c.unknown}</option><option value="direct">{c.direct}</option><option value="delivery">{c.delivery}</option>
        </select>
      </div>
    </div>
    {hasInvalid && <p id={id + "error"} role="alert" data-testid="f02-paper-invalid">{c.bad}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" data-testid="f02-paper-choose" disabled={hasInvalid} onClick={() => decide("paper")}
        className="min-h-[48px] rounded-xl bg-primary px-4 py-2 font-semibold text-primaryInk disabled:opacity-50">{c.paper}</button>
      <button type="button" data-testid="f02-paper-pause" onClick={() => decide("paused")}
        className="min-h-[48px] rounded-xl border border-borderStrong px-4 py-2 font-semibold">{c.pause}</button>
    </div>
    {step === "paper" && <div role="status" data-testid="f02-paper-result" className="space-y-1 rounded-xl bg-surfaceSubtle p-3">
      {draft.offer.trim() && <p data-testid="f02-paper-offer-readback">{draft.offer}</p>}
      {draft.area.trim() && <p data-testid="f02-paper-area-readback">{draft.area}</p>}
      <h4 className="font-semibold">{c.question}</h4>
      <p data-testid="f02-paper-question">{question}</p>
      <p>{c.boundary}</p>
    </div>}
    {step === "paused" && <p role="status" data-testid="f02-paper-paused">{c.paused}</p>}
  </section>;
}

export function RecordedPilotStatus({ language, status }: { language: Language; status: string }) {
  const locale = localeFor(language);
  const c = copy[locale];
  const label = status === "active" || status === "draft" || status === "completed" || status === "paused" || status === "cancelled"
    ? c.statuses[status] : c.statusUnknown;
  return <section lang={locale} data-testid="f02-recorded-pilot" className="space-y-1 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
    <h3 className="font-bold">{c.earlier}</h3>
    <p data-testid="f02-recorded-pilot-status">{label}</p>
    <p className="text-sm text-inkMuted">{c.asRecorded}</p>
  </section>;
}

export function paperTrialHeading(language: Language) {
  const locale = localeFor(language);
  return { locale, text: copy[locale].title };
}
