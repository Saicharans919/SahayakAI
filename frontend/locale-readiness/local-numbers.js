/* Exact offline numeric entry for the 12 planned India locale packs.
 *
 * Decimal digit ranges: ECMA-402's Numbering Systems with Simple Digit
 * Mappings (https://tc39.es/ecma402/#table-numbering-system-digits).
 * Locale-to-script choices: Unicode CLDR Numbering Systems, native choices
 * (https://unicode.org/cldr/charts/48/by_type/core_data.numbering_systems.html).
 *
 * These named decimal scripts are deliberately accepted in addition to Latin
 * keyboard digits. Browser/ICU display defaults are not a parsing policy.
 * An entire token uses a single digit script and, for INR, an ASCII decimal
 * dot. No grouping, signs, symbols, whitespace removal, NFC/NFKC, or rounding.
 * This module never rewrites an input field or calls browser/voice APIs.
 */
(function install(root, create) {
  const api = create();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LocalNumbers = api;
})(globalThis, function createLocalNumbers() {
  "use strict";

  const freeze = Object.freeze;
  const latn = 0x0030;
  const script = (numberingSystem, zero) => freeze({ numberingSystem, zero });
  const beng = script("beng", 0x09E6);
  const deva = script("deva", 0x0966);
  const localeDigits = freeze({
    as: beng,
    bn: beng,
    en: script("latn", latn),
    gu: script("gujr", 0x0AE6),
    hi: deva,
    kn: script("knda", 0x0CE6),
    ml: script("mlym", 0x0D66),
    mr: deva,
    or: script("orya", 0x0B66),
    pa: script("guru", 0x0A66),
    ta: script("tamldec", 0x0BE6),
    te: script("telu", 0x0C66),
  });
  const localeCodes = freeze(Object.keys(localeDigits));
  const maxTokenLength = 32;
  const maxSafe = Number.MAX_SAFE_INTEGER;
  const limits = freeze({ minQuantity: 1, maxQuantity: 500, maxPaise: 99999999, maxTokenLength });
  const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const bound = (value) => Number.isSafeInteger(value) && value >= 0;
  const inDigits = (code, zero) => code >= zero && code <= zero + 9;

  function config(options, kind) {
    // Locale tags come from the product catalogue, not a guessed BCP-47 region.
    // Use the existing picker-to-code mapping explicitly at the integration edge.
    if (!object(options) || typeof options.locale !== "string" || !Object.hasOwn(localeDigits, options.locale)) {
      return { error: "unsupported_locale" };
    }
    const zero = localeDigits[options.locale].zero;
    if (kind === "quantity") {
      const min = options.min === undefined ? limits.minQuantity : options.min;
      const max = options.max === undefined ? limits.maxQuantity : options.max;
      return bound(min) && bound(max) && min <= max ? { zero, min, max } : { error: "invalid_limits" };
    }
    const max = options.maxPaise === undefined ? limits.maxPaise : options.maxPaise;
    return bound(max) ? { zero, min: 0, max } : { error: "invalid_limits" };
  }

  function result(field, status, value, reason) {
    return freeze({ status, [field]: value, reason });
  }

  function scan(raw, zero, withDecimal) {
    if (raw === null || raw === undefined || raw === "") return { reason: "missing_input" };
    if (typeof raw !== "string") return { reason: "raw_text_required" };
    if (raw.length > maxTokenLength) return { reason: "token_too_long" };
    let scriptZero = null;
    let whole = "";
    let fraction = "";
    let decimal = false;
    for (const character of raw) {
      if (character === ".") {
        if (!withDecimal) return { reason: "quantity_must_be_whole" };
        if (decimal || !whole) return { reason: "invalid_decimal_shape" };
        decimal = true;
        continue;
      }
      const code = character.codePointAt(0);
      const base = inDigits(code, latn) ? latn : inDigits(code, zero) ? zero : null;
      if (base === null) return { reason: "character_not_allowed" };
      if (scriptZero !== null && base !== scriptZero) return { reason: "mixed_digit_scripts" };
      scriptZero = base;
      const digit = String.fromCharCode(latn + code - base);
      if (decimal) fraction += digit;
      else whole += digit;
    }
    if (!whole || (decimal && !fraction)) return { reason: "invalid_decimal_shape" };
    if (fraction.length > 2) return { reason: "too_many_decimal_places" };
    return { whole, fraction };
  }

  function parse(raw, options, kind) {
    const field = kind === "quantity" ? "value" : "paise";
    const scope = config(options, kind);
    if (scope.error) return result(field, "invalid", null, scope.error);
    const token = scan(raw, scope.zero, kind === "rupees");
    if (token.reason) {
      return result(field, token.reason === "missing_input" ? "missing" : "invalid", null, token.reason);
    }
    // No floating point arithmetic until the integer is known to fit JS's
    // exact range. Leading zeroes are decimal zeroes, not octal or placeholders.
    const units = BigInt(token.whole);
    const integral = kind === "quantity" ? units : units * 100n + BigInt(token.fraction.padEnd(2, "0"));
    if (integral > BigInt(maxSafe)) return result(field, "invalid", null, "unsafe_integer");
    if (integral < BigInt(scope.min) || integral > BigInt(scope.max)) {
      return result(field, "invalid", null, "outside_limit");
    }
    return result(field, "ok", Number(integral), null);
  }

  return freeze({
    localeCodes, localeDigits, limits,
    parseQuantity: (raw, options) => parse(raw, options, "quantity"),
    parseRupees: (raw, options) => parse(raw, options, "rupees"),
  });
});
