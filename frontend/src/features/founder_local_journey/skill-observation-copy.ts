import type { CanvasLocale } from "../founder_canvas/model";
import type { SkillObservationBasis } from "./skill-observation";

type Copy = Readonly<{
  title: string; open: string; noSkillOpen: string; skill: string; boundary: string; pause: string; paused: string; author: string; back: string;
  basis: Record<SkillObservationBasis, string>;
  steps: Record<SkillObservationBasis, string>;
}>;

export const skillObservationCopy: Record<CanvasLocale, Copy> = {
  en: {
    title: "One thing to look for",
    open: "Skip choosing an offer and review a paper observation",
    noSkillOpen: "I'm not sure what I can do yet", back: "Back to finding an idea",
    skill: "Your words about your skill",
    boundary: "No business idea was chosen. This is paper practice only. No budget is required and nobody is contacted.",
    pause: "Pause here", paused: "Paused. No offer was chosen and nothing started.", author: "Write my own offer",
    basis: {
      noNamedSkill: "You don't have to name a skill or choose an offer.",
      unknown: "There's no current reviewed clue about a buyer.",
      hypothesis: "You have a guess about a buyer. It hasn't been checked.",
      reportedWorkaround: "You reported a way someone handles a task today. That isn't proof of demand.",
      reportedQuestion: "You reported a question that keeps coming up. That isn't proof of demand.",
      reportedFeedback: "You reported feedback you heard. That isn't proof of demand.",
    },
    steps: {
      noNamedSkill: "Think of one task that keeps coming up in your day. Write it on paper if something comes to mind. You don't need to buy anything, message anyone, or type it here.",
      unknown: "On paper, write one everyday task you would look for that your skill might help with. You can leave it blank.",
      hypothesis: "On paper, write one thing that would make your guess less uncertain. Don't ask or send anything now.",
      reportedWorkaround: "On paper, note one step in that workaround where your skill might help.",
      reportedQuestion: "On paper, note what the repeated question is about and one way your skill might help answer it.",
      reportedFeedback: "On paper, note one point from the feedback and one way your skill might help with it.",
    },
  },
  te: {
    title: "గమనించాల్సిన ఒక్క విషయం",
    open: "ఇప్పుడే అమ్మేది ఎంచుకోకుండా, కాగితం మీద ఏది గమనించాలో చూడండి",
    noSkillOpen: "నేను ఏం చేయగలనో ఇంకా తెలియదు", back: "ఆలోచన వెతకడానికి తిరిగి వెళ్లండి",
    skill: "మీకు ఏం వచ్చో మీరు రాసిన మాటలు",
    boundary: "వ్యాపార ఆలోచన ఏదీ ఎంచుకోలేదు. ఇది కాగితం మీద చేసే సాధన మాత్రమే. ఖర్చు లేదు, ఎవరికీ ఏదీ పంపం.",
    pause: "ఇక్కడ ఆపండి", paused: "ఆపేశాం. అమ్మేది ఎంచుకోలేదు, ఏ పనీ మొదలుపెట్టలేదు.", author: "నేను ఏం అమ్మాలో నేనే రాస్తాను",
    basis: {
      noNamedSkill: "మీకు ఏం వచ్చో చెప్పాల్సిన పని లేదు. అమ్మేది కూడా ఎంచుకోవాల్సిన పని లేదు.",
      unknown: "కొనేవాళ్ల గురించి ఇప్పటికి మీరు చూసి నిర్ధారించిన విషయం లేదు.",
      hypothesis: "కొనేవాళ్ల గురించి మీకు ఒక ఊహ ఉంది. అది ఇంకా సరిచూడలేదు.",
      reportedWorkaround: "ఎవరో ఒక పనిని ఇప్పుడు ఎలా చేసుకుంటున్నారో చెప్పారు. అంత మాత్రాన వాళ్లు కొంటారని చెప్పలేం.",
      reportedQuestion: "మళ్లీ మళ్లీ వినిపించే ఒక ప్రశ్న గురించి చెప్పారు. అంత మాత్రాన వాళ్లు కొంటారని చెప్పలేం.",
      reportedFeedback: "మీరు విన్న అభిప్రాయం గురించి చెప్పారు. అంత మాత్రాన వాళ్లు కొంటారని చెప్పలేం.",
    },
    steps: {
      noNamedSkill: "రోజూ మళ్లీ మళ్లీ ఎదురయ్యే ఒక పని గుర్తు చేసుకుని కాగితం మీద రాయండి. ఏదీ గుర్తుకు రాకపోతే వదిలేయండి. ఏదీ కొనాల్సిన పని లేదు, ఎవరికీ సందేశం పంపాల్సిన పని లేదు, ఇక్కడ రాయాల్సిన పని లేదు.",
      unknown: "మీకు వచ్చేది ఉపయోగపడగల రోజువారీ పని ఏదైనా గమనించాలనుకుంటే, ఒక్కటి కాగితం మీద రాయండి. ఏదీ తట్టకపోతే వదిలేయొచ్చు.",
      hypothesis: "మీ ఊహ సరైందో కాదో తెలుసుకోవడానికి ఏ ఒక్క విషయం ఉపయోగపడుతుందో కాగితం మీద రాయండి. ఇప్పుడే ఎవరికీ అడగకండి, పంపకండి.",
      reportedWorkaround: "వాళ్లు ఇప్పుడు చేసే పనిలో మీకు వచ్చేది ఉపయోగపడగల ఒక్క దశను కాగితం మీద రాయండి.",
      reportedQuestion: "మళ్లీ మళ్లీ వచ్చే ప్రశ్న దేని గురించో, దానికి మీకు వచ్చేది ఎలా ఉపయోగపడగలదో కాగితం మీద రాయండి.",
      reportedFeedback: "విన్న అభిప్రాయంలో ఒక విషయాన్ని, దానికి మీకు వచ్చేది ఎలా ఉపయోగపడగలదో కాగితం మీద రాయండి.",
    },
  },
  hi: {
    title: "ध्यान देने लायक एक बात",
    open: "अभी कुछ बेचने का चुनाव छोड़ें और कागज़ पर एक बात देखें",
    noSkillOpen: "अभी नहीं पता कि मुझे कौन-सा काम आता है", back: "विचार ढूँढने पर लौटें",
    skill: "अपने हुनर के बारे में आपके शब्द",
    boundary: "कारोबार का कोई विचार नहीं चुना गया। यह सिर्फ़ कागज़ पर अभ्यास है। कोई खर्च या किसी से संपर्क नहीं होगा।",
    pause: "यहाँ रुकें", paused: "अभ्यास रुका है। कुछ बेचने का चुनाव नहीं हुआ और कुछ शुरू नहीं किया गया।", author: "अपना प्रस्ताव खुद लिखें",
    basis: {
      noNamedSkill: "अभी हुनर बताने या कुछ बेचने का चुनाव करने की ज़रूरत नहीं है।",
      unknown: "खरीदार के बारे में अभी कोई जाँची हुई बात नहीं है।",
      hypothesis: "खरीदार के बारे में आपका एक अंदाज़ा है। उसकी पुष्टि नहीं हुई है।",
      reportedWorkaround: "आपने बताया कि कोई यह काम अभी कैसे करता है। इससे माँग साबित नहीं होती।",
      reportedQuestion: "आपने एक सवाल बताया जो बार-बार आता है। इससे माँग साबित नहीं होती।",
      reportedFeedback: "आपने एक राय के बारे में बताया जो आपने सुनी। इससे माँग साबित नहीं होती।",
    },
    steps: {
      noNamedSkill: "याद करके रोज़मर्रा का एक काम कागज़ पर लिखें जो बार-बार सामने आता है। कुछ याद न आए तो खाली छोड़ दें। कुछ खरीदना, किसी को संदेश भेजना या यहाँ लिखना ज़रूरी नहीं है।",
      unknown: "कागज़ पर एक रोज़ का काम लिखें जिस पर आप ध्यान देना चाहेंगे और जिसमें आपका हुनर मदद कर सकता है। चाहें तो खाली छोड़ दें।",
      hypothesis: "कागज़ पर एक बात लिखें जिससे आपका अंदाज़ा जाँचा जा सके। अभी किसी से पूछें या कुछ भेजें नहीं।",
      reportedWorkaround: "कागज़ पर मौजूदा तरीके का एक ऐसा कदम लिखें जिसमें आपका हुनर मदद कर सकता है।",
      reportedQuestion: "कागज़ पर लिखें कि बार-बार आने वाला सवाल किस बारे में है और आपका हुनर उसके जवाब में कैसे मदद कर सकता है।",
      reportedFeedback: "कागज़ पर उस राय की एक बात लिखें और यह भी कि आपका हुनर उसमें कैसे मदद कर सकता है।",
    },
  },
};
