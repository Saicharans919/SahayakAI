import "@testing-library/jest-dom/vitest";
import {openAuthoredProfit,fixtureProfile,updateAuthoredProfit} from "./fixtures/openAuthoredProfit";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { ApiError } from "../api/client";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, preview: vi.fn(), pair: vi.fn(), save: vi.fn(),
  history: vi.fn(), pilots: vi.fn(), unexpected: vi.fn(), fetch: vi.fn(), writes: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.session) throw Error("Missing synthetic owner"); return fx.session; },
}));
vi.mock("../api/client", async load => {
  const original = await load<typeof import("../api/client")>();
  const blocked = Object.fromEntries(Object.keys(original.apiClient).map(key => [key, async () => {
    fx.unexpected(key);
    throw Error("No external service in this fixture");
  }]));
  return { ...original, apiClient: {
    ...blocked, getReviewedProfileBasis: async()=>fixtureProfile(), previewWhatIf: fx.preview, compareWhatIfQuantities: fx.pair, runWhatIf: fx.save,
    listFinancialScenarios: fx.history, listPilotExperiments: fx.pilots, listConsents: async () => ({ consents: [] }),
  } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(), getPendingOperationCount: async () => 0,
  setOfflineSyncOwner: () => {}, enqueueOfflineOperation: async () => { fx.writes(); throw Error("No real writes"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const original = await load<typeof import("../app/coFounderStore")>();
  return { ...original, loadCoFounderState: () => original.EMPTY_COFOUNDER_STATE, saveCoFounderState: fx.writes };
});

const idle = () => {};
let selectLanguage: SessionContextValue["selectLanguage"];
function session(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-review-token", founderId: "synthetic-review-owner",
    founderName: "Synthetic founder", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false, bootstrap: null,
    sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle,
    toggleSlowVoice: idle, setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle,
    lockNow: idle, unlockSession: idle, setSessionFromAuth: idle, setSessionFromQaReset: idle,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: async () => {},
    logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...overrides,
  };
}
const hold = () => new ApiError("UNASSERTED_PRIVATE_SERVER_CAUSE", 409, "WHAT_IF_CONTEXT_REVIEW_REQUIRED");
const key = "a".repeat(64), newKey = "b".repeat(64);
function projection(review_key = key, actual_profit_inr = "918.27") {
  return {
    saved: false, review_key, business_category: "food", economic_archetype: "make_to_order", unit_label: "meal",
    fulfilled_meals: 10, fulfilled_units: 10, effective_unit_ingredient_cost_inr: "63.00",
    unit_contribution_margin_inr: "30.00", revenue_inr: "1000.00", ingredient_cost_inr: "630.00",
    wastage_cost_inr: "0.00", committed_cancellation_loss_inr: "0.00", total_operating_cost_inr: "650.00",
    actual_profit_inr, cash_on_hand_inr: "360.00", customer_advances_liability_inr: "200.00",
    credit_receivables_inr: "0.00", supplier_credit_payable_inr: "0.00", owner_draw_inr: "150.00",
    working_capital_needed_inr: "700.00", exceeds_business_limit: false, zero_hour_guard_triggered: false,
    hourly_earnings_inr: "78.01", capacity_cap_exceeded: false, shocked_plus_20_profit_inr: "218.45",
    estimated_monthly_profit_inr: "12345.00", explanation_en: "Synthetic prior reviewed projection",
    explanation_hi: "Synthetic prior Hindi projection", explanation_te: "Synthetic prior Telugu projection",
  };
}
const id = (part: string) => "f03-" + part;
const get = (part: string) => screen.getByTestId(id(part));
const absent = (part: string) => expect(screen.queryByTestId(id(part))).not.toBeInTheDocument();
const click = (part: string) => fireEvent.click(get(part));
const edit = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
function handler(node: HTMLElement, name: "onChange" | "onClick"): (e?: unknown) => void {
  const prop = Object.keys(node).find(key => key.startsWith("__reactProps$"));
  if (!prop) throw Error("Missing test render props");
  return (node as unknown as Record<string, Record<string, (e?: unknown) => void>>)[prop][name];
}
async function app(s: SessionContextValue, myBusiness = false) {
  fx.session = s;
  history.replaceState(null, "", myBusiness ? "/#/business" : "/#/f03");
  const ui = render(<App initialLanguage={s.effectiveLanguage} />);
  if (myBusiness) fireEvent.click(await screen.findByTestId("biz-tab-profit"));
  await screen.findByTestId("f03-flow");expect(fx.preview).not.toHaveBeenCalled();await openAuthoredProfit();
  return (next: SessionContextValue) => act(async () => {
    fx.session = next;
    ui.rerender(<App initialLanguage={next.effectiveLanguage} />);
  });
}
function noCurrentProjection() {
  for (const part of ["actual-profit", "cash-on-hand", "server-explanation", "open-pair", "pair-result", "save-scenario-btn"]) absent(part);
}
const waitPastAuto = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 250)); });
beforeEach(() => {
  vi.clearAllMocks();
  selectLanguage = () => {};
  fx.preview.mockReset().mockResolvedValue(projection());
  fx.pair.mockReset();
  fx.save.mockReset();
  fx.history.mockResolvedValue([]);
  fx.pilots.mockResolvedValue([]);
  vi.stubGlobal("fetch", fx.fetch);
});
afterEach(() => {
  try {
    expect(fx.fetch).not.toHaveBeenCalled();
    expect(fx.unexpected).not.toHaveBeenCalled();
    expect(fx.writes).not.toHaveBeenCalled();
  } finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.unstubAllGlobals();
    fx.session = null;
  }
});

test.each([
  ["en", "Review your plan before continuing"],
  ["te", "కొనసాగించే ముందు మీ ప్రణాళికను చూసుకోండి"],
  ["hi", "आगे बढ़ने से पहले अपनी योजना देखें"],
] as const)("direct %s typed preview hold gives manual directions, without a Retry or computed values", async (language, title) => {
  fx.preview.mockRejectedValueOnce(hold());
  await app(session({ language, effectiveLanguage: language }));
  await screen.findByTestId(id("context-review"));
  expect(get("context-review")).toHaveTextContent(title);
  expect(get("context-review")).not.toHaveTextContent("UNASSERTED_PRIVATE_SERVER_CAUSE");
  noCurrentProjection();
  absent("review-plan");
  absent("fresh-preview");
  absent("retry-btn");
  await waitPastAuto();
  expect(fx.preview).toHaveBeenCalledTimes(1);
  expect(fx.save).not.toHaveBeenCalled();
});

test("My Business review action opens the existing manual Plan and requires explicit fresh preview on return", async () => {
  fx.preview.mockRejectedValueOnce(hold()).mockResolvedValueOnce(projection(newKey, "742.19"));
  await app(session(), true);
  const plan = await screen.findByTestId(id("review-plan"));
  const oldPlan = handler(plan, "onClick");
  fireEvent.click(plan);
  expect(screen.getByTestId("biz-tab-plan")).toHaveAttribute("aria-selected", "true");
  expect(await screen.findByTestId("biz-manual-edit-plan")).toHaveAttribute("aria-expanded", "true");
  expect(await screen.findByTestId("f01-flow")).toBeVisible();
  expect(fx.pilots.mock.calls).toEqual([["synthetic-review-token"]]);
  expect(fx.save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("biz-tab-profit"));
  expect(await screen.findByTestId(id("open-example"))).toBeVisible(); await openAuthoredProfit(false);
  expect(await screen.findByTestId(id("fresh-preview"))).toBeVisible();
  act(() => oldPlan());
  expect(screen.getByTestId("biz-tab-profit")).toHaveAttribute("aria-selected", "true");
  noCurrentProjection();
  await waitPastAuto();
  expect(fx.preview).toHaveBeenCalledTimes(1);
  click("preview-current");
  expect(await screen.findByTestId(id("actual-profit"))).toHaveTextContent("742.19");
  expect(fx.preview).toHaveBeenCalledTimes(2);
  expect(fx.save).not.toHaveBeenCalled();
});

test("pair network failure offers Retry, then typed pair hold retires checked Save and stale pair controls", async () => {
  fx.pair.mockRejectedValueOnce(Error("synthetic transport loss")).mockRejectedValueOnce(hold());
  await app(session(), true);
  const retainedSave = handler(await screen.findByTestId(id("save-scenario-btn")), "onClick");
  fireEvent.click(await screen.findByTestId(id("open-pair")));
  click("pair-anchor");
  edit("pair-b", "6");
  click("pair-run");
  await screen.findByText("Retry comparison");
  expect(get("pair-run")).toBeEnabled();
  const retainedPair = handler(get("pair-run"), "onClick");
  click("pair-run");
  expect(await screen.findByTestId(id("context-review"))).toBeVisible();
  noCurrentProjection();
  absent("retry-btn");
  absent("quantity-pair");
  act(() => { retainedSave(); retainedPair(); });
  expect(fx.pair).toHaveBeenCalledTimes(2);
  expect(fx.preview).toHaveBeenCalledTimes(1);
  expect(fx.save).not.toHaveBeenCalled();
});

test("generic transport failure keeps Retry, typed checked Save hold cannot repeat or show the old preview", async () => {
  fx.preview.mockRejectedValueOnce(Error("synthetic transport loss")).mockResolvedValue(projection());
  fx.save.mockRejectedValueOnce(hold());
  await app(session(), true);
  const retry = await screen.findByTestId(id("retry-btn"));
  const retainedRetry = handler(retry, "onClick");
  expect(screen.queryByTestId(id("context-review"))).not.toBeInTheDocument();
  fireEvent.click(retry);
  const save = await screen.findByTestId(id("save-scenario-btn"));
  expect(get("actual-profit")).toHaveTextContent("918.27");
  const retainedSave = handler(save, "onClick");
  fireEvent.click(save);
  expect(await screen.findByTestId(id("context-review"))).toBeVisible();
  noCurrentProjection();
  absent("retry-btn");
  act(() => { retainedRetry(); retainedSave(); });
  expect(fx.preview).toHaveBeenCalledTimes(2);
  expect(fx.save).toHaveBeenCalledTimes(1);
});

test("delayed typed failures from edited/hidden owners do not create a hold on a newer scope", async () => {
  let rejectOld!: (error: Error) => void;
  fx.preview.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectOld = reject; }))
    .mockResolvedValue(projection(newKey, "654.32"));
  const update = await app(session());
  await waitFor(() => expect(fx.preview).toHaveBeenCalledTimes(1));
  updateAuthoredProfit("price", "142");
  expect(await screen.findByTestId(id("actual-profit"))).toHaveTextContent("654.32");
  await act(async () => rejectOld(hold()));
  absent("context-review");
  expect(get("actual-profit")).toHaveTextContent("654.32");
  fx.save.mockRejectedValueOnce(hold());
  click("save-scenario-btn");
  expect(await screen.findByTestId(id("context-review"))).toBeVisible();
  await update(session({ hideAmounts: true }));
  absent("context-review");
  noCurrentProjection();
  await update(session({ generation: 3, founderId: "new-synthetic-owner", authToken: "new-read-token" }));noCurrentProjection();await openAuthoredProfit();
  expect(await screen.findByTestId(id("actual-profit"))).toHaveTextContent("654.32");
  absent("context-review");
  expect(fx.save).toHaveBeenCalledTimes(1);
});

test("direct hold followed by real My Business navigation still needs a deliberate preview", async () => {
  fx.preview.mockRejectedValueOnce(hold());
  await app(session());
  await screen.findByTestId(id("context-review"));
  fireEvent.click(screen.getByTestId("back-home-btn"));
  fireEvent.click(screen.getByTestId("nav-business"));
  fireEvent.click(screen.getByTestId("biz-tab-profit"));
  expect(await screen.findByTestId(id("open-example"))).toBeVisible(); await openAuthoredProfit(false);
  expect(await screen.findByTestId(id("fresh-preview"))).toBeVisible();
  await waitPastAuto();
  expect(fx.preview).toHaveBeenCalledTimes(1);
  click("preview-current");
  expect(await screen.findByTestId(id("actual-profit"))).toBeVisible();
  expect(fx.preview).toHaveBeenCalledTimes(2);
  expect(fx.save).not.toHaveBeenCalled();
});
