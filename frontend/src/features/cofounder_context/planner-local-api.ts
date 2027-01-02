// Local synthetic-only adapter for the committed canonical planner HTTP contract.
// No production, Render, provider, bearer, persistence in browser, or arena overrides.
import type {components} from "../../api/schema";
import {API_BASE_URL, getActiveCsrfToken, getClientAudienceMode, isCookieSessionMode, COOKIE_SESSION_SENTINEL} from "../../api/client";
import {admitPlannerTurn,plannerDisplayTextSafe,plannerTurnDisplaySafe,type PlannerCaseRef,type PlannerFixturePort,type PlannerLocale,type PlannerRequest,type PlannerTurn} from "./planner-ui-contract";
import {admitCashRequest,admitAttachRequest,admitAttachedCash,sameCashSchedule,type AttachedCash,type PlannerCashRequest} from "./planner-dated-cash";
import {cashReviewDay} from "./cash-review-day";
import {admitPlannerRoadmap,type PlannerRoadmap} from "./planner-roadmap";
type Schema=components["schemas"];
export type PlannerFactField=Schema["FactEditPatch"]["field"];
export type PlannerEdit=Schema["FounderPlannerEditRequest"];
export type PlannerSave=Schema["FounderPlannerReviewSaveRequest"];
export type PlannerSaveProof=Readonly<{ventureId:string;ventureRevision:number;alreadySaved:boolean}>;
type Fact=Readonly<{id:string;field:PlannerFactField;value:string;unknown:boolean;provenance:Schema["FounderStatementRecord"]["provenance"];paise:number|null}>;
type Category="food"|"tailoring"|"retail_vending"|"care_repair"|"tuition"|"crafts"|"custom";
type EntryMode=Schema["FounderPlannerCaseDetail"]["entry_mode"];
export type PlannerProposal=Readonly<{id:string;field:PlannerFactField;action:Schema["DraftFactSuggestion"]["action"];value:string;unknown:boolean;paise:number|null;openingPaise:number|null;cashEvents:readonly Readonly<{day:number;label:string;kind:Schema["DatedCashEventInputDTO"]["kind"];paise:number;sequence:number}>[];status:Schema["DraftFactSuggestion"]["status"];revision:number;sourceTurnId:string}>;
export type PlannerCaseView=Readonly<{ref:PlannerCaseRef;turn:PlannerTurn;status:"active"|"paused"|"revoked";facts:readonly Fact[];proposals:readonly PlannerProposal[];category:Category;entryMode:EntryMode;suggestedCategory:Category|null;suggestedEntryMode:EntryMode|null;roadmap:PlannerRoadmap|null;savedVentureId:string|null;attachedCash:AttachedCash|null}>;
export interface PlannerLocalApiPort extends Omit<PlannerFixturePort,"mode"> {
 readonly mode:"synthetic_api";
 readCase:(caseId:string,signal:AbortSignal)=>Promise<unknown>;
 editCase:(caseId:string,body:PlannerEdit,signal:AbortSignal)=>Promise<unknown>;
 saveCase:(caseId:string,body:PlannerSave,signal:AbortSignal)=>Promise<unknown>;
 /** Separate, read-only deterministic scenario; does not edit or save the case. */
 previewCash?:(ref:PlannerCaseRef,body:PlannerCashRequest,signal:AbortSignal)=>Promise<unknown>;
}
export class PlannerApiHold extends Error {
 constructor(readonly kind:"retryable"|"budget"|"stale"|"authority"|"uncertain"){super("Planner request held");this.name="PlannerApiHold"}
}
/** Safe terminal hold for the private synthetic route, never a retry grant. */
export class PrivateSessionHold extends Error{constructor(readonly reason:"uncertain"|"provider_unavailable"="uncertain"){super("Private synthetic session held");this.name="PrivateSessionHold"}}
export const localPlannerEnabled=import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API==="true";
const owners=new Set(["a1000000-0000-4000-8000-000000000001","b1000000-0000-4000-8000-000000000002"]);
const token=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u.test(v);
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(v);
const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;
const exact=(v:unknown,ks:readonly string[])=>{const o=obj(v);return !!o&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k))};
const positive=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
const nonnegative=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const safe=(v:unknown,max:number,sanitize:(s:string)=>string,allowEmpty=false):v is string=>typeof v==="string"&&(allowEmpty||v.length>0)&&Array.from(v).length<=max&&v.trim()===v&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(v)&&plannerDisplayTextSafe(v,sanitize);
const currentDay=cashReviewDay; // C1 now pins trusted IST civil day.
export const samePlannerRef=(a:unknown,b:PlannerCaseRef)=>{const r=obj(a);return exact(r,["case_id","snapshot_id","revision","as_of"])&&r!.case_id===b.case_id&&r!.snapshot_id===b.snapshot_id&&r!.revision===b.revision&&r!.as_of===b.as_of;};
const fields=new Set<PlannerFactField>(["authored_utterance","skills","education","experience","work_place","sell_place","channel","resources_equipment","help_available","available_time","available_capital","cash_pool","household_reserve","potential_customers","buyer_observations","business_idea","premises","sourcing_notes","pricing_notes","financing_requested","dated_cash_event","constraint","other"]);
const categories=new Set<Category>(["food","tailoring","retail_vending","care_repair","tuition","crafts","custom"]);
const entryModes=new Set<EntryMode>(["discover_skill","challenge_idea","existing_operator"]);


// Only validated, current fields are projected for rendering. No raw receipt,
// provider text, evidence URL, telemetry claim or downstream command is rendered.
function admitCaseWithTelemetry(raw:unknown,locale:PlannerLocale,day:string,sanitize:(s:string)=>string,expected:PlannerTurn|undefined,admitTelemetry:(rows:readonly unknown[],turn:PlannerTurn,expected:PlannerTurn|undefined)=>boolean,allowEmpty=false):PlannerCaseView|null{
 const d=obj(raw);if(!d||d.locale!==locale||!["active","paused","revoked"].includes(String(d.status))||!Array.isArray(d.telemetry)||d.telemetry.length>100||(!allowEmpty&&!d.telemetry.length)||!categories.has(d.business_category as Category)||!entryModes.has(d.entry_mode as EntryMode)||d.suggested_category!==null&&!categories.has(d.suggested_category as Category)||d.suggested_entry_mode!==null&&!entryModes.has(d.suggested_entry_mode as EntryMode))return null;
 const turn=admitPlannerTurn(d.latest_turn,locale,null,new Set(),day);
 if(!turn||!plannerTurnDisplaySafe(turn,sanitize)||!samePlannerRef(d.case_ref,turn.case_ref)||d.stage!==turn.stage||expected&&JSON.stringify(turn)!==JSON.stringify(expected))return null;
 if(!admitTelemetry(d.telemetry,turn,expected))return null;
 const cleanFacts:Fact[]=[],factIds=new Set<string>();if(!Array.isArray(d.founder_statements)||d.founder_statements.length>160)return null;
 for(const rawFact of d.founder_statements){const f=obj(rawFact);if(!f||!token(f.fact_id)||!fields.has(f.field as PlannerFactField)||factIds.has(f.fact_id)||!["founder_verbatim","founder_confirmed_edit"].includes(String(f.provenance))||(f.field==="authored_utterance")!==(f.provenance==="founder_verbatim")||!(f.paise_value===null||nonnegative(f.paise_value))||typeof f.is_unknown!=="boolean"||!["current","superseded","withdrawn"].includes(String(f.status))||!positive(f.reported_at_revision)||f.reported_at_revision>turn.case_ref.revision||!safe(f.value,240,sanitize,true))return null;
  factIds.add(f.fact_id);
  if(f.status==="current"){if(cleanFacts.some(old=>old.field===f.field))return null;cleanFacts.push(Object.freeze({id:f.fact_id,field:f.field as PlannerFactField,value:f.value,unknown:f.is_unknown,provenance:f.provenance as Fact["provenance"],paise:f.paise_value as number|null}))}
 }
 const proposals:PlannerProposal[]=[],proposalIds=new Set<string>();
 if(!Array.isArray(d.proposed_fact_extractions)||d.proposed_fact_extractions.length>300)return null;
 for(const x of d.proposed_fact_extractions){const f=obj(x);
  if(!f||!token(f.draft_id)||proposalIds.has(f.draft_id)||!fields.has(f.field as PlannerFactField)||f.field==="authored_utterance"||!["set","withdraw","mark_unknown"].includes(String(f.action))||typeof f.is_unknown!=="boolean"||!safe(f.value,240,sanitize,true)||!(f.paise_value===null||nonnegative(f.paise_value))||!(f.dated_cash_opening_paise===null||nonnegative(f.dated_cash_opening_paise))||!["unconfirmed_model_suggestion","confirmed","rejected","superseded"].includes(String(f.status))||!positive(f.proposed_at_revision)||f.proposed_at_revision>turn.case_ref.revision||!token(f.source_turn_id)||!d.telemetry.some(t=>obj(t)?.turn_id===f.source_turn_id)||!Array.isArray(f.dated_cash_events)||f.dated_cash_events.length>100)return null;
  const cashEvents:PlannerProposal["cashEvents"][number][]=[];
  for(const e of f.dated_cash_events){const r=obj(e);if(!r||!exact(r,["day_index","label","kind","amount_paise","sequence"])||!nonnegative(r.day_index)||r.day_index>366||!safe(r.label,120,sanitize)||!["inflow","outflow","reserve_hold"].includes(String(r.kind))||!nonnegative(r.amount_paise)||!nonnegative(r.sequence))return null;
    cashEvents.push(Object.freeze({day:r.day_index,label:r.label,kind:r.kind as PlannerProposal["cashEvents"][number]["kind"],paise:r.amount_paise,sequence:r.sequence}));}
  if((f.field!=="dated_cash_event"&&(f.dated_cash_opening_paise!==null||cashEvents.length>0))||(cashEvents.length>0&&f.dated_cash_opening_paise===null))return null;
  proposalIds.add(f.draft_id);
  if(f.status==="unconfirmed_model_suggestion"&&proposals.some(p=>p.status===f.status&&p.field===f.field))return null;
  proposals.push(Object.freeze({id:f.draft_id,field:f.field as PlannerFactField,action:f.action as PlannerProposal["action"],value:f.value,unknown:f.is_unknown,paise:f.paise_value as number|null,openingPaise:f.dated_cash_opening_paise as number|null,cashEvents:Object.freeze(cashEvents),status:f.status as PlannerProposal["status"],revision:f.proposed_at_revision,sourceTurnId:f.source_turn_id}));
 }
 let roadmap:PlannerCaseView["roadmap"]=null;
 if(d.establishment_roadmap!==null&&d.establishment_roadmap!==undefined){
  roadmap=admitPlannerRoadmap(d.establishment_roadmap,d.model_hypotheses,turn.case_ref.revision,sanitize);
  if(!roadmap)return null;
 }
 const attachedCash=admitAttachedCash(d.confirmed_dated_cash_schedule,d.checked_calculations,turn.case_ref,sanitize);if(attachedCash===undefined)return null;
 if(d.persisted_venture_id!==null&&d.persisted_venture_id!==undefined&&!uuid(d.persisted_venture_id))return null;
 return Object.freeze({ref:turn.case_ref,turn,status:d.status as PlannerCaseView["status"],facts:Object.freeze(cleanFacts),proposals:Object.freeze(proposals),category:d.business_category as Category,entryMode:d.entry_mode as EntryMode,suggestedCategory:d.suggested_category as Category|null,suggestedEntryMode:d.suggested_entry_mode as EntryMode|null,roadmap,savedVentureId:typeof d.persisted_venture_id==="string"?d.persisted_venture_id:null,attachedCash});
}
/** Existing local mock contract stays mock-only. The private live proof has its
 * own independent exact session decoder and does not use this function. */
export function admitPlannerCase(raw:unknown,locale:PlannerLocale,day:string,sanitize:(s:string)=>string,expected?:PlannerTurn):PlannerCaseView|null{
 return admitCaseWithTelemetry(raw,locale,day,sanitize,expected,(rows,turn,wanted)=>
  !rows.some(x=>{const t=obj(x);return !t||!token(t.turn_id)||t.execution_mode!=="mock_injected"||t.validation_passed!==true||t.finish_reason!=="STOP"||t.attempts!==1||!nonnegative(t.input_tokens)||!nonnegative(t.output_tokens)||!nonnegative(t.latency_ms)})
  &&(!wanted||rows.some(x=>obj(x)?.turn_id===turn.turn_id)));
}

export type OwnerLiveCaseProjection=Readonly<{view:PlannerCaseView;latestModelId:string|null}>;
const actualTelemetryKeys=["turn_id","actual_model_id","requested_model_id","execution_mode","finish_reason","attempts","input_tokens","output_tokens","latency_ms","validation_passed","repair_attempted"] as const;
const strictExact=(raw:unknown,keys:readonly string[])=>{if(!raw||typeof raw!=="object"||Array.isArray(raw))return false;const p=Object.getPrototypeOf(raw),d=Object.getOwnPropertyDescriptors(raw);return (p===Object.prototype||p===null)&&Reflect.ownKeys(d).length===keys.length&&keys.every(k=>Object.hasOwn(d,k)&&Object.hasOwn(d[k],"value"))};
const canonicalCaseKeys=["case_ref","entry_mode","business_category","suggested_entry_mode","suggested_category","locale","stage","status","persisted_venture_id","founder_statements","proposed_fact_extractions","model_hypotheses","verified_evidence","confirmed_dated_cash_schedule","checked_calculations","establishment_roadmap","decision_receipt","latest_turn","telemetry"] as const;
/** Pure projection for an independently authorized owner-live adapter, not
 * permission to send. No mock, repair, mixed model history or fabricated
 * attestation. A resumed deterministic blocked edit can be read but not
 * represented as a newly model-generated turn. */
export function admitOwnerLivePlannerCase(raw:unknown,locale:PlannerLocale,day:string,sanitize:(s:string)=>string,pinnedModel:string,expected?:PlannerTurn,allowResumedEmpty=false):OwnerLiveCaseProjection|null{
 if(!token(pinnedModel)||!strictExact(raw,canonicalCaseKeys))return null;
 let latestModelId:string|null=null;
 const view=admitCaseWithTelemetry(raw,locale,day,sanitize,expected,(rows,turn,wanted)=>{
  const ids=new Set<string>();
  for(const x of rows){
   const t=obj(x);if(!t||!strictExact(t,actualTelemetryKeys)||!token(t.turn_id)||ids.has(t.turn_id)||t.execution_mode!=="live_gemini"||
     t.actual_model_id!==pinnedModel||t.requested_model_id!==pinnedModel||t.finish_reason!=="STOP"||t.attempts!==1||
     t.validation_passed!==true||t.repair_attempted!==false||!positive(t.input_tokens)||!positive(t.output_tokens)||!positive(t.latency_ms)||t.output_tokens>8192||t.input_tokens+t.output_tokens>90112)return false;
   ids.add(t.turn_id);
  }
  if(ids.has(turn.turn_id)){if(obj(rows.at(-1))?.turn_id!==turn.turn_id)return false;latestModelId=pinnedModel;return true}
  return !wanted&&(allowResumedEmpty&&rows.length===0||turn.interaction.kind==="task"&&turn.interaction.task.status==="blocked");
 },allowResumedEmpty&&!expected);
 return view?Object.freeze({view,latestModelId}):null;
}

/** Only a separately gated disposable normal-owner contract test port may
 * call this pure projection; never generates a real-model badge. */
export function admitOwnerContractPlannerCase(raw:unknown,locale:PlannerLocale,day:string,sanitize:(s:string)=>string,expected?:PlannerTurn,allowResumedEmpty=false):PlannerCaseView|null{
 return admitCaseWithTelemetry(raw,locale,day,sanitize,expected,(rows,turn,wanted)=>
  !rows.some(x=>{const t=obj(x);return !t||!token(t.turn_id)||t.execution_mode!=="mock_injected"||t.validation_passed!==true||t.finish_reason!=="STOP"||t.attempts!==1||!nonnegative(t.input_tokens)||!nonnegative(t.output_tokens)||!nonnegative(t.latency_ms)})
  &&(!wanted||rows.some(x=>obj(x)?.turn_id===turn.turn_id)),allowResumedEmpty&&!expected);
}

// The founder explicitly checks one proposal. Schedule and financing choices
// need their own complete reviewed controls, not an inferred generic confirmation.
export const proposalConfirmable=(p:PlannerProposal)=>p.status==="unconfirmed_model_suggestion"&&p.field!=="dated_cash_event"&&p.field!=="financing_requested"&&p.field!=="cash_pool"&&p.field!=="authored_utterance"&&(p.action==="set"?!p.unknown&&!!p.value&&(new Set(["available_capital","household_reserve"]).has(p.field)?p.paise!==null:p.paise===null):p.action==="mark_unknown"?p.unknown&&p.paise===null:!p.unknown&&p.paise===null);
export function admitsReviewedEdit(before:PlannerCaseView,after:PlannerCaseView,body:PlannerEdit){
 if(before.status!=="active"||after.status!=="active"||before.savedVentureId!==after.savedVentureId||before.ref.case_id!==after.ref.case_id||before.ref.as_of!==after.ref.as_of||after.ref.revision!==before.ref.revision+1||after.ref.snapshot_id===before.ref.snapshot_id||body.expected_revision!==before.ref.revision||body.expected_snapshot_id!==before.ref.snapshot_id||body.expected_as_of!==before.ref.as_of||body.locale!==before.turn.locale||after.turn.interaction.kind!=="task"||after.turn.interaction.task.status!=="blocked")return false;
 if(body.confirm_financing_requested!=null||body.clear_dated_cash||body.withdraw_chosen_plan||body.next_status!=null)return false;
 const confirm=body.confirm_draft_ids??[],reject=body.reject_draft_ids??[],updates=body.updates??[];
 const cat=body.confirm_business_category,entry=body.confirm_entry_mode,schedule=body.dated_cash_schedule;
 if(confirm.length+reject.length+updates.length+Number(cat!=null)+Number(entry!=null)+Number(schedule!=null)!==1)return false;
 const eq=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
 if(before.suggestedCategory!==after.suggestedCategory||before.suggestedEntryMode!==after.suggestedEntryMode)return false;
 if(cat!=null){if(cat!==before.suggestedCategory||after.category!==cat||before.entryMode!==after.entryMode)return false;}
 else if(entry!=null){if(entry!==before.suggestedEntryMode||after.entryMode!==entry||before.category!==after.category)return false;}
 else if(before.category!==after.category||before.entryMode!==after.entryMode)return false;
 if(schedule!=null){
  const previous=before.attachedCash?.schedule,attached=after.attachedCash?.schedule;
  if(!admitAttachRequest(schedule,before.ref.as_of,before.turn.locale)||body.expected_dated_cash_schedule_revision!==(previous?.schedule_revision??0)||!attached||!sameCashSchedule(schedule,attached)||attached.confirmed_at_case_revision!==after.ref.revision||attached.confirmed_as_of!==after.ref.as_of||!(previous?attached.schedule_revision===previous.schedule_revision+1:attached.schedule_revision>0)||!after.attachedCash||!eq(before.facts,after.facts)||!eq(before.proposals,after.proposals))return false;
 }else{
  // A reviewed capital withdrawal/unknown explicitly revokes the dated-cash
  // basis. Only that exact current, confirmable proposal may remove the
  // checked attachment; rejecting it or editing any other fact cannot.
  const revoked=confirm.length===1&&before.proposals.some(p=>p.id===confirm[0]&&proposalConfirmable(p)&&p.field==="available_capital"&&(p.action==="withdraw"||p.action==="mark_unknown"));
  if(body.expected_dated_cash_schedule_revision!=null||(revoked?after.attachedCash!==null:!eq(before.attachedCash,after.attachedCash)))return false;
 }
 const changed=confirm.length>0||updates.length>0||cat!=null||entry!=null||schedule!=null;
 if(changed&&before.roadmap&&!after.roadmap?.stale)return false;
 if(confirm.length||reject.length){
  const id=(confirm[0]??reject[0]),old=before.proposals.find(p=>p.id===id),next=after.proposals.find(p=>p.id===id);
  if(!old||old.status!=="unconfirmed_model_suggestion"||!next||!eq({...next,status:old.status},old))return false;
  const remaining=(v:PlannerCaseView)=>v.proposals.filter(p=>p.id!==id);
  if(!eq(remaining(before),remaining(after)))return false;
  if(confirm.length){if(!proposalConfirmable(old)||next.status!=="confirmed")return false;
   const independent=(v:PlannerCaseView)=>v.facts.filter(f=>f.field!==old.field);
   if(!eq(independent(before),independent(after)))return false;
   const fact=after.facts.find(f=>f.field===old.field),value=old.action==="mark_unknown"?(old.value||"Unknown").slice(0,200):old.value;
   if(old.action==="withdraw"?!!fact:!fact||fact.provenance!=="founder_confirmed_edit"||fact.value!==value||fact.unknown!==old.unknown||fact.paise!==old.paise)return false;
  }else if(next.status!=="rejected"||!eq(before.facts,after.facts))return false;
 }else{
  if(!eq(before.proposals,after.proposals))return false;
  if(updates.length){
   const patch=updates[0],original=before.facts.find(f=>f.field===patch.field),fact=after.facts.find(f=>f.field===patch.field);
   if(!original||original.provenance!=="founder_confirmed_edit"||!fact||fact.provenance!=="founder_confirmed_edit"||["authored_utterance","available_capital","cash_pool","household_reserve","dated_cash_event","financing_requested"].includes(patch.field)||patch.paise_value!=null||!["set","mark_unknown"].includes(patch.action)||!eq(before.facts.filter(f=>f.field!==patch.field),after.facts.filter(f=>f.field!==patch.field)))return false;
   if(patch.action==="set"?fact.unknown||fact.value!==patch.value||fact.paise!==null:!fact.unknown||fact.value!=="Unknown"||fact.paise!==null)return false;
  }else if(!eq(before.facts,after.facts))return false;
 }
 return true;
}
export function admitPlannerSave(raw:unknown,expected:PlannerCaseRef):PlannerSaveProof|null{
 const r=obj(raw),h=obj(r?.downstream_handoff);if(!r||!h||r.saved!==true||typeof r.already_saved!=="boolean"||!uuid(r.venture_id)||!positive(r.venture_case_revision)||!samePlannerRef(r.case_ref,expected)||
 h.venture_id!==r.venture_id||h.venture_case_revision!==r.venture_case_revision||h.committed_money_or_order!==false||h.requires_separate_approval!==true)return null;
 return Object.freeze({ventureId:r.venture_id,ventureRevision:r.venture_case_revision,alreadySaved:r.already_saved});
}
// C1 5305996 closed provider hold diagnostics. They are used only to
// disambiguate the existing safe hold/retry branches, never shown as copy,
// logged, or used to admit a provider turn.
const legacyHoldKeys=["error_code","status","message","retryable","requested_model","observed_model","finish_reason","attempts","budget_remaining","provider_status","state_mutated"] as const;
const diagnosticHoldKeys=[...legacyHoldKeys,"rejection_reason","diagnostics"] as const;
const rejectionReasons=new Set(["attempt_budget_exhausted","cached_tokens_invalid_or_out_of_bounds","candidate_json_malformed","candidate_not_object","candidate_tokens_invalid_or_out_of_bounds","candidates_missing_or_empty","content_missing","credentials_missing","finish_reason_missing","finish_reason_not_stop","invalid_text_part","model_version_mismatch","model_version_missing","multiple_candidates_returned","non_text_part_disallowed","part_not_object","parts_count_exceeded","parts_missing_or_empty","planner_output_validation_failed","prompt_blocked","prompt_tokens_invalid_or_out_of_bounds","provider_http_error","provider_timeout","provider_unavailable","response_not_json","response_not_object","text_empty","text_length_exceeded","thought_content_part_disallowed","thought_signature_invalid_metadata","thought_signature_non_final_part","thought_signature_without_text","thought_tokens_invalid_or_out_of_bounds","token_total_accounting_mismatch","tool_call_part_disallowed","tool_use_tokens_disallowed","total_tokens_missing_or_out_of_bounds","unexpected_content_role","usage_metadata_missing"]);
const safeFinishReasons=new Set(["BLOCKLIST","BLOCK_REASON_UNSPECIFIED","FINISH_REASON_UNSPECIFIED","IMAGE_SAFETY","LANGUAGE","MALFORMED_FUNCTION_CALL","MAX_TOKENS","NO_IMAGE","OTHER","OTHER_UNKNOWN","PROHIBITED_CONTENT","RECITATION","SAFETY","SPII","STOP","UNEXPECTED_TOOL_CALL"]);
const diagnosticAxes={
 candidate_completeness:["malformed_structure","missing_or_empty","multiple_candidates","not_evaluated","parts_unbounded","prompt_blocked","single_complete","text_empty_or_unbounded"],
 finish_reason_status:["blocked_prompt","malformed_function_call","max_tokens","missing","not_evaluated","other_non_stop","recitation","safety","stop","unexpected_tool_call"],
 thought_or_tool_content:["non_text_part_present","none","not_evaluated","thought_part_present","tool_part_present"],
 final_text_thought_signature:["absent","invalid_metadata","missing_text","non_final_part","not_evaluated","valid_final_text"],
 token_accounting:["cached_tokens_invalid","candidate_tokens_invalid","missing_metadata","not_evaluated","prompt_tokens_invalid","thought_tokens_invalid","tool_use_tokens_disallowed","total_mismatch","total_tokens_invalid","verified","verified_with_thoughts"]
} as const;
function closedProviderDiagnostics(raw:unknown):boolean{
 if(raw===null)return true;
 const d=obj(raw);return !!d&&exact(d,Object.keys(diagnosticAxes))&&Object.entries(diagnosticAxes).every(([key,values])=>typeof d[key]==="string"&&(values as readonly string[]).includes(d[key] as string));
}
// C1 validator rejects only after the gateway supplied a complete candidate.
// This sixth axis is a closed classification, never provider text or a retry grant by itself.
const validationCategories=new Set(["payload_malformed","stage_invalid","locale_script_mismatch","unrequested_loan_push","unsupported_claim_or_guarantee","disallowed_url_or_contact","fabricated_evidence_ref","missing_evidence_or_unknowns","option_duplicate_or_reused","question_repeated_or_multi","task_invalid_or_repeated","roadmap_missing_or_incomplete","roadmap_phase_invalid","contract_parity_failed","other_validation_error"]);
function closedValidationDiagnostics(raw:unknown):boolean{
 const d=obj(raw);return !!d&&exact(d,[...Object.keys(diagnosticAxes),"validation_category"])&&typeof d.validation_category==="string"&&validationCategories.has(d.validation_category)&&d.candidate_completeness==="single_complete"&&d.finish_reason_status==="stop"&&d.thought_or_tool_content==="none"&&(d.final_text_thought_signature==="absent"||d.final_text_thought_signature==="valid_final_text")&&(d.token_accounting==="verified"||d.token_accounting==="verified_with_thoughts");
}
function extendedRetryMatches(d:Record<string,unknown>):boolean{
 const diag=obj(d.diagnostics),reason=d.rejection_reason;
 const none=!!diag&&Object.values(diag).every(v=>v==="not_evaluated");
 const noObserved=d.observed_model===null&&d.finish_reason===null;
 const responseOk=d.provider_status===200;
 switch(d.error_code){
  case "PLANNER_PROVIDER_UNAVAILABLE":return reason==="provider_unavailable"&&none&&noObserved&&(d.provider_status===null||d.provider_status===429||d.provider_status===503);
  case "PLANNER_PROVIDER_TIMEOUT":return reason==="provider_timeout"&&none&&noObserved&&(d.provider_status===null||d.provider_status===504);
  case "PLANNER_OUTPUT_MALFORMED":
   if(reason==="response_not_json"||reason==="response_not_object")return none&&noObserved&&responseOk;
   return reason==="candidate_json_malformed"&&responseOk&&d.observed_model===d.requested_model&&d.finish_reason==="STOP"&&!!diag&&diag.candidate_completeness==="single_complete"&&diag.finish_reason_status==="stop"&&diag.thought_or_tool_content==="none"&&(diag.final_text_thought_signature==="absent"||diag.final_text_thought_signature==="valid_final_text")&&(diag.token_accounting==="verified"||diag.token_accounting==="verified_with_thoughts");
  case "PLANNER_OUTPUT_REJECTED":return reason==="planner_output_validation_failed"&&(d.diagnostics===null||closedValidationDiagnostics(d.diagnostics))&&token(d.observed_model)&&d.finish_reason==="STOP"&&d.provider_status===null&&positive(d.budget_remaining);
  default:return false;
 }
}
function providerHold(status:number,raw:unknown,allowExhausted=false):PlannerApiHold["kind"]|null{
 const d=obj(raw);if(!d)return null;
 // The exact 11-key C1 36086ea wire is still served by the already-verified
 // local mock baseline. Accept that complete legacy shape during integration,
 // never a partial/extra diagnostics envelope.
 const legacy=exact(d,legacyHoldKeys),extended=exact(d,diagnosticHoldKeys);
 if((!legacy&&!extended)||typeof d.error_code!=="string"||d.status!=="hold"||typeof d.retryable!=="boolean"||d.state_mutated!==false||d.requested_model!=="gemini-3.5-flash-lite"||!(d.attempts===0||d.attempts===1)||!(d.observed_model===null||typeof d.observed_model==="string")||!(d.finish_reason===null||typeof d.finish_reason==="string")||!(d.budget_remaining===null||nonnegative(d.budget_remaining))||!(d.provider_status===null||positive(d.provider_status))||typeof d.message!=="string")return null;
 if(extended&&(typeof d.rejection_reason!=="string"||!rejectionReasons.has(d.rejection_reason)||!(closedProviderDiagnostics(d.diagnostics)||d.error_code==="PLANNER_OUTPUT_REJECTED"&&d.rejection_reason==="planner_output_validation_failed"&&closedValidationDiagnostics(d.diagnostics))||(d.finish_reason!==null&&!safeFinishReasons.has(d.finish_reason as string))))return null;
 if(status===429&&d.error_code==="PLANNER_ATTEMPT_BUDGET_EXHAUSTED"&&d.retryable===false&&d.attempts===0)return d.budget_remaining===0&&d.observed_model===null&&d.finish_reason===null&&d.provider_status===null&&(!extended||d.rejection_reason==="attempt_budget_exhausted"&&d.diagnostics===null)?"budget":null;
 if(d.retryable!==true||d.attempts!==1||!allowExhausted&&d.budget_remaining===0)return null;
 if(extended&&!extendedRetryMatches(d))return null;
 return status===502&&["PLANNER_OUTPUT_MALFORMED","PLANNER_OUTPUT_REJECTED"].includes(d.error_code)||status===503&&d.error_code==="PLANNER_PROVIDER_UNAVAILABLE"||status===504&&d.error_code==="PLANNER_PROVIDER_TIMEOUT"?"retryable":null;
}
/** Presentation-only classification for an exact, current private session hold.
 * A spent final attempt remains a valid provider-unavailable report, never a retry grant. */
export function privateProviderUnavailable(status:number,raw:unknown):boolean{
 const d=obj(raw);
 return !!d&&status===503&&exact(d,diagnosticHoldKeys)&&d.error_code==="PLANNER_PROVIDER_UNAVAILABLE"&&providerHold(status,d,true)==="retryable";
}
function localOrigin(){
 if(typeof window==="undefined"||window.location.hostname!=="127.0.0.1"||window.location.protocol!=="http:")return false;
 try{return new URL(API_BASE_URL||window.location.origin,window.location.origin).origin===window.location.origin;}catch{return false}
}
// Only the explicitly enabled, same-origin loopback synthetic owner lane
// supports both canonical planner turns and their saved-plan readback.
export function localPlannerFixtureOwnerAvailable(ownerId:string,authToken:string):boolean{
 return localPlannerEnabled&&localOrigin()&&owners.has(ownerId)&&authToken===COOKIE_SESSION_SENTINEL&&isCookieSessionMode()&&getClientAudienceMode()==="adult";
}
export function createLocalPlannerPort({ownerId,sessionGeneration,authToken,locale,isCurrent,onOwnerMismatch}:{ownerId:string;sessionGeneration:number;authToken:string;locale:PlannerLocale;isCurrent:()=>boolean;onOwnerMismatch:()=>void}):PlannerLocalApiPort|null{
 if(!localPlannerFixtureOwnerAvailable(ownerId,authToken)||!positive(sessionGeneration))return null;
 const day=currentDay();let retired=false;
 const live=()=>!retired&&isCurrent()&&localOrigin()&&isCookieSessionMode()&&getClientAudienceMode()==="adult"&&currentDay()===day;
 function requireLive(signal:AbortSignal){if(!live()||signal.aborted)throw new PlannerApiHold("authority")}
 async function json(path:string,signal:AbortSignal,body?:Schema["PlannerRequest"]|PlannerEdit|PlannerSave|PlannerCashRequest,turn=false,pinnedCsrf?:string|null){
  requireLive(signal);const write=body!==undefined,csrf=write?pinnedCsrf:null;
  if(write&&(!csrf||getActiveCsrfToken()!==csrf))throw new PlannerApiHold("authority");
  let res:Response,raw:unknown;
  const timeout=new AbortController(),cancel=()=>timeout.abort(),timer=setTimeout(cancel,30000);signal.addEventListener("abort",cancel,{once:true});
  try{
   res=await fetch(path,{method:write?"POST":"GET",credentials:"same-origin",redirect:"error",cache:"no-store",signal:timeout.signal,headers:{"Accept-Language":locale,"X-Sahayak-Audience":"adult",...(write?{"Content-Type":"application/json","X-CSRF-Token":csrf!}:{})},...(write?{body:JSON.stringify(body)}:{})});
   const content=res.headers.get("content-type")||"";if(!content.toLowerCase().includes("application/json"))throw Error("held");
   const text=await res.text();if(text.length>512000)throw Error("held");raw=JSON.parse(text);
  }catch{throw new PlannerApiHold("uncertain")}finally{clearTimeout(timer);signal.removeEventListener("abort",cancel)}
  requireLive(signal);
  // Exact C1 now marks private auth/planner responses no-store too.
  if(!/\bno-store\b/iu.test(res.headers.get("cache-control")||""))throw new PlannerApiHold("uncertain");
  if(!res.ok){const held=turn?providerHold(res.status,raw):null;if(held)throw new PlannerApiHold(held);throw new PlannerApiHold(res.status===409?"stale":res.status===401||res.status===403||res.status===404?"authority":"uncertain")}
  return raw;
 }
 async function owner(signal:AbortSignal){
  const identity=obj(await json("/v1/auth/me",signal));if(identity?.id!==ownerId||identity.practice_mode_enabled!==false){retired=true;onOwnerMismatch();throw new PlannerApiHold("authority")}
 }
 async function preflight(signal:AbortSignal){
  await owner(signal);const s=obj(await json("/v1/cofounder/planner/status",signal));
  if(!s||s.planner_enabled!==true||s.live_model_enabled!==false||s.real_founder_data_allowed!==false||s.real_calls_observed!==0||s.pinned_model!=="gemini-3.5-flash-lite")throw new PlannerApiHold("authority");return s;
 }
 const casePath=(id:string)=>{if(!token(id))throw new PlannerApiHold("authority");return "/v1/cofounder/planner/cases/"+encodeURIComponent(id)};
 async function scoped(path:string,signal:AbortSignal,body?:Schema["PlannerRequest"]|PlannerEdit|PlannerSave,turn=false,save=false){
  const csrf=body!==undefined?getActiveCsrfToken():null;
  const s=await preflight(signal);if(save&&s.emergency_stop_writes!==false)throw new PlannerApiHold("authority");
  // Capture before owner check: if another tab rotates cookie+CSRF, never submit a new owner token.
  if(body!==undefined&&(!csrf||getActiveCsrfToken()!==csrf)){retired=true;onOwnerMismatch();throw new PlannerApiHold("authority");}
  try{const result=await json(path,signal,body,turn,csrf);await owner(signal);return result;}
  catch(e){
   requireLive(signal);
   // A rejected POST can mean another tab changed the cookie after preflight.
   // Check identity once; never retry the mutation or hide a confirmed mismatch.
   try{await owner(signal)}catch{if(retired)throw new PlannerApiHold("authority");if(e instanceof PlannerApiHold&&e.kind==="retryable")throw new PlannerApiHold("uncertain")}
   throw e
  }
 }
 async function previewCash(ref:PlannerCaseRef,body:PlannerCashRequest,signal:AbortSignal){
  requireLive(signal);
  // Use the server-pinned IST civil day; never silently rebase held cash or due dates.
  const expected=Object.freeze({...ref}),payload=structuredClone(body);
  if(!token(expected.case_id)||!token(expected.snapshot_id)||!positive(expected.revision)||expected.as_of!==day||cashReviewDay()!==expected.as_of||!admitCashRequest(payload,s=>s,locale))throw new PlannerApiHold("authority");
  const csrf=getActiveCsrfToken(),url=casePath(expected.case_id);
  const checkCase=async()=>{const d=obj(await json(url,signal));if(d?.status!=="active"||!samePlannerRef(d.case_ref,expected)||cashReviewDay()!==expected.as_of)throw new PlannerApiHold("stale")};
  try{
   await preflight(signal);await checkCase();await owner(signal);
   if(!csrf||getActiveCsrfToken()!==csrf){retired=true;onOwnerMismatch();throw new PlannerApiHold("authority")}
   const raw=await json("/v1/finance/scenario-estimate",signal,payload,false,csrf);
   await owner(signal);await checkCase();await owner(signal);
   if(getActiveCsrfToken()!==csrf){retired=true;onOwnerMismatch();throw new PlannerApiHold("authority")}
   return raw;
  }catch(e){requireLive(signal);try{await owner(signal)}catch{if(retired)throw new PlannerApiHold("authority")};throw e}
 }
 return Object.freeze({mode:"synthetic_api",owner_id:ownerId,session_generation:sessionGeneration,snapshot_day:day,isCurrent:live,
  request:(body:PlannerRequest,signal:AbortSignal)=>(body.action as {kind:string}).kind==="message"?Promise.reject(new PlannerApiHold("authority")):scoped("/v1/cofounder/planner/turn",signal,body,true),
  readCase:(id:string,signal:AbortSignal)=>scoped(casePath(id),signal),
  editCase:(id:string,body:PlannerEdit,signal:AbortSignal)=>{if(body.expected_as_of!==day||body.clear_dated_cash||body.dated_cash_schedule!=null&&(!admitAttachRequest(body.dated_cash_schedule,day,locale)||!nonnegative(body.expected_dated_cash_schedule_revision)||!!body.updates?.length||!!body.confirm_draft_ids?.length||!!body.reject_draft_ids?.length||body.confirm_business_category!=null||body.confirm_entry_mode!=null||body.confirm_financing_requested!=null||body.withdraw_chosen_plan||body.next_status!=null))return Promise.reject(new PlannerApiHold("authority"));return scoped(casePath(id)+"/edit",signal,body)},
  saveCase:async(id:string,body:PlannerSave,signal:AbortSignal)=>{
   const expected={case_id:id,snapshot_id:body.expected_snapshot_id,revision:body.expected_revision,as_of:body.expected_as_of};
   if(body.expected_as_of!==day||cashReviewDay()!==day||body.founder_confirmed!==true||body.link_existing_venture_id!=null||!token(id)||!token(body.expected_snapshot_id)||!positive(body.expected_revision)||!token(body.operation_id))throw new PlannerApiHold("authority");
   const raw=await scoped(casePath(id)+"/review-save",signal,body,false,true),proof=admitPlannerSave(raw,expected);
   if(!proof||proof.ventureRevision!==1)throw new PlannerApiHold("uncertain");
   // The actual owner-scoped record, not a planner receipt alone, is the
   // verified handoff into My Business. No mutation or substitute ID on hold.
   const owned=obj(await scoped("/v1/venture-cases/"+encodeURIComponent(proof.ventureId),signal));
   if(!owned||owned.venture_id!==proof.ventureId||owned.case_revision!==proof.ventureRevision||owned.status!=="active"||owned.label!==body.plan_label||cashReviewDay()!==day)throw new PlannerApiHold("uncertain");
   return raw;
  },
  previewCash,
 });
}
