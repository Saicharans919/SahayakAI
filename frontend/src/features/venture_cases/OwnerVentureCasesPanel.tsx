import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import {
  apiClient,
  COOKIE_SESSION_SENTINEL,
  type DecisionReceiptBuildResponse,
  type VentureCaseResponse,
  type VentureQuoteResponse,
} from "../../api/client";
import { formatApiError } from "../../api/requestPolicy";
import { pickLocalized } from "../../i18n/localize";
import { formatInr } from "../../i18n/humanize";
import {receiptActionText,receiptCalculationLabel,receiptDisplayValue,receiptFactLabel,receiptMissingQuestion,receiptRiskText} from "./receipt-display-copy";
import { emptyScenario, matchesReview, parseRupeesToPaise, reviewScenario } from "./receiptReview";
import { VentureEvidence } from "./VentureEvidence";
import ReviewedPlanSnapshot from "./ReviewedPlanSnapshot";
import OwnerPlannerSavedCaseController from "./OwnerPlannerSavedCaseController";
import {useOwnerSavedCaseList,type OwnerSavedCasePort} from "./owner-planner-saved-cases";
import type {OwnerLiveCaseProjection} from "../cofounder_context/planner-owner-live-api";
import TestPlanNextCheck from "./TestPlanNextCheck";
import VentureOperatingContinuation, { type WorkspaceCase, type WorkspaceOrder, type WorkspaceTask } from "./VentureOperatingContinuation";
import {localPlannerFixtureOwnerAvailable} from "../cofounder_context/planner-local-api";

type SupportedLocale = "te" | "hi" | "en";
type ReceiptVerdict = DecisionReceiptBuildResponse["receipt"]["verdict"];
type VentureEntryMode = VentureCaseResponse["entry_mode"];

interface OwnerVentureCasesPanelProps {
  locale: SupportedLocale;
  token: string;
  ownerId?: string;
  hideAmounts: boolean;
  onClose?: () => void;
  initialSelectedId?: string;
  requireDeliberateSelection?: boolean;
  onInitialSelected?: () => void;
  ownerPlannerPort?: OwnerSavedCasePort;
  onResumePlanner?: (view:OwnerLiveCaseProjection)=>void;
  onOpenOperating?: (scope: WorkspaceCase & {businessCategory:string;workAreaLabel:string|null}, task:WorkspaceTask, order?:WorkspaceOrder) => void;
}

export { parseRupeesToPaise } from "./receiptReview";

function formatPaiseDisplay(paise: number, hidden: boolean): string {
  if (hidden) return "₹ ••••";
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  const dec = rem === 0 ? String(rupees) : `${rupees}.${String(rem).padStart(2, "0")}`;
  return `${sign}${formatInr(dec, { showDecimals: rem !== 0 })}`;
}

const COPY = {
  handoff: {
    en: "Your saved plan",
    te: "మీరు సేవ్ చేసిన ప్లాన్",
    hi: "आपका सेव किया हुआ प्लान",
  },
  handoffNote: {
    en: "You can check a decision here. This plan doesn’t record a payment or order.",
    te: "ఇక్కడ మీ నిర్ణయాన్ని సరిచూసుకోవచ్చు. ఈ ప్లాన్‌తో చెల్లింపు లేదా ఆర్డర్ నమోదు కాదు.",
    hi: "यहाँ आप अपना फ़ैसला जाँच सकते हैं। इस प्लान से कोई भुगतान या ऑर्डर दर्ज नहीं होता।",
  },
  heading: { en: "Business plans and decision checks", te: "వ్యాపార ఆలోచనలు, లెక్కలు", hi: "कारोबार के प्लान और फैसले" },
  sub: { en: "Record where you work, where you sell and the prices you have in writing. This does not record a payment or order.", te: "పని చేసే చోటు, అమ్మే చోటు, రాతపూర్వకంగా తెలిసిన ధరలు రాయండి. ఇక్కడ చెల్లింపు లేదా ఆర్డర్ నమోదు కాదు.", hi: "काम की जगह, बिक्री की जगह और लिखित भाव दर्ज करें। यहाँ भुगतान या ऑर्डर दर्ज नहीं होता।" },
  newCaseTitle: { en: "Start a business plan", te: "కొత్త వ్యాపార ప్లాన్", hi: "नया कारोबार प्लान" },
  entryModeLabel: { en: "Where are you now?", te: "మీరు ఇప్పుడు ఏ దశలో ఉన్నారు?", hi: "आप अभी किस स्थिति में हैं?" },
  modeChallenge: { en: "I have an idea", te: "నాకు ఒక వ్యాపార ఆలోచన ఉంది", hi: "मेरे पास कारोबार का विचार है" },
  modeDiscover: { en: "Find an idea from my skills", te: "నాకు వచ్చే పనితో వ్యాపారం చూడాలి", hi: "अपने हुनर से कारोबार ढूँढें" },
  modeExisting: { en: "I already sell or work", te: "నేను ఇప్పటికే పని చేస్తున్నాను / అమ్ముతున్నాను", hi: "मैं पहले से काम या बिक्री करता हूँ" },
  labelField: { en: "Name for this plan", te: "ఈ ప్లాన్ పేరు", hi: "इस प्लान का नाम" },
  labelPlaceholder: { en: "e.g. Bag repair", te: "ఉదా: బ్యాగులు బాగు చేయడం", hi: "जैसे: बैग की मरम्मत" },
  workPlaceField: { en: "Where you work (district or area)", te: "ఏ ఊరు లేదా ప్రాంతంలో పని చేస్తారు?", hi: "काम कहाँ करते हैं (ज़िला या इलाका)?" },
  sellPlaceField: { en: "Where you sell (specify separately)", te: "ఎక్కడ అమ్ముతారు? పని చేసే చోటు కాకపోతే విడిగా చెప్పండి.", hi: "कहाँ बेचते हैं? काम की जगह से अलग है तो अलग लिखें।" },
  channelField: { en: "How you sell (optional)", te: "ఎలా అమ్ముతారు? (అవసరమైతే)", hi: "कैसे बेचते हैं? (अगर पता है)" },
  authoredField: { en: "Your idea in your own words", te: "మీ ఆలోచన మీ మాటల్లో రాయండి", hi: "अपना विचार अपने शब्दों में लिखें" },
  skillField: { en: "Skills or tools you have (kept if selling place changes)", te: "మీకు వచ్చే పని లేదా మీ దగ్గర ఉన్న పరికరాలు (అమ్మే చోటు మారినా ఉంటాయి)", hi: "हुनर या सामान (बिक्री की जगह बदले तो भी रहेगा)" },
  buyerNoteField: { en: "What you actually saw customers do (optional)", te: "కొనేవారు ఏం చేస్తున్నారో మీరు చూసింది (అవసరమైతే)", hi: "ग्राहकों को आपने सच में क्या करते देखा? (अगर पता है)" },
  createBtn: { en: "Save this plan", te: "ఈ ప్లాన్ సేవ్ చేయండి", hi: "यह प्लान सेव करें" },
  existingCases: { en: "Your saved plans", te: "మీరు సేవ్ చేసిన ప్లాన్లు", hi: "आपके सेव किए गए प्लान" },
  noCases: { en: "No plan saved yet. Add a plan to check it.", te: "ఇంకా ప్లాన్ సేవ్ చేయలేదు. ఒక ప్లాన్ రాసి దాని లెక్క చూద్దాం.", hi: "अभी कोई प्लान सेव नहीं है। प्लान जोड़कर उसकी जाँच करें।" },
  revLabel: { en: "Version", te: "మార్పు సంఖ్య", hi: "बदलाव संख्या" },
  workTag: { en: "Work place", te: "పని చేసే చోటు", hi: "काम की जगह" },
  sellTag: { en: "Selling place", te: "అమ్మే చోటు", hi: "बिक्री की जगह" },
  quotesTitle: { en: "Your written price quotes", te: "మీ దగ్గర రాతపూర్వకంగా ఉన్న ధరలు", hi: "आपके लिखित भाव" },
  quoteLabel: { en: "Material or supplier price note", te: "ఏ సరుకు లేదా సరఫరాదారు ధర?", hi: "किस सामान या सप्लायर का भाव?" },
  quoteAmount: { en: "Quoted amount (₹)", te: "చెప్పిన ధర (₹)", hi: "बताया गया भाव (₹)" },
  quoteDistrict: { en: "Where this price applies (optional)", te: "ఈ ధర ఏ ప్రాంతానికి? (తెలిస్తే)", hi: "यह भाव किस इलाके का है? (अगर पता है)" },
  quoteExpiry: { en: "Quote valid through (if known)", te: "ఈ ధర ఏ తేదీ వరకు వర్తిస్తుంది?", hi: "यह भाव किस तारीख़ तक है?" },
  addQuoteBtn: { en: "Save written price", te: "రాతలో ఉన్న ధర సేవ్ చేయండి", hi: "लिखित भाव सेव करें" },
  withdrawQuoteBtn: { en: "Stop using this price", te: "ఈ ధరను ఇక వాడొద్దు", hi: "अब यह भाव इस्तेमाल न करें" },
  noQuotes: { en: "No written prices added to this plan.", te: "ఈ ప్లాన్‌లో ఇంకా ధరలు రాయలేదు.", hi: "इस प्लान में कोई लिखित भाव नहीं है।" },
  revokeScopeBtn: { en: "Stop using selling details (keep skills and notes)", te: "అమ్మే చోటు వివరాలు ఇక వాడొద్దు (మీ పని, నోట్స్ ఉంటాయి)", hi: "बिक्री की जगह की जानकारी अब न लें (हुनर व नोट रहें)" },
  scenarioToggle: { en: "Extra cost check: minimum purchase, dates, instalment", te: "మరింత లెక్క: కనీస కొనుగోలు, తేదీల వారీగా డబ్బు, నెల వాయిదా", hi: "और हिसाब: कम से कम खरीद, तारीख़ के हिसाब से पैसे, किस्त" },
  cashOpening: { en: "Business money at the start (₹)", te: "మొదట వ్యాపారానికి ఉన్న డబ్బు (₹)", hi: "शुरू में कारोबार के पास पैसे (₹)" },
  cashOutflowDay: { en: "Day you need to pay", te: "డబ్బు చెల్లించే రోజు", hi: "पैसे देने का दिन" },
  cashOutflowAmt: { en: "Amount to pay (₹)", te: "చెల్లించాల్సిన మొత్తం (₹)", hi: "देने वाली रकम (₹)" },
  emiDay: { en: "Day of monthly instalment or other payment (optional)", te: "నెల వాయిదా లేదా ఇతర చెల్లింపు రోజు (ఉంటే)", hi: "महीने की किस्त या अन्य भुगतान का दिन (अगर है)" },
  emiAmt: { en: "Monthly instalment or other payment (₹)", te: "నెల వాయిదా లేదా ఇతర చెల్లింపు (₹)", hi: "महीने की किस्त या अन्य भुगतान (₹)" },
  moqRequiredQty: { en: "How much material you need (optional)", te: "ఎంత సరుకు కావాలి? (తెలిస్తే)", hi: "कितना सामान चाहिए? (अगर पता है)" },
  moqCoverage: { en: "How much in one pack", te: "ఒక ప్యాకెట్‌లో ఎంత సరుకు?", hi: "एक पैकेट में कितना सामान?" },
  moqPacks: { en: "Minimum number of packs you must buy", te: "కనీసం ఎన్ని ప్యాకెట్లు కొనాలి?", hi: "कम से कम कितने पैकेट लेने पड़ेंगे?" },
  moqPricePerPack: { en: "Price of one pack (₹)", te: "ఒక ప్యాకెట్ ధర (₹)", hi: "एक पैकेट का भाव (₹)" },
  financeClarityNote: { en: "These are estimates only. Your actual cash does not change. We do not assume you recover money from cancelled work or approve any loan or payment.", te: "ఇవి అంచనా లెక్కలు మాత్రమే. మీ చేతిలో నిజంగా ఉన్న డబ్బు మారదు. రద్దైన పనికి డబ్బు తిరిగి వస్తుందని అనుకోం. అప్పు, చెల్లింపు మంజూరు కాదు.", hi: "यह सिर्फ़ अनुमान है। आपके असली पैसे नहीं बदलते। रद्द काम का पैसा वापस मिलेगा, ऐसा नहीं मानते। कर्ज़ या भुगतान मंज़ूर नहीं होता।" },
  buildReceiptBtn: { en: "Check this plan", te: "ఈ ప్లాన్ లెక్క చూద్దాం", hi: "इस प्लान की जाँच करें" },
  receiptTitle: { en: "What the check tells you", te: "లెక్క చూసిన తర్వాత ఏం చేయాలి?", hi: "जाँच के बाद क्या करें?" },
  notTransaction: { en: "Only a decision check. Nothing was bought, borrowed or entered in the ledger.", te: "ఇది లెక్క చూసుకోవడం మాత్రమే. ఏదీ కొనలేదు, అప్పు తీసుకోలేదు, ఖాతాలో నమోదు చేయలేదు.", hi: "सिर्फ़ जाँच हुई है। कुछ खरीदा नहीं, उधार नहीं लिया, खाते में दर्ज नहीं हुआ।" },
  confirmedTitle: { en: "Details confirmed so far", te: "ఇప్పటివరకు తెలిసిన వివరాలు", hi: "अब तक पक्की जानकारी" },
  missingTitle: { en: "What you still need to find out", te: "ఇంకా తెలుసుకోవాల్సినవి", hi: "अभी क्या पता करना है" },
  calcTitle: { en: "The calculation", te: "లెక్కలు", hi: "पूरा हिसाब" },
  risksTitle: { en: "What could cause a problem", te: "ఏవి సమస్య కావచ్చు?", hi: "कहाँ दिक्कत हो सकती है" },
  evidenceTitle: { en: "Sources and possible official help", te: "సమాచారం ఎక్కడి నుంచి? ప్రభుత్వ సహాయం గురించి", hi: "जानकारी के स्रोत और सरकारी मदद" },
  unverifiedLead: { en: "Not verified. Check with the official office or website before spending.", te: "ఇంకా నిర్ధారించలేదు. డబ్బు ఖర్చు చేసే ముందు అధికారిక కార్యాలయం లేదా వెబ్‌సైట్‌లో అడగండి.", hi: "पुष्टि नहीं हुई है। खर्च से पहले सरकारी दफ़्तर या वेबसाइट पर जाँचें।" },
  verifiedSource: { en: "Source checked", te: "చూసి నిర్ధారించిన సమాచారం", hi: "जाँचा गया स्रोत" },
  checkRules: {
    en: "Include policy checks for this business",
    te: "ఈ వ్యాపారానికి వర్తించే నిబంధనలను కూడా తనిఖీ చేయండి",
    hi: "इस कारोबार के नियमों की जाँच भी करें",
  },
  reviewedOn: { en: "Reviewed on", te: "సమీక్ష తేదీ", hi: "समीक्षा की तारीख" },
  examples: { en: "Examples and assumptions", te: "ఉదాహరణలు, అంచనాలు", hi: "उदाहरण और अनुमान" },
  invalidDay: {
    en: "Enter a whole day from 0 to 366.",
    te: "రోజును 0 నుంచి 366 మధ్య పూర్ణ సంఖ్యగా ఇవ్వండి.",
    hi: "दिन 0 से 366 के बीच पूरी संख्या में लिखें।",
  },
  missingOpening: {
    en: "Enter opening cash to check these payments. Use 0 if there is none.",
    te: "ఈ చెల్లింపులు చూడటానికి ప్రారంభ నగదు ఇవ్వండి. లేకపోతే 0 ఇవ్వండి.",
    hi: "इन भुगतानों की जाँच के लिए शुरुआती नकदी भरें। न हो तो 0 लिखें।",
  },
  invalidPack: {
    en: "Check quantity, coverage, whole packs and price per pack together.",
    te: "పరిమాణం, ప్యాక్‌లో మొత్తం, ప్యాక్‌ల పూర్ణ సంఖ్య, ఒక్కో ధర చూడండి.",
    hi: "मात्रा, हर पैक की मात्रा, पैक की पूरी संख्या और प्रति पैक कीमत जाँचें।",
  },
  refreshReceipt: {
    en: "This response doesn’t match the selected case. Refresh the case before reviewing again.",
    te: "ఈ ఫలితం ఎంచుకున్న కేసుతో సరిపోలలేదు. మళ్లీ సమీక్షించే ముందు కేసును తిరిగి లోడ్ చేయండి.",
    hi: "यह नतीजा चुने हुए केस से मेल नहीं खाता। दोबारा जाँचने से पहले केस को ताज़ा करें।",
  },
  nextStepTitle: { en: "Next step with the least cost", te: "తక్కువ ఖర్చుతో తర్వాత ఏం చేయాలి?", hi: "कम खर्च में अगला कदम" },
  staleReceiptNotice: { en: "Your details or prices changed. Check the plan again before using this result.", te: "మీ వివరాలు లేదా ధరలు మారాయి. ఈ పాత లెక్క వాడకుండా మళ్లీ చూడండి.", hi: "जानकारी या भाव बदल गए हैं। पुराना हिसाब इस्तेमाल करने से पहले फिर जाँचें।" },
  invalidAmount: { en: "Enter rupees and up to two digits after the decimal.", te: "రూపాయలు, పైసలు రాయండి (దశాంశం తర్వాత రెండు అంకెల వరకు).", hi: "रुपये और पैसे सही लिखें (दशमलव के बाद अधिकतम दो अंक)।" },
  preservedTitle: { en: "Details that remain unchanged", te: "మారకుండా ఉన్న వివరాలు", hi: "जो जानकारी नहीं बदली" },
  loading: { en: "Loading…", te: "చూస్తున్నాం…", hi: "देख रहे हैं…" },
  refresh: { en: "Refresh saved plans", te: "సేవ్ చేసిన ప్లాన్లు మళ్లీ చూడండి", hi: "सेव किए प्लान फिर देखें" },
  close: { en: "Close", te: "మూసేయండి", hi: "बंद करें" },
  hiddenNotice: { en: "Plan details and amounts are hidden. Show them before reviewing.", te: "ప్లాన్ వివరాలు, డబ్బు లెక్కలు కనిపించకుండా ఉన్నాయి. చూడాలంటే మళ్లీ చూపించండి.", hi: "प्लान की जानकारी और रकम छिपी है। देखने के लिए फिर दिखाएँ।" },
} as const;

const VERDICT_LABEL: Record<ReceiptVerdict, { en: string; te: string; hi: string }> = {
  go: { en: "Ready to try small", te: "చిన్నగా ప్రయత్నించి చూడొచ్చు", hi: "छोटे स्तर पर कोशिश कर सकते हैं" },
  caution: { en: "Proceed with caution", te: "ముందు జాగ్రత్తగా చూసుకోవాలి", hi: "पहले सावधानी से जाँचें" },
  hold: { en: "Hold before spending", te: "ఖర్చు చేయడానికి ముందు ఆగండి", hi: "खर्च से पहले रुकें" },
  do_not_spend: { en: "Do not spend yet", te: "ఇప్పుడు ఖర్చు చేయొద్దు", hi: "अभी खर्च न करें" },
  needs_more_facts: { en: "More facts needed", te: "ఇంకా తెలుసుకోవాల్సినవి ఉన్నాయి", hi: "अभी कुछ बातें पता करनी हैं" },
};

const STATUS_LABEL: Record<VentureCaseResponse["status"], { en: string; te: string; hi: string }> = {
  active: { en: "Plan open", te: "ప్లాన్ కొనసాగుతోంది", hi: "प्लान अभी खुला है" },
  paused: { en: "Paused", te: "ప్రస్తుతం ఆపాం", hi: "अभी रोका है" },
  revoked: { en: "Scope revoked", te: "ఈ వివరాలు ఇక వాడకూడదు", hi: "यह जानकारी अब इस्तेमाल न करें" },
};

const QUOTE_STATUS_LABEL: Record<VentureQuoteResponse["effective_status"], { en: string; te: string; hi: string }> = {
  active: { en: "Price still included", te: "ఈ ధరను ఇంకా లెక్కలో ఉంచాం", hi: "यह भाव अभी हिसाब में है" },
  withdrawn: { en: "Withdrawn", te: "ఈ ధర ఇక వాడొద్దు", hi: "यह भाव अब इस्तेमाल न करें" },
  expired: { en: "Expired", te: "ధర గడువు అయిపోయింది", hi: "भाव की तारीख़ बीत गई" },
};

const ENTRY_MODE_LABELS: Record<VentureEntryMode, { en: string; te: string; hi: string }> = {
  challenge_idea: COPY.modeChallenge,
  discover_skill: COPY.modeDiscover,
  existing_operator: COPY.modeExisting,
};

export default function OwnerVentureCasesPanel(props: OwnerVentureCasesPanelProps) {
  // Unmount all private drafts and in-flight reads before displaying another session.
  const [session, setSession] = useState(props.token);
  useEffect(() => setSession(props.token), [props.token]);
  // Retire the one-use selected handoff when masking or changing identity,
  // even if a list response never arrived. C4's inner unmount aborts review/read.
  const hiddenSelection = useRef<string | null>(null);
  useEffect(() => {
    const id = props.initialSelectedId;
    if ((props.hideAmounts || !props.token || props.token !== session) && id && hiddenSelection.current !== id) {
      hiddenSelection.current = id;
      props.onInitialSelected?.();
    }
  }, [props.hideAmounts, props.token, session, props.initialSelectedId, props.onInitialSelected]);
  if (props.hideAmounts || !props.token || props.token !== session) {
    return (
      <section
        data-testid="venture-cases-panel-hidden"
        className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-4 text-sm text-inkMuted"
      >
        {pickLocalized(props.locale, COPY.hiddenNotice)}
      </section>
    );
  }
  return <OwnerCaseReview {...props} />;
}

function OwnerCaseReview({
  locale,
  token, ownerId,
  hideAmounts,
  onClose, initialSelectedId, onInitialSelected, onOpenOperating,ownerPlannerPort,onResumePlanner,requireDeliberateSelection=false,
}: OwnerVentureCasesPanelProps) {
  const c = (entry: { en: string; te: string; hi: string }) => pickLocalized(locale, entry);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const authTestRecords=import.meta.env.VITE_RENDER_AUTH_TEST==="true";
  // Hosted test records have no canonical planner save/readback route. Keep
  // it available in ordinary owner mode and the exact local planner fixture.
  const reviewedPlanAvailable=!authTestRecords||!!ownerId&&localPlannerFixtureOwnerAvailable(ownerId,token);
  const authorText=(v:string)=>authTestRecords?v.trim().normalize("NFC"):v.trim();
  const quoteRetry=useRef<{basis:string;code:string}|null>(null);
  const [cases, setCases] = useState<VentureCaseResponse[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId??null);
  const explicitSelection = useRef(initialSelectedId).current;
  const workspaceMode=!!ownerId&&token===COOKIE_SESSION_SENTINEL;
  const compactCase=!!explicitSelection||workspaceMode;
  // MyBusiness's one-use selection comes from its existing owner-validated
  // handoff. Bind this additional read-only check to that same mounted visit.
  const testNextOrigin=useRef({id:initialSelectedId,ownerId,token}).current;
  const testNextRetired=useRef(false);
  // Only an exact successful case list can supply the one-use paper check.
  // Never derive it from a retained local row after an uncertain request.
  const testNextWitness=useRef<VentureCaseResponse|null>(null);
  const retireTestNext=()=>{testNextRetired.current=true;testNextWitness.current=null};
  useLayoutEffect(()=>{
    if(testNextOrigin.ownerId!==ownerId||testNextOrigin.token!==token){testNextRetired.current=true;testNextWitness.current=null}
  },[ownerId,token,testNextOrigin]);
  // A quote action belongs to one visible disclosure of one selected case.
  // Closing or switching case synchronously retires retained submit/click handlers.
  type QuoteLease = Readonly<{caseId:string|null;open:boolean}>;
  const quoteLeaseRef = useRef<QuoteLease>({caseId:initialSelectedId??null,open:!compactCase});
  const [quoteLease,setQuoteLease] = useState(quoteLeaseRef.current);
  const quoteSectionRef = useRef<HTMLElement|null>(null);
  const selectedQuoteCase = useRef<VentureCaseResponse|null>(null);
  const quoteMutationPending = useRef(false);
  const publishQuoteLease=useCallback((caseId:string|null,open:boolean,force=false)=>{
    const previous=quoteLeaseRef.current;
    if(!force&&previous.caseId===caseId&&previous.open===open)return;
    const next={caseId,open};quoteLeaseRef.current=next;setQuoteLease(next);
  },[]);
  const selectCase=useCallback((id:string|null)=>{
    if(id!==testNextOrigin.id){testNextRetired.current=true;testNextWitness.current=null}
    if(id!==quoteLeaseRef.current.caseId){publishQuoteLease(id,!compactCase);setQuotesReady(false);}
    setSelectedId(id);
  },[compactCase,publishQuoteLease,testNextOrigin]);
  const [showNewPlan,setShowNewPlan] = useState(!explicitSelection&&!workspaceMode&&!requireDeliberateSelection);
  const createVisible = useRef(!explicitSelection&&!workspaceMode);
  const initialListRead=useRef(false);
  function showCreate(visible:boolean){createVisibilityEpoch.current++;createVisible.current=visible;setShowNewPlan(visible)}

  const createVisibilityEpoch=useRef(0);
  const createRenderEpoch=createVisibilityEpoch.current;
  const selectedHeading = useRef<HTMLHeadingElement>(null);
  const focusedHandoff = useRef(false);
  function toggleNewPlan(){showCreate(!createVisible.current)}
  const handoffSelection=useRef(initialSelectedId);
  const consumeHandoff=useRef(onInitialSelected);
  const [handoffMissing,setHandoffMissing]=useState(false);
  const [quotes, setQuotes] = useState<VentureQuoteResponse[]>([]);
  const [receipt, setReceipt] = useState<DecisionReceiptBuildResponse | null>(null);
  const [notice, setNotice] = useState<"staleReceiptNotice" | "refreshReceipt" | null>(null);
  const [includeRules, setIncludeRules] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [quotesReady, setQuotesReady] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const reviewRef = useRef<AbortController | null>(null);

  const invalidateReview = useCallback((message: typeof notice = null) => {
    reviewRef.current?.abort();
    reviewRef.current = null;
    setReviewing(false);
    setReceipt(null);
    setNotice(message);
  }, []);

  function editReview() {
    invalidateReview(notice ?? (receipt || reviewing ? "staleReceiptNotice" : null));
    setErrorMsg(null);
  }
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create case form state
  const [entryMode, setEntryMode] = useState<VentureEntryMode>("challenge_idea");
  const [caseLabel, setCaseLabel] = useState("");
  const [workPlace, setWorkPlace] = useState("");
  const [sellPlace, setSellPlace] = useState("");
  const [channel, setChannel] = useState("");
  const [authoredText, setAuthoredText] = useState("");
  const [skillNote, setSkillNote] = useState("");
  const [buyerNote, setBuyerNote] = useState("");

  // Quote form state
  const [quoteLabel, setQuoteLabel] = useState("");
  const [quoteAmountRupees, setQuoteAmountRupees] = useState("");
  const [quoteDistrict, setQuoteDistrict] = useState("");
  const [quoteExpiresOn, setQuoteExpiresOn] = useState("");

  // Optional scenario inputs
  const [showScenario, setShowScenario] = useState(false);
  const [draft, setDraft] = useState(emptyScenario);
  function editDraft(key: keyof typeof emptyScenario, value: string) {
    editReview();
    setDraft(prev => ({ ...prev, [key]: value }));
  }

  const quoteExpiryLabel=authTestRecords?({en:"Quote valid through (required for test)",te:"ఈ ధర ఏ తేదీ వరకు? (పరీక్షకు తప్పనిసరి)",hi:"भाव किस तारीख़ तक है? (टेस्ट में ज़रूरी)"})[locale]:c(COPY.quoteExpiry);
  const selectedCase = cases.find((item) => item.venture_id === selectedId) ?? null;
  const ownerPlannerEnabled=!!ownerPlannerPort&&!!onResumePlanner&&!!ownerId&&token===COOKIE_SESSION_SENTINEL&&ownerPlannerPort.owner_id===ownerId&&!authTestRecords&&import.meta.env.VITE_RENDER_READ_ONLY_STAGING!=="true"&&!hideAmounts;
  const savedCases=useOwnerSavedCaseList(ownerPlannerEnabled?ownerPlannerPort:undefined,cases,ownerPlannerEnabled&&initialListRead.current&&!busy&&!errorMsg,refresh);
  const savedCase=selectedCase?savedCases.rows.get(selectedCase.venture_id)??null:null;

  useLayoutEffect(()=>{
    selectedQuoteCase.current=selectedCase;
    return()=>{selectedQuoteCase.current=null};
  },[selectedCase]);
  function quoteActionCurrent(lease:QuoteLease,caseItem:VentureCaseResponse|null){
    const node=quoteSectionRef.current;
    return mountedRef.current&&!hideAmounts&&!!caseItem&&selectedQuoteCase.current===caseItem&&quoteLeaseRef.current===lease&&
      lease.caseId===caseItem.venture_id&&lease.open&&!!node?.isConnected&&
      (!compactCase||(node instanceof HTMLDetailsElement&&node.open))&&!busy&&quotesReady&&!quoteMutationPending.current;
  }
  useEffect(()=>{
    if(explicitSelection&&selectedCase?.venture_id===explicitSelection&&!focusedHandoff.current&&!hideAmounts){
      focusedHandoff.current=true;selectedHeading.current?.focus();
    }
  },[explicitSelection,selectedCase?.venture_id,hideAmounts]);

  const makeSignal = () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    return ctrl.signal;
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      reviewRef.current?.abort();
      abortRef.current?.abort();
    };
  }, []);

  const loadCases = useCallback(async () => {
    testNextWitness.current=null;
    invalidateReview();
    publishQuoteLease(quoteLeaseRef.current.caseId,quoteLeaseRef.current.open,true);
    setQuotesReady(false);
    const signal = makeSignal();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.listVentureCases(token, signal);
      if (!mountedRef.current || signal.aborted) return;
      const exact=res.cases.filter(row=>row.venture_id===testNextOrigin.id);
      testNextWitness.current=exact.length===1?exact[0]:null;
      setRefresh(value => value + 1);
      setCases(res.cases);
      if(!initialListRead.current){initialListRead.current=true;
        if((workspaceMode||requireDeliberateSelection)&&!explicitSelection&&!res.cases.length)showCreate(true);
      }
      if(handoffSelection.current){const id=handoffSelection.current;handoffSelection.current=undefined;
        const present=res.cases.some(x=>x.venture_id===id);
        selectCase(present?id:null);setHandoffMissing(!present);consumeHandoff.current?.();
        return;
      }
      const prev=quoteLeaseRef.current.caseId;
      const previousPresent=!!prev&&res.cases.some(x=>x.venture_id===prev);
      // In a transferred-plan visit, a missing case must not turn into
      // another case's enabled quote, receipt or withdrawal actions. Only a
      // deliberate choice from the refreshed list may select a replacement.
      if(explicitSelection){
        selectCase(previousPresent?prev:null);
        setHandoffMissing(!previousPresent);
      }else{
        selectCase(previousPresent?prev:(workspaceMode||requireDeliberateSelection)&&res.cases.length!==1?null:res.cases[0]?.venture_id??null);
      }
    } catch (err) {
      if (mountedRef.current && !signal.aborted) {
        setErrorMsg(formatApiError(err, locale));
      }
    } finally {
      if (mountedRef.current && !signal.aborted) setBusy(false);
    }
  }, [invalidateReview, token, locale,publishQuoteLease,selectCase,testNextOrigin,explicitSelection,workspaceMode]);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  useEffect(() => {
    // Never carry one venture's quote or trial into another venture.
    setDraft(emptyScenario);
    setShowScenario(false);
    setIncludeRules(false);
    setQuoteLabel("");
    setQuoteAmountRupees("");
    setQuoteDistrict("");
    setQuoteExpiresOn("");
    quoteRetry.current = null;
  }, [selectedId]);

  useEffect(() => {
    invalidateReview();
    setQuotes([]);
    setQuotesReady(false);
    if (!selectedId) return;
    const controller = new AbortController();
    const { signal } = controller;
    void apiClient.listVentureQuotes(selectedId, token, signal).then(res => {
      if (signal.aborted) return;
      if (res.quotes.some(q => q.venture_id !== selectedId)) {
        testNextWitness.current=null;
        setNotice("refreshReceipt");
        return;
      }
      setQuotes(res.quotes);
      setQuotesReady(true);
    }).catch(err => {
      if (!signal.aborted){testNextWitness.current=null;setErrorMsg(formatApiError(err, locale));}
    });
    return () => controller.abort();
  }, [selectedId, token, locale, refresh, invalidateReview]);

  async function handleCreateCase(e: FormEvent, expectedVisibilityEpoch:number) {
    e.preventDefault();
    if (!authorText(caseLabel) || hideAmounts || !createVisible.current || !mountedRef.current || expectedVisibilityEpoch!==createVisibilityEpoch.current) return;
    retireTestNext();
    setBusy(true);
    setErrorMsg(null);
    try {
      const confirmedFacts: Record<string, unknown> = {};
      if (authorText(skillNote)) confirmedFacts.founder_skill = authorText(skillNote);
      if (authorText(buyerNote)) confirmedFacts.buyer_observation = authorText(buyerNote);
      const created = await apiClient.createVentureCase(
        {
          label: authorText(caseLabel),
          entry_mode: entryMode,
          business_category: "custom",
          work_place: authorText(workPlace) || null,
          sell_place: authorText(sellPlace) || null,
          channel: authorText(channel) || null,
          authored_text: authorText(authoredText) || null,
          confirmed_facts: confirmedFacts,
        },
        token,
        makeSignal(),
      );
      if (!mountedRef.current) return;
      invalidateReview();
      setCases((prev) => [created, ...prev]);
      selectCase(created.venture_id);
      setHandoffMissing(false);
      setCaseLabel("");
      setWorkPlace("");
      setSellPlace("");
      setChannel("");
      setAuthoredText("");
      setSkillNote("");
      setBuyerNote("");
      if(workspaceMode)showCreate(false);
    } catch (err) {
      if (mountedRef.current) setErrorMsg(formatApiError(err, locale));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function handleAddQuote(e: FormEvent,lease:QuoteLease) {
    e.preventDefault();
    if (!selectedCase || !authorText(quoteLabel) || !quoteActionCurrent(lease,selectedCase)) return;
    if(authTestRecords&&!quoteExpiresOn){setErrorMsg(({en:"Choose a fictional quote expiry date before recording.",te:"నమోదు చేసే ముందు పరీక్ష కోట్ గడువు తేదీని ఎంచుకోండి.",hi:"दर्ज करने से पहले परीक्षण भाव की समाप्ति तारीख चुनें।"} as const)[locale]);return;}
    const paise = parseRupeesToPaise(quoteAmountRupees);
    if (paise === null) {
      setErrorMsg(c(COPY.invalidAmount));
      return;
    }
    retireTestNext();
    quoteMutationPending.current=true;
    editReview();
    const signal=makeSignal();
    setBusy(true);
    setErrorMsg(null);
    try {
      const basis=JSON.stringify([selectedCase.venture_id,authorText(quoteLabel),paise,authorText(quoteDistrict),quoteExpiresOn]);
      const quoteCode = authTestRecords && quoteRetry.current?.basis===basis ? quoteRetry.current.code : `q-${Date.now().toString(36)}`;
      if(authTestRecords)quoteRetry.current={basis,code:quoteCode};
      const created = await apiClient.createVentureQuote(
        selectedCase.venture_id,
        {
          quote_code: quoteCode,
          label: authorText(quoteLabel),
          amount_paise: paise,
          scope_district: authorText(quoteDistrict) || null,
          expires_on: quoteExpiresOn || null,
          required: true,
        },
        token,
        signal,
      );
      if (!mountedRef.current || signal.aborted || quoteLeaseRef.current.caseId!==selectedCase.venture_id || created.venture_id!==selectedCase.venture_id) return;
      setQuotes((prev) => [created, ...prev.filter(q=>q.id!==created.id)]);
      if(authTestRecords)quoteRetry.current=null;
      setQuoteLabel("");
      setQuoteAmountRupees("");
      setQuoteDistrict("");
      setQuoteExpiresOn("");
    } catch (err) {
      if (mountedRef.current&&!signal.aborted&&quoteLeaseRef.current.caseId===selectedCase.venture_id) setErrorMsg(formatApiError(err, locale));
    } finally {
      quoteMutationPending.current=false;
      if (mountedRef.current&&!signal.aborted) setBusy(false);
    }
  }

  async function handleWithdrawQuote(quoteId: string,lease:QuoteLease) {
    if (!selectedCase || !quoteActionCurrent(lease,selectedCase)||!quotes.some(q=>q.id===quoteId&&q.venture_id===selectedCase.venture_id&&q.effective_status==="active")) return;
    retireTestNext();
    quoteMutationPending.current=true;
    editReview();
    const signal = makeSignal();
    setBusy(true);
    setErrorMsg(null);
    try {
      const updated = await apiClient.withdrawVentureQuote(
        selectedCase.venture_id,
        quoteId,
        { reason: "owner_withdrawn" },
        token,
        signal,
      );
      if (!mountedRef.current || signal.aborted || quoteLeaseRef.current.caseId!==selectedCase.venture_id || updated.venture_id!==selectedCase.venture_id || updated.id!==quoteId) return;
      setQuotes((prev) => prev.map((q) => (q.id === quoteId ? updated : q)));
      try {
        const refreshedCase = await apiClient.getVentureCase(selectedCase.venture_id, token, signal);
        if (mountedRef.current && !signal.aborted) {
          setCases((prev) =>
            prev.map((item) => (item.venture_id === refreshedCase.venture_id ? refreshedCase : item)),
          );
        }
      } catch {
        // Fail-closed: matchesReview still requires a matching case_revision if refresh fails.
      }
    } catch (err) {
      if (mountedRef.current && !signal.aborted) setErrorMsg(formatApiError(err, locale));
    } finally {
      quoteMutationPending.current=false;
      if (mountedRef.current && !signal.aborted) setBusy(false);
    }
  }

  async function handleRevokeScope() {
    if (!selectedCase || hideAmounts) return;
    retireTestNext();
    editReview();
    setBusy(true);
    setErrorMsg(null);
    try {
      const updated = await apiClient.revokeVentureCaseScope(
        selectedCase.venture_id,
        {
          expected_case_revision: selectedCase.case_revision,
          withdrawn_dependency_ids: selectedCase.sell_place ? [`sell:${selectedCase.sell_place}`] : [],
          reason: "owner_revoked_selling_scope",
          next_status: "paused",
        },
        token,
        makeSignal(),
      );
      if (!mountedRef.current) return;
      setCases((prev) =>
        prev.map((item) => (item.venture_id === updated.venture_id ? updated : item)),
      );
    } catch (err) {
      if (mountedRef.current) setErrorMsg(formatApiError(err, locale));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function handleBuildReceipt() {
    if (!selectedCase || selectedCase.status !== "active" || !quotesReady || busy || reviewing) return;
    invalidateReview();
    setErrorMsg(null);
    const scenario = showScenario ? reviewScenario(draft) : { scenario: null };
    if ("error" in scenario) {
      setErrorMsg(c(COPY[scenario.error]));
      return;
    }
    const controller = new AbortController();
    reviewRef.current = controller;
    const { signal } = controller;
    setReviewing(true);
    try {
      const result = await apiClient.buildVentureDecisionReceipt(
        selectedCase.venture_id,
        { language_code: locale, include_category_rules: includeRules, scenario: scenario.scenario },
        token,
        signal,
      );
      if (signal.aborted) return;
      if (matchesReview(result, selectedCase, quotes, locale)) setReceipt(result);
      else {testNextWitness.current=null;setNotice("refreshReceipt");}
    } catch (err) {
      if (!signal.aborted){testNextWitness.current=null;setErrorMsg(formatApiError(err, locale));}
    } finally {
      if (reviewRef.current === controller) {
        reviewRef.current = null;
        setReviewing(false);
      }
    }
  }

  const independentEntries = selectedCase
    ? Object.entries(selectedCase.confirmed_facts ?? {}).filter(
        ([k, v]) => typeof v === "string" && v.trim() && (k === "founder_skill" || k === "buyer_observation"),
      )
    : [];

  const testScope = authTestRecords&&<p role="note" data-testid="test-venture-record-scope" className="rounded-xl bg-primarySoft/40 p-3 text-sm">{({en:"Use invented names and notes starting with Test. A test quote needs a valid-through date. If that plan name already exists, open it instead.",te:"Test తో మొదలయ్యే ఊహించిన పేర్లు, నోట్స్ రాయండి. ధర ఏ తేదీ వరకు వర్తిస్తుందో తప్పకుండా చెప్పండి. అదే పేరు ఉన్న ప్లాన్‌ను తెరవండి.",hi:"बनाए हुए नाम और नोट Test से शुरू करें। भाव किस तारीख़ तक है, ज़रूर लिखें। वही प्लान पहले से है तो उसे खोलें।"} as const)[locale]}</p>;
  const QuoteSection = compactCase ? "details" : "div";
  const createForm = (
      <form
        onSubmit={(e) => void handleCreateCase(e,createRenderEpoch)}
        data-testid="venture-case-create-form"
        className="space-y-3 rounded-xl border border-borderSubtle bg-canvas p-3.5"
      >
        <h4 className="text-sm font-extrabold text-ink">{c(COPY.newCaseTitle)}</h4>

        <fieldset className="space-y-2">
          <legend className="text-sm font-bold text-ink">{c(COPY.entryModeLabel)}</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(["challenge_idea", "discover_skill", "existing_operator"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                data-testid={`venture-mode-${mode}`}
                aria-pressed={entryMode === mode}
                onClick={() => setEntryMode(mode)}
                className={`min-h-[48px] rounded-xl border px-3 py-2 text-sm font-bold ${
                  entryMode === mode
                    ? "border-primary bg-primary text-primaryInk"
                    : "border-borderStrong bg-surfaceRaised text-ink"
                }`}
              >
                {c(ENTRY_MODE_LABELS[mode])}
              </button>
            ))}
          </div>
        </fieldset>

        <label className="block space-y-1 text-sm font-bold text-ink">
          <span>{c(COPY.labelField)}</span>
          <input
            type="text"
            required
            maxLength={80}
            data-testid="venture-case-label-input"
            value={caseLabel}
            onChange={(e) => setCaseLabel(e.target.value)}
            placeholder={c(COPY.labelPlaceholder)}
            className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink"
          />
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-sm font-bold text-ink">
            <span>{c(COPY.workPlaceField)}</span>
            <input
              type="text"
              maxLength={120}
              data-testid="venture-case-work-place-input"
              value={workPlace}
              onChange={(e) => setWorkPlace(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink"
            />
          </label>
          <label className="block space-y-1 text-sm font-bold text-ink">
            <span>{c(COPY.sellPlaceField)}</span>
            <input
              type="text"
              maxLength={120}
              data-testid="venture-case-sell-place-input"
              value={sellPlace}
              onChange={(e) => setSellPlace(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink"
            />
          </label>
        </div>

        <label className="block space-y-1 text-sm font-bold text-ink">
          <span>{c(COPY.channelField)}</span>
          <input
            type="text"
            maxLength={80}
            data-testid="venture-case-channel-input"
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink"
          />
        </label>

        <label className="block space-y-1 text-sm font-bold text-ink">
          <span>{c(COPY.authoredField)}</span>
          <textarea
            rows={2}
            maxLength={2000}
            data-testid="venture-case-authored-input"
            value={authoredText}
            onChange={(e) => setAuthoredText(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink"
          />
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-sm font-bold text-ink">
            <span>{c(COPY.skillField)}</span>
            <input
              type="text"
              maxLength={200}
              data-testid="venture-case-skill-input"
              value={skillNote}
              onChange={(e) => setSkillNote(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink"
            />
          </label>
          <label className="block space-y-1 text-sm font-bold text-ink">
            <span>{c(COPY.buyerNoteField)}</span>
            <input
              type="text"
              maxLength={200}
              data-testid="venture-case-buyer-input"
              value={buyerNote}
              onChange={(e) => setBuyerNote(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={busy || !authorText(caseLabel)}
          data-testid="venture-case-create-btn"
          className="min-h-[48px] w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primaryInk disabled:opacity-60"
        >
          {c(COPY.createBtn)}
        </button>
      </form>
  );
  const caseList = (
      <div className="space-y-2">
        <h4 className="text-sm font-extrabold text-ink">{c(COPY.existingCases)}</h4>
        {(busy || !initialListRead.current && !errorMsg) && cases.length === 0 ? (
          <p className="text-sm text-inkMuted">{c(COPY.loading)}</p>
        ) : cases.length === 0 ? (
          <p className="text-sm text-inkMuted">{initialListRead.current ? c(COPY.noCases) : ({en:"Your saved plans could not be confirmed. Try Refresh.",te:"మీరు సేవ్ చేసిన ప్లాన్లు ఉన్నాయో నిర్ధారించలేదు. మళ్లీ ప్రయత్నించండి.",hi:"आपके सेव किए प्लान की पुष्टि नहीं हो सकी। फिर से जाँचें।"})[locale]}</p>
        ) : (
          <div className="space-y-2">
            {cases.map((item) => {
              const isSelected = item.venture_id === selectedId;
              return (
                <button
                  key={item.venture_id}
                  type="button"
                  data-testid={`venture-case-item-${item.venture_id}`}
                  aria-pressed={isSelected}
                  disabled={busy}
                  onClick={() => {
                    if (!isSelected) {
                      invalidateReview();
                      setErrorMsg(null);
                      selectCase(item.venture_id);
                      setHandoffMissing(false);
                    }
                  }}
                  className={`flex min-h-[48px] w-full flex-col items-start gap-1 rounded-xl border p-3 text-left text-sm ${
                    isSelected
                      ? "border-primary bg-primarySoft/40 text-ink"
                      : "border-borderSubtle bg-canvas text-ink"
                  }`}
                >
                  <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold">{item.label}</span>
                    <span className="rounded-full bg-surfaceRaised px-2.5 py-0.5 text-xs font-bold tabular-nums text-inkMuted">
                      {c(STATUS_LABEL[item.status])} · {c(COPY.revLabel)} {item.case_revision}
                    </span>
                  </div>
                  <p className="text-xs text-inkMuted">
                    {c(ENTRY_MODE_LABELS[item.entry_mode])}
                    {item.work_place ? ` · ${c(COPY.workTag)}: ${item.work_place}` : ""}
                    {item.sell_place ? ` · ${c(COPY.sellTag)}: ${item.sell_place}` : ""}
                  </p>
                  {ownerPlannerEnabled&&savedCases.rows.has(item.venture_id)&&<p className="text-xs text-inkMuted" data-testid={"owner-planner-summary-"+item.venture_id}>
                    {({en:"Saved co-founder plan",te:"సేవ్ చేసిన సహాయకుడి ప్లాన్",hi:"सेव सहायक प्लान"})[locale]} · {savedCases.rows.get(item.venture_id)?.saved_plan_revision} · {savedCases.rows.get(item.venture_id)?.chosen_model_title}
                    {savedCases.rows.get(item.venture_id)?.plan_stale?" · "+({en:"Needs review",te:"మళ్లీ చూడాలి",hi:"दोबारा जाँचें"})[locale]:""}
                  </p>}
                </button>
              );
            })}
          </div>
        )}
      </div>
  );

  return (
    <section
      data-testid="venture-cases-panel"
      className={explicitSelection ? "min-w-0 space-y-4 [overflow-wrap:anywhere]" : "space-y-4 rounded-2xl border border-borderStrong bg-surfaceRaised p-4"}
    >
      {!explicitSelection && testScope}

      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-extrabold text-ink">{c(explicitSelection && selectedCase ? COPY.handoff : COPY.heading)}</h3>
          <p className="text-sm text-inkMuted">{c(explicitSelection && selectedCase ? COPY.handoffNote : COPY.sub)}</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void loadCases()}
            disabled={busy}
            className="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-sm font-bold text-ink"
          >
            {c(COPY.refresh)}
          </button>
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
      </div>

      {errorMsg && (
        <p
          role="alert"
          data-testid="venture-cases-error"
          className="rounded-xl border border-danger bg-surfaceSubtle p-3 text-sm font-semibold text-danger"
        >
          {errorMsg}
        </p>
      )}

      {!explicitSelection&&!workspaceMode&&createForm}
      {!explicitSelection&&!workspaceMode&&caseList}

      {/* Selected case details, quotes, revocation & live DecisionReceiptV1 */}
      {handoffMissing&&<p role="status" data-testid="handoff-case-unavailable">{({en:"The previously selected plan could not be confirmed in this account's current list. Choose a plan yourself; no other plan was selected as a substitute.",te:"ఇంతకు ముందు ఎంచుకున్న ప్లాన్ ఇప్పుడు ఈ ఖాతా జాబితాలో ఉందో నిర్ధారించలేకపోయాం. మీరే ఒక ప్లాన్ ఎంచుకోండి. బదులుగా వేరే ప్లాన్ ఎంచుకోలేదు.",hi:"पहले चुना हुआ प्लान इस खाते की मौजूदा सूची में है या नहीं, इसकी पुष्टि नहीं हुई। खुद प्लान चुनें; उसकी जगह दूसरा प्लान नहीं चुना गया।"})[locale]}</p>}
      {selectedCase && (
        <div
          data-testid="venture-case-selected"
          className={explicitSelection ? "min-w-0 space-y-4 border-y border-borderSubtle py-4" : "space-y-4 rounded-xl border border-primary/40 bg-canvas p-3.5"}
        >
          <div className="space-y-1">
            <h4 ref={selectedHeading} tabIndex={explicitSelection?-1:undefined} className="text-xl font-extrabold text-ink">{selectedCase.label}</h4>
            {selectedCase.authored_text && (
              <p className="text-base text-ink" data-testid="venture-case-authored-text">
                {selectedCase.authored_text}
              </p>
            )}
            <p className="text-xs font-semibold text-inkMuted">
              {c(STATUS_LABEL[selectedCase.status])} · {c(COPY.revLabel)} {selectedCase.case_revision}
              {selectedCase.work_place ? ` · ${c(COPY.workTag)}: ${selectedCase.work_place}` : ""}
              {selectedCase.sell_place ? ` · ${c(COPY.sellTag)}: ${selectedCase.sell_place}` : ""}
            </p>
          </div>

          {ownerPlannerEnabled&&ownerPlannerPort&&onResumePlanner&&!busy&&!errorMsg&&selectedCase.status!=="revoked"&&
            <OwnerPlannerSavedCaseController key={ownerId+":"+selectedCase.venture_id+":"+selectedCase.case_revision+":"+locale}
              locale={locale} port={ownerPlannerPort} row={savedCase} state={savedCases.status==="ready"&&!savedCase?"missing":savedCases.status}
              current={()=>mountedRef.current&&!hideAmounts&&selectedQuoteCase.current===selectedCase&&quoteLeaseRef.current.caseId===selectedCase.venture_id}
              reload={()=>{void loadCases();savedCases.reload()}}
              onResume={view=>{if(mountedRef.current&&!hideAmounts&&selectedQuoteCase.current===selectedCase&&quoteLeaseRef.current.caseId===selectedCase.venture_id&&ownerPlannerPort.isCurrent())onResumePlanner(view)}}
              canOrders={!!onOpenOperating}
              onOpenRoute={key=>{if(!mountedRef.current||hideAmounts||selectedQuoteCase.current!==selectedCase||quoteLeaseRef.current.caseId!==selectedCase.venture_id||!ownerPlannerPort.isCurrent())return;
                if(key==="orders"&&onOpenOperating)onOpenOperating({id:selectedCase.venture_id,label:selectedCase.label,revision:selectedCase.case_revision,businessCategory:selectedCase.business_category,workAreaLabel:selectedCase.work_place??null},"orders");
                else if(key==="quotes"){publishQuoteLease(selectedCase.venture_id,true);quoteSectionRef.current?.scrollIntoView?.({block:"start"});}
                else if(key==="scenario_estimate"){editReview();setShowScenario(true);}
              }}/>}
          {reviewedPlanAvailable&&ownerId&&token===COOKIE_SESSION_SENTINEL&&!hideAmounts&&selectedCase.status!=="revoked"&&<ReviewedPlanSnapshot key={selectedCase.venture_id+":"+selectedCase.case_revision+":"+ownerId+":"+locale} ownerId={ownerId} token={token} locale={locale} venture={selectedCase}/>}
          {/* A carried Test draft is not a canonical saved planner snapshot.
              Offer one local paper check only for the exact newly selected owner case. */}
          {authTestRecords&&!reviewedPlanAvailable&&!busy&&!hideAmounts&&!errorMsg&&!testNextRetired.current&&
            testNextWitness.current===selectedCase&&
            ownerId&&token===COOKIE_SESSION_SENTINEL&&testNextOrigin.ownerId===ownerId&&testNextOrigin.token===token&&
            testNextOrigin.id===selectedId&&selectedCase.venture_id===testNextOrigin.id&&
            <TestPlanNextCheck locale={locale} row={selectedCase} currentVisit={() => mountedRef.current && !testNextRetired.current && testNextWitness.current===selectedCase}/>}

          {ownerId&&token===COOKIE_SESSION_SENTINEL&&!hideAmounts&&selectedCase.status==="active"&&!busy&&!errorMsg&&onOpenOperating&&
            <VentureOperatingContinuation key={ownerId+":"+selectedCase.venture_id+":"+selectedCase.case_revision+":"+locale}
              locale={locale} token={token} ownerId={ownerId} venture={selectedCase}
              allowLink={!authTestRecords&&import.meta.env.VITE_RENDER_READ_ONLY_STAGING!=="true"} currentVisit={()=>mountedRef.current&&selectedQuoteCase.current===selectedCase&&quoteLeaseRef.current.caseId===selectedCase.venture_id&&!hideAmounts}
              onOpenOperating={(task,order)=>{if(mountedRef.current&&selectedQuoteCase.current===selectedCase&&quoteLeaseRef.current.caseId===selectedCase.venture_id&&!hideAmounts)
                onOpenOperating({id:selectedCase.venture_id,label:selectedCase.label,revision:selectedCase.case_revision,businessCategory:selectedCase.business_category,workAreaLabel:selectedCase.work_place??null},task,order)}}
              onUpdated={updated=>{
                if(!mountedRef.current||selectedQuoteCase.current!==selectedCase||quoteLeaseRef.current.caseId!==selectedCase.venture_id||hideAmounts)return;
                invalidateReview("staleReceiptNotice");setQuotesReady(false);setRefresh(v=>v+1);
                setCases(rows=>rows.map(row=>row.venture_id===updated.venture_id?updated:row));
              }}/>}

          {independentEntries.length > 0 && (
            <div
              data-testid="venture-preserved-facts"
              className="rounded-xl border border-borderSubtle bg-surfaceRaised p-3 text-sm"
            >
              <p className="font-bold text-ink">{c(COPY.preservedTitle)}</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-inkMuted">
                {independentEntries.map(([k, v]) => (
                  <li key={k}>{String(v)}</li>
                ))}
              </ul>
            </div>
          )}

          {explicitSelection && testScope}
          {/* A transferred plan can be read before opening the optional quote form. */}
          <QuoteSection key={selectedId} ref={(node:HTMLElement|null)=>{quoteSectionRef.current=node}} open={compactCase?quoteLease.open:undefined} onToggle={compactCase?event=>{const node=event.currentTarget;if(node===quoteSectionRef.current&&node instanceof HTMLDetailsElement&&quoteLeaseRef.current.caseId===selectedId)publishQuoteLease(selectedId,node.open)}:undefined} className="space-y-2.5 border-t border-borderSubtle pt-3">
            {compactCase ? (
              <summary className="min-h-[48px] cursor-pointer py-3 font-bold text-primary" onClick={e=>{e.preventDefault();if(quoteLeaseRef.current===quoteLease&&quoteLease.caseId===selectedId)publishQuoteLease(selectedId,!quoteLease.open)}}>
                {c(COPY.quotesTitle)} {quotesReady && quotes.length > 0 && `(${quotes.length})`}
              </summary>
            ) : <h5 className="text-sm font-extrabold text-ink">{c(COPY.quotesTitle)}</h5>}
            {quoteLease.open&&quoteLease.caseId===selectedId&&<>
            <form onSubmit={(e) => void handleAddQuote(e,quoteLease)} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-bold text-ink">
                <span>{c(COPY.quoteLabel)}</span>
                <input
                  type="text"
                  required
                  maxLength={160}
                  aria-label={c(COPY.quoteLabel)}
                  data-testid="venture-quote-label-input"
                  value={quoteLabel}
                  onChange={(e) => setQuoteLabel(e.target.value)}
                  placeholder={c(COPY.quoteLabel)}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink"
                />
              </label>
              <label className="block space-y-1 text-xs font-bold text-ink">
                <span>{c(COPY.quoteAmount)}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  aria-label={c(COPY.quoteAmount)}
                  data-testid="venture-quote-amount-input"
                  value={quoteAmountRupees}
                  onChange={(e) => setQuoteAmountRupees(e.target.value)}
                  placeholder={c(COPY.quoteAmount)}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base tabular-nums text-ink"
                />
              </label>
              <label className="block space-y-1 text-xs font-bold text-ink">
                <span>{c(COPY.quoteDistrict)}</span>
                <input
                  type="text"
                  maxLength={80}
                  aria-label={c(COPY.quoteDistrict)}
                  data-testid="venture-quote-district-input"
                  value={quoteDistrict}
                  onChange={(e) => setQuoteDistrict(e.target.value)}
                  placeholder={c(COPY.quoteDistrict)}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink"
                />
              </label>
              <label className="block space-y-1 text-xs font-bold text-ink">
                <span>{quoteExpiryLabel}</span>
                <input
                  type="date"
                  data-testid="venture-quote-expiry-input"
                  aria-label={quoteExpiryLabel}
                  value={quoteExpiresOn}
                  onChange={(e) => setQuoteExpiresOn(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink"
                />
              </label>
              <button
                type="submit"
                disabled={busy || !quotesReady || !authorText(quoteLabel) || !quoteAmountRupees.trim()}
                data-testid="venture-quote-add-btn"
                className="min-h-[48px] rounded-xl border border-primary bg-primarySoft px-4 py-2 text-sm font-bold text-primary sm:col-span-2 disabled:opacity-60"
              >
                {c(COPY.addQuoteBtn)}
              </button>
            </form>

            {quotes.length === 0 ? (
              <p className="text-sm text-inkMuted">{c(COPY.noQuotes)}</p>
            ) : (
              <ul className="space-y-2">
                {quotes.map((q) => (
                  <li
                    key={q.id}
                    data-testid={`venture-quote-row-${q.quote_code}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-surfaceRaised p-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-ink">{q.label}</p>
                      <p className="text-xs text-inkMuted">
                        <span className="font-bold tabular-nums" data-amount="true">
                          {formatPaiseDisplay(q.amount_paise, hideAmounts)}
                        </span>{" "}
                        · {c(QUOTE_STATUS_LABEL[q.effective_status])}
                        {q.scope_district ? ` · ${q.scope_district}` : ""}
                      </p>
                    </div>
                    {q.effective_status === "active" && (
                      <button
                        type="button"
                        disabled={busy}
                        data-testid={`venture-quote-withdraw-${q.quote_code}`}
                        onClick={() => void handleWithdrawQuote(q.id,quoteLease)}
                        className="min-h-[48px] rounded-xl border border-danger bg-surfaceSubtle px-3 py-2 text-xs font-bold text-danger"
                      >
                        {c(COPY.withdrawQuoteBtn)}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            </>}
          </QuoteSection>

          {/* Optional dated cash scenario */}
          <div className="space-y-2 border-t border-borderSubtle pt-3">
            <button
              type="button"
              aria-expanded={showScenario}
              onClick={() => { editReview(); setShowScenario((v) => !v); }}
              className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-left text-sm font-bold text-ink"
            >
              {c(COPY.scenarioToggle)}
            </button>
            {showScenario && (
              <div className="space-y-3 rounded-xl border border-borderSubtle bg-surfaceRaised px-[12px] py-3 sm:p-3">
                <p data-testid="venture-finance-clarity-note" className="text-xs font-semibold text-inkMuted">
                  {c(COPY.financeClarityNote)}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="block space-y-1 text-xs font-bold text-ink">
                    <span>{c(COPY.cashOpening)}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={c(COPY.cashOpening)}
                      data-testid="venture-scenario-opening-cash"
                      value={draft.opening}
                      onChange={(e) => editDraft("opening", e.target.value)}
                      placeholder={c(COPY.cashOpening)}
                      className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-canvas px-3 py-2 text-base tabular-nums text-ink"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-bold text-ink">
                    <span>{c(COPY.cashOutflowDay)}</span>
                    <input
                      type="number"
                      min={0}
                      max={366}
                      aria-label={c(COPY.cashOutflowDay)}
                      data-testid="venture-scenario-outflow-day"
                      value={draft.outflowDay}
                      onChange={(e) => editDraft("outflowDay", e.target.value)}
                      placeholder={c(COPY.cashOutflowDay)}
                      className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-canvas px-3 py-2 text-base tabular-nums text-ink"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-bold text-ink">
                    <span>{c(COPY.cashOutflowAmt)}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={c(COPY.cashOutflowAmt)}
                      data-testid="venture-scenario-outflow-amount"
                      value={draft.outflow}
                      onChange={(e) => editDraft("outflow", e.target.value)}
                      placeholder={c(COPY.cashOutflowAmt)}
                      className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-canvas px-3 py-2 text-base tabular-nums text-ink"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs font-bold text-ink">
                    <span>{c(COPY.emiDay)}</span>
                    <input
                      type="number"
                      min={0}
                      max={366}
                      aria-label={c(COPY.emiDay)}
                      data-testid="venture-scenario-emi-day"
                      value={draft.emiDay}
                      onChange={(e) => editDraft("emiDay", e.target.value)}
                      placeholder={c(COPY.emiDay)}
                      className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-canvas px-3 py-2 text-base tabular-nums text-ink"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-bold text-ink">
                    <span>{c(COPY.emiAmt)}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={c(COPY.emiAmt)}
                      data-testid="venture-scenario-emi-amount"
                      value={draft.emi}
                      onChange={(e) => editDraft("emi", e.target.value)}
                      placeholder={c(COPY.emiAmt)}
                      className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-canvas px-3 py-2 text-base tabular-nums text-ink"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs font-bold text-ink">
                    <span>{c(COPY.moqRequiredQty)}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={c(COPY.moqRequiredQty)}
                      data-testid="venture-scenario-moq-qty"
                      value={draft.quantity}
                      onChange={(e) => editDraft("quantity", e.target.value)}
                      placeholder={c(COPY.moqRequiredQty)}
                      className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-canvas px-3 py-2 text-base tabular-nums text-ink"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-bold text-ink">
                    <span>{c(COPY.moqCoverage)}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={c(COPY.moqCoverage)}
                      data-testid="venture-scenario-moq-coverage"
                      value={draft.coverage}
                      onChange={(e) => editDraft("coverage", e.target.value)}
                      placeholder={c(COPY.moqCoverage)}
                      className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-canvas px-3 py-2 text-base tabular-nums text-ink"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-bold text-ink">
                    <span>{c(COPY.moqPacks)}</span>
                    <input
                      type="number"
                      min={1}
                      aria-label={c(COPY.moqPacks)}
                      data-testid="venture-scenario-moq-packs"
                      value={draft.minimum}
                      onChange={(e) => editDraft("minimum", e.target.value)}
                      placeholder={c(COPY.moqPacks)}
                      className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-canvas px-3 py-2 text-base tabular-nums text-ink"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-bold text-ink">
                    <span>{c(COPY.moqPricePerPack)}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={c(COPY.moqPricePerPack)}
                      data-testid="venture-scenario-moq-price"
                      value={draft.price}
                      onChange={(e) => editDraft("price", e.target.value)}
                      placeholder={c(COPY.moqPricePerPack)}
                      className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-canvas px-3 py-2 text-base tabular-nums text-ink"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={includeRules}
              data-testid="venture-policy-checks"
              className="flex min-h-[48px] w-full items-center gap-2 rounded-xl border border-borderStrong p-3 text-left text-sm font-semibold text-ink aria-pressed:bg-primarySoft"
              onClick={() => { editReview(); setIncludeRules((v) => !v); }}
            >
              <span aria-hidden="true" className="shrink-0 text-lg">{includeRules ? "☑" : "☐"}</span>
              {c(COPY.checkRules)}
            </button>
            <button
              type="button"
              disabled={busy || reviewing || !quotesReady || selectedCase.status !== "active"}
              aria-busy={reviewing}
              data-testid="venture-build-receipt-btn"
              onClick={() => void handleBuildReceipt()}
              className="min-h-[48px] flex-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primaryInk disabled:opacity-60"
            >
              {c(reviewing ? COPY.loading : COPY.buildReceiptBtn)}
            </button>
            <button
              type="button"
              disabled={busy}
              data-testid="venture-revoke-scope-btn"
              onClick={() => void handleRevokeScope()}
              className="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2.5 text-sm font-bold text-ink disabled:opacity-60"
            >
              {c(COPY.revokeScopeBtn)}
            </button>
          </div>

          {/* DecisionReceiptV1 */}
          {notice && (
            <p
              role="status"
              data-testid="venture-receipt-stale"
              className="rounded-xl border border-accent bg-practiceBg p-2.5 font-bold text-practiceInk"
            >
              {c(COPY[notice])}
            </p>
          )}

          {receipt && receipt.receipt.language_code === locale && (
            <div
              data-testid="venture-decision-receipt"
              data-verdict={receipt.receipt.verdict}
              className="space-y-3 rounded-xl border border-primary bg-surfaceRaised p-4 text-sm [overflow-wrap:anywhere]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="text-base font-extrabold text-ink">{c(COPY.receiptTitle)}</h5>
                <span
                  data-testid="venture-receipt-verdict"
                  className="rounded-full bg-primarySoft px-3 py-1 text-xs font-extrabold text-primary"
                >
                  {c(VERDICT_LABEL[receipt.receipt.verdict]??VERDICT_LABEL.hold)}
                </span>
              </div>

              <p className="text-xs text-inkMuted">
                {c(COPY.reviewedOn)} <time dateTime={receipt.dependency_pin.as_of}>{receipt.dependency_pin.as_of}</time>
                {" · "}{c(COPY.revLabel)} {receipt.dependency_pin.case_revision}
              </p>
              <p className="font-semibold text-ink">{receiptActionText(locale,receipt.receipt,(receipt.dependency_pin.withdrawn_or_expired_quote_ids?.length??0)>0&&receipt.receipt.calculations?.some(row=>row.display_value==="unknown (dependent quote invalidated)")===true).summary}</p>
              <p className="rounded-lg bg-canvas p-2 text-xs font-semibold text-inkMuted">
                {c(COPY.notTransaction)}
              </p>

              {(receipt.receipt.confirmed_facts?.length ?? 0) > 0 && (
                <div>
                  <p className="font-bold text-ink">{c(COPY.confirmedTitle)}</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink">
                    {receipt.receipt.confirmed_facts!.map((fact, idx) => (
                      <li key={idx}>
                        <span className="font-semibold">{receiptFactLabel(locale,fact.key,fact.label)}:</span> {fact.value}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(receipt.receipt.missing_facts?.length ?? 0) > 0 && (
                <div data-testid="venture-receipt-missing">
                  <p className="font-bold text-ink">{c(COPY.missingTitle)}</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-inkMuted">
                    {receipt.receipt.missing_facts!.map((mf, idx) => (
                      <li key={idx}>
                        <p className="font-semibold text-ink">{receiptMissingQuestion(locale,mf)}</p>
                        {mf.why_it_matters && <p>{mf.why_it_matters}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {!!receipt.receipt.assumptions_labeled_as_examples?.length && (
                <div>
                  <p className="font-bold text-ink">{c(COPY.examples)}</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-inkMuted">
                    {receipt.receipt.assumptions_labeled_as_examples.map((example, idx) => (
                      <li key={idx}>{example}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(receipt.receipt.calculations?.length ?? 0) > 0 && (
                <div data-testid="venture-receipt-calculations">
                  <p className="font-bold text-ink">{c(COPY.calcTitle)}</p>
                  <ul className="mt-1 space-y-1">
                    {receipt.receipt.calculations!.map((line, idx) => (
                      <li key={idx} className="flex flex-wrap justify-between gap-2 tabular-nums">
                        <span className="text-inkMuted">{receiptCalculationLabel(locale,line.label)}</span>
                        <span className="font-bold text-ink" data-amount="true">
                          {hideAmounts
                            ? "₹ ••••"
                            : line.amount_paise != null
                              ? formatPaiseDisplay(line.amount_paise, false)
                              : receiptDisplayValue(locale,line.display_value)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(receipt.receipt.risks_and_constraints?.length ?? 0) > 0 && (
                <div>
                  <p className="font-bold text-ink">{c(COPY.risksTitle)}</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-inkMuted">
                    {receipt.receipt.risks_and_constraints!.map((risk, idx) => (
                      <li key={idx}>{receiptRiskText(locale,risk)}</li>
                    ))}
                  </ul>
                </div>
              )}

              <VentureEvidence result={receipt} requested={includeRules} />

              <div className="border-t border-borderSubtle pt-2">
                <p className="text-xs font-bold text-inkMuted">{c(COPY.nextStepTitle)}</p>
                <p className="font-bold text-primary">{receiptActionText(locale,receipt.receipt,(receipt.dependency_pin.withdrawn_or_expired_quote_ids?.length??0)>0&&receipt.receipt.calculations?.some(row=>row.display_value==="unknown (dependent quote invalidated)")===true).next}</p>
              </div>
            </div>
          )}
        </div>
      )}
      {explicitSelection && !selectedCase && testScope}
      {(explicitSelection||workspaceMode)&&caseList}
      {(explicitSelection||workspaceMode)&&<div className="space-y-2">
        <button type="button" data-testid="venture-create-toggle" disabled={busy||workspaceMode&&!initialListRead.current} aria-expanded={showNewPlan} onClick={toggleNewPlan}
          className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-sm font-bold text-ink">
          {showNewPlan?({en:"Hide new-plan form",te:"కొత్త ప్లాన్ ఫారం మూయండి",hi:"नया प्लान फ़ॉर्म बंद करें"})[locale]:c(COPY.newCaseTitle)}
        </button>
        {showNewPlan&&createForm}
      </div>}
    </section>
  );
}
