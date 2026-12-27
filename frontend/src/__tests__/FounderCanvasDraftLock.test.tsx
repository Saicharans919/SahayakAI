import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import { apiClient } from "../api/client";
import { LOCKED_STORAGE_KEY, TOKEN_STORAGE_KEY } from "../app/SessionProvider";
import { getOfflineDb } from "../offline/db";
import { discoveryCopy } from "../features/founder_canvas/idea-discovery-copy";

let App: typeof import("../App").App;

beforeAll(async () => {
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_TRANSCRIPT_FIXTURE", "false");
  ({ App } = await import("../App"));
});
afterAll(() => vi.unstubAllEnvs());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const get = (id: string) => screen.getByTestId("founder-canvas-" + id);
const click = (id: string) => fireEvent.click(get(id));
const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
const c = discoveryCopy.en;

function offlineOwner(owner: string) {
  const token = "synthetic-test-session-" + owner;
  const fetchBlocked = vi.fn().mockRejectedValue(new Error("No network in offline lock regression"));
  vi.stubGlobal("fetch", fetchBlocked);
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  window.localStorage.setItem("sahayak_lang", "en");
  vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("Synthetic offline bootstrap"));
  vi.spyOn(apiClient, "getMe").mockResolvedValue({
    id: owner, display_name: "Synthetic founder", preferred_language: "en-IN", has_pin: true,
    inactivity_timeout_sec: 300, pin_failed_attempts: 0, practice_mode_enabled: false,
  });
  vi.spyOn(apiClient, "getBusinessProfile").mockResolvedValue({
    business_category: "custom", entry_mode: "start_new", unit_label: "item",
    offering_name: "Practice repair", daily_hours: "2", status: "proposed",
    skills: [], equipment: [], economic_archetype: "make_to_order", offer_card_type: "catalogue",
    requires_fssai: false, version: 1,
  });
  vi.spyOn(apiClient, "getCapitalFirewall").mockRejectedValue(new Error("No stored costs"));
  vi.spyOn(apiClient, "listConsents").mockRejectedValue(new Error("No consent in this fixture"));
  const verifyPin = vi.spyOn(apiClient, "verifyPin").mockResolvedValue({ verified: true, remaining_attempts: 3 });
  return { fetchBlocked, token, verifyPin };
}

async function enterFreshCanvas() {
  // Unlock may return to Home or reopen the Canvas route, but never to its prior step.
  const entry = await screen.findByTestId(/^(open-founder-canvas|founder-canvas-adult)$/);
  if (entry.getAttribute("data-testid") === "open-founder-canvas") fireEvent.click(entry);
  const adult = await screen.findByTestId("founder-canvas-adult");
  expect(adult).not.toBeChecked();
  expect(get("begin")).toBeDisabled();
  fireEvent.click(adult);
  click("begin");
  expect(get("idea")).toHaveValue("");
}

test.each(["discovery", "own wording"] as const)("an in-progress %s draft cannot return after an owner lock", async mode => {
  const owner = "fixture-beginner-" + (mode === "discovery" ? "discovery" : "idea");
  const { fetchBlocked, token, verifyPin } = offlineOwner(owner);
  // Test setup can provide memory stores instead of native Storage instances.
  const observeWrites = (store: Storage) =>
    vi.spyOn(Object.hasOwn(store, "setItem") ? store : Object.getPrototypeOf(store) as Storage, "setItem");
  const localWrites = observeWrites(window.localStorage);
  const tabWrites = observeWrites(window.sessionStorage);
  const db = await getOfflineDb();
  const before = await db.getAll("drafts");
  const put = vi.spyOn(window.IDBObjectStore.prototype, "put");
  const add = vi.spyOn(window.IDBObjectStore.prototype, "add");
  const markers = mode === "discovery"
    ? ["Practice note: a pretend wicker handle needs a repeat trip"]
    : ["Pretend service mends paper clasps", "Imagined cedar market", "Could a paper clasp fold inward?"];
  render(<App initialLanguage="en" />);

  await enterFreshCanvas();
  const inputs: HTMLElement[] = [];
  if (mode === "discovery") {
    const discovery = within(get("discovery"));
    fireEvent.click(discovery.getByRole("button", { name: c.open }));
    inputs.push(discovery.getByRole("textbox", { name: c.prompt }));
    type(inputs[0], markers[0]);
    fireEvent.click(discovery.getByRole("button", { name: c.show }));
    fireEvent.click(discovery.getByRole("button", { name: c.neither }));
    expect(discovery.getByText(c.fallback)).toBeVisible();
    expect(get("idea")).toHaveValue("");
  } else {
    fireEvent.click(get("idea-context").querySelector("summary")!);
    fireEvent.click(get("question-open"));
    inputs.push(get("idea"), get("sell"), get("question-input"));
    inputs.forEach((input, i) => type(input, markers[i]));
  }
  inputs.forEach((input, i) => expect(input).toHaveValue(markers[i]));
  expect(get("view")).toBeVisible();
  expect(screen.queryByTestId("founder-canvas-trial")).not.toBeInTheDocument();

  // Use the existing same-owner lock signal while Canvas is still mounted.
  // Navigating to Settings first would discard the draft before testing lock.
  const lockKey = LOCKED_STORAGE_KEY + ":" + encodeURIComponent(owner);
  window.localStorage.setItem(lockKey, "synthetic-owner-lock");
  act(() => { window.dispatchEvent(new StorageEvent("storage", { key: lockKey, newValue: "synthetic-owner-lock" })); });
  expect(await screen.findByTestId("privacy-lock-banner")).toBeVisible();
  expect(screen.queryByTestId("founder-canvas-view")).not.toBeInTheDocument();
  expect(screen.queryByTestId("open-founder-canvas")).not.toBeInTheDocument();
  inputs.forEach(input => expect(input).not.toBeInTheDocument());

  type(screen.getByTestId("pin-unlock-input"), "2754"); // Only a fixture PIN, never sent through fetch.
  fireEvent.click(screen.getByTestId("pin-unlock-submit"));
  await waitFor(() => expect(screen.queryByTestId("privacy-lock-banner")).not.toBeInTheDocument());
  expect(verifyPin).toHaveBeenCalledOnce();
  expect(verifyPin).toHaveBeenCalledWith("2754", token, expect.any(AbortSignal));

  await enterFreshCanvas();
  expect(get("sell")).toHaveValue("");
  fireEvent.click(get("question-open"));
  expect(get("question-input")).toHaveValue("");
  expect(screen.queryByTestId("founder-canvas-question-result")).not.toBeInTheDocument();
  const discovery = within(get("discovery"));
  fireEvent.click(discovery.getByRole("button", { name: c.open }));
  expect(discovery.getByRole("textbox", { name: c.prompt })).toHaveValue("");
  expect(discovery.queryByText(c.fallback)).not.toBeInTheDocument();

  // Observe only founder draft text and draft records, not legitimate session bookkeeping.
  expect(tabWrites).toHaveBeenCalledWith(LOCKED_STORAGE_KEY, "1");
  for (const [key, value] of [...localWrites.mock.calls, ...tabWrites.mock.calls]) {
    for (const marker of markers) expect(key + value).not.toContain(marker);
  }
  for (const store of [window.localStorage, window.sessionStorage]) {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i) ?? "";
      for (const marker of markers) expect(key + store.getItem(key)).not.toContain(marker);
    }
  }
  expect([...put.mock.contexts, ...add.mock.contexts].some(store =>
    store instanceof window.IDBObjectStore && store.name === "drafts")).toBe(false);
  expect(await db.getAll("drafts")).toEqual(before);
  expect(fetchBlocked).not.toHaveBeenCalled();
});
