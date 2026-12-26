import {useLayoutEffect,useRef,useState} from "react";
import type {Language} from "../../i18n";
import {PrivateReceiptCheck,type ReceiptDecisionMode} from "../f04_operate/private-receipt-check";
import {reconcileCopy as copy} from "./reconcile-copy";
type State={phase:"closed"|"permission"|"reading";lease:object};
export function OperatingReceiptHandoff({language,token,visit,current}:{language:Language;token:string;visit:object;current:()=>boolean}){
 const [s,set]=useState<State>(()=>({phase:"closed",lease:visit})),live=useRef<State|null>(null);
 useLayoutEffect(()=>{const n:State={phase:"closed",lease:visit};live.current=n;set(n);return()=>{live.current=null;};},[visit,language,token]);
 function valid(){return s.lease===visit&&live.current===s&&current()&&live.current===s;}
 function next(phase:State["phase"]){if(!valid())return;const n={phase,lease:visit};live.current=n;set(n);}
 const ix=language==="en"?0:language==="te"?1:2,btn="cf-utility min-h-[48px]";
 if(s.lease!==visit)return null;
 if(s.phase==="closed")return <button type="button" className={btn} data-testid="owner-receipt-open" onClick={()=>next("permission")}>{copy.open[ix]}</button>;
 return <section className="space-y-2 rounded-xl border p-3" data-testid="owner-receipt-panel"><h3>{copy.open[ix]}</h3><p>{copy.consent[ix]}</p>
 {s.phase==="permission"?<button type="button" className={btn} data-testid="owner-receipt-read" onClick={()=>next("reading")}>{copy.load[ix]}</button>:
   <PrivateReceiptCheck language={language} token={token} decision={{current:valid,words:Object.fromEntries(Object.entries(copy).map(([k,v])=>[k,v[ix]])) as ReceiptDecisionMode["words"]}}/>}
 <button type="button" className={btn} data-testid="owner-receipt-close" onClick={()=>next("closed")}>{copy.close[ix]}</button></section>;
}