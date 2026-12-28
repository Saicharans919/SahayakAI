import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  apiClient,
  type DecisionReceiptBuildResponse,
  type VentureCaseResponse,
  type VentureQuoteResponse,
  type ScenarioEstimateRequest,
} from "../../api/client";
import { formatApiError } from "../../api/requestPolicy";
import { pickLocalized } from "../../i18n/localize";
import { formatInr } from "../../i18n/humanize";

type SupportedLocale = "te" | "hi" | "en";
type ReceiptVerdict = DecisionReceiptBuildResponse["receipt"]["verdict"];
type VentureEntryMode = VentureCaseResponse["entry_mode"];

interface OwnerVentureCasesPanelProps {
  locale: SupportedLocale;
  token: string;
  hideAmounts: boolean;
  onClose?: () => void;
}

/**
 * Exact decimal rupees string -> integer paise converter.
 * Uses pure string/integer arithmetic (zero floating-point multiplication).
 */
export function parseRupeesToPaise(raw: string): number | null {
  const cleaned = raw.trim().replaceAll(",", "");
  if (!/^\d+(?:\.\d{1,2})?$/u.test(cleaned)) return null;
  const [rupeesPart, paisePart = ""] = cleaned.split(".");
  const rupees = Number(rupeesPart);
  const paise = Number(paisePart.padEnd(2, "0"));
  if (!Number.isSafeInteger(rupees) || !Number.isSafeInteger(paise)) return null;
  const total = rupees * 100 + paise;
  if (!Number.isSafeInteger(total) || total < 0) return null;
  return total;
}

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
  heading: {
    en: "Venture cases & decision receipts",
    te: "వ్యాపార కేసులు, నిర్ణయ రసీదులు",
    hi: "कारोबार केस और निर्णय रसीदें",
  },
  sub: {
    en: "Keep separate work and selling places, private written quotes, and verified-source checks. Nothing here records a payment or order.",
    te: "పని చేసే, అమ్మే ప్రాంతాలు, ప్రైవేట్ రాతపూర్వక కోట్‌లు, ఆధారాల పరిశీలనలను విడిగా ఉంచండి. ఇక్కడ ఏ చెల్లింపు లేదా ఆర్డర్ నమోదు కాదు.",
    hi: "काम और बिक्री की जगह, निजी लिखित कोट और स्रोत की जाँच अलग रखें। यहाँ कोई भुगतान या ऑर्डर दर्ज नहीं होता।",
  },
  newCaseTitle: {
    en: "Start a new venture case",
    te: "కొత్త వ్యాపార కేసు ప్రారంభించండి",
    hi: "नया कारोबार केस शुरू करें",
  },
  entryModeLabel: { en: "Starting point", te: "ప్రారంభ విధానం", hi: "शुरुआत का तरीका" },
  modeChallenge: { en: "Challenge my idea", te: "నా ఆలోచనను పరిశీలించండి", hi: "मेरा विचार परखें" },
  modeDiscover: { en: "Discover using a skill", te: "నైపుణ్యంతో అవకాశాలు వెతకండి", hi: "हुनर से विकल्प खोजें" },
  modeExisting: { en: "Already operating", te: "ఇప్పటికే నడుపుతున్న వ్యాపారం", hi: "पहले से चल रहा कारोबार" },
  labelField: { en: "Case name", te: "కేసు పేరు", hi: "केस का नाम" },
  labelPlaceholder: { en: "e.g., Bag repair stall", te: "ఉదా., బ్యాగ్ మరమ్మత్తు పని", hi: "उदा., बैग मरम्मत काम" },
  workPlaceField: { en: "Work / prep place (district or area)", te: "పని చేసే ప్రాంతం (జిల్లా / ఏరియా)", hi: "काम की जगह (जिला / क्षेत्र)" },
  sellPlaceField: { en: "Selling / buyer place (keep separate)", te: "అమ్మే ప్రాంతం (విడిగా రాయండి)", hi: "बिक्री की जगह (अलग लिखें)" },
  channelField: { en: "Selling channel (optional)", te: "అమ్మే విధానం (ఐచ్ఛికం)", hi: "बिक्री का माध्यम (वैकल्पिक)" },
  authoredField: {
    en: "Your exact words (Telugu, Hindi, English, or mixed Roman)",
    te: "మీ సొంత మాటలు (తెలుగు, హిందీ, ఇంగ్లీష్ లేదా మిశ్రమ రోమన్)",
    hi: "आपके अपने शब्द (तेलुगु, हिंदी, अंग्रेज़ी या मिश्रित रोमन)",
  },
  skillField: { en: "Your skill or tools (kept on scope change)", te: "మీ నైపుణ్యం / పరికరాలు (పరిధి మారినా భద్రంగా ఉంటాయి)", hi: "आपका हुनर / औज़ार (दायरा बदलने पर सुरक्षित)" },
  buyerNoteField: { en: "Observed buyer note (optional)", te: "గమనించిన కొనుగోలుదారుల గమనిక (ఐచ్ఛికం)", hi: "देखी गई ग्राहक टिप्पणी (वैकल्पिक)" },
  createBtn: { en: "Create venture case", te: "కేసు సృష్టించండి", hi: "केस बनाएं" },
  existingCases: { en: "Your saved venture cases", te: "మీ భద్రపరిచిన కేసులు", hi: "आपके सहेजे गए केस" },
  noCases: { en: "No venture cases yet. Create one above to test a decision receipt.", te: "ఇంకా కేసులు లేవు. పైన కొత్త కేసు సృష్టించండి.", hi: "अभी कोई केस नहीं है। ऊपर नया केस बनाएं।" },
  revLabel: { en: "Revision", te: "వెర్షన్", hi: "संस्करण" },
  workTag: { en: "Work", te: "పని", hi: "काम" },
  sellTag: { en: "Sell", te: "అమ్మకం", hi: "बिक्री" },
  quotesTitle: { en: "Private written quotes", te: "ప్రైవేట్ రాతపూర్వక కోట్‌లు", hi: "निजी लिखित कोट" },
  quoteLabel: { en: "Quote item or supplier note", te: "కోట్ వివరాలు", hi: "कोट विवरण" },
  quoteAmount: { en: "Amount (₹)", te: "మొత్తం (₹)", hi: "रकम (₹)" },
  quoteDistrict: { en: "Quote district (optional)", te: "కోట్ జిల్లా (ఐచ్ఛికం)", hi: "कोट जिला (वैकल्पिक)" },
  quoteExpiry: { en: "Valid until (optional)", te: "గడువు తేదీ (ఐచ్ఛికం)", hi: "मान्य तिथि (वैकल्पिक)" },
  addQuoteBtn: { en: "Save private quote", te: "కోట్ భద్రపరచండి", hi: "कोट सहेजें" },
  withdrawQuoteBtn: { en: "Withdraw quote", te: "కోట్ ఉపసంహరించండి", hi: "कोट वापस लें" },
  noQuotes: { en: "No written quotes added to this case.", te: "ఈ కేసులో కోట్‌లు లేవు.", hi: "इस केस में कोई कोट नहीं है।" },
  revokeScopeBtn: { en: "Revoke selling scope (keep skills & notes)", te: "అమ్మకపు పరిధిని రద్దు చేయండి (నైపుణ్యాలు భద్రం)", hi: "बिक्री दायरा हटाएं (हुनर व नोट सुरक्षित)" },
  scenarioToggle: {
    en: "Optional scenario math check (minimum order / dated cash / EMI)",
    te: "ఐచ్ఛిక అంచనా లెక్క (కనీస కొనుగోలు పరిమాణం / తేదీల వారీ నగదు / వాయిదా)",
    hi: "वैकल्पिक अनुमान गणना (न्यूनतम खरीद मात्रा / तारीख अनुसार नकदी / किस्त)",
  },
  cashOpening: { en: "Opening business cash (₹)", te: "ప్రారంభ వ్యాపార నగదు (₹)", hi: "शुरुआती कारोबार नकदी (₹)" },
  cashOutflowDay: { en: "Outflow day", te: "ఖర్చు రోజు", hi: "खर्च का दिन" },
  cashOutflowAmt: { en: "Outflow amount (₹)", te: "ఖర్చు మొత్తం (₹)", hi: "खर्च रकम (₹)" },
  emiDay: { en: "Monthly EMI / commitment day (optional)", te: "నెలవారీ వాయిదా / చెల్లింపు రోజు (ఐచ్ఛికం)", hi: "मासिक किस्त / देनदारी का दिन (वैकल्पिक)" },
  emiAmt: { en: "Monthly EMI / commitment amount (₹)", te: "నెలవారీ వాయిదా / చెల్లింపు మొత్తం (₹)", hi: "मासिक किस्त / देनदारी रकम (₹)" },
  moqRequiredQty: { en: "Needed quantity (optional)", te: "కావలసిన పరిమాణం (ఐచ్ఛికం)", hi: "ज़रूरी मात्रा (वैकल्पिक)" },
  moqCoverage: { en: "Quantity per pack", te: "ఒక్క ప్యాక్‌లో పరిమాణం", hi: "एक पैक में मात्रा" },
  moqPacks: { en: "Minimum packs to buy", te: "కనీస ప్యాక్‌ల సంఖ్య", hi: "न्यूनतम पैक संख्या" },
  moqPricePerPack: { en: "Price per pack (₹)", te: "ఒక్క ప్యాక్ ధర (₹)", hi: "एक पैक की कीमत (₹)" },
  financeClarityNote: {
    en: "Scenario calculation only — projections do not change actual cash held, do not assume recovery on cancelled work, and do not approve any loan or payment.",
    te: "ఇది అంచనా లెక్క మాత్రమే — చేతిలో ఉన్న అసలు నగదును మార్చదు, రద్దయిన పనికి తిరిగి వస్తుందని అనుకోదు, ఏ రుణం లేదా చెల్లింపునకు అనుమతి కాదు.",
    hi: "यह केवल अनुमान गणना है — हाथ में मौजूद असली नकदी नहीं बदलती, रद्द काम की वसूली मानकर नहीं चलती, और किसी ऋण या भुगतान की मंज़ूरी नहीं है।",
  },
  buildReceiptBtn: { en: "Build decision receipt", te: "నిర్ణయ రసీదు తయారు చేయండి", hi: "निर्णय रसीद बनाएं" },
  receiptTitle: { en: "Decision Receipt", te: "నిర్ణయ రసీదు", hi: "निर्णय रसीद" },
  notTransaction: {
    en: "Decision review only — nothing was purchased, borrowed, or recorded in the ledger.",
    te: "ఇది నిర్ణయ సమీక్ష మాత్రమే — ఏదీ కొనలేదు, అప్పు తీసుకోలేదు, లెక్కలో నమోదు కాలేదు.",
    hi: "यह केवल निर्णय समीक्षा है — कुछ खरीदा, उधार लिया या खाते में दर्ज नहीं हुआ।",
  },
  confirmedTitle: { en: "Confirmed facts", te: "నిర్ధారించిన వాస్తవాలు", hi: "पुष्टि किए गए तथ्य" },
  missingTitle: { en: "Missing facts to check", te: "తెలుసుకోవాల్సిన వివరాలు", hi: "जाँचने योग्य अधूरे तथ्य" },
  calcTitle: { en: "Exact scenario calculations", te: "ఖచ్చితమైన అంచనా లెక్కలు", hi: "सटीक अनुमान गणना" },
  risksTitle: { en: "Risks & constraints", te: "జాగ్రత్తలు, పరిమితులు", hi: "जोखिम और सीमाएँ" },
  evidenceTitle: { en: "Evidence & policy leads", te: "ఆధారాలు, పథక సూచనలు", hi: "साक्ष्य और योजना संकेत" },
  unverifiedLead: {
    en: "Unverified lead — confirm at the official office or portal before spending.",
    te: "నిర్ధారించని సూచన — ఖర్చు చేసే ముందు అధికారిక కార్యాలయం లేదా పోర్టల్‌లో సరిచూసుకోండి.",
    hi: "असत्यापित संकेत — खर्च करने से पहले आधिकारिक दफ़्तर या पोर्टल पर पुष्टि करें।",
  },
  verifiedSource: { en: "Verified source", te: "నిర్ధారించిన ఆధారం", hi: "सत्यापित स्रोत" },
  nextStepTitle: { en: "Cheapest safe next step", te: "తక్కువ ఖర్చుతో సురక్షితమైన తదుపరి అడుగు", hi: "सबसे सस्ता सुरक्षित अगला कदम" },
  staleReceiptNotice: {
    en: "Inputs or quotes changed. Rebuild the decision receipt to review the updated status.",
    te: "వివరాలు లేదా కోట్‌లు మారాయి. కొత్త స్థితిని చూడడానికి నిర్ణయ రసీదును మళ్లీ తయారు చేయండి.",
    hi: "विवरण या कोट बदल गए हैं। नई स्थिति देखने के लिए निर्णय रसीद दोबारा बनाएं।",
  },
  invalidAmount: {
    en: "Enter a valid rupee amount (up to 2 decimals).",
    te: "సరైన రూపాయి మొత్తాన్ని నమోదు చేయండి (2 దశాంశాల వరకు).",
    hi: "सही रुपये की रकम दर्ज करें (2 दशमलव तक)।",
  },
  preservedTitle: { en: "Preserved independent facts", te: "భద్రంగా ఉన్న స్వతంత్ర వివరాలు", hi: "सुरक्षित स्वतंत्र तथ्य" },
  loading: { en: "Loading...", te: "లోడ్ అవుతోంది...", hi: "लोड हो रहा है..." },
  refresh: { en: "Refresh", te: "మళ్లీ లోడ్ చేయండి", hi: "ताज़ा करें" },
  close: { en: "Close", te: "మూసివేయండి", hi: "बंद करें" },
  hiddenNotice: {
    en: "Amounts and case details are hidden. Show amounts to review venture cases.",
    te: "మొత్తాలు, కేసు వివరాలు దాచబడ్డాయి. చూడటానికి మొత్తాలను చూపించండి.",
    hi: "रकम और केस विवरण छिपे हैं। देखने के लिए रकम दिखाएं।",
  },
} as const;

const VERDICT_LABEL: Record<ReceiptVerdict, { en: string; te: string; hi: string }> = {
  go: { en: "Ready to try small", te: "చిన్నగా ప్రయత్నించవచ్చు", hi: "छोटे स्तर पर शुरू करें" },
  caution: { en: "Proceed with caution", te: "జాగ్రత్తగా ముందుకు సాగండి", hi: "सावधानी से आगे बढ़ें" },
  hold: { en: "Hold before spending", te: "ఖర్చు చేసే ముందు ఆగండి", hi: "खर्च से पहले रुकें" },
  do_not_spend: { en: "Do not spend yet", te: "ఇంకా డబ్బు ఖర్చు చేయవద్దు", hi: "अभी पैसे खर्च न करें" },
  needs_more_facts: { en: "More facts needed", te: "మరిన్ని వివరాలు కావాలి", hi: "और जानकारी चाहिए" },
};

const STATUS_LABEL: Record<VentureCaseResponse["status"], { en: string; te: string; hi: string }> = {
  active: { en: "Active", te: "సక్రియం", hi: "सक्रिय" },
  paused: { en: "Paused", te: "నిలిపివేయబడింది", hi: "रोका गया" },
  revoked: { en: "Scope revoked", te: "పరిధి రద్దు", hi: "दायरा हटाया गया" },
};

const QUOTE_STATUS_LABEL: Record<VentureQuoteResponse["effective_status"], { en: string; te: string; hi: string }> = {
  active: { en: "Active quote", te: "సక్రియ కోట్", hi: "सक्रिय कोट" },
  withdrawn: { en: "Withdrawn", te: "ఉపసంహరించబడింది", hi: "वापस लिया गया" },
  expired: { en: "Expired", te: "గడువు ముగిసింది", hi: "समाप्त" },
};

const ENTRY_MODE_LABELS: Record<VentureEntryMode, { en: string; te: string; hi: string }> = {
  challenge_idea: COPY.modeChallenge,
  discover_skill: COPY.modeDiscover,
  existing_operator: COPY.modeExisting,
};

export default function OwnerVentureCasesPanel({
  locale,
  token,
  hideAmounts,
  onClose,
}: OwnerVentureCasesPanelProps) {
  const c = (entry: { en: string; te: string; hi: string }) => pickLocalized(locale, entry);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const authTestRecords=import.meta.env.VITE_RENDER_AUTH_TEST==="true";
  const quoteRetry=useRef<{basis:string;code:string}|null>(null);
  const [cases, setCases] = useState<VentureCaseResponse[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<VentureQuoteResponse[]>([]);
  const [receipt, setReceipt] = useState<DecisionReceiptBuildResponse | null>(null);
  const [receiptStale, setReceiptStale] = useState(false);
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
  const [openingCashRupees, setOpeningCashRupees] = useState("");
  const [outflowDay, setOutflowDay] = useState("1");
  const [outflowRupees, setOutflowRupees] = useState("");
  const [emiDay, setEmiDay] = useState("1");
  const [emiRupees, setEmiRupees] = useState("");
  const [moqRequiredQty, setMoqRequiredQty] = useState("");
  const [moqCoverage, setMoqCoverage] = useState("");
  const [moqMinPacks, setMoqMinPacks] = useState("1");
  const [moqPricePerPack, setMoqPricePerPack] = useState("");

  const selectedCase = cases.find((item) => item.venture_id === selectedId) ?? null;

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
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (hideAmounts) {
      abortRef.current?.abort();
      setReceipt(null);
    }
  }, [hideAmounts]);

  const loadCases = useCallback(async () => {
    if (hideAmounts || !token) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.listVentureCases(token, makeSignal());
      if (!mountedRef.current) return;
      setCases(res.cases);
      setSelectedId((prev) => {
        if (prev && res.cases.some((x) => x.venture_id === prev)) return prev;
        return res.cases[0]?.venture_id ?? null;
      });
    } catch (err) {
      if (mountedRef.current && !(err instanceof DOMException && err.name === "AbortError")) {
        setErrorMsg(formatApiError(err, locale));
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [hideAmounts, token, locale]);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  const loadQuotes = useCallback(
    async (ventureId: string) => {
      if (hideAmounts || !token) return;
      try {
        const res = await apiClient.listVentureQuotes(ventureId, token);
        if (!mountedRef.current) return;
        setQuotes(res.quotes);
      } catch (err) {
        if (mountedRef.current) {
          setErrorMsg(formatApiError(err, locale));
        }
      }
    },
    [hideAmounts, token, locale],
  );

  useEffect(() => {
    setReceipt(null);
    setReceiptStale(false);
    if (selectedId && !hideAmounts) {
      void loadQuotes(selectedId);
    } else {
      setQuotes([]);
    }
  }, [selectedId, hideAmounts, loadQuotes]);

  async function handleCreateCase(e: FormEvent) {
    e.preventDefault();
    if (!caseLabel.trim() || hideAmounts) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const confirmedFacts: Record<string, unknown> = {};
      if (skillNote.trim()) confirmedFacts.founder_skill = skillNote.trim();
      if (buyerNote.trim()) confirmedFacts.buyer_observation = buyerNote.trim();
      const created = await apiClient.createVentureCase(
        {
          label: caseLabel.trim(),
          entry_mode: entryMode,
          business_category: "custom",
          work_place: workPlace.trim() || null,
          sell_place: sellPlace.trim() || null,
          channel: channel.trim() || null,
          authored_text: authoredText.trim() || null,
          confirmed_facts: confirmedFacts,
        },
        token,
        makeSignal(),
      );
      if (!mountedRef.current) return;
      setCases((prev) => [created, ...prev]);
      setSelectedId(created.venture_id);
      setCaseLabel("");
      setWorkPlace("");
      setSellPlace("");
      setChannel("");
      setAuthoredText("");
      setSkillNote("");
      setBuyerNote("");
    } catch (err) {
      if (mountedRef.current) setErrorMsg(formatApiError(err, locale));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function handleAddQuote(e: FormEvent) {
    e.preventDefault();
    if (!selectedCase || !quoteLabel.trim() || hideAmounts) return;
    if(authTestRecords&&!quoteExpiresOn){setErrorMsg(({en:"Choose a fictional quote expiry date before recording.",te:"నమోదు చేసే ముందు పరీక్ష కోట్ గడువు తేదీని ఎంచుకోండి.",hi:"दर्ज करने से पहले परीक्षण भाव की समाप्ति तारीख चुनें।"} as const)[locale]);return;}
    const paise = parseRupeesToPaise(quoteAmountRupees);
    if (paise === null) {
      setErrorMsg(c(COPY.invalidAmount));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const basis=JSON.stringify([selectedCase.venture_id,quoteLabel.trim(),paise,quoteDistrict.trim(),quoteExpiresOn]);
      const quoteCode = authTestRecords && quoteRetry.current?.basis===basis ? quoteRetry.current.code : `q-${Date.now().toString(36)}`;
      if(authTestRecords)quoteRetry.current={basis,code:quoteCode};
      const created = await apiClient.createVentureQuote(
        selectedCase.venture_id,
        {
          quote_code: quoteCode,
          label: quoteLabel.trim(),
          amount_paise: paise,
          scope_district: quoteDistrict.trim() || null,
          expires_on: quoteExpiresOn || null,
          required: true,
        },
        token,
        makeSignal(),
      );
      if (!mountedRef.current) return;
      setQuotes((prev) => [created, ...prev.filter(q=>q.id!==created.id)]);
      if(authTestRecords)quoteRetry.current=null;
      setQuoteLabel("");
      setQuoteAmountRupees("");
      setQuoteDistrict("");
      setQuoteExpiresOn("");
      if (receipt) setReceiptStale(true);
    } catch (err) {
      if (mountedRef.current) setErrorMsg(formatApiError(err, locale));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function handleWithdrawQuote(quoteId: string) {
    if (!selectedCase || hideAmounts) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const updated = await apiClient.withdrawVentureQuote(
        selectedCase.venture_id,
        quoteId,
        { reason: "owner_withdrawn" },
        token,
        makeSignal(),
      );
      if (!mountedRef.current) return;
      setQuotes((prev) => prev.map((q) => (q.id === quoteId ? updated : q)));
      if (receipt) setReceiptStale(true);
    } catch (err) {
      if (mountedRef.current) setErrorMsg(formatApiError(err, locale));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function handleRevokeScope() {
    if (!selectedCase || hideAmounts) return;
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
      if (receipt) setReceiptStale(true);
    } catch (err) {
      if (mountedRef.current) setErrorMsg(formatApiError(err, locale));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function handleBuildReceipt() {
    if (!selectedCase || hideAmounts) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      let scenario: ScenarioEstimateRequest | null = null;
      if (showScenario) {
        const nextScenario: ScenarioEstimateRequest = {};
        if (openingCashRupees.trim()) {
          const openingPaise = parseRupeesToPaise(openingCashRupees);
          if (openingPaise === null) {
            setErrorMsg(c(COPY.invalidAmount));
            setBusy(false);
            return;
          }
          const events: NonNullable<ScenarioEstimateRequest["dated_cash"]>["events"] = [];
          if (outflowRupees.trim()) {
            const outPaise = parseRupeesToPaise(outflowRupees);
            if (outPaise === null) {
              setErrorMsg(c(COPY.invalidAmount));
              setBusy(false);
              return;
            }
            const dayNum = Math.max(0, Math.min(366, Number.parseInt(outflowDay, 10) || 1));
            events.push({
              day_index: dayNum,
              label: "Stated outflow",
              kind: "outflow",
              amount_paise: outPaise,
              sequence: 0,
            });
          }
          if (emiRupees.trim()) {
            const emiPaise = parseRupeesToPaise(emiRupees);
            if (emiPaise === null) {
              setErrorMsg(c(COPY.invalidAmount));
              setBusy(false);
              return;
            }
            const dayNum = Math.max(0, Math.min(366, Number.parseInt(emiDay, 10) || 1));
            events.push({
              day_index: dayNum,
              label: "Stated EMI or commitment",
              kind: "reserve_hold",
              amount_paise: emiPaise,
              sequence: 1,
            });
          }
          nextScenario.dated_cash = {
            opening_cash_paise: openingPaise,
            events,
            outflows_before_inflows: true,
          };
        }
        if (moqRequiredQty.trim() && moqCoverage.trim() && moqPricePerPack.trim()) {
          const packPaise = parseRupeesToPaise(moqPricePerPack);
          if (packPaise === null) {
            setErrorMsg(c(COPY.invalidAmount));
            setBusy(false);
            return;
          }
          const parsedMinPacks = Math.max(1, Number.parseInt(moqMinPacks, 10) || 1);
          const openingPaiseForMoq = openingCashRupees.trim()
            ? parseRupeesToPaise(openingCashRupees)
            : null;
          nextScenario.moq_purchase = {
            required_quantity: moqRequiredQty.trim(),
            required_unit: "unit",
            coverage_per_pack: moqCoverage.trim(),
            pack_unit: "unit",
            price_per_pack_paise: packPaise,
            moq_packs: parsedMinPacks,
            pack_increment: 1,
            available_cash_paise: openingPaiseForMoq,
          };
        }
        if (nextScenario.dated_cash || nextScenario.moq_purchase) {
          scenario = nextScenario;
        }
      }
      const res = await apiClient.buildVentureDecisionReceipt(
        selectedCase.venture_id,
        {
          language_code: locale,
          include_category_rules: false,
          scenario,
        },
        token,
        makeSignal(),
      );
      if (!mountedRef.current) return;
      setReceipt(res);
      setReceiptStale(false);
    } catch (err) {
      if (mountedRef.current) setErrorMsg(formatApiError(err, locale));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  if (hideAmounts) {
    return (
      <section
        data-testid="venture-cases-panel-hidden"
        className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-4 text-sm text-inkMuted"
      >
        {c(COPY.hiddenNotice)}
      </section>
    );
  }

  const independentEntries = selectedCase
    ? Object.entries(selectedCase.confirmed_facts ?? {}).filter(
        ([k, v]) => typeof v === "string" && v.trim() && (k === "founder_skill" || k === "buyer_observation"),
      )
    : [];

  return (
    <section
      data-testid="venture-cases-panel"
      className="space-y-4 rounded-2xl border border-borderStrong bg-surfaceRaised p-4"
    >
      {authTestRecords&&<p role="note" data-testid="test-venture-record-scope" className="rounded-xl bg-primarySoft/40 p-3 text-sm">{({en:"Use invented Test-prefixed labels and notes (e.g. Test Retail, Test work site). Test quotes need an expiry date. Duplicate case labels are held; refresh the list before starting another.",te:"కల్పిత పేర్లు, గమనికలు Test తో మొదలుపెట్టండి. పరీక్ష కోట్‌కు గడువు తేదీ అవసరం. అదే కేసు పేరు మళ్లీ నమోదు కాదు; జాబితాను చూడండి.",hi:"काल्पनिक नाम और नोट Test से शुरू करें। परीक्षण भाव की समाप्ति तारीख ज़रूरी है। एक जैसा मामला दोबारा दर्ज नहीं होगा; सूची देखें।"} as const)[locale]}</p>}

      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-extrabold text-ink">{c(COPY.heading)}</h3>
          <p className="text-sm text-inkMuted">{c(COPY.sub)}</p>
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

      {/* Create isolated venture case */}
      <form
        onSubmit={(e) => void handleCreateCase(e)}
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
          disabled={busy || !caseLabel.trim()}
          data-testid="venture-case-create-btn"
          className="min-h-[48px] w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primaryInk disabled:opacity-60"
        >
          {c(COPY.createBtn)}
        </button>
      </form>

      {/* Case list */}
      <div className="space-y-2">
        <h4 className="text-sm font-extrabold text-ink">{c(COPY.existingCases)}</h4>
        {busy && cases.length === 0 ? (
          <p className="text-sm text-inkMuted">{c(COPY.loading)}</p>
        ) : cases.length === 0 ? (
          <p className="text-sm text-inkMuted">{c(COPY.noCases)}</p>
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
                  onClick={() => setSelectedId(item.venture_id)}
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
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected case details, quotes, revocation & live DecisionReceiptV1 */}
      {selectedCase && (
        <div
          data-testid="venture-case-selected"
          className="space-y-4 rounded-xl border border-primary/40 bg-canvas p-3.5"
        >
          <div className="space-y-1">
            <h4 className="text-base font-extrabold text-ink">{selectedCase.label}</h4>
            {selectedCase.authored_text && (
              <p className="text-sm text-ink" data-testid="venture-case-authored-text">
                {selectedCase.authored_text}
              </p>
            )}
            <p className="text-xs font-semibold text-inkMuted">
              {c(STATUS_LABEL[selectedCase.status])} · {c(COPY.revLabel)} {selectedCase.case_revision}
              {selectedCase.work_place ? ` · ${c(COPY.workTag)}: ${selectedCase.work_place}` : ""}
              {selectedCase.sell_place ? ` · ${c(COPY.sellTag)}: ${selectedCase.sell_place}` : ""}
            </p>
          </div>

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

          {/* Written quotes */}
          <div className="space-y-2.5 border-t border-borderSubtle pt-3">
            <h5 className="text-sm font-extrabold text-ink">{c(COPY.quotesTitle)}</h5>
            <form onSubmit={(e) => void handleAddQuote(e)} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                <span>{c(COPY.quoteExpiry)}</span>
                <input
                  type="date"
                  data-testid="venture-quote-expiry-input"
                  aria-label={c(COPY.quoteExpiry)}
                  value={quoteExpiresOn}
                  onChange={(e) => setQuoteExpiresOn(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink"
                />
              </label>
              <button
                type="submit"
                disabled={busy || !quoteLabel.trim() || !quoteAmountRupees.trim()}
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
                        onClick={() => void handleWithdrawQuote(q.id)}
                        className="min-h-[48px] rounded-xl border border-danger bg-surfaceSubtle px-3 py-2 text-xs font-bold text-danger"
                      >
                        {c(COPY.withdrawQuoteBtn)}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Optional dated cash scenario */}
          <div className="space-y-2 border-t border-borderSubtle pt-3">
            <button
              type="button"
              aria-expanded={showScenario}
              onClick={() => setShowScenario((v) => !v)}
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
                      value={openingCashRupees}
                      onChange={(e) => setOpeningCashRupees(e.target.value)}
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
                      value={outflowDay}
                      onChange={(e) => setOutflowDay(e.target.value)}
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
                      value={outflowRupees}
                      onChange={(e) => setOutflowRupees(e.target.value)}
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
                      value={emiDay}
                      onChange={(e) => setEmiDay(e.target.value)}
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
                      value={emiRupees}
                      onChange={(e) => setEmiRupees(e.target.value)}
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
                      value={moqRequiredQty}
                      onChange={(e) => setMoqRequiredQty(e.target.value)}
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
                      value={moqCoverage}
                      onChange={(e) => setMoqCoverage(e.target.value)}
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
                      value={moqMinPacks}
                      onChange={(e) => setMoqMinPacks(e.target.value)}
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
                      value={moqPricePerPack}
                      onChange={(e) => setMoqPricePerPack(e.target.value)}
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
              disabled={busy}
              data-testid="venture-build-receipt-btn"
              onClick={() => void handleBuildReceipt()}
              className="min-h-[48px] flex-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primaryInk disabled:opacity-60"
            >
              {c(COPY.buildReceiptBtn)}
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
          {receipt && (
            <div
              data-testid="venture-decision-receipt"
              data-verdict={receipt.receipt.verdict}
              className="space-y-3 rounded-xl border border-primary bg-surfaceRaised p-4 text-sm"
            >
              {receiptStale && (
                <p
                  role="status"
                  data-testid="venture-receipt-stale"
                  className="rounded-xl border border-accent bg-practiceBg p-2.5 font-bold text-practiceInk"
                >
                  {c(COPY.staleReceiptNotice)}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="text-base font-extrabold text-ink">{c(COPY.receiptTitle)}</h5>
                <span
                  data-testid="venture-receipt-verdict"
                  className="rounded-full bg-primarySoft px-3 py-1 text-xs font-extrabold text-primary"
                >
                  {c(VERDICT_LABEL[receipt.receipt.verdict])}
                </span>
              </div>

              <p className="font-semibold text-ink">{receipt.receipt.summary}</p>
              <p className="rounded-lg bg-canvas p-2 text-xs font-semibold text-inkMuted">
                {c(COPY.notTransaction)}
              </p>

              {(receipt.receipt.confirmed_facts?.length ?? 0) > 0 && (
                <div>
                  <p className="font-bold text-ink">{c(COPY.confirmedTitle)}</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink">
                    {receipt.receipt.confirmed_facts!.map((fact, idx) => (
                      <li key={idx}>
                        <span className="font-semibold">{fact.label}:</span> {fact.value}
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
                      <li key={idx}>{mf.question}</li>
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
                        <span className="text-inkMuted">{line.label}</span>
                        <span className="font-bold text-ink" data-amount="true">
                          {hideAmounts
                            ? "₹ ••••"
                            : line.amount_paise != null
                              ? formatPaiseDisplay(line.amount_paise, false)
                              : line.display_value}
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
                      <li key={idx}>{risk}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(receipt.receipt.evidence_citations?.length ?? 0) > 0 && (
                <div>
                  <p className="font-bold text-ink">{c(COPY.evidenceTitle)}</p>
                  <ul className="mt-1 space-y-1.5">
                    {receipt.receipt.evidence_citations!.map((cit, idx) => (
                      <li key={idx} className="rounded-lg border border-borderSubtle p-2">
                        <p className="font-bold text-ink">{cit.title}</p>
                        <p className="text-xs text-inkMuted">
                          {cit.provenance_verified ? c(COPY.verifiedSource) : c(COPY.unverifiedLead)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="border-t border-borderSubtle pt-2">
                <p className="text-xs font-bold text-inkMuted">{c(COPY.nextStepTitle)}</p>
                <p className="font-bold text-primary">{receipt.receipt.cheapest_safe_next_step}</p>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
