import {cashReviewDay} from "./cash-review-day";
import {useCashBridge,cashWord} from "./PrivateCashBridge";
import {adoptHeldCash,heldCashFor,type ServiceCashGrant,type HeldCashSource,type ServiceCashScope} from "./reviewedServiceCash";
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {formatPaise} from "../../i18n/localNumbers";
import {projectServiceUnitEstimate,type ServiceUnitEstimateDraft} from "./serviceUnitEstimate";
import type {Loc,Route} from "../../api/earningOpportunityContract";
import {unitEstimateCopy as copy} from "./unit-estimate-copy";
import {UnitFundingOptions} from "./FundingGapComparison";
const costs=["materials","transport","fee","other"] as const;
const times=["unknown","before_work","withheld","after_work"] as const;
const numeric=["setupMinutes","unitMinutes","availableMinutes"] as const;
const tag=(k:string)=>"chosen-unit-"+k;
const fieldClass="min-h-[48px] w-full rounded-xl border px-3",btn="cf-utility min-h-[48px]";
type State={used?:ServiceCashGrant|null;open:boolean;form:ServiceUnitEstimateDraft;result:ReturnType<typeof projectServiceUnitEstimate>|null};
function empty(route:Route,locale:Loc):State{
  const row=()=>({amount:"",timing:"unknown" as const});
  return {open:false,result:null,form:{route,locale,gross:"",costs:{materials:row(),transport:row(),fee:row(),other:row()},completeDistinctCosts:false,
    setupMinutes:"",unitMinutes:"",availableMinutes:"",needOn:"",cashOn:"",heldCash:"",confirmedHeld:false}};
}
type EstimateProps={route:Route;locale:Loc;task:string;hypothetical:boolean;current:()=>boolean};
export function ChosenUnitEstimate(p:EstimateProps){
  // Identical prices or a return to an earlier title never revive another trial's grant.
  return <ScopedUnitEstimate key={JSON.stringify([p.locale,p.route,p.task,p.hypothetical])} {...p}/>;
}
function ScopedUnitEstimate({route,locale,task,hypothetical,current}:EstimateProps){
  const [s,set]=useState<State>(()=>empty(route,locale)); const live=useRef<State|null>(null);
  useLayoutEffect(()=>{live.current=s;return()=>{live.current=null};},[s]);
  const update=(n:State)=>{if(live.current!==s||!current()||live.current!==s)return;live.current=n;set(n);};
  const cashBus=useCashBridge(),offer=cashBus?.source??null;
  const trialVisit=useMemo(()=>({}),[route,locale,task,hypothetical,cashBus?.origin]);const activeVisit=useRef<object|null>(null);
  useLayoutEffect(()=>{activeVisit.current=trialVisit;return()=>{activeVisit.current=null}},[trialVisit]);
  const scope=useMemo<ServiceCashScope|null>(()=>cashBus?{...cashBus.origin,route,day:s.form.needOn,visit:trialVisit,revision:s.form}:null,[cashBus?.origin,route,s.form,trialVisit]);
  const [link,bind]=useState<{scope:ServiceCashScope;source:HeldCashSource;grant:ServiceCashGrant}|null>(null);
  const manual=!!(s.form.cashOn||s.form.heldCash||s.form.confirmedHeld);
  const linked=!!(link&&offer&&scope&&link.source===offer&&cashBus?.isOffered(offer))&&!manual;
  const usable=linked&&link&&scope?heldCashFor(link.grant,scope):null;
  const projected=useMemo<ServiceUnitEstimateDraft>(()=>usable?{...s.form,cashOn:usable.confirmedOn,heldObservedOn:usable.confirmedOn,heldCash:Math.floor(usable.paise/100)+"."+String(usable.paise%100).padStart(2,"0"),confirmedHeld:true}:s.form,[s.form,usable?.paise,usable?.confirmedOn]);
  const possiblyCurrent=()=>live.current===s&&activeVisit.current===trialVisit&&current()&&live.current===s;
  const named=!hypothetical&&!!task.trim();const quoted=projectServiceUnitEstimate(s.form);
  const eligible=named&&s.form.completeDistinctCosts&&quoted.grossPaise!==null&&quoted.upfrontPaise!==null;
  const cw=(k:Parameters<typeof cashWord>[1])=>cashWord(locale,k);
  const earmark=()=>{if(!scope||!offer||!cashBus||!eligible||manual||!possiblyCurrent()||!cashBus.isOffered(offer))return;
     const check=()=>activeVisit.current===trialVisit&&live.current?.form===s.form&&current()&&cashBus.isOffered(offer);
     const grant=adoptHeldCash(offer,scope,true,check);if(!grant||!check())return;
     update({...s,result:null,used:null});bind({scope,source:offer,grant});};
  const hasSource=!!(cashBus&&offer&&cashBus.isOffered(offer));
  const guide=route==="guide_one_step",ix=locale==="en"?0:locale==="te"?1:2,t=(k:keyof typeof copy)=>copy[k][ix];
  const edit=(patch:Partial<ServiceUnitEstimateDraft>)=>{
    const observed=patch.confirmedHeld===true?cashReviewDay():"";
    update({...s,form:{...s.form,...patch,confirmedHeld:!!observed&&s.form.cashOn===observed,heldObservedOn:observed},result:null,used:null});
  };
  // Midnight or a resumed tab must retire a manual result just like a linked grant.
  useEffect(()=>{
    if(!s.form.heldObservedOn||!s.form.confirmedHeld)return;
    const day=s.form.heldObservedOn;
    const expire=()=>{if(day!==cashReviewDay()&&live.current===s){
      const next={...s,form:{...s.form,confirmedHeld:false,heldObservedOn:""},result:null,used:null};
      live.current=next;set(next);
    }};
    const timeout=setTimeout(expire,Math.max(1,Date.parse(day+"T00:00:00+05:30")+86400000-Date.now()+1));
    window.addEventListener("focus",expire);document.addEventListener("visibilitychange",expire);expire();
    return ()=>{clearTimeout(timeout);window.removeEventListener("focus",expire);document.removeEventListener("visibilitychange",expire)};
  },[s]);
  const money=(v:number|null)=>v===null?t("unknown"):(v<0?"−":"")+formatPaise(Math.abs(v),locale);
  const n=(v:number|null)=>v===null?t("unknown"):new Intl.NumberFormat(locale,{useGrouping:false,numberingSystem:locale==="te"?"telu":locale==="hi"?"deva":"latn"}).format(v);
  const title=t(hypothetical?(guide?"hypoGuide":"hypoJob"):(guide?"openGuide":"open"));
  if(!s.open)return <button type="button" className={btn} data-testid={tag("open")} onClick={()=>update({...empty(route,locale),open:true})}>{title}</button>;
  const r=s.used&&(!usable||s.used!==link?.grant)||s.form.confirmedHeld&&s.form.heldObservedOn!==cashReviewDay()?null:s.result;
  const unknown=r&&[r.directCostPaise,r.marginPaise,r.upfrontPaise,r.cashGapPaise,r.maxUnits,r.minutesForOne].some(x=>x===null);
  const timeShort=r?.maxUnits===0,cashShort=r?.cashGapPaise!==null&&r?.cashGapPaise!==undefined&&r.cashGapPaise>0,priceShort=r?.marginPaise!==null&&r?.marginPaise!==undefined&&r.marginPaise<0;
  const f=s.form;
  return <section data-testid={tag("panel")} className="space-y-3 rounded-xl border p-3"><h4>{title}{task?": "+task:""}</h4>
    <p>{t(guide?"introGuide":"intro")}</p>{hypothetical&&<p data-testid={tag("hypothetical")}>{t("hypoNote")}</p>}
    <label className="block">{t("gross")}<input className={fieldClass} type="text" inputMode="decimal" autoComplete="off" maxLength={18}
      data-testid={tag("gross")} value={f.gross} onChange={e=>edit({gross:e.currentTarget.value})}/></label>
    <details open><summary className={btn}>{t("costs")}</summary>{costs.map(k=><div key={k} className="grid gap-1 sm:grid-cols-2">
      <label>{t(k)}<input className={fieldClass} inputMode="decimal" autoComplete="off" maxLength={18} data-testid={tag(k)}
        value={f.costs[k].amount} onChange={e=>edit({costs:{...f.costs,[k]:{...f.costs[k],amount:e.currentTarget.value}},completeDistinctCosts:false})}/></label>
      <label>{t("when")}<select className={fieldClass} data-testid={tag(k+"-timing")} value={f.costs[k].timing}
        onChange={e=>{const timing=times.find(v=>v===e.currentTarget.value);if(timing)edit({costs:{...f.costs,[k]:{...f.costs[k],timing}},completeDistinctCosts:false});}}>
        {times.map(v=><option key={v} value={v}>{t(v)}</option>)}</select></label></div>)}
      <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid={tag("complete")} checked={f.completeDistinctCosts}
        onChange={e=>edit({completeDistinctCosts:e.currentTarget.checked})}/>{t("complete")}</label>
    </details>
    <details><summary className={btn}>{t("time")}</summary>{numeric.map(k=><label key={k} className="block">{t(k==="unitMinutes"&&guide?"unitMinutesGuide":k)}
      <input className={fieldClass} type="text" inputMode="numeric" autoComplete="off" maxLength={10} value={f[k]} data-testid={tag(k)}
        onChange={e=>edit({[k]:e.currentTarget.value})}/></label>)}</details>
    <details><summary className={btn} data-testid={tag("cash-section")}>{t("cash")}</summary>{(["needOn","cashOn"] as const).map(k=><label className="block" key={k}>{t(k)}
      <input className={fieldClass} type="date" data-testid={tag(k)} value={f[k]} onChange={e=>edit({[k]:e.currentTarget.value,confirmedHeld:false})}/></label>)}
      <label className="block">{t("heldCash")}<input className={fieldClass} type="text" inputMode="decimal" autoComplete="off" maxLength={18}
        data-testid={tag("heldCash")} value={f.heldCash} onChange={e=>edit({heldCash:e.currentTarget.value,confirmedHeld:false})}/></label>
      <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid={tag("held")} disabled={!f.cashOn||f.cashOn!==cashReviewDay()} checked={f.confirmedHeld}
        onChange={e=>edit({confirmedHeld:e.currentTarget.checked})}/>{t("held")}</label>
      {hasSource&&offer&&named&&<div className="space-y-2" data-testid={tag("reviewed-cash-offer")}>
       {usable&&link?<><p data-testid={tag("earmarked-cash")}>{cw("earmarked")}: <bdi>{formatPaise(usable.paise,locale)}</bdi> · {usable.confirmedOn}</p>
       <button type="button" className={btn} data-testid={tag("drop-reviewed-cash")} onClick={()=>{if(possiblyCurrent()){update({...s,result:null,used:null});bind(null)}}}>{cw("drop")}</button></>:
       manual?<p>{cw("manual")}</p>:f.needOn!==offer.confirmedOn?<p data-testid={tag("reviewed-cash-date-hold")}>{cw("date")}</p>:
       <button type="button" className={btn} data-testid={tag("use-reviewed-cash")} disabled={!eligible} onClick={earmark}>{cw("use")}: <bdi>{formatPaise(offer.paise,locale)}</bdi> · {offer.confirmedOn}</button>}
      </div>}
    </details>
    <button type="button" className={btn} data-testid={tag("review")} onClick={()=>{if(!possiblyCurrent())return;if(usable&&(!link||!scope||!cashBus?.isOffered(link.source)||!heldCashFor(link.grant,scope)))return;update({...s,result:projectServiceUnitEstimate(projected),used:usable?link?.grant:null});}}>{t("review")}</button>
    {r&&<div role="status" data-testid={tag("result")} data-unit={r.unit}>
      {r.withholding==="needs_amount_or_quote"&&f.completeDistinctCosts&&<p data-testid={tag("pendingFee")}>{t("pendingFee")}</p>}
      {r.withholding==="exceeds_quote"&&<p data-testid={tag("paymentConflict")}>{t("paymentConflict")}</p>}
      {r.invalidFields.some(k=>k!=="withheldExceedsGross")&&<p data-testid={tag("invalid")}>{t("invalid")}</p>}
      <dl>{(["directCostPaise","marginPaise","upfrontPaise","cashGapPaise"] as const).map(k=><div key={k}><dt>{t(k)}</dt>
        <dd data-testid={tag(k)} data-known={r[k]!==null}>{money(r[k])}</dd></div>)}
      {(["minutesForOne","maxUnits"] as const).map(k=><div key={k}><dt>{t(k==="maxUnits"&&guide?"maxUnitsGuide":k)}</dt>
        <dd data-testid={tag(k)} data-known={r[k]!==null}>{n(r[k])}</dd></div>)}</dl>
      {timeShort&&<p data-testid={tag("timeShort")}>{t("timeShort")}</p>}{cashShort&&<><p data-testid={tag("cashShort")}>{t("cashShort")}</p>
        <UnitFundingOptions base={projected} reviewed={r} current={()=>possiblyCurrent()&&(!s.used||!!(link&&scope&&s.used===link.grant&&cashBus?.isOffered(link.source)&&heldCashFor(link.grant,scope)))}/></>}
      {priceShort&&<p data-testid={tag("priceShort")}>{t("priceShort")}</p>}
      {unknown&&<p data-testid={tag("unknownInfo")}>{t("unknownInfo")}</p>}
      {!unknown&&!timeShort&&!priceShort&&!cashShort&&!r.invalidFields.length&&<p data-testid={tag("reviewScope")}>{t("reviewScope")}</p>}
    </div>}
    <p>{t("boundary")}</p><button type="button" data-testid={tag("close")} className={btn} onClick={()=>update(empty(route,locale))}>{t("close")}</button>
  </section>;
}
