import type { components } from "../../api/schema";
type ReviewedCritiqueResult = components["schemas"]["ReviewedCritiquePayloadV2"]["reviewed_intent_result"];
export type CritiqueRoute = "ask_buyer_current_alternative" | "observe_current_process_without_contact";
export type CritiqueFinding =
  | "buyer_reports_alternative_works" | "buyer_reports_unmet_need"
  | "workflow_observed_works" | "workflow_friction_observed"
  | "inconclusive" | "not_tried";

const BUYER = "ask_buyer_current_alternative", WORKFLOW = "observe_current_process_without_contact";
const commonKeys = ["action_authorized","evidence","intent","question","status","version"] as const;
const optionKeys = ["route","support","learns","limitation"] as const;
const buyerFindings: readonly CritiqueFinding[] = Object.freeze(["buyer_reports_alternative_works","buyer_reports_unmet_need","inconclusive","not_tried"]);
const workflowFindings: readonly CritiqueFinding[] = Object.freeze(["workflow_observed_works","workflow_friction_observed","inconclusive","not_tried"]);

type Trial = Readonly<{
  route: CritiqueRoute;
  check: "ask_current_alternative" | "observe_current_workflow";
  limitation: "reported_words_not_observed_behavior" | "observed_workflow_not_buyer_preference";
  findings: readonly CritiqueFinding[];
}>;
type Decision = "reconsider_differentiator" | "limited_retest" | "clarify" | "pause";
type Next = "compare_switching_costs" | "ask_if_small_change_would_help" | "identify_different_step" |
  "test_one_changed_step" | "clarify_buyer_report" | "clarify_observation" | "wait_no_spend";
export type CritiqueFindingReview = Readonly<{
  route: CritiqueRoute; finding: CritiqueFinding;
  provenance: "founder_report_only"; action_authorized: false;
  limitation: Trial["limitation"]; decision: Decision; next: Next;
}>;
export type CritiqueDifferenceReview = Readonly<Omit<CritiqueFindingReview,"next"> & {
  difference: string; stage: "proposed_not_tested";
  next: "recheck_one_change_with_buyer" | "observe_same_step_again";
}>;

const asRecord = (x: unknown): Record<string,unknown> | null =>
  typeof x === "object" && x !== null && !Array.isArray(x) ? x as Record<string,unknown> : null;
function hasExactKeys(record: Record<string,unknown>, keys: readonly string[]): boolean {
  return Object.keys(record).length === keys.length && keys.every(k=>Object.hasOwn(record,k));
}
function admittedRoute(value: unknown): CritiqueRoute | null {
  const r = asRecord(value);
  if (!r || !hasExactKeys(r,optionKeys)) return null;
  if (r.route === BUYER && r.support === "conversation_reported_feasible" &&
    r.learns === "what_buyer_says_they_do_now" && r.limitation === "answer_is_not_observed_behavior") return BUYER;
  if (r.route === WORKFLOW && r.support === "observation_reported_feasible" &&
    r.learns === "where_the_current_process_has_friction" && r.limitation === "observation_does_not_explain_buyer_preference") return WORKFLOW;
  return null;
}
function returnedRoutes(result: ReviewedCritiqueResult): readonly CritiqueRoute[] {
  const r = asRecord(result);
  if (!r || r.version !== 2 || r.intent !== "critique" || r.evidence !== "noneAdmitted" || r.action_authorized !== false) return [];
  switch (r.status) {
    case "compare_two": {
      if (!hasExactKeys(r,[...commonKeys,"options"]) || r.question !== "which_uncertainty_matters_alternative_or_process" ||
        !Array.isArray(r.options) || r.options.length !== 2) return [];
      const routes = r.options.map(admittedRoute);
      return routes.includes(BUYER) && routes.includes(WORKFLOW) ? [BUYER,WORKFLOW] : [];
    }
    case "conversation_only":
      return hasExactKeys(r,[...commonKeys,"option","held_prerequisite"]) && r.question === "what_does_buyer_do_instead" &&
        (r.held_prerequisite === "observation_reported_unavailable" || r.held_prerequisite === "observation_feasibility_unknown") &&
        admittedRoute(r.option) === BUYER ? [BUYER] : [];
    case "observation_only":
      return hasExactKeys(r,[...commonKeys,"option","held_prerequisite"]) && r.question === "where_does_current_process_become_difficult" &&
        (r.held_prerequisite === "conversation_reported_unavailable" || r.held_prerequisite === "conversation_feasibility_unknown") &&
        admittedRoute(r.option) === WORKFLOW ? [WORKFLOW] : [];
    default: return []; // A clarification, malformed or unsupported response cannot be a trial.
  }
}

/** Only a check returned by the current validated V2 result can be adopted.
 * The mounted controller supplies the current-result lease; this function never persists or sends a founder fact. */
export function chooseCritiqueTrial(result: ReviewedCritiqueResult, route: CritiqueRoute): Trial | null {
  if (!returnedRoutes(result).includes(route)) return null;
  return route === BUYER
    ? Object.freeze({route, check:"ask_current_alternative",limitation:"reported_words_not_observed_behavior",findings:buyerFindings})
    : Object.freeze({route, check:"observe_current_workflow",limitation:"observed_workflow_not_buyer_preference",findings:workflowFindings});
}

/** A deliberate founder-reported finding changes the next action, but never proves demand or authorizes spend. */
export function reviewCritiqueFinding(result: ReviewedCritiqueResult, route: CritiqueRoute, finding: CritiqueFinding): CritiqueFindingReview | null {
  const plan=chooseCritiqueTrial(result,route);
  if (!plan || !plan.findings.includes(finding)) return null;
  let decision: Decision, next: Next;
  switch (finding) {
    case "buyer_reports_alternative_works": decision="reconsider_differentiator";next="compare_switching_costs";break;
    case "buyer_reports_unmet_need": decision="limited_retest";next="ask_if_small_change_would_help";break;
    case "workflow_observed_works": decision="reconsider_differentiator";next="identify_different_step";break;
    case "workflow_friction_observed": decision="limited_retest";next="test_one_changed_step";break;
    case "inconclusive": decision="clarify";next=route===BUYER?"clarify_buyer_report":"clarify_observation";break;
    case "not_tried": decision="pause";next="wait_no_spend";break;
  }
  return Object.freeze({route,finding,provenance:"founder_report_only",action_authorized:false,limitation:plan.limitation,decision,next});
}

/** One explicitly founder-authored changed material assumption, still a hypothesis.
 * Nothing claims the revision has been tested. Keep the original report, not the old approval. */
export function reviewCritiqueDifference(result: ReviewedCritiqueResult, route: CritiqueRoute, finding: CritiqueFinding,
    difference: string, confirmed: boolean): CritiqueDifferenceReview | null {
  const prior=reviewCritiqueFinding(result,route,finding);
  if (!prior || (prior.decision !== "reconsider_differentiator" && prior.decision !== "limited_retest") || confirmed !== true ||
      typeof difference !== "string" || !difference.trim() || difference.length > 240 ||
      /[\u0000-\u001f\u007f]/.test(difference)) return null;
  return Object.freeze({...prior,difference,stage:"proposed_not_tested",
    next:route===BUYER ? "recheck_one_change_with_buyer":"observe_same_step_again"});
}
