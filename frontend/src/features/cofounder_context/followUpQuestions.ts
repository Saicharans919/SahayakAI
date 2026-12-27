import {safeOfflineText} from "../../offline/privacy";
import type {Language} from "../../i18n";
import {starterQuestions} from "./starterQuestions";
export type FollowUpTopic="skill"|"idea"|"price"|"rules"|"today"|"customers"|"records"|"office"|"document"|"general"|"quantity";
export const notebookTopics=["skill","price","customers","rules","records"] as const;
const extra={
 en:["What could I ask a possible customer before spending money?","What should I verify before recording a sale, expense or payment?","How can I check which public office handles this activity?","Which details should I verify before preparing a document?","What should I check before taking a next step?","How would an estimate change for {n} units? The price and costs still need checking.","Suggested question, not a report that something happened. Edit it before sending.","Assistant suggestion, for reference only"],
 te:["డబ్బు ఖర్చు చేసే ముందు కొనేవారిని ఏం అడగాలి?","అమ్మకం, ఖర్చు లేదా చెల్లింపు నమోదు చేసే ముందు ఏం చూసుకోవాలి?","ఈ పనికి ఏ ప్రభుత్వ కార్యాలయాన్ని సంప్రదించాలో ఎలా తెలుసుకోవాలి?","పత్రం తయారు చేసే ముందు ఏ వివరాలు చూసుకోవాలి?","తరువాత ఏమి చేయాలో నిర్ణయించే ముందు ఏం చూసుకోవాలి?","{n} యూనిట్లకు అంచనా ఎలా మారుతుంది? ధర, ఖర్చులు ఇంకా చూసుకోవాలి.","ఇది సూచించిన ప్రశ్న మాత్రమే. ఏదైనా జరిగిందని మీరు చెప్పినట్టు కాదు. పంపే ముందు మార్చుకోవచ్చు.","సహాయక్ సూచన, చూడటానికి మాత్రమే"],
 hi:["पैसे खर्च करने से पहले किसी संभावित ग्राहक से क्या पूछूँ?","बिक्री, खर्च या भुगतान दर्ज करने से पहले क्या जाँचूँ?","इस काम के लिए सही सरकारी दफ़्तर कैसे पता करूँ?","कागज़ तैयार करने से पहले कौन सी जानकारी जाँचूँ?","अगला कदम उठाने से पहले क्या जाँचूँ?","{n} इकाइयों पर अनुमान कैसे बदलेगा? दाम और खर्च अभी जाँचने हैं।","यह केवल सुझाया गया सवाल है, किसी घटना का रिकॉर्ड नहीं। भेजने से पहले बदल सकते हैं।","सहायक का सुझाव, सिर्फ़ संदर्भ के लिए"],
 kn:["ಹಣ ಖರ್ಚು ಮಾಡುವ ಮೊದಲು ಗ್ರಾಹಕರಿಗೆ ಏನು ಕೇಳಬಹುದು?","ಮಾರಾಟ, ವೆಚ್ಚ ಅಥವಾ ಪಾವತಿಯನ್ನು ದಾಖಲಿಸುವ ಮುನ್ನ ಏನು ನೋಡಬೇಕು?","ಈ ಕೆಲಸಕ್ಕೆ ಯಾವ ಸರ್ಕಾರಿ ಕಚೇರಿ ಎಂದು ಹೇಗೆ ತಿಳಿಯಲಿ?","ದಾಖಲೆ ತಯಾರಿಸುವ ಮೊದಲು ಯಾವ ಮಾಹಿತಿ ಪರಿಶೀಲಿಸಬೇಕು?","ಮುಂದಿನ ಹೆಜ್ಜೆಗೂ ಮುನ್ನ ಏನು ನೋಡಬೇಕು?","{n} ಘಟಕಗಳಿಗೆ ಅಂದಾಜು ಹೇಗೆ ಬದಲಾಗುತ್ತದೆ? ಬೆಲೆ ಮತ್ತು ವೆಚ್ಚ ಇನ್ನೂ ಪರಿಶೀಲಿಸಬೇಕು.","ಇದು ಸಲಹೆಯ ಪ್ರಶ್ನೆ ಮಾತ್ರ. ಘಟನೆ ನಡೆದಿದೆ ಎಂಬ ದಾಖಲೆಯಲ್ಲ. ಕಳುಹಿಸುವ ಮೊದಲು ಬದಲಿಸಬಹುದು.","ಸಹಾಯಕ್ ಸಲಹೆ, ಉಲ್ಲೇಖಕ್ಕೆ ಮಾತ್ರ"],
 ta:["பணம் செலவழிக்கும் முன் வாங்கக்கூடியவரிடம் என்ன கேட்கலாம்?","விற்பனை, செலவு அல்லது பணம் செலுத்தியதைப் பதிவு செய்யும் முன் எதைச் சரிபார்க்க வேண்டும்?","இந்த வேலைக்கு எந்த அரசு அலுவலகத்தை அணுக வேண்டும் என்று எப்படி அறிவது?","ஆவணம் தயாரிக்கும் முன் என்ன தகவல்களைச் சரிபார்க்க வேண்டும்?","அடுத்த படிக்கு முன் எதைச் சரிபார்க்க வேண்டும்?","{n} அலகுகளுக்கு மதிப்பீடு எப்படி மாறும்? விலை மற்றும் செலவு இன்னும் சரிபார்க்கப்பட வேண்டும்.","இது பரிந்துரைக்கப்பட்ட கேள்வி. எதுவும் நடந்ததாகப் பதிவு செய்யவில்லை. அனுப்பும் முன் மாற்றலாம்.","சஹாயக் பரிந்துரை, பார்வைக்கு மட்டும்"],
 ml:["പണം ചെലവാക്കും മുമ്പ് വാങ്ങാൻ സാധ്യതയുള്ള ആളോട് എന്ത് ചോദിക്കാം?","വിൽപ്പനയോ ചെലവോ പണമടച്ചതോ രേഖപ്പെടുത്തും മുമ്പ് എന്ത് നോക്കണം?","ഈ ജോലിക്ക് ഏത് സർക്കാർ ഓഫീസ് എന്ന് എങ്ങനെ കണ്ടെത്താം?","രേഖ തയ്യാറാക്കും മുമ്പ് എന്തൊക്കെ വിവരങ്ങൾ പരിശോധിക്കണം?","അടുത്ത നടപടി എടുക്കും മുമ്പ് എന്ത് പരിശോധിക്കണം?","{n} യൂണിറ്റിന് കണക്ക് എങ്ങനെ മാറും? വിലയും ചെലവും ഇനിയും പരിശോധിക്കണം.","ഇത് നിർദ്ദേശിച്ച ചോദ്യം മാത്രം. ഒന്നും നടന്നതായി രേഖപ്പെടുത്തിയിട്ടില്ല. അയയ്ക്കും മുമ്പ് മാറ്റാം.","സഹായകിന്റെ നിർദ്ദേശം, കാണാൻ മാത്രം"]
} as const;
export function followUpQuestion(language:Language,kind:FollowUpTopic,n?:number){
 const local=extra[language]??extra.en,base=starterQuestions(language).questions;
 if(kind==="quantity"){if(typeof n!=="number"||!Number.isSafeInteger(n)||n<1||n>100000)return null;return local[5].replace("{n}",String(n));}
 return {skill:base[0],idea:base[1],price:base[2],rules:base[3],today:base[4],customers:local[0],records:local[1],office:local[2],document:local[3],general:local[4]}[kind]??null;
}
export function followUpCaption(language:Language){return (extra[language]??extra.en)[6];}
export function referenceCaption(language:Language){return (extra[language]??extra.en)[7];}
export function topicForReturnedIntent(value:unknown):FollowUpTopic{
 switch(value){case "record_money":case "record_sale":case "record_expense":return "records";case "explore_business":return "idea";case "plan_profit":return "price";case "check_schemes":return "rules";case "locate_office":return "office";case "generate_document":return "document";default:return "general";}
}

/** A returned suggestion may be shown as a short reference. Never use this result as a request or update a business field. */
export function referenceOnly(raw:unknown):string|null{
 if(typeof raw!=="string"||raw.length>160||!raw.trim())return null;
 const input=raw.normalize("NFC").trim(), probe=input.normalize("NFKC");
 if(safeOfflineText(input,160)!==input)return null;
 // Some customer/account references are short enough to look like ordinary quantities.
 const identifier=/(?:\b(?:id|identifier|account|acct|a\s*\/\s*c|mobile|phone|pin|otp|pan|password|passcode|passport|aadhaar|aadhar|bank number|security code)\b|आईडी|खाता|मोबाइल|आधार|फ़ोन|फोन|पिन|ఐడీ|ఐడి|ఖాతా|ఫోన్|ఆధార్|పిన్)/iu;
 if(identifier.test(probe)&&(/[\p{Nd}]/u.test(probe)||/[:=#]/u.test(probe)))return null;
 if(/^(?:\p{Nd}[ -]?){4,}$|(?:otp|password|phone|pin|aadhaar|account|passcode|security code|पासवर्ड|ओटीपी|पिन|खाता|పాస్‌వర్డ్|ఓటీపీ|పిన్|ఖాతా)\s*[:=#]/iu.test(input))return null;
 if(/[\p{Cc}\p{Cf}<>]/u.test(input)||/(?:https?:\/\/|www\.|[\w.+-]+@[\w.]+\.[a-z]{2,})/iu.test(input))return null;
 if(/(?:\p{Nd}[\s-]?){8,}|\b[A-Z]{5}\p{Nd}{4}[A-Z]\b/iu.test(input))return null;
 return input;
}
