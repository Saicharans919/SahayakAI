import type { components } from "./schema";
import { recordedSchedule } from "../features/f04_operate/recorded-operation-date";

type Summary = components["schemas"]["UdhaarSummaryResponse"];
type Row = components["schemas"]["UdhaarEntryItem"];
const fail = (): never => { throw new Error("The original credit entries need checking"); };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
const maxStored = 999999999999n; // Numeric(12,2), in paise.
const own = (value: unknown, fields: readonly string[]): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));

function paise(value: unknown): bigint | null {
  // JSON Decimal values are strings. Aggregate totals can exceed one transaction's
  // bound, so use BigInt throughout and bound each entry separately.
  if (typeof value !== "string" || !/^(?:0|[1-9]\d{0,29})(?:\.\d{1,2})?$/u.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

// Admit just this versioned owner read, not an old body-only API response or a cached summary.
// Current DTO has two additional required fields compared with the historical A28 wire shape.
export function checkedCreditSummary(raw: unknown, headers: Headers): Summary {
  const cache = (headers.get("cache-control") ?? "").toLowerCase().split(",").map(value => value.trim());
  if (headers.get("x-sahayak-credit-basis") !== "owner-linked-reversals-v1" ||
      !cache.includes("no-store") || !cache.includes("private") || cache.includes("public") ||
      !/^application\/json(?:\s*;|$)/i.test(headers.get("content-type") ?? "")) return fail();
  return checkedCreditPayload(raw);
}

// Value-only validation for the explicitly synthetic in-memory demo too.
// It grants no owner provenance: live reads must enter checkedCreditSummary
// above, which still enforces the exact private/no-store provenance headers.
export function checkedCreditPayload(raw: unknown): Summary {
  if (!own(raw, ["entries", "total_owed_to_me_inr", "open_accounts_count"]) ||
      !Array.isArray(raw.entries) || typeof raw.total_owed_to_me_inr !== "string" ||
      typeof raw.open_accounts_count !== "number" || !Number.isSafeInteger(raw.open_accounts_count) ||
      raw.open_accounts_count < 0) return fail();

  const entries: Row[] = [], ids = new Set<string>();
  let openCount = 0, total = 0n;
  for (const value of raw.entries as unknown[]) {
    if (!own(value, ["txn_id", "customer_label", "original_amount_inr", "settled_amount_inr", "outstanding_inr",
      "created_at", "whatsapp_reminder_text", "needs_review", "over_settled_discrepancy_inr"])) return fail();
    if (typeof value.txn_id !== "string" || !uuid.test(value.txn_id) || ids.has(value.txn_id.toLowerCase()) ||
        typeof value.customer_label !== "string" || !value.customer_label.trim() || value.customer_label.length > 160 ||
        /[\p{Cc}\p{Cf}\p{Cs}]/u.test(value.customer_label) || typeof value.created_at !== "string" ||
        !recordedSchedule(value.created_at) || !/T.*(?:Z|[+-]\d{2}:\d{2})$/u.test(value.created_at) ||
        typeof value.whatsapp_reminder_text !== "string" || value.needs_review !== false ||
        paise(value.over_settled_discrepancy_inr) !== 0n) return fail();
    const original = paise(value.original_amount_inr), settled = paise(value.settled_amount_inr), due = paise(value.outstanding_inr);
    if (original === null || settled === null || due === null || original <= 0n ||
        original > maxStored || original - settled !== due) return fail();
    ids.add(value.txn_id.toLowerCase());
    if (due > 0n) openCount++;
    total += due;
    entries.push(Object.freeze({
      txn_id: value.txn_id, customer_label: value.customer_label,
      original_amount_inr: value.original_amount_inr as string,
      settled_amount_inr: value.settled_amount_inr as string,
      outstanding_inr: value.outstanding_inr as string,
      created_at: value.created_at,
      // Never render/copy a historic server reminder as a collection instruction.
      whatsapp_reminder_text: "", needs_review: false,
      over_settled_discrepancy_inr: value.over_settled_discrepancy_inr as string,
    }));
  }
  if (paise(raw.total_owed_to_me_inr) !== total || raw.open_accounts_count !== openCount) return fail();
  Object.freeze(entries);
  return Object.freeze({ entries, total_owed_to_me_inr: raw.total_owed_to_me_inr, open_accounts_count: openCount });
}
