import { exactNumber, type NumberLocale } from "../../i18n/localNumbers";

export type FeeTreatment="unknown"|"none"|"deducted"|"included"|"separate";
export type FinalTreatment="unknown"|"none"|"included"|"separate";
export type QuoteDraft={
  net:string;payDay:string;instalment:string;count:string;first:string;last:string;
  fee:FeeTreatment;feeAmount:string;feeDay:string;final:FinalTreatment;finalAmount:string;finalDay:string;
  fixed:boolean;distinct:boolean;
};
export function blankQuote():QuoteDraft {return {net:"",payDay:"",instalment:"",count:"",first:"",last:"",fee:"unknown",feeAmount:"",feeDay:"",final:"unknown",finalAmount:"",finalDay:"",fixed:false,distinct:false};}
function civil(s:string){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
  const [y,m,d]=s.split("-").map(Number),leap=y%4===0&&(y%100!==0||y%400===0);
  return y>=1&&m>=1&&m<=12&&d>=1&&d<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
}
export type Question="net"|"schedule"|"fee"|"feeDetails"|"final"|"finalDetails"|"duplicate"|"fixed";
type Due={amount:number;day:string};
type Answer={kind:"quote";net:number;payDay:string;each:number;count:number;first:string;last:string;
  fee:Due|null;final:Due|null;installmentSum:number;total:number;aboveNet:number|null;prePayoutFee:boolean;firstBeforePayout:boolean};
type Hold={kind:"hold";question:Question};
const hold=(question:Question):Hold=>({kind:"hold",question});
export function reviewWrittenFinance(d:QuoteDraft,locale:NumberLocale):Answer|Hold{
  const parse=(s:string,kind:"rupees"|"quantity"="rupees")=>{const n=exactNumber({text:s,locale},kind);return n.status==="ok"?n.value:null;};
  const net=parse(d.net);if(net===null||!civil(d.payDay))return hold("net");
  const each=parse(d.instalment),n=parse(d.count,"quantity");
  if(each===null||n===null||!civil(d.first)||!civil(d.last)||(n===1?d.first!==d.last:d.first>=d.last))return hold("schedule");
  if(!["none","deducted","included","separate"].includes(d.fee))return hold("fee");
  const extra=(a:string,day:string):Due|null=>{const amount=parse(a);return amount!==null&&amount>0&&civil(day)?{amount,day}:null;};
  const fee=d.fee==="separate"?extra(d.feeAmount,d.feeDay):null;
  if(d.fee==="separate"?!fee:!!(d.feeAmount||d.feeDay))return hold("feeDetails");
  if(!["none","included","separate"].includes(d.final))return hold("final");
  const final=d.final==="separate"?extra(d.finalAmount,d.finalDay):null;
  if(d.final==="separate"?(!final||final.day<d.last):!!(d.finalAmount||d.finalDay))return hold("finalDetails");
  if(fee&&final&&(d.distinct!==true||(fee.amount===final.amount&&fee.day===final.day)))return hold("duplicate");
  if(d.fixed!==true)return hold("fixed");
  const installmentSum=each*n,total=installmentSum+(fee?.amount??0)+(final?.amount??0);
  return {kind:"quote",net,payDay:d.payDay,each,count:n,first:d.first,last:d.last,fee,final,installmentSum,total,
    aboveNet:total>=net?total-net:null,prePayoutFee:!!fee&&fee.day<d.payDay,firstBeforePayout:d.first<d.payDay};
}
