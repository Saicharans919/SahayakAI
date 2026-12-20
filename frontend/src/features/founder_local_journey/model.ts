import { authoredText } from "../founder_canvas/model.ts";
import { exactNumber, type NumberDraft } from "../../i18n/localNumbers.ts";

export const receiptVersion = "local-founder-receipt-v2" as const;
export const textLimits = { skill: 110, offer: 160, work: 75, sell: 75, unit: 28 } as const;
export const numberFields = ["quantity", "availableMinutes", "minutesPerUnit", "unitCost", "fixedCost", "businessCash"] as const;
export type TextField = keyof typeof textLimits;
export type NumericField = typeof numberFields[number];
export type Mode = "critique" | "discover" | "operate";
export type CashChoice = "estimate" | "unknown" | "noSpend";
export type CostTerms = "partial" | "complete" | "noOther";
export type Binding = "time" | "cash" | "both" | "neither" | "unknown";
export type Handover = "unknown" | "handedOver" | "notHandedOver";
export type Payment = "unknown" | "cash" | "digital" | "partial" | "unpaid";
export type Choice = "try" | "revise" | "decline" | "notYet" | "pause" | "keepRunning";
export type Hypothesis = "smallTask" | "showMethod" | "showResult";
export type Issue = "wording" | "offer" | "amount" | "count" | "minutes" | "chooseHandover" | "choosePayment";
export type Stage = "adult" | "mode" | "offer" | "review" | "practice" | "receipt";

type CashReason = "notGiven" | "scopeNotKnown" | "incompleteTerms";
type ScenarioCash =
  | Readonly<{ state: "unknown"; reason: CashReason }>
  | Readonly<{ state: "noSpend"; reason: "explicitNoSpendTest" }>
  | Readonly<{ state: "assumption"; paise: number; scopeRev: number; businessCash: number | null; shortfall: number | null;
      reason: "upfrontBeforeAnyPayment" }>;
type Plan = Readonly<{
  revision: number; mode: Mode; offer: string; work: string; sell: string; unit: string;
  quantity: number | null;
  capacity: number | null;
  cash: ScenarioCash;
  binding: Binding;
  reducedQuantity: number | null;
}>;
export type Receipt = Readonly<{
  version: typeof receiptVersion; caseRevision: number; kind: "practiceOnly"; mode: Mode; planned: Plan;
  handover: Handover | null; payment: Payment | null;
  reason: "timeLimited" | "cashLimited" | "bothLimited" | "factsUnknown" | "handoverUnknown" | "handoverMissed"
    | "collectionOpen" | "cashUnknown" | "noSpendOnly" | "paidOnlyInPractice";
  next: "smallerOrPause" | "capacityCheck" | "checkHandover" | "confirmTender" | "oneCostOrNoSpend" | "repeatWithoutPromising";
  suggested: Choice; chosen: Choice | null;
}>;

type Numbers = Readonly<Record<NumericField, NumberDraft | null>>;
type State = Readonly<{
  audience: "unconfirmed" | "adultPractice" | "offlineOnly"; stage: Stage; revision: number; mode: Mode | null;
  fields: Readonly<Record<TextField, string>>;
  numbers: Numbers; cashChoice: CashChoice; costTerms: CostTerms;
  chosenHypothesis: Hypothesis | "none" | null; issue: Issue | null; issueField: NumericField | null;
  plan: Plan | null; handover: Handover | null; payment: Payment | null; receipt: Receipt | null;
}>;
export type JourneyState = State;
export type Action =
  | { type: "clear" | "adult" | "notAdult" | "checkOffer" | "beginPractice" | "reviewResult" | "editOffer"
      | "reduce" | "declineReview" | "switchToNoSpend" }
  | { type: "mode"; mode: Mode }
  | { type: "text"; field: TextField; value: string }
  | { type: "cash"; value: CashChoice }
  | { type: "terms"; value: CostTerms }
  | { type: "number"; field: NumericField; value: NumberDraft }
  | { type: "hypothesis"; value: Hypothesis | "none" }
  | { type: "handover"; value: Handover }
  | { type: "payment"; value: Payment }
  | { type: "choice"; value: Choice };

const blankNumbers: Numbers = Object.freeze({
  quantity: null, availableMinutes: null, minutesPerUnit: null, unitCost: null, fixedCost: null, businessCash: null,
});
const clearMoney = { unitCost: null, fixedCost: null, businessCash: null } as const;
export function emptyJourney(revision = 0): State {
  return { audience: "unconfirmed", stage: "adult", revision, mode: null,
    fields: { skill: "", offer: "", work: "", sell: "", unit: "" }, numbers: blankNumbers,
    cashChoice: "unknown", costTerms: "partial", chosenHypothesis: null, issue: null, issueField: null,
    plan: null, handover: null, payment: null, receipt: null };
}

const privateOrLink = /(?:^|[\n;|,]\s*)(?:customer(?: name)?|address|phone|pan|aadhaar|otp|id|email|पता|ग्राहक का नाम|फ़ोन|కస్టమర్ పేరు|చిరునామా|ఫోన్)\s*[:=]|https?:\/\/|www\./iu;
export function practiceText(field: TextField, raw: string) {
  if (typeof raw !== "string" || privateOrLink.test(raw.normalize("NFKC"))) return { ok: false } as const;
  const check = authoredText(raw, textLimits[field], false, field === "skill" || field === "offer");
  return check.ok ? check : { ok: false } as const;
}

function invalidate(state: State, change: Partial<State>): State {
  return { ...state, ...change, revision: state.revision + 1, issue: null, issueField: null,
    plan: null, receipt: null, handover: null, payment: null };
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
  const { work, sell, offer, unit } = state.fields;
  const quantity = unit ? values.quantity ?? null : null;
  const capacity = unit && values.availableMinutes != null && values.minutesPerUnit != null
    ? Math.floor(values.availableMinutes / values.minutesPerUnit) : null;
  let cash: ScenarioCash = { state: "unknown", reason: "notGiven" };
  let cashLimit: number | null = null;
  if (state.cashChoice === "noSpend") cash = { state: "noSpend", reason: "explicitNoSpendTest" };
  else if (state.cashChoice === "estimate") {
    const fixedCost = state.costTerms === "noOther" ? 0 : values.fixedCost;
    const unitCost = values.unitCost;
    const businessCash = values.businessCash ?? null;
    if (!work || !sell) cash = { state: "unknown", reason: "scopeNotKnown" };
    else if (state.costTerms === "partial") cash = { state: "unknown", reason: "incompleteTerms" };
    else if (quantity !== null && unitCost != null && fixedCost != null) {
      // Bounds: 500 * 99,999,999 paise + 99,999,999. All values stay exact,
      // well below Number.MAX_SAFE_INTEGER. No revenue, debt or credit offset.
      const paise = quantity * unitCost + fixedCost;
      const shortfall = businessCash === null ? null : Math.max(0, paise - businessCash);
      if (businessCash !== null) {
        cashLimit = businessCash < fixedCost ? 0
          : unitCost === 0 ? quantity : Math.floor((businessCash - fixedCost) / unitCost);
      }
      cash = { state: "assumption", paise, scopeRev: state.revision, businessCash, shortfall,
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
  return { ok: true, plan: { revision: state.revision, mode: state.mode, offer, work, sell, unit, quantity,
    capacity, cash, binding, reducedQuantity } };
}

export function blocksCurrentBatch(binding: Binding) {
  return binding === "time" || binding === "cash" || binding === "both";
}
export function canPractise(plan: Plan) {
  return plan.cash.state === "noSpend" && !blocksCurrentBatch(plan.binding) || plan.binding === "neither";
}

function buildReceipt(state: State): Receipt | Issue {
  const { plan, handover, payment, revision } = state;
  if (!plan || plan.revision !== revision || !handover) return "chooseHandover";
  if (handover === "handedOver" && !payment) return "choosePayment";
  const base = { version: receiptVersion, caseRevision: revision, kind: "practiceOnly" as const,
    mode: plan.mode, planned: plan, handover, payment: handover === "handedOver" ? payment : null, chosen: null };
  if (handover === "unknown") return { ...base, reason: "handoverUnknown", next: "checkHandover", suggested: "notYet" };
  if (handover === "notHandedOver") return { ...base, reason: "handoverMissed", next: "checkHandover", suggested: "revise" };
  if (payment === "unpaid" || payment === "partial" || payment === "unknown") return { ...base, reason: "collectionOpen", next: "confirmTender", suggested: "notYet" };
  if (plan.binding === "unknown") return { ...base, reason: "factsUnknown", next: "capacityCheck", suggested: "notYet" };
  if (plan.cash.state === "noSpend") return { ...base, reason: "noSpendOnly", next: "repeatWithoutPromising", suggested: "try" };
  return { ...base, reason: "paidOnlyInPractice", next: "repeatWithoutPromising", suggested: plan.mode === "operate" ? "keepRunning" : "try" };
}

function reviewed(state: State): Plan | null {
  return state.stage === "review" && state.plan?.revision === state.revision ? state.plan : null;
}

export function advanceJourney(state: State, action: Action): State {
  if (action.type === "clear") return emptyJourney(state.revision + 1);
  if (action.type === "adult" && state.stage === "adult") return { ...state, audience: "adultPractice", stage: "mode" };
  if (action.type === "notAdult" && state.stage === "adult") return { ...emptyJourney(state.revision + 1), audience: "offlineOnly" };
  if (state.audience !== "adultPractice") return state;

  switch (action.type) {
    case "mode":
      return state.stage === "mode" ? { ...state, mode: action.mode, stage: "offer" } : state;
    case "text": {
      if (state.stage !== "offer" || action.field === "skill" && state.mode !== "discover") return state;
      const check = practiceText(action.field, action.value);
      const changingScope = action.field !== "skill";
      const changesOffer = action.field === "offer";
      const changesUnitBasis = changesOffer || action.field === "unit";
      const next = invalidate(state, {
        fields: { ...state.fields, ...(changesOffer ? { unit: "" } : {}), [action.field]: check.ok ? check.value : "" },
        ...(changingScope ? { numbers: { ...state.numbers, ...clearMoney,
          ...(changesUnitBasis ? { quantity: null, minutesPerUnit: null } : {}) },
          cashChoice: "unknown" as const, costTerms: "partial" as const } : { chosenHypothesis: null }),
      });
      return { ...next, issue: check.ok ? null : "wording" };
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
    case "hypothesis":
      return state.stage === "offer" && state.mode === "discover" &&
        (action.value === "none" || hypotheses(state).includes(action.value))
        ? invalidate(state, { chosenHypothesis: action.value }) : state;
    case "checkOffer": {
      if (state.stage !== "offer" || state.issue === "wording" || state.issueField !== null && state.numbers[state.issueField] === null) return state;
      const review = buildPlan(state);
      return review.ok ? { ...state, stage: "review", plan: review.plan, issue: null, issueField: null }
        : { ...state, issue: review.issue, issueField: review.field ?? null };
    }
    case "editOffer":
      return ["review", "practice", "receipt"].includes(state.stage) ? invalidate(state, { stage: "offer" }) : state;
    case "reduce": {
      const plan = reviewed(state);
      return plan?.reducedQuantity ? invalidate(state, { stage: "offer", costTerms: "partial",
        numbers: { ...state.numbers, quantity: { text: String(plan.reducedQuantity), locale: "en" } } }) : state;
    }
    case "switchToNoSpend": {
      const plan = reviewed(state);
      return plan && plan.binding === "unknown" && plan.cash.state !== "noSpend"
        ? invalidate(state, { stage: "offer", cashChoice: "noSpend", costTerms: "partial", numbers: { ...state.numbers, ...clearMoney } }) : state;
    }
    case "declineReview": {
      const plan = reviewed(state);
      if (!plan || !blocksCurrentBatch(plan.binding)) return state;
      const reason = plan.binding === "both" ? "bothLimited" : plan.binding === "time" ? "timeLimited" : "cashLimited";
      return { ...state, stage: "receipt", receipt: { version: receiptVersion, caseRevision: state.revision,
        kind: "practiceOnly", mode: plan.mode, planned: plan, handover: null, payment: null, reason,
        next: "smallerOrPause", suggested: "decline", chosen: "decline" } };
    }
    case "beginPractice": {
      const plan = reviewed(state);
      return plan && canPractise(plan) ? { ...state, stage: "practice", issue: null } : state;
    }
    case "handover":
      return state.stage === "practice" ? { ...state, handover: action.value, payment: null, issue: null } : state;
    case "payment":
      return state.stage === "practice" && state.handover === "handedOver"
        ? { ...state, payment: action.value, issue: null } : state;
    case "reviewResult": {
      if (state.stage !== "practice") return state;
      const receipt = buildReceipt(state);
      return typeof receipt === "string" ? { ...state, issue: receipt } : { ...state, stage: "receipt", receipt, issue: null };
    }
    case "choice":
      return state.stage === "receipt" && state.receipt?.caseRevision === state.revision &&
        (!blocksCurrentBatch(state.receipt.planned.binding) || action.value === "decline" || action.value === "revise" || action.value === "pause")
        ? { ...state, receipt: { ...state.receipt, chosen: action.value } } : state;
    default:
      return state;
  }
}
