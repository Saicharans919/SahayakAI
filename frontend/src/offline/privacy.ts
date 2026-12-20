/** Private cache boundary: never admit transcripts, attachments or authentication material. */

const PRIVATE_TEXT = /(?<![A-Z0-9])[A-Z](?:[\s-]*[A-Z]){4}(?:[\s-]*\p{Nd}){4}[\s-]*[A-Z](?![A-Z0-9])|(?<!\p{Nd})\p{Nd}(?:[\s-]*\p{Nd}){8,17}(?!\p{Nd})/iu;
const RECEIPT_OR_SECRET = /\b(?:upi|utr|aadhaar|ifsc|iban|otp|bearer|authorization|password|credit(?:ed)?|debit(?:ed)?|account\s+(?:no|number))\b/i;

export function safeOfflineText(value: unknown, limit = 160): string {
  if (typeof value !== "string") return "";
  const normalized = value.normalize("NFKC");
  if (PRIVATE_TEXT.test(normalized) || RECEIPT_OR_SECRET.test(normalized)) return "";
  return value.trim().slice(0, limit);
}

export function identifierFreeText(value: unknown, limit = 1000): string {
  if (typeof value !== "string" || PRIVATE_TEXT.test(value.normalize("NFKC"))) return "";
  return value.slice(0, limit);
}

/** Exactly represent paise as text; no float comparisons or hidden rounding. */
export function safeAmount(value: unknown, positive = true): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const raw = String(value);
  const match = /^(0|[1-9][0-9]{0,10})(?:\.([0-9]{1,2}))?$/.exec(raw);
  if (!match || (typeof value === "number" && !Number.isSafeInteger(value))) return undefined;
  const paise = (match[2] ?? "").padEnd(2, "0");
  if (positive && match[1] === "0" && paise === "00") return undefined;
  return match[1] + "." + paise;
}

const MONEY_ACTION_TYPES = ["sale", "expense", "advance", "owner_draw", "order_cancel", "udhaar_sale"] as const;
export function isMoneyAction(value: unknown): value is typeof MONEY_ACTION_TYPES[number] {
  return typeof value === "string" && MONEY_ACTION_TYPES.some((action) => action === value);
}

export function safeQueuePayload(payload: Record<string, unknown>): { payload: Record<string, unknown>; review: boolean } {
  const safe: Record<string, unknown> = {};
  const amount = safeAmount(payload.amount_inr);
  if (amount !== undefined) safe.amount_inr = amount;
  const label = safeOfflineText(payload.item, 100);
  if (label) safe.item = label;
  const party = safeOfflineText(payload.counterparty_label, 100);
  if (party) safe.counterparty_label = party;
  // Hash is bound to the exact items array. Never silently edit a bound item:
  // keep only known safe item shapes, and require new user review if any differed.
  let review = amount === undefined;
  if ("items" in payload) {
    const items = payload.items;
    if (!Array.isArray(items) || items.length > 20) review = true;
    else {
      const valid = items.every((entry) => entry !== null && typeof entry === "object"
        && Object.keys(entry).length === 1 && typeof entry.item === "string"
        && !!entry.item && safeOfflineText(entry.item, 100) === entry.item);
      if (!valid) review = true;
      else safe.items = items.map((entry) => ({ item: entry.item }));
    }
  }
  // Freeform note provenance isn't guaranteed (several legacy paths pass whole
  // utterances). Do not persist those notes. A short structured item is enough
  // to identify the approved amount and support idempotent replay.
  return { payload: safe, review };
}
