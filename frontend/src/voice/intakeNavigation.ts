import type {CanvasLocale} from "../features/founder_canvas/model";
export type IntakeMove="next"|"back"|"pause";
export type IntakePosition=0|1|2;
const phrases={
 en:{next:["Next question","Next"],back:["Previous question","Go back","Back"],pause:["Pause here","Pause"]},
 te:{next:["తర్వాతి ప్రశ్న","తరువాతి ప్రశ్న","తర్వాత","taruvati prashna","tarvata"],back:["ముందు ప్రశ్న","వెనక్కి","venakki"],pause:["ఇక్కడ ఆపు","కాసేపు ఆపు","ikkada aapu","kasepu aapu"]},
 hi:{next:["अगला सवाल","आगे चलें","agla sawal","aage chalein"],back:["पिछला सवाल","पीछे जाओ","pichhla sawal","peeche jao"],pause:["यहीं रुकें","अभी रुकें","yahin rukein","abhi rukein"]}
} as const;
export const intakeMoveCopy={
 en:{open:"Move between questions by voice",label:"Proposed action",confirm:"Do this action",unknown:"That doesn't match an available action. Edit the words or use the buttons.",help:"Say one of these. This moves between questions only; it does not check or save your plan.",pause:"Pause hides this practice draft on this screen. Reveal it here to return to the first question. Nothing is saved for later."},
 te:{open:"మాట్లాడి ప్రశ్న మార్చండి",label:"మీ మాటను ఇలా అర్థం చేసుకున్నాం",confirm:"అవును, ఇలా చేయండి",unknown:"ఈ మాటలు ఇక్కడ చేయగల పనికి సరిపోలలేదు. మాటలు మార్చండి లేదా బటన్ నొక్కండి.",help:"వీటిలో ఒకటి చెప్పండి. ఇది ప్రశ్నలను మాత్రమే మారుస్తుంది. మీ ప్రణాళికను తనిఖీ చేయదు, సేవ్ చేయదు.",pause:"ఆపితే ఈ తెరపై మీ వివరాలు కనిపించవు. ఇక్కడే మళ్లీ చూపిస్తే మొదటి ప్రశ్న దగ్గరికి వస్తారు. తర్వాత కోసం ఏమీ సేవ్ చేయము."},
 hi:{open:"बोलकर सवाल बदलें",label:"आपकी बात का मतलब यह समझा",confirm:"हाँ, ऐसा करें",unknown:"यहाँ इन शब्दों से कोई काम नहीं चुना जा सका। शब्द बदलें या बटन दबाएँ।",help:"इनमें से एक बात कहें। इससे सिर्फ़ सवाल बदलता है। आपकी योजना की जाँच नहीं होती और यह सेव नहीं होती।",pause:"रुकने पर इस स्क्रीन पर आपका अभ्यास छिप जाएगा। यहीं फिर से दिखाने पर पहला सवाल खुलेगा। बाद के लिए कुछ सेव नहीं होता।"}
} as const;
const norm=(s:string)=>s.normalize("NFC").trim().toLowerCase().replace(/[.।]$/u,"").trim().replace(/\s+/gu," ");
export function allowedIntakeMoves(step:IntakePosition,forward=true):IntakeMove[]{return [...(step<2&&forward?["next" as const]:[]),...(step>0?["back" as const]:[]),"pause"];}
export function moveExamples(locale:CanvasLocale,step:IntakePosition,forward=true){return allowedIntakeMoves(step,forward).map(move=>phrases[locale][move][0]);}
export function readIntakeMove(locale:CanvasLocale,step:IntakePosition,value:unknown,forward=true):IntakeMove|null{
 if(!Object.hasOwn(phrases,locale)||![0,1,2].includes(step)||typeof value!=="string"||!value.trim()||value.length>60||/[?？؟]/u.test(value))return null;
 const text=norm(value);return allowedIntakeMoves(step,forward).find(move=>phrases[locale][move].some(word=>norm(word)===text))??null;
}
export function moveLabel(locale:CanvasLocale,move:IntakeMove){return phrases[locale][move][0];}
