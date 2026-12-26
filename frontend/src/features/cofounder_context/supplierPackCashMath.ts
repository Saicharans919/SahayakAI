import {safeSelectedDimensions} from "./measuredLotCoverage";
import {exactNumber} from "../../i18n/localNumbers";
import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
import type {PackLocale} from "./supplierPackEconomics";

// One source of truth: the explicitly selected, reviewed supplier answer.
import type {SelectedPackOption} from "./supplierPackChoice";
export type SelectedTerms=SelectedPackOption;
export type Funds=Readonly<{heldOn:string;amount:string;reserved:boolean}>;
export type CashOutcome=Readonly<{reason:"outside_quote"|"unknown_due"|"unknown_cash"|"later_cash"|"unreserved"|"short"|"covered";duePaise:number|null;gapPaise:number|null}>;
export const blankFunds=():Funds=>({heldOn:"",amount:"",reserved:false});
const nat=(v:unknown,min=0)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=min;
// The as-of day is the device's civil day for the Phase-1 India business pilot; never accept a future expectation as cash already held.
export function businessDay(now=new Date()):string{
 const p=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const v=(t:string)=>p.find(x=>x.type===t)?.value; return v("year")+"-"+v("month")+"-"+v("day");
}
export function comparePackCash(q:SelectedTerms, d:Funds, locale:PackLocale, asOf:string):CashOutcome{
 const hold=(reason:CashOutcome["reason"],duePaise:number|null=null):CashOutcome=>({reason,duePaise,gapPaise:null});
 if(q.kind!=="reviewed_supplier_pack_choice"||!(q.option==="original"||q.option==="second")||q.evidence!=="founder_report_only"||q.actionAuthorized!==false||
    !q.item.trim()||!q.unit.trim()||!safeSelectedDimensions(q)||
    ![asOf,q.buyOn,q.validFrom,q.validUntil].every(k=>recordedCivilDay(k)!==null)||q.buyOn<q.validFrom||q.buyOn>q.validUntil||asOf>q.buyOn||!nat(q.outlayPaise))return hold("outside_quote");
 // A displayed outlay (including charges) is not necessarily the amount payable on this day.
 const due=q.dueOnBuyDayPaise;
 if(q.timing!=="all_on_purchase"||due===null||!nat(due)||due!==q.outlayPaise)return hold("unknown_due");
 const cash=exactNumber({text:d.amount,locale},"rupees");
 if(cash.status!=="ok"||!recordedCivilDay(d.heldOn))return hold("unknown_cash",due);
 if(d.heldOn>asOf||d.heldOn>q.buyOn)return hold("later_cash",due);
 if(d.reserved!==true)return hold("unreserved",due);
 return {reason:cash.value<due?"short":"covered",duePaise:due,gapPaise:Math.max(0,due-cash.value)};
}
