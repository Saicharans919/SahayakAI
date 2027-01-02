// @vitest-environment-options {"url":"http://127.0.0.1:42421/"}
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
vi.hoisted(()=>{vi.stubEnv("VITE_API_BASE_URL","")});
import {COOKIE_SESSION_SENTINEL,setActiveCsrfToken,setClientAudienceMode,setCookieSessionModeForTest} from "../../api/client";
import {cashReviewDay} from "./cash-review-day";
import {admitOwnerLivePlannerCase,admitPlannerCase} from "./planner-local-api";
import {createOwnerLivePlannerAdapter,type OwnerLiveScope,type OwnerLiveTransport} from "./planner-owner-live-adapter";
import {roadmapPhaseKeys} from "./planner-roadmap";
import type {PlannerLocale,PlannerTurn} from "./planner-ui-contract";

const A="a1000000-0000-4000-8000-000000000001",B="b1000000-0000-4000-8000-000000000002",
 V="a1000000-0000-4000-8000-000000000003",model="gemini-3.5-flash-lite",today=cashReviewDay();
const adjacent=(n:number)=>{const d=new Date(today+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const authority={owner_id:A,permission_epoch:1,auth_mode:"cookie",audience:"adult",planner_enabled:true,
 live_model_enabled:true,real_founder_data_allowed:true,egress_consent_granted:true,emergency_stop_egress:false,
 writes_allowed:true,pinned_model:model};
const scope=(locale:PlannerLocale="en",current=()=>true):OwnerLiveScope=>({ownerId:A,sessionGeneration:1,
 permissionEpoch:1,authToken:COOKIE_SESSION_SENTINEL,locale,trustedDay:today,approvedPlannerModel:model,
 isCurrent:current,sanitize:s=>s.includes("SECRET")?"":s});
const sig=()=>new AbortController().signal;
const turn=(locale:PlannerLocale="en",revision=1,asOf=today):PlannerTurn=>({version:"founder-planner-ui-v1",locale,
 turn_id:"turn"+revision,case_ref:{case_id:"case-1",snapshot_id:"snap-"+revision,revision,as_of:asOf},stage:"discover",
 reply:locale==="hi"?"पहले आपके समय के बारे में समझते हैं।":locale==="te"?"ముందు మీకు ఎంత సమయం ఉందో తెలుసుకుందాం.":"Let's check the time you have.",
 evidence:[],unknowns:["Time not confirmed"],interaction:{kind:"question",id:"q"+revision,text:
 locale==="hi"?"आपके पास रोज़ कितना समय है?":locale==="te"?"రోజుకు ఎంత సమయం ఉంది?":"How much time do you have each day?"}});
const telemetry=(t:PlannerTurn)=>({turn_id:t.turn_id,actual_model_id:model,requested_model_id:model,execution_mode:"live_gemini",
 finish_reason:"STOP",attempts:1,input_tokens:30,output_tokens:8,latency_ms:130,validation_passed:true,repair_attempted:false});
// Contract fixtures ONLY. No external network, model or server attestation is
// claimed in these tests. C1's exact real HTTP mapping requires separate proof.
const detail=(t:PlannerTurn,more:Record<string,unknown>={})=>({case_ref:t.case_ref,entry_mode:"discover_skill",business_category:"custom",
 suggested_entry_mode:null,suggested_category:null,locale:t.locale,stage:t.stage,status:"active",persisted_venture_id:null,
 founder_statements:[],proposed_fact_extractions:[],model_hypotheses:[],verified_evidence:[],confirmed_dated_cash_schedule:null,
 checked_calculations:[],establishment_roadmap:null,decision_receipt:null,latest_turn:t,telemetry:[telemetry(t)],...more});
function fixture(locale:PlannerLocale="en",options:{current?:()=>boolean;auth?:unknown}={}){
 const t=turn(locale),wire={inspect:vi.fn(async()=>options.auth??authority),advance:vi.fn<OwnerLiveTransport["advance"]>(async()=>t),
  readCase:vi.fn<OwnerLiveTransport["readCase"]>(async()=>detail(t)),reviewSave:vi.fn(async()=>({}))};
 return {t,wire,create:()=>createOwnerLivePlannerAdapter(scope(locale,options.current),wire)!};
}
function enable(){
 vi.stubEnv("MODE","authenticated-owner-planner");vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_AUTHENTICATED_LIVE","true");
 for(const k of ["VITE_RENDER_AUTH_TEST","VITE_RENDER_READ_ONLY_STAGING","VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION",
  "VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE","VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API","VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE",
  "VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE"])vi.stubEnv(k,"false");
}
beforeEach(()=>{enable();setCookieSessionModeForTest(true);setActiveCsrfToken("owner-csrf-A");setClientAudienceMode("adult")});
afterEach(()=>{setCookieSessionModeForTest(null);setActiveCsrfToken(null);setClientAudienceMode(null);vi.unstubAllEnvs()});
describe("authenticated owner-live normalized contract",()=>{
 it("default off and mutually exclusive profiles, no compiled/runtime action from the old g2/private app",()=>{
  const f=fixture();vi.stubEnv("MODE","production");expect(f.create()).toBeNull();
  enable();vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_AUTHENTICATED_LIVE","false");expect(f.create()).toBeNull();
  for(const k of ["VITE_RENDER_AUTH_TEST","VITE_RENDER_READ_ONLY_STAGING","VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION",
   "VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE","VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API","VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE",
   "VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE"]){enable();vi.stubEnv(k,"true");expect(f.create()).toBeNull()}
  enable();expect(createOwnerLivePlannerAdapter({...scope(),authToken:"bearer-token"},f.wire)).toBeNull();
  expect(f.wire.inspect).not.toHaveBeenCalled();
 });
 it.each([{owner_id:B},{permission_epoch:2},{auth_mode:"bearer"},{audience:"child"},{planner_enabled:false},
  {live_model_enabled:false},{real_founder_data_allowed:false},{egress_consent_granted:false},{emergency_stop_egress:true},
  {pinned_model:"other"},{extra:true}])("holds before dispatch for invalid server authority %j",async bad=>{
  const f=fixture("en",{auth:{...authority,...bad}}),p=f.create();
  expect(await p.submit({kind:"start",text:"I can sew"},sig())).toBe(false);
  expect(p.getSnapshot()).toEqual({phase:"held",case:null,saved:null});
  expect(f.wire.advance).not.toHaveBeenCalled();
 });
 it.each([["en","I can repair bicycles"],["hi","मैं सिलाई कर सकती हूँ।"],["te","Naaku battalu kuttadam vacchu"]] as const)(
  "accepts the submitted free text verbatim and one locale-specific validated question in %s",async(locale,text)=>{
   const f=fixture(locale),p=f.create();expect(await p.submit({kind:"start",text},sig())).toBe(true);
   expect(f.wire.advance).toHaveBeenCalledTimes(1);expect(f.wire.advance).toHaveBeenCalledWith({version:"founder-planner-ui-v1",locale,case_ref:null,action:{kind:"start",text}},expect.any(AbortSignal));
   expect(f.wire.readCase).toHaveBeenCalledTimes(1);expect(f.wire.readCase).toHaveBeenCalledWith("case-1",expect.any(AbortSignal));
   expect(f.wire.inspect).toHaveBeenCalledTimes(2);
   expect(p.getSnapshot().case?.view.turn.interaction.kind).toBe("question");
   expect(p.getSnapshot().case?.latestModelId).toBe(model);
 });
 it("blocks hidden identifiers, mixed numeral script and oversized text before any request without coercing Roman/native text",async()=>{
  const f=fixture(),p=f.create();
  for(const text of ["SECRET","budget ३0౦0","No loan, ౧20", "a".repeat(601)]){
   expect(await p.submit({kind:"start",text},sig())).toBe(false);
  }
  expect(f.wire.inspect).not.toHaveBeenCalled();
  expect(await p.submit({kind:"start",text:"₹2,000 and no loan"},sig())).toBe(true);
 });
 it("only current question, exact ref and one new revision; no arbitrary or duplicated sends",async()=>{
  const f=fixture(),p=f.create();expect(await p.submit({kind:"start",text:"I can make snacks"},sig())).toBe(true);
  expect(await p.submit({kind:"answer",question_id:"wrong",text:"After work"},sig())).toBe(false);
  const next=turn("en",2);
  f.wire.advance.mockResolvedValueOnce(next);f.wire.readCase.mockResolvedValueOnce(detail(next,{telemetry:[telemetry(f.t),telemetry(next)]}));
  expect(await p.submit({kind:"answer",question_id:"q1",text:"After work"},sig())).toBe(true);
  expect(f.wire.advance.mock.calls[1]![0]).toMatchObject({case_ref:f.t.case_ref,action:{kind:"answer",question_id:"q1",text:"After work"}});
  expect(await p.submit({kind:"answer",question_id:"q1",text:"Wrong past question"},sig())).toBe(false);
  f.wire.advance.mockResolvedValueOnce(turn("en",4));
  expect(await p.submit({kind:"answer",question_id:"q2",text:"One hour"},sig())).toBe(false);
  expect(p.getSnapshot().phase).toBe("held");expect(p.getSnapshot().case).toBeNull();
  expect(await p.submit({kind:"answer",question_id:"q2",text:"One hour"},sig())).toBe(false);
  expect(f.wire.advance).toHaveBeenCalledTimes(3);
 });
 it.each([{execution_mode:"mock_injected"},{actual_model_id:"wrong"},{requested_model_id:"wrong"},{finish_reason:"MAX_TOKENS"},{attempts:2},
  {repair_attempted:true},{input_tokens:0},{validation_passed:false}])("doesn't display fabricated or invalid model status %j",async bad=>{
   const f=fixture(),p=f.create();f.wire.readCase.mockResolvedValueOnce(detail(f.t,{telemetry:[{...telemetry(f.t),...bad}]}));
   expect(await p.submit({kind:"start",text:"A shop"},sig())).toBe(false);
   expect(p.getSnapshot().case).toBeNull();expect(f.wire.advance).toHaveBeenCalledTimes(1);
 });
 it("old mock decoder still rejects live attribution",()=>{
  const t=turn();
  expect(admitPlannerCase(detail(t),"en",today,s=>s)).toBeNull();
  expect(admitOwnerLivePlannerCase(detail(t),"en",today,s=>s,model)?.latestModelId).toBe(model);
 });
 it("model turn cannot promote a suggested amount or change saved-case identity",async()=>{
  for(const mutation of [
   {persisted_venture_id:V},
   {founder_statements:[{fact_id:"f1",field:"available_capital",value:"2500",provenance:"founder_confirmed_edit",status:"current",reported_at_revision:1,is_unknown:false,paise_value:250000}]}
  ]){
   const f=fixture(),p=f.create();f.wire.readCase.mockResolvedValueOnce(detail(f.t,mutation));
   expect(await p.submit({kind:"start",text:"I have an idea"},sig())).toBe(false);expect(p.getSnapshot().case).toBeNull();
  }
 });
 it.each(["confirmed","rejected"])("model turn cannot mark its own proposal %s without reviewed action",async status=>{
  const f=fixture(),p=f.create();
  f.wire.readCase.mockResolvedValueOnce(detail(f.t,{proposed_fact_extractions:[{draft_id:"d1",field:"skills",action:"set",value:"Sewing",
   is_unknown:false,paise_value:null,dated_cash_opening_paise:null,dated_cash_events:[],status,proposed_at_revision:1,source_turn_id:f.t.turn_id}]}));
  expect(await p.submit({kind:"start",text:"I have an idea"},sig())).toBe(false);expect(p.getSnapshot().case).toBeNull();
 });
 it("retired owner cannot observe an in-flight reply and concurrent click never dispatches twice",async()=>{
  let live=true,resolve!:(t:PlannerTurn)=>void;
  const f=fixture("en",{current:()=>live}),p=f.create();
  f.wire.advance.mockImplementationOnce(()=>new Promise(r=>{resolve=r}));
  const pending=p.submit({kind:"start",text:"I can sew"},sig());
  await vi.waitFor(()=>expect(f.wire.advance).toHaveBeenCalledTimes(1));
  expect(await p.submit({kind:"start",text:"Second click"},sig())).toBe(false);
  live=false;resolve(f.t);expect(await pending).toBe(false);expect(p.getSnapshot()).toMatchObject({phase:"retired",case:null});
  expect(f.wire.readCase).not.toHaveBeenCalled();
 });
 it("client CSRF rotation retires the old owner view before any further dispatch",async()=>{
  const f=fixture(),p=f.create();expect(await p.submit({kind:"start",text:"My idea"},sig())).toBe(true);
  setActiveCsrfToken("owner-csrf-B");expect(p.getSnapshot()).toMatchObject({phase:"retired",case:null});
  expect(await p.submit({kind:"answer",question_id:"q1",text:"Two hours"},sig())).toBe(false);
  expect(f.wire.advance).toHaveBeenCalledTimes(1);
 });
 it("server authority revoked after admitted turn clears rather than displaying it",async()=>{
  const f=fixture(),p=f.create();f.wire.inspect.mockResolvedValueOnce(authority).mockResolvedValueOnce({...authority,egress_consent_granted:false});
  expect(await p.submit({kind:"start",text:"My idea"},sig())).toBe(false);expect(p.getSnapshot().case).toBeNull();
 });
 it("resume accepts only selected linked owner case and historic date; no model call on read",async()=>{
  const f=fixture(),p=f.create();const old=turn("en",2,adjacent(-1));
  f.wire.readCase.mockResolvedValueOnce(detail(old,{persisted_venture_id:V}));
  expect(await p.resume({plannerCaseId:"case-1",ventureId:V},sig())).toBe(true);
  expect(p.getSnapshot().case?.view.ref.as_of).toBe(adjacent(-1));
  expect(p.getSnapshot().case?.view.savedVentureId).toBe(V);expect(f.wire.advance).not.toHaveBeenCalled();
  const next=turn("en",3);f.wire.advance.mockResolvedValueOnce(next);f.wire.readCase.mockResolvedValueOnce(detail(next,{persisted_venture_id:V,telemetry:[telemetry(old),telemetry(next)]}));
  expect(await p.submit({kind:"answer",question_id:"q2",text:"Two hours"},sig())).toBe(true);
  expect(p.getSnapshot().case?.view.ref.as_of).toBe(today);expect(p.getSnapshot().case?.view.savedVentureId).toBe(V);
 });
 it("resume refuses cross-case, unlinked and future readback",async()=>{
  for(const [t,id] of [[turn("en",1,adjacent(1)),V],[turn(),null],[turn(),"b1000000-0000-4000-8000-000000000003"]] as const){
   const f=fixture(),p=f.create();f.wire.readCase.mockResolvedValueOnce(detail(t,{persisted_venture_id:id}));
   expect(await p.resume({plannerCaseId:"case-1",ventureId:V},sig())).toBe(false);expect(p.getSnapshot().case).toBeNull();
   expect(f.wire.advance).not.toHaveBeenCalled();
  }
 });
 function reviewed(){
  const t:PlannerTurn={...turn(),stage:"establish",interaction:{kind:"task",task:{id:"t1",title:"Ask buyers",reason:"Check demand",
    status:"ready_to_review",evidence_refs:[],unknowns:["Demand unknown"]}}};
  const roadmap={chosen_hypothesis_id:"h1",chosen_model_title:"Home trial",generated_at_revision:1,stale:false,
   phases:roadmapPhaseKeys.map(phase_key=>({phase_key,title:"Check details",guidance:"Only after review",basis:"unknown",status:"pending",evidence_refs:[],unknowns:["Not yet checked"]}))};
  return {t,d:detail(t,{establishment_roadmap:roadmap,model_hypotheses:[{id:"h1",title:"Home trial",status:"selected"}]})};
 }
 it("reviewed save is separate explicit confirmation and exact owner readback, never money/order or auto-save",async()=>{
  const {t,d}=reviewed();const wire={inspect:vi.fn(async()=>authority),advance:vi.fn(async()=>t),readCase:vi.fn<OwnerLiveTransport["readCase"]>(async()=>d),
   reviewSave:vi.fn(async()=>({saved:true,already_saved:false,venture_id:V,venture_case_revision:1,case_ref:t.case_ref,
    downstream_handoff:{venture_id:V,venture_case_revision:1,committed_money_or_order:false,requires_separate_approval:true}}))};
  const p=createOwnerLivePlannerAdapter(scope(),wire)!;expect(await p.submit({kind:"start",text:"Home trial"},sig())).toBe(true);
  expect(wire.reviewSave).not.toHaveBeenCalled();
  expect(await p.saveReviewed({founderConfirmed:false,label:"Home trial",operationId:"op-1",caseRef:t.case_ref} as never,sig())).toBe(false);
  expect(await p.saveReviewed({founderConfirmed:true,label:"Home trial",operationId:"op-1",caseRef:{...t.case_ref,revision:2}},sig())).toBe(false);
  wire.readCase.mockResolvedValueOnce({...d,persisted_venture_id:V});
  expect(await p.saveReviewed({founderConfirmed:true,label:"Home trial",operationId:"op-1",caseRef:t.case_ref},sig())).toBe(true);
  expect(wire.reviewSave).toHaveBeenCalledTimes(1);expect(wire.reviewSave).toHaveBeenCalledWith("case-1",{expected_revision:1,expected_snapshot_id:"snap-1",
   expected_as_of:today,founder_confirmed:true,plan_label:"Home trial",operation_id:"op-1",link_existing_venture_id:null},expect.any(AbortSignal));
  expect(p.getSnapshot().saved).toMatchObject({ventureId:V,ventureRevision:1});
 });
 it("reviewed save cannot silently approve a roadmap phase in case readback",async()=>{
  const {t,d}=reviewed();const wire={inspect:vi.fn(async()=>authority),advance:vi.fn(async()=>t),
   readCase:vi.fn<OwnerLiveTransport["readCase"]>(async()=>d),
   reviewSave:vi.fn(async()=>({saved:true,already_saved:false,venture_id:V,venture_case_revision:1,case_ref:t.case_ref,
    downstream_handoff:{venture_id:V,venture_case_revision:1,committed_money_or_order:false,requires_separate_approval:true}}))};
  const p=createOwnerLivePlannerAdapter(scope(),wire)!;expect(await p.submit({kind:"start",text:"Home trial"},sig())).toBe(true);
  const changed=structuredClone(d) as unknown as {establishment_roadmap:{phases:{status:string}[]};persisted_venture_id:string};
  changed.establishment_roadmap.phases[0]!.status="reviewed";changed.persisted_venture_id=V;
  wire.readCase.mockResolvedValueOnce(changed);
  expect(await p.saveReviewed({founderConfirmed:true,label:"Home trial",operationId:"op-1",caseRef:t.case_ref},sig())).toBe(false);
  expect(p.getSnapshot().case).toBeNull();expect(p.getSnapshot().saved).toBeNull();
 });
 it("save requires writes authorization, and unverified saved receipt does not become a workspace ID",async()=>{
  const {t,d}=reviewed();const wire:OwnerLiveTransport={inspect:vi.fn(async()=>({...authority,writes_allowed:false})),
   advance:vi.fn(async()=>t),readCase:vi.fn<OwnerLiveTransport["readCase"]>(async()=>d),reviewSave:vi.fn(async()=>({}))};
  const p=createOwnerLivePlannerAdapter(scope(),wire)!;expect(await p.submit({kind:"start",text:"Home trial"},sig())).toBe(true);
  expect(await p.saveReviewed({founderConfirmed:true,label:"Home trial",operationId:"op-1",caseRef:t.case_ref},sig())).toBe(false);
  expect(wire.reviewSave).not.toHaveBeenCalled();expect(p.getSnapshot().saved).toBeNull();
 });
});
