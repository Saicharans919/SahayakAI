import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const route = "#/founder-canvas";
const startingUrl = window.location.href;
const get = (id: string) => screen.getByTestId(id);
const click = (id: string) => fireEvent.click(get(id));
const locales = ["en", "hi", "te"] as const;
type Locale = typeof locales[number];

async function launch({ url = "/", canvas = true, local = true } = {}) {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", canvas ? "true" : undefined);
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", local ? "true" : undefined);
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", "false");
  vi.stubEnv("VITE_ENABLE_FOUNDER_TRANSCRIPT_FIXTURE", "false");
  const fetcher = vi.fn().mockRejectedValue(new Error("No real I/O in this fixture"));
  const db = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal("indexedDB", { open: db });
  window.history.replaceState(null, "", url);
  const { App } = await import("../App");
  return { ...render(<App />), fetcher, db };
}

async function homeWithLanguage(locale: Locale) {
  await screen.findByTestId("language-start-screen");
  click("start-select-" + locale);
  return screen.findByTestId("open-founder-canvas");
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", startingUrl);
  window.localStorage.clear();
  window.sessionStorage.clear();
  document.documentElement.lang = "te";
});

test.each(locales)("%s: real signed-out language selection carries through the deliberate Home entry without a test seed", async locale => {
  const app = await launch();
  const entry = await homeWithLanguage(locale);
  expect(document.documentElement).toHaveAttribute("lang", locale);
  const calls = app.fetcher.mock.calls.length;
  const probes = app.db.mock.calls.length;
  const reads = vi.spyOn(Storage.prototype, "getItem");
  const writes = vi.spyOn(Storage.prototype, "setItem");
  const remove = vi.spyOn(Storage.prototype, "removeItem");
  fireEvent.click(entry);
  const practice = await screen.findByTestId("local-founder-route", {}, { timeout: 5000 });
  expect(practice).toHaveAttribute("lang", locale);
  expect(window.location.hash).toBe(route);
  expect(window.history.state).toBeNull();
  expect(app.fetcher).toHaveBeenCalledTimes(calls);
  expect(app.db).toHaveBeenCalledTimes(probes);
  expect(reads).not.toHaveBeenCalled();
  expect(writes).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});

test("a Local Journey language change, Exit and a new Home visit do not reuse the prior visit's locale or draft", async () => {
  await launch();
  await homeWithLanguage("hi");
  click("open-founder-canvas");
  expect(await screen.findByTestId("local-founder-route")).toHaveAttribute("lang", "hi");
  click("local-founder-language-te");
  expect(get("local-founder-route")).toHaveAttribute("lang", "te");
  click("local-founder-adult");
  click("local-founder-mode-discover");
  fireEvent.change(get("local-founder-skill"), { target: { value: "Fictional bag patch" } });
  click("local-founder-exit");
  const home = await screen.findByTestId("open-founder-canvas");
  expect(document.documentElement).toHaveAttribute("lang", "hi");
  click("lang-pill");
  click("lang-option-en");
  expect(document.documentElement).toHaveAttribute("lang", "en");
  fireEvent.click(home);
  expect(await screen.findByTestId("local-founder-route")).toHaveAttribute("lang", "en");
  expect(get("local-founder-route")).not.toHaveTextContent("Fictional bag patch");
  expect(screen.queryByTestId("local-founder-skill")).not.toBeInTheDocument();
});

test("leaving and returning through location events clears the Home visit seed even in one batch", async () => {
  await launch();
  await homeWithLanguage("hi");
  click("open-founder-canvas");
  expect(await screen.findByTestId("local-founder-route")).toHaveAttribute("lang", "hi");
  click("local-founder-adult");
  click("local-founder-mode-discover");
  fireEvent.change(get("local-founder-skill"), { target: { value: "Retired fictional skill" } });
  act(() => {
    window.history.replaceState(null, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.history.replaceState(null, "", route);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  expect(get("local-founder-route")).toHaveAttribute("lang", "te");
  expect(get("local-founder-adult")).toBeVisible();
  expect(screen.queryByTestId("local-founder-skill")).not.toBeInTheDocument();
});

test.each(["hi", "en"])("an exact direct link ignores a stored %s locale and synthetic owner token without reading storage", async locale => {
  window.localStorage.setItem("sahayak_lang", locale);
  window.localStorage.setItem("sahayak_auth_token", "synthetic-owner-token-never-read");
  window.localStorage.setItem("sahayak_session_locked", "1");
  window.sessionStorage.setItem("sahayak_lang", locale);
  const reads = vi.spyOn(Storage.prototype, "getItem");
  const writes = vi.spyOn(Storage.prototype, "setItem");
  const app = await launch({ url: "/" + route });
  expect(await screen.findByTestId("local-founder-route")).toHaveAttribute("lang", "te");
  expect(screen.queryByTestId("language-start-screen")).not.toBeInTheDocument();
  expect(screen.queryByTestId("lang-pill")).not.toBeInTheDocument();
  expect(app.fetcher).not.toHaveBeenCalled();
  expect(app.db).not.toHaveBeenCalled();
  expect(reads).not.toHaveBeenCalled();
  expect(writes).not.toHaveBeenCalled();
});

test.each([
  { canvas: false, local: false, url: "/" + route },
  { canvas: false, local: true, url: "/" + route },
  { canvas: true, local: true, url: "/?lang=hi" + route },
])("flags and noncanonical origin do not accept a locale handoff: $canvas/$local/$url", async args => {
  await launch(args);
  await screen.findByTestId("start-select-hi");
  click("start-select-hi");
  await screen.findByTestId("lang-pill");
  expect(screen.queryByTestId("open-founder-canvas")).not.toBeInTheDocument();
  expect(screen.queryByTestId("local-founder-route")).not.toBeInTheDocument();
});

test("Canvas-only legacy Home entry remains the Canvas in the signed-out user language", async () => {
  await launch({ local: false });
  const home = await homeWithLanguage("hi");
  fireEvent.click(home);
  expect(await screen.findByTestId("founder-canvas-view", {}, { timeout: 5000 })).toHaveAttribute("lang", "hi");
  expect(screen.queryByTestId("local-founder-route")).not.toBeInTheDocument();
});

test("native Back and Forward between identical founder URLs start new direct visits without an old locale or draft", async () => {
  const app = await launch();
  await homeWithLanguage("hi");
  click("open-founder-canvas");
  expect(await screen.findByTestId("local-founder-route")).toHaveAttribute("lang", "hi");
  click("local-founder-exit");
  await screen.findByTestId("open-founder-canvas");
  click("lang-pill");
  click("lang-option-en");
  click("open-founder-canvas");
  expect(await screen.findByTestId("local-founder-route")).toHaveAttribute("lang", "en");

  function writeSkill(marker: string) {
    click("local-founder-adult");
    click("local-founder-mode-discover");
    fireEvent.change(get("local-founder-skill"), { target: { value: marker } });
  }
  async function traverse(offset: number) {
    await act(async () => {
      const traversed = new Promise<void>(resolve => window.addEventListener("popstate", () => resolve(), { once: true }));
      window.history.go(offset);
      await traversed;
    });
  }
  const url = window.location.href;
  const calls = app.fetcher.mock.calls.length, probes = app.db.mock.calls.length;
  const reads = vi.spyOn(Storage.prototype, "getItem");
  const writes = vi.spyOn(Storage.prototype, "setItem");
  writeSkill("Second visit fictional skill");
  await traverse(-2);
  expect(window.location.href).toBe(url);
  expect(get("local-founder-route")).toHaveAttribute("lang", "te");
  expect(get("local-founder-adult")).toBeVisible();
  expect(screen.queryByTestId("local-founder-skill")).not.toBeInTheDocument();
  click("local-founder-language-hi");
  writeSkill("Back visit fictional skill");
  await traverse(2);
  expect(window.location.href).toBe(url);
  expect(get("local-founder-route")).toHaveAttribute("lang", "te");
  expect(get("local-founder-adult")).toBeVisible();
  expect(screen.queryByTestId("local-founder-skill")).not.toBeInTheDocument();
  expect(app.fetcher).toHaveBeenCalledTimes(calls);
  expect(app.db).toHaveBeenCalledTimes(probes);
  expect(reads).not.toHaveBeenCalled();
  expect(writes).not.toHaveBeenCalled();
});

test("a synthetic no-op hashchange does not discard an active intentional Home visit", async () => {
  await launch();
  await homeWithLanguage("hi");
  click("open-founder-canvas");
  await screen.findByTestId("local-founder-route");
  click("local-founder-adult");
  click("local-founder-mode-discover");
  fireEvent.change(get("local-founder-skill"), { target: { value: "Keep this fictional draft" } });
  const active = get("local-founder-route"), url = window.location.href;
  act(() => window.dispatchEvent(new HashChangeEvent("hashchange", { oldURL: url, newURL: url })));
  expect(get("local-founder-route")).toBe(active);
  expect(active).toHaveAttribute("lang", "hi");
  expect(get("local-founder-skill")).toHaveValue("Keep this fictional draft");
});

test("retained old Exit cannot clear a newer direct visit queued before React commits", async () => {
  await launch();
  await homeWithLanguage("hi");
  click("open-founder-canvas");
  expect(await screen.findByTestId("local-founder-route")).toHaveAttribute("lang", "hi");
  const exit = get("local-founder-exit");
  const propsKey = Object.keys(exit).find(key => key.startsWith("__reactProps$"));
  const oldExit = propsKey && Reflect.get(exit, propsKey)?.onClick;
  if (typeof oldExit !== "function") throw Error("Expected previously committed Exit callback");

  act(() => {
    window.history.replaceState(null, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.history.replaceState(null, "", route);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    oldExit();
    // Assert while still batched: a later render cannot repair a lost URL.
    expect(window.location.hash).toBe(route);
  });
  expect(window.location.hash).toBe(route);
  expect(get("local-founder-route")).toHaveAttribute("lang", "te");
  expect(get("local-founder-adult")).toBeVisible();
  click("local-founder-exit");
  await screen.findByTestId("open-founder-canvas");
  expect(window.location.hash).toBe("");
});
