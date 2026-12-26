import {createContext,useCallback,useContext,useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {heldCashIn,type HeldCashSource,type ServiceCashOrigin} from "./reviewedServiceCash";
import {useTimeBridge} from "./PrivateTimeBridge";
import {cashReviewDay} from "./founderTurnReview";
import {cashWords} from "./confirmed-cash-copy";
import type {ReviewLanguage} from "./review";
export const cashWord=(l:ReviewLanguage,k:keyof typeof cashWords)=>cashWords[k][l==="te"?1:l==="hi"?2:0];
type Bus={origin:ServiceCashOrigin;source:HeldCashSource|null;offer:(s:HeldCashSource)=>void;retire:(s:HeldCashSource)=>void;isOffered:(s:HeldCashSource)=>boolean};
const C=createContext<Bus|null>(null);
export const useCashBridge=()=>useContext(C);
export function PrivateCashBridge({children}:{children:ReactNode}){
 const parent=useTimeBridge(),origin=parent?.origin??null;
 const [issued,set]=useState<{origin:ServiceCashOrigin;s:HeldCashSource}|null>(null);const slot=useRef<typeof issued>(null),active=useRef<ServiceCashOrigin|null>(null);
 useLayoutEffect(()=>{active.current=origin;slot.current=null;return()=>{slot.current=null;active.current=null}},[origin]);
 const retire=useCallback((s:HeldCashSource)=>{if(slot.current?.s===s&&slot.current.origin===origin){slot.current=null;set(null)}},[origin]);
 const offer=useCallback((s:HeldCashSource)=>{if(origin&&active.current===origin&&heldCashIn(s,origin)&&active.current===origin){const v={origin,s};slot.current=v;set(v)}},[origin]);
 const isOffered=useCallback((s:HeldCashSource)=>!!origin&&active.current===origin&&slot.current?.origin===origin&&slot.current.s===s&&heldCashIn(s,origin)&&slot.current?.s===s,[origin]);
 useEffect(()=>{if(!issued||issued.origin!==origin)return;const check=()=>{if(!isOffered(issued.s))retire(issued.s)};
 const boundary=Date.parse(cashReviewDay()+"T00:00:00+05:30")+86400000;const timer=setTimeout(check,Math.max(1,boundary-Date.now()+5));window.addEventListener("focus",check);document.addEventListener("visibilitychange",check);
 return()=>{clearTimeout(timer);window.removeEventListener("focus",check);document.removeEventListener("visibilitychange",check)}},[issued,origin,isOffered,retire]);
 const b=useMemo<Bus|null>(()=>origin?{origin,source:issued&&issued.origin===origin?issued.s:null,offer,retire,isOffered}:null,[origin,issued,offer,retire,isOffered]);
 return <C.Provider value={b}>{children}</C.Provider>;
}