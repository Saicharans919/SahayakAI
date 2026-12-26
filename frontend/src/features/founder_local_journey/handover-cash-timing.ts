import { exactNumber, numberLimits, type NumberDraft } from "../../i18n/localNumbers.ts";
import { checkCaseDay } from "./case-packet.ts";
import type { FirstCycleScenarioCost } from "./first-cycle-estimate.ts";

export const handoverCashTimingVersion = "local-handover-cash-timing-v1" as const;

export type CashTimingRevision = Readonly<{ caseRevision: number; outcomeRevision: number; timingRevision: number }>;
export type CashTimingReceipt = Readonly<{
  kind: "practiceOnly";
  caseRevision: number;
  outcomeRevision: number;
  handover: "handedOver" | "notHandedOver" | "unknown" | null;
  payment: "cash" | "digital" | "partial" | "unpaid" | "unknown" | null;
  upfront: Readonly<{ state: "assumption"; paise: number; scopeRev: number }>
    | Readonly<{ state: "unknown" | "noSpend" }>;
}>;

type ForDay =
  | Readonly<{ state: "unknown" }>
  | Readonly<{ state: "availableByDay" | "unavailableByDay"; day: string }>;
export type PracticeCollection =
  | Readonly<{ state: "unknown" }>
  | Readonly<{ state: "explicitlyNone" }>
  | Readonly<{ state: "received"; amount: NumberDraft; availability: ForDay }>;
export type OtherSpendableFunds =
  | Readonly<{ state: "unknown" }>
  | Readonly<{ state: "confirmed"; amount: NumberDraft; day: string;
      basis: "excludesThisPaymentAndCommittedFunds" }>;

export type CashTimingDraft = Readonly<{
  review: CashTimingRevision;
  agreed: NumberDraft | null;
  collection: PracticeCollection;
  outstandingDueDay: string;
  nextSpendDay: string;
  otherFunds: OtherSpendableFunds;
  sameBatchUpfrontConfirmed: boolean;
}>;

type Settlement = Readonly<{
  agreedPaise: number; receivedPaise: number; outstandingPaise: number;
  outstandingDueDay: string | null;
}>;
type MissingCheck =
  | "checkPaymentStatus" | "enterAgreedAmount" | "enterReceivedAmount" | "confirmSameBatchUpfront"
  | "checkNextBatchCost" | "enterNextSpendDay" | "confirmOtherFundsForDay" | "confirmReceivedAvailabilityForDay";
type InvalidField = "agreed" | "collection" | "collectionMismatch" | "outstandingDueDay" | "nextSpendDay" | "upfrontBasis" | "otherFunds";
type ReviewMarker = Readonly<{ version: typeof handoverCashTimingVersion; review: CashTimingRevision; settlement: Settlement | null }>;

type DatedCycleCheck = "confirmSameCycle" | "chooseLaterDay" | "confirmSpendable" | "enterSpendable";
export type DatedCycleResult =
  | Readonly<{ state: "cycleNeedsCheck"; next: DatedCycleCheck }>
  | Readonly<{ state: "cycleReviewed"; review: CashTimingRevision; nextSpendDay: string;
      requiredPaise: number; confirmedSpendablePaise: number; shortfallPaise: number }>;
export type CashTimingResult =
  | Readonly<{ state: "stale" | "notEligible" }>
  | Readonly<{ state: "invalid"; field: InvalidField }>
  | (ReviewMarker & Readonly<{ state: "needsCheck"; next: MissingCheck }>)
  | (ReviewMarker & Readonly<{ state: "noUpfrontCost"; requiredPaise: 0 }>)
  | (ReviewMarker & Readonly<{ state: "reviewed"; settlement: Settlement; nextSpendDay: string;
       requiredPaise: number; otherSpendablePaise: number; countedReceivedPaise: number; confirmedSpendablePaise: number;
       shortfallPaise: number; advice: "waitOrReduceBeforeSpending" | "enoughForThisScenario" }>);

const maxScenarioPaise = (numberLimits.maxQuantity + 1) * numberLimits.maxPaise;
const validRev = (r: CashTimingRevision | null | undefined) => !!r && Number.isSafeInteger(r.caseRevision) && r.caseRevision > 0
  && Number.isSafeInteger(r.outcomeRevision) && r.outcomeRevision >= 0
  && Number.isSafeInteger(r.timingRevision) && r.timingRevision >= 0;

const invalid = (field: InvalidField) => ({ state: "invalid", field } as const);
const checkedDay = (day: string): string | null | "invalid" => {
  if (typeof day !== "string") return "invalid";
  const checked = checkCaseDay(day);
  return checked === "invalid" ? checked : checked.state === "founderStated" ? checked.localDay : null;
};

function typedPaise(draft: NumberDraft | null): number | null | "invalid" {
  if (draft === null) return null;
  const value = exactNumber(draft, "rupees");
  return value.status === "invalid" ? "invalid" : value.status === "missing" ? null : value.value;
}

type SettlementCheck = Readonly<{ status: "known"; settlement: Settlement }> |
  Readonly<{ status: "missing"; next: MissingCheck }> | Readonly<{ status: "invalid"; field: InvalidField }>;

// A new scenario, not settlement: no information from a practice receipt,
// expected sales, money owed, or the earlier cap/cash review enters this sum.
export function reviewDatedCycleCash(
  review: CashTimingRevision, cost: FirstCycleScenarioCost,
  draft: Pick<CashTimingDraft, "sameBatchUpfrontConfirmed" | "nextSpendDay" | "otherFunds">,
): DatedCycleResult | Extract<CashTimingResult, { state: "invalid" }> {
  if (!validRev(review) || !Number.isSafeInteger(cost.upfrontPaise) || cost.upfrontPaise < 0 ||
      (cost.asOf !== null && checkedDay(cost.asOf) !== cost.asOf))
    return invalid("upfrontBasis");
  if (draft.sameBatchUpfrontConfirmed !== true) return { state: "cycleNeedsCheck", next: "confirmSameCycle" };
  const day = checkedDay(draft.nextSpendDay);
  if (day === "invalid" || (day !== null && cost.asOf !== null && day <= cost.asOf))
    return invalid("nextSpendDay");
  if (day === null) return { state: "cycleNeedsCheck", next: "chooseLaterDay" };
  const funds = draft.otherFunds;
  if (funds.state !== "confirmed" || funds.basis !== "excludesThisPaymentAndCommittedFunds" || day !== funds.day)
    return { state: "cycleNeedsCheck", next: "confirmSpendable" };
  const paise = typedPaise(funds.amount);
  if (paise === "invalid") return invalid("otherFunds");
  if (paise === null) return { state: "cycleNeedsCheck", next: "enterSpendable" };
  return { state: "cycleReviewed", review, nextSpendDay: day, requiredPaise: cost.upfrontPaise,
    confirmedSpendablePaise: paise, shortfallPaise: Math.max(0, cost.upfrontPaise - paise) };
}

function reviewSettlement(receipt: CashTimingReceipt, draft: CashTimingDraft, dueDay: string | null): SettlementCheck {
  const agreed = typedPaise(draft.agreed);
  if (agreed === "invalid") return { status: "invalid", field: "agreed" };
  const choice = draft.collection;
  if (!choice || !["unknown", "explicitlyNone", "received"].includes(choice.state)) return { status: "invalid", field: "collection" };
  const received = choice.state === "explicitlyNone" ? 0 : choice.state === "received" ? typedPaise(choice.amount) : null;
  if (received === "invalid" || choice.state === "received" && received === 0) return { status: "invalid", field: "collection" };
  // A categorical payment answer is only a cross-check on separately reviewed
  // founder inputs. It can never supply a missing amount (including zero).
  if (receipt.payment === "unknown") return { status: "missing", next: "checkPaymentStatus" };
  if (agreed === null) return { status: "missing", next: "enterAgreedAmount" };
  if (received === null) return { status: "missing", next: "enterReceivedAmount" };
  if (agreed === 0 || received > agreed ||
      (receipt.payment === "unpaid" && choice.state !== "explicitlyNone") ||
      (receipt.payment === "partial" && !(received > 0 && received < agreed)) ||
      ((receipt.payment === "cash" || receipt.payment === "digital") && received !== agreed))
    return { status: "invalid", field: "collectionMismatch" };
  const outstanding = agreed - received;
  if (dueDay !== null && outstanding === 0) return { status: "invalid", field: "outstandingDueDay" };
  return { status: "known", settlement: { agreedPaise: agreed, receivedPaise: received, outstandingPaise: outstanding,
    outstandingDueDay: dueDay } };
}

// Called only for an explicit, current local review. No clock, finance
// account, payment ledger, pricing estimate, source lookup or future collection
// is consulted. A promised due day is relative context, never spendable cash.
export function reviewHandoverCashTiming(
  current: CashTimingRevision, receipt: CashTimingReceipt, draft: CashTimingDraft,
): CashTimingResult {
  if (!draft || !validRev(current) || !validRev(draft.review)
      || current.caseRevision !== draft.review.caseRevision || current.outcomeRevision !== draft.review.outcomeRevision
      || current.timingRevision !== draft.review.timingRevision || current.caseRevision !== receipt?.caseRevision
      || current.outcomeRevision !== receipt?.outcomeRevision) return { state: "stale" };
  if (receipt.kind !== "practiceOnly" || receipt.handover !== "handedOver" || receipt.payment === null ||
      !["cash","digital","partial","unpaid","unknown"].includes(receipt.payment)) return { state: "notEligible" };

  const upfront = receipt.upfront;
  if (!upfront || (upfront.state !== "assumption" && upfront.state !== "unknown" && upfront.state !== "noSpend")) return invalid("upfrontBasis");
  if (upfront.state === "assumption" && upfront.scopeRev !== current.caseRevision) return { state: "stale" };
  if (upfront.state === "assumption" &&
    (!Number.isSafeInteger(upfront.paise) || upfront.paise < 0 || upfront.paise > maxScenarioPaise)) return invalid("upfrontBasis");

  const dueDay = checkedDay(draft.outstandingDueDay);
  if (dueDay === "invalid") return invalid("outstandingDueDay");
  const nextSpendDay = checkedDay(draft.nextSpendDay);
  if (nextSpendDay === "invalid") return invalid("nextSpendDay");
  const settlementCheck = reviewSettlement(receipt, draft, dueDay);
  if (settlementCheck.status === "invalid") return invalid(settlementCheck.field);
  const metadata = { version: handoverCashTimingVersion, review: { caseRevision: current.caseRevision,
    outcomeRevision: current.outcomeRevision, timingRevision: current.timingRevision } };
  const settlement = settlementCheck.status === "known" ? settlementCheck.settlement : null;
  const needsCheck = (next: MissingCheck): CashTimingResult => ({ ...metadata, state: "needsCheck", next, settlement });

  if (upfront.state !== "assumption") return needsCheck(settlementCheck.status === "missing" ? settlementCheck.next : "checkNextBatchCost");
  if (draft.sameBatchUpfrontConfirmed !== true)
    return needsCheck(settlementCheck.status === "missing" ? settlementCheck.next : "confirmSameBatchUpfront");
  if (upfront.paise === 0) return { ...metadata, state: "noUpfrontCost", requiredPaise: 0, settlement };
  if (settlementCheck.status !== "known") return needsCheck(settlementCheck.next);
  if (nextSpendDay === null) return needsCheck("enterNextSpendDay");

  const other = draft.otherFunds;
  if (!other || other.state !== "confirmed" || other.basis !== "excludesThisPaymentAndCommittedFunds" ||
      other.day !== nextSpendDay) return needsCheck("confirmOtherFundsForDay");
  const otherSpendablePaise = typedPaise(other.amount);
  if (otherSpendablePaise === "invalid") return invalid("otherFunds");
  if (otherSpendablePaise === null) return needsCheck("confirmOtherFundsForDay");

  const choice = draft.collection;
  let countedReceivedPaise: number;
  if (choice.state === "explicitlyNone") countedReceivedPaise = 0;
  else if (choice.state === "received" && choice.availability
      && (choice.availability.state === "availableByDay" || choice.availability.state === "unavailableByDay")
      && choice.availability.day === nextSpendDay) {
    countedReceivedPaise = choice.availability.state === "availableByDay" ? settlementCheck.settlement.receivedPaise : 0;
  } else return needsCheck("confirmReceivedAvailabilityForDay");

  const confirmedSpendablePaise = otherSpendablePaise + countedReceivedPaise;
  const shortfallPaise = Math.max(0, upfront.paise - confirmedSpendablePaise);
  return { ...metadata, state: "reviewed", settlement: settlementCheck.settlement, nextSpendDay, requiredPaise: upfront.paise,
    otherSpendablePaise, countedReceivedPaise, confirmedSpendablePaise, shortfallPaise,
    advice: shortfallPaise > 0 ? "waitOrReduceBeforeSpending" : "enoughForThisScenario" };
}
