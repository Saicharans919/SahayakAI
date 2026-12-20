import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import FounderCanvasView from "./index";
import type { CanvasLocale } from "./model";

afterEach(cleanup);

const samples: ReadonlyArray<readonly [CanvasLocale, string, RegExp]> = [
  ["te", "  ఈ మండీలో ఇవాళ ఎండిన మొక్కజొన్న గింజల కిలోకి ఎంత చెల్లిస్తున్నారు?  ",
    /అమ్మకాలు జరిగిన తేదీ.*రిపోర్ట్ పెట్టిన తేదీ కాదు/u],
  ["hi", "  आज का भाव क्या है, ताज़े भुट्टे का प्रति किलो?  ",
    /सौदे की तारीख.*रिपोर्ट डालने की तारीख नहीं/u],
  ["en", "  What are current wholesale prices for dry maize per quintal at the market?  ",
    /date trading took place.*not the date the report was posted/u],
];
const get = (part: string) => screen.getByTestId("founder-canvas-" + part);
const query = (part: string) => screen.queryByTestId("founder-canvas-" + part);
const click = (part: string) => fireEvent.click(get(part));

test("market sellers check the trading date, not the report posting date", () => {
  const missingDistinctions: string[] = [];
  for (const [locale, question, distinction] of samples) {
    render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={() => {}} />);
    click("adult"); click("begin"); click("question-open");
    fireEvent.change(get("question-input"), { target: { value: question } });
    click("question-check");
    const result = get("question-result");
    expect(result).toHaveAttribute("data-kind", "localPriceUnavailable");
    function noPriceOrNavigation() {
      expect(get("question-accepted").textContent).toBe(question);
      expect(result).not.toHaveTextContent(/[₹\p{Nd}]/u);
      expect(result.querySelector("a, [data-paise], [data-practice]")).toBeNull();
      for (const part of ["question-follow", "trial", "written-quote-panel", "estimate-result"]) {
        expect(query(part)).not.toBeInTheDocument();
      }
    }
    const checklistId = "question-price-sell-checklist";
    expect(query(checklistId)).not.toBeInTheDocument();
    for (const role of ["buy", "sell", "unsure"]) {
      expect(get("question-price-" + role)).not.toBeChecked();
    }
    noPriceOrNavigation();

    click("question-price-buy");
    // No idea was entered: Buy retains its usual prerequisite, never the seller hint.
    expect(get("question-prerequisite")).toBeVisible();
    expect(query(checklistId)).not.toBeInTheDocument();
    noPriceOrNavigation();

    click("question-price-unsure");
    expect(get("question-price-unsure-note")).toBeVisible();
    expect(query(checklistId)).not.toBeInTheDocument();
    noPriceOrNavigation();

    click("question-price-sell");
    const items = within(get(checklistId)).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(get(checklistId).querySelector("input, a, button")).toBeNull();
    noPriceOrNavigation();
    const marketLine = items[0].textContent ?? "";
    if (!distinction.test(marketLine)) missingDistinctions.push(locale + ": " + marketLine);

    click("question-price-unsure");
    expect(query(checklistId)).not.toBeInTheDocument();
    noPriceOrNavigation();
    cleanup();
  }
  // Sole controlled red check on the original wording; all existing guards above must pass.
  expect(missingDistinctions).toEqual([]);
});
