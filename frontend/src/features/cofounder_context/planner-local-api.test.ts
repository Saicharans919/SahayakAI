// @vitest-environment-options {"url":"http://127.0.0.1:42421/"}
import {afterEach,beforeEach,expect,it,vi} from "vitest";
vi.hoisted(()=>{vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API","true");vi.stubEnv("VITE_API_BASE_URL","")});
import {admitPlannerCase,admitPlannerSave,admitsReviewedEdit,proposalConfirmable,createLocalPlannerPort,localPlannerFixtureOwnerAvailable,PlannerApiHold} from "./planner-local-api";
import {setActiveCsrfToken,setClientAudienceMode,setCookieSessionModeForTest,COOKIE_SESSION_SENTINEL} from "../../api/client";
import {cashReviewDay} from "./cash-review-day";
import {roadmapPhaseKeys} from "./planner-roadmap";
import type {PlannerRequest} from "./planner-ui-contract";
const A="a1000000-0000-4000-8000-000000000001",B="b1000000-0000-4000-8000-000000000002";
const day=cashReviewDay(),csrf="synthetic-csrf-A";
const body:PlannerRequest={version:"founder-planner-ui-v1",locale:"en",case_ref:null,action:{kind:"start",text:"Invented shop"}};
const turn={version:"founder-planner-ui-v1",locale:"en",turn_id:"turn1",case_ref:{case_id:"case1",snapshot_id:"snap1",revision:1,as_of:day},stage:"discover",reply:"Test reply",evidence:[],unknowns:["Demand unknown"],interaction:{kind:"question",id:"q1",text:"What space do you have?"}} as const;
const status={planner_enabled:true,live_model_enabled:false,pinned_model:"gemini-3.5-flash-lite",real_founder_data_allowed:false,emergency_stop_egress:false,emergency_stop_writes:false,real_calls_observed:0,mock_calls_observed:0,failed_calls_observed:0};
const response=(value:unknown,status=200,noStore=true)=>new Response(JSON.stringify(value),{status,headers:{"content-type":"application/json",...(noStore?{"cache-control":"private, no-store"}:{})}});
const port=(onOwnerMismatch=vi.fn())=>createLocalPlannerPort({ownerId:A,sessionGeneration:1,authToken:COOKIE_SESSION_SENTINEL,locale:"en",isCurrent:()=>true,onOwnerMismatch})!;
const signal=()=>new AbortController().signal;
beforeEach(()=>{setCookieSessionModeForTest(true);setClientAudienceMode("adult");setActiveCsrfToken(csrf)});
afterEach(()=>{setCookieSessionModeForTest(null);setClientAudienceMode(null);setActiveCsrfToken(null);vi.unstubAllGlobals()});
it("allows synthetic saved-plan readback only for the exact local adult cookie-owner fixture",()=>{
 expect(localPlannerFixtureOwnerAvailable(A,COOKIE_SESSION_SENTINEL)).toBe(true);
 expect(localPlannerFixtureOwnerAvailable(B,COOKIE_SESSION_SENTINEL)).toBe(true);
 expect(localPlannerFixtureOwnerAvailable("c1000000-0000-4000-8000-000000000003",COOKIE_SESSION_SENTINEL)).toBe(false);
 expect(localPlannerFixtureOwnerAvailable(A,"legacy-bearer")).toBe(false);
 setClientAudienceMode(null);expect(localPlannerFixtureOwnerAvailable(A,COOKIE_SESSION_SENTINEL)).toBe(false);
 setClientAudienceMode("adult");setCookieSessionModeForTest(false);expect(localPlannerFixtureOwnerAvailable(A,COOKIE_SESSION_SENTINEL)).toBe(false);
 setCookieSessionModeForTest(true);
 vi.stubGlobal("window",{location:new URL("https://hosted-test.example/")});
 expect(localPlannerFixtureOwnerAvailable(A,COOKIE_SESSION_SENTINEL)).toBe(false);
 vi.stubGlobal("window",{location:new URL("http://localhost:42421/")});
 expect(localPlannerFixtureOwnerAvailable(A,COOKIE_SESSION_SENTINEL)).toBe(false);
});

it("exact same-origin cookie/CSRF mock-only dispatch, current owner checked before and after, no model override",async()=>{
 const calls:RequestInit[]=[];const urls:string[]=[];
 const fetcher=vi.fn(async(url:string,init:RequestInit)=>{urls.push(url);calls.push(init);return response(url.endsWith("/me")?{id:A,practice_mode_enabled:false}:url.endsWith("/status")?status:turn)});
 vi.stubGlobal("fetch",fetcher);expect(await port().request(body,signal())).toEqual(turn);
 expect(urls).toEqual(["/v1/auth/me","/v1/cofounder/planner/status","/v1/cofounder/planner/turn","/v1/auth/me"]);
 const req=calls[2];expect(req.credentials).toBe("same-origin");expect(req.redirect).toBe("error");expect(req.cache).toBe("no-store");expect(req.headers).toEqual({"Accept-Language":"en","X-Sahayak-Audience":"adult","Content-Type":"application/json","X-CSRF-Token":csrf});expect(JSON.parse(req.body as string)).toEqual(body);
});
it("refuses mismatched owner, active model, missing CSRF and cookie rotation before dispatch",async()=>{
 const mismatch=vi.fn();let fetcher=vi.fn(async()=>response({id:B,practice_mode_enabled:false}));vi.stubGlobal("fetch",fetcher);await expect(port(mismatch).request(body,signal())).rejects.toMatchObject({kind:"authority"});expect(fetcher).toHaveBeenCalledTimes(1);expect(mismatch).toHaveBeenCalledOnce();
 fetcher=vi.fn(async(url:string)=>response(url.endsWith("/me")?{id:A,practice_mode_enabled:false}:{...status,live_model_enabled:true}));vi.stubGlobal("fetch",fetcher);await expect(port().request(body,signal())).rejects.toMatchObject({kind:"authority"});expect(fetcher).toHaveBeenCalledTimes(2);
 fetcher=vi.fn(async(url:string)=>{if(url.endsWith("/status"))setActiveCsrfToken("synthetic-csrf-B");return response(url.endsWith("/me")?{id:A,practice_mode_enabled:false}:status)});vi.stubGlobal("fetch",fetcher);const rotated=vi.fn();await expect(port(rotated).request(body,signal())).rejects.toMatchObject({kind:"authority"});expect(fetcher).toHaveBeenCalledTimes(2);expect(rotated).toHaveBeenCalledOnce();
 setActiveCsrfToken(null);fetcher=vi.fn(async(url:string)=>response(url.endsWith("/me")?{id:A,practice_mode_enabled:false}:status));vi.stubGlobal("fetch",fetcher);await expect(port().request(body,signal())).rejects.toMatchObject({kind:"authority"});expect(fetcher).toHaveBeenCalledTimes(2);
});
it("only exact structured no-mutation failure can permit deliberate retry; missing cache policy and stale held",async()=>{
 const error={error_code:"PLANNER_PROVIDER_UNAVAILABLE",status:"hold",message:"Provider unavailable",retryable:true,requested_model:"gemini-3.5-flash-lite",observed_model:null,finish_reason:null,attempts:1,budget_remaining:5,provider_status:503,state_mutated:false};
 const test=async(e:unknown,code:number,kind:string,noStore=true)=>{
  const f=vi.fn(async(url:string)=>url.endsWith("/me")?response({id:A,practice_mode_enabled:false}):url.endsWith("/status")?response(status):response(e,code,noStore));vi.stubGlobal("fetch",f);
  await expect(port().request(body,signal())).rejects.toMatchObject({kind});expect(f.mock.calls.filter(([url])=>url.endsWith("/turn"))).toHaveLength(1);
 };
 await test(error,503,"retryable");await test({...error,retryable:false},503,"uncertain");await test({...error,budget_remaining:0},503,"uncertain");await test({...error,error_code:"PLANNER_ATTEMPT_BUDGET_EXHAUSTED",retryable:false,attempts:0,budget_remaining:0,provider_status:null},429,"budget");await test({...error,attempts:2},503,"uncertain");await test({...error,state_mutated:true},503,"uncertain");await test({...error,requested_model:"wrong"},503,"uncertain");await test(error,503,"uncertain",false);await test({error:{code:"PLANNER_STALE_STATE"}},409,"stale");
});
it("dead scope and wrong owner after response cannot return a turn",async()=>{
 let n=0;const mismatch=vi.fn();const f=vi.fn(async(url:string)=>response(url.endsWith("/me")?{id:++n===1?A:B,practice_mode_enabled:false}:url.endsWith("/status")?status:turn));vi.stubGlobal("fetch",f);
 await expect(port(mismatch).request(body,signal())).rejects.toBeInstanceOf(PlannerApiHold);expect(mismatch).toHaveBeenCalledOnce();
});
const detail={confirmed_dated_cash_schedule:null,checked_calculations:[],business_category:"custom",entry_mode:"discover_skill",suggested_category:"retail_vending",suggested_entry_mode:null,proposed_fact_extractions:[],case_ref:turn.case_ref,locale:"en",status:"active",stage:"discover",latest_turn:turn,founder_statements:[{fact_id:"f1",field:"premises",value:"Spare room",provenance:"founder_confirmed_edit",status:"current",reported_at_revision:1,is_unknown:false,paise_value:null}],model_hypotheses:[],establishment_roadmap:null,persisted_venture_id:null,telemetry:[{turn_id:"turn1",execution_mode:"mock_injected",finish_reason:"STOP",validation_passed:true,attempts:1,input_tokens:0,output_tokens:0,latency_ms:3}]};
it("only exact mock current case/turn, no fabricated live attribution or foreign snapshot; verified save requires fenced downstream proof",()=>{
 expect(admitPlannerCase(detail,"en",day,s=>s)).toMatchObject({facts:[{field:"premises",value:"Spare room"}]});
 expect(admitPlannerCase({...detail,case_ref:{...turn.case_ref,snapshot_id:"other"}},"en",day,s=>s)).toBeNull();
 expect(admitPlannerCase({...detail,telemetry:[{...detail.telemetry[0],execution_mode:"live_gemini"}]},"en",day,s=>s)).toBeNull();
 expect(admitPlannerCase({...detail,founder_statements:[{...detail.founder_statements[0],field:"unsupported"}]},"en",day,s=>s)).toBeNull();
 const id="a1000000-0000-4000-8000-000000000003",proof={saved:true,already_saved:false,venture_id:id,venture_case_revision:1,case_ref:turn.case_ref,downstream_handoff:{venture_id:id,venture_case_revision:1,committed_money_or_order:false,requires_separate_approval:true}};
 expect(admitPlannerSave(proof,turn.case_ref)).toEqual({ventureId:id,ventureRevision:1,alreadySaved:false});
 expect(admitPlannerSave({...proof,downstream_handoff:{...proof.downstream_handoff,committed_money_or_order:true}},turn.case_ref)).toBeNull();
 expect(admitPlannerSave({...proof,case_ref:{...turn.case_ref,revision:2}},turn.case_ref)).toBeNull();
});

it("post denied after cookie switch rechecks owner, locally retires and never retries",async()=>{
 const mismatch=vi.fn();let me=0;
 const fetcher=vi.fn(async(url:string)=>url.endsWith("/me")?response({id:++me===1?A:B,practice_mode_enabled:false}):url.endsWith("/status")?response(status):response({error:{code:"CSRF_MISMATCH"}},403));
 vi.stubGlobal("fetch",fetcher);const p=port(mismatch);await expect(p.request(body,signal())).rejects.toMatchObject({kind:"authority"});expect(mismatch).toHaveBeenCalledOnce();expect(p.isCurrent()).toBe(false);expect(fetcher.mock.calls.filter(([url])=>url.endsWith("/turn"))).toHaveLength(1);expect(me).toBe(2);
});

it("keeps verbatim, model proposals and explicitly confirmed facts separate; exact current confirmation only",()=>{
 const proposal={draft_id:"d1",field:"available_capital",action:"set",value:"Rs 2500",is_unknown:false,paise_value:250000,dated_cash_opening_paise:null,dated_cash_events:[],status:"unconfirmed_model_suggestion",proposed_at_revision:1,source_turn_id:"turn1"};
 const utterance={...detail.founder_statements[0],fact_id:"u1",field:"authored_utterance",value:"I have not decided a budget",provenance:"founder_verbatim"};
 const before=admitPlannerCase({...detail,founder_statements:[utterance],proposed_fact_extractions:[proposal]},"en",day,s=>s)!;
 expect(before.facts).toHaveLength(1);expect(before.facts[0].provenance).toBe("founder_verbatim");expect(before.proposals[0].paise).toBe(250000);expect(proposalConfirmable(before.proposals[0])).toBe(true);
 expect(admitPlannerCase({...detail,proposed_fact_extractions:[{...proposal,source_turn_id:"fake"}]},"en",day,s=>s)).toBeNull();
 expect(admitPlannerCase({...detail,proposed_fact_extractions:[proposal,{...proposal,draft_id:"d2"}]},"en",day,s=>s)).toBeNull();
 const revisedRef={...turn.case_ref,revision:2,snapshot_id:"snap2"},revisedTurn={...turn,case_ref:revisedRef,turn_id:"edit2",interaction:{kind:"task",task:{id:"recheck-2",title:"Review",reason:"Updated facts",status:"blocked",unknowns:["Demand unknown"],evidence_refs:[]}}};
 const revised={case_ref:revisedRef,latest_turn:revisedTurn};
 const after=admitPlannerCase({...detail,...revised,founder_statements:[utterance,{...detail.founder_statements[0],field:"available_capital",value:"Rs 2500",paise_value:250000}],proposed_fact_extractions:[{...proposal,status:"confirmed"}]},"en",day,s=>s)!;
 const body={expected_revision:1,expected_snapshot_id:"snap1",expected_as_of:day,clear_dated_cash:false,locale:"en" as const,withdraw_chosen_plan:false,confirm_draft_ids:["d1"]};
 expect(admitsReviewedEdit(before,after,body)).toBe(true);
 expect(admitsReviewedEdit(before,{...after,facts:[utterance as never]},body)).toBe(false);
 expect(admitsReviewedEdit(before,after,{...body,confirm_draft_ids:["wrong"]})).toBe(false);
 expect(proposalConfirmable({...before.proposals[0],field:"dated_cash_event"})).toBe(false);
 expect(proposalConfirmable({...before.proposals[0],field:"cash_pool"})).toBe(false);
 const reject={...body,confirm_draft_ids:[],reject_draft_ids:["d1"]};
 const rejected={...before,ref:after.ref,turn:after.turn,proposals:[{...before.proposals[0],status:"rejected" as const}]};
 expect(admitsReviewedEdit(before,rejected,reject)).toBe(true);
 expect(admitsReviewedEdit(before,{...rejected,facts:after.facts},reject)).toBe(false);
 expect(admitsReviewedEdit(before,{...rejected,category:"tailoring"},reject)).toBe(false);
 const meta={expected_revision:1,expected_snapshot_id:"snap1",expected_as_of:day,clear_dated_cash:false,locale:"en" as const,withdraw_chosen_plan:false,confirm_business_category:"retail_vending"};
 expect(admitsReviewedEdit(before,{...before,ref:after.ref,turn:after.turn,category:"retail_vending"},meta)).toBe(true);
 expect(admitsReviewedEdit(before,{...before,ref:after.ref,turn:after.turn,category:"retail_vending",facts:after.facts},meta)).toBe(false);
 expect(admitsReviewedEdit(before,after,{...body,updates:[{field:"skills",action:"set",value:"unstated"}]})).toBe(false);
});

it("direct checked text edit must preserve unrelated facts, proposal/context and saved identity",()=>{
 const before=admitPlannerCase(detail,"en",day,s=>s)!;
 const ref={...before.ref,revision:2,snapshot_id:"snap2"},turn={...before.turn,case_ref:ref,turn_id:"edit2",interaction:{kind:"task" as const,task:{id:"recheck-2",title:"Review",reason:"Updated",status:"blocked" as const,unknowns:["Verify"],evidence_refs:[]}}};
 const after={...before,ref,turn,facts:[{...before.facts[0],id:"new",value:"Check permission"}]};
 const body={expected_revision:1,expected_snapshot_id:"snap1",expected_as_of:day,clear_dated_cash:false,locale:"en" as const,withdraw_chosen_plan:false,updates:[{field:"premises" as const,action:"set" as const,value:"Check permission"}]};
 expect(admitsReviewedEdit(before,after,body)).toBe(true);
 expect(admitsReviewedEdit(before,{...after,facts:before.facts},body)).toBe(false);
 expect(admitsReviewedEdit(before,{...after,entryMode:"existing_operator"},body)).toBe(false);
 expect(admitsReviewedEdit(before,{...after,savedVentureId:A},body)).toBe(false);
 const unknown={...body,updates:[{field:"premises" as const,action:"mark_unknown" as const,value:null}]};
 expect(admitsReviewedEdit(before,{...after,facts:[{...after.facts[0],unknown:true,value:"Unknown"}]},unknown)).toBe(true);
});

it("read-only dated cash preview pins exact current case and owner before and after; never edits planner",async()=>{
 const currentDay="2026-12-28";vi.useFakeTimers();vi.setSystemTime(new Date(currentDay+"T12:00:00Z"));
 try{
 const ref={case_id:"case1",snapshot_id:"snap1",revision:1,as_of:currentDay};
 const payload={dated_cash:{opening_cash_paise:10000,events:[{day_index:2,label:"Payment 1",kind:"outflow" as const,amount_paise:12000,sequence:0}],outflows_before_inflows:true as const}};
 let caseReads=0;const calls:string[]=[];
 const f=vi.fn(async(url:string,init:RequestInit)=>{calls.push(url);if(url.endsWith("/me"))return response({id:A,practice_mode_enabled:false});if(url.endsWith("/status"))return response(status);if(url.includes("/cases/")){caseReads++;return response({status:"active",case_ref:ref})}expect(url).toBe("/v1/finance/scenario-estimate");expect(init.headers).toMatchObject({"X-CSRF-Token":csrf,"X-Sahayak-Audience":"adult"});expect(JSON.parse(init.body as string)).toEqual(payload);return response({saved:false,dated_cash:{}})});
 vi.stubGlobal("fetch",f);await expect(port().previewCash!(ref,payload,signal())).resolves.toMatchObject({saved:false});expect(caseReads).toBe(2);expect(calls.filter(x=>x.endsWith("/scenario-estimate"))).toHaveLength(1);expect(calls.some(x=>x.endsWith("/edit")||x.endsWith("/review-save"))).toBe(false);
 let n=0;const stale=vi.fn(async(url:string)=>url.endsWith("/me")?response({id:A,practice_mode_enabled:false}):url.endsWith("/status")?response(status):url.includes("/cases/")?response({status:"active",case_ref:{...ref,revision:++n===1?1:2}}):response({saved:false}));
 vi.stubGlobal("fetch",stale);await expect(port().previewCash!(ref,payload,signal())).rejects.toMatchObject({kind:"stale"});expect(stale.mock.calls.filter(([u])=>u.endsWith("/scenario-estimate"))).toHaveLength(1);
 const denied=vi.fn();vi.stubGlobal("fetch",denied);await expect(port().previewCash!(ref,{...payload,dated_cash:{...payload.dated_cash,events:[{...payload.dated_cash.events[0],label:"Personal note"}]}},signal())).rejects.toMatchObject({kind:"authority"});expect(denied).not.toHaveBeenCalled();
 }finally{vi.useRealTimers()}
});
it("attachment edit accepts only exact one-use current schedule and preserves all unrelated facts and owner record identity",()=>{
 const before=admitPlannerCase(detail,"en",day,s=>s)!;
 const ref={...before.ref,revision:2,snapshot_id:"snap2"},turn={...before.turn,case_ref:ref,turn_id:"edit2",interaction:{kind:"task" as const,task:{id:"recheck-2",title:"Review",reason:"Updated",status:"blocked" as const,unknowns:["Verify"],evidence_refs:[]}}};
 const body={expected_revision:1,expected_snapshot_id:"snap1",expected_as_of:day,clear_dated_cash:false,locale:"en" as const,withdraw_chosen_plan:false,expected_dated_cash_schedule_revision:0,dated_cash_schedule:{start_date:day,opening_cash_paise:10000,outflows_before_inflows:true as const,events:[{event_date:day,label:"Payment 1",kind:"outflow" as const,amount_paise:12000,sequence:0,inflow_authority:null}]}};
 const projection={ending_balance_paise:-2000,lowest_balance_paise:-2000,lowest_balance_day:0,lowest_balance_date:day,has_cash_shortfall:true,first_shortfall_day:0,first_shortfall_date:day,first_shortfall_event_label:"Payment 1",first_shortfall_paise:2000,peak_shortfall_paise:2000,minimum_extra_cash_needed_paise:2000,daily_steps:[{day_index:0,event_date:day,label:"Payment 1",kind:"outflow" as const,delta_paise:-12000,balance_after_paise:-2000,is_shortfall:true,inflow_authority:null,counted_in_confirmed_balance:true}]};
 const attachedCash={schedule:{...body.dated_cash_schedule,schedule_revision:1,confirmed_at_case_revision:2,confirmed_as_of:day},authoritative:projection,expectedCount:0,expectedPaise:0,memo:null};
 const after={...before,ref,turn,attachedCash};
 expect(admitsReviewedEdit(before,after,body)).toBe(true);
 expect(admitsReviewedEdit(before,after,{...body,expected_dated_cash_schedule_revision:1})).toBe(false);
 expect(admitsReviewedEdit(before,after,{...body,expected_as_of:"2026-01-01"})).toBe(false);
 expect(admitsReviewedEdit(before,{...after,attachedCash:{...attachedCash,schedule:{...attachedCash.schedule,opening_cash_paise:9999}}},body)).toBe(false);
 expect(admitsReviewedEdit(before,{...after,category:"tailoring"},body)).toBe(false);
 expect(admitsReviewedEdit(before,{...after,facts:[]},body)).toBe(false);
 expect(admitsReviewedEdit(before,{...after,savedVentureId:A},body)).toBe(false);
 expect(admitsReviewedEdit(before,{...after,attachedCash:null},body)).toBe(false);
});
it.each(["withdraw","mark_unknown"] as const)("only explicitly confirmed current capital %s removes the checked attachment",action=>{
 const ref={case_id:"case1",snapshot_id:"snap3",revision:3,as_of:day};
 const latest={...turn,turn_id:"turn3",stage:"establish",case_ref:ref,interaction:{kind:"task",task:{id:"task-cash",title:"Review cash",reason:"Check your plan",status:"ready_to_review",unknowns:["Verify commitments"],evidence_refs:[]}}};
 const proposal={draft_id:"d-cap",field:"available_capital",action,value:action==="withdraw"?"Capital no longer available":"Unknown",is_unknown:action==="mark_unknown",paise_value:null,dated_cash_opening_paise:null,dated_cash_events:[],status:"unconfirmed_model_suggestion",proposed_at_revision:3,source_turn_id:"turn3"};
 const oldCapital={...detail.founder_statements[0],fact_id:"f-cap",field:"available_capital",value:"Rs 600",paise_value:60000};
 const schedule={start_date:day,opening_cash_paise:60000,outflows_before_inflows:true,events:[{event_date:day,label:"Payment 1",kind:"outflow",amount_paise:90000,sequence:0,inflow_authority:null}],schedule_revision:1,confirmed_at_case_revision:2,confirmed_as_of:day};
 const projection={ending_balance_paise:-30000,lowest_balance_paise:-30000,lowest_balance_day:0,lowest_balance_date:day,has_cash_shortfall:true,first_shortfall_day:0,first_shortfall_date:day,first_shortfall_event_label:"Payment 1",first_shortfall_paise:30000,peak_shortfall_paise:30000,minimum_extra_cash_needed_paise:30000,daily_steps:[{day_index:0,event_date:day,label:"Payment 1",kind:"outflow",delta_paise:-90000,balance_after_paise:-30000,is_shortfall:true,inflow_authority:null,counted_in_confirmed_balance:true}]};
 const summary={...projection,engine_source:"dated_cash",schedule_revision:1,confirmed_at_case_revision:2,inflow_authority_policy:"confirmed_only_authoritative",start_date:day,opening_cash_paise:60000,available_business_cash_paise:0,zero_capital_mode:false,expected_inflows_excluded_count:0,expected_inflows_excluded_paise:0,projected_with_expected_inflows:null,missing_facts:[],notes:[]};
 const roadmap={chosen_hypothesis_id:"opt-1",chosen_model_title:"Shop",generated_at_revision:3,stale:false,phases:roadmapPhaseKeys.map((phase_key,i)=>({phase_key,title:"Phase "+(i+1),guidance:"Check before spending.",status:"pending",unknowns:["Demand unknown"]}))};
 const beforeRaw={...detail,case_ref:ref,latest_turn:latest,stage:"establish",telemetry:[...detail.telemetry,{...detail.telemetry[0],turn_id:"turn3"}],founder_statements:[...detail.founder_statements,oldCapital],model_hypotheses:[{id:"opt-1",title:"Shop",status:"selected"}],establishment_roadmap:roadmap,proposed_fact_extractions:[proposal],confirmed_dated_cash_schedule:schedule,checked_calculations:[summary]};
 const before=admitPlannerCase(beforeRaw,"en",day,s=>s)!;
 expect(before.attachedCash?.authoritative.first_shortfall_paise).toBe(30000);
 expect(proposalConfirmable(before.proposals[0])).toBe(true);
 const nextRef={...ref,snapshot_id:"snap4",revision:4},nextTurn={...latest,turn_id:"recheck4",case_ref:nextRef,interaction:{kind:"task",task:{id:"recheck-4",title:"Review updated details",reason:"Check before spending",status:"blocked",unknowns:["Verify"],evidence_refs:[]}}};
 const afterRaw={...beforeRaw,case_ref:nextRef,latest_turn:nextTurn,establishment_roadmap:{...roadmap,stale:true},founder_statements:[...detail.founder_statements,{...oldCapital,status:action==="withdraw"?"withdrawn":"superseded"},{...oldCapital,fact_id:"f-revoke",status:action==="withdraw"?"withdrawn":"current",value:proposal.value,is_unknown:true,paise_value:null,reported_at_revision:4}],proposed_fact_extractions:[{...proposal,status:"confirmed"}],confirmed_dated_cash_schedule:null,checked_calculations:[]};
 const after=admitPlannerCase(afterRaw,"en",day,s=>s)!;
 const body={expected_revision:3,expected_snapshot_id:"snap3",expected_as_of:day,locale:"en" as const,withdraw_chosen_plan:false,clear_dated_cash:false,confirm_draft_ids:["d-cap"]};
 expect(after.attachedCash).toBeNull();
 expect(admitsReviewedEdit(before,after,body)).toBe(true);
 expect(admitsReviewedEdit(before,{...after,attachedCash:before.attachedCash},body)).toBe(false);
 expect(admitsReviewedEdit(before,{...after,facts:[]},body)).toBe(false);
 expect(admitsReviewedEdit(before,{...after,roadmap:before.roadmap},body)).toBe(false);
 expect(admitsReviewedEdit(before,after,{...body,confirm_draft_ids:["wrong"]})).toBe(false);
 expect(admitsReviewedEdit(before,after,{...body,expected_revision:2})).toBe(false);
 const reject={...body,confirm_draft_ids:[],reject_draft_ids:["d-cap"]};
 const rejected={...before,ref:after.ref,turn:after.turn,proposals:[{...before.proposals[0],status:"rejected" as const}]};
 expect(admitsReviewedEdit(before,rejected,reject)).toBe(true);
 expect(admitsReviewedEdit(before,{...rejected,attachedCash:null},reject)).toBe(false);
 const meta={...body,confirm_draft_ids:[],confirm_business_category:"retail_vending"};
 expect(admitsReviewedEdit(before,{...after,category:"retail_vending",facts:before.facts,proposals:before.proposals},meta)).toBe(false);
 expect(admitsReviewedEdit(before,{...after,attachedCash:null},{...body,confirm_draft_ids:[],updates:[{field:"premises",action:"mark_unknown",value:null}]})).toBe(false);
});
it("admits only the exact new closed C1 diagnostic hold envelope without exposing diagnostic data",async()=>{
 const pin="gemini-3.5-flash-lite",notEvaluated={candidate_completeness:"not_evaluated",finish_reason_status:"not_evaluated",thought_or_tool_content:"not_evaluated",final_text_thought_signature:"not_evaluated",token_accounting:"not_evaluated"};
 const complete={candidate_completeness:"single_complete",finish_reason_status:"stop",thought_or_tool_content:"none",final_text_thought_signature:"valid_final_text",token_accounting:"verified_with_thoughts"};
 const unavailable={error_code:"PLANNER_PROVIDER_UNAVAILABLE",status:"hold",message:"Do not display raw diagnostics",retryable:true,requested_model:pin,observed_model:null,finish_reason:null,attempts:1,budget_remaining:null,provider_status:503,state_mutated:false,rejection_reason:"provider_unavailable",diagnostics:notEvaluated};
 const timeout={...unavailable,error_code:"PLANNER_PROVIDER_TIMEOUT",provider_status:504,rejection_reason:"provider_timeout"};
 const malformed={...unavailable,error_code:"PLANNER_OUTPUT_MALFORMED",provider_status:200,rejection_reason:"response_not_json"};
 const candidate={...malformed,observed_model:pin,finish_reason:"STOP",rejection_reason:"candidate_json_malformed",diagnostics:complete};
 const rejected={...candidate,error_code:"PLANNER_OUTPUT_REJECTED",observed_model:"mock-injected-planner",provider_status:null,budget_remaining:2,rejection_reason:"planner_output_validation_failed",diagnostics:null};
 const budget={...unavailable,error_code:"PLANNER_ATTEMPT_BUDGET_EXHAUSTED",retryable:false,attempts:0,budget_remaining:0,provider_status:null,rejection_reason:"attempt_budget_exhausted",diagnostics:null};
 const incomplete={...candidate,error_code:"PLANNER_PROVIDER_INCOMPLETE",retryable:false,rejection_reason:"thought_content_part_disallowed",diagnostics:{...complete,thought_or_tool_content:"thought_part_present"}};
 const missingUsage={...candidate,error_code:"PLANNER_USAGE_UNVERIFIED",retryable:false,rejection_reason:"usage_metadata_missing",diagnostics:{...complete,token_accounting:"missing_metadata"}};
 const check=async(raw:unknown,http:number,kind:string,noStore=true)=>{
  const f=vi.fn(async(url:string)=>url.endsWith("/me")?response({id:A,practice_mode_enabled:false}):url.endsWith("/status")?response(status):response(raw,http,noStore));vi.stubGlobal("fetch",f);
  const caught=await port().request(body,signal()).catch(e=>e);
  expect(caught).toBeInstanceOf(PlannerApiHold);expect(caught).toMatchObject({kind,message:"Planner request held"});
  expect(caught).not.toHaveProperty("diagnostics");expect(caught).not.toHaveProperty("rejection_reason");expect(JSON.stringify(caught)).not.toContain("raw diagnostics");
  expect(f.mock.calls.filter(([url])=>url.endsWith("/turn"))).toHaveLength(1);
 };
 for(const row of [unavailable,{...unavailable,provider_status:429},{...unavailable,provider_status:null}])await check(row,503,"retryable");
 for(const row of [timeout,{...timeout,provider_status:null}])await check(row,504,"retryable");
 await check(malformed,502,"retryable");await check({...malformed,rejection_reason:"response_not_object"},502,"retryable");
 await check(candidate,502,"retryable");await check({...candidate,diagnostics:{...complete,final_text_thought_signature:"absent",token_accounting:"verified"}},502,"retryable");await check(rejected,502,"retryable");
 // Validation diagnostics are a distinct exact shape, not a sixth generic gateway axis.
 const categories=["payload_malformed","stage_invalid","locale_script_mismatch","unrequested_loan_push","unsupported_claim_or_guarantee","disallowed_url_or_contact","fabricated_evidence_ref","missing_evidence_or_unknowns","option_duplicate_or_reused","question_repeated_or_multi","task_invalid_or_repeated","roadmap_missing_or_incomplete","roadmap_phase_invalid","contract_parity_failed","other_validation_error"];
 const validated={...complete,validation_category:"roadmap_missing_or_incomplete"};
 for(const validation_category of categories)await check({...rejected,diagnostics:{...validated,validation_category}},502,"retryable");
 await check({...rejected,diagnostics:{...validated,final_text_thought_signature:"absent",token_accounting:"verified"}},502,"retryable");
 for(const diagnostics of [
  {...validated,validation_category:"RAW model detail"},{...validated,validation_category:null},{...validated,validation_category:["payload_malformed"]},
  {...validated,extra:"raw"},{...validated,candidate_completeness:"not_evaluated"},{...validated,finish_reason_status:"other_non_stop"},
  {...validated,thought_or_tool_content:"thought_part_present"},{...validated,final_text_thought_signature:"invalid_metadata"},{...validated,token_accounting:"total_mismatch"},
  {...notEvaluated,validation_category:"payload_malformed"},{validation_category:"payload_malformed"}
 ])await check({...rejected,diagnostics},502,"uncertain");
 const withValidation={...rejected,diagnostics:validated};
 for(const variant of [{...withValidation,rejection_reason:"candidate_json_malformed"},{...withValidation,observed_model:"invalid model"},{...withValidation,observed_model:null},{...withValidation,finish_reason:"MAX_TOKENS"},{...withValidation,provider_status:200},{...withValidation,attempts:0},{...withValidation,budget_remaining:0},{...withValidation,budget_remaining:null},{...withValidation,state_mutated:true},{...withValidation,retryable:false},{...withValidation,requested_model:"wrong"}])await check(variant,502,"uncertain");
 await check({...candidate,diagnostics:validated},502,"uncertain");
 await check({...unavailable,diagnostics:{...notEvaluated,validation_category:"payload_malformed"}},503,"uncertain");
 await check(withValidation,503,"uncertain");await check(withValidation,502,"uncertain",false);
 await check(budget,429,"budget");await check(incomplete,502,"uncertain");await check({...incomplete,retryable:true},502,"uncertain");await check(missingUsage,502,"uncertain");
 const {rejection_reason:_omittedReason,...partial}=unavailable;const {diagnostics:_omittedDiag,...otherPartial}=unavailable;
 for(const row of [
  partial,otherPartial,{...unavailable,extra:null},{...unavailable,rejection_reason:null},
  {...unavailable,rejection_reason:"invented"},{...unavailable,rejection_reason:"thought_content_part_disallowed"},
  {...unavailable,diagnostics:null},{...unavailable,diagnostics:{...notEvaluated,raw:"private"}},
  {...unavailable,diagnostics:{...notEvaluated,token_accounting:"invented"}},
  {...unavailable,diagnostics:{candidate_completeness:"not_evaluated"}},{...unavailable,diagnostics:[]},
  {...unavailable,diagnostics:{...notEvaluated,thought_or_tool_content:"tool_part_present"}},
  {...unavailable,observed_model:"wrong"},{...unavailable,finish_reason:"OTHER_UNKNOWN"},{...unavailable,provider_status:200},
  {...unavailable,budget_remaining:0},{...unavailable,state_mutated:true},{...unavailable,attempts:2}
 ])await check(row,503,"uncertain");
 await check({...candidate,diagnostics:{...complete,thought_or_tool_content:"thought_part_present"}},502,"uncertain");
 await check({...candidate,diagnostics:{...complete,final_text_thought_signature:"invalid_metadata"}},502,"uncertain");
 await check({...candidate,diagnostics:{...complete,token_accounting:"total_mismatch"}},502,"uncertain");
 await check({...candidate,observed_model:"wrong"},502,"uncertain");await check({...rejected,diagnostics:complete},502,"uncertain");
 await check({...malformed,provider_status:201},502,"uncertain");await check({...malformed,provider_status:302},502,"uncertain");await check({...candidate,provider_status:302},502,"uncertain");await check({...rejected,budget_remaining:null},502,"uncertain");await check({...rejected,budget_remaining:0},502,"uncertain");await check({...budget,budget_remaining:1},429,"uncertain");await check({...budget,diagnostics:notEvaluated},429,"uncertain");
 const {rejection_reason:_bReason,diagnostics:_bDiag,...legacyBudget}=budget;await check(legacyBudget,429,"budget");await check({...legacyBudget,budget_remaining:null},429,"uncertain");await check({...legacyBudget,observed_model:pin},429,"uncertain");await check({...legacyBudget,provider_status:429},429,"uncertain");await check(unavailable,503,"uncertain",false);await check(timeout,503,"uncertain");
});


it("review-save requires a matching actual owned venture read, and never retries a stale or mismatched receipt",async()=>{
 const id="a1000000-0000-4000-8000-000000000003",ref=turn.case_ref;
 const save={expected_revision:ref.revision,expected_snapshot_id:ref.snapshot_id,expected_as_of:ref.as_of,founder_confirmed:true as const,plan_label:"Test Kirana draft",operation_id:"op-save-1"};
 const proof={saved:true,already_saved:false,venture_id:id,venture_case_revision:1,case_ref:ref,downstream_handoff:{venture_id:id,venture_case_revision:1,committed_money_or_order:false,requires_separate_approval:true}};
 for(const wrong of [false,true]){
  const urls:string[]=[];
  const f=vi.fn(async(url:string,init:RequestInit)=>{urls.push(url);if(url.endsWith("/me"))return response({id:A,practice_mode_enabled:false});if(url.endsWith("/status"))return response(status);if(url.endsWith("/review-save")){expect(init.method).toBe("POST");return response(proof)}expect(init.method).toBe("GET");return response({venture_id:wrong?B:id,case_revision:1,status:"active",label:save.plan_label})});
  vi.stubGlobal("fetch",f);const p=port();
  if(wrong)await expect(p.saveCase(ref.case_id,save,signal())).rejects.toMatchObject({kind:"uncertain"});else await expect(p.saveCase(ref.case_id,save,signal())).resolves.toEqual(proof);
  expect(urls.filter(u=>u.endsWith("/review-save"))).toHaveLength(1);expect(urls.filter(u=>u.includes("/v1/venture-cases/"))).toEqual(["/v1/venture-cases/"+id]);
 }
});
