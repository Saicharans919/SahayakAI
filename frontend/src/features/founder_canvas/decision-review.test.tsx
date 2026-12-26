import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { CanvasLocale } from "./model";
import { decisionCopy } from "./decision-copy";

const id = (key: string) => "founder-canvas-" + key;
const key = (name: string) => "founder-decision-" + name;
const get = (name: string) => screen.getByTestId(key(name));
const choose = (name: string) => fireEvent.click(get(name));
const canvas = (name: string) => screen.getByTestId(id(name));
const value = (name: string, input: string) => fireEvent.change(canvas(name), { target: { value: input } });
const fill = (name: string, input: string) => fireEvent.change(get(name), { target: { value: input } });
const absent = (name: string) => expect(screen.queryByTestId(key(name))).not.toBeInTheDocument();
const noop = () => {};

async function open(locale: CanvasLocale = "en", enabled = true) {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", enabled ? "true" : "");
  vi.stubEnv("VITE_ENABLE_FOUNDER_TRANSCRIPT_FIXTURE", "false");
  const { default: FounderCanvas } = await import("./index");
  const view = (hideAmounts = false, lang = locale) => <FounderCanvas locale={lang} hideAmounts={hideAmounts} onExit={noop} />;
  const rendered = render(view());
  expect(screen.queryByTestId(key("entry"))).not.toBeInTheDocument();
  fireEvent.click(canvas("adult"));
  fireEvent.click(canvas("begin"));
  return { ...rendered, view };
}
function selectCritique(idea: string) {
  value("idea", idea);
  choose("critique");
  choose("review");
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("default-off cannot be turned on by URL; original typed Idea and Trial are untouched", async () => {
  const prior = window.location.href;
  window.history.replaceState(null, "", "/?VITE_ENABLE_FOUNDER_DECISION_REVIEW=true");
  try {
    await open("en", false);
    absent("entry");
    value("idea", "Fictional fan blade spacer");
    fireEvent.click(canvas("next-trial"));
    expect(canvas("idea-summary")).toHaveTextContent("Fictional fan blade spacer");
  } finally { window.history.replaceState(null, "", prior); }
});

test.each([
  ["en", "I want to fix bicycle brakes after school"],
  ["te", "Maa santha lo మొక్కజొన్న direct ga ammutanu"],
  ["hi", "Ghar par phone use सिखाना है"],
] as const)("explicit critique in %s keeps the authored words and gives one safe action, without egress", async (locale, idea) => {
  const fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  const write = vi.spyOn(Storage.prototype, "setItem");
  await open(locale);
  selectCritique(idea);
  expect(get("result")).toHaveAttribute("data-mode", "critique");
  expect(get("result")).toHaveAttribute("data-stance", "needsCheck");
  expect(get("authored").textContent).toBe(idea);
  expect(get("result").querySelector("h3")).toHaveFocus();
  expect(get("next")).toHaveAttribute("data-next", "observeNeed");
  expect(get("result")).toHaveTextContent(decisionCopy[locale].unknownFacts);
  expect(canvas("idea")).toHaveValue(idea);
  expect(screen.queryByTestId(id("idea-summary"))).not.toBeInTheDocument();
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});

test("resource constraint challenges this version; changing buyer, place and observed alternative changes the action", async () => {
  await open();
  selectCritique("Try one home screen repair");
  value("buyer", "People with a cracked sample screen");
  absent("result");
  choose("review");
  expect(get("next")).toHaveAttribute("data-next", "checkPlace");
  value("sell", "Pickup square");
  value("work", "Spare workshop");
  choose("review");
  expect(get("next")).toHaveAttribute("data-next", "checkPlace");
  value("delivery", "Pickup square");
  choose("review");
  expect(get("next")).toHaveAttribute("data-next", "checkLocalQuote");
  fill("substitute", "They use a sleeve until it breaks");
  choose("review");
  expect(get("next")).toHaveAttribute("data-next", "compareSubstitute");
  expect(get("result")).toHaveTextContent("They use a sleeve until it breaks");
  fill("capacity", "notReady");
  choose("review");
  expect(get("result")).toHaveAttribute("data-stance", "statedCapacity");
  expect(get("next")).toHaveAttribute("data-next", "smallerOrPause");
});

test("discovery gives two distinct hypotheses; selection and rejection do not create or change an idea", async () => {
  await open("te");
  choose("discover");
  choose("review");
  expect(get("issue")).toHaveTextContent(decisionCopy.te.missingSkill);
  fill("skill", "bag lu repair cheyyagalanu");
  fireEvent.keyDown(get("skill"), { key: "Enter" });
  expect(get("result")).toHaveAttribute("data-mode", "discover");
  expect(get("authored").textContent).toBe("bag lu repair cheyyagalanu");
  expect(get("showOnePart")).toHaveAttribute("aria-pressed", "false");
  expect(get("sketchOneOffer")).toBeInTheDocument();
  choose("showOnePart");
  expect(get("showOnePart")).toHaveAttribute("aria-pressed", "true");
  expect(canvas("idea")).toHaveValue("");
  choose("reject");
  expect(get("showOnePart")).toHaveAttribute("aria-pressed", "false");
  expect(get("result")).toHaveTextContent(decisionCopy.te.rejected);
  absent("next");
  expect(canvas("idea")).toHaveValue("");
});
test("name/address slip, edit and masked or hidden tab never retain or revive a result", async () => {
  const app = await open("hi");
  choose("discover");
  fill("skill", "पता: काल्पनिक गली");
  expect(get("skill")).toHaveValue("");
  expect(get("issue")).not.toHaveTextContent("काल्पनिक गली");
  expect(get("review")).toBeDisabled();
  fill("skill", "बैग ठीक करना");
  choose("review");
  expect(get("result")).toBeInTheDocument();
  fill("skill", "बैग की सिलाई करना");
  absent("result");
  choose("review");
  app.rerender(app.view(true));
  absent("entry");
  app.rerender(app.view(false));
  absent("result");
  choose("discover");
  fill("skill", "बैग की सिलाई करना");
  choose("review");
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  absent("result");
  choose("discover");
  expect(get("skill")).toHaveValue("");
});

test("pending Idea replacement and leaving the view cannot leak the earlier Decision", async () => {
  await open();
  selectCritique("Fictional clasp");
  fireEvent.click(canvas("next-trial"));
  absent("entry");
  value("trial", "Check one paper clasp");
  fireEvent.click(canvas("edit-idea"));
  absent("result");
  selectCritique("Fictional clasp");
  value("idea", "Different clasp");
  absent("entry");
  expect(canvas("idea-replacement")).toBeVisible();
  fireEvent.click(canvas("idea-replacement-keep"));
  expect(canvas("trial")).toHaveValue("Check one paper clasp");
});

test("real opted-in App host clears Decision on the owner lock", async () => {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_TRANSCRIPT_FIXTURE", "false");
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  const fetch = vi.fn().mockRejectedValue(new Error("No network in owner lock test"));
  vi.stubGlobal("fetch", fetch);
  const { apiClient } = await import("../../api/client");
  const { LOCKED_STORAGE_KEY, TOKEN_STORAGE_KEY } = await import("../../app/SessionProvider");
  const owner = "synthetic-decision-owner";
  const token = "synthetic-decision-token";
  const lockKey = LOCKED_STORAGE_KEY + ":" + encodeURIComponent(owner);
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  window.localStorage.setItem("sahayak_lang", "en");
  vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("Synthetic offline"));
  vi.spyOn(apiClient, "getMe").mockResolvedValue({
    id: owner, display_name: "Synthetic founder", preferred_language: "en-IN", has_pin: true,
    inactivity_timeout_sec: 300, pin_failed_attempts: 0, practice_mode_enabled: false,
  });
  vi.spyOn(apiClient, "getBusinessProfile").mockResolvedValue({
    business_category: "custom", entry_mode: "start_new", unit_label: "item", offering_name: "Practice repair",
    daily_hours: "2", status: "proposed", skills: [], equipment: [], economic_archetype: "make_to_order",
    offer_card_type: "catalogue", requires_fssai: false, version: 1,
  });
  vi.spyOn(apiClient, "getCapitalFirewall").mockRejectedValue(new Error("Synthetic no saved amounts"));
  vi.spyOn(apiClient, "listConsents").mockRejectedValue(new Error("Synthetic no consent"));
  vi.spyOn(apiClient, "verifyPin").mockResolvedValue({ verified: true, remaining_attempts: 3 });
  const { App } = await import("../../App");
  const app = render(<App initialLanguage="en" />);
  try {
    const entry = await screen.findByTestId(/^(open-founder-canvas|founder-canvas-adult)$/);
    if (entry.getAttribute("data-testid") === "open-founder-canvas") fireEvent.click(entry);
    await screen.findByTestId(id("adult"));
    fireEvent.click(canvas("adult"));
    fireEvent.click(canvas("begin"));
    choose("discover");
    fill("skill", "Fix folding solar oven hinges");
    choose("review");
    expect(get("authored")).toHaveTextContent("Fix folding solar oven hinges");
    window.localStorage.setItem(lockKey, "synthetic-decision-owner-lock");
    act(() => { window.dispatchEvent(new StorageEvent("storage", { key: lockKey, newValue: "synthetic-decision-owner-lock" })); });
    expect(await screen.findByTestId("privacy-lock-banner")).toBeVisible();
    absent("entry");
    fireEvent.change(screen.getByTestId("pin-unlock-input"), { target: { value: "2754" } });
    fireEvent.click(screen.getByTestId("pin-unlock-submit"));
    await waitFor(() => expect(screen.queryByTestId("privacy-lock-banner")).not.toBeInTheDocument());
    const restart = await screen.findByTestId(/^(open-founder-canvas|founder-canvas-adult)$/);
    if (restart.getAttribute("data-testid") === "open-founder-canvas") fireEvent.click(restart);
    expect(await screen.findByTestId(id("adult"))).not.toBeChecked();
    fireEvent.click(canvas("adult"));
    fireEvent.click(canvas("begin"));
    choose("discover");
    expect(get("skill")).toHaveValue("");
    absent("result");
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    app.unmount();
    window.localStorage.removeItem(lockKey);
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    window.localStorage.removeItem("sahayak_lang");
  }
});