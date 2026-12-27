import type {WhatIfRequest} from "../../api/client";
import type {Language} from "../../i18n";
import {exactNumber,formatPaise} from "../../i18n/localNumbers";
export const factorKeys=["costRise","advance","draw","supplierCredit","unpaidSales","emi","cancellations"] as const;
export type Factor=(typeof factorKeys)[number];
export type FactorDraft=Partial<Record<Factor,string>>&{purchaseTiming?:"before"|"after";recovery?:string};
export const hasFactors=(draft:FactorDraft)=>factorKeys.some(key=>Object.hasOwn(draft,key));
type NumericFields="ingredient_cost_shock_percent"|"customer_advances_inr"|"owner_draw_inr"|"supplier_credit_payable_inr"|"credit_sales_unpaid_inr"|"proposed_monthly_emi_inr"|"cancelled_orders"|"ingredients_already_purchased"|"recoverable_ingredient_value_inr";
export function factorValues(d:FactorDraft,locale:Language,basis:{units:number;costPaise:number;pricePaise:number;capacity:number}):Pick<WhatIfRequest,NumericFields>|null{
 const {units,costPaise,pricePaise,capacity}=basis;
 if(![units,costPaise,pricePaise,capacity].every(n=>Number.isSafeInteger(n)&&n>=0))return null;
 if(factorKeys.some(k=>Object.hasOwn(d,k)&&typeof d[k]!=="string"))return null;
 const value=(raw:string|undefined)=>{if(raw===undefined)return 0;const parsed=exactNumber({text:raw,locale},"rupees");return parsed.status==="ok"?parsed.value:null;};
 const cost=value(d.costRise),advance=value(d.advance),draw=value(d.draw),credit=value(d.supplierCredit),unpaid=value(d.unpaidSales),emi=value(d.emi);
 if(cost===null||cost>10000||advance===null||draw===null||credit===null||unpaid===null||emi===null)return null;
 let cancelled=0,recoverable=0;
 if(Object.hasOwn(d,"cancellations")){
  const raw=d.cancellations??"",q=exactNumber({text:raw,locale},"quantity");
  if(q.status==="ok")cancelled=q.value;else if(raw.includes(".")||value(raw)!==0)return null;
  if(cancelled>units)return null;
  if(cancelled>0&&d.purchaseTiming!=="before"&&d.purchaseTiming!=="after")return null;
  if(cancelled>0&&d.purchaseTiming==="after"){const money=value(d.recovery??"");if(money===null)return null;recoverable=money;}
 }
 // Recovery belongs only to this cancelled quantity, not other items. Match the engine's HALF_UP paise rounding.
 const unitCost=(BigInt(costPaise)*(10000n+BigInt(cost))+5000n)/10000n;
 if(BigInt(recoverable)>unitCost*BigInt(cancelled)||BigInt(unpaid)>BigInt(pricePaise)*BigInt(Math.min(units-cancelled,capacity)))return null;
 const fmt=(v:number)=>v===0?"0":formatPaise(v,"en").slice(1);
 // Zero for an unselected effect means excluded from this hypothetical; no account fact is inferred.
 return {ingredient_cost_shock_percent:fmt(cost),customer_advances_inr:fmt(advance),owner_draw_inr:fmt(draw),supplier_credit_payable_inr:fmt(credit),credit_sales_unpaid_inr:fmt(unpaid),proposed_monthly_emi_inr:fmt(emi),cancelled_orders:cancelled,ingredients_already_purchased:cancelled>0&&d.purchaseTiming==="after",recoverable_ingredient_value_inr:fmt(recoverable)};
}
