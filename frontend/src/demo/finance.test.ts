import {describe,expect,it} from "vitest";
import type {WhatIfRequest} from "../api/client";
import {demoRetailBasis, makeDemoFinance} from "./finance";
const newFinance=()=>makeDemoFinance(()=>"2026-12-28T00:00:00.000Z",()=>crypto.randomUUID());
const request=(patch:Partial<WhatIfRequest>={}):WhatIfRequest=>({scenario_name:"Fictional example",scenario_type:"what_if",business_category:"retail_vending",economic_archetype:"buy_resell",unit_label:"pack",expected_profile_basis:{...demoRetailBasis},selling_price_per_meal_inr:"120.00",ingredient_cost_per_meal_inr:"80.00",daily_meals:10,founder_hours_per_day:"0.50",hours_per_unit:"0.20",fixed_daily_overhead_inr:"50.00",wastage_percent:"0",ingredient_cost_shock_percent:"0",customer_advances_inr:"0",credit_sales_unpaid_inr:"0",supplier_credit_payable_inr:"0",owner_draw_inr:"0",proposed_monthly_emi_inr:"0",cancelled_orders:0,ingredients_already_purchased:false,recoverable_ingredient_value_inr:"0",...patch});
describe("fixture-only reviewed finance",()=>{
 it("projects Decimal-compatible retail results; separate time is not a service-time capacity bound",()=>{
  const f=newFinance(),b=request(),a=f.previewWhatIf(b);
  expect(a.review_key).toMatch(/^[0-9a-f]{64}$/);
  expect(a).toMatchObject({saved:false,fulfilled_units:10,capacity_cap_exceeded:false,max_daily_units_by_hours:null,actual_profit_inr:"350.00",working_capital_needed_inr:"850.00",hourly_earnings_inr:"700.00",imputed_founder_labour_cost_inr:"25.00",profit_after_founder_labour_inr:"325.00",unit_contribution_margin_inr:"40.00",gross_margin_percent:"33.33",shocked_plus_20_profit_inr:"190.00",zero_hour_guard_triggered:false});
  expect(f.listFinancialScenarios()).toEqual([]);
  const pair=f.compareWhatIfQuantities({base:b,base_review_key:a.review_key!,alternative_quantity:6});
  expect(pair).toMatchObject({saved:false,unit_label:"pack",reviewed_business_limit_inr:"10000.00",base:{planned_units:10,projected_fulfilled_units:10,projected_profit_inr:"350.00",working_capital_needed_inr:"850.00"},alternate:{planned_units:6,projected_fulfilled_units:6,projected_profit_inr:"190.00",working_capital_needed_inr:"530.00"},working_capital_delta_inr:"-320.00",projected_profit_delta_inr:"-160.00"});
  expect(Object.keys(pair)).not.toContain("review_key");expect(Object.keys(pair)).not.toContain("scenario_id");
  expect(()=>f.runWhatIf(b,"fictional",undefined,a.review_key!)).toThrow();expect(f.listFinancialScenarios()).toEqual([]);
  const second=f.compareWhatIfQuantities({base:b,base_review_key:a.review_key!,alternative_quantity:5});expect(second.alternate.projected_profit_inr).toBe("150.00");
 });
 it("signed losses, HALF_UP and zero-hour unknown match the real retail branch",()=>{
  const f=newFinance(),b=request({daily_meals:7,selling_price_per_meal_inr:"123.45",ingredient_cost_per_meal_inr:"80.25",fixed_daily_overhead_inr:"15.50"}),a=f.previewWhatIf(b);
  expect(a).toMatchObject({actual_profit_inr:"286.90",working_capital_needed_inr:"577.25",hourly_earnings_inr:"573.80",shocked_plus_20_profit_inr:"174.55",imputed_founder_labour_cost_inr:"25.00"});
  expect(f.compareWhatIfQuantities({base:b,base_review_key:a.review_key!,alternative_quantity:4})).toMatchObject({alternate:{projected_profit_inr:"157.30",working_capital_needed_inr:"336.50"},working_capital_delta_inr:"-240.75",projected_profit_delta_inr:"-129.60"});
  const loss=f.previewWhatIf(request({selling_price_per_meal_inr:"10.00",ingredient_cost_per_meal_inr:"20.03",founder_hours_per_day:"0"}));
  expect(loss).toMatchObject({actual_profit_inr:"-150.30",hourly_earnings_inr:null,zero_hour_guard_triggered:true,shocked_plus_20_unit_cost_inr:"24.04",break_even_achievable:false,break_even_units:null});
 });
 it("ceiling checks the exact fictional profile and cannot authorize or imply cash",()=>{
  const f=newFinance();
  for(const proposed of [0,1_000_000,1_000_001,1_100_000]){
   const r=f.previewDecisionContext({expected_profile_basis:{...demoRetailBasis},proposed_first_lot_upfront_paise:proposed});
   expect(r).toMatchObject({profile_basis:demoRetailBasis,proposed_first_lot_upfront_paise:proposed,ceiling_relation:proposed>1_000_000?"above_owner_ceiling":"not_above_owner_ceiling_only",excess_above_ceiling_paise:proposed>1_000_000?proposed-1_000_000:null,action_authorized:false,available_cash:"unknown",venture_headroom:"unknown_no_venture_attribution",verified_market_evidence:"none_admitted"});
  }
  expect(()=>f.previewDecisionContext({expected_profile_basis:{...demoRetailBasis,version:2},proposed_first_lot_upfront_paise:0})).toThrow();
  expect(()=>f.previewDecisionContext({expected_profile_basis:{...demoRetailBasis},proposed_first_lot_upfront_paise:0.5})).toThrow();
 });
 it("holds stale keys, altered body/basis and unsupported scenario terms without saving",()=>{
  const f=newFinance(),b=request(),a=f.previewWhatIf(b),next=f.previewWhatIf(b);
  expect(a.review_key).not.toBe(next.review_key);
  for(const [base,key,n] of [[b,a.review_key,6],[request({fixed_daily_overhead_inr:"60.00"}),next.review_key,6],[b,next.review_key,10],[b,next.review_key,0],[b,next.review_key,1.5]] as const)expect(()=>f.compareWhatIfQuantities({base,base_review_key:key!,alternative_quantity:n})).toThrow();
  for(const patch of [{wastage_percent:"5"},{proposed_monthly_emi_inr:"1"},{ingredients_already_purchased:true},{expected_profile_basis:{...demoRetailBasis,version:2}},{unit_label:"repair"},{daily_meals:1_000_001},{selling_price_per_meal_inr:"10.001"}] as const)expect(()=>f.previewWhatIf(request(patch))).toThrow();
  expect(()=>f.runWhatIf(b,"fictional",undefined,next.review_key!)).toThrow();
  expect(f.listFinancialScenarios()).toEqual([]);
 });
 it("teach-back is optional, non-blocking, current fictional save only; no scenario is created by answers",()=>{
  const f=newFinance(),b=request({daily_meals:6}),a=f.previewWhatIf(b);
  expect(()=>f.submitTeachBack({action:"answer",selected_option:"liability",scenario_id:"fake",business_category:"retail_vending"})).toThrow();
  const saved=f.runWhatIf(b,"fictional",undefined,a.review_key!);expect(saved.scenario_id).toBeTruthy();expect(saved).not.toHaveProperty("review_key");expect(saved).not.toHaveProperty("saved");
  const q={scenario_id:saved.scenario_id,business_category:"retail_vending" as const};
  expect(f.submitTeachBack({...q,action:"answer",selected_option:"profit"})).toMatchObject({understood:false,blocked:false,can_continue:true});
  expect(f.submitTeachBack({...q,action:"answer",selected_option:"liability"})).toMatchObject({understood:true,blocked:false,can_continue:true});
  for(const action of ["skip","explain_simpler"] as const)expect(f.submitTeachBack({...q,action})).toMatchObject({understood:false,blocked:false,can_continue:true});
  expect(()=>f.submitTeachBack({...q,action:"answer",selected_option:"something else"})).toThrow();
  expect(f.listFinancialScenarios()).toHaveLength(1);expect(()=>f.previewWhatIf(request({wastage_percent:"3"}))).toThrow();
  expect(()=>f.submitTeachBack({...q,action:"skip"})).toThrow();expect(f.listFinancialScenarios()).toHaveLength(1);
 });
});
