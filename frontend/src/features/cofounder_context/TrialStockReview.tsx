import {useMemo,useLayoutEffect,useRef,useState,type ReactNode} from "react";
import {formatPaise} from "../../i18n/localNumbers";
import type {SelectedPackOption} from "./supplierPackChoice";
import type {PackDraft,PackLocale} from "./supplierPackEconomics";
import {packCopy} from "./supplier-pack-copy";
import {LotUsableCount} from "./LotUsableCount";
import type {ReviewedUsableLotCount} from "./lotPhysicalCount";
import {stockSupplierWords as w} from "./stock-supplier-copy";
import {businessDay} from "./supplierPackCashMath";
import {displayMilli} from "./scaledPackMeasure";
import {SupplierPackFields} from "./SupplierPackFields";
import {emptyResidualQuote,residualNeed,reviewResidualQuote} from "./residualSupplierNeed";
import {SupplierPackCash} from "./SupplierPackCash";
const id=(k:string)=>"lot-stock-need-"+k,btn="cf-utility min-h-[48px]";
type Props={target:SelectedPackOption;locale:PackLocale;current:()=>boolean;children?:ReactNode};
type V={lease:object;open:boolean};
export function TrialStockReview({target,current,locale,children}:Props){
 const seed=useMemo<V>(()=>({lease:{},open:false}),[target,locale]);const [saved,set]=useState(seed),v=saved.lease===seed.lease?saved:seed,live=useRef<V|null>(null);
 useLayoutEffect(()=>{live.current=v;return()=>{if(live.current===v)live.current=null}},[v]);
 const valid=()=>live.current===v&&current()&&live.current===v,change=(open:boolean)=>{if(valid()){const n={lease:v.lease,open};live.current=n;set(n);}};
 const ix=locale==="te"?1:locale==="hi"?2:0;
 return <>{!v.open?<><button type="button" className={btn} data-testid={id("open")} onClick={()=>change(true)}>{w.scope[ix]}</button>{children}</>:
 <section className="space-y-2 rounded-xl border p-3" data-testid={id("panel")}><h6>{w.scope[ix]}</h6><LotUsableCount target={target} current={valid} locale={locale}>{(count,countCurrent)=>count?
 <ResidualNeed target={target} current={()=>valid()&&countCurrent()} locale={locale} count={count}/>:<p data-testid={id("unknown")}>{w.unknown[ix]}</p>}</LotUsableCount>
 <p>{w.limit[ix]}</p><button type="button" className={btn} data-testid={id("close")} onClick={()=>change(false)}>{w.close[ix]}</button></section>}</>;
}
type Need=NonNullable<ReturnType<typeof residualNeed>>;
type QuoteState={lease:object;open:boolean;d:PackDraft;affirmed:boolean;reviewed:boolean;result:SelectedPackOption|null};
function ResidualNeed({target,count,locale,current}:Omit<Props,"children">&{count:ReviewedUsableLotCount}){
 const need=residualNeed(target,count,businessDay());return need?<ResidualQuote need={need} locale={locale} current={current}/>:null;
}
function ResidualQuote({need,locale,current}:{need:Need;locale:PackLocale;current:()=>boolean}){
 const seed=useMemo<QuoteState>(()=>({lease:{},open:false,d:emptyResidualQuote(need),affirmed:false,reviewed:false,result:null}),[need.count,locale]);
 const [saved,set]=useState(seed),s=saved.lease===seed.lease?saved:seed,life=useRef<QuoteState|null>(null);
 useLayoutEffect(()=>{life.current=s;return()=>{if(life.current===s)life.current=null}},[s]);
 const valid=()=>life.current===s&&current()&&need.count.countedOn===businessDay()&&life.current===s,move=(n:QuoteState)=>{if(valid()){life.current=n;set(n);}};
 const ix=locale==="te"?1:locale==="hi"?2:0,fmt=(v:number)=>need.scale===1000?displayMilli(v,locale):String(v);
 const r=s.result,pt=(k:keyof typeof packCopy)=>packCopy[k][ix];return <div className="space-y-2" data-testid={id("result")} data-kind={need.kind}>
 <p>{w[need.kind][ix]} {need.atoms>0&&<bdi data-testid={id("remaining")}>{fmt(need.atoms)} {need.target.unit}</bdi>}</p>
 {need.atoms>0&&(!s.open?<button type="button" className={btn} data-testid={id("new")} onClick={()=>move({...seed,open:true})}>{w.fresh[ix]}</button>:
 <><SupplierPackFields item={need.target.item} d={s.d} prefix={id("terms-")} locale={locale} allowWhatIf={false} demandFixed onEdit={d=>move({...s,d,affirmed:false,reviewed:false,result:null})}/>
 <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid={id("affirm")} checked={s.affirmed} onChange={e=>move({...s,affirmed:e.currentTarget.checked,reviewed:false,result:null})}/>{w.affirm[ix]}</label>
 <button type="button" className={btn} data-testid={id("review")} onClick={()=>move({...s,reviewed:true,result:reviewResidualQuote(need,s.d,locale,businessDay(),s.affirmed)})}>{w.check[ix]}</button>
 {s.reviewed&&!r&&<p role="status" data-testid={id("missing")}>{w.missing[ix]}</p>}
 {r&&<section data-testid={id("quote")}><p>{pt("packs")}: <bdi>{r.packs}</bdi></p><p>{pt("totalUnits")}: <bdi>{fmt(r.measurement?.quotedMilli??r.quotedUnits)} {r.unit}</bdi></p>
 <p>{pt("surplus")}: <bdi>{fmt(r.measurement?.surplusMilli??r.surplusUnits)} {r.unit}</bdi></p><p>{pt("outlay")}: <bdi data-testid={id("outlay")}>{formatPaise(r.outlayPaise,locale)}</bdi></p>
 <p>{pt("dueOnDay")} <time>{r.buyOn}</time>: <bdi>{r.dueOnBuyDayPaise===null?pt("timingMissing"):formatPaise(r.dueOnBuyDayPaise,locale)}</bdi></p><SupplierPackCash choice={r} current={valid} locale={locale}/></section>}</>)}</div>;
}
