import {TrialStockReview} from "./TrialStockReview";
import {LotTrialRevisionChoice} from "./LotTrialRevisionChoice";
import {LotBuyerReply} from "./LotBuyerReplyView";
import type {SelectedPackOption} from "./supplierPackChoice";
import type {LotBuyerEvidence} from "./lotBuyerReply";
import {SelectedLotDecision} from "./SelectedLotReviewCard";
import {displayMilli} from "./scaledPackMeasure";
import {measureCopy} from "./scaled-pack-copy";
import {SupplierPackCash} from "./SupplierPackCash";
import {useLayoutEffect,useRef,useState} from "react";
import {SupplierPackFields} from "./SupplierPackFields";
import {SupplierPackReply} from "./SupplierPackReply";
import {canReviewSupplierReply} from "./supplierPackChoice";
import {blankPacks,compareSupplierPacks,type PackDraft,type PackLocale,type PackResult} from "./supplierPackEconomics";
import {packCopy} from "./supplier-pack-copy";
const id=(s:string)=>"supplier-packs-"+s,btn="cf-utility min-h-[48px]";
type State={open:boolean;d:PackDraft;result:PackResult|null;question:boolean};
const start=(item:string,open=false):State=>({open,d:blankPacks(item),result:null,question:false});
export function SupplierPacks({item,locale,scope,current}:{item:string;locale:PackLocale;scope:object;current:()=>boolean}){
 const [s,set]=useState<State>(()=>start(item));const live=useRef<State|null>(null);
 useLayoutEffect(()=>{const init=start(item);live.current=init;set(init);return()=>{live.current=null;};},[item,locale,scope]);
 const currentDraft=()=>live.current===s&&current()&&live.current===s;
 const move=(n:State)=>{if(!currentDraft())return;live.current=n;set(n);};
 const t=(k:keyof typeof packCopy)=>packCopy[k][locale==="en"?0:locale==="te"?1:2];
 if(!s.open)return <button type="button" className={btn} data-testid={id("open")} onClick={()=>move(start(item,true))}>{t("open")}</button>;
 const d=s.d,r=s.result;
 const currency=(p:number)=>new Intl.NumberFormat(locale==="hi"?"hi-IN":locale==="te"?"te-IN":"en-IN",{style:"currency",currency:"INR",minimumFractionDigits:2}).format(p/100);
 const row=(key:"packs"|"totalUnits"|"surplus"|"subtotal"|"outlay"|"dueOnDay"|"unpaid"|"difference",value:number|null|undefined,rupees=false)=>value==null?null:
  <p>{t(key)}: <bdi data-testid={id(key)}>{rupees?currency(value):r?.measurement&&key==="totalUnits"?displayMilli(r.measurement.quotedMilli,locale):r?.measurement&&key==="surplus"?displayMilli(r.measurement.surplusMilli,locale):value}</bdi></p>;
 const question=locale==="en"?("Can you quote "+d.wanted+" "+d.saleUnit+" of "+d.item+" with a smaller pack or minimum? What would I pay in all on "+d.buyOn+"? I am comparing, not ordering."):
  locale==="te"?(d.item+" "+d.wanted+" "+d.saleUnit+" కోసం చిన్న ప్యాక్ లేదా తక్కువ కనీస పరిమాణం ఇస్తారా? "+d.buyOn+" తేదీకి మొత్తం ఎంత? పోల్చుతున్నాను, ఆర్డర్ చేయడం లేదు."):
  (d.item+" की "+d.wanted+" "+d.saleUnit+" के लिए छोटा पैक या कम न्यूनतम मिल सकता है? "+d.buyOn+" को कुल कितना देना होगा? यह तुलना है, ऑर्डर नहीं।");
 return <section className="space-y-2 rounded-xl border p-3" data-testid={id("panel")}><h5>{t("title")}</h5><p>{t("note")}</p>
  <SupplierPackFields d={d} item={item} locale={locale} prefix="supplier-packs-" onEdit={next=>move({...s,d:next,result:null,question:false})}/>
  <button type="button" className={btn} data-testid={id("review")} onClick={()=>move({...s,result:compareSupplierPacks(d,locale),question:false})}>{t("check")}</button>
  {r&&<div role="status" data-testid={id("result")} data-status={r.status}>
   {row("packs",r.packs)}{row("totalUnits",r.totalUnits)}{row("surplus",r.surplus)}{row("subtotal",r.subtotalPaise,true)}{row("outlay",r.outlayPaise,true)}
   {row("dueOnDay",r.dueOnBuyDayPaise,true)}{r.outlayPaise!==null&&r.dueOnBuyDayPaise===null&&<p data-testid={id("timingUnknown")}>{t("timingMissing")}</p>}
   {r.measurement&&r.targetPaidPaise!==null&&<small>{measureCopy.rounded[locale==="en"?0:locale==="te"?1:2]}</small>}{row("unpaid",r.targetPaidPaise,true)}{row("difference",r.paidMinusOutlayPaise,true)}{r.measurement&&r.paidMinusOutlayPaise===0&&r.exactTargetVsOutlay&&r.exactTargetVsOutlay!=="equal"&&<p data-testid={id("fraction-round-warning")} data-relation={r.exactTargetVsOutlay}>{measureCopy[r.exactTargetVsOutlay==="short"?"roundedUnder":"roundedOver"][locale==="en"?0:locale==="te"?1:2]}</p>}
   {r.field&&<p data-testid={id("need")} data-field={r.field}>{r.status==="unit_mismatch"?t("mismatch"):r.status==="outside_dates"?t("expired"):t(r.status==="invalid"?"invalid":"missing")+" "+t(r.field)}</p>}
   {!!r.surplus&&r.outlayPaise!==null&&<button type="button" className={btn} data-testid={id("smaller")} onClick={()=>move({...s,question:true})}>{t("smaller")}</button>}
   {s.question&&<blockquote data-testid={id("question")}>{t("draft")}: {question}</blockquote>}
  </div>}
  {r&&canReviewSupplierReply(d,locale)&&<SupplierPackReply supportsMeasurement original={d} scope={r} locale={locale} current={currentDraft}>{(choice,stillCurrent,buyer,buyerCurrent,revision,revisionCurrent)=>{
   const finances=(target:SelectedPackOption,check:()=>boolean,e:LotBuyerEvidence|null,checkBuyer:()=>boolean)=><SupplierPackCash choice={target} locale={locale} current={check}>{(cash,cashCurrent)=><SelectedLotDecision choice={target} buyer={e} cash={cash} locale={locale} current={()=>check()&&(!e||checkBuyer())&&cashCurrent()}/>}</SupplierPackCash>;
   if(!revision)return finances(choice,stillCurrent,buyer,buyerCurrent);
   return <LotTrialRevisionChoice original={choice} revision={revision} locale={locale} current={()=>stillCurrent()&&revisionCurrent()}>{(target,targetCurrent)=><TrialStockReview target={target} current={targetCurrent} locale={locale}>{target===choice?finances(target,targetCurrent,buyer,buyerCurrent):
    <LotBuyerReply choice={target} current={targetCurrent} locale={locale} idPrefix="revised-lot-buyer-">{(freshBuyer,freshBuyerCurrent)=>finances(target,targetCurrent,freshBuyer,freshBuyerCurrent)}</LotBuyerReply>}</TrialStockReview>}</LotTrialRevisionChoice>;
  }}</SupplierPackReply>}
  <button type="button" className={btn} data-testid={id("close")} onClick={()=>move(start(item))}>{t("close")}</button>
 </section>;
}
