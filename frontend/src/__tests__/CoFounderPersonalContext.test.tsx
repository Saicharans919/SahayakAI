import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {useState,type ComponentProps} from "react";
import {apiClient} from "../api/client";
import {getTranslations} from "../i18n";
import {CoFounderWorkspace,type CoFounderTurnEntry} from "../screens/CoFounderWorkspace";
import {EMPTY_COFOUNDER_STATE,approvePricing,approveVenture,mergeCoFounderTurnContext,type ApprovedBusinessPlan,type ApprovedProfitCheck} from "../app/coFounderStore";
import {reportedHours,reviewedState} from "../features/cofounder_context/personal-context";
const noop=()=>{},q=(id:string)=>screen.queryByTestId(id),g=(id:string)=>screen.getByTestId(id),click=(id:string)=>fireEvent.click(g(id)),field=(id:string,value:string)=>fireEvent.change(g(id),{target:{value}});
const plan:ApprovedBusinessPlan={businessCategory:"care_repair",offeringName:"Mend handles",unitLabel:"handle",startupCostInr:70,totalSavingsInr:200,householdReserveInr:110,businessLimitInr:90,expectedDailyProfitMinInr:1,expectedDailyProfitMaxInr:2,firstThreeSteps:[],schemes:[],approvedAt:"2030-01-03T02:00:00.000Z"};
const check:ApprovedProfitCheck={id:"fake-check",scenarioName:"A private practice",businessTitle:plan.offeringName,approvedAt:"2030-01-05T12:00:00.000Z",sellingPriceInr:31,unitCostInr:6,unitsPerDay:2,actualProfitInr:50};
type Props=Partial<ComponentProps<typeof CoFounderWorkspace>>;
function Host(props:Props){const [turns,set]=useState<CoFounderTurnEntry[]>([]);return <CoFounderWorkspace language="en" t={getTranslations("en")} silentMode slowVoice={false} hideAmounts={false} authToken="fake-owner-a" practiceMode={false} authenticated
 businessCategory="custom" offeringName="Unapproved input" dailyHours={null} fallbackBusinessLimitInr={9999} fallbackHouseholdReserveInr={199} capitalFirewall={{hydrated:true,businessLimitInr:9999,totalSavingsInr:10000,householdReserveInr:1,spentSoFarInr:0,remainingLimitInr:9999,exceedsBusinessLimit:false}} savedState={EMPTY_COFOUNDER_STATE}
 turns={turns} onTurnsChange={set} onBusinessApproved={noop} onProfitApproved={noop} onMoneyApproved={noop} onSchemesChecked={noop} onOpenAuth={noop} onOpenBillScanner={noop} onOpenMyBusiness={noop} onCaptionUpdate={noop} {...props}/>;}
function confirm(hours:string,state="Andhra Pradesh"){if(!q("personal-context-state"))click("personal-context-open");field("personal-context-state",state);field("personal-context-hours",hours);click("personal-context-confirm");}
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
it("keeps unknown, zero, valid local digits, and unsupported/unknown state distinct",()=>{
 for(const raw of [undefined,null,"",true,NaN,"-1","17",{},Infinity])expect(reportedHours(raw)).toBeNull();expect(reportedHours("०")).toBe(0);expect(reportedHours("౨.౫")).toBe(2.5);
 expect(reviewedState("Kurnool")).toBeNull();expect(reviewedState("other")).toBeNull();expect(reviewedState("Telangana")).toBe("Telangana");
});
it("a typed question survives the hold; no request for unknown, zero, other state, or an unconfirmed edit; sends exactly reviewed facts on a later Send",async()=>{
 const sender=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(new Error("synthetic"));const storage=vi.spyOn(Storage.prototype,"setItem");
 render(<Host savedState={{...EMPTY_COFOUNDER_STATE,state:"Telangana",pincode:"500001",areaType:"metro"}}/>);
 field("cofounder-text-input","Can I test handle repair?");click("cofounder-send-btn");expect(sender).not.toHaveBeenCalled();expect(g("cofounder-text-input")).toHaveValue("Can I test handle repair?");expect(g("personal-context-state")).toHaveValue("");expect(g("personal-context-hours")).toHaveValue("");
 field("personal-context-hours","०");field("personal-context-state","Andhra Pradesh");expect(g("personal-context-confirm")).toBeDisabled();expect(g("personal-context-zero")).toBeVisible();field("personal-context-hours","౨.౫");field("personal-context-state","other");expect(g("personal-context-confirm")).toBeDisabled();field("personal-context-state","Andhra Pradesh");click("personal-context-confirm");expect(sender).not.toHaveBeenCalled();
 click("cofounder-send-btn");await waitFor(()=>expect(sender).toHaveBeenCalledTimes(1));const body=sender.mock.calls[0]![0];expect(body.founder_context).toMatchObject({daily_hours:"2.5",state:"Andhra Pradesh",pincode:null,area_type:null});expect(body.active_business).toMatchObject({title:null,business_key:null,business_category:null,startup_budget_inr:null,total_savings_inr:null,pricing_snapshot:null});expect(storage).not.toHaveBeenCalled();
});
it("a retained Send cannot send a replaced question, replay after a failed send, or undo a fresh correction",async()=>{
 const sender=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(new Error("synthetic"));render(<Host/>);confirm("3");
 const take=()=>{const form=g("cofounder-text-input").closest("form")!;return Reflect.get(form,Object.keys(form).find(k=>k.startsWith("__reactProps$"))!).onSubmit;};
 const run=(cb:(e:{preventDefault:()=>void})=>void)=>act(()=>cb({preventDefault:noop}));
 field("cofounder-text-input","First question");const old=take();field("cofounder-text-input","Corrected question");run(old);expect(sender).not.toHaveBeenCalled();
 const sent=take();run(sent);await waitFor(()=>expect(g("cofounder-text-input")).toHaveValue("Corrected question"));run(sent);expect(sender).toHaveBeenCalledTimes(1);
 field("cofounder-text-input","New question");run(old);run(sent);click("cofounder-send-btn");await waitFor(()=>expect(sender).toHaveBeenCalledTimes(2));expect(sender.mock.calls.map(x=>x[0].message)).toEqual(["Corrected question","New question"]);
});
it("a resolver or curated office describes its lookup, never a confirmed or durable founder location",()=>{
 const result={intent:"clarify",workflow_stage:"S1_IDEA_SETUP",resolved_pincode:"500020",resolved_state:"Telangana",resolved_area_type:"metro",proposal:{office_locator:{source:"curated_verified",pincode:"500020",area_type:"metro"}}} as Parameters<typeof mergeCoFounderTurnContext>[1];
 expect(mergeCoFounderTurnContext(EMPTY_COFOUNDER_STATE,result)).toMatchObject({pincode:null,state:null,areaType:null});
 render(<Host savedState={{...EMPTY_COFOUNDER_STATE,pincode:"500020",state:"Telangana",areaType:"metro"}}/>);
 expect(document.querySelector(".cf-location")).toBeNull();expect(document.body).not.toHaveTextContent("500020");
});
it("an account budget never approves a venture; the same name and a later date cannot associate a different venture’s profit",async()=>{
 const sender=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(new Error("synthetic"));const earlier={...check,ventureAtApproval:"2030-01-02T01:00:00.000Z"};
 const state={...EMPTY_COFOUNDER_STATE,approvedPlan:plan,profitChecks:[earlier,check]};const {rerender}=render(<Host savedState={state}/>);confirm("3","Telangana");field("cofounder-text-input","Check the approved plan");click("cofounder-send-btn");await waitFor(()=>expect(sender).toHaveBeenCalledTimes(1));
 expect(sender.mock.calls[0]![0].active_business).toMatchObject({title:plan.offeringName,business_key:null,business_category:"care_repair",startup_budget_inr:"90",pricing_snapshot:null});
 await waitFor(()=>expect(g("cofounder-send-btn")).toBeEnabled());rerender(<Host savedState={approvePricing(state,check,"remote",plan.approvedAt,false)}/>);click("cofounder-send-btn");
 await waitFor(()=>expect(sender).toHaveBeenCalledTimes(2));expect(sender.mock.calls[1]![0].active_business?.pricing_snapshot).toMatchObject({selling_price_per_unit_inr:31,daily_profit_inr:50});
});
it("editing and removing a location, owner replacement, and hiding retire the prior personal request; no queued automatic send",()=>{
 const sender=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(new Error("synthetic"));const {rerender}=render(<Host/>);confirm("2");field("cofounder-text-input","Only this question");
 const form=g("cofounder-text-input").closest("form")!,key=Object.keys(form).find(k=>k.startsWith("__reactProps$"))!,retained=Reflect.get(form,key).onSubmit;
 click("personal-context-open");field("personal-context-state","Telangana");field("personal-context-state","Andhra Pradesh");act(()=>retained({preventDefault:noop}));expect(sender).not.toHaveBeenCalled();
 click("personal-context-confirm");rerender(<Host authToken="fake-owner-b"/>);expect(q("personal-context-confirmed")).toBeNull();expect(g("cofounder-text-input")).toHaveValue("");
 act(()=>retained({preventDefault:noop}));expect(g("cofounder-text-input")).toHaveValue("");rerender(<Host hideAmounts/>);expect(q("personal-context")).toBeNull();expect(sender).not.toHaveBeenCalled();
});

it.each(["en","te","hi","kn","ta","ml"] as const)("%s starter is an editable question, never a founder fact or an automatic request",async(language)=>{
 const sender=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(Error("synthetic"));render(<Host language={language} t={getTranslations(language)}/>);const own="Can I test my repair offer?";
 for(let i=0;i<5;i++){click("starter-prompt-"+i);expect(g("cofounder-text-input")).toHaveFocus();expect((g("cofounder-text-input") as HTMLInputElement).value).not.toMatch(/[\p{N}₹]/u);expect(sender).not.toHaveBeenCalled();}
 expect(g("personal-context-state")).toHaveValue("");field("cofounder-text-input",own);click("starter-prompt-0");expect(g("cofounder-text-input")).toHaveValue(own);
 confirm("2");expect(sender).not.toHaveBeenCalled();click("cofounder-send-btn");await waitFor(()=>expect(sender).toHaveBeenCalledTimes(1));expect(sender.mock.calls[0]![0].message).toBe(own);expect(sender.mock.calls[0]![0].founder_context).toMatchObject({daily_hours:"2"});
});
it("worked examples stay out of personal context and history, keep an unsent question, and cannot send after owner switch",async()=>{
 const sender=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(Error("synthetic")),applied=vi.spyOn(apiClient,"coFounderApply").mockRejectedValue(Error("synthetic"));const {rerender}=render(<Host/>);
 field("cofounder-text-input","My own question");click("cofounder-examples-open");click("cofounder-example-3");const req=g("cofounder-example-run"),key=Object.keys(req).find(k=>k.startsWith("__reactProps$"))!,stale=Reflect.get(req,key).onClick;
 expect(sender).not.toHaveBeenCalled();expect(g("cofounder-example-review")).toHaveTextContent("example");click("cofounder-example-close");act(()=>stale());expect(sender).not.toHaveBeenCalled();expect(g("cofounder-text-input")).toHaveValue("My own question");
 click("cofounder-example-3");click("cofounder-example-run");await waitFor(()=>expect(sender).toHaveBeenCalledTimes(1));expect(sender.mock.calls[0]![0]).toMatchObject({history:[],message:expect.stringContaining("example")});expect(sender.mock.calls[0]![0].founder_context).toBeUndefined();expect(sender.mock.calls[0]![0].active_business).toBeUndefined();expect(sender.mock.calls[0]![2]).toBeUndefined();
 expect(g("cofounder-text-input")).toHaveValue("My own question");expect(applied).not.toHaveBeenCalled();rerender(<Host authToken="fake-owner-b"/>);act(()=>stale());expect(g("cofounder-text-input")).toHaveValue("");expect(sender).toHaveBeenCalledTimes(1);
});

it("a returned sample is read-only; following it with a personal question sends neither sample history nor sample price",async()=>{
 const sender=vi.spyOn(apiClient,"coFounderStream").mockResolvedValueOnce({turn:{turn_id:"sample-output",intent:"explore_business",workflow_stage:"S1_IDEA_SETUP",assistant_reply:"A worked example.",spoken_reply:"A worked example.",next_suggestions:["Save the example"],proposal:{proposal_id:"sample-action",intent:"explore_business",title:"Training example",summary:"Sample only",can_approve:true,business_options:[],schemes:[],clarify_options:[],money_drafts:[]}},proposals:[],founder_case:null,error:null} as never).mockRejectedValueOnce(Error("synthetic"));
 const submit=vi.spyOn(apiClient,"coFounderApply").mockRejectedValue(Error("not expected")),approved=vi.fn(),scanner=vi.fn(),records=vi.fn(),resolved=vi.fn();
 render(<Host onBusinessApproved={approved} onResolvedContext={resolved} onOpenBillScanner={scanner} onOpenMyBusiness={records}/>);confirm("2");field("cofounder-text-input","Can I test alterations?");
 click("cofounder-examples-open");click("cofounder-example-0");const oldButton=g("cofounder-example-run"),key=Object.keys(oldButton).find(k=>k.startsWith("__reactProps$"))!,old=Reflect.get(oldButton,key).onClick;
 click("cofounder-examples-open");click("cofounder-examples-open");act(()=>old());expect(sender).not.toHaveBeenCalled();
 click("cofounder-example-0");click("cofounder-example-run");expect(await screen.findByTestId("cofounder-example-result")).toBeVisible();
 expect(g("cofounder-example-result").querySelector("button, input, a")).toBeNull();expect(q("next-suggestion-0")).toBeNull();expect(q("proposal-approve-btn")).toBeNull();
 expect(g("cofounder-text-input")).toHaveValue("Can I test alterations?");expect(resolved).not.toHaveBeenCalled();click("cofounder-send-btn");await waitFor(()=>expect(sender).toHaveBeenCalledTimes(2));expect(sender.mock.calls[1]![0]).toMatchObject({message:"Can I test alterations?",history:[]});expect(submit).not.toHaveBeenCalled();expect(approved).not.toHaveBeenCalled();expect(scanner).not.toHaveBeenCalled();expect(records).not.toHaveBeenCalled();
});

const returned=(id:string,intent:string,suggestions:unknown[]):CoFounderTurnEntry=>({turn:{turn_id:id,intent,workflow_stage:"S1_IDEA_SETUP",assistant_reply:"Here are possible checks.",spoken_reply:"Here are possible checks.",next_suggestions:suggestions,proposal:null},userText:"What should I check?",status:"pending"} as CoFounderTurnEntry);
function oldClick(id:string){const el=g(id),key=Object.keys(el).find(k=>k.startsWith("__reactProps$"))!;return Reflect.get(el,key).onClick;}
it.each(["en","te","hi"] as const)("%s proposed sale is only a reference: editing and deliberate Send, not a record action",async language=>{
 const send=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(Error("synthetic")),save=vi.spyOn(apiClient,"coFounderApply").mockRejectedValue(Error("not expected"));
 const reference="Record a sale of ₹120",rows=[returned("sample-turn","record_money",[reference,null,"OTP: 567321","a@b.test","https://example.invalid/x","ID: 123456","Bank account 123456"])];
 render(<Host language={language} t={getTranslations(language)} turns={rows}/>);confirm("2");click("next-suggestion-0");
 expect(q("next-suggestion-1")).toBeNull();expect(document.body).not.toHaveTextContent("123456");expect(document.body).not.toHaveTextContent("567321");expect(g("cofounder-followup-review")).toHaveTextContent(reference);const proposed=(g("cofounder-text-input") as HTMLInputElement).value;
 expect(proposed).not.toContain("120");expect(proposed).not.toBe(reference);expect(proposed).not.toEqual("");expect(send).not.toHaveBeenCalled();expect(save).not.toHaveBeenCalled();
 field("cofounder-text-input","I want to verify the buyer's note.");click("next-suggestion-0");expect(g("cofounder-text-input")).toHaveValue("I want to verify the buyer's note.");
 click("cofounder-send-btn");await waitFor(()=>expect(send).toHaveBeenCalledTimes(1));expect(send.mock.calls[0]![0].message).toBe("I want to verify the buyer's note.");expect(JSON.stringify(send.mock.calls[0]![0])).not.toContain(reference);expect(save).not.toHaveBeenCalled();
});
it("a retained scheme turn without a proposal still cannot offer a historical application or grant as a suggested action",()=>{
 const one=[returned("a","check_schemes",["Apply now for the historical grant."])];
 render(<Host turns={one}/>);expect(q("next-suggestion-0")).toBeNull();
 expect(document.body).not.toHaveTextContent("Apply now for the historical grant.");
});
it("a changed response retires old suggestions and generated drafts; an owner's own question remains",()=>{
 const send=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(Error("unexpected"));const one=[returned("a","explore_business",["Which tools do I already have?"])],two=[returned("b","record_money",["Record a sale."])];
 const {rerender}=render(<Host turns={one}/>);click("next-suggestion-0");const old=oldClick("next-suggestion-0");expect(g("cofounder-text-input")).not.toHaveValue("");
 rerender(<Host turns={two}/>);act(()=>old());expect(g("cofounder-text-input")).toHaveValue("");expect(q("cofounder-followup-review")).toBeNull();
 field("cofounder-text-input","My typed question");click("next-suggestion-0");rerender(<Host turns={one}/>);expect(g("cofounder-text-input")).toHaveValue("My typed question");expect(q("cofounder-followup-review")).toBeNull();expect(send).not.toHaveBeenCalled();
});
it("notebook stages suggest ordinary questions and don't egress or erase a typed question even when context was confirmed",()=>{
 const send=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(Error("unexpected"));render(<Host/>);confirm("2");const open=()=>fireEvent.click(g("cofounder-workspace").querySelector('button[aria-haspopup="dialog"]')!);
 open();const old=oldClick("cofounder-notebook-step-4");click("cofounder-notebook-step-4");
 expect(g("cofounder-text-input")).toHaveValue("What should I verify before recording a sale, expense or payment?");expect(send).not.toHaveBeenCalled();field("cofounder-text-input","My specific question");act(()=>old());open();click("cofounder-notebook-step-2");
 expect(g("cofounder-text-input")).toHaveValue("My specific question");expect(send).not.toHaveBeenCalled();
});


it("keeps checked state and hours through successful first and second turns despite profile and unapproved idea enrichment",async()=>{
 const unsafe="LEGACY_GRANT pay a fee and apply for MUDRA now.";
 const safe="Ask nearby buyers what tea they prefer.";
 const response=(id:string)=>({turn:{turn_id:id,intent:"clarify",workflow_stage:"S1_IDEA_SETUP",assistant_reply:id==="tea-1"?safe+" "+unsafe:safe,spoken_reply:id==="tea-1"?unsafe:safe,next_suggestions:[],proposal:id==="tea-1"?{proposal_id:"tea-check",intent:"clarify",title:"Business question",summary:safe,can_approve:false,clarify_options:[]}:null},proposals:id==="tea-1"?[{proposal_id:"legacy-scheme",intent:"check_schemes",title:unsafe,summary:unsafe,can_approve:false,schemes:[]}]:[],founder_case:null,error:null}) as never;
 const sender=vi.spyOn(apiClient,"coFounderStream").mockResolvedValueOnce(response("tea-1")).mockResolvedValueOnce(response("tea-2")).mockResolvedValueOnce(response("tea-3"));
 const host=render(<Host/>);confirm("4");field("cofounder-text-input","I want to start a tea stall in Kurnool.");
 host.rerender(<Host offeringName="Unapproved tea idea" businessCategory="food" dailyHours={6}/>);expect(g("cofounder-text-input")).toHaveValue("I want to start a tea stall in Kurnool.");expect(g("personal-context-confirmed")).toHaveTextContent("4");expect(sender).not.toHaveBeenCalled();
 click("cofounder-send-btn");await screen.findByTestId("cofounder-assistant-reply");
 expect(g("personal-context-confirmed")).toHaveTextContent("Andhra Pradesh");expect(g("personal-context-confirmed")).toHaveTextContent("4");
 host.rerender(<Host offeringName="Tea stall" businessCategory="food" dailyHours={5} savedState={{...EMPTY_COFOUNDER_STATE,state:"Telangana"}}/>);
 expect(g("personal-context-confirmed")).toHaveTextContent("Andhra Pradesh");expect(g("personal-context-confirmed")).toHaveTextContent("4");
 field("cofounder-text-input","What should I check first?");click("cofounder-send-btn");await waitFor(()=>expect(sender).toHaveBeenCalledTimes(2));await waitFor(()=>expect(g("cofounder-assistant-reply").closest("article")).toHaveTextContent("What should I check first?")); // Earlier replies remain intentionally collapsed.
 expect(sender.mock.calls[1]![0].founder_context).toMatchObject({state:"Andhra Pradesh",daily_hours:"4",area_type:null,pincode:null});
 expect(sender.mock.calls[1]![0].history).toEqual(expect.arrayContaining([{role:"user",text:"I want to start a tea stall in Kurnool."},expect.objectContaining({role:"assistant",text:"Ask nearby buyers what tea they prefer."})]));
 expect(JSON.stringify(sender.mock.calls[1]![0].history)).not.toContain(unsafe);
 const earlier=screen.getByText("Earlier steps").closest("details")!;fireEvent.click(screen.getByText("Earlier steps"));await waitFor(()=>expect(earlier).toHaveAttribute("open"));
 await waitFor(()=>expect(earlier).toHaveTextContent("I want to start a tea stall in Kurnool."));expect(earlier).toHaveTextContent(safe);expect(earlier).not.toHaveTextContent(unsafe);
 click("personal-context-open");field("personal-context-hours","3");field("personal-context-state","Telangana");field("cofounder-text-input","Check my revised time.");click("cofounder-send-btn");expect(sender).toHaveBeenCalledTimes(2);
 click("personal-context-confirm");expect(sender).toHaveBeenCalledTimes(2);click("cofounder-send-btn");await waitFor(()=>expect(sender).toHaveBeenCalledTimes(3));expect(sender.mock.calls[2]![0].founder_context).toMatchObject({state:"Telangana",daily_hours:"3"});
 await waitFor(()=>expect(screen.getAllByTestId("cofounder-assistant-reply").at(-1)?.closest("article")).toHaveTextContent("Check my revised time."));
 field("cofounder-text-input","Unsent next question.");host.rerender(<Host offeringName="Tea stall" businessCategory="food" dailyHours={5} language="te" t={getTranslations("te")}/>);expect(q("personal-context-confirmed")).toBeNull();expect(g("cofounder-text-input")).toHaveValue("");
 confirm("2");field("cofounder-text-input","Unsent question from this owner.");host.rerender(<Host authToken="fake-owner-b" offeringName="Tea stall" businessCategory="food" dailyHours={5} language="te" t={getTranslations("te")}/>);expect(g("cofounder-text-input")).toHaveValue("");expect(q("personal-context-confirmed")).toBeNull();expect(sender).toHaveBeenCalledTimes(3);
});


it.each([
 {name:"exact",total:"5000.00",reserve:"3000.00",limit:"2000.00",accepted:true},
 {name:"lower authoritative limit",total:"5000.00",reserve:"3000.00",limit:"1500.00",accepted:true},
 {name:"zero authoritative limit",total:"5000.00",reserve:"3000.00",limit:"0.00",accepted:true},
 {name:"missing durable case",total:"5000.00",reserve:"3000.00",limit:"2000.00",accepted:false},
 {name:"wrong case revision",total:"5000.00",reserve:"3000.00",limit:"2000.00",accepted:false},
 {name:"missing total",total:undefined,reserve:"3000.00",limit:"2000.00",accepted:false},
 {name:"missing reserve",total:"5000.00",reserve:undefined,limit:"2000.00",accepted:false},
 {name:"wrong total",total:"6000.00",reserve:"3000.00",limit:"2000.00",accepted:false},
 {name:"wrong reserve",total:"5000.00",reserve:"2000.00",limit:"2000.00",accepted:false},
 {name:"higher unsafe limit",total:"5000.00",reserve:"3000.00",limit:"5000.00",accepted:false},
 {name:"missing limit",total:"5000.00",reserve:"3000.00",limit:undefined,accepted:false},
 {name:"negative limit",total:"5000.00",reserve:"3000.00",limit:"-1.00",accepted:false},
 {name:"noncanonical limit",total:"5000.00",reserve:"3000.00",limit:"2e3",accepted:false},
])("admits business setup receipt only when exact founder money is echoed ($name)",async({name,total,reserve,limit,accepted})=>{
 const idea={turn_id:"tea-plan",intent:"explore_business",workflow_stage:"S1_IDEA_SETUP",assistant_reply:"Check tea demand first.",spoken_reply:"Check tea demand first.",next_suggestions:[],proposal:{proposal_id:"tea-setup",intent:"explore_business",title:"Tea stall plan",summary:"Check tea demand first.",can_approve:true,business_options:[{option_id:"tea",title:"Tea stall",why_it_fits:"Check nearby buyers",business_category:"food",economic_archetype:"make_to_order",unit_label:"cup",startup_cost_inr:"1000.00",expected_daily_profit_min_inr:"0",expected_daily_profit_max_inr:"0",recommended_business_budget_inr:"4000.00",recommended_home_reserve_inr:"6000.00",recommended_total_savings_inr:"10000.00",suggested_daily_units:1,suggested_price_inr:"1",suggested_unit_cost_inr:"1",first_three_steps:["Ask nearby buyers"],schemes:[]}],schemes:[],clarify_options:[],money_drafts:[]}};
 vi.spyOn(apiClient,"coFounderStream").mockResolvedValue({turn:idea,proposals:[idea.proposal],founder_case:null,error:null} as never);
 const apply=vi.spyOn(apiClient,"coFounderApply").mockResolvedValue({applied:true,apply_type:"business_setup",persisted_remotely:true,total_savings_inr:total,household_reserve_inr:reserve,business_limit_inr:limit,message:"Saved",capital_reserve_warning:false,over_limit_by_inr:"0.00",venture_id:name==="missing durable case"?null:"a1000000-0000-4000-8000-000000000099",venture_case_revision:name==="wrong case revision"?2:1} as never);
 const approved=vi.fn();render(<Host onBusinessApproved={approved}/>);confirm("4");field("cofounder-text-input","I want a tea stall in Kurnool.");click("cofounder-send-btn");
 await screen.findByTestId("proposal-card-explore_business");
 // The integrated card has mandatory inputs; the isolated pre-card fixture still requires opening its disclosure.
 if(q("proposal-edit-toggle"))click("proposal-edit-toggle");else{expect(g("proposal-edit-savings")).toHaveValue("");expect(g("proposal-edit-reserve")).toHaveValue("");expect(g("proposal-approve-btn")).toBeDisabled()}
 expect(g("proposal-edit-savings")).toBeVisible();field("proposal-edit-biz-name","My tea stall");field("proposal-edit-savings","5000");field("proposal-edit-reserve","3000");click("proposal-approve-btn");
 await waitFor(()=>expect(apply).toHaveBeenCalledTimes(1));expect(apply.mock.calls[0]![0].business_setup).toMatchObject({total_savings_inr:"5000",household_reserve_inr:"3000",venture_operation_id:expect.stringMatching(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i)});
 if(accepted){await screen.findByTestId("proposal-saved-badge");expect(approved).toHaveBeenCalledOnce();expect(approved).toHaveBeenCalledWith(expect.objectContaining({totalSavingsInr:5000,householdReserveInr:3000,businessLimitInr:Number(limit),ventureId:"a1000000-0000-4000-8000-000000000099"}),"remote");}
 else{await screen.findByTestId("proposal-save-unknown");expect(approved).not.toHaveBeenCalled();expect(q("proposal-approve-btn")).toBeNull();expect(q("proposal-saved-badge")).toBeNull();}
});


it("keeps Telugu AP and six hours through the founder's exact first approved setup and four further sends, then retires on a different venture",async()=>{
 const opener="నేను కర్నూలులో టీ స్టాల్ పెట్టాలనుకుంటున్నాను. నా దగ్గర మొత్తం ₹5000 ఉన్నాయి. ఎలా మొదలుపెట్టాలి?";
 const idea={turn_id:"first-tea",intent:"explore_business",workflow_stage:"S1_IDEA_SETUP",assistant_reply:"ముందు దగ్గరలో కొనేవారి ఆసక్తి అడిగి చూడండి.",spoken_reply:"ముందు దగ్గరలో కొనేవారి ఆసక్తి అడిగి చూడండి.",next_suggestions:[],proposal:{proposal_id:"tea-setup-first",intent:"explore_business",title:"టీ స్టాల్ ఆలోచన",summary:"ముందు కొనేవారి ఆసక్తి చూడండి.",can_approve:true,business_options:[{option_id:"tea-first",title:"టీ స్టాల్",why_it_fits:"దగ్గరలో కొనేవారి ఆసక్తి అడగండి.",business_category:"food",economic_archetype:"make_to_order",unit_label:"కప్పు",startup_cost_inr:"1000.00",expected_daily_profit_min_inr:"0",expected_daily_profit_max_inr:"0",recommended_business_budget_inr:"4000.00",recommended_home_reserve_inr:"6000.00",recommended_total_savings_inr:"10000.00",suggested_daily_units:1,suggested_price_inr:"1",suggested_unit_cost_inr:"1",first_three_steps:["కొనేవారిని అడగండి"],schemes:[]}],schemes:[],clarify_options:[],money_drafts:[]}};
 const send=vi.spyOn(apiClient,"coFounderStream").mockResolvedValueOnce({turn:idea,proposals:[idea.proposal],founder_case:null,error:null} as never);
 for(let n=2;n<=5;n++)send.mockResolvedValueOnce({turn:{turn_id:"tea-"+n,intent:"clarify",workflow_stage:"S1_IDEA_SETUP",assistant_reply:"ముందు ఖర్చులు చూసుకోండి.",spoken_reply:"ముందు ఖర్చులు చూసుకోండి.",next_suggestions:[],proposal:null},proposals:[],founder_case:null,error:null} as never);
 const apply=vi.spyOn(apiClient,"coFounderApply").mockResolvedValue({applied:true,apply_type:"business_setup",persisted_remotely:true,total_savings_inr:"5000.00",household_reserve_inr:"3000.00",business_limit_inr:"2000.00",message:"Saved",capital_reserve_warning:false,over_limit_by_inr:"0.00",venture_id:"a1000000-0000-4000-8000-000000000099",venture_case_revision:1} as never);
 const linked=vi.fn(),generic=vi.fn();
 function RealApprovalHost({different}:{different?:ApprovedBusinessPlan}){
  const [state,set]=useState(EMPTY_COFOUNDER_STATE);
  return <Host language="te" t={getTranslations("te")} savedState={different?{...state,approvedPlan:different}:state} onBusinessApproved={(p,source)=>set(prev=>approveVenture(prev,p,source,false))} onOpenLinkedBusiness={linked} onOpenMyBusiness={generic}/>;
 }
 const host=render(<RealApprovalHost/>);confirm("6","Andhra Pradesh");field("cofounder-text-input",opener);click("cofounder-send-btn");
 await screen.findByTestId("proposal-card-explore_business");if(q("proposal-edit-toggle"))click("proposal-edit-toggle");
 field("proposal-edit-biz-name","కర్నూలు టీ స్టాల్");field("proposal-edit-savings","5000");field("proposal-edit-reserve","3000");click("proposal-approve-btn");
 await screen.findByTestId("proposal-saved-badge");expect(apply).toHaveBeenCalledOnce();click("proposal-view-business-btn");expect(linked).toHaveBeenCalledWith("a1000000-0000-4000-8000-000000000099");expect(generic).not.toHaveBeenCalled();
 expect(g("personal-context-confirmed")).toHaveTextContent("ఆంధ్రప్రదేశ్");expect(g("personal-context-confirmed")).toHaveTextContent("6");
 for(const [i,question] of ["మొదట ఏం చేయాలి?","పాలు ఎంత అవసరం?","కొనేవారు ఎక్కడ దొరుకుతారు?","రోజు ఖర్చులు ఎలా రాయాలి?"].entries()){
  field("cofounder-text-input",question);click("cofounder-send-btn");await waitFor(()=>expect(send).toHaveBeenCalledTimes(i+2));await waitFor(()=>expect(g("cofounder-assistant-reply").closest("article")).toHaveTextContent(question));
  expect(send.mock.calls[i+1]![0].founder_context).toMatchObject({state:"Andhra Pradesh",daily_hours:"6",total_savings_inr:"5000",household_reserve_inr:"3000",business_limit_inr:"2000"});
  expect(g("personal-context-confirmed")).toHaveTextContent("ఆంధ్రప్రదేశ్");expect(q("personal-context-state")).toBeNull();
 }
 host.rerender(<RealApprovalHost different={{...plan,approvedAt:"2030-01-04T02:00:00.000Z"}}/>);
 expect(q("personal-context-confirmed")).toBeNull();expect(send).toHaveBeenCalledTimes(5);
 fireEvent.click(screen.getByText("ఇంతకుముందు మాట్లాడినవి"));await screen.findByTestId("proposal-view-business-btn");click("proposal-view-business-btn");expect(linked).toHaveBeenCalledTimes(2);expect(linked.mock.calls[1]![0]).toBe("a1000000-0000-4000-8000-000000000099");expect(generic).not.toHaveBeenCalled();
});


it("does not open the latest unrelated plan from an old unlinked or unverified durable setup card",()=>{
 const old={...returned("unlinked","explore_business",[]),status:"approved",linkedVentureId:null,turn:{...returned("unlinked","explore_business",[]).turn,proposal:{proposal_id:"unlinked-card",intent:"explore_business",title:"Earlier tea business",summary:"Earlier plan",can_approve:false,business_options:[]}}} as CoFounderTurnEntry;
 const linked=vi.fn(),generic=vi.fn(),receipt=vi.fn();
 render(<Host turns={[old]} savedState={{...EMPTY_COFOUNDER_STATE,approvedPlan:{...plan,ventureId:"b1000000-0000-4000-8000-000000000099"}}} onOpenLinkedBusiness={linked} onOpenMyBusiness={generic} onOpenReceipt={receipt}/>);
 click("proposal-view-business-btn");expect(screen.getByRole("alert")).toHaveTextContent("Open saved businesses and choose this plan");
 expect(linked).not.toHaveBeenCalled();expect(generic).not.toHaveBeenCalled();expect(receipt).not.toHaveBeenCalled();
});
