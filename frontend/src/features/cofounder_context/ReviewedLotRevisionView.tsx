import {useLayoutEffect,useRef,useState,type ReactNode} from "react";
import type {SelectedPackOption} from "./supplierPackChoice";
import type {LotBuyerEvidence} from "./lotBuyerReply";
import {indiaReviewDay} from "./lotBuyerReply";
import {blankPacks,packCharges,type PackDraft,type PackLocale} from "./supplierPackEconomics";
import {packCopy} from "./supplier-pack-copy";
import {SupplierPackFields} from "./SupplierPackFields";
import {displayMilli} from "./scaledPackMeasure";
import {formatPaise} from "../../i18n/localNumbers";
import {reviewLotRevision,type ReviewedLotRevision,type RevisionDraft,type RevisionMode,type RevisionResult} from "./lotRevision";
import {revisionWords as w} from "./lot-revision-copy";
type S={open:boolean;d:RevisionDraft;result:RevisionResult|null};
const initial=():S=>({open:false,d:{mode:"",supplierReportedOn:"",target:"",buyOn:"",newTerms:null,fresh:false},result:null});
const id=(k:string)=>"lot-revision-"+k,btn="cf-utility min-h-[48px]",field="min-h-[48px] w-full rounded-xl border px-3";
type Props={choice:SelectedPackOption;terms:PackDraft;buyer:LotBuyerEvidence|null;current:()=>boolean;buyerCurrent:()=>boolean;locale:PackLocale;children?:(r:ReviewedLotRevision|null,live:()=>boolean)=>ReactNode};
export function ReviewedLotRevisionView({choice,terms,buyer,current,buyerCurrent,locale,children}:Props){
 const [s,set]=useState<S>(initial),live=useRef<S|null>(null);
 useLayoutEffect(()=>{const n=initial();live.current=n;set(n);return()=>{live.current=null}},[choice,terms,buyer,locale]);
 const active=!!buyer&&buyer.choice===choice;
 const valid=()=>live.current===s&&active&&current()&&buyerCurrent()&&live.current===s;
 const move=(n:S)=>{if(valid()){live.current=n;set(n)}};
 const d=s.d,v=s.result,ix=locale==="en"?0:locale==="te"?1:2,t=(k:keyof typeof w)=>w[k][ix],pt=(k:keyof typeof packCopy)=>packCopy[k][ix];
 const patch=(p:Partial<RevisionDraft>)=>move({...s,d:{...d,...p,fresh:p.fresh??false},result:null});
 const inWindow=(r:ReviewedLotRevision)=>{const now=indiaReviewDay(new Date());return r.supplierReportedOn<=now&&r.revised.buyOn>=now};
 const rev=active&&v?.status==="reviewed"&&v.revision.original===choice&&inWindow(v.revision)?v.revision:null;
 const summary=(q:SelectedPackOption,name:"previous"|"revised")=><div data-testid={id(name)}><b>{t(name)}:</b> <bdi>{q.item}</bdi> · <bdi>{q.measurement?displayMilli(q.measurement.wantedMilli,locale):q.wantedUnits} {q.unit}</bdi> · <time>{q.buyOn}</time>
 <p>{pt("packs")}: {q.packs}. {t("remaining")}: {q.measurement?displayMilli(q.measurement.surplusMilli,locale):q.surplusUnits} {q.unit}.</p>
 <p>{pt("outlay")}: <bdi>{formatPaise(q.outlayPaise,locale)}</bdi></p></div>;
 const modes=["no_reply","declined","same_conditions_reconfirmed","new_terms_reported"] as const;
 const freshMode=d.mode==="same_conditions_reconfirmed"||d.mode==="new_terms_reported";
 const newTerms=(mode:RevisionMode)=>mode==="new_terms_reported"?{...blankPacks(choice.item),...(choice.measurement?{measurementUnit:choice.measurement.unit}:{}),saleUnit:choice.unit,wanted:d.target,buyOn:d.buyOn}:null;
 return <>{active&&(!s.open?<button className={btn} type="button" data-testid={id("open")} onClick={()=>move({...initial(),open:true})}>{t("open")}</button>:
 <section className="space-y-2 rounded-xl border p-3" data-testid={id("panel")}><h6>{t("open")}</h6><p>{t("note")}</p>{summary(choice,"previous")}
 <label className="block">{t("target")} ({choice.unit})<input data-testid={id("target")} className={field} value={d.target} maxLength={32} autoComplete="off" inputMode={choice.measurement?"decimal":"numeric"} onChange={e=>{const target=e.currentTarget.value;
 patch({target,mode:"",newTerms:null,supplierReportedOn:""})}}/></label>
 <label className="block">{t("buyOn")}<input data-testid={id("buyOn")} className={field} type="date" value={d.buyOn} onChange={e=>patch({buyOn:e.currentTarget.value,mode:"",newTerms:null,supplierReportedOn:""})}/></label>
 <label className="block">{t("mode")}<select className={field} data-testid={id("mode")} value={d.mode}
 onChange={e=>{const k=e.currentTarget.value as RevisionMode;if(k===""||modes.some(x=>x===k))patch({mode:k,newTerms:newTerms(k),supplierReportedOn:""})}}><option value="">…</option>{modes.map(k=><option key={k} value={k}>{t(k)}</option>)}</select></label>
 {freshMode&&<><label className="block">{t("reported")}<input type="date" className={field} data-testid={id("reported")} value={d.supplierReportedOn} onChange={e=>patch({supplierReportedOn:e.currentTarget.value})}/></label>
 {d.mode==="same_conditions_reconfirmed"&&<div data-testid={id("prior-terms")}><p>{t("packInfo")}: {terms.perPack} {choice.unit} / {terms.minimum==="minimum_packs"?terms.minPacks:pt("no_minimum")} / ₹{terms.packPrice}</p>
 {packCharges.map(k=><p key={k}>{pt(k)}: {terms.charges[k].basis==="extra"?"₹"+terms.charges[k].amount:pt(terms.charges[k].basis||"unknown")}</p>)}
 <p>{t("validity")}: <time>{terms.validFrom}</time> – <time>{terms.validUntil}</time></p><p>{t("timing")}: {pt(terms.payTiming||"unknown")}</p></div>}
 {d.newTerms&&<SupplierPackFields d={d.newTerms} prefix={id("terms-")} item={choice.item} locale={locale} allowWhatIf={false} demandFixed
  onEdit={newTerms=>patch({newTerms})}/>}
 <label className="flex min-h-[48px] items-center gap-2"><input data-testid={id("fresh")} type="checkbox" checked={d.fresh} onChange={e=>patch({fresh:e.currentTarget.checked})}/>{t("fresh")}</label></>}
 {d.mode&&<button className={btn} type="button" data-testid={id("review")} onClick={()=>move({...s,result:reviewLotRevision(choice,terms,d,locale,indiaReviewDay(new Date()))})}>{t("review")}</button>}
 {v?.status==="hold"&&<p role="status" data-testid={id("hold")} data-issue={v.issue}>{v.issue==="no_reply"||v.issue==="declined"?t("holdReply"):v.issue==="fresh"?t("needFresh"):t(v.issue)} {v.field&&pt(v.field as keyof typeof packCopy)}</p>}
 {v?.status==="reviewed"&&!rev&&<p role="status" data-testid={id("date-held")}>{t("date")}</p>}
 {rev&&<div data-testid={id("result")}>{summary(rev.revised,"revised")}{rev.revised.outlayPaise===choice.outlayPaise&&<p>{t("sameTotal")}</p>}<p>{t("cash")}</p></div>}
 <button className={btn} type="button" data-testid={id("close")} onClick={()=>move(initial())}>{t("clear")}</button></section>)}
 {children?.(rev,()=>!!rev&&inWindow(rev)&&valid())}</>;
}