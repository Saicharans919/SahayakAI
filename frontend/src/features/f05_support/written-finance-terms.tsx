import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatPaise } from "../../i18n/localNumbers";
import { blankQuote, reviewWrittenFinance, type QuoteDraft } from "./written-finance-math";
const en={
 open:"Review one written financing quote", intro:"Use one written, fixed offer. Don’t enter names, account details or documents. Nothing here applies for finance, checks eligibility or records money.",
 net:"Net amount the quote says you would receive after deductions (₹)",payDay:"Quoted payout date",instalment:"Each regular instalment (₹)",count:"Number of equal regular instalments (1–500)",first:"First regular instalment date",last:"Last regular instalment date",
 fee:"How does the quote account for fees?",none:"The quote explicitly says none is payable",unknown:"Unknown, variable or not specified",deducted:"Already deducted from the net payout",included:"Already included in the regular instalments",separate:"One separately payable amount",
 feeAmount:"Separate fee (₹)",feeDay:"Fee due date",final:"Any extra final payment?",finalAmount:"Separate final payment (₹)",finalDay:"Final payment date",
 distinct:"The separate fee and final payment are two different amounts owed, not the same charge twice.",
 fixed:"I checked the written quote: the amounts are fixed, the regular instalments are equal, and there are no other payments or conditions that change them.",
 review:"Review the figures",close:"Close quote",detail:"Quoted figures only",regular:"Regular instalments",total:"Total stated payments",excess:"Amount above the quoted net payout",below:"The stated payments add to less than the quoted net payout. Check for omitted payments or conditions; don’t treat the difference as a benefit.",
 early:"This separate fee is due before the quoted payout. That payout cannot fund it.",earlyFirst:"The first regular payment date is before the quoted payout. Check how that payment would be made.",boundary:"This is not an interest rate, an affordability check, approval or a recommendation. No dates between the first and last instalment were estimated.",
 questions:{net:"What net amount would actually be paid out, and on what written date?",schedule:"What is the fixed instalment amount, count, and first and last due date?",fee:"Are all fees absent, deducted, included, or separately payable?",feeDetails:"What exact separate fee is payable, and on which date? Choose none if there is no fee.",final:"Is any final payment included, absent, or a separate amount?",finalDetails:"What exact extra final payment is due, and on what date on or after the last regular instalment?",duplicate:"Are the fee and the final payment different charges? Don’t count the same amount twice.",fixed:"Does the written quote give all payments as fixed amounts without further conditions?"},
};
const te:typeof en={
 open:"రాసిచ్చిన ఒక ఫైనాన్స్ ఆఫర్ లెక్క చూడండి",intro:"రాతలో ఉన్న, మొత్తాలు మారని ఒక్క ఆఫర్ మాత్రమే వాడండి. పేర్లు, ఖాతా వివరాలు లేదా పత్రాలు ఇవ్వకండి. ఇది దరఖాస్తు కాదు; అర్హతను చూసేది కాదు, డబ్బు నమోదు చేయదు.",
 net:"కోతల తర్వాత మీకు వస్తుందని రాసిన మొత్తం (₹)",payDay:"డబ్బు ఇస్తామని రాసిన తేదీ",instalment:"ఒక్కో సాధారణ వాయిదా (₹)",count:"సమాన వాయిదాల సంఖ్య (1–500)",first:"మొదటి వాయిదా తేదీ",last:"చివరి సాధారణ వాయిదా తేదీ",
 fee:"రుసుముల గురించి ఏమి రాసుంది?",none:"చెల్లించాల్సింది లేదని రాసుంది",unknown:"తెలియదు, మారవచ్చు లేదా రాయలేదు",deducted:"మీకు ఇచ్చే మొత్తంలోనే కోశారు",included:"సాధారణ వాయిదాల్లోనే కలిపారు",separate:"విడిగా ఒక మొత్తం చెల్లించాలి",
 feeAmount:"విడిగా చెల్లించే రుసుము (₹)",feeDay:"రుసుము చెల్లింపు తేదీ",final:"చివర్లో అదనపు చెల్లింపు ఉందా?",finalAmount:"చివర్లో విడిగా చెల్లించే మొత్తం (₹)",finalDay:"ఆ చెల్లింపు తేదీ",
 distinct:"విడిగా ఉన్న రుసుము, చివరి చెల్లింపు వేర్వేరు. ఒకే మొత్తాన్ని రెండుసార్లు కలపలేదు.",
 fixed:"రాసిచ్చిన వివరాలు చూశాను. మొత్తాలు మారవు, సాధారణ వాయిదాలన్నీ సమానం. ఇంకో చెల్లింపు లేదా మొత్తాన్ని మార్చే షరతు లేదు.",
 review:"రాసిన లెక్క చూడండి",close:"ఆఫర్ లెక్క మూసివేయండి",detail:"రాసిచ్చిన లెక్క మాత్రమే",regular:"సాధారణ వాయిదాలు",total:"రాసిన చెల్లింపుల మొత్తం",excess:"చేతికి వస్తుందని రాసిన మొత్తంకంటే అదనంగా చెల్లించేది",below:"రాసిన చెల్లింపుల మొత్తం మీకు వస్తుందని చెప్పిన మొత్తంకంటే తక్కువగా ఉంది. మరేదైనా చెల్లింపు లేదా షరతు ఉందేమో చూడండి; తేడాను లాభంగా భావించకండి.",
 early:"డబ్బు ఇస్తామని చెప్పిన తేదీ కంటే ముందే ఈ రుసుము చెల్లించాలి. రాబోయే ఆ మొత్తాన్ని దీనికి వాడలేరు.",earlyFirst:"డబ్బు వస్తుందని రాసిన తేదీ కంటే ముందే మొదటి వాయిదా ఉంది. అది ఎలా చెల్లించాలో చూసుకోండి.",boundary:"ఇది వడ్డీ రేటు కాదు; చెల్లించే స్థోమత, అనుమతి లేదా సిఫార్సు కాదు. మధ్య వాయిదాల తేదీలు ఊహించలేదు.",
 questions:{net:"కోతల తర్వాత మీకు ఎంత వస్తుంది, ఏ తేదీన ఇస్తామని రాశారు?",schedule:"ఒక్కో వాయిదా ఎంత, ఎన్ని వాయిదాలు, మొదటి మరియు చివరి తేదీలు ఏమిటి?",fee:"రుసుములు లేవా, ముందే కోశారా, వాయిదాల్లో కలిపారా, లేక విడిగా ఇవ్వాలా?",feeDetails:"విడిగా ఇవ్వాల్సిన రుసుము ఎంత, ఏ తేదీన ఇవ్వాలి? లేకపోతే లేదని ఎంచుకోండి.",final:"చివరి చెల్లింపు వాయిదాల్లోనే ఉందా, విడిగా ఉందా, లేక లేదా?",finalDetails:"చివరి సాధారణ వాయిదా రోజున లేదా తర్వాత అదనంగా ఎంత, ఏ తేదీన ఇవ్వాలి?",duplicate:"రుసుము, చివరి చెల్లింపు వేర్వేరా? ఒకే మొత్తాన్ని రెండుసార్లు కలపకండి.",fixed:"అన్ని చెల్లింపులూ మారని మొత్తాలుగా, మరే షరతూ లేకుండా రాశారా?"},
};
const hi:typeof en={
 open:"लिखे हुए एक वित्त प्रस्ताव का हिसाब देखें",intro:"एक ऐसा लिखित प्रस्ताव लें जिसमें रकम तय हो। नाम, खाते की जानकारी या दस्तावेज़ न डालें। यहाँ न आवेदन होता है, न पात्रता जाँची जाती है, न पैसे दर्ज होते हैं।",
 net:"कटौती के बाद मिलने वाली लिखित रकम (₹)",payDay:"रकम मिलने की लिखी तारीख",instalment:"हर नियमित किस्त की रकम (₹)",count:"बराबर नियमित किस्तों की संख्या (1–500)",first:"पहली नियमित किस्त की तारीख",last:"आखिरी नियमित किस्त की तारीख",
 fee:"प्रस्ताव में शुल्क का हिसाब कैसे लिखा है?",none:"लिखा है कि कुछ देय नहीं है",unknown:"पता नहीं, बदल सकता है या लिखा नहीं है",deducted:"मिलने वाली रकम में से पहले ही काटा गया है",included:"नियमित किस्तों में पहले ही शामिल है",separate:"एक रकम अलग से देनी है",
 feeAmount:"अलग से देय शुल्क (₹)",feeDay:"शुल्क की तारीख",final:"अंत में कोई अतिरिक्त भुगतान है?",finalAmount:"अलग से देय अंतिम रकम (₹)",finalDay:"अंतिम भुगतान की तारीख",
 distinct:"अलग शुल्क और अंतिम भुगतान दो अलग देनदारियाँ हैं, एक ही शुल्क दो बार नहीं है।",
 fixed:"मैंने लिखी शर्तें देखीं: रकम तय है, नियमित किस्तें बराबर हैं और कोई अन्य भुगतान या शर्त इन्हें नहीं बदलती।",
 review:"लिखा हिसाब देखें",close:"प्रस्ताव बंद करें",detail:"सिर्फ़ प्रस्ताव की लिखी रकम",regular:"नियमित किस्तें",total:"लिखे सभी भुगतानों का कुल",excess:"मिलने वाली शुद्ध रकम से ऊपर का भुगतान",below:"लिखे भुगतानों का कुल मिलने वाली रकम से कम है। कोई भुगतान या शर्त छूटी तो नहीं, जाँचें। अंतर को फायदा न मानें।",
 early:"यह अलग शुल्क रकम मिलने की लिखी तारीख से पहले देय है। आने वाली रकम से यह शुल्क नहीं चुकाया जा सकता।",earlyFirst:"पहली नियमित किस्त रकम मिलने की लिखी तारीख से पहले है। देखें कि वह किस्त कैसे दी जाएगी।",boundary:"यह ब्याज दर, चुकाने की क्षमता की जाँच, मंज़ूरी या सलाह नहीं है। बीच की किस्तों की तारीखों का अनुमान नहीं लगाया गया है।",
 questions:{net:"कटौती के बाद कितनी रकम मिलेगी और किस लिखी तारीख पर?",schedule:"तय किस्त कितनी है, कितनी किस्तें हैं और पहली व आखिरी तारीखें क्या हैं?",fee:"शुल्क नहीं है, पहले कटा है, किस्तों में शामिल है या अलग देना है?",feeDetails:"अलग से देय शुल्क कितना है और कब देना है? शुल्क नहीं है तो ‘कुछ देय नहीं’ चुनें।",final:"अंतिम भुगतान शामिल है, कुछ देय नहीं है या अलग देना है?",finalDetails:"आखिरी नियमित किस्त की तारीख पर या उसके बाद कितनी अतिरिक्त रकम कब देनी है?",duplicate:"क्या शुल्क और अंतिम भुगतान अलग देनदारियाँ हैं? एक ही रकम दो बार न जोड़ें।",fixed:"क्या लिखित प्रस्ताव में बिना और शर्तों के सभी भुगतान तय रकम के रूप में दिए हैं?"},
};
type Locale="en"|"te"|"hi";
type Answer=Extract<ReturnType<typeof reviewWrittenFinance>,{kind:"quote"}>;
type View={open:boolean;d:QuoteDraft;answer?:Answer};
export function WrittenFinanceTerms({locale,visit,current}:{locale:Locale;visit:object;current:()=>boolean}){
 const w=locale==="te"?te:locale==="hi"?hi:en,fmt=(p:number)=>formatPaise(p,locale);
 const empty=useMemo<View>(()=>({open:false,d:blankQuote()}),[visit]);
 const [entry,set]=useState<{visit:object;v:View}|null>(null);
 const v=entry?.visit===visit?entry.v:empty,d=v.d;
 const live=useRef<View|null>(null);
 useLayoutEffect(()=>{live.current=empty;return()=>{live.current=null;};},[empty]);
 const move=(next:View)=>{if(current()&&live.current===v){live.current=next;set({visit,v:next});}};
 const btn="min-h-[48px] rounded-xl border px-3 font-semibold";
 if(!v.open)return <button type="button" data-testid="finance-quote-open" className={btn} onClick={()=>move({open:true,d:blankQuote()})}>{w.open}</button>;
 const change=<K extends keyof QuoteDraft>(k:K,val:QuoteDraft[K])=>{
   const next={...d,fixed:false,[k]:val};
   if(k==="fee"){next.feeAmount="";next.feeDay="";}
   if(k==="final"){next.finalAmount="";next.finalDay="";}
   if(k!=="fixed"&&k!=="distinct")next.distinct=false;
   move({open:true,d:next});
 };
 const field=(k:"net"|"payDay"|"instalment"|"count"|"first"|"last"|"feeAmount"|"feeDay"|"finalAmount"|"finalDay",date=false)=>
   <label key={k} className="block">{w[k]} <input type={date?"date":"text"} inputMode={date?undefined:k==="count"?"numeric":"decimal"} value={d[k]}
     className={btn} maxLength={32} data-testid={"finance-quote-"+k} onChange={e=>change(k,e.currentTarget.value)} /></label>;
 const check=(k:"fixed"|"distinct")=><label className="block min-h-[48px]"><input type="checkbox" data-testid={"finance-quote-"+k} checked={d[k]} onChange={e=>change(k,e.currentTarget.checked)}/> {w[k]}</label>;
 const opt=(k:"fee"|"final")=>{
   const choices=k==="fee"?["unknown","none","deducted","included","separate"] as const:["unknown","none","included","separate"] as const;
   return <label className="block">{w[k]} <select data-testid={"finance-quote-"+k} className={btn} value={d[k]} onChange={e=>{
     const val=e.currentTarget.value;
     if(k==="fee")change(k,val==="deducted"||val==="none"||val==="included"||val==="separate"?val:"unknown");
     else change(k,val==="none"||val==="included"||val==="separate"?val:"unknown");
   }}>{choices.map(x=><option key={x} value={x}>{w[x]}</option>)}</select></label>;
 };
 const p=reviewWrittenFinance(d,locale),a=v.answer;
 return <section className="space-y-3 rounded-2xl border p-4" data-testid="finance-quote-form">
   <h3 className="font-bold">{w.open}</h3><p>{w.intro}</p>
   {field("net")}{field("payDay",true)}{field("instalment")}{field("count")}{field("first",true)}{field("last",true)}
   {opt("fee")}{d.fee==="separate"&&<>{field("feeAmount")}{field("feeDay",true)}</>}
   {opt("final")}{d.final==="separate"&&<>{field("finalAmount")}{field("finalDay",true)}</>}
   {d.fee==="separate"&&d.final==="separate"&&check("distinct")}{check("fixed")}
   {p.kind==="hold"&&<p role="status" data-testid="finance-quote-question">{w.questions[p.question]}</p>}
   {!a&&<button type="button" className={btn} data-testid="finance-quote-review" disabled={p.kind!=="quote"} onClick={()=>{if(p.kind==="quote")move({...v,answer:p});}}>{w.review}</button>}
   {a&&<div role="status" className="space-y-2" data-testid="finance-quote-result"><h4>{w.detail}</h4>
    <p>{w.net}: {fmt(a.net)} ({a.payDay})</p>
    <p>{w.regular}: {a.count} × {fmt(a.each)} = {fmt(a.installmentSum)} ({a.first} / {a.last})</p>
    {a.fee&&<p>{w.feeAmount}: {fmt(a.fee.amount)} ({a.fee.day})</p>}
    {a.final&&<p>{w.finalAmount}: {fmt(a.final.amount)} ({a.final.day})</p>}
    {a.prePayoutFee&&<p data-testid="finance-quote-before">{w.early}</p>}{a.firstBeforePayout&&<p>{w.earlyFirst}</p>}
    <p data-testid="finance-quote-total">{w.total}: {fmt(a.total)}</p>
    <p data-testid="finance-quote-excess">{a.aboveNet===null?w.below:w.excess+": "+fmt(a.aboveNet)}</p><p>{w.boundary}</p>
   </div>}
   <button type="button" className={btn} data-testid="finance-quote-close" onClick={()=>move({...empty,d:blankQuote()})}>{w.close}</button>
 </section>;
}
