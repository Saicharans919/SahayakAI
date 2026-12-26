import {exactPacks,isMeasureUnit,readMilli,roundedExtendedPaise,type MeasureUnit,type ScaledMeasure} from "./scaledPackMeasure";
import {exactNumber} from "../../i18n/localNumbers";
import {checkOfferLabel} from "../f04_operate/customer-offer-model";
import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
export type PackLocale="en"|"te"|"hi";
export const packCharges=["delivery","tax","other"] as const;
export type PackCharge=typeof packCharges[number];
export type ChargeBasis=""|"no_extra"|"extra"|"unknown";
export type PackDraft={
 measurementUnit?:MeasureUnit;item:string;saleUnit:string;packUnit:string;match:boolean;wanted:string;perPack:string;
 minimum:""|"no_minimum"|"minimum_packs"|"unknown";minPacks:string;packPrice:string;
 validFrom:string;validUntil:string;buyOn:string;charges:Record<PackCharge,{basis:ChargeBasis;amount:string}>;
 complete:boolean;payTiming:""|"all_on_purchase"|"split_or_later"|"unknown";whatIf:boolean;salePrice:string;
};
export function blankPacks(item=""):PackDraft{return {item,saleUnit:"",packUnit:"",match:false,wanted:"",perPack:"",minimum:"",minPacks:"",packPrice:"",
 validFrom:"",validUntil:"",buyOn:"",charges:{delivery:{basis:"",amount:""},tax:{basis:"",amount:""},other:{basis:"",amount:""}},
 complete:false,payTiming:"",whatIf:false,salePrice:""};}
export type PackField="item"|"saleUnit"|"packUnit"|"match"|"wanted"|"perPack"|"minimum"|"minPacks"|"packPrice"|"validFrom"|"validUntil"|"buyOn"|PackCharge|"complete"|"salePrice";
export type PackResult={status:"missing"|"invalid"|"unit_mismatch"|"outside_dates"|"ready";field:PackField|null;
 measurement?:ScaledMeasure;exactTargetVsOutlay?:"short"|"equal"|"over";packs:number|null;totalUnits:number|null;surplus:number|null;subtotalPaise:number|null;outlayPaise:number|null;
 dueOnBuyDayPaise:number|null;targetPaidPaise:number|null;paidMinusOutlayPaise:number|null};
export function compareSupplierPacks(d:PackDraft,locale:PackLocale):PackResult{
 const out:PackResult={status:"ready",field:null,packs:null,totalUnits:null,surplus:null,subtotalPaise:null,outlayPaise:null,dueOnBuyDayPaise:null,targetPaidPaise:null,paidMinusOutlayPaise:null};
 const held=(status:PackResult["status"],field:PackField):PackResult=>({...out,status,field});
 for(const f of ["item","saleUnit","packUnit"] as const){
  const checked=checkOfferLabel(f==="item"?"item":"unit",d[f]);if(checked!=="valid")return held(checked,f);
 }
 const measured=d.measurementUnit!==undefined;
 if(measured&&(!isMeasureUnit(d.measurementUnit)||d.saleUnit.trim()!==d.measurementUnit))return held("unit_mismatch","saleUnit");
 if(d.saleUnit.trim()!==d.packUnit.trim())return held("unit_mismatch","packUnit");
 if(d.match!==true)return held("missing","match");
 const parsed=(text:string,kind:"quantity"|"rupees")=>exactNumber({text,locale},kind);
 const quantity=(v:string)=>measured?readMilli(v,locale):parsed(v,"quantity");
 const want=quantity(d.wanted);if(want.status!=="ok")return held(want.status,"wanted");
 const per=quantity(d.perPack);if(per.status!=="ok")return held(per.status,"perPack");
 let min=1;
 if(d.minimum==="minimum_packs"){const r=parsed(d.minPacks,"quantity");if(r.status!=="ok")return held(r.status,"minPacks");min=r.value;}
 else if(d.minimum!=="no_minimum")return held("missing","minimum");
 if(d.measurementUnit){
  const exact=exactPacks(want.value,per.value,min,d.measurementUnit);
  out.measurement=exact.measurement;out.packs=exact.packs;out.totalUnits=out.measurement.quotedMilli/1000;out.surplus=out.measurement.surplusMilli/1000;
 }else{ out.packs=Math.max(min,Math.ceil(want.value/per.value));out.totalUnits=out.packs*per.value;out.surplus=out.totalUnits-want.value;}

 for(const f of ["validFrom","validUntil","buyOn"] as const){
  if(!d[f])return held("missing",f);if(!recordedCivilDay(d[f]))return held("invalid",f);
 }
 if(d.validUntil<d.validFrom)return held("invalid","validUntil");
 if(d.buyOn<d.validFrom||d.buyOn>d.validUntil)return held("outside_dates","buyOn");
 const price=parsed(d.packPrice,"rupees");if(price.status!=="ok")return held(price.status,"packPrice");
 out.subtotalPaise=out.packs*price.value;
 let extras=0;
 for(const k of packCharges){
  const row=d.charges[k];
  if(row.basis==="no_extra")continue;
  if(row.basis!=="extra")return held("missing",k);
  const amt=parsed(row.amount,"rupees");if(amt.status!=="ok")return held(amt.status,k);
  extras+=amt.value; // additional fee for the whole quoted order, not per pack
 }
 if(d.complete!==true)return held("missing","complete");
 out.outlayPaise=out.subtotalPaise+extras;
 if(d.payTiming==="all_on_purchase")out.dueOnBuyDayPaise=out.outlayPaise;
 if(d.whatIf){const sale=parsed(d.salePrice,"rupees");if(sale.status!=="ok")return held(sale.status,"salePrice");
  if(out.measurement){const exact=BigInt(out.measurement.wantedMilli)*BigInt(sale.value)-BigInt(out.outlayPaise)*1000n;
    out.exactTargetVsOutlay=exact<0n?"short":exact>0n?"over":"equal"}
  out.targetPaidPaise=out.measurement?roundedExtendedPaise(out.measurement.wantedMilli,sale.value):want.value*sale.value;
  out.paidMinusOutlayPaise=out.targetPaidPaise-out.outlayPaise;
 }
 return out;
}