import {measuredCoverage,safeSelectedDimensions} from "./measuredLotCoverage";
import type {MeasureUnit} from "./scaledPackMeasure";
import type {SelectedPackOption} from "./supplierPackChoice";
import type {LotBuyerEvidence} from "./lotBuyerReply";
import type {CashOutcome} from "./supplierPackCashMath";
import {recordedCivilDay} from "../f04_operate/recorded-operation-date";
import {conditionalLotRecovery} from "../f04_operate/conditionalLotRecovery";
export type PackNext="recheckQuote"|"askDue"|"documentCash"|"resizeOrWait"|"findBuyer"|"retryBuyer"|"reviseOffer"|"askPriceOrUnits"|"reduceMinimum"|"checkCosts"|"tryNoSpend";
export type CostScope=Readonly<{complete:boolean;extraLotPaise:number|null;paidUnitFeePaise:number|null}>;
export type ConditionalAmounts=Readonly<{measurement?:Readonly<{unit:MeasureUnit;usedMilli:number;otherMilli:number;roundedGross:boolean;roundedShortfall:boolean}>;basis:"supplier_only"|"stated_direct_costs";pricePaise:number;usedUnits:number;otherUnits:number;possibleGrossPaise:number;comparisonPaise:number;uncoveredPaise:number}>;
export type PackDecision=Readonly<{kind:"pack";scope:"original"|"second";next:PackNext;unknown:PackNext;evidence:"founder_report_only";mayAttempt:true;actionAuthorized:false;amounts:ConditionalAmounts|null}>;
const natural=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0;
export function reviewSelectedLot(q:SelectedPackOption,cash:CashOutcome,buyer:LotBuyerEvidence|null,
 costs:CostScope,day:string):PackDecision{
 let amounts:ConditionalAmounts|null=null;
 const done=(next:PackNext):PackDecision=>({kind:"pack",scope:q.option,next,unknown:next,evidence:"founder_report_only",mayAttempt:true,actionAuthorized:false,amounts});
 if(!safeSelectedDimensions(q)||!recordedCivilDay(day)||!recordedCivilDay(q.buyOn)||q.buyOn<day||!recordedCivilDay(q.validFrom)||!recordedCivilDay(q.validUntil)||q.buyOn<q.validFrom||q.buyOn>q.validUntil||cash.reason==="outside_quote")return done("recheckQuote");
 const e=buyer?.kind==="reviewed_one_buyer_reply"&&buyer.choice===q&&buyer.evidence==="founder_report_only"&&buyer.actionAuthorized===false?buyer:null;
 const matched=e?.observedOn&&recordedCivilDay(e.observedOn)&&e.observedOn<=day&&e.observedOn<=q.buyOn&&e.appliesOn===q.buyOn;
 const terms=e?.response==="stated_terms"&&matched&&e.appliesOn===q.buyOn?e:null;
 const ask=nativeNext();function nativeNext():PackNext{
  if((matched&&e?.response==="declined")||(q.measurement?terms?.requestedMilli===0:terms?.requestedUnits===0))return "reviseOffer";
  if(q.dueOnBuyDayPaise===null||cash.reason==="unknown_due")return "askDue";
  if(cash.reason==="short")return "resizeOrWait";
  if(cash.reason!=="covered")return "documentCash";
  if(!terms)return e?.response==="no_reply"?"retryBuyer":"findBuyer";return "askPriceOrUnits";
 }
 if(terms&&natural(terms.unitPricePaise)&&natural(q.outlayPaise)){
  const complete=costs.complete&&natural(costs.extraLotPaise)&&natural(costs.paidUnitFeePaise),
   extra=complete?costs.extraLotPaise!:0,fee=complete?costs.paidUnitFeePaise!:0,total=q.outlayPaise+extra,
   basis=complete?"stated_direct_costs":"supplier_only";
  if(q.measurement){
   const x=measuredCoverage(q,terms,total,fee);
   if(x)amounts={basis,pricePaise:terms.unitPricePaise,usedUnits:x.usedMilli/1000,otherUnits:x.otherMilli/1000,
    possibleGrossPaise:x.gross,comparisonPaise:total,uncoveredPaise:x.uncovered,
    measurement:{unit:x.unit,usedMilli:x.usedMilli,otherMilli:x.otherMilli,roundedGross:x.roundedGross,roundedShortfall:x.roundedShortfall}};
  }else if(natural(terms.requestedUnits)&&terms.requestedMilli==null){
   const count=Math.min(terms.requestedUnits,q.quotedUnits),x=conditionalLotRecovery(count,terms.unitPricePaise,total,fee);
   if(x)amounts={basis,pricePaise:terms.unitPricePaise,usedUnits:count,otherUnits:q.quotedUnits-count,possibleGrossPaise:x.gross,comparisonPaise:x.outlay,uncoveredPaise:x.uncovered};
  }
 }
 if(ask!=="askPriceOrUnits"||!amounts)return done(ask);
 if(amounts.uncoveredPaise>0)return done("reduceMinimum");
 return done(amounts.basis==="supplier_only"?"checkCosts":"tryNoSpend");
}
