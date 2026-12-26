import {createContext,useCallback,useContext,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {offerForCritique,discoveryOfferCurrent,retireDiscoveryOffer,type CurrentDiscoveryPick,type DiscoveryCase} from "./discoveryCritiqueSelection";
import {indiaReviewDay} from "./lotBuyerReply";
import type {ReviewLanguage} from "./review";
import {checkOfferLabel} from "../f04_operate/customer-offer-model";
import {handoffWords} from "./offer-to-critique-copy";
export const handoffWord=(l:ReviewLanguage,k:keyof typeof handoffWords)=>handoffWords[k][l==="en"?0:l==="te"?1:2];
type PublicPick=CurrentDiscoveryPick extends infer U?U extends CurrentDiscoveryPick?Omit<U,"scope">:never:never;
type Offer=NonNullable<ReturnType<typeof offerForCritique>>;
export type OfferedChoice=Readonly<{offer:Offer;origin:DiscoveryCase;route:CurrentDiscoveryPick["selected"]["route"];label:string;day:string;sourceCurrent:()=>boolean}>;
type Bridge={owner:object;business:object;contextVisit:object;offered:OfferedChoice|null;give:(v:OfferedChoice)=>void;clear:(v:OfferedChoice)=>void;isLive:(v:OfferedChoice)=>boolean};
const C=createContext<Bridge|null>(null);export const useChosenIdea=()=>useContext(C);
export function DiscoveryCritiqueBridge({owner,business,visit,children}:{owner?:object;business?:object;visit:{live:boolean};children:ReactNode}){
 const frame=useMemo(()=>({owner,business,visit}),[owner,business,visit]),active=useRef<object|null>(null),live=useRef<OfferedChoice|null>(null);
 const [shown,set]=useState<{frame:object;v:OfferedChoice}|null>(null);
 useLayoutEffect(()=>{active.current=frame;live.current=null;return()=>{active.current=null;live.current=null}},[frame]);
 const located=(v:OfferedChoice)=>!!owner&&!!business&&v.origin.owner===owner&&v.origin.business===business&&v.origin.contextVisit===visit&&discoveryOfferCurrent(v.offer,{owner,business,contextVisit:visit,day:indiaReviewDay(new Date()),revision:frame});
 const give=useCallback((v:OfferedChoice)=>{if(active.current===frame&&visit.live&&located(v)&&v.day===indiaReviewDay(new Date())&&v.sourceCurrent()){const old=live.current;if(old&&old!==v)retireDiscoveryOffer(old.offer);live.current=v;set({frame,v})}},[frame,visit]);
 const clear=useCallback((v:OfferedChoice)=>{if(active.current===frame&&live.current===v){retireDiscoveryOffer(v.offer);live.current=null;set(null)}},[frame]);
 const isLive=useCallback((v:OfferedChoice)=>active.current===frame&&visit.live&&live.current===v&&located(v)&&v.day===indiaReviewDay(new Date())&&v.sourceCurrent()&&live.current===v,[frame,visit]);
 useLayoutEffect(()=>{
   if(!shown||shown.frame!==frame)return;
   const v=shown.v,check=()=>{if(live.current===v&&!isLive(v))clear(v)};
   // A local label belongs to this civil review day, including a tab left open overnight.
   const now=Date.now(),boundary=Date.parse(v.day+"T00:00:00+05:30")+86400000;
   const t=window.setTimeout(check,Math.max(1,boundary-now+1));
   window.addEventListener("focus",check);document.addEventListener("visibilitychange",check);
   return()=>{window.clearTimeout(t);window.removeEventListener("focus",check);document.removeEventListener("visibilitychange",check)};
 },[shown,frame,isLive,clear]);
 const value=useMemo<Bridge|null>(()=>owner&&business?{owner,business,contextVisit:visit,offered:shown?.frame===frame?shown.v:null,give,clear,isLive}:null,[owner,business,visit,frame,shown,give,clear,isLive]);
 return <C.Provider value={value}>{children}</C.Provider>;
}
export function OfferChosenIdea({locale,revision,pick,readCurrent,label}:{locale:ReviewLanguage;revision:object;pick:PublicPick;readCurrent:()=>PublicPick|null;label:string}){
 const bus=useChosenIdea(),receipt=useRef<OfferedChoice|null>(null),view=useRef<object|null>(null);
 const stamp=useMemo(()=>({}),[pick.result,pick.selected,revision,label,bus?.owner,bus?.business,bus?.contextVisit]);
 const sourceCase=useMemo<DiscoveryCase|null>(()=>bus?Object.freeze({owner:bus.owner,business:bus.business,contextVisit:bus.contextVisit,revision,day:indiaReviewDay(new Date())}):null,[stamp]);
 useLayoutEffect(()=>{view.current=stamp;return()=>{view.current=null;const p=receipt.current;receipt.current=null;if(p)bus?.clear(p)}},[stamp]);
 if(!bus||!sourceCase)return null;
 const chosen=():CurrentDiscoveryPick|null=>{if(view.current!==stamp||sourceCase.day!==indiaReviewDay(new Date()))return null;const current=readCurrent();
   return current&&current.family===pick.family&&current.result===pick.result&&current.selected===pick.selected?{...current,scope:sourceCase}:null};
 const shown=receipt.current&&bus.offered===receipt.current&&bus.isLive(receipt.current);
 return <div data-testid="discovery-challenge-source"><button type="button" data-testid="discovery-challenge-offer" className="cf-utility min-h-[48px]" disabled={!!shown} onClick={()=>{
   if(receipt.current&&bus.isLive(receipt.current))return;const here=chosen(),day=sourceCase.day;if(!here)return;
   const offer=offerForCritique(here,sourceCase,chosen,true);if(!offer||!chosen())return;
   const v:OfferedChoice=Object.freeze({offer,origin:sourceCase,day,route:pick.selected.route,label:checkOfferLabel("item",label)==="valid"?label:"",sourceCurrent:()=>!!chosen()});
   receipt.current=v;bus.give(v);
 }}>{handoffWord(locale,"offer")}</button>
 {shown&&<p data-testid="discovery-challenge-offered">{handoffWord(locale,"offered")}</p>}</div>;
}