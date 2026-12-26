import type {PackDecision} from "../cofounder_context/selectedLotDecision";

import {options,type Caution,type Choice,type Next,type Question,type Reply} from "../f03_money/lotDecisionWire";
import {reviewCritiqueDifference,reviewCritiqueFinding,type CritiqueFinding,type CritiqueFindingReview,type CritiqueRoute} from "../cofounder_context/critiqueTrial";
import type {ReviewedCritiqueResult} from "../../api/client";
export type LotReadback=Readonly<{
 kind:"lot"; next:Next; caution:Caution; unknown:Question; evidence:"founder_report_only";
 scope:"original"|"smaller"|"comparison"; mayAttempt:boolean; actionAuthorized:false;
}>;
type CritiqueNext=CritiqueFindingReview["next"]|"recheck_one_change_with_buyer"|"observe_same_step_again";
const questions={
 compare_switching_costs:"switching_benefit",ask_if_small_change_would_help:"benefit_of_change",
 identify_different_step:"different_friction",test_one_changed_step:"performance_with_change",
 clarify_buyer_report:"specific_buyer_example",clarify_observation:"specific_process_step",
 wait_no_spend:"no_new_finding",recheck_one_change_with_buyer:"proposed_change_untried",
 observe_same_step_again:"proposed_change_untried"
} as const satisfies Record<CritiqueNext,string>;
export type IdeaUnknown=typeof questions[CritiqueNext];
export type IdeaReadback=Readonly<{
 kind:"critique"; next:CritiqueNext; caution:CritiqueFindingReview["limitation"]; unknown:IdeaUnknown;
 evidence:"founder_report_only"; scope:CritiqueRoute; finding:CritiqueFinding; round:1|2;
 stage:"reported_finding"|"proposed_not_tested"; mayAttempt:boolean; actionAuthorized:false;
}>;
export type Readback=LotReadback|IdeaReadback|PackDecision;
export type ReadbackStatus="ready"|"adopted"|"unresolved"|"paused";
export type ReadbackAction="adopt"|"unresolved"|"pause";
const scopeFor:Record<Next,LotReadback["scope"]>={
 review_paid_record:"original",seek_current_terms:"original",check_smaller_quote:"comparison",
 verify_original_cash:"original",verify_smaller_cash:"smaller",review_original_quote:"original",
 review_smaller_quote:"smaller",seek_terms_or_pause:"comparison",check_capacity_or_margin:"comparison",
 pause_no_spend:"comparison"
};
/** A projection of an actual validated response and one of its issued choice objects.
 * Caller owns validation against the exact submitted packet and the current result lease.
 * This deliberately carries no profile/ceiling identifiers, quote amount, raw text or source claim. */
export function lotReadback(reply:Reply,selected:Choice):LotReadback|null{
 if(!reply||!selected||reply.version!=="lot_decision_v2"||reply.evidence!=="founder_report_only"||
    reply.verified_market_evidence!=="none_admitted"||reply.action_authorized!==false||
    !Array.isArray(reply.alternatives)||!Array.isArray(reply.unknowns)||
    ![reply.recommendation,...reply.alternatives].some(c=>c===selected)||
    !Object.hasOwn(options,selected.next_check))return null;
 const [caution,...unknowns]=options[selected.next_check];
 if(selected.counterargument!==caution||!(unknowns as readonly string[]).includes(selected.question)||!reply.unknowns.includes(selected.question))return null;
 return Object.freeze({kind:"lot",next:selected.next_check,caution:selected.counterargument,unknown:selected.question,
    evidence:"founder_report_only",scope:scopeFor[selected.next_check],mayAttempt:selected.next_check!=="pause_no_spend",actionAuthorized:false});
}
/** Only a currently admitted route's explicitly reviewed finding is useful.
 * A proposed literal is checked by its existing owner; no literal escapes in the projection.
 * A retest finding belongs to that round, never the initial claim. */
export function critiqueReadback(result:ReviewedCritiqueResult,route:CritiqueRoute,finding:CritiqueFinding,round:1|2,
    proposedDifference?:string):IdeaReadback|null {
 if(round!==1&&round!==2)return null;
 const review=reviewCritiqueFinding(result,route,finding);if(!review)return null;
 let next:CritiqueNext=review.next,stage:IdeaReadback["stage"]="reported_finding";
 if(proposedDifference!==undefined){
   if(round!==1)return null;
   const change=reviewCritiqueDifference(result,route,finding,proposedDifference,true);
   if(!change)return null;
   next=change.next;stage=change.stage;
 }
 return Object.freeze({kind:"critique",next,caution:review.limitation,unknown:questions[next],
    evidence:review.provenance,scope:route,finding,round,stage,mayAttempt:next!=="wait_no_spend",actionAuthorized:false});
}
/** Explicit visit-only decision status. "Unresolved" adds no finding/amount/evidence. */
export function advanceReadback(state:ReadbackStatus,action:ReadbackAction,mayAttempt:boolean):ReadbackStatus {
 if(action==="pause"&&(state==="ready"||state==="adopted"||state==="unresolved"))return "paused";
 if(action==="adopt"&&state==="ready"&&mayAttempt===true)return "adopted";
 if(action==="unresolved"&&state==="adopted"&&mayAttempt===true)return "unresolved";
 return state;
}
