import {OfferChosenIdea} from "./DiscoveryCritiqueBridge";
import {BorrowedResourceTrial,type SharedResource} from "./BorrowedResourceTrial";
import {ChosenUnitEstimate} from "./ChosenUnitEstimate";
import {TrialChannelReadiness} from "./TrialChannelReadiness";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {sendReviewedOpportunity} from "../../api/discoveryCompare";
import {deliver,guide,isReach,type Fact,type Loc,type OpportunityPacket,type OpportunityResult,type Route,type Shape} from "../../api/earningOpportunityContract";
import {checkOfferLabel} from "../f04_operate/customer-offer-model";
import {opportunityCopy as copy} from "./opportunity-copy";
import {EarningLiteralHandoff} from "./EarningLiteralHandoff";
import type {EarningLiteralSource} from "./earningLiteral";
const fields=[...deliver,...guide] as const;
type Answer="yes"|"no"|"unknown"|"requested_help"|"reachable_not_asked"|"no_one_reachable";
type Observation="not_tried"|"no_answer"|"declined"|"task_discussed"|"step_discussed";
type Draft={resourceNeeds?:Partial<Record<Route,SharedResource>>;observed?:Observation;observedReviewed?:boolean;phase:"closed"|"edit"|"preview"|"send"|"result"|"error"|"rejected";task:string;shape:Shape|"";answers:Partial<Record<Fact,Answer>>;
  packet?:OpportunityPacket;out?:OpportunityResult;chosen?:Route;trial:boolean};
const blank=(phase:Draft["phase"]="closed"):Draft=>({phase,task:"",shape:"",answers:{},trial:false});
const btn="cf-utility min-h-[48px]", id=(s:string)=>"earning-offer-"+s;
export function EarningOptions({locale,visit,token,current,enter,source,seed,onReject}:{
  locale:Loc;visit:object;token:string;current:()=>boolean;enter?:()=>boolean;source?:EarningLiteralSource;
  seed?:import("../founder_local_journey/cross-family").ServiceFamilyFacts;onReject?:()=>void;
}){
  const [state,set]=useState<Draft>(()=>blank());const live=useRef<Draft|null>(null),control=useRef<AbortController|null>(null);
  const refs=useRef<Partial<Record<Fact,HTMLSelectElement>>>({});const sections=useRef<Partial<Record<"delivery"|"guidance",HTMLDetailsElement>>>({});
  const question=useRef<Fact|null>(null),revision=useRef(0);
  useLayoutEffect(()=>{const first:Draft=seed?{...blank("edit"),task:seed.name,shape:"service_task",answers:seed.answers}:blank();live.current=first;set(first);return()=>{live.current=null;control.current?.abort();};},[visit,locale,token,seed]);
  const valid=(s:Draft)=>live.current===s&&current()&&live.current===s;
  function update(next:Draft){if(!valid(state))return false;revision.current++;live.current=next;set(next);return true;}
  const ix=locale==="en"?0:locale==="te"?1:2;const t=(key:keyof typeof copy)=>copy[key][ix];
  useLayoutEffect(()=>{const k=question.current;if(state.phase==="edit"&&k){const group=deliver.includes(k as typeof deliver[number])?"delivery":"guidance";
    const d=sections.current[group];if(d)d.open=true;refs.current[k]?.focus();question.current=null;}},[state]);
  useEffect(()=>{
    if(state.phase!=="send"||!state.packet||!valid(state))return;
    const c=new AbortController();control.current=c;
    const currentRequest=()=>control.current===c&&!c.signal.aborted&&valid(state);
    void sendReviewedOpportunity(state.packet,token,c.signal).then(out=>{if(currentRequest())update({...state,phase:"result",out});},
      ()=>{if(currentRequest())update({...state,phase:"error",out:undefined});});
    return()=>{c.abort();if(control.current===c)control.current=null;};
  },[state]);
  const edit=(delta:Partial<Draft>)=>update({...state,resourceNeeds:undefined,phase:"edit",packet:undefined,out:undefined,chosen:undefined,observed:undefined,observedReviewed:false,trial:false,...delta});
  const editLabel=(text:string)=>{
    const task=checkOfferLabel("item",text)==="invalid"?"":text;
    if(task===state.task)return;
    // An existing named subject or already-attested feasibility facts belong to the old candidate.
    edit({task,...(state.task!==""||Object.values(state.answers).some(x=>x!==undefined)?{shape:"" as const,answers:{}}:{})});
  };
  const field=(k:Fact)=>{
    const values:readonly Answer[]=isReach(k)?["requested_help","reachable_not_asked","no_one_reachable","unknown"]:["yes","no","unknown"];
    return <label key={k} className="block">{t(k)}<select className="min-h-[48px] w-full" data-testid={id(k)} value={state.answers[k]??""}
      ref={el=>{if(el)refs.current[k]=el;else delete refs.current[k];}}
      onChange={e=>{const a=e.currentTarget.value as Answer|"";if(a===""||values.includes(a))edit({answers:{...state.answers,[k]:a||undefined}});}}>
      <option value="">{t("select")}</option>{values.map(v=><option key={v} value={v}>{t(v)}</option>)}</select></label>;};
  const reject=()=>{if(update(blank("rejected"))){control.current?.abort();onReject?.();}};
  if(state.phase==="closed"||state.phase==="rejected")return <section>
    {state.phase==="rejected"&&<p data-testid={id("blank")}>{t("blank")}</p>}
    <button type="button" className={btn} data-testid={id("open")} onClick={()=>{if(valid(state)&&(!enter||enter()))update(blank("edit"));}}>{t("open")}</button></section>;
  const outcome=state.out?.options.find(o=>o.route===state.chosen);const selectedTest=outcome?.next_test;
  return <section data-testid={id("panel")} className="space-y-3 rounded-xl border p-3"><h3>{t("open")}</h3><p>{t("intro")}</p>
    {state.phase==="edit"&&<>
      <label className="block">{t("task")}<input type="text" maxLength={80} autoComplete="off" className="min-h-[48px] w-full" data-testid={id("task")}
        value={state.task} onChange={e=>editLabel(e.currentTarget.value)}/></label>
      {source&&state.task===""&&<EarningLiteralHandoff source={source} locale={locale} target="task" frame={state} current={()=>valid(state)} accept={editLabel}/>}
      <label>{t("shape")}<select className="min-h-[48px] w-full" data-testid={id("shape")} value={state.shape} onChange={e=>{
        const v=e.currentTarget.value;if(v===""||v==="service_task"||v==="outside"||v==="unknown")edit({shape:v,answers:{}});}}>
        <option value="">{t("select")}</option>{(["service_task","outside","unknown"] as const).map(v=><option key={v} value={v}>{t(v)}</option>)}
      </select></label>
      {state.shape==="outside"&&<p data-testid={id("outside")}>{t("outsideNote")}</p>}
      {state.shape==="unknown"&&<p data-testid={id("unknown-shape")}>{t("unknownShape")}</p>}
      {state.shape==="service_task"&&<><p>{t("add")}</p>{(["delivery","guidance"] as const).map(group=><details key={group} ref={el=>{if(el)sections.current[group]=el;else delete sections.current[group];}}>
        <summary className={btn}>{t(group==="delivery"?"deliver_task":"guide_one_step")}</summary>
        {(group==="delivery"?deliver:guide).map(field)}
      </details>)}
      <button type="button" className={btn} data-testid={id("review")} onClick={()=>{
        const answers=Object.fromEntries(fields.map(k=>[k,state.answers[k]??"unknown"])) as Pick<OpportunityPacket,Fact>;
        update({...state,phase:"preview",packet:{version:"discovery_offer_v2",purpose:"compare_service_offer_hypotheses",confirmed:true,language:locale,task_shape:"service_task",...answers}});
      }}>{t("review")}</button></>}
    </>}
    {state.phase==="preview"&&state.packet&&<><p>{t("consent")}</p><ul>{fields.map(k=><li key={k}>{t(k)}: {t(state.answers[k]??"unknown")}</li>)}</ul>
      <details><summary>{t("review")}</summary><pre data-testid={id("packet")} className="whitespace-pre-wrap break-all">{JSON.stringify(state.packet)}</pre></details>
      <button type="button" className={btn} data-testid={id("send")} onClick={()=>update({...state,phase:"send"})}>{t("send")}</button></>}
    {state.phase==="send"&&<p role="status">{t("waiting")}</p>}
    {state.phase==="error"&&<p role="status" data-testid={id("unavailable")}>{t("unavailable")}</p>}
    {state.phase==="result"&&state.out&&<div data-testid={id("result")} data-next={state.out.next}>
      {state.task&&<p>{t("task")}: <strong>{state.task}</strong></p>}
      {!state.chosen && state.out.options.map(o=><article key={o.route} data-testid={id(o.route)} data-state={o.state} className="space-y-1 rounded-xl border p-2">
        <h4>{t(o.route)}</h4><p>{t(o.state==="unknown"?"unknownState":o.state)}</p>
        {!!o.blocked_by.length&&<p>{t("blockedBy")}: {o.blocked_by.map(t).join(" · ")}</p>}
        {!!o.unknowns.length&&<p>{t("missing")}: {o.unknowns.map(t).join(" · ")}</p>}
        {o.next_test&&<><p>{t(o.next_test)}</p><button type="button" className={btn} data-testid={id("choose-"+o.route)}
          onClick={()=>update({...state,chosen:o.route,trial:false})}>{t("choose")}</button></>}
      </article>)}
      {!state.chosen&&state.out.question&&state.out.question!=="task_shape"&&<button type="button" className={btn} data-testid={id("clarify")}
        onClick={()=>{if(!valid(state)||!state.out?.question||state.out.question==="task_shape")return;question.current=state.out.question;edit({});}}>{t("ask")}: {t(state.out.question)}</button>}
      {outcome&&selectedTest&&<div data-testid={id("choice")} data-route={outcome.route}><h4>{t(outcome.route)}{state.task?": "+state.task:""}</h4><p>{t("chosen")}</p>
        <OfferChosenIdea locale={locale} revision={state} pick={{family:"service",result:state.out,selected:outcome}} label={state.task}
         readCurrent={()=>{const row=live.current;if(!row?.out||!valid(state)||row.phase!=="result")return null;const selected=row.out.options.find(o=>o.route===row.chosen);return selected?{family:"service",result:row.out,selected}:null}}/>
        <BorrowedResourceTrial key={outcome.route} locale={locale} route={outcome.route} scope={state.out} current={()=>valid(state)}
          need={state.resourceNeeds?.[outcome.route]} retireTrial={kind=>update({...state,resourceNeeds:{...state.resourceNeeds,[outcome.route]:kind},trial:false,observed:undefined,observedReviewed:false})}
          alternate={state.out.options.some(o=>o.route!==outcome.route&&!!o.next_test)?()=>update({...state,chosen:state.out?.options.find(o=>o.route!==outcome.route&&!!o.next_test)?.route,trial:false,observed:undefined,observedReviewed:false}):undefined}>
          {canProceed=><><p data-testid={state.trial?id("first-trial"):id("first-trial-preview")}>{t(selectedTest)}</p>
        {state.trial&&<><label>{t("observed")}<select data-testid={id("observed")} className="min-h-[48px] w-full" value={state.observed??""}
          onChange={e=>{if(!canProceed())return;const val=e.currentTarget.value;
            if(val===""||val==="not_tried"||val==="no_answer"||val==="declined"||val===(outcome.route==="deliver_task"?"task_discussed":"step_discussed"))
              update({...state,observed:(val||undefined) as Observation|undefined,observedReviewed:false});}}>
          <option value="">{t("select")}</option>{(["not_tried","no_answer","declined",outcome.route==="deliver_task"?"task_discussed":"step_discussed"] as const)
            .map(v=><option key={v} value={v}>{t(v)}</option>)}</select></label>
          {!state.observedReviewed&&<button type="button" className={btn} data-testid={id("review-observation")} disabled={!state.observed}
            onClick={()=>{if(canProceed()&&state.observed)update({...state,observedReviewed:true});}}>{t("use_observation")}</button>}
          {state.observedReviewed&&state.observed&&<p role="status" data-testid={id("observed-next")} data-observation={state.observed}>
            {t(state.observed==="task_discussed"?"next_task":state.observed==="step_discussed"?"next_step":state.observed==="declined"?"next_declined":"next_pending")}</p>}
          {state.observedReviewed&&state.observed&&<ChosenUnitEstimate key={revision.current} route={outcome.route} task={state.task}
            hypothetical={state.observed!=="task_discussed"&&state.observed!=="step_discussed"} locale={locale} current={()=>canProceed()&&valid(state)}/>}
          {state.observedReviewed&&state.observed&&<TrialChannelReadiness locale={locale} subject={state.task} scope={state} current={()=>canProceed()&&valid(state)}/>}
        </>}
        {!state.trial&&<button type="button" className={btn} data-testid={id("start")} onClick={()=>{if(canProceed())update({...state,trial:true});}}>{t("start")}</button>}</>}
        </BorrowedResourceTrial>
      </div>}
    </div>}
    {state.phase!=="edit"&&<button type="button" className={btn} data-testid={id("edit")} onClick={()=>edit({})}>{t("edit")}</button>}
    <button type="button" className={btn} data-testid={id("reject")} onClick={reject}>{t("cancel")}</button>
    <p>{t("boundary")}</p>
  </section>;
}
