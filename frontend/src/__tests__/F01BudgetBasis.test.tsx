
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";
import { FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";
import type { BusinessProfileReviewRequest } from "../api/client";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, preview: vi.fn(), reserve: vi.fn(), profile: vi.fn(), refresh: vi.fn(),
  unexpected: vi.fn(), fetch: vi.fn(), writes: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.session) throw Error("Missing synthetic session"); return fx.session; },
}));
vi.mock("../api/client", async load => {
  const real = await load<typeof import("../api/client")>();
  const deny = Object.fromEntries(Object.keys(real.apiClient).map(key => [key, async () => {
    fx.unexpected(key);
    throw Error("No API for this synthetic fixture");
  }]));
  return { ...real, apiClient: { ...deny, saveCapitalFirewall: fx.reserve, previewBusinessProfile: fx.preview, saveReviewedBusinessProfile: fx.profile,
    listConsents: async () => ({ consents: [] }), listCompetitors: async () => [],
    getDemandRange: async () => ({ observation_count: 0 }), getOpportunityOptions: async () => ({ options: [] }),
    listPilotExperiments: async () => [],
  } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(),
  getPendingOperationCount: async () => 0, setOfflineSyncOwner: () => {},
  enqueueOfflineOperation: async () => { fx.writes(); throw Error("No writes"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const real = await load<typeof import("../app/coFounderStore")>();
  return { ...real, loadCoFounderState: () => real.EMPTY_COFOUNDER_STATE, saveCoFounderState: fx.writes };
});

const idle = () => {};
function session(patch: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-budget-token", founderId: "synthetic-budget-owner",
    founderName: "Paper fixture", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false,
    bootstrap: null, sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle, toggleSlowVoice: idle,
    setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle, lockNow: idle, unlockSession: idle,
    setSessionFromAuth: idle, setSessionFromQaReset: idle, refreshAccount: async () => {}, refreshCapitalFirewall: fx.refresh,
    refreshConsents: async () => {}, logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...patch,
  };
}
const guest = { phase: "guest", authToken: null, founderId: null } as const;
const total = () => screen.getByTestId("f01-savings-input");
const reserve = () => screen.getByTestId("f01-reserve-input");
const get = (part: string) => screen.getByTestId("f01-budget-" + part);
const click = (part: string) => fireEvent.click(get(part));
const absent = (part: string) => expect(screen.queryByTestId("f01-budget-" + part)).not.toBeInTheDocument();
const entered = (a: string, b: string) => {
  fireEvent.change(total(), { target: { value: a } });
  fireEvent.change(reserve(), { target: { value: b } });
};
function blank() {
  expect(total()).toHaveValue("");
  expect(reserve()).toHaveValue("");
  absent("draft");
  absent("save");
  expect(screen.queryByTestId("f01-preview-verified")).not.toBeInTheDocument();
}
function result(a: string, b: string) {
  entered(a, b);
  click("review");
  return screen.getByTestId("fw-business-limit");
}
function record(total_savings_inr: string, household_reserve_inr: string, business_limit_inr: string) {
  return { total_savings_inr, household_reserve_inr, business_limit_inr, reserve_protected: true };
}
const verified = {
  totalSavingsInr: 9700, householdReserveInr: 4500, businessLimitInr: 5200,
  remainingLimitInr: 127, spentSoFarInr: 5073, exceedsBusinessLimit: false, hydrated: true,
};
async function app(value: SessionContextValue, fromMyBusiness = false) {
  fx.session = value;
  history.replaceState(null, "", fromMyBusiness ? "/#/business" : "/#/f01");
  const ui = render(<App initialLanguage={value.effectiveLanguage} />);
  if (fromMyBusiness) {
    const details = await screen.findByTestId("biz-manual-edit-plan");
    await act(async () => { fireEvent.click(details); });
  }
  await screen.findByTestId("f01-flow");
  const set = (next: SessionContextValue) => { fx.session = next; ui.rerender(<App initialLanguage={next.effectiveLanguage} />); };
  return Object.assign((next: SessionContextValue) => act(async () => { set(next); }), { set });
}
beforeEach(() => {
  vi.clearAllMocks();
  fx.fetch.mockRejectedValue(Error("No network"));
  fx.reserve.mockRejectedValue(Error("No actual save"));
  fx.profile.mockResolvedValue({});
  fx.refresh.mockResolvedValue(null);
  vi.stubGlobal("fetch", fx.fetch);
});
afterEach(() => {
  try {
    expect(fx.unexpected).not.toHaveBeenCalled();
    expect(fx.fetch).not.toHaveBeenCalled();
  } finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    fx.session = null;
  }
});

test.each([
  ["en", "0", "₹0.00"],
  ["te", "౦", "₹౦.౦౦"],
  ["hi", "०", "₹०.००"],
] as const)("untouched legacy placeholders are unknown, and explicit zero stays a local draft in %s", async (locale, zero, formatted) => {
  await app(session({ ...guest, language: locale, effectiveLanguage: locale }));
  const panel = screen.getByTestId("capital-firewall-card");
  expect(panel).toHaveAttribute("lang", locale);
  blank();
  expect(within(panel).queryByText(/10[,.]?000|6[,.]?000|4[,.]?000/u)).not.toBeInTheDocument();
  expect(get("unknown")).toBeVisible();
  click("review");
  expect(get("notice")).toHaveAttribute("data-notice", "missing");
  expect(result(zero, zero).textContent).toBe(formatted);
  absent("save");
  expect(screen.queryByTestId("f01-confirmed-budget-cap")).not.toBeInTheDocument();
  expect(fx.reserve).not.toHaveBeenCalled();
  expect(fx.profile).not.toHaveBeenCalled();
});

test("owner keeps hydrated cap separate from drafts, and only fresh Save submits the two exact reviewed amounts", async () => {
  const ui = await app(session({ capitalFirewall: verified }), true);
  blank();
  const recorded = () => screen.getByTestId("f01-confirmed-budget-cap");
  expect(recorded().textContent).toBe("₹5200.00");
  expect(result("14000.19", "6200.19").textContent).toBe("₹7800.00");
  expect(recorded().textContent).toBe("₹5200.00");
  expect(fx.reserve).not.toHaveBeenCalled();
  const saved = record("14000.19", "6200.19", "7800.00");
  fx.reserve.mockResolvedValueOnce(saved);
  fx.refresh.mockResolvedValueOnce(saved);
  await act(async () => { click("save"); });
  expect(fx.reserve.mock.calls).toEqual([[
    { total_savings_inr: "14000.19", household_reserve_inr: "6200.19" }, "synthetic-budget-token",
  ]]);
  expect(fx.profile).not.toHaveBeenCalled();
  expect(get("notice")).toHaveAttribute("data-notice", "saved");
  expect(fx.refresh).toHaveBeenCalledTimes(1);
  expect(recorded().textContent).toBe("₹5200.00"); // Mock Session still represents the prior hydrated read.
  await ui(session({ capitalFirewall: { ...verified, totalSavingsInr: 14000.19, householdReserveInr: 6200.19, businessLimitInr: 7800 } }));
  expect(recorded().textContent).toBe("₹7800.00");
  absent("save");
});

test("zero is not an empty placeholder, reserve above total is not clamped, and Plan details never save a budget", async () => {
  await app(session({ domainPacks: FALLBACK_DOMAIN_PACKS }));
  fx.preview.mockImplementationOnce(async (body: BusinessProfileReviewRequest) => ({
    saved: false, reviewed: body, review_key: "budget-separate-review", expires_at_epoch_s: Math.floor(Date.now() / 1000) + 300,
  }));
  fx.profile.mockImplementationOnce(async (body: BusinessProfileReviewRequest) => ({ ...body, status: "confirmed", version: 2 }));
  expect(get("unknown")).toBeVisible();
  expect(screen.queryByTestId("f01-confirmed-budget-cap")).not.toBeInTheDocument();
  entered("0", "");
  click("review");
  expect(get("notice")).toHaveAttribute("data-notice", "missing");
  entered("0", "1.01");
  click("review");
  expect(get("notice")).toHaveAttribute("data-notice", "conflict");
  expect(reserve()).toHaveValue("1.01");
  absent("save");
  entered("1.999", "0");
  click("review");
  expect(get("notice")).toHaveAttribute("data-notice", "invalid");
  absent("draft");
  const profile = (id: string) => screen.getByTestId("f01-profile-" + id);
  for (const [field, value] of Object.entries({
    stage: "already_running", category: "tailoring", offer: "Button repairs", unit: "one jacket", hours: "2",
  })) fireEvent.change(profile(field), { target: { value } });
  await act(async () => { fireEvent.click(profile("review")); });
  expect(fx.preview).toHaveBeenCalledTimes(1);
  expect(fx.profile).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(profile("save")); });
  expect(profile("saved")).toBeVisible();
  expect(fx.profile).toHaveBeenCalledTimes(1);
  expect(fx.reserve).not.toHaveBeenCalled();
  expect(result("0", "0").textContent).toBe("₹0.00");
  expect(get("save")).toBeVisible();
  expect(fx.reserve).not.toHaveBeenCalled();
});

function keepSave(): () => void {
  const button = get("save");
  const prop = Object.keys(button).find(key => key.startsWith("__reactProps$"))!;
  return (button as unknown as Record<string, { onClick: () => void }>)[prop].onClick;
}

test("same-batch edits, masking and owner swap retire old Save and ignore a late response", async () => {
  const ui = await app(session({ capitalFirewall: verified }));
  result("500", "200");
  const editOld = keepSave();
  act(() => { fireEvent.change(reserve(), { target: { value: "219" } }); editOld(); });
  expect(fx.reserve).not.toHaveBeenCalled();
  absent("draft");
  result("500", "219");
  const hideOld = keepSave();
  let settle!: (value: unknown) => void;
  fx.reserve.mockReturnValueOnce(new Promise(resolve => { settle = resolve; }));
  click("save");
  expect(fx.reserve).toHaveBeenCalledTimes(1);
  await ui(session({ capitalFirewall: verified, hideAmounts: true }));
  expect(get("masked")).toBeVisible();
  expect(screen.queryByTestId("fw-business-limit")).not.toBeInTheDocument();
  expect(screen.queryByTestId("f01-confirmed-budget-cap")).not.toBeInTheDocument();
  await ui(session({ founderId: "other-synthetic-budget", authToken: "other-synthetic-token", generation: 2 }));
  blank();
  act(hideOld);
  await act(async () => { settle(record("500.00", "219.00", "281.00")); });
  expect(fx.reserve).toHaveBeenCalledTimes(1);
  expect(fx.refresh).not.toHaveBeenCalled();
  expect(get("unknown")).toBeVisible();
  absent("notice");
});

test("an API result for different amounts cannot become an accepted save or a confirmed cap", async () => {
  await app(session());
  result("900", "550");
  fx.reserve.mockResolvedValueOnce(record("910.00", "550.00", "360.00"));
  await act(async () => { click("save"); });
  expect(get("notice")).toHaveAttribute("data-notice", "unconfirmed");
  expect(get("unknown")).toBeVisible();
  expect(fx.refresh).not.toHaveBeenCalled();
  absent("save");
  expect(screen.queryByTestId("f01-confirmed-budget-cap")).not.toBeInTheDocument();
});

test("queued authenticated Save does not dispatch if Hide retires the visit in that turn", async () => {
  const ui = await app(session({ capitalFirewall: verified }));
  result("600", "200");
  const retained = keepSave();
  act(() => {
    retained();
    ui.set(session({ hideAmounts: true, capitalFirewall: verified }));
  });
  expect(get("masked")).toBeVisible();
  expect(fx.reserve).not.toHaveBeenCalled();
  expect(fx.refresh).not.toHaveBeenCalled();
  await ui(session({ capitalFirewall: verified }));
  blank();
});
