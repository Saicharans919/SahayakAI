
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";

import { App } from "../App";
import { audioController } from "../voice/audioController";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, history: vi.fn(), upload: vi.fn(), confirm: vi.fn(), consent: vi.fn(),
  unexpected: vi.fn(), fetch: vi.fn(), voice: vi.fn(), refresh: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.session) throw Error("No synthetic session"); return fx.session; },
}));
vi.mock("../api/client", async load => {
  const real = await load<typeof import("../api/client")>();
  const deny = Object.fromEntries(Object.keys(real.apiClient).map(key => [key, async () => {
    fx.unexpected(key); throw Error("No actual API in Read Bill consent fixture");
  }]));
  return { ...real, apiClient: { ...deny, listDocumentStatuses: real.apiClient.listDocumentStatuses, listDocuments: fx.history, uploadDocumentFile: fx.upload,
    confirmDocument: fx.confirm, updateConsent: fx.consent } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(), getPendingOperationCount: async () => 0, setOfflineSyncOwner: () => {},
}));
vi.mock("../app/coFounderStore", async load => {
  const real = await load<typeof import("../app/coFounderStore")>();
  return { ...real, loadCoFounderState: () => real.EMPTY_COFOUNDER_STATE, saveCoFounderState: () => {} };
});

const idle = () => {};
const consent = (status: "granted" | "withdrawn", version = "one") => [{
  id: "synthetic-document-consent-" + version, purpose: "document_processing", status,
  policy_version: "fixture-" + version, granted_at: "2028-01-02",
}];
function session(patch: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-bill-consent-token",
    founderId: "synthetic-bill-consent-owner", founderName: "Synthetic owner", hasPin: true, inactivityTimeoutSec: 300,
    language: "en", effectiveLanguage: "en", theme: "light", silentMode: true, slowVoice: false,
    practiceMode: false, hideAmounts: false, bootstrap: null, sliceFlags: { ENABLE_OFFLINE_SYNC: false },
    domainPacks: [], consents: consent("granted"), capitalFirewall: null, hydrating: false,
    selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle,
    toggleSlowVoice: idle, setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle,
    lockNow: idle, unlockSession: idle, setSessionFromAuth: idle, setSessionFromQaReset: idle,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: fx.refresh,
    logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...patch,
  };
}
const get = (id: string) => screen.getByTestId(id);
const absent = (id: string) => expect(screen.queryByTestId(id)).not.toBeInTheDocument();
const click = (id: string) => fireEvent.click(get(id));
function hold<T>(element: HTMLElement, slot: string) {
  const key = Object.keys(element).find(x => x.startsWith("__reactProps$"))!;
  return (element as unknown as Record<string, Record<string, T>>)[key][slot];
}
function deferred() {
  let settle!: (v: unknown) => void;
  const promise = new Promise(resolve => { settle = resolve; });
  return { promise, settle };
}
async function app(initial = session()) {
  fx.session = initial;
  history.replaceState(null, "", "/");
  const ui = render(<App initialLanguage={initial.effectiveLanguage} />);
  fireEvent.click(await screen.findByTestId("nav-bill"));
  await screen.findByTestId("read-bill-view");
  const set = (next: SessionContextValue) => { fx.session = next; ui.rerender(<App initialLanguage={next.effectiveLanguage} />); };
  return (next: SessionContextValue) => act(async () => { set(next); });
}
beforeEach(() => {
  vi.resetAllMocks();
  fx.history.mockResolvedValue([]);
  fx.consent.mockResolvedValue({});
  fx.refresh.mockResolvedValue(undefined);
  fx.fetch.mockRejectedValue(Error("No network"));
  fx.voice.mockResolvedValue(undefined);
  fx.upload.mockRejectedValue(Error("No unmocked upload"));
  fx.confirm.mockRejectedValue(Error("No unmocked confirmation"));
  vi.stubGlobal("fetch", fx.fetch);
  vi.spyOn(audioController, "playServerTts").mockImplementation(fx.voice);
});
afterEach(() => {
  try {
    expect(fx.unexpected).not.toHaveBeenCalled();
    for (const [url] of fx.fetch.mock.calls) expect(String(url)).toMatch(/\/v1\/documents\/status-history$/u);
    expect(fx.voice).not.toHaveBeenCalled();
  } finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    fx.session = null;
  }
});

const statuses = [{
  id: "b62cd349-ef7e-4349-96fa-4ff60ebd5fca", doc_type: "supplier_bill", confirmation_status: "rejected",
  extracted_json: { text: "SYNTHETIC PRIVATE CANARY" }, redacted_storage_key: "synthetic-private-path",
}, {
  id: "7fd0b050-a499-4c15-9b60-86f4a3e63e6a", doc_type: "synthetic-private-type",
  confirmation_status: "synthetic-private-status",
}];
const wire = (rows: unknown) => new Response(JSON.stringify(rows), { status: 200, headers: { "content-type": "application/json" } });

test.each(["en", "te", "hi"] as const)("only an explicit owner request fetches statuses after withdrawal: %s", async language => {
  await app(session({ consents: consent("withdrawn"), language, effectiveLanguage: language }));
  expect(fx.fetch).not.toHaveBeenCalled();
  expect(fx.history).not.toHaveBeenCalled();
  expect(get("doc-file-upload")).toBeDisabled();
  fx.fetch.mockResolvedValue(wire(statuses));
  click("doc-status-history-open");
  const panel = await screen.findByTestId("doc-status-history-view");
  await waitFor(() => expect(panel.querySelectorAll("li")).toHaveLength(2));
  expect(panel.querySelectorAll("li")).toHaveLength(2);

  expect(fx.fetch).toHaveBeenCalledTimes(1);
  expect(panel).not.toHaveTextContent(/synthetic-private|SYNTHETIC PRIVATE|b62cd349/u);
  expect(panel.querySelector("input, a, textarea")).toBeNull();
  expect(fx.upload).not.toHaveBeenCalled();
  expect(fx.confirm).not.toHaveBeenCalled();
  expect(fx.history).not.toHaveBeenCalled();
  click("doc-status-history-close");
  absent("doc-status-history-view");
  click("bill-practice-open");
  expect(get("bill-practice-card")).toBeVisible();
  absent("doc-status-history-open");
  expect(fx.fetch).toHaveBeenCalledTimes(1);
});

test("old owner, mask and consent cannot revive a delayed status response or old button", async () => {
  const source = session({ consents: [] });
  const update = await app(source);
  const oldOpen = hold<() => void>(get("doc-status-history-open"), "onClick");
  const wait = deferred();
  fx.fetch.mockReturnValueOnce(wait.promise);
  click("doc-status-history-open");
  expect(fx.fetch).toHaveBeenCalledTimes(1);
  await update({ ...source, hideAmounts: true });
  absent("doc-status-history-view");
  absent("doc-status-history-open");
  await update({ ...source, founderId: "new-owner", authToken: "new-token", generation: 8 });
  await act(async () => { wait.settle(wire(statuses)); oldOpen(); });
  absent("doc-status-history-view");
  expect(fx.fetch).toHaveBeenCalledTimes(1);
  const newWait = deferred();
  fx.fetch.mockReturnValueOnce(newWait.promise);
  click("doc-status-history-open");
  await update({ ...source, founderId: "new-owner", authToken: "new-token", generation: 8, consents: consent("granted", "v2") });
  await act(async () => { newWait.settle(wire(statuses)); });
  absent("doc-status-history-view");
  absent("doc-status-history-open");
  expect(get("read-bill-view")).not.toHaveTextContent(/synthetic-private/i);
});

test("read failure is not empty; close retires a request and only a fresh view can retry", async () => {
  await app(session({ consents: [] }));
  const pending = deferred();
  fx.fetch.mockReturnValueOnce(pending.promise);
  click("doc-status-history-open");
  click("doc-status-history-close");
  await act(async () => { pending.settle(wire(statuses)); });
  absent("doc-status-history-view");
  fx.fetch.mockResolvedValueOnce(new Response("", {status: 503}));
  click("doc-status-history-open");
  expect(await screen.findByRole("alert")).toHaveTextContent("could not be loaded");
  expect(fx.history).not.toHaveBeenCalled();
  click("doc-status-history-close");
  fx.fetch.mockResolvedValueOnce(wire([]));
  click("doc-status-history-open");
  expect(await screen.findByText("No recorded document statuses.")).toBeVisible();
  expect(fx.fetch).toHaveBeenCalledTimes(3);
});
