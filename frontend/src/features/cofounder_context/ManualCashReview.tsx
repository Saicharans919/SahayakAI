import {formatPaise} from "../../i18n/localNumbers";
import {useLayoutEffect,useRef,useState} from "react";
import {reviewManualHeldCash,type HeldCashSource} from "./reviewedServiceCash";
import {cashWord,useCashBridge} from "./PrivateCashBridge";
import type {Mark,ReviewLanguage} from "./review";
import type {LocalComposerReviewScope} from "./LocalContextReview";
type S={open:boolean;mark:Mark|null;yes:boolean;status:"new"|"held"|"offered"};
const blank=():S=>({open:false,mark:null,yes:false,status:"new"});const eq=(a:Mark|null,b:Mark|null)=>!!a&&!!b&&a.start===b.start&&a.end===b.end;
export function ManualCashReview({raw,locale,scope,currentMark}:{raw:string;locale:ReviewLanguage;scope:LocalComposerReviewScope;currentMark:()=>Mark|null}){
 const bus=useCashBridge(),[s,set]=useState<S>(blank),active=useRef<S|null>(null),issued=useRef<HeldCashSource|null>(null);
 const withdraw=()=>{const old=issued.current;issued.current=null;if(old)bus?.retire(old)};
 useLayoutEffect(()=>{const reset=()=>{withdraw();const first=blank();active.current=first;set(first)};
   reset();scope.onRetireCash=reset;return()=>{if(scope.onRetireCash===reset)scope.onRetireCash=null;active.current=null;withdraw()}},[scope,locale,bus?.origin]);
 const live=()=>active.current===s&&scope.live;
 const move=(n:S)=>{if(live()){withdraw();active.current=n;set(n);return true}return false};
 const givecash=()=>{if(!live()||!s.yes||!bus)return;const chosen=currentMark();if(!live())return;if(!s.mark||!eq(chosen,s.mark)){move({...s,status:"held"});return;}
   const ns:S={...s,status:"offered"},mark=s.mark;
   if(!move(ns))return;const current=()=>active.current===ns&&scope.live&&eq(scope.selection,mark);
   const src=reviewManualHeldCash(raw,locale,mark,"ownBusinessHeld",true,current,bus.origin);
   if(!src){const n:S={...ns,status:"held"};active.current=n;set(n);return}issued.current=src;bus.offer(src);
 };
 if(!bus)return null;const t=(k:Parameters<typeof cashWord>[1])=>cashWord(locale,k);
 return <div data-testid="private-cash" className="space-y-2">{!s.open?
 <button type="button" className="cf-utility min-h-[48px]" data-testid="private-cash-open" onClick={()=>{const mark=currentMark();if(live())move({...blank(),open:true,mark:mark?{...mark}:null})}}>{t("start")}</button>:
 <><p>{t("help")}</p><label className="flex min-h-[48px] items-center"><input type="checkbox" data-testid="private-cash-affirm" checked={s.yes} onChange={e=>move({...s,yes:e.currentTarget.checked,status:"new"})}/>{t("affirm")}</label>
 <button type="button" data-testid="private-cash-review" className="cf-utility min-h-[48px]" disabled={!s.yes} onClick={givecash}>{t("check")}</button>
 {s.status==="held"&&<p role="status" data-testid="private-cash-held">{t("held")}</p>}
 {s.status==="offered"&&issued.current&&bus.isOffered(issued.current)&&<p role="status" data-testid="private-cash-readback">{t("ready")}: <bdi>{formatPaise(issued.current.paise,locale)}</bdi>.</p>}
 <button type="button" data-testid="private-cash-close" className="cf-utility min-h-[48px]" onClick={()=>move(blank())}>{t("close")}</button></>}</div>;
}