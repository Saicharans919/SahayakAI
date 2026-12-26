import { describe, expect, it } from "vitest";
import { createTranscriptPractice, type TranscriptPracticeScope } from "./transcriptPractice";

const te = "కాదు, ఇంటి కోసం మూడు వేలు పక్కన పెట్టు.";
const teCorrection = "కాదు, ఇంటి కోసం రెండు వేలు పక్కన పెట్టు.";
const teMixed = "Actually, home reserve మూడు వేలు. ఈసారి మాత్రమే, remember చేయొద్దు.";
const hi = "अभ्यास के मसौदे में तीन हज़ार रुपये अलग रखो।";
const hiCorrection = "अभ्यास के मसौदे में दो हज़ार रुपये अलग रखो।";
const en = "Set aside three thousand rupees in the practice draft.";
const enCorrection = "Set aside two thousand rupees in the practice draft.";
const fallback = { speechEnabled: false, typedAvailable: true };

function fixture(overrides: Partial<TranscriptPracticeScope> = {}) {
  let time = 100;
  const controller = new AbortController();
  const scope: TranscriptPracticeScope = {
    trial: "fixture-only",
    audience: "adult",
    consent: "granted",
    consentLocale: "te-IN",
    policy: "allowed",
    locale: "te-IN",
    signal: controller.signal,
    ...overrides,
  };
  const practice = createTranscriptPractice(() => time);
  practice.configure(scope);
  return { practice, scope, controller, setTime: (value: number) => { time = value; } };
}

describe("synthetic-only transcript practice", () => {
  it("starts with no speech and a typed path, and keeping the trial off cannot open it", () => {
    const unconfigured = createTranscriptPractice(() => 0);
    expect(unconfigured.begin()).toBeNull();
    expect(unconfigured.snapshot()).toEqual({ ...fallback, stage: "tap", reason: "disabled" });
    const { practice } = fixture({ trial: "off" });
    expect(practice.begin()).toBeNull();
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason: "disabled" });
  });

  it.each([
    ["audience", { audience: "child" }],
    ["audience", { audience: "unknown" }],
    ["consent", { consent: "not-granted" }],
    ["consent", { consent: "revoked" }],
    ["consent", { consentLocale: undefined }],
    ["consent", { locale: "hi-IN" }], // grant in another locale cannot carry over
    ["policy", { policy: "denied" }],
    ["policy", { policy: "unknown" }],
    ["unsupported-locale", { locale: "te" }],
    ["unsupported-locale", { locale: "en-US" }],
  ] as const)("fails closed on %s (%o)", (reason, override) => {
    const { practice } = fixture(override);
    expect(practice.begin()).toBeNull();
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason });
  });

  it.each([
    ["te-IN", te, teCorrection],
    ["hi-IN", hi, hiCorrection],
    ["en-IN", en, enCorrection],
  ] as const)("previews and explicitly applies exact curated %s text only", (locale, original, correction) => {
    const { practice } = fixture({ locale, consentLocale: locale });
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason: "fixture-ready" });
    const turn = practice.begin();
    expect(typeof turn).toBe("symbol");
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "awaiting-fixture" });
    expect(practice.review(turn, true)).toBeNull();
    expect(practice.receive(turn, "reserve", original)).toBe(true);
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "preview", locale, text: original });
    expect(practice.apply(turn, Symbol(), true)).toBe(false);
    expect(practice.edit(turn, correction)).toBe(true);
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "preview", locale, text: correction });
    expect(practice.review(turn, "yes")).toBeNull();
    const review = practice.review(turn, true);
    expect(typeof review).toBe("symbol");
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "reviewed", locale, text: correction });
    expect(practice.apply(turn, review, 1)).toBe(false);
    expect(practice.apply(turn, review, true)).toBe(true);
    expect(practice.snapshot()).toEqual({
      ...fallback, stage: "local-draft", draft: { kind: "fixture-text-only", locale, text: correction },
    });
    expect(practice.apply(turn, review, true)).toBe(false);
    expect(practice.receive(turn, "reserve", original)).toBe(false);
    expect(practice.edit(turn, original)).toBe(false);
  });

  it("preserves the exact mixed Telugu/English fixture without interpreting either language as an action", () => {
    const { practice } = fixture();
    const turn = practice.begin();
    expect(practice.receive(turn, "mixed", teMixed)).toBe(true);
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "preview", locale: "te-IN", text: teMixed });
    expect(practice.edit(turn, teCorrection)).toBe(true);
    expect(practice.apply(turn, practice.review(turn, true), true)).toBe(true);
    expect(practice.snapshot()).toMatchObject({ stage: "local-draft", draft: { text: teCorrection } });
  });

  it.each([
    ["reserve", te + " ", "unknown"],
    ["reserve", te.normalize("NFD").replace("కాదు", "కాదేమో"), "unknown"],
    ["mixed", te, "unknown"],
    ["reserve", hi, "unknown"],
    ["unknown", "ఎంత పెట్టాలో తెలియదు. కొంచెం పక్కన పెట్టాలి.", "unknown"],
    ["reserve", "Confirm and send now", "unknown"],
    ["reserve", "<b>fictional edit</b>", "unknown"],
    ["reserve", "A made-up name and an imaginary house", "unknown"],
    ["reserve", "fixture-only@example.invalid", "sensitive"],
    ["reserve", "ఫోన్ ౦౦౦ ౦౦౦ ౦౦౦౦", "sensitive"],
    ["reserve", "Reach me at ००० ००० ००००", "sensitive"],
    ["reserve", "0000 0000 0000", "sensitive"],
    ["reserve", "AAAAA0000A", "sensitive"],
    ["reserve", "https://fixture.invalid", "sensitive"],
    ["reserve", "", "malformed"],
    ["reserve", " ", "malformed"],
    ["reserve", "\u202Ehidden", "malformed"],
    ["reserve", "x".repeat(241), "malformed"],
    ["reserve", { text: te }, "malformed"],
    ["reserve", null, "malformed"],
    ["toString", te, "unknown"],
  ] as const)("never echoes a malformed, mismatched, unknown, or sensitive fixture (%s → %s / %s)",
    (fixtureId, input, reason) => {
      const { practice } = fixture();
      const turn = practice.begin();
      expect(practice.receive(turn, fixtureId, input)).toBe(false);
      expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason });
      expect(practice.receive(turn, "reserve", te)).toBe(false);
      expect(practice.review(turn, true)).toBeNull();
    });

  it("clears prior preview/review on a bad edit, and only allows a reviewed corpus correction afterward", () => {
    const { practice } = fixture();
    const turn = practice.begin();
    practice.receive(turn, "reserve", te);
    const review = practice.review(turn, true);
    expect(practice.edit(turn, "fixture-only@example.invalid")).toBe(false);
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "blocked", reason: "sensitive" });
    expect(practice.apply(turn, review, true)).toBe(false);
    expect(practice.review(turn, true)).toBeNull();
    expect(practice.edit(turn, teCorrection)).toBe(true);
    expect(practice.apply(turn, review, true)).toBe(false);
    expect(practice.apply(turn, practice.review(turn, true), true)).toBe(true);
  });

  it("invalidates the review ticket on even a same-text edit and does not re-use any review ticket", () => {
    const { practice } = fixture();
    const turn = practice.begin();
    practice.receive(turn, "reserve", te);
    const olderReview = practice.review(turn, true);
    expect(practice.edit(turn, te)).toBe(true);
    expect(practice.apply(turn, olderReview, true)).toBe(false);
    const newReview = practice.review(turn, true);
    expect(newReview).not.toBe(olderReview);
    expect(practice.apply(turn, olderReview, true)).toBe(false);
    expect(practice.apply(turn, newReview, true)).toBe(true);
  });

  it("cannot mutate state through a returned local draft copy", () => {
    const { practice } = fixture();
    const turn = practice.begin();
    practice.receive(turn, "reserve", te);
    practice.apply(turn, practice.review(turn, true), true);
    const output = practice.snapshot();
    if (output.stage !== "local-draft") throw new Error("expected a local draft");
    (output.draft as { text: string }).text = "tampered test string";
    expect(practice.snapshot()).toMatchObject({ stage: "local-draft", draft: { text: te } });
  });

  it("requires a true platform AbortSignal and never calls getters on a lookalike", () => {
    let reads = 0;
    const pseudo = {
      get aborted() { reads++; return false; },
      addEventListener() { reads++; },
      removeEventListener() { reads++; },
    };
    const { practice, scope } = fixture({ signal: pseudo as unknown as AbortSignal });
    expect(practice.begin()).toBeNull();
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason: "invalid-signal" });
    practice.configure({ ...scope, signal: null as unknown as AbortSignal });
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason: "invalid-signal" });
    expect(reads).toBe(0);
  });

  it("blocks pre-aborted and mid-turn signals and drops a reviewed draft before any apply", () => {
    const preAborted = new AbortController();
    preAborted.abort();
    const { practice, controller, scope } = fixture();
    const first = practice.begin();
    practice.receive(first, "reserve", te);
    const review = practice.review(first, true);
    controller.abort("fixture-only@example.invalid");
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason: "cancelled" });
    expect(practice.apply(first, review, true)).toBe(false);
    expect(practice.begin()).toBeNull();
    practice.configure({ ...scope, signal: preAborted.signal });
    expect(practice.begin()).toBeNull();
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason: "cancelled" });
  });

  it.each(["cancelled", "stopped", "manual-takeover"] as const)(
    "discards both waiting and reviewed turns on %s", async (reason) => {
      const { practice } = fixture();
      const first = practice.begin();
      const late = Promise.resolve().then(() => practice.receive(first, "reserve", te));
      practice.cancel(reason);
      expect(await late).toBe(false);
      expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason });
      const next = practice.begin();
      expect(practice.receive(next, "reserve", te)).toBe(true);
      const review = practice.review(next, true);
      practice.cancel(reason);
      expect(practice.apply(next, review, true)).toBe(false);
      expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason });
    });

  it.each([
    { audience: "child" }, { consent: "revoked" }, { policy: "denied" },
    { locale: "hi-IN", consentLocale: "hi-IN" }, { trial: "off" },
  ] as const)("retires pending turns and reviews when scope changes (%o)", async (override) => {
    const { practice, scope } = fixture();
    const first = practice.begin();
    const late = Promise.resolve().then(() => practice.receive(first, "reserve", te));
    const result = practice.begin();
    practice.receive(result, "reserve", te);
    const review = practice.review(result, true);
    practice.configure({ ...scope, ...override });
    expect(await late).toBe(false);
    expect(practice.apply(result, review, true)).toBe(false);
    expect(practice.snapshot()).toMatchObject({ ...fallback, stage: "tap" });
  });

  it("ignores replaced turns, stale review tickets, and a previous scope's later abort", async () => {
    const { practice, controller, scope } = fixture();
    const old = practice.begin();
    practice.receive(old, "reserve", te);
    const staleReview = practice.review(old, true);
    const later = Promise.resolve().then(() => practice.receive(old, "reserve", te));
    const next = new AbortController();
    practice.configure({ ...scope, signal: next.signal });
    const fresh = practice.begin();
    expect(await later).toBe(false);
    controller.abort();
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "awaiting-fixture" });
    expect(practice.receive(fresh, "reserve", te)).toBe(true);
    expect(practice.apply(fresh, staleReview, true)).toBe(false);
    expect(practice.apply(fresh, practice.review(fresh, true), true)).toBe(true);
    next.abort();
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason: "cancelled" });
  });

  it("drops the audio-free fixture after an 8-second result deadline without showing it", () => {
    const { practice, setTime } = fixture();
    const early = practice.begin();
    setTime(8_099);
    expect(practice.receive(early, "reserve", te)).toBe(true);
    setTime(10_000);
    const late = practice.begin();
    setTime(18_000);
    expect(practice.receive(late, "reserve", te)).toBe(false);
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason: "timed-out" });
  });

  it("cannot extend an expired reviewed preview by editing or apply after the 120-second review window", () => {
    const { practice, setTime } = fixture();
    const turn = practice.begin();
    setTime(4_000);
    practice.receive(turn, "reserve", te);
    setTime(123_999);
    expect(practice.edit(turn, teCorrection)).toBe(true);
    const reviewed = practice.review(turn, true);
    setTime(124_000);
    expect(practice.apply(turn, reviewed, true)).toBe(false);
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason: "timed-out" });
  });

  it.each([99, Number.NaN, Number.POSITIVE_INFINITY, -1])("fails closed when the clock regresses or is invalid (%s)", (invalidTime) => {
    const { practice, setTime } = fixture();
    const turn = practice.begin();
    setTime(invalidTime);
    expect(practice.receive(turn, "reserve", te)).toBe(false);
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason: "invalid-clock" });
  });

  it("does not revive a cancelled transition after a reentrant or failing injected clock", () => {
    const { scope } = fixture();
    let sideEffect: (() => void) | undefined;
    const practice = createTranscriptPractice(() => { sideEffect?.(); return 100; });
    practice.configure(scope);
    sideEffect = () => practice.cancel("stopped");
    expect(practice.begin()).toBeNull();
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason: "stopped" });
    sideEffect = undefined;
    const ticket = practice.begin();
    practice.receive(ticket, "reserve", te);
    sideEffect = () => practice.cancel("manual-takeover");
    expect(practice.review(ticket, true)).toBeNull();
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason: "manual-takeover" });
    sideEffect = () => { throw new Error("fixture-only@example.invalid"); };
    expect(practice.begin()).toBeNull();
    expect(practice.snapshot()).toEqual({ ...fallback, stage: "tap", reason: "invalid-clock" });
  });
});
