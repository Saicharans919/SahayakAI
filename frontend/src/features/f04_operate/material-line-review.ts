import type { OrderResponse } from "../../api/client";
import { recordedCivilDay } from "./recorded-operation-date";
export type MaterialSource={id:string;name:string;unit:string;recorded:number|null;version:number};
export type OutputSource={id:string;version:number;index:number;day:string;item:string;unit:string;quantity:string;ordinal:number};
/** Exact recorded line identity carried from a linked case/order detail. */
export type LinkedMaterialLine=Readonly<Omit<OutputSource,"ordinal">>;
export type LinkedMaterialTarget=Readonly<LinkedMaterialLine&{ventureId:string;caseRevision:number}>;
export type MaterialRequest={basis:"reviewed_material_v1";order_id:string;order_version:number;line_index:number;stock_id:string;stock_version:number;work_day:string;
 recipe:{output_quantity:string;output_unit:string;material_quantity:string;material_unit:string;confirmed_same_output_material_and_site:true}};
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const measured=new Set(["kg","g","L","mL","ml","m","cm","m²"]);
const ver=(x:unknown):x is number=>typeof x==="number"&&Number.isInteger(x)&&x>0&&x<=2147483647;
const clear=(x:unknown,max:number):x is string=>typeof x==="string"&&x===x.trim()&&x.length>0&&x.length<=max&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(x);
const dec=/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/u;
const million=(s:string)=>{const [a,b=""]=s.split(".");return BigInt(a)*1000000n+BigInt(b.padEnd(6,"0"));};
function quantity(s:unknown,unit:string,zero:boolean):string|null{
 const n=typeof s==="number"&&Number.isFinite(s)?String(s):s;
 if(typeof n!=="string"||!dec.test(n))return null;const k=million(n);
 return (zero?k>=0n:k>0n)&&(measured.has(unit)||k%1000000n===0n)?n:null;
}
// Admit a single digit script before normalizing. A mixed token is not a reviewed quantity.
export function literalQty(s:string):string|null{
 const scripts=[/[0-9]/u,/[०-९]/u,/[౦-౯]/u].filter(pattern=>pattern.test(s));
 if(scripts.length>1)return null;
 return s.replace(/[०-९]/gu,c=>String(c.charCodeAt(0)-0x966)).replace(/[౦-౯]/gu,c=>String(c.charCodeAt(0)-0xc66));
}
function availableMaterialOrders(orders:readonly OrderResponse[]):OutputSource[]{
 const ids=new Map<string,number>();for(const o of orders)if(o&&typeof o.id==="string")ids.set(o.id,(ids.get(o.id)??0)+1);
 return orders.flatMap((o,ord)=>{const day=recordedCivilDay(o?.scheduled_for);if(!o||!uuid.test(o.id)||ids.get(o.id)!==1||!ver(o.record_version)||o.status!=="confirmed"||!day||!Array.isArray(o.items))return [];
 return o.items.flatMap((line,index)=>{if(!line||typeof line!=="object"||Array.isArray(line)||index>499)return [];const v=line as Record<string,unknown>;
 if(!clear(v.name,160)||!clear(v.unit,30))return [];const q=quantity(v.qty,v.unit,false);return q===null?[]:[{id:o.id,version:o.record_version,index,day,item:v.name,unit:v.unit,quantity:q,ordinal:ord+1}];});});
}
export function materialOrders(orders:readonly OrderResponse[],day:string):OutputSource[]{
 return recordedCivilDay(day)?availableMaterialOrders(orders).filter(line=>line.day===day):[];
}
/** Re-admit a bounded line from the private linked-order detail response. */
export function linkedMaterialLine(order:{order_id:unknown;order_version:unknown;scheduled_for:unknown;order_status:unknown},line:{line_index:unknown;item:unknown;unit:unknown;quantity:unknown}):LinkedMaterialLine|null{
 const day=recordedCivilDay(order.scheduled_for);
 if(typeof order.order_id!=="string"||!uuid.test(order.order_id)||!ver(order.order_version)||order.order_status!=="confirmed"||!day||
    typeof line.line_index!=="number"||!Number.isInteger(line.line_index)||line.line_index<0||line.line_index>499||
    !clear(line.item,160)||!clear(line.unit,30)||typeof line.quantity!=="string")return null;
 const q=quantity(line.quantity,line.unit,false);
 return q===null?null:Object.freeze({id:order.order_id,version:order.order_version,index:line.line_index,day,item:line.item,unit:line.unit,quantity:q});
}
export function sameMaterialLine(a:LinkedMaterialLine,b:LinkedMaterialLine):boolean{
 return a.id===b.id&&a.version===b.version&&a.index===b.index&&a.day===b.day&&a.item===b.item&&a.unit===b.unit&&
  quantity(a.quantity,a.unit,false)!==null&&quantity(b.quantity,b.unit,false)!==null&&million(a.quantity)===million(b.quantity);
}
export function matchLinkedMaterialLine(orders:readonly OrderResponse[],line:LinkedMaterialLine):OutputSource|null{
 const matches=materialOrders(orders,line.day).filter(x=>sameMaterialLine(x,line));
 return matches.length===1?matches[0]!:null;
}
export function materialOrderDays(orders:readonly OrderResponse[]):string[]{
 return [...new Set(availableMaterialOrders(orders).map(line=>line.day))].sort();
}
export function usableMaterial(s:MaterialSource){return uuid.test(s.id)&&ver(s.version)&&clear(s.name,120)&&clear(s.unit,30);}
export function materialRequest(line:OutputSource,stock:MaterialSource,out:string,material:string,ok:boolean):MaterialRequest|null{
 const d=quantity(literalQty(out),line.unit,false),n=quantity(literalQty(material),stock.unit,true);
 if(!ok||!d||!n||!usableMaterial(stock)||!ver(line.version)||!uuid.test(line.id)||!recordedCivilDay(line.day))return null;
 return {basis:"reviewed_material_v1",order_id:line.id,order_version:line.version,line_index:line.index,stock_id:stock.id,stock_version:stock.version,work_day:line.day,
 recipe:{output_quantity:d,output_unit:line.unit,material_quantity:n,material_unit:stock.unit,confirmed_same_output_material_and_site:true}};
}
const canonical=/^(?:0|[1-9]\d{0,27})(?:\.\d{0,5}[1-9])?$/u;
export type MaterialResult={need:string;stock:string|null;gap:string|null;unit:string};
export function materialResult(raw:unknown,q:MaterialRequest,line:OutputSource,stock:MaterialSource):MaterialResult|null{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const a=raw as Record<string,unknown>;const exact={basis:q.basis,order_id:q.order_id,order_version:q.order_version,line_index:q.line_index,stock_id:q.stock_id,stock_version:q.stock_version,work_day:q.work_day,
  output_item:line.item,output_unit:line.unit,material:stock.name,material_unit:stock.unit,source:"founder_confirmed_recipe_for_selected_line",scope_origin:"selected_owner_records_not_venture_verified",action_authorized:false};
 if(Object.entries(exact).some(([k,v])=>a[k]!==v))return null;
 const allowed=new Set([...Object.keys(exact),"output_quantity","recipe_material_quantity","recipe_output_quantity","required_material","last_recorded_on_hand","conditional_shortfall","stock_basis"]);
 if(Object.keys(a).length!==allowed.size||Object.keys(a).some(k=>!allowed.has(k)))return null;
 const fine=(x:unknown):x is string=>typeof x==="string"&&canonical.test(x);
 for(const [key,s] of [["output_quantity",line.quantity],["recipe_material_quantity",q.recipe.material_quantity],["recipe_output_quantity",q.recipe.output_quantity]]){
  const v=a[key];if(!fine(v)||million(v)!==million(s))return null;
 }
 if(!fine(a.required_material))return null;const needed=million(a.required_material);
 if(needed*million(q.recipe.output_quantity)!==million(line.quantity)*million(q.recipe.material_quantity)||(!measured.has(stock.unit)&&needed%1000000n!==0n))return null;
 if(a.stock_basis==="unknown"&&a.last_recorded_on_hand===null&&a.conditional_shortfall===null)return {need:a.required_material,stock:null,gap:null,unit:stock.unit};
 if(a.stock_basis!=="last_recorded_not_a_physical_count"||stock.recorded===null||!Number.isSafeInteger(stock.recorded)||!fine(a.last_recorded_on_hand)||!fine(a.conditional_shortfall))return null;
 const rec=million(a.last_recorded_on_hand),gap=million(a.conditional_shortfall);if(rec!==BigInt(stock.recorded)*1000n||(!measured.has(stock.unit)&&rec%1000000n!==0n)||gap!==(needed>rec?needed-rec:0n))return null;
 return {need:a.required_material,stock:a.last_recorded_on_hand,gap:a.conditional_shortfall,unit:stock.unit};
}