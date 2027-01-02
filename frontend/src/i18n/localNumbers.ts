/* Proposed numeric-field extraction from the React Founder Canvas.
 * Shared ranges and lexical rules match the project's offline local-numbers.js.
 * This file currently has no runtime consumer. Numeral compatibility is not
 * language readiness, a locale-picker permission, or input-method support.
 */

const asciiZero = 0x0030;

const digitZero = Object.freeze({
  as: 0x09e6, // Assamese and Bengali share their ten decimal digits.
  bn: 0x09e6,
  en: asciiZero,
  gu: 0x0ae6,
  hi: 0x0966, // Hindi and Marathi share Devanagari decimal digits.
  kn: 0x0ce6,
  ml: 0x0d66,
  mr: 0x0966,
  or: 0x0b66,
  pa: 0x0a66,
  ta: 0x0be6,
  te: 0x0c66,
});

export type NumberLocale = keyof typeof digitZero;
export const numberLocales = Object.freeze(Object.keys(digitZero) as NumberLocale[]);
export const numberLimits = Object.freeze({
  minQuantity: 1,
  maxQuantity: 500,
  maxPaise: 99_999_999,
  maxTokenLength: 32,
});

export type NumberDraft = Readonly<{ text: string; locale: NumberLocale }>;
export type NumberKind = "quantity" | "rupees";
type InvalidNumber =
  | "unsupported_locale"
  | "unsupported_kind"
  | "raw_text_required"
  | "token_too_long"
  | "quantity_must_be_whole"
  | "invalid_decimal_shape"
  | "character_not_allowed"
  | "mixed_digit_scripts"
  | "too_many_decimal_places"
  | "unsafe_integer"
  | "outside_limit";

export type ExactNumber =
  | { status: "ok"; value: number; reason: null }
  | { status: "missing"; value: null; reason: "missing_input" }
  | { status: "invalid"; value: null; reason: InvalidNumber };

export function isNumberLocale(locale: unknown): locale is NumberLocale {
  return typeof locale === "string" && Object.hasOwn(digitZero, locale);
}

const invalid = (reason: InvalidNumber): ExactNumber => ({ status: "invalid", value: null, reason });
const inDecimalDigits = (code: number, zero: number): boolean => code >= zero && code <= zero + 9;

export function exactNumber(draft: NumberDraft, kind: NumberKind): ExactNumber {
  if (kind !== "quantity" && kind !== "rupees") return invalid("unsupported_kind");
  if (typeof draft !== "object" || draft === null || typeof draft.text !== "string") {
    return invalid("raw_text_required");
  }
  const { text, locale } = draft;
  if (!isNumberLocale(locale)) return invalid("unsupported_locale");
  if (text === "") return { status: "missing", value: null, reason: "missing_input" };
  if (text.length > numberLimits.maxTokenLength) return invalid("token_too_long");

  const nativeZero = digitZero[locale];
  let usedZero: number | null = null;
  let whole = "";
  let fraction = "";
  let decimal = false;
  for (const character of text) {
    if (character === ".") {
      if (kind === "quantity") return invalid("quantity_must_be_whole");
      if (decimal || !whole) return invalid("invalid_decimal_shape");
      decimal = true;
      continue;
    }
    const code = character.codePointAt(0)!;
    const zero = inDecimalDigits(code, asciiZero) ? asciiZero : inDecimalDigits(code, nativeZero)
      ? nativeZero : null;
    if (zero === null) return invalid("character_not_allowed");
    if (usedZero !== null && zero !== usedZero) return invalid("mixed_digit_scripts");
    usedZero = zero;
    const asciiDigit = String.fromCharCode(asciiZero + code - zero);
    if (decimal) fraction += asciiDigit;
    else whole += asciiDigit;
  }
  if (!whole || (decimal && !fraction)) return invalid("invalid_decimal_shape");
  if (fraction.length > 2) return invalid("too_many_decimal_places");

  // Convert only after the lexical grammar is known. No trimming, normalization
  // of the caller's text, floating-point amounts, grouping, signs, or rounding.
  const units = BigInt(whole);
  const exact = kind === "quantity" ? units : units * 100n + BigInt(fraction.padEnd(2, "0"));
  if (exact > BigInt(Number.MAX_SAFE_INTEGER)) return invalid("unsafe_integer");
  const min = kind === "quantity" ? numberLimits.minQuantity : 0;
  const max = kind === "quantity" ? numberLimits.maxQuantity : numberLimits.maxPaise;
  if (exact < BigInt(min) || exact > BigInt(max)) return invalid("outside_limit");
  return { status: "ok", value: Number(exact), reason: null };
}

export function formatPaise(value: number, locale: NumberLocale): string {
  if (!isNumberLocale(locale)) throw new RangeError("Unsupported numeral locale");
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError("Expected nonnegative exact integer paise");
  }
  // Totals can exceed a single input field's cap. Do not scale floating-point
  // rupees before rendering: exact wire values still need all two paise digits.
  const paise = BigInt(value);
  const decimal = (paise / 100n).toString() + "." + (paise % 100n).toString().padStart(2, "0");
  // Active founder UI uses standard 0–9 display digits in every supported
  // language. Keep the exact ungrouped decimal for strict draft round trips;
  // this does not change the parser's accepted native-script input.
  const zero = locale === "te" || locale === "hi" ? asciiZero : digitZero[locale];
  const localized = zero === asciiZero
    ? decimal
    : decimal.replace(/[0-9]/g, digit => String.fromCharCode(zero + digit.charCodeAt(0) - asciiZero));
  return "₹" + localized;
}
