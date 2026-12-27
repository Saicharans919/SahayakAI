import { useLayoutEffect, useRef, useState } from "react";
import { formatPaise } from "../../i18n/localNumbers";
import type { Language } from "../../i18n";
import { compareWrittenTerms, type PriorShort, type WrittenTerms } from "./first-lot-settlement-math";

import beta from "../../i18n/beta-first-staged.json";
const en={
 open:"Compare a supplier’s written two-payment option", note:"Use only written terms for this exact batch. This compares dates and amounts; it does not place an order or change your household ceiling.",
 sameWrittenLot:"I have the supplier’s written terms for this same batch.", exactlyTwo:"These are all the payments due: there is no third or unknown payment.",
 firstDay:"First written payment date",laterDay:"Second written payment date",first:"Amount due on the first date (₹)",later:"Amount due on the second date (₹)",
 feeLabel:"What do the written terms say about fees?",unknown:"Not sure / more may be due",included:"Every fee is included in these two amounts",none:"The terms say there are no fees",
 samePool:"I still have the same amount set aside. It is reserved for these two dates together, not separately.",
 review:"Review written terms",close:"Close written terms",scope:"Confirm it is the same written batch and every payment is known.",
 dates:"The first date must match your original payment date. The second must be a valid, later date.",fees:"Check the fees before adding these payments.",amounts:"Enter the exact amount for each date; unknown is not zero.",stale:"Review the original payment again.",
 firstComparison:"Original upfront amount / first payment under these written terms",total:"Two-payment total you reported",second:"Second payment",terms:"Terms only: no comparison with reserved cash until you confirm it is the same money.",
 firstShort:"Still short on the first date:",cum:"Total short through the second date:",left:"If the first payment were made, the same reserved money left for the second would be:",late:"Still short on the second date:",covered:"That same money would cover the two stated payments only.",
 limit:"The original upfront amount was not a total price. No future income or new funds are counted; nothing was paid or approved.",
};
const te:typeof en={
 open:"సరఫరాదారు రాసిచ్చిన రెండు చెల్లింపుల లెక్క చూడండి",note:"ఇదే సరుకుకు రాసిచ్చిన షరతులు మాత్రమే వాడండి. ఇది తేదీలు, మొత్తాల పోలిక. ఆర్డర్ పెట్టదు; ఇంటి ఖర్చు పరిమితిని మార్చదు.",
 sameWrittenLot:"ఇదే సరుకుకు సరఫరాదారు రాసిచ్చిన షరతులు నా దగ్గర ఉన్నాయి.",exactlyTwo:"చెల్లించాల్సింది ఈ రెండు మొత్తాలే. మూడో చెల్లింపు లేదా తెలియని మొత్తం లేదు.",
 firstDay:"రాసిచ్చిన మొదటి చెల్లింపు తేదీ",laterDay:"రాసిచ్చిన రెండో చెల్లింపు తేదీ",first:"మొదటి తేదీన ఇవ్వాల్సిన మొత్తం (₹)",later:"రెండో తేదీన ఇవ్వాల్సిన మొత్తం (₹)",
 feeLabel:"రుసుముల గురించి ఏమి రాసుంది?",unknown:"తెలియదు / ఇంకా ఉండవచ్చు",included:"అన్ని రుసుములూ ఈ రెండు మొత్తాల్లోనే ఉన్నాయి",none:"రుసుములు లేవని రాసుంది",
 samePool:"పక్కన పెట్టిన అదే డబ్బు ఇప్పటికీ నా దగ్గర ఉంది. రెండు తేదీలకూ కలిపి ఉంచిన మొత్తం అది.",
 review:"రాసిచ్చిన షరతుల లెక్క చూడండి",close:"షరతుల లెక్క మూసివేయండి",scope:"ఇదే సరుకుకు రాసిచ్చిన షరతులని, చెల్లింపులన్నీ తెలుసని నిర్ధారించండి.",
 dates:"మొదటి తేదీ ముందు మీరు చెప్పిన తేదీతో సరిపోవాలి. రెండో తేదీ దాని తర్వాత ఉండాలి.",fees:"రెండు మొత్తాలు కలిపే ముందు రుసుములు చూసుకోండి.",amounts:"రెండు తేదీలకూ ఖచ్చితమైన మొత్తం రాయండి. తెలియకపోతే సున్నా కాదు.",stale:"మొదటి చెల్లింపు వివరాలు మళ్లీ చూడండి.",
 firstComparison:"ముందు చెప్పిన ముందస్తు మొత్తం / కొత్త షరతుల్లో మొదటి చెల్లింపు",total:"మీరు చెప్పిన రెండు చెల్లింపుల మొత్తం",second:"రెండో చెల్లింపు",terms:"ఇది షరతుల లెక్క మాత్రమే. పక్కన పెట్టిన అదే డబ్బని నిర్ధారిస్తేనే దానితో పోల్చవచ్చు.",
 firstShort:"మొదటి తేదీకి ఇంకా కావాల్సింది:",cum:"రెండో తేదీ వరకూ మొత్తం తక్కువ పడేది:",left:"మొదటి చెల్లింపు చేస్తే, పక్కన పెట్టిన డబ్బులో రెండో తేదీకి మిగిలేది:",late:"రెండో తేదీకి ఇంకా కావాల్సింది:",covered:"అదే డబ్బు ఈ రెండు చెల్లింపులకు మాత్రమే సరిపోతుంది.",
 limit:"ముందు చెప్పింది ముందస్తు మొత్తం, మొత్తం ధర కాదు. రాబోయే ఆదాయం లేదా కొత్త డబ్బు కలపలేదు. చెల్లింపూ జరగలేదు, ఖర్చుకు అనుమతీ ఇవ్వలేదు.",
};
const hi:typeof en={
 open:"सप्लायर की लिखी दो भुगतानों की शर्तें देखें",note:"सिर्फ़ इसी खेप की लिखित शर्तें इस्तेमाल करें। यह तारीखों और रकम का मिलान है। न ऑर्डर जाता है, न घरेलू खर्च सीमा बदलती है।",
 sameWrittenLot:"मेरे पास इसी खेप के लिए सप्लायर की लिखी शर्तें हैं।",exactlyTwo:"सिर्फ़ ये दो भुगतान हैं। कोई तीसरा या अज्ञात भुगतान नहीं है।",
 firstDay:"लिखे हुए पहले भुगतान की तारीख",laterDay:"लिखे हुए दूसरे भुगतान की तारीख",first:"पहली तारीख पर देय रकम (₹)",later:"दूसरी तारीख पर देय रकम (₹)",
 feeLabel:"लिखित शर्तें शुल्क के बारे में क्या कहती हैं?",unknown:"पता नहीं / और भी देय हो सकता है",included:"सभी शुल्क इन दो रकमों में शामिल हैं",none:"शर्तों में लिखा है कि कोई शुल्क नहीं है",
 samePool:"वही अलग रखी रकम अभी भी मेरे पास है। वह दोनों तारीखों के लिए कुल रकम है, हर तारीख के लिए अलग नहीं।",
 review:"लिखी शर्तों का हिसाब देखें",close:"शर्तों का हिसाब बंद करें",scope:"पुष्टि करें कि लिखी शर्तें इसी खेप की हैं और सभी भुगतान पता हैं।",
 dates:"पहली तारीख पहले बताई गई भुगतान तारीख होनी चाहिए। दूसरी तारीख उसके बाद होनी चाहिए।",fees:"भुगतान जोड़ने से पहले शुल्क की जाँच करें।",amounts:"हर तारीख की सही रकम लिखें। अज्ञात रकम शून्य नहीं है।",stale:"मूल भुगतान फिर देखें।",
 firstComparison:"पहले बताई शुरुआती रकम / लिखी शर्तों में पहला भुगतान",total:"आपके बताए दोनों भुगतानों का कुल",second:"दूसरा भुगतान",terms:"अभी सिर्फ़ शर्तें दिख रही हैं। अलग रखी रकम वही है, इसकी पुष्टि के बिना नकदी का मिलान नहीं होता।",
 firstShort:"पहली तारीख पर अभी भी कमी:",cum:"दूसरी तारीख तक कुल कमी:",left:"अगर पहला भुगतान हो, तो अलग रखी उसी रकम में से दूसरे के लिए बचेगा:",late:"दूसरी तारीख पर अभी भी कमी:",covered:"वही रकम सिर्फ़ इन दो बताए भुगतानों को पूरा करेगी।",
 limit:"पहले बताई शुरुआती रकम पूरी कीमत नहीं थी। आगे की कमाई या नये पैसे नहीं गिने गए। न कोई भुगतान हुआ, न खर्च की मंज़ूरी मिली।",
};
const blank=():WrittenTerms=>({firstDay:"",laterDay:"",first:"",later:"",fees:"unknown",sameWrittenLot:false,exactlyTwo:false,samePool:false});
type Outcome=Extract<ReturnType<typeof compareWrittenTerms>,{terms:object}>;
type State={open:boolean;draft:WrittenTerms;receipt?:Outcome};
const empty=():State=>({open:false,draft:blank()});
export function FirstLotStagedSettlement({prior,locale,current}:{prior:PriorShort;locale:Language;current:()=>boolean}) {
 const [s,set]=useState<State>(empty),live=useRef(s),mounted=useRef(false);
 useLayoutEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
 const move=(next:State)=>{if(mounted.current&&current()&&live.current===s){live.current=next;set(next);}};
 const w=({en,hi,te,...beta} satisfies Record<Language,typeof en>)[locale], fmt=(v:number)=>formatPaise(v,locale);
 const btn="min-h-[48px] rounded-xl border px-3 font-semibold";
 if(!s.open)return <button className={btn} type="button" data-testid="f03-stage-open" onClick={()=>move({open:true,draft:blank()})}>{w.open}</button>;
 const d=s.draft, proposal=compareWrittenTerms(prior,d,locale),valid="terms" in proposal && proposal.terms!==undefined;
 const change=<K extends keyof WrittenTerms>(k:K,v:WrittenTerms[K])=>move({open:true,draft:{...d,samePool:false,[k]:v}});
 const check=(k:"sameWrittenLot"|"exactlyTwo"|"samePool")=><label key={k} className="block min-h-[48px]"><input type="checkbox" data-testid={"f03-stage-"+k} checked={d[k]} onChange={e=>change(k,e.currentTarget.checked)} /> {w[k]}</label>;
 const field=(k:"first"|"later"|"firstDay"|"laterDay")=><label key={k} className="block">{w[k]} <input className={btn} data-testid={"f03-stage-"+k} type={k.endsWith("Day")?"date":"text"} inputMode={k.endsWith("Day")?undefined:"decimal"} maxLength={32} value={d[k]} onChange={e=>change(k,e.currentTarget.value)}/></label>;
 const r=s.receipt;
 return <section data-testid="f03-stage" className="space-y-3 rounded-xl border p-3 tabular-nums"><h4 className="font-bold">{w.open}</h4><p>{w.note}</p>
   {check("sameWrittenLot")}{check("exactlyTwo")}
   {(["firstDay","first","laterDay","later"] as const).map(field)}
   <label className="block">{w.feeLabel} <select data-testid="f03-stage-fees" className={btn} value={d.fees} onChange={e=>{
     const x=e.currentTarget.value;change("fees",x==="included"||x==="none"?x:"unknown");}}>
     {(["unknown","included","none"] as const).map(x=><option key={x} value={x}>{w[x]}</option>)}</select></label>
   {check("samePool")}
   {!valid && <p data-testid="f03-stage-missing">{w[proposal.kind as "scope"|"dates"|"fees"|"amounts"|"stale"]}</p>}
   {!r && <button type="button" className={btn} data-testid="f03-stage-review" disabled={!valid} onClick={()=>{if(valid)move({...s,receipt:proposal});}}>{w.review}</button>}
   {r && <div role="status" data-testid="f03-stage-result">
     <p>{w.firstComparison} ({r.terms.firstDay}): {fmt(r.terms.priorUpfront)} / {fmt(r.terms.first)}</p>
     <p>{w.second} ({r.terms.laterDay}): {fmt(r.terms.later)}</p><p data-testid="f03-stage-total">{w.total}: {fmt(r.terms.total)}</p>
     {r.kind==="terms"?<p>{w.terms}</p>:r.kind==="firstShort"?<><p data-testid="f03-stage-first-gap">{w.firstShort} {fmt(r.firstGap)}</p><p data-testid="f03-stage-through-gap">{w.cum} {fmt(r.throughLaterGap)}</p></>
       :<><p data-testid="f03-stage-left">{w.left} {fmt(r.leftForSecond)}</p><p data-testid="f03-stage-later-gap">{r.laterGap>0?w.late+" "+fmt(r.laterGap):w.covered}</p></>}
     <p>{w.limit}</p>
   </div>}
   <button className={btn} type="button" data-testid="f03-stage-close" onClick={()=>move(empty())}>{w.close}</button>
 </section>;
}
