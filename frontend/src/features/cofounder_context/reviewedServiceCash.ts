import {numberLimits} from "../../i18n/localNumbers";
import {inspectLocalMarkedValue,type Mark,type ReviewLanguage} from "./review";
import {cashReviewDay,heldCashWitness,type FounderReviewOrigin,type FounderTurnReadback} from "./founderTurnReview";
import type {ServiceUnitRoute} from "./serviceUnitEstimate";

export type ServiceCashOrigin=FounderReviewOrigin;
export type ServiceCashScope=ServiceCashOrigin&Readonly<{visit:object;revision:object;day:string;route:ServiceUnitRoute}>;
type Current=()=>boolean;
type Money=Readonly<{paise:number;confirmedOn:string}>;
export type HeldCashSource=Money&Readonly<{kind:"founder_reported_held_business_cash";current:Current}>;
export type ServiceCashGrant=Readonly<{kind:"earmarked_service_trial_cash"}>;
const issued=new WeakMap<HeldCashSource,ServiceCashOrigin>();
const grants=new WeakMap<ServiceCashGrant,Readonly<{bound:ServiceCashScope;money:Money;current:Current}>>();
const object=(v:unknown)=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const originOk=(v:ServiceCashOrigin)=>!!v&&object(v.owner)&&object(v.business)&&object(v.contextVisit);
const matching=(a:ServiceCashOrigin,b:ServiceCashOrigin)=>a.owner===b.owner&&a.business===b.business&&a.contextVisit===b.contextVisit;
const equal=(a:ServiceCashScope,b:ServiceCashScope)=>matching(a,b)&&a.visit===b.visit&&a.revision===b.revision&&a.route===b.route&&a.day===b.day;
const scopeOk=(s:ServiceCashScope)=>originOk(s)&&object(s.visit)&&object(s.revision)&&(s.route==="deliver_task"||s.route==="guide_one_step")&&s.day===cashReviewDay();
function once(check:Current):Current{let live=true;return ()=>{if(live){try{live=check()===true;}catch{live=false;}}return live;};}
function issue(paise:number,day:string,current:Current,origin:ServiceCashOrigin):HeldCashSource|null{
 if(typeof current!=="function"||!originOk(origin)||!Number.isSafeInteger(paise)||paise<0||paise>numberLimits.maxPaise||day!==cashReviewDay())return null;
 const bound=Object.freeze({owner:origin.owner,business:origin.business,contextVisit:origin.contextVisit});
 const live=once(()=>matching(origin,bound)&&day===cashReviewDay()&&current());
 if(!live())return null;
 const source=Object.freeze({kind:"founder_reported_held_business_cash" as const,paise,confirmedOn:day,current:live});
 issued.set(source,bound);return source;
}
/** Synthetic/injected interpretation or typed review, never a provider call. Baseline source, never a balance. */
export function reviewHeldCash(r:FounderTurnReadback,current:Current,origin:ServiceCashOrigin):HeldCashSource|null{
 if(typeof current!=="function"||!originOk(origin))return null;
 const w=heldCashWitness(r,origin);return w?issue(w.paise,w.confirmedOn,()=>current()&&w.live()&&current(),origin):null;
}
/** A separate deliberate answer in the specifically labelled business-cash question. No reuse of a narrative fragment. */
export function reviewManualHeldCash(raw:string,locale:ReviewLanguage,mark:Mark|null,meaning:"ownBusinessHeld"|"notHeld"|"",affirmed:boolean,current:Current,origin:ServiceCashOrigin):HeldCashSource|null{
 if(typeof raw!=="string"||!mark||mark.start!==0||mark.end!==raw.length||meaning!=="ownBusinessHeld"||affirmed!==true)return null;
 const checked=inspectLocalMarkedValue(raw,locale,mark,raw,"rupees");
 return checked.kind==="lexical"&&checked.paise!==null?issue(checked.paise,cashReviewDay(),current,origin):null;
}
export function heldCashIn(source:HeldCashSource|null,origin:ServiceCashOrigin):boolean{
 if(!source||!originOk(origin))return false;
 const binding=issued.get(source);return !!binding&&matching(binding,origin)&&source.current();
}
/** Only the founder's current earmark for THIS confirmed one-job or one-session quote;
 * not an allocation, transfer or claim that money will still be held another day. */
export function adoptHeldCash(source:HeldCashSource|null,scope:ServiceCashScope,earmarked:boolean,scopeCurrent:Current):ServiceCashGrant|null{
 if(earmarked!==true||!source||!scopeOk(scope)||typeof scopeCurrent!=="function"||!heldCashIn(source,scope))return null;
 const bound=Object.freeze({...scope}),money=Object.freeze({paise:source.paise,confirmedOn:source.confirmedOn});
 const current=once(()=>equal(scope,bound)&&scopeOk(bound)&&heldCashIn(source,bound)&&scopeCurrent()&&source.current()&&scopeCurrent());
 if(!current())return null;
 const token=Object.freeze({kind:"earmarked_service_trial_cash" as const});grants.set(token,{bound,money,current});return token;
}
export function heldCashFor(grant:ServiceCashGrant|null,scope:ServiceCashScope):Money|null{
 if(!grant||!scopeOk(scope))return null;
 const g=grants.get(grant);return g&&equal(scope,g.bound)&&g.current()?g.money:null;
}
