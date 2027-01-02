import { emptyFamilyDraft, editFamily, familyPick, families, supplierFirst, type Family, type FamilyEdit, type FamilyDraft, type Pick as FamilyPick } from "./cross-family.ts";
import { exactNumber, type NumberDraft } from "../../i18n/localNumbers.ts";
import { advanceFirstHandover, closedHandoverFrame, firstHandoverScope,
  type FirstHandoverBasis, type FirstHandoverCommand, type FirstHandoverFrame } from "../first_handover_plan/model.ts";
import type { TrialCostBasis } from "./reviewed-cost-line.ts";
import { firstCycleComparisonMetrics, firstCycleMatches, firstCycleScenarioCost, type FirstCycleAuthority, type FirstCycleGrade } from "./first-cycle-estimate.ts";
import type { TrialComparisonOption } from "./revised-trial-comparison.ts";
import { discoveryTrialKinds, discoveryTrialSeed, emptyDiscoveryTrial, type DiscoveryTrialAction,
  type DiscoveryTrialDraft } from "./discovery-trial.ts";
import { canUseComparedRoute, type ComparisonRoute, type RouteComparison } from "./selling-route-comparison.ts";
import { buildFounderCase, checkCaseDay, isPlaceRole, isSellingChannel, placeRoles, safeCaseText, type CasePlace, type CaseTextField, type CostTerms,
  type FounderCasePacket, type Intent, type PlaceRole, type ScenarioMode, type SellingChannel } from "./case-packet.ts";
import { reviewDatedCycleCash, reviewHandoverCashTiming, type CashTimingDraft, type CashTimingResult, type CashTimingRevision, type DatedCycleResult } from "./handover-cash-timing.ts";

import { reviewSmallerAlternative, sameAlternativeRevision, type AlternativeDraft, type AlternativeNumberField,
  type AlternativeResult, type AlternativeStamp } from "./smaller-batch-alternative.ts";

import { blankReportedBuyerPrice, customerFindings, customerHypotheses, projectCustomerResult, retainBuyerBasisDraft, reviewBuyerBasis,
  reviewReportedBuyerPrice, type BuyerBasis, type BuyerBasisReview, type BuyerCaseScope, type BuyerPriceReadback,
  type CustomerFinding, type CustomerHypothesis, type CustomerResult, type ReportedBuyerPrice } from "./buyer-basis.ts";
import { makePrivateTrialReview, type PrivateTrialReview, type TrialBuyerBasis } from "./private-trial-rationale.ts";
import { createLocalDecisionBasis, type DecisionBasis, type PracticeOutcomeGrade } from "./decision-basis.ts";
import type { DecisionPacketSource } from "./decision-packet.ts";
import { projectNoNamedSkillObservation, projectSkillObservation, sameSkillObservation, skillObservationVersion, type SkillObservation, type SkillObservationStamp } from "./skill-observation.ts";

import { focusedSkills, skillLabel, skillOptions, type FocusedSkill } from "./focused-guide-copy.ts";

type KnownSkill = Exclude<FocusedSkill, "other">;
export type KnownSuggestion = Readonly<{ skill: KnownSkill; option: 0 | 1 }>;

export const receiptVersion = "local-founder-receipt-v6" as const;
export const numberFields = ["quantity", "availableMinutes", "minutesPerUnit", "unitCost", "fixedCost", "businessCash"] as const;
export type TextField = CaseTextField;
export type NumericField = typeof numberFields[number];
export type Mode = Intent;
export const entryModes = ["critique", "discover", "operate"] as const;
export type CashChoice = ScenarioMode;
export type { CostTerms } from "./case-packet.ts";
export type Binding = "time" | "cash" | "both" | "neither" | "unknown";
export const resourceAvailabilities = ["available", "unavailable", "unsure"] as const;
export type ResourceAvailability = typeof resourceAvailabilities[number];
export const handoverOutcomes = ["handedOver", "notHandedOver", "buyerCancelled", "unknown"] as const;
export type Handover = typeof handoverOutcomes[number];
export const recoveryCauses = ["timing", "instructions", "unknown"] as const;
export type RecoveryCause = typeof recoveryCauses[number];
type RetryCue = Exclude<RecoveryCause, "unknown">;
export type SkillObservationAction = { type: "reviewSkillObservation" | "reviewNoNamedSkillObservation" |
  "pauseSkillObservation" | "authorOwnOffer" | "backToDiscovery" } | DiscoveryTrialAction;
type RecoveryStamp = Readonly<{ caseRevision: number; outcomeRevision: number; recoveryRevision: number }>;
export type RecoveryAction =
  | { type: "openRecovery" | "closeRecovery" | "startRecovery" | "pauseRecovery" }
  | { type: "selectRecovery"; cause: RecoveryCause };
export type Payment = "unknown" | "cash" | "digital" | "partial" | "unpaid";
export type Choice = "try" | "revise" | "decline" | "notYet" | "pause" | "keepRunning";
export type Hypothesis = "smallTask" | "showMethod" | "showResult";
export type Issue = "wording" | "offer" | "amount" | "count" | "minutes" | "asOf" | "chooseHandover" | "choosePayment";
export type Stage = "adult" | "mode" | "offer" | "observation" | "review" | "practice" | "receipt";

type CashReason = "notGiven" | "scopeNotKnown" | "incompleteTerms";
type ScenarioCash =
  | Readonly<{ state: "unknown"; reason: CashReason }>
  | Readonly<{ state: "noSpend"; reason: "explicitNoSpendTest" }>
  | Readonly<{ state: "assumption"; paise: number; scopeRev: number; businessCash: number | null; shortfall: number | null;
      reason: "upfrontBeforeAnyPayment" | "founderConfirmedExactSmallerLot" }>;
type Plan = Readonly<{
  packet: FounderCasePacket;
  capacity: number | null;
  resource: ResourceAvailability | null;
  cash: ScenarioCash;
  binding: Binding;
  reducedQuantity: number | null; smallerPracticeDay?: string;
}>;
export type Receipt = Readonly<{
  version: typeof receiptVersion; caseRevision: number; outcomeRevision: number; kind: "practiceOnly"; mode: Mode; planned: Plan;
  handover: Handover | null; payment: Payment | null;
  reason: "timeLimited" | "cashLimited" | "bothLimited" | "factsUnknown" | "handoverUnknown" | "handoverMissed"
    | "buyerCancelled" | "collectionOpen" | "cashUnknown" | "noSpendOnly" | "paidOnlyInPractice";
  next: "smallerOrPause" | "capacityCheck" | "checkHandover" | "afterBuyerCancelled" | "confirmTender" | "oneCostOrNoSpend" | "repeatWithoutPromising";
  suggested: Choice; chosen: Choice | null;
}>;

type Numbers = Readonly<Record<NumericField, NumberDraft | null>>;
type TimingDraft = Omit<CashTimingDraft, "review">;
export type TimingEdit =
  | { field: "agreed" | "received" | "other"; value: NumberDraft }
  | { field: "nextSpendDay" | "outstandingDueDay"; value: string }
  | { field: "collection"; value: TimingDraft["collection"]["state"]; locale: NumberDraft["locale"] }
  | { field: "availability"; value: "unknown" | "availableByDay" | "unavailableByDay" }
  | { field: "confirmOther"; value: boolean; locale: NumberDraft["locale"] }
  | { field: "sameBatch"; value: boolean };
export type TimingAction =
  | { type: "openTiming" | "closeTiming" | "reviewTiming" | "editTimingOutcome" }
  | { type: "editTiming"; edit: TimingEdit };
export type ReceiptTiming = Readonly<{ draft: TimingDraft; result: CashTimingResult | DatedCycleResult | null; issue: TimingEdit["field"] | null }>;
export type AlternativeEdit = { field: AlternativeNumberField; value: NumberDraft } |
  { field: "confirmLotUpfront" | "confirmSameDaySpendable"; value: boolean };
export type AlternativeAction =
  | { type: "openAlternative" | "cancelAlternative" | "reviewAlternative" | "startAlternative" | "waitAlternative" }
  | { type: "editAlternative"; edit: AlternativeEdit };
export type AlternativePanel = Readonly<{ draft: AlternativeDraft; result: AlternativeResult | null; issue: AlternativeNumberField | null }>;
export type AcceptedBuyerCheck = Extract<BuyerBasisReview, { state: "reviewed" }>;
export type BuyerAction = { type: "openBuyer" | "closeBuyer" | "reviewBuyer" } | { type: "selectBuyer"; basis: BuyerBasis };
type BuyerDependencies = Pick<BuyerCaseScope, "activityRevision" | "sellRevision" | "offerRevision">;
export type SellerCheckAction = { type: "openSellerCheck" | "closeSellerCheck" | "sellerCheckNoSpend"; epoch: number };
export type DeliveryCheckAction = { type: "openDeliveryCheck" | "closeDeliveryCheck"; epoch: number };
export type OpeningReuseTarget = "offer" | "skill" | "noticed";
type OpeningReuse = Readonly<{ target: OpeningReuseTarget; excerpt: string; issue: boolean }>;
type OpeningLine = Readonly<{ text: string; selected: Mode | null; issue: boolean; reuse?: OpeningReuse }>;
const blankOpeningLine: OpeningLine = Object.freeze({ text: "", selected: null, issue: false });
type TimingReentryBasis = Readonly<{ caseRevision: number; plan: Plan; payment: Payment }>;
type NextBatchPick = "offerUnit" | PlaceRole;
export type NextBatchAction = { type: "open" | "cancel" | "confirm" } | { type: "toggleScope"; pick: NextBatchPick };
type NextBatchStamp = Readonly<{ caseRevision: number; displayRevision: number; outcomeRevision: number;
  estimateRevision: number; timingRevision: number; pickRevision: number; authority: FirstCycleAuthority }>;
type NextBatchHistory = Readonly<{ caseRevision: number; outcomeRevision: number; payment: Payment }>;
type FirstCycleStamp = Readonly<{ caseRevision: number; displayRevision: number; estimateRevision: number }>;
type CustomerStamp = FirstCycleStamp & Readonly<{ checkRevision: number }>;
export type RevisedTrialField = "offer" | "quantity" | "price";
export type RevisedTrialIssue = RevisedTrialField | "sameOffer" | "samePrice" | "notSmaller";
export type RevisedTrialDraft = Readonly<{ offer: string; quantity: NumberDraft | null; price: NumberDraft | null;
  issue: RevisedTrialIssue | null }>;
const blankRevisedTrial: RevisedTrialDraft = Object.freeze({ offer: "", quantity: null, price: null, issue: null });
export type CustomerDraft = Readonly<{
  hypothesis: CustomerHypothesis | null; price: NumberDraft | null; questionPaise: number | null;
  finding: CustomerFinding | null; result: CustomerResult | null; priceRejected: boolean;
  revisionDraft: RevisedTrialDraft | null;
  reportedPrice: Readonly<{ draft: ReportedBuyerPrice; readback: BuyerPriceReadback | null }> | null;
}>;
const emptyCustomerDraft: CustomerDraft = Object.freeze({
  hypothesis: null, price: null, questionPaise: null, finding: null, result: null, priceRejected: false,
  revisionDraft: null, reportedPrice: null,
});
export type CustomerAction =
  | { type: "openCustomerCheck" | "closeCustomerCheck" | "reviewCustomerQuestion" | "reviewCustomerFinding" | "actOnCustomerFinding" }
  | { type: "customerHypothesis"; value: CustomerHypothesis }
  | { type: "customerPrice"; value: NumberDraft }
  | { type: "customerFinding"; value: CustomerFinding }
  | { type: "toggleReportedBuyerPrice" | "useReportedBuyerPrice" }
  | { type: "editReportedBuyerPrice"; edit: { field: "price"; value: NumberDraft } |
      { field: "observedOn"; value: string } | { field: "sameScope"; value: boolean } }
  | { type: "editRevisedTrial"; field: RevisedTrialField; value: string; locale: NumberDraft["locale"] }
  | { type: "createRevisedTrial" | "cancelRevisedTrial" };

type FirstCycleState = Readonly<{ revision: number; salesSelected: boolean; sourceRetired?: true;
  accepted: Readonly<{ plan: Plan; authority: FirstCycleAuthority }> | null }>;
type FirstHandoverStamp = Readonly<{ scope: string; reviewIdentity: object; revision: number }>;
type FirstHandoverReview = Readonly<{ revision: number; frame: FirstHandoverFrame; plan: Plan | null; scope: string | null }>;
type State = Readonly<{
  familyChoices: FamilyDraft | null; familyPick: FamilyPick | null;
  firstHandover: FirstHandoverReview | null;
  firstCycle: FirstCycleState | null; firstCyclePaperPaused: boolean;
  customerRevision: number; customerCheck: CustomerDraft | null;
  priorTrialFinding: CustomerFinding | null; priorTrialCost: TrialComparisonOption | null; revisedTrialPrice: NumberDraft | null;
  displayRevision: number; amountsHidden: boolean; displayWasMasked: boolean; timingReviewRequired: boolean;
  timingReentryBasis: TimingReentryBasis | null;
  nextBatchPickRevision: number; nextBatchPicks: readonly NextBatchPick[] | null; nextBatchHistory: NextBatchHistory | null;
  audience: "unconfirmed" | "adultPractice" | "offlineOnly"; stage: Stage; revision: number; mode: Mode | null;
  openingLine: OpeningLine;
  fields: Readonly<Record<Exclude<TextField, PlaceRole>, string>>;
  places: Readonly<Record<PlaceRole, CasePlace>>;
  asOf: string; sellingChannel: SellingChannel | null;
  numbers: Numbers; cashChoice: CashChoice; costTerms: CostTerms; resource: ResourceAvailability | null;
  focusedSkill: KnownSkill | "authored" | null;
  focusedSuggestion: KnownSuggestion | null;
  chosenHypothesis: Hypothesis | "none" | null; issue: Issue | null; issueField: NumericField | null;
  plan: Plan | null; handover: Handover | null; payment: Payment | null; receipt: Receipt | null;
  outcomeRevision: number; timingRevision: number; receiptTiming: ReceiptTiming | null;
  alternativeRevision: number; alternative: AlternativePanel | null;
  recoveryRevision: number; recovery: Readonly<{ cause: RecoveryCause | null }> | null; retryCue: RetryCue | null;
  skillObservationRevision: number; skillObservation: SkillObservation | null; discoveryTrial: DiscoveryTrialDraft | null;
  buyerDependencies: BuyerDependencies; buyerBasis: BuyerBasis | null; buyerCheck: AcceptedBuyerCheck | null;
  sellerCheck: Readonly<{ epoch: number; open: boolean }>;
  deliveryCheck: Readonly<{ epoch: number; open: boolean }>;
}>;
export type JourneyState = State;
export type OpeningAction = { type: "editOpeningLine"; value: string } | { type: "mode"; mode: Mode }
  | { type: "skipOpeningLine" | "confirmOpeningMode" | "cancelOpeningReuse" | "confirmOpeningReuse" }
  | { type: "chooseOpeningReuse"; target: OpeningReuseTarget; selection: Readonly<{ start: number; end: number }> | null };
export type CaseAction =
  | OpeningAction
  | FamilyEdit | {type:"familyOpen"} | {type:"familyClose"} | {type:"familyCompareAgain"} | {type:"familyPick"; family:Family; locale:"en"|"te"|"hi"}
  | { type: "checkOffer" | "beginPractice" | "reviewResult" | "editOffer" | "reduce" | "declineReview" | "switchToNoSpend" | "pauseFirstCyclePaper" | "startFreshOperation" }
  | { type: "hypothesis"; value: Hypothesis | "none" }
  | { type: "chooseFocusedSkill"; skill: KnownSkill; locale: "en" | "te" | "hi" }
  | { type: "editFocusedSkill"; value: string }
  | { type: "chooseFocusedSuggestion"; suggestion: KnownSuggestion; locale: "en" | "te" | "hi" }
  | { type: "text"; field: TextField; value: string }
  | { type: "placeState"; role: PlaceRole; value: "notApplicable" | "unknown" }
  | { type: "asOf"; value: string }
  | { type: "resource"; value: ResourceAvailability | null }
  | { type: "sellingChannel"; value: SellingChannel | null }
  | { type: "cash"; value: CashChoice }
  | { type: "terms"; value: CostTerms }
  | { type: "number"; field: NumericField; value: NumberDraft }
  | { type: "handover"; value: Handover }
  | { type: "payment"; value: Payment }
  | { type: "choice"; value: Choice } | BuyerAction | SellerCheckAction | DeliveryCheckAction;

export type Action = (
  | { type: "clear" | "adult" | "notAdult" | "hideAmounts" | "reviewAndShowAmounts" }
  | (CaseAction & { caseRevision: number; outcomeRevision: number; estimateRevision?: number; customerRevision?: number; timingRevision?: number; firstHandoverRevision?: number })
  | { type: "reviewFirstCycle" | "expireFirstCycle" | "selectFirstCycleSales"; firstCycleStamp: FirstCycleStamp; authority: FirstCycleAuthority | null }
  | { type: "firstHandover"; command: FirstHandoverCommand; stamp: FirstHandoverStamp }
  | { type: "nextBatch"; command: NextBatchAction; stamp: NextBatchStamp }
  | { type: "chooseComparedSellingRoute"; firstCycleStamp: FirstCycleStamp; comparison: RouteComparison; route: ComparisonRoute }
  | (CustomerAction & { customerStamp: CustomerStamp })
  | (TimingAction & { timingStamp: CashTimingRevision; datedCycleAuthority?: FirstCycleAuthority })
  | (AlternativeAction & { alternativeStamp: AlternativeStamp })
  | (RecoveryAction & { recoveryStamp: RecoveryStamp })
  | (SkillObservationAction & { skillObservationStamp: SkillObservationStamp })
) & { displayRevision?: number };

function rejectedRevision(action: Action, current: number, displayRevision: number) {
  switch (action.type) {
    case "checkOffer": case "beginPractice": case "reviewResult": case "editOffer":
    case "reduce": case "declineReview": case "switchToNoSpend": case "pauseFirstCyclePaper": case "hypothesis": case "resource": case "sellingChannel":
    case "openBuyer": case "closeBuyer": case "reviewBuyer": case "selectBuyer":
    case "openSellerCheck": case "closeSellerCheck": case "sellerCheckNoSpend":
    case "cash": case "terms":
    case "handover": case "payment": case "choice": return action.caseRevision !== current;
    // Every author-form input belongs to the exact current visible case,
    // including after the observation route returns to a newly authored draft.
    case "familyOpen": case "familyClose": case "familyEdit": case "familyPick": case "familyCompareAgain":
    case "number": case "text": case "chooseFocusedSkill": case "editFocusedSkill": case "chooseFocusedSuggestion": case "placeState": case "asOf":
    case "openDeliveryCheck": case "closeDeliveryCheck":
    case "startFreshOperation": case "mode": case "editOpeningLine": case "skipOpeningLine": case "confirmOpeningMode":
    case "chooseOpeningReuse": case "cancelOpeningReuse": case "confirmOpeningReuse":
      return action.caseRevision !== current || action.displayRevision !== displayRevision;
    default: return false;
  }
}

const blankNumbers: Numbers = Object.freeze({
  quantity: null, availableMinutes: null, minutesPerUnit: null, unitCost: null, fixedCost: null, businessCash: null,
});
const clearMoney = { unitCost: null, fixedCost: null, businessCash: null } as const;
export function emptyJourney(revision = 0, displayRevision = 0): State {
  return { familyChoices:null, familyPick:null, firstHandover: null, firstCycle: null, firstCyclePaperPaused: false, customerRevision: 0, customerCheck: null, priorTrialFinding: null, priorTrialCost: null, revisedTrialPrice: null, displayRevision, amountsHidden: false, displayWasMasked: false, timingReviewRequired: false, timingReentryBasis: null,
    nextBatchPickRevision: 0, nextBatchPicks: null, nextBatchHistory: null,
    audience: "unconfirmed", stage: "adult", revision, mode: null, openingLine: blankOpeningLine,
    fields: { skill: "", offer: "", unit: "" }, places: { work: { state: "unknown" }, sell: { state: "unknown" },
      source: { state: "unknown" }, deliver: { state: "unknown" } }, asOf: "", sellingChannel: null, numbers: blankNumbers,
    cashChoice: "unknown", costTerms: "partial", resource: null, focusedSkill: null, focusedSuggestion: null, chosenHypothesis: null, issue: null, issueField: null,
    plan: null, handover: null, payment: null, receipt: null,
    outcomeRevision: 0, timingRevision: 0, receiptTiming: null, alternativeRevision: 0, alternative: null,
    recoveryRevision: 0, recovery: null, retryCue: null,
    skillObservationRevision: 0, skillObservation: null, discoveryTrial: null,
    buyerDependencies: { activityRevision: 0, sellRevision: 0, offerRevision: 0 }, buyerBasis: null, buyerCheck: null,
    sellerCheck: { epoch: 0, open: false }, deliveryCheck: { epoch: 0, open: false } };
}

function invalidate(state: State, change: Partial<State>): State {
  return { ...state, ...change,
    ...(change.fields && change.fields.skill !== state.fields.skill || change.mode && change.mode !== state.mode ? { focusedSkill: null } : {}),
    ...(change.fields && (change.fields.skill !== state.fields.skill || change.fields.offer !== state.fields.offer) || change.mode && change.mode !== state.mode ? { focusedSuggestion: null } : {}),
    revision: state.revision + 1, issue: null, issueField: null,
    firstHandover: retireFirstHandover(state), firstCycle: retireFirstCycle(state), firstCyclePaperPaused: false, ...retireCustomerCheck(state),
    plan: null, receipt: null, handover: null, payment: null,
    nextBatchPickRevision: state.nextBatchPickRevision + 1, nextBatchPicks: null,
    receiptTiming: null, timingRevision: state.timingRevision + 1, timingReviewRequired: false, timingReentryBasis: null,
    alternative: null, alternativeRevision: state.alternativeRevision + 1,
    ...retireRecovery(state), retryCue: null, buyerCheck: null, sellerCheck: closedSellerCheck(state), deliveryCheck: closedDeliveryCheck(state),
    skillObservationRevision: state.skillObservationRevision + 1, skillObservation: null, discoveryTrial: null };
}

const heldDigits = /^[0-9\u0966-\u096f\u0c66-\u0c6f]*$/u;
const heldMoney = /^[0-9.\u0966-\u096f\u0c66-\u0c6f]*$/u;
const isMoney = (field: NumericField) => field === "unitCost" || field === "fixedCost" || field === "businessCash";
const numericIssue = (field: NumericField): Issue => field === "quantity" ? "count" : isMoney(field) ? "amount" : "minutes";

function parse(field: NumericField, value: NumberDraft | null): number | null | "invalid" {
  if (!value?.text) return null;
  if (!(isMoney(field) ? heldMoney : heldDigits).test(value.text)) return "invalid";
  const minuteField = field === "availableMinutes" || field === "minutesPerUnit";
  // Use the established exact integer parser. An integer-only minute token uses
  // the rupee lexer to admit zero explicitly, then removes its exact 100 scale.
  const result = exactNumber(value, field === "quantity" ? "quantity" : "rupees");
  if (result.status !== "ok") return "invalid";
  const amount = minuteField ? result.value / 100 : result.value;
  if (minuteField && (!Number.isSafeInteger(amount) || amount > 10_080 || field === "minutesPerUnit" && amount === 0)) return "invalid";
  return amount;
}

export function hypotheses(state: State): readonly Hypothesis[] {
  if (state.mode !== "discover" || !state.fields.skill || state.issue === "wording") return [];
  const time = parse("availableMinutes", state.numbers.availableMinutes);
  const one = parse("minutesPerUnit", state.numbers.minutesPerUnit);
  return typeof time === "number" && typeof one === "number" && time >= one
    ? ["smallTask", "showMethod"] : ["showResult", "showMethod"];
}

type Review = { ok: true; plan: Plan } | { ok: false; issue: Issue; field?: NumericField };

function buildPlan(state: State): Review {
  if (!state.mode || !state.fields.offer) return { ok: false, issue: "offer" };
  const values: Partial<Record<NumericField, number | null>> = {};
  for (const field of numberFields) {
    if (isMoney(field) && (state.cashChoice !== "estimate" || field === "fixedCost" && state.costTerms === "noOther")) continue;
    const value = parse(field, state.numbers[field]);
    if (value === "invalid") return { ok: false, issue: numericIssue(field), field };
    values[field] = value;
  }
  if (state.nextBatchHistory && state.cashChoice !== "noSpend") {
    if (values.quantity == null) return { ok: false, issue: "count", field: "quantity" };
    if (checkCaseDay(state.asOf) === "invalid" || state.asOf === "") return { ok: false, issue: "asOf" };
  }
  const built = buildFounderCase({ caseRevision: state.revision, intent: state.mode, offer: state.fields.offer, unit: state.fields.unit,
    places: state.places, sellingChannel: state.sellingChannel, quantity: values.quantity ?? null, asOf: state.asOf,
    cashChoice: state.cashChoice, costTerms: state.costTerms });
  if (!built.ok) return { ok: false, issue: built.reason === "badDate" ? "asOf" : built.reason === "badWording" ? "wording" : "offer" };
  const { packet } = built;
  const quantity = packet.requested.state === "founderStated" ? packet.requested.count : null;
  const capacity = packet.requested.unit && values.availableMinutes != null && values.minutesPerUnit != null
    ? Math.floor(values.availableMinutes / values.minutesPerUnit) : null;
  let cash: ScenarioCash = { state: "unknown", reason: "notGiven" };
  let cashLimit: number | null = null;
  if (packet.terms.state === "noSpendRehearsal") cash = { state: "noSpend", reason: "explicitNoSpendTest" };
  else if (packet.terms.state === "founderAssumption") {
    const fixedCost = packet.terms.costTerms === "noOther" ? 0 : values.fixedCost;
    const unitCost = values.unitCost;
    const businessCash = values.businessCash ?? null;
    if (packet.places.work.state !== "founderStated" || packet.places.sell.state !== "founderStated")
      cash = { state: "unknown", reason: "scopeNotKnown" };
    else if (packet.terms.costTerms === "partial") cash = { state: "unknown", reason: "incompleteTerms" };
    else if (quantity !== null && unitCost != null && fixedCost != null) {
      // Bounds: 500 * 99,999,999 paise + 99,999,999. All values stay exact,
      // well below Number.MAX_SAFE_INTEGER. No revenue, debt or credit offset.
      const paise = quantity * unitCost + fixedCost;
      const shortfall = businessCash === null ? null : Math.max(0, paise - businessCash);
      if (businessCash !== null) {
        cashLimit = businessCash < fixedCost ? 0
          : unitCost === 0 ? quantity : Math.floor((businessCash - fixedCost) / unitCost);
      }
      cash = { state: "assumption", paise, scopeRev: packet.caseRevision, businessCash, shortfall,
        reason: "upfrontBeforeAnyPayment" };
    }
  }
  const timeShort = quantity !== null && capacity !== null && quantity > capacity;
  const cashShort = cash.state === "assumption" && cash.shortfall !== null && cash.shortfall > 0;
  const binding: Binding = timeShort && cashShort ? "both" : timeShort ? "time" : cashShort ? "cash"
    : quantity !== null && capacity !== null && (cash.state === "noSpend" || cash.state === "assumption" && cash.shortfall !== null)
      ? "neither" : "unknown";
  const smaller = quantity === null ? 0 : Math.min(quantity, capacity ?? quantity, cashLimit ?? quantity);
  const reducedQuantity = quantity !== null && smaller > 0 && smaller < quantity ? smaller : null;
  return { ok: true, plan: { packet, capacity, resource: state.resource, cash, binding, reducedQuantity } };
}

export function blocksCurrentBatch(binding: Binding) {
  return binding === "time" || binding === "cash" || binding === "both";
}
export function resourceNeedsCheck(resource: ResourceAvailability | null) {
  return resource === "unavailable" || resource === "unsure";
}
export function canDeclineReview(plan: Plan) {
  return !resourceNeedsCheck(plan.resource) && blocksCurrentBatch(plan.binding);
}

export function canPractise(plan: Plan) {
  return !resourceNeedsCheck(plan.resource) &&
    (plan.cash.state === "noSpend" && !blocksCurrentBatch(plan.binding) || plan.binding === "neither");
}

export function receiptAllowsChoice(receipt: Receipt, next: Choice): boolean {
  if (next === "keepRunning" && receipt.mode !== "operate") return false;
  return receipt.reason !== "buyerCancelled" || next === "pause" || next === "revise";
}

function buildReceipt(state: State): Receipt | Issue {
  const { plan, handover, payment, revision } = state;
  if (!plan || plan.packet.caseRevision !== revision || !handover) return "chooseHandover";
  if (handover === "handedOver" && !payment) return "choosePayment";
  const base = { version: receiptVersion, caseRevision: revision, kind: "practiceOnly" as const,
    outcomeRevision: state.outcomeRevision, mode: plan.packet.intent, planned: plan, handover,
    payment: handover === "handedOver" ? payment : null, chosen: null };
  if (handover === "unknown") return { ...base, reason: "handoverUnknown", next: "checkHandover", suggested: "notYet" };
  if (handover === "notHandedOver") return { ...base, reason: "handoverMissed", next: "checkHandover", suggested: "revise" };
  if (handover === "buyerCancelled") return { ...base, reason: "buyerCancelled", next: "afterBuyerCancelled", suggested: "pause" };
  if (payment === "unpaid" || payment === "partial" || payment === "unknown") return { ...base, reason: "collectionOpen", next: "confirmTender", suggested: "notYet" };
  if (!usesFirstCycle(state) && plan.binding === "unknown") return { ...base, reason: "factsUnknown", next: "capacityCheck", suggested: "notYet" };
  if (plan.cash.state === "noSpend") return { ...base, reason: "noSpendOnly", next: "repeatWithoutPromising", suggested: "try" };
  return { ...base, reason: "paidOnlyInPractice", next: "repeatWithoutPromising", suggested: plan.packet.intent === "operate" ? "keepRunning" : "try" };
}

function reviewed(state: State): Plan | null {
  return state.stage === "review" && state.plan?.packet.caseRevision === state.revision ? state.plan : null;
}

export function currentTrialCostBasis(state: State): TrialCostBasis | null {
  const plan = reviewed(state);
  return plan && !state.amountsHidden ? trialCostBasis(state, plan) : null;
}

const trialReviewIdentities = new WeakMap<Plan, object>();
function trialCostBasis(state: State, plan: Plan): TrialCostBasis {
  let reviewIdentity = trialReviewIdentities.get(plan);
  if (!reviewIdentity) {
    reviewIdentity = Object.freeze({});
    trialReviewIdentities.set(plan, reviewIdentity);
  }
  const { packet, cash } = plan;
  const reported = packet.terms.state === "founderAssumption" ? parse("businessCash", state.numbers.businessCash) : null;
  return {
    caseRevision: packet.caseRevision, displayRevision: state.displayRevision, intent: packet.intent, reviewIdentity,
    asOf: packet.asOf.state === "founderStated" ? packet.asOf.localDay : null,
    plannedQuantity: packet.requested.state === "founderStated" ? packet.requested.count : null,
    capacity: plan.capacity, resourceHold: resourceNeedsCheck(plan.resource),
    cash: { reportedPaise: typeof reported === "number" ? reported : null,
      assumedTotalPaise: cash.state === "assumption" ? cash.paise : null, noSpend: cash.state === "noSpend" },
  };
}

export function firstCycleStamp(state: State): FirstCycleStamp {
  return { caseRevision: state.revision, displayRevision: state.displayRevision, estimateRevision: state.firstCycle?.revision ?? 0 };
}

function retireFirstCycle(state: State): FirstCycleState | null {
  return state.firstCycle ? { ...state.firstCycle, revision: state.firstCycle.revision + 1, accepted: null } : null;
}

const blockedCustomerCycle = ["overCap", "overCash", "overBoth", "fullCannotCover", "paidUnitsShort"] as const;
type CustomerScope = Readonly<{ offer: string; unit: string; canReviewSmaller: boolean }>;

export function currentCustomerScope(state: State): CustomerScope | null {
  if(supplierFirst(state.familyPick))return null;
  const plan = state.plan;
  if (state.amountsHidden || state.audience !== "adultPractice" || !plan || plan.packet.caseRevision !== state.revision ||
      !plan.packet.requested.unit) return null;
  const grade = firstCycleDecision(state);
  // Arithmetic fit is not proof of demand: allow the same bounded, no-spend
  // customer check for a fitting reviewed plan. A retired/review-required
  // itemized source still cannot supply a current customer check.
  const eligible = state.stage === "review" && (grade === null ? plan.binding === "cash" || plan.binding === "both" || plan.binding === "neither"
    : grade === "fitsThisCycle" || blockedCustomerCycle.some(reason => reason === grade)) ||
    state.stage === "practice" && firstCyclePaperOnly(state) && !state.firstCyclePaperPaused ||
    state.stage === "review" && state.mode === "critique" && state.cashChoice === "noSpend" &&
    state.familyPick !== null && state.familyPick.name === plan.packet.offer;
  return eligible ? { offer: plan.packet.offer, unit: plan.packet.requested.unit,
    canReviewSmaller: plan.packet.requested.state === "founderStated" && plan.packet.requested.count > 1 } : null;
}

export function customerStamp(state: State): CustomerStamp {
  return { ...firstCycleStamp(state), checkRevision: state.customerRevision };
}

function retireCustomerCheck(state: State): Pick<State, "customerCheck" | "customerRevision"> {
  return { customerCheck: null, customerRevision: state.customerRevision + (state.customerCheck ? 1 : 0) };
}

function currentCustomerCommand(state: State, action: { customerRevision?: number }): boolean {
  return state.customerCheck === null || action.customerRevision === state.customerRevision;
}

function checkReportedPrice(state: State, unit: string, draft: ReportedBuyerPrice): BuyerPriceReadback {
  const packet = reviewed(state)?.packet, route = packet?.sellingChannel, lot = packet?.requested;
  const channel = route?.state === "founderStated" && (route.channel === "direct" || route.channel === "marketplace")
    ? route.channel : null;
  return reviewReportedBuyerPrice(draft, { unit, channel, sellingAreaKnown: packet?.places.sell.state === "founderStated",
    day: packet?.asOf.state === "founderStated" ? packet.asOf.localDay : null,
    quantity: lot?.state === "founderStated" && lot.unit === unit ? lot.count : null }, currentTrialCostForComparison(state));
}

function advanceCustomerCheck(state: State, action: CustomerAction & { customerStamp: CustomerStamp; displayRevision?: number }): State {
  const scope = currentCustomerScope(state), stamp = action.customerStamp, expected = customerStamp(state);
  if (!scope || !stamp || stamp.caseRevision !== expected.caseRevision || stamp.displayRevision !== expected.displayRevision ||
      stamp.estimateRevision !== expected.estimateRevision || stamp.checkRevision !== expected.checkRevision ||
      action.customerStamp.displayRevision !== action.displayRevision) return state;
  const current = state.customerCheck;
  const change = (customerCheck: CustomerDraft | null): State => ({ ...state, customerCheck, customerRevision: state.customerRevision + 1 });
  if (action.type === "openCustomerCheck") return current ? state : change(emptyCustomerDraft);
  if (!current) return state;
  if (action.type === "closeCustomerCheck") return change(null);
  if (current.revisionDraft)
    return advanceRevisedTrial(state, current, current.revisionDraft, scope, action, change);
  if (action.type === "customerHypothesis") {
    if (!customerHypotheses.includes(action.value) || action.value === current.hypothesis) return state;
    return change({ ...current, hypothesis: action.value, questionPaise: null, finding: null, result: null, reportedPrice: null });
  }
  if (action.type === "customerPrice") {
    const value = action.value;
    const valid = !!value && typeof value.text === "string" && value.text.length <= 10 && heldMoney.test(value.text) &&
      (value.locale === "en" || value.locale === "te" || value.locale === "hi");
    return change({ ...current, price: valid ? { text: value.text, locale: value.locale } : null, priceRejected: !valid,
      questionPaise: null, finding: null, result: null, reportedPrice: null });
  }
  if (action.type === "reviewCustomerQuestion") {
    if (!current.hypothesis || !current.price || current.priceRejected) return state;
    const amount = exactNumber(current.price, "rupees");
    return amount.status === "ok"
      ? change({ ...current, questionPaise: amount.value, finding: null, result: null, reportedPrice: null })
      : change({ ...current, priceRejected: amount.status === "invalid", questionPaise: null, finding: null, result: null, reportedPrice: null });
  }
  if (current.questionPaise === null || !current.hypothesis) return state;
  if (action.type === "customerFinding") {
    if (!customerFindings.includes(action.value) || action.value === current.finding) return state;
    return change({ ...current, finding: action.value, result: null, reportedPrice: null });
  }
  if (action.type === "toggleReportedBuyerPrice") {
    if (current.finding !== "observedNotAtPrice") return state;
    return change({ ...current, result: null, reportedPrice: current.reportedPrice ? null
      : { draft: blankReportedBuyerPrice, readback: null } });
  }
  const reported = current.finding === "observedNotAtPrice" ? current.reportedPrice : null;
  if (action.type === "editReportedBuyerPrice") {
    if (!reported) return state;
    const { field, value } = action.edit;
    const original = reported.draft;
    let draft: ReportedBuyerPrice;
    if (field === "price") {
      const valid = !!value && typeof value.text === "string" && value.text.length <= 10 && heldMoney.test(value.text) &&
        (value.locale === "en" || value.locale === "te" || value.locale === "hi");
      draft = { ...original, price: valid ? { text: value.text, locale: value.locale } : null, priceRejected: !valid, sameScope: false };
    } else if (field === "observedOn" && typeof value === "string") {
      draft = { ...original, observedOn: /^[0-9-]{0,10}$/u.test(value) ? value : "", sameScope: false };
    } else if (field === "sameScope" && typeof value === "boolean") {
      draft = { ...original, sameScope: value };
    } else return state;
    return change({ ...current, result: null, reportedPrice: { draft, readback: null } });
  }
  if (action.type === "reviewCustomerFinding")
    return current.finding === null ? state : change({ ...current, result: projectCustomerResult(current.finding, scope.canReviewSmaller),
      reportedPrice: reported && { ...reported, readback: checkReportedPrice(state, scope.unit, reported.draft) } });
  if (action.type === "useReportedBuyerPrice") {
    if (current.result?.finding !== "observedNotAtPrice" || !reported?.draft.price || reported.readback?.state !== "reviewed") return state;
    const fresh = checkReportedPrice(state, scope.unit, reported.draft);
    if (fresh.state !== "reviewed" || fresh.unitPricePaise === current.questionPaise ||
        fresh.unitPricePaise !== reported.readback.unitPricePaise || fresh.reviewedCostPaise !== reported.readback.reviewedCostPaise ||
        fresh.allPaidUpperPaise !== reported.readback.allPaidUpperPaise) return state;
    // The founder still authors the offer and quantity, then deliberately
    // creates a fresh trial. No costs, cash, estimate, or paid units are copied.
    return change({ ...current, revisionDraft: { ...blankRevisedTrial, price: { ...reported.draft.price } } });
  }
  if (action.type !== "actOnCustomerFinding" || !current.result) return state;
  const next = current.result.next;
  if (next === "reviseOffer" || next === "reviewSmaller" || next === "revisePrice")
    return change({ ...current, revisionDraft: blankRevisedTrial });
  return change(emptyCustomerDraft);
}

function advanceRevisedTrial(state: State, current: CustomerDraft, draft: RevisedTrialDraft, scope: CustomerScope,
    action: CustomerAction, change: (check: CustomerDraft) => State): State {
  const next = current.result?.next;
  if (next !== "reviseOffer" && next !== "reviewSmaller" && next !== "revisePrice" || !current.result) return state;
  const update = (revisionDraft: RevisedTrialDraft | null) => change({ ...current, revisionDraft });
  const reject = (issue: RevisedTrialIssue) => update({ ...draft, issue });
  if (action.type === "cancelRevisedTrial") return update(null);
  if (action.type === "editRevisedTrial") {
    const { field, value, locale } = action;
    if (typeof value !== "string" || locale !== "en" && locale !== "te" && locale !== "hi") return state;
    if (field === "offer") {
      const check = safeCaseText("offer", value);
      return update({ ...draft, offer: check.ok ? check.value : "", issue: check.ok ? null : "offer" });
    }
    if (field !== "price" && field !== "quantity") return state;
    const valid = value.length <= 10 && (field === "price" ? heldMoney : heldDigits).test(value);
    return update({ ...draft, [field]: valid ? { text: value, locale } : null, issue: valid ? null : field });
  }
  if (action.type !== "createRevisedTrial") return state;
  const offer = safeCaseText("offer", draft.offer);
  if (!offer.ok || !offer.value.trim()) return reject("offer");
  const qty = draft.quantity && exactNumber(draft.quantity, "quantity");
  if (!draft.quantity || !qty || qty.status !== "ok") return reject("quantity");
  const price = draft.price && exactNumber(draft.price, "rupees");
  if (!draft.price || !price || price.status !== "ok") return reject("price");
  const sameOffer = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
  if (next === "reviseOffer" && sameOffer(offer.value) === sameOffer(scope.offer)) return reject("sameOffer");
  if (next === "revisePrice" && price.value === current.questionPaise) return reject("samePrice");
  const priorQuantity = state.plan?.packet.requested;
  if (next === "reviewSmaller" && (priorQuantity?.state !== "founderStated" || qty.value >= priorQuantity.count))
    return reject("notSmaller");
  // The original is history only. Its display snapshot contains no offer,
  // buyer, location, vendor, line item, source ref, or authority.
  const priorTrialCost = currentTrialCostForComparison(state);
  const revised = invalidate(state, {
    stage: "offer", asOf: "", resource: null, chosenHypothesis: null, buyerBasis: null,
    fields: { ...state.fields, offer: offer.value, unit: scope.unit },
    numbers: { ...blankNumbers, quantity: { ...draft.quantity } },
    cashChoice: "unknown", costTerms: "partial",
    priorTrialFinding: current.result.finding, priorTrialCost, revisedTrialPrice: { ...draft.price },
  });
  return { ...revised, firstCycle: {
    revision: revised.firstCycle?.revision ?? 1, salesSelected: true, accepted: null,
  } };
}

export function usesFirstCycle(state: State): boolean {
  return state.firstCycle !== null && !!state.plan && state.plan.cash.state !== "noSpend";
}

export function firstCycleSalesSelected(state: State): boolean {
  return state.firstCycle?.salesSelected === true && usesFirstCycle(state);
}

export function firstCyclePaperOnly(state: State): boolean {
  return state.firstCycle !== null && state.plan?.cash.state === "noSpend";
}

export function activeFirstCycleAuthority(state: State): FirstCycleAuthority | null {
  const accepted = state.firstCycle?.accepted;
  const plan = state.plan;
  return !state.amountsHidden && state.firstCycle && plan && accepted?.plan === plan && plan.packet.caseRevision === state.revision &&
    firstCycleMatches(accepted.authority, trialCostBasis(state, plan), state.firstCycle.revision - 1, firstCycleSalesSelected(state))
      ? accepted.authority : null;
}

export function currentTrialCostForComparison(state: State): TrialComparisonOption | null {
  const plan = reviewed(state);
  const basis = activeFirstCycleAuthority(state);
  if (!plan || !basis || !usesFirstCycle(state)) return null;
  const channel = plan.packet.sellingChannel;
  if (channel?.state !== "founderStated" || (channel.channel !== "direct" && channel.channel !== "marketplace") ||
      plan.packet.requested.state !== "founderStated" || !plan.packet.requested.unit) return null;
  const metrics = firstCycleComparisonMetrics(basis);
  return metrics ? Object.freeze({ metrics, unit: plan.packet.requested.unit, channel: channel.channel }) : null;
}

export function firstCycleDecision(state: State): FirstCycleGrade | "reviewRequired" | null {
  return usesFirstCycle(state) ? activeFirstCycleAuthority(state)?.grade ?? "reviewRequired" : null;
}

function makeFirstHandoverBasis(state: State, plan: Plan): FirstHandoverBasis {
  const { requested } = plan.packet, time = parse("minutesPerUnit", state.numbers.minutesPerUnit);
  return { caseRevision: state.revision, displayRevision: state.displayRevision, estimateRevision: state.firstCycle?.revision ?? 0,
    quantity: requested.state === "founderStated" ? requested.count : null, minutesPerUnit: typeof time === "number" ? time : null };
}

function retireFirstHandover(state: State): FirstHandoverReview | null {
  const work = state.firstHandover;
  return work ? { revision: work.revision + 1, frame: closedHandoverFrame(), plan: null, scope: null } : null;
}

export function currentFirstHandover(state: State) {
  const plan = reviewed(state);
  if (!plan || state.audience !== "adultPractice" || state.amountsHidden || plan.cash.state === "noSpend") return null;
  const basis = makeFirstHandoverBasis(state, plan), scope = firstHandoverScope(basis);
  const { reviewIdentity } = trialCostBasis(state, plan), work = state.firstHandover;
  if (!reviewIdentity) return null;
  return { basis, stamp: { scope, reviewIdentity, revision: work?.revision ?? 0 },
    frame: work?.plan === plan && work.scope === scope ? work.frame : closedHandoverFrame() };
}

export function firstHandoverHold(state: State): "pending" | "short" | null {
  const { firstHandover: work, plan } = state;
  if (!work || !plan || plan.cash.state === "noSpend") return null;
  const result = !state.amountsHidden && work.plan === plan && work.scope === firstHandoverScope(makeFirstHandoverBasis(state, plan))
    ? work.frame.result : null;
  return result?.status === "fits" ? null : result?.status === "short" ? "short" : "pending";
}

function advanceHandoverPlan(state: State, action: Extract<Action, { type: "firstHandover" }>): State {
  const current = currentFirstHandover(state), expected = current?.stamp, stamp = action.stamp;
  if (!current || !expected || !stamp || state.displayRevision !== action.displayRevision ||
      stamp.scope !== expected.scope || stamp.reviewIdentity !== expected.reviewIdentity || stamp.revision !== expected.revision) return state;
  const frame = advanceFirstHandover(current.frame, current.basis, action.command);
  if (frame === current.frame) return state;
  return { ...state, firstHandover: { revision: expected.revision + 1, frame, scope: expected.scope, plan: state.plan } };
}

function currentHandoverCommand(state: State, action: { firstHandoverRevision?: number }): boolean {
  return state.plan?.cash.state === "noSpend" || state.firstHandover === null ||
    action.firstHandoverRevision === state.firstHandover.revision;
}

export function canBeginCurrentPractice(state: State): boolean {
  const plan = reviewed(state);
  if (!plan) return false;
  if (firstCyclePaperOnly(state)) return true;
  if (firstHandoverHold(state)) return false;
  if (!usesFirstCycle(state)) return canPractise(plan);
  const quantity = plan.packet.requested;
  return activeFirstCycleAuthority(state)?.grade === "fitsThisCycle" && !resourceNeedsCheck(plan.resource) &&
    quantity.state === "founderStated" && plan.capacity !== null && quantity.count <= plan.capacity;
}

export function canContinueCurrentPractice(state: State): boolean {
  return !firstCyclePaperOnly(state) && !firstHandoverHold(state) && (!usesFirstCycle(state) || activeFirstCycleAuthority(state)?.grade === "fitsThisCycle");
}

export function journeyAllowsReceiptChoice(state: State, choice: Choice): boolean {
  const receipt = state.receipt;
  if (!receipt || !receiptAllowsChoice(receipt, choice)) return false;
  const short = timingReviewAfterDiscard(state);
  if ((short || firstHandoverHold(state) || usesFirstCycle(state) && activeFirstCycleAuthority(state)?.grade !== "fitsThisCycle") &&
      (choice === "try" || choice === "keepRunning")) return false;
  return usesFirstCycle(state) || !blocksCurrentBatch(receipt.planned.binding) ||
    choice === "decline" || choice === "revise" || choice === "pause";
}

function advanceFirstCycle(state: State, action: Extract<Action, { firstCycleStamp: FirstCycleStamp }>): State {
  const expected = firstCycleStamp(state), stamp = action.firstCycleStamp;
  if (!stamp || stamp.caseRevision !== expected.caseRevision || stamp.displayRevision !== expected.displayRevision ||
      stamp.estimateRevision !== expected.estimateRevision) return state;
  if (action.type === "chooseComparedSellingRoute") {
    if (action.displayRevision !== state.displayRevision || !reviewed(state) ||
        !canUseComparedRoute(action.comparison, activeFirstCycleAuthority(state), action.route)) return state;
    // Explicitly choose a channel for a fresh review, not an order or approval.
    // Whole-cycle cost rows are unmounted and no comparison amounts are copied.
    return invalidate(state, { stage: "offer", sellingChannel: action.route, cashChoice: "unknown", costTerms: "partial",
      numbers: { ...state.numbers, ...clearMoney }, revisedTrialPrice: null, priorTrialCost: null,
      ...buyerDependenciesChanged(state, "sellRevision") });
  }
  if (action.type === "expireFirstCycle") {
    if (!state.firstCycle || !action.authority || activeFirstCycleAuthority(state) !== action.authority) return state;
    const receipt = state.receipt;
    // Quote retirement must not erase an independently reported buyer finding.
    // The new estimate revision invalidates its old controls and cost-dependent decisions.
    return { ...state, firstHandover: retireFirstHandover(state),
      firstCycle: { ...state.firstCycle, revision: state.firstCycle.revision + 1, accepted: null, sourceRetired: true },
      customerRevision: state.customerRevision + 1,
      nextBatchPickRevision: state.nextBatchPickRevision + 1, nextBatchPicks: null,
      receiptTiming: null, timingRevision: state.timingRevision + 1, timingReviewRequired: timingReviewAfterDiscard(state),
      receipt: receipt && (receipt.chosen === "try" || receipt.chosen === "keepRunning") ? { ...receipt, chosen: null } : receipt };
  }
  const plan = reviewed(state);
  if (!plan) return state;
  if (action.type === "selectFirstCycleSales") {
    if (!state.firstCycle || plan.cash.state === "noSpend" || firstCycleSalesSelected(state) || action.authority !== null) return state;
    return { ...state, ...retireCustomerCheck(state), firstHandover: retireFirstHandover(state),
      firstCycle: { revision: expected.estimateRevision + 1, salesSelected: true, accepted: null } };
  }
  if (action.authority && (!state.firstCycle ||
      !firstCycleMatches(action.authority, trialCostBasis(state, plan), expected.estimateRevision, firstCycleSalesSelected(state)))) return state;
  return { ...state, ...retireCustomerCheck(state), firstHandover: retireFirstHandover(state),
    firstCycle: { revision: expected.estimateRevision + 1, salesSelected: state.firstCycle?.salesSelected ?? false,
    accepted: action.authority ? { plan, authority: action.authority } : null } };
}

function closedSellerCheck(state: State): State["sellerCheck"] {
  return { epoch: state.sellerCheck.epoch + 1, open: false };
}

// These questions must not share or substitute place roles, even when a role is empty.
const reviewedPlaceRole = { sellingPrice: "sell", deliveryArea: "deliver" } as const satisfies Record<
  "sellingPrice" | "deliveryArea", PlaceRole>;
function reviewedPlaceFor(state: State, purpose: keyof typeof reviewedPlaceRole) {
  return reviewed(state)?.packet.places[reviewedPlaceRole[purpose]];
}

export function sellerCheckScope(state: State): "areaUnknown" | "marketUnresolved" | null {
  const place = reviewedPlaceFor(state, "sellingPrice");
  return place?.state === "unknown" ? "areaUnknown" : place?.state === "founderStated" ? "marketUnresolved" : null;
}

export function deliveryCheckScope(state: State): CasePlace["state"] | null {
  return state.amountsHidden ? null : reviewedPlaceFor(state, "deliveryArea")?.state ?? null;
}

function closedDeliveryCheck(state: State): State["deliveryCheck"] {
  return { epoch: state.deliveryCheck.epoch + 1, open: false };
}

function advanceDeliveryCheck(state: State, action: DeliveryCheckAction): State {
  const scope = deliveryCheckScope(state);
  if ((scope !== "unknown" && scope !== "founderStated") || action.epoch !== state.deliveryCheck.epoch) return state;
  const open = action.type === "openDeliveryCheck";
  return open === state.deliveryCheck.open ? state
    : { ...state, deliveryCheck: { epoch: state.deliveryCheck.epoch + 1, open } };
}

export function canSwitchToNoSpend(plan: Plan) {
  return !resourceNeedsCheck(plan.resource) && plan.binding === "unknown" && plan.cash.state !== "noSpend";
}

export function canChooseNoSpendReview(state: State): boolean {
  const plan = reviewed(state);
  return !!plan && (usesFirstCycle(state) || canSwitchToNoSpend(plan) || !!firstHandoverHold(state));
}

function switchToNoSpend(state: State): State {
  return canChooseNoSpendReview(state)
    ? invalidate(state, { stage: "offer", cashChoice: "noSpend", costTerms: "partial", priorTrialCost: null,
      numbers: { ...state.numbers, ...clearMoney } }) : state;
}

function advanceSellerCheck(state: State, action: SellerCheckAction): State {
  if (sellerCheckScope(state) === null || action.epoch !== state.sellerCheck.epoch) return state;
  if (action.type === "openSellerCheck") return state.sellerCheck.open ? state
    : { ...state, sellerCheck: { epoch: state.sellerCheck.epoch + 1, open: true } };
  if (!state.sellerCheck.open) return state;
  return action.type === "closeSellerCheck" ? { ...state, sellerCheck: closedSellerCheck(state) }
    : usesFirstCycle(state) ? state : switchToNoSpend(state);
}

export function cashTimingStamp(state: State): CashTimingRevision {
  return { caseRevision: state.revision, outcomeRevision: state.outcomeRevision, timingRevision: state.timingRevision };
}

export function itemizedReceiptCashCost(state: State) {
  const receipt = state.receipt, authority = activeFirstCycleAuthority(state);
  if (!authority || !usesFirstCycle(state) || state.stage !== "receipt" || !receipt ||
      receipt.mode !== "operate" || receipt.handover !== "handedOver" || receipt.payment === null ||
      receipt.planned !== state.plan || receipt.caseRevision !== state.revision ||
      receipt.outcomeRevision !== state.outcomeRevision) return null;
  return firstCycleScenarioCost(authority);
}

export function currentNextBatch(state: State) {
  const receipt = state.receipt, authority = activeFirstCycleAuthority(state);
  if (state.audience !== "adultPractice" || state.amountsHidden || !receipt ||
      receipt.version !== receiptVersion || receipt.kind !== "practiceOnly" || state.mode !== "operate" ||
      receipt.handover !== state.handover || receipt.payment !== state.payment || !receipt.payment ||
      !authority || !itemizedReceiptCashCost(state)) return null;
  const { offer, requested, places } = receipt.planned.packet;
  if (requested.state !== "founderStated" || !requested.unit) return null;
  return {
    receipt, stamp: { ...firstCycleStamp(state), outcomeRevision: state.outcomeRevision,
      timingRevision: state.timingRevision, pickRevision: state.nextBatchPickRevision, authority },
    picks: state.nextBatchPicks, offer, unit: requested.unit, places,
  };
}

export function matchesNextBatch(state: State, stamp: NextBatchStamp) {
  const expected = currentNextBatch(state)?.stamp;
  return !!expected && !!stamp && expected.caseRevision === stamp.caseRevision &&
    expected.displayRevision === stamp.displayRevision && expected.outcomeRevision === stamp.outcomeRevision &&
    expected.estimateRevision === stamp.estimateRevision && expected.timingRevision === stamp.timingRevision &&
    expected.pickRevision === stamp.pickRevision && expected.authority === stamp.authority;
}

function advanceNextBatch(state: State, action: Extract<Action, { type: "nextBatch" }>): State {
  if (state.displayRevision !== action.displayRevision || !matchesNextBatch(state, action.stamp)) return state;
  const c = currentNextBatch(state);
  if (!c) return state;
  const revision = state.nextBatchPickRevision + 1, command = action.command;
  if (command.type === "open") return c.picks ? state : { ...state, nextBatchPicks: [], nextBatchPickRevision: revision };
  if (!c.picks) return state;
  if (command.type === "cancel") return { ...state, nextBatchPicks: null, nextBatchPickRevision: revision };
  if (command.type === "toggleScope") {
    const pick = command.pick;
    if (pick !== "offerUnit" && (!isPlaceRole(pick) || c.places[pick].state !== "founderStated")) return state;
    const picks = c.picks.includes(pick) ? c.picks.filter(value => value !== pick) : [...c.picks, pick];
    return { ...state, nextBatchPicks: picks, nextBatchPickRevision: revision };
  }
  if (command.type !== "confirm") return state;
  const fresh = emptyJourney(state.revision + 1, state.displayRevision);
  const places = { ...fresh.places };
  for (const role of placeRoles) {
    const old = c.places[role];
    if (c.picks.includes(role) && old.state === "founderStated") places[role] = { state: "founderStated", label: old.label };
  }
  // New state, not a patched copy of the old plan. Only founder-selected
  // labels are input seeds. History is coarse fictional outcome only.
  return {
    ...fresh, audience: "adultPractice", displayWasMasked: state.displayWasMasked, stage: "offer", mode: "operate",
    fields: c.picks.includes("offerUnit") ? { ...fresh.fields, offer: c.offer, unit: c.unit } : fresh.fields, places,
    outcomeRevision: state.outcomeRevision + 1, timingRevision: state.timingRevision + 1, nextBatchPickRevision: revision,
    nextBatchHistory: { caseRevision: c.receipt.caseRevision, outcomeRevision: c.receipt.outcomeRevision, payment: c.receipt.payment! },
    firstCycle: { revision: c.stamp.estimateRevision + 1, salesSelected: true, accepted: null },
  };
}

export function hasCurrentTimingShortfall(state: State): boolean {
  const result = state.receiptTiming?.result;
  return (result?.state === "reviewed" || result?.state === "cycleReviewed") && result.shortfallPaise > 0 &&
    result.review.caseRevision === state.revision && result.review.outcomeRevision === state.outcomeRevision &&
    result.review.timingRevision === state.timingRevision;
}

function timingReviewAfterDiscard(state: State): boolean {
  return state.timingReviewRequired || hasCurrentTimingShortfall(state);
}

function blankTiming(): ReceiptTiming {
  return { draft: { agreed: null, collection: { state: "unknown" }, otherFunds: { state: "unknown" },
    nextSpendDay: "", outstandingDueDay: "", sameBatchUpfrontConfirmed: false }, result: null, issue: null };
}

function timingPatch(panel: ReceiptTiming, edit: TimingEdit): ReceiptTiming | null {
  const d = panel.draft;
  const update = (patch: Partial<TimingDraft>, issue: ReceiptTiming["issue"] = null): ReceiptTiming =>
    ({ draft: { ...d, ...patch }, result: null, issue });
  switch (edit.field) {
    case "agreed": case "received": case "other": {
      const ok = edit.value.text.length <= 10 && heldMoney.test(edit.value.text);
      const value = ok ? edit.value : { text: "", locale: edit.value.locale };
      const issue = ok ? null : edit.field;
      if (edit.field === "agreed") return update({ agreed: ok ? value : null }, issue);
      if (edit.field === "received") return d.collection.state === "received"
        ? update({ collection: { ...d.collection, amount: value, availability: { state: "unknown" } } }, issue) : null;
      return d.otherFunds.state === "confirmed" ? update({ otherFunds: { ...d.otherFunds, amount: value } }, issue) : null;
    }
    case "collection": {
      if (edit.value === d.collection.state) return null;
      if (edit.value === "received") return update({ collection: { state: "received", amount: { text: "", locale: edit.locale },
        availability: { state: "unknown" } } });
      return update({ collection: { state: edit.value } });
    }
    case "availability":
      return d.collection.state !== "received" || !d.nextSpendDay ? null
        : update({ collection: { ...d.collection, availability: edit.value === "unknown" ? { state: "unknown" }
          : { state: edit.value, day: d.nextSpendDay } } });
    case "confirmOther":
      return edit.value && !d.nextSpendDay ? null
        : update({ otherFunds: edit.value
          ? { state: "confirmed", amount: { text: "", locale: edit.locale }, day: d.nextSpendDay, basis: "excludesThisPaymentAndCommittedFunds" }
          : { state: "unknown" } });
    case "sameBatch":
      return update({ sameBatchUpfrontConfirmed: edit.value });
    case "nextSpendDay": case "outstandingDueDay": {
      const valid = checkCaseDay(edit.value) !== "invalid";
      const value = valid ? edit.value : "";
      return edit.field === "outstandingDueDay" ? update({ outstandingDueDay: value }, valid ? null : edit.field)
        : update({ nextSpendDay: value, otherFunds: { state: "unknown" }, collection: d.collection.state === "received"
          ? { ...d.collection, availability: { state: "unknown" } } : d.collection }, valid ? null : edit.field);
    }
  }
}

function advanceTiming(state: State, action: TimingAction & { timingStamp: CashTimingRevision; displayRevision?: number; datedCycleAuthority?: FirstCycleAuthority }): State {
  const receipt = state.receipt;
  const expected = cashTimingStamp(state);
  const stamp = action.timingStamp;
  const itemized = usesFirstCycle(state), cost = itemizedReceiptCashCost(state);
  if ((itemized && (!cost || action.displayRevision !== state.displayRevision ||
        action.datedCycleAuthority !== activeFirstCycleAuthority(state))) ||
      (!itemized && action.datedCycleAuthority !== undefined) ||
      state.stage !== "receipt" || !receipt || receipt.handover !== "handedOver" || receipt.payment === null ||
      receipt.caseRevision !== expected.caseRevision || receipt.outcomeRevision !== expected.outcomeRevision ||
      !stamp || stamp.caseRevision !== expected.caseRevision || stamp.outcomeRevision !== expected.outcomeRevision ||
      stamp.timingRevision !== expected.timingRevision) return state;
  const nextRevision = state.timingRevision + 1;
  const retireAlternative = { alternative: null, alternativeRevision: state.alternativeRevision + 1 } as const;
  if (action.type === "openTiming") return state.receiptTiming ? state
    : { ...state, receiptTiming: blankTiming(), timingRevision: nextRevision };
  if (!state.receiptTiming) return state;
  if (action.type === "closeTiming") return { ...state, ...retireAlternative, receiptTiming: null,
    timingReviewRequired: timingReviewAfterDiscard(state), timingRevision: nextRevision };
  if (action.type === "editTimingOutcome") {
    if (itemized) return state;
    // Retire the receipt and timing draft. Remember only whether the same
    // reviewed case and payment classification still need a timing review.
    const timingReentryBasis = timingReviewAfterDiscard(state) && receipt.planned === state.plan
      ? { caseRevision: receipt.caseRevision, plan: receipt.planned, payment: receipt.payment } : null;
    return { ...state, ...retireAlternative, stage: "practice", receipt: null, receiptTiming: null,
      outcomeRevision: state.outcomeRevision + 1, timingRevision: nextRevision, timingReviewRequired: false, timingReentryBasis };
  }
  if (action.type === "editTiming") {
    const { edit } = action;
    if (itemized && edit.field !== "sameBatch" && (!state.receiptTiming.draft.sameBatchUpfrontConfirmed ||
        (edit.field !== "nextSpendDay" && edit.field !== "confirmOther" && edit.field !== "other"))) return state;
    if (itemized && edit.field === "sameBatch" && typeof edit.value !== "boolean") return state;
    const revised = itemized && edit.field === "sameBatch" && !edit.value
      ? blankTiming() : timingPatch(state.receiptTiming, edit);
    return revised ? { ...state, ...retireAlternative, receiptTiming: revised,
      timingReviewRequired: timingReviewAfterDiscard(state), timingRevision: nextRevision } : state;
  }
  if (action.type !== "reviewTiming" || state.receiptTiming.issue) return state;
  if (cost) {
    // Consume this mounted review stamp; neither a retained Submit nor a
    // retained continuation can confer authority after a later dated review.
    const reviewed = reviewDatedCycleCash({ ...expected, timingRevision: nextRevision }, cost, state.receiptTiming.draft);
    const blocked = reviewed.state === "cycleReviewed" && reviewed.shortfallPaise > 0;
    return { ...state, ...retireAlternative, timingRevision: nextRevision,
      timingReviewRequired: state.timingReviewRequired && reviewed.state !== "cycleReviewed",
      receiptTiming: { ...state.receiptTiming, result: reviewed },
      receipt: blocked && (receipt.chosen === "try" || receipt.chosen === "keepRunning")
        ? { ...receipt, chosen: null } : receipt };
  }
  const result = reviewHandoverCashTiming(expected, {
    kind: receipt.kind, caseRevision: receipt.caseRevision, outcomeRevision: receipt.outcomeRevision,
    handover: receipt.handover, payment: receipt.payment, upfront: receipt.planned.cash,
  }, { ...state.receiptTiming.draft, review: stamp });
  const revise = result.state === "reviewed" && result.shortfallPaise > 0 &&
    (receipt.chosen === "try" || receipt.chosen === "keepRunning");
  const maskedDraft = state.timingReviewRequired && result.state === "reviewed" && result.shortfallPaise > 0
    ? state.alternative : null;
  return { ...state, ...retireAlternative, alternative: maskedDraft, receiptTiming: { ...state.receiptTiming, result },
    timingReviewRequired: state.timingReviewRequired && result.state !== "reviewed",
    receipt: revise ? { ...receipt, chosen: null } : receipt };
}

export function alternativeStamp(state: State): AlternativeStamp {
  return { ...cashTimingStamp(state), alternativeRevision: state.alternativeRevision };
}

export function alternativeContext(state: State) {
  const receipt = state.receipt, timing = state.receiptTiming?.result;
  const requested = receipt?.planned.packet.requested;
  if (usesFirstCycle(state) || state.stage !== "receipt" || !receipt || receipt.handover !== "handedOver" || receipt.caseRevision !== state.revision ||
      receipt.outcomeRevision !== state.outcomeRevision || timing?.state !== "reviewed" || timing.shortfallPaise <= 0 ||
      timing.review.caseRevision !== state.revision || timing.review.outcomeRevision !== state.outcomeRevision ||
      timing.review.timingRevision !== state.timingRevision || requested?.state !== "founderStated" || requested.count < 2) return null;
  return { receipt, timing, requested };
}

function advanceAlternative(state: State, action: AlternativeAction & { alternativeStamp: AlternativeStamp }): State {
  const c = alternativeContext(state), stamp = alternativeStamp(state);
  if (!c || !sameAlternativeRevision(action.alternativeStamp, stamp)) return state;
  const revision = state.alternativeRevision + 1;
  const panel = state.alternative;
  if (action.type === "openAlternative") return panel ? state : { ...state, alternativeRevision: revision,
    alternative: { draft: { quantity: null, availableMinutes: null, minutesPerUnit: null, lotUpfront: null,
      confirmLotUpfront: false, confirmSameDaySpendable: false }, result: null, issue: null } };
  if (!panel) return state;
  if (action.type === "cancelAlternative" || action.type === "waitAlternative") return { ...state, alternative: null,
    alternativeRevision: revision, receipt: action.type === "waitAlternative" ? { ...c.receipt, chosen: "pause" } : c.receipt };
  if (action.type === "editAlternative") {
    const { field, value } = action.edit;
    if (field === "confirmLotUpfront" || field === "confirmSameDaySpendable")
      return { ...state, alternativeRevision: revision, alternative: { ...panel, result: null,
        draft: { ...panel.draft, [field]: value === true } } };
    if (field !== "quantity" && field !== "availableMinutes" && field !== "minutesPerUnit" && field !== "lotUpfront") return state;
    if (typeof value !== "object" || value === null || !("text" in value)) return state;
    const valid = typeof value.text === "string" && value.text.length <= 10 &&
      (field === "lotUpfront" ? heldMoney : heldDigits).test(value.text);
    return { ...state, alternativeRevision: revision, alternative: { result: null, issue: valid ? null : field,
      draft: { ...panel.draft, [field]: valid ? value : null,
        ...(field === "quantity" || field === "lotUpfront" ? { confirmLotUpfront: false } : {}) } } };
  }
  if (action.type === "reviewAlternative") {
    if (panel.issue) return state;
    return { ...state, alternative: { ...panel, result: reviewSmallerAlternative({
      current: stamp, originalQuantity: c.requested.count, timing: c.timing,
    }, action.alternativeStamp, panel.draft) } };
  }
  const accepted = panel.result;
  if (action.type !== "startAlternative" || accepted?.state !== "reviewed" ||
      accepted.binding !== "neither" || !sameAlternativeRevision(accepted.stamp, stamp)) return state;

  // Create a new local rehearsal. Do not copy the older tender, owed amount,
  // review date, per-unit prices or outcome into it, or modify the old receipt.
  const next = invalidate(state, { stage: "practice", outcomeRevision: state.outcomeRevision + 1,
    asOf: "", cashChoice: "unknown", costTerms: "partial",
    numbers: { ...blankNumbers, quantity: panel.draft.quantity, availableMinutes: panel.draft.availableMinutes,
      minutesPerUnit: panel.draft.minutesPerUnit } });
  const packet: FounderCasePacket = { ...c.receipt.planned.packet, caseRevision: next.revision, asOf: { state: "unknown" },
    requested: { state: "founderStated", count: accepted.quantity, unit: c.requested.unit },
    terms: { state: "founderAssumption", costTerms: "complete" } };
  return { ...next, plan: { packet, binding: "neither", reducedQuantity: null, capacity: accepted.capacity,
    resource: c.receipt.planned.resource,
    smallerPracticeDay: accepted.spendingDay,
    // The dated review can authorize this rehearsal, not establish a new
    // spendable balance or cash gap at an unknown date.
    cash: { state: "assumption", reason: "founderConfirmedExactSmallerLot", paise: accepted.lotUpfrontPaise, scopeRev: next.revision,
      businessCash: null, shortfall: null } } };
}

function retireRecovery(state: State) {
  return { recoveryRevision: state.recoveryRevision + 1, recovery: null } as const;
}

export function recoveryStamp(state: State): RecoveryStamp {
  return { caseRevision: state.revision, outcomeRevision: state.outcomeRevision, recoveryRevision: state.recoveryRevision };
}

export function recoveryContext(state: State): Receipt | null {
  const { receipt } = state;
  return state.audience === "adultPractice" && state.stage === "receipt" && state.mode === "operate" &&
    receipt?.kind === "practiceOnly" && receipt.mode === "operate" && receipt.reason === "handoverMissed" &&
    receipt.handover === "notHandedOver" && state.handover === "notHandedOver" &&
    receipt.payment === null && state.payment === null &&
    receipt.caseRevision === state.revision && receipt.outcomeRevision === state.outcomeRevision &&
    receipt.planned === state.plan && receipt.planned.packet.caseRevision === state.revision &&
    (receipt.chosen === null || receipt.chosen === "revise") ? receipt : null;
}

function advanceRecovery(state: State, action: RecoveryAction & { recoveryStamp: RecoveryStamp }): State {
  const receipt = recoveryContext(state);
  const stamp = recoveryStamp(state);
  if (!receipt || action.recoveryStamp?.caseRevision !== stamp.caseRevision ||
      action.recoveryStamp.outcomeRevision !== stamp.outcomeRevision ||
      action.recoveryStamp.recoveryRevision !== stamp.recoveryRevision) return state;
  if (action.type === "openRecovery") return state.recovery ? state
    : { ...state, ...retireRecovery(state), recovery: { cause: null } };
  if (!state.recovery) return state;
  if (action.type === "closeRecovery") return { ...state, ...retireRecovery(state) };
  if (action.type === "selectRecovery") return recoveryCauses.includes(action.cause)
    ? { ...state, ...retireRecovery(state), recovery: { cause: action.cause } } : state;
  const { cause } = state.recovery;
  if (!cause) return state;
  if (action.type === "pauseRecovery") return {
    ...state, ...retireRecovery(state), receipt: { ...receipt, chosen: "pause" },
  };
  if (action.type !== "startRecovery" || cause === "unknown") return state;

  // Keep the founder's inputs for future edits; change only the active
  // rehearsal to paper-only. Neither the old outcome nor its money is copied.
  const next = invalidate(state, { stage: "practice", outcomeRevision: state.outcomeRevision + 1 });
  const { packet, capacity } = receipt.planned;
  const count = packet.requested.state === "founderStated" ? packet.requested.count : null;
  const binding = count === null || capacity === null ? "unknown" : count > capacity ? "time" : "neither";
  const plan: Plan = {
    packet: { ...packet, caseRevision: next.revision, terms: { state: "noSpendRehearsal" } },
    capacity, binding, resource: receipt.planned.resource, reducedQuantity: null,
    cash: { state: "noSpend", reason: "explicitNoSpendTest" },
  };
  return canPractise(plan) ? { ...next, plan, retryCue: cause } : state;
}

function buyerDependenciesChanged(state: State, field: keyof BuyerDependencies): Partial<State> {
  return { buyerDependencies: { ...state.buyerDependencies, [field]: state.buyerDependencies[field] + 1 },
    buyerBasis: state.buyerBasis ? { state: "unknown" } : null };
}

function advanceBuyer(state: State, action: BuyerAction): State {
  if (state.stage !== "offer" || state.mode === null) return state;
  if (action.type === "openBuyer") return state.buyerBasis ? state : invalidate(state, { buyerBasis: { state: "unknown" } });
  if (!state.buyerBasis) return state;
  if (action.type === "closeBuyer") return invalidate(state, { buyerBasis: null });
  const scope: BuyerCaseScope = { caseRevision: state.revision, intent: state.mode, ...state.buyerDependencies };
  if (action.type === "selectBuyer") {
    const canonical = retainBuyerBasisDraft(scope, { scope, basis: action.basis });
    return canonical ? invalidate(state, { buyerBasis: canonical.basis }) : state;
  }
  const checked = reviewBuyerBasis(scope, { scope, basis: state.buyerBasis });
  return checked.state === "reviewed" ? { ...state, buyerCheck: checked } : state;
}

function currentReviewedBuyerBasis(state: State, intent: Intent): BuyerBasis | null {
  const check = state.buyerCheck;
  if (!check) return null;
  const scope = check.scope;
  return scope.caseRevision === state.revision && scope.intent === intent &&
    scope.activityRevision === state.buyerDependencies.activityRevision && scope.sellRevision === state.buyerDependencies.sellRevision &&
    scope.offerRevision === state.buyerDependencies.offerRevision ? check.basis : null;
}

export function skillObservationStamp(state: JourneyState): SkillObservationStamp {
  return { caseRevision: state.revision, displayRevision: state.displayRevision, choiceRevision: state.skillObservationRevision };
}

function canObserveWithoutOffer(state: JourneyState): boolean {
  return state.audience === "adultPractice" && !state.amountsHidden && state.mode === "discover" && !state.fields.offer &&
    state.issue !== "wording" && state.plan === null && state.receipt === null;
}

function hasSafeNamedSkill(state: JourneyState): boolean {
  const checked = safeCaseText("skill", state.fields.skill);
  return checked.ok && checked.value !== "" && checked.value === state.fields.skill;
}

export function canReviewSkillObservation(state: JourneyState): boolean {
  return state.stage === "offer" && state.skillObservation === null && canObserveWithoutOffer(state) && hasSafeNamedSkill(state);
}

export function canReviewNoNamedSkillObservation(state: JourneyState): boolean {
  return state.stage === "offer" && state.skillObservation === null && canObserveWithoutOffer(state) && state.fields.skill === "";
}

export function currentSkillObservation(state: JourneyState): SkillObservation | null {
  const item = state.skillObservation;
  return state.stage === "observation" && canObserveWithoutOffer(state) && item?.version === skillObservationVersion &&
    (item.basis === "noNamedSkill" ? state.fields.skill === "" : hasSafeNamedSkill(state)) &&
    sameSkillObservation(item.stamp, skillObservationStamp(state)) ? item : null;
}

function advanceSkillObservation(state: State, action: SkillObservationAction & { skillObservationStamp: SkillObservationStamp; displayRevision?: number }): State {
  const stamp = skillObservationStamp(state);
  if (action.displayRevision === undefined || !sameSkillObservation(action.skillObservationStamp, stamp)) return state;
  const choiceRevision = state.skillObservationRevision + 1;
  if (action.type === "reviewSkillObservation") {
    if (!canReviewSkillObservation(state)) return state;
    const basis = currentReviewedBuyerBasis(state, "discover");
    return { ...state, stage: "observation", chosenHypothesis: "none", issue: null, issueField: null,
      skillObservationRevision: choiceRevision, skillObservation: projectSkillObservation({ ...stamp, choiceRevision }, basis) };
  }
  if (action.type === "reviewNoNamedSkillObservation") {
    if (!canReviewNoNamedSkillObservation(state)) return state;
    return { ...state, stage: "observation", chosenHypothesis: null, issue: null, issueField: null,
      skillObservationRevision: choiceRevision, skillObservation: projectNoNamedSkillObservation({ ...stamp, choiceRevision }) };
  }
  const current = currentSkillObservation(state);
  if (!current) return state;
  if (action.type === "authorOwnOffer" || action.type === "backToDiscovery") {
    return (action.type === "backToDiscovery") === (current.basis === "noNamedSkill")
      ? invalidate(state, { stage: "offer", chosenHypothesis: null }) : state;
  }
  if (current.paused) return state;
  const change = (discoveryTrial: DiscoveryTrialDraft | null): State => ({ ...state, discoveryTrial,
    skillObservationRevision: choiceRevision, skillObservation: { ...current, stamp: { ...stamp, choiceRevision } } });
  if (action.type === "pauseSkillObservation") return { ...change(null),
    skillObservation: { ...current, stamp: { ...stamp, choiceRevision }, paused: true } };
  // The focused surface must never turn an uninterpreted authored skill into
  // an offer by attaching a canned trial prefix. Keep its observation on paper.
  if (state.focusedSkill === "authored" && current.basis !== "noNamedSkill") return state;
  if (action.type === "openDiscoveryTrial") return state.discoveryTrial ? state : change(emptyDiscoveryTrial);
  const draft = state.discoveryTrial;
  if (!draft) return state;
  if (action.type === "closeDiscoveryTrial") return change(null);
  if (action.type === "editDiscoverySubject") {
    if (current.basis !== "noNamedSkill") return state;
    const checked = safeCaseText("skill", action.value);
    return change({ ...draft, subject: checked.ok ? checked.value : "", subjectRejected: !checked.ok, selected: null });
  }
  if (action.type === "editDiscoveryAnswer") {
    if (action.field === "spend") {
      if (action.value !== "noSpend" && action.value !== "reviewCosts" || draft.spend === action.value) return state;
    } else if ((action.field !== "time" && action.field !== "tools" && action.field !== "person") ||
        (action.value !== "yes" && action.value !== "no" && action.value !== "unsure") || draft[action.field] === action.value)
      return state;
    return change({ ...draft, [action.field]: action.value, selected: null });
  }
  const literal = current.basis === "noNamedSkill" ? draft.subject : state.fields.skill;
  if (action.type === "chooseDiscoveryTrial") {
    if (!discoveryTrialKinds.includes(action.kind) || draft.selected === action.kind ||
        !discoveryTrialSeed(action.kind, draft, literal, "en")) return state;
    return change({ ...draft, selected: action.kind });
  }
  if (action.type !== "confirmDiscoveryTrial" || !draft.selected) return state;
  const seed = discoveryTrialSeed(draft.selected, draft, literal, action.locale);
  if (!seed) return state;
  const next = invalidate(state, { stage: "offer", fields: { ...state.fields, offer: seed.offer, unit: seed.unit },
    ...buyerDependenciesChanged(state, "offerRevision"), chosenHypothesis: null,
    places: { work: { state: "unknown" }, sell: { state: "unknown" }, source: { state: "unknown" }, deliver: { state: "unknown" } },
    asOf: "", numbers: blankNumbers, resource: null, cashChoice: seed.cash, costTerms: "partial",
    sellingChannel: null, buyerBasis: null, revisedTrialPrice: null });
  // Use the existing cost/decision and paper customer-check lanes. The seed is
  // an editable draft, never a reviewed offer, quantity, buyer or spend limit.
  return { ...next, firstCycle: { revision: next.firstCycle?.revision ?? 1, salesSelected: false, accepted: null } };
}

/** Use only a current, accepted local plan and matching reviewed buyer basis. */
export function currentPrivateTrialReview(state: JourneyState): PrivateTrialReview | null {
  const plan = reviewed(state);
  if (!plan || state.audience !== "adultPractice" || state.amountsHidden) return null;
  const currentBasis = currentReviewedBuyerBasis(state, plan.packet.intent);
  if (!currentBasis && plan.resource === null) return null;
  const buyer: TrialBuyerBasis = !currentBasis ? "notReviewed" : currentBasis.state === "founderHypothesis" ? "hypothesis"
    : currentBasis.state === "unknown" ? "unknown" : currentBasis.signal === "existingWorkaround" ? "observedWorkaround" : "observedOther";
  return makePrivateTrialReview({ caseRevision: state.revision, displayRevision: state.displayRevision },
    { tool: plan.resource ?? "notReported", buyer });
}

const decisionReceiptIdentities = new WeakMap<Receipt, object>();

function currentDecisionSource(state: State): DecisionPacketSource | null {
  const { plan, receipt } = state;
  if (state.audience !== "adultPractice" || state.amountsHidden || !plan ||
      plan.packet.caseRevision !== state.revision || plan.packet.intent !== state.mode ||
      (plan.cash.state === "assumption" && plan.cash.scopeRev !== state.revision)) return null;

  let outcome: DecisionPacketSource["outcome"] = null;
  if (state.stage !== "review" || receipt !== null) {
    if (state.stage !== "receipt" || !receipt || receipt.kind !== "practiceOnly" || receipt.version !== receiptVersion ||
        receipt.planned !== plan || receipt.caseRevision !== state.revision || receipt.mode !== state.mode ||
        receipt.outcomeRevision !== state.outcomeRevision || receipt.handover !== state.handover ||
        receipt.payment !== state.payment || receipt.handover === null) return null;

    let status: PracticeOutcomeGrade;
    if (receipt.handover === "handedOver") {
      if (receipt.payment === "cash" || receipt.payment === "digital") status = "paidInPractice";
      else if (receipt.payment === "partial" || receipt.payment === "unpaid" || receipt.payment === "unknown") status = "unsettled";
      else return null;
    } else {
      if (receipt.payment !== null) return null;
      if (receipt.handover === "buyerCancelled") status = "cancelled";
      else if (receipt.handover === "notHandedOver") status = "missed";
      else if (receipt.handover === "unknown") status = "unknownHandover";
      else return null;
    }
    let identity = decisionReceiptIdentities.get(receipt);
    if (!identity) {
      identity = Object.freeze({});
      decisionReceiptIdentities.set(receipt, identity);
    }
    outcome = { identity, status, needsDatedReview: timingReviewAfterDiscard(state) };
  }

  const basis = trialCostBasis(state, plan), { reviewIdentity } = basis;
  if (!reviewIdentity) return null;
  const authority = activeFirstCycleAuthority(state);
  const cycle = !usesFirstCycle(state) ? "notSelected" : authority ? { authority, basis } : "reviewRequired";
  return {
    casePacket: plan.packet, reviewIdentity, caseRevision: state.revision, intent: plan.packet.intent,
    displayRevision: state.displayRevision, estimateRevision: state.firstCycle?.revision ?? 0,
    salesSelected: firstCycleSalesSelected(state), customerRevision: state.customerRevision,
    handoverRevision: state.firstHandover?.revision ?? 0, timingRevision: state.timingRevision,
    outcomeRevision: state.outcomeRevision, capacityKnown: plan.capacity !== null, resourceHold: resourceNeedsCheck(plan.resource),
    legacyBinding: plan.binding, legacyCost: plan.cash.state,
    legacyFundsKnown: plan.cash.state === "assumption" && plan.cash.businessCash !== null,
    cycle, handover: firstHandoverHold(state) ?? "notSelected",
    customer: !outcome && currentCustomerScope(state) ? state.customerCheck?.result ?? null : null, outcome,
  };
}

const localDecisionPackets = createLocalDecisionBasis(currentDecisionSource);

/** Exposes only the deterministic display basis, never the private packet or operational authority. */
export function currentDecisionBasis(state: JourneyState): DecisionBasis | null {
  const result = localDecisionPackets.resolve(state, localDecisionPackets.issue(state));
  return result.status === "current" ? result.basis : null;
}

export function availableOpeningReuseTargets(state: State): readonly OpeningReuseTarget[] {
  const { openingLine: line } = state;
  if (state.audience !== "adultPractice" || state.stage !== "mode" || state.amountsHidden || !line.text || line.issue) return [];
  if (line.selected === "critique" || line.selected === "operate") return state.fields.offer === "" ? ["offer"] : [];
  if (line.selected !== "discover" || state.fields.skill !== "") return [];
  return state.fields.offer === "" && state.discoveryTrial === null ? ["skill", "noticed"] : ["skill"];
}

function checkedOpeningExcerpt(line: OpeningLine, target: OpeningReuseTarget, raw: string) {
  const field = target === "offer" ? "offer" : "skill";
  const check = safeCaseText(field, raw);
  if (!check.ok || (check.value !== raw && raw !== "")) return { text: "", valid: false };
  return { text: check.value, valid: !!check.value && line.text.includes(check.value) && !/[\ud800-\udfff]/u.test(check.value) };
}

export function currentOpeningReuse(state: State) {
  const line = state.openingLine, reuse = line.reuse;
  if (!reuse || !availableOpeningReuseTargets(state).includes(reuse.target)) return null;
  const checked = checkedOpeningExcerpt(line, reuse.target, reuse.excerpt);
  return { ...reuse, canConfirm: !reuse.issue && checked.valid };
}

function advanceOpeningLine(state: State, action: OpeningAction): State {
  if (state.stage !== "mode") return state;
  const original = state.openingLine;
  if (action.type === "editOpeningLine") {
    const checked = safeCaseText("offer", action.value);
    const text = checked.ok ? checked.value : "";
    if (text === original.text && checked.ok && !original.issue) return state;
    // An opening edit retires any preview. Opening words are never silently
    // interpreted, reused or transferred to new business fields.
    return invalidate(state, { openingLine: { text, selected: null, issue: !checked.ok } });
  }
  if (action.type === "skipOpeningLine")
    return original.text || original.issue || original.selected ? invalidate(state, { openingLine: blankOpeningLine }) : state;
  if (action.type === "confirmOpeningMode") {
    if (!original.text || original.selected === null || !entryModes.includes(original.selected)) return state;
    return invalidate(state, { mode: original.selected, stage: "offer", openingLine: blankOpeningLine });
  }
  if (action.type === "chooseOpeningReuse") {
    if (!availableOpeningReuseTargets(state).includes(action.target)) return state;
    const range = action.selection;
    if (range !== null && (!range || !Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.end) ||
        range.start < 0 || range.end <= range.start || range.end > original.text.length)) return state;
    const exact = range ? original.text.slice(range.start, range.end) : original.text;
    const checked = checkedOpeningExcerpt(original, action.target, exact);
    const reuse = { target: action.target, excerpt: checked.valid ? checked.text : "", issue: !checked.valid };
    if (original.reuse?.target === reuse.target && original.reuse.excerpt === reuse.excerpt && original.reuse.issue === reuse.issue) return state;
    return invalidate(state, { openingLine: { ...original, reuse } });
  }
  if (action.type === "cancelOpeningReuse") {
    if (!original.reuse) return state;
    return invalidate(state, { openingLine: { text: original.text, selected: original.selected, issue: original.issue } });
  }
  if (action.type === "confirmOpeningReuse") {
    const reuse = currentOpeningReuse(state);
    if (original.selected === null || !reuse?.canConfirm) return state;
    if (reuse.target === "noticed") {
      // The current no-skill observation and discovery-task slots are the only
      // owners: never treat a noticed task as a skill or buyer evidence.
      const next = invalidate(state, { mode: "discover", stage: "observation", openingLine: blankOpeningLine, chosenHypothesis: null });
      return { ...next, skillObservation: projectNoNamedSkillObservation(skillObservationStamp(next)),
        discoveryTrial: { ...emptyDiscoveryTrial, subject: reuse.excerpt } };
    }
    return invalidate(state, { mode: original.selected, stage: "offer", openingLine: blankOpeningLine,
      fields: { ...state.fields, [reuse.target]: reuse.excerpt } });
  }
  if (action.type !== "mode" || !entryModes.includes(action.mode)) return state;
  if (original.text) return original.selected === action.mode ? state
    : invalidate(state, { openingLine: { text: original.text, selected: action.mode, issue: original.issue } });
  if (original.issue) return invalidate(state, { mode: action.mode, stage: "offer", openingLine: blankOpeningLine });
  // No optional text: preserve one-tap route selection.
  return { ...state, mode: action.mode, stage: "offer", openingLine: blankOpeningLine };
}

function hideAmounts(state: State): State {
  const timing = state.receiptTiming;
  const alternative = state.alternative;
  const receipt = state.receipt;
  return { ...state, familyChoices:null,familyPick:null, amountsHidden: true, displayWasMasked: true, displayRevision: state.displayRevision + 1,
    firstHandover: retireFirstHandover(state), firstCycle: retireFirstCycle(state), priorTrialCost: null, ...retireCustomerCheck(state),
    receipt: (usesFirstCycle(state) || state.firstHandover !== null && state.plan?.cash.state !== "noSpend") && receipt && (receipt.chosen === "try" || receipt.chosen === "keepRunning")
      ? { ...receipt, chosen: null } : receipt,
    ...(state.stage === "observation" ? { stage: "offer" as const, buyerCheck: null } : {}),
    ...(state.stage === "mode" && state.openingLine.selected
      ? { openingLine: { text: state.openingLine.text, selected: null, issue: state.openingLine.issue } } : {}),
    skillObservationRevision: state.skillObservationRevision + 1, skillObservation: null, discoveryTrial: null,
    nextBatchPickRevision: state.nextBatchPickRevision + 1, nextBatchPicks: null,
    timingRevision: state.timingRevision + 1,
    // Hiding figures, like editing or closing the check, cannot clear a known shortfall.
    timingReviewRequired: timingReviewAfterDiscard(state),
    receiptTiming: !usesFirstCycle(state) && timing ? { ...timing, result: null } : null,
    alternativeRevision: state.alternativeRevision + 1,
    alternative: alternative && { ...alternative, result: null,
      draft: { ...alternative.draft, confirmLotUpfront: false, confirmSameDaySpendable: false } },
    ...retireRecovery(state), sellerCheck: closedSellerCheck(state), deliveryCheck: closedDeliveryCheck(state),
  };
}

function reviewAndShowAmounts(state: State): State {
  const { stage, plan, receipt } = state;
  if ((stage === "review" || stage === "practice" || stage === "receipt") && plan?.packet.caseRevision !== state.revision) return state;
  // Recheck a current offer, but never recompute a re-sized trial or rewrite its historical outcome from the draft.
  const fresh = stage === "review" ? buildPlan(state) : null;
  if (fresh && !fresh.ok) return state;
  if (stage === "receipt" && (!receipt || receipt.caseRevision !== state.revision || receipt.planned !== plan ||
      receipt.outcomeRevision !== state.outcomeRevision)) return state;
  return { ...state, amountsHidden: false, displayRevision: state.displayRevision + 1, plan: fresh?.plan ?? plan };
}

export function advanceJourney(state: State, action: Action): State {
  if (action.displayRevision !== undefined && action.displayRevision !== state.displayRevision) return state;
  // Lifecycle clear may run without a rendered button, including while masked.
  if (action.type === "clear") return emptyJourney(state.revision + 1, state.displayRevision + 1);
  if (state.displayWasMasked && action.displayRevision === undefined) return state;
  if (action.type === "hideAmounts" || action.type === "reviewAndShowAmounts") {
    if (action.displayRevision === undefined || state.audience !== "adultPractice" || state.stage === "adult") return state;
    if (state.amountsHidden) return action.type === "reviewAndShowAmounts" ? reviewAndShowAmounts(state) : state;
    return action.type === "hideAmounts" ? hideAmounts(state) : state;
  }
  if (state.amountsHidden) return state;
  if (action.type === "adult" && state.stage === "adult") return { ...state, audience: "adultPractice", stage: "mode" };
  if (action.type === "notAdult" && state.stage === "adult") return { ...emptyJourney(state.revision + 1, state.displayRevision + 1), audience: "offlineOnly" };
  if (state.audience !== "adultPractice" || rejectedRevision(action, state.revision, state.displayRevision)) return state;

  switch (action.type) {
    case "startFreshOperation": {
      if ((state.stage !== "review" && state.stage !== "receipt") || state.mode === "operate" ||
          !state.plan || state.plan.packet.caseRevision !== state.revision ||
          action.outcomeRevision !== state.outcomeRevision) return state;
      // A deliberate fresh rehearsal is NOT a plan handoff: no earlier
      // words, figures, outcomes or evidence survive it.
      return { ...emptyJourney(state.revision + 1, state.displayRevision + 1),
        audience: "adultPractice", stage: "offer", mode: "operate" };
    }
    case "familyOpen":
      return state.stage === "offer" && state.mode === "discover" && !state.familyChoices ?
        { ...state, familyChoices:emptyFamilyDraft, revision:state.revision+1 } : state;
    case "familyClose":
      return state.stage === "offer" && state.mode === "discover" && state.familyChoices ?
        { ...state, familyChoices:null, revision:state.revision+1 } : state;
    case "familyEdit": {
      if(state.stage!=="offer"||state.mode!=="discover"||!state.familyChoices)return state;
      const edited=editFamily(state.familyChoices,action);
      return edited===state.familyChoices?state:{...state,familyChoices:edited,revision:state.revision+1};
    }
    case "familyCompareAgain":
    case "familyPick": {
      if(action.outcomeRevision!==state.outcomeRevision||!state.familyChoices)return state;
      const again=action.type==="familyCompareAgain";
      if(again?(state.mode!=="critique"||!state.familyPick||!(state.stage==="offer"||state.stage==="review")):
          (state.stage!=="offer"||state.mode!=="discover"||!families.includes(action.family)))return state;
      const picked=again?null:familyPick(state.familyChoices,action.family);
      if(!again&&(!picked||!["en","te","hi"].includes(action.locale)))return state;
      const units={en:["task","item"],te:["పని","వస్తువు"],hi:["काम","सामान"]} as const;
      const unit=!again&&picked?units[action.locale][picked.family==="service"?0:1]:"";
      const fresh=invalidate(state,{mode:picked?"critique":"discover",stage:"offer",
        familyPick:picked,fields:{...state.fields,offer:picked?.name??"",unit},
        ...buyerDependenciesChanged(state,"offerRevision"),buyerBasis:null, resource:null, chosenHypothesis:null,
        numbers:{...blankNumbers,availableMinutes:state.numbers.availableMinutes},costTerms:"partial",
        cashChoice:picked?"noSpend":"unknown",sellingChannel:null,priorTrialCost:null,priorTrialFinding:null,
        revisedTrialPrice:null,nextBatchHistory:null});
      if(!picked)return fresh;
      // One explicit selection creates a critique of this exact idea, not a sale or spending permission.
      // Reuse the same plan builder used by the manual idea route.
      const result=buildPlan(fresh);
      return result.ok?{...fresh,stage:"review",plan:result.plan,
        firstCycle:{revision:fresh.firstCycle?.revision??1,salesSelected:false,accepted:null}}:state;
    }
    case "firstHandover": return advanceHandoverPlan(state, action);
    case "nextBatch": return advanceNextBatch(state, action);
    case "openCustomerCheck": case "closeCustomerCheck": case "customerHypothesis": case "customerPrice":
    case "reviewCustomerQuestion": case "customerFinding": case "reviewCustomerFinding": case "actOnCustomerFinding":
    case "toggleReportedBuyerPrice": case "editReportedBuyerPrice": case "useReportedBuyerPrice":
    case "editRevisedTrial": case "createRevisedTrial": case "cancelRevisedTrial":
      return advanceCustomerCheck(state, action);
    case "reviewFirstCycle": case "expireFirstCycle": case "selectFirstCycleSales": case "chooseComparedSellingRoute":
      return advanceFirstCycle(state, action);
    case "reviewSkillObservation": case "reviewNoNamedSkillObservation": case "pauseSkillObservation": case "authorOwnOffer":
    case "backToDiscovery": case "openDiscoveryTrial": case "closeDiscoveryTrial":
    case "editDiscoverySubject": case "editDiscoveryAnswer": case "chooseDiscoveryTrial": case "confirmDiscoveryTrial":
      return advanceSkillObservation(state, action);
    case "openBuyer": case "closeBuyer": case "reviewBuyer": case "selectBuyer":
      return advanceBuyer(state, action);
    case "openSellerCheck": case "closeSellerCheck": case "sellerCheckNoSpend":
      return advanceSellerCheck(state, action);
    case "openDeliveryCheck": case "closeDeliveryCheck":
      return action.outcomeRevision === state.outcomeRevision ? advanceDeliveryCheck(state, action) : state;
    case "openTiming": case "closeTiming": case "editTiming": case "reviewTiming": case "editTimingOutcome":
      return advanceTiming(state, action);
    case "openAlternative": case "cancelAlternative": case "reviewAlternative": case "startAlternative": case "waitAlternative": case "editAlternative":
      return advanceAlternative(state, action);
    case "openRecovery": case "closeRecovery": case "selectRecovery": case "startRecovery": case "pauseRecovery":
      return advanceRecovery(state, action);
    case "mode": case "editOpeningLine": case "skipOpeningLine": case "confirmOpeningMode":
    case "chooseOpeningReuse": case "cancelOpeningReuse": case "confirmOpeningReuse":
      return advanceOpeningLine(state, action);
    case "chooseFocusedSkill": {
      const { skill, locale } = action;
      if (state.stage !== "offer" || state.mode !== "discover" || !["en", "te", "hi"].includes(locale) ||
          !focusedSkills.some(preset => preset !== "other" && preset === skill)) return state;
      const label = skillLabel(locale, skill);
      if (state.focusedSkill === skill && state.fields.skill === label) return state;
      const next = advanceJourney(state, { ...action, type: "text", field: "skill", value: label });
      return next === state || next.issue || next.fields.skill !== label ? next : { ...next, focusedSkill: skill };
    }
    case "editFocusedSkill": {
      if (state.stage !== "offer" || state.mode !== "discover") return state;
      const next = advanceJourney(state, { ...action, type: "text", field: "skill" });
      return next === state ? next : { ...next, focusedSkill: "authored" };
    }
    case "chooseFocusedSuggestion": {
      const { suggestion, locale } = action;
      if (state.stage !== "offer" || state.mode !== "discover" || !suggestion ||
          !["en", "te", "hi"].includes(locale) || !focusedSkills.some(skill => skill !== "other" && skill === suggestion.skill) ||
          suggestion.option !== 0 && suggestion.option !== 1 ||
          state.focusedSkill !== suggestion.skill || state.fields.skill !== skillLabel(locale, suggestion.skill)) return state;
      const offer = skillOptions(locale, suggestion.skill, "")[suggestion.option];
      const next = advanceJourney(state, { ...action, type: "text", field: "offer", value: offer });
      return next === state || next.issue || next.fields.offer !== offer ? next : { ...next, focusedSuggestion: { skill: suggestion.skill, option: suggestion.option } };
    }
    case "text": {
      if (state.stage !== "offer" || action.field === "skill" && state.mode !== "discover") return state;
      // A previous generated option belongs only to its selected skill. Retire
      // that offer, not an independent founder-authored offer, on a skill edit.
      if (action.field === "skill" && state.focusedSuggestion) {
        const cleared = advanceJourney(state, { ...action, field: "offer", value: "" });
        return cleared === state ? state : advanceJourney(cleared, { ...action, caseRevision: cleared.revision });
      }
      const check = safeCaseText(action.field, action.value);
      if (isPlaceRole(action.field)) {
        const place: CasePlace = check.ok && check.value ? { state: "founderStated", label: check.value } : { state: "unknown" };
        const previous = state.places[action.field];
        if (check.ok && place.state === previous.state &&
          (place.state !== "founderStated" || previous.state === "founderStated" && previous.label === place.label)) return state;
        const next = invalidate(state, { places: { ...state.places, [action.field]: place }, costTerms: "partial", priorTrialCost: null,
          ...(action.field === "work" ? { resource: null } : {}),
          ...(action.field === "sell" ? { ...buyerDependenciesChanged(state, "sellRevision"), revisedTrialPrice: null } : {}) });
        return { ...next, issue: check.ok ? null : "wording" };
      }
      const changingScope = action.field !== "skill";
      const changesOffer = action.field === "offer";
      const changesUnitBasis = changesOffer || action.field === "unit";
      const value = check.ok ? check.value : "";
      const buyerField = action.field === "offer" ? "offerRevision" : action.field === "skill" ? "activityRevision" : null;
      const next = invalidate(state, {
        ...(buyerField && value !== state.fields[action.field] ? buyerDependenciesChanged(state, buyerField) : {}),
        fields: { ...state.fields, ...(changesOffer ? { unit: "" } : {}), [action.field]: value },
        ...(action.field === "skill" ? { focusedSkill: null } : {}),
        ...(buyerField ? { focusedSuggestion: null } : {}),
        ...(changesOffer ? { resource: null, familyPick:null, familyChoices:null } : {}),
        ...(changesUnitBasis ? { revisedTrialPrice: null } : {}),
        ...(changingScope ? { numbers: { ...state.numbers, ...clearMoney,
          ...(changesUnitBasis ? { quantity: null, minutesPerUnit: null } : {}) },
          cashChoice: "unknown" as const, costTerms: "partial" as const } : { chosenHypothesis: null }),
      });
      return { ...next, issue: check.ok ? null : "wording" };
    }
    case "placeState":
      return state.stage === "offer" && state.places[action.role].state !== action.value
        ? invalidate(state, { places: { ...state.places, [action.role]: { state: action.value } }, costTerms: "partial", priorTrialCost: null,
          ...(action.role === "work" ? { resource: null } : {}),
          ...(action.role === "sell" ? buyerDependenciesChanged(state, "sellRevision") : {}) }) : state;
    case "sellingChannel":
      if (state.stage !== "offer" || action.displayRevision !== state.displayRevision ||
          action.outcomeRevision !== state.outcomeRevision || action.value === state.sellingChannel ||
          (action.value !== null && !isSellingChannel(action.value))) return state;
      // Switching how the buyer would find the offer can change buyer and fee
      // assumptions, but does not revise the stated work, places, or capacity.
      return invalidate(state, { sellingChannel: action.value, costTerms: "partial", revisedTrialPrice: null, priorTrialCost: null,
        ...buyerDependenciesChanged(state, "sellRevision") });
    case "asOf": {
      if (state.stage !== "offer" || action.value === state.asOf && state.issue !== "asOf") return state;
      const accepted = /^[0-9-]{0,10}$/u.test(action.value);
      const next = invalidate(state, { asOf: accepted ? action.value : "", costTerms: "partial", resource: null });
      return accepted ? next : { ...next, issue: "asOf" };
    }
    case "cash":
      return state.stage === "offer" && action.value !== state.cashChoice
        ? invalidate(state, { cashChoice: action.value, costTerms: "partial", numbers: { ...state.numbers, ...clearMoney },
          ...(action.value === "noSpend" ? { priorTrialCost: null } : {}) }) : state;
    case "terms":
      return state.stage === "offer" && state.cashChoice === "estimate" && action.value !== state.costTerms
        ? invalidate(state, { costTerms: action.value, numbers: { ...state.numbers,
          fixedCost: action.value === "noOther" ? null : state.numbers.fixedCost } }) : state;
    case "number": {
      const { field, value } = action;
      if (state.stage !== "offer" || !numberFields.includes(field) ||
        isMoney(field) && (state.cashChoice !== "estimate" || field === "fixedCost" && state.costTerms === "noOther")) return state;
      const accepted = value.text.length <= 10 && (isMoney(field) ? heldMoney : heldDigits).test(value.text);
      const prior = state.numbers[field];
      const changedQuantity = field === "quantity" && prior?.text !== value.text;
      const next = invalidate(state, { numbers: { ...state.numbers, [field]: accepted ? value : null },
        ...(changedQuantity || accepted && value.text === "" && (field === "unitCost" || field === "fixedCost")
          ? { costTerms: "partial" as const, revisedTrialPrice: null } : {}),
        ...(!isMoney(field) ? { chosenHypothesis: null } : {}),
      });
      return accepted ? next : { ...next, issue: numericIssue(field), issueField: field };
    }
    case "resource":
      return state.stage === "offer" && action.value !== state.resource &&
        (action.value === null || resourceAvailabilities.includes(action.value))
        ? invalidate(state, { resource: action.value }) : state;
    case "hypothesis":
      return state.stage === "offer" && state.mode === "discover" &&
        (action.value === "none" || hypotheses(state).includes(action.value))
        ? invalidate(state, { chosenHypothesis: action.value }) : state;
    case "checkOffer": {
      if (state.stage !== "offer" || (state.issue === "wording" || state.issue === "asOf") || state.issueField !== null && state.numbers[state.issueField] === null) return state;
      const review = buildPlan(state);
      return review.ok ? { ...state, stage: "review", plan: review.plan, issue: null, issueField: null }
        : { ...state, issue: review.issue, issueField: review.field ?? null };
    }
    case "editOffer":
      return currentCustomerCommand(state, action) && action.outcomeRevision === state.outcomeRevision &&
        (!state.firstCycle || action.estimateRevision === state.firstCycle.revision) && ["review", "practice", "receipt"].includes(state.stage)
        ? invalidate(state, { stage: "offer" }) : state;
    case "reduce": {
      const plan = reviewed(state);
      return currentCustomerCommand(state, action) && !usesFirstCycle(state) && plan?.reducedQuantity && !resourceNeedsCheck(plan.resource)
        ? invalidate(state, { stage: "offer", costTerms: "partial",
        numbers: { ...state.numbers, quantity: { text: String(plan.reducedQuantity), locale: "en" } } }) : state;
    }
    case "switchToNoSpend":
      return currentCustomerCommand(state, action) && (!state.firstCycle || action.estimateRevision === state.firstCycle.revision)
        ? switchToNoSpend(state) : state;
    case "declineReview": {
      const plan = reviewed(state);
      if (!plan || !currentCustomerCommand(state, action) || usesFirstCycle(state) || !canDeclineReview(plan)) return state;
      const reason = plan.binding === "both" ? "bothLimited" : plan.binding === "time" ? "timeLimited" : "cashLimited";
      return { ...state, stage: "receipt", sellerCheck: closedSellerCheck(state), deliveryCheck: closedDeliveryCheck(state),
        receipt: { version: receiptVersion, caseRevision: state.revision,
        kind: "practiceOnly", outcomeRevision: state.outcomeRevision, mode: plan.packet.intent, planned: plan,
        handover: null, payment: null, reason,
        next: "smallerOrPause", suggested: "decline", chosen: "decline" } };
    }
    case "beginPractice": {
      return canBeginCurrentPractice(state) && currentHandoverCommand(state, action) && (!state.firstCycle || action.estimateRevision === state.firstCycle.revision)
        ? { ...state, stage: "practice", issue: null, buyerCheck: null, sellerCheck: closedSellerCheck(state), deliveryCheck: closedDeliveryCheck(state) } : state;
    }
    case "pauseFirstCyclePaper":
      return state.stage === "practice" && firstCyclePaperOnly(state) && !state.firstCyclePaperPaused && currentCustomerCommand(state, action) &&
        action.estimateRevision === state.firstCycle?.revision ? { ...state, ...retireCustomerCheck(state), firstCyclePaperPaused: true } : state;
    case "handover":
      return state.stage === "practice" && canContinueCurrentPractice(state) && currentHandoverCommand(state, action) &&
        action.outcomeRevision === state.outcomeRevision && handoverOutcomes.includes(action.value) && (action.value !== "buyerCancelled" || state.mode === "operate")
        ? { ...state, handover: action.value, payment: null, issue: null,
        outcomeRevision: state.outcomeRevision + 1, receiptTiming: null } : state;
    case "payment":
      return state.stage === "practice" && canContinueCurrentPractice(state) && currentHandoverCommand(state, action) &&
        action.outcomeRevision === state.outcomeRevision && state.handover === "handedOver"
        ? { ...state, payment: action.value, issue: null, outcomeRevision: state.outcomeRevision + 1, receiptTiming: null } : state;
    case "reviewResult": {
      if (state.stage !== "practice" || action.outcomeRevision !== state.outcomeRevision || !canContinueCurrentPractice(state) ||
          !currentHandoverCommand(state, action) || state.firstCycle && action.estimateRevision !== state.firstCycle.revision) return state;
      const receipt = buildReceipt(state);
      if (typeof receipt === "string") return { ...state, issue: receipt };
      const prior = state.timingReentryBasis;
      const timingReviewRequired = prior !== null && receipt.caseRevision === prior.caseRevision &&
        receipt.planned === prior.plan && receipt.handover === "handedOver" && receipt.payment === prior.payment;
      return { ...state, stage: "receipt", receipt, retryCue: null, issue: null,
        timingReviewRequired, timingReentryBasis: null };
    }
    case "choice": {
      return state.stage === "receipt" && action.outcomeRevision === state.outcomeRevision &&
        state.receipt?.caseRevision === state.revision && state.receipt.outcomeRevision === state.outcomeRevision &&
        journeyAllowsReceiptChoice(state, action.value) &&
        (action.value !== "try" && action.value !== "keepRunning" || currentHandoverCommand(state, action)) &&
        (!usesFirstCycle(state) || action.value !== "try" && action.value !== "keepRunning" ||
          action.estimateRevision === state.firstCycle?.revision &&
            (!itemizedReceiptCashCost(state) || state.timingRevision === action.timingRevision))
        ? { ...state, ...retireRecovery(state), receipt: { ...state.receipt, chosen: action.value } } : state;
    }
    default:
      return state;
  }
}
