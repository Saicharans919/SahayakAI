import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import FounderLocalJourney from "./index";
import { journeyCopy } from "./copy";
import { handoverRecoveryCopy } from "./handover-recovery-copy";
import type { CanvasLocale } from "../founder_canvas/model";

afterEach(cleanup);
const noop = () => {};
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const type = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const locales: CanvasLocale[] = ["te", "hi", "en"];
const sampleOffer = "Repair a fictional basket on paper";
const openSummary = (part: string) => {
  const summary = get(part).querySelector("summary");
  if (!summary) throw new Error("Expected disclosure summary");
  fireEvent.click(summary);
};
function enterPractice(mode = "operate", cash = "noSpend") {
  click("adult");
  click("mode-" + mode);
  type("offer", sampleOffer);
  type("unit", "basket");
  type("quantity", "2");
  type("availableMinutes", "60");
  type("minutesPerUnit", "20");
  openSummary("scope");
  type("work", "Fictional work area");
  type("sell", "Fictional sale area");
  click("source-not-applicable");
  type("deliver", "Fictional delivery area");
  type("asOf", "2026-01-10");
  click("cash-" + cash);
  if (cash === "estimate") {
    type("unitCost", "5");
    click("terms-noOther");
    type("businessCash", "30");
  }
  click("review-offer");
  click("begin-practice");
}
function missed() {
  click("handover-notHandedOver");
  click("next-receipt");
  expect(get("receipt")).toHaveAttribute("data-reason", "handoverMissed");
}

test.each(locales)("%s: an explicit corrective practice starts blank, without carrying payment or a cost assumption", locale => {
  const c = handoverRecoveryCopy[locale];
  render(<FounderLocalJourney initialLocale={locale} onExit={noop} />);
  enterPractice("operate", "estimate");
  missed();
  const priorCase = Number(get("receipt").getAttribute("data-case-revision"));
  const priorOutcome = Number(get("receipt").getAttribute("data-outcome-revision"));
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "assumption");
  expect(get("rehearsal-outcome")).toHaveTextContent(journeyCopy[locale].handovers.notHandedOver);
  expect(screen.getByRole("button", { name: c.open })).toBe(get("recovery-toggle"));
  click("recovery-toggle");
  expect(get("recovery-toggle")).toHaveAttribute("aria-expanded", "true");
  expect(find("recovery-next")).not.toBeInTheDocument();
  expect(find("recovery-start")).not.toBeInTheDocument();
  for (const cause of ["timing", "instructions", "unknown"]) expect(get("recovery-" + cause)).toHaveAttribute("aria-pressed", "false");

  click("recovery-timing");
  expect(get("recovery-next")).toHaveTextContent(c.steps.timing);
  click("recovery-instructions");
  expect(get("recovery-next")).toHaveTextContent(c.steps.instructions);
  expect(get("recovery-timing")).toHaveAttribute("aria-pressed", "false");
  expect(get("recovery-instructions")).toHaveAttribute("aria-pressed", "true");
  expect(get("receipt")).toHaveAttribute("data-outcome-revision", String(priorOutcome));
  expect(get("rehearsal-outcome")).toHaveTextContent(journeyCopy[locale].handovers.notHandedOver);
  expect(find("handover-unknown")).not.toBeInTheDocument();

  expect(screen.getByRole("button", { name: c.start })).toBe(get("recovery-start"));
  click("recovery-start");
  expect(find("receipt")).not.toBeInTheDocument();
  expect(get("accepted")).toHaveAttribute("data-case-revision", String(priorCase + 1));
  expect(screen.getByRole("heading", { name: journeyCopy[locale].handover })).toHaveFocus();
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "noSpend");
  expect(get("authored-offer")).toHaveTextContent(sampleOffer);
  openSummary("reviewed-scope");
  expect(get("reviewed-work")).toHaveTextContent("Fictional work area");
  expect(get("reviewed-sell")).toHaveTextContent("Fictional sale area");
  expect(get("reviewed-deliver")).toHaveTextContent("Fictional delivery area");
  expect(get("reviewed-source")).toHaveAttribute("data-status", "notApplicable");
  expect(get("reviewed-day")).toHaveTextContent("2026-01-10");
  expect(get("recovery-practice")).toHaveTextContent(c.steps.instructions);
  for (const status of ["unknown", "notHandedOver", "handedOver"])
    expect(get("handover-" + status)).toHaveAttribute("aria-pressed", "false");
  expect(find("payment-digital")).not.toBeInTheDocument();
  click("next-receipt");
  expect(get("neutral-issue")).toBeVisible();
  expect(find("receipt")).not.toBeInTheDocument();
  click("handover-unknown");
  click("next-receipt");
  expect(get("receipt")).toHaveAttribute("data-reason", "handoverUnknown");
  expect(Number(get("receipt").getAttribute("data-outcome-revision"))).toBeGreaterThan(priorOutcome);
  expect(find("recovery-toggle")).not.toBeInTheDocument();
});

test("close and reopen remove the draft choice; unknown can pause without changing the missed outcome", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={noop} />);
  enterPractice();
  missed();
  click("recovery-toggle");
  click("recovery-timing");
  click("recovery-toggle");
  expect(find("recovery-next")).not.toBeInTheDocument();
  click("recovery-toggle");
  expect(find("recovery-start")).not.toBeInTheDocument();
  click("recovery-unknown");
  expect(find("recovery-start")).not.toBeInTheDocument();
  expect(get("recovery-next")).toHaveTextContent(handoverRecoveryCopy.en.steps.unknown);
  click("recovery-pause");
  expect(get("receipt")).toHaveFocus();
  expect(get("receipt")).toHaveAttribute("data-chosen", "pause");
  expect(get("receipt")).toHaveAttribute("data-reason", "handoverMissed");
  expect(find("recovery-toggle")).not.toBeInTheDocument();
  expect(find("handover-unknown")).not.toBeInTheDocument();
});

test("other modes do not get recovery and changing language clears an open recovery", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={noop} />);
  enterPractice("critique");
  missed();
  expect(find("recovery-toggle")).not.toBeInTheDocument();
  click("clear");
  enterPractice();
  missed();
  click("recovery-toggle");
  click("recovery-instructions");
  expect(get("recovery-start")).toBeVisible();
  click("language-te");
  expect(get("route")).toHaveAttribute("lang", "en");
  expect(get("recovery-start")).toBeVisible();
  click("language-switch-clear");
  expect(get("route")).toHaveAttribute("lang", "te");
  expect(get("adult")).toBeVisible();
  expect(find("recovery-start")).not.toBeInTheDocument();
  expect(find("receipt")).not.toBeInTheDocument();
});
