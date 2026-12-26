import { exactNumber, isNumberLocale, type NumberDraft } from "../../i18n/localNumbers.ts";

export const cashCloseFields = Object.freeze(["opening", "received", "paid", "counted"] as const);
export type CashCloseField = (typeof cashCloseFields)[number];
export type CashCloseInput = Readonly<Partial<Record<CashCloseField, NumberDraft>>>;

type NoComparison = { expectedPaise: null; differencePaise: null };
type Comparison = { field: null; expectedPaise: number; differencePaise: number };
export type CashCloseResult = Readonly<
  | (NoComparison & { status: "missing"; field: CashCloseField; nextCheck: "enter_amount" })
  | (NoComparison & { status: "invalid"; field: CashCloseField; nextCheck: "check_amount" })
  | (NoComparison & { status: "inconsistent"; field: "paid"; nextCheck: "check_cash_paid" })
  | (Comparison & { status: "short" | "excess"; nextCheck: "recount_cash" })
  | (Comparison & { status: "exact"; nextCheck: "check_cash_only" })
>;

const noComparison = { expectedPaise: null, differencePaise: null } as const;

function ownNumberDraft(value: unknown): NumberDraft | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  // Read only own data properties, not inherited values or accessor functions.
  const text = Object.getOwnPropertyDescriptor(value, "text")?.value;
  const locale = Object.getOwnPropertyDescriptor(value, "locale")?.value;
  return typeof text === "string" && isNumberLocale(locale) ? { text, locale } : null;
}

/**
 * A physical-cash comparison using only the four amounts supplied for this check.
 * Digital or credit buckets, dates, and ledger records are not read or inferred.
 * The caller's numbers may be incomplete; this does not reconcile or write anything.
 */
export function checkCashClose(input: CashCloseInput): CashCloseResult {
  const values: number[] = [];
  for (const field of cashCloseFields) {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      return { ...noComparison, status: "invalid", field, nextCheck: "check_amount" };
    }
    const slot = Object.getOwnPropertyDescriptor(input, field);
    if (!slot || ("value" in slot && slot.value === undefined)) {
      return { ...noComparison, status: "missing", field, nextCheck: "enter_amount" };
    }
    const draft = ownNumberDraft(slot.value);
    if (!draft) return { ...noComparison, status: "invalid", field, nextCheck: "check_amount" };
    const amount = exactNumber(draft, "rupees");
    if (amount.status === "missing") return { ...noComparison, status: "missing", field, nextCheck: "enter_amount" };
    if (amount.status === "invalid") return { ...noComparison, status: "invalid", field, nextCheck: "check_amount" };
    values.push(amount.value);
  }

  // Every field passed the shared paise cap; all sums and differences are exact safe integers.
  const [opening, received, paid, counted] = values;
  const expectedPaise = opening + received - paid;
  if (expectedPaise < 0) {
    return { ...noComparison, status: "inconsistent", field: "paid", nextCheck: "check_cash_paid" };
  }
  const differencePaise = counted - expectedPaise;
  const comparison = { field: null, expectedPaise, differencePaise } as const;
  if (differencePaise === 0) return { ...comparison, status: "exact", nextCheck: "check_cash_only" };
  return { ...comparison, status: differencePaise < 0 ? "short" : "excess", nextCheck: "recount_cash" };
}
