/** Actual mounted joined F03 with synthetic reviewed-profile and finance boundaries. */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { ApiError, type BusinessProfileResponse, type ReviewedBusinessProfileBasis } from "../api/client";
import { FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, preview: vi.fn(), pair: vi.fn(), save: vi.fn(),
  profile: vi.fn(), legacy: vi.fn(), history: vi.fn(), pilots: vi.fn(), unexpected: vi.fn(), fetch: vi.fn(), writes: vi.fn(),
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
    ...blocked, getReviewedProfileBasis: fx.profile, getBusinessProfile: fx.legacy, previewWhatIf: fx.preview, compareWhatIfQuantities: fx.pair, runWhatIf: fx.save,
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
function profile(override: Partial<BusinessProfileResponse> = {}): BusinessProfileResponse {
  return {
    status: "confirmed", version: 7, business_category: "food", economic_archetype: "make_to_order",
    unit_label: unitFixture, offering_name: "Synthetic owner offer without real people or data", entry_mode: "already_running",
    daily_hours: "9.09", offer_card_type: "menu", requires_fssai: false, ...override,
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
  fx.profile.mockReset().mockResolvedValue(basis(unitFixture));
  fx.legacy.mockReset().mockResolvedValue(profile());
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
    expect(fx.legacy).not.toHaveBeenCalled();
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

// Expected by the future F03 consumer. SELECT and all money actions are synthetic.
const v23 = { profile_id: "00000000-0000-4000-8000-000000000023", version: 23 };
const v24 = { profile_id: "00000000-0000-4000-8000-000000000024", version: 24 };
function basis(unit: string, reference = v23): ReviewedBusinessProfileBasis {
  return {business_category:"food",economic_archetype:"make_to_order",unit_label:unit,profile_basis:reference};
}
describe("F03: explicitly use this exact reviewed business profile", () => {
  test.each(["en","te","hi"] as const)("witnessed unit may equal the pack; %s preview and deliberate save bind the exact reference", async language => {
    fx.profile.mockResolvedValue(basis("meal"));
    fx.preview.mockResolvedValue({...projection(),unit_label:"meal"});
    fx.save.mockResolvedValue({scenario_id:"mock-saved",business_category:"food",economic_archetype:"make_to_order",unit_label:"meal"});
    await app(session({language,effectiveLanguage:language}),true);
    expect(await screen.findByTestId(id("recorded-unit"))).toHaveTextContent("meal");
    fields.forEach(field => expect(get("unit-"+field)).toHaveValue(""));
    enter(language); click("preview-current");
    const save=await screen.findByTestId(id("save-scenario-btn"));
    expect(fx.preview.mock.calls.at(-1)?.[0]).toMatchObject({unit_label:"meal",expected_profile_basis:v23});
    expect(fx.save).not.toHaveBeenCalled();
    await act(async()=>{fireEvent.click(save);});
    expect(fx.save).toHaveBeenCalledTimes(1);
    expect(fx.save.mock.calls[0]).toEqual([fx.preview.mock.calls.at(-1)?.[0],"synthetic-review-token",undefined,key]);
  });

  test.each([404, 409] as const)("reviewed basis %s does not fall back to a plausible legacy profile", async status => {
    fx.profile.mockRejectedValue(new ApiError("Current profile needs review", status,
      status === 409 ? "BUSINESS_PROFILE_REVIEW_REQUIRED" : undefined));
    await app(session());
    expect(await screen.findByTestId(id("recorded-unit-held"))).toBeVisible();
    absent("recorded-unit-entry"); noCurrentProjection();
    expect(fx.preview).not.toHaveBeenCalled(); expect(fx.pair).not.toHaveBeenCalled();
    expect(fx.save).not.toHaveBeenCalled();expect(fx.legacy).not.toHaveBeenCalled();
  });

  test("stale pair never upgrades a same-label profile by itself; deliberate revisit starts a fresh blank v24 scenario", async () => {
    fx.profile.mockResolvedValueOnce(basis("basket",v23)).mockResolvedValueOnce(basis("basket",v24));
    fx.pair.mockRejectedValueOnce(hold());
    await app(session(),true);
    await screen.findByTestId(id("recorded-unit-entry")); enter(); click("preview-current");
    await screen.findByTestId(id("actual-profit"));
    const obsolete = handler(await screen.findByTestId(id("save-scenario-btn")), "onClick");
    click("open-pair");click("pair-anchor");edit("pair-b","4");click("pair-run");
    expect(await screen.findByTestId(id("review-plan"))).toBeVisible();
    expect(fx.pair.mock.calls[0][0].base).toMatchObject({unit_label:"basket",expected_profile_basis:v23});
    expect(fx.profile).toHaveBeenCalledTimes(1);
    act(()=>obsolete());expect(fx.save).not.toHaveBeenCalled();
    click("review-plan");
    await act(async()=>{fireEvent.click(screen.getByTestId("biz-tab-profit"));});
    await act(async()=>{click("use-recorded-unit");});
    await screen.findByTestId(id("recorded-unit-entry"));
    fields.forEach(field=>expect(get("unit-"+field)).toHaveValue(""));
    enter();click("preview-current");
    await screen.findByTestId(id("save-scenario-btn"));
    expect(fx.preview.mock.calls.at(-1)?.[0].expected_profile_basis).toEqual(v24);
    expect(fx.profile.mock.calls).toEqual([["synthetic-review-token"], ["synthetic-review-token"]]);
    act(() => obsolete());
    expect(fx.save).not.toHaveBeenCalled();
  });

  test("standard scenario does not acquire a profile ref or start a basis read", async () => {
    fx.preview.mockResolvedValue({...projection(),unit_label:"meal",fulfilled_meals:10,fulfilled_units:10});
    await app(session(),false,false);
    await screen.findByTestId(id("open-example"));click("open-example");expect(get("example")).toBeVisible();
    expect(fx.profile).not.toHaveBeenCalled();expect(fx.preview).not.toHaveBeenCalled();expect(fx.save).not.toHaveBeenCalled();absent("actual-profit");absent("save-scenario-btn");
  });

  test("guest trial cannot query or save a reviewed owner profile", async () => {
    await app(session({phase:"guest",authToken:null,founderId:null}));
    await screen.findByTestId(id("guest-note"));
    expect(fx.profile).not.toHaveBeenCalled();expect(fx.preview).not.toHaveBeenCalled();
    expect(fx.save).not.toHaveBeenCalled();expect(fx.legacy).not.toHaveBeenCalled();
  });
});


test("a legacy-shaped response from the supposed witness reader cannot authorize Custom", async () => {
  fx.profile.mockResolvedValue(profile());
  await app(session());
  expect(await screen.findByTestId(id("recorded-unit-held"))).toBeVisible();
  expect(document.body).not.toHaveTextContent(/9\.09|Synthetic owner offer/);
  noCurrentProjection();
  expect(fx.preview).not.toHaveBeenCalled();
  expect(fx.save).not.toHaveBeenCalled();
});

test("a witnessed equal-pack unit uses one identical exact body for preview, pair base and deliberate checked Save", async () => {
  fx.profile.mockResolvedValue(basis("meal"));
  fx.preview.mockResolvedValue({ ...projection(), unit_label: "meal" });
  const bodyCalls = () => fx.preview.mock.calls.filter(([request]) => request.expected_profile_basis);
  const a = {
    planned_units: 3, projected_fulfilled_units: 3, working_capital_needed_inr: "91.50",
    unit_contribution_margin_inr: "49.50", projected_profit_inr: "148.50",
    exceeds_business_limit: false, time_capacity_limited: false,
  };
  fx.pair.mockResolvedValue({
    saved: false, unit_label: "meal", reviewed_business_limit_inr: "700.00",
    base: a, alternate: { ...a, planned_units: 4, projected_fulfilled_units: 4,
      working_capital_needed_inr: "122.00", projected_profit_inr: "198.00" },
    working_capital_delta_inr: "30.50", projected_profit_delta_inr: "49.50",
  });
  fx.save.mockResolvedValue({ scenario_id: "synthetic-reviewed-ack", unit_label: "meal",
    business_category: "food", economic_archetype: "make_to_order" });
  await app(session());
  await screen.findByTestId(id("recorded-unit"));
  enter(); click("preview-current");
  await screen.findByTestId(id("actual-profit"));
  const original = bodyCalls()[0][0];
  expect(original).toMatchObject({ unit_label: "meal", expected_profile_basis: v23, daily_meals: 3 });
  expect(original).not.toHaveProperty("offering_name");
  expect(original).not.toHaveProperty("entry_mode");
  expect(document.body).not.toHaveTextContent(v23.profile_id);
  click("open-pair"); click("pair-anchor"); edit("pair-b", "4"); click("pair-run");
  expect(await screen.findByTestId(id("pair-result"))).toBeVisible();
  expect(fx.pair.mock.calls[0][0]).toEqual({ base: original, base_review_key: key, alternative_quantity: 4 });
  expect(fx.save).not.toHaveBeenCalled();
  click("pair-close");
  const fresh = await screen.findByTestId(id("preview-current"));
  expect(bodyCalls()).toHaveLength(1);
  await act(async () => { fireEvent.click(fresh); });
  await screen.findByTestId(id("actual-profit"));
  expect(bodyCalls()).toHaveLength(2);
  expect(bodyCalls()[1][0]).toEqual(original);
  await act(async () => { click("save-scenario-btn"); });
  expect(fx.save.mock.calls).toEqual([[original, "synthetic-review-token", undefined, key]]);
  expect(fx.profile.mock.calls).toEqual([["synthetic-review-token"]]);
});

test.each(["preview", "save"] as const)("typed stale %s retires Custom with no automatic reread or standard fallback", async operation => {
  if (operation === "preview") fx.preview.mockImplementation(async request => {
    if (request.expected_profile_basis) throw hold();
    return { ...projection(), unit_label: "meal" };
  });
  else fx.save.mockRejectedValueOnce(hold());
  await app(session());
  await screen.findByTestId(id("recorded-unit"));
  enter();
  const retiredPreview = handler(get("preview-current"), "onClick");
  click("preview-current");
  let retiredSave: ((event?: unknown) => void) | undefined;
  if (operation === "save") {
    await screen.findByTestId(id("actual-profit"));
    retiredSave = handler(get("save-scenario-btn"), "onClick");
    click("save-scenario-btn");
  }
  await screen.findByTestId(id("context-review"));
  noCurrentProjection();
  absent("retry-btn"); absent("price-input");
  const requests = fx.preview.mock.calls.length;
  act(() => { retiredPreview(); retiredSave?.(); });
  expect(fx.profile.mock.calls).toEqual([["synthetic-review-token"]]);
  expect(fx.preview.mock.calls).toHaveLength(requests);
  expect(fx.preview.mock.calls.filter(([request]) => request.expected_profile_basis)).toHaveLength(1);
  expect(fx.save).toHaveBeenCalledTimes(operation === "save" ? 1 : 0);
  expect(fx.pair).not.toHaveBeenCalled();
});
