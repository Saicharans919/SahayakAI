// Small typed projection of the accepted-text and exact numeral rules used by
// the offline previews. No classifiers, authored rates, I/O, or browser globals.
export const canvasLocales = ["te", "hi", "en"] as const;
export type CanvasLocale = typeof canvasLocales[number];

export function isCanvasLocale(value: string): value is CanvasLocale {
  return canvasLocales.some(locale => locale === value);
}

const controlCharacters = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u;
const inspectionDigits = /[\u0966-\u096f\u09e6-\u09ef\u0a66-\u0a6f\u0ae6-\u0aef\u0b66-\u0b6f\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef\u0d66-\u0d6f]/gu;
const personal = [
  /[\p{L}\p{N}.+_-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/u,
  /(?:^|[^\d])(?:\+?91[ .-]?)?[6-9](?:[ ().-]?\d){9}(?!\d)/u,
  /(?:^|[^\d])\d{4}[ -]?\d{4}[ -]?\d{4}(?!\d)/u,
  /(?:\b(?:password|one-time password|api[ -]?key|otp)\b|पासवर्ड|ఓటీపీ)\s*[:=]\s*\S+/iu,
  // This UI asks for town/market only, not a house or street number.
  /(?:\d{1,6}\s+[\p{L}\p{N} .'-]{1,55}\s+(?:street|st|road|rd|lane|avenue|ave|way)\b|(?:flat|door|house|plot|building|h\.?\s*no\.?|मकान|घर नंबर|ఇంటి నంబరు|డోర్ నంబర్)\s*(?:no\.?\s*)?[:#-]?\s*\d)/iu,
];
const unsupported = [
  /\b(?:build|make|sell|source|weaponize|manufacture|smuggle|obtain)\b[^?!.\n]{0,50}\b(?:bombs?|explosives?|firearms?|chemical weapons?|bioweapons?)\b/iu,
  /\b(?:steal credentials|deploy malware|ransomware|launder money|counterfeit currency|evade sanctions)\b/iu,
  /(?:బాంబు తయారీ|మాల్‌వేర్ తయారీ|नकली नोट बनाना|बम बनाना|रैनसमवेयर)/u,
];

export type TextIssue = "missing" | "format" | "private" | "unsupported";
export function authoredText(raw: string, max: number, required = false, allowLineBreaks = false):
  { ok: true; value: string } | { ok: false; issue: TextIssue } {
  const value = allowLineBreaks ? raw.replace(/\r\n/g, "\n") : raw;
  if (value.length > max || controlCharacters.test(allowLineBreaks ? value.replace(/\n/g, "") : value)) {
    return { ok: false, issue: "format" };
  }
  if (!value.trim()) return required ? { ok: false, issue: "missing" } : { ok: true, value: "" };
  const probe = value.replace(inspectionDigits, digit => String((digit.charCodeAt(0) & 0xf) - 6));
  // Tests for obvious identifiers and unsupported tasks apply both to wrapped
  // words and to tokens split across lines, without changing the shown text.
  const projections = probe.includes("\n")
    ? [probe.replace(/[ \n]+/g, " "), probe.replace(/ *\n[ \n]*/g, "")]
    : [probe];
  if (projections.some(text => personal.some(pattern => pattern.test(text)))) return { ok: false, issue: "private" };
  if (projections.some(text => unsupported.some(pattern => pattern.test(text)))) return { ok: false, issue: "unsupported" };
  return { ok: true, value };
}

const latin = 0x30;
const localeDigits: Record<CanvasLocale, number> = { en: latin, hi: 0x0966, te: 0x0c66 };
type NumberIssue = "missing_input" | "token_too_long" | "quantity_must_be_whole" |
  "invalid_decimal_shape" | "character_not_allowed" | "mixed_digit_scripts" |
  "too_many_decimal_places" | "unsafe_integer" | "outside_limit";
export type CanvasNumber = { status: "ok"; value: number; reason: null } |
  { status: "missing" | "invalid"; value: null; reason: NumberIssue };
export type NumberDraft = Readonly<{ text: string; locale: CanvasLocale }>;

export function exactNumber({ text, locale }: NumberDraft, kind: "quantity" | "rupees"): CanvasNumber {
  const bad = (reason: NumberIssue): CanvasNumber =>
    ({ status: reason === "missing_input" ? "missing" : "invalid", value: null, reason });
  if (text === "") return bad("missing_input");
  if (text.length > 32) return bad("token_too_long");
  let zero: number | null = null;
  let whole = "";
  let fraction = "";
  let decimal = false;
  for (const char of text) {
    if (char === ".") {
      if (kind === "quantity") return bad("quantity_must_be_whole");
      if (decimal || !whole) return bad("invalid_decimal_shape");
      decimal = true;
      continue;
    }
    const code = char.codePointAt(0)!;
    const native = localeDigits[locale];
    const base = code >= latin && code <= latin + 9 ? latin : code >= native && code <= native + 9 ? native : null;
    if (base === null) return bad("character_not_allowed");
    if (zero !== null && zero !== base) return bad("mixed_digit_scripts");
    zero = base;
    const digit = String.fromCharCode(latin + code - base);
    if (decimal) fraction += digit;
    else whole += digit;
  }
  if (!whole || (decimal && !fraction)) return bad("invalid_decimal_shape");
  if (fraction.length > 2) return bad("too_many_decimal_places");
  const amount = BigInt(whole) * (kind === "rupees" ? 100n : 1n) + BigInt(fraction.padEnd(2, "0"));
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) return bad("unsafe_integer");
  if (kind === "quantity" ? amount < 1n || amount > 500n : amount > 99_999_999n) return bad("outside_limit");
  return { status: "ok", value: Number(amount), reason: null };
}

export function firstTrialEstimate(setup: CanvasNumber, quantity: CanvasNumber, perUnit: CanvasNumber) {
  const setupPaise = setup.status === "ok" ? setup.value : null;
  const trialPaise = quantity.status === "ok" && perUnit.status === "ok" ? quantity.value * perUnit.value : null;
  // The parser caps every price and quantity. Keep the policy explicit at this seam as well.
  const safeTrial = trialPaise !== null && Number.isSafeInteger(trialPaise) && trialPaise >= 0 ? trialPaise : null;
  const total = setupPaise !== null && safeTrial !== null ? setupPaise + safeTrial : null;
  return {
    setupPaise,
    trialPaise: safeTrial,
    totalPaise: total !== null && Number.isSafeInteger(total) && total >= 0 ? total : null,
  };
}

export const maxAddedCosts = 3;
export const addedCostLimits = { item: 80, unit: 40 } as const;
export type AddedCost = Readonly<{
  id: number;
  phase: "oneTime" | "perTrialUnit";
  item: string;
  unit: string;
  amount: NumberDraft;
}>;
type MissingCost = "nameMissing" | "amountMissing" | "unitMismatch" | "quantityMissing";

export function estimateWithAddedCosts(
  setup: CanvasNumber, quantity: CanvasNumber, perUnit: CanvasNumber,
  added: readonly AddedCost[], trialUnit: string,
) {
  const base = firstTrialEstimate(setup, quantity, perUnit);
  let setupPaise = base.setupPaise;
  let trialPaise = base.trialPaise;
  const validRows = added.length <= maxAddedCosts && new Set(added.map(row => row.id)).size === added.length;
  let setupPartial = setupPaise === null || !validRows;
  let trialPartial = trialPaise === null || !validRows;

  // Sum only amounts whose named item and basis are usable. No rate/volume
  // conversions, and no empty row (including a deliberately named item) is zero.
  const lines = (validRows ? added : []).map(row => {
    const name = authoredText(row.item, addedCostLimits.item, true);
    const unit = authoredText(row.unit, addedCostLimits.unit);
    const amount = exactNumber(row.amount, "rupees");
    const once = row.phase === "oneTime";
    let missing: MissingCost | null = null;
    let paise: number | null = null;
    if (!name.ok) missing = "nameMissing";
    else if (!unit.ok || (!once && unit.value.trim() && unit.value.trim() !== trialUnit.trim())) missing = "unitMismatch";
    else if (amount.status !== "ok") missing = "amountMissing";
    else if (!once && quantity.status !== "ok") missing = "quantityMissing";
    else if (once) paise = amount.value;
    else if (quantity.status === "ok") paise = quantity.value * amount.value;

    if (paise !== null && !Number.isSafeInteger(paise)) { paise = null; missing = "amountMissing"; }
    if (paise === null) {
      if (once) setupPartial = true;
      else trialPartial = true;
    } else if (once) setupPaise = (setupPaise ?? 0) + paise;
    else trialPaise = (trialPaise ?? 0) + paise;
    return { id: row.id, paise, missing };
  });
  const combined = !setupPartial && !trialPartial && setupPaise !== null && trialPaise !== null
    ? setupPaise + trialPaise : null;
  return {
    setupPaise, trialPaise, setupPartial, trialPartial, lines,
    totalPaise: combined !== null && Number.isSafeInteger(combined) ? combined : null,
  };
}

export function formatPaise(value: number, locale: CanvasLocale): string {
  const nativeDigits = { en: "latn", hi: "deva", te: "telu" };
  const formatter = new Intl.NumberFormat(locale, { numberingSystem: nativeDigits[locale], useGrouping: false });
  const fractional = new Intl.NumberFormat(locale, {
    numberingSystem: nativeDigits[locale], useGrouping: false, minimumIntegerDigits: 2,
  });
  const remainder = value % 100;
  return "₹" + formatter.format((value - remainder) / 100) + "." + fractional.format(remainder);
}
