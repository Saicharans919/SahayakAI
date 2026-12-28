import { useCallback, useEffect, useRef, useState } from "react";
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

type SupportedLocale = "te" | "hi" | "en";
type LedgerEventType = OrderLedgerEventRequest["event_type"];
type LedgerChannel = OrderLedgerEventRequest["payment_channel"];

interface OrderLedgerPanelProps {
  locale: SupportedLocale;
  token: string;
  hideAmounts: boolean;
  initialOrderId?: string;
  onClose?: () => void;
}

const COPY = {
  heading: {
    en: "Order ledger & conservation review",
    te: "ఆర్డర్ లెడ్జర్, ఖచ్చితమైన లెక్కల సమీక్ష",
    hi: "ऑर्डर लेज़र और सटीक मिलान समीक्षा",
  },
  sub: {
    en: "Every entry uses a unique reference and explicit review before recording. Amounts are never guessed or clamped.",
    te: "ప్రతి నమోదుకు ప్రత్యేక రిఫరెన్స్ ఉంటుంది, నమోదు చేసే ముందు స్పష్టమైన సమీక్ష అవసరం. మొత్తాలను ఎప్పుడూ ఊహించరు లేదా తగ్గించరు.",
    hi: "हर प्रविष्टि की अलग पहचान होती है और दर्ज करने से पहले साफ़ समीक्षा ज़रूरी है। रकम कभी अपने-आप नहीं बदली जाती।",
  },
  orderIdLabel: { en: "Order ID", te: "ఆర్డర్ ఐడి", hi: "ऑर्डर आईडी" },
  loadBtn: { en: "Load projection", te: "లెక్కలు తెరవండి", hi: "हिसाब लोड करें" },
  close: { en: "Close", te: "మూసివేయండి", hi: "बंद करें" },
  orderTotal: { en: "Order total", te: "ఆర్డర్ మొత్తం", hi: "ऑर्डर कुल रकम" },
  recognizedSales: { en: "Recognized sales", te: "గుర్తించిన అమ్మకాలు", hi: "दर्ज बिक्री" },
  advanceLiability: { en: "Advance held", te: "ఉన్న అడ్వాన్స్", hi: "रखा गया एडवांस" },
  cashReceived: { en: "Physical cash received", te: "చేతికి వచ్చిన నగదు", hi: "हाथ में मिली नकदी" },
  digitalReceived: { en: "Digital received", te: "డిజిటల్ చెల్లింపు", hi: "डिजिटल भुगतान" },
  outstandingCredit: { en: "Outstanding credit", te: "రావాల్సిన బాకీ", hi: "बाकी उधार" },
  netReturns: { en: "Returns against credit", te: "బాకీపై తగ్గిన రిటర్న్", hi: "उधार से घटाई वापसी" },
  balanced: { en: "Totals match exactly", te: "లెక్కలు ఖచ్చితంగా సరిపోలాయి", hi: "हिसाब पूरी तरह बराबर है" },
  unbalanced: { en: "Needs review — totals do not match", te: "సమీక్ష అవసరం — లెక్కలు సరిపోలలేదు", hi: "जाँच ज़रूरी — हिसाब मेल नहीं खाया" },
  eventTypeLabel: { en: "Entry type", te: "నమోదు రకం", hi: "प्रविष्टि प्रकार" },
  channelLabel: { en: "Payment mode", te: "చెల్లింపు విధానం", hi: "भुगतान माध्यम" },
  amountLabel: { en: "Amount (₹)", te: "మొత్తం (₹)", hi: "रकम (₹)" },
  allocAdvance: { en: "Advance applied (₹)", te: "సర్దుబాటు చేసిన అడ్వాన్స్ (₹)", hi: "लगाया गया एडवांस (₹)" },
  allocCash: { en: "Cash now (₹)", te: "ఇప్పుడు నగదు (₹)", hi: "अभी नकदी (₹)" },
  allocDigital: { en: "Digital now (₹)", te: "ఇప్పుడు డిజిటల్ (₹)", hi: "अभी डिजिटल (₹)" },
  allocCredit: { en: "Unpaid credit (₹)", te: "బాకీగా ఉన్న మొత్తం (₹)", hi: "बाकी उधार (₹)" },
  linkedEventLabel: { en: "Linked recorded entry", te: "సంబంధించిన గత నమోదు", hi: "जुड़ी पिछली प्रविष्टि" },
  reviewBtn: { en: "Review entry before recording", te: "నమోదు చేసే ముందు సమీక్షించండి", hi: "दर्ज करने से पहले समीक्षा करें" },
  confirmBtn: { en: "Confirm & record entry", te: "నిర్ధారించి నమోదు చేయండి", hi: "पुष्टि करके दर्ज करें" },
  cancelReviewBtn: { en: "Cancel review", te: "సమీక్ష రద్దు చేయండి", hi: "समीक्षा रद्द करें" },
  reviewBanner: {
    en: "Review exact details carefully. Once recorded, corrections use a linked reversal instead of overwriting.",
    te: "వివరాలను జాగ్రత్తగా పరిశీలించండి. ఒకసారి నమోదయ్యాక మార్పులు పాతదాన్ని చెరపకుండా కొత్త రద్దు నమోదుతో చేస్తారు.",
    hi: "विवरण ध्यान से देखें। एक बार दर्ज होने पर सुधार पुरानी प्रविष्टि मिटाकर नहीं, जुड़ी वापसी प्रविष्टि से होगा।",
  },
  historyTitle: { en: "Recorded receipts in this session", te: "ఈ సెషన్‌లో నమోదైన రసీదులు", hi: "इस सत्र की दर्ज रसीदें" },
  reconcileTitle: { en: "Check an uncertain reference", te: "సందేహాస్పద రిఫరెన్స్‌ను సరిచూడండి", hi: "अनिश्चित संदर्भ की जाँच करें" },
  reconcileBtn: { en: "Check status", te: "స్థితి చూడండి", hi: "स्थिति जाँचें" },
  reconcileInput: { en: "Reference ID to check", te: "చూడాల్సిన రిఫరెన్స్ ఐడి", hi: "जाँचने की संदर्भ आईडी" },
  reconcileCommitted: { en: "Confirmed as recorded — no retry needed.", te: "నమోదైనట్లు నిర్ధారించబడింది — మళ్లీ ప్రయత్నించాల్సిన అవసరం లేదు.", hi: "दर्ज होना पक्का है — दोबारा भेजने की ज़रूरत नहीं।" },
  reconcileUnknown: { en: "Status not confirmed yet. Check again before recording a duplicate.", te: "స్థితి ఇంకా నిర్ధారణ కాలేదు. మళ్లీ నమోదు చేసే ముందు మరోసారి చూడండి.", hi: "स्थिति अभी पक्की नहीं हुई। दोबारा दर्ज करने से पहले फिर जाँचें।" },
  hiddenNotice: {
    en: "Amounts are hidden. Show amounts to review order ledger records.",
    te: "మొత్తాలు దాచబడ్డాయి. ఆర్డర్ లెడ్జర్ చూడటానికి మొత్తాలను చూపించండి.",
    hi: "रकम छिपी है। ऑर्डर लेज़र देखने के लिए रकम दिखाएं।",
  },
  invalidAmount: {
    en: "Enter a valid rupee amount (up to 2 decimals).",
    te: "సరైన రూపాయి మొత్తాన్ని నమోదు చేయండి (2 దశాంశాల వరకు).",
    hi: "सही रुपये की रकम दर्ज करें (2 दशमलव तक)।",
  },
  missingLinked: {
    en: "Choose the recorded entry to reverse or replace first.",
    te: "ముందుగా రద్దు చేయాల్సిన లేదా మార్చాల్సిన నమోదును ఎంచుకోండి.",
    hi: "पहले वह दर्ज प्रविष्टि चुनें जिसे वापस या बदलना है।",
  },
} as const;

const EVENT_LABELS: Record<LedgerEventType, { en: string; te: string; hi: string }> = {
  advance: { en: "Advance received", te: "అడ్వాన్స్ తీసుకున్నాం", hi: "एडवांस मिला" },
  handover_settlement: { en: "Handover settlement", te: "వస్తువు అప్పగింత & లెక్క", hi: "सामान सौंपना और हिसाब" },
  credit_return: { en: "Return against credit", te: "బాకీపై రిటర్న్", hi: "उधार पर वापसी" },
  credit_collection: { en: "Credit payment received", te: "బాకీ వసూలైంది", hi: "उधार की वसूली" },
  collection_reversal: { en: "Reverse wrong collection", te: "తప్పు వసూలును రద్దు చేయండి", hi: "गलत वसूली वापस करें" },
  collection_replacement: { en: "Record corrected collection", te: "సరిచేసిన వసూలు నమోదు", hi: "सही वसूली दर्ज करें" },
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
  onClose,
}: OrderLedgerPanelProps) {
  const c = (entry: { en: string; te: string; hi: string }) => pickLocalized(locale, entry);
  const testRecords=import.meta.env.VITE_RENDER_AUTH_TEST==="true";
  const focusCopy=({en:{heading:"Order and payment",hint:"Choose an order or add a test order. Review before saving.",select:"Which order?",load:"Refresh amounts",cancel:"Back to orders",history:"Check a saved reference or earlier payment",review:"Check this entry",confirm:"Save reviewed entry",cash:"Cash received",digital:"Online payments",due:"Still owed",advance:"Advance held",total:"Order value",action:"What happened?"},te:{heading:"ఆర్డర్, చెల్లింపులు",hint:"ఒక ఆర్డర్ ఎంచుకోండి లేదా కొత్త పరీక్ష ఆర్డర్ రాయండి. దాచే ముందు లెక్క చూడండి.",select:"ఏ ఆర్డర్?",load:"లెక్క మళ్లీ చూడండి",cancel:"ఆర్డర్ల దగ్గరకు",history:"పాత చెల్లింపు వివరాలు, నమోదు అయ్యిందా చూడండి",review:"ఈ వివరాలు చూడండి",confirm:"చూసిన వివరాలు దాచండి",cash:"చేతికి వచ్చిన డబ్బు",digital:"ఫోన్ ద్వారా వచ్చిన డబ్బు",due:"ఇంకా రావాల్సిన డబ్బు",advance:"ముందుగా తీసుకున్న మొత్తం",total:"ఆర్డర్ మొత్తం",action:"ఏం జరిగింది?"},hi:{heading:"ऑर्डर और भुगतान",hint:"ऑर्डर चुनें या नया नमूना ऑर्डर लिखें। सहेजने से पहले जाँचें।",select:"कौन सा ऑर्डर?",load:"हिसाब फिर देखें",cancel:"ऑर्डर पर लौटें",history:"पुराना भुगतान या सहेजी गई एंट्री देखें",review:"ये विवरण जाँचें",confirm:"जाँचे हुए विवरण सहेजें",cash:"नकद मिला",digital:"ऑनलाइन मिला",due:"अब भी बाकी",advance:"अग्रिम मिला",total:"ऑर्डर का मूल्य",action:"क्या हुआ?"}} as const)[locale];
  const testCopy=({en:{choose:"Choose an owned test order",newOrder:"Record a new test order",customer:"Invented customer label (start with Test Customer)",qty:"Test packs (1–100)",total:"Reviewed order total (₹)",day:"Planned date",review:"Review test order",confirm:"Confirm test order",edit:"Edit/clear review",scope:"This records only a test order; no payment, stock movement or link to the venture case. Record simulated advance and handover separately.",invalid:"Enter Test Customer label, 1–100 packs, a date and a valid amount up to ₹10,000.",reviewTarget:"Reviewed order",refresh:"Refresh test orders"},
    te:{choose:"మీ పరీక్ష ఆర్డర్‌ను ఎంచుకోండి",newOrder:"కొత్త పరీక్ష ఆర్డర్ నమోదు",customer:"కల్పిత పేరు (Test Customer తో మొదలు)",qty:"పరీక్ష ప్యాక్‌లు (1–100)",total:"ఆర్డర్ మొత్తం (₹)",day:"పని తేదీ",review:"పరీక్ష ఆర్డర్ పరిశీలించండి",confirm:"పరీక్ష ఆర్డర్ నిర్ధారించండి",edit:"మార్చండి",scope:"ఇది పరీక్ష ఆర్డర్ మాత్రమే. చెల్లింపు, స్టాక్ మార్పు లేదా వ్యాపార కేసుకు లింక్ కాదు. ముందస్తు మరియు అందజేతను విడిగా నమోదు చేయండి.",invalid:"Test Customer పేరు, 1–100 ప్యాక్‌లు, తేదీ, ₹10,000 లోపు మొత్తం ఇవ్వండి.",reviewTarget:"పరిశీలించిన ఆర్డర్",refresh:"పరీక్ష ఆర్డర్లు తిరిగి చూడండి"},
    hi:{choose:"अपना परीक्षण ऑर्डर चुनें",newOrder:"नया परीक्षण ऑर्डर दर्ज करें",customer:"काल्पनिक नाम (Test Customer से शुरू)",qty:"परीक्षण पैक (1–100)",total:"ऑर्डर कुल (₹)",day:"तय तारीख",review:"परीक्षण ऑर्डर की समीक्षा",confirm:"परीक्षण ऑर्डर की पुष्टि",edit:"बदलें",scope:"केवल परीक्षण ऑर्डर दर्ज होगा। भुगतान, स्टॉक बदलाव या कारोबार मामले से लिंक नहीं। अग्रिम और सुपुर्दगी अलग दर्ज करें।",invalid:"Test Customer नाम, 1–100 पैक, तारीख और ₹10,000 तक की राशि दें।",reviewTarget:"समीक्षित ऑर्डर",refresh:"परीक्षण ऑर्डर फिर देखें"}} as const)[locale];
  const [createOpen,setCreateOpen]=useState(false);
  const [ownedOrders,setOwnedOrders]=useState<OrderResponse[]>([]);
  const [newCustomer,setNewCustomer]=useState("");
  const [newQty,setNewQty]=useState("");
  const [newTotal,setNewTotal]=useState("");
  const [newDay,setNewDay]=useState(cashReviewDay);
  const [orderDraft,setOrderDraft]=useState<OrderCreateRequest|null>(null);
  const orderDraftLease=useRef<OrderCreateRequest|null>(null);
  const orderWriteInFlight=useRef(false);
  const selectedRef=useRef(initialOrderId);
  const eventLease=useRef<{id:string;req:OrderLedgerEventRequest}|null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const [orderId, setOrderId] = useState(initialOrderId);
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
  const [reconcileOpId, setReconcileOpId] = useState("");
  const [reconcileState, setReconcileState] = useState<"committed" | "status_unknown" | null>(null);
  function clearEventReview(){if(testRecords){eventLease.current=null;setPendingRequest(null);}}
  function clearOrderReview(){orderDraftLease.current=null;setOrderDraft(null);}
  function selectOwnedOrder(id:string){
    selectedRef.current=id;
    clearEventReview();
    setOrderId(id);setProjection(null);setReceipts([]);setLinkedEventId("");setReconcileOpId("");setReconcileState(null);
  }
  const refreshOwnedOrders=useCallback(async()=>{
    if(!testRecords||hideAmounts||!token)return;
    try{const rows=await apiClient.listOrders(token);if(mountedRef.current)setOwnedOrders(rows);}
    catch(err){if(mountedRef.current)setErrorMsg(formatApiError(err,locale));}
  },[testRecords,hideAmounts,token,locale]);
  useEffect(()=>{void refreshOwnedOrders();},[refreshOwnedOrders]);
  function prepareTestOrder(){
    const paise=parseRupeesToPaise(newTotal);
    const qty=/^[1-9][0-9]?$|^100$/.test(newQty)?Number(newQty):0;
    if(!newCustomer.startsWith("Test Customer ")||!qty||paise===null||paise<=0||paise>1_000_000||!newDay){setErrorMsg(testCopy.invalid);return;}
    const total=(Math.floor(paise/100)).toString()+"."+String(paise%100).padStart(2,"0");
    const body:OrderCreateRequest={operation_id:makeOpId(),customer_label:newCustomer.trim(),items:[{name:"Test pack",qty,unit:"pack"}],total_amount_inr:total,business_category:"retail_vending",unit_label:"pack",status:"confirmed",scheduled_for:newDay,advance_paid_inr:"0",amount_paid_inr:"0",udhaar_due_inr:"0",customer_phone_hint:null,udhaar_due_date:null};
    orderDraftLease.current=body;setOrderDraft(body);setErrorMsg(null);
  }
  async function confirmTestOrder(){
    if(!testRecords||!orderDraft||orderDraftLease.current!==orderDraft||hideAmounts||!mountedRef.current||orderWriteInFlight.current)return;
    orderWriteInFlight.current=true;setBusy(true);setErrorMsg(null);
    try{
      const result=await apiClient.createOrder(orderDraft,token);
      if(!mountedRef.current)return;
      setOwnedOrders(rows=>[result,...rows.filter(r=>r.id!==result.id)]);
      selectOwnedOrder(result.id);setCreateOpen(false);clearOrderReview();setNewCustomer("");setNewQty("");setNewTotal("");
      window.dispatchEvent(new Event("sahayak:auth-test-records-changed"));
    }catch(err){if(mountedRef.current)setErrorMsg(formatApiError(err,locale));}
    finally{orderWriteInFlight.current=false;if(mountedRef.current)setBusy(false);}
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      eventLease.current=null;orderDraftLease.current=null;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (hideAmounts) {
      abortRef.current?.abort();
      eventLease.current=null;orderDraftLease.current=null;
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
      if (!cleanId || hideAmounts || !token) return;
      setBusy(true);
      setErrorMsg(null);
      try {
        const res = await apiClient.getOrderLedgerProjection(cleanId, token, makeSignal());
        if (!mountedRef.current || (testRecords&&selectedRef.current!==cleanId)) return;
        setProjection(res);
      } catch (err) {
        if (mountedRef.current) setErrorMsg(formatApiError(err, locale));
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [hideAmounts, token, locale, testRecords],
  );

  useEffect(() => {
    if (initialOrderId.trim() && !hideAmounts) {
      void loadProjection(initialOrderId);
    }
  }, [initialOrderId, hideAmounts, loadProjection]);

  function handleEventTypeChange(next: LedgerEventType) {
    setEventType(next);
    clearEventReview();
    setPendingRequest(null);
    setErrorMsg(null);
    if (next === "handover_settlement") setChannel("mixed");
    else if (next === "credit_return") setChannel("credit_reduction");
    else setChannel("cash");
  }

  function handleStageReview() {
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
    if(testRecords)eventLease.current={id:orderId,req:reviewed};
    setPendingRequest(reviewed);
  }

  async function handleConfirmRecord() {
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
    if (!orderId.trim() || !reconcileOpId.trim() || hideAmounts) return;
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
      if (!mountedRef.current || (testRecords&&selectedRef.current!==orderId)) return;
      setReconcileState(res.reconciliation_status);
      if (res.receipt) {
        setProjection(res.receipt.projection);
        setReceipts((prev) =>
          prev.some((r) => r.event_id === res.receipt!.event_id) ? prev : [res.receipt!, ...prev],
        );
      }
    } catch (err) {
      if (mountedRef.current) setErrorMsg(formatApiError(err, locale));
    } finally {
      if (mountedRef.current) setBusy(false);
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

      {testRecords&&!createOpen&&<button type="button" data-testid="test-order-create-open" disabled={busy} className="min-h-[48px] w-full rounded-xl bg-primary text-primaryInk font-bold" onClick={()=>{clearEventReview();clearOrderReview();setCreateOpen(true)}}>{testCopy.newOrder}</button>}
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
          {testRecords?<select data-testid="order-ledger-order-id" value={orderId} disabled={busy} onChange={e=>{selectOwnedOrder(e.target.value);if(e.target.value)void loadProjection(e.target.value)}} className="min-h-[48px] min-w-0 w-full max-w-full rounded-xl border border-borderStrong bg-canvas px-3 py-2 text-base text-ink"><option value="">{testCopy.choose}</option>{ownedOrders.map(o=><option key={o.id} value={o.id}>{o.customer_label} · {o.scheduled_for}</option>)}</select>:<input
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
            <span className="font-extrabold tabular-nums" data-amount="true">
              {fmtPaise(projection.order_total_paise, hideAmounts)}
            </span>
          </div>
          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex justify-between gap-2">
              <dt className="text-inkMuted">{c(COPY.recognizedSales)}</dt>
              <dd data-testid="ledger-recognized-sales" className="font-bold tabular-nums" data-amount="true">
                {fmtPaise(projection.recognized_sales_paise, hideAmounts)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-inkMuted">{testRecords?focusCopy.advance:c(COPY.advanceLiability)}</dt>
              <dd data-testid="ledger-advance" className="font-bold tabular-nums" data-amount="true">
                {fmtPaise(projection.advance_liability_paise, hideAmounts)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-inkMuted">{testRecords?focusCopy.cash:c(COPY.cashReceived)}</dt>
              <dd data-testid="ledger-cash" className="font-bold tabular-nums" data-amount="true">
                {fmtPaise(projection.physical_cash_received_paise, hideAmounts)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-inkMuted">{testRecords?focusCopy.digital:c(COPY.digitalReceived)}</dt>
              <dd data-testid="ledger-digital" className="font-bold tabular-nums" data-amount="true">
                {fmtPaise(projection.digital_received_paise, hideAmounts)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-inkMuted">{testRecords?focusCopy.due:c(COPY.outstandingCredit)}</dt>
              <dd data-testid="ledger-credit" className="font-bold tabular-nums" data-amount="true">
                {fmtPaise(projection.outstanding_credit_paise, hideAmounts)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-inkMuted">{c(COPY.netReturns)}</dt>
              <dd data-testid="ledger-returns" className="font-bold tabular-nums" data-amount="true">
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
      {(!testRecords||!!projection)&&(() => {const Details=testRecords?"details":"div";return <Details className="space-y-2">{testRecords&&<summary data-testid="test-ledger-history" className="min-h-[48px] cursor-pointer font-bold">{focusCopy.history}</summary>}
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
