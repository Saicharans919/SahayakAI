
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { FormEvent, ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, options: vi.fn(), pilots: vi.fn(),
  unexpected: vi.fn(), fetch: vi.fn(), writes: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.session) throw Error("Missing synthetic session"); return fx.session; },
}));
vi.mock("../api/client", async load => {
  const real = await load<typeof import("../api/client")>();
  const blocked = Object.fromEntries(Object.keys(real.apiClient).map(key => [key, async () => {
    fx.unexpected(key);
    throw Error("No approval to call a service in this fixture");
  }]));
  return { ...real, apiClient: { ...blocked, listPilotExperiments: fx.pilots,
    getOpportunityOptions: fx.options, listConsents: async () => ({ consents: [] }),
  } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(), getPendingOperationCount: async () => 0,
  setOfflineSyncOwner: () => {}, enqueueOfflineOperation: async () => { fx.writes(); throw Error("No writes"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const real = await load<typeof import("../app/coFounderStore")>();
  return { ...real, loadCoFounderState: () => ({ ...real.EMPTY_COFOUNDER_STATE, state: "HISTORICAL_AREA_CANARY" }), saveCoFounderState: fx.writes };
});
const idle = () => {};
function session(patch: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-price-token", founderId: "synthetic-price-owner",
    founderName: "Synthetic price fixture", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false,
    bootstrap: null, sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle,
    toggleSlowVoice: idle, setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle,
    lockNow: idle, unlockSession: idle, setSessionFromAuth: idle, setSessionFromQaReset: idle,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: async () => {},
    logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...patch,
  };
}
const guest = { phase: "guest", authToken: null, founderId: null } as const;
const get = (part: string) => screen.getByTestId("f02-price-" + part);
const absent = (part: string) => expect(screen.queryByTestId("f02-price-" + part)).not.toBeInTheDocument();
const eq = (part: string, value: string) => expect(get(part).textContent).toBe(value);
const change = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const click = (part: string) => fireEvent.click(get(part));
const sample = {
  item: "Fine cloth bag", unit: "one bag", area: "Warangal", day: "2028-02-29",
  source: "Price board A", terms: "Pickup tax included", price: "0",
};
function note(row: "a" | "b", price = "0") {
  Object.entries({ ...sample, price }).forEach(([key, value]) => change(row + "-" + key, value));
}
function blank() {
  Object.keys(sample).forEach(key => expect(get("a-" + key)).toHaveValue(""));
  absent("reported");
  absent("delta");
  absent("attest");
}
function noPromotion() {
  expect(get("notes")).not.toHaveTextContent(/HISTORICAL_AREA_CANARY|expected weekly orders|2\s*km|median|forecast/u);
  for (const id of ["launch-pilot-btn", "add-paid-neighbour-order", "acknowledge-compliance-btn", "add-competitor-btn", "comp-price-input"]) {
    expect(screen.queryByTestId(id)).not.toBeInTheDocument();
  }
}
async function app(s: SessionContextValue, myBusiness = false) {
  fx.session = s;
  history.replaceState(null, "", myBusiness ? "/#/business" : "/#/f02");
  const ui = render(<App initialLanguage={s.effectiveLanguage} />);
  if (myBusiness) {
    const manual = await screen.findByTestId("biz-manual-edit-plan");
    await act(async () => { fireEvent.click(manual); });
  }
  await screen.findByTestId("f02-price-notes");
  return (next: SessionContextValue) => act(async () => { fx.session = next; ui.rerender(<App initialLanguage={next.effectiveLanguage} />); });
}
beforeEach(() => {
  vi.clearAllMocks();
  fx.pilots.mockResolvedValue([]);
  fx.options.mockResolvedValue({ options: [{ title_en: "UNADMITTED_OPTIONS_CANARY", suggested_price_inr: "99999.00" }] });
  fx.fetch.mockRejectedValue(Error("No external calls"));
  vi.stubGlobal("fetch", fx.fetch);
});
afterEach(() => {
  try { expect(fx.unexpected).not.toHaveBeenCalled(); expect(fx.fetch).not.toHaveBeenCalled(); expect(fx.options).not.toHaveBeenCalled(); }
  finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    fx.session = null;
  }
});

test.each([
  ["en", "104.31", "104.30", "−₹0.01"],
  ["te", "౧౦౪.౩౧", "౧౦౪.౩౦", "−₹0.01"],
  ["hi", "१०४.३१", "१०४.३०", "−₹0.01"],
] as const)("owner in %s compares exact paise only after two current matched notes and explicit confirmation", async (locale, first, second, delta) => {
  fx.pilots.mockResolvedValueOnce([{ status: "active" }]);
  await app(session({ language: locale, effectiveLanguage: locale }));
  // Pilot history is loaded independently after the price notes render.
  expect(await screen.findByTestId("f02-recorded-pilot")).toBeVisible();
  const before = [fx.pilots.mock.calls.length, fx.options.mock.calls.length, fx.writes.mock.calls.length];
  const stores = [JSON.stringify(localStorage), JSON.stringify(sessionStorage)];
  blank();
  noPromotion();
  expect(get("notes")).toHaveAttribute("lang", locale);
  expect(screen.getByTestId("f02-template-ideas")).toBeVisible();
  expect(screen.getByTestId("f02-template-ideas")).not.toHaveTextContent(/₹|UNADMITTED_OPTIONS_CANARY|99999/u);
  note("a", first);
  click("review");
  expect(get("reported")).toBeVisible();
  expect(get("reported")).toHaveTextContent("Price board A");
  absent("delta");
  click("second-toggle");
  absent("reported");
  note("b", second);
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "sameScope");
  absent("delta");
  click("attest");
  click("review");
  eq("delta", delta);
  expect(screen.getByTestId("f02-recorded-pilot")).toBeVisible();
  fireEvent.click(screen.getByTestId("f02-paper-choose"));
  expect(screen.getByTestId("f02-paper-question")).toBeVisible();
  expect(screen.getByTestId("f02-paper-offer")).toHaveValue("");
  expect(screen.getByTestId("f02-paper-channel")).toHaveValue("");
  noPromotion();
  expect([fx.pilots.mock.calls.length, fx.options.mock.calls.length, fx.writes.mock.calls.length]).toEqual(before);
  expect([JSON.stringify(localStorage), JSON.stringify(sessionStorage)]).toEqual(stores);
});

test("blank price is unknown, explicit zero is not, and malformed dates and identifiers do not become facts", async () => {
  await app(session(guest));
  note("a", "");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-reason", "missing");
  expect(get("clarify")).toHaveAttribute("data-field", "price");
  absent("reported");
  change("a-price", "0");
  click("review");
  eq("a-readback", "₹0.00");
  change("a-day", "2027-02-29");
  click("review");
  expect(get("clarify")).toHaveAttribute("data-field", "day");
  expect(get("clarify")).toHaveAttribute("data-reason", "invalid");
  absent("reported");
  change("a-day", "2028-02-29");
  change("a-source", "fake@example.invalid");
  expect(get("a-source")).toHaveValue("");
  expect(get("a-source-invalid")).toBeVisible();
  click("review");
  expect(get("clarify")).toHaveAttribute("data-field", "source");
  absent("reported");
  expect(fx.pilots).not.toHaveBeenCalled();
});

test("a different item, unit, selling area, day, exact source, or terms cannot produce a comparison", async () => {
  await app(session(guest));
  note("a", "7.20");
  click("second-toggle");
  note("b", "8.21");
  const differences = {
    item: "Canvas bag", unit: "two bags", area: "Kurnool", day: "2028-03-01",
    source: "Price board B", terms: "Delivery included",
  } as const;
  for (const [key, value] of Object.entries(differences)) {
    const field = key as keyof typeof differences;
    change("b-" + field, value);
    click("attest");
    click("review");
    expect(get("clarify")).toHaveAttribute("data-reason", "different");
    expect(get("clarify")).toHaveAttribute("data-field", field);
    absent("reported");
    absent("delta");
    change("b-" + field, sample[field]);
    expect(get("attest")).not.toBeChecked();
  }
  click("attest");
  click("review");
  eq("delta", "+₹1.01");
});

function retain(): (event: Pick<FormEvent, "preventDefault">) => void {
  const form = (get("review") as HTMLButtonElement).form!;
  const key = Object.keys(form).find(k => k.startsWith("__reactProps$"))!;
  return (form as unknown as Record<string, { onSubmit: (event: Pick<FormEvent, "preventDefault">) => void }>)[key].onSubmit;
}
test("same-batch edits, Clear, Hide, and owner switching retire old paired amounts and confirmation", async () => {
  const update = await app(session(), true);
  note("a", "11.12");
  click("second-toggle");
  note("b", "11.12");
  click("attest");
  const stale = retain();
  act(() => { change("b-price", "22.12"); stale({ preventDefault: () => {} }); });
  absent("delta");
  expect(get("attest")).not.toBeChecked();
  click("attest");
  click("review");
  eq("delta", "+₹11.00");
  click("clear");
  blank();
  note("a", "8");
  click("review");
  expect(get("reported")).toBeVisible();
  await update(session({ hideAmounts: true }));
  absent("notes");
  await update(session());
  blank();
  note("a", "17");
  click("review");
  const old = retain();
  await update(session({ founderId: "new-synthetic-price-owner", authToken: "new-synthetic-price-token", generation: 2 }));
  const manualHeader = await screen.findByTestId("biz-manual-edit-plan");
  await act(async () => { fireEvent.click(manualHeader); });
  blank();
  act(() => old({ preventDefault: () => {} }));
  absent("clarify");
  blank();
});
