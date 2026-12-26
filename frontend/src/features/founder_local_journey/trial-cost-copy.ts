import type { CanvasLocale } from "../founder_canvas/model";
import type { PurchaseField, TrialCostNext } from "./reviewed-cost-line";

type Copy = Readonly<{
  open: string; close: string; help: string; fields: Readonly<Record<PurchaseField, string>>;
  check: string; use: string; noSpendAction: string; unavailable: string; invalid: string; quote: string; accepted: string;
  priced: string; tax: string; freight: string; landed: string; reviewedDate: string; source: string; checkDay: string; validThrough: string;
  estimate: string; cash: string; unknown: string; totalUnverified: string;
  next: Readonly<Record<TrialCostNext, string>>;
}>;
export const trialCostCopy: Readonly<Record<CanvasLocale, Copy>> = {
  en: {
    open: "Check one purchase cost", close: "Close purchase cost check",
    help: "Describe one thing you would buy for this trial. Give the supplier’s delivery area, not a home address or the place your buyer will receive your offer.",
    fields: { item: "What would you buy?", spec: "Exact size, type or grade", unit: "Purchase unit (e.g. carton)", quantity: "Number of purchase units", delivery: "Where must the supplier deliver?" },
    check: "Check for a matching written quote", use: "Use this one cost line in the check",
    noSpendAction: "Set up a no-spend test", unavailable: "No independently reviewed quote is available for this purchase.", invalid: "Give an item, its exact type, the purchase unit and count, and the supplier’s delivery area. Leave out private details.",
    quote: "Comparable written quote for this line only", accepted: "Accepted for this check only",
    priced: "Goods", tax: "Tax added", freight: "Delivery added", landed: "Delivered cost for this line",
    reviewedDate: "Source reviewed on", source: "Source reference", checkDay: "Checked for", validThrough: "Quote valid through", estimate: "Your whole-batch estimate (not verified)", cash: "Business cash you reported",
    unknown: "Not confirmed", totalUnverified: "The whole batch has no quote-backed total. Don’t add this line to your estimate unless you know it isn’t already included.",
    next: {
      noSpend: "Keep this trial no-spend. A quote is not needed to take that step.",
      checkResource: "Find out whether you have the tool or help before planning a purchase.",
      smallerBatch: "Reduce the batch or make more time before you consider spending.",
      needTime: "Confirm the batch size and the time it would take before committing money.",
      needPurchaseScope: "Set the day you want to check in your trial details before comparing a quote.",
      needQuote: "Get one written quote for the exact purchase lot, including tax, delivery and its valid dates. Until then, test without spending.",
      needCash: "Confirm how much business cash is available before comparing the remaining costs.",
      lineExceedsCash: "Wait or change the purchase lot: this line alone is above the business cash you reported.",
      assumptionExceedsCash: "Reduce the batch or pause: even your current estimate is above the business cash you reported.",
      checkRemainingCosts: "This line alone fits the cash you reported. Check the remaining costs before deciding whether the whole batch fits.",
    },
  },
  te: {
    open: "కొనాల్సిన ఒక వస్తువు ఖర్చు చూడండి", close: "ఈ ఖర్చు తనిఖీని మూసేయండి",
    help: "ఈ ప్రయత్నం కోసం కొనాల్సిన ఒక వస్తువు వివరాలు చెప్పండి. సరఫరాదారు అందించాల్సిన ప్రాంతం మాత్రమే రాయండి. ఇంటి చిరునామా లేదా మీ కొనుగోలుదారు ఉన్న ప్రాంతం కాదు.",
    fields: { item: "ఏం కొనాలి?", spec: "కచ్చితమైన సైజు, రకం లేదా గ్రేడ్", unit: "కొనే కొలత (ఉదా. పెట్టె)", quantity: "ఎన్ని కొనాలి?", delivery: "సరఫరాదారు ఏ ప్రాంతానికి అందించాలి?" },
    check: "సరిపడే రాతపూర్వక ధర ఉందో చూడండి", use: "ఈ ఒక్క ఖర్చును తనిఖీలో తీసుకోండి",
    noSpendAction: "ఖర్చు లేని పరీక్షకు మారండి", unavailable: "స్వతంత్రంగా తనిఖీ చేసిన సరిపడే ధర వివరాలు ఇక్కడ లేవు.", invalid: "వస్తువు, దాని రకం, కొలత, ఎన్ని కావాలో, అందించాల్సిన ప్రాంతం రాయండి. వ్యక్తిగత వివరాలు వద్దు.",
    quote: "ఈ ఒక్క ఖర్చుకు సరిపడే రాతపూర్వక ధర", accepted: "ఈ తనిఖీకి మాత్రమే తీసుకున్నాం",
    priced: "వస్తువు ధర", tax: "అదనపు పన్ను", freight: "అదనపు రవాణా", landed: "అందించే వరకు ఈ వస్తువు ఖర్చు",
    reviewedDate: "ఆధారం తనిఖీ చేసిన రోజు", source: "ఆధారం గుర్తింపు", checkDay: "చూసిన తేదీ", validThrough: "ధర వర్తించే చివరి తేదీ", estimate: "మొత్తం బ్యాచ్‌కు మీ అంచనా (నిర్ధారించలేదు)", cash: "మీరు చెప్పిన వ్యాపార డబ్బు",
    unknown: "నిర్ధారించలేదు", totalUnverified: "మొత్తం బ్యాచ్‌కు నిర్ధారించిన ధర లేదు. ఈ ఖర్చు మీ అంచనాలో లేదని తెలిస్తేనే దాన్ని కలపండి.",
    next: {
      noSpend: "ఖర్చు లేకుండా ఈ ప్రయత్నం చేయండి. దానికి ధర వివరాలు అవసరం లేదు.",
      checkResource: "కొనాలని నిర్ణయించే ముందు కావాల్సిన సాధనం లేదా సాయం ఉందో చూడండి.",
      smallerBatch: "ఖర్చు చేసే ముందు బ్యాచ్ తగ్గించండి లేదా మరికొంత సమయం చూసుకోండి.",
      needTime: "డబ్బు పెట్టే ముందు ఎన్ని చేయగలరో, ఎంత సమయం పడుతుందో నిర్ధారించండి.",
      needPurchaseScope: "ధర పోల్చే ముందు, ప్రయత్నం వివరాల్లో ఏ రోజుకు చూడాలో ఎంచుకోండి.",
      needQuote: "కొనే కచ్చితమైన పరిమాణానికి పన్ను, రవాణా, ధర వర్తించే తేదీలతో రాతపూర్వక ధర అడగండి. అప్పటివరకు ఖర్చు లేకుండా పరీక్షించండి.",
      needCash: "మిగతా ఖర్చులతో పోల్చే ముందు వ్యాపారం కోసం ఎంత డబ్బు ఉందో నిర్ధారించండి.",
      lineExceedsCash: "ఆగండి లేదా కొనే పరిమాణం మార్చండి. ఈ ఒక్క ఖర్చే మీరు చెప్పిన వ్యాపార డబ్బుకంటే ఎక్కువ.",
      assumptionExceedsCash: "బ్యాచ్ తగ్గించండి లేదా ఆగండి. మీ అంచనా కూడా మీరు చెప్పిన వ్యాపార డబ్బుకంటే ఎక్కువ.",
      checkRemainingCosts: "ఈ ఒక్క ఖర్చుకు మీరు చెప్పిన డబ్బు సరిపోతుంది. మొత్తం బ్యాచ్‌కు సరిపోతుందో చెప్పడానికి మిగతా ఖర్చులు చూసుకోండి.",
    },
  },
  hi: {
    open: "एक खरीद की लागत जाँचें", close: "खरीद की जाँच बंद करें",
    help: "इस छोटे परीक्षण के लिए खरीदने वाली एक चीज़ बताइए। सप्लायर को किस इलाके में पहुँचाना है, वह लिखें। घर का पता या अपने ग्राहक का इलाका न लिखें।",
    fields: { item: "क्या खरीदना है?", spec: "सही आकार, प्रकार या ग्रेड", unit: "खरीद की इकाई (जैसे डिब्बा)", quantity: "कितनी इकाइयाँ चाहिए?", delivery: "सप्लायर कहाँ पहुँचाएगा?" },
    check: "मिलता हुआ लिखित भाव जाँचें", use: "जाँच में सिर्फ़ यह खर्च लें",
    noSpendAction: "बिना खर्च वाले परीक्षण पर जाएँ", unavailable: "यहाँ मेल खाने वाला कोई स्वतंत्र रूप से जाँचा गया भाव नहीं है।", invalid: "चीज़, उसका सही प्रकार, इकाई, संख्या और पहुँचाने का इलाका लिखें। निजी जानकारी छोड़ दें।",
    quote: "सिर्फ़ इस खर्च से मेल खाता लिखित भाव", accepted: "सिर्फ़ इस जाँच के लिए लिया गया",
    priced: "सामान की कीमत", tax: "जुड़ा कर", freight: "जुड़ा ढुलाई खर्च", landed: "पहुँचाने तक इस खरीद की लागत",
    reviewedDate: "स्रोत जाँचने की तारीख", source: "स्रोत की पहचान", checkDay: "जिस दिन के लिए जाँचा", validThrough: "भाव इस तारीख तक मान्य", estimate: "पूरे बैच का आपका अंदाज़ा (पक्का नहीं)", cash: "आपने काम के लिए जो रकम बताई",
    unknown: "पक्का नहीं", totalUnverified: "पूरे बैच का खर्च लिखित भाव से पक्का नहीं है। इस खर्च को अपने अंदाज़े में तभी जोड़ें जब वह उसमें पहले से न हो।",
    next: {
      noSpend: "यह छोटा परीक्षण बिना खर्च करें। इसके लिए लिखित भाव ज़रूरी नहीं है।",
      checkResource: "खरीद सोचने से पहले पता करें कि ज़रूरी औज़ार या मदद है या नहीं।",
      smallerBatch: "खर्च करने से पहले बैच छोटा करें या ज़्यादा समय रखें।",
      needTime: "पैसा लगाने से पहले बैच की संख्या और लगने वाला समय तय करें।",
      needPurchaseScope: "भाव मिलाने से पहले अभ्यास के विवरण में जाँच की तारीख चुनें।",
      needQuote: "ठीक इसी खरीद के लिए कर, ढुलाई और मान्य तारीखों वाला लिखित भाव लें। तब तक बिना खर्च के परखें।",
      needCash: "बाकी खर्चों की तुलना से पहले काम के लिए उपलब्ध रकम की पुष्टि करें।",
      lineExceedsCash: "रुकें या खरीद की मात्रा बदलें। यह एक खर्च भी आपके बताए काम के पैसे से ज़्यादा है।",
      assumptionExceedsCash: "बैच छोटा करें या रुकें। आपका अभी का अंदाज़ा भी काम के लिए बताई रकम से ज़्यादा है।",
      checkRemainingCosts: "आपके बताए पैसे से यह एक खर्च निकलता है। पूरे बैच का फैसला करने से पहले बाकी खर्च जाँचें।",
    },
  },
};
