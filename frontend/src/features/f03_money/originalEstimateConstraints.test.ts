import {expect,it} from "vitest";
import {prepareOriginalEstimateTransfer as prepare,type EstimateRequest,type EstimateResult,type OriginalEstimateScope,type CurrentEstimate,type CurrentLease,type ConstraintConfirmation} from "./originalEstimateConstraints";
const id="00000000-0000-0000-0000-000000000012",basis={profile_id:id,version:3},day="2032-02-29";
const lease=()=>{let live=true;const l:CurrentLease={identity:{},isCurrent:()=>live};return {l,retire:()=>{live=false}};};
const q:EstimateRequest={scenario_name:"Fixture only",scenario_type:"what_if",business_category:"tailoring",economic_archetype:"make_to_order",unit_label:"synthetic hem",
 expected_profile_basis:basis,selling_price_per_meal_inr:"90.00",ingredient_cost_per_meal_inr:"40.00",daily_meals:5,founder_hours_per_day:"1.25",hours_per_unit:"0.25",wastage_percent:"2.50",fixed_daily_overhead_inr:"14.00",
 ingredient_cost_shock_percent:"0",cancelled_orders:0,ingredients_already_purchased:false,customer_advances_inr:"0",credit_sales_unpaid_inr:"0",supplier_credit_payable_inr:"0",owner_draw_inr:"0",proposed_monthly_emi_inr:"0",recoverable_ingredient_value_inr:"0",language_code:"en"};
const result:EstimateResult={saved:false,review_key:"a".repeat(64),actual_profit_inr:"231.00",break_even_achievable:true,business_category:"tailoring",cancellation_mode:"none",capacity_cap_exceeded:false,cash_on_hand_inr:"231.00",committed_cancellation_loss_inr:"0.00",
 credit_receivables_inr:"0.00",customer_advances_liability_inr:"0.00",economic_archetype:"make_to_order",effective_unit_ingredient_cost_inr:"40.00",estimated_monthly_profit_inr:"6006.00",exceeds_business_limit:false,
 explanation_en:"Fixture only",explanation_te:"Fixture only",fulfilled_meals:5,fulfilled_units:5,high_debt_risk:false,imputed_founder_labour_cost_inr:"0.00",ingredient_cost_inr:"200.00",llm_math_replaced:false,owner_draw_inr:"0.00",profit_after_founder_labour_inr:"231.00",proposed_monthly_emi_inr:"0.00",
 revenue_inr:"450.00",shocked_plus_20_profit_inr:"190.00",shocked_plus_20_unit_cost_inr:"48.00",supplier_credit_payable_inr:"0.00",total_operating_cost_inr:"219.00",unit_contribution_margin_inr:"49.00",unit_label:"synthetic hem",wastage_cost_inr:"5.00",working_capital_needed_inr:"214.00",zero_hour_guard_triggered:false};
function make(p:Partial<EstimateRequest>={},v:Partial<EstimateResult>={},s:Partial<OriginalEstimateScope>={}){
 const source=lease(),scope=lease(),review=lease();
 const a:CurrentEstimate={request:{...q,...p},result:{...result,...v},lease:source.l};
 const b:OriginalEstimateScope={leg:"original",basis,unitLabel:q.unit_label!,intendedUnits:5,workDay:day,originalSource:"quote_not_paid",alternativeOriginalUnits:null,lease:scope.l,...s};
 const t=()=>prepare(a,b),o=t();
 const confirm=(patch:Partial<ConstraintConfirmation>={})=>({offer:o!.offer,lease:review.l,sameItemUnitQuantityAndWorkDay:true,confirmTimeIncludingSetup:true,confirmCompleteDistinctDirectCosts:true,confirmOtherOverheadNotDirect:true,...patch});
 const current=()=>({source:source.l,scope:scope.l,review:review.l});
 const read=(p?:Partial<ConstraintConfirmation>)=>{const r=o!.review(confirm(p));return r?.read(source.l,scope.l,review.l);};
 return {source,scope,review,a,b,t,o,confirm,current,read};
}
it("reuses the exact original day's whole-lot estimate only after reviewed consent, separating direct cost and fixed overhead",()=>{
 const f=make();expect(f.o!.offer).toMatchObject({intendedUnits:5,workDay:day,capacity:{required_minutes:75,available_minutes:75},margin:{projected_gross_paise:45000,stated_direct_cost_paise:20500}});
 expect(f.o!.review(f.confirm({sameItemUnitQuantityAndWorkDay:false}))).toBeNull();
 const out=f.read();expect(out).toEqual({capacity:{required_minutes:75,available_minutes:75},margin:{projected_gross_paise:45000,stated_direct_cost_paise:20500}});
 const wire=JSON.stringify(out);expect(wire).not.toContain(id);expect(wire).not.toContain(day);expect(wire).not.toContain("synthetic");expect(wire).not.toContain("alternative");
});
it("withholds either capacity or margin on its own missing confirmation; declarations are not inferred",()=>{
 const f=make();expect(f.read({confirmTimeIncludingSetup:false})).toMatchObject({capacity:null,margin:{stated_direct_cost_paise:20500}});
 expect(f.read({confirmCompleteDistinctDirectCosts:false})).toMatchObject({margin:null,capacity:{required_minutes:75}});
 expect(f.read({confirmOtherOverheadNotDirect:false})).toMatchObject({margin:null});
});
it("a shorter recorded time remains shortage against the full intended quantity; fulfilled units never shrink target",()=>{
 const f=make({founder_hours_per_day:"1.20"},{fulfilled_units:4,fulfilled_meals:4,capacity_cap_exceeded:true,ingredient_cost_inr:"160.00",wastage_cost_inr:"4.00",revenue_inr:"360.00",total_operating_cost_inr:"178.00"});
 expect(f.o!.offer.marginHold).toBe("full_target_not_estimated");expect(f.read()).toEqual({capacity:{required_minutes:75,available_minutes:72},margin:null});
});
it("fractional whole-day/total time stays unknown without rounding; exact zero free time is real",()=>{
 const fractional=make({founder_hours_per_day:"1.23"});expect(fractional.o!.offer.capacityHold).toBe("duration_not_exact");
 expect(fractional.read()).toMatchObject({capacity:null,margin:{projected_gross_paise:45000}});
 const zero=make({founder_hours_per_day:"0.00"},{fulfilled_units:0,fulfilled_meals:0});expect(zero.read()).toEqual({capacity:{required_minutes:75,available_minutes:0},margin:null});
});
it("whole total minutes can arise from exact fractional per-unit allotments without rounding",()=>{
 const f=make({hours_per_unit:"0.01",founder_hours_per_day:"0.05"});
 expect(f.read()).toMatchObject({capacity:{required_minutes:3,available_minutes:3}});
});
it("conditional negative margin survives; exact paise wastage follows existing round-half-up result",()=>{
 const f=make({selling_price_per_meal_inr:"0.10",ingredient_cost_per_meal_inr:"0.21",wastage_percent:"50.00",fixed_daily_overhead_inr:"0.00"},
  {revenue_inr:"0.50",ingredient_cost_inr:"1.05",wastage_cost_inr:"0.53",total_operating_cost_inr:"1.58"});
 expect(f.read()).toMatchObject({margin:{projected_gross_paise:50,stated_direct_cost_paise:158}});
});
it("holds margin for missing/inconsistent exact gross, material, waste or overhead reconciliation and noncanonical numbers",()=>{
 for(const v of [{revenue_inr:"450"},{revenue_inr:"449.99"},{ingredient_cost_inr:"199.99"},{wastage_cost_inr:"4.99"},{total_operating_cost_inr:"205.00"},{committed_cancellation_loss_inr:"0.01"},{cancellation_mode:"unknown"},{revenue_inr:"9e10"}]){
  const f=make({},v);expect(f.o!.offer.marginHold).toBe("incomplete_or_inconsistent_costs");expect(f.read()).toMatchObject({capacity:{required_minutes:75},margin:null});
 }
});
it("wrong unit, category, profile, target, alternate original count or invalid civil day cannot construct a source witness",()=>{
 for(const scope of [{unitLabel:"carton"},{basis:{...basis,version:4}},{intendedUnits:4},{alternativeOriginalUnits:4},{workDay:"2032-02-30"},{workDay:""},{originalSource:"already_paid" as const}]){
  expect(make({},{},scope).o).toBeNull();}
 expect(make({}, {economic_archetype:"service_time"}).o).toBeNull();
 expect(make({}, {unit_label:"different unit"}).o).toBeNull();
 expect(make({}, {review_key:null}).o).toBeNull();
 expect(make({cancelled_orders:1}).o).toBeNull();
 expect(make({supplier_credit_payable_inr:"2.00"}).o).toBeNull();
});
it("exact alternate's original count may be tied without attaching original economics to the proposed smaller lot",()=>{
 const f=make({},{},{alternativeOriginalUnits:5});const out=f.read();expect(Object.keys(out!)).toEqual(["capacity","margin"]);
 expect(out!.capacity!.required_minutes).toBe(75);expect("alternative" in out!).toBe(false);
});
it("a different but numerically identical reviewed estimate, plan or confirmation cannot reuse either projection",()=>{
 const f=make();const c=f.confirm(),r=f.o!.review(c)!;
 const x=make();const a=f.current(),b=x.current();const held={capacity:null,margin:null};
 expect(r.read(b.source,a.scope,a.review)).toEqual(held);expect(r.read(a.source,b.scope,a.review)).toEqual(held);expect(r.read(a.source,a.scope,b.review)).toEqual(held);
 expect(x.o!.review(c)).toBeNull();
 expect(r.isCurrent(a.source,a.scope,a.review)).toBe(true);f.scope.retire();expect(r.isCurrent(a.source,a.scope,a.review)).toBe(false);expect(r.read(a.source,a.scope,a.review)).toEqual(held);
});
it("retired source/selection leases, changed review key or old confirmation mutated in place are not silently reused",()=>{
 const held={capacity:null,margin:null};
 for(const mode of ["source","scope","selection","key","edited confirmation"]){
  const f=make(),c=f.confirm(),r=f.o!.review(c)!,a=f.current();
  if(mode==="source")f.source.retire();if(mode==="scope")f.scope.retire();if(mode==="selection")f.review.retire();
  if(mode==="key")Object.assign(f.a.result,{review_key:"b".repeat(64)});
  if(mode==="edited confirmation")Object.assign(c,{confirmTimeIncludingSetup:false});
  expect(r.read(a.source,a.scope,a.review)).toEqual(held);
 }
});
it("reviewing with no accepted data stays unknown, and returned objects are new values not mutable witness state",()=>{
 const f=make();expect(f.read({confirmTimeIncludingSetup:false,confirmCompleteDistinctDirectCosts:false})).toEqual({capacity:null,margin:null});
 const r=f.o!.review(f.confirm())!,a=f.current();const first=r.read(a.source,a.scope,a.review);
 first.capacity!.required_minutes=1;first.margin!.stated_direct_cost_paise=1;
 expect(r.read(a.source,a.scope,a.review)).toMatchObject({capacity:{required_minutes:75},margin:{stated_direct_cost_paise:20500}});
});
