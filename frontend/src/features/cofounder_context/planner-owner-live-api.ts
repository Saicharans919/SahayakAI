// Dedicated ordinary owner planner. No local fixture/private session fallback.
import type {components} from "../../api/schema";
import {hasAmbiguousNumericToken} from "../../voice/amounts";
import {redactFounderText} from "./founder-text-redaction";
import {admitPlannerTurn,plannerTurnDisplaySafe,type PlannerCaseRef,type PlannerLocale,type PlannerRequest,type PlannerTurn} from "./planner-ui-contract";
import {admitOwnerLivePlannerCase,admitOwnerContractPlannerCase,admitPlannerSave,samePlannerRef,type PlannerCaseView,type PlannerEdit,type PlannerSave,type PlannerSaveProof} from "./planner-local-api";
import {admitCashRequest,type PlannerCashRequest} from "./planner-dated-cash";
import {admitOwnerCashBasis,admitOwnerReviewedEdit,ownerCashBodyAllowed,touchesOwnerCash,type OwnerCashBasis} from "./owner-planner-cash-review";
import {createOwnerTransport,createOwnerContractTestTransport,ownerLiveProfileEnabled,ownerContractTestProfileEnabled,OwnerPlannerHold,ownerObject,ownerUUID,ownerToken,ownerPositive,type OwnerScope} from "./planner-owner-live-transport";
export {OwnerPlannerHold};
type S=components["schemas"];
export type FounderPlannerSavedCaseListResponse=S["FounderPlannerSavedCaseListResponse"];
export type FounderPlannerResumeRequest=S["FounderPlannerResumeRequest"];
export type FounderManagementTransitionRequest=S["FounderManagementTransitionRequest"];
export type FounderManagementTransitionResponse=S["FounderManagementTransitionResponse"];
export type OwnerLiveCaseProjection=PlannerCaseView&Readonly<{savedVentureRevision:number|null;savedPlanRevision:number|null;ownerCashBasis?:OwnerCashBasis|null}>;
interface OwnerPortBase {
 readonly owner_id:string;readonly session_generation:number;readonly snapshot_day:string;
 isCurrent:()=>boolean;retire:()=>void;
 /** In-memory normalized projection only. Never persisted or fetched. */
 currentCase:()=>OwnerLiveCaseProjection|null;
 request:(body:PlannerRequest,signal:AbortSignal)=>Promise<unknown>;
 readCase:(id:string,signal:AbortSignal,locale?:PlannerLocale)=>Promise<OwnerLiveCaseProjection>;
 editCase:(id:string,body:PlannerEdit,signal:AbortSignal)=>Promise<OwnerLiveCaseProjection>;
 saveCase:(id:string,body:PlannerSave,signal:AbortSignal)=>Promise<{proof:PlannerSaveProof;detail:OwnerLiveCaseProjection}>;
 previewCash?:(ref:PlannerCaseRef,body:PlannerCashRequest,signal:AbortSignal)=>Promise<unknown>;
 listSavedCases:(signal:AbortSignal)=>Promise<FounderPlannerSavedCaseListResponse>;
 resume:(id:string,body:FounderPlannerResumeRequest,signal:AbortSignal)=>Promise<OwnerLiveCaseProjection>;
 transitionToManagement:(id:string,body:FounderManagementTransitionRequest,signal:AbortSignal)=>Promise<FounderManagementTransitionResponse>;
 grantConsent:(signal:AbortSignal)=>Promise<void>;
}
export interface OwnerPlannerLivePort extends OwnerPortBase {readonly mode:"owner_live_api"}
export interface OwnerPlannerContractTestPort extends OwnerPortBase {readonly mode:"owner_contract_test"}
export type OwnerPlannerPort=OwnerPlannerLivePort|OwnerPlannerContractTestPort;
export function ownerPlannerProfileEnabled(){return ownerLiveProfileEnabled()||ownerContractTestProfileEnabled()}
const model="gemini-3.5-flash-lite";
const fail=(kind:ConstructorParameters<typeof OwnerPlannerHold>[0]):never=>{throw new OwnerPlannerHold(kind)};
const eq=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const casePath=(id:string)=>{if(!ownerToken(id))return fail("authority");return "/v1/cofounder/planner/cases/"+encodeURIComponent(id)};
const venturePath=(id:string)=>{if(!ownerUUID(id))return fail("authority");return "/v1/cofounder/planner/ventures/"+id};
const safe=(v:unknown):v is string=>typeof v==="string"&&v.length>0&&Array.from(v).length<=600&&v.trim()===v&&redactFounderText(v)===v&&!hasAmbiguousNumericToken(v)&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(v);
export function ownerActionAllowed(body:PlannerRequest,current:OwnerLiveCaseProjection|null){
 const a=body.action,prior=current?.turn;
 if(body.version!=="founder-planner-ui-v1"||!["en","te","hi"].includes(body.locale))return false;
 if(a.kind==="start")return body.case_ref===null&&safe(a.text);
 if(!prior)return false;
 if(!samePlannerRef(body.case_ref,prior.case_ref)||current?.status!=="active")return false;
 if(a.kind==="message")return safe(a.text);
 const i=prior.interaction;
 if(a.kind==="answer")return i.kind==="question"&&a.question_id===i.id&&safe(a.text);
 if(a.kind==="consider")return i.kind==="options"&&i.options.some(o=>o.id===a.hypothesis_id);
 // A blocked task is the canonical post-edit / stale-plan review prompt.
 if(a.kind==="review_task")return i.kind==="task"&&a.task_id===i.task.id;
 return false;
}

/** Actual backend is the source of saved-case list/resume/transition schemas.
 * Wire/admission operations below will be pinned to the verified C1 generated
 * schema before the integration commit, never inferred from old fixture APIs. */
function exactKeys(raw:unknown,keys:readonly string[]):raw is Record<string,unknown>{
 const x=ownerObject(raw);return !!x&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
}
function exactAction(a:PlannerRequest["action"]):boolean{
 const fields=a.kind==="start"||a.kind==="message"?["kind","text"]:a.kind==="answer"?["kind","question_id","text"]:a.kind==="consider"?["kind","hypothesis_id"]:["kind","task_id"];
 return exactKeys(a,fields);
}
function readOwnerProjection(raw:unknown,locale:PlannerLocale,day:string,mock:boolean,expected?:PlannerTurn,allowResumed=false):PlannerCaseView|null {
 return mock?admitOwnerContractPlannerCase(raw,locale,day,redactFounderText,expected,allowResumed):
  admitOwnerLivePlannerCase(raw,locale,day,redactFounderText,model,expected,allowResumed)?.view??null;
}
function exactAfterTurn(raw:unknown,body:PlannerRequest,prior:OwnerLiveCaseProjection|null,day:string){
 if(!exactKeys(body,["version","locale","case_ref","action"])||!exactAction(body.action)||!ownerActionAllowed(body,prior))return fail("authority");
 const turn=admitPlannerTurn(raw,body.locale,prior?.turn??null,new Set(prior?["snapshot:"+prior.ref.snapshot_id,prior.turn.turn_id]:[]),day);
 if(!turn||!plannerTurnDisplaySafe(turn,redactFounderText)||turn.case_ref.revision!==(prior?prior.ref.revision+1:1))return fail("uncertain");
 return turn;
}


const summaryKeys=["venture_id","label","status","entry_mode","business_category","venture_case_revision","saved_plan_revision","planner_case_ref","locale","chosen_model_title","next_task_title","work_place","sell_place","channel","plan_stale","management_transitioned","management_transitioned_at","created_at","updated_at"] as const;
const resumeKeys=["resumed","venture_id","venture_case_revision","saved_plan_revision","plan_stale","case_detail","management_routes","financial_records_created","committed_money_or_order","requires_separate_approval"] as const;
const transitionKeys=["transitioned","already_transitioned","venture_id","venture_case_revision","saved_plan_revision","label","status","locale","entry_mode","business_category","work_place","sell_place","channel","confirmed_facts","chosen_model_title","next_practical_action","open_unknowns","management_routes","financial_records_created","committed_money_or_order","requires_separate_approval"] as const;
const validLocale=(v:unknown):v is PlannerLocale=>v==="en"||v==="te"||v==="hi";
const validStatus=(v:unknown)=>["active","paused","revoked"].includes(String(v));
const validEntry=(v:unknown)=>["discover_skill","challenge_idea","existing_operator"].includes(String(v));
const validCategory=(v:unknown)=>["food","tailoring","retail_vending","care_repair","tuition","crafts","custom"].includes(String(v));
const display=(v:unknown,max=240):v is string=>typeof v==="string"&&v.trim().length>0&&Array.from(v).length<=max&&redactFounderText(v)===v&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(v);
const optional=(v:unknown)=>v===null||display(v);
const dateTime=(v:unknown)=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v));
const dayValue=(v:unknown)=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v));
const validRef=(v:unknown)=>exactKeys(v,["case_id","snapshot_id","revision","as_of"])&&ownerToken(v.case_id)&&ownerToken(v.snapshot_id)&&ownerPositive(v.revision)&&dayValue(v.as_of);
const expectedRoutes=(id:string)=>({venture_case:"/v1/venture-cases/"+id,reviewed_plan:"/v1/venture-cases/"+id+"/reviewed-plan",resume_planner:venturePath(id)+"/resume",transition_to_management:venturePath(id)+"/transition-to-management",decision_receipt:"/v1/venture-cases/"+id+"/decision-receipt",quotes:"/v1/venture-cases/"+id+"/quotes",orders:"/v1/ops/orders",scenario_estimate:"/v1/finance/scenario-estimate"});
const routesValid=(raw:unknown,id:string)=>{const routes=expectedRoutes(id);return exactKeys(raw,Object.keys(routes))&&Object.entries(routes).every(([key,value])=>raw[key]===value)};
const noFinancialWrites=(r:Record<string,unknown>)=>r.financial_records_created===0&&r.committed_money_or_order===false&&r.requires_separate_approval===true;
export function admitOwnerSavedList(raw:unknown):FounderPlannerSavedCaseListResponse|null{
 if(!exactKeys(raw,["cases"])||!Array.isArray(raw.cases)||raw.cases.length>1000)return null;
 const ids=new Set<string>();
 for(const row of raw.cases){
  if(!exactKeys(row,summaryKeys)||!ownerUUID(row.venture_id)||ids.has(row.venture_id)||!display(row.label,80)||!validStatus(row.status)||!validEntry(row.entry_mode)||!validCategory(row.business_category)||!ownerPositive(row.venture_case_revision)||!ownerPositive(row.saved_plan_revision)||row.saved_plan_revision>row.venture_case_revision||!validRef(row.planner_case_ref)||!validLocale(row.locale)||!display(row.chosen_model_title,100)||!optional(row.next_task_title)||!optional(row.work_place)||!optional(row.sell_place)||!optional(row.channel)||typeof row.plan_stale!=="boolean"||typeof row.management_transitioned!=="boolean"||!(row.management_transitioned_at===null||dateTime(row.management_transitioned_at))||row.management_transitioned!==(row.management_transitioned_at!==null)||!dateTime(row.created_at)||!dateTime(row.updated_at))return null;
  ids.add(row.venture_id);
 }
 return structuredClone(raw) as unknown as FounderPlannerSavedCaseListResponse;
}

/** A same-session read never rebases a live conversation onto an externally changed
 * durable plan revision. Own review-save updates the in-memory witness atomically;
 * a different saved revision must be explicitly resumed. */
export function ownerReadContinuationAllowed(last:OwnerLiveCaseProjection|null,next:OwnerLiveCaseProjection,id:string){
 return next.ref.case_id===id&&(!last||last.ref.case_id!==id||
   (next.ref.revision>=last.ref.revision&&(next.ref.revision!==last.ref.revision||samePlannerRef(next.ref,last.ref))&&
    next.savedVentureId===last.savedVentureId&&next.savedVentureRevision===last.savedVentureRevision&&next.savedPlanRevision===last.savedPlanRevision));
}
function createPort(scope:OwnerScope,mock:boolean):OwnerPlannerPort|null{
 const candidate=mock?createOwnerContractTestTransport(scope):createOwnerTransport(scope);if(!candidate)return null;
 const wire=candidate;
 let last:OwnerLiveCaseProjection|null=null;
 let resumed=false;
 // A fresh model result must be admitted by exact canonical current case
 // readback before any reply is returned to UI, never by a provider-like string.
 async function project(raw:unknown,locale:PlannerLocale,signal:AbortSignal,expected?:PlannerTurn,allowResume=false):Promise<OwnerLiveCaseProjection>{
   const view=readOwnerProjection(raw,locale,wire.day,mock,expected,allowResume);if(!view)return fail("uncertain");
   let ventureRevision:number|null=null,savedPlanRevision:number|null=null;
   if(view.savedVentureId!==null){
     const own=ownerObject(await wire.json("/v1/venture-cases/"+encodeURIComponent(view.savedVentureId),signal));
     if(!own||own.venture_id!==view.savedVentureId||own.status!=="active"||!ownerPositive(own.case_revision))return fail("authority");
     ventureRevision=own.case_revision;
     const list=admitOwnerSavedList(await wire.json("/v1/cofounder/planner/saved-cases",signal));
     const row=list?.cases.find(r=>r.venture_id===view.savedVentureId);
     if(!row||row.venture_case_revision!==ventureRevision)return fail("stale");
     savedPlanRevision=row.saved_plan_revision;
   }
   return Object.freeze({...view,savedVentureRevision:ventureRevision,savedPlanRevision,ownerCashBasis:admitOwnerCashBasis(raw,view)});
 }
 async function readCase(id:string,signal:AbortSignal,expectedLocale?:PlannerLocale){
   return wire.checked(signal,{consent:false,writes:false},async(_csrf,locale)=>{
     const raw=await wire.json(casePath(id),signal,undefined,undefined,expectedLocale??locale);
     const next=await project(raw,expectedLocale??locale,signal,undefined,resumed&&last?.ref.case_id===id);
     if(!ownerReadContinuationAllowed(last,next,id))return fail("stale");
     last=next;return next;
   });
 }
 async function request(body:PlannerRequest,signal:AbortSignal){
   const payload=structuredClone(body),lease=last,prior=body.action.kind==="start"?null:last;
   if(!exactKeys(payload,["version","locale","case_ref","action"])||!exactAction(payload.action)||!ownerActionAllowed(payload,prior))return fail("authority");
   const admitted=await wire.checked(signal,{consent:true,writes:false},async(csrf,locale)=>{
     if(last!==lease||payload.locale!==locale)return fail("stale");
     const raw=await wire.json("/v1/cofounder/planner/turn",signal,payload,csrf,payload.locale);
     const turn=exactAfterTurn(raw,payload,prior,wire.day);
     const after=await project(await wire.json(casePath(turn.case_ref.case_id),signal,undefined,undefined,payload.locale),payload.locale,signal,turn);
     if(after.savedVentureId!==(prior?.savedVentureId??null)||after.savedVentureRevision!==(prior?.savedVentureRevision??null)||!eq(after.attachedCash,prior?.attachedCash??null)||
       !eq(after.facts.filter(f=>f.provenance==="founder_confirmed_edit"&&f.field!=="financing_requested"),prior?.facts.filter(f=>f.provenance==="founder_confirmed_edit"&&f.field!=="financing_requested")??[])||after.facts.some(f=>f.field==="financing_requested"&&f.provenance==="founder_confirmed_edit"&&!prior?.facts.some(old=>eq(old,f)))||
       prior&&(after.category!==prior.category||after.entryMode!==prior.entryMode))return fail("uncertain");
     return {turn,detail:after};
   });
   // Publish only after the transport has completed the final server owner,
   // cookie, CSRF and permission-epoch fence. The UI may reuse this exact
   // already-read projection rather than issuing a second identical GET.
   if(signal.aborted||!wire.current())return fail("authority");
   if(last!==lease)return fail("stale");
   last=admitted.detail;resumed=false;return admitted.turn;
 }
 async function editCase(id:string,body:PlannerEdit,signal:AbortSignal){
   const prior=last,payload=structuredClone(body);
   if(!prior||prior.ref.case_id!==id||payload.expected_revision!==prior.ref.revision||payload.expected_as_of!==prior.ref.as_of||payload.expected_snapshot_id!==prior.ref.snapshot_id||payload.locale!==prior.turn.locale)return fail("stale");
   return wire.checked(signal,{consent:false,writes:false},async(csrf)=>{
     // A review belongs to the displayed authoritative turn, even if the UI language has changed.
     if(last!==prior)return fail("stale");
     if(touchesOwnerCash(payload)&&!ownerCashBodyAllowed(payload,prior))return fail("authority");
     const after=await project(await wire.json(casePath(id)+"/edit",signal,payload,csrf,payload.locale),payload.locale,signal,undefined,resumed);
     if(!admitOwnerReviewedEdit(prior,after,payload)||after.savedVentureRevision!==prior.savedVentureRevision)return fail("uncertain");
     last=after;return after;
   });
 }
 async function saveCase(id:string,body:PlannerSave,signal:AbortSignal){
   const prior=last,payload=structuredClone(body);
   if(!prior||prior.ref.case_id!==id||payload.expected_revision!==prior.ref.revision||payload.expected_as_of!==prior.ref.as_of||payload.expected_snapshot_id!==prior.ref.snapshot_id||
     payload.founder_confirmed!==true||!ownerToken(payload.operation_id)||typeof payload.plan_label!=="string"||payload.plan_label.trim()!==payload.plan_label||!payload.plan_label||Array.from(payload.plan_label).length>80||redactFounderText(payload.plan_label)!==payload.plan_label)return fail("authority");
   const linked=prior.savedVentureId!==null;
   if(linked?(payload.link_existing_venture_id!==prior.savedVentureId||!ownerPositive(prior.savedVentureRevision)||payload.expected_venture_case_revision!==prior.savedVentureRevision):
      payload.link_existing_venture_id!=null||payload.expected_venture_case_revision!=null)return fail("stale");
   return wire.checked(signal,{consent:true,writes:true,model:false},async(csrf,locale)=>{
     if(last!==prior)return fail("stale");
     const raw=await wire.json(casePath(id)+"/review-save",signal,payload,csrf,locale),proof=admitPlannerSave(raw,prior.ref);
     if(!proof||proof.ventureRevision!==(linked?prior.savedVentureRevision!+1:1)||linked&&proof.ventureId!==prior.savedVentureId)return fail("uncertain");
     const after=await project(await wire.json(casePath(id),signal,undefined,undefined,prior.turn.locale),prior.turn.locale,signal,undefined,resumed);
     if(!samePlannerRef(after.ref,prior.ref)||!eq(after.turn,prior.turn)||!eq(after.facts,prior.facts)||!eq(after.roadmap,prior.roadmap)||after.savedVentureId!==proof.ventureId||after.savedVentureRevision!==proof.ventureRevision||after.savedPlanRevision!==proof.ventureRevision)return fail("uncertain");
     last=after;return {proof,detail:after};
   });
 }

 async function listSavedCases(signal:AbortSignal){
   return wire.checked(signal,{consent:false,writes:false},async()=>{
     const list=admitOwnerSavedList(await wire.json("/v1/cofounder/planner/saved-cases",signal));
     return list??fail("uncertain");
   });
 }
 async function resume(id:string,body:FounderPlannerResumeRequest,signal:AbortSignal){
   if(!ownerUUID(id)||!exactKeys(body,["locale","expected_venture_case_revision"])||!validLocale(body.locale)||!ownerPositive(body.expected_venture_case_revision))return fail("authority");
   const payload=structuredClone(body);
   return wire.checked(signal,{consent:false,writes:false},async(csrf,locale)=>{
     if(payload.locale!==locale)return fail("stale");
     const before=admitOwnerSavedList(await wire.json("/v1/cofounder/planner/saved-cases",signal));
     const row=before?.cases.find(r=>r.venture_id===id);
     if(!row||row.status!=="active"||row.venture_case_revision!==payload.expected_venture_case_revision)return fail("stale");
     const raw=await wire.json(venturePath(id)+"/resume",signal,payload,csrf,locale);
     if(!exactKeys(raw,resumeKeys)||raw.resumed!==true||raw.venture_id!==id||raw.venture_case_revision!==row.venture_case_revision||raw.saved_plan_revision!==row.saved_plan_revision||raw.plan_stale!==row.plan_stale||!routesValid(raw.management_routes,id)||!noFinancialWrites(raw))return fail("uncertain");
     const after=await project(raw.case_detail,locale,signal,undefined,true);
     if(after.savedVentureId!==id||after.savedVentureRevision!==row.venture_case_revision||after.savedPlanRevision!==row.saved_plan_revision||after.ref.case_id===row.planner_case_ref.case_id||after.ref.revision!==row.planner_case_ref.revision+1||after.ref.snapshot_id===row.planner_case_ref.snapshot_id||after.status!=="active")return fail("uncertain");
     last=after;resumed=true;return after;
   });
 }
 async function transitionToManagement(id:string,body:FounderManagementTransitionRequest,signal:AbortSignal){
   if(!ownerUUID(id)||!exactKeys(body,["locale","expected_venture_case_revision","founder_confirmed","operation_id"])||!validLocale(body.locale)||!ownerPositive(body.expected_venture_case_revision)||body.founder_confirmed!==true||!ownerToken(body.operation_id))return fail("authority");
   const payload=structuredClone(body);
   return wire.checked(signal,{consent:false,writes:true},async(csrf,locale)=>{
     if(payload.locale!==locale)return fail("stale");
     const before=admitOwnerSavedList(await wire.json("/v1/cofounder/planner/saved-cases",signal));
     const row=before?.cases.find(r=>r.venture_id===id);
     if(!row||row.status!=="active"||row.plan_stale||row.management_transitioned||row.venture_case_revision!==payload.expected_venture_case_revision)return fail("stale");
     const raw=await wire.json(venturePath(id)+"/transition-to-management",signal,payload,csrf,locale);
     if(!exactKeys(raw,transitionKeys)||raw.transitioned!==true||typeof raw.already_transitioned!=="boolean"||raw.venture_id!==id||raw.venture_case_revision!==row.venture_case_revision||raw.saved_plan_revision!==row.saved_plan_revision||raw.label!==row.label||raw.status!=="active"||raw.locale!==locale||raw.entry_mode!==row.entry_mode||raw.business_category!==row.business_category||raw.work_place!==row.work_place||raw.sell_place!==row.sell_place||raw.channel!==row.channel||raw.chosen_model_title!==row.chosen_model_title||!optional(raw.next_practical_action)||!ownerObject(raw.confirmed_facts)||!Array.isArray(raw.open_unknowns)||raw.open_unknowns.length>8||!raw.open_unknowns.every(v=>display(v))||!routesValid(raw.management_routes,id)||!noFinancialWrites(raw))return fail("uncertain");
     const list=admitOwnerSavedList(await wire.json("/v1/cofounder/planner/saved-cases",signal));
     const after=list?.cases.find(r=>r.venture_id===id);
     if(!after||!after.management_transitioned||after.venture_case_revision!==row.venture_case_revision||after.saved_plan_revision!==row.saved_plan_revision)return fail("uncertain");
     return structuredClone(raw) as unknown as FounderManagementTransitionResponse;
   });
 }
 async function previewCash(ref:PlannerCaseRef,body:PlannerCashRequest,signal:AbortSignal){
   const prior=last,payload=structuredClone(body);
   if(!prior||!samePlannerRef(prior.ref,ref)||!admitCashRequest(payload,redactFounderText,prior.turn.locale))return fail("authority");
   return wire.checked(signal,{consent:false,writes:false},async(csrf,locale)=>{
     if(last!==prior||locale!==prior.turn.locale)return fail("stale");
     const check=async()=>{const raw=ownerObject(await wire.json(casePath(ref.case_id),signal));if(!raw||raw.status!=="active"||!samePlannerRef(raw.case_ref,ref))return fail("stale")};
     await check();const result=await wire.json("/v1/finance/scenario-estimate",signal,payload,csrf,locale);await check();return result;
   });
 }
 const base={owner_id:scope.ownerId,session_generation:scope.sessionGeneration,snapshot_day:wire.day,isCurrent:wire.current,retire:()=>{last=null;resumed=false;wire.retire()},currentCase:()=>wire.current()?last:null,request,readCase,editCase,saveCase,previewCash,listSavedCases,resume,transitionToManagement,grantConsent:wire.grantConsent};
 return mock?Object.freeze({...base,mode:"owner_contract_test" as const}):Object.freeze({...base,mode:"owner_live_api" as const});
}
export function createOwnerPlannerLivePort(scope:OwnerScope):OwnerPlannerPort|null{
 return ownerContractTestProfileEnabled()?createPort(scope,true):ownerLiveProfileEnabled()?createPort(scope,false):null;
}
