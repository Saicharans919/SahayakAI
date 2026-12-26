import {useLayoutEffect,useRef,useState,type ReactNode} from "react";
import {newLotDecisionDraft,inspectLotDecisionFacts,type LotDecisionDraft,type LotBase,type LotIssue,type LotFacts,type LotSource} from "./lotDecisionFacts";
import {lotFactCopy as c} from "./lot-decision-fact-copy";
import {formatPaise} from "../../i18n/localNumbers";
type Locale="en"|"te"|"hi";
export type CurrentOriginalCash=Readonly<{upfront:number;reserved:number;day:string;isCurrent:()=>boolean}>;
type S={d:LotDecisionDraft;result:LotFacts|LotIssue|null;reused?:CurrentOriginalCash};
const fid=(s:string)=>"f03-lot-facts-"+s, fieldCss="min-h-[48px] w-full rounded-xl border px-3";
export function ReviewLotDecisionFacts({base,locale,lease,current,cashReview,children}:{base:LotBase;locale:Locale;lease:object;current:()=>boolean;cashReview?:CurrentOriginalCash|null;children:(facts:LotFacts,stillCurrent:()=>boolean)=>ReactNode}){
 const fresh=():S=>({d:newLotDecisionDraft(base.mode),result:null});
 const [s,set]=useState<S>(fresh),live=useRef<S|null>(null),d=s.d;
 useLayoutEffect(()=>{const n=fresh();live.current=n;set(n);return()=>{live.current=null};},[lease,locale,base.mode,base.upfrontPaise]);
 useLayoutEffect(()=>{const prior=live.current;if(prior?.reused&&(prior.reused!==cashReview||!prior.reused.isCurrent())){
  const n:S={d:{...prior.d,cash:"",cashFor:"",heldOn:"",heldAmount:"",reserved:false,originalDue:""},result:null};live.current=n;set(n);
 }},[cashReview]);
 const valid=()=>live.current===s&&current()&&(!s.reused||s.reused===cashReview&&s.reused.isCurrent())&&live.current===s;
 const move=(next:S)=>{if(valid()){live.current=next;set(next);}};
 const edit=(p:Partial<LotDecisionDraft>)=>{
  if(!valid())return;
  const detach=!!s.reused&&["originalDue","source","cash","cashFor","heldOn","heldAmount","reserved"].some(k=>Object.hasOwn(p,k));
  const reset=detach?{cash:"" as const,cashFor:"" as const,heldOn:"",heldAmount:"",reserved:false}:{};
  move({d:{...d,...reset,...p},result:null,reused:detach?undefined:s.reused});
 };
 const t=(k:keyof typeof c)=>c[k][locale==="en"?0:locale==="te"?1:2];
 const sel=(k:"source"|"smaller"|"cash",choices:readonly(string&keyof typeof c)[],on:(v:string)=>void)=><label className="block">{t(k)}<select data-testid={fid(k)} value={d[k]} className={fieldCss}
  onChange={e=>{const v=e.currentTarget.value;if(v===""||choices.some(x=>x===v))on(v);}}><option value="">{t("choose")}</option>{choices.map(v=><option key={v} value={v}>{t(v)}</option>)}</select></label>;
 const val=(k:"originalDue"|"originalUnits"|"smallUnits"|"smallAmount"|"smallDue"|"heldAmount"|"heldOn")=>{
  const date=k==="originalDue"||k==="smallDue"||k==="heldOn";return <label className="block">{t(k)}<input type={date?"date":"text"} className={fieldCss} value={d[k]} data-testid={fid(k)} maxLength={date?undefined:32} autoComplete="off"
   inputMode={date?undefined:k==="smallAmount"||k==="heldAmount"?"decimal":"numeric"} onChange={e=>{const v=e.currentTarget.value;
   if(k==="heldAmount"||k==="heldOn")edit({[k]:v,reserved:false});
   else if(k==="originalUnits"||k==="smallUnits")edit({[k]:v,sameScope:false,freshQuote:false});
   else if(k==="smallAmount"||k==="smallDue")edit({[k]:v,freshQuote:false});
   else edit({[k]:v});}}/></label>;
 };
 const tick=(k:"sameScope"|"freshQuote"|"reserved")=><label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid={fid(k)} checked={d[k]} onChange={e=>edit({[k]:e.currentTarget.checked})}/>{t(k)}</label>;
 const r=s.result;
 const reusable=!!cashReview&&cashReview.isCurrent()&&base.mode==="actual"&&d.source==="quote_not_paid"&&cashReview.upfront===base.upfrontPaise&&(!d.originalDue||d.originalDue===cashReview.day);
 const usePrior=()=>{if(!valid()||!reusable||!cashReview?.isCurrent())return;
  move({d:{...d,originalDue:cashReview.day,cash:"set_aside",cashFor:"original",heldOn:cashReview.day,heldAmount:formatPaise(cashReview.reserved,locale).slice(1),reserved:true},result:null,reused:cashReview});
 };
 return <section className="space-y-2 tabular-nums" data-testid={fid("form")}><h4>{t("heading")}</h4><p>{t("intro")}</p><p>{t("original")}: <bdi>{formatPaise(base.upfrontPaise,locale)}</bdi></p>
  {base.mode==="hypothetical"?<p data-testid={fid("estimate")}>{t("estimate_only")}</p>:
   sel("source",["quote_not_paid","already_paid","estimate_only","unsure"],v=>edit({...newLotDecisionDraft(base.mode),source:v as LotSource}))}
  {d.source==="quote_not_paid"&&val("originalDue")}
  {sel("smaller",d.source==="already_paid"?["no_quote"]:["no_quote","new_quote"],v=>edit({smaller:v as LotDecisionDraft["smaller"],originalUnits:"",smallUnits:"",smallAmount:"",smallDue:"",sameScope:false,freshQuote:false}))}
  {d.smaller==="new_quote"&&<>{val("originalUnits")}{val("smallUnits")}{val("smallAmount")}{val("smallDue")}{tick("sameScope")}{tick("freshQuote")}</>}
  {reusable&&<button type="button" className="cf-utility min-h-[48px]" data-testid={fid("reuse")} onClick={usePrior}>{t("reuse")}: <bdi>{formatPaise(cashReview!.reserved,locale)} · {cashReview!.day}</bdi></button>}
  {sel("cash",["unconfirmed","set_aside"],v=>edit({cash:v as LotDecisionDraft["cash"],cashFor:"",heldAmount:"",heldOn:"",reserved:false}))}
  {d.cash==="set_aside"&&s.reused&&<button type="button" className="cf-utility min-h-[48px]" data-testid={fid("manual")} onClick={()=>edit({cash:"set_aside",cashFor:"",heldAmount:"",heldOn:"",reserved:false})}>{t("manual")}</button>}
  {d.cash==="set_aside"&&!s.reused&&<><label className="block">{t("cashFor")}<select className={fieldCss} data-testid={fid("cashFor")} value={d.cashFor} onChange={e=>{const v=e.currentTarget.value;
   if(v===""||v==="original"||d.smaller==="new_quote"&&(v==="smaller"||v==="either"))edit({cashFor:v as LotDecisionDraft["cashFor"],reserved:false});}}>
   <option value="">{t("choose")}</option><option value="original">{t("forOriginal")}</option>{d.smaller==="new_quote"&&<><option value="smaller">{t("forSmaller")}</option><option value="either">{t("forEither")}</option></>}</select></label>{val("heldAmount")}{val("heldOn")}{tick("reserved")}</>}
  <button type="button" className="cf-utility min-h-[48px]" data-testid={fid("review")} onClick={()=>{if(valid())move({...s,result:inspectLotDecisionFacts(base,d,locale)});}}>{t("review")}</button>
  {r?.kind==="check"&&<p role="status" data-field={r.field} data-testid={fid("need")}>{t(r.reason==="already_paid"?"paid":r.reason)} {t(r.field)}</p>}
  {r?.kind==="check"&&(r.reason==="not_lower"||r.reason==="not_smaller")&&<button type="button" className="cf-utility min-h-[48px]" data-testid={fid("exclude")}
    onClick={()=>edit({smaller:"no_quote",originalUnits:"",smallUnits:"",smallDue:"",smallAmount:"",freshQuote:false,sameScope:false})}>{t("exclude")}</button>}
  {r?.kind==="reviewed"&&<div data-testid={fid("reviewed")}>{r.cashBasis==="different_or_unknown_day"&&<p>{t("noMatch")}</p>}{children(r,valid)}</div>}
 </section>;
}