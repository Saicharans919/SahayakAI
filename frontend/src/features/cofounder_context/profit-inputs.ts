import type {CoFounderProfitProposal} from "../../api/client";
import {convertIndicDigits,hasAmbiguousDigitScript} from "../entries/draft";

export type ProfitField="price"|"cost"|"units"|"hours"|"overhead"|"waste";
export type ProfitDraft=Record<ProfitField,string>;
export interface ConfirmedProfitInputs {
 sellingPriceInr:string; unitCostInr:string; unitsPerDay:number; founderHoursPerDay:string; fixedDailyOverheadInr:string; wastagePercent:string;
}
export function initialProfitDraft(p:CoFounderProfitProposal):ProfitDraft {
 // A price/cost/quantity proposal can be adopted only by reviewing these visible values.
 // Legacy responses may insert 4/0/0, so those inputs must come from the founder.
 return {price:String(p.selling_price_per_unit_inr??""),cost:p.unit_cost_inr!=null&&Number(p.unit_cost_inr)>0?String(p.unit_cost_inr):"",units:String(p.units_per_day??""),hours:"",overhead:"",waste:""};
}
function decimal(s:string):string|null{
 if(hasAmbiguousDigitScript(s))return null;
 const n=convertIndicDigits(s.trim());if(!/^\d{1,12}(?:\.\d{1,2})?$/.test(n))return null;
 const [left,right=""]=n.split(".");const frac=right.replace(/0+$/,"");return (left!.replace(/^0+(?=\d)/,"")||"0")+(frac?"."+frac:"");
}
/** Conditional gross contribution from the three visible reviewed-input
 * candidates; excludes labour, fixed costs and spoilage. Never a write or
 * net profit. Blank cost is not explicit zero. Exact signed integer paise. */
export function readProfitGrossDraft(d:ProfitDraft):bigint|null {
 const price=decimal(d.price),cost=decimal(d.cost),units=decimal(d.units);
 if(price===null||cost===null||units===null||!/^\d+$/.test(units))return null;
 const asPaise=(v:string)=>{const [whole,fraction=""]=v.split(".");return BigInt(whole!)*100n+BigInt(fraction.padEnd(2,"0"));};
 const p=asPaise(price),c=asPaise(cost),n=BigInt(units),cap=BigInt(Number.MAX_SAFE_INTEGER);
 if(p<=0n||n<1n||p>cap||c>cap||n>cap)return null;
 const gross=(p-c)*n;
 return gross>=-cap&&gross<=cap?gross:null;
}
export function readProfitDraft(d:ProfitDraft):ConfirmedProfitInputs|null {
 const price=decimal(d.price),cost=decimal(d.cost),units=decimal(d.units),hours=decimal(d.hours),overhead=decimal(d.overhead),waste=decimal(d.waste);
 if(price===null||Number(price)<=0||cost===null||units===null||!Number.isSafeInteger(Number(units))||Number(units)<1||hours===null||Number(hours)>24||overhead===null||waste===null||Number(waste)>100)return null;
 return {sellingPriceInr:price,unitCostInr:cost,unitsPerDay:Number(units),founderHoursPerDay:hours,fixedDailyOverheadInr:overhead,wastagePercent:waste};
}
export function sameProfitInputs(plan:CoFounderProfitProposal,values:ConfirmedProfitInputs):boolean{
 const n=(a:unknown)=>a==null?null:decimal(String(a));
 return n(plan.selling_price_per_unit_inr)===values.sellingPriceInr&&n(plan.unit_cost_inr)===values.unitCostInr&&plan.units_per_day===values.unitsPerDay&&n(plan.founder_hours_per_day)===values.founderHoursPerDay&&n(plan.fixed_daily_overhead_inr)===values.fixedDailyOverheadInr&&n(plan.wastage_percent)===values.wastagePercent;
}
