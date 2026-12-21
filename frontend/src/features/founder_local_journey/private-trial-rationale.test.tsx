import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { CanvasLocale } from "../founder_canvas/model";
import FounderLocalJourney from "./index";
import { privateTrialCopy } from "./private-trial-rationale-copy";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const get = (part: string) => screen.getByTestId("local-founder-" + part);
const find = (part: string) => screen.queryByTestId("local-founder-" + part);
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const locales: CanvasLocale[] = ["te", "hi", "en"];

function disclose(part: string) {
  const details = get(part) as HTMLDetailsElement;
  if (!details.open) fireEvent.click(details.querySelector("summary")!);
}

function enterOffer(tool: "available" | "unavailable" | "unsure" | null, withBuyer = true,
  offer = "Fictional backpack strap repair marker 821") {
  click("adult");
  click("mode-operate");
  write("offer", offer);
  write("unit", "strap");
  write("quantity", "2");
  write("availableMinutes", "60");
  write("minutesPerUnit", "15");
  for (const key of ["work", "sell", "deliver"]) write(key, "Fictional " + key + " marker 571");
  click("source-not-applicable");
  click("cash-estimate");
  write("unitCost", "73.25");
  write("businessCash", "151.57");
  click("terms-noOther");
  if (tool) {
    disclose("resource-section");
    click("resource-" + tool);
  }
  if (withBuyer) {
    click("buyer-open");
    click("buyer-observed");
    click("buyer-existingWorkaround");
    click("buyer-review");
  }
}

test.each(locales)("%s: paper rationale changes with reported tool readiness, not the buyer source or money", locale => {
  const outbound = vi.fn();
  vi.stubGlobal("fetch", outbound);
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  enterOffer("available");
  const c = privateTrialCopy[locale];
  expect(find("private-trial-rationale")).not.toBeInTheDocument();
  click("review-offer");
  disclose("private-trial-rationale");
  expect(get("private-trial-rationale").querySelector("summary")).toHaveTextContent(c.open);
  expect(get("private-trial-reason")).toHaveTextContent(c.reasons.availableWithWorkaround);
  expect(get("private-trial-next")).toHaveTextContent(c.steps.compareWorkaround);
  expect(get("private-trial-rationale").outerHTML).not.toMatch(/821|571|73.25|151.57/);
  expect(get("private-trial-rationale").querySelector("input,textarea,button,a")).toBeNull();
  expect(get("buyer-result")).toHaveAttribute("data-source-status", "notDemandEvidence");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "assumption");
  expect(get("begin-practice")).toBeVisible();

  click("edit");
  expect(find("private-trial-rationale")).not.toBeInTheDocument();
  disclose("resource-section");
  click("resource-unavailable");
  click("buyer-review");
  click("review-offer");
  disclose("private-trial-rationale");
  expect(get("private-trial-reason")).toHaveTextContent(c.reasons.toolUnavailable);
  expect(get("private-trial-next")).toHaveTextContent(c.steps.planWithoutTool);
  expect(get("buyer-result")).toHaveAttribute("data-source-status", "notDemandEvidence");
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "assumption");
  expect(find("begin-practice")).not.toBeInTheDocument();
  expect(outbound).not.toHaveBeenCalled();
  expect(setItem).not.toHaveBeenCalled();
});

test("Hide unmounts private rationale and edit/undo never restores the old open disclosure", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterOffer("unsure");
  click("review-offer");
  disclose("private-trial-rationale");
  const previous = get("private-trial-rationale");
  expect(previous).toHaveAttribute("open");
  expect(get("private-trial-reason")).toHaveTextContent(privateTrialCopy.en.reasons.toolUnsure);
  click("amounts-visibility");
  expect(find("private-trial-rationale")).not.toBeInTheDocument();
  expect(get("route").outerHTML).not.toContain("Fictional backpack strap repair marker 821");
  expect(get("route").outerHTML).not.toContain(privateTrialCopy.en.steps.planWithoutTool);
  click("amounts-visibility");
  const refreshed = get("private-trial-rationale");
  expect(refreshed).not.toBe(previous);
  expect(refreshed).not.toHaveAttribute("open");
  click("edit");
  disclose("resource-section");
  click("resource-available");
  click("resource-unsure");
  click("buyer-review");
  click("review-offer");
  expect(get("private-trial-rationale")).not.toHaveAttribute("open");
  disclose("private-trial-rationale");
  expect(get("private-trial-next")).toHaveTextContent(privateTrialCopy.en.steps.planWithoutTool);
});

test("skipping the optional tool and buyer basis leaves the existing reviewed workflow alone", () => {
  render(<FounderLocalJourney initialLocale="en" onExit={() => {}} />);
  enterOffer(null, false);
  click("review-offer");
  expect(find("private-trial-rationale")).not.toBeInTheDocument();
  expect(get("scenario-cash")).toHaveAttribute("data-cash-state", "assumption");
  click("begin-practice");
  expect(get("handover-handedOver")).toBeVisible();
});

test.each(locales)("%s: a helper-only exercise is not recast as trouble with a specific tool", locale => {
  render(<FounderLocalJourney initialLocale={locale} onExit={() => {}} />);
  const helperOnly = "Fictional basket carry with help from one person";
  const helpWord = { en: "help", te: "సాయం", hi: "मदद" }[locale];
  enterOffer("unavailable", false, helperOnly);
  click("review-offer");
  disclose("private-trial-rationale");
  expect(get("private-trial-reason")).toHaveTextContent(helpWord);
  expect(get("private-trial-next")).toHaveTextContent(helpWord);
  expect(get("private-trial-rationale")).not.toHaveTextContent(helperOnly);
  expect(find("begin-practice")).not.toBeInTheDocument();
  click("edit");
  disclose("resource-section");
  click("resource-unsure");
  click("review-offer");
  disclose("private-trial-rationale");
  expect(get("private-trial-reason")).toHaveTextContent(helpWord);
  expect(get("private-trial-next")).toHaveTextContent(helpWord);
});
