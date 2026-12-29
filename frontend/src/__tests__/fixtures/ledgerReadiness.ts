import { screen, within } from "@testing-library/react";
import { expect } from "vitest";
import { getTranslations, type Language } from "../../i18n";

type LedgerLocale = Extract<Language, "en" | "te" | "hi">;

// These are the existing F04 ready-empty views, not inferred from the number
// of requests or the first appearance of a lazily mounted card.
const readyEmptyMaterials = {
  en: "No materials with a clear name and unit were found.",
  te: "పేరు, కొలత రెండూ ఉన్న సరుకు కనిపించలేదు.",
  hi: "नाम और माप दोनों वाला सामान नहीं मिला।",
} as const;
const readyEmptyDebt = {
  en: "No records with an amount due were returned.",
  te: "డబ్బు రావాల్సిన లెక్క ఏదీ కనిపించలేదు.",
  hi: "बाकी पैसे वाला कोई रिकॉर्ड नहीं मिला।",
} as const;

export async function waitForNormalLedgerReadCompletion(
  locale: LedgerLocale, readSpy: unknown, ownerToken: string,
) {
  // The caller first checks its own orders-ready condition (empty or fixture
  // order). Wait for each independent ordinary mounted read before taking a
  // no-additional-I/O baseline. Neither lazy preview controls nor the card DOM
  // imply passive effects and their API results have completed.
  const [actions, stock, debt] = await Promise.all([
    screen.findByTestId("plan-repair-card"),
    screen.findByTestId("f04-stock-check"),
    screen.findByTestId("udhaar-tracker-card"),
  ]);
  const ready = await Promise.all([
    within(actions).findByText(getTranslations(locale).flows.f04.noDailyActions),
    within(stock).findByText(readyEmptyMaterials[locale]),
    within(debt).findByText(readyEmptyDebt[locale]),
  ]);
  ready.forEach(element => expect(element).toBeVisible());
  for (const endpoint of ["orders", "daily-actions", "inventory", "debt"]) {
    expect(readSpy).toHaveBeenCalledWith(endpoint, ownerToken);
  }
}
