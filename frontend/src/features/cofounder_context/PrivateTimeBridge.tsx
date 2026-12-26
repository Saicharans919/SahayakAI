import {createContext,useCallback,useContext,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {sourceAvailableIn,type AvailabilityOrigin,type AvailabilitySource} from "./reviewedAvailability";
import type {ReviewLanguage} from "./review";
import {availableTimeWords} from "./available-time-copy";
type Bridge={origin:AvailabilityOrigin;owner:object;business:object;visit:object;source:AvailabilitySource|null;offer:(s:AvailabilitySource)=>void;retire:(s:AvailabilitySource)=>void;isOffered:(s:AvailabilitySource)=>boolean};
const C=createContext<Bridge|null>(null);
export const useTimeBridge=()=>useContext(C);
export const timeWord=(l:ReviewLanguage,k:keyof typeof availableTimeWords)=>availableTimeWords[k][l==="en"?0:l==="te"?1:2];
export function PrivateTimeBridge({owner,business,visit,children}:{owner?:object;business?:object;visit:{live:boolean};children:ReactNode}){
 const frame=useMemo(()=>({owner,business,visit}),[owner,business,visit]);
 const origin=useMemo<AvailabilityOrigin|null>(()=>owner&&business?Object.freeze({owner,business,contextVisit:visit}):null,[owner,business,visit]);
 const slot=useRef<{frame:object;s:AvailabilitySource}|null>(null),active=useRef<object|null>(null);
 const [now,set]=useState<{frame:object;s:AvailabilitySource}|null>(null);
 useLayoutEffect(()=>{active.current=frame;slot.current=null;return()=>{active.current=null;slot.current=null}},[frame]);
 const offer=useCallback((s:AvailabilitySource)=>{if(origin&&visit.live&&active.current===frame&&sourceAvailableIn(s,origin)&&visit.live&&active.current===frame){const v={frame,s};slot.current=v;set(v)}},[visit,frame,origin]);
 const retire=useCallback((s:AvailabilitySource)=>{if(slot.current?.frame===frame&&slot.current.s===s){slot.current=null;set(null)}},[frame]);
 const isOffered=useCallback((s:AvailabilitySource)=>!!origin&&visit.live&&active.current===frame&&slot.current?.frame===frame&&slot.current.s===s&&sourceAvailableIn(s,origin)&&slot.current?.frame===frame&&slot.current.s===s,[visit,frame,origin]);
 const bridge=useMemo<Bridge|null>(()=>owner&&business&&origin?{owner,business,origin,visit,source:now?.frame===frame?now.s:null,offer,retire,isOffered}:null,[owner,business,origin,visit,frame,now,offer,retire,isOffered]);
 return <C.Provider value={bridge}>{children}</C.Provider>;
}