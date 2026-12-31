import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {flushSync} from "react-dom";
import {exactNumber} from "../../i18n/localNumbers";
import {pickLocalized} from "../../i18n/localize";
import type {RecordedPrepOrder} from "./recorded-day-prep";

type Locale="en"|"te"|"hi";
export type DayTimeBasis={need:number;available:number;gap:number};
const copy={
  open:{en:"Check a possible change to one order",te:"ఒక ఆర్డర్‌ను వేరే రోజుకు మార్చితే ఎలా ఉంటుందో చూడండి",hi:"देखें अगर एक ऑर्डर का दिन बदलना पड़े"},
  note:{en:"Imagine that one customer could agree to another day. Nothing has been agreed or moved. Check only work that would remain on this recorded date; other dates and unclear records are not included.",te:"ఒక కొనేవారు వేరే రోజున తీసుకోవడానికి ఒప్పుకుంటారని ఊహించుకోండి. ఇంకా ఎవరూ ఒప్పుకోలేదు, ఏ ఆర్డర్ మారలేదు. ఈ తేదీన మిగిలే పని మాత్రమే చూడండి. ఇతర తేదీలు, స్పష్టంగా లేని ఆర్డర్లు లెక్కలో లేవు.",hi:"मान लें कि एक ग्राहक किसी और दिन के लिए राज़ी हो सकता है। अभी कोई सहमति या बदलाव नहीं हुआ है। इसी दर्ज तारीख पर बचने वाला काम देखें; दूसरी तारीखें और अस्पष्ट रिकॉर्ड शामिल नहीं हैं।"},
  select:{en:"Which listed order might move to another day?",te:"జాబితాలో ఏ ఆర్డర్‌ను వేరే రోజుకు మార్చవచ్చు?",hi:"सूची में किस ऑर्डर का दिन बदलने पर विचार करेंगे?"},
  choose:{en:"Choose one",te:"ఒకటి ఎంచుకోండి",hi:"एक चुनें"},
  order:{en:"Listed order",te:"జాబితాలో ఆర్డర్",hi:"सूची का ऑर्डर"},
  minutes:{en:"Total work minutes that would still be needed on this date",te:"ఈ తేదీన ఇంకా చేయవలసిన పనికి మొత్తం నిమిషాలు",hi:"इस तारीख पर फिर भी जितने मिनट काम करना होगा"},
  help:{en:"Include preparation, packing and handover once for all the listed work still planned for this day, including any work for the order that might move. Include the other listed orders. Enter 0 only if truly no work remains.",te:"ఈ రోజుకు మిగిలే అన్ని ఆర్డర్ల తయారీ, ప్యాకింగ్, అందించే సమయం ఒక్కసారే లెక్కించండి. మార్చాలనుకున్న ఆర్డర్‌కు కూడా ఈ రోజు చేయాల్సిన పని ఉంటే చేర్చండి. ఏ పని మిగలకపోతేనే 0 ఇవ్వండి.",hi:"उस दिन बाकी सभी ऑर्डरों की तैयारी, पैकिंग और सौंपने का समय एक बार गिनें। जिस ऑर्डर का दिन बदलना है, उसका भी उस दिन का बचा काम जोड़ें। कोई काम बिल्कुल न बचे तभी 0 भरें।"},
  attest:{en:"I rechecked the whole remaining workload. My available minutes on this date are unchanged.",te:"మిగిలే మొత్తం పనికి సమయం మళ్లీ చూసాను. ఈ తేదీన నాకు ఉన్న సమయం మారలేదు.",hi:"मैंने बचे हुए पूरे काम का समय फिर जाँचा है। उस दिन मेरे उपलब्ध मिनट नहीं बदले हैं।"},
  review:{en:"Compare with the original time check",te:"మొదటి సమయం లెక్కతో పోల్చండి",hi:"पहले की समय-जाँच से मिलाएँ"},
  missing:{en:"Choose an order, enter the remaining whole minutes (0–2880), and confirm the timing basis. Unknown time is not zero.",te:"ఒక ఆర్డర్‌ను ఎంచుకుని, మిగిలే పూర్తి నిమిషాలు (0–2880) ఇవ్వండి. లెక్క సరిగ్గా ఉందో చూసి నిర్ధారించండి. తెలియని సమయం సున్నా కాదు.",hi:"एक ऑर्डर चुनें, बचे पूरे मिनट (0–2880) भरें और समय का हिसाब पक्का करें। जो समय पता नहीं, वह शून्य नहीं है।"},
  before:{en:"Original minutes short",te:"ముందు తక్కువైన నిమిషాలు",hi:"पहले कम पड़ने वाले मिनट"},
  available:{en:"Available minutes (unchanged)",te:"అందుబాటులో ఉన్న నిమిషాలు (మారలేదు)",hi:"उपलब्ध मिनट (बदले नहीं)"},
  remaining:{en:"Work minutes in this imagined plan",te:"ఈ ఊహించిన ప్లాన్‌లో పనికి కావాల్సిన నిమిషాలు",hi:"इस कल्पित योजना में काम के मिनट"},
  after:{en:"Minutes still short on this date in this imagined plan",te:"ఈ ఊహించిన ప్లాన్‌లో ఈ తేదీకి ఇంకా తక్కువయ్యే నిమిషాలు",hi:"इस कल्पित योजना में उस तारीख पर अब भी कम पड़ने वाले मिनट"},
  fits:{en:"On your figures, the remaining work has no time shortfall on this date. Check the work, time and materials for another day separately; only then discuss the date with the selected customer. Do not promise it yet.",te:"మీ లెక్కల ప్రకారం ఈ తేదీన మిగిలే పనికి సమయం సరిపోతుంది. వేరే రోజున ఉన్న పని, సమయం, సామగ్రిని విడిగా చూసుకోండి. ఆ తర్వాతే ఎంచుకున్న కొనేవారితో తేదీ గురించి మాట్లాడండి. ఇప్పుడే మాట ఇవ్వవద్దు.",hi:"आपके हिसाब से इस तारीख पर बचे काम के लिए समय कम नहीं पड़ेगा। किसी और दिन का काम, समय और सामान अलग से जाँचें। उसके बाद चुने हुए ग्राहक से तारीख पर बात करें; अभी वादा न करें।"},
  better:{en:"This change would reduce the shortage, but time is still short. Recheck the remaining work or available help before taking more orders or making a promise.",te:"ఈ మార్పుతో కొరత తగ్గుతుంది, కానీ ఇంకా సమయం తక్కువే. మరిన్ని ఆర్డర్లు ఒప్పుకునే ముందు, మాట ఇచ్చే ముందు మిగిలే పని లేదా సహాయం మళ్లీ చూడండి.",hi:"इस बदलाव से कमी घटेगी, लेकिन समय अब भी कम है। नया ऑर्डर लेने या वादा करने से पहले बाकी काम या उपलब्ध मदद फिर जाँचें।"},
  notBetter:{en:"This change would not reduce the shortage. Recheck the workload or available help before proposing another date or taking more orders.",te:"ఈ మార్పుతో సమయం కొరత తగ్గదు. వేరే తేదీ చెప్పే ముందు, కొత్త ఆర్డర్లు తీసుకునే ముందు పని లేదా సహాయం మళ్లీ చూడండి.",hi:"इस बदलाव से समय की कमी नहीं घटेगी। दूसरी तारीख सुझाने या नए ऑर्डर लेने से पहले काम या मदद फिर जाँचें।"},
  boundary:{en:"Private estimate only. No order, date, stock or money changed. No message sent.",te:"ఇది మీ అంచనా మాత్రమే. ఆర్డర్, తేదీ, సరుకు లేదా డబ్బు లెక్క మారలేదు. సందేశం పంపలేదు.",hi:"यह सिर्फ निजी अनुमान है। ऑर्डर, तारीख, स्टॉक या पैसे में कोई बदलाव नहीं हुआ। कोई संदेश नहीं भेजा गया।"},
  close:{en:"Leave recorded orders unchanged",te:"నమోదైన ఆర్డర్లను అలాగే ఉంచండి",hi:"दर्ज ऑर्डर जैसे हैं वैसे ही रखें"},
} as const;

type Draft={basis:DayTimeBasis;open:boolean;selected:string;minutes:string;confirmed:boolean;result:null|"unknown"|{remaining:number;gap:number}};
const blankDraft=(basis:DayTimeBasis):Draft=>({basis,open:false,selected:"",minutes:"",confirmed:false,result:null});
const control="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base text-ink";
const button="min-h-[48px] rounded-xl border border-borderStrong px-3 py-2 font-bold text-start";
const id=(key:string)=>"f04-day-recovery-"+key;

export function DayOverloadRecovery({basis,orders,language,isCurrent}:{basis:DayTimeBasis;orders:readonly RecordedPrepOrder[];language:Locale;isCurrent:()=>boolean}){
  const text=(k:keyof typeof copy)=>pickLocalized(language,copy[k]);
  const number=(v:number)=>new Intl.NumberFormat(language,{useGrouping:false,numberingSystem:language==="te"?"telu":language==="hi"?"deva":"latn"}).format(v);
  const blank=useMemo(()=>blankDraft(basis),[basis]);
  const [issued,setIssued]=useState<Draft>(blank);
  const draft=issued.basis===basis?issued:blank;
  const live=useRef<Draft|null>(null);
  useLayoutEffect(()=>{live.current=draft;return()=>{live.current=null;};},[draft]);
  useEffect(()=>{
    const clear=()=>{
      if(!isCurrent())return;
      const cleared=blankDraft(basis);
      live.current=cleared;flushSync(()=>setIssued(cleared));
    };
    const hidden=()=>{if(document.visibilityState!=="visible")clear();};
    const restore=(event:PageTransitionEvent)=>{if(event.persisted)clear();};
    document.addEventListener("visibilitychange",hidden);
    window.addEventListener("pagehide",clear);window.addEventListener("pageshow",restore);
    return()=>{document.removeEventListener("visibilitychange",hidden);window.removeEventListener("pagehide",clear);window.removeEventListener("pageshow",restore);};
  },[basis,isCurrent]);

  const current=()=>isCurrent()&&live.current===draft&&document.visibilityState==="visible";
  const update=(next:Draft)=>{
    if(!current())return;
    live.current=next;setIssued(next);
  };
  const edit=(parts:Partial<Draft>)=>update({...draft,confirmed:false,result:null,...parts});
  // Values are positions in the currently reviewed list, not editable order IDs.
  const selected=orders.find((_,index)=>String(index)===draft.selected);
  const review=()=>{
    if(!current())return;
    const parsed=exactNumber({text:draft.minutes,locale:language},"rupees");
    if(!selected||!draft.confirmed||draft.minutes.includes(".")||parsed.status!=="ok"||parsed.value>288000){
      update({...draft,result:"unknown"});return;
    }
    const remaining=parsed.value/100;
    update({...draft,result:{remaining,gap:Math.max(0,remaining-basis.available)}});
  };
  if(!draft.open)return <button type="button" className={button} data-testid={id("open")} onClick={()=>update({...blank,open:true})}>{text("open")}</button>;
  const result=draft.result&&draft.result!=="unknown"?draft.result:null;
  const outcome=result?(result.gap===0?"fits":result.gap<basis.gap?"better":"notBetter"):null;
  return <section className="space-y-2 rounded-xl border border-borderSubtle p-3" data-testid={id("panel")}>
    <h4 className="font-bold">{text("open")}</h4>
    <p>{text("note")}</p>
    <label className="block">{text("select")}
      <select value={draft.selected} data-testid={id("order")} className={control} onChange={e=>{
        const value=e.currentTarget.value;
        if(value===""||orders.some((_,index)=>String(index)===value))edit({selected:value,minutes:""});
      }}>
        <option value="">{text("choose")}</option>
        {orders.map((row,index)=><option key={row.id} value={String(index)}>{text("order")} {number(index+1)}{typeof row.customer_label==="string"&&row.customer_label.trim()?": "+row.customer_label.trim():""}</option>)}
      </select>
    </label>
    {selected&&<>
      <label className="block">{text("minutes")}
        <input type="text" data-testid={id("minutes")} className={control} value={draft.minutes} inputMode="numeric" autoComplete="off" spellCheck={false}
          onChange={e=>edit({minutes:e.currentTarget.value})}/>
      </label>
      <p>{text("help")}</p>
      <label className="flex min-h-[48px] gap-2 items-start">
        <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" data-testid={id("attest")} checked={draft.confirmed} onChange={e=>update({...draft,confirmed:e.currentTarget.checked,result:null})}/>
        <span>{text("attest")}</span>
      </label>
      <button type="button" className={button} data-testid={id("review")} onClick={review}>{text("review")}</button>
    </>}
    {draft.result==="unknown"&&<p role="status" data-testid={id("hold")}>{text("missing")}</p>}
    {result&&outcome&&<div role="status" className="space-y-1 rounded-xl bg-surfaceSubtle p-3" data-testid={id("result")} data-outcome={outcome}>
      <p>{text("before")}: <strong data-testid={id("before")}>{number(basis.gap)}</strong></p>
      <p>{text("remaining")}: <strong data-testid={id("remaining")}>{number(result.remaining)}</strong></p>
      <p>{text("available")}: {number(basis.available)}</p>
      <p>{text("after")}: <strong data-testid={id("after")}>{number(result.gap)}</strong></p>
      <p>{text(outcome)}</p>
    </div>}
    <p>{text("boundary")}</p>
    <button type="button" className={button} data-testid={id("close")} onClick={()=>update(blankDraft(basis))}>{text("close")}</button>
  </section>;
}
