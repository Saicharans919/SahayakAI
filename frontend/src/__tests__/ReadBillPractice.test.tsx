
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";
import { audioController } from "../voice/audioController";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, history: vi.fn(), upload: vi.fn(), confirm: vi.fn(),
  unexpected: vi.fn(), fetch: vi.fn(), writes: vi.fn(), voice: vi.fn(), refresh: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.session) throw Error("Missing synthetic session"); return fx.session; },
}));
vi.mock("../api/client", async load => {
  const real = await load<typeof import("../api/client")>();
  const deny = Object.fromEntries(Object.keys(real.apiClient).map(key => [key, async () => {
    fx.unexpected(key); throw Error("No API in local Bill Practice fixture");
  }]));
  return { ...real, apiClient: { ...deny, listDocuments: fx.history, uploadDocumentFile: fx.upload, confirmDocument: fx.confirm } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(), getPendingOperationCount: async () => 0,
  setOfflineSyncOwner: () => {}, enqueueOfflineOperation: async () => { fx.writes(); throw Error("No writes"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const real = await load<typeof import("../app/coFounderStore")>();
  return { ...real, loadCoFounderState: () => real.EMPTY_COFOUNDER_STATE, saveCoFounderState: fx.writes };
});

const idle = () => {};
function session(patch: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-bill-token", founderId: "synthetic-bill-owner",
    founderName: "Synthetic founder", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false,
    bootstrap: null, sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle,
    toggleSlowVoice: idle, setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle,
    lockNow: idle, unlockSession: idle, setSessionFromAuth: idle, setSessionFromQaReset: idle,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: fx.refresh,
    logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...patch,
  };
}
const guest = { phase: "guest", authToken: null, founderId: null } as const;
const consent = (status: "granted" | "withdrawn") => [{
  id: "synthetic-consent", purpose: "document_processing", policy_version: "2025-11-13",
  status, granted_at: "2028-01-02",
}];
async function app(s: SessionContextValue) {
  fx.session = s;
  history.replaceState(null, "", "/");
  const ui = render(<App initialLanguage={s.effectiveLanguage} />);
  fireEvent.click(await screen.findByTestId("nav-bill"));
  await screen.findByTestId("read-bill-view");
  return (next: SessionContextValue) => act(async () => { fx.session = next; ui.rerender(<App initialLanguage={next.effectiveLanguage} />); });
}
const get = (part: string) => screen.getByTestId("bill-practice-" + part);
const click = (part: string) => fireEvent.click(get(part));
const absent = (part: string) => expect(screen.queryByTestId("bill-practice-" + part)).not.toBeInTheDocument();
const gone = (testId: string) => expect(screen.queryByTestId(testId)).not.toBeInTheDocument();
const realFile = () => screen.getByTestId("doc-file-upload");
function retain<T>(element: HTMLElement, prop: string): T {
  const reactProps = Object.keys(element).find(key => key.startsWith("__reactProps$"))!;
  return (element as unknown as Record<string, Record<string, T>>)[reactProps][prop];
}
beforeEach(() => {
  vi.clearAllMocks();
  fx.history.mockResolvedValue([]);
  fx.upload.mockRejectedValue(Error("No unmocked upload"));
  fx.confirm.mockRejectedValue(Error("No unmocked confirmation"));
  fx.fetch.mockRejectedValue(Error("No real network"));
  fx.voice.mockResolvedValue(undefined);
  fx.refresh.mockResolvedValue(undefined);
  vi.stubGlobal("fetch", fx.fetch);
  vi.spyOn(audioController, "playServerTts").mockImplementation(fx.voice);
});
afterEach(() => {
  try {
    for (const call of [fx.unexpected, fx.fetch, fx.voice, fx.refresh]) expect(call).not.toHaveBeenCalled();
  } finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    fx.session = null;
  }
});

const languages = [
  ["en", "not a real bill", "not evidence of payment"],
  ["te", "నిజమైన బిల్లు కాదు", "చెల్లించినట్టు కాదు"],
  ["hi", "असली बिल नहीं", "भुगतान का सबूत नहीं"],
] as const;
test.each(languages.flatMap(entry => [false, true].map(owner => [owner, ...entry] as const)))(
  "owner=%s %s can read the fictional example independently of consent, with zero extra I/O",
  async (owner, locale, fiction, evidence) => {
    await app(session({ ...(owner ? {} : guest), language: locale, effectiveLanguage: locale, consents: consent("withdrawn") }));
    const loadCount = fx.history.mock.calls.length;
    const writes = fx.writes.mock.calls.length;
    const stores = [JSON.stringify(localStorage), JSON.stringify(sessionStorage)];
    if (owner) expect(realFile()).toBeDisabled();
    expect(get("open")).toBeEnabled();
    click("open");
    expect(get("card")).toHaveAttribute("lang", locale);
    expect(within(get("card")).getByRole("heading")).toHaveTextContent(fiction);
    expect(get("date")).toHaveAttribute("datetime", "2028-05-12");
    for (const id of ["grant-doc-consent-btn", "doc-file-upload", "doc-camera-upload", "doc-sandbox-result",
      "bill-next-step-btn", "doc-confirm-btn", "doc-reject-btn", "doc-confirmation-status", "scan-bill-btn"]) gone(id);
    click("paid");
    expect(get("feedback")).toHaveAttribute("data-answer", "paid");
    expect(get("feedback")).toHaveTextContent(evidence);
    click("owed");
    expect(get("feedback")).toHaveAttribute("data-answer", "owed");
    click("dismiss");
    absent("card");
    if (owner) expect(realFile()).toBeDisabled();
    click("open");
    absent("feedback");
    expect(fx.history).toHaveBeenCalledTimes(loadCount);
    expect(fx.upload).not.toHaveBeenCalled();
    expect(fx.confirm).not.toHaveBeenCalled();
    expect(fx.writes).toHaveBeenCalledTimes(writes);
    expect([JSON.stringify(localStorage), JSON.stringify(sessionStorage)]).toEqual(stores);
  },
);

test("retired practice controls do not cross dismiss, Hide, owner, rehearsal mode or App route", async () => {
  const update = await app(session());
  click("open");
  click("owed");
  const oldAnswer = retain<() => void>(get("paid"), "onClick");
  const oldDismiss = retain<() => void>(get("dismiss"), "onClick");
  click("dismiss");
  click("open");
  act(() => { oldAnswer(); oldDismiss(); });
  expect(get("card")).toBeVisible();
  absent("feedback");
  click("paid");
  await update(session({ hideAmounts: true }));
  absent("card");
  absent("open");
  await update(session());
  absent("card");
  click("open");
  absent("feedback");
  await update(session({ founderId: "new-synthetic-bill-owner", authToken: "new-synthetic-bill-token", generation: 2 }));
  absent("card");
  click("open");
  click("owed");
  await update(session({ founderId: "new-synthetic-bill-owner", authToken: "new-synthetic-bill-token", generation: 2, practiceMode: true }));
  absent("card");
  click("open");
  absent("feedback");
  fireEvent.click(screen.getByTestId("nav-cofounder"));
  absent("card");
  fireEvent.click(screen.getByTestId("nav-bill"));
  absent("card");
  click("open");
  absent("feedback");
  expect(fx.upload).not.toHaveBeenCalled();
});

test("real file controls and existing history belong to a separate consented route; prior control can't upload in practice", async () => {
  fx.history.mockResolvedValue([{ id: "synthetic-record", doc_type: "supplier_bill", confirmation_status: "confirmed" }]);
  await app(session({ consents: consent("granted") }));
  expect(realFile()).toBeEnabled();
  const priorReadCount = fx.history.mock.calls.length;
  const oldFile = retain<(event: { target: { files: File[]; value: string } }) => void>(realFile(), "onChange");
  const oldConsent = retain<() => void>(screen.getByTestId("grant-doc-consent-btn"), "onClick");
  const placeholder = new File(["entirely synthetic fixture"], "synthetic-only.txt", { type: "text/plain" });
  click("open");
  act(() => { oldFile({ target: { files: [placeholder], value: "" } }); oldConsent(); });
  expect(fx.upload).not.toHaveBeenCalled();
  expect(fx.history).toHaveBeenCalledTimes(priorReadCount);
  click("dismiss");
  expect(realFile()).toBeEnabled();
  const realSummary = {
    document_id: "synthetic-scan-id", doc_type: "supplier_bill", confirmation_status: "unconfirmed",
    plain_english_summary: "Mocked separate file summary", is_legible: true, redaction_counts: {}, tool_calls_attempted: 0,
  };
  fx.upload.mockResolvedValueOnce(realSummary);
  await act(async () => { fireEvent.change(realFile(), { target: { files: [placeholder] } }); });
  expect(await screen.findByTestId("doc-sandbox-result")).toHaveTextContent("Mocked separate file summary");
  expect(fx.upload).toHaveBeenCalledTimes(1);
  expect(fx.upload.mock.calls[0]?.[0]).toBe(placeholder);
  expect(fx.history).toHaveBeenCalledTimes(priorReadCount + 1);
  absent("card");
  gone("doc-confirmation-status");
});

test("a retired real confirmation response cannot refresh history or become a practice status", async () => {
  await app(session({ consents: consent("granted") }));
  const placeholder = new File(["synthetic scratch text"], "synthetic-late-ack.txt", { type: "text/plain" });
  fx.upload.mockResolvedValueOnce({
    document_id: "synthetic-old-record", doc_type: "supplier_bill", confirmation_status: "unconfirmed",
    plain_english_summary: "Only the real route has a mock record", is_legible: true, redaction_counts: {}, tool_calls_attempted: 0,
  });
  await act(async () => { fireEvent.change(realFile(), { target: { files: [placeholder] } }); });
  fireEvent.click(await screen.findByTestId("bill-next-step-btn"));
  const confirm = screen.getByTestId("doc-confirm-btn");
  let resolve!: (value: unknown) => void;
  fx.confirm.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  fireEvent.click(confirm);
  expect(fx.confirm.mock.calls).toEqual([["synthetic-old-record", "confirmed", "synthetic-bill-token"]]);
  const enclosing = confirm.closest("section")!;
  const back = within(enclosing).getByRole("button", { name: /retake|scan again|read another|try again|start again/i });
  fireEvent.click(back);
  click("open");
  const reads = fx.history.mock.calls.length;
  await act(async () => { resolve({ confirmation_status: "confirmed" }); });
  expect(get("card")).toBeVisible();
  gone("doc-confirmation-status");
  expect(fx.history).toHaveBeenCalledTimes(reads);
});
