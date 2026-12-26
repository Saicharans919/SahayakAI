import {useLayoutEffect,useRef,useState} from "react";
import {apiClient} from "../../api/client";
import type {Language} from "../../i18n";
import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
import {RecordedDayPrep,type RecordedPrepOrder} from "../f04_operate/recorded-day-prep";
import {handoverCopy as copy} from "./handover-copy";
type Snapshot={rows:RecordedPrepOrder[];duplicateIds:ReadonlySet<string>;days:string[]};
type S={phase:"closed"|"permission"|"pending"|"error"|"ready";scope:object;result?:Snapshot};
const id=(v:string)=>"owner-handover-"+v,btn="cf-utility min-h-[48px]";
const str=(v:unknown,n:number)=>typeof v==="string"&&v.length<=n&&!/[\p{Cc}\p{Cf}]/u.test(v)?v.trim():"";
function minimize(input:unknown):Snapshot|null{
 if(!Array.isArray(input))return null;
 const seen=new Set<string>(),duplicateIds=new Set<string>();
 for(const r of input){const k=r&&typeof r==="object"?r.id:null;if(typeof k==="string"){if(seen.has(k))duplicateIds.add(k);seen.add(k);}}
 const rows:RecordedPrepOrder[]=[];
 for(const r of input){if(!r||typeof r!=="object"||r.status!=="confirmed")continue;
   const key=str(r.id,80);if(!key||key!==r.id||duplicateIds.has(key)||!Number.isSafeInteger(r.record_version)||r.record_version<1)continue;
   rows.push({id:key,record_version:r.record_version,status:"confirmed",scheduled_for:recordedCivilDay(r.scheduled_for),customer_label:str(r.customer_label,160),
     unit_label:str(r.unit_label,40),items:Array.isArray(r.items)?r.items.map((x:unknown)=>{
       if(!x||typeof x!=="object"||Array.isArray(x))return {};const l=x as Record<string,unknown>,p:Record<string,unknown>={};
       if(Object.hasOwn(l,"name"))p.name=str(l.name,160);if(Object.hasOwn(l,"unit"))p.unit=str(l.unit,40);
       if(Object.hasOwn(l,"qty")&&typeof l.qty==="number"&&Number.isSafeInteger(l.qty)&&l.qty>0)p.qty=l.qty;return p;
     }):[]});
 }
 const days=[...new Set(rows.flatMap(r=>r.scheduled_for?[r.scheduled_for]:[]))].sort();
 return {rows,duplicateIds,days};
}
export function OperatingHandover({language,token,visit,current}:{language:Language;token:string;visit:object;current:()=>boolean}){
 const [s,set]=useState<S>(()=>({phase:"closed",scope:visit})),live=useRef<S|null>(null);
 useLayoutEffect(()=>{const fresh:S={phase:"closed",scope:visit};live.current=fresh;set(fresh);return()=>{live.current=null;};},[visit,language,token]);
 const valid=(v:S)=>v.scope===visit&&live.current===v&&current()&&live.current===v;
 const next=(before:S,n:S)=>{if(!valid(before))return false;live.current=n;set(n);return true;};
 const read=()=>{const waiting:S={phase:"pending",scope:visit};if(!next(s,waiting))return;
   void apiClient.listOrders(token).then(raw=>{if(!valid(waiting))return;const result=minimize(raw);next(waiting,result?{phase:"ready",scope:visit,result}:{phase:"error",scope:visit});},
      ()=>{next(waiting,{phase:"error",scope:visit});});};
 const ix=language==="en"?0:language==="te"?1:2,t=(k:keyof typeof copy)=>copy[k][ix];
 if(s.scope!==visit)return null;
 if(s.phase==="closed")return <button type="button" data-testid={id("open")} className={btn} onClick={()=>next(s,{phase:"permission",scope:visit})}>{t("open")}</button>;
 return <section className="space-y-3 rounded-xl border p-3" data-testid={id("panel")}><h3>{t("open")}</h3><p>{t("notice")}</p>
  {s.phase==="permission"&&<button type="button" className={btn} data-testid={id("read")} onClick={read}>{t("read")}</button>}
  {s.phase==="pending"&&<p role="status">{t("busy")}</p>}{s.phase==="error"&&<p role="status" data-testid={id("error")}>{t("error")}</p>}
  {s.phase==="ready"&&s.result&&(!s.result.days.length?<p role="status" data-testid={id("empty")}>{t("empty")}</p>:
   <RecordedDayPrep rows={s.result.rows} duplicateIds={s.result.duplicateIds} language={language} isCurrentRead={()=>valid(s)}
     dates={{days:s.result.days,choose:t("choose"),blank:t("blank"),noMatch:t("nomatch")}}/>)}
  {(s.phase==="ready"||s.phase==="error")&&<button type="button" className={btn} data-testid={id("refresh")} onClick={read}>{t("again")}</button>}
  <button type="button" className={btn} data-testid={id("close")} onClick={()=>next(s,{phase:"closed",scope:visit})}>{t("close")}</button><p>{t("boundary")}</p>
 </section>;
}