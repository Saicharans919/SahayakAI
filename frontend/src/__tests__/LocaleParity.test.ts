import { describe, expect, it } from "vitest";

import { getTranslations, LANGUAGE_META } from "../i18n";

function flattenKeys(obj: Record<string, unknown>, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [childKey, childVal] of flattenKeys(v as Record<string, unknown>, path)) {
        out.set(childKey, childVal);
      }
    } else {
      expect(typeof v, `Non-string value for ${path}`).toBe("string");
      out.set(path, v as string);
    }
  }
  return out;
}

function extractPlaceholders(value: string): string[] {
  const matches = value.match(/\{(\w+)\}/g) ?? [];
  return matches.sort();
}

describe("Locale Parity across Tier-1 (te/hi/en) & Beta (kn/ta/ml)", () => {
  const enMap = flattenKeys(getTranslations("en") as unknown as Record<string, unknown>);
  const enKeys = Array.from(enMap.keys()).sort();

  // A complete key set is not enough: an untranslated natural-language value
  // is an English fallback, even when the JSON and placeholders are valid.
  it.each(LANGUAGE_META.filter(({ short }) => short !== "en"))(
    "does not leave English sentences in the $short bundle",
    ({ short: lang }) => {
      const map = flattenKeys(getTranslations(lang) as unknown as Record<string, unknown>);
      const leaked = enKeys.filter((key) => {
        const english = (enMap.get(key) ?? "").trim();
        // Standalone brand names, acronyms, numbers and placeholder-only values
        // do not need translation. Check natural language rather than identifiers.
        const words = english.replace(/\{\w+\}/g, "").match(/[A-Za-z]+/g) ?? [];
        return words.filter((word) => /[a-z]/.test(word)).length >= 2 &&
          (map.get(key) ?? "").trim() === english;
      });
      expect(leaked, `Untranslated English copy for ${lang}`).toEqual([]);
    },
  );
  it.each(LANGUAGE_META)("enforces exact keys, placeholders and non-empty values for $short", ({ short: lang }) => {
    const map = flattenKeys(getTranslations(lang) as unknown as Record<string, unknown>);
    expect(Array.from(map.keys()).sort(), `Key mismatch for ${lang}`).toEqual(enKeys);
    for (const key of enKeys) {
      const expected = extractPlaceholders(enMap.get(key) ?? "");
      const actual = extractPlaceholders(map.get(key) ?? "");
      expect(actual, `Placeholder mismatch for ${lang}:${key}`).toEqual(expected);
      expect((map.get(key) ?? "").trim().length, `Empty value for ${lang}:${key}`).toBeGreaterThan(
        0,
      );
    }
  });
});
