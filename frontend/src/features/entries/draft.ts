import type { ActionPreviewRequest } from "../../api/client";
import type { EntryDraft, EntryKind } from "../../app/taskReducer";

export const ALLOWED_ENTRY_KINDS: ReadonlyArray<EntryKind> = [
  "expense",
  "sale",
  "udhaar_sale",
  "advance",
  "owner_draw",
];

const INDIC_DIGIT_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x0c66, 0x0c6f], // Telugu ౦-౯
  [0x0966, 0x096f], // Devanagari ०-९
  [0x0ce6, 0x0cef], // Kannada ೦-೯
  [0x0be6, 0x0bef], // Tamil ௦-௯
  [0x0d66, 0x0d6f], // Malayalam ൦-൯
];

// Check original decimal digits before any normalization. A field denotes
// one numeric value, so its integer, grouping, and fractional digits must
// belong to one supported script (ASCII or one existing Indic range).
function digitZero(ch: string): number | undefined {
  const code = ch.codePointAt(0)!;
  if (code >= 0x30 && code <= 0x39) return 0x30;
  return INDIC_DIGIT_RANGES.find(([start, end]) => code >= start && code <= end)?.[0];
}

export function hasAmbiguousDigitScript(input: string): boolean {
  let first: number | undefined;
  for (const ch of input) {
    if (!/\p{Nd}/u.test(ch)) continue;
    const zero = digitZero(ch);
    if (zero === undefined || (first !== undefined && first !== zero)) return true;
    first = zero;
  }
  return false;
}

export function convertIndicDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    const code = ch.charCodeAt(0);
    let mapped = ch;
    for (const [start, end] of INDIC_DIGIT_RANGES) {
      if (code >= start && code <= end) {
        mapped = String(code - start);
        break;
      }
    }
    out += mapped;
  }
  return out;
}

/** Normalizes a single-script amount with optional 2 decimal places; editing may preserve native digits. */
export function normalizeAmountInput(raw: string, keepNativeDigits = false): string {
  // The editor may keep invalid raw text in ephemeral display state for
  // manual correction, but the canonical draft must hold an empty value.
  if (hasAmbiguousDigitScript(raw)) return keepNativeDigits ? raw : "";
  const first = raw.match(/\p{Nd}/u)?.[0];
  const zero = first === undefined ? undefined : digitZero(first);
  const display = (value: string) => keepNativeDigits && zero !== undefined && zero !== 0x30
    ? value.replace(/[0-9]/g, digit => String.fromCodePoint(zero + Number(digit)))
    : value;
  const ascii = convertIndicDigits(raw).replace(/[₹,\s]/g, "");
  const cleaned = ascii.replace(/[^\d.]/g, "");
  const firstDot = cleaned.indexOf(".");
  if (firstDot === -1) {
    const trimmed = cleaned.replace(/^0+(?=\d)/, "");
    return display(trimmed.slice(0, 7));
  }
  const intPart = cleaned.slice(0, firstDot).replace(/^0+(?=\d)/, "").slice(0, 7) || "0";
  const fracPart = cleaned
    .slice(firstDot + 1)
    .replace(/\./g, "")
    .slice(0, 2);
  return display(`${intPart}.${fracPart}`);
}

/** Parses a strictly positive rupee amount into exact integer paise (zero float drift). */
export function toPaise(raw: string | number | null | undefined): bigint | null {
  if (raw === null || raw === undefined || hasAmbiguousDigitScript(String(raw))) return null;
  const cleaned = convertIndicDigits(String(raw)).replace(/[₹,\s]/g, "").trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const [intStr = "0", fracStr = ""] = cleaned.split(".");
  const paddedFrac = (fracStr + "00").slice(0, 2);
  const paise = BigInt(intStr) * 100n + BigInt(paddedFrac);
  return paise > 0n ? paise : null;
}

export function formatPaiseToDecimal(paise: bigint): string {
  const intPart = paise / 100n;
  const fracPart = paise % 100n;
  return `${intPart.toString()}.${fracPart.toString().padStart(2, "0")}`;
}

export function parsePositiveAmountInr(raw: string | number | null | undefined): string | null {
  const paise = toPaise(raw);
  if (paise === null) return null;
  return formatPaiseToDecimal(paise);
}

export function formatInrDisplay(raw: string | number | null | undefined): string {
  const paise = toPaise(raw);
  if (paise === null) return "₹0";
  const intPart = Number(paise / 100n).toLocaleString("en-IN");
  const fracPart = paise % 100n;
  return fracPart === 0n ? `₹${intPart}` : `₹${intPart}.${fracPart.toString().padStart(2, "0")}`;
}

/** Exact string-paise comparison matching backend Decimal quantization. */
export function amountsMatch(a: string | number, b: string | number): boolean {
  const pa = toPaise(a);
  const pb = toPaise(b);
  return pa !== null && pb !== null && pa === pb;
}

export function buildActionId(draft: EntryDraft): string {
  return `act_${draft.draftId}_r${draft.revision}`;
}

export function buildPreviewItems(draft: EntryDraft): Array<{ [key: string]: unknown }> {
  const trimmedItem = draft.item.trim();
  if (!trimmedItem) return [];
  return [{ item: trimmedItem }];
}

export function validateDraft(draft: EntryDraft): { valid: boolean; reason?: "empty_amount" } {
  const amount = parsePositiveAmountInr(draft.amountInr);
  if (!amount) {
    return { valid: false, reason: "empty_amount" };
  }
  return { valid: true };
}

export function buildPreviewRequest(
  draft: EntryDraft,
  practiceMode: boolean,
): ActionPreviewRequest | null {
  const amount = parsePositiveAmountInr(draft.amountInr);
  if (!amount) return null;
  return {
    action_id: buildActionId(draft),
    action_type: draft.kind,
    amount_inr: amount,
    expected_record_version: draft.revision,
    items: buildPreviewItems(draft),
    note: draft.note.trim() || draft.item.trim() || undefined,
    counterparty_label: draft.counterpartyLabel.trim() || undefined,
    practice_mode: practiceMode,
  };
}
