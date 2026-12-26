import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { BusinessProfileReviewRequest } from "../api/client";
import type { CapitalFirewallViewState, SessionContextValue } from "../app/SessionProvider";
import { FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, profile: vi.fn(), cap: vi.fn(), other: vi.fn(), fetch: vi.fn(), writes: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.session) throw Error("Synthetic owner required"); return fx.session; },
}));
vi.mock("../api/client", async load => {
  const original = await load<typeof import("../api/client")>();
  const blocked = Object.fromEntries(Object.keys(original.apiClient).map(key => [key, async () => {
    fx.other(key);
    throw Error("No service action is approved in this fixture");
  }]));
  return { ...original, apiClient: {
    ...blocked,
    previewBusinessProfile: async (body: BusinessProfileReviewRequest) => ({
      saved: false, reviewed: { ...body }, review_key: "mock-review-key", expires_at_epoch_s: Math.floor(Date.now() / 1000) + 300,
    }),
    saveReviewedBusinessProfile: fx.profile, saveCapitalFirewall: fx.cap,
    listConsents: async () => ({ consents: [] }), listPilotExperiments: async () => [],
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

const noop = () => {};
function session(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-profile-token", founderId: "synthetic-profile-owner",
    founderName: "Synthetic founder", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false, bootstrap: null,
    sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: FALLBACK_DOMAIN_PACKS, consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: noop, setTheme: noop, setSilentMode: noop, toggleSilentMode: noop, setSlowVoice: noop,
    toggleSlowVoice: noop, setPracticeMode: noop, togglePracticeMode: noop, setHideAmounts: noop, toggleHideAmounts: noop,
    lockNow: noop, unlockSession: noop, setSessionFromAuth: noop, setSessionFromQaReset: noop,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: async () => {},
    logoutAndPurge: async () => {}, setHasPin: noop, setInactivityTimeoutSec: noop, setSliceFlags: noop, ...overrides,
  };
}
const cap: CapitalFirewallViewState = {
  hydrated: true, totalSavingsInr: 7500, householdReserveInr: 7000, businessLimitInr: 500,
  spentSoFarInr: 0, remainingLimitInr: 500, exceedsBusinessLimit: false,
};
function confirmed(body: BusinessProfileReviewRequest) {
  return { ...body, daily_hours: String(body.daily_hours), status: "confirmed", version: 3 };
}
const get = (key: string) => screen.getByTestId("f01-profile-" + key);
const absent = (key: string) => expect(screen.queryByTestId("f01-profile-" + key)).not.toBeInTheDocument();
const click = (key: string) => fireEvent.click(get(key));
const change = (key: string, value: string) => fireEvent.change(get(key), { target: { value } });
const offer = "Buttons mariyu అంచు stitching";
const unit = "one పొట్లం";
function core(name = offer, label = unit, hours = "2.5") {
  change("stage", "already_running");
  change("category", "tailoring");
  change("offer", name);
  change("unit", label);
  change("hours", hours);
}
function handler(node: HTMLElement, name: "onChange" | "onClick"): (event?: unknown) => void {
  const prop = Object.keys(node).find(key => key.startsWith("__reactProps$"));
  if (!prop) throw Error("No current test render props");
  return (node as unknown as Record<string, Record<string, (event?: unknown) => void>>)[prop][name];
}
async function app(initial: SessionContextValue, myBusiness = false) {
  fx.session = initial;
  history.replaceState(null, "", myBusiness ? "/#/business" : "/#/f01");
  const ui = render(<App initialLanguage={initial.effectiveLanguage} />);
  if (myBusiness) fireEvent.click(await screen.findByTestId("biz-manual-edit-plan"));
  await screen.findByTestId("f01-flow");
  const update = (next: SessionContextValue) => {
    fx.session = next;
    ui.rerender(<App initialLanguage={next.effectiveLanguage} />);
  };
  return Object.assign((next: SessionContextValue) => act(async () => { update(next); }), { update });
}

beforeEach(() => {
  vi.clearAllMocks();
  fx.profile.mockReset().mockImplementation(async (body: BusinessProfileReviewRequest) => confirmed(body));
  fx.cap.mockRejectedValue(Error("Profile never saves cap"));
  vi.stubGlobal("fetch", fx.fetch);
});
afterEach(() => {
  try {
    expect(fx.other).not.toHaveBeenCalled();
    expect(fx.fetch).not.toHaveBeenCalled();
    expect(fx.writes).not.toHaveBeenCalled();
    expect(fx.cap).not.toHaveBeenCalled();
  } finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.unstubAllGlobals();
    fx.session = null;
  }
});

test.each([
  ["en", "Canvas Tote as ordered", "one pair bag", "2.5"],
  ["te", "kapda అంచు work", "ఒక bundle", "౨.౫"],
  ["hi", "silai का काम", "एक कपड़ा", "२.५"],
] as const)("actual %s owner has no selected seeds and saves only a reviewed exact profile", async (language, offering, output, hours) => {
  await app(session({ language, effectiveLanguage: language }), language === "en");
  for (const key of ["stage", "category", "offer", "unit", "hours"]) expect(get(key)).toHaveValue("");
  expect(get("review-card")).not.toHaveTextContent(/Homestyle Tiffin Box|gas_stove|tiffin_boxes|Blouse & Kurti Stitching/u);
  expect(screen.getByTestId("capital-firewall-card")).toBeVisible();
  expect(screen.getByTestId("f01-savings-input")).toHaveValue("");
  expect(screen.getByTestId("f01-practice-100-btn")).toBeVisible();
  await act(async () => { click("review"); });
  expect(get("clarify")).toHaveAttribute("data-reason", "missing");
  absent("save");
  expect(fx.profile).not.toHaveBeenCalled();
  core(offering, output, hours);
  expect(get("skills-alterations")).toHaveAttribute("aria-pressed", "false");
  expect(get("equipment-sewing_machine")).toHaveAttribute("aria-pressed", "false");
  await act(async () => { click("review"); });
  expect(get("reviewed-offer").textContent).toBe(offering);
  expect(get("reviewed-unit").textContent).toBe(output);
  expect(get("reviewed-hours").textContent).toBe(hours);
  expect(fx.profile).not.toHaveBeenCalled();
  const save = handler(get("save"), "onClick");
  await act(async () => { save(); save(); });
  expect(await screen.findByTestId("f01-profile-saved")).toBeVisible();
  expect(fx.profile.mock.calls).toEqual([[
    { business_category: "tailoring", entry_mode: "already_running", offering_name: offering, unit_label: output,
      daily_hours: "2.50", skills: [], equipment: [] },
    "synthetic-profile-token", "mock-review-key",
  ]]);
});

test("unknown, explicit no time, invalid hours and exact optional choices do not get defaulted", async () => {
  await app(session());
  core(offer, unit, "");
  await act(async () => { click("review"); });
  expect(get("clarify")).toHaveAttribute("data-reason", "missing");
  change("hours", "0");
  await act(async () => { click("review"); });
  expect(get("clarify")).toHaveAttribute("data-reason", "noTime");
  absent("save");
  change("hours", "16.01");
  await act(async () => { click("review"); });
  expect(get("clarify")).toHaveAttribute("data-reason", "invalid");
  change("hours", "0.25");
  click("skills-alterations");
  click("equipment-sewing_machine");
  await act(async () => { click("review"); });
  expect(get("reviewed-skills")).toHaveTextContent("Alterations & Pico");
  expect(get("reviewed-tools")).toHaveTextContent("Sewing Machine");
  click("save");
  await screen.findByTestId("f01-profile-saved");
  expect(fx.profile.mock.calls[0][0]).toMatchObject({ daily_hours: "0.25", skills: ["alterations"], equipment: ["sewing_machine"] });
});

test("a malformed or mismatching acknowledgement cannot confirm the account profile", async () => {
  fx.profile.mockImplementationOnce(async (body: BusinessProfileReviewRequest) => ({ ...confirmed(body), unit_label: "wrong unit" }));
  await app(session());
  core();
  await act(async () => { click("review"); });
  click("save");
  expect(await screen.findByTestId("f01-profile-clarify")).toHaveAttribute("data-reason", "unconfirmed");
  absent("saved");
  absent("save");
  expect(get("unit")).toHaveValue(unit);
  expect(fx.profile).toHaveBeenCalledTimes(1);
  await act(async () => { click("review"); });
  click("save");
  expect(await screen.findByTestId("f01-profile-saved")).toBeVisible();
  expect(fx.profile).toHaveBeenCalledTimes(2);
});

test("same-turn Edit, Pause and Hide retire retained Save before any dispatch", async () => {
  const update = await app(session());
  core();
  await act(async () => { click("review"); });
  const retired = handler(get("save"), "onClick");
  act(() => { handler(get("edit"), "onClick")(); retired(); });
  expect(fx.profile).not.toHaveBeenCalled();
  await act(async () => { click("review"); });
  const currentSave = handler(get("save"), "onClick");
  const currentPause = handler(get("pause"), "onClick");
  await act(async () => { currentSave(); currentPause(); });
  expect(get("paused")).toBeVisible();
  expect(fx.profile).not.toHaveBeenCalled();
  click("resume");
  expect(get("offer")).toHaveValue("");
  core();
  await act(async () => { click("review"); });
  const beforeHide = handler(get("save"), "onClick");
  await act(async () => { beforeHide(); update.update(session({ hideAmounts: true })); });
  expect(get("masked")).toBeVisible();
  absent("readback");
  act(() => beforeHide());
  expect(fx.profile).not.toHaveBeenCalled();
  await update(session());
  expect(get("offer")).toHaveValue("");
});

test("cap basis and owner changes retire old local review; a late old owner reply never confirms the new view", async () => {
  const update = await app(session({ capitalFirewall: cap }));
  core();
  await act(async () => { click("review"); });
  const staleCap = handler(get("save"), "onClick");
  await update(session({ capitalFirewall: { ...cap, totalSavingsInr: 7600, businessLimitInr: 600, remainingLimitInr: 600 } }));
  act(() => staleCap());
  expect(fx.profile).not.toHaveBeenCalled();
  expect(get("offer")).toHaveValue("");
  core();
  await act(async () => { click("review"); });
  let finish!: () => void;
  fx.profile.mockImplementationOnce((body: BusinessProfileReviewRequest) =>
    new Promise(resolve => { finish = () => resolve(confirmed(body)); }));
  click("save");
  expect(fx.profile).toHaveBeenCalledTimes(1);
  await update(session({ generation: 2, founderId: "other-owner", authToken: "other-token" }));
  expect(get("offer")).toHaveValue("");
  await act(async () => finish());
  absent("saved");
  absent("readback");
  expect(fx.profile).toHaveBeenCalledTimes(1);
});

test("guest can continue on paper and review exact zero budget without either kind of save", async () => {
  await app(session({ phase: "guest", founderId: null, authToken: null }));
  absent("review-card");
  fireEvent.click(screen.getByTestId("confirm-onboarding-btn"));
  expect(screen.getByText(/Nothing was confirmed on an account/)).toBeVisible();
  expect(screen.getByTestId("f01-practice-100-btn")).toBeVisible();
  fireEvent.change(screen.getByTestId("f01-savings-input"), { target: { value: "0" } });
  fireEvent.change(screen.getByTestId("f01-reserve-input"), { target: { value: "0" } });
  fireEvent.click(screen.getByTestId("f01-budget-review"));
  expect(screen.getByTestId("fw-business-limit")).toHaveTextContent("₹0.00");
  expect(fx.profile).not.toHaveBeenCalled();
  expect(fx.cap).not.toHaveBeenCalled();
});
