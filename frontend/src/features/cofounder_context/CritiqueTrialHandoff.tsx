import {useLayoutEffect,useMemo,useRef,useState} from "react";
import type {ReviewedCritiqueResult} from "../../api/client";
import {chooseCritiqueTrial,reviewCritiqueFinding,reviewCritiqueDifference} from "./critiqueTrial";
import {critiqueTrialCopy as copy} from "./critique-trial-copy";
import {critiqueReadback} from "../reviewed_decision/currentReadback";
import {DecisionReadback} from "../reviewed_decision/DecisionReadback";
type Route="ask_buyer_current_alternative"|"observe_current_process_without_contact";
type Finding="buyer_reports_alternative_works"|"buyer_reports_unmet_need"|"workflow_observed_works"|"workflow_friction_observed"|"inconclusive"|"not_tried";
type State={route:Route|null;found:Finding|"";reviewed:boolean;proposed:string;submitted:boolean;priorDifference:string;round:1|2;paused:boolean};
const blank=():State=>({route:null,found:"",reviewed:false,proposed:"",submitted:false,priorDifference:"",round:1,paused:false});
const guid=(k:string)=>"idea-check-"+k,btn="cf-utility min-h-[48px]";
export function CritiqueTrialHandoff({result,locale,lease,current}:{result:ReviewedCritiqueResult;locale:"en"|"te"|"hi";lease:object;current:()=>boolean}){
 const [s,set]=useState<State>(blank),live=useRef<State|null>(null);
 useLayoutEffect(()=>{const fresh=blank();live.current=fresh;set(fresh);return()=>{live.current=null;};},[lease,result,locale]);
 const valid=()=>live.current===s&&current()&&live.current===s;
 const update=(n:State)=>{if(!valid())return;live.current=n;set(n);};
 const ix=locale==="en"?0:locale==="te"?1:2,t=(k:keyof typeof copy)=>copy[k][ix];
 // Always derive selectable checks and their findings from this actual returned result, not all available tools.
 const choices=(["ask_buyer_current_alternative","observe_current_process_without_contact"] as const).map(r=>chooseCritiqueTrial(result,r)).filter(x=>x!==null);
 const active=s.route?chooseCritiqueTrial(result,s.route):null;
 const reviewed=active&&s.found&&s.reviewed?reviewCritiqueFinding(result,active.route,s.found):null;
 const changeable=reviewed?.decision==="limited_retest"||reviewed?.decision==="reconsider_differentiator";
 const proposed=reviewed&&changeable&&s.submitted&&s.route&&s.found?reviewCritiqueDifference(result,s.route,s.found,s.proposed,true):null;
 const readback=useMemo(()=>s.reviewed&&s.route&&s.found?critiqueReadback(result,s.route,s.found,s.round,s.submitted?s.proposed:undefined):null,[result,s]);
 if(!choices.length)return null;
 const freshCheck=()=>{if(!active)return;if(proposed&&s.round===1)update({...blank(),route:active.route,priorDifference:proposed.difference,round:2});else update({...s,found:"",reviewed:false,proposed:"",submitted:false});};
 return <section data-testid={guid("panel")} className="space-y-2 rounded-xl border p-3"><h3>{t("open")}</h3>
   {s.paused&&<p data-testid={guid("paused")}>{t("paused")}</p>}
   {!active&&<><p>{t("intro")}</p>{choices.map(c=><button type="button" className={btn} key={c.route} data-testid={guid("choose-"+c.route)}
      onClick={()=>{if(chooseCritiqueTrial(result,c.route))update({...blank(),route:c.route});}}>{t(c.check)}</button>)}</>}
   {active&&<div data-testid={guid("trial")} data-route={active.route} data-round={s.round}><h4>{t(active.check)}</h4>{!readback&&<p>{t(active.limitation)}</p>}
     {s.round===2&&<p data-testid={guid("retest-brief")}>{t("fresh")} <strong>{s.priorDifference}</strong></p>}
     <label className="block">{t("record")}<select data-testid={guid("finding")} className="min-h-[48px] w-full" value={s.found}
       onChange={e=>{const v=e.currentTarget.value;if(v===""||active.findings.some(k=>k===v))update({...s,found:v as Finding|"",reviewed:false,proposed:"",submitted:false});}}>
       <option value="">{t("select")}</option>{active.findings.map(k=><option key={k} value={k}>{t(k)}</option>)}</select></label>
     {!reviewed&&<button type="button" className={btn} data-testid={guid("review-finding")} disabled={!s.found}
       onClick={()=>{if(s.found&&reviewCritiqueFinding(result,active.route,s.found))update({...s,reviewed:true});}}>{t("review")}</button>}
     {reviewed&&readback&&<div data-testid={guid("decision")} data-decision={reviewed.decision} data-basis={reviewed.limitation}>
       <DecisionReadback readback={readback} revision={s} locale={locale} current={valid} onRevise={freshCheck} onPause={()=>update({...blank(),paused:true})}/>
       {changeable&&s.round===1&&<><label className="block">{t("difference")}<input type="text" data-testid={guid("difference")} autoComplete="off" maxLength={240}
         className="min-h-[48px] w-full" value={s.proposed} onChange={e=>update({...s,proposed:e.currentTarget.value,submitted:false})}/></label>
         {!proposed&&<button type="button" className={btn} data-testid={guid("use-change")} disabled={!s.proposed.trim()||s.proposed.length>240||/[\u0000-\u001f\u007f]/.test(s.proposed)}
           onClick={()=>{if(s.found&&reviewCritiqueDifference(result,active.route,s.found,s.proposed,true))update({...s,submitted:true});}}>{t("adopt")}</button>}
         {proposed&&<div data-testid={guid("retest-plan")} data-stage={proposed.stage}><p>{t("proposed")}: <strong>{proposed.difference}</strong></p>
           <button type="button" className={btn} data-testid={guid("retest")} onClick={()=>update({...blank(),route:active.route,priorDifference:proposed.difference,round:2})}>{t("retest")}</button></div>}</>}
     </div>}
     {!readback&&<button type="button" className={btn} data-testid={guid("pause")} onClick={()=>update({...blank(),paused:true})}>{t("pause")}</button>}
     {choices.length>1&&<button type="button" className={btn} data-testid={guid("again")} onClick={()=>update(blank())}>{t("again")}</button>}
   </div>}
   <p>{t("boundary")}</p></section>;
}