import type { LocalAsrLocale } from "./localReadiness";

/**
 * Private, in-memory fixture rehearsal. No recognition/capture, clock globals,
 * storage, I/O, command interpretation, numeric conversion or real-action hooks.
 * A host must explicitly configure each scope change and cancel on hide, lock,
 * exit or a manual draft edit. Stopping never resumes a previous turn.
 */
export type TranscriptPracticeScope = Readonly<{
  trial: "fixture-only" | "off";
  audience: "adult" | "child" | "unknown";
  consent: "granted" | "not-granted" | "revoked";
  // Locale tied to the current explicit fixture consent, never inferred.
  consentLocale?: LocalAsrLocale;
  policy: "allowed" | "denied" | "unknown";
  locale: string;
  signal: AbortSignal;
}>;

type CancelReason = "cancelled" | "stopped" | "manual-takeover";
type TextProblem = "malformed" | "sensitive" | "unknown";
type TapReason =
  | CancelReason | TextProblem
  | "disabled" | "fixture-ready" | "audience" | "consent" | "policy"
  | "unsupported-locale" | "invalid-signal" | "timed-out" | "invalid-clock";

type LocalTextDraft = Readonly<{
  kind: "fixture-text-only";
  locale: LocalAsrLocale;
  text: string;
}>;

type PracticeStage =
  | Readonly<{ stage: "tap"; reason: TapReason }>
  | Readonly<{ stage: "awaiting-fixture" }>
  | Readonly<{ stage: "preview" | "reviewed"; text: string; locale: LocalAsrLocale }>
  | Readonly<{ stage: "blocked"; reason: TextProblem }>
  | Readonly<{ stage: "local-draft"; draft: LocalTextDraft }>;

export type TranscriptPracticeSnapshot = PracticeStage & Readonly<{
  speechEnabled: false;
  typedAvailable: true;
}>;

const RESULT_WINDOW_MS = 8_000;
export const transcriptReviewWindowMs = 120_000;
const MAX_TEXT_CODE_UNITS = 240;

// V02/V03-style reserve corrections, with Hindi and English controls. The
// reserve wording is only an example string, not an amount or interpreted intent.
// Corrected variants are deliberately curated: this bench does not retain
// arbitrary text, and a host cannot admit a live transcript by labelling it mock.
const fixtures = {
  "te-IN": {
    reserve: "కాదు, ఇంటి కోసం మూడు వేలు పక్కన పెట్టు.",
    mixed: "Actually, home reserve మూడు వేలు. ఈసారి మాత్రమే, remember చేయొద్దు.",
    correction: "కాదు, ఇంటి కోసం రెండు వేలు పక్కన పెట్టు.",
  },
  "hi-IN": {
    reserve: "अभ्यास के मसौदे में तीन हज़ार रुपये अलग रखो।",
    correction: "अभ्यास के मसौदे में दो हज़ार रुपये अलग रखो।",
  },
  "en-IN": {
    reserve: "Set aside three thousand rupees in the practice draft.",
    correction: "Set aside two thousand rupees in the practice draft.",
  },
} as const;

const isLocale = (value: unknown): value is LocalAsrLocale =>
  value === "te-IN" || value === "hi-IN" || value === "en-IN";

type FixtureBank = Readonly<{
  permits(locale: LocalAsrLocale): boolean;
  receive(locale: LocalAsrLocale, id: unknown): string | undefined;
  canEdit(locale: LocalAsrLocale, value: unknown): boolean;
}>;

const reserveBank: FixtureBank = {
  permits: () => true,
  receive(locale, id) {
    const entries = fixtures[locale];
    return id === "reserve" ? entries.reserve : id === "mixed" && "mixed" in entries ? entries.mixed : undefined;
  },
  canEdit(locale, value) {
    const entries = fixtures[locale];
    return value === entries.reserve || value === entries.correction || ("mixed" in entries && value === entries.mixed);
  },
};

// Fixed, non-financial text from the real Canvas question contract. No bank
// or text source is supplied by a component, service or device.
export const founderQuestionFixture = "నా మొదటి కస్టమర్ ఎలా దొరుకుతారు?";
const founderQuestionBank: FixtureBank = {
  permits: locale => locale === "te-IN",
  receive: (locale, id) => locale === "te-IN" && id === "founder-question" ? founderQuestionFixture : undefined,
  canEdit: () => false,
};

function textProblem(text: unknown): TextProblem | null {
  if (typeof text !== "string" || text.length > MAX_TEXT_CODE_UNITS || !text.trim() ||
    /[\p{Cc}\p{Cf}\p{Cs}]/u.test(text)) return "malformed";
  // A few obvious identifier shapes get a specific reason. This is not
  // comprehensive personal-data detection. All non-corpus text is rejected,
  // including an unmatched name/address that this conservative hint misses.
  if (/[@]|https?:|www\.|\b(?:aadhaar|aadhar|pan\s+(?:card|number)|ifsc|phone|mobile|pin\s*code|otp|upi)\b|आधार|फ़ोन|आधార్|ఆధార్|ఫోన్/iu.test(text) ||
    /(?:\p{Nd}[ .()\-]{0,3}){6}/u.test(text) ||
    /\b[A-Z]{5}[0-9]{4}[A-Z]\b/i.test(text)) return "sensitive";
  return null;
}

function readAbort(signal: unknown): boolean | null {
  // Check the platform's AbortSignal internal brand without invoking a supplied
  // object's getters/methods. Cross-realm signals retain the platform brand.
  try {
    return typeof AbortSignal === "undefined" ? null :
      Object.getOwnPropertyDescriptor(AbortSignal.prototype, "aborted")?.get?.call(signal) ?? null;
  } catch {
    return null;
  }
}

type Scoped = Readonly<{ locale: LocalAsrLocale; signal: AbortSignal }>;
type ActiveStage =
  | { stage: "awaiting-fixture" }
  | { stage: "preview"; text: string }
  | { stage: "reviewed"; text: string; reviewTicket: symbol }
  | { stage: "blocked"; reason: TextProblem }
  | { stage: "local-draft"; draft: LocalTextDraft };
type Turn = {
  ticket: symbol;
  scope: Scoped;
  beganAt: number;
  lastTime: number;
  windowMs: number;
  onAbort: () => void;
  state: ActiveStage;
};

/**
 * Monotonic clock is injected for deterministic fixture tests. Every operation
 * checks scope/abort/elapsed time on access; no background timer or callback
 * consumes late results. Returned snapshots are value copies, not live handles.
 * Any future view must render the preview as plain text or an input value.
 */
function createPractice(now: () => number, bank: FixtureBank) {
  let scope: Scoped | null = null;
  let reason: TapReason = "disabled";
  let turn: Turn | null = null;
  let revision = 0;
  let clockReading = false;

  function clear(nextReason: TapReason) {
    const previous = turn;
    revision += 1;
    turn = null;
    reason = nextReason;
    if (previous) AbortSignal.prototype.removeEventListener.call(previous.scope.signal, "abort", previous.onAbort);
  }

  function time(): number | null {
    if (clockReading) return null;
    clockReading = true;
    try {
      const value = now();
      return Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER ? value : null;
    } catch {
      return null;
    } finally {
      clockReading = false;
    }
  }

  function current(): Turn | null {
    const candidate = turn;
    if (!candidate) return null;
    const value = time();
    // Even an injected clock must not permit reentrant cancellation, changes
    // in scope, or abort to race with a return of the old turn.
    if (turn !== candidate) return null;
    if (readAbort(candidate.scope.signal) !== false) clear("cancelled");
    else if (value === null || value < candidate.lastTime) clear("invalid-clock");
    else if (value - candidate.beganAt >= candidate.windowMs) clear("timed-out");
    else candidate.lastTime = value;
    return turn === candidate ? candidate : null;
  }

  const match = (ticket: unknown) => {
    const active = current();
    return active && active.ticket === ticket ? active : null;
  };

  function configure(next: TranscriptPracticeScope) {
    // Reconfiguration always retires all tickets, even for the same locale.
    clear("disabled");
    scope = null;
    try {
      if (next?.trial !== "fixture-only") return;
      if (next.audience !== "adult") { reason = "audience"; return; }
      if (next.consent !== "granted") { reason = "consent"; return; }
      if (next.policy !== "allowed") { reason = "policy"; return; }
      const { locale, signal } = next;
      if (!isLocale(locale) || !bank.permits(locale)) { reason = "unsupported-locale"; return; }
      if (next.consentLocale !== locale) { reason = "consent"; return; }
      const aborted = readAbort(signal);
      if (aborted === null) { reason = "invalid-signal"; return; }
      if (aborted) { reason = "cancelled"; return; }
      scope = { locale, signal };
      reason = "fixture-ready";
    } catch {
      // No platform/input exception text escapes the rehearsal.
      reason = "disabled";
    }
  }

  function begin(): symbol | null {
    if (!scope) return null;
    clear("fixture-ready");
    const configured = scope;
    const revisionAtStart = revision;
    const value = time();
    if (revisionAtStart !== revision || scope !== configured || turn) return null;
    if (readAbort(configured.signal) !== false) { reason = "cancelled"; return null; }
    if (value === null) { reason = "invalid-clock"; return null; }
    const ticket = Symbol();
    const onAbort = () => { if (turn?.ticket === ticket) clear("cancelled"); };
    turn = {
      ticket, scope: configured, beganAt: value, lastTime: value,
      windowMs: RESULT_WINDOW_MS, onAbort, state: { stage: "awaiting-fixture" },
    };
    AbortSignal.prototype.addEventListener.call(configured.signal, "abort", onAbort, { once: true });
    if (readAbort(configured.signal) !== false) onAbort();
    return turn?.ticket === ticket ? ticket : null;
  }

  function receive(ticket: unknown, id: unknown, transcript: unknown): boolean {
    const active = match(ticket);
    if (!active || active.state.stage !== "awaiting-fixture") return false;
    const expected = bank.receive(active.scope.locale, id);
    const problem = textProblem(transcript) ?? (expected !== undefined && transcript === expected ? null : "unknown");
    if (problem !== null || typeof transcript !== "string") {
      clear(problem ?? "malformed");
      return false;
    }
    active.state = { stage: "preview", text: transcript };
    active.beganAt = active.lastTime;
    active.windowMs = transcriptReviewWindowMs;
    return true;
  }

  function edit(ticket: unknown, transcript: unknown): boolean {
    const active = match(ticket);
    if (!active || active.state.stage === "awaiting-fixture" || active.state.stage === "local-draft") return false;
    const known = bank.canEdit(active.scope.locale, transcript);
    const problem = textProblem(transcript) ?? (known ? null : "unknown");
    if (problem !== null || typeof transcript !== "string") {
      active.state = { stage: "blocked", reason: problem ?? "malformed" };
      return false;
    }
    // Any edit, even re-entering the same value, invalidates earlier review.
    active.state = { stage: "preview", text: transcript };
    return true;
  }

  function review(ticket: unknown, explicitlyReviewed: unknown): symbol | null {
    const active = match(ticket);
    if (explicitlyReviewed !== true || !active || active.state.stage !== "preview") return null;
    const reviewTicket = Symbol();
    active.state = { stage: "reviewed", text: active.state.text, reviewTicket };
    return reviewTicket;
  }

  function apply(ticket: unknown, reviewTicket: unknown, explicitlyApplied: unknown): boolean {
    const active = match(ticket);
    if (explicitlyApplied !== true || !active || active.state.stage !== "reviewed" ||
      active.state.reviewTicket !== reviewTicket) return false;
    active.state = {
      stage: "local-draft",
      draft: { kind: "fixture-text-only", locale: active.scope.locale, text: active.state.text },
    };
    return true;
  }

  function cancel(why: CancelReason = "cancelled") {
    clear(why === "stopped" || why === "manual-takeover" ? why : "cancelled");
  }

  function snapshot(): TranscriptPracticeSnapshot {
    const fallback = { speechEnabled: false, typedAvailable: true } as const;
    const active = current();
    if (!active) return { ...fallback, stage: "tap", reason };
    switch (active.state.stage) {
      case "preview":
      case "reviewed":
        // Never expose a review token via an observable state snapshot.
        return { ...fallback, stage: active.state.stage, locale: active.scope.locale, text: active.state.text };
      case "local-draft":
        return { ...fallback, stage: "local-draft", draft: { ...active.state.draft } };
      default:
        return { ...fallback, ...active.state };
    }
  }

  return { configure, begin, receive, edit, review, apply, cancel, snapshot };
}

export function createTranscriptPractice(now: () => number) {
  return createPractice(now, reserveBank);
}

export function createFounderQuestionPractice(now: () => number) {
  const { configure, begin, receive, review, apply, cancel, snapshot } = createPractice(now, founderQuestionBank);
  return {
    configure, begin, review, apply, cancel, snapshot,
    receiveFinal(ticket: unknown, locale: unknown, final: unknown, text: unknown): boolean {
      // Partial results never reach the bank or become reviewable, even if
      // their text equals the complete fixture.
      return locale === "te-IN" && final === true && receive(ticket, "founder-question", text);
    },
  };
}
