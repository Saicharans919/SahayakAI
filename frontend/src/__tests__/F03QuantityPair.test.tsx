import "@testing-library/jest-dom/vitest";
import {openAuthoredProfit,fixtureProfile} from "./fixtures/openAuthoredProfit";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  pair: vi.fn(), preview: vi.fn(), persist: vi.fn(), history: vi.fn(), other: vi.fn(),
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
  return { ...real, apiClient: { ...guarded, compareWhatIfQuantities: fx.pair, getReviewedProfileBasis: async()=>fixtureProfile(), previewWhatIf: fx.preview, runWhatIf: fx.persist, listFinancialScenarios: fx.history,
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


const keyA="a".repeat(64), keyB="b".repeat(64);
const issued=(q:number,key:string)=>({...projection(key,q===5?"150.00":"300.00"), fulfilled_units:q,
  fulfilled_meals:q,working_capital_needed_inr:q===5?"350.00":"700.00",exceeds_business_limit:q===10,
  unit_contribution_margin_inr:"30.00",unit_label:"meal"});
const leg=(q:number)=>({planned_units:q,projected_fulfilled_units:q,projected_profit_inr:q===5?"150.00":"300.00",
  working_capital_needed_inr:q===5?"350.00":"700.00",unit_contribution_margin_inr:"30.00",
  time_capacity_limited:false,exceeds_business_limit:q===10});
const answer=()=>({saved:false,unit_label:"meal",reviewed_business_limit_inr:"500.00",
  base:leg(10),alternate:leg(5),working_capital_delta_inr:"-350.00",projected_profit_delta_inr:"-150.00"});
const field=(id:string)=>screen.getByTestId(id);
function oldClick(el:HTMLElement) { const k=Object.keys(el).find(x=>x.startsWith("__reactProps$"))!;
  return (el as unknown as Record<string,{onClick:()=>void}>)[k].onClick; }
async function setup() {
  fx.session=session();
  window.history.replaceState(null,"","/#/f03");const ui=render(<App initialLanguage="en"/>);
  expect(fx.preview).not.toHaveBeenCalled();await openAuthoredProfit();await screen.findByTestId("f03-open-pair");
  return (next:SessionContextValue)=>act(async()=>{fx.session=next;ui.rerender(<App initialLanguage="en"/>);});
}
async function compare() {
  fireEvent.click(field("f03-open-pair"));expect(field("f03-pair-run")).toBeDisabled();
  fireEvent.click(field("f03-pair-anchor"));fireEvent.change(field("f03-pair-b"),{target:{value:"5"}});
  await act(async()=>{fireEvent.click(field("f03-pair-run"));});
}
beforeEach(()=>{vi.clearAllMocks();fx.preview.mockReset().mockImplementation(async body=>issued(body.daily_meals,body.daily_meals===5?keyB:keyA));
  fx.pair.mockReset().mockResolvedValue(answer());fx.history.mockResolvedValue([]);fx.persist.mockResolvedValue({scenario_id:"test-only",unit_label:"meal",business_category:"food",economic_archetype:"make_to_order"});
  vi.stubGlobal("fetch",fx.fetch);vi.spyOn(window,"scrollTo").mockImplementation(()=>{});});
afterEach(()=>{try{expect(fx.fetch).not.toHaveBeenCalled();expect(fx.other).not.toHaveBeenCalled();}
  finally {cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();fx.session=null;window.history.replaceState(null,"","/");}});
test("two quantities, one checked basis, exact tradeoff and no save without separate action", async()=>{
  await setup();expect(fx.pair).not.toHaveBeenCalled();const firstSave=oldClick(field("f03-save-scenario-btn"));
  await compare();await screen.findByTestId("f03-pair-result");act(firstSave);
  expect(field("f03-save-scenario-btn")).toBeDisabled();expect(fx.persist).not.toHaveBeenCalled();
  expect(field("f03-pair-result")).toHaveTextContent("₹700.00");expect(field("f03-pair-result")).toHaveTextContent("₹350.00");
  expect(field("f03-pair-result")).toHaveTextContent("Within the business limit");expect(field("f03-pair-result")).toHaveTextContent("₹-150.00");
  expect(fx.pair.mock.calls[0][0]).toEqual({base:fx.preview.mock.calls[0][0],base_review_key:keyA,alternative_quantity:5});
  fireEvent.click(field("f03-pair-choose-1"));act(firstSave);expect(fx.preview).toHaveBeenCalledTimes(1);fireEvent.click(field("f03-unit-assumptions"));fireEvent.click(field("f03-preview-current"));
  await waitFor(()=>expect(fx.preview.mock.calls.at(-1)![0].daily_meals).toBe(5));
  await screen.findByTestId("f03-open-pair");expect(fx.persist).not.toHaveBeenCalled();
  await act(async()=>{fireEvent.click(field("f03-save-scenario-btn"));});expect(fx.persist.mock.calls[0][3]).toBe(keyB);
});
test("late pair cannot cross an edit or Hide; changed-cap error can only recheck, not authorize either leg",async()=>{
  let finish!:(v:ReturnType<typeof answer>)=>void;fx.pair.mockReturnValueOnce(new Promise(ok=>{finish=ok;}));
  const change=await setup();await compare();
  fireEvent.change(field("f03-pair-b"),{target:{value:"6"}});
  await act(async()=>finish(answer()));expect(screen.queryByTestId("f03-pair-result")).toBeNull();
  fx.pair.mockRejectedValueOnce({code:"WHAT_IF_CONTEXT_REVIEW_REQUIRED"});
  await act(async()=>{fireEvent.click(field("f03-pair-run"));});await screen.findByText(/no comparison available/i);
  expect(field("f03-save-scenario-btn")).toBeDisabled();expect(fx.pair).toHaveBeenCalledTimes(2);
  await change(session({hideAmounts:true}));expect(screen.queryByTestId("f03-quantity-pair")).toBeNull();
  await change(session({generation:2,founderId:"other",authToken:"other"}));expect(screen.queryByTestId("f03-open-pair")).toBeNull();await openAuthoredProfit();await screen.findByTestId("f03-open-pair");
  expect(fx.persist).not.toHaveBeenCalled();expect(screen.queryByTestId("f03-pair-result")).toBeNull();
});
