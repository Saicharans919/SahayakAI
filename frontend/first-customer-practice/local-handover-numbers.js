/* Optional input adapter for first-customer comparison slots A and B.
 * Only the selected structured time or quantity axis is supported. It does not
 * inspect handover/place, unit, usual-way or founder prose, compute a date/time
 * zone, change an input, or apply a comparison. The existing host is untouched.
 * A future host must supply the trusted LocalNumbers helper and exact pack code.
 */
(function install(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FirstCustomerLocalHandoverNumbers = api;
})(globalThis, function firstCustomerLocalHandoverNumbers() {
  "use strict";

  const freeze = Object.freeze;
  const limits = freeze({ minQuantity: 1, maxQuantity: 999 });
  const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const own = (value, key) => Object.getOwnPropertyDescriptor(value, key)?.value;
  const result = (status, role, axis, value, reason) => freeze({ status, role, axis, value, reason });

  function create(localNumbers) {
    let parseQuantity;
    let localeDigits;
    try {
      if (object(localNumbers)) {
        parseQuantity = own(localNumbers, "parseQuantity");
        localeDigits = own(localNumbers, "localeDigits");
      }
    } catch {
      // The dependency is optional; no default parser or locale is substituted.
    }
    const ready = typeof parseQuantity === "function" && object(localeDigits);

    function parseOption(raw, options) {
      let role = null;
      let axis = null;
      const invalid = reason => result("invalid", role, axis, null, reason);
      try {
        if (!object(options)) return invalid("invalid_scope");
        const slot = own(options, "role");
        const selectedAxis = own(options, "axis");
        if (slot === "a" || slot === "b") role = slot;
        if (selectedAxis === "time" || selectedAxis === "quantity") axis = selectedAxis;
        if (role === null) return invalid("unsupported_role");
        if (axis === null) return invalid("unsupported_axis");
        if (!ready) return invalid("parser_unavailable");
        const locale = own(options, "locale");
        if (typeof locale !== "string" || !Object.hasOwn(localeDigits, locale)) return invalid("unsupported_locale");
        if (raw === "" || raw === null || raw === undefined) {
          return result("missing", role, axis, null, "missing_input");
        }
        if (typeof raw !== "string") return invalid("raw_text_required");
        if (axis === "time" && (raw.length !== 5 || raw[2] !== ":")) return invalid("invalid_time_shape");
        if (axis === "quantity" && raw.length > 3) return invalid("invalid_quantity_shape");

        // Strip only the one required ASCII colon at its exact position. Feed
        // *all* time digits to the shared strict parser in one token; parsing
        // hours/minutes independently could accidentally allow mixed scripts.
        const token = axis === "time" ? raw.slice(0, 2) + raw.slice(3) : raw;
        const bounds = axis === "time" ? { min: 0, max: 9_999 } :
          { min: limits.minQuantity, max: limits.maxQuantity };
        const parsed = parseQuantity(token, { locale, ...bounds });
        if (parsed?.status !== "ok") {
          switch (parsed?.reason) {
            case "mixed_digit_scripts": return invalid("mixed_digit_scripts");
            case "character_not_allowed": return invalid("character_not_allowed");
            case "quantity_must_be_whole": return invalid(axis === "time" ? "invalid_time_shape" : "invalid_quantity_shape");
            case "outside_limit": return invalid("outside_range");
            default: return invalid("parser_unavailable");
          }
        }
        if (!Number.isSafeInteger(parsed.value) || parsed.value < bounds.min || parsed.value > bounds.max) {
          return invalid("parser_unavailable");
        }
        if (axis === "quantity") return result("ok", role, axis, String(parsed.value), null);
        const hours = Math.floor(parsed.value / 100);
        const minutes = parsed.value % 100;
        if (hours > 23 || minutes > 59) return invalid("outside_range");
        return result("ok", role, axis,
          String(hours).padStart(2, "0") + ":" + String(minutes).padStart(2, "0"), null);
      } catch {
        // Error messages and raw rejected values are never part of the output.
        return invalid("parser_unavailable");
      }
    }

    return freeze({ parseOption });
  }

  return freeze({ create, limits });
});
