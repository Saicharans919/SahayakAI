import { describe, expect, it } from "vitest";

import { getTranslations, LANGUAGE_META, type Language } from "../i18n";

function flattenKeys(obj: Record<string, unknown>, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [childKey, childVal] of flattenKeys(v as Record<string, unknown>, path)) {
        out.set(childKey, childVal);
      }
    } else {
      out.set(path, String(v ?? ""));
    }
  }
  return out;
}

function extractPlaceholders(value: string): string[] {
  const matches = value.match(/\{(\w+)\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

describe("Locale Parity across Tier-1 (te/hi/en) & Beta (kn/ta/ml)", () => {
  const enMap = flattenKeys(getTranslations("en") as unknown as Record<string, unknown>);
  const enKeys = Array.from(enMap.keys()).sort();

  it("enforces exact recursive key & placeholder parity across te, hi, and en", () => {
    const tier1: Language[] = ["te", "hi", "en"];
    for (const lang of tier1) {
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
    }
  });

  it("keeps Beta locales (kn, ta, ml) structurally compatible with English keys", () => {
    for (const meta of LANGUAGE_META) {
      const map = flattenKeys(getTranslations(meta.short) as unknown as Record<string, unknown>);
      expect(Array.from(map.keys()).sort(), `Key mismatch for ${meta.short}`).toEqual(enKeys);
    }
  });
});
