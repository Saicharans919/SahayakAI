import {personalAvailabilityWitness,standaloneDurationMinutes,type FounderTurnReadback} from "./founderTurnReview";
import type {Mark,ReviewLanguage} from "./review";
import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
export type AvailabilitySource=Readonly<{kind:"reviewed_personal_available_minutes";minutes:number;current:()=>boolean}>;
export type AvailabilityOrigin=Readonly<{owner:object;business:object;contextVisit:object}>;
export type DatedTrialScope=AvailabilityOrigin&Readonly<{visit:object;revision:object;day:string;mode:"discover"|"critique"|"operate"}>;
export type DatedAvailability=Readonly<{kind:"dated_personal_availability";minutes:number}>;
const sources=new WeakMap<AvailabilitySource,AvailabilityOrigin>(),links=new WeakMap<DatedAvailability,Readonly<{scope:DatedTrialScope;live:()=>boolean}>>();
const limit=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0&&n<=1440;
const safe=(check:()=>boolean)=>{try{return check()===true;}catch{return false;}};
const onceLost=(check:()=>boolean)=>{let valid=true;return ()=>valid&&(valid=safe(check));};
function issue(minutes:unknown,check:()=>boolean,origin:AvailabilityOrigin):AvailabilitySource|null{
 if(!limit(minutes)||typeof check!=="function"||!validOrigin(origin))return null;
 const snapshot=Object.freeze({owner:origin.owner,business:origin.business,contextVisit:origin.contextVisit});
 const current=onceLost(()=>sameOrigin(origin,snapshot)&&check());if(!current())return null;
 const source=Object.freeze({kind:"reviewed_personal_available_minutes" as const,minutes,current});sources.set(source,snapshot);return source;
}
export function reviewAvailability(readback:FounderTurnReadback,current:()=>boolean,origin:AvailabilityOrigin):AvailabilitySource|null{
 if(typeof current!=="function")return null;
 const witness=personalAvailabilityWitness(readback,origin);
 return witness?issue(witness.minutes,()=>current()&&witness.live()&&current(),origin):null;
}
export function reviewManualAvailability(raw:string,locale:ReviewLanguage,mark:Mark|null,meaning:"ownCurrent"|"notCurrent"|"",affirmed:boolean,current:()=>boolean,origin:AvailabilityOrigin):AvailabilitySource|null{
 if(!mark||meaning!=="ownCurrent"||affirmed!==true)return null;
 return issue(standaloneDurationMinutes(raw,locale,mark),current,origin);
}
const object=(v:unknown)=>v!==null&&typeof v==="object"&&!Array.isArray(v);
// Only the selected discovery trial has an exact, privately bound venture subject today.
// Do not project this onto an account-wide operating order or an unscoped idea.
const validOrigin=(s:AvailabilityOrigin)=>!!s&&object(s.owner)&&object(s.business)&&object(s.contextVisit);
const sameOrigin=(a:AvailabilityOrigin,b:AvailabilityOrigin)=>a.owner===b.owner&&a.business===b.business&&a.contextVisit===b.contextVisit;
export function sourceAvailableIn(source:AvailabilitySource,origin:AvailabilityOrigin):boolean{
 const issuing=sources.get(source);return !!issuing&&validOrigin(origin)&&sameOrigin(issuing,origin)&&source.current();
}
const key=(s:DatedTrialScope)=>validOrigin(s)&&object(s.visit)&&object(s.revision)&&
 s.mode==="discover"&&!!recordedCivilDay(s.day);
function today(){const p=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
 const v=(t:string)=>p.find(e=>e.type===t)?.value??"";return v("year")+"-"+v("month")+"-"+v("day");}
const same=(a:DatedTrialScope,b:DatedTrialScope)=>sameOrigin(a,b)&&a.visit===b.visit&&a.revision===b.revision&&a.day===b.day&&a.mode===b.mode;
export function adoptAvailability(source:AvailabilitySource,scope:DatedTrialScope,confirmed:boolean,scopeCurrent:()=>boolean):DatedAvailability|null{
 if(!sourceAvailableIn(source,scope)||confirmed!==true||!key(scope)||typeof scopeCurrent!=="function")return null;
 const binding=Object.freeze({...scope}),live=onceLost(()=>source.current()&&scopeCurrent()&&same(binding,scope)&&binding.day>=today()&&source.current()&&scopeCurrent());
 if(!live())return null;
 const out=Object.freeze({kind:"dated_personal_availability" as const,minutes:source.minutes});links.set(out,{scope:binding,live});return out;
}
/** Upper bound only. Sufficient total minutes cannot establish a common uninterrupted working slot. */
export function availableMinutesFor(adopted:DatedAvailability|null,scope:DatedTrialScope):number|null{
 if(!adopted||!key(scope))return null;
 const r=links.get(adopted);return r&&same(r.scope,scope)&&r.live()?adopted.minutes:null;
}
