import {exactNumber,type NumberLocale} from "../../i18n/localNumbers";
import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
export type LotSource=""|"quote_not_paid"|"already_paid"|"estimate_only"|"unsure";
export type LotDecisionDraft={
 source:LotSource;originalDue:string;smaller:""|"no_quote"|"new_quote";originalUnits:string;smallUnits:string;
 smallAmount:string;smallDue:string;sameScope:boolean;freshQuote:boolean;
 cash:""|"unconfirmed"|"set_aside";cashFor:""|"original"|"smaller"|"either";heldAmount:string;heldOn:string;reserved:boolean;
};
export type LotBase={mode:"actual"|"hypothetical";upfrontPaise:number};
export type LotFactField=keyof LotDecisionDraft|"original";
export type LotIssue={kind:"check";field:LotFactField;reason:"missing"|"invalid"|"hypothetical"|"already_paid"|"not_smaller"|"not_lower"|"scope"};
export type LotFacts={
 kind:"reviewed";original:{source:Exclude<LotSource,"">;paise:number;due:string|null};
 alternative:null|{units:number;originalUnits:number;paise:number;due:string|null};
 setAside:null|{paise:number;on:string;forOriginal:boolean;forSmaller:boolean};
 cashBasis:"not_confirmed"|"different_or_unknown_day"|"matched";
};
// This is a local model of founder-reviewed statements. It does not describe a transport payload,
// classify a market, infer available funds, or decide what to buy.
export const newLotDecisionDraft=(mode:LotBase["mode"]):LotDecisionDraft=>({source:mode==="hypothetical"?"estimate_only":"",originalDue:"",smaller:"",originalUnits:"",smallUnits:"",
 smallAmount:"",smallDue:"",sameScope:false,freshQuote:false,cash:"",cashFor:"",heldAmount:"",heldOn:"",reserved:false});
export function inspectLotDecisionFacts(base:LotBase,d:LotDecisionDraft,locale:NumberLocale):LotFacts|LotIssue{
 const ask=(field:LotFactField,reason:LotIssue["reason"]):LotIssue=>({kind:"check",field,reason});
 if(!Number.isSafeInteger(base.upfrontPaise)||base.upfrontPaise<0||base.upfrontPaise>99999999)return ask("original","invalid");
 if(!["quote_not_paid","already_paid","estimate_only","unsure"].includes(d.source))return ask("source","missing");
 if(base.mode==="hypothetical"&&d.source!=="estimate_only")return ask("source","hypothetical");
 const source=d.source as Exclude<LotSource,"">;
 const due=source==="quote_not_paid"&&d.originalDue!==""?recordedCivilDay(d.originalDue):null;
 if(source==="quote_not_paid"&&d.originalDue!==""&&!due)return ask("originalDue","invalid");
 let alternative:LotFacts["alternative"]=null;
 if(d.smaller!=="no_quote"&&d.smaller!=="new_quote")return ask("smaller","missing");
 if(d.smaller==="new_quote"){
  if(source==="already_paid")return ask("smaller","already_paid");
  const oldUnits=exactNumber({text:d.originalUnits,locale},"quantity"),units=exactNumber({text:d.smallUnits,locale},"quantity");
  if(oldUnits.status!=="ok")return ask("originalUnits",oldUnits.status);
  if(units.status!=="ok")return ask("smallUnits",units.status);
  if(units.value>=oldUnits.value)return ask("smallUnits","not_smaller");
  if(d.sameScope!==true)return ask("sameScope","scope");
  if(d.freshQuote!==true)return ask("freshQuote","scope");
  const amount=exactNumber({text:d.smallAmount,locale},"rupees");if(amount.status!=="ok")return ask("smallAmount",amount.status);
  if(amount.value>=base.upfrontPaise)return ask("smallAmount","not_lower");
  const smallDue=d.smallDue!==""?recordedCivilDay(d.smallDue):null;
  if(d.smallDue!==""&&!smallDue)return ask("smallDue","invalid");
  alternative={units:units.value,originalUnits:oldUnits.value,paise:amount.value,due:smallDue};
 }
 let setAside:LotFacts["setAside"]=null,cashBasis:LotFacts["cashBasis"]="not_confirmed";
 if(d.cash==="set_aside"){
  if(!["original","smaller","either"].includes(d.cashFor)||(d.cashFor!=="original"&&!alternative))return ask("cashFor","scope");
  if(d.reserved!==true)return ask("reserved","scope");
  const held=exactNumber({text:d.heldAmount,locale},"rupees");if(held.status!=="ok")return ask("heldAmount",held.status);
  if(!d.heldOn)return ask("heldOn","missing");const heldDay=recordedCivilDay(d.heldOn);if(!heldDay)return ask("heldOn","invalid");
  const forOriginal=d.cashFor!=="smaller"&&source==="quote_not_paid"&&heldDay===due,forSmaller=d.cashFor!=="original"&&alternative!==null&&heldDay===alternative.due;
  if(forOriginal||forSmaller){setAside={paise:held.value,on:heldDay,forOriginal,forSmaller};cashBasis="matched";}
  else cashBasis="different_or_unknown_day"; // do not disclose an irrelevant amount
 }else if(d.cash!=="unconfirmed")return ask("cash","missing");
 return {kind:"reviewed",original:{source,paise:base.upfrontPaise,due},alternative,setAside,cashBasis};
}
