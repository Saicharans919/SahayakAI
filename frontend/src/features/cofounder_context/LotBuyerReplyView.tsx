import {displayMilli} from "./scaledPackMeasure";
import {measureCopy} from "./scaled-pack-copy";
import {useLayoutEffect,useRef,useState,type ReactNode} from "react";
import {formatPaise} from "../../i18n/localNumbers";
import {checkOfferLabel} from "../f04_operate/customer-offer-model";
import type {PackLocale} from "./supplierPackEconomics";
import type {SelectedPackOption} from "./supplierPackChoice";
import {blankBuyer,indiaReviewDay,reviewLotBuyer,type BuyerDraft,type BuyerReview,type LotBuyerEvidence} from "./lotBuyerReply";
import {lotBuyerCopy} from "./lot-buyer-copy";
type State={open:boolean;draft:BuyerDraft;view:BuyerReview|null};const initial=():State=>({open:false,draft:blankBuyer(),view:null});
const btn="cf-utility min-h-[48px]";
export function LotBuyerReply({choice,current,locale,children,idPrefix="lot-buyer-"}:{idPrefix?:"lot-buyer-"|"revised-lot-buyer-";choice:SelectedPackOption;current:()=>boolean;locale:PackLocale;children?:(e:LotBuyerEvidence|null,live:()=>boolean)=>ReactNode}){
 const id=(k:string)=>idPrefix+k;
 const [s,set]=useState<State>(initial),live=useRef<State|null>(null);
 useLayoutEffect(()=>{const fresh=initial();live.current=fresh;set(fresh);return()=>{live.current=null}},[choice,locale]);
 const valid=()=>live.current===s&&current()&&live.current===s;
 const move=(n:State)=>{if(!valid())return;live.current=n;set(n)};
 const t=(k:keyof typeof lotBuyerCopy)=>lotBuyerCopy[k][locale==="en"?0:locale==="te"?1:2];
 const mt=(k:keyof typeof measureCopy)=>measureCopy[k][locale==="en"?0:locale==="te"?1:2];
 const d=s.draft,v=s.view,e=v?.status==="ready"?v.result:null;
 const modify=(patch:Partial<BuyerDraft>)=>move({...s,view:null,draft:{...d,...patch,affirmed:patch.affirmed??false}});
 const input=(k:"item"|"unit"|"price"|"units"|"observedOn"|"appliesOn")=>{
  const date=k==="observedOn"||k==="appliesOn",label=k==="item"||k==="unit";
  return <label className="block">{t(k)}<input className="min-h-[48px] w-full rounded-xl border px-3" type={date?"date":"text"} autoComplete="off"
    data-testid={id(k)} value={d[k]} maxLength={date?undefined:k==="item"?80:k==="unit"?24:32}
    inputMode={date||label?undefined:k==="price"||k==="units"&&choice.measurement?"decimal":"numeric"} onChange={ev=>{const x=ev.currentTarget.value;
     if(label&&checkOfferLabel(k,x)==="invalid")return;modify({[k]:x})}}/></label>};
 return <>{!s.open?<button type="button" className={btn} data-testid={id("open")} onClick={()=>move({...initial(),open:true})}>{t("open")}</button>:
 <section className="space-y-2 rounded-xl border p-3" data-testid={id("panel")}><h6>{t("title")}</h6><p>{t("note")}</p>
 <label>{t("title")}<select className={btn} value={d.response} data-testid={id("response")} onChange={ev=>{const k=ev.currentTarget.value;
  if(k===""||k==="not_asked"||k==="no_reply"||k==="declined"||k==="stated_terms")move({...s,view:null,draft:{...blankBuyer(),response:k}})}}><option value="">…</option>
 {(["not_asked","no_reply","declined","stated_terms"] as const).map(k=><option value={k} key={k}>{t(k)}</option>)}</select></label>
 {(d.response==="declined"||d.response==="stated_terms")&&<>{input("observedOn")}{input("appliesOn")}{input("item")}{input("unit")}
 {d.response==="stated_terms"&&<>{input("price")}{input("units")}</>}
 <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid={id("affirmed")} checked={d.affirmed} onChange={ev=>modify({affirmed:ev.currentTarget.checked})}/>{t("affirm")}</label></>}
 {d.response&&<button type="button" className={btn} data-testid={id("review")} onClick={()=>move({...s,view:reviewLotBuyer(choice,d,locale,indiaReviewDay(new Date()))})}>{t("review")}</button>}
 {v?.status==="check"&&<p role="status" data-testid={id("issue")} data-reason={v.issue}>{v.issue==="units"&&choice.measurement?mt("buyerMeasureIssue"):t(v.issue==="price"?"priceIssue":v.issue==="units"?"unitsIssue":v.issue==="response"?"title":v.issue)}</p>}
 {e&&<div data-testid={id("readback")} data-response={e.response} aria-live="polite"><p>{t(e.response)}</p>{e.response==="stated_terms"&&<>
 <p>{t("receiptPrice")}: <bdi data-testid={id("reported-price")}>{e.unitPricePaise===null?t("missing"):formatPaise(e.unitPricePaise,locale)}</bdi></p>
 <p>{t("receiptUnits")}: <bdi data-testid={id("reported-units")}>{e.requestedUnits===null?t("missing"):e.requestedMilli!=null?displayMilli(e.requestedMilli,locale):e.requestedUnits} {e.requestedUnits!==null&&e.choice.unit}</bdi></p></>}<p>{t("boundary")}</p></div>}
 {d.response&&<button type="button" className={btn} data-testid={id("replace")} onClick={()=>move({...initial(),open:true})}>{t("replace")}</button>}
 <button type="button" className={btn} data-testid={id("clear")} onClick={()=>move(initial())}>{t("close")}</button></section>}
 {children?.(e,()=>!!e&&e.choice===choice&&valid())}</>;
}