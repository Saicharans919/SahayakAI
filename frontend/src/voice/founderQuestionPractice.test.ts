import { describe, expect, it } from "vitest";
import { createFounderQuestionPractice, createTranscriptPractice, founderQuestionFixture,
  transcriptReviewWindowMs, type TranscriptPracticeScope } from "./transcriptPractice";

function scope(signal: AbortSignal, override: Partial<TranscriptPracticeScope> = {}): TranscriptPracticeScope {
  return { trial: "fixture-only", audience: "adult", consent: "granted", consentLocale: "te-IN",
    policy: "allowed", locale: "te-IN", signal, ...override };
}
const legacyReserve = "కాదు, ఇంటి కోసం మూడు వేలు పక్కన పెట్టు.";
function sample() {
  let time = 0;
  const engine = createFounderQuestionPractice(() => time);
  const controller = new AbortController();
  engine.configure(scope(controller.signal));
  const turn = engine.begin();
  expect(turn).not.toBeNull();
  return { engine, controller, turn, addTime: (ms: number) => { time += ms; } };
}

describe("Telugu Founder Canvas sample questions", () => {
  it("admits only an explicitly final, matching synthetic question, after review then one explicit apply", () => {
    const { engine, turn } = sample();
    expect(engine.receiveFinal(turn, "te-IN", false, founderQuestionFixture)).toBe(false);
    expect(engine.receiveFinal(turn, "te-IN", "true", founderQuestionFixture)).toBe(false);
    expect(engine.receiveFinal(turn, "hi-IN", true, founderQuestionFixture)).toBe(false);
    expect(engine.snapshot()).toEqual({ stage: "awaiting-fixture", speechEnabled: false, typedAvailable: true });
    expect(engine.review(turn, true)).toBeNull();
    expect(engine.receiveFinal(turn, "te-IN", true, founderQuestionFixture)).toBe(true);
    expect(engine.snapshot()).toMatchObject({ stage: "preview", text: founderQuestionFixture });
    expect(engine.apply(turn, Symbol(), true)).toBe(false);
    expect(engine.review(turn, false)).toBeNull();
    const ticket = engine.review(turn, true);
    expect(ticket).not.toBeNull();
    expect(engine.apply(turn, ticket, false)).toBe(false);
    expect(engine.apply(turn, ticket, true)).toBe(true);
    expect(engine.snapshot()).toMatchObject({
      stage: "local-draft", draft: { kind: "fixture-text-only", text: founderQuestionFixture, locale: "te-IN" },
    });
    expect(engine.apply(turn, ticket, true)).toBe(false);
  });

  it("never echoes a partial prefix, other corpus or unexpected final string", () => {
    for (const unexpected of [legacyReserve, founderQuestionFixture.slice(0, -1),
      founderQuestionFixture + " ", "sample@example.invalid", "", "\u0000"]) {
      const { engine, turn } = sample();
      expect(engine.receiveFinal(turn, "te-IN", true, unexpected)).toBe(false);
      expect(engine.snapshot()).toHaveProperty("stage", "tap");
      expect(engine.snapshot()).not.toHaveProperty("text");
      expect(engine.snapshot()).not.toHaveProperty("draft");
      expect(engine.review(turn, true)).toBeNull();
    }
    const old = createTranscriptPractice(() => 0);
    old.configure(scope(new AbortController().signal));
    expect(old.receive(old.begin(), "founder-question", founderQuestionFixture)).toBe(false);
    expect(old.receive(old.begin(), "reserve", legacyReserve)).toBe(true);
  });

  it("fails closed for other locales, absent consent, children or disabled policy", () => {
    for (const override of [
      { locale: "hi-IN", consentLocale: "hi-IN" }, { trial: "off" }, { audience: "child" },
      { consent: "revoked" }, { policy: "unknown" },
    ] satisfies Partial<TranscriptPracticeScope>[]) {
      const engine = createFounderQuestionPractice(() => 0);
      engine.configure(scope(new AbortController().signal, override));
      expect(engine.begin()).toBeNull();
      expect(engine.snapshot()).toHaveProperty("typedAvailable", true);
    }
  });

  it("retires a callback from an older turn, abort or timeout without reviving review", () => {
    const { engine, controller, turn, addTime } = sample();
    const second = engine.begin();
    expect(engine.receiveFinal(turn, "te-IN", true, founderQuestionFixture)).toBe(false);
    expect(engine.receiveFinal(second, "te-IN", true, founderQuestionFixture)).toBe(true);
    const proof = engine.review(second, true);
    controller.abort();
    expect(engine.apply(second, proof, true)).toBe(false);
    expect(engine.snapshot()).not.toHaveProperty("draft");

    engine.configure(scope(new AbortController().signal));
    const next = engine.begin();
    addTime(8_000);
    expect(engine.receiveFinal(next, "te-IN", true, founderQuestionFixture)).toBe(false);
    expect(engine.snapshot()).toHaveProperty("reason", "timed-out");

    const latest = engine.begin();
    expect(engine.receiveFinal(latest, "te-IN", true, founderQuestionFixture)).toBe(true);
    const latestReview = engine.review(latest, true);
    addTime(transcriptReviewWindowMs);
    expect(engine.apply(latest, latestReview, true)).toBe(false);
    expect(engine.snapshot()).toHaveProperty("reason", "timed-out");
  });
});
