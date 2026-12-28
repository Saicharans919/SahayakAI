import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {apiClient,type FounderProfileResponse,type VentureCaseResponse,type VentureCaseCreateRequest} from "../../api/client";
import AuthTestPlanReview from "./AuthTestPlanReview";
import type {AuthTestPlanEnvelope} from "../founder_local_journey/auth-test-plan-handoff";
const owner="a1000000-0000-4000-8000-000000000001",other="a1000000-0000-4000-8000-000000000002";
const envelope:AuthTestPlanEnvelope={id:"fixture",locale:"en",entryMode:"challenge_idea",fields:{label:"Test Shirts",authoredText:"Test Shirt tailoring",workPlace:"Test Kurnool",sellPlace:"Test Kurnool",channel:"Test Direct sales",founderSkill:"Test Sewing"}};
const id="a2000000-0000-4000-8000-000000000001";
const record=(body:VentureCaseCreateRequest):VentureCaseResponse=>({...body,id,venture_id:id,status:"active",case_revision:1,created_at:"2026-12-28T00:00:00Z",updated_at:"2026-12-28T00:00:00Z",withdrawn_dependencies:[]});
afterEach(()=>{cleanup();vi.restoreAllMocks()});
function mount(){let current=true;const complete=vi.fn(),retire=vi.fn(),exit=vi.fn(),mismatch=vi.fn();const me=vi.spyOn(apiClient,"getMe").mockResolvedValue({id:owner} as FounderProfileResponse);const list=vi.spyOn(apiClient,"listVentureCases").mockResolvedValue({cases:[]});const create=vi.spyOn(apiClient,"createVentureCase").mockImplementation(async body=>record(body));const view=render(<AuthTestPlanReview envelope={envelope} owner={owner} generation={2} token="__cookie_session__" isCurrent={()=>current} onRetire={retire} onComplete={complete} onLogout={exit} onMismatch={mismatch}/>);return {view,complete,retire,exit,mismatch,me,list,create,revoke:()=>{current=false}}}
const click=(id:string)=>fireEvent.click(screen.getByTestId(id));
it("no request before exact review; one explicit save and exact selected-case transfer",async()=>{
 const f=mount();expect(f.create).not.toHaveBeenCalled();expect(f.me).not.toHaveBeenCalled();
 fireEvent.change(screen.getByTestId("handoff-authoredText"),{target:{value:"Test Alter shirts"}});click("handoff-review");expect(screen.getByTestId("handoff-reviewed-fields")).toHaveTextContent("Test Alter shirts");expect(f.create).not.toHaveBeenCalled();
 const button=screen.getByTestId("handoff-confirm");act(()=>{fireEvent.click(button);fireEvent.click(button)});
 await waitFor(()=>expect(screen.getByTestId("handoff-saved")).toBeVisible());expect(f.create).toHaveBeenCalledTimes(1);expect(f.create.mock.calls[0][0]).toEqual({label:"Test Shirts",authored_text:"Test Alter shirts",entry_mode:"challenge_idea",business_category:"custom",work_place:"Test Kurnool",sell_place:"Test Kurnool",channel:"Test Direct sales",confirmed_facts:{founder_skill:"Test Sewing"}});
 click("handoff-open-saved");expect(f.complete).toHaveBeenCalledWith({owner,generation:2,id});
});
it("a lost response reconciles exact matching case only and never submits a second case",async()=>{
 const f=mount();let saved:VentureCaseResponse|null=null;
 f.create.mockImplementation(async b=>{saved=record(b);throw Error("lost reply")});
 f.list.mockImplementation(async()=>({cases:saved?[saved]:[]}));
 click("handoff-review");click("handoff-confirm");
 await waitFor(()=>expect(screen.getByTestId("handoff-saved")).toBeVisible());expect(f.create).toHaveBeenCalledTimes(1);
 click("handoff-open-saved");expect(f.complete).toHaveBeenCalledTimes(1);
});
it("identity mismatch holds without a write or read of a different owner's plan list",async()=>{
 const f=mount();f.me.mockResolvedValue({id:other} as FounderProfileResponse);click("handoff-review");click("handoff-confirm");await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("account changed"));expect(f.create).not.toHaveBeenCalled();expect(f.list).not.toHaveBeenCalled();expect(screen.queryByText("Test Shirt tailoring")).toBeNull();expect(screen.queryByTestId("handoff-owner")).toBeNull();expect(screen.queryByTestId("handoff-cancel")).toBeNull();expect(f.mismatch).toHaveBeenCalledTimes(1);
});
it("a stale confirm after scope retirement and a cancelled edit are inert",()=>{
 const f=mount();click("handoff-review");const button=screen.getByTestId("handoff-confirm");f.revoke();fireEvent.click(button);expect(f.create).not.toHaveBeenCalled();expect(f.me).not.toHaveBeenCalled();
});
it("invalid Test field holds before any request; cancellation does not transfer",()=>{
 const f=mount();fireEvent.change(screen.getByTestId("handoff-label"),{target:{value:"Real business"}});click("handoff-review");expect(screen.getByRole("alert")).toHaveTextContent("No plan has been saved");expect(f.me).not.toHaveBeenCalled();click("handoff-cancel");expect(f.retire).toHaveBeenCalledTimes(1);expect(f.create).not.toHaveBeenCalled();
});
