import type { CanvasLocale } from "../founder_canvas/model";
import type { ChangeCondition, CostGrade, DecisionBasis, PracticeOutcomeGrade, FixtureEvidenceDisclosure } from "./decision-basis";
import { customerCheckCopy } from "./customer-check-copy";
import { laterFeeCopy } from "./first-cycle-copy";
import type { IdeaDifferenceResult } from "./idea-difference";
import { ideaDifferenceNext } from "./idea-difference-view";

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
      overCap: "This estimate exceeds your spending limit. Review a lower-cost version of the lot.",
      overCash: "This estimate exceeds the cash you confirmed is available before payment. Review a smaller lot using that cash.",
      overBoth: "This estimate exceeds both your spending limit and confirmed cash. Review a smaller lot against both.",
      estimateIncomplete: "The current itemized estimate is incomplete. Finish checking the cost rows before continuing.",
      estimateReviewRequired: "There is no current estimate for this version. Review the itemized costs again.",
      estimateLimitsUnknown: "The spending limit or available cash is still unknown. Confirm each separately in the estimate.",
      laterCashNeeded: laterFeeCopy.en.next,
      firstHandoverShort: "The first handover needs more time, even if the cost fits. Revise the lot and check work plus handover time again.",
      firstHandoverPending: "The first-handover time is not confirmed for this lot. Recheck the work and handover against time available that day.",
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
      overCap: "అంచనా ఖర్చు మీ పరిమితిని మించింది. తక్కువ ఖర్చుతో చేయగల విడతను చూసుకోండి.",
      overCash: "డబ్బు చేతికి రాకముందే పెట్టాల్సిన అంచనా ఖర్చు, ఉందని మీరు చెప్పిన డబ్బుకంటే ఎక్కువ. ఆ డబ్బుతో చేయగల చిన్న విడతను చూసుకోండి.",
      overBoth: "అంచనా ఖర్చు మీ ఖర్చు పరిమితినీ, ఉందని చెప్పిన డబ్బునీ మించింది. ఈ రెండింటికీ సరిపోయే చిన్న విడతను చూసుకోండి.",
      estimateIncomplete: "ఇప్పటి ఖర్చుల లెక్క ఇంకా పూర్తి కాలేదు. ముందు ఒక్కో ఖర్చును చూసి లెక్క పూర్తి చేయండి.",
      estimateReviewRequired: "ఈ ప్రయత్నానికి ఇప్పుడు చూసిన ఖర్చు లెక్క లేదు. ఒక్కో ఖర్చును మళ్లీ చూసుకోండి.",
      estimateLimitsUnknown: "ఖర్చు పరిమితి లేదా చేతిలో ఉన్న డబ్బు ఇంకా తెలియదు. లెక్కలో రెండింటినీ విడిగా నిర్ధారించండి.",
      laterCashNeeded: laterFeeCopy.te.next,
      firstHandoverShort: "ఖర్చు సరిపోయినా మొదటిసారి అందజేయడానికి ఇంకా సమయం కావాలి. విడతను మార్చి, పని మరియు అందజేత సమయాన్ని మళ్లీ చూసుకోండి.",
      firstHandoverPending: "ఈ విడతను మొదటిసారి అందజేయడానికి సరిపడా సమయం ఉందో ఇంకా నిర్ధారించలేదు. ఆ రోజు ఉన్న సమయంతో పని, అందజేత రెండూ సరిపోతాయో చూడండి.",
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
      overCap: "यह अनुमान आपकी खर्च की सीमा से ऊपर है। कम खर्च वाली योजना फिर जाँचें।",
      overCash: "शुरुआती खर्च उस रकम से ज़्यादा है जो आपने भुगतान आने से पहले उपलब्ध बताई। उसी रकम में छोटी मात्रा की योजना जाँचें।",
      overBoth: "यह अनुमान आपकी खर्च की सीमा और पक्की उपलब्ध रकम, दोनों से ऊपर है। दोनों के हिसाब से छोटी मात्रा की योजना जाँचें।",
      estimateIncomplete: "खर्च का पूरा हिसाब अभी नहीं बना है। आगे बढ़ने से पहले हर खर्च की जाँच पूरी करें।",
      estimateReviewRequired: "इस नई योजना का जाँचा हुआ हिसाब अभी नहीं है। हर खर्च फिर जाँचें।",
      estimateLimitsUnknown: "खर्च की सीमा या उपलब्ध रकम अभी पता नहीं है। हिसाब में दोनों अलग-अलग पक्के करें।",
      laterCashNeeded: laterFeeCopy.hi.next,
      firstHandoverShort: "खर्च पूरा हो सकता है, पर पहली बार सामान या सेवा देने के लिए और समय चाहिए। मात्रा बदलकर काम और देने का कुल समय फिर जाँचें।",
      firstHandoverPending: "इस मात्रा के लिए पहली बार सामान या सेवा देने का समय अभी पक्का नहीं है। उस दिन के बचे समय में काम और देना, दोनों फिर जाँचें।",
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


const prompts = {
  en: {
    askBuyerAlternative: "Ask one possible buyer: “What do you use instead today?” What answer would make you change the idea?",
    compareNoSpendTasks: "Write down two tasks you could try without buying anything. Which one would help you learn what a buyer needs?",
    rehearseBuyerHandover: "Walk through one handover on paper. What would the buyer want to check before accepting it?",
    reviewCurrent: "Which detail in this paper plan would you check first?",
  },
  te: {
    askBuyerAlternative: "కొనే అవకాశం ఉన్న ఒకరిని అడగండి: “ఇప్పుడు దీనికి బదులు ఏది వాడుతున్నారు?” ఏ జవాబు వస్తే మీ ఆలోచన మార్చుకుంటారు?",
    compareNoSpendTasks: "ఏమీ కొనకుండా ప్రయత్నించగల రెండు పనులు రాసుకోండి. కొనేవారికి ఏది అవసరమో తెలుసుకోవడానికి ఏ పని ఉపయోగపడుతుంది?",
    rehearseBuyerHandover: "కొనేవారికి ఎలా ఇస్తారో ఒకసారి కాగితంపై రాసుకోండి. తీసుకునే ముందు వాళ్లు ఏం చూసుకోవాలనుకుంటారు?",
    reviewCurrent: "కాగితంపై రాసిన ఈ పథకంలో ఏ విషయం ముందు చూసుకుంటారు?",
  },
  hi: {
    askBuyerAlternative: "एक संभावित खरीदार से पूछें: “अभी आप इसकी जगह क्या इस्तेमाल करते हैं?” किस जवाब पर आप अपना विचार बदलेंगे?",
    compareNoSpendTasks: "बिना कुछ खरीदे आज़माने लायक दो काम लिखें। किससे पता चलेगा कि खरीदार को क्या चाहिए?",
    rehearseBuyerHandover: "कागज़ पर एक बार सोचें कि सामान या सेवा कैसे देंगे। उसे स्वीकार करने से पहले खरीदार क्या जाँचना चाहेगा?",
    reviewCurrent: "कागज़ पर बनी इस योजना में आप पहले कौन सी बात जाँचेंगे?",
  },
} as const;

const testId = (part: string) => "local-founder-decision-basis-" + part;

const fixtureLifecycleCopy: Record<CanvasLocale, Record<FixtureEvidenceDisclosure, string>> = {
  en: { fixtureCurrent: "A fictional local quote was included for practice only. It is not a real supplier price.",
    fixtureRetired: "The earlier source is no longer available. Recheck the cost and receipt before using this decision. Your own notes remain." },
  te: { fixtureCurrent: "సాధన కోసం మాత్రమే ఒక ఊహాత్మక స్థానిక కొటేషన్ వాడాం. ఇది నిజమైన సరఫరాదారు ధర కాదు.",
    fixtureRetired: "ముందు చూసిన మూలం ఇప్పుడు అందుబాటులో లేదు. ఈ నిర్ణయం వాడే ముందు ఖర్చు, రసీదు మళ్లీ చూసుకోండి. మీ సొంత గమనికలు అలాగే ఉన్నాయి." },
  hi: { fixtureCurrent: "अभ्यास के लिए एक काल्पनिक स्थानीय भाव शामिल था। यह किसी असली सप्लायर की कीमत नहीं है।",
    fixtureRetired: "पहले का स्रोत अब उपलब्ध नहीं है। इस फैसले को अपनाने से पहले खर्च और रसीद फिर जाँचें। आपके अपने नोट सुरक्षित हैं।" },
};

/** A retired-source status must remain readable even when calculation details are folded. */
export function FixtureSourceNotice({ locale, status, emphasized = false }: { locale: CanvasLocale; status: FixtureEvidenceDisclosure; emphasized?: boolean }) {
  return <p role="status" data-testid={testId("source-status")} data-status={status}
    className={emphasized ? "rounded-xl border border-borderStrong bg-surfaceSubtle p-3 text-sm font-semibold" : undefined}>{fixtureLifecycleCopy[locale][status]}</p>;
}

export function DecisionBasisReadout({ basis, locale, idea, sourceStatus }: { basis: DecisionBasis; locale: CanvasLocale; idea?: IdeaDifferenceResult | null; sourceStatus?: FixtureEvidenceDisclosure }) {
  const c = decisionBasisCopy[locale];
  const condition = basis.phase === "review" && basis.condition === "buyerNeed" && idea
    ? ideaDifferenceNext(locale, idea) : c.conditions[basis.condition];
  // A specific reviewed idea finding takes precedence over the generic critique prompt.
  const next = basis.nextCheck === "askBuyerAlternative" && idea ? "followCondition" : basis.nextCheck;
  return <section aria-label={c.title} data-testid={testId("section")} data-phase={basis.phase}
    className="space-y-1 rounded-xl border border-borderSubtle p-3 text-sm">
    <h2 className="font-semibold">{c.title}</h2>
    <p data-testid={testId("quantity")} data-grade={basis.quantity}>{c.quantity[basis.quantity]}</p>
    <p data-testid={testId("cost")} data-grade={basis.cost}>{c.cost[basis.cost]}</p>
    {basis.phase === "receipt" && <p data-testid={testId("outcome")} data-grade={basis.outcome}>{c.outcomes[basis.outcome]}</p>}
    <p data-testid={testId("evidence")} data-grade={basis.evidence}>{c.evidence}</p>
    {sourceStatus && <FixtureSourceNotice locale={locale} status={sourceStatus} />}
    <p data-testid={testId("condition")} data-condition={basis.condition} data-next-check={next} aria-live="polite">
      <strong>{c.change}:</strong> {condition}
      {next !== "followCondition" && <span className="block" data-testid={testId("next-check")}>{prompts[locale][next]}</span>}
    </p>
    {basis.phase === "review" && basis.customer && <p data-testid={testId("customer")} data-basis={basis.customer.basis}
      data-next={basis.customer.next}><strong>{customerCheckCopy[locale].decision}:</strong> {customerCheckCopy[locale].next[basis.customer.next]}</p>}
  </section>;
}
