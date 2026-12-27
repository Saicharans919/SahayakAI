/** Exact, read-only projection of one selected fictional order and material.
 * Shared production request/receipt validators remain in the path; the ratio
 * follows backend reviewed_material.py's Fraction (whole pieces or measured
 * amounts, never rounded into a shopping decision). */
import {ApiError,type OrderResponse} from "../api/client";
import type {components} from "../api/schema";
import {materialOrders,materialRequest,materialResult,usableMaterial,type MaterialRequest,type MaterialSource} from "../features/f04_operate/material-line-review";
import {assessSupplyAtoms,type SupplyResult} from "../features/usable_supply_check/model";
type S=components["schemas"];
const SCALE=1000000n;
const measured=new Set(["kg","g","L","mL","ml","m","cm","m²"]);
const own=(v:unknown,keys:string[])=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function hold():never{throw new ApiError("Review the exact fictional order, material, date and recipe again.",409,"SHOPPING_RECORDS_REVIEW_REQUIRED")}
function million(v:string){const [a,b=""]=v.split(".");return BigInt(a)*SCALE+BigInt(b.padEnd(6,"0"))}
export function materialDecimal(n:bigint){const whole=n/SCALE,tail=String(n%SCALE).padStart(6,"0").replace(/0+$/,"");return String(whole)+(tail?"."+tail:"")}
export const demoMaterialId="11111111-1111-4111-8111-000000000003";
export const demoZeroMaterialId="11111111-1111-4111-8111-000000000004";
export const demoUnknownMaterialId="11111111-1111-4111-8111-000000000005";
export function demoMaterials():S["InventoryStockResponse"][]{return [
 {id:demoMaterialId,ingredient_name:"Demo essentials pack",stock_on_hand:"24",per_meal_qty:"1",unit:"pack",unit_cost_inr:"80.00",record_version:1},
 {id:demoZeroMaterialId,ingredient_name:"Fictional empty cartons",stock_on_hand:"0",per_meal_qty:"1",unit:"carton",unit_cost_inr:"0.00",record_version:1},
 {id:demoUnknownMaterialId,ingredient_name:"Fictional labels - count not recorded",stock_on_hand:"unknown",per_meal_qty:"1",unit:"roll",unit_cost_inr:"0.00",record_version:1},
]}
function selectedStock(rows:readonly S["InventoryStockResponse"][],q:MaterialRequest):MaterialSource{
 const hits=rows.filter(s=>s.id===q.stock_id);if(hits.length!==1)return hold();const row=hits[0];
 if(row.record_version!==q.stock_version||rows.filter(r=>r.ingredient_name===row.ingredient_name&&r.unit===row.unit).length!==1)return hold();
 const parsed=typeof row.stock_on_hand==="string"&&/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(row.stock_on_hand)?million(row.stock_on_hand):null;
 const recorded=parsed===null||(!measured.has(row.unit)&&parsed%SCALE!==0n)?null:Number(parsed/1000n);
 const s={id:row.id,name:row.ingredient_name,unit:row.unit,recorded,version:row.record_version};if(!usableMaterial(s))return hold();return s;
}
export function reviewDemoMaterial(orders:readonly OrderResponse[],stocks:readonly S["InventoryStockResponse"][],q:MaterialRequest):S["ReviewedMaterialResponse"] {
 if(!own(q,["basis","order_id","order_version","line_index","stock_id","stock_version","work_day","recipe"])||q.basis!=="reviewed_material_v1"||!own(q.recipe,["output_quantity","output_unit","material_quantity","material_unit","confirmed_same_output_material_and_site"]))return hold();
 const line=materialOrders(orders,q.work_day).find(l=>l.id===q.order_id&&l.version===q.order_version&&l.index===q.line_index);if(!line)return hold();
 const stock=selectedStock(stocks,q),r=q.recipe;
 if(typeof r.output_quantity!=="string"||typeof r.material_quantity!=="string"||r.confirmed_same_output_material_and_site!==true)return hold();
 const accepted=materialRequest(line,stock,r.output_quantity,r.material_quantity,r.confirmed_same_output_material_and_site);
 if(!accepted||accepted.recipe.output_quantity!==r.output_quantity||accepted.recipe.material_quantity!==r.material_quantity||accepted.recipe.output_unit!==r.output_unit||accepted.recipe.material_unit!==r.material_unit)return hold();
 const qty=million(line.quantity),per=million(r.material_quantity),basis=million(r.output_quantity),numerator=qty*per;
 if(basis<=0n||numerator%basis!==0n)return hold();const need=numerator/basis;if(!measured.has(stock.unit)&&need%SCALE!==0n)return hold();
 const recorded=stock.recorded===null?null:BigInt(stock.recorded)*1000n;
 const out:S["ReviewedMaterialResponse"]={basis:q.basis,order_id:q.order_id,order_version:q.order_version,line_index:q.line_index,stock_id:q.stock_id,stock_version:q.stock_version,work_day:q.work_day,output_item:line.item,output_unit:line.unit,output_quantity:materialDecimal(qty),material:stock.name,material_unit:stock.unit,recipe_material_quantity:materialDecimal(per),recipe_output_quantity:materialDecimal(basis),required_material:materialDecimal(need),last_recorded_on_hand:recorded===null?null:materialDecimal(recorded),conditional_shortfall:recorded===null?null:materialDecimal(need>recorded?need-recorded:0n),source:"founder_confirmed_recipe_for_selected_line",scope_origin:"selected_owner_records_not_venture_verified",stock_basis:recorded===null?"unknown":"last_recorded_not_a_physical_count",action_authorized:false};
 if(!materialResult(out,q,line,stock))return hold();return out;
}
// Actual physical counts are a separate local observation, never taken from the
// recorded quantity. Reuse the existing checked supply arithmetic on exact
// millionth atoms, so measured materials and whole packs follow one model.
const MAX=BigInt(Number.MAX_SAFE_INTEGER);
type CountFields={total:string;reserved:string;unusable:string;same:boolean;piles:""|"separate"|"overlap"};
function count(raw:string,unit:string,locale:"en"|"te"|"hi"):number|"missing"|"invalid"{
 if(raw==="")return "missing";const base=locale==="te"?0xc66:locale==="hi"?0x966:48;let script:number|null=null,txt="";
 for(const char of raw){if(char==="."){txt+=char;continue}const n=char.charCodeAt(0),s=n>=48&&n<=57?48:n>=base&&n<=base+9?base:null;if(s===null||script!==null&&script!==s)return "invalid";script=s;txt+=String(n-s)}
 if(!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(txt))return "invalid";const p=million(txt);if(p>MAX||!measured.has(unit)&&p%SCALE!==0n)return "invalid";return Number(p);
}
export function reviewFictionalUsable(need:string,unit:string,locale:"en"|"te"|"hi",f:CountFields):SupplyResult {
 if(!/^(?:0|[1-9]\d{0,27})(?:\.\d{0,5}[1-9])?$/.test(need)||!f.same)return {kind:"different"};const required=million(need);if(required>MAX)return {kind:"invalid"};
 const n=[count(f.total,unit,locale),count(f.reserved,unit,locale),count(f.unusable,unit,locale)];if(n.includes("invalid"))return {kind:"invalid"};if(n.includes("missing"))return {kind:"missing"};const [a,b,c]=n as number[];
 // Existing helper requires positive need; zero-material recipes need no supply
 // but still must not treat an uncounted stock as a confirmed available amount.
 const result=assessSupplyAtoms(required===0n?1:Number(required),a,b,c,f.piles);
 return required===0n&&"available" in result?{kind:"fits",available:result.available,shortage:0}:result;
}
