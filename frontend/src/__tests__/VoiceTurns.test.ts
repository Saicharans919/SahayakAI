import { describe, expect, it } from "vitest";

import { interpretUtterance, validateServerDraftAgainstUtterance } from "../voice/interpret";
import { INITIAL_VOICE_TURN_STATE, voiceTurnReducer } from "../voice/turnReducer";
import { downsampleBuffer, encodePcm16Wav, isValidWavHeader } from "../voice/wav";

describe("VoiceTurns — intent interpretation, reducer & WAV encoding (M5)", () => {
  it("parses create_entry, correction, confirm, and stop/cancel across te/hi/en", () => {
    // Telugu flow: పాలు నూట యాభై -> కాదు, నూట ఇరవై -> అవును, రాయి
    expect(
      interpretUtterance("పాలు నూట యాభై", { language: "te", hasActiveDraft: false }),
    ).toMatchObject({
      type: "create_entry",
      kind: "expense",
      amountInr: "150",
    });

    expect(
      interpretUtterance("కాదు, నూట ఇరవై", { language: "te", hasActiveDraft: true }),
    ).toMatchObject({
      type: "correction",
      amountInr: "120",
    });

    expect(
      interpretUtterance("అవును, రాయి", { language: "te", hasActiveDraft: true }),
    ).toEqual({ type: "confirm" });

    // Hindi flow: दूध डेढ़ सौ -> नहीं, एक सौ बीस -> हाँ, लिखो
    expect(
      interpretUtterance("दूध डेढ़ सौ", { language: "hi", hasActiveDraft: false }),
    ).toMatchObject({
      type: "create_entry",
      kind: "expense",
      amountInr: "150",
    });

    expect(
      interpretUtterance("नहीं, एक सौ बीस", { language: "hi", hasActiveDraft: true }),
    ).toMatchObject({
      type: "correction",
      amountInr: "120",
    });

    expect(
      interpretUtterance("हाँ, लिखो", { language: "hi", hasActiveDraft: true }),
    ).toEqual({ type: "confirm" });

    // English flow: no, 120 must be correction (NOT cancel!)
    expect(
      interpretUtterance("no, 120", { language: "en", hasActiveDraft: true }),
    ).toMatchObject({
      type: "correction",
      amountInr: "120",
    });
    expect(
      interpretUtterance("yes, save", { language: "en", hasActiveDraft: true }),
    ).toEqual({ type: "confirm" });
    expect(
      interpretUtterance("stop", { language: "en", hasActiveDraft: true }),
    ).toEqual({ type: "stop_cancel" });
    expect(
      interpretUtterance("రద్దు", { language: "te", hasActiveDraft: true }),
    ).toEqual({ type: "stop_cancel" });
    expect(
      interpretUtterance("रुको", { language: "hi", hasActiveDraft: true }),
    ).toEqual({ type: "stop_cancel" });
  });

  it("handles language switch, help, repeat, and task aliases", () => {
    expect(
      interpretUtterance("switch language to hindi", { language: "en", hasActiveDraft: false }),
    ).toEqual({ type: "switch_language", language: "hi" });
    expect(
      interpretUtterance("help", { language: "en", hasActiveDraft: false }),
    ).toEqual({ type: "help" });
    expect(
      interpretUtterance("repeat", { language: "en", hasActiveDraft: false }),
    ).toEqual({ type: "repeat" });
    expect(
      interpretUtterance("my money", { language: "en", hasActiveDraft: false }),
    ).toEqual({ type: "navigate", view: "f03" });
  });

  it("rejects unexpected ₹100 fallback from POST /v1/compiler/draft", () => {
    const bad = validateServerDraftAgainstUtterance(
      [{ action_type: "expense", amount_inr: "100.00" }],
      "milk and curd for shop",
      "en",
    );
    expect(bad).toEqual({ valid: false, reason: "unexpected_100_fallback" });

    const goodExplicit = validateServerDraftAgainstUtterance(
      [{ action_type: "expense", amount_inr: "100.00" }],
      "bought milk ₹100",
      "en",
    );
    expect(goodExplicit.valid).toBe(true);

    const good120 = validateServerDraftAgainstUtterance(
      [{ action_type: "expense", amount_inr: "120.00" }],
      "bought milk 120 and curd",
      "en",
    );
    expect(good120.valid).toBe(true);
  });

  it("transitions voiceTurnReducer cleanly and resets on PRIVACY_LOCK_RESET", () => {
    let s = voiceTurnReducer(INITIAL_VOICE_TURN_STATE, { type: "REQUEST_CONSENT" });
    expect(s.phase).toBe("consent_needed");
    s = voiceTurnReducer(s, { type: "START_LISTENING" });
    expect(s.phase).toBe("listening");
    s = voiceTurnReducer(s, { type: "SET_TRANSCRIPT", transcript: "milk 150" });
    s = voiceTurnReducer(s, { type: "START_SPEAKING", replyText: "₹150" });
    expect(s.pausedForPlayback).toBe(true);
    s = voiceTurnReducer(s, { type: "PRIVACY_LOCK_RESET" });
    expect(s.open).toBe(false);
    expect(s.transcript).toBe("");
    expect(s.replyText).toBe("");
    expect(s.phase).toBe("idle");
  });

  it("encodes a valid RIFF/WAVE PCM16 buffer after downsampling", () => {
    const input = new Float32Array(4800).fill(0.25);
    const ds = downsampleBuffer(input, 48000, 16000);
    expect(ds.length).toBe(1600);
    const wav = encodePcm16Wav(ds, 16000);
    expect(isValidWavHeader(wav)).toBe(true);
    expect(wav.byteLength).toBe(44 + ds.length * 2);
  });
});
