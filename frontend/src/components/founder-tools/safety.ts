import type { CatalogDraftRequest, CatalogDraftResult } from "../../api/client";

export function safeText(value: string, max = 160): string {
  return value.normalize("NFKC")
    .replace(/[०-९౦-౯]/gu, (digit) => String((digit.charCodeAt(0) & 15) - 6))
    .replace(/\b[A-Z]{5}[-\s]?[0-9]{4}[-\s]?[A-Z]\b/giu, "")
    .replace(/(?:\p{Nd}[\p{Zs}./-]*){9,}/gu, "")
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .replace(/\s+/gu, " ").trim()
    .slice(0, max);
}

export function positivePrice(value: string): string | null {
  const amount = value.normalize("NFKC").replace(/[०-९౦-౯]/gu, (digit) => String((digit.charCodeAt(0) & 15) - 6)).trim();
  // Deliberately do not parse scientific notation, signs, separators, IDs, or floating-point money.
  if (!/^(?:0|[1-9][0-9]{0,7})(?:\.[0-9]{1,2})?$/.test(amount) || !/[1-9]/.test(amount)) return null;
  const [whole, fraction = ""] = amount.split(".");
  return `${whole}.${fraction.padEnd(2, "0")}`;
}

export const allowedBusiness = (key?: string | null): CatalogDraftRequest["business_key"] | null =>
  key === "home_tiffin" || key === "mushroom_farming" || key === "home_tuition" ? key : null;

export function checkedDraft(
  value: CatalogDraftResult, key: CatalogDraftRequest["business_key"], amount: string,
) {
  const data = value.payload;
  if (value.mode !== "sandbox" || value.status !== "draft" || !data || data.published !== false
    || data.validated !== false || data.business_key !== key || !Array.isArray(data.missing)) return null;
  const local = key === "home_tuition";
  if (data.track !== (local ? "education_local" : "retail")) return null;
  if (!local && (data.domain !== (key === "home_tiffin" ? "ONDC:RET11" : "ONDC:RET10")
    || data.spec_version !== "1.2.0")) return null;
  const name = safeText(data.name, 96);
  if (!name) return null;
  // Rebuild from narrow typed fields. Never display or export unchecked keys, warnings,
  // server JSON values, account identifiers, or URLs.
  const item = { descriptor: { name }, price: { currency: "INR", value: amount } };
  const draft = local ? { course: item } : {
    context: { domain: data.domain, core_version: data.spec_version },
    message: { catalog: { "bpp/providers": [{ items: [item] }] } },
  };
  return { name, track: data.track, missing: data.missing.slice(0, 12), download: {
    mode: "sandbox", validated: false, published: false, track: data.track, draft,
  } };
}

export type CheckedDraft = NonNullable<ReturnType<typeof checkedDraft>>;
