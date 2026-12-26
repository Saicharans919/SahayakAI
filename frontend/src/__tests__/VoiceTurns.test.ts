import { describe, expect, it } from "vitest";

import { interpretUtterance, validateServerDraftAgainstUtterance } from "../voice/interpret";
import { INITIAL_VOICE_TURN_STATE, voiceTurnReducer } from "../voice/turnReducer";

describe("VoiceTurns — intent interpretation & reducer (M5)", () => {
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

  it("requires whole explicit review phrases in English, native and Romanized Telugu/Hindi", () => {
    for (const [language, utterance] of [
      ["en", "yes, save"], ["en", "confirm"], ["te", "అవును, రాయి"], ["te", "avunu save cheyandi"],
      ["te", "సరే, సేవ్ చేయండి"], ["hi", "हाँ, लिखो"], ["hi", "haan save karo"], ["hi", "हाँ, save"],
      ["te", "దీన్ని నమోదు చేయి."], ["hi", "इसे सेव कर दो।"], ["en", "record this"],
    ] as const) {
      expect(interpretUtterance(utterance, { language, hasActiveDraft: true })).toEqual({ type: "confirm" });
    }
    for (const [language, utterance] of [
      ["en", "Can I save this?"], ["en", "How does save work?"], ["en", "She said save"],
      ["en", "'yes, save'"], ["en", "yes maybe"], ["en", "can I save 149?"],
      ["te", "సేవ్ చేయాలా?"], ["te", "అవును అన్నాను"], ["te", "avunu save cheyala?"],
      ["hi", "क्या सेव करूं?"], ["hi", "उसने कहा हाँ"], ["hi", "haan save karu?"],
      ["en", "Can I save 149"], ["hi", "इसे सेव कर दो क्या"],
    ] as const) {
      expect(interpretUtterance(utterance, { language, hasActiveDraft: true })).toEqual({ type: "review_required" });
    }
  });

  it("keeps contextual save negation separate from explicit numeric correction and standalone stop", () => {
    expect(interpretUtterance("Please don't save it yet", { language: "en", hasActiveDraft: true })).toEqual({type:"stop_cancel"});
    expect(interpretUtterance("सेव मत करो।", { language: "hi", hasActiveDraft: true })).toEqual({type:"stop_cancel"});
    expect(interpretUtterance("नहीं, दो सौ", { language: "hi", hasActiveDraft: true })).toMatchObject({type:"correction",amountInr:"200"});
    expect(interpretUtterance("no, 120", { language: "en", hasActiveDraft: true })).toMatchObject({type:"correction",amountInr:"120"});
  });

  it("holds unsupported fractional speech, ranges, mixed precision and lossy digit tokens", () => {
    for (const [language, utterance] of [
      ["te","పేపర్ కోసం పదమూడు రూపాయల డెబ్బై ఐదు పైసలు ఖర్చు"],
      ["te","13 రూపాయల 75 పైసలు"],
      ["te","padamoodu rupayala debbai aidu paisalu"],
      ["hi","तेरह रुपये पचहत्तर पैसे"],
      ["hi","terah rupaye pachhattar paise"],
      ["en","thirteen rupees seventy-five paise"],
      ["en","make it thirteen point seven five"],
      ["hi","नहीं, आधा रुपया"],
      ["hi","डेढ़ रुपया"],
      ["te","సగం రూపాయి"],
      ["en","make it 17.253"],
      ["en","make it ₹.75"],
      ["en","make it 17.25.3"],
      ["en","make it 13,75"],
      ["en","make it 1e2"],
      ["en","13/2 rupees"],
      ["en","between thirteen and fifteen rupees"],
      ["en","₹13.75 to ₹14.25"],
      ["hi","13 से 15"],
      ["te","13 నుండి 15"],
      ["te","13 nundi 15"],
      ["en","no, 1,250.50"],
    ] as const) {
      expect(interpretUtterance(utterance, {language, hasActiveDraft:true}), utterance).toEqual({type:"review_required"});
    }
  });

  it("holds negative and unsupported signed amount syntax without treating ordinary alphabetic hyphens as signs",()=>{
    for (const [language,utterance] of [
      ["en","change amount to -12.50"],["en","change amount to ₹-12.50"],
      ["hi","बदलो −₹१२.५०"],["te","మార్చు -౧౨.౫౦"],
      ["en","make it +12.50"],["en","make it ＋₹12.50"],
      ["en","make it ±12.50"],["en","make it INR - 12.50"],["en","make it ‑12.50"],["en","make it ﹢12.50"],["en","make it （₹12.50）"],
      ["en","make it - Rs. 12.50"],["en","make it (₹12.50)"],
      ["en","make it 12.50−"],["en","change amount to negative twelve rupees"],
      ["en","make it minus 12.50"],["te","మైనస్ ౧౨.౫౦"],
      ["hi","माइनस १२.५०"],["te","mainas 12.50"],["te","minus pannendu rupayalu"],
    ] as const) {
      expect(interpretUtterance(utterance,{language,hasActiveDraft:true}),utterance).toEqual({type:"review_required"});
    }
    expect(interpretUtterance("change amount to 12.50",{language:"en",hasActiveDraft:true})).toMatchObject({type:"correction",amountInr:"12.5"});
    expect(interpretUtterance("milk-powder 12.50",{language:"en",hasActiveDraft:true})).toMatchObject({type:"correction",amountInr:"12.5"});
    expect(interpretUtterance("negative feedback for milk 12.50",{language:"en",hasActiveDraft:false})).toMatchObject({type:"create_entry",amountInr:"12.5"});
  });

  it("retains proven whole speech and exact whole-token decimal corrections",()=>{
    for (const [language,utterance,amount] of [
      ["en","no, 17.25","17.25"],["te","కాదు, ౧౭.౨౫","17.25"],["hi","नहीं, १७.२५","17.25"],
      ["hi","नहीं, दो रुपये","2"],["hi","नहीं, दो सौ","200"],["hi","नहीं, डेढ़ सौ","150"],
      ["te","కాదు, నూట యాభై","150"],["en","no, 150","150"],
    ] as const) {
      expect(interpretUtterance(utterance,{language,hasActiveDraft:true}),utterance).toMatchObject({type:"correction",amountInr:amount});
    }
    expect(interpretUtterance("milk 1,250.50",{language:"en",hasActiveDraft:false})).toMatchObject({type:"create_entry",amountInr:"1250.5"});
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
});
