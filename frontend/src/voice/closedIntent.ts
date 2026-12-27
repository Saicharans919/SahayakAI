import type {CanvasLocale} from "../features/founder_canvas/model";
import type {Mode} from "../features/founder_local_journey/model";
const phrases={
  en:{critique:["Check my idea","I have a business idea","I have an idea"],discover:["Find an idea","I don't have an idea","I do not have an idea","Help me find a business idea"],operate:["Help with my business","I already run a business","I run a business"]},
  te:{critique:["నా ఆలోచన చూడండి","నాకు ఒక వ్యాపార ఆలోచన ఉంది","నా దగ్గర వ్యాపార ఆలోచన ఉంది","naaku idea undi","naa alochana chudandi"],discover:["నాకు ఆలోచన కావాలి","నాకు వ్యాపార ఆలోచన లేదు","నా దగ్గర వ్యాపార ఆలోచన లేదు","naaku idea ledu","naaku oka idea kavali"],operate:["నా వ్యాపారానికి సహాయం కావాలి","నేను ఇప్పటికే వ్యాపారం చేస్తున్నాను","nenu vyaparam chestunnanu","naa vyaparaniki sahayam kavali"]},
  hi:{critique:["मेरा आइडिया जाँचें","मेरे पास बिजनेस का आइडिया है","मेरे पास एक आइडिया है","mere paas idea hai","mera idea dekho"],discover:["आइडिया ढूँढें","मेरे पास बिजनेस का आइडिया नहीं है","मेरे पास कोई आइडिया नहीं है","mere paas idea nahi hai","mujhe idea chahiye"],operate:["मेरे कारोबार में मदद करें","मैं पहले से कारोबार करता हूँ","मैं पहले से कारोबार करती हूँ","main pehle se karobar karta hoon","main pehle se karobar karti hoon"]}
} as const;
export const commandCopy={
 en:{open:"Choose a path by voice",instruction:"Say one of these phrases, or keep using the buttons.",noMatch:"I couldn’t match this to one path. Edit the words, say it again or use a button.",choice:"Suggested path",confirm:"Choose this path"},
 te:{open:"మాట్లాడి దారి ఎంచుకోండి",instruction:"ఈ మాటల్లో ఒకటి చెప్పండి. లేదా బటన్ నొక్కండి.",noMatch:"ఒక్క దారి ఏదో తెలియలేదు. మాటలు మార్చండి, మళ్లీ చెప్పండి లేదా బటన్ నొక్కండి.",choice:"సూచించిన దారి",confirm:"ఈ దారి ఎంచుకోండి"},
 hi:{open:"बोलकर रास्ता चुनें",instruction:"इनमें से कोई एक बात कहें या बटन से चुनें।",noMatch:"एक रास्ता तय नहीं हुआ। शब्द बदलें, फिर बोलें या बटन दबाएँ।",choice:"सुझाया गया रास्ता",confirm:"यह रास्ता चुनें"}
} as const;
const modes:readonly Mode[]=["critique","discover","operate"];
const normalize=(s:string)=>s.normalize("NFC").trim().toLowerCase().replaceAll("’","'").replace(/[.।]$/u,"").trim().replace(/\s+/gu," ");
export function matchSpokenIntent(locale:CanvasLocale,value:unknown):Mode|null{
  if(!Object.hasOwn(phrases,locale)||typeof value!=="string"||value.length>120||!value.trim()||/[?？؟]/u.test(value))return null;
  const words=normalize(value);const result=modes.filter(mode=>phrases[locale][mode].some(p=>normalize(p)===words));return result.length===1?result[0]!:null;
}
export function commandExamples(locale:CanvasLocale){return modes.map(mode=>phrases[locale][mode][0]);}
