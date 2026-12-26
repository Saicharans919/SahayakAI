import {readMilli,isMeasureUnit,type ScaledMeasure} from "./scaledPackMeasure";
import {exactNumber} from "../../i18n/localNumbers";
import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
import {checkOfferLabel} from "../f04_operate/customer-offer-model";
import {compareSupplierPacks,type PackDraft,type PackLocale} from "./supplierPackEconomics";

export type SelectedPackOption=Readonly<{
 kind:"reviewed_supplier_pack_choice"; option:"original"|"second"; item:string; unit:string;
 measurement?:ScaledMeasure; wantedUnits:number; quotedUnits:number; packs:number; surplusUnits:number; buyOn:string; validFrom:string; validUntil:string;
 outlayPaise:number; dueOnBuyDayPaise:number|null; timing:"all_on_purchase"|"split_or_later"|"unknown";
 evidence:"founder_report_only"; actionAuthorized:false;
}>;
export type SupplierReply="no_reply"|"declined"|"fresh_quote";
type Scope=Readonly<{item:string;unit:string;wantedUnits:number;buyOn:string}>;
function demand(d:PackDraft,l:PackLocale):Scope|null{
 if(checkOfferLabel("item",d.item)!=="valid"||checkOfferLabel("unit",d.saleUnit)!=="valid"||!recordedCivilDay(d.buyOn))return null;
 if(d.measurementUnit!==undefined&&(!isMeasureUnit(d.measurementUnit)||d.saleUnit.trim()!==d.measurementUnit))return null;
 const n=d.measurementUnit?readMilli(d.wanted,l):exactNumber({text:d.wanted,locale:l},"quantity");
 return n.status==="ok"?{item:d.item.trim(),unit:d.saleUnit.trim(),wantedUnits:d.measurementUnit?n.value/1000:n.value,buyOn:d.buyOn}:null;
}
export function canReviewSupplierReply(d:PackDraft,l:PackLocale):boolean{return !!demand(d,l);}
export function reviewSupplierOption(d:PackDraft,l:PackLocale,source:SelectedPackOption["option"]):SelectedPackOption|null{
 const scope=demand(d,l);if(!scope)return null;
 // A hypothetical sale price is not part of a supplier's offer.
 const r=compareSupplierPacks({...d,whatIf:false,salePrice:""},l);
 if(r.status!=="ready"||r.outlayPaise===null||r.totalUnits===null||r.surplus===null||r.packs===null)return null;
 return Object.freeze({kind:"reviewed_supplier_pack_choice",option:source,...scope,...(r.measurement?{measurement:r.measurement}:{}),quotedUnits:r.totalUnits,surplusUnits:r.surplus,packs:r.packs,
   validFrom:d.validFrom,validUntil:d.validUntil,outlayPaise:r.outlayPaise,dueOnBuyDayPaise:r.dueOnBuyDayPaise,
   timing:d.payTiming==="all_on_purchase"||d.payTiming==="split_or_later"?d.payTiming:"unknown",evidence:"founder_report_only",actionAuthorized:false});
}
export type Comparison=Readonly<{status:"no_reply"|"declined"|"scope_unknown"|"scope_mismatch"|"terms_missing"|"comparable"; original:SelectedPackOption|null;
 second:SelectedPackOption|null; secondMinusOriginalPaise:number|null; secondMinusOriginalUnits:number|null}>;
export function compareReviewedReplies(first:PackDraft,reply:SupplierReply,other:PackDraft|null,match:boolean,l:PackLocale):Comparison{
 const original=reviewSupplierOption(first,l,"original");
 const incomplete=(status:Comparison["status"],second:SelectedPackOption|null=null):Comparison=>Object.freeze({status,original,second,secondMinusOriginalPaise:null,secondMinusOriginalUnits:null});
 if(reply==="no_reply"||reply==="declined")return incomplete(reply);
 const a=demand(first,l),b=other&&demand(other,l);
 if(reply!=="fresh_quote"||!a||!b||!other||match!==true)return incomplete("scope_unknown");
 if(first.measurementUnit!==other.measurementUnit||a.item!==b.item||a.unit!==b.unit||a.wantedUnits!==b.wantedUnits||a.buyOn!==b.buyOn)return incomplete("scope_mismatch");
 const second=reviewSupplierOption(other,l,"second");
 if(!original||!second)return incomplete("terms_missing",second);
 return Object.freeze({status:"comparable",original,second,secondMinusOriginalPaise:second.outlayPaise-original.outlayPaise,secondMinusOriginalUnits:original.measurement&&second.measurement?(second.measurement.surplusMilli-original.measurement.surplusMilli)/1000:second.surplusUnits-original.surplusUnits});
}
