import { useLayoutEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { opportunityCopy as serviceCopy } from "../cofounder_context/opportunity-copy";
import { goodsCopy } from "../cofounder_context/goods-copy";
import { families, familyAssessment, supplierFirst, routes, reaches, stocks, tri, type Family, type FamilyDraft, type FamilyEdit, type FamilyCheck, type Pick } from "./cross-family";
import type { DiscoveryLocale } from "./discovery-trial";

const local = {
 open:["Compare a service with an item","ఒక పనిని, ఒక వస్తువును పోల్చి చూద్దాం","एक सेवा और एक सामान की तुलना करें"],
 service:["A service you could offer","మీరు చేయగల పని","एक सेवा जो आप दे सकते हैं"],
 goods:["An item you could offer","మీరు అమ్మగల వస్తువు","एक सामान जो आप बेच सकते हैं"],
 name:["What exactly would you offer?","మీరు ఏమి ఇవ్వాలనుకుంటున్నారు?","आप असल में क्या देना चाहते हैं?"],
 method:["How would you offer it?","ఎలా ఇవ్వాలనుకుంటున్నారు?","आप इसे कैसे देना चाहते हैं?"],
 compare:["Ways you could test without spending","ఖర్చు లేకుండా చూసే మార్గాలు","बिना खर्च आज़माने के रास्ते"],
 hint:["Fill in either side, or both. Only an option supported by your answers appears below. Being able to reach someone does not mean they will buy.","ఒక వైపు లేదా రెండు వైపులా మీకు తెలిసినది చెప్పండి. మీ సమాధానాలకు సరిపోయే దారే కింద కనిపిస్తుంది. మాట్లాడగలిగినంత మాత్రాన వారు కొంటారని కాదు.","एक तरफ या दोनों तरफ जो जानते हैं वह भरें। नीचे वही रास्ता दिखेगा जिसके लिए आपकी जानकारी पूरी है। किसी से बात कर पाना खरीदारी का वादा नहीं है।"],
 missing:["No option is ready yet. Answer what you know, leave this comparison, or come back later.","ఇంకా ఏ దారీ సిద్ధంగా లేదు. తెలిసినవి చెప్పండి లేదా తర్వాత రండి.","अभी कोई रास्ता तैयार नहीं है। जो जानते हैं बताएं, या बाद में लौटें।"],
 nextCheck:["What to check first","ముందు చూడాల్సిన విషయం","पहले क्या जाँचें"],
 blockedCheck:["Not ready with the details you gave","మీరు చెప్పిన వివరాలతో ఇది ఇంకా కుదరదు","आपके बताए जवाबों से यह अभी तैयार नहीं है"],
 unknownCheck:["One detail needs checking first","ముందు ఒక విషయం తెలుసుకోవాలి","पहले एक बात पता करनी है"],
 use:["Check this idea without spending","ఖర్చు చేయకుండా ఈ ఆలోచనను చూడండి","बिना खर्च इस विचार को जाँचें"],
 change:["Compare my options again","నా మార్గాలను మళ్లీ పోల్చు","मेरे रास्तों की फिर तुलना करें"],
 close:["Leave this comparison","ఈ పోలికను ఆపు","अभी तुलना छोड़ें"],
 supplierHold:["First check this exact item, its unit and availability with the supplier. Buyer-price checks stay on hold. When you have new information, compare again. No stock, price or order is assumed.","ముందు ఈ వస్తువు, దాని కొలత, ఎప్పుడు దొరుకుతుందో సరఫరాదారుని అడగండి. అప్పటిదాకా కొనేవారి ధర గురించి అడగక్కర్లేదు. కొత్త వివరాలు తెలిశాక మళ్లీ పోల్చండి. నిల్వ, ధర, ఆర్డర్ ఏదీ ఖరారు కాలేదు.","पहले सप्लायर से इसी सामान की इकाई और उपलब्धता पूछें। अभी ग्राहक से कीमत न पूछें। नई जानकारी मिले तब फिर तुलना करें। अभी न स्टॉक, न दाम और न ही कोई ऑर्डर पक्का है।"],
 chosen:["Your chosen idea","మీరు ఎంచుకున్న ఆలోచన","आपका चुना हुआ विचार"],
} as const;
const n=(l:DiscoveryLocale)=>l==="en"?0:l==="te"?1:2;
const labels:Readonly<Record<string,readonly string[]>>={...serviceCopy,...goodsCopy,...local};
// Only a next check, never a business recommendation or an instruction to
// change a "No" answer. Reuse the exact questions from the two fact contracts.
const checkAssets=["Check what is already available for one small attempt. Do not buy anything.","చిన్న ప్రయత్నానికి కావాల్సినవి ఇప్పటికే ఉన్నాయో చూసుకోండి. దేనినీ కొనకండి.","देखें कि एक छोटी कोशिश के लिए ज़रूरी चीज़ें पहले से हैं या नहीं। अभी कुछ न खरीदें।"] as const;
const checkTime=["Check when you have time for one small attempt. Do not make a promise.","చిన్న పని చేయడానికి మీకు ఎప్పుడు సమయం ఉందో చూసుకోండి. ఎవరికీ మాట ఇవ్వకండి.","देखें कि एक छोटी कोशिश के लिए समय कब है। अभी कोई वादा न करें।"] as const;
const checkHandover=["Check how you could hand over one item with what is already available to you. Do not promise delivery.","మీ దగ్గర ఇప్పటికే ఉన్న సదుపాయాలతో ఒక వస్తువును ఎలా అందించగలరో చూసుకోండి. ఇస్తానని మాట ఇవ్వకండి.","जो साधन पहले से हैं, उनसे एक सामान कैसे पहुँचा सकते हैं, यह देखें। अभी पहुँचाने का वादा न करें।"] as const;
const checkReach=["Think of someone you already know you could ask about this. If no one comes to mind, pause. Interest is not yet confirmed.","దీని గురించి అడగగల తెలిసిన వ్యక్తి ఎవరైనా గుర్తొస్తారో చూడండి. ఎవరూ లేకపోతే ఆగండి. వారి ఆసక్తి ఇంకా తెలియదు.","सोचें कि किस परिचित से इस बारे में पूछ सकते हैं। कोई न मिले तो रुकें। रुचि अभी पक्की नहीं है।"] as const;
const checkCopy:Record<FamilyCheck["fact"],readonly string[]>={
 can_deliver:["Think of one small task you already know how to finish. If you cannot do it, leave this idea for now.","మీకు తెలిసిన చిన్న పనిని పూర్తిచేయగలరో చూసుకోండి. వీలు కాకపోతే ఈ ఆలోచనను ఇప్పటికి పక్కన పెట్టండి.","सोचें कि कौन-सा छोटा काम आप पूरा करना जानते हैं। न कर सकें तो अभी यह विचार छोड़ दें।"],
 can_guide:["Think of one step you already know how to show clearly. If you cannot, leave this idea for now.","మీకు తెలిసిన పనిలో ఒక చిన్న దశను స్పష్టంగా చూపించగలరో చూసుకోండి. వీలు కాకపోతే ఈ ఆలోచనను ఇప్పటికి పక్కన పెట్టండి.","सोचें कि कौन-सा एक छोटा कदम आप साफ़-साफ़ समझाना जानते हैं। न समझा सकें तो अभी यह विचार छोड़ दें।"],
 can_make:["Think of one item you already know how to make. If that is not possible, leave this idea for now.","మీకు ఇప్పటికే తయారు చేయడం తెలిసిన ఒక వస్తువు గురించి ఆలోచించండి. వీలు కాకపోతే ఇప్పటికి ఈ ఆలోచనను పక్కన పెట్టండి.","सोचें कि कौन-सा एक सामान आप बनाना जानते हैं। यह संभव न हो तो अभी यह विचार छोड़ दें।"],
 delivery_assets:checkAssets,guidance_assets:checkAssets,make_materials:checkAssets,
 delivery_time:checkTime,guidance_time:checkTime,make_time:checkTime,resale_time:checkTime,
 make_handover:checkHandover,resale_handover:checkHandover,
 buyer_reach:checkReach,learner_reach:checkReach,make_buyer_reach:checkReach,resale_buyer_reach:checkReach,
 resale_basis:["Check if you already have one matching item counted, or know a supplier who handles that exact item. Do not buy or reserve stock.","ఇదే వస్తువు మీ దగ్గర ఒకటి ఉందో, లేదంటే ఇదే వస్తువు ఇచ్చే సరఫరాదారు మీకు తెలుసో చూసుకోండి. సరుకు కొనకండి, మీ కోసం ఆపమని అడగకండి.","देखें कि वही एक सामान आपके पास गिना हुआ है या आप ऐसे सप्लायर को जानते हैं जो वही सामान देता हो। अभी खरीदें नहीं, न सामान रुकवाएँ।"],
};
const text=(k:string,l:DiscoveryLocale)=>labels[k][n(l)];
const box="block min-h-[48px] w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-2 text-ink";
const btn="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 font-semibold";
const id=(s:string)=>"local-founder-families-"+s;
export const familyText=(key:keyof typeof local,locale:DiscoveryLocale)=>text(key,locale);
export function ChosenFamily({picked,locale,onChange}:{picked:Pick;locale:DiscoveryLocale;onChange:()=>void}){
 return <aside data-testid={id("chosen")} className="space-y-1 rounded-xl border border-borderSubtle p-3">
   <h3 className="font-semibold">{text("chosen",locale)}</h3>
   <p>{text(picked.route,locale)}: <strong>{picked.name}</strong></p><p>{text(picked.test,locale)}</p>
   {supplierFirst(picked)&&<p data-testid={id("supplier-first")}>{text("supplierHold",locale)}</p>}
   <button className={btn} type="button" data-testid={id("change")} onClick={onChange}>{text("change",locale)}</button>
 </aside>;
}
export function FamilyComparison({draft,locale,onEdit,onChoose,onClose}:{draft:FamilyDraft;locale:DiscoveryLocale;
 onEdit:(e:FamilyEdit)=>void;onChoose:(f:Family)=>void;onClose:()=>void}){
 const comparisonHeading = useRef<HTMLHeadingElement>(null);
 useLayoutEffect(()=>{comparisonHeading.current?.focus({preventScroll:true});comparisonHeading.current?.scrollIntoView?.({block:"start"});},[]);
 const [expanded, setExpanded] = useState<Family|null>(()=>draft.goods.route ? "goods" : draft.service.route ? "service" : null);
 const assessments=families.map(f=>familyAssessment(draft,f,locale));
 const available=assessments.flatMap(o=>o?.kind==="pick"?[o.pick]:[]);
 const checks=assessments.flatMap(o=>o?.kind==="check"?[o.check]:[]);
 function side(f:Family){
   const r=draft[f], service=f==="service", guide=r.route==="guide_one_step", resale=r.route==="resell_item";
   const source=service?serviceCopy:goodsCopy;
   const c=(key:string)=>(source as Readonly<Record<string,readonly string[]>>)[key]?.[n(locale)]??text(key,locale);
   const set=(field:FamilyEdit["field"],value:string)=>{ if(field==="route")setExpanded(f); onEdit({type:"familyEdit",family:f,field,value}); };
   const select=(field:FamilyEdit["field"],label:string,vals:readonly string[])=><label className="block">
     <span>{c(label)}</span><select className={box} value={r[field]??""} data-testid={id(f+"-"+field)} onChange={e=>set(field,e.currentTarget.value)}>
       {field==="route"&&<option value="" disabled>{c("select")}</option>}
       {vals.map(v=><option key={v} value={v}>{c(v)}</option>)}</select></label>;
   return <fieldset key={f} className="trial-family-side min-w-0 space-y-2 rounded-xl border border-borderSubtle p-3">
     <legend className="font-semibold">{text(f,locale)}</legend>
     {select("route","method",routes[f])}
     {r.route&&<>
       <button type="button" data-testid={id(f+"-details")} className="trial-family-toggle" aria-expanded={expanded===f} aria-controls={id(f+"-fields")} onClick={()=>setExpanded(v=>v===f?null:f)}>{text(f,locale)}<ChevronDown aria-hidden="true" /></button>
       <div id={id(f+"-fields")} className="trial-family-fields space-y-2" hidden={expanded!==f}>
       <label className="block">{text("name",locale)}<input className={box} type="text" autoComplete="off" maxLength={160}
         value={r.name} data-testid={id(f+"-name")} onChange={e=>set("name",e.currentTarget.value)}/></label>
       {resale?select("basis","resale_basis",stocks):<>
         {select("ready",service?(guide?"can_guide":"can_deliver"):"can_make",tri)}
         {select("assets",service?(guide?"guidance_assets":"delivery_assets"):"make_materials",tri)}</>}
       {select("time",service?(guide?"guidance_time":"delivery_time"):(resale?"resale_time":"make_time"),tri)}
       {!service&&select("handover",resale?"resale_handover":"make_handover",tri)}
       {select("reach",service?(guide?"learner_reach":"buyer_reach"):(resale?"resale_buyer_reach":"make_buyer_reach"),reaches)}
       </div>
     </>}
   </fieldset>;
 }
 return <section aria-label={text("open",locale)} data-testid={id("panel")} className="trial-family space-y-3">
   <h3 ref={comparisonHeading} tabIndex={-1} className="font-semibold">{text("open",locale)}</h3><p>{text("hint",locale)}</p>
   <div className="trial-family-grid">{families.map(side)}</div>
   {available.length===0&&<p role="status">{text("missing",locale)}</p>}
   <div aria-live="polite" className="space-y-2">{checks.length>0&&<>
     <h4 className="font-semibold">{text("nextCheck",locale)}</h4>
     <div className="grid gap-3 sm:grid-cols-2">{checks.map(o=><article key={o.family} data-testid={id("check-"+o.family)}
       data-check-status={o.status} data-check-fact={o.fact} className="min-w-0 break-words rounded-xl border border-borderSubtle p-3 space-y-2">
       <p>{text(o.route,locale)}: <strong>{o.name}</strong></p>
       <p className="font-semibold">{text(o.status==="blocked"?"blockedCheck":"unknownCheck",locale)}</p>
       <p><strong>{text(o.fact,locale)}</strong></p>
       <p>{checkCopy[o.fact][n(locale)]}</p>
     </article>)}</div>
   </>}</div>
   {available.length>0&&<h4>{text("compare",locale)}</h4>}
   <div className="grid gap-3 sm:grid-cols-2">{available.map(o=><article key={o.family} data-testid={id("option-"+o.family)} className="trial-family-result space-y-2">
     <p>{text(o.route,locale)}: <strong>{o.name}</strong></p><p>{text(o.test,locale)}</p>
     <button className={btn} type="button" data-testid={id("choose-"+o.family)} onClick={()=>onChoose(o.family)}>{text("use",locale)}: {o.name}</button>
   </article>)}</div>
   <button className={btn} type="button" data-testid={id("close")} onClick={onClose}>{text("close",locale)}</button>
 </section>;
}
