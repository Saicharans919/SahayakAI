import type { CanvasLocale } from "./model";

const en = {
  entry: "Practise checking stock", title: "How many cups are free?",
  intro: "A separate example: there are 8 cups on a shelf. Two are set aside and a different cup is cracked. Try the counts below. Nothing is saved or ordered.",
  total: "All cups on the shelf, including cracked ones", reserved: "Cups set aside for other requests",
  unusable: "Cups that can’t be used", piles: "Was any cup counted as both set aside and unusable?",
  unknown: "Not checked", separate: "No, they’re separate", overlap: "Yes, there’s an overlap",
  review: "Check what’s available", result: "Stock check", available: "Cups available for new requests",
  missing: "Not available yet. Check all three counts and whether any cup was counted twice.",
  invalid: "Not available. Use whole counts of zero or more.",
  overcount: "Not available. The cups set aside or unusable can’t exceed the shelf count. Count them again.",
  double: "Not available. Separate the cracked cups from the usable ones set aside. Then count each group again.",
  close: "Close stock practice",
};
type StockCopy = Record<keyof typeof en, string>;
export const stockCopy: Record<CanvasLocale, StockCopy> = {
  en,
  te: {
    entry: "స్టాక్ లెక్కించడం ప్రాక్టీస్ చేద్దాం", title: "ఇంకా ఎన్ని కప్పులు ఇవ్వొచ్చు?",
    intro: "ఇది వేరే ఉదాహరణ. అరలో 8 కప్పులు ఉన్నాయి. రెండు పక్కన పెట్టారు. మరో కప్పుకు పగులు ఉంది. కింద లెక్కలు ఎంచుకోండి. ఏదీ సేవ్ కాదు, ఆర్డర్ కూడా పెట్టం.",
    total: "పగిలిన వాటితో సహా అరలో ఉన్న కప్పులు", reserved: "వేరే వాళ్ల కోసం పక్కన పెట్టిన కప్పులు",
    unusable: "వాడలేని కప్పులు", piles: "ఏదైనా కప్పును పక్కన పెట్టిన వాటిలోనూ, వాడలేని వాటిలోనూ లెక్కించారా?",
    unknown: "ఇంకా చూడలేదు", separate: "లేదు, వేర్వేరు కప్పులు", overlap: "అవును, రెండింట్లోనూ ఉంది",
    review: "ఎన్ని ఇవ్వొచ్చో చూద్దాం", result: "కప్పుల లెక్క", available: "కొత్తగా ఎవరైనా అడిగితే ఇవ్వగల కప్పులు",
    missing: "ఇంకా చెప్పలేం. మూడు లెక్కలూ చూడండి. ఒకే కప్పును రెండుసార్లు లెక్కించారేమో చూడండి.",
    invalid: "లెక్క తేలలేదు. సున్నా లేదా అంతకంటే ఎక్కువ పూర్ణ సంఖ్యను ఎంచుకోండి.",
    overcount: "లెక్క తేలలేదు. పక్కన పెట్టినవి, వాడలేనివి కలిపి అరలో ఉన్న వాటికంటే ఎక్కువ ఉండవు. మళ్లీ లెక్కించండి.",
    double: "లెక్క తేలలేదు. పగిలిన కప్పుల్ని, పక్కన పెట్టిన మంచి కప్పుల్ని వేరు చేసి మళ్లీ లెక్కించండి.",
    close: "ఈ ప్రాక్టీస్ మూయండి",
  },
  hi: {
    entry: "स्टॉक गिनने की प्रैक्टिस करें", title: "कितने कप दे सकते हैं?",
    intro: "यह एक अलग मिसाल है। शेल्फ पर 8 कप हैं। दो अलग रखे हैं और एक दूसरे कप में दरार है। नीचे गिनती चुनें। न कुछ सेव होगा, न कोई ऑर्डर जाएगा।",
    total: "शेल्फ पर कुल कप, टूटे कपों समेत", reserved: "दूसरों के लिए अलग रखे कप",
    unusable: "जो कप काम के नहीं हैं", piles: "क्या कोई कप अलग रखे और खराब, दोनों में गिना गया?",
    unknown: "अभी नहीं देखा", separate: "नहीं, दोनों अलग हैं", overlap: "हाँ, दोनों में गिना है",
    review: "देखें कितने दे सकते हैं", result: "कपों की गिनती", available: "नई माँग के लिए बचे कप",
    missing: "अभी पता नहीं। तीनों गिनती देखें और जाँचें कि कोई कप दो बार तो नहीं गिना गया।",
    invalid: "अभी पता नहीं। शून्य या उससे बड़ी पूरी संख्या चुनें।",
    overcount: "अभी पता नहीं। अलग रखे और खराब कप मिलकर शेल्फ पर मौजूद कपों से ज़्यादा नहीं हो सकते। फिर से गिनें।",
    double: "अभी पता नहीं। टूटे कप और दूसरों के लिए रखे अच्छे कप अलग करके फिर से गिनें।",
    close: "प्रैक्टिस बंद करें",
  },
};
