import { useLayoutEffect, useRef, useState } from "react";
import type { Language } from "../../i18n";
import beta from "../../i18n/beta-line-replan.json";
import {pickDisplayText} from "../../i18n/displayText";
import { exactNumber } from "../../i18n/localNumbers";

const copy = {
  compareDate:{en:"Compare a later handover",te:"తర్వాతి తేదీతో పోల్చు",hi:"बाद की तारीख से तुलना करें"},
  dateLabel:{en:"Proposed later handover date (not agreed)",te:"తర్వాత ఇవ్వాలనుకున్న తేదీ (ఇంకా ఒప్పుకోలేదు)",hi:"बाद की प्रस्तावित तारीख (तय नहीं हुई है)"},
  totalMinutes:{en:"Total free work minutes from the original handover day through this later date, after other commitments. Include earlier minutes once, not twice.",te:"అసలు అప్పగించే రోజు నుంచి ఈ తర్వాతి తేదీ వరకు ఇతర పనులు పోగా మిగిలే మొత్తం నిమిషాలు. మొదటి రోజు సమయాన్ని ఒక్కసారే లెక్కించండి.",hi:"पहली तय तारीख से इस बाद की तारीख तक दूसरे कामों के बाद बचे कुल मिनट। पहली तारीख के मिनट सिर्फ एक बार गिनें।"},
  sameBasis:{en:"I rechecked the same line and count. The per-unit and setup times still apply, and this total covers the whole proposed window.",te:"అదే ఆర్డరు లైను, లెక్క మళ్లీ చూశాను. ఒక్కో యూనిట్ సమయం, ఏర్పాట్ల సమయం మారలేదు. ఈ మొత్తం ప్రతిపాదించిన వ్యవధి అంతటికీ.",hi:"मैंने वही लाइन और गिनती दोबारा जाँची है। हर इकाई और तैयारी का समय वही है और कुल मिनट पूरे प्रस्तावित समय के हैं।"},
  dateReview:{en:"Compare both handover dates",te:"రెండు తేదీలతో పోల్చు",hi:"दोनों तारीखों की तुलना करें"},
  dateUnknown:{en:"Use a valid later date, enter the total free whole minutes for that window, and recheck the basis. Unknown time is not zero.",te:"తర్వాతి సరైన తేదీ, ఆ వ్యవధిలో మిగిలే పూర్తి నిమిషాలు ఇవ్వండి. లెక్కలు మళ్లీ చూసుకోండి. తెలియని సమయం సున్నా కాదు.",hi:"सही बाद की तारीख और उस समय में बचे पूरे मिनट दें, फिर आधार पक्का करें। अज्ञात समय शून्य नहीं है।"},
  originalShort:{en:"Short on original date",te:"అసలు తేదీకి తక్కువ",hi:"पहली तारीख पर कमी"},
  laterShort:{en:"Short on proposed date",te:"ప్రతిపాదించిన తేదీకి తక్కువ",hi:"प्रस्तावित तारीख पर कमी"},
  dateFits:{en:"The whole line fits this proposed window on your figures. Ask the buyer about the date before changing the plan.",te:"మీ లెక్కల ప్రకారం ఈ కొత్త సమయానికి మొత్తం సిద్ధమవుతుంది. ప్లాన్ మార్చే ముందు తేదీ కొనేవారికి సరిపోతుందో అడగండి.",hi:"आपके दिए समय में इस बाद की तारीख तक पूरी लाइन बन सकती है। योजना बदलने से पहले खरीदार से तारीख पूछें।"},
  dateBetter:{en:"The later date reduces the shortage but does not cover the full line. Discuss a smaller first handover rather than promising the full quantity.",te:"తర్వాతి తేదీకి కొరత తగ్గుతుంది, కానీ మొత్తం సిద్ధం కాదు. మొత్తం ఇస్తామని చెప్పకుండా మొదట ఎంత ఇవ్వవచ్చో మాట్లాడండి.",hi:"बाद की तारीख पर कमी घटती है पर पूरी लाइन नहीं बनती। पूरी मात्रा का वादा करने के बजाय पहली छोटी मात्रा पर बात करें।"},
  dateNotBetter:{en:"The later date does not reduce the shortage. Recheck the available work time or discuss a different quantity.",te:"తర్వాతి తేదీతో కొరత తగ్గలేదు. మిగిలే పని సమయం మళ్లీ చూడండి లేదా వేరే పరిమాణం గురించి మాట్లాడండి.",hi:"बाद की तारीख पर कमी घटती नहीं है। खाली समय फिर जाँचें या अलग मात्रा पर बात करें।"},
  heading: {en:"How much of this short line can I finish?",te:"ఈ ఆర్డరులో ఇంకా ఎన్ని పూర్తి చేయగలను?",hi:"इस ऑर्डर की कमी में से कितना पूरा कर सकता हूँ?"},
  spare:{en:"Minutes left before handover, after other commitments",te:"ఇతర పనులు పోగా, అప్పగించే ముందు మిగిలిన నిమిషాలు",hi:"दूसरे कामों के बाद, सौंपने से पहले बचे मिनट"},
  each:{en:"Minutes to finish and pack one more unit",te:"మరో యూనిట్ పూర్తి చేసి ప్యాక్ చేయడానికి నిమిషాలు",hi:"एक और इकाई तैयार करके पैक करने में मिनट"},
  setup:{en:"One-time setup minutes still needed (enter 0 if none)",te:"ఒక్కసారి ఏర్పాట్లకు ఇంకా పట్టే నిమిషాలు (లేకపోతే 0)",hi:"एक बार की तैयारी में अब लगने वाले मिनट (नहीं तो 0)"},
  scope:{en:"These times apply to the missing whole units on this line. Each takes the same time, and setup is not counted twice.",te:"ఈ లైనులో తక్కువగా ఉన్న పూర్తి యూనిట్లకే ఈ సమయాలు. ఒక్కోదానికి ఒకే సమయం పడుతుంది. ఏర్పాట్ల సమయాన్ని రెండుసార్లు లెక్కించలేదు.",hi:"ये समय इसी लाइन की बाकी पूरी इकाइयों के लिए हैं। हर इकाई को बराबर समय लगता है और तैयारी दो बार नहीं गिनी है।"},
  review:{en:"Compare this line with my time",te:"నా సమయంతో పోల్చి చూడు",hi:"अपने समय से मिलाकर देखें"},
  missing:{en:"Confirm the timing basis and enter all three whole-minute figures. Enter 0 for no spare or setup time; time per unit must be above 0. Leave unknowns blank.",te:"సమయాలు సరైనవో చూసి మూడు వివరాలూ పూర్తి నిమిషాల్లో ఇవ్వండి. మిగులు సమయం లేదా ఏర్పాట్లు లేకపోతే 0. ఒక్కో యూనిట్‌కు సమయం 0 కంటే ఎక్కువ ఉండాలి. తెలియనిది ఖాళీగా ఉంచండి.",hi:"समय का आधार पक्का करें और तीनों समय पूरे मिनट में दें। खाली समय या तैयारी न हो तो 0 भरें। एक इकाई का समय 0 से अधिक हो। जो पता नहीं उसे खाली छोड़ें।"},
  extra:{en:"Additional whole units that fit",te:"మిగిలిన సమయానికి పూర్తి చేయగల అదనపు యూనిట్లు",hi:"बचे समय में बन सकने वाली अतिरिक्त पूरी इकाइयाँ"},
  left:{en:"Units still short at handover",te:"అప్పగించే సమయానికి ఇంకా తక్కువగా ఉండే యూనిట్లు",hi:"सौंपने के समय फिर भी कम पड़ने वाली इकाइयाँ"},
  fits:{en:"On these timings the full line fits. Verify materials and the handover time before promising it.",te:"ఈ సమయాల ప్రకారం మొత్తం పూర్తి చేయవచ్చు. మాట ఇచ్చే ముందు సామగ్రి, అప్పగించే సమయం చూసుకోండి.",hi:"इन समयों पर पूरी लाइन बन सकती है। वादा करने से पहले सामान और सौंपने का समय जाँचें।"},
  split:{en:"The full line does not fit. You could discuss a split handover or a later time with the buyer.",te:"మొత్తం సమయానికి సిద్ధం కాదు. కొంత ముందు, మిగతాది తర్వాత ఇవ్వచ్చా లేదా సమయం మార్చాలా అని కొనేవారితో మాట్లాడవచ్చు.",hi:"पूरी लाइन समय में नहीं बनेगी। खरीदार से कुछ अभी और बाकी बाद में देने या समय बदलने की बात कर सकते हैं।"},
  later:{en:"Nothing from this line would be ready on these figures. Discuss a later handover rather than offering a split now.",te:"ఈ లెక్కల ప్రకారం ఇప్పుడు ఇవ్వడానికి ఏదీ సిద్ధం కాదు. కొంత ఇప్పుడే ఇస్తామని చెప్పకుండా, తర్వాతి సమయం గురించి మాట్లాడండి.",hi:"इन आँकड़ों पर इस लाइन से अभी कुछ तैयार नहीं होगा। अभी कुछ देने के बजाय बाद का समय पूछें।"},
  checklist:{en:"Show what to confirm",te:"ఏమి నిర్ధారించాలో చూడు",hi:"देखें क्या पक्का करना है"},
  keep:{en:"Leave the recorded plan unchanged",te:"నమోదైన ప్లాన్‌ అలాగే ఉంచు",hi:"दर्ज योजना जैसी है वैसी रखें"},
  askFits:{en:"Check that the counted items are still usable, materials for the rest are available, and the buyer agrees to the time.",te:"లెక్కించిన వస్తువులు పనికొస్తాయో, మిగతా వాటికి సామగ్రి ఉందో, ఆ సమయం కొనేవారికి సరిపోతుందో చూడండి.",hi:"गिनी इकाइयाँ ठीक हैं, बाकी का सामान है और खरीदार को समय ठीक है, ये जाँचें।"},
  askSplit:{en:"Ask whether the buyer accepts a split. Agree the first quantity and a separate time for the balance before changing anything.",te:"విడతలుగా తీసుకుంటారో అడగండి. ఏదైనా మార్చే ముందు మొదటి పరిమాణం, మిగతావి ఇచ్చే సమయం ఒప్పుకోండి.",hi:"पहले पूछें कि खरीदार दो बार में लेना चाहेगा या नहीं। बदलाव से पहले पहली मात्रा और बाकी देने का समय तय करें।"},
  askLater:{en:"Ask which later time would work. Recheck your remaining work against that time before committing.",te:"ఏ తర్వాతి సమయం సరిపోతుందో అడగండి. మాట ఇచ్చే ముందు ఆ సమయానికి పని పూర్తవుతుందో మళ్లీ చూడండి.",hi:"पूछें कौन सा बाद का समय ठीक रहेगा। वादा करने से पहले उस समय के अनुसार बाकी काम दोबारा जाँचें।"},
  note:{en:"Time estimate only. No message sent; no date, order, stock or payment changed.",te:"ఇది సమయ అంచనా మాత్రమే. సందేశం పంపలేదు; తేదీ, ఆర్డరు, స్టాక్ లేదా చెల్లింపు మారలేదు.",hi:"यह सिर्फ समय का अनुमान है। कोई संदेश नहीं भेजा; तारीख, ऑर्डर, स्टॉक या भुगतान नहीं बदला।"},
} as const;

type Draft = {spare:string; each:string; setup:string; confirmed:boolean; result:null|"unknown"|{extra:number; remaining:number; each:number; setup:number}; choice:null|"ask"|"keep"|"dates"};
const empty:Draft={spare:"",each:"",setup:"",confirmed:false,result:null,choice:null};
const fieldClass="block min-h-[48px] w-full rounded-xl border px-3";
const buttonClass="min-h-[48px] rounded-xl border px-3 font-bold";

function wholeMinutes(raw:string,language:Language,max=1440):number|null {
  if (!raw || raw.includes(".")) return null;
  const v=exactNumber({text:raw,locale:language},"rupees");
  if(v.status !== "ok") return null;
  const m=v.value/100;
  return Number.isSafeInteger(m) && m>=0 && m<=max ? m : null;
}

function unitsInWindow(gap:number,available:number,each:number,setup:number){
  return Math.min(gap,Math.floor(Math.max(0,available-setup)/each));
}

export function LineReplan({gap,counted,unit,language,isCurrent,day,validateLaterDay}:{
  gap:number; counted:number; unit:string; language:Language; isCurrent:()=>boolean; day:string; validateLaterDay:(value:string)=>boolean;
}) {
  const t=(key:keyof typeof copy)=>pickDisplayText(language,key,copy[key],beta);
  const [draft,setDraft]=useState<Draft>(empty);
  const live=useRef<Draft|null>(null);
  useLayoutEffect(()=>{live.current=draft;return ()=>{live.current=null;};},[draft]);
  const update=(next:Draft)=>{
    if(!isCurrent()||live.current!==draft) return;
    live.current=next;setDraft(next);
  };
  const edit=(part:Partial<Draft>)=>update({...draft,confirmed:false,result:null,choice:null,...part});
  function review(){
    const spare=wholeMinutes(draft.spare,language),each=wholeMinutes(draft.each,language),setup=wholeMinutes(draft.setup,language);
    if(!draft.confirmed||spare===null||each===null||each===0||setup===null||!Number.isSafeInteger(gap)||gap<=0||
       !Number.isSafeInteger(counted)||counted<0) {update({...draft,result:"unknown",choice:null});return;}
    const extra=unitsInWindow(gap,spare,each,setup);
    update({...draft,result:{extra,remaining:gap-extra,each,setup},choice:null});
  }
  const n=(v:number)=>new Intl.NumberFormat(language,{useGrouping:false,numberingSystem:language==="te"?"telu":language==="hi"?"deva":"latn"}).format(v);
  const result=draft.result && draft.result!=="unknown" ? draft.result : null;
  const path=result && (result.remaining===0?"fits":counted>0||result.extra>0?"split":"later");
  return <section className="mt-3 space-y-2 rounded-xl border p-3" data-testid="f04-line-replan">
    <h4 className="font-bold">{t("heading")}</h4>
    {(["spare","each","setup"] as const).map(k=><label className="block" key={k}>{t(k)}{k==="each"?" ("+unit+")":""}
      <input className={fieldClass} type="text" inputMode="numeric" autoComplete="off" maxLength={10}
        data-testid={"line-time-"+k} value={draft[k]} onChange={e=>edit({[k]:e.currentTarget.value})}/></label>)}
    <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid="line-time-confirm"
      checked={draft.confirmed} onChange={e=>edit({confirmed:e.currentTarget.checked})}/>{t("scope")}</label>
    <button type="button" className={buttonClass} data-testid="line-time-review" onClick={review}>{t("review")}</button>
    {draft.result==="unknown"&&<p role="status" data-testid="line-time-unknown">{t("missing")}</p>}
    {result && path && <div role="status" data-testid="line-time-result" data-path={path}>
      <p>{t("extra")}: <strong data-testid="line-time-extra">{n(result.extra)}</strong> {unit}</p>
      <p>{t("left")}: <strong data-testid="line-time-left">{n(result.remaining)}</strong> {unit}</p>
      <p>{t(path)}</p>
      <button type="button" className={buttonClass} data-testid="line-time-ask" onClick={()=>update({...draft,choice:"ask"})}>{t("checklist")}</button>
      <button type="button" className={buttonClass} data-testid="line-time-keep" onClick={()=>update({...draft,choice:"keep"})}>{t("keep")}</button>
      {result.remaining>0 && <button type="button" className={buttonClass} data-testid="line-time-dates" onClick={()=>update({...draft,choice:"dates"})}>{t("compareDate")}</button>}
      {draft.choice==="dates" && result.remaining>0 && <LaterDatePlan day={day} validateLaterDay={validateLaterDay} gap={gap} unit={unit}
        language={language} original={result} isCurrent={()=>isCurrent() && live.current===draft}/>}
      {draft.choice==="ask" && <p data-testid="line-time-next">{t(path==="fits"?"askFits":path==="split"?"askSplit":"askLater")}</p>}
      {draft.choice==="keep" && <p data-testid="line-time-kept">{t("keep")}</p>}
    </div>}
    <p>{t("note")}</p>
  </section>;
}


type LaterDraft={day:string;free:string;confirmed:boolean;result:null|"unknown"|number};
function LaterDatePlan({day,validateLaterDay,gap,unit,language,original,isCurrent}:{
  day:string;validateLaterDay:(v:string)=>boolean;gap:number;unit:string;language:Language;
  original:{remaining:number;each:number;setup:number};isCurrent:()=>boolean;
}){
  const t=(k:keyof typeof copy)=>pickDisplayText(language,k,copy[k],beta);
  const [state,setState]=useState<LaterDraft>({day:"",free:"",confirmed:false,result:null});
  const live=useRef<LaterDraft|null>(null);
  useLayoutEffect(()=>{live.current=state;return ()=>{live.current=null;};},[state]);
  const update=(next:LaterDraft)=>{if(!isCurrent()||live.current!==state)return;live.current=next;setState(next);};
  const edit=(v:Partial<LaterDraft>)=>update({...state,confirmed:false,result:null,...v});
  function compare(){
    if(!state.confirmed || !validateLaterDay(state.day)){update({...state,result:"unknown"});return;}
    // Both inputs are canonical, validated civil days. UTC midnight is only used for interval length, not the founder's deadline.
    const days=(Date.parse(state.day+"T00:00:00Z")-Date.parse(day+"T00:00:00Z"))/86400000+1;
    const free=wholeMinutes(state.free,language,days*1440);
    if(!Number.isSafeInteger(days)||days<2||free===null){update({...state,result:"unknown"});return;}
    update({...state,result:gap-unitsInWindow(gap,free,original.each,original.setup)});
  }
  const n=(v:number)=>new Intl.NumberFormat(language,{useGrouping:false,numberingSystem:language==="te"?"telu":language==="hi"?"deva":"latn"}).format(v);
  return <section data-testid="line-later-plan" className="space-y-2 rounded-xl border p-3">
    <h5 className="font-bold">{t("compareDate")}</h5>
    <label className="block">{t("dateLabel")}<input type="date" className={fieldClass} data-testid="line-later-date" value={state.day}
      onChange={e=>edit({day:e.currentTarget.value})}/></label>
    <label className="block">{t("totalMinutes")}<input type="text" inputMode="numeric" autoComplete="off" maxLength={8}
      className={fieldClass} data-testid="line-later-free" value={state.free} onChange={e=>edit({free:e.currentTarget.value})}/></label>
    <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid="line-later-confirm" checked={state.confirmed}
      onChange={e=>edit({confirmed:e.currentTarget.checked})}/>{t("sameBasis")}</label>
    <button type="button" className={buttonClass} data-testid="line-later-review" onClick={compare}>{t("dateReview")}</button>
    {state.result==="unknown"&&<p role="status" data-testid="line-later-unknown">{t("dateUnknown")}</p>}
    {typeof state.result==="number"&&<div role="status" data-testid="line-later-result" data-comparison={state.result===0?"fits":state.result<original.remaining?"less-short":"not-better"}>
      <p>{t("originalShort")} (<time dateTime={day}>{day}</time>): {n(original.remaining)} {unit}</p>
      <p>{t("laterShort")} (<time dateTime={state.day}>{state.day}</time>): <strong data-testid="line-later-left">{n(state.result)}</strong> {unit}</p>
      <p>{t(state.result===0?"dateFits":state.result<original.remaining?"dateBetter":"dateNotBetter")}</p>
    </div>}
  </section>;
}
