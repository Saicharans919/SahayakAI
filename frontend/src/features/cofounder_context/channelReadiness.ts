import {exactNumber} from "../../i18n/localNumbers.ts";
import {checkOfferLabel} from "../f04_operate/customer-offer-model.ts";

export type ChannelRoute="direct"|"marketplace"|"compare"|"unknown";
export type ChannelSource="own_check"|"buyer_confirmed"|"platform_written"|"platform_support"|"unknown";
export type ChannelReport=Readonly<{status:"reported_works"|"reported_unavailable"|"unknown";source:ChannelSource;checkedOn:string;scopeConfirmed:boolean}>;
export type ChannelFees=Readonly<{enabled:boolean;gross:string;fee:string;deliveryCharge:string;checkedOn:string;source:ChannelSource;
  scopeConfirmed:boolean;afterPaymentOnly:boolean;distinct:boolean}>;
export type ChannelDraft=Readonly<{locale:"en"|"te"|"hi";route:ChannelRoute;activity:string;workArea:string;sellArea:string;
  destination:string;platform:string;asOf:string;direct:ChannelReport;seller:ChannelReport;delivery:ChannelReport;fees:ChannelFees}>;
type ReportKey="direct"|"seller"|"delivery";
type CommonQuestion="activity"|"asOf"|"sellArea"|"workArea"|"platform"|"destination";
type Question=CommonQuestion|`${ReportKey}_${"status"|"source"|"checkedOn"|"scopeConfirmed"}`;
export type ChannelCheck=Readonly<{state:"not_selected"|"needs_check"|"reported_works"|"reported_unavailable";question:Question|null}>;
export type ChannelAssessment=Readonly<{direct:ChannelCheck;seller:ChannelCheck;delivery:ChannelCheck;marketplace:ChannelCheck;
  next:"identify_route"|"compare_routes"|"review_direct"|"review_marketplace"|"check_seller"|"check_delivery"|"check_direct"|"pause";
  fees:Readonly<{grossPaise:number;feePaise:number;deliveryChargePaise:number;afterChargesPaise:number}>|null;
  evidence:"founder_report_only";action_authorized:false;}>;
export const blankChannelReport=():ChannelReport=>({status:"unknown",source:"unknown",checkedOn:"",scopeConfirmed:false});
export const blankChannelFees=():ChannelFees=>({enabled:false,gross:"",fee:"",deliveryCharge:"",checkedOn:"",source:"unknown",
  scopeConfirmed:false,afterPaymentOnly:false,distinct:false});
export const blankChannelDraft=(locale:ChannelDraft["locale"],subject=""):ChannelDraft=>({
  locale,route:"unknown",activity:checkOfferLabel("item",subject)==="valid"?subject:"",
  workArea:"",sellArea:"",destination:"",platform:"",asOf:"",direct:blankChannelReport(),seller:blankChannelReport(),
  delivery:blankChannelReport(),fees:blankChannelFees(),
});
function day(s:string):boolean{
  if(typeof s!=="string"||s.length!==10||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
  const [y,m,d]=s.split("-").map(Number),leap=y%4===0&&(y%100!==0||y%400===0);
  return y>0&&m>=1&&m<=12&&d>=1&&d<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
}
export function channelLabel(s:unknown):s is string{return checkOfferLabel("item",s)==="valid";}
export function channelArea(s:unknown):s is string{
  return channelLabel(s)&&(/\p{L}/u.test(s)||/^\p{Nd}{6}$/u.test(s));
}
function sourceFor(kind:ReportKey,value:ChannelSource):boolean{
  return value==="own_check"||(kind==="direct"?value==="buyer_confirmed":value==="platform_written"||value==="platform_support");
}
const held=(question:Question):ChannelCheck=>Object.freeze({state:"needs_check",question});
const notSelected:ChannelCheck=Object.freeze({state:"not_selected",question:null});
function readReport(kind:ReportKey,report:ChannelReport,asOf:string):ChannelCheck{
  if(!report||(report.status!=="reported_works"&&report.status!=="reported_unavailable"))return held(`${kind}_status`);
  if(!sourceFor(kind,report.source))return held(`${kind}_source`);
  // An older observation may still be useful, but must not be relabeled applicable
  // to this explicit assessment day without a newly reviewed matching report.
  if(!day(report.checkedOn)||report.checkedOn!==asOf)return held(`${kind}_checkedOn`);
  if(report.scopeConfirmed!==true)return held(`${kind}_scopeConfirmed`);
  return Object.freeze({state:report.status,question:null});
}

/** The scope roles are independent authored labels, not jurisdiction IDs or verified platform coverage. */
export function reviewChannelReadiness(d:ChannelDraft):ChannelAssessment{
  const directSelected=d.route==="direct"||d.route==="compare",marketSelected=d.route==="marketplace"||d.route==="compare";
  const common=():CommonQuestion|null=>!channelLabel(d.activity)?"activity":!day(d.asOf)?"asOf":null;
  const direct=():ChannelCheck=>{
    if(!directSelected)return notSelected;
    const q=common();if(q)return held(q);
    if(!channelArea(d.sellArea))return held("sellArea");
    return readReport("direct",d.direct,d.asOf);
  };
  const seller=():ChannelCheck=>{
    if(!marketSelected)return notSelected;
    const q=common();if(q)return held(q);
    if(!channelLabel(d.platform))return held("platform");
    if(!channelArea(d.workArea))return held("workArea");
    if(!channelArea(d.sellArea))return held("sellArea");
    return readReport("seller",d.seller,d.asOf);
  };
  const delivery=():ChannelCheck=>{
    if(!marketSelected)return notSelected;
    const q=common();if(q)return held(q);
    if(!channelLabel(d.platform))return held("platform");
    if(!channelArea(d.sellArea))return held("sellArea");
    if(!channelArea(d.destination))return held("destination");
    return readReport("delivery",d.delivery,d.asOf);
  };
  const directResult=direct(),sellerResult=seller(),deliveryResult=delivery();
  const marketplace:ChannelCheck=!marketSelected?notSelected:
    sellerResult.state==="reported_unavailable"||deliveryResult.state==="reported_unavailable"?Object.freeze({state:"reported_unavailable",question:null}):
    sellerResult.state==="reported_works"&&deliveryResult.state==="reported_works"?Object.freeze({state:"reported_works",question:null}):
    sellerResult.state==="needs_check"?sellerResult:deliveryResult;
  const directWorks=directResult.state==="reported_works",marketWorks=marketplace.state==="reported_works";
  const next:ChannelAssessment["next"]=!directSelected&&!marketSelected?"identify_route":
    directWorks&&marketWorks?"compare_routes":directWorks?"review_direct":marketWorks?"review_marketplace":
    marketplace.state==="needs_check"?(sellerResult.state!=="reported_works"?"check_seller":"check_delivery"):
    directResult.state==="needs_check"?"check_direct":"pause";
  const f=d.fees;
  let fees:ChannelAssessment["fees"]=null;
  if(marketWorks&&f?.enabled===true&&f.scopeConfirmed===true&&f.afterPaymentOnly===true&&f.distinct===true&&
    sourceFor("seller",f.source)&&day(f.checkedOn)&&f.checkedOn===d.asOf){
    const n=(text:string)=>exactNumber({text,locale:d.locale},"rupees");
    const gross=n(f.gross),fee=n(f.fee),charge=n(f.deliveryCharge);
    if(gross.status==="ok"&&fee.status==="ok"&&charge.status==="ok")fees=Object.freeze({grossPaise:gross.value,feePaise:fee.value,
      deliveryChargePaise:charge.value,afterChargesPaise:gross.value-fee.value-charge.value});
  }
  return Object.freeze({direct:directResult,seller:sellerResult,delivery:deliveryResult,marketplace,next,fees,
    evidence:"founder_report_only",action_authorized:false});
}
