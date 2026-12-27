import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { weeklyCopy } from "../features/weekly_sales_review/copy";
import { getTranslations, type Language } from "../i18n";
import { FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";

const fixture = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  fetch: vi.fn(() => Promise.reject(new Error("No network in weekly comparison tests"))),
  businessWrite: vi.fn(), localWrite: vi.fn(),
  clipboard: vi.fn(), existingProfit: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => {
    if (!fixture.session) throw new Error("Missing synthetic owner fixture");
    return fixture.session;
  },
}));
vi.mock("../api/client", async load => {
  const real = await load<typeof import("../api/client")>();
  const forbidden = async () => { fixture.businessWrite(); throw new Error("No business writes in weekly comparison tests"); };
  return { ...real, apiClient: {
    ...real.apiClient,
    runWhatIf: async () => { fixture.existingProfit(); throw new Error("Existing scenario deliberately unavailable"); },
    previewWhatIf: async () => { fixture.existingProfit(); throw new Error("Existing scenario deliberately unavailable"); },
    listFinancialScenarios: async () => [],
    listOrders: async () => [], listInventory: async () => [], getDailyActions: async () => [],
    getUdhaarSummary: async () => ({ entries: [], total_owed_to_me_inr: "0" }),
    getShoppingList: async () => ({ confirmed_meals: 1, items: [] }),
    createOrder: forbidden, publishStorefront: forbidden, draftAction: forbidden, recordUdhaar: forbidden,
  } };
});
vi.mock("../offline/db", async load => ({
  ...await load<typeof import("../offline/db")>(),
  listLocalDrafts: async () => [],
  saveLocalDraft: async () => { fixture.localWrite(); },
  deleteLocalDraft: async () => { fixture.localWrite(); },
}));
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(),
  getPendingOperationCount: async () => 0,
  setOfflineSyncOwner: () => {},
  enqueueOfflineOperation: async () => { fixture.localWrite(); throw new Error("No offline enqueue"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const original = await load<typeof import("../app/coFounderStore")>();
  return {
    ...original,
    loadCoFounderState: () => ({ ...original.EMPTY_COFOUNDER_STATE, profitChecks: [{
      id: "synthetic-scenario", scenarioName: "Synthetic profit scenario only", sellingPriceInr: 75,
      unitCostInr: 40, unitsPerDay: 17, actualProfitInr: 419.25, approvedAt: "2020-01-01",
    }] }),
    saveCoFounderState: () => { fixture.localWrite(); },
  };
});

const idle = () => {};
const ownSession = (patch: Partial<SessionContextValue> = {}): SessionContextValue => ({
  phase: "authenticated", generation: 1, authToken: "synthetic-token-only", founderId: "synthetic-owner-only",
  founderName: "Synthetic shop", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
  theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false,
  bootstrap: null, sliceFlags: { ENABLE_OFFLINE_SYNC: false, enable_growth_review: true, ENABLE_WEEKLY_SALES_REVIEW_PREVIEW: true },
  domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
  selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle, toggleSlowVoice: idle,
  setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle, lockNow: idle, unlockSession: idle,
  setSessionFromAuth: idle, setSessionFromQaReset: idle, refreshAccount: async () => {}, refreshCapitalFirewall: async () => null,
  refreshConsents: async () => {}, logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle,
  setSliceFlags: idle, ...patch,
});
const id = (part: string) => "weekly-sales-review-" + part;
const get = (part: string) => screen.getByTestId(id(part));
const absent = (part = "preview") => expect(screen.queryByTestId(id(part))).not.toBeInTheDocument();
const click = (part: string) => fireEvent.click(get(part));
const dates = { earlierEnd: "2028-02-29", laterEnd: "2028-03-07" };
const text = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const enter = () => {
  Object.entries({ ...dates, earlierCount: "12", laterCount: "9" }).forEach(([field, value]) => text(field, value));
  ["earlierComplete", "laterComplete", "sameMetric"].forEach(click);
  click("compare");
};
const empty = () => {
  for (const field of ["earlierEnd", "laterEnd", "earlierCount", "laterCount"]) expect(get(field)).toHaveValue("");
  for (const flag of ["earlierComplete", "laterComplete", "sameMetric"]) expect(get(flag)).not.toBeChecked();
  absent("result");
};

let previousClipboard: PropertyDescriptor | undefined;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fixture.fetch);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(window, "open").mockImplementation(() => null);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  previousClipboard = Object.getOwnPropertyDescriptor(window.navigator, "clipboard");
  Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText: fixture.clipboard } });
});
afterEach(() => {
  try {
    expect(fixture.fetch).not.toHaveBeenCalled();
    expect(fixture.clipboard).not.toHaveBeenCalled();
    expect(fixture.businessWrite).not.toHaveBeenCalled();
    expect(window.open).not.toHaveBeenCalled();
  } finally {
    cleanup();
    if (previousClipboard) Object.defineProperty(window.navigator, "clipboard", previousClipboard);
    else Reflect.deleteProperty(window.navigator, "clipboard");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    window.history.replaceState(null, "", "/");
    fixture.session = null;
  }
});

async function app(enabled: boolean, otherEnabled = false, route: "business" | "f03" = "business") {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_WEEKLY_SALES_REVIEW_PREVIEW", enabled ? "true" : "");
  vi.stubEnv("VITE_ENABLE_LEDGER_CASH_CLOSE_PREVIEW", otherEnabled ? "true" : "");
  vi.stubEnv("VITE_ENABLE_CUSTOMER_OFFER_PREVIEW", otherEnabled ? "true" : "");
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", otherEnabled ? "true" : "");
  window.history.replaceState(null, "", "/?VITE_ENABLE_WEEKLY_SALES_REVIEW_PREVIEW=true#/" + route);
  window.localStorage.setItem("VITE_ENABLE_WEEKLY_SALES_REVIEW_PREVIEW", "true");
  const { App } = await import("../App");
  let ui!: ReturnType<typeof render>;
  await act(async () => { ui = render(<App />); });
  const update = (next: SessionContextValue) => act(async () => { fixture.session = next; ui.rerender(<App />); });
  return { update };
}
async function tab(target: "profit" | "plan" | "ledger", locale: Language = "en") {
  const labels = getTranslations(locale).myBusiness;
  const name = { profit: labels.tabProfit, plan: labels.tabPlan, ledger: labels.tabLedger }[target];
  const targetTab = await screen.findByRole("tab", { name });
  await act(async () => { fireEvent.click(targetTab); });
}
async function open() {
  fireEvent.click(await screen.findByTestId(id("entry")));
  return get("panel");
}

test("default-off denies weekly preview despite a query, local storage, runtime flags, and other tools enabled", async () => {
  fixture.session = ownSession();
  await app(false, true);
  await tab("profit");
  expect(await screen.findByTestId("f03-flow")).toBeVisible();
  expect(screen.getByText("Synthetic profit scenario only")).toBeVisible();
  absent();
});

test("opted-in weekly comparison appears in Profit alone, independently of the Cash, Offer and Founder switches", async () => {
  fixture.session = ownSession({ sliceFlags: { ENABLE_OFFLINE_SYNC: false } });
  await app(true);
  await screen.findByTestId("my-business-view");
  absent();
  await tab("ledger");
  expect(await screen.findByTestId("f04-flow")).toBeVisible();
  absent();
  expect(screen.queryByTestId("ledger-cash-close-entry")).not.toBeInTheDocument();
  expect(screen.queryByTestId("customer-offer-entry")).not.toBeInTheDocument();
  await tab("profit");
  expect(await screen.findByTestId(id("entry"))).toBeVisible();
  expect(await screen.findByTestId("f03-flow")).toBeVisible();
  expect(screen.getByText("Synthetic profit scenario only")).toBeVisible();
  absent("panel");
});

test("legacy direct F03 still shows only its existing tool even in an opted-in build", async () => {
  fixture.session = ownSession();
  await app(true, true, "f03");
  expect(await screen.findByTestId("f03-flow")).toBeVisible();
  expect(screen.queryByTestId("my-business-view")).not.toBeInTheDocument();
  absent();
});

test("no exposure to guest, practice, hydrated-in-progress, unsupported locale, masked or unidentified session", async () => {
  fixture.session = ownSession({ phase: "guest", authToken: null, founderId: null });
  const ui = await app(true);
  await tab("profit");
  absent();
  for (const patch of [
    { practiceMode: true }, { phase: "guest" }, { hydrating: true }, { hideAmounts: true }, { authToken: null },
    { language: "ta", effectiveLanguage: "ta" },
  ] as const) {
    await ui.update(ownSession(patch));
    await tab("profit", "language" in patch ? patch.language : "en");
    absent();
  }
  await ui.update(ownSession({ founderId: null }));
  expect(await screen.findByText("Your account could not be opened.", { exact: false })).toBeVisible();
  absent();
});

test("the real Profit host fails closed if the supplied host session differs from the live owner token or locale", async () => {
  fixture.session = ownSession();
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_WEEKLY_SALES_REVIEW_PREVIEW", "true");
  const { MyBusinessView } = await import("../screens/MyBusinessView");
  const { EMPTY_COFOUNDER_STATE } = await import("../app/coFounderStore");
  const mockPack = FALLBACK_DOMAIN_PACKS[0]!;
  const view = (authToken: string, language: "en" | "te") => <MyBusinessView
    t={getTranslations(language)} language={language} authToken={authToken} hideAmounts={false} silentMode
    practiceMode={false} founderName="Synthetic shop" domainPacks={[mockPack]} activePack={mockPack} sliceFlags={{}}
    onboarding={{ businessCategory: "food", entryMode: "start_new", offeringName: "Synthetic serving", unitLabel: "serving",
      skills: [], dailyHours: 2, equipment: [], totalSavingsInr: 0, householdReserveInr: 0, businessLimitInr: 0, confirmed: false }}
    capitalFirewall={null} effectiveBusinessLimit={0} savedState={EMPTY_COFOUNDER_STATE} initialTab="profit"
    onUpdateOnboarding={idle} onSelectCategory={idle} onStartPractice100={idle} onOpenMoneySafety={idle}
    onPendingSyncChange={idle} onAskCoFounder={idle} onCaptionUpdate={idle} />;
  let ui!: ReturnType<typeof render>;
  await act(async () => { ui = render(view("different-synthetic-token", "en")); });
  expect(screen.queryByTestId("f03-flow")).not.toBeInTheDocument();
  absent();
  await act(async () => ui.rerender(view("synthetic-token-only", "te")));
  absent();
  await act(async () => ui.rerender(view("synthetic-token-only", "en")));
  expect(await screen.findByTestId(id("entry"))).toBeVisible();
});

test.each([["en", "3"], ["te", "౩"], ["hi", "३"]] as const)(
  "owner in %s explicitly compares counts without importing the existing profit scenario", async (locale, difference) => {
    fixture.session = ownSession({ language: locale, effectiveLanguage: locale });
    await app(true);
    await tab("profit", locale);
    const panel = await open();
    const c = weeklyCopy[locale];
    empty();
    const snapshot = (store: Storage) => Array.from({ length: store.length }, (_, n) => {
      const key = store.key(n);
      return [key, key === null ? null : store.getItem(key)];
    });
    const local = snapshot(window.localStorage);
    const transient = snapshot(window.sessionStorage);
    const writeBefore = fixture.localWrite.mock.calls.length;
    enter();
    expect(within(panel).getByRole("heading", { name: c.result })).toHaveFocus();
    expect(get("summary").textContent).toBe(c.lower.replace("{n}", difference));
    expect(screen.getByText("Synthetic profit scenario only")).toBeVisible();
    expect(get("panel")).not.toHaveTextContent("419.25");
    expect(get("earlier-range").querySelectorAll("time")[0]).toHaveAttribute("datetime", "2028-02-23");
    expect(get("later-range").querySelectorAll("time")[1]).toHaveAttribute("datetime", "2028-03-07");
    expect(get("next-check").textContent).toBe(c.next.lower);
    expect(snapshot(window.localStorage)).toEqual(local);
    expect(snapshot(window.sessionStorage)).toEqual(transient);
    expect(fixture.localWrite).toHaveBeenCalledTimes(writeBefore);
    text("laterEnd", "2028-03-06");
    absent("result");
    click("compare");
    expect(get("laterEnd")).toHaveFocus();
    expect(get("laterEnd-issue").textContent).toBe(c.issue.overlap);
  },
);

test("tab, owner change and actual app lock clear the private review; mask leave/reentry shows blanks", async () => {
  fixture.session = ownSession();
  const ui = await app(true);
  await tab("profit");
  await open();
  enter();
  expect(get("result")).toBeVisible();
  await tab("plan");
  absent();
  await tab("profit");
  await open();
  empty();
  enter();
  await ui.update(ownSession({ hideAmounts: true }));
  absent();
  await ui.update(ownSession());
  await open();
  empty();
  enter();
  const other = { founderId: "other-synthetic-owner", authToken: "other-synthetic-token" };
  await ui.update(ownSession(other));
  await tab("profit");
  await open();
  empty();
  enter();
  await ui.update(ownSession({ ...other, phase: "locked" }));
  expect(await screen.findByTestId("privacy-lock-banner")).toBeVisible();
  absent();
  expect(screen.queryByText("3 fewer completed orders")).not.toBeInTheDocument();
  await ui.update(ownSession({ ...other, generation: 2 }));
  await tab("profit");
  await open();
  empty();
});

const dayPart = (suffix: string) => "day-" + suffix;
function enterMatchingWeeks(ten = "10") {
  Object.entries({ earlierEnd: "2028-03-01", laterEnd: "2028-03-12", earlierCount: ten, laterCount: ten })
    .forEach(([key, value]) => text(key, value));
  ["earlierComplete", "laterComplete", "sameMetric"].forEach(click);
  click("compare");
}

test.each([
  ["en", "10", "3", "1", "2"],
  ["te", "౧౦", "౩", "౧", "౨"],
  ["hi", "१०", "३", "१", "२"],
] as const)("only a confirmed private weekday reveals a change within matching weekly totals in %s", async (locale, ten, three, one, two) => {
  fixture.session = ownSession({ language: locale, effectiveLanguage: locale });
  await app(true);
  await tab("profit", locale);
  const panel = await open();
  const localWrites = fixture.localWrite.mock.calls.length;
  const localStorageBefore = JSON.stringify(window.localStorage);
  const sessionStorageBefore = JSON.stringify(window.sessionStorage);
  absent(dayPart("entry"));
  enterMatchingWeeks(ten);
  expect(get("result")).toHaveAttribute("data-change", "unchanged");
  absent(dayPart("panel"));
  click(dayPart("entry"));
  text(dayPart("weekday"), "tue");
  expect(get(dayPart("earlier-date"))).toHaveAttribute("datetime", "2028-02-29");
  expect(get(dayPart("later-date"))).toHaveAttribute("datetime", "2028-03-07");
  text(dayPart("earlierDayCount"), three);
  text(dayPart("laterDayCount"), one);
  click(dayPart("compare"));
  expect(get(dayPart("sameCompletedDay"))).toHaveFocus();
  absent(dayPart("result"));
  click(dayPart("sameCompletedDay"));
  click(dayPart("compare"));
  expect(within(panel).getByRole("heading", { name: weeklyCopy[locale].weekday.result })).toHaveFocus();
  expect(get(dayPart("delta")).textContent?.trim()).toBe("−" + two);
  expect(get(dayPart("next-check")).textContent).toBe(weeklyCopy[locale].weekday.next);
  expect(fixture.localWrite).toHaveBeenCalledTimes(localWrites);
  expect(JSON.stringify(window.localStorage)).toBe(localStorageBefore);
  expect(JSON.stringify(window.sessionStorage)).toBe(sessionStorageBefore);
});

test("the actual host drops both date counts and the result on tab, mask, and owner changes", async () => {
  fixture.session = ownSession();
  const ui = await app(true);
  await tab("profit");
  async function comparePrivateDay() {
    await open();
    empty();
    absent(dayPart("result"));
    enterMatchingWeeks();
    click(dayPart("entry"));
    text(dayPart("weekday"), "tue");
    text(dayPart("earlierDayCount"), "3");
    text(dayPart("laterDayCount"), "1");
    click(dayPart("sameCompletedDay"));
    click(dayPart("compare"));
    expect(get(dayPart("delta"))).toHaveTextContent("−2");
  }
  await comparePrivateDay();
  await tab("plan");
  absent();
  await tab("profit");
  await comparePrivateDay();
  await ui.update(ownSession({ hideAmounts: true }));
  absent();
  await ui.update(ownSession());
  await comparePrivateDay();
  await ui.update(ownSession({ founderId: "day-other-synthetic-owner", authToken: "day-other-synthetic-token" }));
  await tab("profit");
  await open();
  empty();
  absent(dayPart("panel"));
  absent(dayPart("result"));
});
