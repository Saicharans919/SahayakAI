import type { CanvasLocale } from "./model";

type DiscoveryCopy = Record<
  "open" | "prompt" | "privacy" | "show" | "observe" | "sketch" | "neither" |
  "observeStep" | "sketchStep" | "fallback" | "writeIdea" | "private" | "format" | "unsupported", string
>;

// Typed internal-flow copy; not a claim of native-speaker or device validation.
export const discoveryCopy: Record<CanvasLocale, DiscoveryCopy> = {
  en: {
    open: "I’m not sure what to start",
    prompt: "What’s one everyday thing you’ve seen people struggle with nearby?",
    privacy: "Just describe the task. Leave out names, numbers and addresses.",
    show: "Find a first step",
    observe: "Watch how it’s done now",
    sketch: "Sketch a different way",
    neither: "Neither feels right",
    observeStep: "Next time you see this happen, note one step that takes extra time or effort. If you don’t see a problem, leave the idea open.",
    sketchStep: "On paper, sketch one change to the task you described. Compare the steps before and after. If your change doesn’t help, set it aside.",
    fallback: "Next time you’re out, notice one task where someone has to wait or make an extra trip. You don’t need to pick a business today.",
    writeIdea: "Write my own idea",
    private: "Leave out personal details. Describe only the task.",
    format: "Try a shorter, plain-text description.",
    unsupported: "Try a different, safe everyday task.",
  },
  te: {
    open: "ఏం మొదలుపెట్టాలో ఇంకా తెలియదు",
    prompt: "మీ చుట్టూ రోజూ ఏ పని చేయడానికి జనం ఇబ్బంది పడటం చూశారు?",
    privacy: "ఆ పని గురించి మాత్రమే రాయండి. పేర్లు, నంబర్లు, చిరునామాలు వద్దు.",
    show: "ముందుగా ఏం చేయొచ్చో చూడండి",
    observe: "ఇప్పుడు ఆ పని ఎలా చేస్తున్నారో చూస్తాను",
    sketch: "మరో దారి కాగితంపై రాసి చూస్తాను",
    neither: "ఈ రెండూ నాకు సరిపోవు",
    observeStep: "మళ్లీ ఆ పని జరుగుతున్నప్పుడు చూడండి. ఎక్కడ ఎక్కువ సమయం లేదా శ్రమ పడుతోందో గమనించండి. ఇబ్బంది ఏమీ కనిపించకపోతే ఇప్పుడే నిర్ణయం తీసుకోవాల్సిన అవసరం లేదు.",
    sketchStep: "మీరు చెప్పిన పనిలో ఒక్క మార్పు చేస్తే ఎలా ఉంటుందో కాగితంపై రాయండి. ఇప్పటి పద్ధతితో పోల్చి చూడండి. మార్పు వల్ల ఉపయోగం లేకపోతే పక్కన పెట్టండి.",
    fallback: "ఈసారి బయటికి వెళ్లినప్పుడు ఎవరైనా ఏ పని కోసం వేచి ఉండాలో, లేదా మరోసారి వెళ్లాల్సి వస్తుందో గమనించండి. ఈ రోజే వ్యాపారం ఎంచుకోవాల్సిన అవసరం లేదు.",
    writeIdea: "నా ఆలోచన రాస్తాను",
    private: "వ్యక్తిగత వివరాలు వద్దు. పని గురించి మాత్రమే రాయండి.",
    format: "కొంచెం చిన్నగా, సాదాగా రాసి చూడండి.",
    unsupported: "ఎవరికీ హాని కలిగించని మరో పని గురించి రాయండి.",
  },
  hi: {
    open: "अभी तय नहीं है कि क्या शुरू करूँ",
    prompt: "आपने अपने आस-पास लोगों को रोज़ के किस काम में दिक्कत होते देखी है?",
    privacy: "बस काम के बारे में लिखें। नाम, नंबर और पता न लिखें।",
    show: "देखें, पहले क्या कर सकते हैं",
    observe: "देखूँ कि अभी ये काम कैसे होता है",
    sketch: "कागज़ पर दूसरा तरीका सोचूँ",
    neither: "इनमें से कोई नहीं",
    observeStep: "अगली बार जब ये काम होते देखें, ध्यान दें कि कहाँ ज़्यादा समय या मेहनत लगती है। कोई दिक्कत न दिखे तो अभी फ़ैसला करना ज़रूरी नहीं है।",
    sketchStep: "आपने जिस काम का ज़िक्र किया, उसे थोड़ा अलग तरीके से करने के कदम कागज़ पर लिखें। पुराने और नए तरीके की तुलना करें। फ़र्क न पड़े तो इसे छोड़ दें।",
    fallback: "अगली बार बाहर जाएँ तो देखें कि किस काम के लिए लोगों को इंतज़ार करना पड़ता है या दोबारा चक्कर लगाना पड़ता है। आज ही कोई कारोबार चुनना ज़रूरी नहीं है।",
    writeIdea: "अपना आइडिया लिखूँ",
    private: "निजी जानकारी न लिखें। बस काम के बारे में बताएँ।",
    format: "सादे शब्दों में थोड़ा छोटा करके लिखें।",
    unsupported: "रोज़ के किसी दूसरे सुरक्षित काम के बारे में लिखें।",
  },
};
