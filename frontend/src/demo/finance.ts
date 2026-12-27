/** Closed fictional retail worksheet, with the same integer-paise results as
 * calculate_buy_resell for the admitted no-extra-factor subset. It never
 * interprets the seeded owner ceiling as cash or real venture attribution. */
import { ApiError, type WhatIfRequest, type WhatIfPreviewResponse, type WhatIfQuantityPairRequest, type WhatIfQuantityPairResponse } from "../api/client";
import type { components } from "../api/schema";
type S=components["schemas"];
type Basis=S["ProfileBasisReference"];
const LIMIT=BigInt(Number.MAX_SAFE_INTEGER);
export const demoRetailBasis: Readonly<Basis> = Object.freeze({profile_id:"11111111-1111-4111-8111-000000000001",version:1});
export const demoFinanceLimit="10000.00";
const own=(v:unknown,k:string[])=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
function hold():never {throw new ApiError("Review the fictional retail plan again.",409,"WHAT_IF_CONTEXT_REVIEW_REQUIRED")}
function unsupported():never {throw new ApiError("The fictional retail worksheet only supports entered prices, costs, quantities and hours without additional factors.",422,"FICTIONAL_FINANCE_SCOPE_UNAVAILABLE")}
function input(value:unknown):bigint {
 if((typeof value!=="number"&&typeof value!=="string")||!/^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/.test(String(value)))return unsupported();
 const [a,b=""]=String(value).split(".");const p=BigInt(a)*100n+BigInt(b.padEnd(2,"0"));if(p>LIMIT)return unsupported();return p;
}
function money(p:bigint):string {if(p>LIMIT||p< -LIMIT)return unsupported();const abs=p<0n?-p:p;return `${p<0n?"-":""}${abs/100n}.${String(abs%100n).padStart(2,"0")}`}
function signedPaise(value:string):bigint {return value.startsWith("-")?-input(value.slice(1)):input(value)}
function rounded(n:bigint,d:bigint):bigint {const sign=n<0n?-1n:1n;const a=n<0n?-n:n;return sign*((a*2n+d)/(2n*d))}
const sameBasis=(basis:Basis|null|undefined)=>own(basis,["profile_id","version"])&&basis?.profile_id===demoRetailBasis.profile_id&&basis.version===demoRetailBasis.version;
function safeContext(b:WhatIfRequest){if(!sameBasis(b.expected_profile_basis)||b.business_category!=="retail_vending"||b.economic_archetype!=="buy_resell"||b.unit_label!=="pack")return hold()}
function requestKey(){return [...crypto.getRandomValues(new Uint8Array(32))].map(b=>b.toString(16).padStart(2,"0")).join("")}
const scope={en:"Fictional retail example only: all entered sales and costs are paid on the example day. Projected cash is not money actually held; no demand or spend is approved.",te:"ఇది ఊహాత్మక కిరాణా లెక్క మాత్రమే. చెప్పిన అమ్మకాల డబ్బు అందిందని, ఖర్చులు చెల్లించామని ఊహించాం. ఈ లెక్క చేతిలో ఉన్న డబ్బు కాదు. అమ్మకాలకు లేదా ఖర్చుకు అనుమతి కాదు.",hi:"यह केवल काल्पनिक किराना उदाहरण है। मानी गई बिक्री और खर्च इसी उदाहरण के दिन चुकते हैं। यह अनुमान असल नकद, मांग या खर्च की मंजूरी नहीं है।"};
function project(b:WhatIfRequest,key:string):WhatIfPreviewResponse {
 safeContext(b);
 const qty=b.daily_meals;if(!Number.isSafeInteger(qty)||qty<1||qty>1_000_000||b.ingredients_already_purchased!==false||b.candidate_llm_explanation)return unsupported();
 if([b.cancelled_orders,b.credit_sales_unpaid_inr,b.customer_advances_inr,b.ingredient_cost_shock_percent,b.owner_draw_inr,b.proposed_monthly_emi_inr,b.supplier_credit_payable_inr,b.wastage_percent,b.recoverable_ingredient_value_inr].some(v=>input(v)!==0n))return unsupported();
 const q=BigInt(qty),price=input(b.selling_price_per_meal_inr),unit=input(b.ingredient_cost_per_meal_inr),fixed=input(b.fixed_daily_overhead_inr),hours=input(b.founder_hours_per_day),perUnit=input(b.hours_per_unit);
 if(price===0n||hours>2400n||perUnit<1n||perUnit>2400n)return unsupported();
 const revenue=q*price, direct=q*unit,cost=direct+fixed,profit=revenue-cost,margin=price-unit,shocked=rounded(unit*120n,100n),labour=hours*50n;
 const breakEven=margin>0n?Number((fixed+margin-1n)/margin):null;
 return {saved:false,review_key:key,business_category:"retail_vending",economic_archetype:"buy_resell",unit_label:"pack",fulfilled_meals:qty,fulfilled_units:qty,
  effective_unit_ingredient_cost_inr:money(unit),unit_contribution_margin_inr:money(margin),gross_margin_percent:money(rounded(margin*10000n,price)),revenue_inr:money(revenue),ingredient_cost_inr:money(direct),wastage_cost_inr:"0.00",committed_cancellation_loss_inr:"0.00",total_operating_cost_inr:money(cost),actual_profit_inr:money(profit),cash_on_hand_inr:money(profit),customer_advances_liability_inr:"0.00",credit_receivables_inr:"0.00",supplier_credit_payable_inr:"0.00",owner_draw_inr:"0.00",working_capital_needed_inr:money(cost),working_capital_turnover:cost===0n?null:money(rounded(revenue*100n,cost)),exceeds_business_limit:cost>input(demoFinanceLimit),break_even_achievable:margin>0n,break_even_meals:breakEven,break_even_units:breakEven,hourly_earnings_inr:hours===0n?null:money(rounded(profit*100n,hours)),zero_hour_guard_triggered:hours===0n,imputed_founder_labour_cost_inr:money(labour),profit_after_founder_labour_inr:money(profit-labour),shocked_plus_20_unit_cost_inr:money(shocked),shocked_plus_20_profit_inr:money(revenue-shocked*q-fixed),high_debt_risk:false,proposed_monthly_emi_inr:"0.00",estimated_monthly_profit_inr:money(profit*26n),cancellation_mode:"none",capacity_cap_exceeded:false,max_daily_units_by_hours:null,llm_math_replaced:false,explanation_en:scope.en,explanation_te:scope.te,explanation_hi:scope.hi};
}
const leg=(qty:number,x:WhatIfPreviewResponse):S["WhatIfQuantityLeg"]=>({planned_units:qty,projected_fulfilled_units:x.fulfilled_units!,working_capital_needed_inr:x.working_capital_needed_inr,unit_contribution_margin_inr:x.unit_contribution_margin_inr!,projected_profit_inr:x.actual_profit_inr,exceeds_business_limit:x.exceeds_business_limit,time_capacity_limited:x.capacity_cap_exceeded});
export function makeDemoFinance(now:()=>string,uuid:()=>string){
 const history:S["FinancialScenarioSummary"][]=[];
 let active:{body:string;result:WhatIfPreviewResponse;paired:boolean}|null=null,selectedSave:string|null=null;
 const current=(b:WhatIfRequest,k:string)=>{safeContext(b);if(!active||active.result.review_key!==k||active.body!==JSON.stringify(b))return hold();return active};
 function preview(b:WhatIfRequest){active=null;selectedSave=null;const result=project(b,requestKey());active={body:JSON.stringify(b),result,paired:false};return result}
 function compare(b:WhatIfQuantityPairRequest):WhatIfQuantityPairResponse {
  if(!own(b,["base","base_review_key","alternative_quantity"]))return unsupported();
  const x=current(b.base,b.base_review_key),n=b.alternative_quantity;
  if(!Number.isSafeInteger(n)||n<1||n>1_000_000||b.base.daily_meals===n)return unsupported();
  const alt=project({...b.base,daily_meals:n},x.result.review_key!);x.paired=true;
  return {saved:false,unit_label:"pack",reviewed_business_limit_inr:demoFinanceLimit,base:leg(b.base.daily_meals,x.result),alternate:leg(n,alt),projected_profit_delta_inr:money(signedPaise(alt.actual_profit_inr)-signedPaise(x.result.actual_profit_inr)),working_capital_delta_inr:money(signedPaise(alt.working_capital_needed_inr)-signedPaise(x.result.working_capital_needed_inr))};
 }
 function save(b:WhatIfRequest,_token:string,_signal:unknown,k:string):S["WhatIfResponse"] {
  const x=current(b,k);if(x.paired)return hold();const {saved:_saved,review_key:_key,...result}=x.result;
  const id=uuid();active=null;selectedSave=id;
  history.unshift({id,scenario_name:b.scenario_name,scenario_type:b.scenario_type,business_category:result.business_category,economic_archetype:result.economic_archetype,entry_mode:"already_running",unit_label:result.unit_label,engine_version:"fictional",outputs_json:result,created_at:now()});
  return {...result,scenario_id:id};
 }
 function ceiling(b:S["DecisionContextRequest"]):S["DecisionContextPreview"] {
  if(!own(b,["expected_profile_basis","proposed_first_lot_upfront_paise"])||!sameBasis(b.expected_profile_basis))throw new ApiError("Review the fictional retail plan and spending ceiling.",409,"DECISION_CONTEXT_REVIEW_REQUIRED");
  const proposed=b.proposed_first_lot_upfront_paise;if(!Number.isSafeInteger(proposed)||proposed<0)return unsupported();
  const excess=BigInt(proposed)-input(demoFinanceLimit),over=excess>0n;
  return {profile_basis:{...demoRetailBasis},proposed_first_lot_upfront_paise:proposed,comparison_basis:"owner_business_spending_ceiling_before_expenses_or_allocation",ceiling_relation:over?"above_owner_ceiling":"not_above_owner_ceiling_only",excess_above_ceiling_paise:over?Number(excess):null,venture_headroom:"unknown_no_venture_attribution",available_cash:"unknown",verified_market_evidence:"none_admitted",next_check:over?"check_a_smaller_or_no_spend_first_lot":"check_funds_set_aside_for_this_venture",action_authorized:false};
 }
 function teach(b:S["TeachBackRequest"]):S["TeachBackResponse"] {
  if(!b.scenario_id||b.scenario_id!==selectedSave||!history.some(s=>s.id===b.scenario_id)||b.business_category!=="retail_vending"||!["answer","skip","explain_simpler"].includes(b.action)||b.action==="answer"&&!['liability','profit'].includes(b.selected_option??"")||b.action!=="answer"&&b.selected_option!=null)return hold();
  const understood=b.action==="answer"&&b.selected_option==="liability";
  const explanation=b.action==="skip"?{en:"You can continue without answering. Nothing is recorded outside this example.",te:"సమాధానం చెప్పకపోయినా కొనసాగవచ్చు. ఈ ఉదాహరణ బయట ఏదీ నమోదు కాదు.",hi:"बिना उत्तर दिए आगे बढ़ सकते हैं। इस उदाहरण से बाहर कुछ दर्ज नहीं होता।"}:understood?{en:"Correct. An advance is money you still owe goods for. It becomes earned sales revenue after delivery.",te:"సరైన జవాబు. ముందుగా తీసుకున్న డబ్బుకు ఇంకా సరుకు ఇవ్వాలి. సరుకు ఇచ్చాకే అది అమ్మకాల ఆదాయం.",hi:"सही। अग्रिम पैसे के बदले माल अभी देना है। माल देने के बाद ही वह कमाई बनती है।"}:{en:"An advance is not profit. Until you deliver the goods, you owe goods or a return of that money.",te:"ముందుగా తీసుకున్న డబ్బు లాభం కాదు. సరుకు ఇచ్చే దాకా సరుకు లేదా ఆ డబ్బు తిరిగి ఇవ్వాల్సి ఉంటుంది.",hi:"अग्रिम पैसा मुनाफा नहीं है। माल देने तक माल या उस पैसे को लौटाना बाकी है।"};
  return {understood,blocked:false,can_continue:true,explanation_en:explanation.en,explanation_te:explanation.te,explanation_hi:explanation.hi};
 }
 return {previewWhatIf:preview,compareWhatIfQuantities:compare,runWhatIf:save,previewDecisionContext:ceiling,submitTeachBack:teach,listFinancialScenarios:()=>history};
}
