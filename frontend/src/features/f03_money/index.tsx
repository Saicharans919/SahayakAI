import {pickDisplayText} from "../../i18n/displayText";
import beta from "../../i18n/beta-money-flow.json";
import {
  BookOpenCheck,
  Calculator,
  HelpCircle,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import {
  ApiError,
  apiClient,
  type ReviewedBusinessProfileBasis,
  type DomainPackConfig,
  type WhatIfPreviewResponse,
  type WhatIfRequest,
  type WhatIfQuantityPairResponse,
} from "../../api/client";
import {ProfitExample,checkedRows,partialCopy} from "./ProfitExample";
import {ScenarioEffectNotice} from "./ScenarioEffectNotice";
import {ScenarioFactors,factorConfirmation,factorQuantityWarning} from "./ScenarioFactors";
import {factorValues,hasFactors,type FactorDraft} from "./scenario-factors";
import { FirstLotCeilingCheck } from "./first-lot-ceiling-check";
import { useSession } from "../../app/SessionProvider";
import { ListenPill } from "../../components/ListenPill";
import { toBcp47Language, type Language, type TranslationBundle } from "../../i18n";
import { formatInr } from "../../i18n/humanize";
import { exactNumber, formatPaise, numberLimits } from "../../i18n/localNumbers";
import { interpolate, pickLocalized } from "../../i18n/localize";
import { useRegisterVoiceFields } from "../../voice/VoiceFieldContext";

interface F03MoneyProps {
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  hideAmounts: boolean;
  authToken: string | null;
  domainPack: DomainPackConfig;
  sliceFlags: Record<string, boolean>;
  businessLimitInr: number;
  dailyHours: number;
  onCaptionUpdate: (caption: string) => void;
  onReviewPlan?: () => void;
}


const fictionalFinance = import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true";
const fictionalFinanceCopy = {
  scope:{en:"Separate fictional retail practice: the sample pack and ₹10,000 spending ceiling do not belong to your imported venture. The ceiling is not funds available. No real sale, demand or spending is approved.",te:"ఇది వేరే ఊహాత్మక కిరాణా అభ్యాసం: నమూనా ప్యాక్, ₹10,000 ఖర్చు పరిమితి మీరు తెచ్చుకున్న వ్యాపారానికి సంబంధించినవి కావు. ఈ పరిమితి చేతిలో ఉన్న డబ్బు కాదు. నిజమైన అమ్మకం, గిరాకీ లేదా ఖర్చు అనుమతి కాదు.",hi:"यह अलग काल्पनिक किराना अभ्यास है: नमूना पैक और ₹10,000 की खर्च सीमा आपके लाए हुए कारोबार की नहीं है। यह सीमा उपलब्ध नकद नहीं है। असल बिक्री, मांग या खर्च की मंजूरी नहीं है।"},
  supported:{en:"For this fictional worksheet use entered selling price, direct cost, quantity, hours and fixed costs. Enter zero wastage and leave additional factors off; advanced conditions are not evaluated here.",te:"ఈ ఊహాత్మక లెక్కకు అమ్మే ధర, నేర ఖర్చు, పరిమాణం, గంటలు, స్థిర ఖర్చులు ఇవ్వండి. వృథా సున్నాగా పెట్టండి. అదనపు అంశాలు ఎంచుకోవద్దు; అవి ఇక్కడ లెక్కించబడవు.",hi:"इस काल्पनिक हिसाब में बिक्री मूल्य, प्रत्यक्ष खर्च, मात्रा, घंटे और तय खर्च भरें। बर्बादी शून्य रखें और अतिरिक्त बातें न चुनें; उनकी गणना यहां उपलब्ध नहीं है।"},
  save:{en:"Save stores this fictional example in this visit only; reload or exit clears it. It does not create a real financial record.",te:"సేవ్ చేస్తే ఈ ఊహాత్మక ఉదాహరణ ఈసారి మాత్రమే ఉంటుంది. మళ్లీ తెరిస్తే లేదా బయటకు వెళ్తే పోతుంది. నిజమైన ఆర్థిక రికార్డు కాదు.",hi:"सहेजने पर यह काल्पनिक उदाहरण इसी बार तक रहेगा। पेज फिर खोलने या बाहर जाने पर मिट जाएगा। असल वित्तीय रिकॉर्ड नहीं बनेगा।"},
  teach:{en:"Optional learning question about a customer advance. This does not check your actual accounts or authorize a payment.",te:"ముందుగా తీసుకునే డబ్బుపై ఐచ్ఛిక అభ్యాస ప్రశ్న. ఇది మీ నిజమైన ఖాతాలను తనిఖీ చేయదు, చెల్లింపుకు అనుమతి ఇవ్వదు.",hi:"ग्राहक के अग्रिम पैसे पर वैकल्पिक सीखने का सवाल। यह असल खातों की जांच या भुगतान की मंजूरी नहीं है।"},
  unavailable:{en:"This fictional learning answer was not checked. You can continue without it.",te:"ఈ ఊహాత్మక అభ్యాస జవాబు తనిఖీ కాలేదు. లేకున్నా కొనసాగవచ్చు.",hi:"इस काल्पनिक सीखने वाले जवाब की जांच नहीं हुई। आप फिर भी आगे बढ़ सकते हैं।"},
} as const;

const previewCopy = {
  unsaved: { en: "Preview only. This scenario has not been saved.", te: "ఇది అంచనా మాత్రమే. ఈ లెక్క ఇంకా సేవ్ కాలేదు.", hi: "यह सिर्फ़ अनुमान है। इसे अभी सहेजा नहीं गया है।" },
  review: { en: "Recheck your business profile and cash limit before saving.", te: "సేవ్ చేసే ముందు వ్యాపార వివరాలు, నగదు పరిమితి మళ్లీ చూసుకోండి.", hi: "सहेजने से पहले कारोबार की जानकारी और नकदी सीमा फिर से देखें।" },
  uncertain: { en: "The save was not confirmed. Check saved scenarios before trying again.", te: "సేవ్ అయిందో తెలియదు. మళ్లీ ప్రయత్నించే ముందు సేవ్ చేసిన లెక్కలు చూడండి.", hi: "सहेजने की पुष्टि नहीं हुई। फिर से कोशिश करने से पहले सहेजे गए अनुमान देखें।" },
  history: { en: "Check saved scenarios", te: "సేవ్ చేసిన లెక్కలు చూడండి", hi: "सहेजे गए अनुमान देखें" },
  hidden: { en: "Amounts are hidden. No scenario can be reviewed or saved here.", te: "మొత్తాలు కనిపించవు. ఇక్కడ లెక్కను చూసి సేవ్ చేయలేరు.", hi: "रकम छिपी है। यहाँ अनुमान देखा या सहेजा नहीं जा सकता।" },
} as const;

type ContextReviewMode = "automatic" | "held" | "explicit";

// Keep only a recovery flag for this account visit across F03 unmounts. No inputs,
// amounts, credentials, or server results are stored here.
const recoveryVisits = new WeakMap<ReturnType<typeof useSession>["selectLanguage"], { generation: number; owner: string }>();
function requiresPlanReview(error: unknown) {
  return error instanceof ApiError && error.status === 409 && error.code === "WHAT_IF_CONTEXT_REVIEW_REQUIRED";
}

const contextCopy = {
  title: { en: "Review your plan before continuing", te: "కొనసాగించే ముందు మీ ప్రణాళికను చూసుకోండి", hi: "आगे बढ़ने से पहले अपनी योजना देखें" },
  reason: { en: "We couldn't check the current business profile or business limit for this preview. The response doesn't say which one needs review.", te: "ఈ అంచనా కోసం ప్రస్తుత వ్యాపార వివరాలు లేదా వ్యాపార పరిమితిని తనిఖీ చేయలేకపోయాం. రెండింటిలో ఏది మళ్లీ చూడాలో సమాధానం చెప్పలేదు.", hi: "इस अनुमान के लिए मौजूदा कारोबारी जानकारी या कारोबार की सीमा की जाँच नहीं हो सकी। जवाब में नहीं बताया गया कि किसे दोबारा देखना है।" },
  steps: { en: "Open My Business → Plan → Edit manually. Check the profile and business limit, then return to Profit for a fresh preview.", te: "నా వ్యాపారం → ప్రణాళిక → మీరే సవరించండి తెరవండి. వ్యాపార వివరాలు, పరిమితి చూసి కొత్త అంచనా కోసం లాభం విభాగానికి తిరిగి రండి.", hi: "मेरा कारोबार → योजना → खुद बदलें खोलें। कारोबारी जानकारी और सीमा देखकर नए अनुमान के लिए मुनाफ़ा पर लौटें।" },
  plan: { en: "Open Plan to review", te: "చూసుకోవడానికి ప్రణాళిక తెరవండి", hi: "जाँच के लिए योजना खोलें" },
  fresh: { en: "After reviewing your plan, start a fresh preview. The previous preview cannot be used.", te: "మీ ప్రణాళిక చూసుకున్న తర్వాత కొత్త అంచనాను తెరవండి. పాత అంచనాను వాడలేరు.", hi: "योजना देखने के बाद नया अनुमान शुरू करें। पिछला अनुमान इस्तेमाल नहीं किया जा सकता।" },
  preview: { en: "Preview current scenario", te: "ప్రస్తుత లెక్కకు అంచనా చూడండి", hi: "मौजूदा स्थिति का अनुमान देखें" },
} as const;

const unitCopy = {
  useRecorded: { en: "Use the unit I entered", te: "నేను ఇచ్చిన అమ్మకం కొలత వాడండి", hi: "मेरी दर्ज की हुई बिक्री की इकाई लें" },
  standard: { en: "Back to standard scenario", te: "సాధారణ లెక్కకు తిరిగి వెళ్లండి", hi: "सामान्य अनुमान पर लौटें" },
  checking: { en: "Checking the unit in your saved plan.", te: "మీ ప్లాన్‌లో దాచిన అమ్మకం కొలతను చూస్తున్నాం.", hi: "आपके प्लान में दर्ज बिक्री की इकाई देख रहे हैं।" },
  missing: { en: "We could not confirm a reviewed selling unit in your current plan. A sample unit is not used in its place.", te: "మీ ప్రస్తుత ప్లాన్‌లో మీరు సమీక్షించిన అమ్మకం కొలతను నిర్ధారించలేకపోయాం. దాని బదులు ఉదాహరణ కొలతను వాడము.", hi: "आपके मौजूदा प्लान में जाँची हुई बिक्री की इकाई की पुष्टि नहीं हो सकी। उसकी जगह नमूने की इकाई नहीं लेंगे।" },
  title: { en: "Enter your own scenario", te: "మీ లెక్కకు వివరాలు ఇవ్వండి", hi: "अपने अनुमान की जानकारी भरें" },
  unit: { en: "Selling unit in your confirmed plan:", te: "మీ ధృవీకరించిన ప్లాన్‌లో అమ్మకం కొలత:", hi: "आपके पक्के प्लान में बिक्री की इकाई:" },
  price: { en: "Selling price per unit (₹)", te: "ఒక్క యూనిట్ అమ్మకం ధర (₹)", hi: "एक इकाई की बिक्री कीमत (₹)" },
  cost: { en: "Direct cost per unit (₹)", te: "ఒక్క యూనిట్‌కు నేరుగా అయ్యే ఖర్చు (₹)", hi: "एक इकाई की सीधी लागत (₹)" },
  units: { en: "How many units in this scenario?", te: "ఈ లెక్కలో ఎన్ని యూనిట్లు?", hi: "इस अनुमान में कितनी इकाइयाँ?" },
  hours: { en: "Hours you can work that day", te: "ఆ రోజు మీరు పని చేయగల గంటలు", hi: "उस दिन आप कितने घंटे काम कर सकते हैं?" },
  time: { en: "Hours needed per unit", te: "ఒక్క యూనిట్‌కు పట్టే గంటలు", hi: "एक इकाई के लिए कितने घंटे चाहिए?" },
  waste: { en: "Wastage (%)", te: "వృథా శాతం (%)", hi: "बर्बादी (%)" },
  overhead: { en: "Other fixed costs for that day (₹)", te: "ఆ రోజుకు ఇతర స్థిర ఖర్చులు (₹)", hi: "उस दिन के बाकी तय खर्च (₹)" },
  confirm: { en: "For this estimate: no cancellations, stock already bought for it, advances, unpaid sales, supplier credit, withdrawals or loan payments.", te: "ఈ లెక్కలో: రద్దులు లేవు, దీనికోసం ముందే సరుకు కొనలేదు, అడ్వాన్సులు, రావాల్సిన అమ్మకం డబ్బు, సరఫరాదారు అరువు, సొంత వాడకానికి తీసుకున్న డబ్బు లేదా రుణ చెల్లింపులు లేవు.", hi: "इस अनुमान में कोई रद्द ऑर्डर, पहले से खरीदा माल, अग्रिम, उधार बिक्री, सप्लायर का उधार, निजी निकासी या कर्ज़ की किस्त नहीं है।" },
  need: { en: "Enter all figures and confirm the assumptions below. A blank is not zero.", te: "అన్ని సంఖ్యలు ఇచ్చి, కింది ఊహలను నిర్ధారించండి. ఖాళీ అంటే సున్నా కాదు.", hi: "सभी आँकड़े भरें और नीचे की मान्यताओं की पुष्टि करें। खाली का मतलब शून्य नहीं है।" },
  estimate: { en: "Estimate using only the entries above. It is not actual sales, profit or cash available.", te: "పై వివరాలతో చేసిన అంచనా మాత్రమే. ఇది నిజమైన అమ్మకం, లాభం లేదా చేతిలో ఉన్న డబ్బు కాదు.", hi: "यह ऊपर भरी जानकारी का अनुमान है, असली बिक्री, मुनाफ़ा या हाथ में मौजूद रकम नहीं।" },
  projectedProfit: { en: "Estimated profit", te: "అంచనా లాభం", hi: "अनुमानित मुनाफ़ा" },
  projectedCash: { en: "Projected cash after these assumed sales", te: "ఊహించిన ఈ అమ్మకాల తర్వాత మిగిలే డబ్బు అంచనా", hi: "मानी गई बिक्री के बाद बचने वाली अनुमानित रकम" },
} as const;

type RecordedUnit = Readonly<ReviewedBusinessProfileBasis>;

function recordedUnit(profile: ReviewedBusinessProfileBasis, pack: DomainPackConfig): RecordedUnit | null {
  if (!profile || profile.business_category !== pack.business_category ||
      profile.economic_archetype !== pack.economic_archetype ||
      typeof profile.unit_label !== "string" || !profile.unit_label.trim() ||
      Array.from(profile.unit_label).length > 40 || /[\u0000-\u001F\u007F]/u.test(profile.unit_label)) return null;
  const basis = profile.profile_basis;
  if (!basis || typeof basis.profile_id !== "string" ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(basis.profile_id) ||
      !Number.isSafeInteger(basis.version) || basis.version < 1) return null;
  // The dedicated owner-scoped endpoint supplies the reviewed revision. A
  // witnessed literal may equal the pack label; the legacy endpoint cannot supply it.
  return { unit_label: profile.unit_label, business_category: profile.business_category,
    economic_archetype: profile.economic_archetype,
    profile_basis: { profile_id: basis.profile_id, version: basis.version } };
}

const inputFields = ["price", "cost", "units", "hours", "time", "waste", "overhead"] as const;
type UnitInputField = typeof inputFields[number];
type UnitDraft = Record<UnitInputField, string> & { confirmed: boolean;factors:FactorDraft };
const newUnitDraft = (): UnitDraft => ({
  price: "", cost: "", units: "", hours: "", time: "", waste: "", overhead: "", confirmed: false, factors:{},
});
function authoredBody(draft: UnitDraft, unit: RecordedUnit, language: Language): WhatIfRequest | null {
  const parsed = inputFields.map(field => exactNumber({ text: draft[field], locale: language }, field === "units" ? "quantity" : "rupees"));
  const [price, cost, units, hours, time, waste, overhead] = parsed;
  if (!draft.confirmed || price.status !== "ok" || price.value === 0 || cost.status !== "ok" ||
      units.status !== "ok" || hours.status !== "ok" || hours.value > 2400 ||
      time.status !== "ok" || time.value === 0 || time.value > 2400 ||
      waste.status !== "ok" || waste.value > 10000 || overhead.status !== "ok") return null;
  const observed=factorValues(draft.factors,language,{units:units.value,costPaise:cost.value,pricePaise:price.value,capacity:unit.economic_archetype==="service_time"?Math.floor(hours.value/time.value):units.value});if(!observed)return null;
  const amount = (value: number) => formatPaise(value, "en").slice(1);
  return {
    scenario_name: unit.business_category + " Check", scenario_type: "what_if",
    business_category: unit.business_category, economic_archetype: unit.economic_archetype, unit_label: unit.unit_label,
    expected_profile_basis: unit.profile_basis,
    selling_price_per_meal_inr: amount(price.value), ingredient_cost_per_meal_inr: amount(cost.value), daily_meals: units.value,
    founder_hours_per_day: amount(hours.value), hours_per_unit: amount(time.value),
    wastage_percent: amount(waste.value), fixed_daily_overhead_inr: amount(overhead.value),
    ...observed,
    language_code: toBcp47Language(language) as WhatIfRequest["language_code"],
  };
}

// The server quantizes working capital to two decimal places. Accept only
// that exact nonnegative, bounded wire form, never Number() or a local default.
function reviewedCapitalPaise(raw: unknown): number | null {
  if (typeof raw !== "string" || !/^(?:0|[1-9][0-9]{0,5})\.[0-9]{2}$/.test(raw)) return null;
  const parsed = exactNumber({ text: raw, locale: "en" }, "rupees");
  return parsed.status === "ok" && formatPaise(parsed.value, "en").slice(1) === raw ? parsed.value : null;
}

const pairCopy = {
  retry: { en: "Retry comparison", te: "పోలికను మళ్లీ చూడండి", hi: "तुलना फिर से करें" },
  open: { en: "Compare two trial quantities", te: "రెండు పరిమాణాల లెక్కలు చూడండి", hi: "दो मात्राओं की तुलना करें" },
  basis: { en: "Same unit, price, costs, time and business limit. These are estimates, not demand, dated cash or a payment.", te: "యూనిట్, ధర, ఖర్చులు, సమయం, వ్యాపార పరిమితి రెండింటికీ ఒకటే. ఇవి అంచనాలు. గిరాకీకి లేదా చేతిలో డబ్బుకు రుజువు కాదు.", hi: "दोनों की इकाई, कीमत, लागत, समय और कारोबारी सीमा एक है। ये अनुमान हैं, माँग या किसी दिन के नकद का सबूत नहीं।" },
  a: { en: "Use my current reviewed quantity for A", te: "A కోసం ఇప్పుడే చూసిన పరిమాణాన్ని వాడాలి", hi: "A के लिए अभी जाँची हुई मात्रा चुनें" },
  b: { en: "Different quantity for B (whole units)", te: "B కోసం వేరే పరిమాణం (పూర్ణ యూనిట్లు)", hi: "B के लिए दूसरी मात्रा (पूरी इकाइयाँ)" },
  run: { en: "Compare these quantities", te: "ఈ రెండు పరిమాణాలను పోల్చండి", hi: "इन मात्राओं की तुलना करें" },
  wait: { en: "Calculating both quantities…", te: "రెండు లెక్కలు చేస్తున్నాం…", hi: "दोनों का हिसाब हो रहा है…" },
  error: { en: "No comparison available. Close and recheck your current assumptions.", te: "పోలిక అందుబాటులో లేదు. మూసి ప్రస్తుత లెక్కలు మళ్లీ చూడండి.", hi: "अभी तुलना उपलब्ध नहीं है। बंद करके मौजूदा मान्यताएँ फिर जाँचें।" },
  close: { en: "Close and recheck current preview", te: "మూసి ప్రస్తుత అంచనా మళ్లీ చూడండి", hi: "बंद करके मौजूदा अनुमान फिर जाँचें" },
  cap: { en: "Reviewed business limit, not cash available", te: "చూసుకున్న వ్యాపార పరిమితి; చేతిలో ఉన్న డబ్బు కాదు", hi: "जाँची हुई कारोबारी सीमा, उपलब्ध नकद नहीं" },
  fulfilled: { en: "Projected units served", te: "అందించగలిగే యూనిట్ల అంచనా", hi: "पूरी हो सकने वाली अनुमानित इकाइयाँ" },
  capital: { en: "Estimated working capital needed", te: "అవసరమయ్యే నిర్వహణ డబ్బు అంచనా", hi: "अनुमानित कार्यशील पूँजी" },
  margin: { en: "Projected contribution per unit", te: "యూనిట్‌కు ఖర్చు తర్వాత మిగిలే అంచనా", hi: "प्रति इकाई अनुमानित योगदान" },
  profit: { en: "Projected profit", te: "లాభం అంచనా", hi: "अनुमानित लाभ" },
  over: { en: "Above the business limit", te: "వ్యాపార పరిమితి కంటే ఎక్కువ", hi: "कारोबारी सीमा से ऊपर" },
  within: { en: "Within the business limit", te: "వ్యాపార పరిమితిలో ఉంది", hi: "कारोबारी सीमा के भीतर" },
  time: { en: "Available time limits this quantity.", te: "అందుబాటు సమయం ఈ పరిమాణాన్ని పరిమితం చేస్తుంది.", hi: "उपलब्ध समय इस मात्रा को सीमित करता है।" },
  diff: { en: "Difference: B minus A", te: "తేడా: B నుండి A తీసివేస్తే", hi: "अंतर: B में से A घटाकर" },
  choose: { en: "Preview this quantity separately", te: "ఈ పరిమాణం విడిగా చూసుకోండి", hi: "इस मात्रा का अलग अनुमान देखें" },
} as const;

function QuantityPair({ body, base, token, language, choose, close, isCurrent, onContextHold, quantityFits,quantityLimit = 1000000 }: {
  body: WhatIfRequest; base: WhatIfPreviewResponse; token: string; language: Language;
  choose: (qty: number) => void; close: () => void; isCurrent: () => boolean; onContextHold: () => void; quantityLimit?: number; quantityFits:(q:number)=>boolean;
}) {
  type PairState = { a: boolean; b: string; phase: "draft"|"pending"|"error"|"result"; result: WhatIfQuantityPairResponse | null };
  const [state, setState] = useState<PairState>({ a: false, b: "", phase: "draft", result: null });
  const live = useRef<PairState | null>(null), pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => { live.current = state; return () => { live.current = null; }; }, [state]);
  useLayoutEffect(() => () => { pending.current?.abort(); }, []);
  const text = (k: keyof typeof pairCopy) => pickDisplayText(language,k,pairCopy[k],beta.pairCopy);
  const betaQuantity=language==="kn"||language==="ta"||language==="ml";
  const parsed=betaQuantity?exactNumber({text:state.b,locale:language},"quantity"):null;
  const b = betaQuantity ? parsed?.status==="ok"&&!/^[0\u0ce6\u0be6\u0d66]/u.test(state.b)?parsed.value:null :
    /^[1-9]\d{0,6}$/.test(state.b) ? Number(state.b) : null;
  const compatible=b===null||quantityFits(b);
  const valid = compatible && state.a && b !== null && b <= quantityLimit && body.daily_meals <= quantityLimit &&
    body.daily_meals !== b && (body.cancelled_orders ?? 0) <= Math.min(body.daily_meals, b);
  const edit = (a: boolean, alt: string) => {
    if (!isCurrent() || live.current !== state) return;
    live.current = null; pending.current?.abort(); pending.current = null;
    setState({ a, b: alt, phase: "draft", result: null });
  };
  async function compare() {
    if (!valid || b === null || !base.review_key || !isCurrent() || live.current !== state ||
        (state.phase !== "draft" && state.phase !== "error")) return;
    const ctrl = new AbortController(); pending.current = ctrl; live.current = null;
    setState({ ...state, phase: "pending" });
    try {
      const result = await apiClient.compareWhatIfQuantities({base:body, base_review_key:base.review_key, alternative_quantity:b}, token, ctrl.signal);
      if (ctrl.signal.aborted || pending.current !== ctrl || !isCurrent()) return;
      const money = (v: unknown) => typeof v === "string" && /^-?\d+(?:\.\d{1,2})?$/.test(v);
      if (result.saved !== false || "scenario_id" in result || "review_key" in result || result.unit_label !== base.unit_label ||
        result.base.planned_units !== body.daily_meals || result.alternate.planned_units !== b ||
        result.base.projected_fulfilled_units!==base.fulfilled_units || result.base.projected_profit_inr!==base.actual_profit_inr ||
        result.base.working_capital_needed_inr!==base.working_capital_needed_inr ||
        result.base.unit_contribution_margin_inr!==base.unit_contribution_margin_inr ||
        result.base.exceeds_business_limit!==base.exceeds_business_limit || result.base.time_capacity_limited!==base.capacity_cap_exceeded ||
        ![result.reviewed_business_limit_inr,result.working_capital_delta_inr,result.projected_profit_delta_inr].every(money) ||
        ![result.base,result.alternate].every(leg => !("review_key" in leg) && !("scenario_id" in leg) &&
          Number.isSafeInteger(leg.projected_fulfilled_units) && leg.projected_fulfilled_units >= 0 &&
          leg.projected_fulfilled_units <= leg.planned_units && typeof leg.exceeds_business_limit === "boolean" &&
          typeof leg.time_capacity_limited === "boolean" &&
          [leg.working_capital_needed_inr,leg.unit_contribution_margin_inr,leg.projected_profit_inr].every(money))) {
        throw Error("The pair does not match the issued preview");
      }
      setState({ ...state, phase: "result", result });
    } catch (error) {
      if (!ctrl.signal.aborted && pending.current === ctrl && isCurrent()) {
        if (requiresPlanReview(error)) onContextHold();
        else setState({ ...state, phase: "error", result: null });
      }
    } finally { if (pending.current === ctrl) pending.current = null; }
  }
  const leave = (quantity?: number) => {
    if (!isCurrent() || live.current !== state || (quantity !== undefined && state.phase !== "result")) return;
    live.current = null; pending.current?.abort(); pending.current = null;
    if (quantity === undefined) close(); else choose(quantity);
  };
  return <section data-testid="f03-quantity-pair" className="space-y-3 rounded-xl border p-4 tabular-nums">
    <h3 className="font-bold">{text("open")}</h3><p>{text("basis")}</p>
    <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" checked={state.a}
      data-testid="f03-pair-anchor" onChange={e => edit(e.currentTarget.checked,state.b)} />
      {text("a")}: {body.daily_meals} {base.unit_label}</label>
    <label className="grid gap-1">{text("b")}<input type="text" inputMode="numeric" maxLength={8}
      className="min-h-[48px] rounded-xl border px-3" value={state.b} data-testid="f03-pair-b"
      onChange={e=>edit(state.a,e.currentTarget.value)}/></label>
    {b!==null&&b<=quantityLimit&&!compatible&&<p role="status" data-testid="f03-pair-factor-hold">{factorQuantityWarning(language)}</p>}
    <button type="button" className="min-h-[48px] px-3 font-bold" data-testid="f03-pair-run"
      disabled={!valid || (state.phase !== "draft" && state.phase !== "error")} onClick={()=>void compare()}>{text(state.phase === "error" ? "retry" : "run")}</button>
    {state.phase === "pending" && <p role="status">{text("wait")}</p>}
    {state.phase === "error" && <p role="status">{text("error")}</p>}
    {state.result && <div data-testid="f03-pair-result" className="space-y-2">
      <p>{text("cap")}: ₹{state.result.reviewed_business_limit_inr}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {([state.result.base,state.result.alternate] as const).map((leg,i)=><article key={i} className="rounded-xl border p-3">
          <h4 className="font-bold">{i ? "B" : "A"}: {leg.planned_units} {state.result!.unit_label}</h4>
          <p>{text("fulfilled")}: {leg.projected_fulfilled_units}</p>
          <p>{text("capital")}: ₹{leg.working_capital_needed_inr}</p><p>{text("margin")}: ₹{leg.unit_contribution_margin_inr}</p>
          <p>{text("profit")}: ₹{leg.projected_profit_inr}</p><p>{text(leg.exceeds_business_limit ? "over" : "within")}</p>
          {leg.time_capacity_limited && <p>{text("time")}</p>}
          <button type="button" data-testid={"f03-pair-choose-"+i} className="min-h-[48px] px-2 font-bold"
            onClick={()=>leave(leg.planned_units)}>{text("choose")}</button>
        </article>)}
      </div>
      <p>{text("diff")}: {text("capital")} ₹{state.result.working_capital_delta_inr}; {text("profit")} ₹{state.result.projected_profit_delta_inr}.</p>
    </div>}
    <button type="button" className="min-h-[48px] px-2" data-testid="f03-pair-close" onClick={()=>leave()}>{text("close")}</button>
  </section>;
}

export function F03MoneyShell(props: F03MoneyProps) {
  if (!props.authToken) return <div data-testid="f03-flow" className="space-y-3">
    <h1 className="text-lg font-bold">{props.t.cards.f03.title}</h1>
    <p role="status" data-testid="f03-guest-note">{props.hideAmounts ? props.t.home.summaryVoiceMasked : props.t.flows.f03.guestPreviewNote}</p>
  </div>;
  return <SignedMoney {...props} />;
}

function SignedMoney(props: F03MoneyProps) {
  const session = useSession();
  const valid = session.phase === "authenticated" && !!session.founderId && !session.hydrating &&
    !session.practiceMode && session.authToken === props.authToken;
  const { selectLanguage, generation, founderId } = session;
  const needsExplicit = () => {
    const recovery = recoveryVisits.get(selectLanguage);
    return valid && recovery?.generation === generation && recovery.owner === founderId;
  };
  const rememberContextHold = useCallback(() => {
    if (valid && founderId) recoveryVisits.set(selectLanguage, { generation, owner: founderId });
  }, [valid, founderId, generation, selectLanguage]);
  const { business_category, economic_archetype, unit_label } = props.domainPack;
  const accountScope = JSON.stringify([generation, founderId, props.authToken, valid, business_category, economic_archetype, unit_label]);
  return <SignedMoneyLanes key={accountScope} {...props} hideAmounts={props.hideAmounts || session.hideAmounts}
    reviewAllowed={valid} needsExplicit={needsExplicit} rememberContextHold={rememberContextHold} />;
}

type MoneyLane = Readonly<{ kind: "standard" | "recorded"; revision: number }>;
const alwaysCurrent = () => true;

function SignedMoneyLanes(props: F03MoneyProps & {
  reviewAllowed: boolean; needsExplicit: () => boolean; rememberContextHold: () => void;
}) {
  const [lane, setLane] = useState<MoneyLane>({ kind: "standard", revision: 0 });
  const stamp = useMemo(() => ({ lane, open: props.reviewAllowed && !props.hideAmounts }),
    [lane, props.reviewAllowed, props.hideAmounts]);
  const current = useRef<typeof stamp | null>(stamp);
  useLayoutEffect(() => {
    current.current = stamp;
    return () => { if (current.current === stamp) current.current = null; };
  }, [stamp]);
  const isLaneCurrent = useCallback(() => stamp.open && current.current === stamp, [stamp]);
  const choose = (kind: MoneyLane["kind"]) => {
    if (!isLaneCurrent() || lane.kind === kind) return;
    // Retire before React commits so retained controls cannot dispatch in the same turn.
    current.current = null;
    setLane({ kind, revision: lane.revision + 1 });
  };
  if (props.hideAmounts || !props.reviewAllowed || !props.authToken) {
    return <p role="status">{pickDisplayText(props.language,props.hideAmounts?"hidden":"review",props.hideAmounts ? previewCopy.hidden : previewCopy.review,beta.previewCopy)}</p>;
  }
  return <>
    {fictionalFinance&&<div role="note" data-testid="f03-demo-scope" className="space-y-2 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3"><p>{pickLocalized(props.language,fictionalFinanceCopy.scope)}</p><p>{pickLocalized(props.language,fictionalFinanceCopy.supported)}</p></div>}
    {props.reviewAllowed && !props.hideAmounts && (lane.kind === "standard"
      ? <button type="button" data-testid="f03-use-recorded-unit"
          className="min-h-[48px] rounded-xl border px-3 font-semibold" onClick={() => choose("recorded")}>
          {fictionalFinance?pickLocalized(props.language,{en:"Enter a fictional retail estimate",te:"ఊహాత్మక కిరాణా లెక్క ఇవ్వండి",hi:"काल्पनिक किराना हिसाब भरें"}):pickDisplayText(props.language,"useRecorded",unitCopy.useRecorded,beta.unitCopy)}
        </button>
      : <button type="button" data-testid="f03-return-standard-unit"
          className="min-h-[48px] rounded-xl border px-3 font-semibold" onClick={() => choose("standard")}>
          {pickDisplayText(props.language,"standard",unitCopy.standard,beta.unitCopy)}
        </button>)}
    {lane.kind === "standard"
      ? <ProfitExample key={props.language+":"+lane.revision} language={props.language} t={props.t} token={props.authToken} isCurrent={isLaneCurrent}/>
      : <RecordedMoneyVisit key={lane.revision} {...props} isVisitCurrent={isLaneCurrent} />}
  </>;
}

function RecordedMoneyVisit(props: F03MoneyProps & { rememberContextHold: () => void; isVisitCurrent: () => boolean }) {
  const { authToken, domainPack, language, onReviewPlan, isVisitCurrent } = props;
  const [state, setState] = useState<{ phase: "checking" | "held" } | { phase: "ready"; unit: RecordedUnit }>({ phase: "checking" });
  const currentRead = useRef<object | null>(null);
  const oneRead = useRef<Promise<ReviewedBusinessProfileBasis> | null>(null);
  useLayoutEffect(() => {
    if (!authToken) return;
    const lease = {};
    currentRead.current = lease;
    // React's development effect replay is not a new owner visit. Retain the
    // same read promise, never its retired subscriber or any previous visit.
    oneRead.current ??= apiClient.getReviewedProfileBasis(authToken);
    void oneRead.current.then(result => {
      if (!isVisitCurrent() || currentRead.current !== lease) return;
      const unit = recordedUnit(result, domainPack);
      setState(unit ? { phase: "ready", unit } : { phase: "held" });
    }, () => {
      if (isVisitCurrent() && currentRead.current === lease) setState({ phase: "held" });
    });
    return () => { if (currentRead.current === lease) currentRead.current = null; };
  // The keyed owner visit remounts on every identity and relevant pack-basis change.
  }, [authToken, isVisitCurrent]);
  if (state.phase === "ready") return <MoneyView {...props} key={state.unit.profile_basis.version} reviewAllowed recorded={state.unit} startsExplicit rememberContextHold={undefined} />;
  const lease = currentRead.current;
  if (state.phase === "checking") return <p role="status" data-testid="f03-unit-checking">{pickDisplayText(language,"checking",unitCopy.checking,beta.unitCopy)}</p>;
  return <div data-testid="f03-flow">
    <section data-testid="f03-context-review" role="status" className="space-y-2 rounded-2xl border border-accent bg-surfaceRaised p-4">
      <h1 className="text-base font-bold">{pickDisplayText(language,"title",contextCopy.title,beta.contextCopy)}</h1>
      <p data-testid="f03-recorded-unit-held">{pickDisplayText(language,"missing",unitCopy.missing,beta.unitCopy)}</p>
      <p>{pickDisplayText(language,"steps",contextCopy.steps,beta.contextCopy)}</p>
      {onReviewPlan && <button type="button" data-testid="f03-review-plan" className="min-h-[48px] rounded-xl bg-primary px-4 py-2 font-bold text-primaryInk"
        onClick={() => {
          if (!isVisitCurrent() || !lease || currentRead.current !== lease) return;
          currentRead.current = null;
          onReviewPlan();
        }}>{pickDisplayText(language,"plan",contextCopy.plan,beta.contextCopy)}</button>}
    </section>
  </div>;
}

function MoneyView({
  t,
  language,
  silentMode,
  hideAmounts,
  authToken,
  domainPack,
  sliceFlags,
  businessLimitInr,
  dailyHours,
  onCaptionUpdate,
  onReviewPlan,
  reviewAllowed,
  startsExplicit,
  rememberContextHold,
  recorded,
  isVisitCurrent = alwaysCurrent,
}: F03MoneyProps & { reviewAllowed: boolean; startsExplicit?: boolean; rememberContextHold?: () => void; recorded?: RecordedUnit; isVisitCurrent?: () => boolean }) {
  const unitLabel = recorded?.unit_label ?? domainPack.unit_labels[language] ?? domainPack.unit_label;
  const unitText = (key: keyof typeof unitCopy) => pickDisplayText(language,key,unitCopy[key],beta.unitCopy);
  const [unitDraft, setUnitDraft] = useState<UnitDraft>(newUnitDraft);
  const teachBackEnabled = sliceFlags.ENABLE_TEACH_BACK !== false;

  const [contextMode, setContextMode] = useState<ContextReviewMode>(() => startsExplicit ? "explicit" : "automatic");
  const contextAuthority = useRef<ContextReviewMode>(contextMode);
  const reviewRevision = useRef(0);
  const [review, setReview] = useState<{ scope: object; result: WhatIfPreviewResponse; revision: number } | null>(null);
  const [ack, setAck] = useState<{ key: string; id: string } | null>(null);
  const [pairAnchor, setPairAnchor] = useState<WhatIfPreviewResponse | null>(null);
  const pairHeld = useRef<WhatIfPreviewResponse | null>(null);
  const used = useRef(new Set<string>());
  const saveLock = useRef(false);
  const [saving, setSaving] = useState(false);
  const uncertain = useRef(new Set<string>());
  const acknowledged = useRef(new Set<string>());
  const issued = useRef<WhatIfPreviewResponse | null>(null);
  const active = useRef<object | null>(null);
  const [loadingWhatIf, setLoadingWhatIf] = useState(false);
  const [whatIfError, setWhatIfError] = useState<string | null>(null);
  const [historyState,setHistoryState]=useState<ReturnType<typeof checkedRows>|null>(null);
  const scenarios=historyState?.rows??[];
  const [savedNotice, setSavedNotice] = useState("");
  const [teachBackState, setTeachBackState] = useState<
    "idle" | "correct" | "wrong" | "skipped" | "simpler"
  >("idle");
  const [teachBackFeedbackLive, setTeachBackFeedbackLive] = useState<string | null>(null);
  const teachBackSequence=useRef(0);
  const whatIfAbortRef = useRef<AbortController | null>(null);
  const previewPending = useRef<AbortController | null>(null);

  const loadScenarios = useCallback(async () => {
    if (!isVisitCurrent()) return;
    if (!authToken || !reviewAllowed || hideAmounts) {
      setHistoryState(null);
      return;
    }
    const current=active.current;
    try {
      const result=checkedRows(await apiClient.listFinancialScenarios(authToken));
      if (isVisitCurrent() && current === active.current && current !== null) setHistoryState(result);
    } catch {
      if(isVisitCurrent()&&current===active.current&&current!==null)setHistoryState({rows:[],partial:true});
    }
  }, [authToken, reviewAllowed, hideAmounts, isVisitCurrent]);

  const body = useMemo<WhatIfRequest|null>(()=>recorded?authoredBody(unitDraft,recorded,language):null,[unitDraft,recorded,language]);
  const scope = useMemo(() => ({}), [body, authToken, reviewAllowed, hideAmounts, businessLimitInr, dailyHours, recorded, unitDraft]);
  const allowed = !!authToken && reviewAllowed && !hideAmounts;
  const liveResult = allowed && contextMode !== "held" && review?.scope === scope ? review.result : null;
  useLayoutEffect(() => {
    active.current = allowed ? scope : null;
    return () => { active.current = null; issued.current = null; pairHeld.current = null; whatIfAbortRef.current?.abort(); };
  }, [allowed, scope]);
  const markContextHold = useCallback(() => {
    if (!isVisitCurrent() || !allowed || active.current !== scope || contextAuthority.current === "held") return;
    contextAuthority.current = "held";
    issued.current = null;
    pairHeld.current = null;
    whatIfAbortRef.current?.abort();
    rememberContextHold?.();
    setContextMode("held");
    setPairAnchor(null);
    setReview(null);
    setAck(null);
    setLoadingWhatIf(false);
    setWhatIfError(null);
    setSavedNotice("");
    setTeachBackState("idle");
    setTeachBackFeedbackLive(null);
  }, [allowed, scope, rememberContextHold, isVisitCurrent]);
  function editUnitDraft(change: Partial<UnitDraft>) {
    if (!isVisitCurrent() || !recorded || active.current !== scope || contextAuthority.current === "held") return;
    active.current = null; issued.current = null; pairHeld.current = null;
    whatIfAbortRef.current?.abort();
    setPairAnchor(null); setReview(null); setAck(null); setSavedNotice("");
    setTeachBackState("idle"); setTeachBackFeedbackLive(null);
    setUnitDraft({ ...unitDraft, ...change });
  }
  const runPreview = useCallback(async (explicit = false) => {
    if (!recorded || !isVisitCurrent() || !body?.expected_profile_basis || !authToken || !allowed || active.current !== scope || contextAuthority.current === "held" ||
        (contextAuthority.current === "explicit" && !explicit)) return;
    if (previewPending.current && !previewPending.current.signal.aborted) return;
    whatIfAbortRef.current?.abort();
    const ctrl = new AbortController();
    previewPending.current = ctrl;
    whatIfAbortRef.current = ctrl;
    issued.current = null; pairHeld.current = null; setPairAnchor(null);
    setLoadingWhatIf(true); setReview(null); setWhatIfError(null); setSavedNotice("");
    try {
      const result = await apiClient.previewWhatIf(body, authToken, ctrl.signal);
      if (!isVisitCurrent() || active.current !== scope || whatIfAbortRef.current !== ctrl || ctrl.signal.aborted) return;
      if (result.saved !== false || "scenario_id" in result) throw Error("Unexpected saved result");
      if (recorded && (!result.review_key || result.unit_label !== recorded.unit_label ||
          result.business_category !== recorded.business_category || result.economic_archetype !== recorded.economic_archetype)) {
        markContextHold();
        return;
      }
      issued.current = result;
      setReview({ scope, result, revision: ++reviewRevision.current });
    } catch (err) {
      if (isVisitCurrent() && active.current === scope && !ctrl.signal.aborted) {
        if (requiresPlanReview(err)) markContextHold();
        else if(fictionalFinance && err instanceof ApiError && err.code==="FICTIONAL_FINANCE_SCOPE_UNAVAILABLE")setWhatIfError(pickLocalized(language,fictionalFinanceCopy.supported));
        else setWhatIfError(t.flows.f03.calcError);
      }
    } finally {
      if (previewPending.current === ctrl) previewPending.current = null;
      if (isVisitCurrent() && active.current === scope && !ctrl.signal.aborted) setLoadingWhatIf(false);
    }
  }, [authToken, allowed, scope, body, recorded, markContextHold, isVisitCurrent, t.flows.f03.calcError, language]);

  async function saveReviewed() {
    const key = liveResult?.review_key;
    if (!recorded || !isVisitCurrent() || !body?.expected_profile_basis || !authToken || !key || contextAuthority.current === "held" || pairHeld.current === liveResult ||
      issued.current !== liveResult || active.current !== scope || review?.scope !== scope ||
      whatIfAbortRef.current?.signal.aborted || saveLock.current || used.current.has(key)) return;
    saveLock.current = true; used.current.add(key); setSaving(true);
    try {
      const saved = await apiClient.runWhatIf(body, authToken, undefined, key);
      if (!saved?.scenario_id) throw Error("Save not confirmed");
      if (recorded && (saved.unit_label !== recorded.unit_label || saved.business_category !== recorded.business_category ||
          saved.economic_archetype !== recorded.economic_archetype)) {
        if (active.current === scope && issued.current === liveResult) markContextHold();
        return;
      }
      acknowledged.current.add(key);
      if (!isVisitCurrent() || active.current !== scope || issued.current !== liveResult) return;
      setAck({ key, id: saved.scenario_id }); setSavedNotice(t.flows.f03.savedNotice);
      void loadScenarios();
    } catch (err) {
      if (requiresPlanReview(err)) {
        used.current.delete(key);
        if (active.current === scope && issued.current === liveResult) markContextHold();
      } else uncertain.current.add(key);
    } finally { saveLock.current = false; setSaving(false); }
  }

  // Register directly editable My Money fields in VoiceFieldContext
  useRegisterVoiceFields("f03_money",{screenId:"f03_money",priority:10,fields:[],getFieldRevisions:()=>({}),applyVoiceUpdates:updates=>({applied:[],skipped:Object.keys(updates)})});

  useEffect(() => {
    const auto = allowed && contextAuthority.current === "automatic";
    setLoadingWhatIf(auto); setWhatIfError(null); setSavedNotice(""); setAck(null); setReview(null);
    if (!auto) return;
    const timer = setTimeout(() => void runPreview(), 180);
    return () => clearTimeout(timer);
  }, [allowed, runPreview]);
  useEffect(() => { if (allowed) void loadScenarios(); }, [allowed, loadScenarios]);


  async function handleTeachBack(
    action: "answer" | "skip" | "explain_simpler",
    selectedOption?: string,
  ) {
    if (!isVisitCurrent()) return;
    const selectedFictional=fictionalFinance&&!!recorded;
    const bound=()=>isVisitCurrent()&&active.current===scope&&issued.current===liveResult&&
      !!liveResult?.review_key&&ack?.key===liveResult.review_key;
    if(selectedFictional&&!bound())return;
    const seq=++teachBackSequence.current;
    const expected=action==="answer"&&selectedOption==="liability";
    const show=()=>setTeachBackState(action==="skip"?"skipped":action==="explain_simpler"?"simpler":expected?"correct":"wrong");
    setTeachBackFeedbackLive(null);
    if(selectedFictional)setTeachBackState("idle");else show();
    if(authToken&&bound()){
      try{
        const res=await apiClient.submitTeachBack({scenario_id:ack!.id,business_category:domainPack.business_category,action,selected_option:selectedOption},authToken);
        if(!bound()||teachBackSequence.current!==seq)return;
        if(selectedFictional&&(res.understood!==expected||res.blocked!==false||res.can_continue!==true))throw Error("Unconfirmed fictional learning answer");
        show();
        setTeachBackFeedbackLive(pickLocalized(language,{te:res.explanation_te,hi:res.explanation_hi,en:res.explanation_en}));
      }catch{
        if(!bound()||teachBackSequence.current!==seq)return;
        if(selectedFictional){setTeachBackState("simpler");setTeachBackFeedbackLive(pickLocalized(language,fictionalFinanceCopy.unavailable));}
        else setTeachBackFeedbackLive(null);
      }
    }
  }

  const isAuth = Boolean(authToken);
  const showServerError = isAuth && Boolean(whatIfError) && !liveResult;
  const showServerLoading = isAuth && !liveResult && !whatIfError && (contextMode === "automatic" || loadingWhatIf);
  const showFreshPreview = isAuth && contextMode === "explicit" && !liveResult && !whatIfError && !loadingWhatIf && !!body;
  const showCalculation = !!liveResult;
  const contextText = (key: keyof typeof contextCopy) => pickDisplayText(language,key,contextCopy[key],beta.contextCopy);

  const profitNumeric = Number(liveResult?.actual_profit_inr ?? 0);
  const profitDisplay = formatInr(liveResult?.actual_profit_inr, { hideAmounts });
  const cashDisplay = formatInr(liveResult?.cash_on_hand_inr, { hideAmounts });
  const zeroGuardTriggered = Boolean(liveResult?.zero_hour_guard_triggered);
  const hourlyDisplay = zeroGuardTriggered || liveResult?.hourly_earnings_inr == null
    ? t.flows.f03.zeroHours
    : `${formatInr(liveResult.hourly_earnings_inr, { hideAmounts })}${t.flows.f03.perHourSuffix}`;
  const breakdownLine = hideAmounts
    ? t.home.summaryVoiceMasked
    : liveResult
      ? interpolate(t.flows.f03.salesCostBreakdown, {
          revenue: liveResult.revenue_inr.replace(/\.00$/, ""),
          cost: liveResult.total_operating_cost_inr.replace(/\.00$/, ""),
          unitCost: liveResult.effective_unit_ingredient_cost_inr.replace(/\.00$/, ""),
          unit: unitLabel,
        })
      : "";
  const spokenSummary = hideAmounts
    ? t.home.summaryVoiceMasked
    : recorded ? unitText("estimate")
    : liveResult
      ? pickLocalized(language, {
          te: liveResult.explanation_te,
          hi: liveResult.explanation_hi,
          en: liveResult.explanation_en,
        })
      : t.cards.f03.desc;

  const teachBackPromptText =
    isAuth && liveResult && liveResult.teach_back_prompt_en
      ? pickLocalized(language, {
          te: liveResult.teach_back_prompt_te,
          hi: liveResult.teach_back_prompt_hi,
          en: liveResult.teach_back_prompt_en,
        })
      : interpolate(t.flows.f03.teachBackQuestion, { unit: unitLabel });

  const estimateIsCurrent = () => {
    const key = liveResult?.review_key;
    return !hasFactors(unitDraft.factors) && !!recorded && !!body && body.expected_profile_basis?.profile_id === recorded.profile_basis.profile_id &&
      body.expected_profile_basis?.version === recorded.profile_basis.version &&
      !!liveResult && liveResult.saved === false && !("scenario_id" in liveResult) &&
      liveResult.unit_label === recorded.unit_label && liveResult.business_category === recorded.business_category &&
      liveResult.economic_archetype === recorded.economic_archetype &&
      typeof key === "string" && key.length === 64 && /^[0-9a-f]{64}$/.test(key) &&
      review?.scope === scope && review.result === liveResult && isVisitCurrent() &&
      active.current === scope && issued.current === liveResult && contextAuthority.current !== "held" &&
      pairHeld.current !== liveResult && pairAnchor !== liveResult && !saveLock.current &&
      !used.current.has(key) && !acknowledged.current.has(key) && !uncertain.current.has(key);
  };
  const estimatePaise = estimateIsCurrent() ? reviewedCapitalPaise(liveResult?.working_capital_needed_inr) : null;
  const reusableOriginalEstimate=useMemo(()=>body&&liveResult&&recorded?{
    request:body,result:liveResult,lease:{identity:liveResult,isCurrent:estimateIsCurrent},
  }:undefined,[body,liveResult,recorded,scope,pairAnchor]);
  const estimateReference=estimatePaise!==null&&liveResult
    ? {paise:estimatePaise,source:liveResult,isCurrent:estimateIsCurrent,reviewedUnitEstimate:reusableOriginalEstimate}:undefined;

  if (isAuth && !allowed) return <p role="status">{pickDisplayText(language,hideAmounts?"hidden":"review",hideAmounts ? previewCopy.hidden : previewCopy.review,beta.previewCopy)}</p>;

  if (isAuth && contextMode === "held") {
    return <div data-testid="f03-flow">
      <section data-testid="f03-context-review" role="status" className="space-y-2 rounded-2xl border border-accent bg-surfaceRaised p-4">
        <h1 className="text-base font-bold">{contextText("title")}</h1>
        <p>{contextText("reason")}</p>
        <p>{contextText("steps")}</p>
        {onReviewPlan && <button type="button" data-testid="f03-review-plan" className="min-h-[48px] rounded-xl bg-primary px-4 py-2 font-bold text-primaryInk"
          onClick={() => {
            if (!isVisitCurrent() || active.current !== scope || contextAuthority.current !== "held") return;
            active.current = null;
            onReviewPlan();
          }}>{contextText("plan")}</button>}
      </section>
    </div>;
  }

  return (
    <div className="space-y-4 tabular-nums" data-testid="f03-flow">
      {/* Uncrushed 360px Header Row: Title | Listen */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
            <Calculator className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold text-ink">{t.cards.f03.title}</h1>
            <p className="text-sm text-inkMuted">{t.cards.f03.desc}</p>
          </div>
        </div>
        <ListenPill
          variant="icon"
          text={spokenSummary}
          ariaLabel={`${t.repeatAudio}: ${t.cards.f03.title}`}
          language={language}
          silentMode={silentMode}
          hideAmounts={hideAmounts}
          onSpoken={onCaptionUpdate}
        />
      </div>

      {!authToken && (
        <div
          role="status"
          data-testid="f03-guest-note"
          className="rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-medium text-inkMuted"
        >
          {t.flows.f03.guestPreviewNote}
        </div>
      )}

      {liveResult && !(liveResult.review_key && used.current.has(liveResult.review_key)) && <p role="status" data-testid="f03-unsaved">
        {pickDisplayText(language,"unsaved",previewCopy.unsaved,beta.previewCopy)} {!liveResult.review_key && pickDisplayText(language,"review",previewCopy.review,beta.previewCopy)}
      </p>}
      {liveResult?.review_key && acknowledged.current.has(liveResult.review_key) && ack?.key !== liveResult.review_key && (
        <button type="button" className="min-h-[48px] min-w-[48px] px-3" onClick={() => void loadScenarios()}>{pickDisplayText(language,"history",previewCopy.history,beta.previewCopy)}</button>
      )}
      {liveResult?.review_key && uncertain.current.has(liveResult.review_key) && <div role="status">
        {pickDisplayText(language,"uncertain",previewCopy.uncertain,beta.previewCopy)}
        <button type="button" className="min-h-[48px] px-3" onClick={() => void loadScenarios()}>{pickDisplayText(language,"history",previewCopy.history,beta.previewCopy)}</button>
      </div>}
      {!hasFactors(unitDraft.factors) && recorded && authToken && liveResult?.review_key && pairAnchor !== liveResult &&
        <FirstLotCeilingCheck key={language + ":" + liveResult.review_key + ":" + review?.revision} estimate={estimateReference}
          basis={recorded.profile_basis} token={authToken} language={language} onPlan={onReviewPlan}
          isCurrent={() => isVisitCurrent() && active.current === scope && issued.current === liveResult &&
            contextAuthority.current !== "held" && pairHeld.current !== liveResult} />}
      {liveResult?.review_key && authToken && body && !(fictionalFinance&&used.current.has(liveResult.review_key)) && (pairAnchor === liveResult
        ? <QuantityPair body={body} base={liveResult} token={authToken} language={language}
            quantityLimit={numberLimits.maxQuantity} quantityFits={q=>!!recorded&&authoredBody({...unitDraft,units:String(q)},recorded,language)!==null}
            isCurrent={() => isVisitCurrent() && active.current === scope && contextAuthority.current !== "held" &&
              issued.current === liveResult && pairHeld.current === liveResult}
            onContextHold={markContextHold}
            close={() => {
              if (!isVisitCurrent() || active.current !== scope || issued.current !== liveResult || pairHeld.current !== liveResult) return;
              issued.current = null; pairHeld.current = null; setPairAnchor(null);
              setReview(null);
            }}
            choose={quantity => {
              if (!isVisitCurrent() || active.current !== scope || issued.current !== liveResult || pairHeld.current !== liveResult) return;
              issued.current = null; pairHeld.current = null; setPairAnchor(null); setReview(null);
              editUnitDraft({ units: String(quantity), confirmed: false });
            }} />
        : <button type="button" className="min-h-[48px] rounded-xl border px-3 font-semibold" data-testid="f03-open-pair"
            disabled={saving} onClick={() => {
              if (!isVisitCurrent() || active.current !== scope || issued.current !== liveResult || saveLock.current || pairHeld.current === liveResult) return;
              pairHeld.current = liveResult; setPairAnchor(liveResult);
            }}>{pickDisplayText(language,"open",pairCopy.open,beta.pairCopy)}</button>)}
      {savedNotice && (
        <div role="status" className="text-sm font-bold text-primary">
          {savedNotice}
        </div>
      )}

      {showFreshPreview && <div data-testid="f03-fresh-preview" role="status" className="space-y-2 rounded-2xl border border-borderSubtle p-4">
        <p>{recorded ? unitText("estimate") : contextText("fresh")}</p>
        <button type="button" data-testid="f03-preview-current" onClick={() => { if (!issued.current) void runPreview(true); }}
          className="min-h-[48px] rounded-xl bg-primary px-4 py-2 font-bold text-primaryInk">{contextText("preview")}</button>
      </div>}

      {showServerLoading && (
        <div
          role="status"
          data-testid="f03-loading"
          className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-4 text-sm font-bold text-inkMuted"
        >
          {t.flows.f03.loadingCalc}
        </div>
      )}

      {(showServerError || (isAuth && whatIfError && liveResult)) && (
        <div
          role="alert"
          data-testid="f03-error"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-danger bg-dangerSoft p-4 text-sm font-bold text-dangerInk"
        >
          <span>{whatIfError}</span>
          <button
            type="button"
            data-testid="f03-retry-btn"
            onClick={() => void runPreview(true)}
            className="min-h-[48px] rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
          >
            {t.flows.f03.retryBtn}
          </button>
        </div>
      )}

      {/* Verified KPIs — NEVER blanked during updates */}
      {body&&recorded&&liveResult&&!hideAmounts&&<ScenarioEffectNotice language={language} body={body} result={liveResult} archetype={recorded.economic_archetype}/>}
      {showCalculation && !showServerLoading && !showServerError && (
        <section className="space-y-3">
          <div className="rounded-2xl border-2 border-primary bg-surfaceRaised p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-primary">{recorded ? unitText("projectedProfit") : t.flows.f03.profitLabel}</div>
              {loadingWhatIf && (
                <span className="rounded-full bg-surfaceSubtle px-2.5 py-0.5 text-sm font-semibold text-inkMuted">
                  {t.flows.f03.updatingBadge}
                </span>
              )}
            </div>
            <div
              data-testid="f03-actual-profit"
              data-amount="true"
              className={`mt-1 text-3xl font-extrabold tabular-nums ${
                profitNumeric < 0 ? "text-danger" : "text-primary"
              }`}
            >
              {profitDisplay}
            </div>
            {breakdownLine && (
              <p className="mt-1 text-sm tabular-nums text-inkMuted">{breakdownLine}</p>
            )}
            {isAuth && liveResult && !hideAmounts && (
              <p data-testid="f03-server-explanation" className="mt-2 text-sm font-medium text-ink">
                {spokenSummary}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
              <div className="text-sm font-semibold text-inkMuted">{recorded ? unitText("projectedCash") : t.flows.f03.cashLabel}</div>
              <div
                data-testid="f03-cash-on-hand"
                data-amount="true"
                className="mt-1 text-2xl font-extrabold tabular-nums text-ink"
              >
                {cashDisplay}
              </div>
            </div>

            <div className="rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
              <div className="text-sm font-semibold text-inkMuted">
                {interpolate(t.flows.f03.hourlyWithHours, {
                  label: t.flows.f03.hourlyPayLabel,
                  hours: body?.founder_hours_per_day ?? "",
                })}
              </div>
              <div
                data-testid="f03-hourly-pay"
                data-amount="true"
                className="mt-1 text-2xl font-extrabold tabular-nums text-ink"
              >
                {hourlyDisplay}
              </div>
              <p className="mt-1 text-sm text-inkMuted">{t.flows.f03.labourValueDesc}</p>
            </div>
          </div>

          {isAuth && liveResult && (
            <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-semibold tabular-nums text-ink">
              {t.flows.f03.shockPreviewLabel}:{" "}
              <span data-testid="f03-shock-profit" className="text-primary">
                {formatInr(liveResult.shocked_plus_20_profit_inr, { hideAmounts })}
              </span>
            </div>
          )}
        </section>
      )}

      {recorded && <section data-testid="f03-recorded-unit-entry" className="space-y-3 rounded-2xl border border-borderStrong bg-surfaceRaised p-4">
        <h2 className="text-base font-bold">{unitText("title")}</h2>
        <p>{unitText("unit")} <span data-testid="f03-recorded-unit" className="whitespace-pre-wrap">{unitLabel}</span></p>
        <div className="grid gap-3 sm:grid-cols-2">
          {inputFields.map(field => <label key={field} className="block text-sm font-bold">
            {unitText(field)}
            <input type="text" inputMode={field === "units" ? "numeric" : "decimal"} autoComplete="off"
              data-testid={"f03-unit-" + field} maxLength={numberLimits.maxTokenLength} value={unitDraft[field]}
              className="block min-h-[48px] w-full rounded-xl border px-3 py-2"
              onChange={event => editUnitDraft({ [field]: event.currentTarget.value, confirmed: false })} />
          </label>)}
        </div>
        <ScenarioFactors language={language} draft={unitDraft.factors} edit={factors=>editUnitDraft({factors,confirmed:false})}/>
        <label className="flex min-h-[48px] items-center gap-2">
          <input type="checkbox" data-testid="f03-unit-assumptions" checked={unitDraft.confirmed}
            onChange={event => editUnitDraft({ confirmed: event.currentTarget.checked })} />
          {factorConfirmation(language)}
        </label>
        {!body && <p data-testid="f03-unit-inputs-needed" role="status">{unitText("need")}</p>}
        {fictionalFinance&&liveResult&&<p data-testid="f03-demo-save-note">{pickLocalized(language,fictionalFinanceCopy.save)}</p>}
        {liveResult && <button type="button" data-testid="f03-save-scenario-btn"
          disabled={!liveResult.review_key || pairAnchor === liveResult || saving || used.current.has(liveResult.review_key)}
          className="min-h-[48px] rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk disabled:opacity-50"
          onClick={() => void saveReviewed()}>{t.flows.f03.saveBtn}</button>}
      </section>}

      {/* Optional Teach-Back */}
      {teachBackEnabled && (!recorded || fictionalFinance&&!!ack&&!!liveResult?.review_key&&ack.key===liveResult.review_key) && (
        <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
          <div className="flex items-center gap-2">
            <BookOpenCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <h2 className="text-base font-bold text-ink">{t.flows.f03.teachBackHeading}</h2>
          </div>
          {fictionalFinance&&recorded&&<p data-testid="f03-demo-teach-note">{pickLocalized(language,fictionalFinanceCopy.teach)}</p>}
          <p className="text-sm font-medium text-ink">{teachBackPromptText}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="tb-answer-liability"
              onClick={() => void handleTeachBack("answer", "liability")}
              className="min-h-[48px] flex-1 rounded-xl border border-primary bg-primarySoft px-3.5 py-2 text-sm font-bold text-primary"
            >
              {t.flows.f03.tbLiabilityBtn}
            </button>
            <button
              type="button"
              data-testid="tb-answer-wrong-profit"
              onClick={() => void handleTeachBack("answer", "profit")}
              className="min-h-[48px] flex-1 rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2 text-sm font-bold text-ink"
            >
              {t.flows.f03.tbProfitBtn}
            </button>
            <button
              type="button"
              onClick={() => void handleTeachBack("explain_simpler")}
              className="inline-flex min-h-[48px] items-center gap-1 rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2 text-sm font-bold text-ink"
            >
              <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.flows.f03.tbSimplerBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleTeachBack("skip")}
              className="min-h-[48px] rounded-xl border border-borderSubtle bg-surfaceRaised px-3.5 py-2 text-sm font-semibold text-inkMuted"
            >
              {t.flows.f03.tbSkipBtn}
            </button>
          </div>

          {teachBackState !== "idle" && (
            <div
              role="status"
              data-testid="teach-back-feedback"
              className="rounded-xl border border-primary bg-primarySoft px-3.5 py-2.5 text-sm font-semibold text-ink"
            >
              {teachBackFeedbackLive ??
                (teachBackState === "correct"
                  ? t.flows.f03.tbCorrectFeedback
                  : teachBackState === "skipped"
                    ? t.flows.f03.tbSkippedFeedback
                    : t.flows.f03.tbWrongFeedback)}
            </div>
          )}
        </section>
      )}

      {/* Saved Scenarios History */}
      {historyState?.partial&&<p role="status">{partialCopy[language]}</p>}
      {authToken && scenarios.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
          <h2 className="text-sm font-bold text-inkMuted">{t.flows.f03.savedScenariosHeading}</h2>
          <ul className="space-y-2">
            {scenarios.slice(0, 3).map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm"
              >
                <span className="font-bold text-ink">{s.name}</span>
                {s.amount!==null&&<span className="font-extrabold tabular-nums text-primary">{formatInr(s.amount,{hideAmounts})}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
