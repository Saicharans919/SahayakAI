import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {F03MoneyShell} from "../features/f03_money";
import {factorValues,type FactorDraft} from "../features/f03_money/scenario-factors";
import {getTranslations,type Language} from "../i18n";
import {FALLBACK_DOMAIN_PACKS} from "../i18n/domainPacksFallback";
import {VoiceFieldProvider} from "../voice/VoiceFieldContext";
import {openAuthoredProfit,fixtureProfile} from "./fixtures/openAuthoredProfit";
const api=vi.hoisted(()=>({preview:vi.fn(),save:vi.fn(),overscope:vi.fn(),profile:vi.fn()}));
vi.mock("../app/SessionProvider",()=>({useSession:()=>({phase:"authenticated",authToken:"test-token",founderId:"fixture-owner",hydrating:false,practiceMode:false,hideAmounts:false,generation:8,selectLanguage:()=>{}})}));
vi.mock("../api/client",async load=>{const real=await load<typeof import("../api/client")>();const forbidden=Object.fromEntries(Object.keys(real.apiClient).map(k=>[k,()=>{api.overscope(k);throw Error("unexpected side effect");}]));return {...real,apiClient:{...forbidden,getReviewedProfileBasis:api.profile,previewWhatIf:api.preview,runWhatIf:api.save,listFinancialScenarios:async()=>[]}};});
const response={saved:false,review_key:"a".repeat(64),business_category:"food",economic_archetype:"make_to_order",unit_label:"meal",fulfilled_units:7,effective_unit_ingredient_cost_inr:"84.00",revenue_inr:"700.00",total_operating_cost_inr:"800.00",actual_profit_inr:"-100.00",cash_on_hand_inr:"-70.00",shocked_plus_20_profit_inr:"-180.00",customer_advances_liability_inr:"10.00",credit_receivables_inr:"20.00",supplier_credit_payable_inr:"40.00",owner_draw_inr:"0",working_capital_needed_inr:"600.00",explanation_en:"Example",explanation_te:"Example",explanation_hi:"Example",capacity_cap_exceeded:false,exceeds_business_limit:false,hourly_earnings_inr:"-25.00",unit_contribution_margin_inr:"16.00",estimated_monthly_profit_inr:"-2500.00",zero_hour_guard_triggered:false};
const g=(part:string)=>screen.getByTestId("f03-"+part), q=(part:string)=>screen.queryByTestId("f03-"+part),click=(part:string)=>fireEvent.click(g(part)),field=(part:string,value:string)=>fireEvent.change(g(part),{target:{value}});
const node=(language:Language="en",hideAmounts=false)=><VoiceFieldProvider><F03MoneyShell language={language} t={getTranslations(language)} silentMode hideAmounts={hideAmounts} authToken="test-token" domainPack={FALLBACK_DOMAIN_PACKS[0]!} sliceFlags={{ENABLE_TEACH_BACK:false}} businessLimitInr={0} dailyHours={0} onCaptionUpdate={()=>{}}/></VoiceFieldProvider>;
const old=(part:string)=>{const el=g(part);return Reflect.get(el,Object.keys(el).find(k=>k.startsWith("__reactProps$"))!).onClick;};
beforeEach(()=>{vi.clearAllMocks();api.profile.mockResolvedValue(fixtureProfile());api.preview.mockResolvedValue(response);api.save.mockResolvedValue({...response,saved:true,scenario_id:"fixture-reviewed-adjustment"});});
afterEach(()=>{expect(api.overscope).not.toHaveBeenCalled();cleanup();});
const basis={units:10,costPaise:7000,pricePaise:10000,capacity:8};
it("holds missing/invalid selected changes, out-of-scope receivables and recoveries; zero is a deliberate usable value",()=>{
 for(const draft of [{costRise:""},{advance:"-5"},{emi:"1e3"},{unpaidSales:"800.01"},{cancellations:"11"},{cancellations:"3"},{cancellations:"3",purchaseTiming:"after",recovery:""},{cancellations:"3",purchaseTiming:"after",recovery:"210.01"}] as FactorDraft[])expect(factorValues(draft,"en",basis)).toBeNull();
 expect(factorValues({cancellations:"3",purchaseTiming:"maybe"} as unknown as FactorDraft,"en",basis)).toBeNull();
 expect(factorValues({cancellations:"౦",advance:"౦",emi:"౧.౦౧"},"te",basis)).toMatchObject({cancelled_orders:0,customer_advances_inr:"0",proposed_monthly_emi_inr:"1.01"});
 expect(factorValues({cancellations:"२",purchaseTiming:"after",recovery:"१६८",costRise:"२०"},"hi",basis)).toMatchObject({cancelled_orders:2,recoverable_ingredient_value_inr:"168.00",ingredients_already_purchased:true,ingredient_cost_shock_percent:"20.00"});
});
it.each(["en","hi","te"] as Language[])("%s actual owner worksheet explicitly applies only selected adjustments, before/after purchase and no first-lot handoff",async language=>{
 const ui=render(node(language));await openAuthoredProfit(false);expect(api.preview).not.toHaveBeenCalled();const former=old("preview-current");
 for(const [k,v] of Object.entries({costRise:"20",advance:"10",draw:"0",supplierCredit:"40",unpaidSales:"20",cancellations:"3"})){click("add-"+k);field("factor-"+k,v);}
 expect(q("preview-current")).toBeNull();act(()=>former());expect(api.preview).not.toHaveBeenCalled();click("unit-assumptions");expect(q("preview-current")).toBeNull();
 field("factor-timing","after");click("unit-assumptions");expect(q("preview-current")).toBeNull();
 field("factor-recovery","5");click("unit-assumptions");click("preview-current");await screen.findByTestId("f03-actual-profit");
 expect(api.preview.mock.calls[0]![0]).toMatchObject({ingredient_cost_shock_percent:"20.00",customer_advances_inr:"10.00",owner_draw_inr:"0",supplier_credit_payable_inr:"40.00",credit_sales_unpaid_inr:"20.00",cancelled_orders:3,ingredients_already_purchased:true,recoverable_ingredient_value_inr:"5.00",expected_profile_basis:fixtureProfile().profile_basis});
 expect(q("lot-open")).toBeNull();expect(api.save).not.toHaveBeenCalled();click("open-pair");click("pair-anchor");field("pair-b","3");expect(g("pair-factor-hold")).toBeVisible();expect(g("pair-run")).toBeDisabled();click("pair-close");click("preview-current");await screen.findByTestId("f03-save-scenario-btn");const oldSave=old("save-scenario-btn");field("factor-timing","before");expect(q("factor-recovery")).toBeNull();act(()=>oldSave());expect(api.save).not.toHaveBeenCalled();
 click("unit-assumptions");click("preview-current");await screen.findByTestId("f03-save-scenario-btn");expect(api.preview.mock.calls.at(-1)![0]).toMatchObject({cancelled_orders:3,ingredients_already_purchased:false,recoverable_ingredient_value_inr:"0"});
 const freshSave=old("save-scenario-btn");await act(async()=>{freshSave();freshSave();});expect(api.save).toHaveBeenCalledTimes(1);expect(api.save.mock.calls[0]![0]).toEqual(api.preview.mock.calls.at(-1)![0]);ui.rerender(node(language,true));expect(q("factors")).toBeNull();act(()=>freshSave());expect(api.save).toHaveBeenCalledTimes(1);
});
it("unchecking an assumption and selecting it again restores a blank, not an old amount",async()=>{
 render(node());await openAuthoredProfit(false);click("add-advance");field("factor-advance","90");click("unit-assumptions");expect(g("preview-current")).toBeEnabled();click("add-advance");click("add-advance");expect(g("factor-advance")).toHaveValue("");click("unit-assumptions");expect(q("preview-current")).toBeNull();expect(api.preview).not.toHaveBeenCalled();
});
