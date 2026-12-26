import {useLayoutEffect,useRef,useState,type ReactNode} from "react";
import type {PackLocale} from "./supplierPackEconomics";
import type {SelectedPackOption} from "./supplierPackChoice";
import {indiaReviewDay} from "./lotBuyerReply";
import {displayMilli} from "./scaledPackMeasure";
import {stockWords as w} from "./lot-stock-words";
import {blankLotCount,reviewLotPhysicalCount,type LotCountDraft,type LotCountIssue,type LotCountResult,type ReviewedUsableLotCount} from "./lotPhysicalCount";
type S={open:boolean;d:LotCountDraft;result:LotCountResult|null};
const initial=():S=>({open:false,d:blankLotCount(),result:null});
const id=(k:string)=>"lot-physical-"+k,btn="cf-utility min-h-[48px]",field="min-h-[48px] w-full rounded-xl border px-3";
type Props={target:SelectedPackOption;current:()=>boolean;locale:PackLocale;children?:(c:ReviewedUsableLotCount|null,live:()=>boolean)=>ReactNode};
const issueWords:Record<LotCountIssue,keyof typeof w>={target:"target",site:"site",same:"mismatch",form:"formHold",date:"date",missing:"missing",invalid:"invalid",overlap:"overlapHold",overcount:"overcount",piles:"pilesHold"};
export function LotUsableCount({target,current,locale,children}:Props){
 const [s,set]=useState<S>(initial),alive=useRef<S|null>(null),day=()=>indiaReviewDay(new Date());
 useLayoutEffect(()=>{let n=initial();alive.current=n;set(n);return()=>{alive.current=null}},[target,locale]);
 const live=()=>alive.current===s&&current()&&alive.current===s,move=(n:S)=>{if(live()){alive.current=n;set(n)}};
 const patch=(p:Partial<LotCountDraft>)=>move({...s,d:{...s.d,...p},result:null});
 const d=s.d,ix=locale==="en"?0:locale==="te"?1:2,t=(k:keyof typeof w)=>w[k][ix];
 const result=s.result?.status==="reviewed"&&s.result.count.target===target&&s.result.count.countedOn===day()?s.result.count:null;
 const fmt=(n:number)=>target.measurement?displayMilli(n,locale):String(n).replace(/[0-9]/g,v=>String.fromCodePoint((locale==="te"?0xc66:locale==="hi"?0x966:48)+Number(v)));
 return <>{!s.open?<button data-testid={id("open")} type="button" className={btn} onClick={()=>move({...initial(),open:true})}>{t("open")}</button>:
 <section data-testid={id("panel")} className="space-y-2 rounded-xl border p-3"><h6>{t("open")}</h6><p>{t("note")}</p>
 <p data-testid={id("target")}><bdi>{target.item} · {fmt(target.measurement?.wantedMilli??target.wantedUnits)} {target.unit}</bdi> · <time>{target.buyOn}</time></p>
 <label className="block">{t("location")}<input className={field} data-testid={id("site")} autoComplete="off" maxLength={48} value={d.site} onChange={e=>patch({site:e.currentTarget.value,sameSite:false})}/></label>
 <label className="block">{t("countedOn")}<input type="date" className={field} data-testid={id("countedOn")} value={d.countedOn} onChange={e=>patch({countedOn:e.currentTarget.value,sameSite:false})}/></label>
 {(["sameSite","sameItemAndUnit"] as const).map(k=><label key={k} className="flex min-h-[48px] items-center gap-2"><input data-testid={id(k)} type="checkbox" checked={d[k]} onChange={e=>patch({[k]:e.currentTarget.checked})}/>{t(k)}</label>)}
 <label className="block">{t("form")}<select className={field} data-testid={id("form")} value={d.form} onChange={e=>patch({form:e.currentTarget.value as LotCountDraft["form"]})}><option value="">…</option><option value="same">{t("sameForm")}</option><option value="different">{t("differentForm")}</option><option value="unknown">{t("unknown")}</option></select></label>
 {(["onHand","reserved","unusable"] as const).map(k=><label className="block" key={k}>{t(k)} ({target.unit})<input className={field} data-testid={id(k)} value={d[k]} autoComplete="off" inputMode={target.measurement?"decimal":"numeric"} maxLength={32} onChange={e=>patch({[k]:e.currentTarget.value,piles:""})}/></label>)}
 <label className="block">{t("piles")}<select className={field} data-testid={id("piles")} value={d.piles} onChange={e=>patch({piles:e.currentTarget.value as LotCountDraft["piles"]})}><option value="">…</option><option value="separate">{t("separate")}</option><option value="overlap">{t("overlap")}</option></select></label>
 <button type="button" className={btn} data-testid={id("review")} onClick={()=>move({...s,result:reviewLotPhysicalCount(target,d,locale,day())})}>{t("review")}</button>
 {s.result?.status==="hold"&&<p data-testid={id("hold")} data-issue={s.result.issue} role="status">{t(issueWords[s.result.issue])}</p>}
 {s.result?.status==="reviewed"&&!result&&<p data-testid={id("expired")} role="status">{t("date")}</p>}
 {result&&<div data-testid={id("result")}><p><bdi>{result.location}</bdi> · <time>{result.countedOn}</time></p><p>{t("usable")}: <bdi data-testid={id("usable")}>{fmt(result.usableAtoms)} {target.unit}</bdi></p><p>{t("short")}: <bdi data-testid={id("short")}>{fmt(result.remainingAtoms)} {target.unit}</bdi></p>
 {result.comparisonDay==="before_trial_recheck"&&<p data-testid={id("future")}>{t("future")}</p>}<p>{t("asOf")}</p></div>}
 <button data-testid={id("clear")} type="button" className={btn} onClick={()=>move(initial())}>{t("close")}</button></section>}
 {children?.(result,()=>!!result&&live()&&result.countedOn===day())}</>;
}