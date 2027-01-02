import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import OwnerPlannerConversationSurface from "./OwnerPlannerConversationSurface";
import {OwnerPlannerHold,type OwnerPlannerLivePort,type OwnerPlannerContractTestPort,type OwnerLiveCaseProjection} from "./planner-owner-live-api";
import {roadmapPhaseKeys} from "./planner-roadmap";
import type {PlannerTurn,PlannerLocale,PlannerRequest} from "./planner-ui-contract";
const day="2027-01-02",owner="a1000000-0000-4000-8000-000000000001",venture="a3000000-0000-4000-8000-000000000003",sanitize=(s:string)=>s;
const turn=(revision:number,locale:PlannerLocale,interaction:PlannerTurn["interaction"]):PlannerTurn=>({version:"founder-planner-ui-v1",turn_id:"t"+revision,case_ref:{case_id:"case",snapshot_id:"s"+revision,revision,as_of:day},locale,stage:interaction.kind==="question"?"discover":interaction.kind==="options"?"compare":"establish",reply:"Check one step",evidence:[],unknowns:["Demand unknown"],interaction});
const q=(n:number,locale:PlannerLocale)=>turn(n,locale,{kind:"question",id:"question",text:"What can you cook?"});
const options=(n:number,locale:PlannerLocale)=>turn(n,locale,{kind:"options",options:[{id:"home",title:"Home kitchen",reason:"Use existing space",evidence_refs:[],unknowns:["Demand unknown"]}]});
const task=(n:number,locale:PlannerLocale)=>turn(n,locale,{kind:"task",task:{id:"prepare",title:"Check buyer needs",reason:"No spending yet",status:"ready_to_review",evidence_refs:[],unknowns:["Demand unknown"]}});
const detail=(t:PlannerTurn,stored=false):OwnerLiveCaseProjection=>({ref:t.case_ref,turn:t,status:"active",facts:[],proposals:[],category:"food",entryMode:"challenge_idea",suggestedCategory:null,suggestedEntryMode:null,roadmap:t.interaction.kind==="task"?{title:"Kitchen",stale:false,phases:roadmapPhaseKeys.map(key=>({key,title:key,guidance:"Check before spending",status:"ready_to_review",unknowns:["Demand unknown"]}))}:null,savedVentureId:stored?venture:null,savedVentureRevision:stored?1:null,savedPlanRevision:stored?1:null,attachedCash:null});
function port(request=vi.fn(),admittedProjection=vi.fn(),saveCase=vi.fn(),grantConsent=vi.fn()){
 // Unit mock of the owner port's internal admitted readback, not a real model/provider.
 // The UI must consume currentCase after request instead of redispatching readCase.
 const currentCase=vi.fn().mockReturnValue(null);
 const checkedRequest=vi.fn(async(body:PlannerRequest,signal:AbortSignal)=>{
  const raw=await request(body,signal);
  if(!signal.aborted){const admitted=await admittedProjection();if(!signal.aborted&&admitted!==undefined)currentCase.mockReturnValue(admitted)}
  return raw;
 });
 return {mode:"owner_live_api",owner_id:owner,session_generation:1,snapshot_day:day,isCurrent:()=>true,currentCase,request:checkedRequest,readCase:vi.fn(),saveCase,editCase:vi.fn(),grantConsent} as unknown as OwnerPlannerLivePort;
}
const write=(value:string)=>fireEvent.change(screen.getByTestId("cofounder-text-input"),{target:{value}});
const click=(id:string)=>fireEvent.click(screen.getByTestId(id));
const send=(value:string)=>{write(value);click("cofounder-send-btn")};
const renderSurface=(p:OwnerPlannerLivePort|OwnerPlannerContractTestPort,locale:PlannerLocale="en",seed?:OwnerLiveCaseProjection|null,hidden=false)=><OwnerPlannerConversationSurface port={p} locale={locale} hideAmounts={hidden} sanitizeText={sanitize} initialCaseView={seed} initialCaseSource={seed?.savedVentureId?"resume":"continuity"}/>;
afterEach(()=>{cleanup();vi.restoreAllMocks()});
it("keeps the real owner case across language switches and allows message corrections after options and task",async()=>{
 const one=q(1,"en"),two=options(2,"te"),three=task(3,"hi"),four=task(4,"en");
 const request=vi.fn().mockResolvedValueOnce(one).mockResolvedValueOnce(two).mockResolvedValueOnce(three).mockResolvedValueOnce(four);
 const read=vi.fn().mockResolvedValueOnce(detail(one)).mockResolvedValueOnce(detail(two)).mockResolvedValueOnce(detail(three)).mockResolvedValueOnce(detail(four));
 const p=port(request,read),host=render(renderSurface(p));
 send("Fictional kitchen");await screen.findByTestId("planner-question");host.rerender(renderSurface(p,"te"));
 expect(screen.getByTestId("planner-current-turn")).toBeVisible();expect(screen.getByTestId("planner-language-continuity")).toHaveTextContent("తెలుగులో");expect(request).toHaveBeenCalledTimes(1);send("ఇంట్లో వంట చేస్తాను");await screen.findByTestId("planner-options");expect(screen.queryByTestId("planner-language-continuity")).toBeNull();
 expect(request.mock.calls[1][0]).toMatchObject({locale:"te",case_ref:one.case_ref,action:{kind:"answer",question_id:"question",text:"ఇంట్లో వంట చేస్తాను"}});
 host.rerender(renderSurface(p,"hi"));send("कर्ज़ नहीं चाहिए");await screen.findByTestId("planner-next-task");
 expect(request.mock.calls[2][0]).toMatchObject({locale:"hi",case_ref:two.case_ref,action:{kind:"message",text:"कर्ज़ नहीं चाहिए"}});
 host.rerender(renderSurface(p,"en"));send("What about packing costs?");await waitFor(()=>expect(request).toHaveBeenCalledTimes(4));
 expect(request.mock.calls[3][0]).toMatchObject({locale:"en",case_ref:three.case_ref,action:{kind:"message",text:"What about packing costs?"}});
 await screen.findByTestId("planner-owner-live-reply");expect(read).toHaveBeenCalledTimes(4);expect(p.readCase).not.toHaveBeenCalled();
});
it("resumes a stored business without claiming a fresh AI call, and updates only its explicit reviewed revision",async()=>{
 const seed=detail(task(2,"te"),true),fresh={...seed,savedVentureRevision:2,savedPlanRevision:2};
 const save=vi.fn().mockResolvedValue({proof:{ventureId:venture,ventureRevision:2,alreadySaved:false},detail:fresh});
 const p=port(vi.fn(),vi.fn(),save);vi.mocked(p.currentCase).mockReturnValue(seed);render(renderSurface(p,"en",seed));
 expect(screen.getByTestId("planner-owner-resumed")).toBeVisible();expect(screen.queryByTestId("planner-owner-live-reply")).toBeNull();expect(p.request).not.toHaveBeenCalled();
 const details=screen.getByTestId("planner-save-details").closest("details")!;details.open=true;fireEvent(details,new Event("toggle"));
 fireEvent.change(screen.getByTestId("planner-save-label"),{target:{value:"Home lunch business"}});expect(screen.getByTestId("planner-save-confirmed")).toBeDisabled();
 click("planner-save-confirm");click("planner-save-confirmed");
 await screen.findByText("Your business plan is saved. No money or order was committed.");
 expect(save).toHaveBeenCalledOnce();expect(save.mock.calls[0][1]).toMatchObject({plan_label:"Home lunch business",founder_confirmed:true,expected_revision:2,expected_snapshot_id:"s2",link_existing_venture_id:venture,expected_venture_case_revision:1,operation_id:expect.any(String)});
 expect(p.request).not.toHaveBeenCalled();
});
it("asks for explicit consent and never dispatches after grant until manual retry",async()=>{
 const one=q(1,"en"),request=vi.fn().mockRejectedValueOnce(new OwnerPlannerHold("consent")).mockResolvedValueOnce(one),grant=vi.fn().mockResolvedValue(undefined),p=port(request,vi.fn().mockResolvedValue(detail(one)),vi.fn(),grant);
 render(renderSurface(p));send("Fictional kitchen");await screen.findByTestId("planner-consent-grant");
 expect(request).toHaveBeenCalledOnce();expect(grant).not.toHaveBeenCalled();click("planner-consent-grant");await screen.findByTestId("planner-retry");
 expect(grant).toHaveBeenCalledOnce();expect(request).toHaveBeenCalledOnce();click("planner-retry");await screen.findByTestId("planner-question");
 expect(request.mock.calls[0][0]).toEqual(request.mock.calls[1][0]);
});
it("holds provider errors and never retries audience verification automatically",async()=>{
 const request=vi.fn().mockRejectedValueOnce(new OwnerPlannerHold("retryable")).mockRejectedValueOnce(new OwnerPlannerHold("audience")),p=port(request);
 render(renderSurface(p));send("Fictional kitchen");await screen.findByTestId("planner-retry");expect(request).toHaveBeenCalledOnce();click("planner-retry");await screen.findByText(/Adult verification/);
 expect(request).toHaveBeenCalledTimes(2);expect(screen.queryByTestId("planner-retry")).toBeNull();expect(screen.queryByTestId("planner-consent-grant")).toBeNull();
});
it("language switching mid-flight admits the response to its submitted locale, then Hide aborts and does not restore it",async()=>{
 let resolve:(value:unknown)=>void=()=>{},signal:AbortSignal|undefined;const one=q(1,"en"),request=vi.fn((_body:PlannerRequest,s:AbortSignal)=>{signal=s;return new Promise(r=>{resolve=r})}),p=port(request,vi.fn().mockResolvedValue(detail(one))),host=render(renderSurface(p));
 send("Fictional kitchen");host.rerender(renderSurface(p,"hi"));expect(signal?.aborted).toBe(false);await act(async()=>resolve(one));await screen.findByTestId("planner-question");
 send("No loans");host.rerender(renderSurface(p,"hi",undefined,true));expect(signal?.aborted).toBe(true);await act(async()=>resolve(q(2,"hi")));host.rerender(renderSurface(p,"hi"));expect(screen.queryByTestId("planner-current-turn")).toBeNull();expect(screen.getByTestId("cofounder-text-input")).toHaveValue("");
});

it("disposable contract test path is explicitly labelled as synthetic and never presents live AI badge",async()=>{
 const one=q(1,"en"),p={...port(vi.fn().mockResolvedValue(one),vi.fn().mockResolvedValue(detail(one))),mode:"owner_contract_test" as const};
 render(<OwnerPlannerConversationSurface locale="en" port={p} hideAmounts={false} sanitizeText={sanitize}/>);
 expect(screen.getByTestId("planner-owner-contract-test")).toHaveTextContent("No live AI or real business actions");
 send("Fictional kitchen");await screen.findByTestId("planner-owner-contract-reply");expect(screen.queryByTestId("planner-owner-live-reply")).toBeNull();expect(screen.getByTestId("planner-owner-cash-details")).toBeVisible();expect(p.readCase).not.toHaveBeenCalled();
});
it("admits server-attested removal of borrowing permission on founder text but rejects any changed reviewed money",async()=>{
 const finance={id:"finance",field:"financing_requested" as const,value:"true",unknown:false,provenance:"founder_confirmed_edit" as const,paise:null};
 const capital={id:"capital",field:"available_capital" as const,value:"₹2000",unknown:false,provenance:"founder_confirmed_edit" as const,paise:200000};
 const seed={...detail(task(2,"en"),true),facts:[finance,capital]},three=task(3,"en"),four=task(4,"en");
 const read=vi.fn().mockResolvedValueOnce({...detail(three,true),facts:[capital]}).mockResolvedValueOnce({...detail(four,true),facts:[{...capital,paise:500000}]});
 const p=port(vi.fn().mockResolvedValueOnce(three).mockResolvedValueOnce(four),read);vi.mocked(p.currentCase).mockReturnValue(seed);render(renderSurface(p,"en",seed));
 send("I refuse to borrow");await screen.findByTestId("planner-owner-live-reply");
 send("What about local buyers?");await screen.findByText(/could not confirm the result/);
 expect(screen.queryByTestId("planner-owner-live-reply")).toBeNull();
});

it("restores the exact current unsaved case on route re-entry without a new request and refuses a retired projection",async()=>{
 const one=q(1,"en"),two=options(2,"hi"),active=detail(one),next=detail(two);
 const request=vi.fn().mockResolvedValueOnce(one).mockResolvedValueOnce(two),read=vi.fn().mockResolvedValueOnce(active).mockResolvedValueOnce(next),p=port(request,read);
 const first=render(renderSurface(p));send("Fictional kitchen");await screen.findByTestId("planner-question");
 vi.mocked(p.currentCase).mockReturnValue(active);first.unmount();
 const returned=render(renderSurface(p,"hi",active));await screen.findByTestId("planner-owner-restored");
 expect(screen.queryByTestId("planner-owner-live-reply")).toBeNull();expect(request).toHaveBeenCalledTimes(1);expect(read).toHaveBeenCalledTimes(1);expect(p.readCase).not.toHaveBeenCalled();
 send("घर से खाना बनाती हूँ");await screen.findByTestId("planner-options");
 expect(request.mock.calls[1][0]).toMatchObject({locale:"hi",case_ref:one.case_ref});
 vi.mocked(p.currentCase).mockReturnValue(next);returned.unmount();
 render(renderSurface(p,"hi",active));expect(screen.queryByTestId("planner-current-turn")).toBeNull();expect(screen.getByTestId("cofounder-text-input")).toHaveValue("");expect(request).toHaveBeenCalledTimes(2);
});

it.each(["owner_live_api","owner_contract_test"] as const)("checks shared home/business money atomically in %s UI and displays the exact admitted server bound",async(mode)=>{
 const seed=detail(task(2,"en")),afterTurn=turn(3,"en",{kind:"task",task:{id:"recheck-3",title:"Check updated money details",reason:"Review the next step before spending",status:"blocked",evidence_refs:[],unknowns:["Demand unknown"]}});
 const request=vi.fn(),p={...port(request),mode};vi.mocked(p.currentCase).mockReturnValue(seed);
 vi.mocked(p.editCase).mockImplementation(async(_id,body)=>{
  const after=detail(afterTurn);
  return {...after,roadmap:after.roadmap?{...after.roadmap,stale:true,phases:after.roadmap.phases.map(p=>({...p,status:"stale" as const}))}:null,facts:(body.updates??[]).map((f,i)=>({id:"cash"+i,field:f.field,value:f.value??"",unknown:f.action==="mark_unknown",provenance:"founder_confirmed_edit" as const,paise:f.paise_value??null})),ownerCashBasis:{pool:"includes_household" as const,totalPaise:500000,householdReservePaise:300000,upperBoundPaise:200000,commitmentsUnresolved:true,shortfall:false}};
 });
 render(renderSurface(p,"en",seed));
 const disclosure=screen.getByTestId("planner-owner-cash-details").closest("details")!;disclosure.open=true;fireEvent(disclosure,new Event("toggle"));
 fireEvent.change(screen.getByTestId("planner-owner-cash-pool"),{target:{value:"includes_household"}});
 fireEvent.change(screen.getByTestId("planner-owner-cash-total"),{target:{value:"३0౦0"}});
 fireEvent.change(screen.getByTestId("planner-owner-cash-reserve"),{target:{value:"3000"}});
 expect(screen.getByTestId("planner-owner-cash-apply")).toBeDisabled();expect(screen.queryByTestId("planner-owner-cash-confirm")).toBeNull();
 fireEvent.change(screen.getByTestId("planner-owner-cash-total"),{target:{value:"2000"}});
 expect(screen.getByTestId("planner-owner-cash-apply")).toBeDisabled();
 fireEvent.change(screen.getByTestId("planner-owner-cash-total"),{target:{value:"5000"}});
 expect(screen.getByTestId("planner-owner-cash-preview")).toHaveTextContent("₹2000.00");expect(screen.getByTestId("planner-owner-cash-apply")).toBeDisabled();
 click("planner-owner-cash-confirm");expect(screen.getByTestId("planner-owner-cash-apply")).toBeEnabled();
 fireEvent.change(screen.getByTestId("planner-owner-cash-reserve"),{target:{value:"2000"}});expect(screen.getByTestId("planner-owner-cash-apply")).toBeDisabled();
 fireEvent.change(screen.getByTestId("planner-owner-cash-reserve"),{target:{value:"3000"}});click("planner-owner-cash-confirm");click("planner-owner-cash-apply");
 const result=await screen.findByTestId("planner-owner-cash-result");expect(result).toHaveTextContent("₹2000.00");expect(result).toHaveTextContent("not a recommendation to spend or borrow");
 expect(p.editCase).toHaveBeenCalledOnce();expect(p.editCase).toHaveBeenCalledWith(seed.ref.case_id,expect.objectContaining({expected_revision:2,expected_snapshot_id:"s2",expected_as_of:day,locale:"en",updates:expect.arrayContaining([expect.objectContaining({field:"available_capital",action:"set",paise_value:500000}),expect.objectContaining({field:"cash_pool",action:"set",value:"includes_household"}),expect.objectContaining({field:"household_reserve",action:"set",paise_value:300000})])}),expect.any(AbortSignal));
 expect(request).not.toHaveBeenCalled();expect(p.saveCase).not.toHaveBeenCalled();
});

it("rejects stale admitted projection without a redundant read and only reads on explicit reload",async()=>{
 const one=q(1,"en"),two=options(2,"en"),stale=detail(one),next=detail(two);
 const request=vi.fn().mockResolvedValueOnce(one).mockResolvedValueOnce(two),project=vi.fn().mockResolvedValueOnce(stale).mockResolvedValueOnce(stale),p=port(request,project);
 render(renderSurface(p));send("Fictional kitchen");await screen.findByTestId("planner-question");
 send("I can cook lunch");await screen.findByText(/could not confirm the result/);
 expect(screen.queryByTestId("planner-options")).toBeNull();expect(screen.queryByTestId("planner-owner-live-reply")).toBeNull();expect(request).toHaveBeenCalledTimes(2);expect(p.readCase).not.toHaveBeenCalled();
 vi.mocked(p.readCase).mockResolvedValue(next);click("planner-reload-case");await screen.findByTestId("planner-owner-restored");
 expect(screen.getByTestId("planner-options")).toBeVisible();expect(p.readCase).toHaveBeenCalledOnce();expect(p.readCase).toHaveBeenCalledWith(two.case_ref.case_id,expect.any(AbortSignal),"en");
 expect(request).toHaveBeenCalledTimes(2);
});
it("does not display an unpaired raw reply when no owner projection has been admitted",async()=>{
 const p=port(vi.fn().mockResolvedValue(q(1,"en")));
 render(renderSurface(p));send("Fictional kitchen");await screen.findByText(/could not confirm the result/);
 expect(screen.queryByTestId("planner-question")).toBeNull();expect(screen.queryByTestId("planner-owner-live-reply")).toBeNull();expect(p.readCase).not.toHaveBeenCalled();
});
