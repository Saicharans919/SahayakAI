import {useLayoutEffect,useMemo,useRef,useState} from "react";
import {formatPaise} from "../../i18n/localNumbers";
import type {DecisionContextPreview} from "../../api/client";
import {LotReviewChanged,sendFirstLotDecision} from "../../api/firstLotDecision";
import {ReviewLotDecisionFacts,type CurrentOriginalCash} from "./ReviewLotDecisionFacts";
import type {LotBase,LotFacts} from "./lotDecisionFacts";
import {goals,makeLotPacket,type Basis,type Goal,type Lang,type Reply,type Projection,type Choice} from "./lotDecisionWire";
import {lotText,type Word} from "./lot-decision-words";
import {lotFactCopy} from "./lot-decision-fact-copy";
import {ReuseOriginalEstimate,type ReviewedConstraintBinding} from "./ReuseOriginalEstimate";
import type {CurrentEstimate} from "./originalEstimateConstraints";
import {reuseText} from "./original-estimate-copy";
import {lotReadback} from "../reviewed_decision/currentReadback";
import {DecisionReadback} from "../reviewed_decision/DecisionReadback";
const id=(s:string)=>"f03-lot-decision-"+s,btn="min-h-[48px] rounded-xl border px-3";
type Props={base:LotBase;basis:Basis;v1:DecisionContextPreview;token:string;lang:Lang;lease:object;current:()=>boolean;cashReview?:CurrentOriginalCash|null;estimate?:CurrentEstimate;onStale:()=>void;onReplaced:()=>void;onVisible:(visible:boolean)=>void;};
type State={goal:Goal|"";stage:"draft"|"pending"|"error"|"result";result?:Reply;selected?:Choice};
type PacketProps={facts:LotFacts;still:()=>boolean;props:Props;revise:()=>void};
function PacketReview(p:PacketProps){
 return <ReuseOriginalEstimate source={p.props.estimate} facts={p.facts} basis={p.props.basis} lang={p.props.lang} current={p.still}>{(binding,valid)=>
  <PacketReviewBody {...p} binding={binding} still={valid}/>}</ReuseOriginalEstimate>;
}
function PacketReviewBody({facts,still,props,revise,binding}:PacketProps&{binding:ReviewedConstraintBinding|null}){
 const [s,set]=useState<State>({goal:"",stage:"draft"}),live=useRef<State|null>(s),pending=useRef<AbortController|null>(null);
 const {basis,base,v1,token,lang,onStale,onReplaced}=props,t=(k:Word)=>lotText(k,lang),ft=(k:keyof typeof lotFactCopy)=>lotFactCopy[k][lang==="en"?0:lang==="te"?1:2];
 useLayoutEffect(()=>{const n:State={goal:"",stage:"draft"};live.current=n;set(n);return()=>{live.current=null;pending.current?.abort();};},[facts,token,lang]);
 // A current V2 recommendation replaces the older V1 next-step text instead of presenting competing advice.
 useLayoutEffect(()=>{if(s.stage!=="result")return;props.onVisible(true);return()=>props.onVisible(false);},[s.stage,s.result]);
 const allowed=(v:State)=>live.current===v&&still();
 const move=(v:State,n:State)=>{if(!allowed(v))return false;live.current=n;set(n);return true;};
 const packet=s.goal?makeLotPacket(facts,base.mode,basis,s.goal,binding?.read()):null;
 const send=async()=>{
  if(!allowed(s)||!packet||(s.stage!=="draft"&&s.stage!=="error"))return;
  const run:State={goal:s.goal,stage:"pending"};if(!move(s,run))return;
  const controller=new AbortController();pending.current=controller;
  try{const r=await sendFirstLotDecision(packet,token,controller.signal,lang);
   if(controller.signal.aborted||!allowed(run))return;
   if(r.original.source!=="already_paid"&&(v1.ceiling_relation!==r.original.ceiling_relation||v1.excess_above_ceiling_paise!==r.original.excess_above_ceiling_paise)){onReplaced();return;}
   move(run,{goal:run.goal,stage:"result",result:r,selected:r.recommendation});
  }catch(e){if(controller.signal.aborted||!allowed(run))return;if(e instanceof LotReviewChanged){onStale();return;}move(run,{goal:run.goal,stage:"error"});}
  finally{if(pending.current===controller)pending.current=null;}
 };
 const fmt=(p:number)=>formatPaise(p,lang),et=(k:Parameters<typeof reuseText>[0])=>reuseText(k,lang);
 const showProjection=(o:Projection,k:"actual"|"smaller")=><div data-testid={id(k)}><b>{t(k)}: <bdi>{fmt(o.paise)}</bdi></b>
 {o.due!==null&&<span> · <bdi>{o.due}</bdi></span>}
 {o.ceiling_relation!=="not_applicable_paid"&&<p>{o.ceiling_relation==="above_owner_ceiling"?<>{t("ceiling_over")}: <bdi>{fmt(o.excess_above_ceiling_paise!)}</bdi></>:t("ceiling_within")}</p>}
 <p>{o.cash_relation==="short_by_reported_set_aside"?<>{t("gap")}: <bdi>{fmt(o.cash_gap_paise!)}</bdi></>:t(o.cash_relation==="covered_by_reported_set_aside_only"?"covered":o.cash_relation==="not_due_reported_paid"?"prior":o.cash_relation==="not_a_due_quote"?"not_due":"no_cash")}</p>
 {binding&&<div data-testid={id(k+"-constraints")}><p>{et(o.time_relation==="short_reported_estimate"?"short":o.time_relation==="fits_reported_estimate"?"fits":"timeUnknown")}</p>
 <p>{et(o.margin_relation==="negative_reported_estimate"?"negative":o.margin_relation==="nonnegative_reported_estimate"?"nonnegative":"marginUnknown")}</p></div>}</div>;
 const r=s.result,chosen=s.selected;
 const readback=useMemo(()=>r&&chosen?lotReadback(r,chosen):null,[r,chosen]);
 return <div className="space-y-3">
 {!r&&<label className="block">{t("choose")}<select data-testid={id("goal")} value={s.goal} className={btn} onChange={e=>{
   const v=e.currentTarget.value;if(v===""||goals.some(g=>g===v)){if(move(s,{goal:v as State["goal"],stage:"draft"}))pending.current?.abort();}
  }}><option value="">{ft("choose")}</option>{goals.map(g=><option value={g} key={g}>{t(g)}</option>)}</select></label>}
 {packet&&!r&&<div className="rounded-xl border p-3" data-testid={id("packet")}><p>{binding?et("scopeWithFacts"):t("scope")}</p>
  <p>{t("actual")}: <bdi>{fmt(packet.original.paise)}</bdi> · {ft(packet.original.source)} {packet.original.due}</p>
  {packet.alternative?<p>{t("smaller")}: <bdi>{fmt(packet.alternative.paise)}</bdi> · {packet.alternative.units}/{packet.alternative.original_units} {packet.alternative.due}</p>:<p>{ft("no_quote")}</p>}
  <p>{packet.set_aside?<>{ft("heldAmount")}: <bdi>{fmt(packet.set_aside.paise)}</bdi> · {packet.set_aside.on} · {ft(packet.set_aside.for_original?(packet.set_aside.for_smaller?"forEither":"forOriginal"):"forSmaller")}</>:ft("unconfirmed")}</p>
  {binding&&<div data-testid={id("constraint-scope")}><p>{et("unit")}: <bdi>{binding.offer.unitLabel}</bdi> · {binding.offer.intendedUnits} · <bdi>{binding.offer.workDay}</bdi></p>
   <p>{packet.constraints.original.capacity?<>{et("required")}: {packet.constraints.original.capacity.required_minutes} · {et("available")}: {packet.constraints.original.capacity.available_minutes}</>:et("timeUnknown")}</p>
   <p>{packet.constraints.original.margin?<>{et("gross")}: <bdi>{fmt(packet.constraints.original.margin.projected_gross_paise)}</bdi> · {et("cost")}: <bdi>{fmt(packet.constraints.original.margin.stated_direct_cost_paise)}</bdi></>:et("marginUnknown")}</p></div>}
  <details><summary>{t("packet")}</summary><pre className="whitespace-pre-wrap break-all">{JSON.stringify(packet,null,2)}</pre></details>
  <button type="button" className={btn} disabled={s.stage==="pending"} data-testid={id("send")} onClick={()=>void send()}>{t("send")}</button></div>}
 {s.stage==="pending"&&<p role="status">{t("pending")}</p>}{s.stage==="error"&&<p role="status" data-testid={id("unavailable")}>{t("unavailable")}</p>}
 {r&&chosen&&readback&&<div data-testid={id("result")} className="space-y-3" aria-live="polite">{showProjection(r.original,"actual")}{r.alternative&&showProjection(r.alternative,"smaller")}
 <DecisionReadback readback={readback} revision={s} locale={lang} current={()=>allowed(s)} onRevise={()=>{if(allowed(s))revise();}}/>
 <details data-testid={id("unknowns")}><summary>{t("unknowns")}</summary><ul>{r.unknowns.map(q=><li key={q}>{t(q)}</li>)}</ul></details>
 {r.alternatives.length>0&&<div data-testid={id("other")}><p>{t("other")}</p>{[r.recommendation,...r.alternatives].filter(k=>k.next_check!==chosen.next_check).map(k=><button type="button" className={btn} key={k.next_check} onClick={()=>move(s,{...s,selected:k})}>{t(k.next_check)}</button>)}</div>}
 </div>}
 </div>;
}
export default function ReviewedLotRecommendation(props:Props){
 const {base,lease,lang,current,cashReview}=props,t=(k:Word)=>lotText(k,lang);
 const [v,set]=useState({open:false,generation:0}),live=useRef<typeof v|null>(v);
 useLayoutEffect(()=>{const n={open:false,generation:0};live.current=n;set(n);return()=>{live.current=null;};},[lease,lang,props.token]);
 const valid=()=>live.current===v&&current();const replace=(open:boolean)=>{if(!valid())return;const n={open,generation:v.generation+1};live.current=n;set(n);};
 if(!v.open)return <button type="button" className={btn} data-testid={id("open")} onClick={()=>replace(true)}>{t("open")}</button>;
 return <section data-testid={id("panel")} className="space-y-3 rounded-2xl border p-3 tabular-nums"><h4>{t("open")}</h4><p>{t("intro")}</p>
  <ReviewLotDecisionFacts key={v.generation} base={base} locale={lang} lease={lease} current={valid} cashReview={cashReview}>
   {(facts,still)=><PacketReview facts={facts} still={still} props={props} revise={()=>replace(true)}/>}</ReviewLotDecisionFacts>
  <button type="button" className={btn} data-testid={id("close")} onClick={()=>replace(false)}>{t("done")}</button></section>;
}
