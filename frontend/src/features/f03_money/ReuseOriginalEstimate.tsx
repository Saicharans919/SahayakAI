import {useLayoutEffect,useRef,useState,type ReactNode} from "react";
import {prepareOriginalEstimateTransfer,type CurrentEstimate,type CurrentLease,type Constraints,type ConstraintOffer,type ReviewedEstimateConstraints} from "./originalEstimateConstraints";
import type {LotFacts} from "./lotDecisionFacts";
import type {Basis,Lang} from "./lotDecisionWire";
import {formatPaise} from "../../i18n/localNumbers";
import {reuseText} from "./original-estimate-copy";
const id=(s:string)=>"f03-lot-estimate-"+s,btn="min-h-[48px] rounded-xl border px-3";
export type ReviewedConstraintBinding=Readonly<{offer:ConstraintOffer;isCurrent:()=>boolean;read:()=>Constraints}>;
type Draft={date:string;same:boolean;time:boolean;direct:boolean;overhead:boolean};
type State={draft:Draft;open:boolean;binding:ReviewedConstraintBinding|null};
const fresh=(open=false):State=>({open,draft:{date:"",same:false,time:false,direct:false,overhead:false},binding:null});
// Local original-plan reuse only; typing and review send nothing. The packet
// consumer receives precisely the current reviewed binding, or a distinct skip.
export function ReuseOriginalEstimate({source,facts,basis,lang,current,children}:{source?:CurrentEstimate;facts:LotFacts;basis:Basis;lang:Lang;current:()=>boolean;children:(binding:ReviewedConstraintBinding|null,valid:()=>boolean)=>ReactNode}){
 const [v,set]=useState<State>(()=>fresh()),live=useRef<State|null>(v),d=v.draft,t=(k:Parameters<typeof reuseText>[0])=>reuseText(k,lang);
 useLayoutEffect(()=>{const n=fresh();live.current=n;set(n);return()=>{live.current=null;};},[source,facts,basis.profile_id,basis.version,lang]);
 const valid=()=>live.current===v&&current(),canSource=!!source&&source.lease.isCurrent()&&facts.original.source!=="already_paid";
 const move=(n:State)=>{if(!valid())return;live.current=n;set(n);};
 const edit=(p:Partial<Draft>)=>move({...v,draft:{...d,...p},binding:null});
 const sourceStill=()=>!!source&&source.lease.isCurrent()&&current();
 const scopedLease:CurrentLease={identity:d,isCurrent:()=>live.current?.draft===d&&sourceStill()};
 const candidate=canSource&&v.open&&!!d.date?prepareOriginalEstimateTransfer(source!,{leg:"original",basis,unitLabel:source!.result.unit_label,intendedUnits:source!.request.daily_meals,
  workDay:d.date,originalSource:facts.original.source,alternativeOriginalUnits:facts.alternative?.originalUnits??null,lease:scopedLease}):null;
 const offer=candidate?.offer;
 const adopt=()=>{
  if(!valid()||!offer||!candidate||!d.same||!sourceStill())return;
  const confirmLease:CurrentLease={identity:d,isCurrent:()=>live.current?.draft===d&&sourceStill()};
  const accepted:ReviewedEstimateConstraints|null=candidate.review({offer,lease:confirmLease,sameItemUnitQuantityAndWorkDay:d.same,confirmTimeIncludingSetup:d.time,confirmCompleteDistinctDirectCosts:d.direct,confirmOtherOverheadNotDirect:d.overhead});
  if(!accepted)return;
  const isCurrent=()=>accepted.isCurrent(source!.lease,scopedLease,confirmLease);
  const binding:ReviewedConstraintBinding={offer,isCurrent,read:()=>accepted.read(source!.lease,scopedLease,confirmLease)};
  if(isCurrent())move({...v,binding});
 };
 const tick=(k:"same"|"time"|"direct"|"overhead",label:Parameters<typeof reuseText>[0])=><label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid={id(k)} checked={d[k]} onChange={e=>edit({[k]:e.currentTarget.checked})}/>{t(label)}</label>;
 if(!v.open)return <div>{canSource&&<button type="button" className={btn} data-testid={id("open")} onClick={()=>move(fresh(true))}>{t("open")}</button>}{children(null,valid)}</div>;
 const b=v.binding,ok=!!b&&b.isCurrent();
 return <section data-testid={id("panel")} className="space-y-3 rounded-xl border p-3 tabular-nums"><h5>{t("open")}</h5><p>{t("intro")}</p>
 {!canSource?<p role="status">{t("hold")}</p>:<><p data-testid={id("scope")}>{t("unit")}: <bdi>{source!.result.unit_label}</bdi> · {source!.request.daily_meals}</p>
 <label>{t("day")}<input className={btn} type="date" data-testid={id("day")} value={d.date} onChange={e=>edit({date:e.currentTarget.value,same:false,time:false,direct:false,overhead:false})}/></label>
 {!!d.date&&!offer&&<p role="status" data-testid={id("mismatch")}>{t("hold")}</p>}
 {offer&&<>{tick("same","same")}
  {offer.capacity?<p data-testid={id("time-value")}>{t("required")}: {offer.capacity.required_minutes} · {t("available")}: {offer.capacity.available_minutes}</p>:<p>{t("timeUnknown")}</p>}
  {offer.capacity&&tick("time","time")}
  {offer.margin?<p data-testid={id("margin-value")}>{t("gross")}: <bdi>{formatPaise(offer.margin.projected_gross_paise,lang)}</bdi> · {t("cost")}: <bdi>{formatPaise(offer.margin.stated_direct_cost_paise,lang)}</bdi></p>:<p>{t("marginUnknown")}</p>}
  {offer.margin&&<>{tick("direct","direct")}{tick("overhead","overhead")}</>}
  {!ok&&<button type="button" className={btn} data-testid={id("review")} disabled={!d.same} onClick={adopt}>{t("review")}</button>}</>}
 </>}
 <button type="button" className={btn} data-testid={id("skip")} onClick={()=>move(fresh())}>{t("skip")}</button>
 {ok&&<div data-testid={id("reviewed")}>{children(b,()=>valid()&&b.isCurrent())}</div>}
 </section>;
}
