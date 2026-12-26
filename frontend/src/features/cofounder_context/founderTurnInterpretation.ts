
import type { components } from "../../api/schema";
import {openLocalReview,readClosedReviewRecord,type Mark,type ReviewLanguage} from "./review";

export type InterpretationDescriptor=components["schemas"]["FTDescriptor"];
export type SelectedClause=Readonly<Mark&{literal:string}>;
const rec=readClosedReviewRecord;
const model=/^gemini-[0-9]+(?:\.[0-9]+)?-(?:flash|pro)(?:-lite)?(?:-[0-9]{3})?$/u;
// Conservative local egress denial, independently repeated by the server.
// Never repair or redact text to make it eligible.
const contact=/(?:@|https?[:/]|www\.|(?:[\p{L}\p{N}-]+\.)+[\p{L}]{2,}\b|(?:\p{Nd}[\s().+/-]*){7}|\b(?:aadha{1,2}r|adhar|pan(?:\s+card)?|passport|pincode|pin\s*code|otp|ssn|phone|mobile|whatsapp|e-?mail|password|upi|my\s+(?:name|number|address)|mera\s+(?:naam|pata)|naa\s+(?:peru|number)|house\s+(?:no|number)|bank\s*account|passcode|credit\s*card|account\s*(?:no|number)|voter\s*id|father'?s?\s*name|date\s*of\s*birth|my\s*(?:dob|email))\b|आधार|फ़ोन|फोन|मोबाइल|मेरा नाम|मेरा नंबर|मेरा पता|पासवर्ड|ఆధార్|ఫోన్|మొబైల్|నా పేరు|నా నంబర్|నా చిరునామా|పాస్‌వర్డ్)/iu;
const house=/\b(?:flat|apartment|door|house|plot)\s*(?:no\.?\s*)?[-#]?\s*\p{Nd}/iu;
const pin=/(?<![\p{Nd}₹])(?<!₹ )(?<![\p{L}\p{M}\p{Nd}])\p{Nd}{6}(?![\p{L}\p{M}\p{Nd}])/u;
// Obvious reported-speech or signed-rupee forms are deferred to manual
// review; this conservative lexical exclusion is not intent detection.
const reported=/\b(?:said|says|told|quoted|annadu|annaru|cheppadu|chepparu|bola|boli|kaha|bataya)\b|అన్నాడు|అన్నారు|అంది|చెప్పాడు|చెప్పారు|చెప్పింది|कहा|बोला|बोली|बताया/iu;
const signedMoney=/(?:[\p{Dash_Punctuation}\u2212+]\s*₹|₹\s*[\p{Dash_Punctuation}\u2212+])/u;
const blockedSymbol=/[;:!?|/\\<>{}\[\]=_#*&+]|(?<!\p{Nd})\.|\.(?!\p{Nd})/u;
const rawPrivate=(raw:string)=>{const view=raw.normalize("NFKC");return contact.test(view)||house.test(view)||pin.test(view);};
const boundary=(raw:string,i:number)=>/[;!?\u0964\u0965\r\n]/u.test(raw[i]??"")||
  (raw[i]==="."&&!( /\p{Nd}/u.test(raw[i-1]??"")&&/\p{Nd}/u.test(raw[i+1]??"")));
export function selectedInterpretationClause(raw:string,locale:ReviewLanguage,mark:Mark|null):SelectedClause|null {
  if(!mark||rawPrivate(raw))return null;
  const gate=openLocalReview(raw,locale,mark);
  if(gate.kind!=="ready"||!gate.span||gate.span.start!==mark.start||gate.span.end!==mark.end)return null;
  const {start,end,literal}=gate.span;
  // A deliberately marked fragment must cover the whole visible clause, not a
  // clipped word/number/negation. No implicit expansion of founder selection.
  let l=start-1,r=end;
  while(l>=0&&/[ \t]/u.test(raw[l]))l--;
  while(r<raw.length&&/[ \t]/u.test(raw[r]))r++;
  if((l>=0&&!boundary(raw,l))||(r<raw.length&&!boundary(raw,r)))return null;
  if(!literal||literal.length>80||literal!==literal.trim()||
     Array.from(literal).some(c=>c!==" "&&/[\p{C}\p{Z}]/u.test(c)))return null;
  const view=literal.normalize("NFKC");
  if(rawPrivate(literal)||reported.test(view)||signedMoney.test(view)||blockedSymbol.test(view)||
     (!/\p{L}/u.test(literal)&&!/^₹\s*(?:\p{Nd}+)(?:\.\p{Nd}{1,2})?$/u.test(literal)))return null;
  return Object.freeze({start,end,literal});
}
export function interpretationDescriptor(value:unknown):InterpretationDescriptor|null{
  const v=rec(value,["status","descriptor"]);if(!v||v.status!=="ready")return null;
  const d=rec(v.descriptor,["provider","model","purpose","revision"]);
  if(!d||d.provider!=="gemini"||typeof d.model!=="string"||d.model.length>60||!model.test(d.model)||
     d.purpose!=="founder_turn_interpretation_v1"||d.revision!==1)return null;
  return Object.freeze({provider:"gemini",model:d.model,purpose:"founder_turn_interpretation_v1",revision:1});
}
const choice=(v:unknown,allowed:readonly string[])=>typeof v==="string"&&allowed.includes(v);
const scripts=["en","native_te","native_hi","roman_te","roman_hi","mixed","unknown"] as const;
const intents=["critique","discover","operate","clarify"] as const;
const resolutions=["propose_review","clarify"] as const;
const prompts=["oneDetail","businessLink","markWords","role","ownMeaning","place","rupees","replacement","skill","time","assets","customer","intent"] as const;
const kinds=["money","place","skill","time","asset","customer","idea"] as const;
const states=["current","negated","quoted","hypothetical","superseded","unknown"] as const;
const roles=["budget_cap","available_cash","cost_quote","receivable","expected_revenue","work","source","sell","delivery","skill","education","experience","available_time","required_time","deadline","tool","material","help","current_customer","potential_customer","buyer_observation","business_idea","unknown"] as const;
const digits=/^(0|[1-9][0-9]{0,7})$/u;
function span(value:unknown,clause:SelectedClause):Mark|null{
  const v=rec(value,["start","end"]);
  if(!v||typeof v.start!=="number"||typeof v.end!=="number"||
     !Number.isSafeInteger(v.start)||!Number.isSafeInteger(v.end)||v.start<0||v.end<=v.start||v.end>clause.literal.length||
     typeof Intl.Segmenter!=="function")return null;
  const boundaries=new Set([clause.literal.length,...Array.from(new Intl.Segmenter("und",{granularity:"grapheme"}).segment(clause.literal),g=>g.index)]);
  if(!boundaries.has(v.start)||!boundaries.has(v.end))return null;
  return Object.freeze({start:clause.start+v.start,end:clause.start+v.end});
}
/** Strict projection. The only literal is reconstructed from exact current source,
 * never accepted from a service response. Existing opaque local reviewer remains
 * responsible for status, roles, exact currency/unit, non-overlap and affirmation. */
export function localInterpretationEnvelope(value:unknown,raw:string,locale:ReviewLanguage,clause:SelectedClause,lease:unknown):unknown|null{
  const current=selectedInterpretationClause(raw,locale,{start:clause.start,end:clause.end});
  if(!current||current.literal!==clause.literal||current.start!==clause.start||current.end!==clause.end)return null;
  const outer=rec(value,["status","candidate"]);if(!outer||outer.status!=="candidate")return null;
  const c=rec(outer.candidate,["script","intent","resolution","clarification","claims"]);
  if(!c||!choice(c.script,scripts)||!choice(c.intent,intents)||!choice(c.resolution,resolutions)||
     (c.clarification!==null&&!choice(c.clarification,prompts))||((c.resolution==="propose_review")!==(c.clarification===null))||
     !Array.isArray(c.claims)||c.claims.length>8)return null;
  const claims=[];
  for(const x of c.claims){
    const v=rec(x,["kind","role","status","span","value","replaces"]);
    if(!v||!choice(v.kind,kinds)||!choice(v.role,roles)||!choice(v.status,states))return null;
    const mark=span(v.span,clause);if(!mark)return null;
    const literal=raw.slice(mark.start,mark.end);if(!literal||literal.trim()!==literal)return null;
    const replaces=v.replaces===null?null:span(v.replaces,clause);
    if(v.replaces!==null&&!replaces)return null;
    let claimValue:null|{paise:string}|{minutes:string}=null;
    if(v.value!==null){
      const p=rec(v.value,["paise"]),m=rec(v.value,["minutes"]);
      if(p&&typeof p.paise==="string"&&digits.test(p.paise))claimValue={paise:p.paise};
      else if(m&&typeof m.minutes==="string"&&digits.test(m.minutes))claimValue={minutes:m.minutes};
      else return null;
    }
    claims.push({kind:v.kind,role:v.role,status:v.status,span:mark,literal,value:claimValue,replaces});
  }
  return {version:1,lease,candidate:{id:"selected-clause-review",script:c.script,intent:c.intent,resolution:c.resolution,
    claims,clarification:c.clarification,v2:null,evidence:"noneAdmitted",action_authorized:false}};
}
