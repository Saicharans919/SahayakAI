import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { repeatCopy } from "../features/repeat_customer_review/copy";
import { getTranslations, type Language } from "../i18n";
import { FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";
import { waitForNormalLedgerReadCompletion } from "./fixtures/ledgerReadiness";

const fixture = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  fetch: vi.fn(() => Promise.reject(new Error("No network in repeat-buyer tests"))),
  read: vi.fn(), mutation: vi.fn(), write: vi.fn(), clipboard: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => {
    if (!fixture.session) throw new Error("Missing synthetic owner fixture");
    return fixture.session;
  },
}));
vi.mock("../api/client", async load => {
  const original = await load<typeof import("../api/client")>();
  const read = (endpoint: string) => async (token: string) => { fixture.read(endpoint, token); return []; };
  const forbid = async () => { fixture.mutation(); throw new Error("No writes in repeat review"); };
  return { ...original, apiClient: {
    ...original.apiClient,
    listOrders: async (token: string) => { fixture.read("orders", token); return [{ id: "synthetic-order", customer_label: "Synthetic customer from stored order", total_amount_inr: "419.25", status: "confirmed", advance_paid_inr: "0" }]; },
    listInventory: read("inventory"), getDailyActions: read("daily-actions"), listFinancialScenarios: async () => [],
    runWhatIf: async () => { throw new Error("Existing profit scenario deliberately unavailable"); },
    getShoppingList: async (token: string) => { fixture.read("shopping-list", token); return { confirmed_meals: 1, items: [] }; },
    getUdhaarSummary: async (token: string) => { fixture.read("debt", token); return { entries: [], total_owed_to_me_inr: "0" }; },
    createOrder: forbid, cancelOrder: forbid, publishStorefront: forbid, draftAction: forbid,
    recordUdhaar: forbid, settleUdhaar: forbid, upsertInventory: forbid,
  } };
});
vi.mock("../offline/db", async load => ({
  ...await load<typeof import("../offline/db")>(),
  listLocalDrafts: async () => [],
  saveLocalDraft: async () => { fixture.write(); },
  deleteLocalDraft: async () => { fixture.write(); },
}));
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(),
  getPendingOperationCount: async () => 0,
  setOfflineSyncOwner: () => {},
  enqueueOfflineOperation: async () => { fixture.write(); throw new Error("No offline queue for repeat review"); },
}));
vi.mock("../app/coFounderStore", async load => {
  const original = await load<typeof import("../app/coFounderStore")>();
  return { ...original, loadCoFounderState: () => original.EMPTY_COFOUNDER_STATE, saveCoFounderState: () => { fixture.write(); } };
});

const idle = () => {};
const session = (patch: Partial<SessionContextValue> = {}): SessionContextValue => ({
  phase: "authenticated", generation: 1, authToken: "synthetic-host-session", founderId: "synthetic-owner",
  founderName: "Fictional founder", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
  theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false, bootstrap: null,
  sliceFlags: { ENABLE_OFFLINE_SYNC: false, enable_customer_aliases: true, ENABLE_REPEAT_CUSTOMER_REVIEW_PREVIEW: true },
  domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
  selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle,
  toggleSlowVoice: idle, setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle,
  lockNow: idle, unlockSession: idle, setSessionFromAuth: idle, setSessionFromQaReset: idle, refreshAccount: async () => {},
  refreshCapitalFirewall: async () => null, refreshConsents: async () => {}, logoutAndPurge: async () => {},
  setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...patch,
});

let clipboardBefore: PropertyDescriptor | undefined;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fixture.fetch);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(window, "open").mockImplementation(() => null);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  clipboardBefore = Object.getOwnPropertyDescriptor(window.navigator, "clipboard");
  Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText: fixture.clipboard } });
});
afterEach(() => {
  try {
    expect(fixture.fetch).not.toHaveBeenCalled();
    expect(fixture.mutation).not.toHaveBeenCalled();
    expect(fixture.clipboard).not.toHaveBeenCalled();
    expect(window.open).not.toHaveBeenCalled();
  } finally {
    cleanup();
    if (clipboardBefore) Object.defineProperty(window.navigator, "clipboard", clipboardBefore);
    else Reflect.deleteProperty(window.navigator, "clipboard");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    window.history.replaceState(null, "", "/");
    fixture.session = null;
  }
});

const id = (s: string) => "repeat-customer-review-" + s;
const get = (s: string) => screen.getByTestId(id(s));
const absent = (s = "preview") => expect(screen.queryByTestId(id(s))).not.toBeInTheDocument();
const click = (s: string) => fireEvent.click(get(s));
const fill = (s: string, value: string) => fireEvent.change(get(s), { target: { value } });
const fields = ["month", "days", "firstBuyers", "repeatBuyers"] as const;
const enter = (count = "3") => {
  ["2028-02", "14", "12", count].forEach((value, index) => fill(fields[index], value));
  click("complete");
  click("review");
};
const empty = () => {
  for (const field of fields) expect(get(field)).toHaveValue("");
  expect(get("complete")).not.toBeChecked();
  absent("result");
};
async function app(repeat: boolean, other: boolean, route: "business" | "f04" = "business") {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_REPEAT_CUSTOMER_REVIEW_PREVIEW", repeat ? "true" : "");
  vi.stubEnv("VITE_ENABLE_CUSTOMER_OFFER_PREVIEW", other ? "true" : "");
  vi.stubEnv("VITE_ENABLE_WEEKLY_SALES_REVIEW_PREVIEW", other ? "true" : "");
  vi.stubEnv("VITE_ENABLE_LEDGER_CASH_CLOSE_PREVIEW", other ? "true" : "");
  window.history.replaceState(null, "", "/?VITE_ENABLE_REPEAT_CUSTOMER_REVIEW_PREVIEW=true#/" + route);
  window.localStorage.setItem("VITE_ENABLE_REPEAT_CUSTOMER_REVIEW_PREVIEW", "true");
  const { App } = await import("../App");
  let ui!: ReturnType<typeof render>;
  await act(async () => { ui = render(<App />); });
  return { update: (next: SessionContextValue) => act(async () => { fixture.session = next; ui.rerender(<App />); }) };
}
async function tab(which: "plan" | "ledger" | "profit", locale: Language = "en") {
  const copy = getTranslations(locale).myBusiness;
  const labels = { plan: copy.tabPlan, ledger: copy.tabLedger, profit: copy.tabProfit };
  const target = await screen.findByRole("tab", { name: labels[which] });
  await act(async () => { fireEvent.click(target); });
}
async function open() {
  fireEvent.click(await screen.findByTestId(id("entry")));
  return get("panel");
}

test.each([[false, false], [false, true], [true, false], [true, true]] as const)(
  "repeat=%s and other tools=%s remain independent in existing Ledger Orders", async (enabled, other) => {
    fixture.session = session();
    await app(enabled, other);
    await screen.findByTestId("my-business-view");
    absent();
    await tab("ledger");
    const orders = await screen.findByTestId("f04-orders-card");
    expect(await within(orders).findByText("Synthetic customer from stored order", { exact: false })).toBeVisible();
    if (enabled) expect(await within(orders).findByTestId(id("entry"))).toBeVisible();
    else absent();
    if (other) {
      expect(await screen.findByTestId("customer-offer-entry")).toBeVisible();
      expect(await screen.findByTestId("ledger-cash-close-entry")).toBeVisible();
    } else {
      expect(screen.queryByTestId("customer-offer-entry")).not.toBeInTheDocument();
      expect(screen.queryByTestId("ledger-cash-close-entry")).not.toBeInTheDocument();
    }
    await tab("profit");
    absent();
    if (other) expect(await screen.findByTestId("weekly-sales-review-entry")).toBeVisible();
    else expect(screen.queryByTestId("weekly-sales-review-entry")).not.toBeInTheDocument();
  },
);

test("direct legacy F04 never exposes the opted-in tool; order display is untouched", async () => {
  fixture.session = session();
  await app(true, true, "f04");
  expect(await screen.findByTestId("f04-orders-card")).toBeVisible();
  expect(await screen.findByText("Synthetic customer from stored order", { exact: false })).toBeVisible();
  expect(screen.queryByTestId("my-business-view")).not.toBeInTheDocument();
  absent();
});

test("only authenticated identified unmasked owners can see repeat review", async () => {
  fixture.session = session({ phase: "guest", authToken: null, founderId: null });
  const ui = await app(true, false);
  await tab("ledger");
  absent();
  for (const patch of [
    { practiceMode: true }, { phase: "guest" }, { hydrating: true }, { hideAmounts: true }, { authToken: null },
    { language: "ta", effectiveLanguage: "ta" },
  ] as const) {
    await ui.update(session(patch));
    await tab("ledger", "language" in patch ? patch.language : "en");
    absent();
  }
  await ui.update(session({ founderId: null }));
  expect(await screen.findByText("Your account could not be opened.", { exact: false })).toBeVisible();
  absent();
});

test("an authorized slot still denies a mismatching host token or UI locale", async () => {
  fixture.session = session();
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_REPEAT_CUSTOMER_REVIEW_PREVIEW", "true");
  const { F04OperateShell } = await import("../features/f04_operate");
  const { TaskProvider } = await import("../app/TaskProvider");
  const { VoiceFieldProvider } = await import("../voice/VoiceFieldContext");
  const domainPack = FALLBACK_DOMAIN_PACKS[0]!;
  const view = (authToken: string, language: "en" | "te") =>
    <TaskProvider><VoiceFieldProvider><F04OperateShell privateRepeatCustomerReviewSlot
      t={getTranslations(language)} language={language} silentMode authToken={authToken} domainPack={domainPack}
      sliceFlags={{ ENABLE_OFFLINE_SYNC: false }} onPendingSyncChange={idle} /></VoiceFieldProvider></TaskProvider>;
  let ui!: ReturnType<typeof render>;
  await act(async () => { ui = render(view("other-test-session", "en")); });
  expect(screen.getByTestId("f04-orders-card")).toBeVisible();
  absent();
  await act(async () => ui.rerender(view("synthetic-host-session", "te")));
  absent();
  await act(async () => ui.rerender(view("synthetic-host-session", "en")));
  expect(await screen.findByTestId(id("entry"))).toBeVisible();
});

test.each([["en", "how many", "12", "3"], ["te", "ఎంతమంది", "12", "3"], ["hi", "कितने", "12", "3"]] as const)(
  "%s shows only entered aggregate counts, no data from Orders or side effects", async (locale, howMany, first, repeat) => {
    fixture.session = session({ language: locale, effectiveLanguage: locale });
    await app(true, false);
    await tab("ledger", locale);
    expect(await screen.findByText("Synthetic customer from stored order", { exact: false })).toBeVisible();
    await waitForNormalLedgerReadCompletion(locale, fixture.read, "synthetic-host-session");
    const panel = await open();
    const c = repeatCopy[locale];
    expect(get("entry")).toHaveTextContent(howMany);
    expect(within(panel).getByText(c.hints.firstBuyers)).toHaveTextContent("0");
    expect(within(panel).getByText(c.hints.repeatBuyers)).toHaveTextContent("0");
    empty();
    const readBefore = fixture.read.mock.calls.length;
    const writeBefore = fixture.write.mock.calls.length;
    const storage = vi.spyOn(Storage.prototype, "setItem");
    const snapshot = (store: Storage) => Array.from({ length: store.length }, (_, n) => {
      const key = store.key(n);
      return [key, key === null ? null : store.getItem(key)];
    });
    const localBefore = snapshot(window.localStorage);
    const transientBefore = snapshot(window.sessionStorage);
    enter();
    expect(within(panel).getByRole("heading", { name: c.result })).toHaveFocus();
    expect(get("summary").textContent).toBe(c.summary.replace("{first}", first).replace("{repeat}", repeat));
    expect(get("reviewed-month")).toHaveAttribute("datetime", "2028-02");
    expect(panel.outerHTML).not.toMatch(/Synthetic customer from stored order|synthetic-host-session|synthetic-owner|419\.25/u);
    expect(screen.getByTestId("f04-order-customer-input")).toHaveValue("");
    expect(fixture.read).toHaveBeenCalledTimes(readBefore);
    expect(fixture.write).toHaveBeenCalledTimes(writeBefore);
    expect(storage).not.toHaveBeenCalled();
    expect(snapshot(window.localStorage)).toEqual(localBefore);
    expect(snapshot(window.sessionStorage)).toEqual(transientBefore);
    fill("days", "21");
    absent("result");
    expect(get("firstBuyers")).toHaveValue("");
    expect(get("repeatBuyers")).toHaveValue("");
  },
);

test("Ledger exit, mask, generation and real lock discard aggregate inputs and wait for re-entry", async () => {
  fixture.session = session();
  const ui = await app(true, false);
  await tab("ledger");
  await open();
  enter();
  expect(get("result")).toBeVisible();
  await tab("plan");
  absent();
  await tab("ledger");
  await open();
  empty();
  enter();
  await ui.update(session({ hideAmounts: true }));
  absent();
  await ui.update(session());
  await open();
  empty();
  enter();
  await ui.update(session({ generation: 2 }));
  await tab("ledger");
  await open();
  empty();
  enter();
  await ui.update(session({ generation: 2, phase: "locked" }));
  expect(await screen.findByTestId("privacy-lock-banner")).toBeVisible();
  absent();
  expect(screen.queryByText("3 of 12 first-time buyers completed another order.")).not.toBeInTheDocument();
  await ui.update(session({ generation: 3 }));
  await tab("ledger");
  await open();
  empty();
});
