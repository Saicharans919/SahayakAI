import type { CanvasLocale } from "../founder_canvas/model";
import type { CycleChargeRole, CycleChoice, CycleField, CycleIssue, FirstCycleReview } from "./first-cycle-estimate";
type Decision = Extract<FirstCycleReview, {status: "complete"}>["next"];

export const founderQuoteCycleCopy: Readonly<Record<CanvasLocale, Readonly<{ selected: string; line: string; replace: string }>>> = {
  en: {
    selected: "Founder-entered quote replaces this lot's amount",
    line: "Founder-entered quote (not independently verified)",
    replace: "Replace this lot's amount with my entered quote",
  },
  te: {
    selected: "ఈ కొనుగోలు మొత్తానికి మీరు నమోదు చేసిన కోట్",
    line: "మీరు నమోదు చేసిన కోట్ (వేరే వారు నిర్ధారించలేదు)",
    replace: "ఈ కొనుగోలు మొత్తాన్ని నేను నమోదు చేసిన కోట్‌తో మార్చండి",
  },
  hi: {
    selected: "इस खेप की रकम की जगह आपका दर्ज किया कोटेशन",
    line: "आपका दर्ज किया कोटेशन (अलग से पुष्टि नहीं हुई)",
    replace: "इस खेप की रकम की जगह मेरा दर्ज किया कोटेशन लगाएँ",
  },
};

type AuthorityCopy = Readonly<{
  earlier: string; reviewRequired: string; incomplete: string; revise: string; switchToPaper: string;
  startPaper: string; paperStep: string; paperPaused: string; timing: string;
}>;
export const firstCycleDecisionCopy: Readonly<Record<CanvasLocale, AuthorityCopy>> = {
  en: {
    earlier: "Earlier batch figures are shown separately. They do not decide whether this itemized cycle fits.",
    reviewRequired: "Review the current first-cycle costs, spending limit and business cash before trying this batch. Check any quote again.",
    incomplete: "The first-cycle check is incomplete. Confirm the missing information, revise the batch, or choose a no-spend paper step.",
    revise: "Revise this batch and review it again", switchToPaper: "Choose a no-spend paper step",
    startPaper: "See the no-spend paper step",
    paperStep: "On paper, write down one question that would tell you whether someone needs this offer. Do not buy anything or contact anyone.",
    paperPaused: "Paused. No purchase, handover or payment was recorded.",
    timing: "This review covers the first cycle only. It does not check cash for the next batch.",
  },
  te: {
    earlier: "ముందు చెప్పిన బ్యాచ్ లెక్కలు వేరు. ఈసారి విడివిడిగా చూసిన ఖర్చులు సరిపోతాయో ఆ పాత లెక్కలు చెప్పవు.",
    reviewRequired: "ఈ బ్యాచ్‌ని ప్రయత్నించే ముందు ఇప్పటి ఖర్చులు, ఖర్చు పరిమితి, చేతిలో ఉన్న వ్యాపార డబ్బు మళ్లీ చూడండి. కోట్ ఉంటే దాన్నీ మళ్లీ చూడండి.",
    incomplete: "మొదటి బ్యాచ్ ఖర్చుల లెక్క పూర్తి కాలేదు. మిగిలిన వివరాలు చూడండి, బ్యాచ్ మార్చండి లేదా ఖర్చు లేని కాగితం పని ఎంచుకోండి.",
    revise: "బ్యాచ్ మార్చి మళ్లీ చూడండి", switchToPaper: "ఖర్చు లేని కాగితం పని ఎంచుకోండి",
    startPaper: "ఖర్చు లేని కాగితం పని చూడండి",
    paperStep: "మీరు ఇవ్వాలనుకున్నది ఎవరికైనా అవసరమో తెలుసుకునే ఒక ప్రశ్నను కాగితం మీద రాయండి. ఏదీ కొనకండి, ఎవరినీ సంప్రదించకండి.",
    paperPaused: "ఆపారు. కొనుగోలు, సరుకు అందించడం లేదా చెల్లింపు నమోదు కాలేదు.",
    timing: "ఈ లెక్క మొదటి బ్యాచ్‌కి మాత్రమే. తర్వాతి బ్యాచ్‌కి డబ్బు సరిపోతుందో ఇది చెప్పదు.",
  },
  hi: {
    earlier: "पहले बैच का हिसाब अलग दिखाया गया है। उससे तय नहीं होता कि इस बार के अलग-अलग खर्च पूरे हो पाएँगे।",
    reviewRequired: "यह बैच आज़माने से पहले मौजूदा खर्च, खर्च की सीमा और कारोबार के लिए उपलब्ध पैसे फिर से जाँचें। कोई कोटेशन है तो उसे भी फिर से जाँचें।",
    incomplete: "पहले बैच का हिसाब अधूरा है। बची जानकारी जाँचें, बैच बदलें या बिना खर्च वाला कागज़ का कदम चुनें।",
    revise: "बैच बदलें और फिर जाँचें", switchToPaper: "बिना खर्च वाला कागज़ का कदम चुनें",
    startPaper: "बिना खर्च वाला कागज़ का कदम देखें",
    paperStep: "कागज़ पर एक सवाल लिखें जिससे पता चले कि किसी को आपके काम की ज़रूरत है या नहीं। कुछ न खरीदें, किसी से संपर्क न करें।",
    paperPaused: "रुक गए। कोई खरीद, सामान सौंपना या भुगतान दर्ज नहीं हुआ।",
    timing: "यह हिसाब सिर्फ़ पहले बैच का है। यह नहीं बताता कि अगले बैच के लिए पैसे होंगे या नहीं।",
  },
};

type Copy = Readonly<{
  title: string; close: string; scope: string; separate: string; fields: Readonly<Record<CycleField, string>>;
  choice: Readonly<Record<CycleChoice | "quote", string>>; amount: string; cap: string; cash: string; coverage: string; capOverage: string; cashGap: string;
  chargeRole: string; chooseCharge: string; charges: Readonly<Record<CycleChargeRole, string>>;
  distinctGoods: Readonly<{ item: string; spec: string }>;
  useQuote: string; review: string; total: string; lineBasis: string; estimate: string;
  limits: Readonly<Record<"unknown" | "within" | "above", string>>;
  issues: Readonly<Record<CycleIssue, string>>;
  next: Readonly<Record<Decision, string>>;
}>;

export const cycleEstimateCopy: Readonly<Record<CanvasLocale, Copy>> = {
  en: {
    title: "Itemize costs for this first cycle", close: "Close the first-cycle check",
    scope: "Count only costs due for this reviewed batch before its first customer payment. Leave later costs out of the estimate, and don’t count a cost twice.",
    separate: "This is separate from the earlier batch estimate. The spending limit is your choice; it is not cash available.",
    fields: {
      namedPurchase: "The exact purchase lot above (supplier tax and delivery included in any quote)",
      otherInputs: "Other materials or tools not in that purchase lot",
      paidWork: "Paid help or use of workspace/equipment",
      buyerSide: "Selling fees or delivery to your customer (not supplier delivery)",
      otherUpfront: "Other upfront costs not listed above",
    },
    choice: { unknown: "Not known yet", notApplicable: "Not needed this cycle", deferred: "Not settled yet", wholeCycle: "Amount for this entire cycle", perOutput: "Amount per finished unit", quote: "Reviewed quote replaces this lot’s amount" },
    amount: "Amount (₹)", cap: "My spending limit for this cycle (optional, ₹)", cash: "Business cash I confirm is available for this cycle (optional, ₹)",
    coverage: "I’ve covered all costs due before payment. Each cost is counted once.",
    capOverage: "Amount over the spending limit", cashGap: "Extra business cash needed",
    chargeRole: "Separate charge (do not repeat the quoted lot, its tax or supplier delivery)",
    chooseCharge: "Choose the separate charge",
    charges: { additionalGoods: "Different goods not in that lot", paidHelp: "Paid help", workspaceUse: "Workspace or equipment use",
      buyerDelivery: "Delivery to the customer", sellingFee: "Selling fee", utilities: "Utilities for the work", permitFee: "Separate permit fee" },
    distinctGoods: { item: "Name the different goods", spec: "Their size, type or grade" },
    useQuote: "Replace this exact purchase lot’s amount with its reviewed quote", review: "Review this first-cycle estimate",
    total: "Estimated total for this cycle only", lineBasis: "One reviewed purchase line", estimate: "Founder estimate",
    limits: { unknown: "Not set or confirmed", within: "Within this amount", above: "Above this amount" },
    issues: {
      scope: "Review the batch quantity and the check date first.",
      coverage: "Confirm that all costs due before payment are covered without counting any twice.",
      unknownRow: "Enter the cost, or mark it not needed for this cycle.",
      deferredRow: "This cost is still unsettled; don’t count it as zero.",
      invalidRow: "Enter one valid amount. Zero is allowed if you mean zero.",
      wrongBasis: "Use one cost basis for this row, not two.",
      purchaseScope: "Describe the exact purchase lot and supplier delivery area above before using an amount for it.",
      quoteChanged: "The quote no longer matches the current review. Check it again or enter a separate assumption.",
      invalidCap: "Enter a valid spending limit, or leave it blank.",
      invalidCash: "Enter a valid business cash amount, or leave it blank.",
      chargeScope: "Name a separate allowed charge, or remove this row if it is already in the quote. The total is not ready.",
    },
    next: {
      noSpend: "Keep the existing no-spend plan. This estimate does not change that choice.",
      checkResource: "Check tools or help before considering this batch.",
      reduceForTime: "Reduce the batch or make more time before planning to spend.",
      checkTime: "Confirm available time before deciding whether to try this batch.",
      overCap: "This estimated cost is above your spending limit. Reduce the batch or wait.",
      overCash: "This estimated cost is above the business cash you confirmed. Reduce the batch or wait.",
      overBoth: "This estimated cost is above both your limit and your confirmed cash. Reduce the batch or wait.",
      needLimits: "Any missing limit or cash remains unknown. Confirm it separately before treating the plan as fitting both.",
      fitsThisCycle: "On these inputs, this first cycle fits your limit, cash and time. This is not a purchase decision or a promise about later cycles.",
    },
  },
  te: {
    title: "మొదటి బ్యాచ్ ఖర్చులు విడిగా చూడండి", close: "మొదటి బ్యాచ్ ఖర్చుల తనిఖీ మూసేయండి",
    scope: "ఈ బ్యాచ్‌కు కొనుగోలుదారు మొదట డబ్బు ఇచ్చే ముందు చెల్లించాల్సిన ఖర్చులే రాయండి. తరువాతి ఖర్చులు వద్దు. ఒకే ఖర్చును రెండుసార్లు కలపకండి.",
    separate: "ఇది ముందు వేసిన బ్యాచ్ అంచనాకు వేరు. ఖర్చు పరిమితి మీరు పెట్టుకునేది; అది చేతిలో ఉన్న డబ్బు కాదు.",
    fields: {
      namedPurchase: "పైన చెప్పిన ఆ వస్తువుల కొనుగోలు (రాత ధరలో సరఫరాదారు పన్ను, రవాణా కూడా ఉంటాయి)",
      otherInputs: "ఆ కొనుగోలులో లేని ఇతర వస్తువులు లేదా సాధనాలు",
      paidWork: "సాయానికి, పని చోటుకు లేదా పరికరాల వాడకానికి చెల్లింపు",
      buyerSide: "అమ్మకపు రుసుము లేదా కొనుగోలుదారుకు రవాణా (సరఫరాదారు రవాణా కాదు)",
      otherUpfront: "పైన లేని ఇతర ముందస్తు ఖర్చులు",
    },
    choice: { unknown: "ఇంకా తెలియదు", notApplicable: "ఈ బ్యాచ్‌కు అవసరం లేదు", deferred: "ఇంకా తేలలేదు", wholeCycle: "ఈ బ్యాచ్ మొత్తానికి", perOutput: "పూర్తయిన ఒక్క యూనిట్‌కు", quote: "ఈ కొనుగోలు అంచనా బదులు తనిఖీ చేసిన ధర" },
    amount: "మొత్తం (₹)", cap: "ఈ బ్యాచ్‌కు నా ఖర్చు పరిమితి (ఐచ్ఛికం, ₹)", cash: "ఈ బ్యాచ్‌కు ఉందని నేను నిర్ధారించిన వ్యాపార డబ్బు (ఐచ్ఛికం, ₹)",
    coverage: "డబ్బు అందే ముందు చెల్లించాల్సిన ఖర్చులన్నీ ఉన్నాయి. ఒక్కో ఖర్చును ఒక్కసారే రాశాను.",
    capOverage: "ఖర్చు పరిమితికి మించిన మొత్తం", cashGap: "ఇంకా కావాల్సిన వ్యాపార డబ్బు",
    chargeRole: "వేరే ఖర్చు (రాత ధరలోని వస్తువు, పన్ను, సరఫరా రవాణా మళ్లీ కలపవద్దు)",
    chooseCharge: "వేరే ఖర్చు రకం ఎంచుకోండి",
    charges: { additionalGoods: "ఆ కొనుగోలులో లేని వేరే వస్తువులు", paidHelp: "చెల్లించి తీసుకునే సాయం", workspaceUse: "పని చోటు లేదా పరికరం వాడకం",
      buyerDelivery: "కొనుగోలుదారుకు రవాణా", sellingFee: "అమ్మకపు రుసుము", utilities: "పని కోసం విద్యుత్ లేదా నీటి ఖర్చు", permitFee: "వేరే అనుమతి రుసుము" },
    distinctGoods: { item: "వేరే వస్తువుల పేరు", spec: "వాటి సైజు, రకం లేదా గ్రేడ్" },
    useQuote: "ఈ కొనుగోలు మొత్తాన్ని తీసేసి దానికి సరిపడే రాత ధర పెట్టండి", review: "ఈ మొదటి బ్యాచ్ అంచనా చూడండి",
    total: "ఈ ఒక్క బ్యాచ్‌కు అంచనా మొత్తం", lineBasis: "తనిఖీ చేసిన ఒక్క కొనుగోలు", estimate: "మీ అంచనా",
    limits: { unknown: "ఇంకా నిర్ధారించలేదు", within: "ఈ మొత్తంలో సరిపోతుంది", above: "ఈ మొత్తం కంటే ఎక్కువ" },
    issues: {
      scope: "ముందు బ్యాచ్ పరిమాణం, చూడాల్సిన తేదీ నిర్ధారించండి.",
      coverage: "ముందు చెల్లించాల్సిన ఖర్చులన్నీ ఉన్నాయో, ఏదీ రెండుసార్లు వేయలేదో నిర్ధారించండి.",
      unknownRow: "ఖర్చు రాయండి లేదా ఈ బ్యాచ్‌కు అవసరం లేదని ఎంచుకోండి.",
      deferredRow: "ఈ ఖర్చు ఇంకా తేలలేదు. సున్నాగా తీసుకోకండి.",
      invalidRow: "సరైన ఒక్క మొత్తం రాయండి. నిజంగా ఖర్చు లేకపోతే సున్నా రాయండి.",
      wrongBasis: "ఈ ఖర్చుకు ఒక్క పద్ధతి మాత్రమే ఎంచుకోండి.",
      purchaseScope: "మొత్తం రాయడానికి ముందు పైన కొనేవి, సరఫరాదారు అందించే ప్రాంతం కచ్చితంగా చెప్పండి.",
      quoteChanged: "రాత ధర ప్రస్తుత తనిఖీకి సరిపోవడం లేదు. మళ్లీ చూడండి లేదా వేరుగా మీ అంచనా రాయండి.",
      invalidCap: "సరైన ఖర్చు పరిమితి రాయండి లేదా ఖాళీగా వదిలేయండి.",
      invalidCash: "సరైన వ్యాపార డబ్బు మొత్తం రాయండి లేదా ఖాళీగా వదిలేయండి.",
      chargeScope: "వేరే ఖర్చు రకం చెప్పండి. ఇది రాత ధరలోనే ఉంటే ఈ వరుసను తీసేయండి. మొత్తం ఇంకా తేలలేదు.",
    },
    next: {
      noSpend: "ఖర్చు లేని పాత ఎంపికనే ఉంచండి. ఈ అంచనా ఆ ఎంపికను మార్చదు.",
      checkResource: "ఈ బ్యాచ్ గురించి నిర్ణయించే ముందు సాధనం లేదా సాయం ఉందో చూడండి.",
      reduceForTime: "ఖర్చు చేసే ముందు బ్యాచ్ తగ్గించండి లేదా మరికొంత సమయం చూసుకోండి.",
      checkTime: "ఈ బ్యాచ్ ప్రయత్నించే ముందు సమయం సరిపోతుందో నిర్ధారించండి.",
      overCap: "ఈ అంచనా మీ ఖర్చు పరిమితి కంటే ఎక్కువ. బ్యాచ్ తగ్గించండి లేదా ఆగండి.",
      overCash: "ఈ అంచనా మీరు నిర్ధారించిన వ్యాపార డబ్బు కంటే ఎక్కువ. బ్యాచ్ తగ్గించండి లేదా ఆగండి.",
      overBoth: "ఈ అంచనా ఖర్చు పరిమితి, ఉన్న డబ్బు రెండింటికంటే ఎక్కువ. బ్యాచ్ తగ్గించండి లేదా ఆగండి.",
      needLimits: "రాయని పరిమితి లేదా డబ్బు తెలియనట్టే. రెండింటికీ సరిపోతుందని చెప్పే ముందు విడిగా నిర్ధారించండి.",
      fitsThisCycle: "మీరు ఇచ్చిన వివరాలతో ఈ బ్యాచ్ పరిమితి, డబ్బు, సమయం లోపల ఉంది. ఇది కొనుగోలు నిర్ణయం కాదు; తరువాతి బ్యాచ్‌లకు హామీ కాదు.",
    },
  },
  hi: {
    title: "पहले बैच की लागत अलग-अलग लिखें", close: "पहले बैच की जाँच बंद करें",
    scope: "इस जाँचे गए बैच में ग्राहक से पहली रकम मिलने से पहले देने वाले खर्च ही गिनें। बाद के खर्च छोड़ें और कोई खर्च दो बार न गिनें।",
    separate: "यह पहले वाले अंदाज़े से अलग है। खर्च की सीमा आप तय करते हैं; वह उपलब्ध पैसा नहीं है।",
    fields: {
      namedPurchase: "ऊपर बताई वही खरीद (लिखित भाव में सप्लायर का कर और ढुलाई शामिल हैं)",
      otherInputs: "उस खरीद से अलग बाकी सामान या औज़ार",
      paidWork: "मदद, काम की जगह या उपकरण के इस्तेमाल का पैसा",
      buyerSide: "बिक्री की फीस या ग्राहक तक पहुँचाने का खर्च (सप्लायर की ढुलाई नहीं)",
      otherUpfront: "ऊपर से अलग बाकी पहले देने वाले खर्च",
    },
    choice: { unknown: "अभी पता नहीं", notApplicable: "इस बैच में ज़रूरी नहीं", deferred: "अभी तय नहीं", wholeCycle: "पूरे बैच की रकम", perOutput: "हर तैयार इकाई की रकम", quote: "इस खरीद की रकम की जगह जाँचा हुआ भाव" },
    amount: "रकम (₹)", cap: "इस बैच के खर्च की मेरी सीमा (वैकल्पिक, ₹)", cash: "इस बैच के लिए काम का पैसा जो मैंने पक्का किया है (वैकल्पिक, ₹)",
    coverage: "रकम मिलने से पहले के सभी खर्च हैं। हर खर्च एक बार गिना है।",
    capOverage: "खर्च की सीमा से ऊपर की रकम", cashGap: "काम के लिए और कितनी रकम चाहिए",
    chargeRole: "अलग खर्च (लिखित भाव वाला सामान, उसका कर या सप्लायर की ढुलाई दोबारा न जोड़ें)",
    chooseCharge: "अलग खर्च का प्रकार चुनें",
    charges: { additionalGoods: "उस खरीद से अलग सामान", paidHelp: "मदद की मज़दूरी", workspaceUse: "जगह या उपकरण का इस्तेमाल",
      buyerDelivery: "ग्राहक तक ढुलाई", sellingFee: "बिक्री की फीस", utilities: "काम की बिजली या पानी", permitFee: "अलग इजाज़त की फीस" },
    distinctGoods: { item: "अलग सामान का नाम", spec: "उसका आकार, प्रकार या ग्रेड" },
    useQuote: "इसी खरीद की रकम हटाकर इसका जाँचा हुआ भाव लें", review: "पहले बैच का यह अंदाज़ा जाँचें",
    total: "सिर्फ़ इस बैच का अनुमानित कुल खर्च", lineBasis: "एक जाँची हुई खरीद", estimate: "आपका अंदाज़ा",
    limits: { unknown: "अभी तय या पक्का नहीं", within: "इस रकम के अंदर", above: "इस रकम से ज़्यादा" },
    issues: {
      scope: "पहले बैच की संख्या और जाँच की तारीख तय करें।",
      coverage: "पक्का करें कि रकम मिलने से पहले के सारे खर्च हैं और कोई दो बार नहीं गिना गया।",
      unknownRow: "रकम लिखें या चुनें कि इस बैच में इसकी ज़रूरत नहीं है।",
      deferredRow: "यह खर्च अभी तय नहीं है। इसे शून्य न गिनें।",
      invalidRow: "एक सही रकम लिखें। खर्च सच में शून्य हो तो शून्य लिखें।",
      wrongBasis: "इस खर्च के लिए एक ही तरीका चुनें।",
      purchaseScope: "रकम लेने से पहले ऊपर उसी खरीद और सप्लायर के पहुँचाने का इलाका लिखें।",
      quoteChanged: "लिखित भाव मौजूदा जाँच से नहीं मिलता। फिर जाँचें या अपना अलग अंदाज़ा लिखें।",
      invalidCap: "सही खर्च सीमा लिखें या खाली छोड़ें।",
      invalidCash: "काम की सही रकम लिखें या खाली छोड़ें।",
      chargeScope: "अलग खर्च का प्रकार बताएं। अगर यह लिखित भाव में है तो इस पंक्ति को हटाएँ। कुल खर्च अभी तय नहीं है।",
    },
    next: {
      noSpend: "बिना खर्च वाला पुराना फैसला रखें। यह अंदाज़ा उस फैसले को नहीं बदलता।",
      checkResource: "बैच पर सोचने से पहले औज़ार या मदद की जाँच करें।",
      reduceForTime: "खर्च से पहले बैच छोटा करें या ज़्यादा समय रखें।",
      checkTime: "बैच शुरू करने का फैसला करने से पहले समय तय करें।",
      overCap: "अंदाज़ा आपकी खर्च सीमा से ऊपर है। बैच छोटा करें या रुकें।",
      overCash: "अंदाज़ा काम के उस पैसे से ऊपर है जिसे आपने पक्का किया। बैच छोटा करें या रुकें।",
      overBoth: "अंदाज़ा सीमा और पक्के पैसे दोनों से ऊपर है। बैच छोटा करें या रुकें।",
      needLimits: "खाली छोड़ी सीमा या रकम अभी पता नहीं है। दोनों में फिट कहने से पहले अलग-अलग पक्का करें।",
      fitsThisCycle: "इन बातों पर यह बैच सीमा, पैसे और समय में फिट है। यह खरीद का फैसला या अगले बैचों का वादा नहीं है।",
    },
  },
};
