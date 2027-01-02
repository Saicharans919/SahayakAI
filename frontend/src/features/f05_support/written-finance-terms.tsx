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
 open:"రాతలో ఇచ్చిన రుణం లెక్క చూద్దాం",intro:"రాతలో ఇచ్చిన ఒక స్థిరమైన రుణం వివరాలు మాత్రమే వాడండి. పేరు, ఖాతా నంబర్, పత్రాలు ఇవ్వొద్దు. ఇక్కడ రుణం కోసం దరఖాస్తు చేయం, అర్హత నిర్ణయించం, డబ్బు నమోదు చేయం.",
 net:"కోతలు తీసిన తర్వాత మీ చేతికి వస్తుందని చెప్పిన డబ్బు (₹)",payDay:"డబ్బు వస్తుందని చెప్పిన తేదీ",instalment:"ఒక్కో వాయిదా (₹)",count:"ఒకే మొత్తంలో ఎన్ని వాయిదాలు? (1–500)",first:"మొదటి వాయిదా తేదీ",last:"చివరి వాయిదా తేదీ",
 fee:"ఫీజు ఎలా చెల్లించాలి అని రాతలో ఉంది?",none:"ఫీజు చెల్లించాల్సిన అవసరం లేదని రాతలో ఉంది",unknown:"తెలియదు / మారవచ్చు / చెప్పలేదు",deducted:"ఇచ్చే డబ్బులో ఇదివరకే తీసేశారు",included:"నెల వాయిదాల్లో ఇప్పటికే కలిపారు",separate:"విడిగా ఒకసారి చెల్లించాలి",
 feeAmount:"విడిగా ఇచ్చే ఫీజు (₹)",feeDay:"ఫీజు చెల్లించే తేదీ",final:"చివర్లో అదనంగా డబ్బు ఇవ్వాలా?",finalAmount:"విడిగా చివర్లో ఇవ్వాల్సిన డబ్బు (₹)",finalDay:"చివరి అదనపు చెల్లింపు తేదీ",
 distinct:"విడిగా ఫీజు, చివరి చెల్లింపు రెండూ వేర్వేరు. ఒకే డబ్బును రెండుసార్లు లెక్కించలేదు.",
 fixed:"రాతలోని వివరాలు చూశాను. వాయిదాలు ఒకే మొత్తం, మొత్తాలు మారవు. ఇతర చెల్లింపులు లేదా షరతులు లేవు.",
 review:"మొత్తం లెక్క చూడండి",close:"రుణం లెక్క మూసేయండి",detail:"రాతలో చెప్పిన లెక్కలు మాత్రమే",regular:"వాయిదాల మొత్తం",total:"మొత్తం చెల్లించాల్సిన డబ్బు",excess:"చేతికి వచ్చే డబ్బు కన్నా అదనంగా చెల్లించేది",below:"చెప్పిన వాయిదాల మొత్తం చేతికి వచ్చే డబ్బు కన్నా తక్కువ ఉంది. ఏదైనా చెల్లింపు లేదా షరతు మిగిలిందేమో అడగండి. ఇది లాభం అని అనుకోకండి.",
 early:"ఈ ఫీజు రుణం వచ్చే ముందే చెల్లించాలి. తర్వాత వచ్చే రుణంతో ముందు ఫీజు ఇవ్వలేం.",earlyFirst:"మొదటి వాయిదా రుణం వచ్చే ముందే ఉంది. ఎలా చెల్లించాలో అడగండి.",boundary:"ఇది వడ్డీ రేటు కాదు, మీరు చెల్లించగలరో చెప్పదు, రుణం మంజూరు లేదా సిఫార్సు కాదు. మొదటి, చివరి వాయిదాల మధ్య తేదీలు ఊహించలేదు.",
 questions:{net:"కోతల తర్వాత మీకు ఎంత వస్తుంది, ఏ తేదీన ఇస్తామని రాశారు?",schedule:"ఒక్కో వాయిదా ఎంత, ఎన్ని వాయిదాలు, మొదటి మరియు చివరి తేదీలు ఏమిటి?",fee:"రుసుములు లేవా, ముందే కోశారా, వాయిదాల్లో కలిపారా, లేక విడిగా ఇవ్వాలా?",feeDetails:"విడిగా ఇవ్వాల్సిన రుసుము ఎంత, ఏ తేదీన ఇవ్వాలి? లేకపోతే లేదని ఎంచుకోండి.",final:"చివరి చెల్లింపు వాయిదాల్లోనే ఉందా, విడిగా ఉందా, లేక లేదా?",finalDetails:"చివరి సాధారణ వాయిదా రోజున లేదా తర్వాత అదనంగా ఎంత, ఏ తేదీన ఇవ్వాలి?",duplicate:"రుసుము, చివరి చెల్లింపు వేర్వేరా? ఒకే మొత్తాన్ని రెండుసార్లు కలపకండి.",fixed:"అన్ని చెల్లింపులూ మారని మొత్తాలుగా, మరే షరతూ లేకుండా రాశారా?"},
};
const hi:typeof en={
 open:"लिखित कर्ज़ का हिसाब देखें",intro:"एक ही लिखित, तय कर्ज़ का प्रस्ताव लें। नाम, खाता नंबर या कागज़ न दें। यहाँ कर्ज़ के लिए आवेदन, पात्रता जाँच या पैसे दर्ज नहीं होते।",
 net:"कटौती के बाद हाथ में मिलने वाली रकम (₹)",payDay:"पैसे मिलने की बताई तारीख़",instalment:"हर बराबर किस्त की रकम (₹)",count:"कितनी बराबर किस्तें? (1–500)",first:"पहली किस्त की तारीख़",last:"आख़िरी किस्त की तारीख़",
 fee:"लिखित प्रस्ताव में फीस कैसे चुकानी है?",none:"लिखा है कि कोई फीस नहीं देनी",unknown:"पता नहीं / बदल सकती है / नहीं बताया",deducted:"मिलने वाली रकम में से पहले ही काटी गई",included:"बराबर किस्तों में पहले से शामिल",separate:"एक बार अलग से देनी है",
 feeAmount:"अलग फीस (₹)",feeDay:"फीस देने की तारीख़",final:"आख़िर में कुछ और चुकाना है?",finalAmount:"अलग आख़िरी भुगतान (₹)",finalDay:"अलग आख़िरी भुगतान की तारीख़",
 distinct:"अलग फीस और आख़िरी भुगतान दो अलग रकम हैं, एक ही रकम दो बार नहीं।",
 fixed:"लिखित प्रस्ताव देखा। रकम तय हैं, किस्तें बराबर हैं। कोई दूसरी शर्त या भुगतान इन्हें नहीं बदलता।",
 review:"कुल हिसाब देखें",close:"कर्ज़ का हिसाब बंद करें",detail:"सिर्फ़ लिखित आँकड़े",regular:"किस्तों का जोड़",total:"कुल चुकाने वाली रकम",excess:"हाथ में मिलने वाली रकम से ज़्यादा देना होगा",below:"बताए गए भुगतान मिलने वाली रकम से कम हैं। छूटा भुगतान या शर्त पूछें, इसे फ़ायदा न मानें।",
 early:"यह अलग फीस कर्ज़ मिलने से पहले देनी है। बाद में मिलने वाले कर्ज़ से पहले की फीस नहीं दे सकते।",earlyFirst:"पहली किस्त कर्ज़ मिलने से पहले है। पूछें कैसे चुकानी है।",boundary:"यह ब्याज दर, चुकाने की क्षमता, कर्ज़ की मंज़ूरी या सलाह नहीं है। पहली और आख़िरी किस्त के बीच तारीख़ों का अंदाज़ा नहीं लगाया।",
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
 const fieldClass=btn+" bg-surfaceRaised text-ink";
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
     className={fieldClass} maxLength={32} data-testid={"finance-quote-"+k} onChange={e=>change(k,e.currentTarget.value)} /></label>;
 const check=(k:"fixed"|"distinct")=><label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" className="h-[48px] w-[48px] min-h-[48px] min-w-[48px] shrink-0 cursor-pointer accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" data-testid={"finance-quote-"+k} checked={d[k]} onChange={e=>change(k,e.currentTarget.checked)}/> {w[k]}</label>;
 const opt=(k:"fee"|"final")=>{
   const choices=k==="fee"?["unknown","none","deducted","included","separate"] as const:["unknown","none","included","separate"] as const;
   return <label className="block">{w[k]} <select data-testid={"finance-quote-"+k} className={fieldClass} value={d[k]} onChange={e=>{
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
