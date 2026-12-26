import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import { ideaReplacementCopy } from "./idea-replacement-copy";
import type { CanvasLocale } from "./model";
import { apiClient } from "../../api/client";
import { LOCKED_STORAGE_KEY, TOKEN_STORAGE_KEY } from "../../app/SessionProvider";

const id = (s: string) => "founder-canvas-" + s;
const get = (s: string) => screen.getByTestId(id(s));
const absent = (s: string) => expect(screen.queryByTestId(id(s))).not.toBeInTheDocument();
const click = (s: string) => fireEvent.click(get(s));
const type = (s: string, value: string) => fireEvent.change(get(s), { target: { value } });
const noop = () => {};
const original = "Fictional paper clasp repair";
const trial = "Show the paper clasp.\nListen before making a second one.";
const candidate = "A fictional cloth mending service";
const originalUnit = "clasp";
const view = (locale: CanvasLocale = "en", hideAmounts = false) => <FounderCanvasView locale={locale} hideAmounts={hideAmounts} onExit={noop} />;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function start() {
  click("adult");
  click("begin");
  type("idea", original);
  click("next-trial");
  type("trial", trial);
  type("unit", originalUnit);
  type("qty", "3");
}

test.each(["en", "te", "hi"] as const)("keeps the exact authored %s trial, unit and quantity when a replacement is declined", locale => {
  render(view(locale));
  start();
  click("edit-idea");
  expect(get("idea")).toHaveValue(original);
  type("idea", original + "s");
  expect(get("idea")).toHaveValue(original + "s");
  expect(get("idea-replacement")).toHaveTextContent(ideaReplacementCopy[locale].detail);
  absent("next-trial");
  absent("question-panel");
  fireEvent.submit(get("idea").closest("form")!);
  expect(get("idea-replacement")).toBeVisible();
  type("idea", original);
  expect(get("idea-replacement-apply")).toBeDisabled();
  click("idea-replacement-keep");
  expect(get("idea-summary").textContent).toBe(original);
  expect(get("trial")).toHaveValue(trial);
  expect(get("unit")).toHaveValue(originalUnit);
  expect(get("qty")).toHaveValue("3");
  absent("idea-replacement");
  absent("question-trial-cue");
});

function reviewBeforeEditing() {
  start();
  click("next-customer");
  type("customer-buyer", "Imagined buyers near a paper stand");
  type("customer-watch", "Where they pause at the clasp");
  type("customer-signal", "A buyer describes the clasp in their own words");
  click("customer-review");
  click("customer-back");
  click("next-operating");
  click("operating-details");
  type("operating-interruption", "No space to show the sample");
  type("operating-response", "Show an alternate place on the paper sketch");
  click("operating-review");
  click("operating-back");
  click("next-cost");
  type("setup", "21");
  type("perUnit", "3");
  click("calculate");
  expect(get("estimate-result")).toBeVisible();
  click("edit-trial");
  click("next-review");
  expect(get("plan-review-signal")).toHaveAttribute("data-status", "reviewed");
  expect(get("plan-review-operating-status")).toHaveAttribute("data-status", "self_reviewed");
}
test("keeps an unchanged reviewed plan on cancel and resets dependent work only on explicit valid replacement", () => {
  render(view());
  reviewBeforeEditing();
  const oldCostState = get("plan-review-cost-status").getAttribute("data-status");
  click("plan-review-edit-idea");
  type("idea", candidate);
  click("idea-replacement-keep");
  expect(get("plan-review-idea").textContent).toBe(original);
  expect(get("plan-review-trial").textContent).toBe(trial);
  expect(get("plan-review-signal")).toHaveAttribute("data-status", "reviewed");
  expect(get("plan-review-operating-status")).toHaveAttribute("data-status", "self_reviewed");
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", oldCostState);
  click("plan-review-edit-idea");
  type("idea", candidate + " sample@example.invalid");
  expect(get("idea")).toHaveValue("");
  expect(get("idea")).toHaveAttribute("aria-invalid", "true");
  expect(get("idea-replacement-apply")).toBeDisabled();
  expect(get("view")).not.toHaveTextContent("sample@example.invalid");
  type("idea", candidate);
  click("idea-replacement-apply");
  absent("idea-replacement");
  absent("question-trial-cue");
  expect(get("idea")).toHaveValue(candidate);
  expect(get("idea")).toHaveFocus();
  click("next-trial");
  expect(get("idea-summary").textContent).toBe(candidate);
  for (const field of ["trial", "qty", "unit"]) expect(get(field)).toHaveValue("");
  absent("estimate-result");
  type("trial", "Sketch one cloth repair on paper");
  click("next-review");
  expect(get("plan-review-signal")).toHaveAttribute("data-status", "not-reviewed");
  expect(get("plan-review-operating-status")).toHaveAttribute("data-status", "notStarted");
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status", "notStarted");
});

test("an accepted Follow affordance does not revive after staging, or when the founder keeps the original", () => {
  render(view());
  start();
  click("edit-idea");
  type("buyer", "Fictional local buyers");
  click("question-open");
  fireEvent(get("question-panel"), new Event("toggle"));
  type("question-input", "How do I find my first customer?");
  click("question-check");
  click("question-goal-open");
  click("question-goal-ownFirstBuyer");
  const detached = get("question-follow");
  expect(detached).toBeEnabled();
  type("idea", candidate);
  absent("question-follow");
  fireEvent.click(detached);
  expect(get("idea-replacement")).toBeVisible();
  absent("trial");
  click("idea-replacement-keep");
  expect(get("trial")).toHaveValue(trial);
  absent("question-trial-cue");
  click("edit-idea");
  click("question-open");
  expect(get("question-input")).toHaveValue("How do I find my first customer?");
  absent("question-follow");
});

test("an early edit with no authored trial does not introduce a replacement step", () => {
  render(view());
  click("adult");
  click("begin");
  type("idea", original);
  type("idea", candidate);
  absent("idea-replacement");
  click("next-trial");
  expect(get("idea-summary").textContent).toBe(candidate);
});

test.each(["mask", "pagehide", "hidden"] as const)("%s discards the pending text without new output", event => {
  const ui = render(view());
  start();
  click("edit-idea");
  type("idea", candidate);
  expect(get("idea-replacement")).toBeVisible();
  if (event === "mask") {
    ui.rerender(view("en", true));
    expect(get("idea")).toHaveValue(original);
    expect(get("idea")).toBeDisabled();
    ui.rerender(view());
  } else if (event === "pagehide") fireEvent(window, new Event("pagehide"));
  else {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    fireEvent(document, new Event("visibilitychange"));
  }
  absent("idea-replacement");
  absent("question-follow");
  expect(get("view")).not.toHaveTextContent(candidate);
  if (event === "pagehide") {
    expect(get("adult")).not.toBeChecked();
    click("adult");
    click("begin");
    expect(get("idea")).toHaveValue("");
  } else expect(get("idea")).toHaveValue(original);
});

test("the actual app owner lock clears the pending replacement and the original private trial", async () => {
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_TRANSCRIPT_FIXTURE", "false");
  const fetch = vi.fn().mockRejectedValue(new Error("No network in owner lock test"));
  vi.stubGlobal("fetch", fetch);
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  const owner = "synthetic-idea-replacement-owner";
  const token = "synthetic-idea-replacement-token";
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  window.localStorage.setItem("sahayak_lang", "en");
  vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("Synthetic offline"));
  vi.spyOn(apiClient, "getMe").mockResolvedValue({
    id: owner, display_name: "Synthetic founder", preferred_language: "en-IN", has_pin: true,
    inactivity_timeout_sec: 300, pin_failed_attempts: 0, practice_mode_enabled: false,
  });
  vi.spyOn(apiClient, "getBusinessProfile").mockResolvedValue({
    business_category: "custom", entry_mode: "start_new", unit_label: "item", offering_name: "Practice repair",
    daily_hours: "2", status: "proposed", skills: [], equipment: [], economic_archetype: "make_to_order", offer_card_type: "catalogue",
    requires_fssai: false, version: 1,
  });
  vi.spyOn(apiClient, "getCapitalFirewall").mockRejectedValue(new Error("Synthetic no saved amounts"));
  vi.spyOn(apiClient, "listConsents").mockRejectedValue(new Error("Synthetic no consent"));
  vi.spyOn(apiClient, "verifyPin").mockResolvedValue({ verified: true, remaining_attempts: 3 });
  const { App } = await import("../../App");
  render(<App initialLanguage="en" />);
  const firstEntry = await screen.findByTestId(/^(open-founder-canvas|founder-canvas-adult)$/);
  if (firstEntry.getAttribute("data-testid") === "open-founder-canvas") fireEvent.click(firstEntry);
  await screen.findByTestId(id("adult"));
  start();
  click("edit-idea");
  type("idea", candidate);
  expect(get("idea")).toHaveValue(candidate);
  const lockKey = LOCKED_STORAGE_KEY + ":" + encodeURIComponent(owner);
  window.localStorage.setItem(lockKey, "synthetic-owner-lock");
  act(() => { window.dispatchEvent(new StorageEvent("storage", { key: lockKey, newValue: "synthetic-owner-lock" })); });
  expect(await screen.findByTestId("privacy-lock-banner")).toBeVisible();
  absent("view");
  fireEvent.change(screen.getByTestId("pin-unlock-input"), { target: { value: "2754" } });
  fireEvent.click(screen.getByTestId("pin-unlock-submit"));
  await waitFor(() => expect(screen.queryByTestId("privacy-lock-banner")).not.toBeInTheDocument());
  const entry = await screen.findByTestId(/^(open-founder-canvas|founder-canvas-adult)$/);
  if (entry.getAttribute("data-testid") === "open-founder-canvas") fireEvent.click(entry);
  expect(await screen.findByTestId(id("adult"))).not.toBeChecked();
  click("adult");
  click("begin");
  expect(get("idea")).toHaveValue("");
  absent("idea-replacement");
  for (const store of [window.localStorage, window.sessionStorage]) {
    for (let n = 0; n < store.length; n++) {
      const key = store.key(n) ?? "";
      for (const word of [original, candidate, trial]) expect(key + store.getItem(key)).not.toContain(word);
    }
  }
  expect(fetch).not.toHaveBeenCalled();
});
