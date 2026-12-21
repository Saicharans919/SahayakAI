import type { CanvasLocale } from "../founder_canvas/model";
import type { ChangeCondition, CostGrade, DecisionBasis, PracticeOutcomeGrade } from "./decision-basis";

type Copy = Readonly<{
  title: string; evidence: string; change: string;
  quantity: Record<"founderReviewed" | "unknown", string>;
  cost: Record<CostGrade, string>;
  outcomes: Record<PracticeOutcomeGrade, string>;
  conditions: Record<ChangeCondition, string>;
}>;

export const decisionBasisCopy: Record<CanvasLocale, Copy> = {
  en: {
    title: "What this decision is based on",
    evidence: "No verified outside evidence was used.",
    change: "What would change this",
    quantity: { founderReviewed: "You reviewed the quantity used for this practice.", unknown: "The quantity is still unknown." },
    cost: {
      assumption: "The cost is an assumption for this practice, not a verified price or amount paid.",
      noSpend: "The practice needs no spend. That doesn't tell us what a real attempt would cost.",
      unknown: "The cost for this practice plan is still unknown.",
      notApplied: "A cancelled rehearsal doesn't establish a cost, payment, or refund.",
    },
    outcomes: {
      cancelled: "Cancelled in practice only.",
      missed: "The handover did not happen in this practice.",
      unknownHandover: "The practice handover was not confirmed.",
      unsettled: "Handed over in practice. It doesn't establish money received.",
      paidInPractice: "Marked paid in practice only. No real payment was verified.",
    },
    conditions: {
      resource: "Whether you can use the tool or help needed for the practice.",
      timeOrQuantity: "Whether the amount of work fits the time you have.",
      upfrontCost: "Checking the upfront costs for this exact version.",
      availableFunds: "Knowing what business cash would be available for this version.",
      buyerNeed: "Knowing what a buyer would need, rather than assuming demand.",
      salesRecovery: "Rechecking the planned selling price and how many units would need to be paid for in this scenario.",
      handover: "What you mark about the handover in a new paper rehearsal, including whether it happened.",
      payment: "Marking a different payment outcome in a new paper rehearsal.",
      freshPractice: "A new, explicitly chosen paper rehearsal with a different pickup or handover plan.",
      nextSpendDay: "Rechecking the cash you entered for the spend day in this practice.",
    },
  },
  te: {
    title: "ఈ నిర్ణయం దేని మీద ఆధారపడింది?",
    evidence: "బయటి ఆధారాలేవీ నిర్ధారించి వాడలేదు.",
    change: "ఏది తెలిస్తే ఈ నిర్ణయం మారొచ్చు",
    quantity: { founderReviewed: "ఈ సాధనలో వాడే పరిమాణాన్ని మీరు చూసి అంగీకరించారు.", unknown: "పరిమాణం ఇంకా తెలియదు." },
    cost: {
      assumption: "ఈ ఖర్చు సాధన కోసం వేసిన అంచనా మాత్రమే. ఇది నిర్ధారించిన ధర కాదు, చెల్లించిన డబ్బు కూడా కాదు.",
      noSpend: "ఈ సాధనకు ఖర్చు అవసరం లేదు. నిజంగా చేస్తే ఎంత ఖర్చవుతుందో దీనితో తెలియదు.",
      unknown: "ఈ సాధన పద్ధతికి ఎంత ఖర్చవుతుందో ఇంకా తెలియదు.",
      notApplied: "సాధనలో రద్దయిందంటే ఖర్చు పెట్టారని, డబ్బు ఇచ్చారని లేదా తిరిగి ఇచ్చారని తెలియదు.",
    },
    outcomes: {
      cancelled: "సాధనలో మాత్రమే రద్దయింది.",
      missed: "ఈ సాధనలో కొనేవాళ్లకు ఇవ్వలేదు.",
      unknownHandover: "సాధనలో ఇచ్చారో లేదో నిర్ధారించలేదు.",
      unsettled: "సాధనలో ఇచ్చారు. దీనితో డబ్బు అందిందని చెప్పలేం.",
      paidInPractice: "సాధనలో మాత్రమే డబ్బు ఇచ్చినట్టు గుర్తు పెట్టారు. నిజంగా చెల్లించారో లేదో నిర్ధారించలేదు.",
    },
    conditions: {
      resource: "సాధనకు కావాల్సిన పనిముట్టు లేదా సాయం ఉపయోగించుకోగలరో లేదో తెలియడం.",
      timeOrQuantity: "మీకు ఉన్న సమయంలో ఈ పని చేయగలరో లేదో తెలియడం.",
      upfrontCost: "ఈ పద్ధతిలో ముందుగా ఏ ఖర్చులు ఉంటాయో సరిచూడటం.",
      availableFunds: "ఈ పద్ధతికి వ్యాపారం కోసం ఎంత డబ్బు అందుబాటులో ఉంటుందో తెలియడం.",
      buyerNeed: "మీరు ఇవ్వాలనుకుంటున్నది కొనేవాళ్లకు నిజంగా అవసరమో లేదో తెలుసుకోవడం.",
      salesRecovery: "ఈ లెక్కలో అమ్మే ధర, ఎన్ని యూనిట్లకు డబ్బు అందితే ఖర్చు తీరుతుందో మళ్లీ చూడండి.",
      handover: "కొత్త కాగితపు సాధనలో ఇచ్చారా, ఇవ్వలేకపోతే ఏది అడ్డొచ్చిందో గుర్తు పెట్టడం.",
      payment: "కాగితం మీద చేసే కొత్త సాధనలో చెల్లింపు ఫలితాన్ని వేరుగా ఎంచుకోవడం.",
      freshPractice: "ఎక్కడ లేదా ఎలా ఇవ్వాలో మార్చి, కాగితం మీద కొత్త సాధనను స్వయంగా ఎంచుకోవడం.",
      nextSpendDay: "ఈ సాధనలో ఖర్చు చేసే రోజు కోసం రాసిన డబ్బును మళ్లీ సరిచూడటం.",
    },
  },
  hi: {
    title: "यह फ़ैसला किस आधार पर है?",
    evidence: "किसी सत्यापित बाहरी जानकारी का इस्तेमाल नहीं हुआ।",
    change: "किस बात से यह फ़ैसला बदल सकता है",
    quantity: { founderReviewed: "आपने अभ्यास की मात्रा जाँचकर स्वीकार की।", unknown: "मात्रा अभी पता नहीं है।" },
    cost: {
      assumption: "यह खर्च अभ्यास के लिए माना गया है। न तो कीमत पक्की है, न भुगतान की पुष्टि हुई है।",
      noSpend: "इस अभ्यास में खर्च नहीं करना है। इससे असली कोशिश की लागत पता नहीं चलती।",
      unknown: "इस अभ्यास के लिए सोचे गए काम का खर्च अभी पता नहीं है।",
      notApplied: "अभ्यास रद्द होने से खर्च, भुगतान या पैसे लौटाने की पुष्टि नहीं होती।",
    },
    outcomes: {
      cancelled: "सिर्फ़ अभ्यास में रद्द हुआ।",
      missed: "इस अभ्यास में खरीदार को दिया नहीं गया।",
      unknownHandover: "अभ्यास में दिया गया या नहीं, इसकी पुष्टि नहीं हुई।",
      unsettled: "अभ्यास में खरीदार को दिया गया। इससे पैसे मिलने की पुष्टि नहीं होती।",
      paidInPractice: "सिर्फ़ अभ्यास में भुगतान दर्ज है। असली भुगतान की पुष्टि नहीं हुई।",
    },
    conditions: {
      resource: "यह पता होना कि अभ्यास के लिए ज़रूरी औज़ार या मदद मिल सकती है या नहीं।",
      timeOrQuantity: "यह पता होना कि आपके समय में इतना काम हो पाएगा या नहीं।",
      upfrontCost: "इसी तरीके के लिए पहले होने वाले खर्चों की जाँच।",
      availableFunds: "यह पता होना कि इस तरीके के लिए कारोबार के कितने पैसे हाथ में होंगे।",
      buyerNeed: "यह जाँचना कि खरीदार को वास्तव में आपके सामान या सेवा की ज़रूरत है या नहीं।",
      salesRecovery: "इस हिसाब में बिक्री की कीमत और खर्च पूरा करने के लिए कितनी इकाइयों का भुगतान चाहिए, फिर से देखें।",
      handover: "कागज़ पर नए अभ्यास में लिखना कि खरीदार को दिया गया या नहीं, और कोई रुकावट थी तो क्या थी।",
      payment: "कागज़ पर नए अभ्यास में भुगतान का अलग नतीजा चुनना।",
      freshPractice: "देने का तरीका या जगह बदलकर, कागज़ पर एक नया अभ्यास खुद चुनना।",
      nextSpendDay: "इस अभ्यास में खर्च वाले दिन के लिए लिखी रकम फिर से जाँचना।",
    },
  },
};

const testId = (part: string) => "local-founder-decision-basis-" + part;

export function DecisionBasisReadout({ basis, locale }: { basis: DecisionBasis; locale: CanvasLocale }) {
  const c = decisionBasisCopy[locale];
  return <section aria-label={c.title} data-testid={testId("section")} data-phase={basis.phase}
    className="space-y-1 rounded-xl border border-borderSubtle p-3 text-sm">
    <h2 className="font-semibold">{c.title}</h2>
    <p data-testid={testId("quantity")} data-grade={basis.quantity}>{c.quantity[basis.quantity]}</p>
    <p data-testid={testId("cost")} data-grade={basis.cost}>{c.cost[basis.cost]}</p>
    {basis.phase === "receipt" && <p data-testid={testId("outcome")} data-grade={basis.outcome}>{c.outcomes[basis.outcome]}</p>}
    <p data-testid={testId("evidence")} data-grade={basis.evidence}>{c.evidence}</p>
    <p data-testid={testId("condition")}><strong>{c.change}:</strong> {c.conditions[basis.condition]}</p>
  </section>;
}
