import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {apiClient,ApiError,COOKIE_SESSION_SENTINEL,type VentureCaseResponse,type VentureReviewedPlanResponse} from "../../api/client";
import {cashReviewDay} from "../cofounder_context/cash-review-day";
import {roadmapPhaseKeys} from "../cofounder_context/planner-roadmap";
import ReviewedPlanSnapshot,{admitReviewedPlan} from "./ReviewedPlanSnapshot";
const owner="a1000000-0000-4000-8000-000000000001",other="b1000000-0000-4000-8000-000000000002",day=cashReviewDay();
const row:VentureCaseResponse={id:"case-row",venture_id:"a1000000-0000-4000-8000-000000000003",label:"Test Kirana plan",entry_mode:"challenge_idea",business_category:"retail_vending",status:"active",case_revision:1,created_at:day,updated_at:day};
const sample=():VentureReviewedPlanResponse=>({venture_id:row.venture_id,saved_venture_revision:1,current_venture_revision:1,planner_ref:{case_id:"case1",snapshot_id:"snap3",revision:3,as_of:day},locale:"en",status:"provisional",stale:false,chosen_model_title:"Home shop",phases:roadmapPhaseKeys.map(phase_key=>({phase_key,title:"Review this step",guidance:"Check demand first",status:"ready_to_review",unknowns:["Demand unknown"]})),next_task:{id:"task1",title:"Talk to ten households",reason:"Check demand before buying stock",status:"ready_to_review",unknowns:["Demand unknown"]},action_authorized:false});
const identity=(id=owner)=>({id,practice_mode_enabled:false} as never);
beforeEach(()=>{document.cookie="sahayak_csrf=fixture-A; path=/"});
afterEach(()=>{cleanup();vi.restoreAllMocks();document.cookie="sahayak_csrf=; Max-Age=0; path=/"});
it("admits exact ordered provisional plan only; stale is re-derived from current owner row and day",()=>{
 const raw=sample();expect(admitReviewedPlan(raw,row,day)).toEqual(raw);
 for(const changed of [{...raw,venture_id:other},{...raw,action_authorized:true},{...raw,status:"reviewed"},{...raw,locale:["en"]},{...raw,phases:[{...raw.phases[0],status:["blocked"]},...raw.phases.slice(1)]},{...raw,phases:raw.phases.slice(1)},{...raw,phases:[...raw.phases].reverse()},{...raw,chosen_model_title:"Test ABCDE1234F"},{...raw,next_task:{...raw.next_task,status:"reviewed"}},{...raw,planner_ref:{...raw.planner_ref,as_of:"2099-01-01"},stale:true}])expect(admitReviewedPlan(changed,row,day)).toBeNull();
 const updated={...row,case_revision:2};expect(admitReviewedPlan({...raw,current_venture_revision:2,stale:true},updated,day)).not.toBeNull();expect(admitReviewedPlan({...raw,current_venture_revision:2},updated,day)).toBeNull();expect(admitReviewedPlan(raw,{...row,status:"revoked"},day)).toBeNull();
});
it("reopens one saved plan only after explicit click, owner readback and no action controls",async()=>{
 const me=vi.spyOn(apiClient,"getMe").mockResolvedValue(identity()),get=vi.spyOn(apiClient,"getReviewedVenturePlan").mockResolvedValue(sample());
 const create=vi.spyOn(apiClient,"createVentureCase"),edit=vi.spyOn(apiClient,"updateVentureCase");
 render(<ReviewedPlanSnapshot ownerId={owner} token={COOKIE_SESSION_SENTINEL} locale="en" venture={row}/>);
 expect(get).not.toHaveBeenCalled();fireEvent.click(screen.getByTestId("venture-reviewed-plan-open"));
 expect(await screen.findByTestId("venture-reviewed-plan-next")).toHaveTextContent("Talk to ten households");
 expect(me).toHaveBeenCalledTimes(2);expect(get).toHaveBeenCalledTimes(1);expect(get.mock.calls[0][0]).toBe(row.venture_id);expect(create).not.toHaveBeenCalled();expect(edit).not.toHaveBeenCalled();
 fireEvent.click(screen.getByTestId("venture-reviewed-plan-open"));expect(screen.queryByText("Talk to ten households")).toBeNull();
 fireEvent.click(screen.getByTestId("venture-reviewed-plan-open"));await screen.findByTestId("venture-reviewed-plan-next");expect(get).toHaveBeenCalledTimes(2);
});
it("holds historical and foreign owner results without rendering an active next task",async()=>{
 const me=vi.spyOn(apiClient,"getMe").mockResolvedValue(identity()),get=vi.spyOn(apiClient,"getReviewedVenturePlan").mockResolvedValue({...sample(),current_venture_revision:2,stale:true});
 const {unmount}=render(<ReviewedPlanSnapshot ownerId={owner} token={COOKIE_SESSION_SENTINEL} locale="hi" venture={{...row,case_revision:2}}/>);
 fireEvent.click(screen.getByTestId("venture-reviewed-plan-open"));await screen.findByTestId("venture-reviewed-plan-stale");expect(screen.queryByTestId("venture-reviewed-plan-next")).toBeNull();unmount();
 me.mockResolvedValue(identity(other));get.mockClear();render(<ReviewedPlanSnapshot ownerId={owner} token={COOKIE_SESSION_SENTINEL} locale="en" venture={row}/>);fireEvent.click(screen.getByTestId("venture-reviewed-plan-open"));await screen.findByText("We could not confirm this saved plan. Close it and check again.");expect(get).not.toHaveBeenCalled();
});
it("closing or switching case during read never reveals a late old plan",async()=>{
 vi.spyOn(apiClient,"getMe").mockResolvedValue(identity());let finish!:(value:VentureReviewedPlanResponse)=>void;
 const get=vi.spyOn(apiClient,"getReviewedVenturePlan").mockImplementation(()=>new Promise(resolve=>{finish=resolve}));
 const {rerender}=render(<ReviewedPlanSnapshot ownerId={owner} token={COOKIE_SESSION_SENTINEL} locale="en" venture={row}/>);
 fireEvent.click(screen.getByTestId("venture-reviewed-plan-open"));await waitFor(()=>expect(get).toHaveBeenCalledOnce());
 fireEvent.click(screen.getByTestId("venture-reviewed-plan-open"));await act(async()=>finish(sample()));expect(screen.queryByText("Talk to ten households")).toBeNull();
 rerender(<ReviewedPlanSnapshot key="new" ownerId={owner} token={COOKIE_SESSION_SENTINEL} locale="en" venture={{...row,venture_id:other}}/>);expect(screen.queryByTestId("venture-reviewed-plan-next")).toBeNull();
});
it("cookie replacement retires a visible plan even when the old readable value later returns",async()=>{
 document.cookie="sahayak_csrf=fixture-A; path=/";vi.spyOn(apiClient,"getMe").mockResolvedValue(identity());vi.spyOn(apiClient,"getReviewedVenturePlan").mockResolvedValue(sample());
 render(<ReviewedPlanSnapshot ownerId={owner} token={COOKIE_SESSION_SENTINEL} locale="en" venture={row}/>);
 fireEvent.click(screen.getByTestId("venture-reviewed-plan-open"));await screen.findByTestId("venture-reviewed-plan-next");
 document.cookie="sahayak_csrf=fixture-B; path=/";await waitFor(()=>expect(screen.queryByTestId("venture-reviewed-plan-next")).toBeNull(),{timeout:2000});
 document.cookie="sahayak_csrf=fixture-A; path=/";expect(screen.queryByTestId("venture-reviewed-plan-content")).toBeNull();
});
it("a missing reviewed snapshot is not fabricated from the ordinary venture label",async()=>{
 vi.spyOn(apiClient,"getMe").mockResolvedValue(identity());vi.spyOn(apiClient,"getReviewedVenturePlan").mockRejectedValue(new ApiError("Not found",404));
 render(<ReviewedPlanSnapshot ownerId={owner} token={COOKIE_SESSION_SENTINEL} locale="en" venture={row}/>);fireEvent.click(screen.getByTestId("venture-reviewed-plan-open"));await screen.findByText("No reviewed plan is available here.");expect(screen.queryByTestId("venture-reviewed-plan-next")).toBeNull();
});

it("shows clear localized phase states rather than treating a blocked suggestion as approved",async()=>{
 const raw=sample();raw.phases[0].status="pending";raw.phases[1].status="blocked";
 vi.spyOn(apiClient,"getMe").mockResolvedValue(identity());vi.spyOn(apiClient,"getReviewedVenturePlan").mockResolvedValue(raw);
 render(<ReviewedPlanSnapshot ownerId={owner} token={COOKIE_SESSION_SENTINEL} locale="te" venture={row}/>);
 fireEvent.click(screen.getByTestId("venture-reviewed-plan-open"));await screen.findByTestId("venture-reviewed-plan-next");
 fireEvent.click(screen.getByText("వ్యాపారం ఏర్పాట్ల దశలు (12)"));
 expect(screen.getByText("ఇంకా చూడాలి")).toBeInTheDocument();expect(screen.getByText("మరిన్ని వివరాలు కావాలి")).toBeInTheDocument();expect(screen.getAllByText("మీరు చూసుకోవాలి")).toHaveLength(10);
});
it("does not attempt cookie-only saved read through a legacy bearer",()=>{
 const get=vi.spyOn(apiClient,"getReviewedVenturePlan"),me=vi.spyOn(apiClient,"getMe");
 render(<ReviewedPlanSnapshot ownerId={owner} token="synthetic-bearer" locale="en" venture={row}/>);
 fireEvent.click(screen.getByTestId("venture-reviewed-plan-open"));expect(get).not.toHaveBeenCalled();expect(me).not.toHaveBeenCalled();
});
