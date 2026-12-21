import { exactNumber, type NumberDraft } from "../../i18n/localNumbers.ts";
import type { TrialCostBasis } from "./reviewed-cost-line.ts";
import { firstCycleMatches, type FirstCycleAuthority, type FirstCycleGrade } from "./first-cycle-estimate.ts";
import { buildFounderCase, checkCaseDay, isPlaceRole, isSellingChannel, safeCaseText, type CasePlace, type CaseTextField, type CostTerms,
  type FounderCasePacket, type Intent, type PlaceRole, type ScenarioMode, type SellingChannel } from "./case-packet.ts";
import { reviewHandoverCashTiming, type CashTimingDraft, type CashTimingResult, type CashTimingRevision } from "./handover-cash-timing.ts";

import { reviewSmallerAlternative, sameAlternativeRevision, type AlternativeDraft, type AlternativeNumberField,
  type AlternativeResult, type AlternativeStamp } from "./smaller-batch-alternative.ts";

import { retainBuyerBasisDraft, reviewBuyerBasis, type BuyerBasis, type BuyerBasisReview, type BuyerCaseScope } from "./buyer-basis.ts";
import { makePrivateTrialReview, type PrivateTrialReview, type TrialBuyerBasis } from "./private-trial-rationale.ts";
import { projectDecisionBasis, type DecisionBasis, type PracticeOutcomeGrade } from "./decision-basis.ts";
import { projectNoNamedSkillObservation, projectSkillObservation, sameSkillObservation, skillObservationVersion, type SkillObservation, type SkillObservationStamp } from "./skill-observation.ts";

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
  "pauseSkillObservation" | "authorOwnOffer" | "backToDiscovery" };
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
export type ReceiptTiming = Readonly<{ draft: TimingDraft; result: CashTimingResult | null; issue: TimingEdit["field"] | null }>;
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
type OpeningLine = Readonly<{ text: string; selected: Mode | null; issue: boolean }>;
const blankOpeningLine: OpeningLine = Object.freeze({ text: "", selected: null, issue: false });
type TimingReentryBasis = Readonly<{ caseRevision: number; plan: Plan; payment: Payment }>;
type FirstCycleStamp = Readonly<{ caseRevision: number; displayRevision: number; estimateRevision: number }>;
type FirstCycleState = Readonly<{ revision: number; salesSelected: boolean;
  accepted: Readonly<{ plan: Plan; authority: FirstCycleAuthority }> | null }>;
type State = Readonly<{
  firstCycle: FirstCycleState | null; firstCyclePaperPaused: boolean;
  displayRevision: number; amountsHidden: boolean; displayWasMasked: boolean; timingReviewRequired: boolean;
  timingReentryBasis: TimingReentryBasis | null;
  audience: "unconfirmed" | "adultPractice" | "offlineOnly"; stage: Stage; revision: number; mode: Mode | null;
  openingLine: OpeningLine;
  fields: Readonly<Record<Exclude<TextField, PlaceRole>, string>>;
  places: Readonly<Record<PlaceRole, CasePlace>>;
  asOf: string; sellingChannel: SellingChannel | null;
  numbers: Numbers; cashChoice: CashChoice; costTerms: CostTerms; resource: ResourceAvailability | null;
  chosenHypothesis: Hypothesis | "none" | null; issue: Issue | null; issueField: NumericField | null;
  plan: Plan | null; handover: Handover | null; payment: Payment | null; receipt: Receipt | null;
  outcomeRevision: number; timingRevision: number; receiptTiming: ReceiptTiming | null;
  alternativeRevision: number; alternative: AlternativePanel | null;
  recoveryRevision: number; recovery: Readonly<{ cause: RecoveryCause | null }> | null; retryCue: RetryCue | null;
  skillObservationRevision: number; skillObservation: SkillObservation | null;
  buyerDependencies: BuyerDependencies; buyerBasis: BuyerBasis | null; buyerCheck: AcceptedBuyerCheck | null;
  sellerCheck: Readonly<{ epoch: number; open: boolean }>;
  deliveryCheck: Readonly<{ epoch: number; open: boolean }>;
}>;
export type JourneyState = State;
export type OpeningAction = { type: "editOpeningLine"; value: string } | { type: "mode"; mode: Mode }
  | { type: "skipOpeningLine" | "confirmOpeningMode" };
export type CaseAction =
  | OpeningAction
  | { type: "checkOffer" | "beginPractice" | "reviewResult" | "editOffer" | "reduce" | "declineReview" | "switchToNoSpend" | "pauseFirstCyclePaper" }
  | { type: "hypothesis"; value: Hypothesis | "none" }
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
  | (CaseAction & { caseRevision: number; outcomeRevision: number; estimateRevision?: number })
  | { type: "reviewFirstCycle" | "expireFirstCycle" | "selectFirstCycleSales"; firstCycleStamp: FirstCycleStamp; authority: FirstCycleAuthority | null }
  | (TimingAction & { timingStamp: CashTimingRevision })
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
    case "number": case "text": case "placeState": case "asOf":
    case "openDeliveryCheck": case "closeDeliveryCheck":
    case "mode": case "editOpeningLine": case "skipOpeningLine": case "confirmOpeningMode":
      return action.caseRevision !== current || action.displayRevision !== displayRevision;
    default: return false;
  }
}

const blankNumbers: Numbers = Object.freeze({
  quantity: null, availableMinutes: null, minutesPerUnit: null, unitCost: null, fixedCost: null, businessCash: null,
});
const clearMoney = { unitCost: null, fixedCost: null, businessCash: null } as const;
export function emptyJourney(revision = 0, displayRevision = 0): State {
  return { firstCycle: null, firstCyclePaperPaused: false, displayRevision, amountsHidden: false, displayWasMasked: false, timingReviewRequired: false, timingReentryBasis: null,
    audience: "unconfirmed", stage: "adult", revision, mode: null, openingLine: blankOpeningLine,
    fields: { skill: "", offer: "", unit: "" }, places: { work: { state: "unknown" }, sell: { state: "unknown" },
      source: { state: "unknown" }, deliver: { state: "unknown" } }, asOf: "", sellingChannel: null, numbers: blankNumbers,
    cashChoice: "unknown", costTerms: "partial", resource: null, chosenHypothesis: null, issue: null, issueField: null,
    plan: null, handover: null, payment: null, receipt: null,
    outcomeRevision: 0, timingRevision: 0, receiptTiming: null, alternativeRevision: 0, alternative: null,
    recoveryRevision: 0, recovery: null, retryCue: null,
    skillObservationRevision: 0, skillObservation: null,
    buyerDependencies: { activityRevision: 0, sellRevision: 0, offerRevision: 0 }, buyerBasis: null, buyerCheck: null,
    sellerCheck: { epoch: 0, open: false }, deliveryCheck: { epoch: 0, open: false } };
}

function invalidate(state: State, change: Partial<State>): State {
  return { ...state, ...change, revision: state.revision + 1, issue: null, issueField: null,
    firstCycle: retireFirstCycle(state), firstCyclePaperPaused: false,
    plan: null, receipt: null, handover: null, payment: null,
    receiptTiming: null, timingRevision: state.timingRevision + 1, timingReviewRequired: false, timingReentryBasis: null,
    alternative: null, alternativeRevision: state.alternativeRevision + 1,
    ...retireRecovery(state), retryCue: null, buyerCheck: null, sellerCheck: closedSellerCheck(state), deliveryCheck: closedDeliveryCheck(state),
    skillObservationRevision: state.skillObservationRevision + 1, skillObservation: null };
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

export function firstCycleDecision(state: State): FirstCycleGrade | "reviewRequired" | null {
  return usesFirstCycle(state) ? activeFirstCycleAuthority(state)?.grade ?? "reviewRequired" : null;
}

export function canBeginCurrentPractice(state: State): boolean {
  const plan = reviewed(state);
  if (!plan) return false;
  if (firstCyclePaperOnly(state)) return true;
  if (!usesFirstCycle(state)) return canPractise(plan);
  const quantity = plan.packet.requested;
  return activeFirstCycleAuthority(state)?.grade === "fitsThisCycle" && !resourceNeedsCheck(plan.resource) &&
    quantity.state === "founderStated" && plan.capacity !== null && quantity.count <= plan.capacity;
}

export function canContinueCurrentPractice(state: State): boolean {
  return !firstCyclePaperOnly(state) && (!usesFirstCycle(state) || activeFirstCycleAuthority(state)?.grade === "fitsThisCycle");
}

export function journeyAllowsReceiptChoice(state: State, choice: Choice): boolean {
  const receipt = state.receipt;
  if (!receipt || !receiptAllowsChoice(receipt, choice)) return false;
  const timing = state.receiptTiming?.result;
  const short = state.timingReviewRequired || (timing?.state === "reviewed" && timing.shortfallPaise > 0);
  if ((short || usesFirstCycle(state) && activeFirstCycleAuthority(state)?.grade !== "fitsThisCycle") &&
      (choice === "try" || choice === "keepRunning")) return false;
  return usesFirstCycle(state) || !blocksCurrentBatch(receipt.planned.binding) ||
    choice === "decline" || choice === "revise" || choice === "pause";
}

function advanceFirstCycle(state: State, action: Extract<Action, { firstCycleStamp: FirstCycleStamp }>): State {
  const expected = firstCycleStamp(state), stamp = action.firstCycleStamp;
  if (!stamp || stamp.caseRevision !== expected.caseRevision || stamp.displayRevision !== expected.displayRevision ||
      stamp.estimateRevision !== expected.estimateRevision) return state;
  if (action.type === "expireFirstCycle") {
    if (!state.firstCycle || !action.authority || activeFirstCycleAuthority(state) !== action.authority) return state;
    const receipt = state.receipt;
    return { ...state, firstCycle: retireFirstCycle(state),
      receipt: receipt && (receipt.chosen === "try" || receipt.chosen === "keepRunning") ? { ...receipt, chosen: null } : receipt };
  }
  const plan = reviewed(state);
  if (!plan) return state;
  if (action.type === "selectFirstCycleSales") {
    if (!state.firstCycle || plan.cash.state === "noSpend" || firstCycleSalesSelected(state) || action.authority !== null) return state;
    return { ...state, firstCycle: { revision: expected.estimateRevision + 1, salesSelected: true, accepted: null } };
  }
  if (action.authority && (!state.firstCycle ||
      !firstCycleMatches(action.authority, trialCostBasis(state, plan), expected.estimateRevision, firstCycleSalesSelected(state)))) return state;
  return { ...state, firstCycle: { revision: expected.estimateRevision + 1, salesSelected: state.firstCycle?.salesSelected ?? false,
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
  return !!plan && (usesFirstCycle(state) || canSwitchToNoSpend(plan));
}

function switchToNoSpend(state: State): State {
  return canChooseNoSpendReview(state)
    ? invalidate(state, { stage: "offer", cashChoice: "noSpend", costTerms: "partial", numbers: { ...state.numbers, ...clearMoney } }) : state;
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

function timingReviewAfterDiscard(state: State): boolean {
  const result = state.receiptTiming?.result;
  return state.timingReviewRequired || (result?.state === "reviewed" && result.shortfallPaise > 0 &&
    result.review.caseRevision === state.revision && result.review.outcomeRevision === state.outcomeRevision &&
    result.review.timingRevision === state.timingRevision);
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

function advanceTiming(state: State, action: TimingAction & { timingStamp: CashTimingRevision }): State {
  const receipt = state.receipt;
  const expected = cashTimingStamp(state);
  const stamp = action.timingStamp;
  if (usesFirstCycle(state) || state.stage !== "receipt" || !receipt || receipt.handover !== "handedOver" || receipt.payment === null ||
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
    // Retire the receipt and timing draft. Remember only whether the same
    // reviewed case and payment classification still need a timing review.
    const timingReentryBasis = timingReviewAfterDiscard(state) && receipt.planned === state.plan
      ? { caseRevision: receipt.caseRevision, plan: receipt.planned, payment: receipt.payment } : null;
    return { ...state, ...retireAlternative, stage: "practice", receipt: null, receiptTiming: null,
      outcomeRevision: state.outcomeRevision + 1, timingRevision: nextRevision, timingReviewRequired: false, timingReentryBasis };
  }
  if (action.type === "editTiming") {
    const revised = timingPatch(state.receiptTiming, action.edit);
    return revised ? { ...state, ...retireAlternative, receiptTiming: revised,
      timingReviewRequired: timingReviewAfterDiscard(state), timingRevision: nextRevision } : state;
  }
  if (action.type !== "reviewTiming" || state.receiptTiming.issue) return state;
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
  return current.paused ? state : { ...state, skillObservationRevision: choiceRevision,
    skillObservation: { ...current, stamp: { ...stamp, choiceRevision }, paused: true } };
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

/** The same current plan is projected at its review and its fictional receipt. */
export function currentDecisionBasis(state: JourneyState): DecisionBasis | null {
  const { plan, receipt } = state;
  if (state.audience !== "adultPractice" || state.amountsHidden || !plan ||
      plan.packet.caseRevision !== state.revision || plan.packet.intent !== state.mode ||
      plan.packet.purpose !== "privatePracticeOnly" || plan.packet.evidence !== "noneAdmitted" ||
      (plan.cash.state === "assumption" && plan.cash.scopeRev !== state.revision)) return null;

  const scope = { caseRevision: state.revision, displayRevision: state.displayRevision };
  const cycle = firstCycleDecision(state);
  const salesHold = cycle === "salesUnknown" || cycle === "fullCannotCover" || cycle === "paidUnitsShort";
  const grades = {
    quantityKnown: plan.packet.requested.state === "founderStated", capacityKnown: plan.capacity !== null,
    resourceHold: resourceNeedsCheck(plan.resource),
    binding: cycle === null ? plan.binding : cycle === "fitsThisCycle" || salesHold ? "neither" as const
      : cycle === "reduceForTime" ? "time" as const : cycle === "overCash" || cycle === "overCap" || cycle === "overBoth" ? "cash" as const : "unknown" as const,
    cost: cycle === null ? plan.cash.state : cycle === "reviewRequired" || cycle === "incomplete" ? "unknown" as const : "assumption" as const,
    fundsKnown: cycle === null ? plan.cash.state === "assumption" && plan.cash.businessCash !== null : cycle === "fitsThisCycle" || salesHold,
    salesHold,
  };
  if (state.stage === "review" && receipt === null) return projectDecisionBasis(scope, grades);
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
  const timing = state.receiptTiming?.result;
  const needsDatedReview = state.timingReviewRequired || (timing?.state === "reviewed" && timing.shortfallPaise > 0 &&
    timing.review.caseRevision === state.revision && timing.review.outcomeRevision === state.outcomeRevision &&
    timing.review.timingRevision === state.timingRevision);
  return projectDecisionBasis(scope, grades, { revision: state.outcomeRevision, status, needsDatedReview });
}

function advanceOpeningLine(state: State, action: OpeningAction): State {
  if (state.stage !== "mode") return state;
  const original = state.openingLine;
  if (action.type === "editOpeningLine") {
    const checked = safeCaseText("offer", action.value);
    const text = checked.ok ? checked.value : "";
    if (text === original.text && checked.ok && !original.issue) return state;
    // Keep the accepted literal only on the mode screen. No classification,
    // normalization by script, or reuse as the founder's authored offer/skill.
    return invalidate(state, { openingLine: { text, selected: null, issue: !checked.ok } });
  }
  if (action.type === "skipOpeningLine")
    return original.text || original.issue || original.selected ? invalidate(state, { openingLine: blankOpeningLine }) : state;
  if (action.type === "confirmOpeningMode") {
    if (!original.text || original.selected === null || !entryModes.includes(original.selected)) return state;
    return invalidate(state, { mode: original.selected, stage: "offer", openingLine: blankOpeningLine });
  }
  if (action.type !== "mode" || !entryModes.includes(action.mode)) return state;
  if (original.text) return original.selected === action.mode ? state
    : invalidate(state, { openingLine: { ...original, selected: action.mode } });
  if (original.issue) return invalidate(state, { mode: action.mode, stage: "offer", openingLine: blankOpeningLine });
  // No optional text: preserve one-tap route selection.
  return { ...state, mode: action.mode, stage: "offer", openingLine: blankOpeningLine };
}

function hideAmounts(state: State): State {
  const timing = state.receiptTiming;
  const alternative = state.alternative;
  const receipt = state.receipt;
  return { ...state, amountsHidden: true, displayWasMasked: true, displayRevision: state.displayRevision + 1,
    firstCycle: retireFirstCycle(state),
    receipt: usesFirstCycle(state) && receipt && (receipt.chosen === "try" || receipt.chosen === "keepRunning")
      ? { ...receipt, chosen: null } : receipt,
    ...(state.stage === "observation" ? { stage: "offer" as const, buyerCheck: null } : {}),
    ...(state.stage === "mode" && state.openingLine.selected ? { openingLine: { ...state.openingLine, selected: null } } : {}),
    skillObservationRevision: state.skillObservationRevision + 1, skillObservation: null,
    timingRevision: state.timingRevision + 1,
    // Hiding figures, like editing or closing the check, cannot clear a known shortfall.
    timingReviewRequired: timingReviewAfterDiscard(state),
    receiptTiming: timing && { ...timing, result: null },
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
    case "reviewFirstCycle": case "expireFirstCycle": case "selectFirstCycleSales":
      return advanceFirstCycle(state, action);
    case "reviewSkillObservation": case "reviewNoNamedSkillObservation": case "pauseSkillObservation": case "authorOwnOffer":
    case "backToDiscovery":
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
      return advanceOpeningLine(state, action);
    case "text": {
      if (state.stage !== "offer" || action.field === "skill" && state.mode !== "discover") return state;
      const check = safeCaseText(action.field, action.value);
      if (isPlaceRole(action.field)) {
        const place: CasePlace = check.ok && check.value ? { state: "founderStated", label: check.value } : { state: "unknown" };
        const previous = state.places[action.field];
        if (check.ok && place.state === previous.state &&
          (place.state !== "founderStated" || previous.state === "founderStated" && previous.label === place.label)) return state;
        const next = invalidate(state, { places: { ...state.places, [action.field]: place }, costTerms: "partial",
          ...(action.field === "work" ? { resource: null } : {}),
          ...(action.field === "sell" ? buyerDependenciesChanged(state, "sellRevision") : {}) });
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
        ...(changesOffer ? { resource: null } : {}),
        ...(changingScope ? { numbers: { ...state.numbers, ...clearMoney,
          ...(changesUnitBasis ? { quantity: null, minutesPerUnit: null } : {}) },
          cashChoice: "unknown" as const, costTerms: "partial" as const } : { chosenHypothesis: null }),
      });
      return { ...next, issue: check.ok ? null : "wording" };
    }
    case "placeState":
      return state.stage === "offer" && state.places[action.role].state !== action.value
        ? invalidate(state, { places: { ...state.places, [action.role]: { state: action.value } }, costTerms: "partial",
          ...(action.role === "work" ? { resource: null } : {}),
          ...(action.role === "sell" ? buyerDependenciesChanged(state, "sellRevision") : {}) }) : state;
    case "sellingChannel":
      if (state.stage !== "offer" || action.displayRevision !== state.displayRevision ||
          action.outcomeRevision !== state.outcomeRevision || action.value === state.sellingChannel ||
          (action.value !== null && !isSellingChannel(action.value))) return state;
      // Switching how the buyer would find the offer can change buyer and fee
      // assumptions, but does not revise the stated work, places, or capacity.
      return invalidate(state, { sellingChannel: action.value, costTerms: "partial",
        ...buyerDependenciesChanged(state, "sellRevision") });
    case "asOf": {
      if (state.stage !== "offer" || action.value === state.asOf && state.issue !== "asOf") return state;
      const accepted = /^[0-9-]{0,10}$/u.test(action.value);
      const next = invalidate(state, { asOf: accepted ? action.value : "", costTerms: "partial", resource: null });
      return accepted ? next : { ...next, issue: "asOf" };
    }
    case "cash":
      return state.stage === "offer" && action.value !== state.cashChoice
        ? invalidate(state, { cashChoice: action.value, costTerms: "partial", numbers: { ...state.numbers, ...clearMoney } }) : state;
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
        ...(changedQuantity ? { costTerms: "partial" as const } : {}),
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
      return action.outcomeRevision === state.outcomeRevision &&
        (!state.firstCycle || action.estimateRevision === state.firstCycle.revision) && ["review", "practice", "receipt"].includes(state.stage)
        ? invalidate(state, { stage: "offer" }) : state;
    case "reduce": {
      const plan = reviewed(state);
      return !usesFirstCycle(state) && plan?.reducedQuantity && !resourceNeedsCheck(plan.resource)
        ? invalidate(state, { stage: "offer", costTerms: "partial",
        numbers: { ...state.numbers, quantity: { text: String(plan.reducedQuantity), locale: "en" } } }) : state;
    }
    case "switchToNoSpend":
      return !state.firstCycle || action.estimateRevision === state.firstCycle.revision ? switchToNoSpend(state) : state;
    case "declineReview": {
      const plan = reviewed(state);
      if (!plan || usesFirstCycle(state) || !canDeclineReview(plan)) return state;
      const reason = plan.binding === "both" ? "bothLimited" : plan.binding === "time" ? "timeLimited" : "cashLimited";
      return { ...state, stage: "receipt", sellerCheck: closedSellerCheck(state), deliveryCheck: closedDeliveryCheck(state),
        receipt: { version: receiptVersion, caseRevision: state.revision,
        kind: "practiceOnly", outcomeRevision: state.outcomeRevision, mode: plan.packet.intent, planned: plan,
        handover: null, payment: null, reason,
        next: "smallerOrPause", suggested: "decline", chosen: "decline" } };
    }
    case "beginPractice": {
      return canBeginCurrentPractice(state) && (!state.firstCycle || action.estimateRevision === state.firstCycle.revision)
        ? { ...state, stage: "practice", issue: null, buyerCheck: null, sellerCheck: closedSellerCheck(state), deliveryCheck: closedDeliveryCheck(state) } : state;
    }
    case "pauseFirstCyclePaper":
      return state.stage === "practice" && firstCyclePaperOnly(state) && !state.firstCyclePaperPaused &&
        action.estimateRevision === state.firstCycle?.revision ? { ...state, firstCyclePaperPaused: true } : state;
    case "handover":
      return state.stage === "practice" && canContinueCurrentPractice(state) && action.outcomeRevision === state.outcomeRevision &&
        handoverOutcomes.includes(action.value) && (action.value !== "buyerCancelled" || state.mode === "operate")
        ? { ...state, handover: action.value, payment: null, issue: null,
        outcomeRevision: state.outcomeRevision + 1, receiptTiming: null } : state;
    case "payment":
      return state.stage === "practice" && canContinueCurrentPractice(state) && action.outcomeRevision === state.outcomeRevision && state.handover === "handedOver"
        ? { ...state, payment: action.value, issue: null, outcomeRevision: state.outcomeRevision + 1, receiptTiming: null } : state;
    case "reviewResult": {
      if (state.stage !== "practice" || action.outcomeRevision !== state.outcomeRevision || !canContinueCurrentPractice(state) ||
          state.firstCycle && action.estimateRevision !== state.firstCycle.revision) return state;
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
        (!usesFirstCycle(state) || action.value !== "try" && action.value !== "keepRunning" ||
          action.estimateRevision === state.firstCycle?.revision)
        ? { ...state, ...retireRecovery(state), receipt: { ...state.receipt, chosen: action.value } } : state;
    }
    default:
      return state;
  }
}
