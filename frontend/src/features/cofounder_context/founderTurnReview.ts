/** Private local proposal REVIEW only. No provider, transport, storage or action. */
import { exactNumber, numberLimits } from "../../i18n/localNumbers.ts";
import {
  inspectLocalMarkedValue, isReviewLanguage, openLocalReview, readClosedReviewRecord,
  type Mark, type Prompt, type ReviewLanguage,
} from "./review.ts";

export const founderTurnRoles = Object.freeze({
  money: Object.freeze(["budget_cap","available_cash","cost_quote","receivable","expected_revenue","unknown"] as const),
  place: Object.freeze(["work","source","sell","delivery","unknown"] as const),
  skill: Object.freeze(["skill","education","experience","unknown"] as const),
  time: Object.freeze(["available_time","required_time","deadline","unknown"] as const),
  asset: Object.freeze(["tool","material","help","unknown"] as const),
  customer: Object.freeze(["current_customer","potential_customer","buyer_observation","unknown"] as const),
  idea: Object.freeze(["business_idea","unknown"] as const),
} as const);
export type ClaimKind = keyof typeof founderTurnRoles;
export type ClaimRole = typeof founderTurnRoles[ClaimKind][number];
export type FounderTurnPrompt = Prompt | "skill" | "time" | "assets" | "customer" | "intent";
export type FounderTurnLease = Readonly<object>;
export type FounderTurnItemToken = Readonly<object>;
export type FounderTurnRequest = Readonly<{version:1;lease:FounderTurnLease;locale:ReviewLanguage}>;
type Anchor = Readonly<{mark:Mark;literal:string}>;
export type FounderTurnMarkSuggestion = Anchor;
export type FounderTurnItem = Readonly<Anchor & {
  token: FounderTurnItemToken; kind:ClaimKind; role:ClaimRole; earlier:Anchor|null;
}>;
export type FounderTurnCheck =
  | Readonly<{kind:"hold";ask:FounderTurnPrompt}>
  | Readonly<{kind:"markWords";suggestions:readonly FounderTurnMarkSuggestion[]}>
  | Readonly<{kind:"needsReview";items:readonly FounderTurnItem[];
      suggestions:readonly FounderTurnMarkSuggestion[];heldCount:number}>;
type FounderTurnValue = Readonly<{paise:number}> | Readonly<{minutes:number}> | null;
export type FounderTurnReadback = Readonly<{
  kind:"readback";role:ClaimRole;literal:string;value:FounderTurnValue;replaced:boolean;
}>;
export type FounderTurnChoice = Readonly<{
  role:ClaimRole;meaning:"ownCurrent";affirmed:true;unit:"minutes"|"hours"|null;
  earlierMark:Mark|null;replacementAffirmed:boolean;
}>;
const statuses=["current","negated","quoted","hypothetical","superseded","unknown"] as const;
const scripts=["en","native_te","native_hi","roman_te","roman_hi","mixed","unknown"] as const;
const intents=["critique","discover","operate","clarify"] as const;
const resolutions=["propose_review","clarify"] as const;
const prompts=["oneDetail","businessLink","markWords","role","ownMeaning","place","rupees",
  "replacement","skill","time","assets","customer","intent"] as const;
const feasibility=["yes","no","unknown"] as const;
const friction=["founder_reported_current","hypothesis","unknown"] as const;
export const founderTurnLimits=Object.freeze({claims:8,maxLiteral:80,maxDurationMinutes:10080});
type ClaimStatus=typeof statuses[number];
type ClaimedValue = null | Readonly<{paise:string}> | Readonly<{min_paise:string;max_paise:string}> |
  Readonly<{minutes:string}> | Readonly<{min_minutes:string;max_minutes:string}>;
type Claim = Readonly<{kind:ClaimKind;role:ClaimRole;status:ClaimStatus;mark:Mark;
  literal:string;value:ClaimedValue;replaces:Mark|null}>;
type Reading = Readonly<{raw:string;locale:ReviewLanguage;current:()=>boolean}>;
type CheckedClaim=Readonly<{claim:Claim;anchor:Anchor;value:FounderTurnValue;unit:"minutes"|"hours"|null}>;
type IssuedItem=Readonly<{current:CheckedClaim;previous:CheckedClaim|null}>;
export type FounderReviewOrigin=Readonly<{owner:object;business:object;contextVisit:object}>;
type Visit={openedOn:string;origin:FounderReviewOrigin|null;reading:Reading;requested:boolean;checked:boolean;items:Map<FounderTurnItemToken,IssuedItem>};

const is=<T extends readonly string[]>(values:T,value:unknown): value is T[number] =>
  typeof value==="string" && values.some(v=>v===value);
const rec=readClosedReviewRecord;
const hold=(ask:FounderTurnPrompt):FounderTurnCheck=>Object.freeze({kind:"hold",ask});
const ask=(prompt:FounderTurnPrompt)=>Object.freeze({kind:"ask" as const,ask:prompt});
const isObject=(v:unknown):v is object=>typeof v==="object"&&v!==null;
const markOnly=(m:Mark):Mark=>Object.freeze({start:m.start,end:m.end});
const sameMark=(a:Mark,b:Mark)=>a.start===b.start&&a.end===b.end;
const overlap=(a:Mark,b:Mark)=>a.start<b.end&&b.start<a.end;
function parseMark(raw:string,value:unknown):Mark|null {
  const d=rec(value,["start","end"]);
  if (!d || typeof d.start!=="number" || typeof d.end!=="number" ||
      !Number.isSafeInteger(d.start)||!Number.isSafeInteger(d.end) ||
      d.start<0||d.end<=d.start||d.end>raw.length||d.end-d.start>founderTurnLimits.maxLiteral) return null;
  return markOnly({start:d.start,end:d.end});
}
function ownArray(value:unknown):unknown[]|null {
  try {
    if (!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype) return null;
    const length=Object.getOwnPropertyDescriptor(value,"length")?.value;
    if (!Number.isSafeInteger(length)||length<0||length>founderTurnLimits.claims) return null;
    const keys=Reflect.ownKeys(value);
    if (keys.length!==length+1||keys.some(k=>typeof k!=="string"||
        (k!=="length"&&!/^(0|[1-9][0-9]*)$/.test(k)))) return null;
    const a:unknown[]=[];
    for(let i=0;i<length;i++){
      const d=Object.getOwnPropertyDescriptor(value,String(i));
      if(!d||!Object.hasOwn(d,"value"))return null;
      a.push(d.value);
    }
    return a;
  }catch{return null;}
}
const kindOk=(v:unknown):v is ClaimKind=>typeof v==="string"&&Object.hasOwn(founderTurnRoles,v);
const roleOk=(kind:ClaimKind,v:unknown):v is ClaimRole=>
  typeof v==="string"&&(founderTurnRoles[kind] as readonly string[]).includes(v);
const exactDigits=(v:unknown,max:number):v is string=>
  typeof v==="string"&&/^(0|[1-9][0-9]{0,8})$/.test(v)&&Number(v)<=max;
function parseValue(kind:ClaimKind,value:unknown):ClaimedValue|undefined {
  if(value===null)return null;
  if(kind==="money"){
    const v=rec(value,["paise"]);
    if(v&&exactDigits(v.paise,numberLimits.maxPaise))return Object.freeze({paise:v.paise});
    const r=rec(value,["min_paise","max_paise"]);
    if(r&&exactDigits(r.min_paise,numberLimits.maxPaise)&&exactDigits(r.max_paise,numberLimits.maxPaise)&&
       Number(r.min_paise)<=Number(r.max_paise))return Object.freeze({min_paise:r.min_paise,max_paise:r.max_paise});
  }
  if(kind==="time"){
    const v=rec(value,["minutes"]);
    if(v&&exactDigits(v.minutes,founderTurnLimits.maxDurationMinutes))return Object.freeze({minutes:v.minutes});
    const r=rec(value,["min_minutes","max_minutes"]);
    if(r&&exactDigits(r.min_minutes,founderTurnLimits.maxDurationMinutes)&&exactDigits(r.max_minutes,founderTurnLimits.maxDurationMinutes)&&
       Number(r.min_minutes)<=Number(r.max_minutes))return Object.freeze({min_minutes:r.min_minutes,max_minutes:r.max_minutes});
  }
  return undefined;
}
function parseClaim(raw:string,value:unknown):Claim|null {
  const d=rec(value,["kind","role","status","span","literal","value","replaces"]);
  if(!d||!kindOk(d.kind)||!roleOk(d.kind,d.role)||!is(statuses,d.status)||
      typeof d.literal!=="string"||!d.literal.trim()||d.literal!==d.literal.trim()||
      d.literal.length>founderTurnLimits.maxLiteral)return null;
  const mark=parseMark(raw,d.span);
  const replaces=d.replaces===null?null:parseMark(raw,d.replaces);
  const v=parseValue(d.kind,d.value);
  if(!mark||(d.replaces!==null&&!replaces)||v===undefined)return null;
  return Object.freeze({kind:d.kind,role:d.role,status:d.status,mark,literal:d.literal,value:v,replaces});
}
function validV2(reading:Reading,v:unknown,intent:typeof intents[number]):boolean {
  if(v===null)return true;
  if(intent!=="critique")return false;
  const d=rec(v,["friction","buyer_conversation","observe_current_process",
    "friction_span","buyer_conversation_span","observe_current_process_span"]);
  if(!d||!is(friction,d.friction)||!is(feasibility,d.buyer_conversation)||
      !is(feasibility,d.observe_current_process))return false;
  // Unknown iff no reference; each known answer requires an exact local
  // whole lexical span. This is structural compatibility, not V2 authority.
  // Even a compatible packet never transfers intent/feasibility to a route.
  return [["friction","friction_span"],["buyer_conversation","buyer_conversation_span"],
    ["observe_current_process","observe_current_process_span"]].every(([field,ref])=>{
    const unknown=d[field]==="unknown";
    if(unknown!==(d[ref]===null))return false;
    if(unknown)return true;
    const mark=parseMark(reading.raw,d[ref]);
    if(!mark)return false;
    return inspectLocalMarkedValue(reading.raw,reading.locale,mark,
      reading.raw.slice(mark.start,mark.end),"text").kind==="lexical";
  });
}

const minuteUnits=["min","mins","minute","minutes","నిమిషం","నిమిషాలు","నిమిష","మినిట్","మినిట్స్","nimisham","nimishalu","nimisha","मिनट","minute"] as const;
const hourUnits=["hr","hrs","hour","hours","గంట","గంటలు","గంటల","ganta","gantalu","gantala","घंटा","घंटे","ghanta","ghante","ghantey"] as const;
function duration(reading:Reading,anchor:Anchor):{minutes:number;unit:"minutes"|"hours"}|null {
  // Explicit whole numeral and literal unit, no decimal/range/relative date,
  // multipliers or conversion of an unmarked prefix. No semantic inference.
  const match=/^(\p{Nd}+) +([\p{L}\p{M}]+)$/u.exec(anchor.literal);
  if(!match)return null;
  const unitText=match[2].toLowerCase();
  const unit=is(minuteUnits,unitText)?"minutes":is(hourUnits,unitText)?"hours":null;
  if(!unit)return null;
  const left=reading.raw.slice(0,anchor.mark.start).normalize("NFKC");
  const right=reading.raw.slice(anchor.mark.end).normalize("NFKC");
  if(/(?:[\p{N}\p{Sc}\p{Dash_Punctuation}+−±∓*/][\p{White_Space}\p{Cf}]*|(?:\b(?:in|within|after|before|by|to|or|se|tak|nundi|varaku|about|around|approximately|roughly|half)\b|(?:में|तक|से|बाद|पहले|करीब|लगभग|లో|తర్వాత|ముందు|నుండి|వరకు|సుమారు|దాదాపు))[\p{White_Space}\p{Cf}]+)$/iu.test(left))return null;
  if(/^[\p{White_Space}\p{Cf}]*(?:[\p{N}\p{Sc}\p{Dash_Punctuation}+−±∓*/%]|(?:\b(?:to|or|ago|later|from now|se|tak|ke baad|nundi|varaku|approximately|around|roughly)\b|(?:में|तक|से|बाद|पहले|करीब|लगभग|లో|తర్వాత|ముందు|నుండి|వరకు|సుమారు|దాదాపు))(?=[\p{White_Space}\p{Cf}]|$))/iu.test(right))return null;
  if(/\p{Nd}+[\p{White_Space}\p{Cf}]*[.,:][\p{White_Space}\p{Cf}]*$/u.test(left) ||
     /^[\p{White_Space}\p{Cf}]*(?:(?:[,;:]|\band\b|और|మరియు)[\p{White_Space}\p{Cf}]*)\p{Nd}/iu.test(right))return null;
  // Do not treat a trailing component of a compound duration as the whole.
  if(/\p{Nd}+ +[\p{L}\p{M}]+[\p{White_Space}\p{Cf}]+$/u.test(left))return null;
  // Existing exact locale digit parser, with integer-only shape above. Its
  // paise-scaled lexical result is divided exactly; no monetary inference.
  const n=exactNumber({locale:reading.locale,text:match[1]},"rupees");
  if(n.status!=="ok"||n.value%100!==0)return null;
  const minutes=(n.value/100)*(unit==="hours"?60:1);
  if(!Number.isSafeInteger(minutes)||minutes<0||minutes>founderTurnLimits.maxDurationMinutes)return null;
  return {minutes,unit};
}

function adjacentHold(raw:string,mark:Mark,literal:string,money:boolean):boolean{
  const left=raw.slice(0,mark.start).normalize("NFKC");
  const right=raw.slice(mark.end).normalize("NFKC");
  // These are bounded local denial/uncertainty cues, not a language detector
  // or a translation. A model's literal mark cannot turn "₹1200 kadhu" into
  // current cash merely because a common Roman spelling was not enumerated.
  if(/^(?:unknown|not sure|nahi|nahin|kadu|kadhu|kaadu|kaadhu|ledu|ledhu|leedu|vaddu|vaddhu|oddu|telidu|teliyadu|pata nahi|pata nahin|avunu|avnu|telusu|tlusu|yes|haan|han|తెలియదు|లేదు|కాదు|అవును|पता नहीं|नहीं|हाँ)$/iu.test(literal.trim()))return true;
  // A money mark may be followed by one currency/cash noun before the
  // denial, or preceded by "no cash,". Do not scan past a clause boundary
  // or a different object (e.g. "₹1200 but no loan").
  if(money){
    const noun="(?:cash|money|funds|savings|rupees?|rupaye|rupayalu|rupaya|dabbu|dabbulu|paise|paisa|డబ్బు|డబ్బులు|రూపాయి|రూపాయలు|రూపాయల|नकद|पैसे|पैसा|रुपये|रुपए|रुपया)";
    const denial="(?:no|not|never|nahi|nahin|kadu|kadhu|kaadu|kaadhu|ledu|ledhu|leedu|vaddu|vaddhu|oddu|नहीं|नहिं|కాదు|లేదు|వద్దు)";
    const sep="[\\p{White_Space}\\p{Cf}]+";
    const boundary="(?=[\\p{White_Space}\\p{Cf}\\p{P}]|$)";
    const comma="[\\p{White_Space}\\p{Cf}]*,[\\p{White_Space}\\p{Cf}]*";
    // Negative comma before the marked value is not an independently
    // affirmed correction. The next linked mark still requires its own
    // positive wording and replacement confirmation.
    if(new RegExp("(?:^|[^\\p{L}\\p{M}])"+denial+"(?:(?:"+sep+")"+noun+"){0,2}(?:"+sep+"|"+comma+")$","iu").test(left) ||
       new RegExp("^"+sep+"(?:"+noun+sep+"){1,2}"+denial+boundary,"iu").test(right))return true;
  }
  const rightOwn=money&&/^[\p{White_Space}\p{Cf}]*,[\p{White_Space}\p{Cf}]*(?:no|not|nahi|nahin)\s+(?:loan|loans|udhaar|karz|debt)\b/iu.test(right)?"":right;
  return /(?:\b(?:no|not|never|maybe|perhaps|hypothetical|about|roughly|approximately|nahi|nahin|kadu|kadhu|kaadu|kaadhu|ledu|ledhu|leedu|vaddu|vaddhu|oddu|telidu|teliyadu|pata nahi|pata nahin|(?:do not|don't|don’t|did not|didn't|didn’t) (?:have|hold|own)|(?:nahi|nahin) (?:hai|hain))\b|(?:नहीं है|नहीं हैं|नहीं|शायद|लगभग|కాదు|కాదని|లేదు|వద్దు|తెలియదు|బహుశా|సుమారు))[\p{White_Space}\p{Cf}]+$/iu.test(left) ||
    /^(?:[\p{White_Space}\p{Cf}]+|[\p{White_Space}\p{Cf}]*,[\p{White_Space}\p{Cf}]*)(?:\b(?:no|not|nahi|nahin|kadu|kadhu|kaadu|kaadhu|ledu|ledhu|leedu|vaddu|vaddhu|oddu|telidu|teliyadu|pata nahi|pata nahin|maybe|approximately|roughly)\b|(?:नहीं|शायद|लगभग|కాదు|కాదని|లేదు|వద్దు|తెలియదు|బహుశా|సుమారు))(?=[\p{White_Space}\p{Cf}\p{P}]|$)/iu.test(rightOwn);
}
function checkValue(reading:Reading,claim:Claim,mark:Mark):CheckedClaim|null {
  if(claim.role==="unknown"||claim.role==="deadline"||(claim.status==="current"&&adjacentHold(reading.raw,mark,claim.literal,claim.kind==="money")))return null;
  const kind=claim.kind==="money"?"rupees":claim.kind==="place"?"place":"text";
  const lexical=inspectLocalMarkedValue(reading.raw,reading.locale,mark,claim.literal,kind);
  if(lexical.kind!=="lexical")return null;
  const anchor:Anchor=Object.freeze({mark:markOnly(mark),literal:lexical.span.literal});
  let value:FounderTurnValue=null;
  let unit:"minutes"|"hours"|null=null;
  if(claim.kind==="money"){
    if(lexical.paise===null||!claim.value||!("paise" in claim.value)||
        claim.value.paise!==String(lexical.paise))return null;
    value=Object.freeze({paise:lexical.paise});
  } else if(claim.kind==="time"){
    const d=duration(reading,anchor);
    if(!d||!claim.value||!("minutes" in claim.value)||claim.value.minutes!==String(d.minutes))return null;
    unit=d.unit;value=Object.freeze({minutes:d.minutes});
  } else if(claim.value!==null)return null;
  return Object.freeze({claim,anchor,value,unit});
}
function uniqueMark(raw:string,literal:string):Mark|null {
  const start=raw.indexOf(literal);
  if(start<0||raw.indexOf(literal,start+1)>=0)return null; // Includes overlapping occurrences.
  return markOnly({start,end:start+literal.length});
}
function sameValue(a:CheckedClaim,b:CheckedClaim):boolean {
  if(a.value===null||b.value===null)return a.anchor.literal===b.anchor.literal;
  if("paise" in a.value&&"paise" in b.value)return a.value.paise===b.value.paise;
  if("minutes" in a.value&&"minutes" in b.value)return a.value.minutes===b.value.minutes;
  return false;
}
function current(reading:Reading):boolean{
  try{return reading.current()===true;}catch{return false;}
}

/** Lease-bound local check. A candidate is never an affirmed fact. The caller
 * may supply a synthetic fixture envelope; no production adapter is installed.
 * Opaque object identity is local lifetime control, not authentication. */
// Only a genuine, currently live local reviewer readback may be offered downstream.
// Never retain raw text in the new time capability.
type PersonalWitness=Readonly<{origin:FounderReviewOrigin;minutes:number;live:()=>boolean}>;
const personalTimeSources=new WeakMap<FounderTurnReadback,PersonalWitness>();
export function personalAvailabilityWitness(r:FounderTurnReadback,origin:FounderReviewOrigin):Readonly<{minutes:number;live:()=>boolean}>|null{
 const witness=personalTimeSources.get(r);
 if(!witness||!origin||origin.owner!==witness.origin.owner||origin.business!==witness.origin.business||
    origin.contextVisit!==witness.origin.contextVisit||!witness.live())return null;
 return Object.freeze({minutes:witness.minutes,live:witness.live});
}
export function standaloneDurationMinutes(raw:string,locale:ReviewLanguage,mark:Mark):number|null{
 if(typeof raw!=="string"||!isReviewLanguage(locale)||!raw||raw.length>64)return null;
 const m=parseMark(raw,mark);if(!m||m.start!==0||m.end!==raw.length)return null;
 return duration({raw,locale,current:()=>true},{mark:m,literal:raw})?.minutes??null;
}
function directlyStatedAvailability(raw:string,m:Mark):boolean{
 const frame=(raw.slice(0,m.start)+"{minutes}"+raw.slice(m.end)).trim().replace(/[.।]$/u,"").trim().toLowerCase();
 return ["{minutes}","i have {minutes} free","i can spare {minutes}","i have {minutes} free for this trial",
  "నాకు {minutes} ఖాళీ సమయం ఉంది","naaku {minutes} khaali samayam undi",
  "मेरे पास {minutes} खाली समय है","mere paas {minutes} khaali samay hai"].includes(frame);
}

// Local dated witness only: the originating review owns the correspondence between a marked
// amount and these explicit words. Role labels from a proposal cannot create funds.
import {cashReviewDay} from "./cash-review-day.ts";
export {cashReviewDay} from "./cash-review-day.ts";
type MoneyWitness=Readonly<{origin:FounderReviewOrigin;paise:number;confirmedOn:string;live:()=>boolean}>;
const currentBusinessCash=new WeakMap<FounderTurnReadback,MoneyWitness>();
export function heldCashWitness(r:FounderTurnReadback,origin:FounderReviewOrigin):Readonly<{paise:number;confirmedOn:string;live:()=>boolean}>|null{
 const w=currentBusinessCash.get(r);
 return w&&origin&&w.origin.owner===origin.owner&&w.origin.business===origin.business&&w.origin.contextVisit===origin.contextVisit&&w.confirmedOn===cashReviewDay()&&w.live()
  ? Object.freeze({paise:w.paise,confirmedOn:w.confirmedOn,live:w.live}):null;
}
function directlyStatedHeldCash(raw:string,m:Mark):boolean{
 const frame=(raw.slice(0,m.start)+"{amount}"+raw.slice(m.end)).trim().replace(/[.।]$/u,"").trim().toLowerCase();
 return ["i have {amount} in business cash now","i have {amount} in hand for my business",
  "నా వ్యాపారం కోసం ఇప్పుడు నా దగ్గర {amount} ఉన్నాయి","naa vyaparam kosam ippudu naa daggara {amount} unnayi",
  "मेरे कारोबार के लिए अभी मेरे पास {amount} नकद हैं","mere karobaar ke liye abhi mere paas {amount} nakad hain"].includes(frame);
}

export function createFounderTurnReviewer(){
  const issued=new WeakMap<FounderTurnLease,Visit>();
  function open(raw:string,locale:ReviewLanguage,isCurrent:()=>boolean,origin?:FounderReviewOrigin):FounderTurnLease|null{
    if(typeof isCurrent!=="function"||!isReviewLanguage(locale))return null;
    const gate=openLocalReview(raw,locale,null);
    const reading=Object.freeze({raw,locale,current:isCurrent});
    if(gate.kind!=="ready"||gate.ask==="businessLink"||!current(reading))return null;
    const lease=Object.freeze({});
    const supplied=origin&&isObject(origin.owner)&&isObject(origin.business)&&isObject(origin.contextVisit)?Object.freeze({owner:origin.owner,business:origin.business,contextVisit:origin.contextVisit}):null;
    issued.set(lease,{openedOn:cashReviewDay(),origin:supplied,reading,requested:false,checked:false,items:new Map()});
    return lease;
  }
  function retire(lease:unknown){
    if(isObject(lease))issued.delete(lease);
  }
  function live(lease:unknown):Visit|null{
    if(!isObject(lease))return null;
    const visit=issued.get(lease);
    if(!visit)return null;
    if(!current(visit.reading)){retire(lease);return null;}
    return visit;
  }
  function request(lease:unknown):FounderTurnRequest|null{
    const visit=live(lease);
    if(!visit||visit.requested||visit.checked||!isObject(lease))return null;
    visit.requested=true;
    return Object.freeze({version:1,lease,locale:visit.reading.locale});
  }
  function check(lease:unknown,proposal:unknown):FounderTurnCheck{
    const visit=live(lease);
    if(!visit||visit.checked||!isObject(lease))return hold("markWords");
    if(!visit.requested){retire(lease);return hold("markWords");}
    visit.checked=true;
    const envelope=rec(proposal,["version","lease","candidate"]);
    if(!envelope||envelope.version!==1||envelope.lease!==lease)return hold("markWords");
    const p=rec(envelope.candidate,["id","script","intent","resolution","claims","clarification","v2","evidence","action_authorized"]);
    if(!p||typeof p.id!=="string"||!(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/u.test(p.id))||
        !is(scripts,p.script)||!is(intents,p.intent)||!is(resolutions,p.resolution)||
        (p.clarification!==null&&!is(prompts,p.clarification))||
        ((p.resolution==="propose_review")!==(p.clarification===null))||
        (p.intent==="clarify"&&p.resolution==="propose_review")||p.evidence!=="noneAdmitted"||
        p.action_authorized!==false||!validV2(visit.reading,p.v2,p.intent))return hold("oneDetail");
    const list=ownArray(p.claims);
    if(!list)return hold("oneDetail");
    const parsed=list.map(x=>parseClaim(visit.reading.raw,x));
    if(parsed.some(x=>!x))return hold("markWords");
    const claims=parsed as Claim[];
    if(!current(visit.reading)){retire(lease);return hold("markWords");}
    if(p.resolution==="clarify")return hold(p.clarification===null?"oneDetail":p.clarification as FounderTurnPrompt);
    // Ambiguous exact same/overlapping anchors are not simultaneously assigned
    // authority; no resolution by pronoun, locale, or inferred role.
    const exact=claims.filter(c=>visit.reading.raw.slice(c.mark.start,c.mark.end)===c.literal);
    if(exact.some((c,i)=>exact.slice(i+1).some(d=>overlap(c.mark,d.mark))))return hold("markWords");
    const items:FounderTurnItem[]=[];
    const suggestions:FounderTurnMarkSuggestion[]=[];
    let heldCount=0;
    for(const claim of claims){
      if(claim.status!=="current"||claim.role==="unknown"||claim.role==="deadline"){
        heldCount++;continue;
      }
      if(claims.filter(c=>c.status==="current"&&c.kind===claim.kind&&c.role===claim.role).length!==1){
        heldCount++;continue;
      }
      const checked=checkValue(visit.reading,claim,claim.mark);
      if(!checked){
        // Offset repair is only a human mark-words suggestion, never a token
        // or readback. Don't suggest a correction's reconstructed relation.
        if(claim.replaces===null&&visit.reading.raw.slice(claim.mark.start,claim.mark.end)!==claim.literal){
          const suggested=uniqueMark(visit.reading.raw,claim.literal);
          const safe=suggested&&!exact.some(other=>other!==claim&&overlap(other.mark,suggested))?checkValue(visit.reading,claim,suggested):null;
          if(safe&&!suggestions.some(s=>sameMark(s.mark,safe.anchor.mark)))suggestions.push(safe.anchor);
        }
        heldCount++;continue;
      }
      let previous:CheckedClaim|null=null;
      if(claim.replaces){
        const olds=claims.filter(c=>sameMark(c.mark,claim.replaces!));
        const sameRoleOld=claims.filter(c=>c.status==="superseded"&&c.kind===claim.kind&&c.role===claim.role);
        const old=olds.length===1&&sameRoleOld.length===1?olds[0]:null;
        if(!old||old.status!=="superseded"||old.kind!==claim.kind||old.role!==claim.role||
            old.replaces!==null||old.mark.end>claim.mark.start){heldCount++;continue;}
        previous=checkValue(visit.reading,old,old.mark);
        if(!previous||sameValue(previous,checked)){heldCount++;continue;}
      } else if(claims.some(c=>c.status==="superseded"&&c.kind===claim.kind&&c.role===claim.role)){
        // A later positive-looking value must explicitly link to the earlier
        // same-role superseded source, not silently omit a correction.
        heldCount++;continue;
      }
      const token=Object.freeze({});
      visit.items.set(token,Object.freeze({current:checked,previous}));
      items.push(Object.freeze({token,kind:claim.kind,role:claim.role,...checked.anchor,earlier:previous?.anchor??null}));
    }
    if(!current(visit.reading)){retire(lease);return hold("markWords");}
    const frozenSuggestions=Object.freeze(suggestions);
    if(items.length)return Object.freeze({kind:"needsReview",items:Object.freeze(items),suggestions:frozenSuggestions,heldCount});
    if(suggestions.length)return Object.freeze({kind:"markWords",suggestions:frozenSuggestions});
    return hold(p.clarification===null?"oneDetail":p.clarification as FounderTurnPrompt);
  }
  function confirm(lease:unknown,itemToken:unknown,liveMark:unknown,choice:unknown):FounderTurnReadback|Readonly<{kind:"ask";ask:FounderTurnPrompt}>{
    const visit=live(lease);
    if(!visit||!isObject(itemToken))return ask("markWords");
    const item=visit.items.get(itemToken);
    if(!item)return ask("markWords");
    visit.items.delete(itemToken); // Exactly one deliberate choice even if held.
    const mark=parseMark(visit.reading.raw,liveMark);
    if(!mark||!sameMark(mark,item.current.anchor.mark))return ask("markWords");
    const d=rec(choice,["role","meaning","affirmed","unit","earlierMark","replacementAffirmed"]);
    if(!d)return ask("oneDetail");
    if(d.role!==item.current.claim.role)return ask("role");
    if(d.meaning!=="ownCurrent"||d.affirmed!==true)return ask("ownMeaning");
    if(d.unit!==item.current.unit)return ask("time");
    if(item.previous){
      const earlier=parseMark(visit.reading.raw,d.earlierMark);
      if(!earlier||!sameMark(earlier,item.previous.anchor.mark)||d.replacementAffirmed!==true)return ask("replacement");
    }else if(d.earlierMark!==null||d.replacementAffirmed!==false)return ask("replacement");
    // Recompute from the exact same source, not a candidate-provided scalar.
    const checked=checkValue(visit.reading,item.current.claim,mark);
    if(!checked||!current(visit.reading)){retire(lease);return ask("markWords");}
    const readback:FounderTurnReadback=Object.freeze({kind:"readback",role:checked.claim.role,literal:checked.anchor.literal,
      value:checked.value,replaced:item.previous!==null});
    if(visit.origin&&checked.claim.role==="available_time"&&checked.value&&"minutes" in checked.value&&directlyStatedAvailability(visit.reading.raw,mark))
      personalTimeSources.set(readback,Object.freeze({origin:visit.origin,minutes:checked.value.minutes,live:()=>!!live(lease)}));
    if(visit.origin&&visit.openedOn===cashReviewDay()&&checked.claim.role==="available_cash"&&checked.value&&"paise" in checked.value&&directlyStatedHeldCash(visit.reading.raw,mark))
      currentBusinessCash.set(readback,Object.freeze({origin:visit.origin,paise:checked.value.paise,confirmedOn:visit.openedOn,live:()=>!!live(lease)}));
    return readback;
  }
  return Object.freeze({open,request,check,confirm,retire});
}

export const localFounderTurnReviewer=createFounderTurnReviewer();
