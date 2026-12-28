// @vitest-environment-options {"url":"http://127.0.0.1:42421/"}
import {afterEach,expect,it,vi} from "vitest";
import {admitPrivatePreflight,admitPrivateUsage,admitPrivateDetail,PRIVATE_OPENING,PRIVATE_MODEL} from "./planner-private-live-api";
import {cashReviewDay} from "./cash-review-day";
import type {PlannerTurn} from "./planner-ui-contract";
const A="a1000000-0000-4000-8000-000000000001",B="b1000000-0000-4000-8000-000000000002",csrf="offline-private-csrf",epoch=2,day=cashReviewDay();
const turn:PlannerTurn={version:"founder-planner-ui-v1",turn_id:"turn1",case_ref:{case_id:"plan1",snapshot_id:"snap1",revision:1,as_of:day},locale:"hi",stage:"discover",reply:"Invented test response",evidence:[],unknowns:["Demand unknown"],interaction:{kind:"question",id:"q1",text:"Where will you set up the shop?"}};
const pre={auth_mode:"cookie",permission_epoch:epoch,pinned_model:PRIVATE_MODEL,active_model_route:"live_gemini_synthetic_only",live_model_enabled:true,real_founder_data_allowed:false,synthetic_only_enforced:true,adult_audience_verified:true,egress_consent_granted:true,approved_synthetic_scenario_ids:["tailor_te_roman","kirana_hi_hinglish","dairy_en_operating","zero_capital_hi"],case_bound:false,case_ref:null,synthetic_approved:null,synthetic_scenario_id:null,turns_recorded:0,live_gemini_turns:0,mock_injected_turns:0,actual_live_gemini_verified:false,total_input_tokens:0,total_output_tokens:0,total_thoughts_tokens:0,total_tokens:0,last_turn:null};
const telemetry={turn_id:turn.turn_id,requested_model_id:PRIVATE_MODEL,actual_model_id:PRIVATE_MODEL,execution_mode:"live_gemini",finish_reason:"STOP",attempts:1,input_tokens:2063,output_tokens:354,latency_ms:8164,validation_passed:true,repair_attempted:false};
const {repair_attempted:_,...baseUsage}=telemetry;
const usage={...baseUsage,thoughts_tokens:99,total_tokens:2516,final_text_thought_signature_present:true};
const bound={...pre,case_bound:true,case_ref:turn.case_ref,synthetic_approved:true,synthetic_scenario_id:"kirana_hi_hinglish",turns_recorded:1,live_gemini_turns:1,actual_live_gemini_verified:true,total_input_tokens:2063,total_output_tokens:354,total_thoughts_tokens:99,total_tokens:2516,last_turn:usage};
const draft={draft_id:"d1",field:"cash_pool",action:"mark_unknown",value:"unknown",is_unknown:true,paise_value:null,dated_cash_opening_paise:null,dated_cash_events:[],status:"unconfirmed_model_suggestion",proposed_at_revision:1,source_turn_id:turn.turn_id};
const detail={case_ref:turn.case_ref,entry_mode:"discover_skill",business_category:"custom",suggested_entry_mode:"challenge_idea",suggested_category:"retail_vending",locale:"hi",stage:"discover",status:"active",persisted_venture_id:null,founder_statements:[{fact_id:"utt1",field:"authored_utterance",value:PRIVATE_OPENING,status:"current",provenance:"founder_verbatim",is_unknown:false,reported_at_revision:1,paise_value:null}],proposed_fact_extractions:[draft],model_hypotheses:[],verified_evidence:[],confirmed_dated_cash_schedule:null,checked_calculations:[],establishment_roadmap:null,decision_receipt:{approval_required:true,language_code:"hi",verdict:"needs_more_facts",confirmed_facts:[],calculations:[]},latest_turn:turn,telemetry:[telemetry]};
const text=(v:string)=>v;
const reply=(v:unknown,status=200,noStore=true)=>new Response(JSON.stringify(v),{status,headers:{"content-type":"application/json",...(noStore?{"cache-control":"private, no-store"}:{})}});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()});
it("admits only exact current unbound server authority (not global readiness)",()=>{
 expect(admitPrivatePreflight(pre,epoch)).toBe(true);
 for(const patch of [{extra:true},{auth_mode:"bearer"},{permission_epoch:1},{active_model_route:"mock_injected"},{active_model_route:"live_gemini_real_data"},{live_model_enabled:false},{real_founder_data_allowed:true},{synthetic_only_enforced:false},{adult_audience_verified:false},{egress_consent_granted:false},{approved_synthetic_scenario_ids:["kirana_hi_hinglish"]},{case_bound:true},{actual_live_gemini_verified:true},{turns_recorded:1},{last_turn:{}}])expect(admitPrivatePreflight({...pre,...patch},epoch)).toBe(false);
});
it("binds one exact observed live turn, usage and companion telemetry; never uses a route flag as proof",()=>{
 expect(admitPrivateUsage(bound,epoch,turn,[telemetry])).toEqual({input:2063,output:354,thoughts:99,total:2516,latencyMs:8164});
 for(const patch of [{case_ref:{...turn.case_ref,snapshot_id:"different"}},{synthetic_approved:false},{synthetic_scenario_id:"zero_capital_hi"},{mock_injected_turns:1},{turns_recorded:2},{actual_live_gemini_verified:false},{total_tokens:2517},{last_turn:{...usage,actual_model_id:"other"}},{last_turn:{...usage,requested_model_id:"other"}},{last_turn:{...usage,turn_id:"stale"}},{last_turn:{...usage,finish_reason:"MAX_TOKENS"}},{last_turn:{...usage,thoughts_tokens:NaN}},{last_turn:{...usage,input_tokens:Infinity}},{last_turn:{...usage,attempts:2}},{last_turn:{...usage,validation_passed:false}},{last_turn:{...usage,final_text_thought_signature_present:"true"}},{last_turn:{...usage,raw_signature:"private"}}])expect(admitPrivateUsage({...bound,...patch},epoch,turn,[telemetry])).toBeNull();
 expect(admitPrivateUsage(bound,epoch,turn,[{...telemetry,repair_attempted:true}])).toBeNull();
 expect(admitPrivateUsage(bound,epoch,turn,[{...telemetry,input_tokens:2064}])).toBeNull();
 expect(admitPrivateUsage(bound,epoch,turn,[telemetry,telemetry])).toBeNull();
 for(const [input,output,thoughts] of [[65537,1,0],[1,4097,0],[1,1,16385],[65536,4096,16385]]){const total=input+output+thoughts;expect(admitPrivateUsage({...bound,total_input_tokens:input,total_output_tokens:output,total_thoughts_tokens:thoughts,total_tokens:total,last_turn:{...usage,input_tokens:input,output_tokens:output,thoughts_tokens:thoughts,total_tokens:total}},epoch,turn,[{...telemetry,input_tokens:input,output_tokens:output}])).toBeNull();}
});
it("rejects confirmation, stale readback, amount/classification masquerade and malformed draft",()=>{
 expect(admitPrivateDetail(detail,turn,day,text)).toEqual([telemetry]);
 for(const patch of [{persisted_venture_id:A},{status:"paused"},{confirmed_dated_cash_schedule:{}},{founder_statements:[{...detail.founder_statements[0],provenance:"founder_confirmed_edit"}]},{case_ref:{...turn.case_ref,revision:2}},{latest_turn:{...turn,reply:"Other reply"}},{decision_receipt:{approval_required:false,language_code:"hi",confirmed_facts:[]}},{decision_receipt:{...detail.decision_receipt,confirmed_facts:[{key:"capital"}]}},{decision_receipt:{...detail.decision_receipt,verdict:"go"}},{decision_receipt:{...detail.decision_receipt,calculations:[{}]}},{checked_calculations:[{engine_source:"blueprint_cash"}]}])expect(admitPrivateDetail({...detail,...patch},turn,day,text)).toBeNull();
 for(const patch of [{value:"2000",action:"set",is_unknown:false},{paise_value:200000},{status:"confirmed"},{field:"available_capital",value:"business_only",action:"set",is_unknown:false,paise_value:200000},{field:"household_reserve",value:"includes_household",action:"set",is_unknown:false},{value:"bad",extra:true},{source_turn_id:"other"},{dated_cash_events:[{}]},{value:"1234 5678 9012"},{value:"NaN"},{value:"inf"},{value:"-Infinity"},{value:"+INF"}]){
  const sanitize=(s:string)=>s.replace(/1234 5678 9012/gu,"[redacted]");
  expect(admitPrivateDetail({...detail,proposed_fact_extractions:[{...draft,...patch}]},turn,day,sanitize)).toBeNull();
 }
 expect(admitPrivateDetail({...detail,proposed_fact_extractions:[{...draft,field:"available_capital",value:"INR 2000 opening cash",action:"set",is_unknown:false,paise_value:200000}]},turn,day,text)).not.toBeNull();
});
async function transport(opts:{pre?:unknown;post?:unknown;detail?:unknown;me?:string;sessionOwner?:string;rotate?:boolean;noStore?:boolean;status?:number;active?:()=>boolean}={}){
 vi.resetModules();vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE","true");vi.stubEnv("VITE_API_BASE_URL","");
 const client=await import("../../api/client");client.setCookieSessionModeForTest(true);client.setClientAudienceMode("adult");client.setActiveCsrfToken(csrf);
 const {createPrivateLivePort}=await import("./planner-private-live-api");
 const calls:string[]=[],mismatch=vi.fn();let turnCalls=0;
 const f=vi.fn(async(url:string,init:RequestInit)=>{
  calls.push(url);expect(init.credentials).toBe("same-origin");expect(init.redirect).toBe("error");expect(init.cache).toBe("no-store");
  if(url.endsWith("/me"))return reply({id:opts.me??A,practice_mode_enabled:false});
  if(url.endsWith("/session"))return reply({authenticated:true,founder_id:opts.sessionOwner??A,auth_mode:"cookie",permission_epoch:epoch,csrf_token:csrf});
  if(url.endsWith("/synthetic-session-status"))return reply(opts.pre??pre,200,opts.noStore!==false);
  if(url.endsWith("/turn")){turnCalls++;expect(JSON.parse(init.body as string)).toEqual({version:"founder-planner-ui-v1",locale:"hi",case_ref:null,action:{kind:"start",text:PRIVATE_OPENING}});expect(init.headers).toMatchObject({"X-CSRF-Token":csrf,"X-Sahayak-Audience":"adult"});if(opts.rotate)client.setActiveCsrfToken("other");return reply(turn,opts.status??200);}
  if(url.endsWith("/cases/plan1"))return reply(opts.detail??detail);
  if(url.endsWith("?case_id=plan1"))return reply(opts.post??bound);
  throw Error("Unexpected private request");
 });vi.stubGlobal("fetch",f);
 const port=createPrivateLivePort({ownerId:A,sessionGeneration:1,authToken:client.COOKIE_SESSION_SENTINEL,locale:"hi",isCurrent:opts.active??(()=>true),onOwnerMismatch:mismatch})!;
 return {port,calls,mismatch,get turnCalls(){return turnCalls},client,createPrivateLivePort};
}
it("one private POST and exact readbacks, second clicks and remount cannot dispatch",async()=>{
 const x=await transport(),sig=new AbortController().signal;
 const result=await x.port.run(sig,text);expect(result.turn).toEqual(turn);expect(result.usage.total).toBe(2516);expect(x.turnCalls).toBe(1);
 expect(x.calls).toEqual(["/v1/auth/me","/v1/auth/session","/v1/cofounder/planner/synthetic-session-status","/v1/auth/me","/v1/auth/session","/v1/cofounder/planner/turn","/v1/auth/me","/v1/auth/session","/v1/cofounder/planner/cases/plan1","/v1/cofounder/planner/synthetic-session-status?case_id=plan1","/v1/auth/me","/v1/auth/session"]);
 await expect(x.port.run(sig,text)).rejects.toThrow();expect(x.turnCalls).toBe(1);
 expect(x.createPrivateLivePort({ownerId:A,sessionGeneration:2,authToken:x.client.COOKIE_SESSION_SENTINEL,locale:"hi",isCurrent:()=>true,onOwnerMismatch:x.mismatch})).toBeNull();
});
it.each([{pre:{...pre,egress_consent_granted:false},count:0},{me:B,count:0},{sessionOwner:B,count:0},{noStore:false,count:0},{post:{...bound,mock_injected_turns:1},count:1},{detail:{...detail,case_ref:{...turn.case_ref,revision:2}},count:1},{rotate:true,count:1},{status:503,count:1}])("terminal hold, no retry %#",async({count,...opts})=>{
 const x=await transport(opts),sig=new AbortController().signal;await expect(x.port.run(sig,text)).rejects.toThrow("Private synthetic diagnostic held");expect(x.turnCalls).toBe(count);await expect(x.port.run(sig,text)).rejects.toThrow();expect(x.turnCalls).toBe(count);
});
it("rejects inactive or aborted scope before dispatch",async()=>{
 const x=await transport({active:()=>false});await expect(x.port.run(new AbortController().signal,text)).rejects.toThrow();expect(x.calls).toEqual([]);
});