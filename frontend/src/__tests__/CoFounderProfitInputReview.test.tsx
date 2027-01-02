import {type ComponentProps,useState} from "react";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {ApiError,apiClient,type CoFounderProfitProposal} from "../api/client";
import {EMPTY_COFOUNDER_STATE} from "../app/coFounderStore";
import {CoFounderWorkspace,type CoFounderTurnEntry} from "../screens/CoFounderWorkspace";
import {getTranslations,type Language} from "../i18n";
import {initialProfitDraft,readProfitDraft,sameProfitInputs} from "../features/cofounder_context/profit-inputs";

const plan={scenario_name:"Handle repair",unit_label:"repair",business_category:"custom",economic_archetype:"service",selling_price_per_unit_inr:"111.00",unit_cost_inr:"0.00",units_per_day:2,founder_hours_per_day:"4.00",fixed_daily_overhead_inr:"0",wastage_percent:"0",actual_profit_inr:"222",cash_on_hand_inr:"9300",hourly_earnings_inr:"55.50",shocked_plus_20_profit_inr:"222",explanation:"Original detail"} as unknown as CoFounderProfitProposal;
const noop=()=>{};
const start=():CoFounderTurnEntry=>({userText:"my example",status:"pending",turn:{turn_id:"profit-turn",assistant_reply:"Spend 9300 of available cash",spoken_reply:"Spend 9300",next_suggestions:["Spend 9300 today"],language_code:"en",resolved_area_type:"metro",intent:"plan_profit",workflow_stage:"S2_PRICING_FEES",completed_stages:[],transcript:"",provider:"fixture",proposal:{proposal_id:"profit-proposal",title:"Profit plan",summary:"Original detail",can_approve:true,intent:"plan_profit",profit_plan:plan}}} as CoFounderTurnEntry);
function Host({language="en",...extra}:Partial<ComponentProps<typeof CoFounderWorkspace>>){
 const [turns,setTurns]=useState([start()]);
 return <CoFounderWorkspace t={getTranslations(language)} language={language} silentMode slowVoice={false} hideAmounts={false} authToken="fake-a" practiceMode={false} authenticated businessCategory="custom" offeringName="" dailyHours={null} capitalFirewall={null} fallbackBusinessLimitInr={0} fallbackHouseholdReserveInr={0} savedState={EMPTY_COFOUNDER_STATE} turns={turns} onTurnsChange={setTurns} onBusinessApproved={noop} onProfitApproved={noop} onMoneyApproved={noop} onSchemesChecked={noop} onOpenAuth={noop} onOpenBillScanner={noop} onOpenMyBusiness={noop} onCaptionUpdate={noop} {...extra}/>;
}
const get=(s:string)=>screen.getByTestId(s),query=(s:string)=>screen.queryByTestId(s),edit=(k:string,v:string)=>fireEvent.change(get("proposal-edit-"+k),{target:{value:v}}),press=(s:string)=>fireEvent.click(get(s));
const handler=(s:string)=>{const el=get(s);return Reflect.get(el,Object.keys(el).find(k=>k.startsWith("__reactProps$"))!).onClick;};
const apply=()=>vi.spyOn(apiClient,"coFounderApply").mockResolvedValue({applied:true,apply_type:"profit_plan",persisted_remotely:true,actual_profit_inr:"222.00",scenario_id:"fake-result",message:"saved"} as Awaited<ReturnType<typeof apiClient.coFounderApply>>);
afterEach(()=>{cleanup();vi.restoreAllMocks();});
describe("founder-reviewed profit assumptions",()=>{
 it("never maps a missing response field to a known assumption",()=>{
 const unreviewed=initialProfitDraft(plan);expect(unreviewed.cost).toBe("");expect(readProfitDraft(unreviewed)).toBeNull();
 const d={...unreviewed,cost:"0"};
 const reviewed=readProfitDraft({...d,hours:"०",overhead:"౦",waste:"0"});expect(reviewed).toMatchObject({founderHoursPerDay:"0",fixedDailyOverheadInr:"0",wastagePercent:"0"});expect(sameProfitInputs(plan,reviewed!)).toBe(false);
 for(const [key,value] of [["hours","25"],["waste","101"],["overhead","-1"],["units","2.2"],["price","1e3"],["cost","0.004"]])expect(readProfitDraft({...d,hours:"2",overhead:"0",waste:"0",[key!]:value})).toBeNull();
 });
 it("holds mixed script in a reviewed numeric field without treating distinct single-script fields as mixed",()=>{
 const d={...initialProfitDraft(plan),cost:"0",hours:"०",overhead:"౦",waste:"0"};
 expect(readProfitDraft(d)).not.toBeNull();
 for(const raw of ["३0౦0","౩౦౦०","१३.25"])expect(readProfitDraft({...d,price:raw})).toBeNull();
 });
 it.each(["en","te","hi"] as Language[])("in %s, no save until six visible facts are reviewed; exact current values, not original defaults, go to the mock",async language=>{
 const post=apply(),done=vi.fn();render(<Host language={language} onProfitApproved={done}/>);
 expect(document.body).not.toHaveTextContent("9300");expect(query("next-suggestion-0")).toBeNull();expect(query("proposal-profit-value")).toBeNull();expect(query("proposal-approve-btn")).toBeNull();expect(get("proposal-review-profit")).toBeDisabled();
 edit("cost","0");edit("hours","౨.౫");edit("overhead","०");edit("waste","౬");expect(post).not.toHaveBeenCalled();press("proposal-review-profit");expect(post).not.toHaveBeenCalled();press("proposal-approve-btn");
 await waitFor(()=>expect(done).toHaveBeenCalledTimes(1));expect(post).toHaveBeenCalledTimes(1);expect(post.mock.calls[0]![0].profit_plan).toMatchObject({selling_price_per_unit_inr:"111",unit_cost_inr:"0",units_per_day:2,founder_hours_per_day:"2.5",fixed_daily_overhead_inr:"0",wastage_percent:"6"});
 expect(done.mock.calls[0]![0]).not.toHaveProperty("cashOnHandInr");expect(done.mock.calls[0]![0]).not.toHaveProperty("hourlyEarningsInr");expect(get("proposal-profit-value")).toHaveTextContent("222");expect(screen.queryByText("Original detail")).toBeNull();
 });
 it.each(["rejected","unknown"] as const)("a %s outcome never reports success; only a verified rejection permits newly reviewed terms",async mode=>{
 const post=apply().mockRejectedValueOnce(mode==="unknown"?new Error("lost reply"):new ApiError("rejected",422));const done=vi.fn();render(<Host onProfitApproved={done}/>);
 edit("cost","0");edit("hours","4");edit("overhead","0");edit("waste","0");press("proposal-review-profit");const old=handler("proposal-approve-btn");press("proposal-approve-btn");
 if(mode==="unknown"){await screen.findByTestId("proposal-save-unknown");expect(query("proposal-profit-input-review")).toBeNull();act(()=>old());expect(post).toHaveBeenCalledTimes(1);expect(done).not.toHaveBeenCalled();}
 else{await waitFor(()=>expect(get("proposal-edit-hours")).toHaveValue(""));act(()=>old());expect(post).toHaveBeenCalledTimes(1);edit("cost","0");edit("hours","0");edit("overhead","3.50");edit("waste","0");press("proposal-review-profit");press("proposal-approve-btn");await waitFor(()=>expect(done).toHaveBeenCalledTimes(1));
 const [first,second]=post.mock.calls.map(x=>x[0].profit_plan!);expect(second?.operation_id).not.toBe(first?.operation_id);expect(second?.founder_hours_per_day).toBe("0");}
 });
 it("blocks retained Save after edit/undo, same-batch review edits and Hide; a new single-use review saves once",async()=>{
 const post=apply();const v=render(<Host/>);edit("cost","0");edit("hours","3");edit("overhead","0");edit("waste","0");press("proposal-review-profit");const old=handler("proposal-approve-btn");
 press("proposal-edit-toggle");edit("cost","0");edit("hours","5");edit("cost","0");edit("hours","3");act(()=>old());expect(post).not.toHaveBeenCalled();press("proposal-review-profit");
 const beforeMask=handler("proposal-approve-btn");v.rerender(<Host hideAmounts/>);act(()=>beforeMask());expect(post).not.toHaveBeenCalled();expect(query("proposal-profit-input-review")).toBeNull();
 v.rerender(<Host/>);expect(get("proposal-edit-hours")).toHaveValue("");edit("cost","0");edit("hours","4");edit("overhead","0");edit("waste","0");press("proposal-review-profit");
 const current=handler("proposal-approve-btn");act(()=>{old();beforeMask();current();current();});await waitFor(()=>expect(get("proposal-saved-badge")).toBeVisible());expect(post).toHaveBeenCalledTimes(1);
 });
});


it("shows the exact conditional tea contribution before unknown daily costs and waste without claiming net profit or saving",()=>{
 const row=start();row.turn.proposal={...row.turn.proposal!,profit_plan:{...plan,selling_price_per_unit_inr:"10.00",unit_cost_inr:"4.00",units_per_day:80,founder_hours_per_day:"6.00",actual_profit_inr:"480.00"}};
 const post=apply();render(<Host language="te" turns={[row]}/>);
 expect(get("proposal-profit-gross-preview")).toHaveTextContent("₹480");expect(get("proposal-profit-gross-preview")).toHaveTextContent("ఇది తుది లాభం కాదు");
 for(const key of ["hours","overhead","waste"])expect(get("proposal-edit-"+key)).toHaveValue("");
 expect(get("proposal-review-profit")).toBeDisabled();expect(query("proposal-profit-value")).toBeNull();expect(query("proposal-approve-btn")).toBeNull();expect(post).not.toHaveBeenCalled();
 edit("cost","12");expect(get("proposal-profit-gross-preview")).toHaveTextContent("−₹160");
 edit("cost","३0౦0");expect(query("proposal-profit-gross-preview")).toBeNull();expect(get("proposal-review-profit")).toBeDisabled();
 edit("cost","4");expect(get("proposal-profit-gross-preview")).toHaveTextContent("₹480");expect(post).not.toHaveBeenCalled();
});
