import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";

const data = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  inventory: vi.fn(), orders: vi.fn(), actions: vi.fn(), unexpected: vi.fn(), fetch: vi.fn(), writes: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!data.session) throw Error("Synthetic session required"); return data.session; },
}));
vi.mock("../api/client", async load => {
  const original = await load<typeof import("../api/client")>();
  const blocked = Object.fromEntries(Object.keys(original.apiClient).map(key => [key, async () => {
    data.unexpected(key);
    throw Error("No service authority in this suite");
  }]));
  return { ...original, apiClient: {
    ...blocked, listOrders: data.orders, getDailyActions: data.actions, listInventory: data.inventory,
    listConsents: async () => ({ consents: [] }),
  } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(), getPendingOperationCount: async () => 0,
  setOfflineSyncOwner: () => {}, enqueueOfflineOperation: async () => { data.writes(); throw Error("No writes"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const original = await load<typeof import("../app/coFounderStore")>();
  return { ...original, loadCoFounderState: () => original.EMPTY_COFOUNDER_STATE, saveCoFounderState: data.writes };
});

const noop = () => {};
function session(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "mock-stock-token", founderId: "mock-stock-founder",
    founderName: "Synthetic founder", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false, bootstrap: null,
    sliceFlags: { ENABLE_OFFLINE_SYNC: false, ENABLE_UDHAAR: false, ENABLE_STOREFRONT: false },
    domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: noop, setTheme: noop, setSilentMode: noop, toggleSilentMode: noop, setSlowVoice: noop,
    toggleSlowVoice: noop, setPracticeMode: noop, togglePracticeMode: noop, setHideAmounts: noop, toggleHideAmounts: noop,
    lockNow: noop, unlockSession: noop, setSessionFromAuth: noop, setSessionFromQaReset: noop,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: async () => {},
    logoutAndPurge: async () => {}, setHasPin: noop, setInactivityTimeoutSec: noop, setSliceFlags: noop, ...overrides,
  };
}
function row(id: string, ingredient_name: string, unit: string, stock_on_hand: string, record_version = 1) {
  return {
    id, ingredient_name, unit, stock_on_hand, record_version,
    per_meal_qty: "74215.000", unit_cost_inr: "94261.00",
    required_qty: "85120.44", to_buy_qty: "77105.82", total_estimated_cost_inr: "334208.99",
  };
}
const spools = row("spool-record", "A-grade thread", "spools", "32.000");
const glue = row("glue-record", "Binding glue", "kg", "12.250");
const paper = row("paper-record", "Art paper", "sheets", "unknown");
const get = (key: string) => screen.getByTestId("f04-stock-" + key);
const absent = (key: string) => expect(screen.queryByTestId("f04-stock-" + key)).not.toBeInTheDocument();
const change = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
const click = (key: string) => fireEvent.click(get(key));
async function app(s: SessionContextValue = session()) {
  data.session = s;
  history.replaceState(null, "", "/#/f04");
  const ui = render(<App initialLanguage={s.effectiveLanguage} />);
  if (s.hideAmounts) expect(screen.queryByTestId("f04-flow")).toBeNull();
  else await screen.findByTestId("f04-stock-check");
  return (next: SessionContextValue) => act(async () => {
    data.session = next;
    ui.rerender(<App initialLanguage={next.effectiveLanguage} />);
  });
}
function handler(element: HTMLElement, name: "onClick" | "onChange"): (event?: unknown) => void {
  const propsKey = Object.keys(element).find(key => key.startsWith("__reactProps$"));
  if (!propsKey) throw Error("Unable to capture current React props");
  const node = element as unknown as Record<string, Record<string, (event?: unknown) => void>>;
  return node[propsKey][name];
}
function amountPair(need: string, usable: string) {
  change("needed", need);
  change("usable", usable);
  click("attest");
}
beforeEach(() => {
  vi.clearAllMocks();
  data.inventory.mockReset().mockResolvedValue([spools, glue, paper]);
  data.orders.mockResolvedValue([]);
  data.actions.mockResolvedValue([]);
  vi.stubGlobal("fetch", data.fetch);
});
afterEach(() => {
  try {
    expect(data.fetch).not.toHaveBeenCalled();
    expect(data.unexpected).not.toHaveBeenCalled();
    expect(data.writes).not.toHaveBeenCalled();
  } finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.unstubAllGlobals();
    data.session = null;
  }
});

test.each([
  ["en", "4", "3", "1 spools"],
  ["te", "౪", "౩", "౧ spools"],
  ["hi", "४", "३", "१ spools"],
] as const)("actual %s owner checks explicitly counted usable material without pooling mixed records", async (language, needed, usable, expected) => {
  await app(session({ language, effectiveLanguage: language }));
  await screen.findByTestId("f04-stock-records");
  expect(data.inventory.mock.calls).toEqual([["mock-stock-token"]]);
  expect(get("material")).toHaveValue("");
  expect(screen.getByTestId("f04-orders-card")).toBeVisible();
  expect(within(get("records")).getByText("A-grade thread (spools)")).toBeVisible();
  expect(within(get("records")).getByText("Binding glue (kg)")).toBeVisible();
  expect(get("records")).toHaveTextContent(/32 spools|౩౨ spools|३२ spools/u);
  expect(get("check")).not.toHaveTextContent(/74215|94261|85120|77105|334208/u);
  expect(screen.queryByTestId("f04-save-stock-btn")).not.toBeInTheDocument();
  change("material", spools.id);
  expect(get("usable")).toHaveValue("");
  amountPair(needed, usable);
  absent("result");
  click("review");
  expect(get("gap")).toHaveTextContent(expected);
  expect(get("result")).not.toHaveTextContent(/Binding glue|Art paper/u);
  change("material", glue.id);
  absent("result");
  expect(get("needed")).toHaveValue("");
  expect(get("usable")).toHaveValue("");
  expect(get("attest")).not.toBeChecked();
  expect(data.inventory).toHaveBeenCalledTimes(1);
});

test("requires same-unit explicit usable count; zero and small fractional differences are exact", async () => {
  data.inventory.mockResolvedValueOnce([
    glue, paper, row("glue-pots", "Binding glue", "pots", "300"), row("bad-unit", "Unclear multipack", "kg/spool", "100"),
    row("duplicate", "Unclear A", "kg", "10"), row("duplicate", "Unclear B", "spools", "11"),
    row("same-a", "Undifferentiated", "sheets", "1"), row("same-b", "Undifferentiated", "sheets", "2"),
    row("bad-version", "Old malformed", "sheets", "32", 0),
  ]);
  await app();
  await screen.findByTestId("f04-stock-records");
  expect(get("check")).not.toHaveTextContent(/Unclear|Undifferentiated|Old malformed/u);
  expect(within(get("records")).getByText("Art paper (sheets)").closest("li")).toHaveTextContent("Last recorded on hand: Not recorded clearly");
  expect(within(get("records")).getByText("Binding glue (pots)").closest("li")).toHaveTextContent("300 pots");
  expect(within(get("records")).getByText("Binding glue (kg)").closest("li")).toHaveTextContent("12.25 kg");
  change("material", glue.id);
  change("needed", "0.301");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "missing");
  absent("result");
  change("usable", "0.300 kg");
  click("attest");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "invalid");
  absent("result");
  change("usable", "0.300");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "check");
  click("attest");
  click("review");
  expect(get("gap")).toHaveTextContent("0.001 kg");
  change("usable", "0");
  click("attest");
  click("review");
  expect(get("gap")).toHaveTextContent("0.301 kg");
  change("needed", "0");
  click("attest");
  click("review");
  expect(get("gap")).toHaveTextContent("0 kg");
});

test("same-batch edits and later Hide retire old review and input stamps", async () => {
  const update = await app();
  await screen.findByTestId("f04-stock-records");
  change("material", spools.id);
  amountPair("4", "3");
  const oldReview = handler(get("review"), "onClick");
  const oldUsable = handler(get("usable"), "onChange");
  const currentNeeded = handler(get("needed"), "onChange");
  act(() => {
    currentNeeded({ currentTarget: { value: "7" } });
    oldReview();
    oldUsable({ currentTarget: { value: "6" } });
  });
  expect(get("needed")).toHaveValue("7");
  expect(get("usable")).toHaveValue("3");
  absent("result");
  absent("clarify");
  click("attest");
  click("review");
  expect(get("gap")).toHaveTextContent("4 spools");
  const retireOnHide = handler(get("review"), "onClick");
  await update(session({ hideAmounts: true }));
  expect(screen.queryByTestId("f04-flow")).toBeNull();
  for (const key of ["check", "records", "material", "needed", "usable", "result"]) absent(key);
  expect(document.body).not.toHaveTextContent(/A-grade thread|Binding glue/u);
  act(() => retireOnHide());
  expect(data.inventory).toHaveBeenCalledTimes(1);
  data.inventory.mockResolvedValueOnce([row("fresh", "Fresh count paper", "sheets", "5")]);
  await update(session());
  await screen.findByTestId("f04-stock-records");
  expect(get("records")).toHaveTextContent("Fresh count paper");
  expect(get("records")).not.toHaveTextContent("A-grade thread");
  expect(get("material")).toHaveValue("");
  act(() => retireOnHide());
  absent("result");
  expect(data.inventory.mock.calls).toEqual([["mock-stock-token"],["mock-stock-token"]]);
});

test("late previous owner data cannot fill next owner's material list", async () => {
  let finishOld!: (value: ReturnType<typeof row>[]) => void;
  data.inventory.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
  const update = await app();
  expect(data.inventory.mock.calls).toEqual([["mock-stock-token"]]);
  data.inventory.mockResolvedValueOnce([row("current", "Current founder paper", "sheets", "2")]);
  await update(session({ founderId: "mock-founder-2", authToken: "mock-token-2", generation: 2 }));
  await screen.findByTestId("f04-stock-records");
  expect(data.inventory).toHaveBeenLastCalledWith("mock-token-2");
  await act(async () => { finishOld([row("opaque-old", "OLD_OWNER_STOCK_CANARY", "spools", "571")]); });
  expect(get("records")).toHaveTextContent("Current founder paper");
  expect(get("check")).not.toHaveTextContent("OLD_OWNER_STOCK_CANARY");
  expect(get("material")).toHaveValue("");
});

test("masked owner starts without a stock request; signed-out practice stays fictional", async () => {
  const update = await app(session({ hideAmounts: true }));
  expect(screen.queryByTestId("f04-flow")).toBeNull();
  absent("check"); absent("records");
  expect(data.inventory).not.toHaveBeenCalled();
  await update(session({ phase: "guest", founderId: null, authToken: null, generation: 2 }));
  await screen.findByTestId("f04-stock-records");
  expect(get("check")).toHaveTextContent("Fictional practice only");
  expect(get("records")).not.toHaveTextContent(/A-grade thread|Binding glue/u);
  change("material", "practice-thread");
  amountPair("3", "1");
  click("review");
  expect(get("gap")).toHaveTextContent("2 spools");
  expect(screen.getByTestId("trigger-cancel-plan-repair")).toBeVisible();
  expect(data.inventory).not.toHaveBeenCalled();
});
