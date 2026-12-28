/** Private synthetic session decoder: intended for a separately reviewed,
 * one-run local diagnostic only. No network, production flags or runtime mount.
 * The server remains authoritative for scenario, budget, identity and action. */
import {admitPlannerTurn,plannerDisplayTextSafe,plannerTurnDisplaySafe,type PlannerAction,type PlannerCaseRef,type PlannerTurn} from "./planner-ui-contract";
import {PRIVATE_MODEL,PRIVATE_OPENING,PRIVATE_SCENARIO} from "./planner-private-live-api";
import {admitPlannerRoadmap,roadmapPhaseKeys,type PlannerRoadmap} from "./planner-roadmap";

export const PRIVATE_SESSION_PLAN=Object.freeze({
 scenario_id:PRIVATE_SCENARIO,locale:"hi" as const,opening:PRIVATE_OPENING,
 /** Closed local cross-check of C1's reviewed corpus; never invent a response
  * if the server does not currently allow it. */
 followups:Object.freeze([
  "Day 1 ko Rs 1800 stock dena hai, Day 2 ko Rs 700 bill dena hai, aur Day 4 ko Rs 900 mil sakta hai. Loan nahi chahiye.",
  "Main din mein 6 ghante de sakta hoon, wholesale price abhi confirm nahi hai.",
  "अभी तक की जानकारी के आधार पर दो अलग कारोबार मॉडल बताइए। बाकी जानकारी को अज्ञात रखें।"
 ]),
 ttl_seconds:900,max_attempts:3
});
type Row=Record<string,unknown>;
export const exactPrivateRow=(v:unknown,keys:readonly string[]):v is Row=>{
 if(!v||typeof v!=="object"||Array.isArray(v))return false;
 const proto=Object.getPrototypeOf(v),ds=Object.getOwnPropertyDescriptors(v);
 return (proto===Object.prototype||proto===null)&&Reflect.ownKeys(ds).length===keys.length&&keys.every(k=>Object.hasOwn(ds,k)&&Object.hasOwn(ds[k],"value"));
};
const row=(x:unknown):Row|null=>x&&typeof x==="object"&&!Array.isArray(x)?x as Row:null;
const token=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/u.test(v);
const integer=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const positive=(v:unknown):v is number=>integer(v)&&v>0;
const empty=(v:unknown)=>Array.isArray(v)&&v.length===0;
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const refKeys=["case_id","snapshot_id","revision","as_of"] as const;
export const samePrivateRef=(r:unknown,expected:PlannerCaseRef|null):boolean=>expected===null?r===null:exactPrivateRow(r,refKeys)&&refKeys.every(k=>r[k]===expected[k]);
const ids=["tailor_te_roman","kirana_hi_hinglish","dairy_en_operating","zero_capital_hi"] as const;
const statusKeys=["auth_mode","permission_epoch","pinned_model","active_model_route","live_model_enabled","real_founder_data_allowed","synthetic_only_enforced","adult_audience_verified","egress_consent_granted","approved_synthetic_scenario_ids","synthetic_session","allowed_next_turn","case_bound","case_ref","synthetic_approved","synthetic_scenario_id","turns_recorded","live_gemini_turns","mock_injected_turns","actual_live_gemini_verified","total_input_tokens","total_output_tokens","total_thoughts_tokens","total_tokens","last_turn"] as const;
const leaseKeys=["synthetic_session_id","scenario_id","locale","status","created_at","expires_at","remaining_seconds","max_attempts","attempts_used","attempts_remaining","bound_case_id","bound_case_revision","bound_snapshot_id","bound_as_of"] as const;
const nextKeys=["can_advance","blocked_reason","expected_locale","expected_case_ref","allowed_actions","allowed_confirmed_edits_available","allowed_dated_cash_schedule_available"] as const;
const actionKeys=["kind","question_id","hypothesis_id","task_id","allowed_texts","label"] as const;
const usageKeys=["turn_id","requested_model_id","actual_model_id","execution_mode","finish_reason","attempts","input_tokens","output_tokens","thoughts_tokens","total_tokens","latency_ms","final_text_thought_signature_present","validation_passed"] as const;
const telemetryKeys=["turn_id","requested_model_id","actual_model_id","execution_mode","finish_reason","attempts","input_tokens","output_tokens","latency_ms","validation_passed","repair_attempted"] as const;
export type PrivateSessionLease=Readonly<{id:string;created:string;expires:string;remainingSeconds:number;maxAttempts:number;attemptsUsed:number;status:"active"|"budget_exhausted"|"revoked"|"expired"}>;
export type SessionUsage=Readonly<{turnId:string;input:number;output:number;thoughts:number;total:number;latencyMs:number;signature:boolean}>;
export type SessionTurn=Readonly<{turn:PlannerTurn;action:PlannerAction;usage:SessionUsage}>;
export type SessionStatus=Readonly<{lease:PrivateSessionLease;choices:readonly PlannerAction[];usage:SessionUsage|null;totals:Readonly<{input:number;output:number;thoughts:number;total:number}>;blocked:"none"|"attempt_budget_exhausted"|"no_remaining_synthetic_utterances"}>;
const zeroTotals=()=>({input:0,output:0,thoughts:0,total:0});
function statusBase(v:unknown,epoch:number,closing=false):v is Row{
 return exactPrivateRow(v,statusKeys)&&positive(epoch)&&v.auth_mode==="cookie"&&v.permission_epoch===epoch&&v.pinned_model===PRIVATE_MODEL&&
  (closing?["live_gemini_synthetic_only","live_model_disabled","blocked_by_kill_switch","blocked_by_environment"].includes(String(v.active_model_route)):v.active_model_route==="live_gemini_synthetic_only")&&
  (closing?typeof v.live_model_enabled==="boolean":v.live_model_enabled===true)&&v.real_founder_data_allowed===false&&v.synthetic_only_enforced===true&&v.adult_audience_verified===true&&
  (closing?typeof v.egress_consent_granted==="boolean":v.egress_consent_granted===true)&&Array.isArray(v.approved_synthetic_scenario_ids)&&v.approved_synthetic_scenario_ids.length===ids.length&&new Set(v.approved_synthetic_scenario_ids).size===ids.length&&ids.every(id=>(v.approved_synthetic_scenario_ids as unknown[]).includes(id));
}
function zeroState(v:Row){
 return v.case_bound===false&&v.case_ref===null&&v.synthetic_approved===null&&v.synthetic_scenario_id===null&&v.turns_recorded===0&&v.live_gemini_turns===0&&v.mock_injected_turns===0&&v.actual_live_gemini_verified===false&&v.total_input_tokens===0&&v.total_output_tokens===0&&v.total_thoughts_tokens===0&&v.total_tokens===0&&v.last_turn===null;
}
function nextShape(v:unknown):v is Row{
 return exactPrivateRow(v,nextKeys)&&typeof v.can_advance==="boolean"&&Array.isArray(v.allowed_actions)&&
 typeof v.allowed_confirmed_edits_available==="boolean"&&typeof v.allowed_dated_cash_schedule_available==="boolean";
}
export function admitSessionPreflight(v:unknown,epoch:number):boolean{
 if(!statusBase(v,epoch)||v.synthetic_session!==null||!zeroState(v)||!nextShape(v.allowed_next_turn))return false;
 const n=v.allowed_next_turn;
 return n.can_advance===false&&n.blocked_reason==="synthetic_session_required"&&n.expected_locale===null&&n.expected_case_ref===null&&empty(n.allowed_actions)&&n.allowed_confirmed_edits_available===false&&n.allowed_dated_cash_schedule_available===false;
}
const utc=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:\+00:00|Z)$/u.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,19)===v.slice(0,19);
function lease(v:unknown,previous:PrivateSessionLease|null):PrivateSessionLease|null{
 if(!exactPrivateRow(v,leaseKeys)||typeof v.synthetic_session_id!=="string"||!/^synth-[a-f0-9]{16}$/u.test(v.synthetic_session_id)||v.scenario_id!==PRIVATE_SESSION_PLAN.scenario_id||v.locale!==PRIVATE_SESSION_PLAN.locale||
  !(v.status==="active"||v.status==="budget_exhausted"||v.status==="revoked"||v.status==="expired")||!utc(v.created_at)||!utc(v.expires_at)||Date.parse(v.expires_at)-Date.parse(v.created_at)!==PRIVATE_SESSION_PLAN.ttl_seconds*1000||
  !integer(v.remaining_seconds)||v.remaining_seconds>PRIVATE_SESSION_PLAN.ttl_seconds||!positive(v.max_attempts)||v.max_attempts>PRIVATE_SESSION_PLAN.max_attempts||!integer(v.attempts_used)||v.attempts_used>v.max_attempts||v.attempts_remaining!==v.max_attempts-v.attempts_used||
  v.status==="active"&&(v.remaining_seconds<=0||v.attempts_remaining===0)||v.status==="budget_exhausted"&&(v.attempts_remaining!==0||v.remaining_seconds<=0)||v.status==="expired"&&v.remaining_seconds!==0)return null;
 const l=Object.freeze({id:v.synthetic_session_id,created:v.created_at,expires:v.expires_at,remainingSeconds:v.remaining_seconds,maxAttempts:v.max_attempts,attemptsUsed:v.attempts_used,status:v.status});
 if(previous&&(l.id!==previous.id||l.created!==previous.created||l.expires!==previous.expires||l.maxAttempts!==previous.maxAttempts||l.remainingSeconds>previous.remainingSeconds||l.attemptsUsed<previous.attemptsUsed))return null;
 return l;
}
function leaseRef(v:Row,ref:PlannerCaseRef|null){return ref===null?v.bound_case_id===null&&v.bound_case_revision===null&&v.bound_snapshot_id===null&&v.bound_as_of===null:v.bound_case_id===ref.case_id&&v.bound_case_revision===ref.revision&&v.bound_snapshot_id===ref.snapshot_id&&v.bound_as_of===ref.as_of}
function usage(u:unknown,turn:PlannerTurn):SessionUsage|null{
 if(!exactPrivateRow(u,usageKeys)||u.turn_id!==turn.turn_id||u.requested_model_id!==PRIVATE_MODEL||u.actual_model_id!==PRIVATE_MODEL||u.execution_mode!=="live_gemini"||u.finish_reason!=="STOP"||u.attempts!==1||u.validation_passed!==true||typeof u.final_text_thought_signature_present!=="boolean"||
  !positive(u.input_tokens)||u.input_tokens>65536||!positive(u.output_tokens)||u.output_tokens>4096||!integer(u.thoughts_tokens)||u.thoughts_tokens>16384||!positive(u.total_tokens)||u.total_tokens>86016||u.total_tokens!==u.input_tokens+u.output_tokens+u.thoughts_tokens||!integer(u.latency_ms))return null;
 return Object.freeze({turnId:turn.turn_id,input:u.input_tokens,output:u.output_tokens,thoughts:u.thoughts_tokens,total:u.total_tokens,latencyMs:u.latency_ms,signature:u.final_text_thought_signature_present});
}
const safeLiteral=(s:unknown,sanitize:(s:string)=>string):s is string=>typeof s==="string"&&s.length>0&&Array.from(s).length<=300&&s.trim()===s&&sanitize(s)===s&&plannerDisplayTextSafe(s,sanitize);
function nextActions(n:unknown,l:PrivateSessionLease,turn:PlannerTurn|null,used:ReadonlySet<string>,sanitize:(s:string)=>string):{choices:readonly PlannerAction[];blocked:SessionStatus["blocked"]}|null{
 if(!nextShape(n)||n.expected_locale!==PRIVATE_SESSION_PLAN.locale||!samePrivateRef(n.expected_case_ref,turn?.case_ref??null))return null;
 // Do not expose edit/schedule capability booleans as actions.
 if(n.can_advance===false){
  if(!empty(n.allowed_actions))return null;
  if(n.blocked_reason==="attempt_budget_exhausted"&&l.status==="budget_exhausted")return {choices:Object.freeze([]),blocked:n.blocked_reason};
  if(n.blocked_reason==="no_remaining_synthetic_utterances"&&l.status==="active"&&turn?.interaction.kind==="question"&&PRIVATE_SESSION_PLAN.followups.every(t=>used.has(t)))return {choices:Object.freeze([]),blocked:n.blocked_reason};
  return null;
 }
 if(n.can_advance!==true||n.blocked_reason!=="none"||l.status!=="active"||!Array.isArray(n.allowed_actions)||!n.allowed_actions.length||n.allowed_actions.length>3)return null;
 const choices:PlannerAction[]=[];
 const inter=turn?.interaction;
 for(const a of n.allowed_actions){
  if(!exactPrivateRow(a,actionKeys)||!Array.isArray(a.allowed_texts))return null;
  if(!inter){
   if(a.kind!=="start"||a.question_id!==null||a.hypothesis_id!==null||a.task_id!==null||a.label!==null||!same(a.allowed_texts,[PRIVATE_SESSION_PLAN.opening])||!safeLiteral(PRIVATE_SESSION_PLAN.opening,sanitize))return null;
   choices.push(Object.freeze({kind:"start",text:PRIVATE_SESSION_PLAN.opening}));
  }else if(inter.kind==="question"){
   if(a.kind!=="answer"||a.question_id!==inter.id||a.hypothesis_id!==null||a.task_id!==null||a.label!==null||a.allowed_texts.length<1||a.allowed_texts.length>PRIVATE_SESSION_PLAN.followups.length||new Set(a.allowed_texts).size!==a.allowed_texts.length)return null;
   for(const text of a.allowed_texts){if(!safeLiteral(text,sanitize)||!PRIVATE_SESSION_PLAN.followups.includes(text)||used.has(text))return null;choices.push(Object.freeze({kind:"answer",question_id:inter.id,text}))}
  }else if(inter.kind==="options"){
   const option=inter.options.find(o=>o.id===a.hypothesis_id);
   if(a.kind!=="consider"||a.question_id!==null||a.task_id!==null||!option||a.label!==option.title||!empty(a.allowed_texts))return null;
   choices.push(Object.freeze({kind:"consider",hypothesis_id:option.id}));
  }else{
   if(a.kind!=="review_task"||a.question_id!==null||a.hypothesis_id!==null||a.task_id!==inter.task.id||a.label!==inter.task.title||!empty(a.allowed_texts))return null;
   choices.push(Object.freeze({kind:"review_task",task_id:inter.task.id}));
  }
 }
 if(!choices.length||new Set(choices.map(x=>JSON.stringify(x))).size!==choices.length||(!inter||inter.kind==="question"||inter.kind==="task")&&n.allowed_actions.length!==1)return null;
 return {choices:Object.freeze(choices),blocked:"none"};
}
type StatusInput=Readonly<{
 epoch:number;previous:PrivateSessionLease|null;history:readonly SessionTurn[];
 /** Candidate from one explicit turn; not yet trusted or shown. */
 candidate?:Readonly<{turn:PlannerTurn;action:PlannerAction}>;
 sanitize:(s:string)=>string;
}>;
/** Verify both opening/fresh status and every advancing/postflight status.
 * No candidate is installed before the companion and auth checks succeed. */
export function admitSessionStatus(v:unknown,x:StatusInput):SessionStatus|null{
 if(!statusBase(v,x.epoch)||!row(v.synthetic_session))return null;
 const l=lease(v.synthetic_session,x.previous);if(!l||l.status!=="active"&&l.status!=="budget_exhausted")return null;
 const last=x.candidate?.turn??x.history.at(-1)?.turn??null,count=x.history.length+(x.candidate?1:0);
 if(l.attemptsUsed!==count||!leaseRef(v.synthetic_session as Row,last?.case_ref??null))return null;
 const prior=x.candidate?x.history:x.history.slice(0,-1);
 let u:SessionUsage|null=null;
 if(!last){if(!zeroState(v)||count!==0)return null}
 else{
  if(v.case_bound!==true||!samePrivateRef(v.case_ref,last.case_ref)||v.synthetic_approved!==true||v.synthetic_scenario_id!==PRIVATE_SESSION_PLAN.scenario_id||v.turns_recorded!==count||v.live_gemini_turns!==count||v.mock_injected_turns!==0||v.actual_live_gemini_verified!==true)return null;
  u=usage(v.last_turn,last);if(!u||!x.candidate&&!same(u,x.history.at(-1)?.usage))return null;
 }
 const totals=zeroTotals();for(const z of [...prior.map(h=>h.usage),...(u?[u]:[])]){totals.input+=z.input;totals.output+=z.output;totals.thoughts+=z.thoughts;totals.total+=z.total}
 if(v.total_input_tokens!==totals.input||v.total_output_tokens!==totals.output||v.total_thoughts_tokens!==totals.thoughts||v.total_tokens!==totals.total)return null;
 const used=new Set([...x.history.map(h=>h.action),...(x.candidate?[x.candidate.action]:[])].flatMap(a=>a.kind==="start"||a.kind==="answer"?[a.text]:[]));
 const actions=nextActions(v.allowed_next_turn,l,last,used,x.sanitize);
 return actions?Object.freeze({lease:l,...actions,usage:u,totals:Object.freeze(totals)}):null;
}
/** Explicit close may follow a failed/uncertain turn. It rechecks the exact
 * existing session ID and authority, but never admits that unseen result. */
export function admitCloseLease(v:unknown,epoch:number,previous:PrivateSessionLease,revoked:boolean):PrivateSessionLease|null{
 if(!statusBase(v,epoch,true)||!nextShape(v.allowed_next_turn))return null;
 const l=lease(v.synthetic_session,previous);if(!l)return null;
 if(revoked){
  if(l.status!=="revoked"||v.allowed_next_turn.can_advance!==false||!empty(v.allowed_next_turn.allowed_actions)||!["synthetic_session_revoked","kill_switch_active","live_model_disabled","environment_blocked","egress_consent_required"].includes(String(v.allowed_next_turn.blocked_reason)))return null;
 }else if(l.status==="revoked")return null;
 return l;
}
export function admitSessionTurn(raw:unknown,day:string,history:readonly SessionTurn[],sanitize:(s:string)=>string):PlannerTurn|null{
 const prior=history.at(-1)?.turn??null,seen=new Set(history.flatMap(h=>[h.turn.turn_id,"snapshot:"+h.turn.case_ref.snapshot_id]));
 const t=admitPlannerTurn(raw,PRIVATE_SESSION_PLAN.locale,prior,seen,day);
 return t&&t.case_ref.revision===(prior?prior.case_ref.revision+1:1)&&plannerTurnDisplaySafe(t,sanitize)?t:null;
}
const detailKeys=["case_ref","entry_mode","business_category","suggested_entry_mode","suggested_category","locale","stage","status","persisted_venture_id","founder_statements","proposed_fact_extractions","model_hypotheses","verified_evidence","confirmed_dated_cash_schedule","checked_calculations","establishment_roadmap","decision_receipt","latest_turn","telemetry"] as const;
const factKeys=["fact_id","field","value","status","provenance","is_unknown","reported_at_revision","paise_value"] as const;
const draftKeys=["draft_id","field","action","value","is_unknown","paise_value","dated_cash_opening_paise","dated_cash_events","status","proposed_at_revision","source_turn_id"] as const;
const fields=new Set(["skills","education","experience","work_place","sell_place","channel","resources_equipment","help_available","available_time","available_capital","cash_pool","household_reserve","potential_customers","buyer_observations","business_idea","premises","sourcing_notes","pricing_notes","financing_requested","dated_cash_event","constraint","other"]);
const cashClass=(s:string)=>/(?:^|[^a-z])(?:business_only|includes_household)(?:$|[^a-z])/iu.test(s.normalize("NFKC"))||/^(?:business[ -]only|includes[ -]household)$/iu.test(s.normalize("NFKC").trim());
const safeDraft=(v:unknown,sanitize:(s:string)=>string):v is string=>typeof v==="string"&&v.trim()===v&&Array.from(v).length<=240&&plannerDisplayTextSafe(v,sanitize)&&!/^[-+\u2212]?(?:nan|inf(?:inity)?)$/iu.test(v.normalize("NFKC"));
const paise=(v:unknown)=>v===null||integer(v)&&v<=100_000_000_000;
const privateRoadmapKeys=["chosen_hypothesis_id","chosen_model_title","generated_at_revision","stale","phases"] as const;
const privatePhaseKeys=["phase_key","title","guidance","basis","status","evidence_refs","unknowns"] as const;
const hypothesisKeys=["id","title","business_model_type","reason","target_customers","evidence_refs","unknowns","status","proposed_at_revision"] as const;
const safeRoadText=(v:unknown,max:number,sanitize:(s:string)=>string):v is string=>typeof v==="string"&&v.length>0&&v.trim()===v&&Array.from(v).length<=max&&plannerDisplayTextSafe(v,sanitize)&&!/[\u061c\u200e\u200f]/u.test(v);
/** The same canonical companion can carry a current, *unreviewed* map. Only
 * a deliberate consider of the exact admitted previous option can authorize
 * this read-only projection. Never treat model basis/status as founder review. */
export function admitSessionRoadmap(raw:unknown,all:readonly SessionTurn[],sanitize:(s:string)=>string):PlannerRoadmap|null|undefined{
 const d=row(raw),last=all.at(-1)?.turn;if(!d||!last||!samePrivateRef(d.case_ref,last.case_ref))return undefined;
 const r=d.establishment_roadmap;
 let chosenIndex=-1;for(let i=all.length-1;i>=0;i--)if(all[i].action.kind==="consider"){chosenIndex=i;break}
 if(chosenIndex<0)return r===null?null:undefined;
 const choice=all[chosenIndex].action,prior=all[chosenIndex-1]?.turn;
 if(choice.kind!=="consider"||prior?.interaction.kind!=="options")return undefined;
 const selected=prior.interaction.options.find(o=>o.id===choice.hypothesis_id);
 if(!selected||!Array.isArray(d.model_hypotheses)||d.model_hypotheses.length>6)return undefined;
 if(r===null)return last.interaction.kind==="task"?undefined:null;
 if(!exactPrivateRow(r,privateRoadmapKeys)||r.chosen_hypothesis_id!==selected.id||r.chosen_model_title!==selected.title||r.generated_at_revision!==last.case_ref.revision||r.stale!==false||!Array.isArray(r.phases)||r.phases.length!==roadmapPhaseKeys.length)return undefined;
 const witnessed=d.model_hypotheses.filter(h=>row(h)?.id===selected.id);
 if(witnessed.length!==1||d.model_hypotheses.filter(h=>row(h)?.status==="selected").length!==1)return undefined;
 const h=witnessed[0];if(!exactPrivateRow(h,hypothesisKeys)||h.status!=="selected"||h.proposed_at_revision!==prior.case_ref.revision||h.title!==selected.title||h.reason!==selected.reason||!same(h.evidence_refs,selected.evidence_refs)||!same(h.unknowns,selected.unknowns)||!safeRoadText(h.business_model_type,80,sanitize)||!safeRoadText(h.target_customers,180,sanitize))return undefined;
 const ids=new Set(last.evidence.map(e=>e.id));
 for(let i=0;i<r.phases.length;i++){
  const p=r.phases[i];
  if(!exactPrivateRow(p,privatePhaseKeys)||p.phase_key!==roadmapPhaseKeys[i]||!safeRoadText(p.title,120,sanitize)||!safeRoadText(p.guidance,400,sanitize)||typeof p.basis!=="string"||!["founder_reported","model_hypothesis","verified_evidence","checked_calculation","unknown"].includes(p.basis)||typeof p.status!=="string"||!["pending","ready_to_review","blocked","reviewed","stale"].includes(p.status)||!Array.isArray(p.evidence_refs)||p.evidence_refs.length>8||new Set(p.evidence_refs).size!==p.evidence_refs.length||!Array.from(p.evidence_refs).every(id=>token(id)&&ids.has(id))||!Array.isArray(p.unknowns)||p.unknowns.length>6||new Set(p.unknowns).size!==p.unknowns.length||!Array.from(p.unknowns).every(x=>safeRoadText(x,220,sanitize))||(!p.evidence_refs.length&&!p.unknowns.length)||p.status==="blocked"&&!p.unknowns.length)return undefined;
 }
 const map=admitPlannerRoadmap(r,d.model_hypotheses,last.case_ref.revision,sanitize);if(!map)return undefined;
 // No founder review operation exists in this diagnostic. Even a model-authored
 // "reviewed" status is only a suggestion awaiting review, never completion.
 return Object.freeze({...map,phases:Object.freeze(map.phases.map(p=>Object.freeze({...p,status:p.status==="reviewed"?"ready_to_review" as const:p.status})))});
}
/** The companion is not rendered as a receipt or persistent plan. No reviewed
 * edit, finance approval or derived confirmed fact is permitted in this run. */
export function admitSessionDetail(raw:unknown,all:readonly SessionTurn[],day:string,sanitize:(s:string)=>string):boolean{
 const last=all.at(-1)?.turn;if(!last||!exactPrivateRow(raw,detailKeys)||raw.status!=="active"||raw.locale!==PRIVATE_SESSION_PLAN.locale||raw.stage!==last.stage||
  raw.entry_mode!=="discover_skill"||raw.business_category!=="custom"||!samePrivateRef(raw.case_ref,last.case_ref)||raw.persisted_venture_id!==null||raw.confirmed_dated_cash_schedule!==null||!empty(raw.checked_calculations))return false;
 const receipt=row(raw.decision_receipt);
 if(!receipt||receipt.approval_required!==true||receipt.language_code!==PRIVATE_SESSION_PLAN.locale||!["needs_more_facts","caution","hold"].includes(String(receipt.verdict))||!empty(receipt.calculations)||!empty(receipt.confirmed_facts))return false;
 const companion=admitPlannerTurn(raw.latest_turn,PRIVATE_SESSION_PLAN.locale,null,new Set(),day);
 if(!companion||!same(companion,last)||!plannerTurnDisplaySafe(companion,sanitize))return false;
 const words=all.flatMap(h=>h.action.kind==="start"||h.action.kind==="answer"?[{text:h.action.text,revision:h.turn.case_ref.revision}]:[]);
 if(!Array.isArray(raw.founder_statements)||raw.founder_statements.length!==words.length)return false;
 const factIds=new Set<unknown>();
 for(let i=0;i<words.length;i++){
  const f=raw.founder_statements[i],w=words[i];
  if(!exactPrivateRow(f,factKeys)||!token(f.fact_id)||factIds.has(f.fact_id)||f.field!=="authored_utterance"||f.value!==w.text||f.status!==(i===words.length-1?"current":"superseded")||f.provenance!=="founder_verbatim"||f.is_unknown!==false||f.reported_at_revision!==w.revision||f.paise_value!==null)return false;
  factIds.add(f.fact_id);
 }
 if(!Array.isArray(raw.proposed_fact_extractions)||raw.proposed_fact_extractions.length>96||!Array.isArray(raw.model_hypotheses)||raw.model_hypotheses.length>6||!Array.isArray(raw.verified_evidence)||raw.verified_evidence.length>160)return false;
 const draftIds=new Set<unknown>(),activeFields=new Set<unknown>();
 for(const d of raw.proposed_fact_extractions){
  if(!exactPrivateRow(d,draftKeys)||!token(d.draft_id)||draftIds.has(d.draft_id)||typeof d.field!=="string"||!fields.has(d.field)||(typeof d.action!=="string"||!["set","withdraw","mark_unknown"].includes(d.action))||!safeDraft(d.value,sanitize)||typeof d.is_unknown!=="boolean"||!paise(d.paise_value)||!paise(d.dated_cash_opening_paise)||!Array.isArray(d.dated_cash_events)||d.dated_cash_events.length>25||
   (typeof d.status!=="string"||!["unconfirmed_model_suggestion","superseded"].includes(d.status))||!all.some(h=>h.turn.turn_id===d.source_turn_id&&h.turn.case_ref.revision===d.proposed_at_revision))return false;
  if(d.action==="set"&&(!d.value||d.is_unknown!==false)||d.action==="mark_unknown"&&(d.is_unknown!==true||d.paise_value!==null))return false;
  if(d.field==="cash_pool"&&(d.paise_value!==null||d.action==="set"&&!["business_only","includes_household"].includes(d.value)||d.action!=="set"&&/\p{N}|₹/u.test(d.value)))return false;
  const money=["available_capital","household_reserve"].includes(d.field);
  // C1 emits a typed, *unconfirmed* aggregate cash draft: paise_value is
  // the exact opening mirror, not an independently confirmed amount. The
  // model-proposal DTO is never applied, calculated or rendered as authority.
  const aggregate=d.field==="dated_cash_event"&&(d.dated_cash_opening_paise!==null||d.dated_cash_events.length>0||d.paise_value!==null);
  if(aggregate){
   if(d.action!=="set"||d.is_unknown!==false||!integer(d.dated_cash_opening_paise)||d.paise_value!==d.dated_cash_opening_paise||!d.dated_cash_events.length)return false;
   // C1 projects at most the first 25 input positions, preserving each
   // accepted row's original index (gaps are possible after invalid rows).
   let lastSequence=-1;
   for(const e of d.dated_cash_events){
    if(!exactPrivateRow(e,["day_index","label","kind","amount_paise","sequence"])||!integer(e.day_index)||e.day_index>366||!safeDraft(e.label,sanitize)||!e.label||Array.from(e.label).length>100||(typeof e.kind!=="string"||!["inflow","outflow","reserve_hold"].includes(e.kind))||!integer(e.amount_paise)||!paise(e.amount_paise)||!integer(e.sequence)||e.sequence<=lastSequence||e.sequence>=25)return false;
    lastSequence=e.sequence;
   }
  }else{
   if(money&&(cashClass(d.value)||d.action==="set"&&d.paise_value===null||d.action!=="set"&&d.paise_value!==null)||!money&&d.paise_value!==null)return false;
   if(d.dated_cash_opening_paise!==null||d.dated_cash_events.length)return false;
  }
  if(d.status==="unconfirmed_model_suggestion"){if(activeFields.has(d.field))return false;activeFields.add(d.field)}
  draftIds.add(d.draft_id);
 }
 if(admitSessionRoadmap(raw,all,sanitize)===undefined||!Array.isArray(raw.telemetry)||raw.telemetry.length!==all.length)return false;
 return all.every((h,i)=>{
  const t=raw.telemetry as unknown[],v=t[i],u=h.usage;
  return exactPrivateRow(v,telemetryKeys)&&v.turn_id===h.turn.turn_id&&v.requested_model_id===PRIVATE_MODEL&&v.actual_model_id===PRIVATE_MODEL&&v.execution_mode==="live_gemini"&&v.finish_reason==="STOP"&&v.attempts===1&&v.input_tokens===u.input&&v.output_tokens===u.output&&v.latency_ms===u.latencyMs&&v.validation_passed===true&&v.repair_attempted===false;
 });
}
