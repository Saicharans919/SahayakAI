import "@testing-library/jest-dom/vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import PlannerConversationSurface from "./PlannerConversationSurface";
import PlannerCaseReview,{PlannerRoadmapMap,plannerEntryContext} from "./PlannerCaseReview";
import {redactFounderText} from "../../screens/CoFounderWorkspace";
import {plannerDisplayTextSafe} from "./planner-ui-contract";
import {roadmapPhaseKeys} from "./planner-roadmap";
import {PlannerApiHold,type PlannerCaseView,type PlannerLocalApiPort} from "./planner-local-api";
const day="2026-12-28",noop=()=>{},owner="a1000000-0000-4000-8000-000000000001",sanitize=(s:string)=>s;
const question=(i:number,text:string)=>({version:"founder-planner-ui-v1",turn_id:"t"+i,case_ref:{case_id:"case",snapshot_id:"snap"+i,revision:i,as_of:day},locale:"en",stage:"discover",reply:"Synthetic test",evidence:[],unknowns:["Demand unknown"],interaction:{kind:"question",id:"q"+i,text}});
const detail=(t:ReturnType<typeof question>)=>({confirmed_dated_cash_schedule:null,checked_calculations:[],business_category:"custom",entry_mode:"discover_skill",suggested_category:null,suggested_entry_mode:null,proposed_fact_extractions:[],case_ref:t.case_ref,locale:t.locale,status:"active",stage:t.stage,latest_turn:t,founder_statements:[],model_hypotheses:[],establishment_roadmap:null,persisted_venture_id:null,telemetry:[{turn_id:t.turn_id,execution_mode:"mock_injected",finish_reason:"STOP",validation_passed:true,attempts:1,input_tokens:0,output_tokens:0,latency_ms:3}]});
function makePort(request:PlannerLocalApiPort["request"],readCase:PlannerLocalApiPort["readCase"]):PlannerLocalApiPort{return {mode:"synthetic_api",owner_id:owner,session_generation:1,snapshot_day:day,isCurrent:()=>true,request,readCase,editCase:vi.fn(),saveCase:vi.fn()}}
const input=(s:string)=>fireEvent.change(screen.getByTestId("cofounder-text-input"),{target:{value:s}});
const click=(id:string)=>fireEvent.click(screen.getByTestId(id));
afterEach(cleanup);
it("keeps concise mock provenance visible and exposes the exact explanation only after opening the notice",()=>{
 const request=vi.fn(),read=vi.fn();
 render(<PlannerConversationSurface locale="en" port={makePort(request,read)} hideAmounts={false} sanitizeText={sanitize}/>);
 const summary=screen.getByTestId("planner-fixture-notice"),details=summary.closest("details")!,paragraph=details.querySelector("p")!;
 expect(summary).toHaveTextContent(/^Test · no live AI$/u);expect(details.open).toBe(false);
 expect(paragraph).toHaveTextContent("Local synthetic planner test. Responses are from an injected mock, not a live AI response. Use invented details only. Reviewed drafts can be saved in the test database; no purchase, payment or order is made.");
 expect(paragraph).not.toBeVisible();
 fireEvent.click(summary);expect(details.open).toBe(true);expect(paragraph).toBeVisible();
 fireEvent.click(summary);expect(details.open).toBe(false);expect(paragraph).not.toBeVisible();
 expect(screen.getByTestId("cofounder-text-input")).toBeVisible();expect(request).not.toHaveBeenCalled();expect(read).not.toHaveBeenCalled();
});

it("retries only exact structured failure on deliberate action; stale error reloads current case, not original request",async()=>{
 const t1=question(1,"What space can you use?"),t2=question(2,"When can you work?");
 const request=vi.fn().mockRejectedValueOnce(new PlannerApiHold("retryable")).mockResolvedValueOnce(t1).mockRejectedValueOnce(new PlannerApiHold("stale"));
 const read=vi.fn().mockResolvedValueOnce(detail(t1)).mockResolvedValueOnce(detail(t2));
 render(<PlannerConversationSurface locale="en" port={makePort(request,read)} hideAmounts={false} sanitizeText={sanitize}/>);
 input("Invented shop");click("cofounder-send-btn");await screen.findByRole("alert");expect(request).toHaveBeenCalledTimes(1);click("planner-retry");
 await screen.findByTestId("planner-question");expect(request.mock.calls[0][0]).toEqual(request.mock.calls[1][0]);expect(read).toHaveBeenCalledWith("case",expect.any(AbortSignal));
 input("Spare room");click("cofounder-send-btn");await screen.findByRole("alert");expect(screen.queryByTestId("planner-retry")).toBeNull();expect(screen.queryByTestId("planner-current-turn")).toBeNull();click("planner-reload-case");
 await waitFor(()=>expect(screen.getByTestId("planner-question")).toHaveTextContent("When can you work?"));expect(request).toHaveBeenCalledTimes(3);expect(read).toHaveBeenCalledTimes(2);expect(screen.queryByTestId("planner-retry")).toBeNull();
});
it("does not redispatch/reveal a turn if its companion case read is unknown or attribution is not mock",async()=>{
 const t=question(1,"What space?");const request=vi.fn().mockResolvedValue(t),read=vi.fn().mockResolvedValue({...detail(t),telemetry:[{...detail(t).telemetry[0],execution_mode:"live_gemini"}]});
 render(<PlannerConversationSurface locale="en" port={makePort(request,read)} hideAmounts={false} sanitizeText={sanitize}/>);
 input("Invented shop");click("cofounder-send-btn");await screen.findByRole("alert");expect(screen.queryByTestId("planner-question")).toBeNull();expect(screen.queryByTestId("planner-retry")).toBeNull();expect(request).toHaveBeenCalledTimes(1);
});
const ref={case_id:"case",snapshot_id:"snap1",revision:1,as_of:day};
const view:PlannerCaseView={ref,turn:{version:"founder-planner-ui-v1",turn_id:"t1",case_ref:ref,locale:"en",stage:"establish",reply:"Review",evidence:[],unknowns:["Demand unknown"],interaction:{kind:"task",task:{id:"task",title:"Check buyer needs",reason:"Before stock",status:"blocked",evidence_refs:[],unknowns:["Demand unknown"]}}},status:"active",category:"custom",entryMode:"discover_skill",suggestedCategory:null,suggestedEntryMode:null,proposals:[],facts:[{id:"f1",field:"premises",value:"Spare room",unknown:false,provenance:"founder_confirmed_edit",paise:null}],roadmap:{title:"Home shop",stale:false,phases:[{key:"next_practical_action",title:"Check customers",guidance:"Check before spending",status:"blocked",unknowns:["Demand unknown"]}]},savedVentureId:null,attachedCash:null};
const readyView:PlannerCaseView={...view,turn:{...view.turn,interaction:{kind:"task",task:{id:"task",title:"Check buyer needs",reason:"Before stock",status:"ready_to_review",evidence_refs:[],unknowns:["Demand unknown"]}}},roadmap:{title:"Home shop",stale:false,phases:roadmapPhaseKeys.map(key=>({key,title:"Check customers",guidance:"Check before spending",status:"ready_to_review",unknowns:["Demand unknown"]}))}};
const oldClick=(el:HTMLElement)=>{const key=Object.keys(el).find(k=>k.startsWith("__reactProps$"))!;return (el as unknown as Record<string,{onClick:()=>void}>)[key].onClick};
it("explicit current draft review, changed label retires old save click and new confirmation saves once",()=>{
 const onSave=vi.fn();render(<PlannerCaseReview view={readyView} locale="en" busy={false} sanitize={sanitize} onEdit={noop} onSave={onSave} saved={null}/>);
 const summary=screen.getByTestId("planner-save-details");summary.closest("details")!.setAttribute("open","");
 fireEvent(summary.closest("details")!,new Event("toggle"));
 fireEvent.change(screen.getByTestId("planner-save-label"),{target:{value:"Test First"}});click("planner-save-confirm");const save=screen.getByTestId("planner-save-confirmed");expect(save).toBeEnabled();const stale=oldClick(save);
 fireEvent.change(screen.getByTestId("planner-save-label"),{target:{value:"Test Second"}});expect(save).toBeDisabled();stale();expect(onSave).not.toHaveBeenCalled();click("planner-save-confirm");click("planner-save-confirmed");expect(onSave).toHaveBeenCalledTimes(1);expect(onSave.mock.calls[0][1]).toMatchObject({plan_label:"Test Second",founder_confirmed:true,expected_revision:1,expected_snapshot_id:"snap1",operation_id:expect.any(String)});
});
it("cannot save from a collapsed or reopened disclosure using an old confirmation",()=>{
 const onSave=vi.fn();let current=true;
 render(<PlannerCaseReview view={readyView} locale="en" busy={false} sanitize={sanitize} onEdit={noop} onSave={onSave} saved={null} isCurrent={()=>current}/>);
 const details=screen.getByTestId("planner-save-details").closest("details")!;
 const confirm=screen.getByTestId("planner-save-confirm"),button=screen.getByTestId("planner-save-confirmed");
 fireEvent.change(screen.getByTestId("planner-save-label"),{target:{value:"Test Plan"}});
 click("planner-save-confirm");expect(button).toBeDisabled();expect(onSave).not.toHaveBeenCalled();
 details.open=true;fireEvent(details,new Event("toggle"));click("planner-save-confirm");expect(button).toBeEnabled();
 const stale=oldClick(button);details.open=false;stale();expect(onSave).not.toHaveBeenCalled();
 fireEvent(details,new Event("toggle"));details.open=true;fireEvent(details,new Event("toggle"));
 expect(button).toBeDisabled();stale();expect(onSave).not.toHaveBeenCalled();
 click("planner-save-confirm");const ownerStale=oldClick(button);current=false;ownerStale();expect(onSave).not.toHaveBeenCalled();
 expect(confirm).toBeChecked(); // still only a local check; scope cannot authorize a dispatch
});
it("does not offer a save for an unresolved blocked task",()=>{
 render(<PlannerCaseReview view={view} locale="en" busy={false} sanitize={sanitize} onEdit={noop} onSave={noop} saved={null}/>);
 expect(screen.queryByTestId("planner-save-details")).toBeNull();
});
it("scoped edit requires fresh confirmation; changed field invalidates stale callback, prior save is not current",()=>{
 const onEdit=vi.fn();render(<PlannerCaseReview view={{...view,savedVentureId:owner,roadmap:{...view.roadmap!,stale:true,phases:[{...view.roadmap!.phases[0],status:"stale",guidance:"Stale guidance not current"}]}}} locale="en" busy={false} sanitize={sanitize} onEdit={onEdit} onSave={noop} saved={null}/>);
 expect(screen.getByTestId("planner-save-result")).toHaveTextContent("Current changes are not assumed to be saved.");expect(screen.queryByText("Stale guidance not current")).toBeNull();expect(screen.queryByTestId("planner-save-details")).toBeNull();
 screen.getByTestId("planner-edit-details").closest("details")!.setAttribute("open","");fireEvent.change(screen.getByTestId("planner-edit-field"),{target:{value:"premises"}});fireEvent.change(screen.getByTestId("planner-edit-value"),{target:{value:"Check permission first"}});click("planner-edit-confirm");const apply=screen.getByTestId("planner-edit-apply");expect(apply).toBeEnabled();const stale=oldClick(apply);fireEvent.change(screen.getByTestId("planner-edit-value"),{target:{value:"Different room"}});stale();expect(onEdit).not.toHaveBeenCalled();click("planner-edit-confirm");click("planner-edit-apply");expect(onEdit).toHaveBeenCalledTimes(1);expect(onEdit.mock.calls[0][1]).toMatchObject({expected_revision:1,expected_snapshot_id:"snap1",updates:[{field:"premises",action:"set",value:"Different room"}]});
});

it("renders one unconfirmed suggestion with whole amount and rejects obsolete review callbacks",()=>{
 const onEdit=vi.fn(),draft={id:"d1",field:"available_capital" as const,action:"set" as const,value:"Rs 2500",unknown:false,paise:250000,openingPaise:null,cashEvents:[],status:"unconfirmed_model_suggestion" as const,revision:1,sourceTurnId:"t1"};
 render(<PlannerCaseReview view={{...view,proposals:[draft,{...draft,id:"d2",field:"premises",value:"Room",paise:null}]}} locale="en" busy={false} sanitize={sanitize} onEdit={onEdit} onSave={noop} saved={null}/>);
 const details=screen.getByTestId("planner-proposal-details");details.closest("details")!.setAttribute("open","");
 expect(screen.getByTestId("planner-proposal-current")).toHaveTextContent("₹2500.00");expect(screen.getByTestId("planner-proposal-current")).not.toHaveTextContent("Room");
 const stale=oldClick(screen.getByTestId("planner-proposal-confirm"));fireEvent.change(screen.getByTestId("planner-proposal-select"),{target:{value:"d2"}});stale();expect(onEdit).not.toHaveBeenCalled();click("planner-proposal-confirm");
 expect(onEdit).toHaveBeenCalledOnce();expect(onEdit.mock.calls[0][1]).toMatchObject({confirm_draft_ids:["d2"],expected_revision:1,expected_snapshot_id:"snap1"});
});
it("budget hold has no retry action, never resubmits automatically",async()=>{
 const request=vi.fn().mockRejectedValue(new PlannerApiHold("budget"));render(<PlannerConversationSurface locale="en" port={makePort(request,vi.fn())} hideAmounts={false} sanitizeText={sanitize}/>);
 input("Invented shop");click("cofounder-send-btn");await screen.findByText(/planning limit is reached/);expect(screen.queryByTestId("planner-retry")).toBeNull();expect(request).toHaveBeenCalledTimes(1);
});
it("a regular turn may not assert an automatically saved venture",async()=>{
 const t=question(1,"What space?");
 const request=vi.fn().mockResolvedValue(t),read=vi.fn().mockResolvedValue({...detail(t),persisted_venture_id:owner});
 render(<PlannerConversationSurface locale="en" port={makePort(request,read)} hideAmounts={false} sanitizeText={sanitize}/>);
 input("Invented shop");click("cofounder-send-btn");await screen.findByRole("alert");
 expect(screen.queryByTestId("planner-question")).toBeNull();expect(screen.queryByTestId("planner-retry")).toBeNull();expect(request).toHaveBeenCalledOnce();
});

// Exact safe offline projection of the approved dairy fixture's bounded evidence.
const dairyTurn={"version":"founder-planner-ui-v1","turn_id":"turn-pure-offline","case_ref":{"case_id":"plan-pure-offline","snapshot_id":"snap-pure-offline","revision":1,"as_of":"2026-12-28"},"locale":"en","stage":"discover","reply":"Let's understand your existing dairy resale route and cash timing before changing it.","evidence":[{"id":"src-champions_support","status":"reviewed_source","label":"Where to ask for business guidance (Ministry of MSME, RAMP)","source_ref":"champions_support","checked_on":"2026-12-19"},{"id":"src-foscos_food_channel","status":"reviewed_source","label":"Where to check food-business registration (Food Safety and Standards Authority of India)","source_ref":"foscos_food_channel","checked_on":"2026-12-19"},{"id":"src-udyam_portal","status":"reviewed_source","label":"Registering a small business (Ministry of MSME, Udyam)","source_ref":"udyam_portal","checked_on":"2026-12-19"},{"id":"f-authored_utterance","status":"founder_reported","label":"authored utterance: I already run a small dairy resale route in Warangal with Rs 600 opening cash and Rs 300 daily milk purchase due on days 1, 2, and 3. A conditional Rs 900 coll\u2026","source_ref":null,"checked_on":null},{"id":"unk-catchment-1","status":"unknown","label":"PINs in the 506xxx range span the Warangal and Hanumakonda revenue district boundary. Confirm whether your operating address falls under Warangal or Hanumakonda before visiting a\u2026","source_ref":null,"checked_on":null}],"unknowns":["Local buyers, prices and permissions remain unverified."],"interaction":{"kind":"question","id":"q-dairy-context","text":"How do you currently serve customers?"}};

it("accepts canonical dairy's benign evidence ellipses without changing the server turn or skipping companion readback",async()=>{
 const d={...detail(question(1,dairyTurn.interaction.text)),case_ref:dairyTurn.case_ref,latest_turn:dairyTurn,telemetry:[{...detail(question(1,"question")).telemetry[0],turn_id:dairyTurn.turn_id}]};
 const request=vi.fn().mockResolvedValue(dairyTurn),read=vi.fn().mockResolvedValue(d);
 render(<PlannerConversationSurface locale="en" port={makePort(request,read)} hideAmounts={false} sanitizeText={redactFounderText}/>);
 input("I already run a small dairy resale route in Warangal with Rs 600 opening cash and Rs 300 daily milk purchase due on days 1, 2, and 3. A conditional Rs 900 collection is expected on day 4.");
 click("cofounder-send-btn");
 await screen.findByTestId("planner-question");expect(screen.getByTestId("planner-question")).toHaveTextContent(dairyTurn.interaction.text);
 expect(read).toHaveBeenCalledWith(dairyTurn.case_ref.case_id,expect.any(AbortSignal));click("planner-evidence-details");
 for(const e of dairyTurn.evidence)expect(screen.getByText(e.label,{exact:false}).textContent).toContain(e.label);
 expect(dairyTurn.evidence[3].label.endsWith("\u2026")).toBe(true);
 expect(request).toHaveBeenCalledOnce();
});
it("server-display check permits benign NFKC only, never actual sensitive redaction; outgoing input remains strict",()=>{
 for(const label of ["Bounded source…","తెలుగు వివరాలు…","हिंदी जानकारी…","Ａ harmless label"])expect(plannerDisplayTextSafe(label,redactFounderText)).toBe(true);
 for(const label of ["Test ABCDE1234F…","Test 1234 5678 9012…","Test ＡＢＣＤＥ１２３４Ｆ…","Test １２３４ ５６７８ ９０１２…","bad\u202e label","bad\u0000 label"])expect(plannerDisplayTextSafe(label,redactFounderText)).toBe(false);
 const request=vi.fn();render(<PlannerConversationSurface locale="en" port={makePort(request,vi.fn())} hideAmounts={false} sanitizeText={redactFounderText}/>);
 input("Invented label…");click("cofounder-send-btn");expect(request).not.toHaveBeenCalled();
 input("Test ＡＢＣＤＥ１２３４Ｆ");click("cofounder-send-btn");expect(request).not.toHaveBeenCalled();
});
it("sensitive returned evidence is held before companion GET, and companion/reload cannot expose sensitive reply",async()=>{
 const unsafe={...dairyTurn,evidence:[{...dairyTurn.evidence[3],label:"Test ＡＢＣＤＥ１２３４Ｆ…"}]};
 const read=vi.fn(),request=vi.fn().mockResolvedValue(unsafe);
 const app=render(<PlannerConversationSurface locale="en" port={makePort(request,read)} hideAmounts={false} sanitizeText={redactFounderText}/>);
 input("Invented test");click("cofounder-send-btn");await screen.findByRole("alert");expect(read).not.toHaveBeenCalled();expect(screen.queryByTestId("planner-current-turn")).toBeNull();app.unmount();
 const t1=question(1,"What space?"),t2={...question(2,"What next?"),reply:"Test １２３４ ５６７８ ９０１２…"};
 const request2=vi.fn().mockResolvedValueOnce(t1).mockRejectedValueOnce(new PlannerApiHold("stale")),read2=vi.fn().mockResolvedValueOnce(detail(t1)).mockResolvedValueOnce(detail(t2));
 render(<PlannerConversationSurface locale="en" port={makePort(request2,read2)} hideAmounts={false} sanitizeText={redactFounderText}/>);
 input("Invented test");click("cofounder-send-btn");await screen.findByTestId("planner-question");input("A spare room");click("cofounder-send-btn");await screen.findByRole("alert");click("planner-reload-case");await waitFor(()=>expect(read2).toHaveBeenCalledTimes(2));await screen.findByRole("alert");expect(screen.queryByTestId("planner-current-turn")).toBeNull();expect(screen.queryByText(t2.reply)).toBeNull();
});

it("uses only current confirmed entry mode, never model suggestion or inactive case, for planner framing",()=>{
 expect(plannerEntryContext(null)).toBe("neutral");
 expect(plannerEntryContext({...view,entryMode:"discover_skill",suggestedEntryMode:"existing_operator"})).toBe("neutral");
 expect(plannerEntryContext({...view,entryMode:"discover_skill",suggestedEntryMode:"challenge_idea"})).toBe("neutral");
 expect(plannerEntryContext({...view,entryMode:"existing_operator",suggestedEntryMode:"challenge_idea"})).toBe("existing");
 expect(plannerEntryContext({...view,entryMode:"challenge_idea",suggestedEntryMode:"existing_operator"})).toBe("new");
 expect(plannerEntryContext({...view,entryMode:"existing_operator",status:"revoked"})).toBe("neutral");
});
it("roadmap context changes presentation only; preserves exact checked phase statuses, counts and titles",()=>{
 const base=view.roadmap!.phases[0];
 const roadmap={title:"Reviewed option",stale:true,phases:[{...base,key:"target_customers" as const,title:"Exact customer step",status:"reviewed" as const},{...base,key:"pricing" as const,title:"Exact price step",status:"stale" as const},{...base,key:"staged_launch" as const,title:"Exact next step",status:"blocked" as const}]};
 for(const locale of ["en","te","hi"] as const){
  const app=render(<PlannerRoadmapMap roadmap={roadmap} locale={locale} context="neutral"/>);
  const map=screen.getByTestId("planner-roadmap-map"),count=screen.getByTestId("planner-roadmap-count");
  const before=map.getAttribute("aria-label");expect(count).toHaveTextContent("1/3");expect(map.querySelectorAll("i[data-status=reviewed]")).toHaveLength(1);expect(map.querySelectorAll("i[data-status=stale]")).toHaveLength(1);
  app.rerender(<PlannerRoadmapMap roadmap={roadmap} locale={locale} context="existing"/>);expect(map.getAttribute("aria-label")).not.toBe(before);expect(count).toHaveTextContent("1/3");
  expect(map.querySelectorAll("i[data-status=blocked]")).toHaveLength(1);expect(map.getAttribute("aria-label")).toBeTruthy();expect(map.querySelector("[aria-label*='Exact next step']")).not.toBeNull();
  app.rerender(<PlannerRoadmapMap roadmap={roadmap} locale={locale} context="new"/>);expect(count).toHaveTextContent("1/3");expect(map.querySelectorAll("i[data-status=reviewed]")).toHaveLength(1);app.unmount();
 }
});

it.each(["en","te","hi"] as const)("localizes a classified terminal or transient hold in %s without raw provider details",async locale=>{
 const terminal=vi.fn().mockRejectedValue(new PlannerApiHold("uncertain")),transient=vi.fn().mockRejectedValue(new PlannerApiHold("retryable"));
 const app=render(<PlannerConversationSurface locale={locale} port={makePort(terminal,vi.fn())} hideAmounts={false} sanitizeText={sanitize}/>);
 input("Invented context");click("cofounder-send-btn");const held=await screen.findByRole("alert"),heldCopy=held.textContent;expect(heldCopy).toBeTruthy();
 expect(heldCopy).not.toContain("Planner request held");expect(heldCopy).not.toContain("rejection_reason");expect(heldCopy).not.toContain("diagnostics");
 if(locale==="te")expect(heldCopy).toMatch(/[\u0C00-\u0C7F]/u);if(locale==="hi")expect(heldCopy).toMatch(/[\u0900-\u097F]/u);
 expect(screen.queryByTestId("planner-retry")).toBeNull();expect(terminal).toHaveBeenCalledOnce();app.unmount();
 render(<PlannerConversationSurface locale={locale} port={makePort(transient,vi.fn())} hideAmounts={false} sanitizeText={sanitize}/>);
 input("Invented context");click("cofounder-send-btn");await screen.findByRole("alert");expect(screen.getByTestId("planner-retry")).toBeVisible();expect(transient).toHaveBeenCalledOnce();
});
