import { getTranslations, type Language } from "../i18n";
import { pickLocalized } from "../i18n/localize";
import { ApiError } from "./client";

export type SessionPhase = "guest" | "authenticated" | "locked";
export type RequestCategory = "read" | "auth" | "write_ledger" | "write_profile" | "write_sync";

export interface PolicyContext {
  phase: SessionPhase;
  practiceMode: boolean;
}

export class PolicyBlockedError extends Error {
  reason: "practice_mode" | "session_locked" | "unauthenticated";

  constructor(reason: "practice_mode" | "session_locked" | "unauthenticated", message: string) {
    super(message);
    this.name = "PolicyBlockedError";
    this.reason = reason;
  }
}

/**
 * Classifies and blocks unsafe requests (M1/M3):
 * - Practice mode blocks real DB ledger, profile, and sync writes.
 * - Locked phase blocks all reads/writes except auth unlock/logout.
 * - Guest phase blocks authenticated writes.
 */
export function isRequestAllowed(category: RequestCategory, ctx: PolicyContext): boolean {
  if (category === "auth") {
    return true;
  }
  if (ctx.phase === "locked") {
    return false;
  }
  if (
    ctx.practiceMode &&
    (category === "write_ledger" || category === "write_profile" || category === "write_sync")
  ) {
    return false;
  }
  if (
    ctx.phase === "guest" &&
    (category === "write_ledger" || category === "write_profile" || category === "write_sync")
  ) {
    return false;
  }
  return true;
}

export function assertRequestAllowed(category: RequestCategory, ctx: PolicyContext): void {
  if (isRequestAllowed(category, ctx)) {
    return;
  }
  if (ctx.phase === "locked") {
    throw new PolicyBlockedError(
      "session_locked",
      "Screen is locked for privacy. Unlock before continuing.",
    );
  }
  if (ctx.practiceMode) {
    throw new PolicyBlockedError(
      "practice_mode",
      "Practice mode is active. Real account writes are blocked.",
    );
  }
  throw new PolicyBlockedError("unauthenticated", "Please sign in to save real entries.");
}

// The following backend codes deliberately carry founder copy rather than
// trace details. Match both code and HTTP status; an unfamiliar code fails closed.
const PUBLIC_ERROR_STATUS = new Map<string, number>([
  ["INVALID_PHONE", 400], ["PIN_NOT_SET", 400], ["INVALID_CREDENTIALS", 401],
  ["INVALID_PASSWORD", 401], ["PIN_INVALID", 401], ["PIN_LOCKED", 429],
  ["DOCUMENT_CONSENT_REQUIRED", 403], ["SHARING_CONSENT_REQUIRED", 403],
  ["VOICE_CONSENT_REQUIRED", 403], ["ACCOUNT_EXISTS", 409],
  ["ALREADY_REVERSED", 409], ["CONFIRMED_FACT_PROTECTED", 409],
  ["CAPITAL_RESERVE_EXCEEDS_SAVINGS", 422],
  ["BUSINESS_PROFILE_PREVIEW_REQUIRED", 428], ["WHAT_IF_PREVIEW_REQUIRED", 428],
  ["AUDIENCE_RESTRICTED", 403], ["PURPOSE_GRANT_DENIED", 403],
  ["CSRF_VALIDATION_FAILED", 403], ["ACCOUNT_ERASED", 401],
  ["CASE_REVISION_CONFLICT", 409], ["IDEMPOTENCY_CONFLICT", 409],
  ["OVERCOLLECTION_REJECTED", 422], ["ERASURE_CONFIRMATION_REQUIRED", 400],
  ["EMERGENCY_STOP_ACTIVE", 503],
  ["CREDIT_OVERCOLLECTION", 422], ["OPERATION_PAYLOAD_CONFLICT", 409],
  ["ALLOCATION_MISMATCH", 422], ["RETURN_EXCEEDS_CREDIT", 422],
  ["HANDOVER_REQUIRED", 409], ["HANDOVER_ALREADY_RECORDED", 409],
  ["ADVANCE_AFTER_HANDOVER", 409], ["ADVANCE_EXCEEDS_ORDER_TOTAL", 422],
]);

// Only use a short, single-line user message from a known client-error
// envelope. FastAPI detail strings, diagnostics and request paths are not copy.
function publicErrorText(error: ApiError, language: Language): string | null {
  if (PUBLIC_ERROR_STATUS.get(error.code) !== error.status) return null;
  const translated = language === "te" ? error.messageTe : language === "hi" ? error.messageHi : null;
  if (typeof translated !== "string" || !translated.trim() || translated.length > 240) return null;
  if (/[\/\\_={}<>\r\n]|\b(?:HTTP|API|UUID|traceback|exception|SQLSTATE)\b|\p{Nd}{3,}/iu.test(translated)) return null;
  if (!(language === "te" ? /\p{Script=Telugu}/u : /\p{Script=Devanagari}/u).test(translated)) return null;
  return translated.trim();
}

export function formatApiError(error: unknown, language: Language): string {
  if (error instanceof PolicyBlockedError) {
    if (error.reason === "practice_mode") {
      return pickLocalized(language, {
        te: "అభ్యాస మోడ్‌లో ఉంది — అసలు ఖాతాలో ఏదీ సేవ్ కాలేదు.",
        hi: "अभ्यास मोड चालू है — असली खाते में कुछ सेव नहीं हुआ।",
        en: "Practice mode is on — nothing was saved to your real account.",
      });
    }
    if (error.reason === "session_locked") {
      return pickLocalized(language, {
        te: "స్క్రీన్ లాక్ అయింది. కొనసాగడానికి అన్‌లాక్ చేయండి.",
        hi: "स्क्रीन लॉक है। आगे बढ़ने के लिए अनलॉक करें।",
        en: "Screen is locked. Unlock to continue.",
      });
    }
    return pickLocalized(language, {
      te: "దయచేసి ముందు సైన్ ఇన్ చేయండి.",
      hi: "कृपया पहले साइन इन करें।",
      en: "Please sign in first.",
    });
  }

  if (error instanceof ApiError) {
    const localized = publicErrorText(error, language);
    if (localized) return localized;
    if (language === "kn" || language === "ta" || language === "ml") {
      const t = getTranslations(language);
      if (error.status === 401) return t.auth.title;
      // No server copy for these languages. Do not show Hindi/English traces.
      return t.founderHelp.apiIssue;
    }
    if (error.status === 401) {
      return pickLocalized(language, {
        te: "సైన్ ఇన్ గడువు ముగిసింది. మళ్లీ సైన్ ఇన్ చేయండి.",
        hi: "साइन इन समाप्त हो गया। कृपया फिर से साइन इन करें।",
        en: "Session expired. Please sign in again.",
      });
    }
    if (error.status === 403) {
      return pickLocalized(language, {
        te: "ఈ చర్యకు అనుమతి లేదు.",
        hi: "इस काम के लिए अनुमति नहीं है।",
        en: "Permission is required for this action.",
      });
    }
    if (error.status === 404) {
      return pickLocalized(language, {
        te: "కావలసిన వివరం కనుగొనబడలేదు.",
        hi: "मांगी गई जानकारी नहीं मिली।",
        en: "The requested record was not found.",
      });
    }
    if (error.status === 409) {
      return pickLocalized(language, {
        te: "వివరం మారింది. దయచేసి మళ్లీ సరిచూసుకోండి.",
        hi: "जानकारी बदल गई है। कृपया दोबारा जाँच लें।",
        en: "This record changed. Please review and confirm again.",
      });
    }
    if (error.status === 422) {
      return pickLocalized(language, {
        te: "దయచేసి సరైన వివరాలను నమోదు చేయండి.",
        hi: "कृपया सही विवरण दर्ज करें।",
        en: "Please check the entered details and try again.",
      });
    }
    if (error.status === 429) {
      return pickLocalized(language, {
        te: "చాలాసార్లు ప్రయత్నించారు. కొద్దిసేపు ఆగి మళ్లీ ప్రయత్నించండి.",
        hi: "कई बार प्रयास हुआ। थोड़ी देर रुककर फिर कोशिश करें।",
        en: "Too many attempts. Please wait a moment and try again.",
      });
    }
    if (error.status === 503) {
      return pickLocalized(language, {
        te: "ఈ సేవ తాత్కాలికంగా నిలిపివేయబడింది. కొద్దిసేపట్లో మళ్లీ ప్రయత్నించండి.",
        hi: "यह सेवा अस्थायी रूप से रोकी गई है। थोड़ी देर में फिर कोशिश करें।",
        en: "This service is temporarily paused. Please try again shortly.",
      });
    }
    if (error.status >= 500) {
      return getTranslations(language).founderHelp.apiIssue;
    }
    // Unknown statuses can carry raw validation traces or private request paths.
    // Keep status and code on the ApiError for callers, not in founder copy.
    return getTranslations(language).founderHelp.apiIssue;
  }

  const errName =
    error instanceof Error || (typeof DOMException !== "undefined" && error instanceof DOMException)
      ? error.name
      : "";
  const errMsg = error instanceof Error ? error.message.toLowerCase() : "";

  if (errName === "TimeoutError" || errMsg.includes("timed out") || errMsg.includes("timeout")) {
    return pickLocalized(language, {
      te: "నెట్‌వర్క్ నెమ్మదిగా ఉంది. దయచేసి కొద్దిసేపట్లో మళ్లీ ప్రయత్నించండి.",
      hi: "इंटरनेट धीमा है। कृपया थोड़ी देर में फिर से कोशिश करें।",
      en: "The connection timed out. Please retry on a stronger signal.",
    });
  }

  if (errName === "AbortError") {
    return pickLocalized(language, {
      te: "అభ్యర్థన రద్దయింది.",
      hi: "अनुरोध रोक दिया गया।",
      en: "Request was cancelled.",
    });
  }

  if (
    errMsg.includes("failed to fetch") ||
    errMsg.includes("load failed") ||
    errMsg.includes("networkerror") ||
    errMsg.includes("network request failed") ||
    errMsg.includes("fetch")
  ) {
    return pickLocalized(language, {
      te: "ఇంటర్నెట్ అందుబాటులో లేదు. మళ్లీ కనెక్ట్ అయ్యాక స్థితి చూసుకోండి.",
      hi: "इंटरनेट नहीं है। दोबारा जुड़ने पर स्थिति जाँच लें।",
      en: "No connection right now. Check the status when you’re back online.",
    });
  }

  return pickLocalized(language, {
    te: "ఏదో సమస్య వచ్చింది. మళ్లీ ప్రయత్నించండి.",
    hi: "कुछ समस्या हुई। कृपया फिर कोशिश करें।",
    en: "Something went wrong. Please try again.",
  });
}
