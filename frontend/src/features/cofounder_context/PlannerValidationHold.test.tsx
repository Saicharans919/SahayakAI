// @vitest-environment-options {"url":"http://127.0.0.1:42421/"}
import "@testing-library/jest-dom/vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
vi.hoisted(()=>{vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API","true");vi.stubEnv("VITE_API_BASE_URL","")});
import PlannerConversationSurface from "./PlannerConversationSurface";
import {createLocalPlannerPort,privateProviderUnavailable} from "./planner-local-api";
import {setActiveCsrfToken,setClientAudienceMode,setCookieSessionModeForTest,COOKIE_SESSION_SENTINEL} from "../../api/client";
const owner="a1000000-0000-4000-8000-000000000001",pin="gemini-3.5-flash-lite";
const status={planner_enabled:true,live_model_enabled:false,pinned_model:pin,real_founder_data_allowed:false,emergency_stop_egress:false,emergency_stop_writes:false,real_calls_observed:0,mock_calls_observed:0,failed_calls_observed:0};
const hold={error_code:"PLANNER_OUTPUT_REJECTED",status:"hold",message:"RAW validator confidential details",retryable:true,requested_model:pin,observed_model:"mock-injected-planner",finish_reason:"STOP",attempts:1,budget_remaining:2,provider_status:null,state_mutated:false,rejection_reason:"planner_output_validation_failed",diagnostics:{candidate_completeness:"single_complete",finish_reason_status:"stop",thought_or_tool_content:"none",final_text_thought_signature:"absent",token_accounting:"verified",validation_category:"roadmap_missing_or_incomplete"}};
const response=(value:unknown,http=200)=>new Response(JSON.stringify(value),{status:http,headers:{"content-type":"application/json","cache-control":"private, no-store"}});
beforeEach(()=>{setCookieSessionModeForTest(true);setClientAudienceMode("adult");setActiveCsrfToken("synthetic-csrf-A")});
afterEach(()=>{cleanup();setCookieSessionModeForTest(null);setClientAudienceMode(null);setActiveCsrfToken(null);vi.unstubAllGlobals()});

it.each([true,false])("exact validation hold %s: actual adapter to surface only exposes deliberate retry for the valid shape",async(valid)=>{
 const raw=valid?hold:{...hold,diagnostics:{...hold.diagnostics,validation_category:"RAW validator confidential details"}};
 const fetcher=vi.fn(async(url:string,init:RequestInit)=>{if(url.endsWith("/me"))return response({id:owner,practice_mode_enabled:false});if(url.endsWith("/status"))return response(status);expect(init.method).toBe("POST");return response(raw,502)});vi.stubGlobal("fetch",fetcher);
 const port=createLocalPlannerPort({ownerId:owner,sessionGeneration:1,authToken:COOKIE_SESSION_SENTINEL,locale:"en",isCurrent:()=>true,onOwnerMismatch:vi.fn()})!;
 render(<PlannerConversationSurface locale="en" port={port} hideAmounts={false} sanitizeText={s=>s}/>);
 fireEvent.change(screen.getByTestId("cofounder-text-input"),{target:{value:"Invented shop"}});fireEvent.click(screen.getByTestId("cofounder-send-btn"));
 const alert=await screen.findByRole("alert");const turns=()=>fetcher.mock.calls.filter(([url])=>url.endsWith("/turn"));
 expect(alert).not.toHaveTextContent("RAW validator confidential details");expect(document.body).not.toHaveTextContent("roadmap_missing_or_incomplete");
 expect(turns()).toHaveLength(1);expect(screen.queryByTestId("planner-current-turn")).toBeNull();
 expect(privateProviderUnavailable(502,raw)).toBe(false);
 if(valid){
  expect(screen.getByTestId("planner-retry")).toBeVisible();
  fireEvent.click(screen.getByTestId("planner-retry"));await waitFor(()=>expect(turns()).toHaveLength(2));
  expect(turns()[1][1].body).toBe(turns()[0][1].body);await screen.findByRole("alert");
 }else expect(screen.queryByTestId("planner-retry")).toBeNull();
 expect(screen.queryByTestId("planner-current-turn")).toBeNull();expect(turns()).toHaveLength(valid?2:1);
});
