import type { CanvasLocale } from "../founder_canvas/model";

// Fixed fictional teaching examples, never generated advice or founder data.
export const learningLessonIds = ["stock", "idea", "price", "change", "saving", "payment", "scam"] as const;
export type LearningLessonId = typeof learningLessonIds[number];
export const correctChoice = { stock: 0, idea: 1, price: 0, change: 1, saving: 0, payment: 1, scam: 0 } as const satisfies Record<LearningLessonId, 0 | 1>;
type Lesson = Readonly<{ title: string; story: string; choices: readonly [string, string]; answer: string; retry: string }>;
type LessonCopy = Readonly<{
  title: string; note: string; intro: string; progress: (step: number, total: number) => string;
  previous: string; next: string; finish: string; retry: string; restart: string; exit: string;
  done: string; recap: string; safety: string;
  lessons: Readonly<Record<LearningLessonId, Lesson>>;
}>;

export const learningCopy = {
  en: {
    title: "Learn business step by step", note: "Only made-up examples. No sign-in, real money or personal details. Your answers are not saved or sent.",
    intro: "Practise seven short lessons about ideas, money and staying safe.", progress: (step, total) => `Lesson ${step} of ${total}`,
    previous: "Previous lesson", next: "Next lesson", finish: "Finish practice", retry: "Try this again", restart: "Start over", exit: "Back to start",
    done: "Practice complete!", recap: "You checked stock, explored an idea, worked out a price and change, kept money aside, checked what was received, and spotted a risky message.",
    safety: "These were fictional lessons, not a real business plan. If something like this happens in real life, ask a trusted adult for help.",
    lessons: {
      stock: { title: "Count what is left", story: "Five notebooks cost ₹10 each. Three are sold for ₹15 each in this made-up example. How many notebooks are left?", choices: ["2 notebooks", "3 notebooks"], answer: "Two are left: 5 − 3 = 2. The pretend sales total is 3 × ₹15 = ₹45; this is not profit.", retry: "Try subtracting the three sold notebooks from five." },
      idea: { title: "Find a useful idea", story: "In a story, a seller can make greeting cards. Before making lots of cards, what would help the seller understand what people need?", choices: ["Make lots of cards without checking", "Find out which cards people would want"], answer: "Yes. A useful idea starts with what people need. A guess is not a confirmed order.", retry: "Making many cards first might waste materials. Think about what people would want." },
      price: { title: "Price and cost", story: "A pretend notebook sells for ₹15 and costs ₹10. There are no other costs in this example. How much is left after that cost?", choices: ["₹5", "₹15"], answer: "₹15 − ₹10 = ₹5 is left in this story. The selling price is not profit; other costs can reduce what remains.", retry: "The ₹15 received includes the ₹10 cost. Subtract the cost first." },
      change: { title: "Count the change", story: "In a pretend sale, the price is ₹15. A customer gives ₹20. How much change is due?", choices: ["₹20", "₹5"], answer: "₹20 − ₹15 = ₹5 in change. Always check the two amounts in the example.", retry: "The whole ₹20 is not the change. Subtract the ₹15 price." },
      saving: { title: "Keep some money aside", story: "In the story, there is ₹45 in pretend cash. ₹20 is set aside for later. How much is left for other things in this example?", choices: ["₹25", "₹45"], answer: "₹45 − ₹20 = ₹25. Money kept aside is not part of the amount left to use.", retry: "Remember the ₹20 set aside. It cannot also count as money left to use." },
      payment: { title: "Promised or received?", story: "In the story, a notebook was handed over. ₹15 was promised for tomorrow, but nothing was paid today. How much cash was received today?", choices: ["₹15", "₹0"], answer: "₹0 was received today. A promise to pay later is different from cash already received.", retry: "The promised ₹15 has not arrived yet. Count only the money received today." },
      scam: { title: "Spot a risky message", story: "A pretend message asks for ₹10 and a secret PIN to get a prize. Which is the safer choice?", choices: ["Don't pay or share the PIN; ask a trusted adult", "Send the PIN and money to get the prize"], answer: "That's safer. Don't share a secret PIN, pay a stranger for a promised prize or open a suspicious link. For a real concern, ask a trusted adult.", retry: "A prize promise does not make a request safe. Keep the PIN private and don't pay." },
    },
  },
  te: {
    title: "వ్యాపారం గురించి ఒక్కో దశలో నేర్చుకుందాం", note: "ఇవన్నీ ఊహా ఉదాహరణలే. ఖాతా, నిజమైన డబ్బు, వ్యక్తిగత వివరాలు అవసరం లేదు. మీ జవాబులు సేవ్ చేయం, పంపం.",
    intro: "ఆలోచనలు, డబ్బు, భద్రత గురించి ఏడు చిన్న అభ్యాసాలు.", progress: (step, total) => `పాఠం ${step} / ${total}`,
    previous: "ముందరి పాఠం", next: "తర్వాతి పాఠం", finish: "అభ్యాసం ముగించండి", retry: "మళ్లీ ప్రయత్నించండి", restart: "మళ్లీ మొదలు పెట్టండి", exit: "మొదటికి వెళ్లండి",
    done: "అభ్యాసం పూర్తయింది!", recap: "సరుకు లెక్క, ఆలోచన, ధర, చిల్లర, డబ్బు పక్కన పెట్టడం, అందిన డబ్బు, మోసపు సందేశం గురించి నేర్చుకున్నాం.",
    safety: "ఇవన్నీ ఊహా పాఠాలే, నిజమైన వ్యాపార ప్రణాళిక కాదు. నిజ జీవితంలో ఇలాంటిది ఎదురైతే నమ్మకమైన పెద్దవారి సహాయం తీసుకోండి.",
    lessons: {
      stock: { title: "ఎన్ని మిగిలాయో లెక్కించండి", story: "ఐదు నోట్‌బుక్స్ ఒక్కొక్కటి ₹10. మూడింటిని ఒక్కొక్కటి ₹15కు అమ్మినట్టు ఊహించండి. ఎన్ని మిగిలాయి?", choices: ["2 నోట్‌బుక్స్", "3 నోట్‌బుక్స్"], answer: "రెండు మిగిలాయి: 5 − 3 = 2. ఊహా అమ్మకం మొత్తం 3 × ₹15 = ₹45; ఇది లాభం కాదు.", retry: "ఐదింటిలో అమ్మిన మూడింటిని తీసివేయండి." },
      idea: { title: "ఉపయోగపడే ఆలోచన", story: "ఒక కథలో అమ్మే వ్యక్తికి గ్రీటింగ్ కార్డులు చేయడం వచ్చు. ఎక్కువ కార్డులు చేసే ముందు ఏది తెలుసుకుంటే ఉపయోగం?", choices: ["తెలుసుకోకుండానే ఎక్కువ కార్డులు చేయడం", "జనాలకు ఎలాంటి కార్డులు కావాలో తెలుసుకోవడం"], answer: "సరే. జనాలకు ఏం అవసరమో తెలుసుకుంటే మంచి ఆలోచన దొరుకుతుంది. ఊహించిన అవసరం నిజమైన ఆర్డర్ కాదు.", retry: "ముందే ఎక్కువ కార్డులు చేస్తే సామగ్రి వృథా కావచ్చు. జనాలకు ఏం కావాలో ఆలోచించండి." },
      price: { title: "ధర, ఖర్చు", story: "ఊహా అమ్మకంలో నోట్‌బుక్ ధర ₹15. అది కొనడానికి ₹10 ఖర్చయింది. ఈ ఉదాహరణలో ఇతర ఖర్చులు లేవు. ఖర్చు పోగా ఎంత మిగులుతుంది?", choices: ["₹5", "₹15"], answer: "ఈ కథలో ₹15 − ₹10 = ₹5 మిగులుతుంది. అమ్మిన ధరే లాభం కాదు. ఇతర ఖర్చులతో మిగిలే డబ్బు తగ్గవచ్చు.", retry: "అందిన ₹15లో ₹10 ఖర్చు ఉంది. ముందుగా ఆ ఖర్చు తీసివేయండి." },
      change: { title: "చిల్లర లెక్క", story: "ఊహా అమ్మకంలో ధర ₹15. కొనేవారు ₹20 ఇచ్చారు. ఎంత చిల్లర తిరిగి ఇవ్వాలి?", choices: ["₹20", "₹5"], answer: "₹20 − ₹15 = ₹5 చిల్లర. ఈ ఉదాహరణలో రెండు మొత్తాలనూ సరిచూసుకోండి.", retry: "మొత్తం ₹20 చిల్లర కాదు. అందులో నుంచి ₹15 ధర తీసివేయండి." },
      saving: { title: "కొంత డబ్బు పక్కన పెట్టడం", story: "కథలో ₹45 ఊహా డబ్బు ఉంది. తర్వాత కోసం ₹20 పక్కన పెట్టారు. ఇతర అవసరాలకు ఎంత మిగిలింది?", choices: ["₹25", "₹45"], answer: "₹45 − ₹20 = ₹25. పక్కన పెట్టిన డబ్బు వాడుకోవడానికి మిగిలిన మొత్తంలో కలపకూడదు.", retry: "పక్కన పెట్టిన ₹20 గుర్తుంచుకోండి. అది వాడుకోవడానికి మిగిలిన డబ్బు కాదు." },
      payment: { title: "ఇస్తానన్న డబ్బా, అందిన డబ్బా?", story: "కథలో నోట్‌బుక్ ఇచ్చేశారు. ₹15 రేపు ఇస్తామన్నారు, ఇవాళ ఏమీ ఇవ్వలేదు. ఇవాళ అందిన డబ్బు ఎంత?", choices: ["₹15", "₹0"], answer: "ఇవాళ ₹0 అందింది. తర్వాత ఇస్తానన్న డబ్బు, ఇప్పటికే చేతికి అందిన డబ్బు వేరు.", retry: "ఇస్తానన్న ₹15 ఇంకా రాలేదు. ఇవాళ అందిన డబ్బే లెక్కించండి." },
      scam: { title: "మోసపు సందేశాన్ని గుర్తించండి", story: "ఊహా సందేశంలో బహుమతి కోసం ₹10తో పాటు రహస్య PIN అడిగారు. ఇందులో ఏది సురక్షితం?", choices: ["డబ్బు, PIN ఇవ్వకుండా నమ్మకమైన పెద్దవారిని అడగడం", "బహుమతి కోసం PIN, డబ్బు పంపడం"], answer: "అదే సురక్షితం. రహస్య PIN చెప్పకండి, బహుమతి పేరుతో తెలియని వారికి డబ్బు పంపకండి, అనుమానాస్పద లింకులు తెరవకండి. నిజంగా సందేహముంటే నమ్మకమైన పెద్దవారిని అడగండి.", retry: "బహుమతి ఇస్తామంటే అది సురక్షితమని కాదు. PIN రహస్యంగా ఉంచండి, డబ్బు పంపకండి." },
    },
  },
  hi: {
    title: "कारोबार को आसान कदमों में सीखें", note: "ये सिर्फ़ काल्पनिक उदाहरण हैं। खाते, असली पैसे या निजी जानकारी की ज़रूरत नहीं है। आपके जवाब सहेजे या भेजे नहीं जाते।",
    intro: "विचार, पैसे और सुरक्षित रहने के बारे में सात छोटे अभ्यास।", progress: (step, total) => `पाठ ${step} / ${total}`,
    previous: "पिछला पाठ", next: "अगला पाठ", finish: "अभ्यास पूरा करें", retry: "फिर कोशिश करें", restart: "फिर से शुरू करें", exit: "शुरू में वापस जाएँ",
    done: "अभ्यास पूरा हुआ!", recap: "आपने सामान की गिनती, विचार, कीमत, छुट्टे पैसे, बचाकर रखना, मिले पैसे और शक वाले संदेश को समझा।",
    safety: "ये काल्पनिक पाठ थे, असली कारोबार की योजना नहीं। असल ज़िंदगी में ऐसा कुछ हो तो किसी भरोसेमंद बड़े से मदद लें।",
    lessons: {
      stock: { title: "बचे हुए सामान की गिनती", story: "पाँच कॉपियों की कीमत ₹10 प्रति कॉपी है। मान लें तीन कॉपियाँ ₹15 प्रति कॉपी में बेचीं। कितनी बचीं?", choices: ["2 कॉपियाँ", "3 कॉपियाँ"], answer: "दो बचीं: 5 − 3 = 2। काल्पनिक बिक्री की कुल रकम 3 × ₹15 = ₹45 है; यह मुनाफ़ा नहीं है।", retry: "पाँच में से बेची गई तीन कॉपियाँ घटाएँ।" },
      idea: { title: "काम का विचार खोजें", story: "एक कहानी में बेचने वाला ग्रीटिंग कार्ड बना सकता है। बहुत सारे कार्ड बनाने से पहले उसे क्या जानना चाहिए?", choices: ["बिना पता किए बहुत सारे कार्ड बना ले", "लोगों को किस तरह के कार्ड चाहिए, यह पता करे"], answer: "सही। काम का विचार लोगों की ज़रूरत से शुरू होता है। अंदाज़ा कोई पक्का ऑर्डर नहीं है।", retry: "पहले ही बहुत सारे कार्ड बनाने से सामान बेकार जा सकता है। सोचें लोगों को क्या चाहिए।" },
      price: { title: "कीमत और खर्च", story: "काल्पनिक बिक्री में एक कॉपी ₹15 में बिकी और उसका खर्च ₹10 था। इस उदाहरण में दूसरा खर्च नहीं है। खर्च निकालकर कितना बचा?", choices: ["₹5", "₹15"], answer: "इस कहानी में ₹15 − ₹10 = ₹5 बचे। बेचने की कीमत ही मुनाफ़ा नहीं है। दूसरे खर्च बची रकम घटा सकते हैं।", retry: "मिले ₹15 में ₹10 का खर्च भी है। पहले वह खर्च घटाएँ।" },
      change: { title: "छुट्टे पैसे की गिनती", story: "काल्पनिक बिक्री में कीमत ₹15 है। ग्राहक ₹20 देता है। कितने रुपये वापस देने हैं?", choices: ["₹20", "₹5"], answer: "₹20 − ₹15 = ₹5 वापस देने हैं। उदाहरण में दोनों रकमें जाँचें।", retry: "पूरे ₹20 वापस नहीं देने हैं। उसमें से ₹15 की कीमत घटाएँ।" },
      saving: { title: "कुछ पैसे अलग रखना", story: "कहानी में ₹45 काल्पनिक नकद हैं। ₹20 बाद के लिए अलग रखे गए। बाकी कामों के लिए कितने रुपये बचे?", choices: ["₹25", "₹45"], answer: "₹45 − ₹20 = ₹25। अलग रखे पैसे इस्तेमाल के लिए बची रकम में नहीं गिने जाते।", retry: "₹20 अलग रखे हैं, उन्हें इस्तेमाल के लिए बची रकम में दोबारा न गिनें।" },
      payment: { title: "वादा या मिले हुए पैसे?", story: "कहानी में कॉपी दे दी गई। ₹15 कल देने का वादा हुआ, पर आज कुछ नहीं दिया गया। आज कितने नकद मिले?", choices: ["₹15", "₹0"], answer: "आज ₹0 मिले। बाद में पैसे देने का वादा और अभी मिले नकद अलग बातें हैं।", retry: "वादा किए गए ₹15 अभी नहीं मिले हैं। आज मिले पैसे ही गिनें।" },
      scam: { title: "शक वाला संदेश पहचानें", story: "काल्पनिक संदेश में इनाम के लिए ₹10 और गुप्त PIN माँगा गया। कौन-सा विकल्प ज़्यादा सुरक्षित है?", choices: ["पैसे या PIN न दें; भरोसेमंद बड़े से पूछें", "इनाम पाने के लिए PIN और पैसे भेज दें"], answer: "यह सुरक्षित है। अपना गुप्त PIN न बताएँ, इनाम के लिए अनजान व्यक्ति को पैसे न भेजें और शक वाला लिंक न खोलें। असल चिंता हो तो भरोसेमंद बड़े से पूछें।", retry: "इनाम का वादा किसी माँग को सुरक्षित नहीं बनाता। PIN गुप्त रखें, पैसे न भेजें।" },
    },
  },
} satisfies Record<CanvasLocale, LessonCopy>;
