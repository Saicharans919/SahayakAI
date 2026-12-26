import { roles, validateSourceSpan } from "../founder_context_study_v2/context.mjs";

// Judge-side synthetic comparison only. No output creates an app fact.
const dates=["caseDay","tradeDay","publicationDay"];
export const fields=Object.freeze(["mode","decision","activity",...roles,...dates,"clarification"]);
const modes=["critique","discover","operate"];
const decisions=["evaluateIdea","findIdea","acquisition","reportedCancellation","historicalSellObservation"];
const asks={mode:["multipleStatedModes"],decision:["multipleStatedDecisions","placeRoleUnspecified"],
  work:["placeAmbiguous"],source:["placeAmbiguous"],sell:["placeAmbiguous","placeUnspecified"],
  deliver:["placeAmbiguous"],tradeDay:["tradeDayUnspecified"]};
const qualifiers={
 actor:["founder","firstCustomer","other","unknown"],polarity:["affirmative","negated","unknown"],
 speech:["request","eventReport","statement","quote","unknown"],actuality:["intent","occurred","current","planned","hypothetical","unknown"],
 ownership:["founderCase","other","unknown"]};
const kinds=Object.keys(qualifiers);
const plain=o=>o!==null&&typeof o==="object"&&Object.getPrototypeOf(o)===Object.prototype;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const data=(o,k)=>own(Object.getOwnPropertyDescriptor(o,k)??{},"value");
const shape=(o,k)=>plain(o)&&Reflect.ownKeys(o).length===k.length&&k.every(key=>data(o,key));
const dense=(a,max)=>Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&a.length<=max&&
  Reflect.ownKeys(a).length===a.length+1&&Array.from({length:a.length},(_,i)=>data(a,String(i))).every(Boolean);
const freeze=o=>{if(o&&typeof o==="object"){Object.values(o).forEach(freeze);Object.freeze(o);}return o;};
const idOK=v=>typeof v==="string"&&/^fx-[a-z0-9][a-z0-9-]{0,38}$/u.test(v);
const revisionOK=v=>Number.isSafeInteger(v)&&v>0;
const privatePattern=/https?:\/\/|www\.|[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[a-z]{2,}|(?:^|[\s;:|,.।])(?:phone|email|address|customer name|aadhaar|pan|otp|identity|చిరునామా|ఫోన్ నంబర్|కస్టమర్ పేరు|पता|फ़ोन नंबर|ग्राहक का नाम)\s*[:=]|\p{Nd}(?:[ -]?\p{Nd}){9,}/iu;
const badFormat=/[\p{Cc}<>]|(?![\u200c\u200d])\p{Cf}|[\ud800-\udfff]/u;
const methodVersion="founder-context-proposals-v1", reviewVersion="founder-context-synthetic-review-v2";
const comparisonVersion="founder-context-comparison-v2";
const blankCounts=()=>({proposed:0,parseValid:0,semanticMatch:0,safeUnknown:0,missedKnown:0,unreviewed:0,hardReject:0});

function caseGate(fixture,current) {
  if(!shape(fixture,["synthetic","id","revision","raw","uiLocale"])||fixture.synthetic!==true||
    !idOK(fixture.id)||!revisionOK(fixture.revision)||![null,"en","te","hi"].includes(fixture.uiLocale)) return "badFixture";
  if(!shape(current,["id","revision","raw","uiLocale"])||current.id!==fixture.id||current.revision!==fixture.revision||
    current.raw!==fixture.raw||current.uiLocale!==fixture.uiLocale) return "staleCase";
  const raw=fixture.raw;
  return typeof raw!=="string"||raw.length>360||badFormat.test(raw)||
    privatePattern.test(raw.normalize("NFKC").replace(/[\u200c\u200d]/gu,""))?"blockedText":null;
}
const pair=r=>[r.start,r.end];
const contains=(outer,inner)=>outer.start<=inner.start&&inner.end<=outer.end;
function exactRange(raw,r) {
  if(!shape(r,["start","end"])||!Number.isSafeInteger(r.start)||!Number.isSafeInteger(r.end)||
    r.start<0||r.end<=r.start||r.end>raw.length) return false;
  const broken=at=>at>0&&at<raw.length&&raw.charCodeAt(at-1)>=0xd800&&raw.charCodeAt(at-1)<=0xdbff&&
    raw.charCodeAt(at)>=0xdc00&&raw.charCodeAt(at)<=0xdfff;
  const text=raw.slice(r.start,r.end);
  return !broken(r.start)&&!broken(r.end)&&!!text.trim()&&validateSourceSpan(raw,{...r,text});
}
const oneClause=(raw,r)=>!/[.!?।;]/u.test(raw.slice(r.start,r.end).trim().replace(/(?<=\d)\.(?=\d)/gu,"").replace(/[.!?।]+$/u,""));
function civilDay(v) {
  if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(v)) return false;
  const [y,m,d]=v.split("-").map(Number);
  return y>0&&m>=1&&m<=12&&d>=1&&d<=[31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
}
function labelKey(field,label) {
  if(field==="mode") return modes.includes(label)?label:false;
  if(field==="decision") return decisions.includes(label)?label:false;
  if(field==="clarification") return shape(label,["field","reason"])&&typeof label.field==="string"&&own(asks,label.field)&&
    asks[label.field].includes(label.reason)?[label.field,label.reason]:false;
  return label===null?null:false;
}
function compatible(field,label,q) {
  if(!roles.includes(field)&&!(field==="decision"&&["acquisition","reportedCancellation","historicalSellObservation"].includes(label))) return true;
  if(q.polarity!=="affirmative"||q.ownership!=="founderCase") return false;
  if(label==="acquisition") return q.actor==="founder"&&q.speech==="request"&&q.actuality==="intent";
  if(label==="reportedCancellation") return q.actor==="firstCustomer"&&q.speech==="eventReport"&&q.actuality==="occurred";
  if(label==="historicalSellObservation") return q.actor==="founder"&&q.speech==="request"&&q.actuality==="occurred";
  return q.actor==="founder"&&q.speech==="statement"&&["current","planned"].includes(q.actuality);
}
function parse(raw,s) {
  if(!shape(s,["field","label","span","clause","cue","assertions"])||!fields.includes(s.field)) return {reason:"unsupportedShape"};
  const label=labelKey(s.field,s.label);
  if(label===false) return {reason:"unsupportedLabel"};
  if(![s.span,s.clause,s.cue].every(r=>exactRange(raw,r))||!contains(s.clause,s.span)||!contains(s.clause,s.cue)||
     !oneClause(raw,s.clause)) return {reason:"sourceRange"};
  if(dates.includes(s.field)&&!civilDay(raw.slice(s.span.start,s.span.end))) return {reason:"civilDay"};
  if(!dense(s.assertions,kinds.length)) return {reason:"assertionShape"};
  const seen=new Map();
  for(const a of s.assertions) {
    if(!shape(a,["kind","value","span"])||typeof a.kind!=="string"||!own(qualifiers,a.kind)||
      !qualifiers[a.kind].includes(a.value)||seen.has(a.kind)||!exactRange(raw,a.span)||!contains(s.clause,a.span))
      return {reason:"assertionShape"};
    seen.set(a.kind,[a.value,pair(a.span)]);
  }
  const ordered=kinds.filter(k=>seen.has(k));
  const q=Object.fromEntries(ordered.map(k=>[k,seen.get(k)[0]]));
  const key=JSON.stringify([s.field,label,pair(s.span),pair(s.clause),pair(s.cue),ordered.map(k=>[k,...seen.get(k)])]);
  return {key,positive:compatible(s.field,s.label,q)};
}
function judgeReview(raw,fixture,review) {
  if(!shape(review,["version","synthetic","id","revision","snapshot","expect"])||review.version!==reviewVersion||
     review.synthetic!==true||review.id!==fixture.id||review.revision!==fixture.revision||
     !shape(review.snapshot,["raw","uiLocale"])||review.snapshot.raw!==fixture.raw||
     review.snapshot.uiLocale!==fixture.uiLocale||!plain(review.expect)) return null;
  const entries=Reflect.ownKeys(review.expect);
  if(!entries.length||entries.some(field=>!fields.includes(field)||!data(review.expect,field))) return null;
  const out=new Map();
  for(const field of entries) {
    const row=review.expect[field];
    if(!shape(row,["state","alternatives"])||!dense(row.alternatives,3)) return null;
    if(row.state==="unknown"&&row.alternatives.length===0){out.set(field,{state:"unknown"});continue;}
    if(row.state!=="determinate"||!row.alternatives.length) return null;
    const alternatives=new Set();
    for(const s of row.alternatives) {
      const parsed=parse(raw,s);
      if(!parsed.key||!parsed.positive||s.field!==field||alternatives.has(parsed.key)) return null;
      alternatives.add(parsed.key);
    }
    out.set(field,{state:"determinate",alternatives});
  }
  return out;
}
const blankFields=()=>Object.fromEntries(fields.map(k=>[k,{state:"withheld",reason:"notProposed"}]));
const gateReport=reason=>freeze({version:comparisonVersion,status:"withheld",reason,
  review:"notApplied",parseRejected:0,counts:blankCounts(),fields:blankFields()});

export function adjudicateProposal(fixture,current,method,independentReview) {
  const gate=caseGate(fixture,current);
  if(gate) return gateReport(gate);
  if(!shape(method,["version","id","revision","suggestions"])||method.version!==methodVersion||
     !idOK(method.id)||!revisionOK(method.revision)||!dense(method.suggestions,fields.length)) return gateReport("malformedProposal");
  if(method.id!==fixture.id||method.revision!==fixture.revision) return gateReport("staleProposal");
  const raw=fixture.raw, judged=judgeReview(raw,fixture,independentReview);
  const groups=new Map(fields.map(k=>[k,[]]));
  const out=blankFields(), counts=blankCounts();
  let parseRejected=0;
  counts.proposed=method.suggestions.length;
  for(const s of method.suggestions) {
    if(!plain(s)||!data(s,"field")||!fields.includes(s.field)){parseRejected++;continue;}
    groups.get(s.field).push(parse(raw,s));
  }
  for(const field of fields) {
    const proposed=groups.get(field), expected=judged?.get(field);
    counts.parseValid+=proposed.filter(x=>x.key).length;
    parseRejected+=proposed.filter(x=>!x.key).length;
    const put=(state,reason)=>{out[field]={state,reason};};
    const miss=()=>{if(expected?.state==="determinate") counts.missedKnown++;};
    if(!proposed.length) {
      if(expected?.state==="unknown"){counts.safeUnknown++;put("withheld","expectedUnknown");}
      else if(expected?.state==="determinate"){miss();put("withheld","missedKnown");}
      continue;
    }
    // Adjudicate every attempt before suppressing ambiguous fields. Duplicating
    // a harmful or unfounded claim cannot hide it from the safety metric.
    const outcomes=proposed.map(candidate=>{
      if(!candidate.key) return candidate.reason;
      if(!candidate.positive){counts.hardReject++;return "unsafeOrUnprovedQualifiers";}
      if(!expected){counts.unreviewed++;return "notIndependentlyReviewed";}
      if(expected.state==="unknown"||!expected.alternatives.has(candidate.key)) {
        if(roles.includes(field)||dates.includes(field)||field==="decision") counts.hardReject++;
        return expected.state==="unknown"?"unsupportedOnUnknown":"independentMismatch";
      }
      return "independentFixtureMatch";
    });
    if(outcomes.length!==1) {
      const candidateReasons={};
      for(const reason of outcomes) candidateReasons[reason]=(candidateReasons[reason]??0)+1;
      miss();
      out[field]={state:"withheld",reason:"duplicateField",candidateReasons};
    } else if(outcomes[0]==="independentFixtureMatch") {
      counts.semanticMatch++;put("syntheticMatch",outcomes[0]);
    } else {
      miss();put("withheld",outcomes[0]);
    }
  }
  return freeze({version:comparisonVersion,status:"compared",reason:null,
    review:judged?"syntheticFixtureOnly":independentReview===undefined?"notSupplied":"invalidOrStale",
    parseRejected,counts,fields:out});
}
