import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
import type {ReviewedUsableLotCount} from "./lotPhysicalCount";
import {safeSelectedDimensions} from "./measuredLotCoverage";
import {reviewSupplierOption,type SelectedPackOption} from "./supplierPackChoice";
import {blankPacks,type PackLocale,type PackDraft} from "./supplierPackEconomics";
import {displayMilli} from "./scaledPackMeasure";
type Residual=Readonly<{kind:"enough_today"|"enough_before_trial"|"short_today"|"short_before_trial";target:SelectedPackOption;count:ReviewedUsableLotCount;atoms:number;scale:1|1000}>;
export function residualNeed(q:SelectedPackOption,c:ReviewedUsableLotCount|null,today:string):Residual|null{
 if(q.kind!=="reviewed_supplier_pack_choice"||q.evidence!=="founder_report_only"||q.actionAuthorized!==false||!["original","second"].includes(q.option)||!c||c.kind!=="reviewed_usable_lot_count_v1"||c.source!=="founder_physical_count"||c.actionAuthorized!==false||c.target!==q||!safeSelectedDimensions(q)||
   !recordedCivilDay(today)||!recordedCivilDay(q.buyOn)||q.buyOn<today||c.countedOn!==today||!c.location.trim()||
   c.scale!==(q.measurement?1000:1)||c.neededAtoms!==(q.measurement?.wantedMilli??q.wantedUnits)||
   ![c.neededAtoms,c.countedAtoms,c.reservedAtoms,c.unusableAtoms,c.usableAtoms,c.remainingAtoms].every(n=>Number.isSafeInteger(n)&&n>=0)||
   c.countedAtoms-c.reservedAtoms-c.unusableAtoms!==c.usableAtoms||Math.max(0,c.neededAtoms-c.usableAtoms)!==c.remainingAtoms||
   c.comparisonDay!==(q.buyOn===today?"trial_day":"before_trial_recheck"))return null;
 return {kind:q.buyOn===today?(c.remainingAtoms===0?"enough_today":"short_today"):(c.remainingAtoms===0?"enough_before_trial":"short_before_trial"),target:q,count:c,atoms:c.remainingAtoms,scale:c.scale};
}
export function emptyResidualQuote(r:Residual):PackDraft{return {...blankPacks(r.target.item),wanted:r.scale===1000?displayMilli(r.atoms,"en"):String(r.atoms),
 saleUnit:r.target.unit,buyOn:r.target.buyOn,...(r.target.measurement?{measurementUnit:r.target.measurement.unit}:{})};}
export function reviewResidualQuote(r:Residual,d:PackDraft,l:PackLocale,today:string,affirmed:boolean):SelectedPackOption|null{
 const basis=residualNeed(r.target,r.count,today);
 if(!affirmed||!basis||!basis.atoms||basis.atoms!==r.atoms||basis.kind!==r.kind||basis.scale!==r.scale||d.item!==r.target.item||d.saleUnit!==r.target.unit||d.buyOn!==r.target.buyOn||d.measurementUnit!==r.target.measurement?.unit)return null;
 const reviewed=reviewSupplierOption(d,l,r.target.option);
 return reviewed&&(reviewed.measurement?.wantedMilli??reviewed.wantedUnits)===basis.atoms?reviewed:null;
}
