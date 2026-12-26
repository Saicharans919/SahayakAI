import type {SelectedPackOption} from "./supplierPackChoice";
import {reviewSupplierOption} from "./supplierPackChoice";
import {compareSupplierPacks,type PackDraft,type PackLocale} from "./supplierPackEconomics";
import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
import {exactNumber} from "../../i18n/localNumbers";
import {readMilli} from "./scaledPackMeasure";
export type Basis="same_conditions_reconfirmed"|"new_terms_reported";
export type ReviewedLotRevision=Readonly<{kind:"reviewed_lot_revision_v1";original:SelectedPackOption;revised:SelectedPackOption;termsBasis:Basis;supplierReportedOn:string;evidence:"founder_report_only";actionAuthorized:false}>;
export type RevisionMode=""|"no_reply"|"declined"|Basis;
export type RevisionDraft=Readonly<{mode:RevisionMode;supplierReportedOn:string;target:string;buyOn:string;newTerms:PackDraft|null;fresh:boolean}>;
type Issue="no_reply"|"declined"|"choose"|"date"|"scope"|"different_target"|"terms"|"fresh";
export type RevisionResult=Readonly<{status:"hold";issue:Issue;field?:string}>|Readonly<{status:"reviewed";revision:ReviewedLotRevision}>;
const hold=(issue:Issue,field?:string):RevisionResult=>({status:"hold",issue,...(field?{field}:{})});
export function reviewLotRevision(original:SelectedPackOption,originalTerms:PackDraft,d:RevisionDraft,l:PackLocale,asOf:string):RevisionResult{
 if(d.mode==="no_reply"||d.mode==="declined")return hold(d.mode);
 if(d.mode!=="same_conditions_reconfirmed"&&d.mode!=="new_terms_reported")return hold("choose");
 if(!recordedCivilDay(asOf)||!recordedCivilDay(d.supplierReportedOn)||d.supplierReportedOn>asOf||!recordedCivilDay(d.buyOn)||d.buyOn<asOf||d.supplierReportedOn>d.buyOn)return hold("date");
 if(!d.fresh)return hold("fresh");
 const source=reviewSupplierOption(originalTerms,l,original.option);
 if(!source||source.item!==original.item||source.unit!==original.unit||source.buyOn!==original.buyOn||source.validFrom!==original.validFrom||source.validUntil!==original.validUntil||
   source.packs!==original.packs||source.quotedUnits!==original.quotedUnits||source.wantedUnits!==original.wantedUnits||source.surplusUnits!==original.surplusUnits||
   source.measurement?.perPackMilli!==original.measurement?.perPackMilli||source.measurement?.unit!==original.measurement?.unit||source.outlayPaise!==original.outlayPaise||source.timing!==original.timing||source.dueOnBuyDayPaise!==original.dueOnBuyDayPaise)return hold("scope");
 const target=source.measurement?readMilli(d.target,l):exactNumber({text:d.target,locale:l},"quantity");
 if(target.status!=="ok"||target.value===(source.measurement?source.measurement.wantedMilli:source.wantedUnits))return hold("different_target");
 let draft:PackDraft;
 if(d.mode==="same_conditions_reconfirmed"){
   draft={...originalTerms,wanted:d.target,buyOn:d.buyOn,whatIf:false,salePrice:""};
 }else{
   if(!d.newTerms)return hold("terms");
   const terms=d.newTerms;
   if(terms.item.trim()!==source.item||terms.saleUnit.trim()!==source.unit||terms.measurementUnit!==source.measurement?.unit||terms.buyOn!==d.buyOn)return hold("scope");
   const n=source.measurement?readMilli(terms.wanted,l):exactNumber({text:terms.wanted,locale:l},"quantity");
   if(n.status!=="ok"||n.value!==target.value)return hold("different_target");
   draft={...terms,whatIf:false,salePrice:""};
 }
 const result=compareSupplierPacks(draft,l),revised=reviewSupplierOption(draft,l,original.option);
 if(!revised)return hold("terms",result.field??undefined);
 return Object.freeze({status:"reviewed",revision:Object.freeze({kind:"reviewed_lot_revision_v1",original,revised,termsBasis:d.mode,supplierReportedOn:d.supplierReportedOn,evidence:"founder_report_only",actionAuthorized:false})});
}