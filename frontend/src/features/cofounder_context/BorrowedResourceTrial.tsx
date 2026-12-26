import {useLayoutEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {blankWindow,compareBorrowedWindow,slotFields,helperFields,type SlotField,type SlotInput,type TrialLocale,type WindowResult} from "./borrowedWindow";
import {windowCopy} from "./borrowed-window-copy";
import {useTimeBridge,timeWord} from "./PrivateTimeBridge";
import {adoptAvailability,availableMinutesFor,type DatedAvailability,type DatedTrialScope,type AvailabilitySource} from "./reviewedAvailability";
const id=(s:string)=>"resource-window-"+s, btn="cf-utility min-h-[48px]", fieldClass="min-h-[48px] w-full rounded-xl border px-3";
export type SharedResource="tool"|"helper"|"both";
type S={mode:"none"|"review"|"using";resource:SharedResource|null;draft:SlotInput;result:WindowResult|null;useReviewed:boolean;continuous:boolean;adopted:DatedAvailability|null;source:AvailabilitySource|null};
const fresh=():S=>({mode:"none",resource:null,draft:blankWindow(),result:null,useReviewed:false,continuous:false,adopted:null,source:null});
export function BorrowedResourceTrial({locale,scope,route,current,need,retireTrial,alternate,children}:{
 locale:TrialLocale;scope:object;route:string;current:()=>boolean;need?:SharedResource;retireTrial:(need:SharedResource)=>void;alternate?:()=>void;children:(canProceed:()=>boolean)=>ReactNode;
}){
 const [s,set]=useState<S>(()=>need?{...fresh(),resource:need,mode:"review"}:fresh());const live=useRef<S|null>(null);
 useLayoutEffect(()=>{const first:S=need?{...fresh(),resource:need,mode:"review"}:fresh();live.current=first;set(first);return()=>{live.current=null};},[locale,scope,route]);
 const valid=()=>live.current===s&&current()&&live.current===s;
 const bus=useTimeBridge(),r=s.result,tw=(k:Parameters<typeof timeWord>[1])=>timeWord(locale,k);
 const dated=!!r&&(r.state==="fits"||r.state==="too_short");
 const req=dated?(r.state==="fits"?r.required:r.available+r.short):null;
 const trial=useMemo<DatedTrialScope|null>(()=>bus&&dated?Object.freeze({owner:bus.owner,business:bus.business,contextVisit:bus.visit,visit:scope,revision:r,day:r.day,mode:"discover"}):null,
  [bus?.owner,bus?.business,bus?.visit,scope,r,dated]);
 const offered=bus?.source&&bus.isOffered(bus.source)?bus.source:null;
 const minutes=()=>s.adopted&&trial&&s.source&&bus?.isOffered(s.source)?availableMinutesFor(s.adopted,trial):null;
 const capNow=minutes(),effective=capNow!==null&&dated?Math.min(capNow,r.available):null;
 const pass=()=>{if(!s.useReviewed)return true;const value=minutes();return value!==null&&r?.state==="fits"&&value>=r.required&&s.continuous;};
 function applyTime(){if(!valid()||!bus||!offered||!trial||!dated||!bus.isOffered(offered))return;
   const same=()=>live.current?.result===r&&current()&&live.current?.result===r&&bus.isOffered(offered);
   const adoption=adoptAvailability(offered,trial,true,same);
   if(valid())move({...s,adopted:adoption,source:adoption?offered:null,useReviewed:true,continuous:false});
 }
 function move(next:S){if(!valid())return false;live.current=next;set(next);return true;}
 function redo(next:S){if(next.resource&&move(next))retireTrial(next.resource);}
 const allowed=()=>valid()&&(s.mode==="none"||(s.mode==="using"&&s.result?.state==="fits"&&pass()));
 const t=(k:keyof typeof windowCopy)=>windowCopy[k][locale==="en"?0:locale==="te"?1:2];

 const fields:readonly SlotField[]=s.resource==="both"?[...slotFields.slice(0,-1),...helperFields,"minutes"]:slotFields;
 const label=(f:SlotField)=>f==="borrowDay"?t(s.resource==="helper"?"helperDay":"toolDay"):f==="borrowStart"?t(s.resource==="helper"?"helperStart":"toolStart"):f==="borrowEnd"?t(s.resource==="helper"?"helperEnd":"toolEnd"):t(f);
 return <div className="space-y-3" data-testid={id("panel")} data-route={route}>
  {s.mode==="none"?<><p>{t("optional")}</p>{(["tool","helper","both"] as const).map(kind=>
   <button type="button" className={btn} key={kind} data-testid={id(kind)} onClick={()=>redo({...fresh(),resource:kind,mode:"review"})}>{t(kind)}</button>)}</>:
  <section className="space-y-2 rounded-xl border p-3"><h5>{t("title")}</h5><p>{t("note")}</p>
   {s.mode==="review"&&<>{fields.map(f=><label key={f} className="block">{label(f)}
    <input type={f.endsWith("Day")?"date":f==="minutes"?"text":"time"} inputMode={f==="minutes"?"numeric":undefined} autoComplete="off"
      className={fieldClass} data-testid={id(f)} maxLength={f==="minutes"?4:undefined} value={s.draft[f]}
      onChange={e=>{const value=e.currentTarget.value;move({...s,draft:{...s.draft,[f]:value},result:null,adopted:null,source:null,continuous:false});}}/></label>)}
    <button type="button" className={btn} data-testid={id("check")} onClick={()=>move({...s,adopted:null,source:null,continuous:false,result:compareBorrowedWindow(s.draft,locale,s.resource==="both")})}>{t("check")}</button>
    {offered&&r?.state==="clarify"&&r.field==="minutes"&&<p data-testid={id("duration-need")}>{tw("need")}</p>}
    {r&&<div role="status" data-testid={id("result")} data-window-status={r.state} data-status={s.useReviewed&&dated?(effective===null?"review_stale":req!==null&&effective<req?"insufficient_minutes":!s.continuous?"uninterrupted_unconfirmed":r.state):r.state}>
     {(r.state==="invalid"||r.state==="clarify")&&<p data-testid={id("need")} data-field={r.field}>{t(r.state==="clarify"?"clarify":r.field==="minutes"?"invalidMinutes":"invalid")} {label(r.field)}</p>}
     {r.state==="different_days"&&<p>{t("different")}</p>}{r.state==="no_overlap"&&<p>{t("none")}</p>}
     {r.state==="too_short"&&<p><bdi>{r.day} {r.start}–{r.end}</bdi>. {t("short")}: {r.available}. {t("lack")}: {r.short}.</p>}
     {dated&&offered&&<div><p>{tw("ready")}: <bdi>{offered.minutes}</bdi>. <time>{r.day}</time>.</p>
        <button type="button" className={btn} data-testid={id("adopt-duration")} onClick={applyTime}>{tw("apply")}</button></div>}
     {s.useReviewed&&dated&&<div data-testid={id("applied-duration")}>
       {effective===null||req===null?<p data-testid={id("duration-held")}>{tw("recheck")}</p>:<>
       <p>{tw("cap")}: <bdi>{capNow}</bdi>. {tw("effective")}: <bdi>{effective}</bdi>.</p>
       {effective<req?<p data-testid={id("duration-short")}>{tw("insufficient")}: <bdi>{req-effective}</bdi>.</p>:
        r.state==="fits"&&<><p>{tw("fragmented")}</p><label className="flex min-h-[48px] items-center"><input type="checkbox" data-testid={id("duration-continuous")} checked={s.continuous}
        onChange={e=>{if(valid()&&minutes()!==null)move({...s,continuous:e.currentTarget.checked})}}/>{tw("continuous")} <bdi>{r.start}–{r.slotEnd}</bdi></label></>}
       <p>{tw("caution")}</p></>}
       <button type="button" data-testid={id("duration-remove")} className={btn}
       onClick={()=>move({...s,useReviewed:false,continuous:false,adopted:null,source:null,result:null})}>{tw("windowOnly")}</button></div>}
     {r.state==="fits"&&pass()&&<><p>{offered&&!s.useReviewed?tw("onlyWindows"):t("fit")}: <bdi>{r.day} {r.start}–{r.slotEnd}</bdi>.</p><button type="button" className={btn} data-testid={id("use")}
       onClick={()=>{if(pass())move({...s,mode:"using"})}}>{t("use")}</button></>}
    </div>}</>}
   {s.mode==="using"&&r?.state==="fits"&&<>{pass()?<p data-testid={id("tentative")}>{t("taken")} <bdi>{r.day} {r.start}–{r.slotEnd}</bdi></p>:<p data-testid={id("duration-held")}>{tw("recheck")}</p>}
    <button type="button" className={btn} data-testid={id("change")} onClick={()=>redo({...s,mode:"review",result:null,adopted:null,source:null,continuous:false})}>{t("change")}</button></>}
   {alternate&&<button type="button" className={btn} data-testid={id("alternate")} onClick={()=>{if(valid())alternate();}}>{t("alternate")}</button>}
  </section>}
  {(s.mode==="none"||s.mode==="using"&&pass())&&children(allowed)}
 </div>;
}