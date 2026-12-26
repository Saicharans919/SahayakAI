import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { audioController } from "../voice/audioController";
import { App } from "../App";

const fixture = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  list: vi.fn(), status: vi.fn(), unexpected: vi.fn(), network: vi.fn(), write: vi.fn(), audio: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fixture.session) throw Error("Synthetic session required"); return fixture.session; },
}));
vi.mock("../api/client", async load => {
  const original = await load<typeof import("../api/client")>();
  const deny = Object.fromEntries(Object.keys(original.apiClient).map(key => [key, async () => {
    fixture.unexpected(key);
    throw Error("No service or file action in this fixture");
  }]));
  return { ...original, apiClient: {
    ...deny, listDocuments: fixture.list, listDocumentStatuses: fixture.status, listConsents: async () => ({ consents: [] }),
  } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(), getPendingOperationCount: async () => 0,
  setOfflineSyncOwner: () => {}, enqueueOfflineOperation: async () => { fixture.write(); throw Error("No writes"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const original = await load<typeof import("../app/coFounderStore")>();
  return { ...original, loadCoFounderState: () => original.EMPTY_COFOUNDER_STATE, saveCoFounderState: fixture.write };
});

const idle = () => {};
const grant = [{
  id: "synthetic-grant", purpose: "document_processing", status: "granted",
  policy_version: "synthetic", granted_at: "2031-01-19",
}] as SessionContextValue["consents"];
function session(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-paper-token", founderId: "synthetic-paper-owner",
    founderName: "Synthetic founder", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false, bootstrap: null,
    sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle,
    toggleSlowVoice: idle, setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle,
    lockNow: idle, unlockSession: idle, setSessionFromAuth: idle, setSessionFromQaReset: idle,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: async () => { fixture.write(); },
    logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...overrides,
  };
}
const guest = { phase: "guest", authToken: null, founderId: null } as const;
async function app(s: SessionContextValue = session()) {
  fixture.session = s;
  history.replaceState(null, "", "/");
  const ui = render(<App initialLanguage={s.effectiveLanguage} />);
  fireEvent.click(await screen.findByTestId("nav-bill"));
  await screen.findByTestId("read-bill-view");
  return (next: SessionContextValue) => act(async () => {
    fixture.session = next;
    ui.rerender(<App initialLanguage={next.effectiveLanguage} />);
  });
}
const byId = (key: string) => screen.getByTestId(key);
const get = (part: string) => byId("bill-manual-" + part);
const absent = (part: string) => expect(screen.queryByTestId("bill-manual-" + part)).not.toBeInTheDocument();
const click = (part: string) => fireEvent.click(get(part));
const change = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
function amounts(total: string, paid: string, printed: string, terms = "confirmed") {
  change("total", total);
  change("paid", paid);
  change("printedDue", printed);
  change("terms", terms);
}
const simple = () => amounts("1500", "1000", "600");
function handler(node: HTMLElement, name: "onChange" | "onClick"): (event?: unknown) => void {
  const key = Object.keys(node).find(part => part.startsWith("__reactProps$"));
  if (!key) throw Error("Unable to capture current React props");
  return (node as unknown as Record<string, Record<string, (event?: unknown) => void>>)[key][name];
}

beforeEach(() => {
  vi.clearAllMocks();
  fixture.list.mockResolvedValue([]);
  fixture.status.mockResolvedValue([]);
  fixture.audio.mockResolvedValue(undefined);
  vi.stubGlobal("fetch", fixture.network);
  vi.spyOn(audioController, "playServerTts").mockImplementation(fixture.audio);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});
afterEach(() => {
  try {
    expect(fixture.unexpected).not.toHaveBeenCalled();
    expect(fixture.network).not.toHaveBeenCalled();
    expect(fixture.write).not.toHaveBeenCalled();
    expect(fixture.audio).not.toHaveBeenCalled();
  } finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    fixture.session = null;
  }
});

test.each([
  ["en", "1500", "1000", "600", "₹500.00", "₹100.00"],
  ["te", "౧౫౦౦", "౧౦౦౦", "౬౦౦", "₹౫౦౦.౦౦", "₹౧౦౦.౦౦"],
  ["hi", "१५००", "१०००", "६००", "₹५००.००", "₹१००.००"],
] as const)("actual %s paper mode compares three authored amounts with no upload", async (language, total, paid, printed, expected, difference) => {
  await app(session({ ...(language === "en" ? guest : {}), language, effectiveLanguage: language }));
  click("open");
  expect(get("card")).toHaveAttribute("lang", language);
  for (const id of ["doc-sandbox-card", "doc-file-upload", "doc-status-history-open", "doc-confirm-btn", "bill-practice-card", "doc-listen-btn"]) {
    expect(screen.queryByTestId(id)).not.toBeInTheDocument();
  }
  for (const part of ["total", "paid", "printedDue", "terms"]) expect(get(part)).toHaveValue("");
  amounts(total, paid, printed);
  absent("result");
  click("review");
  expect(get("result")).toHaveAttribute("data-direction", "above");
  expect(get("expected").textContent).toBe(expected);
  expect(get("difference").textContent).toBe(difference);
  expect(fixture.list).not.toHaveBeenCalled();
  expect(fixture.status).not.toHaveBeenCalled();
});

test("matching/shorter printed due and paise boundaries are conditional, zero is not blank", async () => {
  await app();
  click("open");
  amounts("0", "0", "");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "missing");
  absent("result");
  change("printedDue", "0");
  expect(get("terms")).toHaveValue("");
  change("terms", "confirmed");
  click("review");
  expect(get("expected")).toHaveTextContent("₹0.00");
  expect(get("result")).toHaveAttribute("data-direction", "match");
  expect(get("result")).toHaveTextContent("not proof of a debt or payment");
  amounts("1500.00", "1000.00", "499.99");
  click("review");
  expect(get("result")).toHaveAttribute("data-direction", "below");
  expect(get("difference")).toHaveTextContent("₹0.01");
  amounts("1500.00", "1500.01", "0");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "overpaid");
  absent("result");
  amounts("1500", "1000", "600", "unsure");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "termsMissing");
  amounts("1500", "-1", "600");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "invalid");
  amounts("1500", "1000", "500");
  click("review");
  expect(get("result")).toHaveAttribute("data-direction", "match");
  absent("difference");
});

test("retained review and upload/consent controls cannot cross edit, manual Close, or fictional mode", async () => {
  await app();
  expect(byId("doc-file-upload")).toBeDisabled();
  const oldConsent = handler(byId("grant-doc-consent-btn"), "onClick");
  const oldSample = handler(byId("bill-practice-open"), "onClick");
  const manual = handler(get("open"), "onClick");
  act(() => { manual(); oldSample(); oldConsent(); });
  expect(get("card")).toBeVisible();
  expect(screen.queryByTestId("bill-practice-card")).not.toBeInTheDocument();
  expect(fixture.list).not.toHaveBeenCalled();
  simple();
  const oldReview = handler(get("review"), "onClick");
  const edit = handler(get("printedDue"), "onChange");
  act(() => { edit({ currentTarget: { value: "605" } }); oldReview(); });
  absent("result");
  absent("clarify");
  expect(get("terms")).toHaveValue("");
  change("terms", "confirmed");
  click("review");
  expect(get("difference")).toHaveTextContent("₹105.00");
  const close = handler(get("dismiss"), "onClick");
  const retired = handler(get("review"), "onClick");
  act(() => { close(); retired(); });
  absent("card");
  fireEvent.click(byId("bill-practice-open"));
  expect(byId("bill-practice-card")).toBeVisible();
  act(manual);
  absent("card");
  fireEvent.click(byId("bill-practice-dismiss"));
  click("open");
  expect(get("total")).toHaveValue("");
  absent("result");
  act(close);
  expect(get("card")).toBeVisible();
});

test("Hide, explicit status GET, owner, and page visibility stay separate", async () => {
  const update = await app();
  expect(byId("doc-status-history-open")).toBeVisible();
  const oldStatus = handler(byId("doc-status-history-open"), "onClick");
  click("open");
  act(oldStatus);
  expect(fixture.status).not.toHaveBeenCalled();
  simple();
  click("review");
  const retained = handler(get("review"), "onClick");
  await update(session({ hideAmounts: true }));
  act(retained);
  absent("card");
  absent("open");
  await update(session({ generation: 2, founderId: "other-paper-owner", authToken: "other-paper-token" }));
  click("open");
  expect(get("paid")).toHaveValue("");
  simple();
  click("review");
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  absent("card");
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  fireEvent.click(byId("doc-status-history-open"));
  expect(await screen.findByTestId("doc-status-history-view")).toBeVisible();
  expect(fixture.status.mock.calls).toEqual([["other-paper-token"]]);
  expect(fixture.list).not.toHaveBeenCalled();
});

test("with a current recorded consent, manual mode adds no file or document history call", async () => {
  await app(session({ consents: grant }));
  expect(byId("doc-file-upload")).toBeEnabled();
  expect(fixture.list.mock.calls).toEqual([["synthetic-paper-token"]]);
  click("open");
  simple();
  click("review");
  expect(get("difference")).toHaveTextContent("₹100.00");
  click("dismiss");
  expect(byId("doc-file-upload")).toBeEnabled();
  expect(fixture.list.mock.calls).toEqual([["synthetic-paper-token"]]);
  expect(fixture.status).not.toHaveBeenCalled();
});
