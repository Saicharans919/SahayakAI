import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {useState,type ComponentProps} from "react";
vi.hoisted(()=>{vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE","true")});
import {CoFounderWorkspace,type CoFounderTurnEntry} from "../../screens/CoFounderWorkspace";
import {getTranslations} from "../../i18n";
import {EMPTY_COFOUNDER_STATE} from "../../app/coFounderStore";
import {apiClient} from "../../api/client";
import type {PlannerFixturePort,PlannerLocale,PlannerRequest} from "./planner-ui-contract";
const owner="a1000000-0000-4000-8000-000000000001";
const noop=()=>{};
const label={en:{reply:"I understand your skill.",q:"What kind of work can you do?",answer:"Sewing",unknown:"Local demand unknown"},te:{reply:"మీ పని గురించి అర్థమైంది.",q:"మీకు ఏ పని బాగా వచ్చు?",answer:"కుట్టు పని",unknown:"కొనేవారు ఉన్నారో తెలియదు"},hi:{reply:"आपकी बात समझी।",q:"आपको कौन सा काम आता है?",answer:"सिलाई",unknown:"माँग अभी नहीं जाँची"}} as const;
const makeTurn=(locale:PlannerLocale,i:number,interaction:unknown,evidence:unknown[]=[])=>({version:"founder-planner-ui-v1",turn_id:"turn-"+i,case_ref:{case_id:"case-a",snapshot_id:"snap-"+i,revision:i,as_of:"2026-12-28"},locale,stage:i===1?"discover":i===2?"compare":"establish",reply:label[locale].reply,evidence,unknowns:[label[locale].unknown],interaction});
function Host({locale="en",...props}:Partial<ComponentProps<typeof CoFounderWorkspace>>&{locale?:PlannerLocale}){const [turns,setTurns]=useState<CoFounderTurnEntry[]>([]);return <CoFounderWorkspace t={getTranslations(locale)} language={locale} silentMode slowVoice={false} hideAmounts={false} authToken="__cookie_session__" practiceMode={false} authenticated businessCategory="custom" offeringName="" dailyHours={null} capitalFirewall={null} fallbackBusinessLimitInr={0} fallbackHouseholdReserveInr={0} savedState={EMPTY_COFOUNDER_STATE} turns={turns} onTurnsChange={setTurns} onBusinessApproved={noop} onProfitApproved={noop} onMoneyApproved={noop} onSchemesChecked={noop} onOpenAuth={noop} onOpenBillScanner={noop} onOpenMyBusiness={noop} onCaptionUpdate={noop} {...props}/>;}
function fixture(request:PlannerFixturePort["request"],generation=1):PlannerFixturePort{return {mode:"synthetic_fixture",owner_id:owner,session_generation:generation,snapshot_day:"2026-12-28",isCurrent:()=>true,request}}
const input=(s:string)=>fireEvent.change(screen.getByTestId("cofounder-text-input"),{target:{value:s}});
const click=(id:string)=>fireEvent.click(screen.getByTestId(id));
afterEach(()=>{cleanup();vi.restoreAllMocks()});
it.each(["en","te","hi"] as const)("mounts a single actual workspace question with no legacy or provider request (%s)",async locale=>{
 const q=makeTurn(locale,1,{kind:"question",id:"q-1",text:label[locale].q});const request=vi.fn().mockResolvedValue(q);
 const legacy=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(Error("must not call legacy"));const storage=vi.spyOn(Storage.prototype,"setItem");
 render(<Host locale={locale} plannerFixture={fixture(request)}/>);await screen.findByTestId("planner-fixture-notice");input(label[locale].answer);click("cofounder-send-btn");
 await waitFor(()=>expect(screen.getByTestId("planner-question")).toHaveTextContent(label[locale].q));
 expect(request.mock.calls[0][0]).toEqual({version:"founder-planner-ui-v1",locale,case_ref:null,action:{kind:"start",text:label[locale].answer}});expect(screen.getAllByTestId("planner-question")).toHaveLength(1);
 const later=screen.getByTestId("planner-later-checks"),group=screen.getByTestId("planner-question-group");
 expect(group).toContainElement(screen.getByTestId("cofounder-text-input"));expect(group.compareDocumentPosition(later)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 expect(later.closest("details")).not.toHaveAttribute("open");expect(screen.getByTestId("planner-unknowns")).toHaveTextContent(label[locale].unknown);expect(screen.getByTestId("planner-unknowns")).not.toBeVisible();
 fireEvent.click(later);later.closest("details")!.setAttribute("open","");expect(screen.getByTestId("planner-unknowns")).toBeVisible();expect(screen.queryByTestId("cofounder-speak-btn")).toBeNull();expect(screen.queryByTestId("cofounder-bill-btn")).toBeNull();expect(screen.queryByTestId("starter-prompt-0")).toBeNull();expect(legacy).not.toHaveBeenCalled();expect(storage).not.toHaveBeenCalled();
});
it("only presents two grounded alternatives, one read-only next task, and correctly pinned case refs",async()=>{
 const evidence=[{id:"f-1",status:"founder_reported",label:"Sewing skill",source_ref:null,checked_on:null}];
 const q=makeTurn("en",1,{kind:"question",id:"q1",text:"What work do you know?"});
 const opts=makeTurn("en",2,{kind:"options",options:[{id:"repair",title:"Clothing repairs",reason:"Uses skill",evidence_refs:["f-1"],unknowns:["Demand not checked"]},{id:"classes",title:"Basic sewing classes",reason:"May fit",evidence_refs:[],unknowns:["Class demand unknown"]}]},evidence);
 const task=makeTurn("en",3,{kind:"task",task:{id:"space",title:"Check a workspace",reason:"Need equipment and accessibility",status:"blocked",evidence_refs:["f-1"],unknowns:["Space not confirmed"]}},evidence);
 const request=vi.fn().mockResolvedValueOnce(q).mockResolvedValueOnce(opts).mockResolvedValueOnce(task).mockResolvedValueOnce({...task,turn_id:"turn-4",case_ref:{...task.case_ref,snapshot_id:"snap-4",revision:4}});
 const legacy=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(Error("legacy disallowed"));
 render(<Host plannerFixture={fixture(request)}/>);await screen.findByTestId("planner-fixture-notice");input("I want to start a business");click("cofounder-send-btn");await screen.findByTestId("planner-question");input("I can sew");click("cofounder-send-btn");
 await screen.findByTestId("planner-options");expect(screen.getAllByTestId("planner-hypothesis")).toHaveLength(2);expect(screen.queryByTestId("cofounder-text-input")).toBeNull();
 expect(request.mock.calls[1][0]).toMatchObject({case_ref:q.case_ref,action:{kind:"answer",question_id:"q1",text:"I can sew"}});
 const summary=screen.getByTestId("planner-evidence-details");expect(summary.closest("details")).not.toHaveAttribute("open");fireEvent.click(summary);expect(summary.closest("details")).toHaveTextContent("Founder reported it");expect(summary.closest("details")).toHaveTextContent("Sewing skill");expect(summary.closest("details")).toHaveTextContent("No reviewed source for this option");
 click("planner-consider-repair");await screen.findByTestId("planner-next-task");expect(request.mock.calls[2][0]).toMatchObject({case_ref:opts.case_ref,action:{kind:"consider",hypothesis_id:"repair"}});expect(screen.getByTestId("planner-next-task")).toHaveTextContent("Space not confirmed");expect(screen.getByText("Space not confirmed",{exact:false})).toBeVisible();expect(screen.queryByTestId("planner-later-checks")).toBeNull();expect(screen.queryByTestId("planner-consider-repair")).toBeNull();click("planner-review-task");await waitFor(()=>expect(request).toHaveBeenCalledTimes(4));expect(request.mock.calls[3][0]).toMatchObject({case_ref:task.case_ref,action:{kind:"review_task",task_id:"space"}});expect(legacy).not.toHaveBeenCalled();
});
it("rejects stale or switched-case response; no previous interaction displayed as current",async()=>{
 const q=makeTurn("en",1,{kind:"question",id:"q",text:"What can you do?"});
 const changed={...q,turn_id:"turn-2",case_ref:{case_id:"different",snapshot_id:"snap-2",revision:2,as_of:"2026-12-28"}};
 const request=vi.fn().mockResolvedValueOnce(q).mockResolvedValueOnce(changed);
 render(<Host plannerFixture={fixture(request)}/>);await screen.findByTestId("planner-fixture-notice");input("Start");click("cofounder-send-btn");await screen.findByTestId("planner-question");input("Cooking");click("cofounder-send-btn");
 await screen.findByRole("alert");expect(screen.queryByTestId("planner-question")).toBeNull();expect(screen.getByTestId("planner-retry")).toBeVisible();expect(request).toHaveBeenCalledTimes(2);
});
it("hide aborts a pending turn and reveal does not revive the response or draft",async()=>{
 let resolve:(v:unknown)=>void=()=>{};let signal:AbortSignal|undefined;
 const port=fixture(vi.fn((_r:PlannerRequest,s:AbortSignal)=>{signal=s;return new Promise(r=>{resolve=r})}));
 const view=render(<Host plannerFixture={port}/>);await screen.findByTestId("planner-fixture-notice");input("Invented work");click("cofounder-send-btn");await screen.findByTestId("planner-waiting");
 view.rerender(<Host plannerFixture={port} hideAmounts/>);await screen.findByTestId("planner-hidden");expect(signal?.aborted).toBe(true);await act(async()=>resolve(makeTurn("en",1,{kind:"question",id:"q",text:"Should not revive"})));view.rerender(<Host plannerFixture={port}/>);
 expect(screen.queryByText("Should not revive")).toBeNull();expect(await screen.findByTestId("cofounder-text-input")).toHaveValue("");
});
it("no injected fixture port keeps the original workspace, even if the fixture flag exists",async()=>{
 render(<Host/>);expect(await screen.findByTestId("cofounder-context-strip")).toBeVisible();expect(screen.queryByTestId("planner-fixture-notice")).toBeNull();
});

it("invalid injected fixture never falls through to live legacy workspace",()=>{
 const legacy=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(Error("legacy forbidden"));
 const p=fixture(vi.fn(),0);render(<Host plannerFixture={p}/>);
 expect(screen.queryByTestId("cofounder-context-strip")).toBeNull();expect(screen.queryByTestId("planner-fixture-notice")).toBeNull();expect(screen.getByTestId("planner-fixture-disabled")).toBeVisible();expect(legacy).not.toHaveBeenCalled();
});
it("retiring then reactivating a fixture scope never reveals its old answer",async()=>{
 let current=true;const q=makeTurn("en",1,{kind:"question",id:"q",text:"Old question"});
 const port={...fixture(vi.fn().mockResolvedValue(q)),isCurrent:()=>current};
 const view=render(<Host plannerFixture={port}/>);await screen.findByTestId("planner-fixture-notice");input("Start");click("cofounder-send-btn");await screen.findByText("Old question");
 current=false;view.rerender(<Host plannerFixture={port}/>);await screen.findByTestId("planner-hidden");
 current=true;view.rerender(<Host plannerFixture={port}/>);expect(screen.queryByText("Old question")).toBeNull();expect(await screen.findByTestId("cofounder-text-input")).toHaveValue("");
});
