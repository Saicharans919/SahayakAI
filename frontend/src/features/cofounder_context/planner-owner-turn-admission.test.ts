// @vitest-environment-options {"url":"http://127.0.0.1:42421/"}
import {afterEach,describe,expect,it,vi} from "vitest";
vi.hoisted(()=>{vi.stubEnv("VITE_API_BASE_URL","")});
import {COOKIE_SESSION_SENTINEL,setActiveCsrfToken,setClientAudienceMode,setCookieSessionModeForTest} from "../../api/client";
import {createOwnerPlannerLivePort,type OwnerPlannerPort} from "./planner-owner-live-api";
import {cashReviewDay} from "./cash-review-day";
import type {PlannerRequest} from "./planner-ui-contract";

const owner="a1000000-0000-4000-8000-000000000001",csrf="synthetic-owner-csrf";
const day=cashReviewDay(),casePath="/v1/cofounder/planner/cases/plan-case1";
const body:PlannerRequest={version:"founder-planner-ui-v1",locale:"en",case_ref:null,action:{kind:"start",text:"Invented kitchen"}};
const turn={version:"founder-planner-ui-v1",locale:"en",turn_id:"turn1",case_ref:{case_id:"plan-case1",snapshot_id:"snap1",revision:1,as_of:day},stage:"discover",reply:"Check your space first.",evidence:[],unknowns:["Demand unknown"],interaction:{kind:"question",id:"q1",text:"Where can you cook?"}};
const response=(value:unknown)=>new Response(JSON.stringify(value),{status:200,headers:{"Content-Type":"application/json","Cache-Control":"private, no-store"}});
const signal=()=>new AbortController().signal;

function setup(mock:boolean,failFinalOwner=false){
 vi.stubEnv("MODE",mock?"owner-planner-contract-test":"authenticated-owner-planner");
 for(const f of ["VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API","VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE","VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION","VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE","VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE","VITE_RENDER_AUTH_TEST","VITE_RENDER_READ_ONLY_STAGING"])vi.stubEnv(f,"false");
 vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_AUTHENTICATED_LIVE",mock?"false":"true");
 vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_OWNER_CONTRACT_TEST",mock?"true":"false");
 setCookieSessionModeForTest(true);setClientAudienceMode("adult");setActiveCsrfToken(csrf);
 const rawDetail={case_ref:turn.case_ref,entry_mode:"discover_skill",business_category:"custom",suggested_entry_mode:null,suggested_category:"food",locale:"en",stage:"discover",status:"active",persisted_venture_id:null,founder_statements:[],proposed_fact_extractions:[],model_hypotheses:[],verified_evidence:[],confirmed_dated_cash_schedule:null,checked_calculations:[],establishment_roadmap:null,decision_receipt:null,latest_turn:turn,
 telemetry:[{turn_id:turn.turn_id,requested_model_id:"gemini-3.5-flash-lite",actual_model_id:mock?"mock-injected-planner":"gemini-3.5-flash-lite",execution_mode:mock?"mock_injected":"live_gemini",finish_reason:"STOP",attempts:1,input_tokens:120,output_tokens:180,latency_ms:10,validation_passed:true,repair_attempted:false}]};
 const status={planner_enabled:true,live_model_enabled:!mock,real_founder_data_allowed:!mock,emergency_stop_egress:false,emergency_stop_writes:false,pinned_model:"gemini-3.5-flash-lite",real_calls_observed:0,mock_calls_observed:0,failed_calls_observed:0};
 const consent=(purpose:string)=>({purpose,status:"granted",policy_version:"2025-11-13",granted_at:"2026-12-31T00:00:00Z",withdrawn_at:null});
 let meReads=0,port:OwnerPlannerPort|null=null;const seenAtFinal:unknown[]=[];
 const fetcher=vi.fn(async(path:string)=>{
   if(path==="/v1/auth/session")return response({authenticated:true,auth_mode:"cookie",founder_id:owner,permission_epoch:1,csrf_token:csrf});
   if(path==="/v1/auth/me"){
     if(++meReads===3){
       seenAtFinal.push(port?.currentCase());
       if(failFinalOwner)throw Error("Final owner check unavailable");
     }
     return response({id:owner,practice_mode_enabled:false});
   }
   if(path==="/v1/cofounder/planner/status")return response(status);
   if(path==="/v1/consents")return response({consents:[consent("adult_audience_attested"),consent("founder_planner_egress")]});
   if(path==="/v1/cofounder/planner/turn")return response(turn);
   if(path===casePath)return response(rawDetail);
   throw Error("Unexpected fixture path");
 });
 vi.stubGlobal("fetch",fetcher);
 port=createOwnerPlannerLivePort({ownerId:owner,sessionGeneration:1,authToken:COOKIE_SESSION_SENTINEL,locale:()=>"en",isCurrent:()=>true,onOwnerMismatch:()=>{}});
 expect(port).not.toBeNull();
 return {port:port!,fetcher,seenAtFinal};
}
afterEach(()=>{setCookieSessionModeForTest(null);setClientAudienceMode(null);setActiveCsrfToken(null);vi.unstubAllEnvs();vi.unstubAllGlobals()});

describe.each([true,false])("ordinary owner turn exact readback (%s mock fixture mode)",mock=>{
 it("publishes one canonical readback only after final authority and supports explicit fresh reload",async()=>{
   const {port,fetcher,seenAtFinal}=setup(mock);
   expect(port.currentCase()).toBeNull();
   expect(await port.request(body,signal())).toEqual(turn);
   expect(seenAtFinal).toEqual([null]);
   const accepted=port.currentCase();expect(accepted?.turn).toEqual(turn);
   expect(port.currentCase()).toBe(accepted);
   expect(fetcher.mock.calls.map(([url])=>url)).toEqual([
     "/v1/auth/session","/v1/auth/me","/v1/cofounder/planner/status","/v1/consents",
     "/v1/auth/session","/v1/auth/me","/v1/cofounder/planner/turn",casePath,
     "/v1/auth/session","/v1/auth/me"
   ]);
   const fresh=await port.readCase(turn.case_ref.case_id,signal(),"en");
   expect(fresh.turn).toEqual(turn);
   expect(fetcher.mock.calls.filter(([url])=>url===casePath)).toHaveLength(2);
 });
 it("does not disclose the admitted projection if the final owner read is unavailable",async()=>{
   const {port,fetcher,seenAtFinal}=setup(mock,true);
   await expect(port.request(body,signal())).rejects.toMatchObject({kind:"uncertain"});
   expect(seenAtFinal).toEqual([null]);expect(port.currentCase()).toBeNull();
   expect(fetcher.mock.calls.filter(([url])=>url===casePath)).toHaveLength(1);
 });
});