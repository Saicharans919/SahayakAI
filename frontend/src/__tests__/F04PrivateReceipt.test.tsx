import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, debits: vi.fn(), unexpected: vi.fn(), fetch: vi.fn(), writes: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.session) throw Error("Synthetic session required"); return fx.session; },
}));
vi.mock("../api/client", async load => {
  const original = await load<typeof import("../api/client")>();
  const blocked = Object.fromEntries(Object.keys(original.apiClient).map(key => [key, async () => {
    fx.unexpected(key);
    throw Error("Only synthetic reads were approved in this suite");
  }]));
  return { ...original, apiClient: {
    ...blocked, listOrders: async () => [], getDailyActions: async () => [], listInventory: async () => [],
    listConsents: async () => ({ consents: [] }), getUdhaarSummary: fx.debits,
  } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(), getPendingOperationCount: async () => 0,
  setOfflineSyncOwner: () => {}, enqueueOfflineOperation: async () => { fx.writes(); throw Error("No writes"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const original = await load<typeof import("../app/coFounderStore")>();
  return { ...original, loadCoFounderState: () => original.EMPTY_COFOUNDER_STATE, saveCoFounderState: fx.writes };
});
const idle = () => {};
function session(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-debt-token", founderId: "synthetic-debt-owner",
    founderName: "Synthetic founder", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false,
    bootstrap: null, sliceFlags: { ENABLE_OFFLINE_SYNC: false, ENABLE_UDHAAR: true, ENABLE_STOREFRONT: false },
    domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle,
    toggleSlowVoice: idle, setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle,
    lockNow: idle, unlockSession: idle, setSessionFromAuth: idle, setSessionFromQaReset: idle,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: async () => {},
    logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...overrides,
  };
}
function debt(txn_id: string, outstanding_inr: string, customer_label = "Synthetic buyer") {
  return { txn_id, outstanding_inr, customer_label, created_at: "2030-02-12T12:01:00+00:00",
    original_amount_inr: Number.isFinite(Number(outstanding_inr))?(Number(outstanding_inr)+12).toFixed(2):"unknown", settled_amount_inr: "12.00", whatsapp_reminder_text: "REMINDER_CANARY" };
}
const summary = (...entries: ReturnType<typeof debt>[]) =>
  ({ entries, total_owed_to_me_inr: "55591.10", open_accounts_count: 99 });
const get = (key: string) => screen.getByTestId("f04-due-" + key);
const absent = (key: string) => expect(screen.queryByTestId("f04-due-" + key)).not.toBeInTheDocument();
const click = (key: string) => fireEvent.click(get(key));
const change = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
const choose = (id: string) => change("select", id);
const value = (amount: string) => { change("mode", "received"); change("relation","new_excluded"); change("amount", amount); };
const card = () => screen.getByTestId("udhaar-tracker-card");
async function app(s: SessionContextValue = session()) {
  fx.session = s;
  history.replaceState(null, "", "/#/f04");
  const ui = render(<App initialLanguage={s.effectiveLanguage} />);
  if (s.hideAmounts) expect(screen.queryByTestId("f04-flow")).toBeNull();
  else await screen.findByTestId("f04-flow");
  return (next: SessionContextValue) => act(async () => {
    fx.session = next;
    ui.rerender(<App initialLanguage={next.effectiveLanguage} />);
  });
}
function handler(element: HTMLElement, name: "onClick" | "onChange"): (event?: unknown) => void {
  const propsKey = Object.keys(element).find(key => key.startsWith("__reactProps$"));
  if (!propsKey) throw Error("Unable to capture current React props");
  const node = element as unknown as Record<string, Record<string, (event?: unknown) => void>>;
  return node[propsKey][name];
}
beforeEach(() => {
  vi.clearAllMocks();
  fx.debits.mockReset().mockResolvedValue(summary(debt("debt40", "40.00"), debt("debt88", "88.10")));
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
  }
});

test.each([
  ["en", "15", "₹25.00", "₹40.00"],
  ["te", "౧౫", "₹౨౫.౦౦", "₹౪౦.౦౦"],
  ["hi", "१५", "₹२५.००", "₹४०.००"],
] as const)("actual %s owner privately checks ₹15 against the selected ₹40 exact record", async (language, entered, remaining, recorded) => {
  await app(session({ language, effectiveLanguage: language }));
  await screen.findByTestId("f04-due-select");
  expect(fx.debits.mock.calls).toEqual([["synthetic-debt-token"]]);
  expect(get("select")).toHaveValue("");
  expect(get("records").querySelectorAll("li")).toHaveLength(2);
  expect(get("records")).toHaveTextContent("2030-02-12");
  expect(card()).not.toHaveTextContent(/REMINDER_CANARY|44[,.]?99[23]|55[,.]?591/u);
  expect(screen.queryByTestId("udhaar-record-btn")).not.toBeInTheDocument();
  expect(screen.queryByTestId("udhaar-settle-debt40")).not.toBeInTheDocument();
  expect(screen.getByTestId("f04-stock-check")).toBeVisible();
  expect(screen.getByTestId("f04-orders-card")).toBeVisible();
  choose("debt40");
  expect(get("basis")).toHaveTextContent(recorded);
  expect(get("mode")).toHaveValue("");
  value(entered);
  absent("result");
  click("review");
  expect(get("remaining")).toHaveTextContent(remaining);
  expect(get("basis")).toHaveTextContent(recorded);
  expect(fx.debits).toHaveBeenCalledTimes(1);
  choose("debt88");
  expect(get("mode")).toHaveValue("");
  absent("result");
  absent("amount");
});

test("unanswered, unknown, deliberate none, above balance and exact full receipt are different", async () => {
  await app();
  await screen.findByTestId("f04-due-select");
  choose("debt40");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "missing");
  change("mode", "unknown");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "unknownResult");
  absent("result");
  value("");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "missing");
  change("amount", "0");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "invalid");
  change("amount", "40.01");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "above");
  absent("remaining");
  change("mode", "none");
  click("review");
  expect(get("stated")).toHaveTextContent("₹0.00");
  expect(get("remaining")).toHaveTextContent("₹40.00");
  value("40.00");
  click("review");
  expect(get("remaining")).toHaveTextContent("₹0.00");
  expect(get("basis")).toHaveTextContent("₹40.00");
  expect(get("result")).toHaveTextContent("No payment, balance change or record was made.");
});

test("malformed or unavailable reads never suggest zero due or allow stale input", async () => {
  fx.debits.mockRejectedValueOnce(Error("synthetic unavailable")).mockResolvedValueOnce({
    total_owed_to_me_inr: "0.00", open_accounts_count: 0,
  }).mockResolvedValueOnce(summary(debt("bad-row", "unknown", "Unreadable balance"),
    debt("duplicate", "40.00"), debt("duplicate", "88.00")));
  await app();
  expect(await screen.findByText(/amount due is unknown/)).toBeVisible();
  absent("select");
  absent("result");
  expect(card()).not.toHaveTextContent("₹0.00");
  click("refresh");
  expect(await screen.findByText(/amount due is unknown/)).toBeVisible();
  click("refresh");
  expect(await screen.findByTestId("f04-due-unresolved")).toBeVisible();
  expect(card()).not.toHaveTextContent(/Unreadable balance|₹\s*\d/u);
  absent("select");
});

test("retained review is invalid after same-batch edit and explicit refresh; Hide and route clear it", async () => {
  const update = await app();
  await screen.findByTestId("f04-due-select");
  choose("debt40");
  value("15");
  const oldReview = handler(get("review"), "onClick");
  const edit = handler(get("amount"), "onChange");
  act(() => { edit({ currentTarget: { value: "14.99" } }); oldReview(); });
  absent("result");
  click("review");
  expect(get("remaining")).toHaveTextContent("₹25.01");
  const refresh = handler(get("refresh"), "onClick");
  const retire = handler(get("review"), "onClick");
  fx.debits.mockResolvedValueOnce(summary(debt("debt40", "30.00")));
  await act(async () => { refresh(); retire(); });
  expect(get("select")).toHaveValue("");
  absent("result");
  expect(get("records")).toHaveTextContent("₹30.00");
  choose("debt40");
  value("15");
  click("review");
  expect(get("remaining")).toHaveTextContent("₹15.00");
  const hidden = handler(get("review"), "onClick");
  await update(session({ hideAmounts: true }));
  act(() => hidden());
  expect(screen.queryByTestId("f04-flow")).toBeNull();
  expect(screen.queryByTestId("udhaar-tracker-card")).toBeNull();
  absent("records");
  absent("amount");
  absent("result");
  expect(document.body).not.toHaveTextContent("Synthetic buyer");
  expect(fx.debits).toHaveBeenCalledTimes(2);
  fx.debits.mockResolvedValueOnce(summary(debt("debt40", "32.00", "Fresh owner buyer")));
  await update(session());
  await screen.findByTestId("f04-due-select");
  expect(get("select")).toHaveValue("");
  expect(get("records")).toHaveTextContent("Fresh owner buyer");
  expect(get("records")).toHaveTextContent("₹32.00");
  expect(fx.debits).toHaveBeenCalledTimes(3);
  act(() => hidden()); absent("result");
  choose("debt40");
  value("2");
  const priorRoute = handler(get("review"), "onClick");
  fireEvent.click(screen.getByTestId("back-home-btn"));
  expect(screen.queryByTestId("udhaar-tracker-card")).not.toBeInTheDocument();
  act(() => priorRoute());
  fireEvent.click(screen.getByTestId("nav-business"));
  fireEvent.click(await screen.findByTestId("biz-tab-ledger"));
  await screen.findByTestId("f04-due-select");
  expect(get("select")).toHaveValue("");
  absent("result");
  expect(fx.debits.mock.calls).toEqual(Array(4).fill(["synthetic-debt-token"]));
});

test("pending old owner read cannot reveal records; guest, masked and disabled state read nothing", async () => {
  let finishOld!: (value: ReturnType<typeof summary>) => void;
  fx.debits.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
  const update = await app(session({ hideAmounts: true }));
  expect(screen.queryByTestId("f04-flow")).toBeNull();
  expect(screen.queryByTestId("udhaar-tracker-card")).toBeNull();
  expect(fx.debits).not.toHaveBeenCalled();
  await update(session());
  expect(fx.debits.mock.calls).toEqual([["synthetic-debt-token"]]);
  await update(session({ generation: 2, authToken: "founder-two-token", founderId: "founder-two" }));
  await screen.findByTestId("f04-due-select");
  expect(fx.debits).toHaveBeenLastCalledWith("founder-two-token");
  await act(async () => { finishOld(summary(debt("old", "90.00", "OLD_FOUNDER_CANARY"))); });
  expect(card()).not.toHaveTextContent("OLD_FOUNDER_CANARY");
  await update(session({ generation: 3, phase: "guest", authToken: null, founderId: null }));
  expect(card()).toHaveTextContent("Practice only.");
  absent("select");
  absent("records");
  await update(session({ generation: 4, sliceFlags: { ENABLE_OFFLINE_SYNC: false, ENABLE_UDHAAR: false } }));
  expect(screen.queryByTestId("udhaar-tracker-card")).not.toBeInTheDocument();
  expect(fx.debits).toHaveBeenCalledTimes(2);
});

test.each(["en","te","hi"] as const)("%s direct F04: money the books already include is not a second receipt",async l=>{
 const row={...debt("sale","380.00"),original_amount_inr:"500.00",settled_amount_inr:"120.00"};
 fx.debits.mockResolvedValueOnce(summary(row));await app(session({language:l,effectiveLanguage:l}));await screen.findByTestId("f04-due-select");choose("sale");
 const digits=(s:string)=>s.replace(/\d/g,c=>String.fromCodePoint((l==="te"?0xc66:l==="hi"?0x966:48)+Number(c))),money=(s:string)=>"₹"+digits(s);
 change("mode","received");expect(get("relation")).toHaveValue("");change("amount",digits("120"));click("review");absent("remaining");
 const check=(relation:string,raw:string,remaining:string,additional:string)=>{change("relation",relation);change("amount",digits(raw));click("review");expect(get("remaining").textContent).toBe(money(remaining));expect(get("additional").textContent).toBe(money(additional));};
 check("already_reflected","120","380.00","0.00");check("new_excluded","120","260.00","120.00");check("total_received_to_date","120","380.00","0.00");check("total_received_to_date","150","350.00","30.00");
 change("amount",digits("119"));click("review");expect(get("clarify")).toHaveAttribute("data-reason","below_recorded");absent("remaining");
 change("amount",digits("501"));click("review");expect(get("clarify")).toHaveAttribute("data-reason","above");absent("remaining");
 change("relation","unknown");click("review");expect(get("clarify")).toHaveAttribute("data-reason","unknown_basis");absent("remaining");
 expect(fx.debits).toHaveBeenCalledTimes(1);expect(fx.writes).not.toHaveBeenCalled();
});
test("an inconsistent direct F04 record has no arithmetic even if the stated amount fits the displayed outstanding",async()=>{
 fx.debits.mockResolvedValueOnce(summary({...debt("bad","380.00"),original_amount_inr:"500.00",settled_amount_inr:"119.00"}));await app();await screen.findByTestId("owner-receipt-inconsistent");
 absent("select");absent("basis");absent("remaining");absent("mode");expect(get("records").querySelector("strong")).toBeNull();expect(fx.debits).toHaveBeenCalledTimes(1);
});
