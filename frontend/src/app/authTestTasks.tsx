import { createContext } from "react";
import type { CanvasLocale } from "../features/founder_canvas/model";
export type AuthTestTask = "plan"|"orders"|"stock"|"cash"|"profit"|"schemes";
export const authTestTaskKeys:readonly AuthTestTask[]=["orders","cash","stock","profit","plan","schemes"];
export const AuthTestTaskContext=createContext<AuthTestTask|null>(null);
export function taskTab(task:AuthTestTask) {return task==="plan"||task==="profit"||task==="schemes"?task:"ledger" as const;}
const copies={
 en:{title:"What do you need today?",sub:"Open an actual test-account task. Use invented records only; no real money is moved.",home:"Tasks",business:"My Business",settings:"Settings",more:"Other checks",back:"All tasks",labels:{
 orders:["Orders and payments","Create a test order, record a handover or review its payments."],
 cash:["Cash and money owed","Check the cash and credit balance of a recorded order."],
 stock:["Stock and materials","Compare materials needed with stock you counted, or check a confirmed test order."],
 profit:["Price and profit","Work through a price and cost check. Missing facts stay unknown."],
 plan:["My plans and decisions","Record a test idea, check a quote or review a plan."],
 schemes:["Rules and help","Check the evidence available. A result is not an approval."]}},
 te:{title:"ఈ రోజు ఏ పని చేయాలి?",sub:"పరీక్ష ఖాతాలో పని ఎంచుకోండి. కల్పిత వివరాలే వాడండి. నిజమైన డబ్బు పంపడం లేదు.",home:"పనులు",business:"నా వ్యాపారం",settings:"సెట్టింగ్స్",more:"ఇతర పనులు",back:"అన్ని పనులు",labels:{
 orders:["ఆర్డర్లు, చెల్లింపులు","పరీక్ష ఆర్డర్ నమోదు చేయండి. సరుకు ఇచ్చారా, డబ్బు వచ్చిందా చూడండి."],
 cash:["డబ్బు, రావాల్సిన బాకీ","ఒక ఆర్డర్‌కు ఎంత డబ్బు వచ్చింది, ఇంకా ఎంత రావాలి చూడండి."],
 stock:["సరుకు, స్టాక్","కావాల్సిన సరుకు, లెక్కపెట్టిన నిల్వ పోల్చండి. లేదా ఖరారు పరీక్ష ఆర్డర్‌ను చూడండి."],
 profit:["ధర, లాభం","ధర, ఖర్చు చూసి లాభం ఎంతో తెలుసుకోండి. తెలియని లెక్కను ఊహించము."],
 plan:["నా వ్యాపార ప్లాన్లు, నిర్ణయాలు","పరీక్ష ఆలోచన, సరుకు ధర లేదా ప్లాన్ చూడండి."],
 schemes:["నిబంధనలు, సహాయం","ఉన్న సమాచారం చూడండి. ఇది అనుమతి కాదు."]}},
 hi:{title:"आज क्या काम करना है?",sub:"परीक्षण खाते का काम चुनें। सिर्फ काल्पनिक रिकॉर्ड डालें। असली पैसे नहीं भेजे जाते।",home:"काम",business:"मेरा कारोबार",settings:"सेटिंग्स",more:"दूसरे काम",back:"सारे काम",labels:{
 orders:["ऑर्डर और भुगतान","परीक्षण ऑर्डर दर्ज करें, सामान देने और पैसे मिलने की जानकारी देखें।"],
 cash:["नकद और बकाया","दर्ज ऑर्डर में कितना पैसा मिला और कितना बाकी है, देखें।"],
 stock:["सामान और स्टॉक","ज़रूरी सामान और गिने स्टॉक की तुलना करें, या पक्का परीक्षण ऑर्डर जाँचें।"],
 profit:["कीमत और मुनाफा","कीमत और खर्च का हिसाब करें। जो पता नहीं, उसे मानकर नहीं चलेंगे।"],
 plan:["मेरे प्लान और फैसले","परीक्षण विचार, भाव या प्लान की समीक्षा करें।"],
 schemes:["नियम और मदद","जो जानकारी मौजूद है उसे देखें। यह मंज़ूरी नहीं है।"]}}
} as const;
export const authTestTaskCopy=(locale:CanvasLocale)=>copies[locale];
export function AuthTestTaskMenu({locale,onChoose,compact=false}:{locale:CanvasLocale;onChoose:(t:AuthTestTask)=>void;compact?:boolean}){
 const w=copies[locale];
 return <section className="space-y-3 auth-task-menu" data-testid={compact?"private-owner-task-menu":"auth-test-task-menu"} lang={locale}>
   <header>{!compact&&<h1 className="text-xl font-extrabold">{w.title}</h1>}<p className="text-sm text-inkMuted">{w.sub}</p></header>
   <div className="grid gap-2 sm:grid-cols-2">
     {authTestTaskKeys.map(key=><button key={key} type="button" data-testid={"auth-task-"+key} onClick={()=>onChoose(key)} className="min-h-[56px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-3 text-start">
       <span className="block font-bold text-ink">{w.labels[key][0]}</span><span className="block text-sm text-inkMuted">{w.labels[key][1]}</span>
     </button>)}
   </div>
 </section>;
}
