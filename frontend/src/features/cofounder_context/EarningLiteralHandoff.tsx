import {useLayoutEffect,useMemo,useRef,useState} from "react";
import {reviewEarningLiteral,confirmEarningLiteral,type EarningLiteralMode,type EarningLiteralTarget,type EarningLiteralSource,type EarningLiteralReview} from "./earningLiteral";
import type {ReviewLanguage} from "./review";

const copy={
  marked:["Review the words I marked","నేను ఎంచుకున్న పదాలు చూడండి","मेरे चुने शब्द देखें"],
  whole:["Review the whole short phrase","మొత్తం చిన్న వాక్యం చూడండి","पूरा छोटा वाक्य देखें"],
  preview:["Use these exact words only if they name something you want to explore.","మీరు ప్రయత్నించాలనుకున్నదానికి ఈ పదాలు సరిపోతే మాత్రమే వాడండి.","ये शब्द उसी चीज़ का नाम हों जिसे आप आज़माना चाहते हैं, तभी इन्हें रखें।"],
  useTask:["Use as a task to explore","ప్రయత్నించాలనుకున్న పనిగా వాడండి","आज़माने वाले काम के लिए रखें"],
  useItem:["Use as an item to explore","ప్రయత్నించాలనుకున్న వస్తువుగా వాడండి","आज़माने वाली वस्तु के लिए रखें"],
  hold:["These words cannot be reused here. Type a short task or item instead.","ఈ పదాలు ఇక్కడ వాడలేం. చిన్న పని లేదా వస్తువు పేరు మీరే రాయండి.","ये शब्द यहाँ नहीं रख सकते। छोटा काम या वस्तु आप खुद लिखें।"],
  local:["This only names your idea here. It does not prove you can do it or someone wants it. Nothing is sent or saved.","ఇక్కడ మీ ఆలోచనకు పేరు మాత్రమే. చేయగలరని లేదా ఎవరైనా కోరుకుంటున్నారని రుజువు కాదు. ఏదీ పంపము, దాచము.","यह केवल आपके विचार का नाम है। यह हुनर या खरीदार की माँग का सबूत नहीं है। कुछ भेजा या सहेजा नहीं जाता।"],
  cancel:["Cancel / skip","వద్దు / దాటండి","छोड़ें"],
} as const;
type View={stamp:object;review:EarningLiteralReview|null;held:boolean};

export function EarningLiteralHandoff({source,locale,target,frame,current,accept}:{
  source:EarningLiteralSource;locale:ReviewLanguage;target:EarningLiteralTarget;frame:object;current:()=>boolean;accept:(literal:string)=>void;
}) {
  const stamp=useMemo(()=>({}),[source.raw,source.mark,locale,target,frame]);
  const blank=useMemo<View>(()=>({stamp,review:null,held:false}),[stamp]);
  const [state,set]=useState(blank),v=state.stamp===stamp?state:blank,live=useRef<View|null>(null);
  useLayoutEffect(()=>{live.current=v;return()=>{if(live.current===v)live.current=null;};},[v]);
  const valid=()=>live.current===v&&current()&&live.current===v;
  const move=(n:View)=>{if(valid()){live.current=n;set(n);}};
  const tryWords=(mode:EarningLiteralMode)=>{
    if(!valid())return;
    const mark=source.mark();if(!valid())return;
    const r=reviewEarningLiteral(source.raw,locale,mark,mode,target);
    move({stamp,review:r,held:!r});
  };
  if(!source.raw.trim())return null;
  const i=locale==="en"?0:locale==="te"?1:2,t=(k:keyof typeof copy)=>copy[k][i],id=(k:string)=>"earning-literal-"+target+"-"+k;
  const button="cf-utility min-h-[48px]";
  return <div className="space-y-2" data-testid={id("panel")}>
    {!v.review&&<><button type="button" className={button} data-testid={id("marked")} onClick={()=>tryWords("marked")}>{t("marked")}</button>
      <button type="button" className={button} data-testid={id("whole")} onClick={()=>tryWords("whole")}>{t("whole")}</button></>}
    {v.held&&<p data-testid={id("hold")} role="status">{t("hold")}</p>}
    {v.review&&<div data-testid={id("preview")} className="rounded-xl border p-2">
      <p>{t("preview")}</p><p><bdi data-testid={id("literal")}>{v.review.literal}</bdi></p><p>{t("local")}</p>
      <button type="button" className={button} data-testid={id("confirm")} onClick={()=>{
        if(!v.review||!valid())return;
        const mark=source.mark();if(!valid())return;
        const literal=confirmEarningLiteral(source.raw,locale,mark,v.review,target,true);
        if(literal===null){move({stamp,review:null,held:true});return;}
        if(!valid())return;
        live.current=null;accept(literal);
      }}>{t(target==="task"?"useTask":"useItem")}</button>
    </div>}
    {(v.review||v.held)&&<button type="button" className={button} data-testid={id("cancel")} onClick={()=>move(blank)}>{t("cancel")}</button>}
  </div>;
}
