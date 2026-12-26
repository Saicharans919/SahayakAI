import {useLayoutEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {formatPaise} from "../../i18n/localNumbers";
import type {PackLocale} from "./supplierPackEconomics";
import type {SelectedPackOption} from "./supplierPackChoice";
import type {ReviewedLotRevision} from "./lotRevision";
import {compareRevision} from "./lotRevisionDecision";
import {businessDay} from "./supplierPackCashMath";
import {displayMilli} from "./scaledPackMeasure";
import {revisionChoiceWords as words} from "./lot-choice-copy";
type Which="previous"|"revised"|"pause";
type Pick={lease:object;which:Which|null};
const id=(s:string)=>"lot-trial-pick-"+s,btn="cf-utility min-h-[48px]";
export function LotTrialRevisionChoice({original,revision,locale,current,children}:{original:SelectedPackOption;revision:ReviewedLotRevision;locale:PackLocale;current:()=>boolean;children?:(s:SelectedPackOption,live:()=>boolean)=>ReactNode}){
 const day=businessDay(),base=useMemo<Pick>(()=>({lease:{},which:null}),[original,revision,locale,day]),[saved,set]=useState(base),s=saved.lease===base.lease?saved:base,live=useRef<Pick|null>(null);
 useLayoutEffect(()=>{live.current=s;return()=>{if(live.current===s)live.current=null;};},[s]);
 const valid=()=>live.current===s&&day===businessDay()&&current()&&live.current===s,delta=compareRevision(original,revision,day);
 const move=(k:Which|null)=>{if(!valid()||k==="previous"&&!delta?.originalCurrent)return;const next={lease:base.lease,which:k};live.current=next;set(next);};
 const ix=locale==="te"?1:locale==="hi"?2:0,t=(k:keyof typeof words)=>words[k][ix],signed=(n:number,text:string)=>(n>0?"+":n<0?"−":"")+text;
 const cash=(n:number)=>signed(n,formatPaise(Math.abs(n),locale)),qty=(n:number)=>signed(n,delta?.scale===1000?displayMilli(Math.abs(n),locale):String(Math.abs(n)));
 const selected=delta&&(s.which==="revised"?revision.revised:s.which==="previous"&&delta.originalCurrent?original:null);
 return <section className="space-y-2 rounded-xl border p-3" data-testid={id("panel")}><h6>{t("title")}</h6>
 {!delta?<p role="status">{t("recheck")}</p>:<><p>{t("note")}</p>
 <p>{t("outlay")}: <bdi data-testid={id("outlay")}>{cash(delta.outlayChange)}</bdi></p>
 {delta.dueChange!==null?<p>{t("due")} (<time>{original.buyOn}</time>): <bdi data-testid={id("due")}>{cash(delta.dueChange)}</bdi></p>:<p data-testid={id("due-held")} data-reason={delta.dueBasis}>{t(delta.dueBasis==="different_day"?"different_day":"unknown_due")}</p>}
 <p>{t("surplus")}: <bdi data-testid={id("surplus")}>{qty(delta.surplusChange)} {original.unit}</bdi></p>
 {!delta.originalCurrent&&<p>{t("expired")}</p>}
 {(["previous","revised","pause"] as const).map(k=><button type="button" className={btn} key={k} data-testid={id(k)} disabled={s.which===k||k==="previous"&&!delta.originalCurrent} onClick={()=>move(k)}>{t(k)}</button>)}
 {s.which==="pause"&&<p role="status" data-testid={id("paused")}>{t("paused")}</p>}
 {selected&&<div className="space-y-2" key={s.which} data-testid={id("active")} data-target={s.which}><h6>{t(s.which==="revised"?"revised":"previous")}: <bdi>{selected.item} · {selected.wantedUnits} {selected.unit}</bdi> · <time>{selected.buyOn}</time></h6>
 {s.which==="revised"&&<p>{t("fresh")}</p>}{children?.(selected,valid)}</div>}
 {s.which&&<button type="button" className={btn} data-testid={id("again")} onClick={()=>move(null)}>{t("retry")}</button>}</>}</section>;
}
