import {choiceDecisionWords as packWords} from "../cofounder_context/supplier-choice-decision-copy";

import {useLayoutEffect,useRef,useState} from "react";
import {lotText} from "../f03_money/lot-decision-words";
import {critiqueTrialCopy} from "../cofounder_context/critique-trial-copy";
import {advanceReadback,type Readback,type ReadbackAction,type ReadbackStatus} from "./currentReadback";
import {ideaUnknownCopy,lotReasonCopy,readbackCopy as copy} from "./readback-copy";
type Locale="en"|"te"|"hi";
type Props=Readonly<{readback:Readback;revision:object;locale:Locale;current:()=>boolean;
  onRevise:()=>void;onPause?:()=>void;}>;
type State=Readonly<{status:ReadbackStatus}>;
const button="cf-utility min-h-[48px]";
const initial=():State=>({status:"ready"});
export function DecisionReadback({readback:b,revision,locale,current,onRevise,onPause}:Props){
 const [s,set]=useState<State>(initial),live=useRef<State|null>(null);
 useLayoutEffect(()=>{const n=initial();live.current=n;set(n);return()=>{live.current=null;};},[revision,b,locale]);
 // The route owns the exact authenticated review/selection. A retained action
 // must match both its local render and the parent's current lease, again after
 // the parent's current check (which can synchronously retire that lease).
 const valid=()=>live.current===s&&current()&&live.current===s;
 const action=(a:ReadbackAction)=>{
   if(!valid())return;
   const status=advanceReadback(s.status,a,b.mayAttempt);
   if(status===s.status)return;
   const next={status};live.current=next;set(next);
   if(status==="paused"&&onPause)onPause();
 };
 const revise=()=>{if(!valid())return;live.current=null;onRevise();};
 const langIndex=locale==="en"?0:locale==="te"?1:2,t=(k:keyof typeof copy)=>copy[k][langIndex];
 const lot=b.kind==="lot",pack=b.kind==="pack",prefix=lot?"f03-lot-decision":pack?"selected-lot":"idea-check",id=(part:string)=>prefix+"-"+part;
 const next=lot?lotText(b.next,locale):pack?packWords[b.next][langIndex]:critiqueTrialCopy[b.next][langIndex];
 const caveat=lot?lotText(b.caution,locale):pack?packWords.limit[langIndex]:critiqueTrialCopy[b.caution][langIndex];
 const question=lot?lotText(b.unknown,locale):pack?undefined:ideaUnknownCopy[b.unknown][langIndex];
 const kept=s.status==="adopted"||s.status==="unresolved",paused=s.status==="paused";
 return <div className="space-y-2" data-testid={id("readback")} data-status={s.status}
    data-scope={b.scope} data-next={b.next} data-unknown={b.unknown} data-authority="none"
    data-stage={b.kind==="critique"?b.stage:undefined} data-evidence={b.evidence}>
   <p data-testid={id("readback-basis")}>{t("basis")}</p>
   {lot&&<p data-testid={id("readback-why")}><b>{t("why")}: </b>{lotReasonCopy[b.next][langIndex]}</p>}
   {b.kind==="critique"&&<p data-testid={id("readback-finding")}>{t("reported")}: {critiqueTrialCopy[b.finding][langIndex]}
     {b.stage==="proposed_not_tested"&&<> · {t("proposed")}</>}</p>}
   <p data-testid={id(lot?"next":"readback-next")}>{lot&&<b>{lotText("next",locale)}: </b>}{next}</p>
   <p data-testid={id(lot?"caution":"readback-caution")}>{lot&&<b>{lotText("caution",locale)}: </b>}{caveat}</p>
   {question&&<p data-testid={id(lot?"question":"readback-question")}><b>{lot?lotText("question",locale):t("switchLabel")}: </b>{question}</p>}
   {s.status==="ready"&&b.mayAttempt&&<button type="button" className={button} data-action="adopt-next" data-testid={id(lot?"follow":"adopt-next")}
     onClick={()=>action("adopt")}>{t("adopt")}</button>}
   {s.status==="ready"&&!b.mayAttempt&&<p>{t("noAttempt")}</p>}
   {kept&&<div role="status" data-testid={id(lot?"private-next":"kept-next")}>
     <p>{s.status==="unresolved"?t("unresolved"):t("adopted")}</p><small>{t("unsent")}</small>
   </div>}
   {s.status==="adopted"&&<button type="button" className={button} data-testid={id("unresolved-next")}
     onClick={()=>action("unresolved")}>{t("unresolvedAction")}</button>}
   {paused&&<div role="status" data-testid={id("paused-next")}><p>{t("paused")}</p><small>{t("unsent")}</small></div>}
   {!paused&&<button type="button" className={button} data-action="pause-next" data-testid={id(lot?"pause-next":"pause")}
     onClick={()=>action("pause")}>{t("pause")}</button>}
   {(lot||s.status!=="ready")&&<button type="button" className={button} data-testid={id("revise-next")}
     onClick={revise}>{t("revise")}</button>}
 </div>;
}
