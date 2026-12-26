import {useLayoutEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {formatPaise} from "../../i18n/localNumbers";
import {blankFunds,businessDay,comparePackCash,type SelectedTerms,type Funds,type CashOutcome} from "./supplierPackCashMath";
import type {PackLocale} from "./supplierPackEconomics";
import {cashWords} from "./supplier-pack-cash-copy";
type Follow="terms"|"smaller"|"wait"|"pause";
type S={lease:object;opened:boolean;funds:Funds;result:CashOutcome|null;follow:Follow|null;asOf:string|null};
const id=(s:string)=>"supplier-pack-cash-"+s,btn="cf-utility min-h-[48px]",field="min-h-[48px] w-full rounded-xl border px-3";
export function SupplierPackCash({choice,locale,current,children}:{choice:SelectedTerms;locale:PackLocale;current:()=>boolean;children?:(result:CashOutcome,current:()=>boolean)=>ReactNode}){
 const seed=useMemo<S>(()=>({lease:{},opened:false,funds:blankFunds(),result:null,follow:null,asOf:null}),[choice,locale]);
 const [state,set]=useState(seed),v=state.lease===seed.lease?state:seed,live=useRef<S|null>(null);
 useLayoutEffect(()=>{live.current=v;return()=>{if(live.current===v)live.current=null;};},[v]);
 const valid=()=>live.current===v&&current()&&live.current===v;
 const move=(n:S)=>{if(valid()){live.current=n;set(n);}};
 const t=(k:keyof typeof cashWords)=>cashWords[k][locale==="en"?0:locale==="te"?1:2],money=(n:number)=>formatPaise(n,locale),d=v.funds;
 const change=(p:Partial<Funds>)=>move({...v,funds:{...d,reserved:false,...p},result:null,follow:null,asOf:null});
 if(!current())return null;
 if(!v.opened)return <button type="button" className={btn} data-testid={id("open")} onClick={()=>move({...seed,opened:true})}>{t("open")}</button>;
 const now=businessDay(),expected=comparePackCash(choice,blankFunds(),locale,now),r=v.asOf===now?v.result:null;
 const userChoice=(k:Follow)=><button type="button" data-testid={id(k)} className={btn} onClick={()=>{if(v.asOf!==businessDay())return;move({...v,follow:k});}}>{t(k)}</button>;
 const numeric=expected.duePaise!==null;
 return <section className="space-y-2 rounded-xl border p-3" data-testid={id("panel")}><h5>{t("open")}</h5>
 <p>{t(choice.option)}: <bdi>{choice.item}</bdi> · {choice.wantedUnits} <bdi>{choice.unit}</bdi> · <time>{choice.buyOn}</time></p>
 {expected.reason!=="outside_quote"&&<p>{t("quoteTotal")}: <bdi>{money(choice.outlayPaise)}</bdi></p>}
 {numeric&&<><p>{t("due")}: <bdi>{money(expected.duePaise!)}</bdi></p>
 <label>{t("heldOn")}<input type="date" className={field} value={d.heldOn} data-testid={id("held-on")} onChange={e=>change({heldOn:e.currentTarget.value})}/></label>
 <label>{t("cash")}<input className={field} type="text" inputMode="decimal" autoComplete="off" maxLength={32} value={d.amount} data-testid={id("amount")} onChange={e=>change({amount:e.currentTarget.value})}/></label>
 <label className="block min-h-[48px]"><input type="checkbox" checked={d.reserved} data-testid={id("reserve")} onChange={e=>change({reserved:e.currentTarget.checked})}/> {t("reserve")}</label></>}
 <button className={btn} type="button" data-testid={id("review")} onClick={()=>{const day=businessDay();move({...v,asOf:day,result:comparePackCash(choice,d,locale,day),follow:null});}}>{t("review")}</button>
 {r&&<div role="status" data-testid={id("result")} data-reason={r.reason}><p>{t(r.reason)} {r.reason==="short"&&r.gapPaise!==null&&<bdi data-testid={id("gap")}>{money(r.gapPaise)}</bdi>}</p>
 {r.reason==="unknown_due"&&userChoice("terms")}{r.reason==="short"&&userChoice("smaller")}{r.reason!=="covered"&&userChoice("wait")}{userChoice("pause")}
 {v.follow&&<p data-testid={id("next")}>{t(v.follow==="terms"?"askTerms":v.follow==="smaller"?"askSmaller":v.follow==="wait"?"waitNote":"pauseNote")}</p>}</div>}
 {r&&v.follow!=="pause"&&children?.(r,()=>valid()&&v.asOf===businessDay()&&v.result===r)}
 <p>{t("limit")}</p><button className={btn} type="button" data-testid={id("close")} onClick={()=>move(seed)}>{t("close")}</button></section>;
}
