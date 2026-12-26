import {useLayoutEffect,useRef,useState} from "react";
import {reviewManualAvailability,type AvailabilitySource} from "./reviewedAvailability";
import {timeWord,useTimeBridge} from "./PrivateTimeBridge";
import type {Mark,ReviewLanguage} from "./review";
import type {LocalComposerReviewScope} from "./LocalContextReview";
type S={open:boolean;mark:Mark|null;yes:boolean;status:"new"|"held"|"offered"};
const blank=():S=>({open:false,mark:null,yes:false,status:"new"});const eq=(a:Mark|null,b:Mark|null)=>!!a&&!!b&&a.start===b.start&&a.end===b.end;
export function ManualDurationReview({raw,locale,scope,currentMark}:{raw:string;locale:ReviewLanguage;scope:LocalComposerReviewScope;currentMark:()=>Mark|null}){
 const bus=useTimeBridge(),[s,set]=useState<S>(blank),active=useRef<S|null>(null),issued=useRef<AvailabilitySource|null>(null);
 const withdraw=()=>{const old=issued.current;issued.current=null;if(old)bus?.retire(old)};
 useLayoutEffect(()=>{const reset=()=>{withdraw();const first=blank();active.current=first;set(first)};
   reset();scope.onRetireTime=reset;return()=>{if(scope.onRetireTime===reset)scope.onRetireTime=null;active.current=null;withdraw()}},[scope,locale,bus?.owner,bus?.business]);
 const live=()=>active.current===s&&scope.live;
 const move=(n:S)=>{if(live()){withdraw();active.current=n;set(n);return true}return false};
 const givetime=()=>{if(!live()||!s.yes||!bus)return;const chosen=currentMark();if(!live())return;if(!s.mark||!eq(chosen,s.mark)){move({...s,status:"held"});return;}
   const ns:S={...s,status:"offered"},mark=s.mark;
   if(!move(ns))return;const current=()=>active.current===ns&&scope.live&&eq(scope.selection,mark);
   const src=reviewManualAvailability(raw,locale,mark,"ownCurrent",true,current,bus.origin);
   if(!src){const n:S={...ns,status:"held"};active.current=n;set(n);return}issued.current=src;bus.offer(src);
 };
 if(!bus)return null;const t=(k:Parameters<typeof timeWord>[1])=>timeWord(locale,k);
 return <div data-testid="private-duration" className="space-y-2">{!s.open?
 <button type="button" className="cf-utility min-h-[48px]" data-testid="private-duration-open" onClick={()=>{const mark=currentMark();if(live())move({...blank(),open:true,mark:mark?{...mark}:null})}}>{t("start")}</button>:
 <><p>{t("help")}</p><label className="flex min-h-[48px] items-center"><input type="checkbox" data-testid="private-duration-affirm" checked={s.yes} onChange={e=>move({...s,yes:e.currentTarget.checked,status:"new"})}/>{t("affirm")}</label>
 <button type="button" data-testid="private-duration-review" className="cf-utility min-h-[48px]" disabled={!s.yes} onClick={givetime}>{t("check")}</button>
 {s.status==="held"&&<p role="status" data-testid="private-duration-held">{t("held")}</p>}
 {s.status==="offered"&&issued.current&&bus.isOffered(issued.current)&&<p role="status" data-testid="private-duration-readback">{t("ready")}: <bdi>{issued.current.minutes}</bdi>. {t("sameWork")}</p>}
 <button type="button" data-testid="private-duration-close" className="cf-utility min-h-[48px]" onClick={()=>move(blank())}>{t("close")}</button></>}</div>;
}