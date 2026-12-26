import {ReviewedLotRevisionView} from "./ReviewedLotRevisionView";
import type {ReviewedLotRevision} from "./lotRevision";
import {measureCopy} from "./scaled-pack-copy";
import {displayMilli} from "./scaledPackMeasure";
import type {LotBuyerEvidence} from "./lotBuyerReply";
import {LotBuyerReply} from "./LotBuyerReplyView";
import {useLayoutEffect,useRef,useState,type ReactNode} from "react";
import {formatPaise} from "../../i18n/localNumbers";
import {blankPacks,type PackDraft,type PackLocale} from "./supplierPackEconomics";
import {SupplierPackFields} from "./SupplierPackFields";
import {compareReviewedReplies,type Comparison,type SelectedPackOption,type SupplierReply} from "./supplierPackChoice";
import {supplierReplyCopy} from "./supplier-reply-copy";
const prefix="supplier-reply-",btn="cf-utility min-h-[48px]";
type S={open:boolean; reply:SupplierReply|""; second:PackDraft; same:boolean; viewed:Comparison|null; choice:SelectedPackOption|null; neither:boolean};
const start=(original:PackDraft,open=false):S=>({open,reply:"",second:{...blankPacks(),wanted:original.wanted,buyOn:original.buyOn},same:false,viewed:null,choice:null,neither:false});
export function SupplierPackReply({original,scope,locale,current,children,supportsMeasurement=false}:{supportsMeasurement?:boolean;original:PackDraft;scope:object;locale:PackLocale;current:()=>boolean;children?:(s:SelectedPackOption,current:()=>boolean,buyer:LotBuyerEvidence|null,buyerCurrent:()=>boolean,revision:ReviewedLotRevision|null,revisionCurrent:()=>boolean)=>ReactNode}){
 const [s,set]=useState<S>(()=>start(original)),live=useRef<S|null>(null);
 useLayoutEffect(()=>{const next=start(original);live.current=next;set(next);return()=>{live.current=null};},[original,scope,locale]);
 const valid=()=>live.current===s&&current()&&live.current===s;
 const move=(next:S)=>{if(!valid())return;live.current=next;set(next)};
 const t=(k:keyof typeof supplierReplyCopy)=>supplierReplyCopy[k][locale==="en"?0:locale==="te"?1:2],id=(k:string)=>prefix+k;
 if(!s.open)return <button type="button" className={btn} data-testid={id("open")} onClick={()=>move(start(original,true))}>{t("open")}</button>;
 const pick=(v:SelectedPackOption)=>{if(s.viewed&&(s.viewed.original===v||s.viewed.second===v))move({...s,choice:v,neither:false})};
 const summary=(v:SelectedPackOption)=><div key={v.option} data-testid={id(v.option)}><h6>{t(v.option)}: <bdi>{v.item}</bdi></h6>
   <p>{t("quotedUnits")}: <bdi>{v.measurement?displayMilli(v.measurement.quotedMilli,locale):v.quotedUnits} {v.unit}</bdi></p><p>{t("surplus")}: <bdi>{v.measurement?displayMilli(v.measurement.surplusMilli,locale):v.surplusUnits} {v.unit}</bdi></p>
   <p>{t("total")}: <bdi>{formatPaise(v.outlayPaise,locale)}</bdi></p><p>{t("due")} (<bdi>{v.buyOn}</bdi>): <bdi>{v.dueOnBuyDayPaise===null?t("unknown"):formatPaise(v.dueOnBuyDayPaise,locale)}</bdi></p>
   <button type="button" className={btn} disabled={s.choice===v} data-testid={id("select-"+v.option)} onClick={()=>pick(v)}>{t("select")}: {t(v.option)}</button></div>;
 const v=s.viewed,delta=v?.secondMinusOriginalPaise;
 return <section className="space-y-3 rounded-xl border p-3" data-testid={id("panel")}><h5>{t("title")}</h5><p>{t("notes")}</p>
  <select aria-label={t("title")} className={btn} data-testid={id("type")} value={s.reply} onChange={e=>{const k=e.currentTarget.value;
   if(k===""||k==="no_reply"||k==="declined"||k==="fresh_quote")move({...start(original,true),reply:k})}}>
   <option value="">…</option>{(["no_reply","declined","fresh_quote"] as const).map(k=><option key={k} value={k}>{t(k)}</option>)}</select>
  {s.reply==="fresh_quote"&&<fieldset className="space-y-2"><legend>{t("second")}</legend>
   <SupplierPackFields item="" d={s.second} prefix={id("second-")} locale={locale} allowWhatIf={false} onEdit={next=>move({...s,second:next,same:false,viewed:null,choice:null,neither:false})}/>
   <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid={id("same")} checked={s.same} onChange={e=>move({...s,same:e.currentTarget.checked,viewed:null,choice:null,neither:false})}/>{t("same")}</label>
  </fieldset>}
  {s.reply&&<button type="button" className={btn} data-testid={id("review")} onClick={()=>{if(s.reply)move({...s,viewed:compareReviewedReplies(original,s.reply,s.reply==="fresh_quote"?s.second:null,s.same,locale),choice:null,neither:false})}}>{t("review")}</button>}
  {v&&<div data-testid={id("result")} data-status={v.status} aria-live="polite">
   {v.status!=="comparable"&&<p>{t(v.status==="no_reply"?"waiting":v.status==="declined"?"refused":v.status)}</p>}
   {v.original&&summary(v.original)}{v.second&&summary(v.second)}
   {delta!=null&&<p data-testid={id("difference")}>{delta===0?t("equal"):<>{t(delta<0?"less":"more")}: <bdi>{formatPaise(Math.abs(delta),locale)}</bdi></>}</p>}
   {v.status==="comparable"&&<button type="button" className={btn} data-testid={id("choose-neither")} disabled={s.neither}
      onClick={()=>move({...s,choice:null,neither:true})}>{t("neither")}</button>}
   {s.neither&&v.status==="comparable"&&<p role="status" data-testid={id("neither-selected")}>{t("neitherKept")}</p>}
   {s.choice&&<div data-testid={id("selected")} data-option={s.choice.option}><p>{t("choice")}: {t(s.choice.option)}</p>
     <button type="button" className={btn} data-testid={id("clear-choice")} onClick={()=>move({...s,choice:null,neither:false})}>{t("change")}</button>
     <LotBuyerReply choice={s.choice} current={valid} locale={locale}>{(buyer,buyerCurrent)=><ReviewedLotRevisionView choice={s.choice!} terms={s.choice!.option==="original"?original:s.second} buyer={buyer} current={valid} buyerCurrent={buyerCurrent} locale={locale}>{(revision,revisionCurrent)=>s.choice!.measurement&&!supportsMeasurement?<p data-testid={id("measured-hold")}>{measureCopy.measuredHold[locale==="en"?0:locale==="te"?1:2]}</p>:children?.(s.choice!,valid,buyer,buyerCurrent,revision,revisionCurrent)}</ReviewedLotRevisionView>}</LotBuyerReply></div>}
  </div>}
  <button type="button" className={btn} data-testid={id("close")} onClick={()=>move(start(original))}>{t("back")}</button></section>;
}