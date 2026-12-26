import {assessSupplyAtoms,readCount} from "../usable_supply_check/model";
import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
import {checkOfferLabel} from "../f04_operate/customer-offer-model";
import type {SelectedPackOption} from "./supplierPackChoice";
import {isMeasureUnit,readMilli} from "./scaledPackMeasure";
import type {PackLocale} from "./supplierPackEconomics";
import type {Piles} from "../founder_canvas/operating-stock-rehearsal-model";

export type ReviewedUsableLotCount=Readonly<{
 kind:"reviewed_usable_lot_count_v1";target:SelectedPackOption;countedOn:string;location:string;scale:1|1000;
 neededAtoms:number;countedAtoms:number;reservedAtoms:number;unusableAtoms:number;usableAtoms:number;remainingAtoms:number;
 comparisonDay:"trial_day"|"before_trial_recheck";source:"founder_physical_count";actionAuthorized:false;
}>;
export type LotCountDraft=Readonly<{site:string;countedOn:string;sameSite:boolean;sameItemAndUnit:boolean;
 form:""|"same"|"different"|"unknown";onHand:string;reserved:string;unusable:string;piles:Piles}>;
export const blankLotCount=():LotCountDraft=>({site:"",countedOn:"",sameSite:false,sameItemAndUnit:false,form:"",onHand:"",reserved:"",unusable:"",piles:""});
export type LotCountIssue="target"|"site"|"same"|"form"|"date"|"missing"|"invalid"|"overlap"|"overcount"|"piles";
export type LotCountResult=Readonly<{status:"hold";issue:LotCountIssue}>|Readonly<{status:"reviewed";count:ReviewedUsableLotCount}>;
const hold=(issue:LotCountIssue):LotCountResult=>({status:"hold",issue});
export function reviewLotPhysicalCount(target:SelectedPackOption,d:LotCountDraft,l:PackLocale,today:string):LotCountResult{
 if(target.kind!=="reviewed_supplier_pack_choice"||target.evidence!=="founder_report_only"||target.actionAuthorized!==false||
    checkOfferLabel("item",target.item)!=="valid"||checkOfferLabel("unit",target.unit)!=="valid"||
    !recordedCivilDay(today)||!recordedCivilDay(target.buyOn)||target.buyOn<today) return hold("target");
 const m=target.measurement, scale=m?1000:1, needed=m?m.wantedMilli:target.wantedUnits;
 if(!Number.isSafeInteger(needed)||needed<1||m&&(!isMeasureUnit(m.unit)||m.unit!==target.unit||m.scale!==1000||needed/1000!==target.wantedUnits))return hold("target");
 if(typeof d.site!=="string"||d.site.length>48||checkOfferLabel("item",d.site)!=="valid")return hold("site");
 if(d.sameSite!==true||d.sameItemAndUnit!==true)return hold("same");
 if(d.form!=="same")return hold("form");
 if(!recordedCivilDay(d.countedOn)||d.countedOn!==today)return hold("date");
 const nums=[d.onHand,d.reserved,d.unusable].map(v=>{if(!m)return readCount({text:v,locale:l});const n=readMilli(v,l,true);return n.status==="ok"?n.value:n.status});
 if(nums.includes("invalid"))return hold("invalid");if(nums.includes("missing"))return hold("missing");
 const [countedAtoms,reservedAtoms,unusableAtoms]=nums;
 if(typeof countedAtoms!=="number"||typeof reservedAtoms!=="number"||typeof unusableAtoms!=="number")return hold("missing");
 if(d.piles!=="separate"&&d.piles!=="overlap")return hold("piles");
 const r=assessSupplyAtoms(needed,countedAtoms,reservedAtoms,unusableAtoms,d.piles);
 if(r.kind!=="fits"&&r.kind!=="short")return hold(r.kind==="different"?"same":r.kind);
 return {status:"reviewed",count:Object.freeze({kind:"reviewed_usable_lot_count_v1",target,countedOn:d.countedOn,location:d.site.trim(),scale,neededAtoms:needed,countedAtoms,reservedAtoms,unusableAtoms,
 usableAtoms:r.available,remainingAtoms:r.shortage,comparisonDay:target.buyOn===today?"trial_day":"before_trial_recheck",source:"founder_physical_count",actionAuthorized:false})};
}