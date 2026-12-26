import {PrivateCashBridge} from "./PrivateCashBridge";
import {ManualCashReview} from "./ManualCashReview";
const OperatingHandover=import.meta.env.VITE_ENABLE_COFOUNDER_REVIEWED_INTENT_STREAM==="true"?lazy(()=>import("./OperatingHandover").then(m=>({default:m.OperatingHandover}))):null;
const OperatingReceiptHandoff=import.meta.env.VITE_ENABLE_COFOUNDER_REVIEWED_INTENT_STREAM==="true"?lazy(()=>import("./OperatingReceiptHandoff").then(m=>({default:m.OperatingReceiptHandoff}))):null;
import {ReviewedDiscoveryComparison} from "./ReviewedDiscoveryComparison";
import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState } from "react";
import { apiClient, type ReviewedIntentRequest, type ReviewedIntentResult, type ReviewedCritiqueRequest, type ReviewedCritiqueResult } from "../../api/client";
import {
  meanings, roles, openLocalReview, localContextAdjudicator,
  type ContextMeaning, type ContextRole, type LocalReview, type Mark, type Prompt, type ReviewLanguage,
} from "./review.ts";
import {FounderTurnCandidateReview,getFounderTurnCandidateSupplier} from "./FounderTurnCandidateReview";
import {WorkAreaDeskPreview} from "../f05_support/work-area-desk-preview";

const EarningOptions=import.meta.env.VITE_ENABLE_REVIEWED_DISCOVERY_COMPARE!=="true"?null:
  import.meta.env.VITE_ENABLE_REVIEWED_DISCOVERY_GOODS==="true"?lazy(()=>import("./DiscoveryEarningLanes").then(m=>({default:m.DiscoveryEarningLanes}))):
    import.meta.env.VITE_ENABLE_REVIEWED_DISCOVERY_OFFERS==="true"?lazy(()=>import("./EarningOptions").then(m=>({default:m.EarningOptions}))):null;
const CritiqueTrialHandoff=import.meta.env.VITE_ENABLE_COFOUNDER_REVIEWED_CRITIQUE_V2==="true"?lazy(()=>import("./CritiqueTrialHandoff").then(m=>({default:m.CritiqueTrialHandoff}))):null;
const founderTurnCandidateEnabled=import.meta.env.VITE_ENABLE_COFOUNDER_FOUNDER_TURN_REVIEW==="true";

import {DiscoveryCritiqueBridge,useChosenIdea,handoffWord,type OfferedChoice} from "./DiscoveryCritiqueBridge";
import {adoptDiscoveryIdea,readDiscoveryIdea,type DiscoveryCase} from "./discoveryCritiqueSelection";
import {indiaReviewDay} from "./lotBuyerReply";
import {PrivateTimeBridge} from "./PrivateTimeBridge";
import {ManualDurationReview} from "./ManualDurationReview";
export type LocalComposerReviewScope = {
  privateTimeOwner?: object; privateTimeBusiness?: object; onRetireTime?: (()=>void)|null; onRetireCash?: (()=>void)|null;
  live: boolean; selection: Mark | null; onSelectionChange: (() => void) | null;
  onRetireIntent?: (() => void) | null;
  onRetireCritique?: (() => void) | null;
  onRetireCandidate?: ((reason?:"selection") => void) | null;
};
type Copy = {
  open: string; close: string; help: string; blocked: string; role: string; meaning: string; choose: string; review: string;
  manual: string; startCorrection: string; selectReplacement: string; replacementReview: string;
  readback: string; localOnly: string; roles: Record<ContextRole,string>; meanings: Record<ContextMeaning,string>;
  asks: Record<Prompt,string>;
};
const copy: Record<ReviewLanguage,Copy> = {
  en: {
    open:"Check meaning privately", close:"Close private check",
    manual:"You choose what it means. No model reads this check.",
    startCorrection:"This is the old detail",
    selectReplacement:"In your message, mark what replaces this detail. Keep it in the same role.",
    replacementReview:"Check the replacement I marked",
    help:"Select one place or one exact ₹ amount in what you typed. Then check it here before deciding whether to send.",
    blocked:"Nothing is repeated here. For this private check, use one short business line without personal details.",
    role:"What does the selected part refer to?", meaning:"What did you mean?", choose:"Choose one", review:"Review my choice",
    readback:"Your private readback", localOnly:"Your own note, not verified. Nothing was sent, saved, or applied.",
    roles:{ work:"Where I work or make it", sell:"Where I sell", source:"Where I get supplies", deliver:"Where I deliver",
      spendCap:"My spending limit in rupees", heldCash:"Cash I have now in rupees" },
    meanings:{ ownCurrent:"My own current detail", quoted:"Someone else's words", negated:"Not true / I ruled it out",
      hypothetical:"Only a possibility", unsure:"Not sure" },
    asks:{ oneDetail:"Which one business detail do you want to check?", businessLink:"How does this relate to your business?",
      markWords:"Can you mark one complete place or exact ₹ amount in a single part of the line?",
      role:"Which role did you mean for the marked part?", ownMeaning:"Is it your own current detail, rather than a quote, a refusal, or a possibility?",
      place:"Can you mark just the area name for that role, without an address?",
      rupees:"Can you mark the whole ₹ amount, with up to two decimal places?",
      replacement:"Mark a different complete value for that same detail." },
  },
  te: {
    open:"అర్థం సరిగ్గా ఉందో చూసుకోండి", close:"ఈ చెక్ మూసేయండి",
    manual:"అర్థం మీరే ఎంచుకుంటారు. ఈ చెక్‌లో మోడల్ మీ మాటలను చదవదు.",
    startCorrection:"ఇది పాత వివరమే",
    selectReplacement:"ఇదే వివరానికి బదులుగా మీరు రాసిన కొత్త భాగాన్ని ఎంచుకోండి.",
    replacementReview:"నేను ఎంచుకున్న కొత్త వివరాన్ని చూడండి",
    help:"మీరు రాసిన దాంట్లో ఒక ప్రాంతం పేరు లేదా ఒక పూర్తి ₹ మొత్తాన్ని ఎంచుకోండి. పంపే ముందు ఇక్కడ చూసుకోవచ్చు.",
    blocked:"ఇక్కడ మీ మాటలను మళ్లీ చూపించం. వ్యక్తిగత వివరాలు లేకుండా వ్యాపారం గురించి ఒక చిన్న వాక్యం రాయండి.",
    role:"ఎంచుకున్న భాగం దేనికి సంబంధించినది?", meaning:"మీరు ఏ ఉద్దేశంతో రాశారు?", choose:"ఒకటి ఎంచుకోండి", review:"నా ఎంపికను చూసుకోండి",
    readback:"మీ ఎంపిక ఇలా ఉంది", localOnly:"ఇది మీరే చెప్పిన విషయం. ధృవీకరించలేదు. ఏదీ పంపలేదు, దాచలేదు, అమలు చేయలేదు.",
    roles:{work:"నేను పని చేసే లేదా తయారు చేసే చోటు",sell:"నేను అమ్మే చోటు",source:"నేను సరుకు తెచ్చుకునే చోటు",
      deliver:"నేను సరుకు అందించే చోటు",spendCap:"నేను ఖర్చు పెట్టగల గరిష్ఠ మొత్తం (₹)",heldCash:"ఇప్పుడు నా దగ్గర ఉన్న డబ్బు (₹)"},
    meanings:{ownCurrent:"ఇది నా ప్రస్తుత వివరమే",quoted:"ఇవి వేరొకరి మాటలు",negated:"అది కాదు / వద్దన్నాను",
      hypothetical:"కేవలం ఒక ఆలోచన",unsure:"నాకు తెలియదు"},
    asks:{oneDetail:"వ్యాపారం గురించి మీరు ఏ ఒక్క విషయం చూసుకోవాలనుకుంటున్నారు?",businessLink:"ఇది మీ వ్యాపారానికి ఎలా సంబంధించినది?",
      markWords:"వాక్యంలో ఒక భాగం నుంచే పూర్తి ప్రాంతం పేరును లేదా పూర్తి ₹ మొత్తాన్ని ఎంచుకుంటారా?",
      role:"ఆ భాగం దేనికి సంబంధించినదో ఎంచుకుంటారా?",ownMeaning:"ఇది వేరొకరి మాటలు, తిరస్కరణ లేదా ఊహ కాకుండా మీ ప్రస్తుత వివరమేనా?",
      place:"చిరునామా కాకుండా ఆ పనికి సంబంధించిన ప్రాంతం పేరును మాత్రమే ఎంచుకుంటారా?",
      rupees:"దశాంశం తర్వాత గరిష్ఠంగా రెండు అంకెలతో పూర్తి ₹ మొత్తాన్ని ఎంచుకుంటారా?",
      replacement:"అదే వివరానికి బదులుగా వేరే పూర్తి విలువను ఎంచుకోండి."},
  },
  hi: {
    open:"मतलब अपने लिए जाँचें", close:"यह जाँच बंद करें",
    manual:"मतलब आप चुनते हैं। इस जाँच में कोई मॉडल आपकी बात नहीं पढ़ता।",
    startCorrection:"यह पुरानी जानकारी है",
    selectReplacement:"अपनी लिखी बात में इसी जानकारी की जगह जो नया हिस्सा है, उसे चुनें।",
    replacementReview:"चुनी हुई नई जानकारी देखें",
    help:"जो लिखा है उसमें एक इलाके का नाम या पूरी ₹ रकम चुनें। भेजने से पहले आप यहाँ जाँच सकते हैं।",
    blocked:"यहाँ आपकी लिखी बात दोहराई नहीं जाएगी। निजी जानकारी के बिना कारोबार की एक छोटी बात लिखें।",
    role:"चुना हुआ हिस्सा किस बारे में है?", meaning:"आपका क्या मतलब था?", choose:"एक चुनें", review:"मेरी पसंद दिखाएँ",
    readback:"आपकी अपनी जाँच", localOnly:"यह आपकी बताई बात है, इसकी पुष्टि नहीं हुई है। कुछ भेजा, सहेजा या लागू नहीं किया गया।",
    roles:{work:"जहाँ मैं काम करता/करती हूँ या सामान बनाता/बनाती हूँ",sell:"जहाँ मैं बेचता/बेचती हूँ",
      source:"जहाँ से मैं सामान लेता/लेती हूँ",deliver:"जहाँ मैं सामान पहुँचाता/पहुँचाती हूँ",
      spendCap:"मेरी खर्च की सीमा (₹)",heldCash:"अभी मेरे पास मौजूद पैसे (₹)"},
    meanings:{ownCurrent:"यह मेरी अपनी मौजूदा जानकारी है",quoted:"ये किसी और के शब्द हैं",negated:"यह सही नहीं है / मैंने मना किया",
      hypothetical:"यह सिर्फ़ एक संभावना है",unsure:"पता नहीं"},
    asks:{oneDetail:"कारोबार की कौन-सी एक बात आप जाँचना चाहते हैं?",businessLink:"इसका आपके कारोबार से क्या संबंध है?",
      markWords:"क्या लिखी हुई बात के एक हिस्से में पूरे इलाके का नाम या पूरी ₹ रकम चुन सकते हैं?",
      role:"चुना हुआ हिस्सा किस काम से जुड़ा है?",ownMeaning:"क्या यह आपकी अपनी मौजूदा जानकारी है, न कि किसी और की बात, इनकार या संभावना?",
      place:"क्या पते के बजाय उस काम से जुड़े इलाके का नाम चुन सकते हैं?",
      rupees:"क्या दशमलव के बाद अधिकतम दो अंकों वाली पूरी ₹ रकम चुन सकते हैं?",
      replacement:"उसी जानकारी के लिए कोई अलग और पूरा मान चुनें।"},
  },
};

type Intent = ReviewedIntentRequest["reviewed_intent"]["intent"];
type Basis = ReviewedIntentRequest["reviewed_intent"]["basis"];
const intentChoices = ["critique", "discover", "operate"] as const;
const basisChoices: Record<Intent, readonly Basis[]> = {
  critique: ["buyer_signal_reported", "unknown"],
  discover: ["available_tools_time_reported", "unknown"],
  operate: ["handover_question", "payment_status_question", "unknown"],
};
type IntentCopy = {
  open: string; close: string; help: string; purpose: string; basis: string; choose: string; review: string;
  preview: string; fields: string; send: string; waiting: string; unavailable: string; boundary: string;
  purposes: Record<Intent, string>; bases: Record<Basis, string>; checks: Record<ReviewedIntentResult["next_check"], string>;
};
const intentCopy: Record<ReviewLanguage, IntentCopy> = {
  en: {
    open: "Ask for one next check", close: "Close next check",
    help: "Choose your purpose and what you already know. Nothing comes from the message or selection above.",
    purpose: "What are you trying to do?", basis: "What would you like to report?", choose: "Choose one",
    review: "Review what would be sent", preview: "Only these choices and your selected language will be sent. Your sign-in is used. Your message, selected words, amounts and places are not sent.",
    fields: "Show exact fields", send: "Send for one check", waiting: "Waiting for one check…",
    unavailable: "No check came back. You can decide what to check on paper or close this panel.",
    boundary: "This is one question to check, not verified evidence or permission to spend or take action.",
    purposes: {critique: "Check an idea", discover: "Find an idea", operate: "Run my business"},
    bases: {buyer_signal_reported: "I noticed something from a buyer", available_tools_time_reported: "I know what tools and time I have",
      handover_question: "I have a handover question", payment_status_question: "I have a question about a payment", unknown: "I’m not sure"},
    checks: {
      ask_buyer_alternative: "What does that buyer do instead today?",
      compare_no_spend_tasks: "Which of two possible tasks can you try with the time and tools you already have, without spending?",
      rehearse_handover: "What needs to be ready when you hand the order over?",
      check_payment_record: "Can you check your own record for what was actually paid and what is still due?",
      clarify_buyer_signal: "What, if anything, did a buyer actually say or do?",
      clarify_available_tools_time: "What tools and time do you have available now?",
      clarify_operating_question: "Is your question about handing over an order, or about a payment?",
    },
  },
  te: {
    open: "తర్వాత ఏం చూసుకోవాలో అడగండి", close: "ఈ ప్రశ్నను మూయండి",
    help: "మీరు ఏం చేయాలనుకుంటున్నారో, మీకు తెలిసింది ఏంటో ఎంచుకోండి. పైన రాసిన మెసేజ్ లేదా ఎంచుకున్న మాటల నుంచి ఏదీ తీసుకోము.",
    purpose: "మీరు ఏం చేయాలనుకుంటున్నారు?", basis: "మీరు ఏ విషయం చెప్పాలనుకుంటున్నారు?", choose: "ఒకటి ఎంచుకోండి",
    review: "ఏం పంపుతామో చూడండి", preview: "మీరు ఎంచుకున్న విషయాలు, భాష మాత్రమే వెళ్తాయి. మీరు సైన్ ఇన్ చేసిన ఖాతాను వాడతాం. మీ మెసేజ్, ఎంచుకున్న మాటలు, డబ్బు మొత్తాలు, ప్రదేశాలు పంపము.",
    fields: "పంపే వివరాలు చూడండి", send: "ఒక ప్రశ్న కోసం పంపండి", waiting: "ప్రశ్న కోసం చూస్తున్నాం…",
    unavailable: "ప్రశ్న రాలేదు. కాగితం మీద ఏం చూసుకోవాలో మీరే నిర్ణయించవచ్చు లేదా దీన్ని మూసేయవచ్చు.",
    boundary: "ఇది చూసుకోవడానికి ఒక ప్రశ్న మాత్రమే. నిర్ధారించిన ఆధారం కాదు. ఖర్చు చేయడానికి లేదా పని మొదలుపెట్టడానికి అనుమతి కాదు.",
    purposes: {critique: "నా ఆలోచనను చూసుకోవాలి", discover: "ఒక ఆలోచన వెతకాలి", operate: "నా వ్యాపారాన్ని నడపాలి"},
    bases: {buyer_signal_reported: "కొనేవారి మాటల్లో లేదా పనిలో ఒక విషయం గమనించాను",
      available_tools_time_reported: "నా దగ్గర ఏ పనిముట్లు, ఎంత సమయం ఉన్నాయో తెలుసు",
      handover_question: "ఆర్డర్ ఇచ్చే విషయం గురించి అడగాలి", payment_status_question: "డబ్బు చెల్లింపు గురించి అడగాలి", unknown: "నాకు ఖచ్చితంగా తెలియదు"},
    checks: {
      ask_buyer_alternative: "ఆ కొనేవారు ఇప్పుడు దీనికి బదులుగా ఏం చేస్తున్నారు?",
      compare_no_spend_tasks: "మీ దగ్గర ఉన్న సమయం, పనిముట్లతో ఖర్చు లేకుండా రెండు పనుల్లో దేన్ని ప్రయత్నించగలరు?",
      rehearse_handover: "ఆర్డర్ ఇచ్చేటప్పటికి ఏం సిద్ధంగా ఉండాలి?",
      check_payment_record: "నిజంగా ఎంత డబ్బు అందింది, ఇంకా ఎంత రావాలి అనేది మీ లెక్కల్లో చూసుకోగలరా?",
      clarify_buyer_signal: "కొనేవారు నిజంగా ఏం అన్నారు లేదా చేశారు? ఏమీ గమనించకపోతే అది కూడా చెప్పొచ్చు.",
      clarify_available_tools_time: "ఇప్పుడు మీ దగ్గర ఏ పనిముట్లు, ఎంత సమయం ఉన్నాయి?",
      clarify_operating_question: "మీ ప్రశ్న ఆర్డర్ ఇవ్వడం గురించా, డబ్బు చెల్లింపు గురించా?",
    },
  },
  hi: {
    open: "अगली जाँच के लिए एक सवाल पूछें", close: "यह जाँच बंद करें",
    help: "अपना मकसद और जो आपको पता है, वह चुनें। ऊपर के संदेश या चुने हुए शब्दों से कुछ नहीं लिया जाएगा।",
    purpose: "आप क्या करना चाहते हैं?", basis: "आप कौन-सी बात बताना चाहते हैं?", choose: "एक चुनें",
    review: "देखें क्या भेजा जाएगा", preview: "सिर्फ़ आपके चुने विकल्प और भाषा भेजी जाएगी। आपका साइन-इन इस्तेमाल होगा। आपका संदेश, चुने शब्द, रकम और जगहें नहीं भेजी जाएँगी।",
    fields: "भेजी जाने वाली जानकारी देखें", send: "एक सवाल के लिए भेजें", waiting: "सवाल का इंतज़ार है…",
    unavailable: "कोई सवाल नहीं आया। आप कागज़ पर क्या जाँचना है, तय कर सकते हैं या इसे बंद कर सकते हैं।",
    boundary: "यह सिर्फ़ जाँचने के लिए एक सवाल है। यह पक्का सबूत या खर्च करने या कोई काम करने की अनुमति नहीं है।",
    purposes: {critique: "अपना आइडिया जाँचना", discover: "एक आइडिया खोजना", operate: "अपना कारोबार चलाना"},
    bases: {buyer_signal_reported: "मैंने किसी खरीदार की बात या काम में कुछ देखा",
      available_tools_time_reported: "मुझे पता है कि मेरे पास क्या सामान और कितना समय है",
      handover_question: "मेरा सवाल ऑर्डर देने के बारे में है", payment_status_question: "मेरा सवाल भुगतान के बारे में है", unknown: "मुझे पक्का नहीं पता"},
    checks: {
      ask_buyer_alternative: "वह खरीदार आज इसके बजाय क्या करता है?",
      compare_no_spend_tasks: "जो सामान और समय आपके पास है, उससे बिना खर्च के दो कामों में से कौन-सा आज़मा सकते हैं?",
      rehearse_handover: "ऑर्डर सौंपते समय क्या तैयार होना चाहिए?",
      check_payment_record: "क्या आप अपने हिसाब में देख सकते हैं कि कितना भुगतान मिला और कितना अभी बाकी है?",
      clarify_buyer_signal: "किसी खरीदार ने सच में क्या कहा या किया? कुछ नहीं देखा तो वह भी ठीक है।",
      clarify_available_tools_time: "अभी आपके पास क्या सामान और कितना समय है?",
      clarify_operating_question: "आपका सवाल ऑर्डर सौंपने के बारे में है या भुगतान के बारे में?",
    },
  },
};

function makeReviewedIntent(locale: ReviewLanguage, intent: Intent | "", basis: Basis | ""): ReviewedIntentRequest | null {
  let choice: ReviewedIntentRequest["reviewed_intent"];
  switch (intent) {
    case "critique":
      if (basis !== "buyer_signal_reported" && basis !== "unknown") return null;
      choice = {version: 1, intent, basis}; break;
    case "discover":
      if (basis !== "available_tools_time_reported" && basis !== "unknown") return null;
      choice = {version: 1, intent, basis}; break;
    case "operate":
      if (basis !== "handover_question" && basis !== "payment_status_question" && basis !== "unknown") return null;
      choice = {version: 1, intent, basis}; break;
    default: return null;
  }
  return {reviewed_intent: choice, language_code: locale, hide_amounts: false};
}

type IntentDraft = Readonly<{
  visit: object; scope: LocalComposerReviewScope; intent: Intent | ""; basis: Basis | "";
  phase: "choose" | "reviewed" | "queued" | "sending" | "result" | "unavailable";
  request: ReviewedIntentRequest | null; result: ReviewedIntentResult | null;
  queuedFrom?: IntentDraft;
}>;
export type ReviewedIntentAccess = Readonly<{token: string; claimTurn: (id: string) => boolean; critiqueV2?: boolean}>;

const decisionDeskCopy: Record<ReviewLanguage,string> = {
  en:"Optional: check a public desk separately. Choose your own work details. The question above does not identify a desk or grant permission.",
  te:"కావాలంటే కౌంటర్ గురించి విడిగా చూసుకోండి. మీ పని వివరాలు మీరే ఎంచుకోండి. పైన ఉన్న ప్రశ్న ఏ కౌంటర్ వర్తిస్తుందో చెప్పదు; అది అనుమతి కూడా కాదు.",
  hi:"चाहें तो सरकारी काउंटर की जानकारी अलग से जाँचें। अपने काम के विवरण खुद चुनें। ऊपर का सवाल यह तय नहीं करता कि कौन सा काउंटर है, और न ही यह अनुमति है।",
};

// Only the opaque visit, locale, sign-in and a currentness check cross into
// the existing desk flow. It still starts with its deliberate paper opener.
function ReviewedDecisionDesk({locale,token,visit,currentVisit}:{
  locale:ReviewLanguage;token:string;visit:object;currentVisit:()=>boolean;
}) {
  return <div data-testid="reviewed-decision-desk-handoff" className="space-y-2">
    <p className="cf-muted">{decisionDeskCopy[locale]}</p>
    <WorkAreaDeskPreview language={locale} token={token} visit={visit} currentVisit={currentVisit}/>
  </div>;
}

function ReviewedIntentReadout({locale, scope, access, currentMark, raw}: {
  locale: ReviewLanguage; scope: LocalComposerReviewScope; access: ReviewedIntentAccess; currentMark: () => Mark | null; raw:string;
}) {
  const words = intentCopy[locale];
  const [draft, setDraft] = useState<IntentDraft | null>(null);
  const active = useRef<IntentDraft | null>(null);
  const request = useRef<AbortController | null>(null);
  const openToken = useRef<object | null>(null);
  const openStamp = useMemo(() => ({}), [scope, draft]);
  const update = (next: IntentDraft | null) => { openToken.current = null; active.current = next; setDraft(next); };
  useLayoutEffect(() => {
    openToken.current = openStamp;
    return () => { if (openToken.current === openStamp) openToken.current = null; };
  }, [openStamp]);
  useLayoutEffect(() => {
    const cancel = () => { request.current?.abort(); request.current = null; };
    const retire = () => {
      cancel();
      if (active.current) update(null);
    };
    scope.onRetireIntent = retire;
    return () => {
      if (scope.onRetireIntent === retire) scope.onRetireIntent = null;
      active.current = null;
      cancel();
    };
  }, [scope]);
  const current = (before: IntentDraft) => scope.live && active.current === before && before.scope === scope;
  const shown = draft?.scope === scope ? draft : null;
  const deskVisit=useMemo(()=>({}),[shown,scope,access.token,locale]);
  useLayoutEffect(() => {
    if (shown?.phase !== "queued" || !shown.request || !current(shown)) return;
    // Reconcile actual DOM selection in case it changed before this commit.
    currentMark();
    if (!current(shown)) return;
    const {request: body, ...rest} = shown;
    const sending: IntentDraft = {...rest, queuedFrom: undefined, phase: "sending", request: body};
    const controller = new AbortController();
    update(sending);
    request.current = controller;
    const stillSending = () => current(sending) && request.current === controller && !controller.signal.aborted;
    void (async () => {
      try {
        const event = await apiClient.streamReviewedIntent(body, access.token, controller.signal);
        if (!stillSending()) return;
        currentMark();
        if (!stillSending()) return;
        if (!access.claimTurn(event.turn_id)) { update({...sending, phase: "unavailable"}); return; }
        update({...sending, phase: "result", result: event.payload.reviewed_intent_result});
      } catch {
        if (stillSending()) update({...sending, phase: "unavailable"});
      } finally {
        if (request.current === controller) request.current = null;
      }
    })();
  }, [shown]);
  function edit(before: IntentDraft, intent: Intent | "", basis: Basis | "") {
    const present = active.current;
    if (!scope.live || before.scope !== scope ||
        (present !== before && !(present?.phase === "queued" && present.queuedFrom === before))) return;
    request.current?.abort();
    request.current = null;
    update({visit: before.visit, scope, intent, basis, phase: "choose", request: null, result: null});
  }

  return <div data-testid="reviewed-intent-access">
    <button type="button" className="cf-utility" data-testid="reviewed-intent-open" disabled={!!shown} onClick={() => {
      if (!scope.live || openToken.current !== openStamp || active.current) return;
      currentMark();
      if (!scope.live || openToken.current !== openStamp || active.current) return;
      scope.onRetireCritique?.();
      update({visit: {}, scope, intent: "", basis: "", phase: "choose", request: null, result: null});
    }}>{words.open}</button>
    {shown && <div data-testid="reviewed-intent-panel">
      <button type="button" className="cf-utility" data-testid="reviewed-intent-close" onClick={() => {
        if (scope.live && active.current?.visit === shown.visit) scope.onRetireIntent?.();
      }}>{words.close}</button>
      <p className="cf-muted">{words.help}</p>
      <label>{words.purpose} <select data-testid="reviewed-intent-purpose" value={shown.intent} onChange={event => {
        const value = event.currentTarget.value;
        if (value === "" || intentChoices.some(item => item === value)) edit(shown, value as Intent | "", "");
      }}><option value="">{words.choose}</option>{intentChoices.map(item =>
        <option key={item} value={item}>{words.purposes[item]}</option>)}</select></label>
      {shown.intent && <label>{words.basis} <select data-testid="reviewed-intent-basis" value={shown.basis} onChange={event => {
        const value = event.currentTarget.value;
        if (value === "" || (shown.intent && basisChoices[shown.intent].some(item => item === value))) {
          edit(shown, shown.intent, value as Basis | "");
        }
      }}><option value="">{words.choose}</option>{basisChoices[shown.intent].map(item =>
        <option key={item} value={item}>{words.bases[item]}</option>)}</select></label>}
      {shown.phase === "choose" && <button type="button" className="cf-utility" data-testid="reviewed-intent-review"
        disabled={!shown.intent || !shown.basis} onClick={() => {
          if (!current(shown)) return;
          currentMark();
          if (!current(shown)) return;
          const reviewed = makeReviewedIntent(locale, shown.intent, shown.basis);
          if (reviewed) update({...shown, phase: "reviewed", request: reviewed});
        }}>{words.review}</button>}
      {shown.phase === "reviewed" && shown.request && <div data-testid="reviewed-intent-preview">
        <p>{words.preview}</p>
        <details><summary>{words.fields}</summary><pre data-testid="reviewed-intent-wire-preview">{JSON.stringify(shown.request)}</pre></details>
        <button type="button" className="cf-utility" data-testid="reviewed-intent-send" onClick={() => {
          if (!current(shown)) return;
          currentMark();
          if (current(shown)) update({...shown, phase: "queued", queuedFrom: shown});
        }}>{words.send}</button>
      </div>}
      {(shown.phase === "queued" || shown.phase === "sending") && <p role="status">{words.waiting}</p>}
      {shown.phase === "unavailable" && <p role="status" data-testid="reviewed-intent-unavailable">{words.unavailable}</p>}
      {shown.phase === "result" && shown.result && <div role="status" data-testid="reviewed-intent-result">
        <p>{words.checks[shown.result.next_check]}</p><p>{words.boundary}</p>
      </div>}
      {OperatingHandover && shown.phase==="result" && shown.intent==="operate" && shown.basis==="handover_question" && shown.result?.intent==="operate" && shown.result.status==="one_check" && shown.result.next_check==="rehearse_handover" &&
        <Suspense fallback={null}><OperatingHandover language={locale} token={access.token} visit={deskVisit} current={()=>{if(!current(shown))return false;currentMark();return current(shown);}}/></Suspense>}
      {OperatingReceiptHandoff && shown.phase==="result" && shown.intent==="operate" && shown.basis==="payment_status_question" && shown.result?.intent==="operate" && shown.result.status==="one_check" && shown.result.next_check==="check_payment_record" &&
        <Suspense fallback={null}><OperatingReceiptHandoff language={locale} token={access.token} visit={deskVisit} current={()=>{if(!current(shown))return false;currentMark();return current(shown);}}/></Suspense>}
      {EarningOptions && shown.phase==="result" && shown.intent==="discover" && shown.result?.intent==="discover" &&
        ((shown.basis==="available_tools_time_reported" && shown.result.status==="one_check" && shown.result.next_check==="compare_no_spend_tasks") ||
         (shown.basis==="unknown" && shown.result.status==="needs_clarification" && shown.result.next_check==="clarify_available_tools_time")) &&
        <Suspense fallback={null}><EarningOptions locale={locale} visit={deskVisit} token={access.token} source={{raw,mark:currentMark}} current={()=>{
          if(!current(shown))return false;currentMark();return current(shown);
        }}/></Suspense>}
      {shown.phase==="result" && shown.intent==="discover" && shown.basis==="available_tools_time_reported" &&
        shown.result?.status==="one_check" && shown.result.intent==="discover" && shown.result.next_check==="compare_no_spend_tasks" &&
        <ReviewedDiscoveryComparison locale={locale} visit={deskVisit} serviceToken={access.token} currentVisit={()=>{
          if(!current(shown))return false;
          currentMark();
          return current(shown);
        }}/>}
      {shown.phase==="result" && shown.result?.status==="one_check" &&
        (shown.result.intent==="critique" || shown.result.intent==="discover") &&
        <ReviewedDecisionDesk locale={locale} token={access.token} visit={deskVisit} currentVisit={()=>{
          if(!current(shown))return false;
          currentMark(); // Reconcile DOM selection; a mark is not required.
          return current(shown);
        }}/>}
    </div>}
  </div>;
}

type CritiqueBasis = ReviewedCritiqueRequest["reviewed_intent"];
type Friction = CritiqueBasis["friction"];
type Feasibility = CritiqueBasis["buyer_conversation"];
type CritiqueField = "friction" | "buyer_conversation" | "observe_current_process";
type OptionRoute = Extract<ReviewedCritiqueResult,{status:"compare_two"}>["options"][number]["route"];
type Held = Extract<ReviewedCritiqueResult,{status:"conversation_only"|"observation_only"}>["held_prerequisite"];
const frictions = ["founder_reported_current","hypothesis","unknown"] as const;
const feasibility = ["yes","no","unknown"] as const;

type CritiqueCopy = {
  open:string; close:string; scope:string; fields:Record<CritiqueField,string>; review:string; preview:string; ask:string;
  frictions:Record<Friction,string>; feasibility:Record<Feasibility,string>; heading:string;
  options:Record<OptionRoute,readonly [string,string,string]>;
  holds:Record<Held,string>; questions:Record<ReviewedCritiqueResult["question"],string>;
};
const critiqueCopy: Record<ReviewLanguage,CritiqueCopy> = {
  en: {
    open:"Compare no-spend idea checks", close:"Close idea checks",
    scope:"Pick what you know and which checks you could do without spending. This is separate from your message.",
    fields:{friction:"What do you know about the problem people face now?",
      buyer_conversation:"Could you ask a potential buyer one question without spending?",
      observe_current_process:"Could you watch how it is done now without contacting the buyer or spending?"},
    review:"Review my three choices", preview:"This sends only your three choices and language for a no-spend idea check, using your sign-in.", ask:"Ask for checks",
    frictions:{founder_reported_current:"I noticed the problem in how it is done now",hypothesis:"I think there may be a problem",unknown:"I don’t know yet"},
    feasibility:{yes:"Yes",no:"No",unknown:"I don’t know"},heading:"Possible no-spend checks",
    options:{
      ask_buyer_current_alternative:["Ask a potential buyer what they do now","You said you could ask. You may learn what they say they do now.","Their answer is not proof of what they do."],
      observe_current_process_without_contact:["Watch the current process without contacting the buyer","You said you could watch. You may see where the process becomes difficult.","Watching does not tell you what the buyer prefers."],
    },
    holds:{observation_reported_unavailable:"You said watching the process is not possible now.",
      observation_feasibility_unknown:"It is not yet clear whether you can watch the process.",
      conversation_reported_unavailable:"You said asking a buyer is not possible now.",
      conversation_feasibility_unknown:"It is not yet clear whether you can ask a buyer."},
    questions:{is_friction_reported_or_assumed:"Did you notice the problem yourself, or are you wondering if it exists?",
      has_friction_been_observed:"What could you look for to see whether the problem actually occurs?",
      is_buyer_conversation_feasible:"Could you ask a potential buyer one question without spending?",
      is_process_observation_feasible:"Could you watch the current process without spending or contacting the buyer?",
      is_either_no_spend_check_possible_later:"Could either no-spend check be possible later?",
      recheck_reviewed_basis:"Can you review what you know and which checks you could do?",
      which_uncertainty_matters_alternative_or_process:"Which is more useful to learn first: what the buyer says they do, or where the process gets difficult?",
      what_does_buyer_do_instead:"What does the buyer do instead today?",
      where_does_current_process_become_difficult:"Where does the current process become difficult?"},
  },
  te: {
    open:"ఖర్చు లేకుండా ఆలోచనను చూసే మార్గాలను పోల్చండి", close:"ఈ పరిశీలనను మూయండి",
    scope:"మీకు తెలిసింది, ఖర్చు లేకుండా చేయగలిగింది ఎంచుకోండి. ఇది పైన రాసిన సందేశానికి వేరు.",
    fields:{friction:"ప్రస్తుతం ఎదురయ్యే ఇబ్బంది గురించి మీకు ఏం తెలుసు?",
      buyer_conversation:"ఖర్చు లేకుండా ఒక కొనుగోలుదారుని ఒక ప్రశ్న అడగగలరా?",
      observe_current_process:"ఖర్చు చేయకుండా, కొనుగోలుదారుని సంప్రదించకుండా, ఇప్పుడు పని ఎలా జరుగుతుందో చూడగలరా?"},
    review:"నా మూడు ఎంపికలను చూడండి", preview:"మీ ఖాతాతో, ఖర్చు లేని పరిశీలన కోసం మీ మూడు ఎంపికలు, భాష మాత్రమే పంపుతాం.", ask:"పరిశీలన కోసం అడగండి",
    frictions:{founder_reported_current:"ఇప్పుడు పని చేసే తీరులో ఆ ఇబ్బందిని గమనించాను",hypothesis:"ఆ ఇబ్బంది ఉండొచ్చని అనుకుంటున్నాను",unknown:"ఇంకా తెలియదు"},
    feasibility:{yes:"అవును",no:"కాదు",unknown:"తెలియదు"},heading:"ఖర్చు లేకుండా చూసే మార్గాలు",
    options:{
      ask_buyer_current_alternative:["ఒక కొనుగోలుదారుని ఇప్పుడు ఏం చేస్తున్నారో అడగండి","అడగగలనని చెప్పారు. ఇప్పుడు ఏం చేస్తున్నారని వారు చెబుతారో తెలుసుకోవచ్చు.","వారు చెప్పింది, చేసేదానికి రుజువు కాదు."],
      observe_current_process_without_contact:["కొనుగోలుదారుని సంప్రదించకుండా ప్రస్తుత పనిని గమనించండి","గమనించగలనని చెప్పారు. ఎక్కడ ఇబ్బంది వస్తుందో చూడవచ్చు.","చూడటం వల్ల కొనుగోలుదారు ఏది ఇష్టపడతారో తెలియదు."],
    },
    holds:{observation_reported_unavailable:"ఇప్పుడు పనిని గమనించడం కుదరదని చెప్పారు.",
      observation_feasibility_unknown:"పనిని గమనించగలరో లేదో ఇంకా తెలియదు.",
      conversation_reported_unavailable:"ఇప్పుడు కొనుగోలుదారుని అడగడం కుదరదని చెప్పారు.",
      conversation_feasibility_unknown:"కొనుగోలుదారుని అడగగలరో లేదో ఇంకా తెలియదు."},
    questions:{is_friction_reported_or_assumed:"ఆ ఇబ్బందిని మీరు గమనించారా, లేక ఉండొచ్చని అనుకుంటున్నారా?",
      has_friction_been_observed:"ఆ ఇబ్బంది నిజంగా వస్తుందో తెలుసుకోవడానికి ఏం గమనించవచ్చు?",
      is_buyer_conversation_feasible:"ఖర్చు లేకుండా ఒక కొనుగోలుదారుని ఒక ప్రశ్న అడగగలరా?",
      is_process_observation_feasible:"ఖర్చు చేయకుండా, కొనుగోలుదారుని సంప్రదించకుండా ఇప్పుడు పని ఎలా జరుగుతుందో చూడగలరా?",
      is_either_no_spend_check_possible_later:"ఖర్చు లేని ఈ రెండు మార్గాల్లో ఒకటైనా తర్వాత కుదురుతుందా?",
      recheck_reviewed_basis:"మీకు తెలిసినది, చేయగలిగినది మళ్లీ చూసుకుంటారా?",
      which_uncertainty_matters_alternative_or_process:"ముందు ఏది తెలుసుకోవడం ఉపయోగం: కొనుగోలుదారు ఏం చేస్తున్నారని చెబుతారో, లేక పనిలో ఎక్కడ ఇబ్బంది వస్తుందో?",
      what_does_buyer_do_instead:"కొనుగోలుదారు ఇప్పుడు దీనికి బదులుగా ఏం చేస్తున్నారు?",
      where_does_current_process_become_difficult:"ఇప్పుడు పని చేసే తీరులో ఎక్కడ ఇబ్బంది వస్తుంది?"},
  },
  hi: {
    open:"बिना खर्च आइडिया जाँचने के तरीके देखें", close:"आइडिया की जाँच बंद करें",
    scope:"चुनें कि आपको क्या पता है और बिना खर्च क्या जाँच सकते हैं। यह ऊपर के संदेश से अलग है।",
    fields:{friction:"अभी लोगों को जो दिक्कत है, उसके बारे में आपको क्या पता है?",
      buyer_conversation:"क्या बिना खर्च किसी संभावित खरीदार से एक सवाल पूछ सकते हैं?",
      observe_current_process:"क्या बिना खर्च या खरीदार से बात किए देख सकते हैं कि अभी काम कैसे होता है?"},
    review:"अपनी तीन पसंद देखें", preview:"आपके साइन-इन से, बिना खर्च की जाँच के लिए सिर्फ़ आपके तीन विकल्प और भाषा भेजी जाएगी।", ask:"जाँच के तरीके पूछें",
    frictions:{founder_reported_current:"मैंने अभी काम करने के तरीके में दिक्कत देखी है",hypothesis:"मुझे लगता है कि दिक्कत हो सकती है",unknown:"अभी पता नहीं"},
    feasibility:{yes:"हाँ",no:"नहीं",unknown:"पता नहीं"},heading:"बिना खर्च जाँचने के तरीके",
    options:{
      ask_buyer_current_alternative:["किसी संभावित खरीदार से पूछें कि वह अभी क्या करता है","आपने कहा कि पूछ सकते हैं। पता चल सकता है कि उनके मुताबिक़ अभी क्या करते हैं।","उनका जवाब उनके असल काम का सबूत नहीं है।"],
      observe_current_process_without_contact:["खरीदार से संपर्क किए बिना देखें कि अभी काम कैसे होता है","आपने कहा कि देख सकते हैं। पता चल सकता है कि काम कहाँ मुश्किल होता है।","देखने से यह नहीं पता चलता कि खरीदार क्या पसंद करता है।"],
    },
    holds:{observation_reported_unavailable:"आपने कहा कि अभी काम होते देखना मुमकिन नहीं है।",
      observation_feasibility_unknown:"अभी पता नहीं कि आप काम होते देख सकते हैं या नहीं।",
      conversation_reported_unavailable:"आपने कहा कि अभी खरीदार से पूछना मुमकिन नहीं है।",
      conversation_feasibility_unknown:"अभी पता नहीं कि आप खरीदार से पूछ सकते हैं या नहीं।"},
    questions:{is_friction_reported_or_assumed:"क्या आपने यह दिक्कत खुद देखी है, या बस लगता है कि हो सकती है?",
      has_friction_been_observed:"यह देखने के लिए क्या जाँचेंगे कि दिक्कत सच में होती है?",
      is_buyer_conversation_feasible:"क्या बिना खर्च किसी संभावित खरीदार से एक सवाल पूछ सकते हैं?",
      is_process_observation_feasible:"क्या बिना खर्च या खरीदार से बात किए देख सकते हैं कि अभी काम कैसे होता है?",
      is_either_no_spend_check_possible_later:"क्या बाद में बिना खर्च इनमें से कोई जाँच कर सकते हैं?",
      recheck_reviewed_basis:"क्या फिर से देख सकते हैं कि आपको क्या पता है और क्या जाँच सकते हैं?",
      which_uncertainty_matters_alternative_or_process:"पहले क्या जानना ज़्यादा काम आएगा: खरीदार के मुताबिक़ वह क्या करता है, या काम कहाँ मुश्किल होता है?",
      what_does_buyer_do_instead:"खरीदार आज इसकी जगह क्या करता है?",
      where_does_current_process_become_difficult:"अभी काम करने में दिक्कत कहाँ आती है?"},
  },
};

type CritiqueLink=Readonly<{source:OfferedChoice;caseScope:DiscoveryCase;grant:NonNullable<ReturnType<typeof adoptDiscoveryIdea>>}>;
type CritiqueDraft = Readonly<{
  link?:CritiqueLink;
  scope: LocalComposerReviewScope; visit:object; friction:Friction|""; buyer_conversation:Feasibility|"";
  observe_current_process:Feasibility|""; phase:"choose"|"reviewed"|"queued"|"sending"|"result"|"unavailable";
  request:ReviewedCritiqueRequest|null; result:ReviewedCritiqueResult|null; queuedFrom?:CritiqueDraft;
}>;

function ReviewedCritiqueReadout({locale,scope,access,currentMark}: {
  locale:ReviewLanguage; scope:LocalComposerReviewScope; access:ReviewedIntentAccess; currentMark:()=>Mark|null;
}) {
  const words=critiqueCopy[locale], common=intentCopy[locale],bus=useChosenIdea(),hw=(k:Parameters<typeof handoffWord>[1])=>handoffWord(locale,k);
  const pending=bus?.offered&&bus.isLive(bus.offered)?bus.offered:null;
  const [draft,setDraft]=useState<CritiqueDraft|null>(null);
  const active=useRef<CritiqueDraft|null>(null), request=useRef<AbortController|null>(null);
  const allowedOpen=useRef<object|null>(null);
  const openStamp=useMemo(()=>({}),[scope,draft]);
  function change(next:CritiqueDraft|null) { allowedOpen.current=null;active.current=next;setDraft(next); }
  function linked(d:CritiqueDraft){return !d.link||!!bus&&bus.isLive(d.link.source)&&readDiscoveryIdea(d.link.grant,d.link.caseScope)!==null;}
  function current(before:CritiqueDraft) { return scope.live && before.scope===scope && active.current===before && linked(before); }
  const shown=draft?.scope===scope && linked(draft)?draft:null;
  useLayoutEffect(()=>{const prior=active.current;if(prior?.link&&!linked(prior)){request.current?.abort();request.current=null;change(null);}},[bus?.offered,scope,locale]);
  const deskVisit=useMemo(()=>({}),[shown,scope,access.token,locale]);
  useLayoutEffect(()=>{
    allowedOpen.current=openStamp;
    return ()=>{if(allowedOpen.current===openStamp)allowedOpen.current=null;};
  },[openStamp]);
  useLayoutEffect(()=>{
    function cancel(){request.current?.abort();request.current=null;}
    function retire(){cancel();if(active.current)change(null);}
    scope.onRetireCritique=retire;
    return ()=>{
      cancel();active.current=null;
      if(scope.onRetireCritique===retire)scope.onRetireCritique=null;
    };
  },[scope]);
  useLayoutEffect(()=>{
    if(shown?.phase!=="queued" || !shown.request || !current(shown))return;
    currentMark();
    if(!current(shown))return;
    const body=shown.request,controller=new AbortController();
    const sending:CritiqueDraft={...shown,phase:"sending",queuedFrom:undefined};
    change(sending);request.current=controller;
    const stillSending=()=>current(sending) && request.current===controller && !controller.signal.aborted;
    void (async()=>{
      try{
        const event=await apiClient.streamReviewedCritique(body,access.token,controller.signal);
        if(!stillSending())return;
        currentMark();
        if(!stillSending())return;
        if(!access.claimTurn(event.turn_id)){change({...sending,phase:"unavailable"});return;}
        change({...sending,phase:"result",result:event.payload.reviewed_intent_result});
      }catch{
        if(stillSending())change({...sending,phase:"unavailable"});
      }finally{
        if(request.current===controller)request.current=null;
      }
    })();
  },[shown]);
  function edit(before:CritiqueDraft, next:Pick<CritiqueDraft,CritiqueField>) {
    const present=active.current;
    if(!scope.live || before.scope!==scope || !linked(before)||
       (before!==present && !(present?.phase==="queued" && present.queuedFrom===before)))return;
    request.current?.abort();request.current=null;
    change({...before,...next,phase:"choose",request:null,result:null,queuedFrom:undefined});
  }
  const result=shown?.phase==="result" ? shown.result : null;
  const options=!result || result.status==="needs_clarification" ? [] :
    result.status==="compare_two" ? result.options : [result.option];
  const pendingStamp=useMemo(()=>({}),[pending,scope,draft]);
  const validPending=useRef<object|null>(null);
  useLayoutEffect(()=>{validPending.current=pending&&shown?.link?.source!==pending?pendingStamp:null;
    return()=>{if(validPending.current===pendingStamp)validPending.current=null};},[pendingStamp]);
  function pendingCurrent(s:OfferedChoice){return !!bus&&scope.live&&validPending.current===pendingStamp&&active.current===draft&&pending===s&&bus.isLive(s);}
  function acceptOffered(s:OfferedChoice){
    if(!bus||!pendingCurrent(s))return;
    currentMark();if(!pendingCurrent(s))return;
    const visit=Object.freeze({}),caseScope:DiscoveryCase=Object.freeze({owner:bus.owner,business:bus.business,contextVisit:bus.contextVisit,revision:visit,day:indiaReviewDay(new Date())});
    let validating=true;
    const targetCurrent=()=>scope.live&&bus.isLive(s)&&(validating?pendingCurrent(s):active.current?.visit===visit);
    const grant=adoptDiscoveryIdea(s.offer,caseScope,true,targetCurrent);
    if(!grant||!pendingCurrent(s)||readDiscoveryIdea(grant,caseScope)===null)return;
    validPending.current=null;request.current?.abort();request.current=null;validating=false;
    change({scope,visit,link:{source:s,caseScope,grant},friction:"",buyer_conversation:"",observe_current_process:"",phase:"choose",request:null,result:null});
  }
  return <div data-testid="reviewed-critique-access">
    {pending&&shown?.link?.source!==pending&&<aside data-testid="discovery-challenge-pending" className="space-y-2 rounded-xl border p-3">
       <b>{hw("heading")}: {hw(pending.route)}</b>{pending.label&&<> · <bdi>{pending.label}</bdi></>}
       <p>{hw("scope")}</p>
       <button type="button" data-testid="discovery-challenge-use" className="cf-utility min-h-[48px]" onClick={()=>acceptOffered(pending)}>{hw("adopt")}</button>
       <button type="button" data-testid="discovery-challenge-skip" className="cf-utility min-h-[48px]" onClick={()=>{if(bus&&pendingCurrent(pending)){validPending.current=null;bus.clear(pending)}}}>{hw("decline")}</button>
     </aside>}
    <button type="button" className="cf-utility" data-testid="reviewed-critique-open" disabled={!!shown} onClick={()=>{
      if(!scope.live || allowedOpen.current!==openStamp || active.current)return;
      currentMark();
      if(!scope.live || allowedOpen.current!==openStamp || active.current)return;
      scope.onRetireIntent?.();
      change({scope,visit:{},friction:"",buyer_conversation:"",observe_current_process:"",phase:"choose",request:null,result:null});
    }}>{words.open}</button>
    {shown && <div data-testid="reviewed-critique-panel">
      <button type="button" className="cf-utility" data-testid="reviewed-critique-close" onClick={()=>{
        if(scope.live && active.current?.visit===shown.visit){scope.onRetireCritique?.();if(shown.link)bus?.clear(shown.link.source);}
      }}>{words.close}</button>
      {shown.link&&<div data-testid="discovery-challenge-subject" data-route={shown.link.source.route}><p>{hw("heading")}: {hw(shown.link.source.route)}{shown.link.source.label&&<> · <bdi>{shown.link.source.label}</bdi></>}</p><p>{hw("scope")}</p></div>}
      <p className="cf-muted">{words.scope}</p>
      <label>{words.fields.friction} <select data-testid="reviewed-critique-friction" value={shown.friction} onChange={e=>{
        const value=e.currentTarget.value;
        if(value==="" || frictions.some(x=>x===value))edit(shown,{...shown,friction:value as Friction|""});
      }}><option value="">{common.choose}</option>{frictions.map(x=><option key={x} value={x}>{words.frictions[x]}</option>)}</select></label>
      {(["buyer_conversation","observe_current_process"] as const).map((field,i)=><label key={field}>{words.fields[field]}
        <select data-testid={i===0?"reviewed-critique-conversation":"reviewed-critique-observation"} value={shown[field]} onChange={e=>{
          const value=e.currentTarget.value;
          if(value==="" || feasibility.some(x=>x===value))edit(shown,{...shown,[field]:value as Feasibility|""});
        }}><option value="">{common.choose}</option>{feasibility.map(x=><option key={x} value={x}>{words.feasibility[x]}</option>)}</select>
      </label>)}
      {shown.phase==="choose" && <button type="button" className="cf-utility" data-testid="reviewed-critique-review"
        disabled={!shown.friction || !shown.buyer_conversation || !shown.observe_current_process} onClick={()=>{
          if(!current(shown) || !shown.friction || !shown.buyer_conversation || !shown.observe_current_process)return;
          currentMark();if(!current(shown))return;
          const reviewed:ReviewedCritiqueRequest={reviewed_intent:{version:2,intent:"critique",mode:"no_spend_only",
            friction:shown.friction,buyer_conversation:shown.buyer_conversation,observe_current_process:shown.observe_current_process},
            language_code:locale,hide_amounts:false};
          change({...shown,phase:"reviewed",request:reviewed});
        }}>{words.review}</button>}
      {shown.phase==="reviewed" && shown.request && <div data-testid="reviewed-critique-preview">
        <p>{words.preview}</p><p>{common.preview}</p>
        <details><summary>{common.fields}</summary><pre data-testid="reviewed-critique-wire-preview">{JSON.stringify(shown.request)}</pre></details>
        <button type="button" className="cf-utility" data-testid="reviewed-critique-ask" onClick={()=>{
          if(!current(shown))return;
          currentMark();if(current(shown))change({...shown,phase:"queued",queuedFrom:shown});
        }}>{words.ask}</button>
      </div>}
      {(shown.phase==="queued" || shown.phase==="sending") && <p role="status">{common.waiting}</p>}
      {shown.phase==="unavailable" && <p role="status" data-testid="reviewed-critique-unavailable">{common.unavailable}</p>}
      {result && <div role="status" data-testid="reviewed-critique-result" data-status={result.status}>
        {options.length>0 && <><p>{words.heading}</p><ul>{options.map(o=>{
          const [title,learn,limit]=words.options[o.route];
          return <li key={o.route} data-testid="reviewed-critique-option"><strong>{title}</strong><p>{learn}</p><p>{limit}</p></li>;
        })}</ul></>}
        {"held_prerequisite" in result && <p data-testid="reviewed-critique-held">{words.holds[result.held_prerequisite]}</p>}
        <p data-testid="reviewed-critique-question">{words.questions[result.question]}</p>
        <p>{common.boundary}</p>
      </div>}
      {CritiqueTrialHandoff && result && result.status!=="needs_clarification" && <Suspense fallback={null}><CritiqueTrialHandoff result={result}
        locale={locale} lease={deskVisit} current={()=>{if(!current(shown))return false;currentMark();return current(shown);}}/></Suspense>}
      {result && (result.status==="compare_two" || result.status==="conversation_only" || result.status==="observation_only") &&
        <ReviewedDecisionDesk locale={locale} token={access.token} visit={deskVisit} currentVisit={()=>{
          if(!current(shown))return false;
          currentMark();
          return current(shown);
        }}/>}
    </div>}
  </div>;
}

type Checked = ReturnType<typeof openLocalReview>;
type Draft = Readonly<{
  scope: LocalComposerReviewScope; checked: Checked;
  role: ContextRole | ""; meaning: ContextMeaning | ""; result: LocalReview | null;
  earlier: Mark | null; waitingForReplacement: boolean;
}>;
export default function LocalContextReview({ locale, raw, scope, currentMark, reviewedIntent, interpretationToken }: {
  locale: ReviewLanguage; raw: string; scope: LocalComposerReviewScope;
  currentMark: () => Mark | null; reviewedIntent?: ReviewedIntentAccess; interpretationToken?:string;
}) {
  const words=copy[locale];
  const candidateSupplier=founderTurnCandidateEnabled?getFounderTurnCandidateSupplier():undefined;
  const networkToken=founderTurnCandidateEnabled&&!candidateSupplier?interpretationToken:undefined;
  const [draft,setDraft]=useState<Draft|null>(null);
  const active=useRef<Draft|null>(null);
  const allowedOpen=useRef<object|null>(null);
  const openStamp=useMemo(()=>({}),[scope,draft]);
  useLayoutEffect(() => {
    allowedOpen.current=openStamp;
    return () => { if (allowedOpen.current===openStamp) allowedOpen.current=null; };
  },[openStamp]);
  useLayoutEffect(() => {
    active.current=null;
    setDraft(null);
    const retireSelection=() => {
      scope.onRetireTime?.();scope.onRetireCash?.();
      scope.onRetireIntent?.();
      scope.onRetireCritique?.();
      scope.onRetireCandidate?.("selection");
      const current=active.current;
      if (!scope.live || !current || current.scope!==scope) return;
      // Keep only the already-chosen old reference and role if the founder
      // intentionally entered replacement mode. No prior assertion or
      // result survives either direction of an observed selection change.
      update(current.waitingForReplacement ? {...current,meaning:"",result:null} : null);
    };
    scope.onSelectionChange=retireSelection;
    return () => {
      active.current=null;
      if (scope.onSelectionChange===retireSelection) scope.onSelectionChange=null;
    };
  }, [scope]);
  function update(next:Draft|null) { allowedOpen.current=null; active.current=next; setDraft(next); }
  function live(previous:Draft):boolean { return scope.live && previous.scope===scope && active.current===previous; }
  function start() {
    if (!scope.live || allowedOpen.current!==openStamp) return;
    const mark=currentMark();
    if (!scope.live || allowedOpen.current!==openStamp) return;
    const checked=openLocalReview(raw,locale,mark);
    update({scope,checked,role:"",meaning:"",result:null,earlier:null,waitingForReplacement:false});
  }
  // A retained handler can only act for the exact live draft; selecting new
  // words, closing, or editing the composer cannot reapply its result.
  const shown = draft?.scope===scope ? draft : null;
  const marked = shown?.checked.kind==="ready" ? shown.checked.span : null;
  const same = (a: Mark | null, b: Mark) => !!a && a.start===b.start && a.end===b.end;
  const offset = (a: Mark): Mark => ({start:a.start,end:a.end});
  function checkChoice(previous: Draft, selected: Mark, earlier: Mark | null) {
    if (!live(previous) || !same(currentMark(),selected)) return;
    const current = () => live(previous) && same(currentMark(),selected);
    const lease=localContextAdjudicator.open(raw,locale,offset(selected),earlier,current);
    const result=lease ? localContextAdjudicator.confirm(lease,currentMark(),previous.role,previous.meaning)
      : {kind:"ask",ask:earlier?"replacement":"markWords"} as const;
    if (current()) update({...previous,result});
  }
  return <DiscoveryCritiqueBridge owner={reviewedIntent?.critiqueV2?scope.privateTimeOwner:undefined} business={scope.privateTimeBusiness} visit={scope}><PrivateTimeBridge owner={reviewedIntent?scope.privateTimeOwner:undefined} business={scope.privateTimeBusiness} visit={scope}><PrivateCashBridge><section data-testid="local-context-review" aria-label={words.open}>
    <p className="cf-muted">{words.help}</p>
    <p className="cf-muted">{words.manual}</p>
    <button type="button" className="cf-utility" data-testid="local-context-open" disabled={!raw.trim()} onClick={start}>{words.open}</button>
    {shown && <div data-testid="local-context-panel">
      <button type="button" className="cf-utility" data-testid="local-context-close" onClick={()=>{if(live(shown)){scope.onRetireIntent?.();scope.onRetireCritique?.();scope.onRetireCandidate?.();update(null);}}}>{words.close}</button>
      {shown.checked.kind==="blocked" ? <p role="status" data-testid="local-context-withheld">{words.blocked}</p> :
        !marked ? <p role="status" data-testid="local-context-question">{words.asks[shown.checked.kind==="ready" &&
          shown.checked.ask!=="businessLink" ? "markWords" : shown.checked.ask]}</p> :
        <>
          {shown.waitingForReplacement && <p role="status" data-testid="local-context-replacement-instructions">{words.selectReplacement}</p>}
          <label>{words.role} <select data-testid="local-context-role" value={shown.role} disabled={shown.earlier!==null} onChange={e=>{
            const value=e.currentTarget.value;
            if (live(shown) && shown.earlier===null && roles.some(role=>role===value)) update({...shown,role:value as ContextRole,result:null});
          }}><option value="">{words.choose}</option>{roles.map(r=><option key={r} value={r}>{words.roles[r]}</option>)}</select></label>
          <label>{words.meaning} <select data-testid="local-context-meaning" value={shown.meaning} onChange={e=>{
            const value=e.currentTarget.value;
            if (live(shown) && meanings.some(meaning=>meaning===value)) update({...shown,meaning:value as ContextMeaning,result:null});
          }}><option value="">{words.choose}</option>{meanings.map(m=><option key={m} value={m}>{words.meanings[m]}</option>)}</select></label>
          {shown.earlier===null && <button type="button" className="cf-utility" data-testid="local-context-start-correction"
            disabled={!shown.role} onClick={()=>{
              if (live(shown) && shown.role && same(currentMark(),marked)) {
                update({...shown,earlier:offset(marked),waitingForReplacement:true,meaning:"",result:null});
              }
            }}>{words.startCorrection}</button>}
          {shown.waitingForReplacement ? <button type="button" className="cf-utility" data-testid="local-context-review-replacement"
            disabled={!shown.role || !shown.meaning} onClick={()=>{
              if (!live(shown)) return;
              const selected=currentMark();
              if (!selected) { update({...shown,result:{kind:"ask",ask:"replacement"}});return; }
              checkChoice(shown,selected,shown.earlier);
            }}>{words.replacementReview}</button> :
            <button type="button" className="cf-utility" data-testid="local-context-review-choice"
              disabled={!shown.role || !shown.meaning} onClick={()=>{
                if (!live(shown)) return;
                if (!same(currentMark(),marked)) {
                  update({...shown,result:{kind:"ask",ask:"markWords"}}); return;
                }
                checkChoice(shown,marked,null);
              }}>{words.review}</button>}
          {shown.result?.kind==="ask" && <p role="status" data-testid="local-context-question">{words.asks[shown.result.ask]}</p>}
          {shown.result?.kind==="readback" && <div role="status" data-testid="local-context-readback" data-role={shown.result.role}>
            <p>{words.readback}</p><p>{words.roles[shown.result.role]}: <bdi data-testid="local-context-literal">{shown.result.literal}</bdi></p>
            <p>{words.localOnly}</p>
          </div>}
        </>}
    </div>}
    {reviewedIntent&&scope.privateTimeOwner&&scope.privateTimeBusiness&&<ManualDurationReview raw={raw} locale={locale} scope={scope} currentMark={currentMark}/>}
    {reviewedIntent&&scope.privateTimeOwner&&scope.privateTimeBusiness&&<ManualCashReview raw={raw} locale={locale} scope={scope} currentMark={currentMark}/>}
    {(candidateSupplier||networkToken) && <FounderTurnCandidateReview raw={raw} locale={locale} scope={scope} currentMark={currentMark} supplier={candidateSupplier} networkToken={networkToken}/>}
    {reviewedIntent && <ReviewedIntentReadout locale={locale} scope={scope} access={reviewedIntent} currentMark={currentMark} raw={raw}/>}
    {reviewedIntent?.critiqueV2 && <ReviewedCritiqueReadout locale={locale} scope={scope}
      access={reviewedIntent} currentMark={currentMark}/>}
  </section></PrivateCashBridge></PrivateTimeBridge></DiscoveryCritiqueBridge>;
}
