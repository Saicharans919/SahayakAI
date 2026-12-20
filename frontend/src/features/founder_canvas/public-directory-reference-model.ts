/** Internal readiness check only. No current record, personal text, lookup or release grant. */
const directoryUrl = "https://hyderabad.telangana.gov.in/economy/";
const recordId = "hyderabad_dic_contact";
const subject = "industries_office_source";

type UnavailableReason =
  | "protected_or_closed"
  | "district_role_unconfirmed"
  | "locale_unavailable"
  | "date_unavailable"
  | "source_missing"
  | "source_conflict"
  | "source_incompatible"
  | "source_withdrawn"
  | "publication_missing"
  | "source_stale"
  | "release_unavailable";

export type DirectoryReferenceDecision = Readonly<{
  kind: "source_to_check";
  status: "unavailable";
  reason: UnavailableReason;
}>;

function unavailable(reason: UnavailableReason): DirectoryReferenceDecision {
  return { kind: "source_to_check", status: "unavailable", reason };
}

/** Input is bounded metadata from the trusted review boundary, not a free-text parser. */
function fields(input: unknown, names: string, optional?: string): Record<string, unknown> | null {
  if (!input || typeof input !== "object" || Object.getPrototypeOf(input) !== Object.prototype) return null;
  const keys = names.split(" ");
  const own = Object.getOwnPropertyDescriptors(input);
  if (keys.some(key => !Object.hasOwn(own, key)) || Reflect.ownKeys(own).some(key =>
    typeof key !== "string" || (!keys.includes(key) && key !== optional) || !Object.hasOwn(own[key], "value")
  )) return null;
  return input as Record<string, unknown>;
}

function calendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function supportedLocale(value: unknown): value is "te" | "hi" | "en" {
  return value === "te" || value === "hi" || value === "en";
}

/**
 * Internal diagnostics only: do not expose rejection reasons to arbitrary requests.
 * Callers must supply access state and candidate metadata from their own trusted
 * context. Neither a request body, a UI checkbox, nor a model may create either.
 * asOf is an injected, validated date; no implicit clock or freshness claim.
 */
export function assessDirectoryReference(
  selection: unknown, trustedContext: unknown, asOf: unknown, candidateRecords: unknown = [],
): DirectoryReferenceDecision {
  const context = fields(trustedContext, "mode audience access");
  if (context?.mode !== "internal_review" || context.audience !== "adult" || context.access !== "open") {
    return unavailable("protected_or_closed");
  }

  const request = fields(selection, "subject state district placeRole districtConfirmed locale");
  if (request?.subject !== subject || request.state !== "telangana" || request.district !== "hyderabad" ||
      request.placeRole !== "operation" || request.districtConfirmed !== true) {
    return unavailable("district_role_unconfirmed");
  }
  if (!supportedLocale(request.locale)) return unavailable("locale_unavailable");
  if (!calendarDate(asOf)) return unavailable("date_unavailable");

  // Only one explicitly selected record; never pick a winner or fall back to
  // a different district, a metro-wide assertion, or a national listing.
  if (!Array.isArray(candidateRecords)) return unavailable("source_incompatible");
  if (candidateRecords.length === 0) return unavailable("source_missing");
  if (candidateRecords.length !== 1) return unavailable("source_conflict");
  const source = fields(candidateRecords[0],
    "record_id revision claim_key assertion_code topic state district source_url checked_on review_by withdrawn available_locales",
    "published_on");
  if (!source || source.record_id !== recordId || source.revision !== 1 || source.claim_key !== recordId ||
      source.assertion_code !== recordId || source.topic !== "business_support" ||
      source.state !== request.state || source.district !== request.district || source.source_url !== directoryUrl ||
      typeof source.withdrawn !== "boolean") {
    return unavailable("source_incompatible");
  }
  if (source.withdrawn) return unavailable("source_withdrawn");
  const locales = source.available_locales;
  if (!Array.isArray(locales) || locales.length > 3 || Array.from(locales).some(locale => !supportedLocale(locale)) ||
      new Set(locales).size !== locales.length || !locales.includes(request.locale)) {
    return unavailable("locale_unavailable");
  }

  if (source.published_on == null) return unavailable("publication_missing");
  const { published_on: published, checked_on: checked, review_by: reviewBy } = source;
  if (!calendarDate(published) || !calendarDate(checked) || !calendarDate(reviewBy) ||
      published > checked || checked >= reviewBy) {
    return unavailable("source_incompatible");
  }
  if (asOf < checked || asOf > reviewBy) return unavailable("source_stale");

  // This is intentionally the only outcome even for complete fixture metadata.
  // The record under review lacks publication evidence. No real record or copy
  // is embedded, no link is returned and this is not an activation mechanism.
  return unavailable("release_unavailable");
}
