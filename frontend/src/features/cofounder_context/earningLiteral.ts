import {inspectExplicitEarningCandidate,type Mark,type ReviewLanguage} from "./review.ts";
import {checkOfferLabel} from "../f04_operate/customer-offer-model.ts";

export type EarningLiteralMode="marked"|"whole";
export type EarningLiteralTarget="task"|"item";
export type EarningLiteralSource=Readonly<{raw:string;mark:()=>Mark|null}>;
export type EarningLiteralReview=Readonly<Mark & {mode:EarningLiteralMode;target:EarningLiteralTarget;literal:string}>;

/** An exact locally selected label, deliberately named by the founder.
 * No inference of capability, interest, money, order or semantic meaning. */
export function reviewEarningLiteral(raw:string,locale:ReviewLanguage,marker:Mark|null,mode:EarningLiteralMode,target:EarningLiteralTarget):EarningLiteralReview|null{
  if(typeof raw!=="string"||(mode!=="marked"&&mode!=="whole")||(target!=="task"&&target!=="item"))return null;
  const selected=mode==="whole"?{start:0,end:raw.length}:marker;
  const checked=inspectExplicitEarningCandidate(raw,locale,selected);
  if(checked.kind!=="lexical"||checkOfferLabel("item",checked.span.literal)!=="valid")return null;
  return Object.freeze({...checked.span,mode,target});
}

/** The current mounted owner/visit/source lease must hold in addition to this pure exact recheck. */
export function confirmEarningLiteral(raw:string,locale:ReviewLanguage,marker:Mark|null,review:EarningLiteralReview,target:EarningLiteralTarget,confirmed:boolean):string|null{
  if(confirmed!==true||!review||review.target!==target)return null;
  const current=reviewEarningLiteral(raw,locale,marker,review.mode,target);
  return current&&current.start===review.start&&current.end===review.end&&current.literal===review.literal?current.literal:null;
}
