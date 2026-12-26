import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { ApiError, type ReviewedBusinessProfileBasis } from "../api/client";
import { FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, preview: vi.fn(), pair: vi.fn(), save: vi.fn(),
  profile: vi.fn(), history: vi.fn(), pilots: vi.fn(), unexpected: vi.fn(), fetch: vi.fn(), writes: vi.fn(),
}));
vi.mock("../app/SessionProvider", async () => {
  const { createSyntheticF03ProfileProvider } = await import("./fixtures/syntheticF03Profile");
  const readSession = () => { if (!fx.session) throw Error("Missing synthetic owner"); return fx.session; };
  return { SessionProvider: createSyntheticF03ProfileProvider(readSession), useSession: readSession };
});
vi.mock("../api/client", async load => {
  const original = await load<typeof import("../api/client")>();
  const blocked = Object.fromEntries(Object.keys(original.apiClient).map(key => [key, async () => {
    fx.unexpected(key);
    throw Error("No external service in this fixture");
  }]));
  return { ...original, apiClient: {
    ...blocked, getReviewedProfileBasis: fx.profile, previewWhatIf: fx.preview, compareWhatIfQuantities: fx.pair, runWhatIf: fx.save,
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
    sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: FALLBACK_DOMAIN_PACKS, consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle,
    toggleSlowVoice: idle, setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle,
    lockNow: idle, unlockSession: idle, setSessionFromAuth: idle, setSessionFromQaReset: idle,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: async () => {},
    logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...overrides,
  };
}
const hold = () => new ApiError("UNASSERTED_PRIVATE_SERVER_CAUSE", 409, "WHAT_IF_CONTEXT_REVIEW_REQUIRED");
const key = "a".repeat(64);
const unitFixture = "basket";
const witness = { profile_id: "00000000-0000-4000-8000-000000000007", version: 7 };
function profile(override: Partial<ReviewedBusinessProfileBasis> = {}): ReviewedBusinessProfileBasis {
  return {
    profile_basis: witness, business_category: "food", economic_archetype: "make_to_order",
    unit_label: unitFixture, ...override,
  };
}
function projection(review_key = key, actual_profit_inr = "148.50") {
  return {
    saved: false, review_key, business_category: "food", economic_archetype: "make_to_order", unit_label: unitFixture,
    fulfilled_meals: 3, fulfilled_units: 3, effective_unit_ingredient_cost_inr: "30.50",
    unit_contribution_margin_inr: "49.50", revenue_inr: "240.00", ingredient_cost_inr: "91.50",
    wastage_cost_inr: "0.00", committed_cancellation_loss_inr: "0.00", total_operating_cost_inr: "91.50",
    actual_profit_inr, cash_on_hand_inr: "148.50", customer_advances_liability_inr: "0.00",
    credit_receivables_inr: "0.00", supplier_credit_payable_inr: "0.00", owner_draw_inr: "0.00",
    working_capital_needed_inr: "91.50", exceeds_business_limit: false, zero_hour_guard_triggered: false,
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
async function app(s: SessionContextValue, myBusiness = false, useRecordedUnit = true, strict = false) {
  fx.session = s;
  history.replaceState(null, "", myBusiness ? "/#/business" : "/#/f03");
  const node = (next: SessionContextValue) => {
    const view = <App initialLanguage={next.effectiveLanguage} />;
    return strict ? <StrictMode>{view}</StrictMode> : view;
  };
  let ui!: ReturnType<typeof render>;
  await act(async () => { ui = render(node(s)); });
  if (myBusiness) {
    const profit = await screen.findByTestId("biz-tab-profit");
    await act(async () => { fireEvent.click(profit); });
  }
  if (useRecordedUnit && s.authToken && !s.hideAmounts) {
    const choose = await screen.findByTestId(id("use-recorded-unit"));
    await act(async () => { fireEvent.click(choose); });
  }
  return (next: SessionContextValue) => act(async () => {
    fx.session = next;
    ui.rerender(node(next));
  });
}
function noCurrentProjection() {
  for (const part of ["actual-profit", "cash-on-hand", "server-explanation", "open-pair", "pair-result", "save-scenario-btn"]) absent(part);
}
beforeEach(() => {
  vi.clearAllMocks();
  selectLanguage = () => {};
  fx.profile.mockReset().mockResolvedValue(profile());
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


const fields = ["price", "cost", "units", "hours", "time", "waste", "overhead"] as const;
const values = ["80", "30.50", "3", "2", "0.50", "0", "0"];
function enter(language: "en" | "te" | "hi" = "en") {
  const native = { en: 48, te: 0x0c66, hi: 0x0966 }[language];
  fields.forEach((field, i) => edit("unit-" + field, values[i].replace(/[0-9]/g,
    digit => String.fromCharCode(native + Number(digit)))));
  click("unit-assumptions");
}
test.each(["en", "te", "hi"] as const)("%s actual Profit uses one current confirmed unit and own exact inputs, no pack projection", async (language) => {
  await app(session({ language, effectiveLanguage: language }), true);
  expect(await screen.findByTestId(id("recorded-unit"))).toHaveTextContent(unitFixture);
  expect(get("recorded-unit-entry")).not.toHaveTextContent(/\bmeal\b|9\.09/);
  expect(fx.profile.mock.calls).toEqual([["synthetic-review-token"]]);
  fields.forEach(field => expect(get("unit-" + field)).toHaveValue(""));
  absent("price-input"); absent("actual-profit"); absent("preview-current");
  expect(fx.preview).not.toHaveBeenCalled();
  click("unit-assumptions"); absent("preview-current");
  edit("unit-price", "80"); expect(get("unit-assumptions")).not.toBeChecked();
  enter(language);
  const action = await screen.findByTestId(id("preview-current"));
  expect(fx.preview).not.toHaveBeenCalled();
  fireEvent.click(action);
  expect(await screen.findByTestId(id("actual-profit"))).toHaveTextContent("148.50");
  expect(fx.preview).toHaveBeenCalledTimes(1);
  expect(fx.preview.mock.calls[0]).toEqual([{
    scenario_name: "food Check", scenario_type: "what_if", business_category: "food",
    economic_archetype: "make_to_order", unit_label: unitFixture, expected_profile_basis: witness,
    selling_price_per_meal_inr: "80.00", ingredient_cost_per_meal_inr: "30.50", daily_meals: 3,
    founder_hours_per_day: "2.00", hours_per_unit: "0.50", wastage_percent: "0.00", fixed_daily_overhead_inr: "0.00",
    ingredient_cost_shock_percent: "0", cancelled_orders: 0, ingredients_already_purchased: false,
    customer_advances_inr: "0", credit_sales_unpaid_inr: "0", supplier_credit_payable_inr: "0", owner_draw_inr: "0",
    proposed_monthly_emi_inr: "0", recoverable_ingredient_value_inr: "0", language_code: language + "-IN",
  }, "synthetic-review-token", expect.any(AbortSignal)]);
  expect(fx.save).not.toHaveBeenCalled();
});
test.each([
  { profile_basis: { ...witness, profile_id: "" } }, { profile_basis: { ...witness, version: 0 } },
  { business_category: "tailoring" }, { economic_archetype: "buy_resell" }, { unit_label: "  " },
  { profile_basis: { ...witness, version: 1.5 } },
] satisfies Partial<ReviewedBusinessProfileBasis>[])("unusable $unit_label or unconfirmed recorded scope withholds entirely: %o", async override => {
  fx.profile.mockResolvedValue(profile(override));
  await app(session());
  expect(await screen.findByTestId(id("recorded-unit-held"))).toBeVisible();
  noCurrentProjection();
  absent("recorded-unit-entry"); absent("review-plan");
  expect(fx.preview).not.toHaveBeenCalled(); expect(fx.save).not.toHaveBeenCalled();
});
test("active owner pair uses exact custom unit; owner unit changes on fresh route; retiring edits and Hide blocks old checked Save", async () => {
  const update = await app(session(), true);
  await screen.findByTestId(id("recorded-unit-entry"));
  enter(); click("preview-current");
  const stale = handler(await screen.findByTestId(id("save-scenario-btn")), "onClick");
  click("open-pair"); click("pair-anchor"); edit("pair-b", "4");
  fx.pair.mockRejectedValue(hold());
  click("pair-run");
  await screen.findByTestId(id("review-plan"));
  expect(fx.pair.mock.calls[0][0]).toMatchObject({ base: { unit_label: unitFixture, daily_meals: 3 }, base_review_key: key, alternative_quantity: 4 });
  act(() => stale()); expect(fx.save).not.toHaveBeenCalled();
  click("review-plan");
  expect(screen.getByTestId("biz-tab-plan")).toHaveAttribute("aria-selected", "true");
  expect(fx.preview).toHaveBeenCalledTimes(1);
  fx.profile.mockResolvedValue(profile({ unit_label: "చిన్న basket", profile_basis: { ...witness, version: 8 } }));
  await act(async () => { fireEvent.click(screen.getByTestId("biz-tab-profit")); });
  await act(async () => { click("use-recorded-unit"); });
  expect(await screen.findByTestId(id("recorded-unit"))).toHaveTextContent("చిన్న basket");
  fields.forEach(field => expect(get("unit-" + field)).toHaveValue(""));
  fx.preview.mockResolvedValue({ ...projection(), unit_label: "చిన్న basket" });
  enter(); click("preview-current");
  const staleSave = handler(await screen.findByTestId(id("save-scenario-btn")), "onClick");
  const currentChange = handler(get("unit-price"), "onChange");
  act(() => { currentChange({ currentTarget: { value: "90" } }); staleSave(); });
  expect(fx.save).not.toHaveBeenCalled();
  noCurrentProjection();
  await update(session({ hideAmounts: true }));
  absent("recorded-unit");
  act(() => staleSave());
  expect(fx.save).not.toHaveBeenCalled();
});
test("delayed owner profile and mismatched preview never offer current Save", async () => {
  let late!: (r: ReviewedBusinessProfileBasis) => void;
  fx.profile.mockImplementationOnce(() => new Promise(resolve => { late = resolve; }))
    .mockResolvedValueOnce(profile({ unit_label: "new basket", profile_basis: { ...witness, version: 8 } }));
  const update = await app(session());
  await waitFor(() => expect(fx.profile).toHaveBeenCalledTimes(1));
  await update(session({ hideAmounts: true }));
  absent("recorded-unit-entry");
  await update(session({ generation: 2, founderId: "different-fixture-owner", authToken: "different-fixture-token" }));
  await act(async () => { click("use-recorded-unit"); });
  expect(await screen.findByTestId(id("recorded-unit"))).toHaveTextContent("new basket");
  await act(async () => late(profile({ unit_label: "retired draft" })));
  expect(get("recorded-unit")).toHaveTextContent("new basket");
  expect(fx.profile.mock.calls).toEqual([["synthetic-review-token"], ["different-fixture-token"]]);
  enter(); click("preview-current");
  await screen.findByTestId(id("context-review"));
  noCurrentProjection();
  expect(fx.save).not.toHaveBeenCalled();
});
test("preview network failure remains Retry; no reviewed server key means no owner readout, pair or Save", async () => {
  fx.preview.mockRejectedValueOnce(Error("synthetic unavailable")).mockResolvedValueOnce({ ...projection(), review_key: null });
  await app(session());
  await screen.findByTestId(id("recorded-unit-entry"));
  enter(); click("preview-current");
  await screen.findByTestId(id("retry-btn"));
  click("retry-btn");
  await screen.findByTestId(id("context-review"));
  noCurrentProjection();
  expect(fx.preview).toHaveBeenCalledTimes(2);
  expect(fx.save).not.toHaveBeenCalled();
});
test("signed-out sample never enters an owner profile lookup or preview", async () => {
  await app(session({ phase: "guest", authToken: null, founderId: null }));
  expect(await screen.findByTestId(id("guest-note"))).toBeVisible();
  absent("price-input"); // The guest surface no longer invents a sample projection.
  absent("actual-profit"); absent("recorded-unit");
  expect(fx.profile).not.toHaveBeenCalled();
  expect(fx.preview).not.toHaveBeenCalled(); expect(fx.save).not.toHaveBeenCalled();
});

test("one deliberate current checked Save uses the exact custom preview; retained Preview and duplicate Save are inert", async () => {
  fx.save.mockResolvedValue({ scenario_id: "synthetic-check-ack", unit_label: unitFixture,
    business_category: "food", economic_archetype: "make_to_order" });
  await app(session());
  await screen.findByTestId(id("recorded-unit-entry"));
  enter();
  const preview = handler(get("preview-current"), "onClick");
  await act(async () => { preview(); preview(); });
  const save = handler(await screen.findByTestId(id("save-scenario-btn")), "onClick");
  await act(async () => { preview(); save(); save(); });
  expect(fx.preview).toHaveBeenCalledTimes(1);
  expect(fx.save.mock.calls).toEqual([[fx.preview.mock.calls[0][0], "synthetic-review-token", undefined, key]]);
});

function standardProjection() {
  return { ...projection("b".repeat(64), "258.77"), unit_label: "meal", fulfilled_meals: 10, fulfilled_units: 10 };
}
function eitherProjection(body: { unit_label: string }) {
  return body.unit_label === "meal" ? standardProjection() : projection();
}
test("unchanged signed-in Standard checks meal and can deliberately Save without any recorded-profile GET", async () => {
  fx.preview.mockImplementation(async body => eitherProjection(body));
  fx.save.mockResolvedValue({ scenario_id: "mock-standard-save", unit_label: "meal" });
  await app(session(), true, false);
  expect(await screen.findByTestId(id("actual-profit"))).toHaveTextContent("258.77");
  expect(get("price-input")).toBeVisible();
  expect(get("save-scenario-btn")).toBeEnabled();
  absent("recorded-unit"); absent("return-standard-unit");
  expect(fx.profile).not.toHaveBeenCalled();
  expect(fx.preview).toHaveBeenCalledTimes(1);
  expect(fx.preview.mock.calls[0][0]).toMatchObject({ unit_label: "meal", daily_meals: 10 });
  await act(async () => click("save-scenario-btn"));
  expect(fx.save.mock.calls).toEqual([[fx.preview.mock.calls[0][0], "synthetic-review-token", undefined, "b".repeat(64)]]);
  expect(fx.profile).not.toHaveBeenCalled();
});

test("explicit lane switches retire both directions of retained checked Save in the same turn and standard is fresh on return", async () => {
  fx.preview.mockImplementation(async body => eitherProjection(body));
  await app(session(), false, false);
  expect(await screen.findByTestId(id("actual-profit"))).toHaveTextContent("258.77");
  expect(get("save-scenario-btn")).toBeEnabled();
  const staleStandardSave = handler(get("save-scenario-btn"), "onClick");
  const choose = handler(get("use-recorded-unit"), "onClick");
  await act(async () => { choose(); staleStandardSave(); choose(); });
  expect(await screen.findByTestId(id("recorded-unit"))).toHaveTextContent(unitFixture);
  expect(fx.profile.mock.calls).toEqual([["synthetic-review-token"]]);
  expect(fx.save).not.toHaveBeenCalled();
  fields.forEach(field => expect(get("unit-" + field)).toHaveValue(""));
  noCurrentProjection();
  enter(); click("preview-current");
  const staleCustomSave = handler(await screen.findByTestId(id("save-scenario-btn")), "onClick");
  const back = handler(get("return-standard-unit"), "onClick");
  await act(async () => { back(); staleCustomSave(); staleStandardSave(); });
  absent("recorded-unit");
  expect(fx.save).not.toHaveBeenCalled();
  expect(await screen.findByTestId(id("actual-profit"))).toHaveTextContent("258.77");
  expect(fx.preview.mock.calls.map(([body]) => body.unit_label)).toEqual(["meal", unitFixture, "meal"]);
  expect(fx.profile).toHaveBeenCalledTimes(1);
  await act(async () => { staleCustomSave(); staleStandardSave(); });
  expect(fx.save).not.toHaveBeenCalled();
});

test("retained Standard pair and recorded explicit Preview cannot dispatch across a queued lane switch", async () => {
  fx.preview.mockImplementation(async body => eitherProjection(body));
  await app(session(), false, false);
  await screen.findByTestId(id("open-pair"));
  click("open-pair"); click("pair-anchor"); edit("pair-b", "4");
  const oldPair = handler(get("pair-run"), "onClick");
  const choose = handler(get("use-recorded-unit"), "onClick");
  await act(async () => { choose(); oldPair(); });
  await screen.findByTestId(id("recorded-unit"));
  expect(fx.pair).not.toHaveBeenCalled();
  enter();
  const oldPreview = handler(get("preview-current"), "onClick");
  const back = handler(get("return-standard-unit"), "onClick");
  await act(async () => { back(); oldPreview(); oldPair(); });
  await screen.findByTestId(id("actual-profit"));
  expect(fx.preview.mock.calls.map(([body]) => body.unit_label)).toEqual(["meal", "meal"]);
  expect(fx.pair).not.toHaveBeenCalled();
  expect(fx.save).not.toHaveBeenCalled();
});

test("unavailable reviewed unit in the optional visit remains held; only explicit Back starts the working standard lane", async () => {
  fx.profile.mockRejectedValueOnce(new ApiError("No witnessed profile", 404));
  fx.preview.mockImplementation(async body => eitherProjection(body));
  await app(session());
  expect(await screen.findByTestId(id("recorded-unit-held"))).toBeVisible();
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 250)); });
  expect(fx.profile).toHaveBeenCalledTimes(1);
  expect(fx.preview).not.toHaveBeenCalled();
  noCurrentProjection();
  click("return-standard-unit");
  expect(await screen.findByTestId(id("actual-profit"))).toHaveTextContent("258.77");
  expect(fx.preview).toHaveBeenCalledTimes(1);
  expect(fx.profile).toHaveBeenCalledTimes(1);
  expect(fx.save).not.toHaveBeenCalled();
});

test("the old lane chooser cannot take effect after Hide, reveal or an owner change", async () => {
  fx.preview.mockImplementation(async body => eitherProjection(body));
  const update = await app(session(), false, false);
  const staleChoose = handler(get("use-recorded-unit"), "onClick");
  await update(session({ hideAmounts: true }));
  absent("use-recorded-unit");
  await act(async () => { staleChoose(); });
  await update(session());
  await act(async () => { staleChoose(); });
  expect(get("use-recorded-unit")).toBeVisible();
  expect(fx.profile).not.toHaveBeenCalled();
  const aboutToRetire = handler(get("use-recorded-unit"), "onClick");
  await update(session({ generation: 2, founderId: "next-fixture-owner", authToken: "next-fixture-token" }));
  await act(async () => { aboutToRetire(); });
  expect(fx.profile).not.toHaveBeenCalled();
  await act(async () => { click("use-recorded-unit"); });
  expect(await screen.findByTestId(id("recorded-unit"))).toHaveTextContent(unitFixture);
  expect(fx.profile.mock.calls).toEqual([["next-fixture-token"]]);
});

test("StrictMode effect replay still reads exactly once for the explicitly chosen recorded visit", async () => {
  await app(session(), false, true, true);
  expect(await screen.findByTestId(id("recorded-unit"))).toHaveTextContent(unitFixture);
  expect(fx.profile.mock.calls).toEqual([["synthetic-review-token"]]);
  expect(fx.preview).not.toHaveBeenCalled();
  expect(fx.save).not.toHaveBeenCalled();
});
