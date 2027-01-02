import {useLayoutEffect, useRef, useState} from "react";
import type {CanvasLocale} from "../founder_canvas/model";
import {FoodDeliveryChannelResources, type FoodDeliveryPlatform} from "../f05_support/FoodDeliveryChannelResources";

// A local paper checklist, not a PlannerRoadmap or evidence receipt. Each
// question is deliberately provisional; browsing it never completes a step.
const copy = {
 en: {
  title:"Plan what to check next", intro:"Pick one of the 12 questions below to prepare for starting a business. This list is not an AI plan or approval to start. First ask a possible customer without buying anything.",
  details:"See 12 setup questions (optional)", choose:"Choose one question to work on", caution:"These questions do not confirm demand, permissions, costs or eligibility. Do not spend or borrow on this basis.",
  later:"Practise handling one fictional order", boundary:"This clears the plan you just made and starts a new, made-up order. You'll check costs, delivery and whether the customer paid. No details carry over, no records are created and no money is moved.",
  confirm:"Clear this draft and start practice", cancel:"Keep this draft",
  phases:[
   ["Who might buy?","Name one type of person who could need your offer. Ask them about their need without spending."],
   ["Check the need","Ask when they last needed it and what they use now. Interest alone is not an order."],
   ["Place to work","Where could you do this work safely? Find out whether permission or rent needs checking before committing."],
   ["Tools and equipment","List what you already have and one essential tool you still need. Do not buy it just to test interest."],
   ["Materials and suppliers","Ask for an exact quotation with quantity, date and delivery costs. Keep unknown costs blank."],
   ["Money needed to start","Use the cash check for a small trial. Separate business cash from household money and expected receipts."],
   ["Price","Ask which price buyers actually consider, then compare it with your known costs. Do not assume a sale or profit."],
   ["Funding choices","Check whether a smaller no-spend trial fits. Do not assume or apply for a loan from this checklist."],
   ["Rules to verify","Use the optional permit question and explicitly confirm where you work. Check requirements with the relevant authority."],
   ["Where to sell","Choose one sales channel to investigate. Check whether it serves your area and ask about costs."],
   ["Small launch trial","Only rehearse a small batch or one order. Review what you learned before spending or increasing the batch."],
   ["Next day-to-day action","Use the fictional order practice to check costs, delivery, payment and what to change next."],
  ]
 },
 te: {
  title:"తర్వాత ఏం తెలుసుకోవాలి?", intro:"వ్యాపారం మొదలుపెట్టే ముందు తెలుసుకోవాల్సిన 12 విషయాల్లో ఒకటి ఎంచుకోండి. ఇది AI తయారు చేసిన ప్లాన్ కాదు, వ్యాపారం మొదలుపెట్టడానికి అనుమతి కూడా కాదు. ముందు ఏమీ కొనకుండా కొనేవాళ్లలో ఒకరిని అడగండి.",
  details:"వ్యాపారం మొదలుపెట్టే ముందు 12 ప్రశ్నలు చూడండి (మీ ఇష్టం)", choose:"ఒక ప్రశ్న ఎంచుకోండి", caution:"డిమాండ్, అనుమతులు, ఖర్చు, అర్హత ఇంకా నిర్ధారణ కాలేదు. ఈ ప్రశ్నల ఆధారంగా ఖర్చు పెట్టకండి, అప్పు తీసుకోకండి.",
  later:"ఒక ఆర్డర్‌ని ఊహించి చూసుకుందాం", boundary:"ఇప్పటి ప్లాన్ పోతుంది. కొత్త ఆర్డర్‌ని ఊహించి ఖర్చు, సరుకు ఇవ్వడం, డబ్బు వచ్చిందా లేదా చూసుకుందాం. పాత వివరాలు రావు, ఖాతాలో రికార్డులు చేరవు, నిజంగా డబ్బు చేతులు మారదు.",
  confirm:"ఈ ప్లాన్ తీసేసి సాధన మొదలుపెట్టండి", cancel:"ఈ ప్లాన్ ఉంచండి",
  phases:[
   ["ఎవరు కొనొచ్చు?","మీ పని ఎవరికి అవసరం అవుతుందో ఒక రకమైన కొనుగోలుదారుని ఎంచుకోండి. ఖర్చు చేయకుండా వారి అవసరం గురించి అడగండి."],
   ["అవసరం తెలుసుకోవడం","చివరిసారి ఈ అవసరం ఎప్పుడు వచ్చిందో, ఇప్పుడు ఏది వాడుతున్నారో అడగండి. ఆసక్తి అంటే ఆర్డర్ కాదు."],
   ["పని చేసే స్థలం","ఈ పని సురక్షితంగా ఎక్కడ చేయగలరు? అద్దె లేదా అనుమతి అవసరమా అని ముందుగా తెలుసుకోండి."],
   ["పనిముట్లు","మీ దగ్గర ఉన్న పనిముట్లు, ఇంకా కావాల్సిన ఒక ముఖ్యమైన పనిముట్టు రాయండి. ఆసక్తి తెలుసుకోవడానికే కొనకండి."],
   ["సరుకు ఎక్కడ దొరుకుతుంది?","సంఖ్య, తేదీ, సరుకు చేరే ఖర్చుతో ధర వివరాలు అడగండి. తెలియని ఖర్చును ఖాళీగా ఉంచండి."],
   ["మొదట కావాల్సిన డబ్బు","చిన్న ప్రయత్నానికి డబ్బు లెక్క చూడండి. ఇంటి ఖర్చు, వ్యాపారానికి పక్కన పెట్టిన డబ్బు, ఇంకా రావాల్సిన డబ్బు వేరుగా ఉంచండి."],
   ["ధర","కొనేవారు ఏ ధరను ఆలోచిస్తున్నారో అడిగి, తెలిసిన ఖర్చుతో పోల్చండి. అమ్మకం లేదా లాభం ఊహించకండి."],
   ["డబ్బు ఎలా సమకూర్చుకోవాలి?","ఖర్చు లేని చిన్న ప్రయత్నం చేయగలరా చూడండి. ఈ జాబితా ఆధారంగా అప్పుకు దరఖాస్తు చేయకండి."],
   ["తనిఖీ చేయాల్సిన నిబంధనలు","అనుమతి ప్రశ్నను తెరిచి నిజంగా పని చేసే ప్రాంతాన్ని ఎంచుకోండి. స్థానిక అధికారులను అడగండి."],
   ["ఎక్కడ అమ్మాలి?","ఒక అమ్మే మార్గం ఎంచుకుని అది మీ ప్రాంతంలో ఉందో, ఖర్చు ఎంతో అడగండి."],
   ["చిన్న ప్రయత్నం","చిన్న మొత్తంలో లేదా ఒక ఆర్డర్‌తో కాగితం మీద సాధన చేయండి. ఖర్చు లేదా సంఖ్య పెంచే ముందు ఏం తెలిసిందో చూడండి."],
   ["రోజువారీ పని","కల్పిత ఆర్డర్‌తో ఖర్చు, సరుకు ఇవ్వడం, డబ్బు రావడం, తర్వాత ఏం మార్చాలో సాధన చేయండి."],
  ]
 },
 hi: {
  title:"आगे क्या पता करें?", intro:"कारोबार शुरू करने से पहले नीचे दिए 12 सवालों में से एक चुनें। यह AI का प्लान नहीं है, न कारोबार शुरू करने की मंज़ूरी। पहले बिना कुछ खरीदे किसी ऐसे व्यक्ति से पूछें जो आपका ग्राहक बन सकता है।",
  details:"कारोबार शुरू करने से पहले 12 सवाल देखें (चाहें तो)", choose:"एक सवाल चुनें", caution:"माँग, अनुमति, खर्च या पात्रता की पुष्टि नहीं हुई है। इस सूची के आधार पर खर्च न करें या कर्ज़ न लें।",
  later:"एक काल्पनिक ऑर्डर कैसे सँभालें", boundary:"अभी बनाया प्लान हट जाएगा। एक नए काल्पनिक ऑर्डर में खर्च, सामान देना और पैसे मिले या नहीं, देखें। पुराने जवाब आगे नहीं जाएँगे, कोई रिकॉर्ड नहीं बनेगा और असली पैसे नहीं जाएँगे।",
  confirm:"यह ड्राफ्ट साफ़ करके अभ्यास शुरू करें", cancel:"यह ड्राफ्ट रखें",
  phases:[
   ["कौन खरीदेगा?","एक तरह का ग्राहक सोचें जिसे आपका काम चाहिए हो सकता है। बिना खर्च किए उसकी ज़रूरत पूछें।"],
   ["ज़रूरत की जाँच","पूछें आख़िरी बार ज़रूरत कब पड़ी और अभी वह क्या इस्तेमाल करता है। रुचि का मतलब ऑर्डर नहीं है।"],
   ["काम करने की जगह","इस काम को सुरक्षित तरीके से कहाँ कर सकते हैं? किराए या अनुमति के बारे में पहले पता करें।"],
   ["औज़ार और सामान","जो औज़ार हैं और जो एक ज़रूरी औज़ार नहीं है, लिखें। सिर्फ़ रुचि जाँचने के लिए उसे न खरीदें।"],
   ["सामान कहाँ से लें?","मात्रा, तारीख़ और पहुँचाने के खर्च सहित भाव पूछें। अज्ञात खर्च खाली रखें।"],
   ["शुरुआत में पैसे","छोटे प्रयास का नकद हिसाब देखें। कारोबार के पैसे, घर के पैसे और आने वाले पैसे अलग रखें।"],
   ["कीमत","पूछें ग्राहक किस कीमत पर विचार करता है, फिर ज्ञात खर्च से तुलना करें। बिक्री या मुनाफा न मानें।"],
   ["पैसे जुटाना","देखें कि बिना खर्च किए छोटा प्रयास हो सकता है या नहीं। इस सूची से कर्ज़ का आवेदन न करें।"],
   ["जाँचने वाले नियम","अनुमति वाला सवाल खोलें और असली काम का इलाका चुनें। संबंधित अधिकारी से जाँचें।"],
   ["कहाँ बेचें?","एक बिक्री का रास्ता चुनें; पूछें वह आपके इलाके में चलता है या नहीं और उसका खर्च क्या है।"],
   ["छोटा शुरुआत का प्रयास","एक ऑर्डर या छोटे बैच का कागज़ पर अभ्यास करें। खर्च या बैच बढ़ाने से पहले सीख पर सोचें।"],
   ["रोज़ का अगला काम","काल्पनिक ऑर्डर में खर्च, सामान देना, भुगतान और अगला बदलाव जाँचें।"],
  ]
 }
} as const;

export function GuidedContinuation({locale,stage,onDailyPractice,isCurrent,onOpenCheck,compact=false}:{
 locale:CanvasLocale; stage:"review"|"receipt"; onDailyPractice:()=>void; isCurrent:()=>boolean; compact?:boolean;
 onOpenCheck?:(kind:"cost"|"rules")=>void;
}) {
 const w=copy[locale], [phase,setPhase]=useState(0),[confirm,setConfirm]=useState(false);
 const [platform,setPlatform]=useState<FoodDeliveryPlatform|null>(null);
 const actionCopy=({
  en:{cost:"Open the cost check for this idea",rules:"Open the permission and local rules check",food:"If you want to sell prepared food through an app, choose the app to check.",none:"Not using these apps / not sure"},
  te:{cost:"ఈ ఆలోచనకు ఖర్చుల లెక్క తెరవండి",rules:"స్థానిక నిబంధనలు, అనుమతి గురించి చూడండి",food:"వండిన ఆహారాన్ని యాప్ ద్వారా అమ్మాలనుకుంటే, తెలుసుకోవాల్సిన యాప్ ఎంచుకోండి.",none:"ఈ యాప్‌లు వాడను / ఇంకా తెలియదు"},
  hi:{cost:"इस विचार के खर्च का हिसाब खोलें",rules:"स्थानीय नियम और अनुमति की जाँच खोलें",food:"अगर पका हुआ खाना ऐप से बेचना चाहते हैं, तो जाँच के लिए ऐप चुनें।",none:"इन ऐप का इस्तेमाल नहीं / अभी पक्का नहीं"},
 })[locale];
 const live=useRef<object|null>(null), disclosure=useRef<HTMLDetailsElement>(null);
 const token={};
 useLayoutEffect(()=>{live.current=token;return()=>{live.current=null}},[token]);
 const current=()=>live.current===token&&isCurrent();
 return <section aria-label={stage==="review"?w.title:w.later} data-testid="local-founder-guided-continuation" className="min-w-0 space-y-2 rounded-xl border border-borderSubtle p-3 break-words">
  {stage==="review"&&<>{!compact&&<><h3 className="font-semibold">{w.title}</h3><p className="text-sm">{w.intro}</p></>}
   <details ref={disclosure} onToggle={e=>{if(!e.currentTarget.open&&current()){setPhase(0);setPlatform(null);}}}>
    <summary data-testid="local-founder-setup-toggle" className="flex min-h-[48px] cursor-pointer items-center font-semibold">{w.details}</summary>
    {compact&&<p className="text-sm">{w.intro}</p>}
    <label className="block space-y-1">{w.choose}<select data-testid="local-founder-setup-phase" value={phase} className="min-h-[48px] min-w-0 w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-ink"
     onChange={e=>{const raw=Number(e.currentTarget.value);if(current()&&disclosure.current?.open&&Number.isInteger(raw)&&raw>=0&&raw<w.phases.length){setPhase(raw);setPlatform(null);}}}>
      {w.phases.map(([label],index)=><option key={index} value={index}>{label}</option>)}
     </select></label>
    <p data-testid="local-founder-setup-question" className="py-2" role="status">{w.phases[phase][1]}</p>
    {onOpenCheck&&(phase===5||phase===8)&&<button type="button" className="min-h-[48px] rounded-xl border border-primary bg-primarySoft px-3 text-start font-semibold text-ink" data-testid="local-founder-setup-open-check" onClick={()=>{if(current()&&disclosure.current?.open)onOpenCheck(phase===8?"rules":"cost")}}>{phase===8?actionCopy.rules:actionCopy.cost}</button>}
    {phase===9&&<div className="space-y-2" data-testid="local-founder-food-channel-choice">
      <p>{actionCopy.food}</p>
      <div className="grid gap-2" role="group" aria-label={actionCopy.food}>
      {(["zomato","swiggy",null] as const).map(item=><button type="button" key={item??"none"} data-testid={"local-founder-food-channel-"+(item??"none")} aria-pressed={platform===item} className={"min-h-[48px] rounded-xl border px-3 text-start font-semibold text-ink "+(platform===item?"border-primary bg-primarySoft ring-2 ring-primary":"border-borderStrong bg-surfaceRaised")} onClick={()=>{if(current()&&disclosure.current?.open&&phase===9&&platform!==item){live.current=null;setPlatform(item);}}}>{item==="zomato"?"Zomato":item==="swiggy"?"Swiggy":actionCopy.none}</button>)}
      </div>
      {platform&&<FoodDeliveryChannelResources platform={platform} language={locale}/>}
    </div>}
    <p className="text-sm text-inkMuted">{w.caution}</p>
   </details></>}
  <div>
   <button type="button" aria-expanded={confirm} data-testid="local-founder-daily-open" className="min-h-[48px] rounded-xl border border-borderStrong px-3 py-2 text-start" onClick={()=>{if(current()){live.current=null;setConfirm(!confirm)}}}>{w.later}</button>
   {confirm&&<>
    <p className="text-sm py-2">{w.boundary}</p>
    <div className="flex flex-wrap gap-2">
     <button type="button" data-testid="local-founder-daily-confirm" className="min-h-[48px] rounded-xl border border-primary bg-primarySoft px-3 py-2 text-start" onClick={()=>{if(current()){live.current=null;onDailyPractice()}}}>{w.confirm}</button>
     <button type="button" data-testid="local-founder-daily-cancel" className="min-h-[48px] rounded-xl border border-borderStrong px-3 py-2 text-start" onClick={()=>{if(current()){live.current=null;setConfirm(false)}}}>{w.cancel}</button>
    </div></>}
  </div>
 </section>
}
