import { exactNumber, numberLimits, type NumberDraft } from "../../i18n/localNumbers.ts";
import { checkCaseDay } from "./case-packet.ts";
import type { CashTimingResult, CashTimingRevision } from "./handover-cash-timing.ts";

export type AlternativeStamp = CashTimingRevision & Readonly<{ alternativeRevision: number }>;
export type AlternativeDraft = Readonly<{
  quantity: NumberDraft | null;
  availableMinutes: NumberDraft | null;
  minutesPerUnit: NumberDraft | null;
  lotUpfront: NumberDraft | null;
  confirmLotUpfront: boolean;
  confirmSameDaySpendable: boolean;
}>;
export type AlternativeNumberField = "quantity" | "availableMinutes" | "minutesPerUnit" | "lotUpfront";
type AlternativeMissing = AlternativeNumberField | "confirmLotUpfront" | "confirmSameDaySpendable";
type AlternativeBasis = Readonly<{
  current: AlternativeStamp;
  originalQuantity: number;
  timing: CashTimingResult | null;
}>;
export type AlternativeResult =
  | Readonly<{ state: "stale" | "notEligible" }>
  | Readonly<{ state: "invalid"; field: AlternativeNumberField }>
  | Readonly<{ state: "needsCheck"; field: AlternativeMissing }>
  | Readonly<{ state: "reviewed"; stamp: AlternativeStamp; quantity: number; capacity: number;
      lotUpfrontPaise: number; confirmedSpendablePaise: number | null; shortfallPaise: number | null;
      spendingDay: string; binding: "time" | "cash" | "both" | "neither" }>;

const fields = ["quantity", "availableMinutes", "minutesPerUnit", "lotUpfront"] as const;
const stampKeys = ["caseRevision", "outcomeRevision", "timingRevision", "alternativeRevision"] as const;
const whole = /^[0-9\u0966-\u096f\u0c66-\u0c6f]+$/u;

export function sameAlternativeRevision(left: AlternativeStamp | null | undefined, right: AlternativeStamp) {
  return !!left && stampKeys.every(key => Number.isSafeInteger(left[key]) && left[key] >= 0 && left[key] === right[key]);
}

function exactField(field: AlternativeNumberField, draft: NumberDraft | null): number | null | "invalid" {
  if (draft === null) return null;
  // Same whole-minute domain as the original practice (zero availability is
  // meaningful; a duration per unit cannot be zero).
  const minute = field === "availableMinutes" || field === "minutesPerUnit";
  if (minute && draft.text !== "" && !whole.test(draft.text)) return "invalid";
  const parsed = exactNumber(draft, field === "quantity" ? "quantity" : "rupees");
  if (parsed.status !== "ok") return parsed.status === "invalid" ? "invalid" : null;
  const value = minute ? parsed.value / 100 : parsed.value;
  if (minute && (!Number.isSafeInteger(value) || value > 10_080 || field === "minutesPerUnit" && value === 0)) return "invalid";
  return value;
}

// Reuses one already reviewed confirmed-spendable amount on its exact spending
// date, only if the founder confirms it is still available. Not the agreed,
// collected or outstanding fields: owed money never enters this function.
export function reviewSmallerAlternative(basis: AlternativeBasis, stamp: AlternativeStamp, draft: AlternativeDraft): AlternativeResult {
  if (!sameAlternativeRevision(stamp, basis.current)) return { state: "stale" };
  const prior = basis.timing;
  if (!prior || prior.state !== "reviewed") return { state: "notEligible" };
  if (prior.review.caseRevision !== stamp.caseRevision || prior.review.outcomeRevision !== stamp.outcomeRevision ||
      prior.review.timingRevision !== stamp.timingRevision) return { state: "stale" };
  if (!Number.isSafeInteger(basis.originalQuantity) || basis.originalQuantity < 2 || basis.originalQuantity > numberLimits.maxQuantity ||
      !Number.isSafeInteger(prior.confirmedSpendablePaise) || prior.confirmedSpendablePaise < 0 ||
      prior.confirmedSpendablePaise > 2 * numberLimits.maxPaise ||
      !Number.isSafeInteger(prior.requiredPaise) || prior.requiredPaise < 1 ||
      prior.requiredPaise > (numberLimits.maxQuantity + 1) * numberLimits.maxPaise ||
      !Number.isSafeInteger(prior.shortfallPaise) || prior.shortfallPaise <= 0 ||
      prior.requiredPaise - prior.confirmedSpendablePaise !== prior.shortfallPaise ||
      !prior.nextSpendDay || checkCaseDay(prior.nextSpendDay) === "invalid")
    return { state: "notEligible" };

  const values: Partial<Record<AlternativeNumberField, number | null>> = {};
  for (const field of fields) {
    const value = exactField(field, draft[field]);
    if (value === "invalid") return { state: "invalid", field };
    values[field] = value;
  }
  const { quantity, availableMinutes, minutesPerUnit, lotUpfront } = values;
  if (quantity == null) return { state: "needsCheck", field: "quantity" };
  if (quantity >= basis.originalQuantity) return { state: "invalid", field: "quantity" };
  if (availableMinutes == null) return { state: "needsCheck", field: "availableMinutes" };
  if (minutesPerUnit == null) return { state: "needsCheck", field: "minutesPerUnit" };
  if (lotUpfront == null) return { state: "needsCheck", field: "lotUpfront" };
  if (draft.confirmLotUpfront !== true) return { state: "needsCheck", field: "confirmLotUpfront" };
  if (lotUpfront > 0 && draft.confirmSameDaySpendable !== true) return { state: "needsCheck", field: "confirmSameDaySpendable" };
  const confirmedSpendablePaise = draft.confirmSameDaySpendable === true ? prior.confirmedSpendablePaise : null;
  const shortfallPaise = confirmedSpendablePaise === null ? null : Math.max(0, lotUpfront - confirmedSpendablePaise);
  const capacity = Math.floor(availableMinutes / minutesPerUnit);
  const shortTime = quantity > capacity;
  const shortMoney = shortfallPaise !== null && shortfallPaise > 0;
  return { state: "reviewed", stamp: { ...stamp }, quantity, capacity, lotUpfrontPaise: lotUpfront, confirmedSpendablePaise,
    shortfallPaise, spendingDay: prior.nextSpendDay,
    binding: shortTime && shortMoney ? "both" : shortTime ? "time" : shortMoney ? "cash" : "neither" };
}
