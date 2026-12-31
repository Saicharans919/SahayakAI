import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  apiClient,
  type OrderLedgerEventReceipt,
  type OrderLedgerEventRequest,
  type OrderLedgerProjectionResponse,
  type OrderCreateRequest,
  type OrderResponse,
} from "../../api/client";
import { formatApiError } from "../../api/requestPolicy";
import { formatInr } from "../../i18n/humanize";
import { pickLocalized } from "../../i18n/localize";
import { parseRupeesToPaise } from "../venture_cases/OwnerVentureCasesPanel";
import {cashReviewDay} from "../cofounder_context/cash-review-day";
import {matchesTestLedgerReceipt,matchesTestOrderResponse,testLedgerReference,testOrderCreateReference,testOrderCreateConflict,validTestLedgerProjection,validTestLedgerReceiptShape,verifiedTestLedgerRejection,type TestLedgerReference,type TestCreateReference,type TestOrderRecoveryScope} from "./test-recovery";

type SupportedLocale = "te" | "hi" | "en";
type LedgerEventType = OrderLedgerEventRequest["event_type"];
type LedgerChannel = OrderLedgerEventRequest["payment_channel"];

interface OrderLedgerPanelProps {
  locale: SupportedLocale;
  token: string;
  hideAmounts: boolean;
  initialOrderId?: string;
  recoveryScope?:TestOrderRecoveryScope;
  onClose?: () => void;
}

const COPY = {
  heading: { en: "Order ledger & conservation review", te: "ఆర్డర్లు, చెల్లింపులు", hi: "ऑर्डर और भुगतान" },
  sub: { en: "Every entry uses a unique reference and explicit review before recording. Amounts are never guessed or clamped.", te: "ప్రతి లెక్క సేవ్ చేసే ముందు చూడండి. డబ్బు ఊహించి రాయం.", hi: "हर एंट्री सेव करने से पहले जाँचें। रकम का अंदाज़ा नहीं लगाते।" },
  orderIdLabel: { en: "Order ID", te: "ఏ ఆర్డర్?", hi: "कौन सा ऑर्डर?" },
  loadBtn: { en: "Load projection", te: "లెక్క మళ్లీ చూడండి", hi: "हिसाब फिर देखें" },
  close: { en: "Close", te: "మూసివేయండి", hi: "बंद करें" },
  orderTotal: { en: "Order total", te: "ఆర్డర్ మొత్తం", hi: "ऑर्डर की रकम" },
  recognizedSales: { en: "Sales after handover, minus returns", te: "సరుకు ఇచ్చిన అమ్మకాల విలువ (తిరిగి వచ్చినవి తీసేసి)", hi: "सामान देने के बाद की बिक्री (वापसी घटाकर)" },
  advanceLiability: { en: "Advance not yet applied", te: "ఆర్డర్ లెక్కలో ఇంకా కలపని అడ్వాన్స్", hi: "ऑर्डर में अभी न जोड़ा गया एडवांस" },
  cashReceived: { en: "Physical cash received", te: "చేతికి వచ్చిన నగదు", hi: "नकद मिला" },
  digitalReceived: { en: "Digital received", te: "ఫోన్ ద్వారా వచ్చిన డబ్బు", hi: "ऑनलाइन मिला" },
  outstandingCredit: { en: "Outstanding credit", te: "ఇంకా రావాల్సిన డబ్బు", hi: "अब भी बाकी पैसे" },
  netReturns: { en: "Credit reduced by returns", te: "తిరిగి వచ్చిన సరుకుతో తగ్గిన బాకీ", hi: "सामान वापस आने से घटा उधार" },
  balanced: { en: "Totals match exactly", te: "ఆర్డర్, డబ్బు లెక్కలు సరిపోతున్నాయి", hi: "ऑर्डर और भुगतान का हिसाब मिलता है" },
  unbalanced: { en: "Needs review — totals do not match", te: "లెక్కలు సరిపోలేదు. మళ్లీ నమోదు చేసే ముందు చూడండి.", hi: "हिसाब नहीं मिलता। फिर दर्ज करने से पहले जाँचें।" },
  eventTypeLabel: { en: "Entry type", te: "ఏం జరిగింది?", hi: "क्या हुआ?" },
  channelLabel: { en: "Payment mode", te: "డబ్బు ఎలా వచ్చింది?", hi: "पैसे कैसे मिले?" },
  amountLabel: { en: "Amount (₹)", te: "డబ్బు ఎంత? (₹)", hi: "कितने पैसे? (₹)" },
  allocAdvance: { en: "Advance applied (₹)", te: "ఇప్పటికే వచ్చిన అడ్వాన్స్‌లో కలిపే డబ్బు (₹)", hi: "पहले मिले एडवांस में से जोड़ने वाली रकम (₹)" },
  allocCash: { en: "Cash now (₹)", te: "ఇప్పుడు చేతికి వచ్చిన నగదు (₹)", hi: "अभी नया नकद मिला (₹)" },
  allocDigital: { en: "Digital now (₹)", te: "ఇప్పుడు ఫోన్ ద్వారా వచ్చిన డబ్బు (₹)", hi: "अभी नया ऑनलाइन भुगतान (₹)" },
  allocCredit: { en: "Unpaid credit (₹)", te: "సరుకు ఇచ్చాక ఇంకా రావాల్సిన డబ్బు (₹)", hi: "सामान देने के बाद बाकी पैसे (₹)" },
  linkedEventLabel: { en: "Linked recorded entry", te: "సరిచేయాల్సిన పాత చెల్లింపు ఎంట్రీ", hi: "सुधारने वाली पहले की भुगतान एंट्री" },
  reviewBtn: { en: "Review entry before recording", te: "ఈ లెక్క సేవ్ చేసే ముందు చూడండి", hi: "इस एंट्री को सेव करने से पहले जाँचें" },
  confirmBtn: { en: "Confirm & record entry", te: "చూసి ఒప్పుకున్న లెక్క సేవ్ చేయండి", hi: "जाँची हुई एंट्री सेव करें" },
  cancelReviewBtn: { en: "Cancel review", te: "సేవ్ చేయకుండా వెనక్కి", hi: "सेव किए बिना लौटें" },
  reviewBanner: { en: "Review exact details carefully. Once recorded, corrections use a linked reversal instead of overwriting.", te: "లెక్క సరిగ్గా ఉందో చూడండి. సేవ్ చేసిన తర్వాత తప్పుంటే పాత ఎంట్రీతో కలిపి సరిచేయాలి. పాత లెక్కను మార్చడం, డబ్బు తిరిగి పంపడం కాదు.", hi: "ठीक से हिसाब देखें। सेव होने के बाद गलती को पुरानी एंट्री से जोड़कर सुधारें। पुरानी एंट्री बदलना या पैसे लौटाना नहीं।" },
  historyTitle: { en: "Recorded receipts in this session", te: "ఈసారి సేవ్ చేసిన లెక్కలు", hi: "इस बार सेव की गई एंट्रियाँ" },
  reconcileTitle: { en: "Check an uncertain reference", te: "పాత లెక్క సేవ్ అయిందా?", hi: "पहले की एंट्री सेव हुई थी?" },
  reconcileBtn: { en: "Check status", te: "సేవ్ అయిందా చూడండి", hi: "सेव हुई या नहीं देखें" },
  reconcileInput: { en: "Reference ID to check", te: "పాత ఎంట్రీ నంబర్", hi: "पहली एंट्री का रेफ़रेंस" },
  reconcileCommitted: { en: "Confirmed as recorded — no retry needed.", te: "సేవ్ అయింది. మళ్లీ నమోదు చేయొద్దు.", hi: "सेव हो गई थी। दोबारा दर्ज न करें।" },
  reconcileUnknown: { en: "Status not confirmed yet. Check again before recording a duplicate.", te: "సేవ్ అయిందో తెలియలేదు. మళ్లీ నమోదు చేసే ముందు చూడండి.", hi: "पक्का नहीं हुआ कि सेव हुई। दोबारा दर्ज करने से पहले जाँचें।" },
  recoveryUnavailable:{en:"This test-account session could not be verified. Return to the account before recording an entry.",te:"ఈ పరీక్ష ఖాతా సెషన్‌ను నిర్ధారించలేకపోయాం. నమోదు చేసే ముందు ఖాతాకు తిరిగి వెళ్లండి.",hi:"इस टेस्ट खाते का सत्र पक्का नहीं हुआ। कोई एंट्री दर्ज करने से पहले खाते पर लौटें।"},
  createUnknownTitle:{en:"The previous test order may already exist",te:"ముందు పరీక్ష ఆర్డర్ సేవ్ అయి ఉండవచ్చు",hi:"पहला टेस्ट ऑर्डर मौजूद हो सकता है"},
  createUnknownNote:{en:"Do not start another order. If you want to finish the same review, enter the original details again. They must match exactly. We have not confirmed whether the first request saved.",te:"కొత్త ఆర్డర్ మొదలుపెట్టవద్దు. అదే ఆర్డర్‌ను పూర్తి చేయాలంటే మొదటి వివరాలు మళ్లీ రాయండి. అవి పూర్తిగా సరిపోవాలి. మొదటి ఎంట్రీ సేవ్ అయిందో ఇంకా తెలియదు.",hi:"दूसरा ऑर्डर शुरू न करें। उसी ऑर्डर की समीक्षा पूरी करनी है तो पहली जानकारी फिर भरें। वह बिल्कुल मिलनी चाहिए। पहली बार ऑर्डर सेव हुआ या नहीं, अभी पक्का नहीं है।"},
  createRetryReview:{en:"Review the same test order again",te:"అదే పరీక్ష ఆర్డర్‌ను మళ్లీ చూడండి",hi:"उसी टेस्ट ऑर्डर की फिर जाँच करें"},
  createRetryConfirm:{en:"Send this same reviewed test order again",te:"చూసిన అదే పరీక్ష ఆర్డర్‌ను మళ్లీ పంపండి",hi:"जाँचा हुआ वही टेस्ट ऑर्डर फिर भेजें"},
  createRetryBoundary:{en:"This sends the same reference, not a read-only status check. If the order was saved, the server returns it. If it was not saved, this can create one test order. No payment or stock entry is made.",te:"ఇది అదే నంబర్‌తో మళ్లీ పంపుతుంది. సేవ్ అయిందో చూడటం మాత్రమే కాదు. ఆర్డర్ సేవ్ అయి ఉంటే అది తిరిగి కనిపిస్తుంది. లేకపోతే ఒక పరీక్ష ఆర్డర్ సేవ్ కావచ్చు. డబ్బు లేదా స్టాక్ లెక్క నమోదు కాదు.",hi:"यह उसी रेफ़रेंस से दोबारा भेजता है, सिर्फ स्थिति की जाँच नहीं है। सेव हुआ ऑर्डर है तो सर्वर वही लौटाएगा। सेव नहीं हुआ तो एक टेस्ट ऑर्डर बन सकता है। पैसे या स्टॉक की एंट्री नहीं होगी।"},
  createMismatch:{en:"The details do not match the original reviewed order. Nothing was sent. Recheck the original name, packs, amount and date.",te:"మొదట చూసిన ఆర్డర్ వివరాలు సరిపోలలేదు. ఏమీ పంపలేదు. మొదటి పేరు, ప్యాకెట్ల సంఖ్య, మొత్తం, తేదీ మళ్లీ చూడండి.",hi:"जानकारी पहले जाँचे गए ऑर्डर से नहीं मिली। कुछ नहीं भेजा गया। पहला नाम, पैकेट, रकम और तारीख फिर जाँचें।"},
  createConflict:{en:"The server reported a conflict for this reference. Do not resend it or create another order from these details. Review your existing test records separately before leaving the account.",te:"ఈ నంబర్‌కు సంబంధించిన వివరాలు సరిపోలలేదని సర్వర్ తెలిపింది. మళ్లీ పంపవద్దు లేదా ఈ వివరాలతో మరో ఆర్డర్ చేయవద్దు. ఖాతా నుంచి బయటకు వెళ్లే ముందు పాత పరీక్ష లెక్కలు విడిగా చూసుకోండి.",hi:"सर्वर ने इस रेफ़रेंस पर टकराव बताया है। इसे फिर न भेजें, न इन्हीं जानकारियों से नया ऑर्डर बनाएँ। खाता छोड़ने से पहले पुराने टेस्ट रिकॉर्ड अलग से जाँचें।"},
  createPending:{en:"The earlier request is still in progress. Nothing new was sent.",te:"మొదటి అభ్యర్థన ఇంకా పూర్తవలేదు. కొత్తగా ఏమీ పంపలేదు.",hi:"पहला अनुरोध अभी चल रहा है। कुछ नया नहीं भेजा गया।"},
  createRecovered:{en:"The server returned the matching test order. Check its current details before adding anything else.",te:"సరిపోయిన పరీక్ష ఆర్డర్ సర్వర్ నుంచి వచ్చింది. ఇంకేదైనా నమోదు చేసే ముందు ఇప్పటి వివరాలు చూడండి.",hi:"सर्वर ने मिलता हुआ टेस्ट ऑर्डर लौटाया। कुछ और दर्ज करने से पहले उसकी मौजूदा जानकारी देखें।"},
  recoveryTitle:{en:"Check the previous entry before recording again",te:"మళ్లీ నమోదు చేసే ముందు పాత ఎంట్రీ సేవ్ అయిందో చూడండి",hi:"दोबारा दर्ज करने से पहले पिछली एंट्री जाँचें"},
  recoveryNote:{en:"We have not confirmed whether this test entry was saved. Do not record it again. Check the same reference below; no new entry will be sent.",te:"ఈ పరీక్ష ఎంట్రీ సేవ్ అయిందో పక్కాగా తెలియలేదు. మళ్లీ నమోదు చేయవద్దు. కింద ఉన్న అదే నంబర్‌తో చూడండి. కొత్త ఎంట్రీ పంపబడదు.",hi:"अभी पक्का नहीं है कि यह टेस्ट एंट्री सेव हुई या नहीं। दोबारा दर्ज न करें। नीचे उसी रेफ़रेंस से जाँचें; नई एंट्री नहीं भेजी जाएगी।"},
  recoveryChecking:{en:"Checking the same reference…",te:"అదే నంబర్‌తో చూస్తున్నాం…",hi:"उसी रेफ़रेंस से जाँच रहे हैं…"},
  recoveryLimit:{en:"This reference stays in this signed-in tab until lock, sign-out or account change. A reload or a different tab may lose it; check existing records before entering anything again.",te:"ఖాతా లాక్ అయ్యే వరకు, సైన్ అవుట్ చేసే వరకు లేదా ఖాతా మార్చే వరకు ఈ ట్యాబ్‌లోనే ఈ నంబర్ ఉంటుంది. పేజీ మళ్లీ తెరిస్తే లేదా వేరే ట్యాబ్‌లో ఇది ఉండకపోవచ్చు. మళ్లీ నమోదు చేసే ముందు పాత లెక్కలు చూడండి.",hi:"खाता लॉक होने, साइन आउट करने या खाता बदलने तक यह रेफ़रेंस इसी टैब में रहेगा। पेज फिर लोड करने या दूसरे टैब में यह खो सकता है; दोबारा दर्ज करने से पहले पुराने रिकॉर्ड जाँचें।"},
  recoveryPrepareFailure:{en:"The exact entry could not be checked. Nothing was sent. Review it again.",te:"ఈ లెక్కను నిర్ధారించలేకపోయాం. ఏమీ పంపలేదు. మళ్లీ లెక్క చూడండి.",hi:"इस एंट्री की पुष्टि नहीं हो सकी। कुछ नहीं भेजा गया। फिर जाँचें।"},
  hiddenNotice: { en: "Amounts are hidden. Show amounts to review order ledger records.", te: "ఆర్డర్ డబ్బు లెక్కలు కనిపించకుండా ఉన్నాయి. చూడాలంటే మళ్లీ చూపించండి.", hi: "ऑर्डर की रकम छिपी है। हिसाब देखने के लिए फिर दिखाएँ।" },
  invalidAmount: { en: "Enter a valid rupee amount (up to 2 decimals).", te: "రూపాయలు, పైసలు సరిగ్గా రాయండి (దశాంశం తర్వాత రెండు అంకెల వరకు).", hi: "रुपये और पैसे सही लिखें (दशमलव के बाद अधिकतम दो अंक)।" },
  missingLinked: { en: "Choose the recorded entry to reverse or replace first.", te: "సరిచేయాల్సిన పాత చెల్లింపు ఎంట్రీ ఎంచుకోండి.", hi: "जिस पुरानी भुगतान एंट्री को सुधारना है, उसे चुनें।" },
} as const;

const EVENT_LABELS: Record<LedgerEventType, { en: string; te: string; hi: string }> = {
  advance: { en: "Advance received", te: "అడ్వాన్స్ వచ్చింది", hi: "एडवांस मिला" },
  handover_settlement: { en: "Handover settlement", te: "సరుకు ఇచ్చారు — ఆర్డర్ లెక్క", hi: "सामान दे दिया — ऑर्डर का हिसाब" },
  credit_return: { en: "Goods returned; amount owed decreases", te: "సరుకు తిరిగి వచ్చింది — బాకీ తగ్గింది", hi: "सामान वापस आया — उधार घटा" },
  credit_collection: { en: "Credit payment received", te: "రావాల్సిన డబ్బు వచ్చింది", hi: "बाकी पैसे मिले" },
  collection_reversal: { en: "Undo wrongly recorded credit payment (no refund)", te: "తప్పుగా రాసిన బాకీ చెల్లింపు ఎంట్రీ రద్దు (డబ్బు పంపడం కాదు)", hi: "गलत दर्ज उधार भुगतान की एंट्री रद्द करें (पैसे वापस नहीं भेजे जाते)" },
  collection_replacement: { en: "Record corrected payment", te: "సరిచేసిన చెల్లింపు లెక్క రాయండి", hi: "सुधारी हुई भुगतान एंट्री दर्ज करें" },
};

const CHANNEL_LABELS: Record<LedgerChannel, { en: string; te: string; hi: string }> = {
  cash: { en: "Cash", te: "నగదు", hi: "नकदी" },
  digital: { en: "Digital", te: "డిజిటల్", hi: "डिजिटल" },
  credit: { en: "Credit", te: "బాకీ", hi: "उधार" },
  advance_applied: { en: "Advance used", te: "అడ్వాన్స్ వాడకం", hi: "एडवांस समायोजन" },
  credit_reduction: { en: "Reduce credit", te: "బాకీ తగ్గింపు", hi: "उधार में कटौती" },
  mixed: { en: "Split settlement", te: "విభాగాల వారీ లెక్క", hi: "विभाजित हिसाब" },
};

function fmtPaise(paise: number, hidden: boolean): string {
  if (hidden) return "₹ ••••";
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  const dec = rem === 0 ? String(rupees) : `${rupees}.${String(rem).padStart(2, "0")}`;
  return `${sign}${formatInr(dec, { showDecimals: rem !== 0 })}`;
}

function makeOpId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `op-${crypto.randomUUID()}`;
  }
  return `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function OrderLedgerPanel({
  locale,
  token,
  hideAmounts,
  initialOrderId = "",
  recoveryScope,
  onClose,
}: OrderLedgerPanelProps) {
  const c = (entry: { en: string; te: string; hi: string }) => pickLocalized(locale, entry);
  const testRecords=import.meta.env.VITE_RENDER_AUTH_TEST==="true";
  const testingHold=testRecords?recoveryScope?.read():null;
  const createHold=testRecords?recoveryScope?.readCreate():null;
  const startingOrder=testRecords&&testingHold?testingHold.orderId:initialOrderId;
  const visit=useMemo(()=>({}),[locale,token,hideAmounts,recoveryScope]);
  const activeVisit=useRef<object|null>(null);
  useLayoutEffect(()=>{activeVisit.current=visit;return()=>{activeVisit.current=null;};},[visit]);
  const currentTest=()=>activeVisit.current===visit&&!hideAmounts&&!!recoveryScope?.isActive();

  const focusCopy=({en:{heading:"Order details",hint:"Choose an order or add a test order. Check before saving.",select:"Which order?",load:"Refresh amounts",cancel:"Back to orders",history:"Check a saved reference or earlier payment",review:"Check this entry",confirm:"Save reviewed entry",cash:"Cash received",digital:"Online payments",due:"Still owed",advance:"Advance not yet applied",total:"Order value",action:"What happened?"},te:{heading:"ఆర్డర్ వివరాలు",hint:"ఆర్డర్ ఎంచుకోండి లేదా కొత్త పరీక్ష ఆర్డర్ రాయండి. సేవ్ చేసే ముందు లెక్క చూడండి.",select:"ఏ ఆర్డర్?",load:"లెక్క మళ్లీ చూడండి",cancel:"ఆర్డర్ల దగ్గరకు",history:"పాత చెల్లింపు లేదా సేవ్ అయిందో చూడండి",review:"ఈ లెక్క చూడండి",confirm:"చూసిన లెక్క సేవ్ చేయండి",cash:"చేతికి వచ్చిన నగదు",digital:"ఫోన్ ద్వారా వచ్చిన డబ్బు",due:"ఇంకా రావాల్సిన డబ్బు",advance:"ఆర్డర్ లెక్కలో ఇంకా కలపని అడ్వాన్స్",total:"ఆర్డర్ మొత్తం",action:"ఏం జరిగింది?"},hi:{heading:"ऑर्डर की जानकारी",hint:"ऑर्डर चुनें या नया टेस्ट ऑर्डर लिखें। सेव करने से पहले जाँचें।",select:"कौन सा ऑर्डर?",load:"हिसाब फिर देखें",cancel:"ऑर्डर पर लौटें",history:"पहला भुगतान या सेव की गई एंट्री देखें",review:"ये विवरण जाँचें",confirm:"जाँची हुई एंट्री सेव करें",cash:"नकद मिला",digital:"ऑनलाइन मिला",due:"अब भी बाकी",advance:"ऑर्डर में अभी न जोड़ा गया एडवांस",total:"ऑर्डर की रकम",action:"क्या हुआ?"}} as const)[locale];
  const testCopy=({en:{choose:"Choose an owned test order",newOrder:"Record a new test order",customer:"Made-up name (start with Test Customer)",qty:"Packs (1–100)",total:"Agreed order amount (₹)",day:"Planned delivery date",review:"Check new order",confirm:"Save reviewed order",edit:"Change details",scope:"Only a test order is saved. It does not record money received or stock used. Record an advance and handover separately.",invalid:"Start with Test Customer, enter 1–100 packs, a date and an amount up to ₹10,000.",reviewTarget:"Order being checked",refresh:"Refresh orders"},
    te:{choose:"మీ పరీక్ష ఆర్డర్ ఎంచుకోండి",newOrder:"కొత్త పరీక్ష ఆర్డర్ రాయండి",customer:"ఊహించిన పేరు (Test Customer తో మొదలు)",qty:"ఎన్ని ప్యాకెట్లు? (1–100)",total:"ఆర్డర్ మొత్తం (₹)",day:"సరుకు ఇచ్చే తేదీ",review:"కొత్త ఆర్డర్ లెక్క చూడండి",confirm:"చూసిన ఆర్డర్ సేవ్ చేయండి",edit:"వివరాలు మార్చండి",scope:"ఇది పరీక్ష ఆర్డర్ మాత్రమే సేవ్ అవుతుంది. డబ్బు వచ్చిందని, సరుకు తగ్గిందని నమోదు కాదు. అడ్వాన్స్, సరుకు ఇచ్చిన లెక్క విడిగా రాయండి.",invalid:"Test Customer తో మొదలుపెట్టి 1–100 ప్యాకెట్లు, తేదీ, ₹10,000 లోపు మొత్తం రాయండి.",reviewTarget:"మీరు చూస్తున్న ఆర్డర్",refresh:"ఆర్డర్లు మళ్లీ చూడండి"},
    hi:{choose:"अपना टेस्ट ऑर्डर चुनें",newOrder:"नया टेस्ट ऑर्डर लिखें",customer:"बनाया हुआ नाम (Test Customer से शुरू)",qty:"कितने पैकेट? (1–100)",total:"ऑर्डर की रकम (₹)",day:"सामान देने की तारीख़",review:"नया ऑर्डर जाँचें",confirm:"जाँचा ऑर्डर सेव करें",edit:"जानकारी बदलें",scope:"सिर्फ़ टेस्ट ऑर्डर सेव होगा। पैसे मिले या स्टॉक घटा, ऐसा दर्ज नहीं होगा। एडवांस और सामान देने का हिसाब अलग लिखें।",invalid:"Test Customer से शुरू नाम, 1–100 पैकेट, तारीख़ और ₹10,000 तक की रकम लिखें।",reviewTarget:"जिस ऑर्डर को जाँच रहे हैं",refresh:"ऑर्डर फिर देखें"}} as const)[locale];
  const [createOpen,setCreateOpen]=useState(false);
  const [ownedOrders,setOwnedOrders]=useState<OrderResponse[]>([]);
  const [newCustomer,setNewCustomer]=useState("");
  const [newQty,setNewQty]=useState("");
  const [newTotal,setNewTotal]=useState("");
  const [newDay,setNewDay]=useState(()=>createHold?"":cashReviewDay());
  const [orderDraft,setOrderDraft]=useState<OrderCreateRequest|null>(null);
  const orderDraftLease=useRef<OrderCreateRequest|null>(null);
  const orderWriteInFlight=useRef(false);
  const createEdits=useRef(0);
  const renderedCreateEdits=createEdits.current;
  const selectedRef=useRef(startingOrder);
  const eventLease=useRef<{id:string;req:OrderLedgerEventRequest;projection:OrderLedgerProjectionResponse}|null>(null);
  const testEventFlight=useRef(false);
  const projectionLease=useRef<OrderLedgerProjectionResponse|null>(null);
  const projectionRead=useRef(0);
  const mayEditTest=()=>currentTest()&&!recoveryScope?.read()&&!recoveryScope?.readCreate()&&!testEventFlight.current;

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const [orderId, setOrderId] = useState(startingOrder);
  const [projection, setProjection] = useState<OrderLedgerProjectionResponse | null>(null);
  const [receipts, setReceipts] = useState<OrderLedgerEventReceipt[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [eventType, setEventType] = useState<LedgerEventType>("advance");
  const [channel, setChannel] = useState<LedgerChannel>("cash");
  const [amountRupees, setAmountRupees] = useState("");
  const [allocAdvance, setAllocAdvance] = useState("0");
  const [allocCash, setAllocCash] = useState("0");
  const [allocDigital, setAllocDigital] = useState("0");
  const [allocCredit, setAllocCredit] = useState("0");
  const [linkedEventId, setLinkedEventId] = useState("");

  const [pendingRequest, setPendingRequest] = useState<OrderLedgerEventRequest | null>(null);
  const [reconcileOpId, setReconcileOpId] = useState(testingHold?.operationId??"");
  const [reconcileState, setReconcileState] = useState<"committed" | "status_unknown" | null>(null);
  function clearEventReview(){if(testRecords){eventLease.current=null;setPendingRequest(null);}}
  function clearOrderReview(){++createEdits.current;orderDraftLease.current=null;setOrderDraft(null);}
  function selectOwnedOrder(id:string){
    if(testRecords&&!mayEditTest())return;
    selectedRef.current=id;projectionLease.current=null;++projectionRead.current;
    clearEventReview();
    setOrderId(id);setProjection(null);setReceipts([]);setLinkedEventId("");setReconcileOpId("");setReconcileState(null);
  }
  const refreshOwnedOrders=useCallback(async()=>{
    if(!testRecords||!currentTest()||hideAmounts||!token)return;
    try{const rows=await apiClient.listOrders(token);if(mountedRef.current&&currentTest())setOwnedOrders(rows);}
    catch(err){if(mountedRef.current&&currentTest())setErrorMsg(formatApiError(err,locale));}
  },[testRecords,hideAmounts,token,locale,visit,recoveryScope]);
  useEffect(()=>{void refreshOwnedOrders();},[refreshOwnedOrders]);
  function makeTestOrder(operationId:string):OrderCreateRequest|null{
    const paise=parseRupeesToPaise(newTotal);
    const qty=/^[1-9][0-9]?$|^100$/.test(newQty)?Number(newQty):0;
    if(!newCustomer.startsWith("Test Customer ")||!qty||paise===null||paise<=0||paise>1_000_000||!newDay){setErrorMsg(testCopy.invalid);return null;}
    const total=(Math.floor(paise/100)).toString()+"."+String(paise%100).padStart(2,"0");
    return {operation_id:operationId,customer_label:newCustomer.trim().normalize("NFC"),items:[{name:"Test pack",qty,unit:"pack"}],total_amount_inr:total,business_category:"retail_vending",unit_label:"pack",status:"confirmed",scheduled_for:newDay,advance_paid_inr:"0",amount_paid_inr:"0",udhaar_due_inr:"0",customer_phone_hint:null,udhaar_due_date:null};
  }
  function clearTestFields(day=""){clearOrderReview();setNewCustomer("");setNewQty("");setNewTotal("");setNewDay(day);}
  function prepareTestOrder(){
    if(!mayEditTest()||orderWriteInFlight.current||renderedCreateEdits!==createEdits.current)return;
    const body=makeTestOrder(makeOpId());if(!body)return;
    orderDraftLease.current=body;setOrderDraft(body);setErrorMsg(null);
  }
  async function prepareCreateRetry(ref:TestCreateReference){
    const scope=recoveryScope;
    if(!scope||!currentTest()||scope.readCreate()!==ref||orderWriteInFlight.current||renderedCreateEdits!==createEdits.current)return;
    if(scope.hasCreateConflict(ref)){clearTestFields();setErrorMsg(c(COPY.createConflict));return;}
    const body=makeTestOrder(ref.operationId);if(!body)return;
    orderWriteInFlight.current=true;setBusy(true);setErrorMsg(null);
    try{
      const rebuilt=await testOrderCreateReference(body);
      if(!mountedRef.current||!currentTest()||scope.readCreate()!==ref||scope.hasCreateConflict(ref)||renderedCreateEdits!==createEdits.current)return;
      if(rebuilt.digest!==ref.digest){clearOrderReview();setErrorMsg(c(COPY.createMismatch));return;}
      orderDraftLease.current=body;setOrderDraft(body);
    }catch{if(mountedRef.current&&currentTest()&&scope.readCreate()===ref)setErrorMsg(c(COPY.createMismatch));}
    finally{orderWriteInFlight.current=false;if(mountedRef.current&&currentTest())setBusy(false);}
  }
  async function confirmTestOrder(retry?:TestCreateReference){
    const scope=recoveryScope,body=orderDraft;
    if(!testRecords||!scope||!currentTest()||!body||orderDraftLease.current!==body||!mountedRef.current||
       orderWriteInFlight.current||testEventFlight.current||scope.read()||
       (retry?scope.readCreate()!==retry:!mayEditTest()))return;
    if(retry&&scope.hasCreateConflict(retry)){clearTestFields();setErrorMsg(c(COPY.createConflict));return;}
    orderWriteInFlight.current=true;setBusy(true);setErrorMsg(null);setStatusMsg(null);
    let dispatch:TestCreateReference|null=null;
    try{
      const rebuilt=await testOrderCreateReference(body);
      if(!mountedRef.current||!currentTest()||orderDraftLease.current!==body||scope.read())return;
      if(retry){
        if(scope.readCreate()!==retry||scope.hasCreateConflict(retry)||rebuilt.operationId!==retry.operationId||rebuilt.digest!==retry.digest){
          setErrorMsg(c(COPY.createMismatch));return;
        }
        if(!scope.claimCreateRetry(retry)){setErrorMsg(c(COPY.createPending));return;}
        dispatch=retry;
      }else{
        if(!scope.beginCreate(rebuilt))return;
        dispatch=rebuilt;
      }
      // Drop the displayed/editable fields after dispatch reservation. The
      // session keeps only the operation ID and salted digest, not this body.
      clearTestFields();clearEventReview();projectionLease.current=null;++projectionRead.current;setProjection(null);
      const result=await apiClient.createOrder(body,token);
      if(!mountedRef.current||!currentTest()||scope.readCreate()!==dispatch)return;
      if(!matchesTestOrderResponse(result,body)){setErrorMsg(c(COPY.createUnknownNote));return;}
      if(!scope.resolveCreate(dispatch))return;
      setOwnedOrders(rows=>[result,...rows.filter(r=>r.id!==result.id)]);
      selectOwnedOrder(result.id);setCreateOpen(false);clearTestFields(cashReviewDay());
      setStatusMsg(c(COPY.createRecovered));window.dispatchEvent(new Event("sahayak:auth-test-records-changed"));
    }catch(err){
      if(dispatch&&testOrderCreateConflict(err))scope.markCreateConflict(dispatch);
      if(mountedRef.current&&currentTest()){
        if(dispatch&&scope.readCreate()===dispatch)setErrorMsg(c(scope.hasCreateConflict(dispatch)?COPY.createConflict:COPY.createUnknownNote));
        else if(!scope.readCreate())setErrorMsg(c(COPY.recoveryPrepareFailure));
      }
    }finally{
      if(dispatch)scope.finishCreateAttempt(dispatch);
      orderWriteInFlight.current=false;if(mountedRef.current&&currentTest())setBusy(false);
    }
  }

  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      eventLease.current=null;orderDraftLease.current=null;projectionLease.current=null;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (hideAmounts) {
      abortRef.current?.abort();
      eventLease.current=null;orderDraftLease.current=null;++createEdits.current;projectionLease.current=null;++projectionRead.current;
      if(testRecords){setNewCustomer("");setNewQty("");setNewTotal("");setNewDay("");}
      setBusy(false);setErrorMsg(null);setStatusMsg(null);setReceipts([]);
      setPendingRequest(null);
      setOrderDraft(null);
      setCreateOpen(false);
      setProjection(null);
    }
  }, [hideAmounts]);

  const makeSignal = () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    return ctrl.signal;
  };

  const loadProjection = useCallback(
    async (targetId: string) => {
      const cleanId = targetId.trim();
      if (!cleanId || hideAmounts || !token || (testRecords&&!mayEditTest())) return;
      const read=++projectionRead.current;
      if(testRecords){projectionLease.current=null;clearEventReview();setProjection(null);}
      setBusy(true);
      setErrorMsg(null);
      try {
        const res = await apiClient.getOrderLedgerProjection(cleanId, token, makeSignal());
        if (!mountedRef.current || (testRecords&&(!currentTest()||recoveryScope?.read()||recoveryScope?.readCreate()||selectedRef.current!==cleanId||read!==projectionRead.current))) return;
        if(testRecords&&!validTestLedgerProjection(res,cleanId)){setErrorMsg(c(COPY.recoveryPrepareFailure));return;}
        projectionLease.current=res;setProjection(res);
      } catch (err) {
        if (mountedRef.current && (!testRecords||currentTest()&&read===projectionRead.current)) setErrorMsg(formatApiError(err, locale));
      } finally {
        if (mountedRef.current && (!testRecords||currentTest()&&read===projectionRead.current)) setBusy(false);
      }
    },
    [hideAmounts, token, locale, testRecords,visit,recoveryScope],
  );

  useEffect(() => {
    if (initialOrderId.trim() && !hideAmounts) {
      void loadProjection(initialOrderId);
    }
  }, [initialOrderId, hideAmounts, loadProjection]);

  function handleEventTypeChange(next: LedgerEventType) {
    if(testRecords&&!mayEditTest())return;
    setEventType(next);
    clearEventReview();
    setPendingRequest(null);
    setErrorMsg(null);
    if (next === "handover_settlement") setChannel("mixed");
    else if (next === "credit_return") setChannel("credit_reduction");
    else setChannel("cash");
  }

  function handleStageReview() {
    if(testRecords&&(!mayEditTest()||orderWriteInFlight.current||!projection||projectionLease.current!==projection||selectedRef.current!==orderId))return;
    setErrorMsg(null);
    setStatusMsg(null);
    if (!orderId.trim() || (testRecords&&projection?.order_id!==orderId)) return;

    let amountPaise = 0;
    let allocation: Record<string, number> | undefined;
    let linked: string | null = null;

    if (eventType === "handover_settlement") {
      const adv = parseRupeesToPaise(allocAdvance);
      const cash = parseRupeesToPaise(allocCash);
      const dig = parseRupeesToPaise(allocDigital);
      const cred = parseRupeesToPaise(allocCredit);
      if (adv === null || cash === null || dig === null || cred === null) {
        setErrorMsg(c(COPY.invalidAmount));
        return;
      }
      allocation = {
        advance_applied_paise: adv,
        cash_paise: cash,
        digital_paise: dig,
        credit_paise: cred,
      };
      amountPaise = adv + cash + dig + cred;
    } else {
      const parsed = parseRupeesToPaise(amountRupees);
      if (parsed === null || parsed <= 0) {
        setErrorMsg(c(COPY.invalidAmount));
        return;
      }
      amountPaise = parsed;
    }

    if (eventType === "collection_reversal" || eventType === "collection_replacement") {
      if (!linkedEventId.trim()) {
        setErrorMsg(c(COPY.missingLinked));
        return;
      }
      linked = linkedEventId.trim();
    }

    const reviewed:OrderLedgerEventRequest = {
      operation_id: makeOpId(),
      event_type: eventType,
      amount_paise: amountPaise,
      payment_channel: channel,
      allocation,
      linked_event_id: linked,
    };
    if(testRecords&&projection)eventLease.current={id:orderId,req:reviewed,projection};
    setPendingRequest(reviewed);
  }

  function acceptTestReceipt(receipt:OrderLedgerEventReceipt){
    projectionLease.current=receipt.projection;setProjection(receipt.projection);
    setReceipts(prev=>[receipt,...prev.filter(r=>r.event_id!==receipt.event_id)]);
    setReconcileOpId(receipt.operation_id);eventLease.current=null;setPendingRequest(null);setAmountRupees("");
    setReconcileState("committed");setStatusMsg(c(COPY.reconcileCommitted));
    window.dispatchEvent(new Event("sahayak:auth-test-records-changed"));
  }
  async function confirmTestEvent(){
    const reviewed=eventLease.current,scope=recoveryScope;
    if(!scope||!mayEditTest()||!pendingRequest||!reviewed||reviewed.req!==pendingRequest||
       reviewed.id!==orderId||selectedRef.current!==orderId||projectionLease.current!==reviewed.projection||orderWriteInFlight.current)return;
    testEventFlight.current=true;setBusy(true);setErrorMsg(null);setStatusMsg(null);
    let ref:TestLedgerReference|null=null;
    try{
      ref=await testLedgerReference(reviewed.id,reviewed.req);
      if(!mountedRef.current||!currentTest()||eventLease.current!==reviewed||selectedRef.current!==orderId||
         projectionLease.current!==reviewed.projection||!scope.begin(ref))return;
      // Reserve the exact dispatch before sending, then retire the editable request.
      // A missing reply never authorizes a new operation ID or an automatic retry.
      setReconcileOpId(ref.operationId);setReconcileState(null);eventLease.current=null;setPendingRequest(null);
      projectionLease.current=null;++projectionRead.current;setProjection(null);
      const receipt=await apiClient.recordOrderLedgerEvent(ref.orderId,reviewed.req,token,makeSignal());
      if(!mountedRef.current||!currentTest()||scope.read()!==ref)return;
      const exact=await matchesTestLedgerReceipt(receipt,ref);
      if(!mountedRef.current||!currentTest()||scope.read()!==ref)return;
      if(exact&&scope.resolve(ref))acceptTestReceipt(receipt);
      else setReconcileState("status_unknown");
    }catch(err){
      if(!mountedRef.current||!currentTest())return;
      if(ref&&scope.read()===ref){
        if(verifiedTestLedgerRejection(err)&&scope.resolve(ref)){
          setErrorMsg(formatApiError(err,locale));setReconcileOpId("");setReconcileState(null);
        }else setReconcileState("status_unknown");
      }else if(!scope.read())setErrorMsg(c(COPY.recoveryPrepareFailure));
    }finally{testEventFlight.current=false;if(mountedRef.current&&currentTest())setBusy(false);}
  }
  async function checkTestReference(ref:TestLedgerReference){
    const scope=recoveryScope;
    if(!scope||!currentTest()||scope.read()!==ref||testEventFlight.current)return;
    testEventFlight.current=true;setBusy(true);setReconcileState(null);
    try{
      const result=await apiClient.reconcileOrderLedger(ref.orderId,ref.operationId,token,makeSignal());
      if(!mountedRef.current||!currentTest()||scope.read()!==ref)return;
      const exact=result?.operation_id===ref.operationId&&result.reconciliation_status==="committed"&&
        result.receipt&&await matchesTestLedgerReceipt(result.receipt,ref);
      if(!mountedRef.current||!currentTest()||scope.read()!==ref)return;
      if(exact&&result.receipt&&scope.resolve(ref)){
        selectedRef.current=ref.orderId;setOrderId(ref.orderId);acceptTestReceipt(result.receipt);
      }else setReconcileState("status_unknown");
    }catch{if(mountedRef.current&&currentTest()&&scope.read()===ref)setReconcileState("status_unknown");}
    finally{testEventFlight.current=false;if(mountedRef.current&&currentTest())setBusy(false);}
  }
  async function handleConfirmRecord() {
    if(testRecords){await confirmTestEvent();return;}
    if (!pendingRequest || !orderId.trim() || hideAmounts || (testRecords&&(!mountedRef.current||eventLease.current?.req!==pendingRequest||eventLease.current.id!==orderId||selectedRef.current!==orderId))) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const receipt = await apiClient.recordOrderLedgerEvent(
        orderId.trim(),
        pendingRequest,
        token,
        makeSignal(),
      );
      if (!mountedRef.current || (testRecords&&selectedRef.current!==orderId)) return;
      setProjection(receipt.projection);
      if(testRecords)window.dispatchEvent(new Event("sahayak:auth-test-records-changed"));
      setReceipts((prev) => [receipt, ...prev.filter((r) => r.event_id !== receipt.event_id)]);
      setReconcileOpId(receipt.operation_id);
      eventLease.current=null;
      setPendingRequest(null);
      setAmountRupees("");
    } catch (err) {
      if (mountedRef.current) setErrorMsg(formatApiError(err, locale));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function handleReconcile() {
    if (!orderId.trim() || !reconcileOpId.trim() || hideAmounts || testRecords&&!mayEditTest()) return;
    if(testRecords){testEventFlight.current=true;clearEventReview();projectionLease.current=null;++projectionRead.current;setProjection(null);}
    setBusy(true);
    setErrorMsg(null);
    setReconcileState(null);
    try {
      const res = await apiClient.reconcileOrderLedger(
        orderId.trim(),
        reconcileOpId.trim(),
        token,
        makeSignal(),
      );
      if (!mountedRef.current || (testRecords&&(!currentTest()||recoveryScope?.read()||recoveryScope?.readCreate()||selectedRef.current!==orderId))) return;
      if(testRecords&&(!res||res.operation_id!==reconcileOpId.trim()||
        res.reconciliation_status==="status_unknown"&&res.receipt!=null||
        res.reconciliation_status!=="status_unknown"&&res.reconciliation_status!=="committed"||
        res.reconciliation_status==="committed"&&!validTestLedgerReceiptShape(res.receipt,orderId,res.operation_id))){
        setReconcileState("status_unknown");return;
      }
      setReconcileState(res.reconciliation_status);
      if (res.receipt) {
        projectionLease.current=res.receipt.projection;setProjection(res.receipt.projection);
        setReceipts((prev) =>
          prev.some((r) => r.event_id === res.receipt!.event_id) ? prev : [res.receipt!, ...prev],
        );
      }
    } catch (err) {
      if (mountedRef.current&&(!testRecords||currentTest())) setErrorMsg(formatApiError(err, locale));
    } finally {
      if(testRecords)testEventFlight.current=false;
      if (mountedRef.current&&(!testRecords||currentTest())) setBusy(false);
    }
  }

  if (hideAmounts) {
    return (
      <section
        data-testid="order-ledger-panel-hidden"
        className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-4 text-sm text-inkMuted"
      >
        {c(COPY.hiddenNotice)}
      </section>
    );
  }

  if(testRecords&&(!recoveryScope?.isActive()))return <section role="status" data-testid="test-ledger-recovery-unavailable" className="rounded-xl border p-3">{c(COPY.recoveryUnavailable)}</section>;
  if(testRecords&&createHold){
    const terminal=!!recoveryScope?.hasCreateConflict(createHold);
    const edit=(setter:(value:string)=>void,value:string)=>{
      if(!currentTest()||recoveryScope?.readCreate()!==createHold||recoveryScope.hasCreateConflict(createHold))return;
      clearOrderReview();setErrorMsg(null);setter(value);
    };
    return <section data-testid="order-ledger-panel" className="space-y-3 rounded-xl border border-borderStrong p-4">
      <h3 className="font-bold">{c(COPY.createUnknownTitle)}</h3>
      <p role="status" data-testid="test-create-uncertain">{c(terminal?COPY.createConflict:COPY.createUnknownNote)}</p>
      <p>{c(COPY.reconcileInput)}: <code className="break-all" data-testid="test-create-uncertain-ref">{createHold.operationId}</code></p>
      {!terminal&&<>
        <p className="text-sm">{c(COPY.createRetryBoundary)}</p>
        <label className="block space-y-1 font-bold">{testCopy.customer}<input data-testid="test-create-reentry-customer" value={newCustomer} autoComplete="off" maxLength={72} className="min-h-[48px] w-full rounded-xl border px-3" onChange={e=>edit(setNewCustomer,e.currentTarget.value)}/></label>
        <label className="block space-y-1 font-bold">{testCopy.qty}<input data-testid="test-create-reentry-qty" value={newQty} inputMode="numeric" autoComplete="off" className="min-h-[48px] w-full rounded-xl border px-3" onChange={e=>edit(setNewQty,e.currentTarget.value)}/></label>
        <label className="block space-y-1 font-bold">{testCopy.total}<input data-testid="test-create-reentry-total" value={newTotal} inputMode="decimal" autoComplete="off" className="min-h-[48px] w-full rounded-xl border px-3" onChange={e=>edit(setNewTotal,e.currentTarget.value)}/></label>
        <label className="block space-y-1 font-bold">{testCopy.day}<input data-testid="test-create-reentry-day" type="date" value={newDay} autoComplete="off" className="min-h-[48px] w-full rounded-xl border px-3" onChange={e=>edit(setNewDay,e.currentTarget.value)}/></label>
        {errorMsg&&<p role="alert" data-testid="test-create-reentry-error">{errorMsg}</p>}
        {orderDraft?<div className="space-y-2 rounded-xl border p-3" data-testid="test-create-retry-review">
          <p>{orderDraft.customer_label} · {String(orderDraft.items[0].qty)} Test pack · {fmtPaise(parseRupeesToPaise(String(orderDraft.total_amount_inr))??0,false)} · {orderDraft.scheduled_for}</p>
          <p>{c(COPY.createRetryBoundary)}</p>
          <button type="button" data-testid="test-create-retry-confirm" disabled={busy} className="min-h-[48px] w-full rounded-xl bg-primary px-3 font-bold text-primaryInk" onClick={()=>void confirmTestOrder(createHold)}>{c(COPY.createRetryConfirm)}</button>
          <button type="button" className="min-h-[48px] w-full rounded-xl border px-3" onClick={clearOrderReview}>{testCopy.edit}</button>
        </div>:<button type="button" data-testid="test-create-retry-review-btn" disabled={busy} className="min-h-[48px] w-full rounded-xl border px-3 font-bold" onClick={()=>void prepareCreateRetry(createHold)}>{c(COPY.createRetryReview)}</button>}
      </>}
      <p className="text-sm text-inkMuted">{c(COPY.recoveryLimit)}</p>
      {onClose&&<button type="button" className="min-h-[48px] rounded-xl border px-3" onClick={onClose}>{c(COPY.close)}</button>}
    </section>;
  }
  if(testRecords&&testingHold)return <section data-testid="order-ledger-panel" className="space-y-3 rounded-xl border border-borderStrong p-4">
    <h3 className="font-bold">{c(COPY.recoveryTitle)}</h3>
    <p role="status" data-testid="test-ledger-uncertain">{c(COPY.recoveryNote)}</p>
    <p>{c(COPY.reconcileInput)}: <code className="break-all" data-testid="test-ledger-uncertain-ref">{testingHold.operationId}</code></p>
    <button type="button" data-testid="test-ledger-check-uncertain" className="min-h-[48px] w-full rounded-xl bg-primary px-3 py-2 font-bold text-primaryInk" disabled={busy} onClick={()=>void checkTestReference(testingHold)}>{busy?c(COPY.recoveryChecking):c(COPY.reconcileBtn)}</button>
    {reconcileState==="status_unknown"&&<p role="status" data-testid="order-ledger-reconcile-status">{c(COPY.reconcileUnknown)}</p>}
    <p className="text-sm text-inkMuted">{c(COPY.recoveryLimit)}</p>
    {onClose&&<button type="button" className="min-h-[48px] rounded-xl border px-3" onClick={onClose}>{c(COPY.close)}</button>}
  </section>;

  const linkableReceipts = receipts.filter((r) =>
    (!testRecords||r.order_id===orderId) && (eventType === "collection_reversal"
      ? r.event_type === "credit_collection"
      : r.event_type === "collection_reversal" || r.event_type === "credit_collection"),
  );

  return (
    <section
      data-testid="order-ledger-panel"
      className="space-y-4 rounded-2xl border border-borderStrong bg-surfaceRaised p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-extrabold text-ink">{testRecords?focusCopy.heading:c(COPY.heading)}</h3>
          <p className="text-sm text-inkMuted">{testRecords?focusCopy.hint:c(COPY.sub)}</p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-sm font-bold text-ink"
          >
            {c(COPY.close)}
          </button>
        )}
      </div>

      {errorMsg && (
        <p role="alert" data-testid="order-ledger-error" className="rounded-xl border border-danger bg-surfaceSubtle p-3 text-sm font-semibold text-danger">
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p role="status" className="rounded-xl border border-primary bg-primarySoft/40 p-3 text-sm font-semibold text-ink">
          {statusMsg}
        </p>
      )}

      {testRecords&&!createOpen&&<button type="button" data-testid="test-order-create-open" disabled={busy} className="min-h-[48px] w-full rounded-xl bg-primary text-primaryInk font-bold" onClick={()=>{if(!mayEditTest())return;clearEventReview();clearOrderReview();setCreateOpen(true)}}>{testCopy.newOrder}</button>}
      {testRecords&&createOpen&&<section data-testid="test-order-create" className="space-y-3 rounded-xl border border-borderStrong bg-canvas p-3">
        <h4 className="font-bold">{testCopy.newOrder}</h4><p className="text-sm text-inkMuted">{testCopy.scope}</p>
        <label className="block space-y-1 text-sm font-bold"><span>{testCopy.customer}</span><input data-testid="test-order-customer" type="text" maxLength={72} value={newCustomer} disabled={busy} onChange={e=>{clearOrderReview();setNewCustomer(e.target.value);}} className="min-h-[48px] w-full rounded-xl border bg-surfaceRaised px-3"/></label>
        <label className="block space-y-1 text-sm font-bold"><span>{testCopy.qty}</span><input data-testid="test-order-qty" type="text" inputMode="numeric" value={newQty} disabled={busy} onChange={e=>{clearOrderReview();setNewQty(e.target.value);}} className="min-h-[48px] w-full rounded-xl border bg-surfaceRaised px-3"/></label>
        <label className="block space-y-1 text-sm font-bold"><span>{testCopy.total}</span><input data-testid="test-order-total" type="text" inputMode="decimal" value={newTotal} disabled={busy} onChange={e=>{clearOrderReview();setNewTotal(e.target.value);}} className="min-h-[48px] w-full rounded-xl border bg-surfaceRaised px-3"/></label>
        <label className="block space-y-1 text-sm font-bold"><span>{testCopy.day}</span><input data-testid="test-order-date" type="date" value={newDay} disabled={busy} onChange={e=>{clearOrderReview();setNewDay(e.target.value);}} className="min-h-[48px] w-full rounded-xl border bg-surfaceRaised px-3"/></label>
        {orderDraft?<div data-testid="test-order-review" className="rounded-xl border border-primary p-3">
          <p className="font-bold">{orderDraft.customer_label} · {String(orderDraft.items[0].qty)} Test pack · {fmtPaise(parseRupeesToPaise(String(orderDraft.total_amount_inr))??0,false)} · {orderDraft.scheduled_for}</p>
          <p className="text-xs text-inkMuted">{testCopy.scope}</p>
          <button type="button" data-testid="test-order-confirm" disabled={busy} onClick={()=>void confirmTestOrder()} className="min-h-[48px] w-full rounded-xl bg-primary text-primaryInk font-bold">{testCopy.confirm}</button>
          <button type="button" disabled={busy} onClick={clearOrderReview} className="min-h-[48px] w-full rounded-xl border font-bold">{testCopy.edit}</button>
        </div>:<button type="button" data-testid="test-order-review-btn" disabled={busy} onClick={prepareTestOrder} className="min-h-[48px] w-full rounded-xl border border-primary bg-primarySoft font-bold text-primary">{testCopy.review}</button>}
      <button type="button" disabled={busy} className="min-h-[48px] w-full rounded-xl border px-3 font-semibold" data-testid="test-order-create-close" onClick={()=>{clearOrderReview();setCreateOpen(false)}}>{focusCopy.cancel}</button>
      </section>}
      {(!testRecords||!createOpen)&&<>
      {/* The test selector needs the entire row; two refresh actions must
          never compress the actual order label/select to a few pixels. */}
      <div className={testRecords?"grid grid-cols-2 gap-2":"flex flex-wrap items-end gap-2"}>
        <label className={testRecords?"col-span-2 block min-w-0 w-full space-y-1 text-sm font-bold text-ink":"min-w-0 flex-1 space-y-1 text-sm font-bold text-ink"}>
          <span>{testRecords?focusCopy.select:c(COPY.orderIdLabel)}</span>
          {testRecords?<select data-testid="order-ledger-order-id" value={orderId} disabled={busy} onChange={e=>{selectOwnedOrder(e.target.value);if(e.target.value&&selectedRef.current===e.target.value)void loadProjection(e.target.value)}} className="min-h-[48px] min-w-0 w-full max-w-full rounded-xl border border-borderStrong bg-canvas px-3 py-2 text-base text-ink"><option value="">{testCopy.choose}</option>{ownedOrders.map(o=><option key={o.id} value={o.id}>{o.customer_label} · {o.scheduled_for}</option>)}</select>:<input
            type="text"
            data-testid="order-ledger-order-id"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-canvas px-3 py-2 text-base text-ink"
          />}
        </label>
        {testRecords&&<button type="button" disabled={busy} onClick={()=>void refreshOwnedOrders()} className="min-h-[48px] min-w-0 max-w-full rounded-xl border px-2 font-bold break-words">{testCopy.refresh}</button>}
        <button
          type="button"
          disabled={busy || !orderId.trim()}
          data-testid="order-ledger-load-btn"
          onClick={() => void loadProjection(orderId)}
          className={"min-h-[48px] rounded-xl bg-primary py-2 text-sm font-bold text-primaryInk disabled:opacity-60 "+(testRecords?"min-w-0 max-w-full px-2 break-words":"px-4")}
        >
          {testRecords?focusCopy.load:c(COPY.loadBtn)}
        </button>
      </div>

      {/* Authoritative projection */}
      {projection && (
        <div
          data-testid="order-ledger-projection"
          data-balanced={String(projection.conservation_balanced)}
          className="space-y-3 rounded-xl border border-primary/40 bg-canvas p-3.5 text-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-ink">{testRecords?focusCopy.total:c(COPY.orderTotal)}</span>
            <span className="shrink-0 whitespace-nowrap font-extrabold tabular-nums" data-amount="true">
              {fmtPaise(projection.order_total_paise, hideAmounts)}
            </span>
          </div>
          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_max-content] items-start gap-2">
              <dt className="min-w-0 text-inkMuted">{c(COPY.recognizedSales)}</dt>
              <dd data-testid="ledger-recognized-sales" className="whitespace-nowrap text-right font-bold tabular-nums" data-amount="true">
                {fmtPaise(projection.recognized_sales_paise, hideAmounts)}
              </dd>
            </div>
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_max-content] items-start gap-2">
              <dt className="min-w-0 text-inkMuted">{testRecords?focusCopy.advance:c(COPY.advanceLiability)}</dt>
              <dd data-testid="ledger-advance" className="whitespace-nowrap text-right font-bold tabular-nums" data-amount="true">
                {fmtPaise(projection.advance_liability_paise, hideAmounts)}
              </dd>
            </div>
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_max-content] items-start gap-2">
              <dt className="min-w-0 text-inkMuted">{testRecords?focusCopy.cash:c(COPY.cashReceived)}</dt>
              <dd data-testid="ledger-cash" className="whitespace-nowrap text-right font-bold tabular-nums" data-amount="true">
                {fmtPaise(projection.physical_cash_received_paise, hideAmounts)}
              </dd>
            </div>
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_max-content] items-start gap-2">
              <dt className="min-w-0 text-inkMuted">{testRecords?focusCopy.digital:c(COPY.digitalReceived)}</dt>
              <dd data-testid="ledger-digital" className="whitespace-nowrap text-right font-bold tabular-nums" data-amount="true">
                {fmtPaise(projection.digital_received_paise, hideAmounts)}
              </dd>
            </div>
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_max-content] items-start gap-2">
              <dt className="min-w-0 text-inkMuted">{testRecords?focusCopy.due:c(COPY.outstandingCredit)}</dt>
              <dd data-testid="ledger-credit" className="whitespace-nowrap text-right font-bold tabular-nums" data-amount="true">
                {fmtPaise(projection.outstanding_credit_paise, hideAmounts)}
              </dd>
            </div>
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_max-content] items-start gap-2">
              <dt className="min-w-0 text-inkMuted">{c(COPY.netReturns)}</dt>
              <dd data-testid="ledger-returns" className="whitespace-nowrap text-right font-bold tabular-nums" data-amount="true">
                {fmtPaise(projection.net_returns_paise, hideAmounts)}
              </dd>
            </div>
          </dl>
          <p
            data-testid="ledger-conservation-badge"
            className="rounded-lg bg-primarySoft px-3 py-1.5 text-xs font-extrabold text-primary"
          >
            {projection.conservation_balanced ? c(COPY.balanced) : c(COPY.unbalanced)}
          </p>
        </div>
      )}

      {/* Event entry + 2-step explicit review */}
      {(!testRecords||!!projection)&&<div className="space-y-3 rounded-xl border border-borderSubtle bg-canvas p-3.5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-bold text-ink">
            <span>{testRecords?focusCopy.action:c(COPY.eventTypeLabel)}</span>
            <select
              data-testid="order-ledger-event-type"
              value={eventType}
              onChange={(e) => handleEventTypeChange(e.target.value as LedgerEventType)}
              className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink"
            >
              {(Object.keys(EVENT_LABELS) as LedgerEventType[]).map((key) => (
                <option key={key} value={key}>
                  {c(EVENT_LABELS[key])}
                </option>
              ))}
            </select>
            {testRecords&&<span className="block min-w-0 break-words text-sm font-normal text-inkMuted" data-testid="test-ledger-selected-action">{c(EVENT_LABELS[eventType])}</span>}
          </label>
          {eventType !== "handover_settlement" && eventType !== "credit_return" && (
            <label className="space-y-1 text-sm font-bold text-ink">
              <span>{c(COPY.channelLabel)}</span>
              <select
                data-testid="order-ledger-channel"
                value={channel}
                onChange={(e) => {clearEventReview();setChannel(e.target.value as LedgerChannel);}}
                className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink"
              >
                <option value="cash">{c(CHANNEL_LABELS.cash)}</option>
                <option value="digital">{c(CHANNEL_LABELS.digital)}</option>
              </select>
            </label>
          )}
        </div>

        {eventType === "handover_settlement" ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-bold text-ink">
              <span>{c(COPY.allocAdvance)}</span>
              <input type="text" inputMode="decimal" data-testid="ledger-alloc-advance" value={allocAdvance} onChange={(e) => {clearEventReview();setAllocAdvance(e.target.value);}} className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base tabular-nums text-ink" />
            </label>
            <label className="space-y-1 text-sm font-bold text-ink">
              <span>{c(COPY.allocCash)}</span>
              <input type="text" inputMode="decimal" data-testid="ledger-alloc-cash" value={allocCash} onChange={(e) => {clearEventReview();setAllocCash(e.target.value);}} className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base tabular-nums text-ink" />
            </label>
            <label className="space-y-1 text-sm font-bold text-ink">
              <span>{c(COPY.allocDigital)}</span>
              <input type="text" inputMode="decimal" data-testid="ledger-alloc-digital" value={allocDigital} onChange={(e) => {clearEventReview();setAllocDigital(e.target.value);}} className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base tabular-nums text-ink" />
            </label>
            <label className="space-y-1 text-sm font-bold text-ink">
              <span>{c(COPY.allocCredit)}</span>
              <input type="text" inputMode="decimal" data-testid="ledger-alloc-credit" value={allocCredit} onChange={(e) => {clearEventReview();setAllocCredit(e.target.value);}} className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base tabular-nums text-ink" />
            </label>
          </div>
        ) : (
          <label className="block space-y-1 text-sm font-bold text-ink">
            <span>{c(COPY.amountLabel)}</span>
            <input
              type="text"
              inputMode="decimal"
              data-testid="order-ledger-amount"
              value={amountRupees}
              onChange={(e) => {clearEventReview();setAmountRupees(e.target.value);}}
              className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base tabular-nums text-ink"
            />
          </label>
        )}

        {(eventType === "collection_reversal" || eventType === "collection_replacement") && (
          <label className="block space-y-1 text-sm font-bold text-ink">
            <span>{c(COPY.linkedEventLabel)}</span>
            <select
              data-testid="order-ledger-linked-event"
              value={linkedEventId}
              onChange={(e) => {clearEventReview();setLinkedEventId(e.target.value);}}
              className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink"
            >
              <option value="">—</option>
              {linkableReceipts.map((r) => (
                <option key={r.event_id} value={r.event_id}>
                  {c(EVENT_LABELS[r.event_type])} · {fmtPaise(r.amount_paise, hideAmounts)} ({c(CHANNEL_LABELS[r.payment_channel])})
                </option>
              ))}
            </select>
          </label>
        )}

        {!pendingRequest ? (
          <button
            type="button"
            disabled={busy || !orderId.trim()}
            data-testid="order-ledger-review-btn"
            onClick={handleStageReview}
            className="min-h-[48px] w-full rounded-xl border border-primary bg-primarySoft px-4 py-2.5 text-sm font-bold text-primary disabled:opacity-60"
          >
            {testRecords?focusCopy.review:c(COPY.reviewBtn)}
          </button>
        ) : (
          <div data-testid="order-ledger-review-box" className="space-y-2 rounded-xl border border-accent bg-practiceBg p-3 text-sm text-practiceInk">
            <p className="font-bold">{c(COPY.reviewBanner)}</p>
            {testRecords&&<><p data-testid="test-ledger-reviewed-order">{testCopy.reviewTarget}: {ownedOrders.find(o=>o.id===eventLease.current?.id)?.customer_label}</p>{pendingRequest.allocation&&<dl>{Object.entries(pendingRequest.allocation).map(([k,v])=><div key={k}>{({advance_applied_paise:c(COPY.allocAdvance),cash_paise:c(COPY.allocCash),digital_paise:c(COPY.allocDigital),credit_paise:c(COPY.allocCredit)} as Record<string,string>)[k]}: {fmtPaise(v,hideAmounts)}</div>)}</dl>}</>}
            <p>
              <strong>{c(EVENT_LABELS[pendingRequest.event_type])}</strong> ·{" "}
              <span className="tabular-nums font-extrabold" data-amount="true">
                {fmtPaise(pendingRequest.amount_paise, hideAmounts)}
              </span>{" "}
              · {c(CHANNEL_LABELS[pendingRequest.payment_channel])}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                data-testid="order-ledger-confirm-btn"
                onClick={() => void handleConfirmRecord()}
                className="min-h-[48px] flex-1 rounded-xl bg-primary px-4 py-2 font-bold text-primaryInk disabled:opacity-60"
              >
                {testRecords?focusCopy.confirm:c(COPY.confirmBtn)}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {clearEventReview();setPendingRequest(null);}}
                className="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2 font-bold text-ink"
              >
                {c(COPY.cancelReviewBtn)}
              </button>
            </div>
          </div>
        )}
      </div>}

      {/* Lost-reply reconciliation */}
      {(!testRecords||!!projection||!!reconcileOpId)&&(() => {const Details=testRecords?"details":"div";return <Details className="space-y-2">{testRecords&&<summary data-testid="test-ledger-history" className="min-h-[48px] cursor-pointer font-bold">{focusCopy.history}</summary>}
      <div className="space-y-2 border-t border-borderSubtle pt-3">
        <p className="text-sm font-extrabold text-ink">{c(COPY.reconcileTitle)}</p>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            aria-label={c(COPY.reconcileInput)}
            data-testid="order-ledger-reconcile-input"
            value={reconcileOpId}
            onChange={(e) => setReconcileOpId(e.target.value)}
            placeholder={c(COPY.reconcileInput)}
            className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-borderStrong bg-canvas px-3 py-2 text-base text-ink"
          />
          <button
            type="button"
            disabled={busy || !orderId.trim() || !reconcileOpId.trim()}
            data-testid="order-ledger-reconcile-btn"
            onClick={() => void handleReconcile()}
            className="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceSubtle px-4 py-2 text-sm font-bold text-ink disabled:opacity-60"
          >
            {c(COPY.reconcileBtn)}
          </button>
        </div>
        {reconcileState && (
          <p role="status" data-testid="order-ledger-reconcile-status" className="text-sm font-semibold text-ink">
            {reconcileState === "committed" ? c(COPY.reconcileCommitted) : c(COPY.reconcileUnknown)}
          </p>
        )}
      </div>

      {/* Session receipt list */}
      {receipts.length > 0 && (
        <div className="space-y-2 border-t border-borderSubtle pt-3">
          <p className="text-sm font-extrabold text-ink">{c(COPY.historyTitle)}</p>
          <ul className="space-y-1.5 text-sm">
            {receipts.map((r) => (
              <li
                key={r.event_id}
                data-testid={`ledger-receipt-${r.event_type}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-canvas px-3 py-2"
              >
                <span className="font-bold text-ink">{c(EVENT_LABELS[r.event_type])}</span>
                <span className="tabular-nums text-inkMuted" data-amount="true">
                  {fmtPaise(r.amount_paise, hideAmounts)} · {c(CHANNEL_LABELS[r.payment_channel])}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      </Details>})()}
      </>}
    </section>
  );
}
