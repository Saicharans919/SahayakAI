import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, orders: vi.fn(), inventory: vi.fn(), actions: vi.fn(), unexpected: vi.fn(), fetch: vi.fn(), writes: vi.fn(), drafts: vi.fn(), backup: vi.fn(), task: null as ReturnType<typeof import("../app/TaskProvider").useTask> | null,
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.session) throw Error("Synthetic session required"); return fx.session; },
}));
vi.mock("../api/client", async load => {
  const original = await load<typeof import("../api/client")>();
  const blocked = Object.fromEntries(Object.keys(original.apiClient).map(key => [key, async () => {
    fx.unexpected(key);
    throw Error("No service authority in this suite");
  }]));
  return { ...original, apiClient: {
    ...blocked, listOrders: fx.orders, getDailyActions: fx.actions, listInventory: fx.inventory,
    listConsents: async () => ({ consents: [] }), getUdhaarSummary: async () => ({ entries: [] }),
  } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(), getPendingOperationCount: async () => 0,
  getOwnerSyncSummary: async () => ({ pending: [], unknown: [], needsReview: [], lastReceipt: null }),
  setOfflineSyncOwner: () => {}, flushPendingOperations: async () => { fx.writes(); throw Error("No sync"); },
  enqueueOfflineOperation: async () => { fx.writes(); throw Error("No writes"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const original = await load<typeof import("../app/coFounderStore")>();
  return { ...original, loadCoFounderState: () => original.EMPTY_COFOUNDER_STATE, saveCoFounderState: fx.writes };
});
vi.mock("../offline/db", async load => ({
  ...await load<typeof import("../offline/db")>(), listLocalDrafts: fx.drafts, saveLocalDraft: fx.backup, deleteLocalDraft: fx.writes,
}));
vi.mock("../app/TaskProvider", async load => {
  const actual = await load<typeof import("../app/TaskProvider")>();
  return { ...actual, useTask: () => {
    const task = actual.useTask();
    fx.task = task;
    return task;
  } };
});
const noop = () => {};
function session(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-money-token", founderId: "synthetic-money-owner",
    founderName: "Synthetic founder", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false, bootstrap: null,
    sliceFlags: { ENABLE_OFFLINE_SYNC: true, ENABLE_UDHAAR: true, ENABLE_STOREFRONT: false },
    domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: noop, setTheme: noop, setSilentMode: noop, toggleSilentMode: noop, setSlowVoice: noop,
    toggleSlowVoice: noop, setPracticeMode: noop, togglePracticeMode: noop, setHideAmounts: noop, toggleHideAmounts: noop,
    lockNow: noop, unlockSession: noop, setSessionFromAuth: noop, setSessionFromQaReset: noop,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: async () => {},
    logoutAndPurge: async () => {}, setHasPin: noop, setInactivityTimeoutSec: noop, setSliceFlags: noop, ...overrides,
  };
}

const get = (part: string) => screen.getByTestId("f04-money-" + part);
const absent = (part: string) => expect(screen.queryByTestId("f04-money-" + part)).not.toBeInTheDocument();
const click = (part: string) => fireEvent.click(get(part));
const change = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const reason = (value: string) => expect(get("clarify")).toHaveAttribute("data-reason", value);
const capture = () => {
  const button = get("review");
  const key = Object.keys(button).find(part => part.startsWith("__reactProps$"));
  if (!key) throw Error("Unable to retain current React callback");
  return (button as unknown as Record<string, { onClick: () => void }>)[key].onClick;
};
async function app(s: SessionContextValue = session()) {
  fx.session = s;
  history.replaceState(null, "", "/#/f04");
  const mounted = render(<App initialLanguage={s.effectiveLanguage} />);
  await screen.findByTestId("f04-flow");
  return (next: SessionContextValue) => act(async () => {
    fx.session = next;
    mounted.rerender(<App initialLanguage={next.effectiveLanguage} />);
  });
}
function currentNote(value: string) {
  expect(get("note")).toHaveValue(value);
}
beforeEach(() => {
  vi.clearAllMocks();
  fx.drafts.mockReset().mockResolvedValue([]);
  fx.backup.mockReset().mockResolvedValue(undefined);
  fx.orders.mockReset().mockResolvedValue([]);
  fx.inventory.mockReset().mockResolvedValue([]);
  fx.actions.mockReset().mockResolvedValue([]);
  vi.stubGlobal("fetch", fx.fetch);
});
afterEach(() => {
  try {
    expect(fx.unexpected).not.toHaveBeenCalled();
    expect(fx.fetch).not.toHaveBeenCalled();
    expect(fx.writes).not.toHaveBeenCalled();
  } finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.unstubAllGlobals();
    fx.session = null;
    fx.task = null;
  }
});

test("English actual App: literal planned ₹314 and uncertainty never become money, a draft, a parser request or a queue entry", async () => {
  await app();
  const literal = "  planned to pay ₹314 later, nothing received  ";
  change("note", literal);
  click("review"); reason("missingIntent"); absent("readback"); absent("amount");
  change("direction", "planned");
  click("review");
  expect(get("reviewed-direction")).toHaveTextContent("Only planned");
  expect(get("reviewed-note").textContent).toBe(literal);
  expect(get("readback")).toHaveTextContent("Do not record it");
  absent("reviewed-amount"); absent("ledger-direction");
  change("direction", "unknown");
  absent("readback");
  click("review");
  expect(get("reviewed-direction")).toHaveTextContent("I'm not sure");
  absent("amount"); absent("reviewed-amount"); absent("ledger-direction");
  expect(fx.task?.state.draft).toBeNull();
  expect(fx.task?.state.draftQueue).toEqual([]);
  expect(fx.task?.state.review).toBeNull();
  expect(fx.backup).not.toHaveBeenCalled();
  expect(screen.queryByTestId("compiler-save-offline")).not.toBeInTheDocument();
  expect(screen.queryByTestId("compiler-parse-voice")).not.toBeInTheDocument();
  expect(screen.getByTestId("compiler-flush-sync")).toBeVisible();
  expect(screen.getByTestId("f04-mic-record-btn")).toBeVisible();
  expect(screen.getByTestId("f04-orders-card")).toBeVisible();
  expect(screen.getByTestId("f04-stock-check")).toBeVisible();
  expect(screen.getByTestId("udhaar-tracker-card")).toBeVisible();
});

test.each([
  ["te", "౩౧౪.౦౧", "  repu కాదు, ₹౩౧౪?  ", "నాకు డబ్బు అందింది"],
  ["hi", "३१४.०१", "  kal नहीं, ₹३१४?  ", "मुझे पैसे मिले"],
] as const)("actual %s: founder must choose direction and enter exact native digits separately", async (language, native, literal, receivedLabel) => {
  await app(session({ language, effectiveLanguage: language }));
  change("note", literal);
  change("direction", "received");
  expect(get("amount")).toHaveValue("");
  click("review"); reason("missingAmount");
  change("amount", "0"); click("review"); reason("invalidAmount");
  change("amount", "1.239"); click("review"); reason("invalidAmount");
  change("amount", native); click("review");
  expect(get("reviewed-note").textContent).toBe(literal);
  expect(get("reviewed-direction").textContent).toBe(receivedLabel);
  expect(get("reviewed-amount").textContent).toBe("₹" + native);
  expect(get("ledger-direction")).toBeVisible();
  change("direction", "paid");
  expect(get("amount")).toHaveValue("");
  absent("readback");
  change("amount", native); click("review");
  expect(get("reviewed-direction").textContent).not.toBe(receivedLabel);
  expect(fx.task?.state.draft).toBeNull();
  expect(fx.task?.state.view).toBe("f04");
});

test("delivered but owed is not received; task-owned existing draft and its amount remain exactly unchanged", async () => {
  const owner = session().founderId;
  fx.drafts.mockResolvedValue([{
    owner_id: owner, draft_id: owner + ":active_entry_draft", revision: 8,
    payload: { draftId: "fixture-existing", kind: "expense", item: "Earlier item", amountInr: "21.30", note: "Earlier note" },
  }]);
  await app();
  await waitFor(() => expect(fx.task?.state.draft?.draftId).toBe("fixture-existing"));
  const earlier = fx.task?.state.draft;
  change("note", "Still due after delivery");
  change("direction", "owed");
  change("amount", "314.00");
  click("review");
  expect(get("reviewed-direction")).toHaveTextContent("I delivered, but the customer still owes me");
  expect(get("readback")).toHaveTextContent("not money received");
  expect(get("reviewed-amount")).toHaveTextContent("₹314.00");
  expect(get("ledger-direction")).toHaveTextContent("My Business → Daily Ledger & Credit");
  expect(fx.task?.state.draft).toBe(earlier);
  expect(fx.task?.state.draft).toMatchObject({ draftId: "fixture-existing", amountInr: "21.30", revision: 8 });
  expect(fx.task?.state.draftQueue).toEqual([]);
  expect(fx.task?.state.view).toBe("f04");
  for (const first of fx.backup.mock.calls) {
    expect(first[0]).toMatchObject({ payload: { draftId: "fixture-existing", amountInr: "21.30" } });
  }
});

test("same-turn stale review after edit/Clear and retired controls after Hide, pagehide, owner or route cannot restore old data", async () => {
  const rerender = await app();
  const literal = "NOT-A-SAVED-NOTE ₹314";
  change("note", literal); change("direction", "paid"); change("amount", "314");
  const staleAfterEdit = capture();
  act(() => { change("amount", "17.01"); staleAfterEdit(); });
  absent("readback");
  click("review"); expect(get("reviewed-amount")).toHaveTextContent("₹17.01");
  const staleAfterClear = capture();
  act(() => { click("clear"); staleAfterClear(); });
  absent("readback"); currentNote("");
  change("note", literal); change("direction", "paid"); change("amount", "314");
  const oldHide = capture();
  await rerender(session({ hideAmounts: true }));
  absent("intent");
  expect(document.body.textContent).not.toContain(literal);
  act(oldHide);
  await rerender(session());
  currentNote(""); absent("readback");
  change("note", literal); change("direction", "paid"); change("amount", "314");
  const oldPage = capture();
  act(() => { window.dispatchEvent(new Event("pagehide")); oldPage(); });
  currentNote(""); absent("readback");
  change("note", literal); change("direction", "paid"); change("amount", "314");
  const oldOwner = capture();
  await rerender(session({ generation: 2, founderId: "another-synthetic-owner", authToken: "another-synthetic-token" }));
  act(oldOwner);
  currentNote(""); absent("readback");
  change("note", literal); change("direction", "paid"); change("amount", "314");
  const oldRoute = capture();
  await act(async () => { fx.task?.navigate("home"); });
  absent("intent"); act(oldRoute);
  await act(async () => { fx.task?.navigate("f04"); });
  currentNote(""); absent("readback");
  expect(fx.backup).not.toHaveBeenCalled();
});

test("true guest can privately review a status, without Ledger directions or owner reads", async () => {
  await app(session({ phase: "guest", authToken: null, founderId: null }));
  change("note", "No payer details");
  change("direction", "received"); change("amount", "3.14"); click("review");
  expect(get("reviewed-amount")).toHaveTextContent("₹3.14");
  absent("ledger-direction");
  expect(fx.orders).not.toHaveBeenCalled();
  expect(fx.actions).not.toHaveBeenCalled();
  expect(fx.inventory).not.toHaveBeenCalled();
  expect(fx.task?.state.draft).toBeNull();
  expect(fx.backup).not.toHaveBeenCalled();
});

test("the existing My Business Ledger also uses private readback; submitting it does not open or alter the ordinary editor", async () => {
  const s = session();
  fx.session = s;
  history.replaceState(null, "", "/");
  render(<App initialLanguage="en" />);
  fireEvent.click(await screen.findByTestId("nav-business"));
  await act(async () => { fireEvent.click(screen.getByTestId("biz-tab-ledger")); });
  await screen.findByTestId("f04-flow");
  change("direction", "paid"); change("amount", "99.01"); click("review");
  expect(get("reviewed-amount")).toHaveTextContent("₹99.01");
  expect(get("ledger-direction")).toBeVisible();
  expect(fx.task?.state.draft).toBeNull();
  expect(fx.task?.state.draftQueue).toEqual([]);
  expect(fx.backup).not.toHaveBeenCalled();
});
