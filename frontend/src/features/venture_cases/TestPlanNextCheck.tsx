import { RegionalPublicLinks } from "../f05_support/RegionalPublicLinks";
import type { VentureCaseResponse } from "../../api/client";
import { exactPlanReadback, planBody } from "../founder_local_journey/auth-test-plan-handoff";

type Locale = "en" | "te" | "hi";
const copy = {
  en: {
    title: "One thing to check next",
    boundary: "This is a suggested paper check for your Test plan, not a finding about customers, permission or an AI prediction. No money, order or contact is recorded.",
    work: "Choose a place where you could do this work. Ask the person responsible for the space if it can be used, without renting it or buying anything.",
    sell: "Choose one place where you could meet a customer. Ask what they currently use and what they have trouble getting. Do not promise a sale.",
    channel: "Ask a potential buyer how they would normally buy this: in person, by phone, or online. Do not assume a selling app is available.",
    buyer: "Ask one possible customer what they need, how they get it now, and when they would need your offer. Note the answer on paper without names or phone numbers.",
    repeat: "If you already have a customer, ask why they choose this work and what would make them return. Note the answer on paper without names or phone numbers.",
    offer: "For your planned work", place: "Selling place you stated",
  },
  te: {
    title: "తర్వాత తెలుసుకోవాల్సిన ఒక విషయం",
    boundary: "ఇది మీ టెస్ట్ ప్లాన్ కోసం కాగితం మీద చేసుకునే సూచన మాత్రమే. కొనేవారి స్పందన, అనుమతి లేదా ఏఐ అంచనా కాదు. డబ్బు, ఆర్డర్, ఫోన్ వివరాలు నమోదు కావు.",
    work: "ఈ పని ఎక్కడ చేయవచ్చో చూడండి. అద్దెకు తీసుకోకుండా, ఏదీ కొనకుండా, ఆ చోటును వాడుకోవచ్చో అక్కడి బాధ్యత గల వ్యక్తిని అడగండి.",
    sell: "ఒక కొనేవారిని కలిసే చోటు ఎంచుకోండి. వాళ్లు ఇప్పుడు ఏది వాడుతున్నారు, ఏది దొరకడం కష్టమో అడగండి. అమ్ముతానని మాట ఇవ్వొద్దు.",
    channel: "కొనేవారు సాధారణంగా ఎలా కొంటారో అడగండి: నేరుగా, ఫోన్‌లో లేదా ఆన్‌లైన్‌లోనా? అమ్మే యాప్ అక్కడ ఉందని ఊహించొద్దు.",
    buyer: "కొనే అవకాశం ఉన్న ఒకరిని అడగండి: ఏది కావాలి, ఇప్పుడు ఎలా తెచ్చుకుంటున్నారు, ఎప్పుడు కావాలి? పేరు, ఫోన్ నంబర్ లేకుండా జవాబు కాగితం మీద రాసుకోండి.",
    repeat: "ఇప్పటికే మీ దగ్గర కొనేవారు ఉంటే, ఒకరిని అడగండి: మీ దగ్గర ఎందుకు కొంటున్నారు, మళ్లీ రావాలంటే ఏం కావాలి? పేరు, ఫోన్ నంబర్ లేకుండా జవాబు కాగితం మీద రాసుకోండి.",
    offer: "మీరు చేయాలనుకున్న పని", place: "మీరు చెప్పిన అమ్మే చోటు",
  },
  hi: {
    title: "अब एक बात पता करें",
    boundary: "यह आपके टेस्ट प्लान के लिए कागज़ पर करने का सुझाव है, ग्राहक की पुष्टि, अनुमति या AI का अनुमान नहीं। पैसे, ऑर्डर या संपर्क की जानकारी दर्ज नहीं होगी।",
    work: "सोचें यह काम कहाँ कर सकते हैं। जगह के ज़िम्मेदार व्यक्ति से पूछें कि उसे इस्तेमाल कर सकते हैं या नहीं। अभी किराये पर न लें, कुछ न खरीदें।",
    sell: "एक जगह चुनें जहाँ किसी संभावित ग्राहक से मिल सकें। पूछें कि अभी क्या इस्तेमाल करते हैं और क्या मिलने में दिक्कत होती है। बिक्री का वादा न करें।",
    channel: "किसी संभावित ग्राहक से पूछें कि यह चीज़ आम तौर पर कैसे खरीदेंगे: सीधे, फ़ोन से या ऑनलाइन। किसी ऐप पर बिक्री हो सकती है, ऐसा न मानें।",
    buyer: "किसी एक संभावित ग्राहक से पूछें कि क्या चाहिए, अभी कैसे लेते हैं और कब ज़रूरत होगी। जवाब कागज़ पर लिख लें, नाम या फ़ोन नंबर के बिना।",
    repeat: "अगर आपके पास पहले से कोई ग्राहक है, उनसे पूछें कि आपके पास क्यों आते हैं और दोबारा आने के लिए क्या चाहिए। जवाब कागज़ पर लिख लें, नाम या फ़ोन नंबर के बिना।",
    offer: "आपका सोचा हुआ काम", place: "आपकी बताई बिक्री की जगह",
  },
} as const;

/** Re-admit current selected Test case using the same closed draft body as explicit review.
 * No guest receipt, financial figure, or outcome is reused. */
export function testPlanNextCheck(row: VentureCaseResponse): "work" | "sell" | "channel" | "buyer" | "repeat" | null {
  if (!["challenge_idea", "discover_skill", "existing_operator"].includes(row.entry_mode)) return null;
  if (typeof row.label !== "string" || typeof row.authored_text !== "string" ||
      [row.work_place, row.sell_place, row.channel].some(v => v != null && typeof v !== "string") ||
      !row.confirmed_facts || typeof row.confirmed_facts !== "object" || Array.isArray(row.confirmed_facts) ||
      !Array.isArray(row.withdrawn_dependencies)) return null;
  const skill = row.confirmed_facts.founder_skill;
  if (skill !== undefined && typeof skill !== "string") return null;
  const body = planBody(row.entry_mode, {
    label: row.label, authoredText: row.authored_text,
    workPlace: row.work_place ?? "", sellPlace: row.sell_place ?? "",
    channel: row.channel ?? "", founderSkill: skill ?? "",
  });
  if (!body || !exactPlanReadback(body, row)) return null;
  return !body.work_place ? "work" : !body.sell_place ? "sell" : !body.channel ? "channel"
    : body.entry_mode === "existing_operator" ? "repeat" : "buyer";
}
export default function TestPlanNextCheck({ row, locale, currentVisit }: { row: VentureCaseResponse; locale: Locale; currentVisit: () => boolean }) {
  const next = testPlanNextCheck(row);
  if (!next) return null;
  const w = copy[locale];
  return <section className="rounded-xl border border-primary/40 bg-surfaceRaised p-3 space-y-2" data-testid="venture-test-plan-next-check">
    <h5 className="font-extrabold text-ink">{w.title}</h5>
    <p className="text-sm text-inkMuted">{w.offer}: {row.authored_text}</p>
    {row.sell_place && (next === "channel" || next === "buyer" || next === "repeat") &&
      <p className="text-sm text-inkMuted">{w.place}: {row.sell_place}</p>}
    <p className="font-semibold text-ink" data-testid="venture-test-plan-next-task">{w[next]}</p>
    <p className="text-sm text-inkMuted">{w.boundary}</p>
    <RegionalPublicLinks language={locale} purpose="establishment" visit={row} currentVisit={currentVisit} />
  </section>;
}
