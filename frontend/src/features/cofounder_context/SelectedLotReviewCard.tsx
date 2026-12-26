import {displayMilli} from "./scaledPackMeasure";
import {measureMoneyWords} from "./measure-money-copy";
import {useLayoutEffect,useMemo,useRef,useState} from "react";
import {exactNumber,formatPaise} from "../../i18n/localNumbers";
import {DecisionReadback} from "../reviewed_decision/DecisionReadback";
import {choiceDecisionWords as words} from "./supplier-choice-decision-copy";
import {reviewSelectedLot,type PackDecision} from "./selectedLotDecision";
import {businessDay,type CashOutcome} from "./supplierPackCashMath";
import type {PackLocale} from "./supplierPackEconomics";
import type {LotBuyerEvidence} from "./lotBuyerReply";
import type {SelectedPackOption} from "./supplierPackChoice";
type S={lease:object;extra:string;fee:string;complete:boolean;result:PackDecision|null;asOf:string|null};
const base=(lease:object):S=>({lease,extra:"",fee:"",complete:false,result:null,asOf:null}),id=(k:string)=>"selected-lot-"+k,btn="cf-utility min-h-[48px]",field="min-h-[48px] rounded-xl border px-3";
export function SelectedLotDecision({choice,buyer,cash,locale,current}:{choice:SelectedPackOption;buyer:LotBuyerEvidence|null;cash:CashOutcome;locale:PackLocale;current:()=>boolean}){
 const seed=useMemo(()=>base({}),[choice,buyer,cash,locale]),[s,set]=useState(seed),v=s.lease===seed.lease?s:seed,live=useRef<S|null>(null);
 useLayoutEffect(()=>{live.current=v;return()=>{if(live.current===v)live.current=null;};},[v]);
 const valid=()=>live.current===v&&current()&&live.current===v,move=(next:S)=>{if(valid()){live.current=next;set(next);}};
 const t=(k:keyof typeof words)=>words[k][locale==="en"?0:locale==="te"?1:2],money=(n:number)=>formatPaise(n,locale);
 if(!current())return null;
 const edit=(p:Partial<S>)=>move({...v,complete:false,result:null,asOf:null,...p});
 const review=()=>{const day=businessDay(),extra=exactNumber({locale,text:v.extra},"rupees"),fee=exactNumber({locale,text:v.fee},"rupees");
  move({...v,asOf:day,result:reviewSelectedLot(choice,cash,buyer,{complete:v.complete,extraLotPaise:extra.value,paidUnitFeePaise:fee.value},day)});};
 const mt=(k:keyof typeof measureMoneyWords)=>measureMoneyWords[k][locale==="en"?0:locale==="te"?1:2];
 const ans=v.asOf===businessDay()?v.result:null,a=ans?.amounts;
 return <section className="space-y-2 rounded-xl border p-3" data-testid={id("panel")}><h5>{t("title")}</h5>
 {buyer?.response==="stated_terms"&&<details><summary className={btn}>{t("costs")}</summary>
 <label>{t("extra")}<input type="text" inputMode="decimal" className={field} maxLength={32} data-testid={id("extra")} value={v.extra} onChange={e=>edit({extra:e.currentTarget.value})}/></label>
 <label>{choice.measurement?mt("perMeasure")+" ("+choice.measurement.unit+")":t("fee")}<input type="text" inputMode="decimal" className={field} maxLength={32} data-testid={id("fee")} value={v.fee} onChange={e=>edit({fee:e.currentTarget.value})}/></label>
 <label className="block min-h-[48px]"><input type="checkbox" data-testid={id("complete")} checked={v.complete} onChange={e=>edit({complete:e.currentTarget.checked})}/> {t("confirm")}</label></details>}
 {!ans&&<button type="button" className={btn} data-testid={id("review")} onClick={review}>{t("review")}</button>}
 {ans&&<><p>{t("limit")}</p>{a&&<div data-testid={id("numbers")} data-basis={a.basis}><p>{t(a.basis==="supplier_only"?"narrow":"full")}</p>
 <p>{t("units")}: <bdi data-testid={id("used")}>{a.measurement?displayMilli(a.measurement.usedMilli,locale)+" "+a.measurement.unit:a.usedUnits}</bdi></p><p>{t("other")}: <bdi data-testid={id("other")}>{a.measurement?displayMilli(a.measurement.otherMilli,locale)+" "+a.measurement.unit:a.otherUnits}</bdi></p>
 <p>{t("gross")}: <bdi data-testid={id("gross")}>{money(a.possibleGrossPaise)}</bdi></p><p>{t("baseOut")}: <bdi>{money(a.comparisonPaise)}</bdi></p>
 <p>{t("uncovered")}: <bdi data-testid={id("uncovered")}>{money(a.uncoveredPaise)}</bdi></p>{a.measurement&&<p data-testid={id("rounding")}>{mt("grossRule")} {a.measurement.roundedShortfall&&mt("lossRule")}</p>}</div>}
 <DecisionReadback readback={ans} revision={v} locale={locale} current={()=>valid()&&v.asOf===businessDay()} onRevise={()=>edit({})}/></>}
 </section>;
}
