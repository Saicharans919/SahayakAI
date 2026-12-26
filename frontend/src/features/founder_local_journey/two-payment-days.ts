import { exactNumber, numberLimits, type NumberDraft } from "../../i18n/localNumbers.ts";
import { checkCaseDay } from "./case-packet.ts";

export type FirstPayment = Readonly<{ day: string; paise: number }>;
export type TwoPaymentDaysDraft = Readonly<{
  opening: NumberDraft;
  later: NumberDraft;
  laterDay: string;
  confirmed: boolean;
}>;
export type TwoPaymentDaysCheck =
  | Readonly<{ state: "needsCheck"; next: "opening" | "later" | "laterDay" | "confirm" }>
  | Readonly<{ state: "invalid"; field: "first" | "opening" | "later" | "laterDay" | "order" }>
  | Readonly<{ state: "reviewed"; firstShortfall: Readonly<{ day: string; paise: number }> | null;
      peakShortfallPaise: number }>;

// The two fictional payments share one explicitly supplied starting cash pool.
// Any receipts (even if due in the horizon) are deliberately NOT a schedule input.
// This result is not a balance, estimate, ledger item or permission to spend.
export function reviewTwoPaymentDays(first: FirstPayment, draft: TwoPaymentDaysDraft): TwoPaymentDaysCheck {
  const firstDay = typeof first?.day === "string" && checkCaseDay(first.day);
  if (!firstDay || firstDay === "invalid" || firstDay.state !== "founderStated" ||
      !Number.isSafeInteger(first.paise) || first.paise <= 0 ||
      first.paise > (numberLimits.maxQuantity + 1) * numberLimits.maxPaise) {
    return { state: "invalid", field: "first" };
  }
  const opening = exactNumber(draft.opening, "rupees");
  const later = exactNumber(draft.later, "rupees");
  const laterDay = typeof draft.laterDay === "string" && checkCaseDay(draft.laterDay);
  if (opening.status === "invalid") return { state: "invalid", field: "opening" };
  if (later.status === "invalid" || later.value === 0) return { state: "invalid", field: "later" };
  if (!laterDay || laterDay === "invalid") return { state: "invalid", field: "laterDay" };
  if (laterDay.state === "founderStated" && laterDay.localDay <= firstDay.localDay)
    return { state: "invalid", field: "order" };
  if (opening.status === "missing") return { state: "needsCheck", next: "opening" };
  if (later.status === "missing") return { state: "needsCheck", next: "later" };
  if (laterDay.state !== "founderStated") return { state: "needsCheck", next: "laterDay" };
  if (draft.confirmed !== true) return { state: "needsCheck", next: "confirm" };

  const firstGap = Math.max(0, first.paise - opening.value);
  const peakShortfallPaise = Math.max(0, first.paise + later.value - opening.value);
  const firstShortfall = firstGap > 0 ? { day: firstDay.localDay, paise: firstGap }
    : peakShortfallPaise > 0 ? { day: laterDay.localDay, paise: peakShortfallPaise } : null;
  return { state: "reviewed", firstShortfall, peakShortfallPaise };
}
