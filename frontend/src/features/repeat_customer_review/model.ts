import { exactNumber, numberLimits } from "../../i18n/localNumbers.ts";

export const repeatLocales = ["en", "te", "hi"] as const;
export type RepeatLocale = (typeof repeatLocales)[number];
export const repeatFields = ["month", "days", "firstBuyers", "repeatBuyers", "complete"] as const;
export type RepeatField = (typeof repeatFields)[number];
export type RepeatDraft = Readonly<{
  locale: RepeatLocale;
  month: string;
  days: string;
  firstBuyers: string;
  repeatBuyers: string;
  complete: boolean;
}>;
type Issue = Readonly<{ status: "missing" | "invalid" | "tooManyRepeats" | "unconfirmed" | "noEligible"; field: RepeatField }>;
export type RepeatReview =
  | Issue
  | Readonly<{ status: "reviewed"; month: string; days: number; firstBuyers: number; repeatBuyers: number }>;

const nativeZero = { en: "0", te: "౦", hi: "०" };
const own = (value: object, key: keyof RepeatDraft) => Object.getOwnPropertyDescriptor(value, key)?.value;
const issue = (status: Issue["status"], field: RepeatField): Issue => ({ status, field });

export function acceptsRepeatMonthDraft(text: string): boolean {
  return !/[^0-9-]/u.test(text) && /^[0-9]{0,4}(?:-[0-9]{0,2})?$/u.test(text);
}
export function acceptsRepeatNumberDraft(text: string): boolean {
  return !/[^\p{Decimal_Number}]/u.test(text) && text.length <= 3;
}

function parse(value: unknown, locale: RepeatLocale, field: "days" | "firstBuyers" | "repeatBuyers"): number | Issue {
  if (value === undefined || value === "") return issue("missing", field);
  if (typeof value !== "string" || !acceptsRepeatNumberDraft(value)) return issue("invalid", field);
  if (field !== "days" && (value === "0" || value === nativeZero[locale])) return 0;
  const known = exactNumber({ text: value, locale }, "quantity");
  if (known.status !== "ok") return issue("invalid", field);
  if (field === "days" && known.value > 90) return issue("invalid", field);
  return known.value;
}

// The period is defined by an authored Gregorian starting month and an equal
// number of follow-up days for each unique buyer after their own first completed
// order. Counts and completeness are founder assertions, not derived history.
export function reviewRepeatCustomers(draft: RepeatDraft): RepeatReview {
  if (typeof draft !== "object" || draft === null || Array.isArray(draft)) return issue("invalid", "month");
  const month = own(draft, "month");
  if (month === undefined || month === "") return issue("missing", "month");
  if (typeof month !== "string" || month.length !== 7 ||
      !/^(?!0000)[0-9]{4}-(?:0[1-9]|1[012])$/u.test(month)) return issue("invalid", "month");
  const locale = own(draft, "locale") as RepeatLocale;
  if (!repeatLocales.includes(locale)) return issue("invalid", "days");
  const days = parse(own(draft, "days"), locale, "days");
  if (typeof days !== "number") return days;
  const first = parse(own(draft, "firstBuyers"), locale, "firstBuyers");
  if (typeof first !== "number") return first;
  const repeat = parse(own(draft, "repeatBuyers"), locale, "repeatBuyers");
  if (typeof repeat !== "number") return repeat;
  if (repeat > first) return issue("tooManyRepeats", "repeatBuyers");
  if (own(draft, "complete") !== true) return issue("unconfirmed", "complete");
  if (first === 0) return issue("noEligible", "firstBuyers");
  return { status: "reviewed", month, days, firstBuyers: first, repeatBuyers: repeat };
}

export const repeatBuyerLimit = numberLimits.maxQuantity;
