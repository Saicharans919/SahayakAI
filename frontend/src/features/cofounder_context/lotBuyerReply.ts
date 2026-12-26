import {readMilli} from "./scaledPackMeasure";
import {exactNumber} from "../../i18n/localNumbers";
import {checkOfferLabel} from "../f04_operate/customer-offer-model";
import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
import type {PackLocale} from "./supplierPackEconomics";
import type {SelectedPackOption} from "./supplierPackChoice";

export type BuyerReplyKind="not_asked"|"no_reply"|"declined"|"stated_terms";
export type BuyerDraft=Readonly<{response:BuyerReplyKind|""; observedOn:string; appliesOn:string; item:string; unit:string; price:string; units:string; affirmed:boolean}>;
export const blankBuyer=():BuyerDraft=>({response:"",observedOn:"",appliesOn:"",item:"",unit:"",price:"",units:"",affirmed:false});
export type LotBuyerEvidence=Readonly<{kind:"reviewed_one_buyer_reply"; choice:SelectedPackOption;response:BuyerReplyKind;observedOn:string|null;
 appliesOn:string|null;unitPricePaise:number|null;requestedUnits:number|null;requestedMilli?:number|null;evidence:"founder_report_only";actionAuthorized:false}>;
type Issue="response"|"date"|"scope"|"terms"|"price"|"units";
export type BuyerReview=Readonly<{status:"check";issue:Issue}>|Readonly<{status:"ready";result:LotBuyerEvidence}>;
// A founder observation may concern a later planned date, but it cannot have happened
// after this review. Use the pilot's displayed India calendar day, not UTC date slicing.
export function indiaReviewDay(now:Date):string{
 const p=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const get=(k:string)=>p.find(x=>x.type===k)?.value??"";return [get("year"),get("month"),get("day")].join("-");
}
export function reviewLotBuyer(choice:SelectedPackOption,d:BuyerDraft,l:PackLocale,asOf:string):BuyerReview{
 const check=(issue:Issue):BuyerReview=>({status:"check",issue});
 const response=d.response;if(!response||!["not_asked","no_reply","declined","stated_terms"].includes(response))return check("response");
 const done=(observedOn:string|null,appliesOn:string|null,unitPricePaise:number|null,requestedUnits:number|null,requestedMilli:number|null=null):BuyerReview=>Object.freeze({status:"ready",result:Object.freeze({kind:"reviewed_one_buyer_reply",choice,response,observedOn,appliesOn,unitPricePaise,requestedUnits,...(choice.measurement?{requestedMilli}:{}),evidence:"founder_report_only",actionAuthorized:false})});
 if(response==="not_asked"||response==="no_reply")return done(null,null,null,null);
 if(!recordedCivilDay(asOf)||!recordedCivilDay(d.observedOn)||!recordedCivilDay(d.appliesOn)||d.observedOn>asOf||d.observedOn>d.appliesOn)return check("date");
 if(d.affirmed!==true||d.appliesOn!==choice.buyOn||checkOfferLabel("item",d.item)!=="valid"||checkOfferLabel("unit",d.unit)!=="valid"||d.item.trim()!==choice.item||d.unit.trim()!==choice.unit)return check("scope");
 if(response==="declined")return done(d.observedOn,d.appliesOn,null,null);
 if(d.price===""&&d.units==="")return check("terms");
 let price:number|null=null,units:number|null=null,milli:number|null=null;
 if(d.price!==""){const x=exactNumber({text:d.price,locale:l},"rupees");if(x.status!=="ok")return check("price");price=x.value}
 if(d.units!==""&&choice.measurement){const q=readMilli(d.units,l,true);if(q.status!=="ok")return check("units");milli=q.value;units=q.value/1000}
 else if(d.units!==""){
   const x=exactNumber({text:d.units,locale:l},"quantity");
   if(x.status==="ok")units=x.value;
   else if(d.units==="0"||l==="te"&&d.units==="\u0c66"||l==="hi"&&d.units==="\u0966")units=0;
   else return check("units");
 }
 return done(d.observedOn,d.appliesOn,price,units,milli);
}