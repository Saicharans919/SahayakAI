import {useLayoutEffect,useMemo,useRef,useState} from "react";
import LocalContextReview,{type LocalComposerReviewScope,type ReviewedIntentAccess} from "./LocalContextReview";
import {safeFinalVoiceDraft,type FinalVoiceCandidate} from "./finalVoiceTranscript";

const copy={
  open:["Review the last returned voice text","చివరిగా వచ్చిన మాటల వచనం చూడండి","आवाज़ से लौटा पिछला पाठ देखें"],
  origin:["The speech service already returned this text from your earlier voice request. It may have heard you incorrectly.","మీ ముందరి మాటలకు సేవ ఇచ్చిన వచనం ఇది. మీ మాటలు తప్పుగా విని ఉండవచ్చు.","यह आपके पिछले आवाज़ अनुरोध पर सेवा से लौटा पाठ है। सुनने में गलती हो सकती है।"],
  preview:["Check the exact returned text before using it.","వాడే ముందు వచ్చిన వచనాన్ని సరిగ్గా చూడండి.","इसे रखने से पहले लौटा पाठ जाँचें।"],
  use:["Use in a separate local draft","వేరే స్థానిక డ్రాఫ్ట్‌లో వాడండి","अलग स्थानीय मसौदे में रखें"],
  label:["Edit this separate review draft","ఈ వేరే పరిశీలన వచనాన్ని మార్చండి","इस अलग जाँच-मसौदे को बदलें"],
  hold:["Type a short, safe phrase without contact details to continue.","కొనసాగడానికి పరిచయ వివరాలు లేని చిన్న వాక్యం రాయండి.","आगे बढ़ने के लिए संपर्क जानकारी रहित छोटा सुरक्षित वाक्य लिखें।"],
  boundary:["This local review does not resend the earlier voice text or replace your typed message. A separate reviewed choice can send only its listed answers if you choose it.","ఈ స్థానిక పరిశీలనలో ముందరి మాటల వచనం మళ్లీ పంపము; మీరు టైప్ చేసిన సందేశం మారదు. మీరు ఎంచుకుంటే వేరే పరిశీలించిన ఎంపికలో చూపిన సమాధానాలు మాత్రమే పంపవచ్చు.","यह स्थानीय जाँच पिछला आवाज़ पाठ फिर नहीं भेजती और आपके टाइप किए संदेश को नहीं बदलती। अलग जाँचा विकल्प चुनने पर केवल उसमें दिखाए उत्तर भेजे जा सकते हैं।"],
  close:["Discard / close review","వదిలేయండి / పరిశీలన మూసేయండి","छोड़ें / जाँच बंद करें"],
} as const;

type Frame={candidate:FinalVoiceCandidate;phase:"offer"|"preview"|"draft";raw:string};
export function FinalVoiceTranscriptReview({candidate,current,begin,close,registerRetire,reviewedIntent}:{
  candidate:FinalVoiceCandidate;current:()=>boolean;begin:()=>boolean;close:()=>void;
  registerRetire:(retire:()=>void)=>()=>void;reviewedIntent?:ReviewedIntentAccess;
}) {
  const empty=useMemo<Frame>(()=>({candidate,phase:"offer",raw:""}),[candidate]);
  const [state,set]=useState<Frame>(empty),v=state.candidate===candidate?state:empty,live=useRef<Frame|null>(null);
  const input=useRef<HTMLInputElement>(null);
  const locale=candidate.locale;
  const scope=useMemo<LocalComposerReviewScope>(()=>({live:false,selection:null,onSelectionChange:null}),[v]);
  const valid=()=>live.current===v&&current()&&live.current===v;
  const retireScope=()=>{
    scope.live=false;scope.onRetireIntent?.();scope.onRetireCritique?.();scope.onRetireCandidate?.();
  };
  useLayoutEffect(()=>{live.current=v;return()=>{if(live.current===v)live.current=null;};},[v]);
  const draftReady=v.phase==="draft"&&safeFinalVoiceDraft(v.raw,locale);
  useLayoutEffect(()=>{
    scope.live=draftReady&&current();
    const unregister=registerRetire(()=>{live.current=null;retireScope();});
    return ()=>{unregister();retireScope();};
  },[scope,registerRetire,draftReady]);
  const move=(n:Frame)=>{if(valid()){retireScope();live.current=n;set(n);}};
  function mark(){
    if(!valid()){retireScope();return null;}
    const el=input.current;
    if(!scope.live||!el||el.value!==v.raw||el.selectionStart===null||el.selectionEnd===null)return null;
    const next={start:el.selectionStart,end:el.selectionEnd};
    if(!scope.selection||next.start!==scope.selection.start||next.end!==scope.selection.end){
      scope.selection=next;scope.onSelectionChange?.();
    }
    return next;
  }
  useLayoutEffect(()=>{
    const el=input.current;
    if(!draftReady||!el)return;
    const changed=()=>{mark();};
    el.addEventListener("select",changed);el.addEventListener("selectionchange",changed);
    return ()=>{el.removeEventListener("select",changed);el.removeEventListener("selectionchange",changed);};
  },[scope,draftReady]);
  const ix=locale==="en"?0:locale==="te"?1:2,t=(k:keyof typeof copy)=>copy[k][ix];
  const id=(k:string)=>"final-voice-review-"+k,btn="cf-utility min-h-[48px]";
  return <section data-testid={id("panel")} className="space-y-2 rounded-xl border p-3">
    <p>{t("origin")}</p>
    {v.phase==="offer"&&<button type="button" data-testid={id("open")} className={btn} onClick={()=>{
      if(valid()&&begin()&&valid())move({...v,phase:"preview"});
    }}>{t("open")}</button>}
    {v.phase==="preview"&&<div data-testid={id("preview")}><p>{t("preview")}</p><p><bdi data-testid={id("literal")}>{candidate.literal}</bdi></p>
      <button type="button" data-testid={id("use")} className={btn} onClick={()=>move({...v,phase:"draft",raw:candidate.literal})}>{t("use")}</button></div>}
    {v.phase==="draft"&&<>
      <label className="block">{t("label")}<input ref={input} className="min-h-[48px] w-full rounded-xl border px-3"
        data-testid={id("draft")} value={v.raw} maxLength={300} autoComplete="off"
        onSelect={mark} onChange={e=>move({...v,raw:e.currentTarget.value})}/></label>
      {!draftReady&&<p data-testid={id("hold")} role="status">{t("hold")}</p>}
      {draftReady&&<LocalContextReview locale={locale} raw={v.raw} scope={scope} currentMark={mark} reviewedIntent={reviewedIntent}/>}
    </>}
    <p>{t("boundary")}</p><button type="button" className={btn} data-testid={id("close")} onClick={()=>{if(valid()){retireScope();live.current=null;close();}}}>{t("close")}</button>
  </section>;
}
