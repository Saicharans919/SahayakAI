import {safeSelectedDimensions} from "./measuredLotCoverage";
import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
import type {ReviewedLotRevision} from "./lotRevision";
import type {SelectedPackOption} from "./supplierPackChoice";

const paise=(x:number)=>Number.isSafeInteger(x)&&x>=0;
function validTerms(q:SelectedPackOption){
 return q.kind==="reviewed_supplier_pack_choice"&&q.evidence==="founder_report_only"&&q.actionAuthorized===false&&
   !!q.item.trim()&&!!q.unit.trim()&&safeSelectedDimensions(q)&&paise(q.outlayPaise)&&
   [q.buyOn,q.validFrom,q.validUntil].every(k=>!!recordedCivilDay(k))&&q.validFrom<=q.buyOn&&q.buyOn<=q.validUntil&&
   (q.timing==="all_on_purchase"?q.dueOnBuyDayPaise===q.outlayPaise:(q.timing==="split_or_later"||q.timing==="unknown")&&q.dueOnBuyDayPaise===null);
}
export function compareRevision(original:SelectedPackOption,r:ReviewedLotRevision,today:string){
 const b=r.revised;
 if(r.kind!=="reviewed_lot_revision_v1"||r.evidence!=="founder_report_only"||r.actionAuthorized!==false||
   r.original!==original||b===original||!validTerms(original)||!validTerms(b)||b.item!==original.item||b.unit!==original.unit||
   b.option!==original.option||b.measurement?.unit!==original.measurement?.unit||b.wantedUnits===original.wantedUnits||
   (r.termsBasis!=="same_conditions_reconfirmed"&&r.termsBasis!=="new_terms_reported")||!recordedCivilDay(today)||!recordedCivilDay(r.supplierReportedOn)||
   r.supplierReportedOn>today||r.supplierReportedOn>b.buyOn||b.buyOn<today)return null;
 const oldDue=original.dueOnBuyDayPaise,newDue=b.dueOnBuyDayPaise;
 return {outlayChange:b.outlayPaise-original.outlayPaise,
   dueChange:b.buyOn===original.buyOn&&oldDue!==null&&newDue!==null?newDue-oldDue:null,
   dueBasis:original.buyOn!==b.buyOn?"different_day":oldDue===null||newDue===null?"unknown_due":"same_day",
   surplusChange:(b.measurement?.surplusMilli??b.surplusUnits)-(original.measurement?.surplusMilli??original.surplusUnits),
   scale:b.measurement?1000:1,originalCurrent:original.buyOn>=today} as const;
}
