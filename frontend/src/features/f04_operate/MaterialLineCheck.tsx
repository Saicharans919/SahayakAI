import {useLayoutEffect,useMemo,useRef,useState} from "react";
import {apiClient,type OrderResponse} from "../../api/client";
import {materialOrders,usableMaterial,materialRequest,materialResult,type MaterialSource,type MaterialResult} from "./material-line-review";
import {materialReviewCopy as copy} from "./material-line-copy";
type Props={token:string;language:"en"|"te"|"hi";orders:readonly OrderResponse[];materials:readonly MaterialSource[];current:()=>boolean};
type Draft={open:boolean;day:string;line:string;stock:string;out:string;input:string;attest:boolean;status:"idle"|"waiting"|"held"|"ready";result:MaterialResult|null};
const blank=():Draft=>({open:false,day:"",line:"",stock:"",out:"",input:"",attest:false,status:"idle",result:null});
export function MaterialLineCheck({token,language,orders,materials,current}:Props){
 const t=(k:keyof typeof copy)=>copy[k][language==="te"?1:language==="hi"?2:0];
 const context=useMemo(()=>({}),[token,language,orders,materials]);
 const seed=useMemo(blank,[context]);const [state,setState]=useState<{key:object;draft:Draft}|null>(null);
 const d=state?.key===context?state.draft:seed;const live=useRef<Draft|null>(null);const inflight=useRef<AbortController|null>(null);
 useLayoutEffect(()=>{live.current=seed;return()=>{live.current=null;inflight.current?.abort();inflight.current=null};},[seed]);
 const usable=()=>live.current===d&&current();
 const change=(next:Draft)=>{if(!usable())return;inflight.current?.abort();inflight.current=null;live.current=next;setState({key:context,draft:next})};
 const edit=(x:Partial<Draft>)=>change({...d,status:"idle",result:null,attest:false,...x});
 const lines=useMemo(()=>materialOrders(orders,d.day),[orders,d.day]);
 const stocks=useMemo(()=>materials.filter(usableMaterial),[materials]);
 const line=lines.find(l=>l.id+":"+l.index===d.line),stock=stocks.find(s=>s.id===d.stock);
 const request=line&&stock?materialRequest(line,stock,d.out,d.input,d.attest):null;
 const send=async()=>{if(!usable()||!request||!line||!stock||d.status==="waiting")return;const waiting:Draft={...d,result:null,status:"waiting"};
  change(waiting);const a=new AbortController();inflight.current=a;
  let result:MaterialResult|null=null;try{const r=await apiClient.reviewOrderMaterial(token,request,a.signal);result=materialResult(r,request,line,stock)}catch{/* no retry or send */}
  if(!current()||live.current!==waiting||a.signal.aborted||inflight.current!==a)return;
  const finished:Draft={...waiting,result,status:result?"ready":"held"};inflight.current=null;live.current=finished;setState({key:context,draft:finished});};
 const cls="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2";
 if(!d.open)return <button type="button" data-testid="material-order-open" className={cls} onClick={()=>edit({open:true})}>{t("title")}</button>;
 return <section data-testid="material-order-panel" className="space-y-3 rounded-xl border border-borderSubtle p-3"><h3 className="font-bold">{t("title")}</h3><p>{t("note")}</p>
 <label className="block">{t("day")}<input className={cls} data-testid="material-order-day" type="date" value={d.day} onChange={e=>edit({day:e.currentTarget.value,line:"",stock:"",out:"",input:""})}/></label>
 {lines.length>0&&<label className="block">{t("line")}<select className={cls} data-testid="material-order-line" value={d.line} onChange={e=>edit({line:e.currentTarget.value,stock:"",out:"",input:""})}><option value="">{t("choose")}</option>
 {lines.map(l=><option key={l.id+":"+l.index} value={l.id+":"+l.index}>{t("order")} {l.ordinal}, {t("row")} {l.index+1}: {l.item}, {l.quantity} {l.unit}</option>)}</select></label>}
 {line&&<label className="block">{t("material")}<select className={cls} data-testid="material-order-stock" value={d.stock} onChange={e=>edit({stock:e.currentTarget.value,out:"",input:""})}><option value="">{t("choose")}</option>{stocks.map(s=><option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}</select></label>}
 {line&&stock&&<><label className="block">{t("out")} ({line.unit})<input className={cls} type="text" maxLength={13} autoComplete="off" inputMode="decimal" data-testid="material-order-output-basis" value={d.out} onChange={e=>edit({out:e.currentTarget.value})}/></label>
 <label className="block">{t("input")} ({stock.unit})<input className={cls} type="text" maxLength={13} autoComplete="off" inputMode="decimal" data-testid="material-order-material-basis" value={d.input} onChange={e=>edit({input:e.currentTarget.value})}/></label>
 <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid="material-order-attest" checked={d.attest} onChange={e=>edit({attest:e.currentTarget.checked})}/>{t("attest")}</label><p>{t("sent")}</p>
 <button type="button" data-testid="material-order-review" className={cls} disabled={!request||d.status==="waiting"} onClick={()=>void send()}>{t("send")}</button></>}
 {d.status==="waiting"?<p role="status">{t("wait")}</p>:d.result&&d.status==="ready"?<div data-testid="material-order-result" role="status">
 <p>{t("req")}: <strong data-testid="material-order-required">{d.result.need} {d.result.unit}</strong></p>
 {d.result.stock===null?<p>{t("unknown")}</p>:<><p>{t("recorded")}: {d.result.stock} {d.result.unit}</p><p>{t("gap")}: <strong data-testid="material-order-gap">{d.result.gap} {d.result.unit}</strong></p></>}</div>:
 <p role="status" data-testid="material-order-hold">{t(d.status==="held"?"fail":!line?"needLine":!stock?"needStock":"needRecipe")}</p>}
 <button type="button" className="min-h-[48px] px-3" data-testid="material-order-close" onClick={()=>change(blank())}>{t("close")}</button></section>;
}