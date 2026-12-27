import {useLayoutEffect,useMemo,useRef,useState} from "react";
import {formatPaise} from "../../i18n/localNumbers";
import {SchemePreparation} from "../f05_support/scheme-preparation";
import {type ServiceUnitEstimate,type ServiceUnitEstimateDraft,serviceUnitCostKinds} from "./serviceUnitEstimate";
import {blankFundingDraft,reviewUnitFundingOptions,prepareUnitFundingInquiry,type UnitFundingDraft,type FundingBasis,
  type FundingComparison,type FundingScenario,type UnitFundingInquiry} from "./unitFundingOptions";
import {unitFundingCopy as copy} from "./unit-funding-copy";
import {cashDayCopy} from "./cash-day-copy";
const tag=(s:string)=>"unit-funding-"+s;
const box="min-h-[48px] w-full rounded-xl border px-3",btn="cf-utility min-h-[48px]";
const timings=["unknown","before_work","withheld","after_work"] as const;
type Frame={lease:object;open:boolean;draft:UnitFundingDraft;comparison:FundingComparison|null;inquiry:UnitFundingInquiry|null;paused:boolean};
export function UnitFundingOptions({base,reviewed,current}:{base:ServiceUnitEstimateDraft;reviewed:ServiceUnitEstimate;current:()=>boolean}) {
  const lease=useMemo(()=>({}),[base,reviewed]);
  const empty=useMemo<Frame>(()=>({lease,open:false,draft:blankFundingDraft(),comparison:null,inquiry:null,paused:false}),[lease]);
  const [state,set]=useState<Frame>(empty),v=state.lease===lease?state:empty,live=useRef<Frame|null>(null);
  useLayoutEffect(()=>{live.current=v;return()=>{if(live.current===v)live.current=null;};},[v]);
  const valid=()=>live.current===v&&current()&&live.current===v;
  const move=(next:Frame)=>{if(valid()){live.current=next;set(next);}};
  const baseline=reviewUnitFundingOptions(base,reviewed,blankFundingDraft())?.original;
  const locale=base.locale,ix=locale==="en"?0:locale==="te"?1:2,t=(k:keyof typeof copy)=>copy[k][ix];
  const money=(v:number|null)=>v===null?t("unknown"):(v<0?"-":"")+formatPaise(Math.abs(v),locale);
  if(!baseline)return null;
  if(!v.open)return <button type="button" className={btn} data-testid={tag("open")} onClick={()=>move({...empty,open:true})}>{t("open")}</button>;
  const edit=(draft:UnitFundingDraft)=>move({...v,draft,comparison:null,inquiry:null,paused:false});
  const terms=v.draft.terms,wait=v.draft.wait;
  const termPatch=(patch:Partial<UnitFundingDraft["terms"]>)=>edit({...v.draft,terms:{...terms,...patch}});
  const waitPatch=(patch:Partial<UnitFundingDraft["wait"]>)=>edit({...v.draft,wait:{...wait,...patch}});
  const inquiry=(basis:FundingBasis)=>{
    if(!v.comparison||!valid())return;
    const chosen=prepareUnitFundingInquiry(base,reviewed,v.draft,basis,true);
    if(chosen)move({...v,inquiry:chosen});
  };
  const offerInquiry=(basis:FundingBasis,s:FundingScenario|null)=>s&&s.gapPaise>0&&(
    s.canPrepareFinance?<button type="button" className={btn} data-testid={tag("inquiry-"+basis)} onClick={()=>inquiry(basis)}>{t("explore")}</button>
    :<p data-testid={tag("finance-hold-"+basis)}>{t("financeHold")}</p>);
  const row=(which:"revised"|"wait",s:FundingScenario|null,status:"unknown"|"reduced"|"not_reduced"|"conditional")=>
    <section data-testid={tag(which+"-result")} data-status={status} className="space-y-1 border rounded-xl p-2">
      <h5>{t(which==="revised"?"revised":"later")}</h5>
      <p>{t(status==="unknown"?"missing":status)}</p>
      {s&&<><p>{t("day")}: <bdi>{s.day}</bdi></p>
      {which==="wait"&&<p>{cashDayCopy.observed[ix]}: <bdi data-testid={tag("wait-observed-on")}>{s.observedOn}</bdi></p>}
      <p>{which==="wait"?cashDayCopy.future[ix]:t("gap")}: <bdi data-testid={tag(which+"-gap")}>{money(s.gapPaise)}</bdi></p>
      <p>{t("margin")}: <bdi data-testid={tag(which+"-margin")}>{money(s.marginPaise)}</bdi></p>
      {which!=="wait"&&offerInquiry(which,s)}</>}
    </section>;
  return <section data-testid={tag("panel")} className="space-y-3 rounded-xl border p-3">
    <h4>{t("title")}</h4><p>{t("note")}</p>
    <p>{t("base")}: <bdi data-testid={tag("base-gap")}>{money(baseline.gapPaise)}</bdi> ({t("day")}: <bdi data-testid={tag("base-day")}>{baseline.day}</bdi>)</p>
    {v.paused?<><p role="status" data-testid={tag("paused")}>{t("paused")}</p>
      <button type="button" className={btn} data-testid={tag("return")} onClick={()=>move({...v,paused:false,comparison:null,inquiry:null})}>{t("back")}</button></>
    :v.inquiry?<><div data-testid={tag("inquiry")} role="status"><p>{t("inquiry")}</p>
      <p>{t("gap")}: <bdi data-testid={tag("inquiry-gap")}>{money(v.inquiry.gapPaise)}</bdi> ({t("day")}: <bdi data-testid={tag("inquiry-day")}>{v.inquiry.day}</bdi>)</p>
      <p>{t("boundary")}</p></div>
      <SchemePreparation key={v.inquiry.basis} language={locale} hideAmounts={false} financeVisit={v.inquiry} financeCurrent={valid}/>
      <button type="button" className={btn} data-testid={tag("return")} onClick={()=>move({...v,inquiry:null,comparison:null})}>{t("back")}</button></>
    :<>
      <details open><summary className={btn}>{t("terms")}</summary>
        <label className="block">{t("kind")}<select data-testid={tag("terms-kind")} className={box} value={terms.kind}
          onChange={e=>{const k=serviceUnitCostKinds.find(x=>x===e.currentTarget.value)||"";termPatch({kind:k,amount:"",timing:"unknown",confirmedNewTerms:false,confirmedDistinct:false});}}>
          <option value="">{t("choose")}</option>{serviceUnitCostKinds.map(k=><option value={k} key={k}>{t(k)}</option>)}</select></label>
        <label className="block">{t("amount")}<input data-testid={tag("terms-amount")} className={box} inputMode="decimal" autoComplete="off" maxLength={18}
          value={terms.amount} onChange={e=>termPatch({amount:e.currentTarget.value,confirmedNewTerms:false,confirmedDistinct:false})}/></label>
        <label className="block">{t("timing")}<select data-testid={tag("terms-timing")} className={box} value={terms.timing}
          onChange={e=>{const timing=timings.find(x=>x===e.currentTarget.value);if(timing)termPatch({timing,confirmedNewTerms:false,confirmedDistinct:false});}}>
          {timings.map(k=><option value={k} key={k}>{t(k)}</option>)}</select></label>
        <label className="block min-h-[48px]"><input data-testid={tag("terms-confirmed")} type="checkbox" checked={terms.confirmedNewTerms} onChange={e=>termPatch({confirmedNewTerms:e.currentTarget.checked})}/> {t("newterms")}</label>
        <label className="block min-h-[48px]"><input data-testid={tag("terms-distinct")} type="checkbox" checked={terms.confirmedDistinct} onChange={e=>termPatch({confirmedDistinct:e.currentTarget.checked})}/> {t("distinct")}</label>
      </details>
      <details><summary className={btn}>{t("wait")}</summary>
        <label className="block">{t("waitDay")}<input data-testid={tag("wait-day")} className={box} type="date" value={wait.day}
          onChange={e=>waitPatch({day:e.currentTarget.value,confirmedHeld:false,confirmedReschedule:false})}/></label>
        <label className="block">{t("cashDay")}<input data-testid={tag("wait-cashOn")} className={box} type="date" value={wait.cashOn}
          onChange={e=>waitPatch({cashOn:e.currentTarget.value,confirmedHeld:false})}/></label>
        <label className="block">{t("heldAmount")}<input data-testid={tag("wait-heldCash")} className={box} inputMode="decimal" autoComplete="off" maxLength={18}
          value={wait.heldCash} onChange={e=>waitPatch({heldCash:e.currentTarget.value,confirmedHeld:false})}/></label>
        <label className="block min-h-[48px]"><input data-testid={tag("wait-reschedule")} type="checkbox" checked={wait.confirmedReschedule} onChange={e=>waitPatch({confirmedReschedule:e.currentTarget.checked})}/> {t("reschedule")}</label>
        <label className="block min-h-[48px]"><input data-testid={tag("wait-held")} type="checkbox" checked={wait.confirmedHeld} onChange={e=>waitPatch({confirmedHeld:e.currentTarget.checked})}/> {t("held")}</label>
      </details>
      <button type="button" className={btn} data-testid={tag("review")} onClick={()=>{if(valid())move({...v,comparison:reviewUnitFundingOptions(base,reviewed,v.draft),inquiry:null});}}>{t("review")}</button>
      {v.comparison&&<div data-testid={tag("comparison")} className="space-y-2" role="status">
        {row("revised",v.comparison.revised.scenario,v.comparison.revised.status)}
        {row("wait",v.comparison.wait.scenario,v.comparison.wait.status)}
        {offerInquiry("original",v.comparison.original)}
      </div>}
    </>}
    <button type="button" className={btn} data-testid={tag("pause")} onClick={()=>move({...v,paused:true,inquiry:null,comparison:null})}>{t("pause")}</button>
    <button type="button" className={btn} data-testid={tag("close")} onClick={()=>move(empty)}>{t("close")}</button>
  </section>;
}
