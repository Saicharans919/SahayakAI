import {exactNumber} from "../../i18n/localNumbers.ts";
import {cashReviewDay} from "./cash-review-day.ts";
import {calendarDay,projectServiceUnitEstimate,serviceUnitCostKinds,type ServiceUnitCostKind,type ServiceUnitTiming,
  type ServiceUnitEstimate,type ServiceUnitEstimateDraft} from "./serviceUnitEstimate.ts";

export type UnitFundingDraft=Readonly<{
  terms:Readonly<{kind:ServiceUnitCostKind|"";amount:string;timing:ServiceUnitTiming;confirmedNewTerms:boolean;confirmedDistinct:boolean}>;
  wait:Readonly<{day:string;cashOn:string;heldCash:string;confirmedReschedule:boolean;confirmedHeld:boolean}>;
}>;
export type FundingBasis="original"|"revised"|"wait";
export type FundingScenario=Readonly<{
  day:string;observedOn:string;upfrontPaise:number;gapPaise:number;marginPaise:number|null;maxUnits:number|null;canPrepareFinance:boolean;
}>;
export type FundingComparison=Readonly<{
  original:FundingScenario;
  revised:Readonly<{status:"unknown"|"reduced"|"not_reduced";scenario:FundingScenario|null}>;
  wait:Readonly<{status:"unknown"|"conditional";scenario:FundingScenario|null}>;
}>;
export const blankFundingDraft=():UnitFundingDraft=>({
  terms:{kind:"",amount:"",timing:"unknown",confirmedNewTerms:false,confirmedDistinct:false},
  wait:{day:"",cashOn:"",heldCash:"",confirmedReschedule:false,confirmedHeld:false},
});
/** In addition to the mounted current-draft/visit lease, recompute the supplied review from its exact terms. */
function sameReview(a:ServiceUnitEstimate,b:ServiceUnitEstimate):boolean{
  return a.unit===b.unit && a.grossPaise===b.grossPaise&&a.directCostPaise===b.directCostPaise&&a.marginPaise===b.marginPaise
    &&a.beforeWorkSubtotalPaise===b.beforeWorkSubtotalPaise&&a.withholding===b.withholding&&a.upfrontPaise===b.upfrontPaise
    &&a.maxUnits===b.maxUnits&&a.minutesForOne===b.minutesForOne&&a.cashGapPaise===b.cashGapPaise
    &&!!b.cashEvidence&&a.cashEvidence.basis===b.cashEvidence.basis&&a.cashEvidence.observedOn===b.cashEvidence.observedOn
    &&a.cashEvidence.needOn===b.cashEvidence.needOn&&a.cashEvidence.assessedOn===b.cashEvidence.assessedOn
    &&a.cashEvidence.conditionalGapPaise===b.cashEvidence.conditionalGapPaise
    &&Array.isArray(b.invalidFields)&&a.invalidFields.length===b.invalidFields.length&&a.invalidFields.every((x,i)=>x===b.invalidFields[i]);
}
function scenario(d:ServiceUnitEstimateDraft,r:ServiceUnitEstimate):FundingScenario|null{
  if(r.cashEvidence.basis!=="held_on_need_day"||!r.cashEvidence.observedOn||r.upfrontPaise===null||r.cashGapPaise===null)return null;
  // This is an optional inquiry, not affordability, sanction or debt suitability.
  // Don't frame borrowing as solving an unknown/loss-making/no-capacity proposal.
  const canPrepareFinance=r.cashGapPaise>0&&r.marginPaise!==null&&r.marginPaise>=0&&r.maxUnits!==null&&r.maxUnits>0&&r.invalidFields.length===0;
  return Object.freeze({day:d.needOn,observedOn:r.cashEvidence.observedOn,upfrontPaise:r.upfrontPaise,gapPaise:r.cashGapPaise,marginPaise:r.marginPaise,maxUnits:r.maxUnits,canPrepareFinance});
}

/** Compare alternatives against the same reviewed one-unit proposal. No supplier, price, cash, need date or consent is inferred. */
export function reviewUnitFundingOptions(base:ServiceUnitEstimateDraft,reviewed:ServiceUnitEstimate,draft:UnitFundingDraft):FundingComparison|null{
  const day=cashReviewDay(), fresh=projectServiceUnitEstimate(base,day);
  if(!reviewed||!sameReview(fresh,reviewed))return null;
  const original=scenario(base,fresh);if(!original||original.gapPaise<=0)return null;
  const t=draft.terms,w=draft.wait;
  let revisedScenario:FundingScenario|null=null,laterScenario:FundingScenario|null=null;
  if(t.kind!==""&&serviceUnitCostKinds.includes(t.kind)&&t.confirmedNewTerms===true&&t.confirmedDistinct===true
    &&exactNumber({text:t.amount,locale:base.locale},"rupees").status==="ok"&&["unknown","before_work","withheld","after_work"].includes(t.timing)){
    // A new exact amount+timing for one named line; never prorate, delete a row, or move the old date.
    const revised={...base,costs:{...base.costs,[t.kind]:{amount:t.amount,timing:t.timing}},completeDistinctCosts:true};
    const p=projectServiceUnitEstimate(revised,day);
    revisedScenario=scenario(revised,p);
  }
  if(calendarDay(w.day)&&w.day>base.needOn&&w.cashOn===base.heldObservedOn&&w.confirmedReschedule===true&&w.confirmedHeld===true){
    // Money held and earmarked today might not still exist on the later date.
    // Project conditionally; never call a future gap resolved or authorize a funding enquiry.
    const later=projectServiceUnitEstimate({...base,needOn:w.day,cashOn:w.cashOn,heldCash:w.heldCash,
      heldObservedOn:day,confirmedHeld:true,cashKind:"personally_held",historicalHeld:false,earmarkedForNeed:true},day);
    const evidence=later.cashEvidence;
    if(evidence.basis==="future_earmark"&&evidence.conditionalGapPaise!==null&&evidence.observedOn)
      laterScenario=Object.freeze({...original,day:w.day,observedOn:evidence.observedOn,
        gapPaise:evidence.conditionalGapPaise,canPrepareFinance:false});
  }
  return Object.freeze({original,
    revised:Object.freeze({status:!revisedScenario?"unknown":revisedScenario.gapPaise<original.gapPaise?"reduced":"not_reduced",scenario:revisedScenario}),
    wait:Object.freeze({status:!laterScenario?"unknown":"conditional",scenario:laterScenario})});
}

export type UnitFundingInquiry=Readonly<{basis:FundingBasis;day:string;gapPaise:number;provenance:"founder_report_only";action_authorized:false}>;
/** Explicitly open preparation for a reviewed remaining gap. No requested loan amount, application, quote or eligibility. */
export function prepareUnitFundingInquiry(base:ServiceUnitEstimateDraft,reviewed:ServiceUnitEstimate,draft:UnitFundingDraft,
  basis:FundingBasis,confirmed:boolean):UnitFundingInquiry|null{
  if(confirmed!==true||basis==="wait")return null;
  const comparison=reviewUnitFundingOptions(base,reviewed,draft);if(!comparison)return null;
  const chosen=basis==="original"?comparison.original:basis==="revised"?comparison.revised.scenario:null;
  if(!chosen?.canPrepareFinance)return null;
  return Object.freeze({basis,day:chosen.day,gapPaise:chosen.gapPaise,provenance:"founder_report_only",action_authorized:false});
}
