import {useLayoutEffect,useRef,useState} from "react";
import type {OwnerLiveCaseProjection} from "../cofounder_context/planner-owner-live-api";
import {OwnerPlannerSavedCaseActions,type ManagementReceipt} from "./OwnerPlannerSavedCaseActions";
import {admitManagementReceipt,summaryFromSaved,type OwnerSavedCasePort,type SavedWire} from "./owner-planner-saved-cases";

type Props={
 locale:"en"|"te"|"hi";
 port:OwnerSavedCasePort;
 row:SavedWire|null;
 state:"loading"|"held"|"ready"|"missing";
 current:()=>boolean;
 reload:()=>void;
 onResume:(resume:OwnerLiveCaseProjection)=>void;
 canOrders:boolean;
 onOpenRoute:(key:string)=>void;
};
export default function OwnerPlannerSavedCaseController({locale,port,row,state,current,reload,onResume,canOrders,onOpenRoute}:Props){
 const [pending,setPending]=useState(false),[held,setHeld]=useState(false),[receipt,setReceipt]=useState<ManagementReceipt|null>(null);
 const abort=useRef<AbortController|null>(null),alive=useRef(false),latest=useRef(current);
 useLayoutEffect(()=>{latest.current=current},[current]);
 useLayoutEffect(()=>{
   alive.current=true;setPending(false);setHeld(false);setReceipt(null);
   const retire=()=>{abort.current?.abort();abort.current=null;setPending(false);setReceipt(null);setHeld(true)};
   const check=()=>{if(document.visibilityState!=="visible"||!port.isCurrent()||!latest.current())retire()};
   document.addEventListener("visibilitychange",check);window.addEventListener("pagehide",retire);
   const timer=window.setInterval(check,500);
   return()=>{alive.current=false;abort.current?.abort();abort.current=null;document.removeEventListener("visibilitychange",check);window.removeEventListener("pagehide",retire);window.clearInterval(timer)};
 },[port,row,locale,state]);
 const live=()=>alive.current&&current()&&port.isCurrent()&&document.visibilityState==="visible"&&state==="ready"&&!held&&!!row&&row.status==="active";
 const start=()=>{if(!live()||abort.current)return null;const c=new AbortController();abort.current=c;setPending(true);return c};
 const valid=(c:AbortController)=>alive.current&&latest.current()&&port.isCurrent()&&document.visibilityState==="visible"&&!c.signal.aborted&&abort.current===c;
 const finish=(c:AbortController)=>{if(abort.current===c){abort.current=null;setPending(false)}};
 async function resume(){
   if(!row)return;
   const c=start();if(!c)return;
   try{
     const v=await port.resume(row.venture_id,{locale,expected_venture_case_revision:row.venture_case_revision},c.signal);
     if(!valid(c))return;
     if(v.status!=="active"||v.savedVentureId!==row.venture_id||v.savedVentureRevision!==row.venture_case_revision||v.savedPlanRevision!==row.saved_plan_revision)throw Error("Held");
     onResume(v);
   }catch{if(valid(c))setHeld(true)}finally{finish(c)}
 }
 async function transition(){
   if(!row||row.plan_stale||row.management_transitioned||receipt)return;
   const c=start();if(!c)return;
   try{
     if(typeof crypto.randomUUID!=="function")throw Error("Held");
     const raw=await port.transitionToManagement(row.venture_id,{expected_venture_case_revision:row.venture_case_revision,founder_confirmed:true,operation_id:crypto.randomUUID(),locale},c.signal);
     if(!valid(c))return;
     const approved=admitManagementReceipt(raw,row,locale,canOrders);
     if(!approved)throw Error("Held");
     setReceipt(approved);
   }catch{if(valid(c))setHeld(true)}finally{finish(c)}
 }
 const visibleState=held?"held":row&&row.status!=="active"?"held":state;
 return <OwnerPlannerSavedCaseActions locale={locale} summary={row?summaryFromSaved(row):null} state={visibleState} receipt={receipt}
        pending={pending} current={()=>alive.current&&latest.current()&&port.isCurrent()&&document.visibilityState==="visible"} refresh={()=>{if(alive.current&&latest.current()&&port.isCurrent()){setHeld(false);reload()}}}
        resume={()=>void resume()} transition={()=>void transition()} openRoute={key=>{if(live()&&receipt?.availableRoutes.some(route=>route.key===key&&route.actionable))onOpenRoute(key)}}/>;
}
