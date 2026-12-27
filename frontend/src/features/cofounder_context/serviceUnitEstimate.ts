import { cashReviewDay } from "./cash-review-day.ts";
import { exactNumber } from "../../i18n/localNumbers.ts";
import { maxRehearsalMinutes } from "../fulfilment_readiness/model.ts";

export const serviceUnitCostKinds = ["materials", "transport", "fee", "other"] as const;
export type ServiceUnitCostKind = typeof serviceUnitCostKinds[number];
export type ServiceUnitTiming = "before_work" | "withheld" | "after_work" | "unknown";
export type ServiceUnitRoute = "deliver_task" | "guide_one_step";
export type ServiceUnitLanguage = "en" | "te" | "hi";
export type ServiceUnitEstimateDraft = Readonly<{
  route: ServiceUnitRoute;
  locale: ServiceUnitLanguage;
  gross: string;
  /** Four mutually exclusive costs for one unit. "fee" is the separately quoted fee. */
  costs: Readonly<Record<ServiceUnitCostKind, Readonly<{ amount: string; timing: ServiceUnitTiming }>>>;
  completeDistinctCosts: boolean;
  setupMinutes: string;
  unitMinutes: string;
  availableMinutes: string;
  needOn: string;
  cashOn: string;
  heldCash: string;
  confirmedHeld: boolean;
  /** App-clock India civil date when this exact cash attestation was made. */
  heldObservedOn?: string;
  /** Explicit source classification; existing same-day attestations already imply personally held. */
  cashKind?: "personally_held" | "expected_or_owed" | "unknown";
  /** A deliberate report about a past date, never a current held-cash grant. */
  historicalHeld?: boolean;
  /** Explicit plan to keep the personally held amount aside until the exact need date. */
  earmarkedForNeed?: boolean;
}>;
export type CashDateEvidence = Readonly<{
  basis: "held_on_need_day" | "future_earmark" | "historical" | "unknown";
  observedOn: string | null;
  needOn: string | null;
  assessedOn: string;
  conditionalGapPaise: number | null;
}>;
export type ServiceUnitEstimate = Readonly<{
  unit: "job" | "session";
  grossPaise: number | null;
  directCostPaise: number | null;
  marginPaise: number | null;
  /** Categorised before-work charges only. Not a cash clearance or recommendation. */
  beforeWorkSubtotalPaise: number | null;
  withholding: "none" | "fits_quote" | "needs_amount_or_quote" | "exceeds_quote";
  upfrontPaise: number | null;
  maxUnits: number | null;
  minutesForOne: number | null;
  cashGapPaise: number | null;
  cashEvidence: CashDateEvidence;
  invalidFields: readonly string[];
}>;

/** Dates are explicit plan dates (not timestamps). No assumed "today" or implied continued possession. */
export function calendarDay(value: string): boolean {
  if (typeof value !== "string" || value.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4)), month = Number(value.slice(5, 7)), day = Number(value.slice(8));
  if (year === 0 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

/** One hypothetical unit from a deliberately selected earning option. No profile, clock, IO, payment or ledger. */
export function projectServiceUnitEstimate(d: ServiceUnitEstimateDraft, asOfDay = cashReviewDay()): ServiceUnitEstimate {
  if (d.route !== "deliver_task" && d.route !== "guide_one_step") throw new RangeError("Select one supported earning option.");
  const locale = d.locale;
  if (locale !== "en" && locale !== "te" && locale !== "hi") throw new RangeError("Unsupported estimate language.");
  const invalidFields: string[] = [];
  function bad(field: string): null { invalidFields.push(field); return null; }
  function money(text: string, field: string): number | null {
    const parsed = exactNumber({ text, locale }, "rupees");
    return parsed.status === "ok" ? parsed.value : parsed.status === "invalid" ? bad(field) : null;
  }
  function minutes(text: string, field: string, minimum = 0): number | null {
    if (typeof text !== "string" || text.includes(".")) return bad(field);
    // Same grammar as INR to admit explicit zero in all three scripts, but integer minutes only.
    const scaled = money(text, field);
    if (scaled === null) return null;
    const whole = scaled / 100;
    return whole >= minimum && whole <= maxRehearsalMinutes ? whole : bad(field);
  }
  const grossPaise = money(d.gross, "gross"), heldCash = money(d.heldCash, "heldCash");
  const setup = minutes(d.setupMinutes, "setupMinutes");
  const perUnit = minutes(d.unitMinutes, "unitMinutes", 1);
  const available = minutes(d.availableMinutes, "availableMinutes");
  const minutesForOne = setup !== null && perUnit !== null ? setup + perUnit : null;
  const maxUnits = setup !== null && perUnit !== null && available !== null
    ? Math.max(0, Math.floor((available - setup) / perUnit)) : null;

  let direct = 0, upfront = 0, knownWithheld = 0;
  let unknownWithheld = false;
  let allAmounts = d.completeDistinctCosts === true;
  let allUpfront = allAmounts;
  for (const kind of serviceUnitCostKinds) {
    const row = d.costs?.[kind];
    const amount = row ? money(row.amount, kind + ".amount") : null;
    if (amount === null) allAmounts = false;
    else direct += amount;
    const timing = row?.timing;
    if (timing === "withheld") {
      if (amount === null) unknownWithheld = true;
      else knownWithheld += amount;
    }
    const isLater = timing === "after_work" || timing === "withheld";
    const validTiming = isLater || timing === "before_work" || timing === "unknown";
    if (row && !validTiming) { bad(kind + ".timing"); allUpfront = false; }
    if (isLater || amount === 0) continue; // Even an unstated non-upfront cost cannot consume cash before the work.
    if (timing !== "before_work" || amount === null) allUpfront = false;
    else upfront += amount;
  }
  const directCostPaise = allAmounts ? direct : null;
  const marginPaise = directCostPaise !== null && grossPaise !== null ? grossPaise - directCostPaise : null;
  // This quote cannot fund more than its full gross in deductions. Do not invent when/how the remainder is due.
  const beforeWorkSubtotalPaise = allUpfront ? upfront : null;
  const withholding = d.completeDistinctCosts !== true ? "needs_amount_or_quote"
    : grossPaise !== null && knownWithheld > grossPaise ? "exceeds_quote"
    : unknownWithheld || (knownWithheld > 0 && grossPaise === null) ? "needs_amount_or_quote"
    : knownWithheld > 0 ? "fits_quote" : "none";
  if (withholding === "exceeds_quote") bad("withheldExceedsGross");
  const upfrontPaise = withholding === "exceeds_quote" || withholding === "needs_amount_or_quote" ? null : beforeWorkSubtotalPaise;
  const needValid = calendarDay(d.needOn), cashValid = calendarDay(d.cashOn);
  if (d.needOn !== "" && !needValid) bad("needOn");
  if (d.cashOn !== "" && !cashValid) bad("cashOn");
  const currentAttestation = calendarDay(asOfDay) && d.heldObservedOn === asOfDay && d.confirmedHeld === true;
  const ownCash = d.cashKind === undefined || d.cashKind === "personally_held";
  const eligibleReport = currentAttestation && ownCash && needValid && cashValid && d.cashOn <= asOfDay &&
    upfrontPaise !== null && heldCash !== null;
  // Keep the active cash gate exactly same-day. Conditional comparison is never
  // available money, revenue, or the basis of a financing inquiry.
  const gap = eligibleReport ? Math.max(0, upfrontPaise! - heldCash!) : null;
  const basis: CashDateEvidence["basis"] = gap === null ? "unknown" :
    d.cashOn === asOfDay && d.needOn === asOfDay && d.historicalHeld !== true && d.earmarkedForNeed !== true ? "held_on_need_day" :
    d.cashOn === asOfDay && d.needOn > asOfDay && d.cashKind === "personally_held" && d.earmarkedForNeed === true && d.historicalHeld !== true ? "future_earmark" :
    d.cashOn < asOfDay && d.needOn === d.cashOn && d.cashKind === "personally_held" && d.historicalHeld === true && d.earmarkedForNeed !== true ? "historical" : "unknown";
  const cashGapPaise = basis === "held_on_need_day" ? gap : null;
  const cashEvidence: CashDateEvidence = Object.freeze({ basis, assessedOn: asOfDay,
    observedOn: basis === "unknown" ? null : d.cashOn, needOn: needValid ? d.needOn : null,
    conditionalGapPaise: basis === "future_earmark" || basis === "historical" ? gap : null });
  return Object.freeze({ unit: d.route === "deliver_task" ? "job" : "session", grossPaise, directCostPaise,
    marginPaise, beforeWorkSubtotalPaise, withholding, upfrontPaise, maxUnits, minutesForOne, cashGapPaise, cashEvidence, invalidFields: Object.freeze(invalidFields) });
}
