
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { ApiError } from "../api/client";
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
  return { ...real, apiClient: { ...deny, listDocuments: fx.history, uploadDocumentFile: fx.upload,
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
const summary = {
  document_id: "opaque-fixture-bill-id", doc_type: "supplier_bill", confirmation_status: "unconfirmed",
  plain_english_summary: "DETAILED OLD OWNER CANARY", plain_hindi_summary: "OLD-CONTENT-HI",
  plain_telugu_summary: "OLD-CONTENT-TE", is_legible: true, redaction_counts: { fixture: 2 }, tool_calls_attempted: 0,
};
const heldAck = { id: summary.document_id, confirmation_status: "rejected", contents_withheld: true };
const oldRows = [{ id: "opaque-fixture-history-id", doc_type: "supplier_bill", confirmation_status: "confirmed", redacted_json: { text: "UNUSED PRIVATE HISTORY" } }];
let sampleFile: File;
function choose() { fireEvent.change(get("doc-file-upload"), { target: { files: [sampleFile] } }); }
async function app(initial = session()) {
  fx.session = initial;
  history.replaceState(null, "", "/");
  const ui = render(<App initialLanguage={initial.effectiveLanguage} />);
  fireEvent.click(await screen.findByTestId("nav-bill"));
  await screen.findByTestId("read-bill-view");
  const set = (next: SessionContextValue) => { fx.session = next; ui.rerender(<App initialLanguage={next.effectiveLanguage} />); };
  return Object.assign((next: SessionContextValue) => act(async () => { set(next); }), { set });
}
async function upload() {
  fx.upload.mockResolvedValueOnce(summary);
  await act(async () => { choose(); });
  return screen.findByTestId("doc-sandbox-result");
}
function assertPrivate() {
  for (const id of ["doc-history", "doc-sandbox-result", "doc-confirm-btn", "doc-listen-btn"]) absent(id);
  expect(get("read-bill-view")).not.toHaveTextContent(/DETAILED OLD OWNER CANARY|OLD-CONTENT-|UNUSED PRIVATE HISTORY/u);
}
beforeEach(() => {
  vi.clearAllMocks();
  sampleFile = new File(["synthetic and in-memory only"], "synthetic-read-bill.txt", { type: "text/plain" });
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
    expect(fx.fetch).not.toHaveBeenCalled();
    expect(fx.voice).not.toHaveBeenCalled();
  } finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    fx.session = null;
  }
});

test("no consent means no initial history and no file upload, but the fictional example is available", async () => {
  await app(session({ consents: [] }));
  expect(fx.history).not.toHaveBeenCalled();
  expect(get("doc-file-upload")).toBeDisabled();
  expect(get("doc-camera-upload")).toBeDisabled();
  choose();
  expect(fx.upload).not.toHaveBeenCalled();
  assertPrivate();
  click("bill-practice-open");
  expect(get("bill-practice-card")).toBeVisible();
  click("bill-practice-owed");
  expect(fx.history).not.toHaveBeenCalled();
  expect(fx.consent).not.toHaveBeenCalled();
  expect(fx.confirm).not.toHaveBeenCalled();
});

test.each(["en", "te", "hi"] as const)("a scoped withheld rejection clears all detail with a stale local grant in %s", async locale => {
  fx.history.mockResolvedValue(oldRows);
  const initial = session({ language: locale, effectiveLanguage: locale });
  const update = await app(initial);
  await upload();
  expect(await screen.findByTestId("doc-history")).toBeVisible();
  click("bill-next-step-btn");
  const reads = fx.history.mock.calls.length;
  fx.confirm.mockResolvedValueOnce(heldAck);
  await act(async () => { click("doc-reject-btn"); });
  assertPrivate();
  expect(get("doc-confirmation-status")).toHaveAttribute("data-state", "rejected");
  expect(get("doc-withheld-state")).toBeVisible();
  expect(within(get("doc-withheld-state")).queryByTestId("doc-withheld-reject")).not.toBeInTheDocument();
  expect(fx.history).toHaveBeenCalledTimes(reads);
  expect(fx.confirm.mock.calls).toEqual([[summary.document_id, "rejected", initial.authToken]]);
  expect(get("doc-file-upload")).toBeDisabled();
  await update(session({ language: locale, effectiveLanguage: locale, consents: consent("granted") }));
  assertPrivate();
  expect(fx.history).toHaveBeenCalledTimes(reads);
  await update(session({ language: locale, effectiveLanguage: locale, consents: consent("granted", "new-recheck") }));
  expect(get("doc-file-upload")).not.toBeDisabled();
  expect(fx.history).toHaveBeenCalledTimes(reads + 1);
});

test("withdrawal preserves only this document's reject action, not confirm, voice or history", async () => {
  fx.history.mockResolvedValue(oldRows);
  const ui = await app();
  await upload();
  const listen = hold<() => void>(get("doc-listen-btn"), "onClick");
  click("bill-next-step-btn");
  const oldConfirm = hold<() => void>(get("doc-confirm-btn"), "onClick");
  const reads = fx.history.mock.calls.length;
  await ui(session({ consents: consent("withdrawn") }));
  assertPrivate();
  act(() => { oldConfirm(); listen(); });
  expect(fx.confirm).not.toHaveBeenCalled();
  expect(fx.history).toHaveBeenCalledTimes(reads);
  expect(get("doc-confirmation-status")).toHaveAttribute("data-state", "unconfirmed");
  fx.confirm.mockResolvedValueOnce(heldAck);
  await act(async () => { click("doc-withheld-reject"); });
  expect(get("doc-confirmation-status")).toHaveAttribute("data-state", "rejected");
  assertPrivate();
  expect(fx.confirm.mock.calls[0]?.slice(0, 2)).toEqual([summary.document_id, "rejected"]);
  expect(fx.history).toHaveBeenCalledTimes(reads);
});

test("same owner, different consent version drops a late scan and history", async () => {
  const h = deferred(), f = deferred();
  fx.history.mockReturnValueOnce(h.promise);
  const ui = await app();
  fx.upload.mockReturnValueOnce(f.promise);
  await act(async () => { choose(); });
  expect(fx.upload).toHaveBeenCalledTimes(1);
  await ui(session({ consents: consent("granted", "replacement") }));
  await act(async () => { h.settle(oldRows); f.settle(summary); });
  assertPrivate();
  absent("doc-withheld-state");
  expect(get("doc-file-upload")).toBeEnabled();
  expect(fx.history).toHaveBeenCalledTimes(2);
});

test("same-turn Hide or explicit revocation prevents a retained real file action from dispatching", async () => {
  const ui = await app();
  const uploadOld = hold<(e: { target: { files: File[]; value: string } }) => void>(get("doc-file-upload"), "onChange");
  act(() => {
    uploadOld({ target: { files: [sampleFile], value: "" } });
    ui.set(session({ hideAmounts: true }));
  });
  assertPrivate();
  expect(fx.upload).not.toHaveBeenCalled();
  await ui(session());
  const current = hold<(e: { target: { files: File[]; value: string } }) => void>(get("doc-file-upload"), "onChange");
  await act(async () => { click("grant-doc-consent-btn"); current({ target: { files: [sampleFile], value: "" } }); });
  expect(fx.consent.mock.calls[0]?.[0]).toMatchObject({ purpose: "document_processing", action: "withdraw" });
  expect(fx.upload).not.toHaveBeenCalled();
  expect(get("doc-file-upload")).toBeDisabled();
  assertPrivate();
});

test("an old review response and its reject callback cannot affect a new owner or route", async () => {
  const late = deferred();
  const ui = await app();
  await upload();
  click("bill-next-step-btn");
  const oldReject = hold<() => void>(get("doc-reject-btn"), "onClick");
  fx.confirm.mockReturnValueOnce(late.promise);
  await act(async () => { click("doc-reject-btn"); });
  expect(fx.confirm).toHaveBeenCalledTimes(1);
  await ui(session({ founderId: "other-synthetic-doc-owner", authToken: "other-synthetic-doc-token", generation: 2, consents: [] }));
  await act(async () => { late.settle(heldAck); oldReject(); });
  assertPrivate();
  absent("doc-withheld-state");
  expect(fx.confirm).toHaveBeenCalledTimes(1);
  click("nav-cofounder");
  absent("read-bill-view");
  click("nav-bill");
  assertPrivate();
  absent("doc-withheld-state");
  expect(get("bill-practice-open")).toBeVisible();
});

test("server denies review consent even with a locally granted checkbox", async () => {
  fx.history.mockResolvedValue(oldRows);
  await app();
  await upload();
  click("bill-next-step-btn");
  const reads = fx.history.mock.calls.length;
  fx.confirm.mockRejectedValueOnce(new ApiError("Consent required", 403, "DOCUMENT_CONSENT_REQUIRED"));
  await act(async () => { click("doc-confirm-btn"); });
  assertPrivate();
  expect(fx.history).toHaveBeenCalledTimes(reads);
  expect(get("doc-confirmation-status")).toHaveAttribute("data-state", "unconfirmed");
  expect(get("doc-withheld-reject")).toBeVisible();
});

test("a withheld response for a different id never changes the current document's status", async () => {
  await app();
  await upload();
  click("bill-next-step-btn");
  const reads = fx.history.mock.calls.length;
  fx.confirm.mockResolvedValueOnce({ ...heldAck, id: "mismatching-opaque-id" });
  await act(async () => { click("doc-reject-btn"); });
  assertPrivate();
  expect(get("doc-confirmation-status")).toHaveAttribute("data-state", "unconfirmed");
  expect(fx.history).toHaveBeenCalledTimes(reads);
});

test("missing real bill summary never invents an amount or permits confirmation", async () => {
  await app();
  fx.upload.mockResolvedValueOnce({ ...summary, plain_english_summary: "   " });
  await act(async () => { choose(); });
  expect(await screen.findByTestId("doc-sandbox-result")).toHaveTextContent("We do not have a readable bill summary.");
  expect(screen.getByTestId("doc-sandbox-result")).not.toHaveTextContent("600");
  expect(screen.queryByTestId("doc-listen-btn")).not.toBeInTheDocument();
  click("bill-next-step-btn");
  expect(get("doc-confirm-btn")).toBeDisabled();
  expect(get("doc-reject-btn")).toBeEnabled();
  fireEvent.click(get("doc-confirm-btn"));
  expect(fx.confirm).not.toHaveBeenCalled();
});
