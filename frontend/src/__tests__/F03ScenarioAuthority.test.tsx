import "@testing-library/jest-dom/vitest";
import {openAuthoredProfit,fixtureProfile,updateAuthoredProfit} from "./fixtures/openAuthoredProfit";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  preview: vi.fn(), persist: vi.fn(), history: vi.fn(), other: vi.fn(),
  fetch: vi.fn(() => Promise.reject(Error("No network in this test"))),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.session) throw Error("Missing test session"); return fx.session; },
}));
vi.mock("../api/client", async load => {
  const real = await load<typeof import("../api/client")>();
  const guarded = Object.fromEntries(Object.keys(real.apiClient).map(name => [name, async () => {
    fx.other(name); throw Error("Unpermitted API call: " + name);
  }]));
  return { ...real, apiClient: { ...guarded, getReviewedProfileBasis: async()=>fixtureProfile(), previewWhatIf: fx.preview, runWhatIf: fx.persist, listFinancialScenarios: fx.history,
  } };
});
vi.mock("../offline/syncWorker", () => ({
  getPendingOperationCount: async () => 0, setOfflineSyncOwner: () => {},
  enqueueOfflineOperation: async () => { throw Error("No writes"); }, flushPendingOperations: async () => { throw Error("No writes"); },
}));
vi.mock("../offline/db", async load => ({ ...await load<typeof import("../offline/db")>(),
  listLocalDrafts: async () => [], saveLocalDraft: async () => { throw Error("No drafts"); }, deleteLocalDraft: async () => { throw Error("No drafts"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const real = await load<typeof import("../app/coFounderStore")>();
  return { ...real, loadCoFounderState: () => real.EMPTY_COFOUNDER_STATE, saveCoFounderState: () => {} };
});

function session(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  const idle = () => {};
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-session-not-a-token",
    founderId: "synthetic-owner-not-an-id", founderName: "Fictional founder", hasPin: true,
    inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en", theme: "light",
    silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false,
    bootstrap: null, sliceFlags: {
      ENABLE_OFFLINE_SYNC: false, enable_cash_close: true, enable_quotes: true,
      ENABLE_LEDGER_CASH_CLOSE_PREVIEW: true, ENABLE_CUSTOMER_OFFER_PREVIEW: true,
    },
    domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle,
    setSlowVoice: idle, toggleSlowVoice: idle, setPracticeMode: idle, togglePracticeMode: idle,
    setHideAmounts: idle, toggleHideAmounts: idle, lockNow: idle, unlockSession: idle,
    setSessionFromAuth: idle, setSessionFromQaReset: idle, refreshAccount: async () => {},
    refreshCapitalFirewall: async () => null, refreshConsents: async () => {},
    logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle,
    ...overrides,
  };
}


function projection(key: string | null, profit = "312.50") {
  return {
    saved: false,
    review_key: key,
    business_category: "food",
    economic_archetype: "make_to_order",
    unit_label: "meal",
    fulfilled_meals: 10,
    fulfilled_units: 10,
    effective_unit_ingredient_cost_inr: "70.00",
    unit_contribution_margin_inr: "30.00",
    revenue_inr: "1000.00",
    ingredient_cost_inr: "700.00",
    wastage_cost_inr: "0.00",
    committed_cancellation_loss_inr: "0.00",
    total_operating_cost_inr: "700.00",
    actual_profit_inr: profit,
    cash_on_hand_inr: "362.50",
    customer_advances_liability_inr: "200.00",
    credit_receivables_inr: "0.00",
    supplier_credit_payable_inr: "0.00",
    owner_draw_inr: "150.00",
    working_capital_needed_inr: "700.00",
    exceeds_business_limit: false,
    break_even_achievable: true,
    hourly_earnings_inr: "78.13",
    zero_hour_guard_triggered: false,
    capacity_cap_exceeded: false,
    imputed_founder_labour_cost_inr: "0.00",
    profit_after_founder_labour_inr: "312.50",
    shocked_plus_20_unit_cost_inr: "84.00",
    shocked_plus_20_profit_inr: "172.50",
    high_debt_risk: false,
    proposed_monthly_emi_inr: "0.00",
    estimated_monthly_profit_inr: "7812.50",
    cancellation_mode: "none",
    llm_math_replaced: false,
    explanation_te: "తెలుగు వివరణ",
    explanation_en: "English explanation",
    explanation_hi: "सर्वर से सत्यापित मुनाफा ₹312.50 है।",
  };
}

const SAVE = "f03-save-scenario-btn";
function deferred<T>() {
  let yes!: (value: T) => void;
  const promise = new Promise<T>(resolve => { yes = resolve; });
  return { promise, yes };
}
function retainedClick(node: HTMLElement) {
  const prop = Object.keys(node).find(k => k.startsWith("__reactProps$"))!;
  return (node as unknown as Record<string, { onClick: () => void }>)[prop].onClick;
}
async function open(owner = session()) {
  fx.session = owner;
  window.history.replaceState(null, "", "/#/f03");
  const ui = render(<App initialLanguage="en" />);
  await screen.findByTestId("f03-flow");expect(fx.preview).not.toHaveBeenCalled();await openAuthoredProfit();
  return (next: SessionContextValue) => act(async () => {
    fx.session = next; ui.rerender(<App initialLanguage="en" />);
  });
}
const price = (value: string) => updateAuthoredProfit("price",value);
const keyA = "1".repeat(64), keyB = "2".repeat(64);
beforeEach(() => {
  vi.clearAllMocks(); fx.preview.mockReset(); fx.persist.mockReset(); fx.history.mockReset().mockResolvedValue([]);
  vi.stubGlobal("fetch", fx.fetch); vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
  try { expect(fx.other).not.toHaveBeenCalled(); expect(fx.fetch).not.toHaveBeenCalled(); }
  finally { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState(null,"","/"); fx.session=null; }
});

test("mount and reviewed changes of price and cost are unsaved; one deliberate click saves exactly the last issued inputs", async () => {
  fx.preview.mockResolvedValueOnce(projection(keyA)).mockResolvedValue(projection(keyB,"415.25"));
  fx.persist.mockResolvedValue({scenario_id:"fictional-ack",unit_label:"meal",business_category:"food",economic_archetype:"make_to_order"});
  await open(); expect(await screen.findByTestId("f03-unsaved")).toBeVisible();
  const stale = retainedClick(screen.getByTestId(SAVE));
  price("143"); act(stale);
  await waitFor(() => expect(screen.getByTestId("f03-actual-profit")).toHaveTextContent("415.25"));
  updateAuthoredProfit("cost","84");
  await screen.findByTestId("f03-unsaved");
  expect(fx.persist).not.toHaveBeenCalled(); expect(fx.preview).toHaveBeenCalledTimes(3);
  const last = fx.preview.mock.calls.at(-1)!;
  expect(last[0]).toMatchObject({selling_price_per_meal_inr:"143.00",ingredient_cost_per_meal_inr:"84.00",ingredient_cost_shock_percent:"0",customer_advances_inr:"0",owner_draw_inr:"0",expected_profile_basis:fixtureProfile().profile_basis});
  const submit = retainedClick(screen.getByTestId(SAVE));
  await act(async()=>{ submit(); submit(); });
  expect(fx.persist.mock.calls).toEqual([[last[0], fx.session!.authToken, undefined, keyB]]);
  expect(screen.queryByTestId("f03-unsaved")).toBeNull();
  expect(fx.history).toHaveBeenCalledTimes(2);
});

test("out-of-order replies and old Hide/account callbacks cannot issue Save", async () => {
  const late=deferred<ReturnType<typeof projection>>();
  fx.preview.mockReturnValueOnce(late.promise).mockResolvedValue(projection(keyB,"411.25"));
  const change=await open(); await waitFor(()=>expect(fx.preview).toHaveBeenCalledTimes(1));
  price("187"); await screen.findByTestId("f03-unsaved");
  await act(async()=>late.yes(projection(keyA,"31.00")));
  expect(screen.getByTestId("f03-actual-profit")).toHaveTextContent("411.25");
  const old=retainedClick(screen.getByTestId(SAVE)); await change(session({hideAmounts:true}));
  expect(screen.queryByTestId("f03-actual-profit")).toBeNull(); act(old);
  await change(session({generation:2,founderId:"fictional-B",authToken:"fictional-B"}));expect(screen.queryByTestId("f03-actual-profit")).toBeNull();await openAuthoredProfit();
  await screen.findByTestId("f03-unsaved"); act(old);
  expect(fx.persist).not.toHaveBeenCalled();
});

test("unconfirmed save is not called unsaved or retried; a returned read-only projection cannot save",async()=>{
  fx.preview.mockResolvedValueOnce(projection(keyA)).mockResolvedValueOnce(projection(keyB)).mockResolvedValueOnce(projection(keyA)).mockResolvedValue(projection(null));
  fx.persist.mockRejectedValue(new Error("simulated lost acknowledgement"));
  await open(); await screen.findByTestId("f03-unsaved"); fireEvent.click(screen.getByTestId(SAVE));
  expect(await screen.findByText(/save was not confirmed/i)).toBeVisible();
  expect(screen.queryByTestId("f03-unsaved")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Check saved scenarios"}));
  price("152");await screen.findByTestId("f03-unsaved");expect(screen.getByTestId(SAVE)).toBeEnabled();expect(fx.persist).toHaveBeenCalledTimes(1);
  price("100"); await screen.findByText(/save was not confirmed/i);
  expect(screen.getByTestId(SAVE)).toBeDisabled();expect(fx.persist).toHaveBeenCalledTimes(1);
  price("153");await screen.findByTestId("f03-context-review");expect(screen.queryByTestId(SAVE)).toBeNull();expect(fx.persist).toHaveBeenCalledTimes(1);
});
