import { describe, expect, it } from "vitest";

import { normalizeDigits, parseCorrectedAmount, parseSpokenAmount } from "../voice/amounts";

describe("SpokenAmounts — Telugu, Hindi, English & Indic digits (M5)", () => {
  it("normalizes Telugu and Devanagari digits to ASCII", () => {
    expect(normalizeDigits("₹౧౨౦")).toBe("₹120");
    expect(normalizeDigits("₹१५०")).toBe("₹150");
    expect(normalizeDigits("१२०")).toBe("120");
  });

  it("parses numeric and currency strings across scripts", () => {
    expect(parseSpokenAmount("₹120", "en")).toBe(120);
    expect(parseSpokenAmount("౧౨౦", "te")).toBe(120);
    expect(parseSpokenAmount("१२०", "hi")).toBe(120);
    expect(parseSpokenAmount("₹1,500", "en")).toBe(1500);
    expect(parseSpokenAmount("120.50", "en")).toBe(120.5);
  });

  it("parses Telugu spoken number words", () => {
    expect(parseSpokenAmount("నూట యాభై", "te")).toBe(150);
    expect(parseSpokenAmount("పాలు నూట యాభై రూపాయలు", "te")).toBe(150);
    expect(parseSpokenAmount("నూట ఇరవై", "te")).toBe(120);
    expect(parseSpokenAmount("ఆరు వందలు", "te")).toBe(600);
    expect(parseSpokenAmount("ఆరు వందల కూరగాయలు", "te")).toBe(600);
    expect(parseSpokenAmount("రెండు వందల యాభై", "te")).toBe(250);
    expect(parseSpokenAmount("వెయ్యిన్నర", "te")).toBe(1500);
  });

  it("parses Hindi spoken number words including Indian fractions", () => {
    expect(parseSpokenAmount("डेढ़ सौ", "hi")).toBe(150);
    expect(parseSpokenAmount("एक सौ पचास", "hi")).toBe(150);
    expect(parseSpokenAmount("दूध एक सौ पचास रुपये", "hi")).toBe(150);
    expect(parseSpokenAmount("एक सौ बीस", "hi")).toBe(120);
    expect(parseSpokenAmount("ढाई सौ", "hi")).toBe(250);
    expect(parseSpokenAmount("सवा सौ", "hi")).toBe(125);
    expect(parseSpokenAmount("छह सौ", "hi")).toBe(600);
    expect(parseSpokenAmount("डेढ़ हजार", "hi")).toBe(1500);
  });

  it("parses English spoken number words including shorthand", () => {
    expect(parseSpokenAmount("one fifty", "en")).toBe(150);
    expect(parseSpokenAmount("one hundred twenty", "en")).toBe(120);
    expect(parseSpokenAmount("six hundred", "en")).toBe(600);
    expect(parseSpokenAmount("two thousand five hundred", "en")).toBe(2500);
  });

  it("extracts the corrected value in correction utterances", () => {
    expect(parseCorrectedAmount("not 150, 120", "en")).toBe(120);
    expect(parseCorrectedAmount("కాదు, నూట ఇరవై", "te")).toBe(120);
    expect(parseCorrectedAmount("नहीं, एक सौ बीस", "hi")).toBe(120);
  });
});


it.each(["३0౦0","౩౦౦०","३,०००.25","no, १20","కాదు, ౧20"])("does not flatten ambiguous numeric tokens: %s", raw => {
  expect(parseSpokenAmount(raw)).toBeNull();
  expect(parseCorrectedAmount(raw)).toBeNull();
});
