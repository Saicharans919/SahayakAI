import {expect,it,vi} from "vitest";
import {createElement} from "react";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import PlannerConversationSurface from "./PlannerConversationSurface";
import {admitPlannerTurn,type PlannerAction,type PlannerTurn} from "./planner-ui-contract";
import {PRIVATE_MODEL} from "./planner-private-live-api";
import {PRIVATE_SESSION_PLAN,admitSessionPreflight,admitSessionStatus,admitSessionTurn,admitSessionDetail,admitSessionRoadmap,admitCloseLease,type SessionTurn} from "./planner-private-session-contract";
import {createPrivateSessionPort,PRIVATE_SESSION_HEADER,type PrivateSessionHttpRequest,type PrivateVoiceContext} from "./planner-private-session-port";
import {PRIVATE_CASH_PATH,privateCashHeaders} from "./planner-private-cash-contract";
import {cashEventLabel,type PlannerCashRequest} from "./planner-dated-cash";
import {roadmapPhaseKeys} from "./planner-roadmap";
import {createPrivateVoiceBridgeForTransport,admitPrivateVoiceDraft,admitPrivateVoicePlayback} from "./planner-private-voice-api";
const A="a1000000-0000-4000-8000-000000000001",B="b1000000-0000-4000-8000-000000000002",day="2026-12-29",epoch=2,csrf="offline-synthetic-csrf",runId="synth-1234567890abcdef";
const plan=PRIVATE_SESSION_PLAN,base="/v1/cofounder/planner",statusPath=base+"/synthetic-session-status",sessionPath=base+"/synthetic-session",sig=()=>new AbortController().signal,sanitize=(s:string)=>s;
const ref=(n:number)=>({case_id:"plan1",snapshot_id:"snap"+n,revision:n,as_of:day});
const baseTurn=(n:number)=>({version:"founder-planner-ui-v1" as const,turn_id:"turn"+n,case_ref:ref(n),locale:"hi" as const,reply:"Fictional fixture only",evidence:[],unknowns:["Demand unknown"]});
const turns:PlannerTurn[]=[
 {...baseTurn(1),stage:"discover",interaction:{kind:"question",id:"q1",text:"दुकान के लिए कौन सी जगह है?"}},
 {...baseTurn(2),stage:"compare",interaction:{kind:"options",options:[
  {id:"o1",title:"प्रीऑर्डर दुकान",reason:"पहले ग्राहक से पूछें",evidence_refs:[],unknowns:["Demand unknown"]},
  {id:"o2",title:"छोटी किराना दुकान",reason:"सरप्लाई जाँचें",evidence_refs:[],unknowns:["Costs unknown"]}
 ]}},
 {...baseTurn(3),stage:"establish",interaction:{kind:"task",task:{id:"t1",title:"माँग जाँचें",reason:"खर्च करने से पहले पूछें",status:"ready_to_review",evidence_refs:[],unknowns:["Demand unknown"]}}}
];
const actions:PlannerAction[]=[{kind:"start",text:plan.opening},{kind:"answer",question_id:"q1",text:plan.followups[0]},{kind:"consider",hypothesis_id:"o1"}];
const usage=(i:number)=>({turnId:turns[i].turn_id,input:1200+i,output:300+i,thoughts:10+i,total:1510+i*3,latencyMs:8000+i,signature:i===1});
const all:SessionTurn[]=turns.map((turn,i)=>({turn:admitPlannerTurn(turn,"hi",null,new Set(),day)!,action:actions[i],usage:usage(i)}));
const telemetry=(i:number)=>({turn_id:turns[i].turn_id,requested_model_id:PRIVATE_MODEL,actual_model_id:PRIVATE_MODEL,execution_mode:"live_gemini",finish_reason:"STOP",attempts:1,input_tokens:usage(i).input,output_tokens:usage(i).output,latency_ms:usage(i).latencyMs,validation_passed:true,repair_attempted:false});
function lastUsage(i:number){const {repair_attempted:_,...t}=telemetry(i),u=usage(i);return {...t,thoughts_tokens:u.thoughts,total_tokens:u.total,final_text_thought_signature_present:u.signature}}
const next=(kind:string,opts:Record<string,unknown>={})=>({kind,question_id:null,hypothesis_id:null,task_id:null,allowed_texts:[],label:null,...opts});
function status(n:number,opened=true,closed=false,cap=3){
 const t=n?turns[n-1]:null,u=all.slice(0,n).map(h=>h.usage),blocked=!opened?"synthetic_session_required":closed?"synthetic_session_revoked":n>=cap?"attempt_budget_exhausted":"none";
 return {auth_mode:"cookie",permission_epoch:epoch,pinned_model:PRIVATE_MODEL,active_model_route:"live_gemini_synthetic_only",live_model_enabled:true,real_founder_data_allowed:false,synthetic_only_enforced:true,adult_audience_verified:true,egress_consent_granted:true,approved_synthetic_scenario_ids:["tailor_te_roman","kirana_hi_hinglish","dairy_en_operating","zero_capital_hi"],
  synthetic_session:opened?{synthetic_session_id:runId,scenario_id:plan.scenario_id,locale:"hi",status:closed?"revoked":n>=cap?"budget_exhausted":"active",created_at:"2026-12-29T00:00:00+00:00",expires_at:"2026-12-29T00:15:00+00:00",remaining_seconds:890-n,max_attempts:cap,attempts_used:n,attempts_remaining:cap-n,bound_case_id:t?.case_ref.case_id??null,bound_case_revision:t?.case_ref.revision??null,bound_snapshot_id:t?.case_ref.snapshot_id??null,bound_as_of:t?.case_ref.as_of??null}:null,
  allowed_next_turn:{can_advance:blocked==="none",blocked_reason:blocked,expected_locale:opened?"hi":null,expected_case_ref:closed?null:t?.case_ref??null,allowed_actions:blocked!=="none"?[]:n===0?[next("start",{allowed_texts:[plan.opening]})]:n===1?[next("answer",{question_id:"q1",allowed_texts:[...plan.followups]})]:n===2?[next("consider",{hypothesis_id:"o1",label:"प्रीऑर्डर दुकान"}),next("consider",{hypothesis_id:"o2",label:"छोटी किराना दुकान"})]:[],allowed_confirmed_edits_available:blocked==="none"&&n>0,allowed_dated_cash_schedule_available:blocked==="none"&&n>0},
  case_bound:!!t,case_ref:t?.case_ref??null,synthetic_approved:t?true:null,synthetic_scenario_id:t?plan.scenario_id:null,turns_recorded:n,live_gemini_turns:n,mock_injected_turns:0,actual_live_gemini_verified:!!t,
  total_input_tokens:u.reduce((a,x)=>a+x.input,0),total_output_tokens:u.reduce((a,x)=>a+x.output,0),total_thoughts_tokens:u.reduce((a,x)=>a+x.thoughts,0),total_tokens:u.reduce((a,x)=>a+x.total,0),last_turn:t?lastUsage(n-1):null
 };
}
const options=turns[1].interaction.kind==="options"?turns[1].interaction.options:[];
const projectedHypotheses=(n:number)=>n<2?[]:options.map(o=>({...o,business_model_type:"retail_vending",target_customers:"Local buyers (unverified)",status:n===2?"proposed":o.id==="o1"?"selected":"rejected",proposed_at_revision:2}));
const projectedRoadmap=()=>({chosen_hypothesis_id:"o1",chosen_model_title:options[0].title,generated_at_revision:3,stale:false,phases:roadmapPhaseKeys.map((phase_key,i)=>({phase_key,title:"Suggested step "+i,guidance:"Ask and verify the details first",basis:i===1?"checked_calculation":"model_hypothesis",status:i===0?"reviewed":i===1?"blocked":"ready_to_review",evidence_refs:[],unknowns:["Demand unknown"]}))});
function detail(n:number){
 const t=turns[n-1],authored=all.slice(0,n).filter(h=>h.action.kind==="start"||h.action.kind==="answer");
 return {case_ref:t.case_ref,entry_mode:"discover_skill",business_category:"custom",suggested_entry_mode:"challenge_idea",suggested_category:"retail_vending",locale:"hi",stage:t.stage,status:"active",persisted_venture_id:null,founder_statements:authored.map((h,i)=>({fact_id:"utt"+i,field:"authored_utterance",value:(h.action as {text:string}).text,status:i===authored.length-1?"current":"superseded",provenance:"founder_verbatim",is_unknown:false,reported_at_revision:h.turn.case_ref.revision,paise_value:null})),proposed_fact_extractions:[{draft_id:"d1",field:"cash_pool",action:"mark_unknown",value:"unknown",is_unknown:true,paise_value:null,dated_cash_opening_paise:null,dated_cash_events:[],status:"unconfirmed_model_suggestion",proposed_at_revision:1,source_turn_id:"turn1"}],model_hypotheses:projectedHypotheses(n),verified_evidence:[],confirmed_dated_cash_schedule:null,checked_calculations:[],establishment_roadmap:n===3?projectedRoadmap():null,decision_receipt:{approval_required:true,language_code:"hi",verdict:"needs_more_facts",confirmed_facts:[],calculations:[]},latest_turn:t,telemetry:Array.from({length:n},(_,i)=>telemetry(i))};
}
it("status proves fresh unbound authority, exact session/cap and only current permitted choices; no edit permission inferred",()=>{
 expect(admitSessionPreflight(status(0,false),epoch)).toBe(true);
 for(const patch of [{permission_epoch:1},{auth_mode:"bearer"},{egress_consent_granted:false},{active_model_route:"mock_injected"},{real_founder_data_allowed:true},{synthetic_session:status(0).synthetic_session},{case_bound:true},{actual_live_gemini_verified:true},{allowed_next_turn:{...status(0,false).allowed_next_turn,can_advance:true}}])expect(admitSessionPreflight({...status(0,false),...patch},epoch)).toBe(false);
 const opened=admitSessionStatus(status(0),{epoch,previous:null,history:[],sanitize})!;
 expect(opened.choices).toEqual([actions[0]]);expect(opened.lease.id).toBe(runId);expect(opened.usage).toBeNull();
 const x=admitSessionStatus(status(1),{epoch,previous:opened.lease,history:[],candidate:{turn:turns[0],action:actions[0]},sanitize})!;
 expect(x.choices).toHaveLength(3);expect(x.choices[0]).toEqual(actions[1]);expect(x.usage).toEqual(usage(0));
 const y=admitSessionStatus(status(2),{epoch,previous:x.lease,history:all.slice(0,1),candidate:{turn:turns[1],action:actions[1]},sanitize})!;
 expect(y.choices).toEqual([{kind:"consider",hypothesis_id:"o1"},{kind:"consider",hypothesis_id:"o2"}]);expect(y.totals.total).toBe(3023);
 const z=admitSessionStatus(status(3),{epoch,previous:y.lease,history:all.slice(0,2),candidate:{turn:turns[2],action:actions[2]},sanitize})!;
 expect(z.choices).toEqual([]);expect(z.blocked).toBe("attempt_budget_exhausted");expect(z.lease.attemptsUsed).toBe(3);expect(z.totals.total).toBe(4539);
 expect(admitCloseLease(status(3, true,true),epoch,z.lease,true)?.status).toBe("revoked");
});
it("rejects malformed lease/age/cap, route, status counters, usage, arbitrary/cross-scenario actions or stale refs",()=>{
 const run=admitSessionStatus(status(0),{epoch,previous:null,history:[],sanitize})!.lease;
 const ctx={epoch,previous:run,history:[],candidate:{turn:turns[0],action:actions[0]},sanitize},s=status(1),l=s.synthetic_session!,n=s.allowed_next_turn;
 for(const patch of [{extra:true},{synthetic_session:{...l,synthetic_session_id:"synth-malformed"}},{synthetic_session:{...l,synthetic_session_id:"synth-fedcba0987654321"}},{synthetic_session:{...l,max_attempts:4,attempts_remaining:3}},{synthetic_session:{...l,scenario_id:"zero_capital_hi"}},{synthetic_session:{...l,locale:"en"}},{synthetic_session:{...l,bound_snapshot_id:"old"}},{synthetic_session:{...l,bound_as_of:"2026-12-30"}},{synthetic_session:{...l,attempts_used:2,attempts_remaining:1}},{synthetic_session:{...l,remaining_seconds:891}},{synthetic_session:{...l,expires_at:"2026-12-29T01:00:00+00:00"}},{synthetic_session:{...l,status:"expired",remaining_seconds:0}},{case_ref:{...ref(1),revision:2}},{live_gemini_turns:0},{mock_injected_turns:1},{total_tokens:1511},{last_turn:{...s.last_turn,actual_model_id:"unverified"}},{last_turn:{...s.last_turn,attempts:2}},{last_turn:{...s.last_turn,finish_reason:"MAX_TOKENS"}},{last_turn:{...s.last_turn,total_tokens:Infinity}},{last_turn:{...s.last_turn,final_text_thought_signature_present:"true"}},{last_turn:{...s.last_turn,raw_signature:"secret"}},{allowed_next_turn:{...n,expected_case_ref:ref(2)}},{allowed_next_turn:{...n,allowed_actions:[next("answer",{question_id:"old",allowed_texts:[plan.followups[0]]})]}},{allowed_next_turn:{...n,allowed_actions:[next("answer",{question_id:"q1",allowed_texts:["real user text"]})]}},{allowed_next_turn:{...n,allowed_actions:[next("answer",{question_id:"q1",allowed_texts:[plan.opening]})]}},{allowed_next_turn:{...n,allowed_actions:[next("consider",{hypothesis_id:"o1"})]}},{allowed_next_turn:{...n,can_advance:false,blocked_reason:"case_inactive",allowed_actions:[]}}])expect(admitSessionStatus({...s,...patch},ctx)).toBeNull();
 const prior=all.slice(0,2),s2=status(2),run2=admitSessionStatus(s2,{epoch,previous:null,history:prior,sanitize})!.lease;
 expect(admitSessionStatus({...s2,allowed_next_turn:{...s2.allowed_next_turn,allowed_actions:[next("consider",{hypothesis_id:"o1",label:"other"})]}},{epoch,previous:run2,history:prior,sanitize})).toBeNull();
 expect(admitSessionStatus({...s2,total_input_tokens:s2.total_input_tokens+1},{epoch,previous:run2,history:prior,sanitize})).toBeNull();
});
it("exact same-case revision, history and readback; no confirmed or saved facts, mismatched usage or implicit approval",()=>{
 for(let i=0;i<turns.length;i++){expect(admitSessionTurn(turns[i],day,all.slice(0,i),sanitize)).toEqual(turns[i]);expect(admitSessionDetail(detail(i+1),all.slice(0,i+1),day,sanitize)).toBe(true)}
 expect(admitSessionTurn({...turns[1],case_ref:{...ref(2),revision:1}},day,all.slice(0,1),sanitize)).toBeNull();
 expect(admitSessionTurn({...turns[1],case_ref:{...ref(2),case_id:"other"}},day,all.slice(0,1),sanitize)).toBeNull();
 expect(admitSessionTurn({...turns[1],turn_id:"turn1"},day,all.slice(0,1),sanitize)).toBeNull();
 const d=detail(3),f=d.founder_statements[0],proposal=d.proposed_fact_extractions[0];
 for(const patch of [{persisted_venture_id:A},{confirmed_dated_cash_schedule:{}},{checked_calculations:[{}]},{founder_statements:[{...f,status:"current"},d.founder_statements[1]]},{founder_statements:[{...f,value:"other"},d.founder_statements[1]]},{founder_statements:[...d.founder_statements,{...f,provenance:"founder_confirmed_edit"}]},{latest_turn:{...turns[2],reply:"Different"}},{decision_receipt:{...d.decision_receipt,verdict:"go"}},{decision_receipt:{...d.decision_receipt,confirmed_facts:[{}]}},{telemetry:[{...d.telemetry[0],input_tokens:999},...d.telemetry.slice(1)]},{telemetry:[...d.telemetry.slice(0,2),{...d.telemetry[2],repair_attempted:true}]},{proposed_fact_extractions:[{...proposal,status:"confirmed"}]},{proposed_fact_extractions:[{...proposal,value:"inf"}]},{proposed_fact_extractions:[{...proposal,field:"available_capital",action:"set",value:"business_only",paise_value:2000,is_unknown:false}]},{proposed_fact_extractions:[{...proposal,field:"available_capital",action:"set",value:"Rs 2000",paise_value:null,is_unknown:false}]}])expect(admitSessionDetail({...d,...patch},all,day,sanitize)).toBe(false);
});
// Deterministic projection of C1 _record_unconfirmed_model_suggestions for
// the three approved kirana cash events. This is NOT a captured live response.
const aggregateDraft={draft_id:"draft-cash-synthetic",field:"dated_cash_event",action:"set",value:"Opening \u20b92000.00 with 3 suggested cash events (unconfirmed)",is_unknown:false,paise_value:200000,dated_cash_opening_paise:200000,dated_cash_events:[
 {day_index:1,label:"Stock purchase",kind:"outflow",amount_paise:180000,sequence:0},
 {day_index:2,label:"Due bill",kind:"outflow",amount_paise:70000,sequence:1},
 {day_index:4,label:"Later receipt",kind:"inflow",amount_paise:90000,sequence:2}
],status:"unconfirmed_model_suggestion",proposed_at_revision:3,source_turn_id:"turn3"};
const aggregateDetail=()=>{const d=detail(3);return {...d,proposed_fact_extractions:[...d.proposed_fact_extractions,aggregateDraft]}};
it("admits only canonical unconfirmed aggregate mirror and bounded original event indices",()=>{
 const d=aggregateDetail(),a=aggregateDraft,events=a.dated_cash_events;
 expect(admitSessionDetail(d,all,day,sanitize)).toBe(true);
 // C1 allows zero and skipped invalid source rows; neither gives authority.
 expect(admitSessionDetail({...d,proposed_fact_extractions:[{...a,paise_value:0,dated_cash_opening_paise:0,dated_cash_events:[{...events[0],amount_paise:0,sequence:2},{...events[2],sequence:24}]}]},all,day,sanitize)).toBe(true);
 expect(admitSessionDetail({...d,proposed_fact_extractions:[{...a,status:"superseded"}]},all,day,sanitize)).toBe(true);
 for(const patch of [
  {paise_value:200001},{paise_value:null},{dated_cash_opening_paise:null},{dated_cash_opening_paise:-1,paise_value:-1},{dated_cash_opening_paise:100000000001,paise_value:100000000001},{dated_cash_opening_paise:1.5,paise_value:1.5},{dated_cash_opening_paise:NaN,paise_value:NaN},
  {field:"pricing_notes"},{field:"cash_pool"},{action:["set"]},{action:{value:"set"}},{status:["superseded"]},{status:{value:"superseded"}},{action:"withdraw"},{action:"mark_unknown",is_unknown:true,paise_value:null},{is_unknown:true},{status:"confirmed"},{source_turn_id:"missing"},{proposed_at_revision:2},{dated_cash_events:[]},
  {dated_cash_events:Array.from({length:26},(_,sequence)=>({...events[0],sequence}))},
  {dated_cash_events:[{...events[0],sequence:25}]},{dated_cash_events:[events[0],{...events[2],sequence:0}]},{dated_cash_events:[events[2],events[0]]},
  {dated_cash_events:[{...events[0],day_index:367}]},{dated_cash_events:[{...events[0],amount_paise:-1}]},{dated_cash_events:[{...events[0],amount_paise:1.5}]},{dated_cash_events:[{...events[0],amount_paise:100000000001}]},{dated_cash_events:[{...events[0],kind:"payment"}]},{dated_cash_events:[{...events[0],kind:["inflow"]}]},{dated_cash_events:[{...events[0],kind:{value:"outflow"}}]},{dated_cash_events:[{...events[0],label:""}]},{dated_cash_events:[{...events[0],label:" ".repeat(101)}]},{dated_cash_events:[{...events[0],inflow_authority:"confirmed"}]}
 ])expect(admitSessionDetail({...d,proposed_fact_extractions:[{...a,...patch}]},all,day,sanitize)).toBe(false);
 expect(admitSessionDetail({...d,proposed_fact_extractions:[{...a,field:"pricing_notes",dated_cash_opening_paise:null,dated_cash_events:[]}]},all,day,sanitize)).toBe(false);
 expect(admitSessionDetail({...d,confirmed_dated_cash_schedule:{...a}},all,day,sanitize)).toBe(false);
 expect(admitSessionDetail({...d,checked_calculations:[{...a}]},all,day,sanitize)).toBe(false);
 expect(admitSessionDetail({...d,decision_receipt:{...d.decision_receipt,confirmed_facts:[a]}},all,day,sanitize)).toBe(false);
 expect(admitSessionDetail({...d,persisted_venture_id:A},all,day,sanitize)).toBe(false);
});
it("projects only exact current selected option and canonical provisional 12 phases, never reviewed/financial authority",()=>{
 const d=detail(3),r=projectedRoadmap(),p=admitSessionRoadmap(d,all,sanitize)!;
 expect(p.title).toBe(options[0].title);expect(p.phases.map(x=>x.key)).toEqual(roadmapPhaseKeys);expect(p.phases.filter(x=>x.status==="reviewed")).toHaveLength(0);expect(p.phases[0].status).toBe("ready_to_review");expect(p.phases[1].status).toBe("blocked");expect(p.phases[1].unknowns).toEqual(["Demand unknown"]);expect(p.phases[1]).not.toHaveProperty("basis");expect(p.phases[1]).not.toHaveProperty("evidence_refs");
 expect(admitSessionRoadmap(detail(1),all.slice(0,1),sanitize)).toBeNull();expect(admitSessionRoadmap({...detail(2),establishment_roadmap:r},all.slice(0,2),sanitize)).toBeUndefined();
 for(const patch of [
  {chosen_hypothesis_id:"o2"},{chosen_model_title:"Different"},{generated_at_revision:2},{stale:true},{extra:true},{phases:r.phases.slice(0,11)},{phases:[r.phases[1],r.phases[0],...r.phases.slice(2)]},{phases:[r.phases[0],r.phases[0],...r.phases.slice(2)]},
  ...[{basis:["model_hypothesis"]},{status:["reviewed"]},{status:"complete"},{guidance:" ".repeat(401)},{title:"bad\u202e"},{evidence_refs:["unbound"]},{unknowns:[]},{unknowns:["Unknown","Unknown"]},{extra:true}].map(q=>({phases:[{...r.phases[0],...q},...r.phases.slice(1)]}))
 ])expect(admitSessionDetail({...d,establishment_roadmap:{...r,...patch}},all,day,sanitize)).toBe(false);
 expect(admitSessionDetail({...d,establishment_roadmap:null},all,day,sanitize)).toBe(false);
 const selected=d.model_hypotheses[0];for(const patch of [{status:"proposed"},{proposed_at_revision:3},{title:"Different"},{reason:"Changed"},{unknowns:[]},{evidence_refs:["other"]}])expect(admitSessionDetail({...d,model_hypotheses:[{...selected,...patch},d.model_hypotheses[1]]},all,day,sanitize)).toBe(false);
 expect(admitSessionDetail({...d,model_hypotheses:[selected,{...d.model_hypotheses[1],status:"selected"}]},all,day,sanitize)).toBe(false);
 expect(admitSessionRoadmap({...d,case_ref:ref(2)},all,sanitize)).toBeUndefined();
});
const cashBody:PlannerCashRequest={dated_cash:{opening_cash_paise:200000,events:[{day_index:1,label:cashEventLabel("hi","outflow",0),kind:"outflow",amount_paise:180000,sequence:0},{day_index:2,label:cashEventLabel("hi","outflow",1),kind:"outflow",amount_paise:70000,sequence:1}],outflows_before_inflows:true}};
const cashResult={saved:false,cash_ceiling:null,bill_preview:null,sales_summary:null,moq_purchase:null,missing_facts:[],dated_cash:{opening_cash_paise:200000,ending_balance_paise:-50000,lowest_balance_paise:-50000,lowest_balance_day:2,has_shortfall:true,first_shortfall_day:2,first_shortfall_event_label:cashBody.dated_cash.events[1].label,first_shortfall_paise:50000,peak_shortfall_paise:50000,minimum_extra_cash_needed_paise:50000,steps:[{day_index:1,label:cashBody.dated_cash.events[0].label,kind:"outflow",delta_paise:-180000,balance_after_paise:20000,is_shortfall:false},{day_index:2,label:cashBody.dated_cash.events[1].label,kind:"outflow",delta_paise:-70000,balance_after_paise:-50000,is_shortfall:true}]}};
const reply=(body:unknown,statusCode=200,cacheControl="private, no-store")=>({status:statusCode,cacheControl,contentType:"application/json",body});
type ResponseHook=(req:PrivateSessionHttpRequest,value:unknown,n:number)=>unknown|Promise<unknown>;
function fixture(hook?:ResponseHook,cap=3){
 const calls:PrivateSessionHttpRequest[]=[],mismatch=vi.fn();
 let opened=false,closed=false,n=0,claim=false,current=true,now=0,activeCsrf:string|null=csrf,ownerId=A,currentDay=day;
 const transport=async(req:PrivateSessionHttpRequest)=>{
  calls.push(req);expect(req).toMatchObject({credentials:"same-origin",cache:"no-store",redirect:"error",maxResponseBytes:512000,timeoutMs:30000});
  expect(req.headers["X-Sahayak-Audience"]).toBe("adult");expect(req.headers["Accept-Language"]).toBe("hi");
  if(req.method!=="GET")expect(req.headers["X-CSRF-Token"]).toBe(csrf);
  let response:unknown;
  if(req.path==="/v1/auth/me")response=reply({id:ownerId,practice_mode_enabled:false});
  else if(req.path==="/v1/auth/session")response=reply({authenticated:true,founder_id:ownerId,auth_mode:"cookie",permission_epoch:epoch,csrf_token:csrf});
  else if(req.path===statusPath){expect(req.headers[PRIVATE_SESSION_HEADER]).toBe(opened?runId:undefined);response=reply(status(n,opened,closed,cap))}
  else if(req.path===sessionPath&&req.method==="POST"){expect(req.body).toEqual({scenario_id:plan.scenario_id,ttl_seconds:900,max_attempts:3});expect(req.headers[PRIVATE_SESSION_HEADER]).toBeUndefined();opened=true;response=reply(status(0,true,false,cap),201)}
  else if(req.path===base+"/turn"&&req.method==="POST"){expect(req.headers[PRIVATE_SESSION_HEADER]).toBe(runId);expect(req.body).toEqual({version:"founder-planner-ui-v1",locale:"hi",case_ref:n?ref(n):null,action:actions[n]});n++;response=reply(turns[n-1])}
  else if(req.path===base+"/cases/plan1"){expect(req.headers[PRIVATE_SESSION_HEADER]).toBe(runId);response=reply(detail(n))}
  else if(req.path===statusPath+"?case_id=plan1"){expect(req.headers[PRIVATE_SESSION_HEADER]).toBe(runId);response=reply(status(n,true,false,cap))}
  else if(req.path===PRIVATE_CASH_PATH&&req.method==="POST"){expect(req.headers).toMatchObject({[PRIVATE_SESSION_HEADER]:runId,...privateCashHeaders(ref(3),"turn3")});expect(req.body).toEqual(cashBody);response=reply(cashResult,200,"no-store")}
  else if(req.path===sessionPath&&req.method==="DELETE"){expect(req.headers[PRIVATE_SESSION_HEADER]).toBe(runId);expect(req.body).toBeUndefined();closed=true;response=reply(status(n,true,true,cap))}
  else throw Error("Unexpected route");
  return hook?await hook(req,response,n):response;
 };
 const props={ownerId:A,sessionGeneration:1,locale:"hi",authMode:"cookie" as const,snapshotDay:day,claimRun:()=>{if(claim)return false;claim=true;return true},isCurrent:()=>current,readCsrf:()=>activeCsrf,dayNow:()=>currentDay,monotonicNow:()=>now,onOwnerMismatch:mismatch,sanitize,transport};
 const port=createPrivateSessionPort(props)!;
 return {port,props,calls,mismatch,setCurrent:(v:boolean)=>{current=v},setNow:(v:number)=>{now=v},setOwner:(v:string)=>{ownerId=v},setCsrf:(v:string|null)=>{activeCsrf=v},setDay:(v:string)=>{currentDay=v},get cash(){return calls.filter(r=>r.path===PRIVATE_CASH_PATH).length},get n(){return n},get begins(){return calls.filter(r=>r.path===sessionPath&&r.method==="POST").length},get closes(){return calls.filter(r=>r.path===sessionPath&&r.method==="DELETE").length}};
}
it("one explicit open then three deliberately selected actions, exact same session status/companion and close; never implicit model call",async()=>{
 const x=fixture(),initial=await x.port.open(sig());expect(x.n).toBe(0);expect(initial.choices).toHaveLength(1);
 await expect(x.port.open(sig())).rejects.toThrow();expect(x.begins).toBe(1);
 await expect(x.port.advance({...initial.choices[0]},sig())).rejects.toThrow();expect(x.n).toBe(0);
 const a=await x.port.advance(initial.choices[0],sig());expect(a.turns).toHaveLength(1);expect(a.choices.map(c=>c.action)).toContainEqual(actions[1]);expect(x.n).toBe(1);
 await expect(x.port.advance(initial.choices[0],sig())).rejects.toThrow();expect(x.n).toBe(1);
 const b=await x.port.advance(a.choices[0],sig());expect(b.turns[1].turn).toEqual(turns[1]);expect(x.n).toBe(2);
 const c=await x.port.advance(b.choices[0],sig());expect(c.turns.map(v=>v.turn)).toEqual(turns);expect(c.attemptsRemaining).toBe(0);expect(c.blocked).toBe("attempt_budget_exhausted");expect(c.choices).toHaveLength(0);expect(c.totals.total).toBe(4539);expect(x.n).toBe(3);
 expect(await x.port.close(sig())).toBe(true);expect(x.closes).toBe(1);expect(await x.port.close(sig())).toBe(false);await expect(x.port.advance(b.choices[0],sig())).rejects.toThrow();expect(x.n).toBe(3);
 expect(x.calls.filter(r=>r.method!=="GET").map(r=>r.path+":"+r.method)).toEqual([sessionPath+":POST",base+"/turn:POST",base+"/turn:POST",base+"/turn:POST",sessionPath+":DELETE"]);
});
it("three explicit projected turns admit the C1 aggregate on the task without finance/save authority",async()=>{
 const x=fixture((req,r,n)=>req.path===base+"/cases/plan1"&&n===3?reply(aggregateDetail()):r);
 const v=await x.port.open(sig()),a=await x.port.advance(v.choices[0],sig()),b=await x.port.advance(a.choices[0],sig()),c=await x.port.advance(b.choices[0],sig());
 expect(c.turns).toHaveLength(3);expect(c.turns[2].turn.interaction.kind).toBe("task");expect(c.roadmap?.phases).toHaveLength(12);expect(c.roadmap?.phases.filter(p=>p.status==="reviewed")).toHaveLength(0);expect(c.attemptsRemaining).toBe(0);expect(c.choices).toEqual([]);expect(x.n).toBe(3);
 expect(await x.port.close(sig())).toBe(true);expect(x.calls.filter(r=>r.method!=="GET").map(r=>r.path+":"+r.method)).toEqual([sessionPath+":POST",base+"/turn:POST",base+"/turn:POST",base+"/turn:POST",sessionPath+":DELETE"]);
});
it("server clamp respected; exact one-turn status can terminate with budget, no second model request",async()=>{
 const x=fixture(undefined,1),v=await x.port.open(sig()),a=await x.port.advance(v.choices[0],sig());
 expect(a.attemptsRemaining).toBe(0);expect(a.choices).toEqual([]);expect(x.n).toBe(1);expect(await x.port.close(sig())).toBe(true);
});
it("stale case, changed action or replacement lease preflight denies before /turn",async()=>{
 let changed=false;
 const x=fixture((req,r,n)=>changed&&req.path===statusPath&&n===0?reply({...status(0),synthetic_session:{...status(0).synthetic_session,synthetic_session_id:"synth-fedcba0987654321"}}):r);
 const v=await x.port.open(sig());changed=true;
 await expect(x.port.advance(v.choices[0],sig())).rejects.toThrow();expect(x.n).toBe(0);expect(x.port.isCurrent()).toBe(false);expect(await x.port.close(sig())).toBe(false);expect(x.closes).toBe(0);
});
it.each(["cache","provider","post-status","detail","owner","csrf","retire","aborted"] as const)("held %s produces no retry or admitted next state",async(kind)=>{
 let x:ReturnType<typeof fixture>,controller=new AbortController();
 x=fixture((req,r,n)=>{
  if(kind==="cache"&&req.path===statusPath&&n===0&&x.begins===0)return reply(status(0,false),200,"public");
  if(req.path===base+"/turn"){
   if(kind==="provider")return reply({code:"PLANNER_PROVIDER_UNAVAILABLE",retryable:true,state_mutated:false},503);
   if(kind==="owner")x.setOwner(B);
   if(kind==="csrf")x.setCsrf("rotated");
   if(kind==="retire")x.port.retire();
   if(kind==="aborted")controller.abort();
  }
  if(kind==="post-status"&&req.path===statusPath+"?case_id=plan1")return reply({...status(1),total_tokens:1});
  if(kind==="detail"&&req.path===base+"/cases/plan1")return reply({...detail(1),persisted_venture_id:A});
  return r;
 });
 if(kind==="cache"){await expect(x.port.open(sig())).rejects.toThrow();expect(x.begins).toBe(0);expect(x.n).toBe(0);return}
 const v=await x.port.open(sig());await expect(x.port.advance(v.choices[0],controller.signal)).rejects.toThrow();expect(x.n).toBe(1);await expect(x.port.advance(v.choices[0],sig())).rejects.toThrow();expect(x.n).toBe(1);expect(x.port.isCurrent()).toBe(false);
 if(kind==="owner")expect(x.mismatch).toHaveBeenCalledOnce();
});
// The canonical API's current exact 13-key hold envelope. Raw provider copy
// is deliberately not displayed. Last attempt may be exhausted.
const unavailableHold={error_code:"PLANNER_PROVIDER_UNAVAILABLE",status:"hold",message:"RAW PROVIDER MESSAGE",retryable:true,requested_model:"gemini-3.5-flash-lite",observed_model:null,finish_reason:null,rejection_reason:"provider_unavailable",diagnostics:{candidate_completeness:"not_evaluated",finish_reason_status:"not_evaluated",thought_or_tool_content:"not_evaluated",final_text_thought_signature:"not_evaluated",token_accounting:"not_evaluated"},attempts:1,budget_remaining:0,provider_status:503,state_mutated:false};
it.each([
 {name:"exact hold",payload:unavailableHold,cache:"private, no-store",status:503,owner:false,specific:true},
 {name:"partial hold",payload:{error_code:"PLANNER_PROVIDER_UNAVAILABLE"},cache:"private, no-store",status:503,owner:false,specific:false},
 {name:"malformed diagnostics",payload:{...unavailableHold,diagnostics:{...unavailableHold.diagnostics,token_accounting:"verified"}},cache:"private, no-store",status:503,owner:false,specific:false},
 {name:"mutation claimed",payload:{...unavailableHold,state_mutated:true},cache:"private, no-store",status:503,owner:false,specific:false},
 {name:"untrusted cache",payload:unavailableHold,cache:"public",status:503,owner:false,specific:false},
 {name:"wrong status",payload:unavailableHold,cache:"private, no-store",status:502,owner:false,specific:false},
 {name:"owner replaced",payload:unavailableHold,cache:"private, no-store",status:503,owner:true,specific:false},
])("mounted private surface: $name has terminal, authority-bound copy with no retry or raw message",async({payload,cache,status,owner,specific})=>{
 let x:ReturnType<typeof fixture>;
 x=fixture((req,r)=>{if(req.path===base+"/turn"){if(owner)x.setOwner(B);return reply(payload,status,cache)}return r});
 const app=render(createElement(PlannerConversationSurface,{port:x.port,locale:"hi",hideAmounts:false,sanitizeText:sanitize}));
 try{
  fireEvent.click(screen.getByTestId("private-session-open"));
  await waitFor(()=>screen.getByTestId("private-session-choice-0"));
  fireEvent.click(screen.getByTestId("private-session-choice-0"));
  fireEvent.click(screen.getByTestId("private-session-send"));
  await waitFor(()=>expect(screen.getByTestId("private-session-held")).toHaveTextContent(specific?"अभी AI सेवा से जवाब नहीं मिल पाया":"इस जवाब की पुष्टि नहीं हो पाई"));
  expect(screen.queryByTestId("private-session-send")).toBeNull();expect(screen.queryByTestId("planner-retry")).toBeNull();expect(screen.queryByTestId("private-session-proof")).toBeNull();
  expect(screen.queryByText("RAW PROVIDER MESSAGE")).toBeNull();expect(x.n).toBe(1);
 }finally{app.unmount();cleanup()}
});
it("a second-turn provider hold retires the earlier admitted transcript and proof",async()=>{
 const x=fixture((req,r,n)=>req.path===base+"/turn"&&n===2?reply(unavailableHold,503):r);
 const app=render(createElement(PlannerConversationSurface,{port:x.port,locale:"hi",hideAmounts:false,sanitizeText:sanitize}));
 try{
  fireEvent.click(screen.getByTestId("private-session-open"));
  await waitFor(()=>screen.getByTestId("private-session-choice-0"));
  fireEvent.click(screen.getByTestId("private-session-choice-0"));fireEvent.click(screen.getByTestId("private-session-send"));
  await waitFor(()=>screen.getByTestId("private-session-proof"));expect(screen.getByTestId("planner-question")).toBeVisible();
  fireEvent.click(screen.getByTestId("private-session-choice-0"));fireEvent.click(screen.getByTestId("private-session-send"));
  await waitFor(()=>expect(screen.getByTestId("private-session-held")).toHaveTextContent("अभी AI सेवा से जवाब नहीं मिल पाया"));
  for(const id of ["private-session-proof","planner-current-turn","private-session-history","private-session-send","planner-retry"])expect(screen.queryByTestId(id)).toBeNull();
  expect(x.n).toBe(2);
 }finally{app.unmount();cleanup()}
});
it("expired, hidden or different authenticated owner prevents further action; a new run cannot reuse page latch",async()=>{
 const x=fixture(),v=await x.port.open(sig());x.setNow(900_001);await expect(x.port.advance(v.choices[0],sig())).rejects.toThrow();expect(x.n).toBe(0);
 x.setCurrent(false);expect(await x.port.close(sig())).toBe(false);expect(x.closes).toBe(0);x.port.retire();
 x.setCurrent(true);const next=createPrivateSessionPort(x.props)!;await expect(next.open(sig())).rejects.toThrow();expect(x.begins).toBe(1);
 expect(createPrivateSessionPort({...x.props,ownerId:B})).toBeNull();expect(createPrivateSessionPort({...x.props,locale:"te"})).toBeNull();
});

it("concurrent click cannot send twice; observed hide is terminal even after the same scope reappears",async()=>{
 let release:(v:unknown)=>void=()=>{},pending:unknown;
 const x=fixture((req,r)=>{if(req.path===base+"/turn"){pending=r;return new Promise(resolve=>{release=resolve})}return r});
 const v=await x.port.open(sig()),first=x.port.advance(v.choices[0],sig());
 await vi.waitFor(()=>expect(x.n).toBe(1));await expect(x.port.advance(v.choices[0],sig())).rejects.toThrow();expect(x.n).toBe(1);
 expect(await x.port.close(sig())).toBe(false);x.setCurrent(false);expect(x.port.isCurrent()).toBe(false);x.setCurrent(true);
 release(pending);await expect(first).rejects.toThrow();await expect(x.port.advance(v.choices[0],sig())).rejects.toThrow();expect(x.port.isCurrent()).toBe(false);expect(x.n).toBe(1);expect(x.closes).toBe(0);
});

it("explicit close checks same lease/owner, never falsely confirms replaced or unacknowledged revocation",async()=>{
 let replace=false;
 const x=fixture((req,r)=>replace&&req.path===statusPath?reply({...status(0),synthetic_session:{...status(0).synthetic_session,synthetic_session_id:"synth-fedcba0987654321"}}):r);
 await x.port.open(sig());replace=true;expect(await x.port.close(sig())).toBe(false);expect(x.closes).toBe(0);
 const y=fixture((req,r)=>req.path===sessionPath&&req.method==="DELETE"?reply(status(0)):r);
 await y.port.open(sig());expect(await y.port.close(sig())).toBe(false);expect(y.closes).toBe(1);expect(await y.port.close(sig())).toBe(false);
 const z=fixture();await z.port.open(sig());z.setOwner(B);expect(await z.port.close(sig())).toBe(false);expect(z.closes).toBe(0);expect(z.mismatch).toHaveBeenCalledOnce();
});
it("permission-epoch change before dispatch is terminal without model call",async()=>{
 let changed=false;
 const x=fixture((req,r)=>changed&&req.path==="/v1/auth/session"?reply({authenticated:true,founder_id:A,auth_mode:"cookie",permission_epoch:3,csrf_token:csrf}):r);
 const v=await x.port.open(sig());changed=true;await expect(x.port.advance(v.choices[0],sig())).rejects.toThrow();expect(x.n).toBe(0);expect(x.mismatch).toHaveBeenCalledOnce();
});

it("observing expired/closing state while explicitly revoking cannot cancel the exact lease close",async()=>{
 const x=fixture(),v=await x.port.open(sig());await x.port.advance(v.choices[0],sig());
 x.setNow(900001);expect(x.port.isCurrent()).toBe(false);
 const pending=x.port.close(sig());expect(x.port.isCurrent()).toBe(false);expect(await pending).toBe(true);expect(x.closes).toBe(1);expect(x.n).toBe(1);
});

async function readyCash(x:ReturnType<typeof fixture>){const v=await x.port.open(sig()),a=await x.port.advance(v.choices[0],sig()),b=await x.port.advance(a.choices[0],sig());expect(x.port.canPreviewCash(b)).toBe(false);return {v,b,c:await x.port.advance(b.choices[0],sig())}}
it("separately confirmed exact deterministic cash preview on consumed planner cap; no model, edit, save or second cash request",async()=>{
 const x=fixture(),{v,b,c}=await readyCash(x);expect(c.attemptsRemaining).toBe(0);expect(x.port.cashCurrent(c)).toBe(true);expect(x.port.canPreviewCash(c)).toBe(true);expect(x.cash).toBe(0);
 await expect(x.port.previewCash(v,ref(1),cashBody,sig())).rejects.toThrow();await expect(x.port.previewCash(b,ref(2),cashBody,sig())).rejects.toThrow();await expect(x.port.previewCash(c,ref(2),cashBody,sig())).rejects.toThrow();await expect(x.port.previewCash(c,ref(3),{...cashBody,dated_cash:{...cashBody.dated_cash,opening_cash_paise:0}},sig())).rejects.toThrow();expect(x.cash).toBe(0);
 const start=x.calls.length;expect(await x.port.previewCash(c,ref(3),cashBody,sig())).toEqual(cashResult);expect(x.cash).toBe(1);expect(x.n).toBe(3);expect(c.totals.total).toBe(4539);expect(x.port.cashCurrent(c)).toBe(true);expect(x.port.canPreviewCash(c)).toBe(false);
 const reads=x.calls.slice(start);expect(reads.filter(r=>r.path===statusPath+"?case_id=plan1")).toHaveLength(2);expect(reads.filter(r=>r.path===base+"/cases/plan1")).toHaveLength(2);expect(reads.filter(r=>r.method!=="GET").map(r=>r.path)).toEqual([PRIVATE_CASH_PATH]);
 await expect(x.port.previewCash(c,ref(3),cashBody,sig())).rejects.toThrow();expect(x.cash).toBe(1);expect(await x.port.close(sig())).toBe(true);expect(x.port.cashCurrent(c)).toBe(false);
});
it.each(["owner","lease","detail","cache","wrong_result","cancel","hide","day"] as const)("cash %s holds without a second dispatch or stale result",async kind=>{
 let x:ReturnType<typeof fixture>,seenCash=false,release:(v:unknown)=>void=()=>{};const controller=new AbortController();
 x=fixture((req,r,n)=>{if(req.path===PRIVATE_CASH_PATH){seenCash=true;if(kind==="owner")x.setOwner(B);if(kind==="cache")return reply(cashResult,200,"private, no-store");if(kind==="wrong_result")return reply({...cashResult,dated_cash:{...cashResult.dated_cash,ending_balance_paise:0}},200,"no-store");if(kind==="cancel"||kind==="hide"||kind==="day")return new Promise(resolve=>{release=resolve});}
 if(seenCash&&kind==="lease"&&req.path===statusPath+"?case_id=plan1")return reply({...status(n),synthetic_session:{...status(n).synthetic_session,synthetic_session_id:"synth-fedcba0987654321"}});
 if(seenCash&&kind==="detail"&&req.path===base+"/cases/plan1")return reply({...detail(3),establishment_roadmap:{...projectedRoadmap(),generated_at_revision:2}});return r});
 const {c}=await readyCash(x),pending=x.port.previewCash(c,ref(3),cashBody,controller.signal);
 if(kind==="cancel"||kind==="hide"||kind==="day"){await vi.waitFor(()=>expect(x.cash).toBe(1));if(kind==="cancel")controller.abort();else if(kind==="hide"){x.setCurrent(false);expect(x.port.isCurrent()).toBe(false)}else{x.setDay("2026-12-30");expect(x.port.isCurrent()).toBe(false)}release(reply(cashResult,200,"no-store"))}
 await expect(pending).rejects.toThrow();expect(x.n).toBe(3);expect(x.cash).toBe(1);await expect(x.port.previewCash(c,ref(3),cashBody,sig())).rejects.toThrow();expect(x.cash).toBe(1);
 if(kind==="owner")expect(x.mismatch).toHaveBeenCalledOnce();if(["owner","lease","detail","hide","day"].includes(kind))expect(x.port.cashCurrent(c)).toBe(false);
});
const speechUsage={input_tokens:10,output_tokens:4,total_tokens:14};
const draftWire=(c:PrivateVoiceContext,transcript="मुझे किराना दुकान खोलनी है।")=>({synthetic_session_id:c.runId,scope:c.scope,clip_id:"kirana-opening-hi-01",status:"review",transcript,confidence:null,requires_readback_confirmation:true,model:"gemini-transcribe-1",locale_hint:"hi-IN",provider_reported_languages:["hi-IN"],duration_ms:3000,usage:speechUsage,execution_mode:"approved_synthetic"});
function speechWav(){
 const a=new Uint8Array(4844),v=new DataView(a.buffer),tag=(p:number,t:string)=>[...t].forEach((c,i)=>v.setUint8(p+i,c.charCodeAt(0)));
 tag(0,"RIFF");v.setUint32(4,a.length-8,true);tag(8,"WAVE");tag(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,24000,true);v.setUint32(28,48000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,"data");v.setUint32(40,4800,true);v.setInt16(44,1,true);
 return btoa(String.fromCharCode(...a));
}
const listenWire=(c:PrivateVoiceContext)=>({synthetic_session_id:c.runId,scope:c.scope,text:c.checkedReply,status:"ready",model:"gemini-3.8-flash-lite-tts",locale_hint:"hi-IN",duration_ms:100,sample_rate_hz:24000,mime_type:"audio/wav",usage:speechUsage,audio_base64:speechWav(),execution_mode:"approved_synthetic"});
const sttReq=(c:PrivateVoiceContext)=>({scope:c.scope,clip_id:"kirana-opening-hi-01",purpose:"recognize_synthetic_clip",consent:true} as const);
const ttsReq=(c:PrivateVoiceContext)=>({scope:c.scope,text:c.checkedReply!,purpose:"listen_checked_reply",consent:true} as const);
async function browserBlob<T>(fn:()=>Promise<T>):Promise<T>{
 const old=Object.getOwnPropertyDescriptor(Blob.prototype,"arrayBuffer");
 Object.defineProperty(Blob.prototype,"arrayBuffer",{configurable:true,value:function(){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsArrayBuffer(this)})}});
 try{return await fn()}finally{if(old)Object.defineProperty(Blob.prototype,"arrayBuffer",old);else Reflect.deleteProperty(Blob.prototype,"arrayBuffer")}
}
it("private STT exact opening authority, editable text distinct from allowed action, TTS only checked reply, no auto turn and separate caps",async()=>browserBlob(async()=>{
 const x=fixture(),v=await x.port.open(sig()),calls:string[]=[];
 const bridge=createPrivateVoiceBridgeForTransport(x.port,sanitize,async(kind,r,c)=>{
  calls.push(kind);expect(c.runId).toBe(runId);expect(r.scope).toEqual(c.scope);
  return kind==="transcribe"?draftWire(c):kind==="listen"?listenWire(c):{synthetic_session_id:c.runId,scope:c.scope,status:"revoked"};
 });
 const first=bridge.forView(v)!;expect(first.context.scope.approval_epoch).toBe(epoch);expect(first.port.canRecognize(first.context.scope)).toBe(true);expect(first.port.matchesDraft(first.context.scope,plan.opening)).toBe(false);
 const draft=await first.port.recognize(sttReq(first.context),sig());expect(draft).toMatchObject({transcript:"मुझे किराना दुकान खोलनी है।",confidence:null,requires_readback_confirmation:true});expect(first.port.matchesDraft(first.context.scope,"मुझे किराना दुकान खोलनी है।")).toBe(false);
 expect(first.port.matchesDraft(first.context.scope,plan.opening)).toBe(true);expect(x.n).toBe(0);expect(first.port.canRecognize(first.context.scope)).toBe(false);
 await expect(first.port.recognize(sttReq(first.context),sig())).rejects.toThrow();expect(calls).toEqual(["transcribe"]);
 const turn1=await x.port.advance(v.choices[0],sig());expect(x.n).toBe(1);expect(first.port.matchesDraft(first.context.scope,plan.opening)).toBe(false);
 const second=bridge.forView(turn1)!;expect(second.context.checkedReply).toBe(turns[0].reply);expect(second.port.canRecognize(second.context.scope)).toBe(false);
 await expect(second.port.synthesize({...ttsReq(second.context),text:"arbitrary"},sig())).rejects.toThrow();
 const audio=await second.port.synthesize(ttsReq(second.context),sig());expect(audio).toMatchObject({scope:second.context.scope,text:turns[0].reply,status:"ready"});expect((audio as {audio:Blob}).audio.type).toBe("audio/wav");expect(x.n).toBe(1);expect(calls).toEqual(["transcribe","listen"]);
 await expect(second.port.synthesize(ttsReq(second.context),sig())).rejects.toThrow();expect(second.port.canListen(second.context.scope,turns[0].reply)).toBe(false);
 expect(await second.port.revoke(second.context.scope,sig())).toEqual({requested:true,confirmed:true});expect(calls).toEqual(["transcribe","listen","revoke"]);expect(x.n).toBe(1);
 const turn2=await x.port.advance(turn1.choices[0],sig());expect(x.n).toBe(2);expect(bridge.forView(turn2)!.port.canListen(bridge.forView(turn2)!.context.scope,turns[1].reply)).toBe(false);
}));
it.each(["completed", "held"] as const)("persistent revoke after %s, including new case view, consumes speech authority only",async outcome=>{
 const x=fixture(),v=await x.port.open(sig()),calls:string[]=[];
 const bridge=createPrivateVoiceBridgeForTransport(x.port,sanitize,async(kind,_,c)=>{calls.push(kind);if(kind==="revoke")return {synthetic_session_id:c.runId,scope:c.scope,status:"revoked"};if(outcome==="held")throw Error("held");return draftWire(c)});
 const first=bridge.forView(v)!;expect(first.port.canRevoke(first.context.scope)).toBe(false);
 expect(await first.port.revoke(first.context.scope,sig())).toEqual({requested:false,confirmed:false});expect(calls).toEqual([]);
 if(outcome==="completed")await first.port.recognize(sttReq(first.context),sig());else await expect(first.port.recognize(sttReq(first.context),sig())).rejects.toThrow();
 expect(first.port.canRevoke(first.context.scope)).toBe(true);expect(x.n).toBe(0);
 const a=await x.port.advance(v.choices[0],sig()),current=bridge.forView(a)!;
 expect(first.port.canRevoke(first.context.scope)).toBe(false);expect(current.port.canRevoke(current.context.scope)).toBe(true);
 expect(await first.port.revoke(first.context.scope,sig())).toEqual({requested:false,confirmed:false});
 expect(await current.port.revoke(current.context.scope,sig())).toEqual({requested:true,confirmed:true});expect(current.port.canRevoke(current.context.scope)).toBe(false);
 expect(await current.port.revoke(current.context.scope,sig())).toEqual({requested:false,confirmed:false});expect(calls).toEqual(["transcribe","revoke"]);expect(current.port.canListen(current.context.scope,current.context.checkedReply!)).toBe(false);
 expect((await x.port.advance(a.choices[0],sig())).turns).toHaveLength(2);
});
it("rejects mock/unverified/changed speech identity or scope, fabricated confidence and malformed usage/PCM",async()=>browserBlob(async()=>{
 const x=fixture(),v=await x.port.open(sig()),c=x.port.voiceContext(v)!,d=draftWire(c);
 expect(admitPrivateVoiceDraft(d,c,sanitize)).not.toBeNull();
 for(const patch of [{execution_mode:"synthetic_mock"},{synthetic_session_id:"synth-fedcba0987654321"},{scope:{...c.scope,approval_epoch:3}},{clip_id:"other"},{model:"other"},{locale_hint:"en-IN"},{confidence:.9},{requires_readback_confirmation:false},{transcript:"[inaudible]"},{duration_ms:15001},{usage:{...speechUsage,total_tokens:99}},{extra:true}])expect(admitPrivateVoiceDraft({...d,...patch},c,sanitize)).toBeNull();
 const a=await x.port.advance(v.choices[0],sig()),bound=x.port.voiceContext(a)!,w=listenWire(bound);
 expect(await admitPrivateVoicePlayback(w,bound,sanitize)).not.toBeNull();
 for(const patch of [{execution_mode:"synthetic_mock"},{scope:{...bound.scope,turn_id:"stale"}},{text:"arbitrary"},{model:"other"},{mime_type:"audio/mp3"},{sample_rate_hz:16000},{duration_ms:101},{audio_base64:"not!base64"},{usage:{...speechUsage,total_tokens:99}}])expect(await admitPrivateVoicePlayback({...w,...patch},bound,sanitize)).toBeNull();
}));
it("voice operation serializes deliberate Send and suppresses late result after account change",async()=>{
 const x=fixture(),v=await x.port.open(sig());let resolve:(x:unknown)=>void=()=>{},wire:unknown,attempts=0;
 const b=createPrivateVoiceBridgeForTransport(x.port,sanitize,async(_,__,c)=>{attempts++;wire=draftWire(c);return new Promise(r=>resolve=r)}),a=b.forView(v)!;
 const pending=a.port.recognize(sttReq(a.context),sig());await vi.waitFor(()=>expect(attempts).toBe(1));await expect(x.port.advance(v.choices[0],sig())).rejects.toThrow();expect(x.n).toBe(0);
 x.setOwner(B);resolve(wire);await expect(pending).rejects.toThrow();expect(x.mismatch).toHaveBeenCalledOnce();expect(x.port.isCurrent()).toBe(false);expect(x.n).toBe(0);
});
it("explicit voice stop aborts pending attempt then separately revokes exact run without refund or planner hold",async()=>{
 const x=fixture(),v=await x.port.open(sig()),calls:string[]=[];
 const b=createPrivateVoiceBridgeForTransport(x.port,sanitize,async(kind,_,c,signal)=>{calls.push(kind);if(kind==="revoke")return {synthetic_session_id:c.runId,scope:c.scope,status:"revoked"};return new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(Error("aborted")),{once:true}))}),a=b.forView(v)!,controller=new AbortController();
 const pending=a.port.recognize(sttReq(a.context),controller.signal);await vi.waitFor(()=>expect(calls).toEqual(["transcribe"]));controller.abort();const revoked=a.port.revoke(a.context.scope,sig());await expect(pending).rejects.toThrow();expect(await revoked).toEqual({requested:true,confirmed:true});expect(calls).toEqual(["transcribe","revoke"]);expect(x.n).toBe(0);expect(a.port.canRecognize(a.context.scope)).toBe(false);expect((await x.port.advance(v.choices[0],sig())).turns).toHaveLength(1);
});

// The separate practice is a private-compile-only, current-view presentation
// adapter. These tests use the real session admission port and local wire fixture;
// no provider, real account, business write or recording is involved.
const opBridge="private-session-operating-practice",orderPart=(k:string)=>"founder-canvas-order-close-"+k;
const stockPart=(k:string)=>"founder-canvas-stock-"+k;
async function privatePracticeSurface(enabled=true,voice=false){
 vi.resetModules();
 vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION",enabled?"true":"false");
 vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE",voice?"true":"false");
 return (await import("./PlannerConversationSurface")).default;
}
async function reachPracticeTask(){
 fireEvent.click(screen.getByTestId("private-session-open"));
 await waitFor(()=>screen.getByTestId("private-session-choice-0"));
 expect(screen.queryByTestId(opBridge)).toBeNull();
 fireEvent.click(screen.getByTestId("private-session-choice-0"));
 fireEvent.click(screen.getByTestId("private-session-send"));
 await waitFor(()=>screen.getByTestId("planner-question"));
 expect(screen.queryByTestId(opBridge)).toBeNull();
 fireEvent.click(screen.getByTestId("private-session-choice-0"));
 fireEvent.click(screen.getByTestId("private-session-send"));
 await waitFor(()=>screen.getByTestId("private-session-consider-o1"));
 expect(screen.queryByTestId(opBridge)).toBeNull();
 fireEvent.click(screen.getByTestId("private-session-consider-o1"));
 expect(screen.queryByTestId(opBridge)).toBeNull();
 fireEvent.click(screen.getByTestId("private-session-send"));
}
function changePractice(id:string,value:string){fireEvent.change(screen.getByTestId(id),{target:{value}})}
function openPractice(){
 fireEvent.click(screen.getByTestId(orderPart("entry")));
 changePractice(orderPart("stage"),"handed");changePractice(orderPart("split"),"mixed");changePractice(orderPart("count"),"4000");
 fireEvent.click(screen.getByTestId(orderPart("check")));
}
function cleanPracticeTest(){cleanup();vi.unstubAllEnvs();vi.restoreAllMocks();vi.useRealTimers()}
it("mounts the isolated cash and stock practice only after three admitted private turns and explicit opt-in; no transport or storage",async()=>{
 const Surface=await privatePracticeSurface(),x=fixture();
 try{
  render(createElement(Surface,{port:x.port,locale:"hi",hideAmounts:false,sanitizeText:sanitize}));
  await reachPracticeTask();await waitFor(()=>screen.getByTestId(orderPart("entry")));
  expect(x.n).toBe(3);expect(screen.getByTestId(opBridge)).toHaveTextContent("यह आपके AI प्लान का ऑर्डर नहीं है। इसमें बिक्री, स्टॉक या पैसा दर्ज नहीं होता।");
  expect(screen.queryByTestId(orderPart("panel"))).toBeNull();
  const calls=x.calls.length,fetch=vi.spyOn(globalThis,"fetch"),storage=vi.spyOn(Storage.prototype,"setItem"),idb=vi.spyOn(indexedDB,"open");
  openPractice();
  for(const [k,v] of [["sale","₹100"],["received","₹70"],["cash","₹40"],["unpaid","₹30"],["difference","₹0"]])expect(screen.getByTestId(orderPart(k))).toHaveTextContent(v);
  expect(screen.queryByTestId(stockPart("panel"))).toBeNull();
  fireEvent.click(screen.getByTestId(stockPart("entry")));
  for(const [k,v] of [["total","8"],["reserved","2"],["unusable","1"],["piles","separate"]])changePractice(stockPart(k),v);
  fireEvent.click(screen.getByTestId(stockPart("review")));expect(screen.getByTestId(stockPart("available"))).toHaveTextContent("5");
  expect(x.calls).toHaveLength(calls);expect(fetch).not.toHaveBeenCalled();expect(storage).not.toHaveBeenCalled();expect(idb).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId(orderPart("leave")));expect(screen.queryByTestId(orderPart("panel"))).toBeNull();
  fireEvent.click(screen.getByTestId(orderPart("entry")));expect(screen.getByTestId(orderPart("stage"))).toHaveValue("");expect(screen.queryByTestId(stockPart("entry"))).toBeNull();
  expect(x.calls).toHaveLength(calls);
 }finally{cleanPracticeTest()}
});
it.each(["close","expiry","hide","owner","replacement"] as const)("private operating practice retires on %s without reviving a result",async(action)=>{
 const Surface=await privatePracticeSurface(),x=fixture(),props={port:x.port,locale:"hi" as const,hideAmounts:false,sanitizeText:sanitize};
 try{
  const ui=render(createElement(Surface,props));await reachPracticeTask();await waitFor(()=>screen.getByTestId(orderPart("entry")));openPractice();
  const stale=screen.getByTestId(orderPart("check")),calls=x.calls.length;
  if(action==="close"){fireEvent.click(screen.getByTestId("private-session-close"));await waitFor(()=>screen.getByTestId("private-session-closed"));expect(x.closes).toBe(1)}
  else if(action==="expiry"){x.setNow(1000000);await waitFor(()=>screen.getByTestId("private-session-held"))}
  else if(action==="owner"){x.setCurrent(false);await waitFor(()=>screen.getByTestId("private-session-held"))}
  else if(action==="hide"){ui.rerender(createElement(Surface,{...props,hideAmounts:true}));ui.rerender(createElement(Surface,props))}
  else {const next=fixture();ui.rerender(createElement(Surface,{...props,port:next.port}));expect(screen.getByTestId("private-session-open")).toBeVisible()}
  expect(screen.queryByTestId(opBridge)).toBeNull();expect(screen.queryByTestId(orderPart("result"))).toBeNull();
  const after=x.calls.length;fireEvent.click(stale);expect(x.calls).toHaveLength(after);
  if(action!=="close")expect(x.calls).toHaveLength(calls);
 }finally{cleanPracticeTest()}
});
it("never exposes practice in the ordinary-compiled surface, even with an admitted session",async()=>{
 const Surface=await privatePracticeSurface(false),x=fixture();
 try{render(createElement(Surface,{port:x.port,locale:"hi",hideAmounts:false,sanitizeText:sanitize}));await reachPracticeTask();await waitFor(()=>screen.getByTestId("planner-next-task"));
  expect(screen.queryByTestId(opBridge)).toBeNull();expect(screen.queryByTestId(orderPart("entry"))).toBeNull();
 }finally{cleanPracticeTest()}
});
it("missing roadmap is held and never starts the separate practice",async()=>{
 const Surface=await privatePracticeSurface(),x=fixture((req,r,n)=>req.path===base+"/cases/plan1"&&n===3?reply({...detail(n),establishment_roadmap:null}):r);
 try{render(createElement(Surface,{port:x.port,locale:"hi",hideAmounts:false,sanitizeText:sanitize}));await reachPracticeTask();await waitFor(()=>screen.getByTestId("private-session-held"));
  expect(screen.queryByTestId(opBridge)).toBeNull();expect(screen.queryByTestId(orderPart("entry"))).toBeNull();
 }finally{cleanPracticeTest()}
});
it("pending private dated cash check unmounts the local operating example; completed preview does not restore its old choices",async()=>{
 const Surface=await privatePracticeSurface();
 let resolve:(response:unknown)=>void=()=>{};
 const x=fixture((req,r)=>req.path===PRIVATE_CASH_PATH?new Promise(done=>{resolve=done}):r);
 try{
  vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date(day+"T12:00:00Z"));
  render(createElement(Surface,{port:x.port,locale:"hi",hideAmounts:false,sanitizeText:sanitize}));
  await reachPracticeTask();await waitFor(()=>screen.getByTestId(orderPart("entry")));openPractice();
  const cash=screen.getByTestId("planner-cash-tool") as HTMLDetailsElement;cash.open=true;fireEvent(cash,new Event("toggle"));
  changePractice("planner-cash-opening","2000");changePractice("planner-cash-date-0","2026-12-30");changePractice("planner-cash-amount-0","1800");
  fireEvent.click(screen.getByTestId("planner-cash-add"));changePractice("planner-cash-date-1","2026-12-31");changePractice("planner-cash-amount-1","700");
  fireEvent.click(screen.getByTestId("planner-cash-review"));fireEvent.click(screen.getByTestId("planner-cash-confirm"));
  fireEvent.click(screen.getByTestId("planner-cash-check"));
  await waitFor(()=>expect(x.cash).toBe(1));expect(screen.queryByTestId(opBridge)).toBeNull();
  resolve(reply(cashResult,200,"no-store"));await waitFor(()=>screen.getByTestId("planner-cash-result"));await waitFor(()=>screen.getByTestId(orderPart("entry")));
  const calls=x.calls.length;expect(screen.queryByTestId(orderPart("panel"))).toBeNull();fireEvent.click(screen.getByTestId(orderPart("entry")));
  expect(screen.getByTestId(orderPart("stage"))).toHaveValue("");expect(screen.queryByTestId(orderPart("result"))).toBeNull();expect(x.calls).toHaveLength(calls);
 }finally{cleanPracticeTest()}
});
it("voice review activity unmounts the local operating example; cancellation does not restore old choices or send speech",async()=>{
 const Surface=await privatePracticeSurface(true,true),x=fixture(),speech=vi.fn().mockRejectedValue(Error("No speech transport allowed"));
 const bridge=createPrivateVoiceBridgeForTransport(x.port,sanitize,speech);
 try{
  render(createElement(Surface,{port:x.port,locale:"hi",hideAmounts:false,sanitizeText:sanitize,privateVoiceBridge:bridge}));
  await reachPracticeTask();await waitFor(()=>screen.getByTestId(orderPart("entry")));openPractice();
  await waitFor(()=>screen.getByTestId("planner-voice-listen"));const calls=x.calls.length;
  fireEvent.click(screen.getByTestId("planner-voice-listen"));
  expect(screen.getByTestId("planner-voice-consent")).toBeVisible();expect(screen.queryByTestId(opBridge)).toBeNull();
  fireEvent.click(screen.getByTestId("planner-voice-stop"));await waitFor(()=>screen.getByTestId(orderPart("entry")));
  expect(screen.queryByTestId(orderPart("panel"))).toBeNull();fireEvent.click(screen.getByTestId(orderPart("entry")));
  expect(screen.getByTestId(orderPart("stage"))).toHaveValue("");expect(screen.queryByTestId(orderPart("result"))).toBeNull();expect(x.calls).toHaveLength(calls);expect(speech).not.toHaveBeenCalled();
 }finally{cleanPracticeTest()}
});
it("even private-compiled code never adds operating practice to an ordinary fixture task",async()=>{
 const Surface=await privatePracticeSurface();
 const request=vi.fn().mockResolvedValueOnce(turns[0]).mockResolvedValueOnce(turns[1]).mockResolvedValueOnce(turns[2]);
 const port={mode:"synthetic_fixture" as const,owner_id:A,session_generation:1,snapshot_day:day,isCurrent:()=>true,request};
 try{
  render(createElement(Surface,{port,locale:"hi",hideAmounts:false,sanitizeText:sanitize}));
  changePractice("cofounder-text-input",plan.opening);fireEvent.click(screen.getByTestId("cofounder-send-btn"));await waitFor(()=>screen.getByTestId("planner-question"));
  changePractice("cofounder-text-input",plan.followups[0]);fireEvent.click(screen.getByTestId("cofounder-send-btn"));await waitFor(()=>screen.getByTestId("planner-consider-o1"));
  fireEvent.click(screen.getByTestId("planner-consider-o1"));await waitFor(()=>screen.getByTestId("planner-next-task"));
  expect(request).toHaveBeenCalledTimes(3);expect(screen.queryByTestId(opBridge)).toBeNull();expect(screen.queryByTestId(orderPart("entry"))).toBeNull();
 }finally{cleanPracticeTest()}
});
it("an admitted but blocked task with roadmap has no separate operating practice",async()=>{
 const Surface=await privatePracticeSurface(),original=turns[2];
 if(original.interaction.kind!=="task")throw Error("Fixture task missing");
 const blocked={...original,interaction:{...original.interaction,task:{...original.interaction.task,status:"blocked" as const}}};
 const x=fixture((req,r,n)=>n===3&&req.path===base+"/turn"?reply(blocked):n===3&&req.path===base+"/cases/plan1"?reply({...detail(n),latest_turn:blocked}):r);
 try{
  render(createElement(Surface,{port:x.port,locale:"hi",hideAmounts:false,sanitizeText:sanitize}));await reachPracticeTask();
  await waitFor(()=>screen.getByTestId("planner-next-task"));
  expect(screen.getByTestId("planner-next-task")).toHaveTextContent("आगे बढ़ने से पहले इसकी जाँच करें");
  expect(screen.queryByTestId(opBridge)).toBeNull();expect(screen.queryByTestId(orderPart("entry"))).toBeNull();
 }finally{cleanPracticeTest()}
});
