import type { CanvasLocale } from "../founder_canvas/model";

type Copy = Readonly<{
  title: string; topic: string; skip: string; close: string;
  paper: string; basis: string; workMissing: string; noWork: string; notVerified: string;
  areaQuestion: (activity: string) => string; noAreaQuestion: (activity: string) => string;
  dated: (activity: string, area: string, day: string) => string;
  undated: (activity: string, area: string) => string;
}>;

export const preSpendCopy: Record<CanvasLocale, Copy> = {
  en: {
    title: "Before you spend", topic: "Check a permit question", close: "Put the question away",
    skip: "Optional. You can continue your paper trial without choosing this.",
    basis: "Based only on what you entered.", notVerified: "No current rule has been checked here.",
    paper: "One question to write down. You do not need to pay or apply to take this step.",
    workMissing: "Your plan has no separately recorded work area yet. Pick an area below to find public information.", noWork: "You marked a work area as not applicable.",
    areaQuestion: _a => "Where will you actually do your work? Choose the area below to check public information.",
    noAreaQuestion: a => `If I tried “${a}”, would any part of the work happen in a particular place?`,
    dated: (a, w, d) => `For “${a}” in “${w}” on ${d}, is any permission needed before I start?`,
    undated: (a, w) => `For “${a}” in “${w}”, what permission, if any, should I check once I know my start date?`,
  },
  te: {
    title: "ఖర్చు చేసే ముందు", topic: "అనుమతి గురించి అడగాల్సిన ప్రశ్న", close: "ప్రశ్నను మూసేయండి",
    skip: "ఇది మీ ఇష్టం. దీన్ని ఎంచుకోకపోయినా కాగితం మీద సాధన కొనసాగించొచ్చు.",
    basis: "మీరు చెప్పిన వివరాల ఆధారంగా మాత్రమే.", notVerified: "ప్రస్తుతం ఏ నిబంధన వర్తిస్తుందో ఇక్కడ తనిఖీ చేయలేదు.",
    paper: "కాగితం మీద రాసుకోడానికి ఒక ప్రశ్న. ఇందుకోసం డబ్బు చెల్లించాల్సిన, దరఖాస్తు చేయాల్సిన అవసరం లేదు.",
    workMissing: "మీ ప్లాన్‌లో పని చేసే ప్రాంతం విడిగా ఇంకా నమోదు కాలేదు. అధికారిక సమాచారం కోసం కింద ప్రాంతాన్ని ఎంచుకోండి.", noWork: "పని చేసే ప్రాంతం వర్తించదని మీరు ఎంచుకున్నారు.",
    areaQuestion: _a => "మీరు నిజంగా ఎక్కడ పని చేస్తారు? సమాచారం కోసం కింద ప్రాంతాన్ని ఎంచుకోండి.",
    noAreaQuestion: a => `“${a}” ప్రయత్నిస్తే, ఆ పనిలో ఏదైనా భాగం ఒక నిర్దిష్ట చోట చేస్తానా?`,
    dated: (a, w, d) => `${d} నాడు “${w}”లో “${a}” పని మొదలుపెట్టే ముందు ఏదైనా అనుమతి కావాలా?`,
    undated: (a, w) => `తేదీ నిర్ణయించాక, “${w}”లో “${a}” పని మొదలుపెట్టడానికి ఏదైనా అనుమతి కావాలో ఎలా తెలుసుకోవాలి?`,
  },
  hi: {
    title: "खर्च करने से पहले", topic: "अनुमति के बारे में पूछने का सवाल", close: "सवाल बंद करें",
    skip: "यह ज़रूरी नहीं है। इसे चुने बिना भी कागज़ पर अभ्यास जारी रख सकते हैं।",
    basis: "सिर्फ़ आपकी बताई बातों के आधार पर।", notVerified: "यहाँ किसी मौजूदा नियम की जाँच नहीं हुई है।",
    paper: "कागज़ पर लिखने के लिए एक सवाल। इसके लिए कोई भुगतान या आवेदन नहीं करना है।",
    workMissing: "प्लान में काम का इलाका अभी अलग से दर्ज नहीं है। सरकारी जानकारी के लिए नीचे इलाका चुनें।", noWork: "आपने बताया कि काम का इलाका लागू नहीं होता।",
    areaQuestion: _a => "आप असल में कहाँ काम करेंगे? जानकारी के लिए नीचे इलाका चुनें।",
    noAreaQuestion: a => `अगर मैं “${a}” आज़माऊँ, तो क्या इस काम का कोई हिस्सा किसी ख़ास जगह पर होगा?`,
    dated: (a, w, d) => `${d} को “${w}” में “${a}” शुरू करने से पहले क्या कोई अनुमति चाहिए?`,
    undated: (a, w) => `तारीख तय होने पर “${w}” में “${a}” शुरू करने के लिए किसी अनुमति की ज़रूरत है या नहीं, यह कैसे जाँचूँ?`,
  },
};
type ReportText = {
  open: string; source: string; day: string; dayHint: string; outcome: string; choose: string; review: string;
  labels: Record<"notice" | "office" | "other" | "unsure" | "unresolved" | "preparing", string>;
  gap: Record<"needSource" | "needDay" | "invalidDay" | "needOutcome", string>;
  summary: (source: string, day: string, outcome: string) => string;
  next: Record<"unresolved" | "preparing", string>;
};
export const reportCopy: Record<CanvasLocale, ReportText> = {
  en: {
    open: "I checked a source myself (optional)", source: "What did you check?", day: "Day you actually checked",
    dayHint: "This is not the planned trial date. Leave it blank if you don’t know.",
    outcome: "What do you remember from that check?", choose: "Choose if known", review: "Review what I reported",
    labels: { notice: "An official notice", office: "An answer from an office", other: "Another source", unsure: "Not sure of the source",
      unresolved: "My question is still open", preparing: "I was told something needs preparation" },
    gap: {needSource:"The source is still unknown. First write down where you got the answer; don’t treat it as a rule.",
      needDay:"The day of the check is unknown. Look for the date of your own check, not the planned trial date.",
      invalidDay:"Use a valid calendar date for the day you actually checked, or leave it unknown.",
      needOutcome:"Choose what you remember. If the answer wasn’t clear, choose “My question is still open”."},
    summary: (s,d,o) => `Your account only. Source: ${s}. Day checked: ${d}. You chose: “${o}”.`,
    next: {unresolved:"Write down one unanswered question about this activity and work area. Look for a dated official answer before relying on it.",
      preparing:"On paper, name the one thing you were told to prepare. First check whether it applies to this activity and work area. No payment or application is needed for this step."},
  },
  te: {
    open:"నేనే ఒకచోట అడిగి లేదా చదివి తెలుసుకున్నాను (కావాలంటే)",source:"మీరు ఎక్కడ చూసారు లేదా అడిగారు?",day:"మీరు నిజంగా చూసిన లేదా అడిగిన తేదీ",
    dayHint:"ఇది మీరు పని మొదలుపెట్టాలనుకున్న తేదీ కాదు. తెలియకపోతే ఖాళీగా ఉంచండి.",outcome:"ఆ విషయంపై మీకు ఏం గుర్తుంది?",choose:"తెలిస్తే ఎంచుకోండి",review:"నేను చెప్పినది చూసుకుందాం",
    labels:{notice:"అధికారిక ప్రకటన",office:"కార్యాలయం నుంచి జవాబు",other:"వేరే చోట",unsure:"ఎక్కడో గుర్తు లేదు",unresolved:"నా ప్రశ్నకు ఇంకా స్పష్టత రాలేదు",preparing:"ఏదో సిద్ధం చేయాలని చెప్పారు"},
    gap:{needSource:"సమాచారం ఎక్కడి నుంచి వచ్చిందో తెలియదు. ముందు ఎక్కడ చూసారో లేదా అడిగారో రాసుకోండి. దీన్ని నిబంధనగా తీసుకోవద్దు.",
      needDay:"మీరు చూసిన లేదా అడిగిన తేదీ తెలియదు. పని మొదలుపెట్టే తేదీ కాకుండా, మీరు తెలుసుకున్న తేదీ చూసుకోండి.",
      invalidDay:"మీరు నిజంగా చూసిన తేదీని సరిగ్గా ఇవ్వండి. తెలియకపోతే ఖాళీగా ఉంచండి.",needOutcome:"మీకు గుర్తున్నది ఎంచుకోండి. జవాబు స్పష్టంగా లేకపోతే మీ ప్రశ్నకు ఇంకా స్పష్టత రాలేదని ఎంచుకోండి."},
    summary:(s,d,o)=>`ఇది మీరు చెప్పినది మాత్రమే. సమాచారం: ${s}. చూసిన తేదీ: ${d}. మీరు ఎంచుకున్నది: “${o}”.`,
    next:{unresolved:"ఈ పనికి, ఈ ప్రాంతానికి సంబంధించి ఇంకా జవాబు లేని ఒక ప్రశ్న రాసుకోండి. దానిపై ఆధారపడే ముందు తేదీ ఉన్న అధికారిక జవాబు చూడండి.",
      preparing:"ఏది సిద్ధం చేయాలని చెప్పారో కాగితం మీద రాసుకోండి. అది ఈ పనికి, ఈ ప్రాంతానికి వర్తిస్తుందో ముందుగా అడగండి. ఈ దశలో డబ్బు చెల్లించాల్సిన, దరఖాస్తు చేయాల్సిన పని లేదు."},
  },
  hi:{
    open:"मैंने खुद कहीं पढ़ा या पूछा है (ज़रूरी नहीं)",source:"आपने कहाँ देखा या पूछा था?",day:"आपने असल में किस दिन जाँच की?",
    dayHint:"यह काम शुरू करने की तारीख नहीं है। पता न हो तो खाली छोड़ दें।",outcome:"उस जाँच से आपको क्या याद है?",choose:"पता हो तो चुनें",review:"मेरी बताई बात देखें",
    labels:{notice:"एक आधिकारिक सूचना",office:"किसी दफ़्तर से मिला जवाब",other:"कोई और स्रोत",unsure:"स्रोत याद नहीं",unresolved:"मेरे सवाल का जवाब अभी साफ़ नहीं है",preparing:"मुझे कुछ तैयार करने को कहा गया था"},
    gap:{needSource:"अभी स्रोत पता नहीं है। पहले लिखें कि जवाब कहाँ मिला था। इसे नियम न मानें।",needDay:"जाँच का दिन पता नहीं है। उस दिन की तारीख देखें जब आपने जाँच की थी, न कि काम शुरू करने की तारीख।",
      invalidDay:"वह सही तारीख दें जब आपने जाँच की थी, या इसे खाली छोड़ दें।",needOutcome:"जो याद है वह चुनें। जवाब साफ़ नहीं था तो अपना सवाल अभी खुला रखें।"},
    summary:(s,d,o)=>`सिर्फ़ आपकी बताई बात। स्रोत: ${s}। जाँच का दिन: ${d}। आपने चुना: “${o}”।`,
    next:{unresolved:"इस काम और इलाके के बारे में एक अनसुलझा सवाल लिखें। भरोसा करने से पहले तारीख वाला आधिकारिक जवाब देखें।",
      preparing:"कागज़ पर वह एक चीज़ लिखें जिसे तैयार करने को कहा गया था। पहले जाँचें कि यह आपके काम और इलाके पर लागू होती है या नहीं। इस कदम के लिए भुगतान या आवेदन नहीं करना है।"},
  },
};