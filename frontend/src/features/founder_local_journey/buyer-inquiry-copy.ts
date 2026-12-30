import type { CanvasLocale } from "../founder_canvas/model";
import type { KnownSuggestion } from "./model";

// A private question and change criterion, never evidence of actual buyers or permission to spend.
type Prompt = readonly [question: string, criterion: string];
type SkillPrompts = Record<KnownSuggestion["skill"], readonly [Prompt, Prompt]>;
const prompts: Record<CanvasLocale, SkillPrompts> = {
  en: {
    cook: [
      ["Ask someone you could reach who might buy lunch: What do you usually eat for lunch, and what's difficult about getting it?", "If this need comes up again, adapt your meal or pickup time; if not, change the idea. Don't buy ingredients yet."],
      ["Ask someone who buys snacks: What do you usually buy, and when or why do you choose it?", "If a need repeats, describe a snack that fits it; otherwise change the idea. Don't make a sample yet."],
    ], sew: [
      ["Ask someone who gets clothes altered: What change do you need, and how do you get it done now?", "If that need repeats, describe the alteration service; otherwise try a different service. Don't spend yet."],
      ["Ask a bag user: What do you carry, and what's inconvenient about the bag you use now?", "If that need repeats, sketch a bag for it; otherwise change the design. Don't buy materials."],
    ], repair: [
      ["Ask someone with an item needing repair: What is broken, and how do you deal with it now?", "If the same issue repeats, describe a repair you can safely do; otherwise narrow or change the service."],
      ["Ask someone you could reach: What repair do you need often, and what's hard about getting it done?", "If that repair need repeats, focus on it; otherwise explore a different need. No visit or purchase is required."],
    ], teach: [
      ["Ask a possible learner: What topic is difficult, and what help do you use now?", "If the topic repeats, outline a short lesson for it; otherwise change the topic."],
      ["Ask possible learners: What topic do you need help with, and when could you learn together?", "If topic and timing agree, outline a group lesson; otherwise change the topic or timing."],
    ], sell: [
      ["Ask a possible buyer: What item do you buy often, and what's hard about getting it now?", "If that need repeats, describe the item and check a supplier later; otherwise change the item. Don't buy stock."],
      ["Ask a possible buyer: What size or type of item do you need, and how soon?", "If answers point to one type, check supplier terms before offering a pre-order; otherwise change the item."],
    ],
  },
  te: {
    cook: [
      ["మధ్యాహ్నం భోజనం కొనేవారిని అడగండి: సాధారణంగా ఏం తింటారు? భోజనం తెచ్చుకోవడంలో ఏం ఇబ్బంది ఉంది?", "అదే అవసరం మళ్లీ వినిపిస్తే భోజనం లేదా తీసుకునే సమయం మార్చి చూడండి. లేకపోతే ఆలోచన మార్చండి. ఇప్పుడే సరుకులు కొనొద్దు."],
      ["టిఫిన్ కొనేవారిని అడగండి: ఏ టిఫిన్ కొంటారు? ఎప్పుడు, ఎందుకు కొంటారు?", "అదే అవసరం మళ్లీ వస్తే దానికి సరిపోయే టిఫిన్ గురించి చెప్పండి. లేకపోతే ఆలోచన మార్చండి. ఇప్పుడే వండొద్దు."],
    ], sew: [
      ["దుస్తులు సరిచేయించుకునేవారిని అడగండి: ఏ మార్పు కావాలి? ఇప్పుడెలా చేయించుకుంటున్నారు?", "అదే అవసరం మళ్లీ వస్తే ఆ పని ఎలా చేస్తారో చెప్పండి. లేకపోతే వేరే పని చూడండి. ఇప్పుడే ఖర్చు చేయొద్దు."],
      ["సంచి వాడేవారిని అడగండి: అందులో ఏం తీసుకెళ్తారు? ఇప్పుడు వాడే సంచితో ఏం ఇబ్బంది ఉంది?", "అదే అవసరం మళ్లీ వస్తే సంచి ఎలా ఉండాలో గీసి చూడండి. లేకపోతే నమూనా మార్చండి. సామాను కొనొద్దు."],
    ], repair: [
      ["మరమ్మత్తు అవసరమైన వారిని అడగండి: ఏది పాడైంది? ఇప్పుడెలా ఆ సమస్యను ఎదుర్కొంటున్నారు?", "అదే సమస్య మళ్లీ వస్తే మీరు సురక్షితంగా చేయగల మరమ్మత్తు గురించి చెప్పండి. లేకపోతే పని మార్చండి."],
      ["మీరు మాట్లాడగలిగే వారిని అడగండి: తరచూ ఏది బాగుచేయించుకోవాలి? చేయించుకోవడంలో ఏం ఇబ్బంది ఉంది?", "అదే పని మళ్లీ వినిపిస్తే దానిపై దృష్టి పెట్టండి. లేకపోతే మరో అవసరం చూడండి. ఎక్కడికీ వెళ్లాల్సిన పని లేదు, ఏదీ కొనొద్దు."],
    ], teach: [
      ["నేర్చుకునే వారిని అడగండి: ఏ విషయం కష్టంగా ఉంది? ఇప్పుడు ఎవరి సహాయం తీసుకుంటున్నారు?", "అదే విషయం మళ్లీ వస్తే దానిపై చిన్న పాఠం సిద్ధం చేయండి. లేకపోతే విషయం మార్చండి."],
      ["నేర్చుకునే వారిని అడగండి: ఏ విషయం నేర్చుకోవాలి? కలిసి ఏ సమయంలో నేర్చుకోగలరు?", "విషయం, సమయం సరిపోతే చిన్న తరగతి గురించి ఆలోచించండి. లేకపోతే విషయం లేదా సమయం మార్చండి."],
    ], sell: [
      ["కొనే అవకాశం ఉన్నవారిని అడగండి: తరచూ ఏ వస్తువు కొంటారు? అది దొరకడంలో ఏం ఇబ్బంది ఉంది?", "అదే అవసరం మళ్లీ వస్తే వస్తువు ఎలా ఉండాలో నిర్ణయించి తరువాత సరఫరాదారు వివరాలు చూడండి. లేకపోతే వస్తువు మార్చండి. సరుకు కొనొద్దు."],
      ["కొనే అవకాశం ఉన్నవారిని అడగండి: ఏ రకం లేదా పరిమాణం కావాలి? ఎంత త్వరగా కావాలి?", "ఒకే రకం అవసరం మళ్లీ కనిపిస్తే ముందుగా ఆర్డర్ అడిగే ముందు సరఫరాదారు షరతులు చూడండి. లేకపోతే వస్తువు మార్చండి."],
    ],
  },
  hi: {
    cook: [
      ["दोपहर का खाना खरीदने वाले से पूछें: आप आम तौर पर क्या खाते हैं? खाना मिलने में क्या परेशानी है?", "वही ज़रूरत फिर सुनें तो खाना या लेने का समय बदलें; नहीं तो विचार बदलें। अभी सामान न खरीदें।"],
      ["नाश्ता खरीदने वाले से पूछें: आप कौन सा नाश्ता खरीदते हैं, कब और क्यों?", "वही ज़रूरत फिर आए तो बिना बनाए उसके मुताबिक नाश्ता सुझाएँ; नहीं तो विचार बदलें।"],
    ], sew: [
      ["कपड़ा ठीक करवाने वाले से पूछें: क्या बदलाव चाहिए और अभी कैसे करवाते हैं?", "वही ज़रूरत फिर आए तो उस सिलाई का काम सोचें; नहीं तो काम बदलें। अभी खर्च न करें।"],
      ["थैला इस्तेमाल करने वाले से पूछें: उसमें क्या रखते हैं और मौजूदा थैले में क्या परेशानी है?", "वही ज़रूरत फिर आए तो उसके हिसाब से थैले की रूपरेखा बनाएँ; नहीं तो डिज़ाइन बदलें। सामान न खरीदें।"],
    ], repair: [
      ["मरम्मत की ज़रूरत वाले से पूछें: क्या खराब है और अभी उससे कैसे काम चला रहे हैं?", "वही समस्या फिर आए तो अपनी क्षमता के भीतर सुरक्षित मरम्मत का काम सोचें; नहीं तो काम बदलें।"],
      ["किसी ऐसे व्यक्ति से पूछें जिससे बात कर सकें: किस चीज़ की मरम्मत बार-बार करवानी पड़ती है और इसमें क्या दिक्कत है?", "वही काम फिर सामने आए तो उस पर ध्यान दें; नहीं तो दूसरी ज़रूरत समझें। अभी कहीं जाना या कुछ खरीदना ज़रूरी नहीं।"],
    ], teach: [
      ["किसी सीखने वाले से पूछें: कौन सा विषय कठिन है और अभी किस तरह मदद लेते हैं?", "वही विषय फिर आए तो उस पर एक छोटा पाठ सोचें; नहीं तो विषय बदलें।"],
      ["सीखने वालों से पूछें: किस विषय में मदद चाहिए और किस समय साथ पढ़ सकते हैं?", "विषय और समय मिलें तो छोटी कक्षा की रूपरेखा बनाएँ; नहीं तो विषय या समय बदलें।"],
    ], sell: [
      ["संभावित खरीदार से पूछें: आप कौन सी चीज़ अक्सर खरीदते हैं और उसे पाने में क्या मुश्किल है?", "वही ज़रूरत फिर आए तो चीज़ तय करें और बाद में सप्लायर देखें; नहीं तो चीज़ बदलें। अभी स्टॉक न खरीदें।"],
      ["संभावित खरीदार से पूछें: किस आकार या किस तरह की चीज़ चाहिए और कब तक?", "एक ही तरह की ज़रूरत सामने आए तो प्री-ऑर्डर की बात करने से पहले सप्लायर की शर्तें जाँचें। नहीं तो चीज़ बदलें।"],
    ],
  },
};
const fallback: Record<CanvasLocale, Prompt> = {
  en: ["Ask someone you could reach who might need your offer: How do you handle this need now, and what's difficult about it?", "If the difficulty repeats, adapt your offer; otherwise look for a different need. Don't spend or take orders yet."],
  te: ["మీ పనివల్ల ఉపయోగం కలిగే అవకాశం ఉన్నవారిని అడగండి: ఈ అవసరాన్ని ఇప్పుడెలా తీర్చుకుంటున్నారు? అందులో ఏం ఇబ్బంది ఉంది?", "అదే ఇబ్బంది మళ్లీ వినిపిస్తే దానికి తగ్గట్టు మీ ఆలోచన మార్చండి. లేకపోతే మరో అవసరం చూడండి. ఇప్పుడే ఖర్చు చేయొద్దు, ఆర్డర్లు తీసుకోవద్దు."],
  hi: ["किसी ऐसे व्यक्ति से पूछें जिसे आपके काम की ज़रूरत हो सकती है: अभी यह ज़रूरत कैसे पूरी करते हैं और क्या दिक्कत है?", "वही दिक्कत फिर आए तो अपना विचार उसके मुताबिक बदलें; नहीं तो दूसरी ज़रूरत समझें। अभी खर्च न करें या ऑर्डर न लें।"],
};
export function contextualBuyerInquiry(locale: CanvasLocale, suggestion: KnownSuggestion | null) {
  const [question, criterion] = suggestion ? prompts[locale][suggestion.skill][suggestion.option] : fallback[locale];
  return { question, criterion };
}
