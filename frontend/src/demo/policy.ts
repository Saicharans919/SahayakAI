/** Fixed, invented evidence register for teaching scope/date/source admission.
 * This is not a public authority catalogue, policy lookup, eligibility or contact.
 * Mirrors the closed compatible/conflict/withdrawn/unknown branches of the
 * reviewed_desk_preview + blueprint_reconcile path for this synthetic subset.
 * No caller-supplied document, source, URL, authority or claim is admitted. */
import {ApiError,type DeskCatalogueOptions,type ReviewedDeskRequest,type CatalogueDeskRequest,type CatalogueDeskResponse} from "../api/client";
import {localDeskDisplayDay,type DeskDisplayReceipt} from "../api/deskDisplayReceipt";
import {demoRetailBasis} from "./finance";
import type {components} from "../api/schema";
type S=components["schemas"];
type Lang="en"|"te"|"hi";
export type DemoEvidenceHold="date_unreviewed"|"contradictory"|"retired"|"missing";
const paperQuestion={"en": "Which public desk, if any, handles this activity in my work area on the selected date?", "te": "నేను ఎంచుకున్న తేదీన నా పని ప్రాంతంలో ఈ విషయం చూసే ప్రభుత్వ కౌంటర్ ఏదైనా ఉందా?", "hi": "चुनी हुई तारीख पर मेरे काम के इलाके में यह काम कौन सा सरकारी काउंटर देखता है, अगर कोई है?"} as const;
const labels={en:{state:"Fictional practice state",north:"North practice area",south:"South practice area",retail:"Pack retail practice",repair:"Repair practice",deskA:"Fictional training desk A",deskB:"Fictional training desk B"},
 te:{state:"ఊహాత్మక అభ్యాస రాష్ట్రం",north:"ఉత్తర అభ్యాస ప్రాంతం",south:"దక్షిణ అభ్యాస ప్రాంతం",retail:"ప్యాక్ అమ్మకం అభ్యాసం",repair:"మరమ్మత్తు అభ్యాసం",deskA:"ఊహాత్మక శిక్షణ కేంద్రం ఒకటి",deskB:"ఊహాత్మక శిక్షణ కేంద్రం రెండు"},
 hi:{state:"काल्पनिक अभ्यास राज्य",north:"उत्तर अभ्यास क्षेत्र",south:"दक्षिण अभ्यास क्षेत्र",retail:"पैक बिक्री अभ्यास",repair:"मरम्मत अभ्यास",deskA:"काल्पनिक प्रशिक्षण केंद्र एक",deskB:"काल्पनिक प्रशिक्षण केंद्र दो"}} as const;
export const demoDeskKeys=Object.freeze({state:"fictional-state",north:"practice-north",south:"practice-south",retail:"practice-pack-retail",repair:"practice-repair"});
const own=(v:unknown,k:string[])=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const dateOK=(s:unknown):s is string=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!s.startsWith("0000")&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
const langOK=(l:unknown):l is Lang=>l==="en"||l==="te"||l==="hi";
const shift=(d:string,n:number)=>new Date(Date.parse(d+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
function hold():never{throw new ApiError("Reload the fictional names for this exact date and scope.",409,"WORK_CATALOGUE_REVIEW_REQUIRED")}
type Claim=Readonly<{id:string;document:string;authority:"training-a"|"training-b";area:string;activity:string;role:"work"|"selling";value:"deskA"|"deskB";state:"reviewed"|"withdrawn";published:string;effective:string;expires:string;retrieved:string;checked:string;reviewBy:string;supersedes:readonly string[]}>;
function register(anchor:string):readonly Claim[] {
 const base={published:shift(anchor,-4),effective:shift(anchor,-3),expires:shift(anchor,1),retrieved:shift(anchor,-3),checked:shift(anchor,-2),reviewBy:shift(anchor,1),state:"reviewed" as const,role:"work" as const,supersedes:[] as string[]};
 const k=demoDeskKeys;
 return Object.freeze([
  {...base,id:"fixture-north-retail-v1",document:"fixture-north-pack-register",authority:"training-a",area:k.north,activity:k.retail,value:"deskA"},
  {...base,id:"fixture-south-retail-v1",document:"fixture-south-pack-register-a",authority:"training-a",area:k.south,activity:k.retail,value:"deskA"},
  {...base,id:"fixture-south-retail-v2",document:"fixture-south-pack-register-b",authority:"training-b",area:k.south,activity:k.retail,value:"deskB"},
  {...base,id:"fixture-north-repair-v1",document:"fixture-north-repair-original",authority:"training-a",area:k.north,activity:k.repair,value:"deskA",published:shift(anchor,-8),effective:shift(anchor,-7),retrieved:shift(anchor,-6),checked:shift(anchor,-5),expires:shift(anchor,-1)},
  {...base,id:"fixture-north-repair-v2",document:"fixture-north-repair-withdrawal",authority:"training-a",area:k.north,activity:k.repair,value:"deskB",effective:shift(anchor,-2),state:"withdrawn" as const,supersedes:["fixture-north-repair-v1"]},
  {...base,id:"fixture-south-repair-sale-role",document:"fixture-south-repair-sale-only",authority:"training-a",area:k.south,activity:k.repair,value:"deskA",role:"selling" as const}
 ].map(c=>Object.freeze(c as Claim)));
}
function admit(rows:readonly Claim[],q:ReviewedDeskRequest,asOf:string,displayDay:string):Claim|DemoEvidenceHold {
 if(asOf>displayDay)return "date_unreviewed";
 const scoped=rows.filter(c=>c.area===q.work_area?.civil_area_key&&c.activity===q.activity_key&&c.role===q.place_role);
 if(!scoped.length)return "missing";
 // Retire known withdrawn or superseded origins even if the replacing version
 // is no longer usable. Never let a later withdrawal revive the old value.
 const reviewed=scoped.filter(c=>c.published<=c.retrieved&&c.retrieved<=c.checked&&c.checked<=displayDay&&c.effective<=displayDay&&c.checked<=c.reviewBy&&c.effective<=c.expires);
 const retired=new Set(reviewed.filter(c=>c.state==="withdrawn").map(c=>c.id));
 for(const c of reviewed)for(const id of c.supersedes){const old=scoped.find(x=>x.id===id);if(!old)return "retired";if(c.authority===old.authority&&c.published>=old.published&&c.effective>old.effective)retired.add(old.id)}
 const current=reviewed.filter(c=>!retired.has(c.id)&&c.state==="reviewed"&&c.effective<=asOf&&c.checked<=asOf&&c.expires>=asOf&&c.expires>=displayDay&&c.reviewBy>=asOf&&c.reviewBy>=displayDay);
 if(!current.length)return retired.size?"retired":"date_unreviewed";
 if(new Set(current.map(c=>c.value)).size!==1)return "contradictory";
 return current[0];
}
export function makeDemoDesk(anchor=localDeskDisplayDay(),displayDay=localDeskDisplayDay){
 if(!dateOK(anchor))return hold();const rows=register(anchor),k=demoDeskKeys;
 const revision=async()=>"fictional-desk-v1:"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([anchor,rows,labels]))))).map(n=>n.toString(16).padStart(2,"0")).join("");
 const issued=new Map<string,string>();
 function names(l:Lang){const c=labels[l];return {areas:[{state_key:k.state,civil_area_key:k.north,state_label:c.state,civil_area_label:c.north},{state_key:k.state,civil_area_key:k.south,state_label:c.state,civil_area_label:c.south}],activities:[{key:k.retail,label:c.retail},{key:k.repair,label:c.repair}]}}
 async function getWorkCatalogue(asOf:string,language:Lang,_token:string):Promise<DeskDisplayReceipt<DeskCatalogueOptions>>{
  if(!dateOK(asOf)||!langOK(language))return hold();const at=displayDay(),release=await revision();if(at!==displayDay())return hold();issued.set(JSON.stringify([asOf,language,release]),at);
  return {displayDay:at,data:{status:"ready",as_of:asOf,language,release_revision:release,...names(language)}};
 }
 async function previewCatalogueWorkDesk(body:CatalogueDeskRequest,_token:string):Promise<DeskDisplayReceipt<CatalogueDeskResponse>&{fictionalReason?:DemoEvidenceHold}>{
  if(!own(body,["catalogue","request"])||!own(body.catalogue,["release_revision","as_of","language"])||!own(body.request,["expected_profile","place_role","work_area","activity_key","as_of","founder_confirmed_scope","language"]))return hold();
  const ref=body.catalogue,q=body.request,when=displayDay();
  if(!dateOK(ref.as_of)||!langOK(ref.language)||ref.as_of!==q.as_of||ref.language!==q.language||ref.release_revision!==await revision()||issued.get(JSON.stringify([ref.as_of,ref.language,ref.release_revision]))!==when||when!==displayDay()||q.place_role!=="work"||q.founder_confirmed_scope!==true||!own(q.expected_profile,["profile_id","version"])||q.expected_profile.profile_id!==demoRetailBasis.profile_id||q.expected_profile.version!==demoRetailBasis.version||!own(q.work_area,["state_key","civil_area_key"]))return hold();
  const lists=names(ref.language),area=lists.areas.find(x=>x.state_key===q.work_area?.state_key&&x.civil_area_key===q.work_area?.civil_area_key),activity=lists.activities.find(x=>x.key===q.activity_key);if(!area||!activity)return hold();
  const selected=admit(rows,q,ref.as_of,when),claim=typeof selected==="string"?null:selected;
  const s: S["DeskSource"][] = claim?[{claim_revision:claim.id,original_document:claim.document,authority:"Fictional training register "+claim.authority,original_url:"https://example.invalid/sahayak-training/"+claim.document,locator:"Invented training evidence section",language:"en",published:claim.published,effective:claim.effective,expires:claim.expires,retrieved:claim.retrieved,checked:claim.checked,review_by:claim.reviewBy,permitted_reuse:"Fictional practice only; not a government source"}]:[];
  const desk:S["ReviewedDeskResponse"]={state:claim?"evidence_compatible":"needs_check",field:"responsible_desk",profile_basis:{...demoRetailBasis},work_area:{state_key:area.state_key,civil_area_key:area.civil_area_key},activity_key:activity.key,as_of:ref.as_of,scope_origin:"founder_declared_not_verified",scope_confirmed_by_founder:true,snapshot_revision:ref.release_revision,desk_label:claim?labels[ref.language][claim.value]:null,sources:s,paper_question:paperQuestion[ref.language],action_authorized:false};
  return {displayDay:when,data:{catalogue:{...ref},work_area:area,activity,desk},...(typeof selected==="string"?{fictionalReason:selected}:{})};
 }
 return {getWorkCatalogue,previewCatalogueWorkDesk};
}
