import { describe, expect, it } from "vitest";

import { interpretUtterance, isExplicitVoiceStopCommand, validateServerDraftAgainstUtterance } from "../voice/interpret";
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

  it("recognizes Roman negative replies without a provider projection or a missing-draft edit, without treating bare denial as an explicit discard", () => {
    for(const [language,utterance] of [["te","kadhu"],["te","kaadhu"],["te","kadu"],["te","vaddu"],["hi","nahi"],["hi","nahin"]] as const){
      expect(interpretUtterance(utterance,{language,hasActiveDraft:true})).toEqual({type:"stop_cancel"});
      expect(isExplicitVoiceStopCommand(utterance)).toBe(false);
      expect(interpretUtterance(utterance,{language,hasActiveDraft:false})).toEqual({type:"review_required"});
    }
    for(const [language,utterance] of [["te","save vaddu"],["te","save cheyoddhu"],["hi","save mat karo"],["hi","mat likho"],["hi","nahi save karo"]] as const){
      expect(interpretUtterance(utterance,{language,hasActiveDraft:true})).toEqual({type:"stop_cancel"});
      expect(isExplicitVoiceStopCommand(utterance)).toBe(false);
      expect(interpretUtterance(utterance,{language,hasActiveDraft:false})).toEqual({type:"review_required"});
    }
    for(const [language,utterance] of [["te","aapu"],["te","aapandi"],["hi","ruko"],["hi","band karo"]] as const){
      expect(interpretUtterance(utterance,{language,hasActiveDraft:true})).toEqual({type:"stop_cancel"});
      expect(isExplicitVoiceStopCommand(utterance)).toBe(true);
      expect(interpretUtterance(utterance,{language,hasActiveDraft:false}).type).toBe("review_required");
    }
    expect(interpretUtterance("avunu",{language:"te",hasActiveDraft:true})).toEqual({type:"confirm"});
  });

  it("Roman numeric correction preserves the new amount and leaves the item's name unchanged; denial alone cannot create money", () => {
    for(const [language,utterance,amountInr] of [["te","kadhu, 120","120"],["te","kaadhu ౧౭.౨౫","17.25"],["te","150 kadhu 120","120"],["hi","nahin, 120","120"],["hi","१५० nahi १२.५०","12.5"]] as const){
      expect(interpretUtterance(utterance,{language,hasActiveDraft:true})).toEqual({type:"correction",amountInr});
      expect(interpretUtterance(utterance,{language,hasActiveDraft:false})).toEqual({type:"review_required"});
    }
    for(const [language,utterance] of [["te","120 kadhu"],["te","kadhu 120 to 150"],["te","kadhu -120"],["te","kadhu, 120.123"],["hi","₹1200 nahin"],["hi","nahi save 120"],["hi","nahi loan 120"]] as const){
      expect(interpretUtterance(utterance,{language,hasActiveDraft:true})).toEqual({type:"review_required"});
      expect(interpretUtterance(utterance,{language,hasActiveDraft:false})).toEqual({type:"review_required"});
    }
  });

  it("amount-bearing negative instructions and native/English possession denial never create or edit a draft",()=>{
    for(const [language,utterance] of [
      ["hi","mat likho 500 kharch"],["te","120 save cheyoddu"],["hi","save mat karo 120"],
      ["hi","500 mat likho"],["te","500 aapu"],["hi","ruko 500"],
      ["en","I don't have ₹1200"],["en","I do not have ₹1200"],["en","1200 not paid"],["en","not 1200"],
      ["hi","मेरे पास ₹1200 नहीं हैं"],["hi","₹1200 नहीं"],["te","₹1200 కాదు"],
      ["te","నా దగ్గర ₹1200 లేదు"],["te","Naaku 1200 leedu"],
      ["hi","नहीं, दो सौ खर्च"],["te","కాదు, నూట యాభై ఖర్చు"],["en","no, one hundred loan"],
      ["hi","नहीं, दो तीन"],["te","కాదు, నూట యాభై రెండు"],
      ["en","no, zero hundred"],["en","no, zero thousand"],["en","no, zero hundred twenty"],
      ["en","no, zero thousand twenty"],["hi","नहीं, शून्य सौ"],["en","no, thousand hundred"],
      ["en","not150,120"],["en","not150"],["en","no120"],["en","120not"],["en","don't120"],
      ["te","kadhu120"],["te","120kadhu"],["te","120vaddu"],["te","120ledhu"],
      ["te","150kadhu120"],["hi","nahi120"],["hi","120nahin"],["hi","nahin₹१२०"],
      ["te","500aapu"],["te","aapu500"],["hi","500mat likho"],["en","stop500"],
    ] as const)for(const hasActiveDraft of [true,false]){
      expect(["stop_cancel","review_required"]).toContain(interpretUtterance(utterance,{language,hasActiveDraft}).type);
      expect(isExplicitVoiceStopCommand(utterance)).toBe(false);
    }
    for(const [language,utterance,amountInr] of [["en","no, 120","120"],["en","not 150, 120","120"],
      ["en","no, one hundred twenty","120"],["te","కాదు, నూట ఇరవై","120"],["te","150 కాదు 120","120"],
      ["hi","नहीं, दो सौ","200"],["hi","नहीं, डेढ़ सौ","150"],["hi","150 नहीं 120","120"]] as const){
      expect(interpretUtterance(utterance,{language,hasActiveDraft:true})).toEqual({type:"correction",amountInr});
      expect(interpretUtterance(utterance,{language,hasActiveDraft:false})).toEqual({type:"review_required"});
    }
    for(const [language,utterance] of [["en","no"],["hi","नहीं"],["te","కాదు"],["en","stop"],["te","ఆపు"],["hi","रुको"]] as const)
      expect(["stop_cancel","review_required"]).toContain(interpretUtterance(utterance,{language,hasActiveDraft:false}).type);
    for(const utterance of ["milk 120","notebook 120","noodle 120"])
      expect(interpretUtterance(utterance,{language:"en",hasActiveDraft:false})).toMatchObject({type:"create_entry",amountInr:"120"});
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

  it.each([
    ["hi","३0౦0"], ["te","౩౦౦०"], ["hi","३,०००.25"],
    ["en","no, १20"], ["te","కాదు, ౧20"], ["hi","milk १,२००.00"],
    ["en","milk ٣00"], ["en","not १५०, १20"],
  ] as const)("holds mixed/unsupported digits %s %s before creating or editing a draft", (language,utterance) => {
    for (const hasActiveDraft of [false,true]) {
      expect(interpretUtterance(utterance,{language,hasActiveDraft})).toEqual({type:"review_required"});
    }
  });

  it.each([
    ["hi","नहीं, १२०","120"], ["te","కాదు, ౧౨౦","120"],
    ["en","not 150, १२०","120"], ["te","150 కాదు ౧౨౦","120"],
  ] as const)("keeps separate exact numeral tokens and valid native corrections %s %s", (language,utterance,amountInr) => {
    expect(interpretUtterance(utterance,{language,hasActiveDraft:true})).toEqual({type:"correction",amountInr});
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

  it("rejects mixed raw transcript or projected amount before a server draft is admitted", () => {
    const expected = {valid:false,reason:"ambiguous_digit_script"};
    expect(validateServerDraftAgainstUtterance([{amount_inr:"120.00"}],"milk १20","hi")).toEqual(expected);
    expect(validateServerDraftAgainstUtterance([{amount_inr:"౧20"}],"milk 120","te")).toEqual(expected);
    expect(validateServerDraftAgainstUtterance([{amount_inr:"१२०.००"}],"milk १२०","hi").valid).toBe(true);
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
