import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { customerOfferCopy } from "../features/f04_operate/customer-offer-copy";
import { getTranslations, type Language } from "../i18n";
import { waitForNormalLedgerReadCompletion } from "./fixtures/ledgerReadiness";

const fixture = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  existingReads: vi.fn(),
  pendingOrders: null as Promise<[]> | null,
  mutation: vi.fn(),
  localWrite: vi.fn(),
  clipboard: vi.fn(),
  fetch: vi.fn(() => Promise.reject(new Error("No network in Ledger preview tests"))),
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
  const readRows = (endpoint: string) => async (token: string) => {
    fixture.existingReads(endpoint, token);
    return endpoint === "orders" && fixture.pendingOrders ? fixture.pendingOrders : [];
  };
  const rejectWrite = async () => { fixture.mutation(); throw new Error("No mutations in preview tests"); };
  return { ...original, apiClient: {
    ...original.apiClient,
    listOrders: readRows("orders"), listInventory: readRows("inventory"), getDailyActions: readRows("daily-actions"),
    getShoppingList: async (token: string) => { fixture.existingReads("shopping-list", token); return { confirmed_meals: 1, items: [] }; },
    getUdhaarSummary: async (token: string) => { fixture.existingReads("debt", token); return { entries: [], total_owed_to_me_inr: "0" }; },
    createOrder: rejectWrite, cancelOrder: rejectWrite, publishStorefront: rejectWrite,
    draftAction: rejectWrite, recordUdhaar: rejectWrite, settleUdhaar: rejectWrite, upsertInventory: rejectWrite,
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
}));
vi.mock("../app/coFounderStore", async load => {
  const original = await load<typeof import("../app/coFounderStore")>();
  return { ...original, loadCoFounderState: () => original.EMPTY_COFOUNDER_STATE,
    saveCoFounderState: () => { fixture.localWrite(); } };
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
let priorClipboard: PropertyDescriptor | undefined;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fixture.fetch);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  priorClipboard = Object.getOwnPropertyDescriptor(window.navigator, "clipboard");
  Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText: fixture.clipboard } });
});
afterEach(() => {
  try {
    expect(fixture.fetch).not.toHaveBeenCalled();
    expect(fixture.mutation).not.toHaveBeenCalled();
    expect(fixture.clipboard).not.toHaveBeenCalled();
  } finally {
    cleanup();
    if (priorClipboard) Object.defineProperty(window.navigator, "clipboard", priorClipboard);
    else Reflect.deleteProperty(window.navigator, "clipboard");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    window.history.replaceState(null, "", "/");
    fixture.session = null;
    fixture.pendingOrders = null;
  }
});

const id = (part: string) => "customer-offer-" + part;
const cashId = (part: string) => "ledger-cash-close-" + part;
const offer = (part: string) => screen.getByTestId(id(part));
const cash = (part: string) => screen.getByTestId(cashId(part));
const noOffer = (part = "preview") => expect(screen.queryByTestId(id(part))).not.toBeInTheDocument();
const noCash = (part = "preview") => expect(screen.queryByTestId(cashId(part))).not.toBeInTheDocument();
const fields = ["item", "quantity", "unit", "unitPrice", "validThrough"] as const;
const setOffer = (field: typeof fields[number], value: string) =>
  fireEvent.change(offer(field), { target: { value } });
const enterOffer = () => ["Bicycle fitting", "12", "visit", "19.95", "2028-02-29"]
  .forEach((value, i) => setOffer(fields[i], value));
const emptyOffer = () => fields.forEach(field => expect(offer(field)).toHaveValue(""));
const review = () => fireEvent.click(offer("review"));

async function renderApp(offerOptIn: boolean, cashOptIn: boolean, route: "business" | "f04" = "business") {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_CUSTOMER_OFFER_PREVIEW", offerOptIn ? "true" : "");
  vi.stubEnv("VITE_ENABLE_LEDGER_CASH_CLOSE_PREVIEW", cashOptIn ? "true" : "");
  // These names also appear as enabled runtime sliceFlags in the synthetic session.
  window.history.replaceState(null, "", "/?VITE_ENABLE_CUSTOMER_OFFER_PREVIEW=true&VITE_ENABLE_LEDGER_CASH_CLOSE_PREVIEW=true#/" + route);
  window.localStorage.setItem("VITE_ENABLE_CUSTOMER_OFFER_PREVIEW", "true");
  window.localStorage.setItem("VITE_ENABLE_LEDGER_CASH_CLOSE_PREVIEW", "true");
  const { App } = await import("../App");
  let ui!: ReturnType<typeof render>;
  await act(async () => { ui = render(<App />); });
  const update = (next: SessionContextValue) => act(async () => { fixture.session = next; ui.rerender(<App />); });
  return { ...ui, update };
}
async function ledger(locale: Language = "en") {
  const tab = await screen.findByRole("tab", { name: getTranslations(locale).myBusiness.tabLedger });
  await act(async () => { fireEvent.click(tab); });
}
async function orders() {
  const card = await screen.findByTestId("f04-orders-card");
  expect(within(card).getByTestId("f04-order-customer-input")).toHaveValue("");
  return card;
}
async function waitForEmptyOrders(locale: "en" | "te" | "hi" = "en", card?: HTMLElement) {
  const existing = card ?? await orders();
  expect(await within(existing).findByText(getTranslations(locale).flows.f04.noOrdersYet)).toBeVisible();
  expect(fixture.existingReads).toHaveBeenCalledWith("orders", "synthetic-session-not-a-token");
}
async function waitForEmptyLedger(locale: "en" | "te" | "hi" = "en") {
  await waitForEmptyOrders(locale);
  await waitForNormalLedgerReadCompletion(locale, fixture.existingReads, "synthetic-session-not-a-token");
}
async function openOffer() {
  const button = await screen.findByTestId(id("entry"));
  fireEvent.click(button);
  return offer("panel");
}

test.each([[false, false], [true, false], [false, true], [true, true]] as const)(
  "Offer %s / Cash %s build switches are independent inside the real My Business Ledger", async (offerOn, cashOn) => {
    fixture.session = session();
    await renderApp(offerOn, cashOn);
    await screen.findByTestId("my-business-view");
    noOffer();
    noCash();
    await ledger();
    const existing = await orders();
    await waitForEmptyOrders("en", existing);
    if (offerOn) {
      expect(await within(existing).findByTestId(id("entry"))).toBeVisible();
      noOffer("panel");
    } else noOffer();
    if (cashOn) {
      expect(await screen.findByTestId(cashId("entry"))).toBeVisible();
      noCash("panel");
    } else noCash();
    expect(fixture.existingReads).toHaveBeenCalled();
  },
);

test("real Ledger order card is mounted before a deferred owner read is ready", async () => {
  fixture.session = session();
  let resolveOrders!: (rows: []) => void;
  const pending = new Promise<[]>(resolve => { resolveOrders = resolve; });
  fixture.pendingOrders = pending;
  try {
    await renderApp(false, false);
    await ledger();
    const card = await orders();
    await waitFor(() => expect(fixture.existingReads).toHaveBeenCalledWith("orders", "synthetic-session-not-a-token"));
    expect(within(card).queryByText(getTranslations("en").flows.f04.noOrdersYet)).not.toBeInTheDocument();
    noOffer();
    noCash();
    await act(async () => { resolveOrders([]); await pending; });
    await waitForEmptyOrders("en", card);
    expect(fixture.existingReads).toHaveBeenCalled();
    noOffer();
    noCash();
  } finally {
    resolveOrders([]);
  }
});

test("the older direct F04 route still renders orders but no Offer or Cash entry", async () => {
  fixture.session = session();
  await renderApp(true, true, "f04");
  await orders();
  expect(screen.getByTestId("f04-flow")).toBeVisible();
  expect(screen.queryByTestId("my-business-view")).not.toBeInTheDocument();
  noOffer();
  noCash();
});

test("the Ledger offer requires an identified, unmasked authenticated owner in a supported locale", async () => {
  fixture.session = session({ phase: "guest", authToken: null, founderId: null });
  const ui = await renderApp(true, true);
  await ledger();
  noOffer();
  noCash();
  expect(screen.queryByTestId("f04-orders-card")).not.toBeInTheDocument();
  for (const patch of [
    { phase: "guest" }, { authToken: null }, { practiceMode: true }, { hydrating: true },
    { hideAmounts: true }, { effectiveLanguage: "ta", language: "ta" },
  ] as const) {
    await ui.update(session(patch));
    await ledger("language" in patch ? patch.language : "en");
    noOffer();
    noCash();
  }
  await ui.update(session({ founderId: null }));
  expect(await screen.findByText("Your account could not be opened.", { exact: false })).toBeVisible();
  noOffer();
  noCash();
});

test.each(["te", "hi"] as const)("owner can review exact manually entered terms with %s display and unchanged authored text", async locale => {
  fixture.session = session({ effectiveLanguage: locale, language: locale });
  await renderApp(true, false);
  await ledger(locale);
  const panel = await openOffer();
  const c = customerOfferCopy[locale];
  expect(panel.closest("section[lang]")).toHaveAttribute("lang", locale);
  expect(within(panel).getByRole("heading", { name: c.title })).toHaveFocus();
  enterOffer();
  noOffer("result");
  review();
  const total = locale === "te" ? "₹౨౩౯.౪౦" : "₹२३९.४०";
  expect(offer("reviewed-total").textContent).toBe(total);
  expect(offer("reviewed-item").textContent).toBe("Bicycle fitting");
  expect(offer("reviewed-valid-through")).toHaveAttribute("datetime", "2028-02-29");
  expect(offer("date-note").textContent).toBe(c.dateNotChecked);
  noCash();
});

test("review is explicitly unsent and side-effect-free; a second draft is not imported from Cash Close", async () => {
  fixture.session = session();
  await renderApp(true, true);
  await ledger();
  await waitForEmptyLedger();
  fireEvent.click(await screen.findByTestId(cashId("entry")));
  for (const [slot, value] of Object.entries({ opening: "100", received: "80", paid: "20", counted: "150" }))
    fireEvent.change(cash(slot), { target: { value } });
  fireEvent.click(cash("check"));
  expect(cash("result")).toHaveAttribute("data-status", "short");
  const panel = await openOffer();
  emptyOffer();
  const readBefore = fixture.existingReads.mock.calls.length;
  const writeBefore = fixture.localWrite.mock.calls.length;
  const storage = vi.spyOn(Storage.prototype, "setItem");
  const snapshot = (store: Storage) => Array.from({ length: store.length }, (_, i) => {
    const key = store.key(i);
    return [key, key === null ? null : store.getItem(key)];
  });
  const localBefore = snapshot(window.localStorage);
  const sessionBefore = snapshot(window.sessionStorage);
  enterOffer();
  noOffer("result");
  review();
  expect(within(panel).getByRole("heading", { name: customerOfferCopy.en.reviewed })).toHaveFocus();
  expect(offer("reviewed-total").textContent).toBe("₹239.40");
  expect(offer("reviewed-valid-through").textContent).toBe("2028-02-29");
  expect(offer("date-note").textContent).toBe(customerOfferCopy.en.dateNotChecked);
  expect(cash("result")).toHaveAttribute("data-status", "short");
  expect(screen.getByTestId("f04-order-customer-input")).toHaveValue("");
  expect(fixture.existingReads).toHaveBeenCalledTimes(readBefore);
  expect(fixture.localWrite).toHaveBeenCalledTimes(writeBefore);
  expect(storage).not.toHaveBeenCalled();
  setOffer("quantity", "13");
  noOffer("result");
  setOffer("validThrough", "");
  review();
  expect(offer("validThrough")).toHaveFocus();
  noOffer("result");
  setOffer("validThrough", "2028-02-29");
  review();
  expect(offer("reviewed-total").textContent).toBe("₹259.35");
  expect(storage).not.toHaveBeenCalled();
  expect(snapshot(window.localStorage)).toEqual(localBefore);
  expect(snapshot(window.sessionStorage)).toEqual(sessionBefore);
  expect(fixture.localWrite).toHaveBeenCalledTimes(writeBefore);
});

test("leaving Ledger, mask, owner generation and the app's actual lock boundary discard the quote", async () => {
  fixture.session = session();
  const ui = await renderApp(true, true);
  await ledger();
  await openOffer();
  enterOffer();
  review();
  expect(offer("result")).toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: getTranslations("en").myBusiness.tabPlan }));
  noOffer();
  noCash();
  await ledger();
  await openOffer();
  emptyOffer();
  enterOffer();
  review();
  await ui.update(session({ hideAmounts: true }));
  noOffer();
  noCash();
  await ui.update(session());
  await openOffer();
  emptyOffer();
  enterOffer();
  review();
  await ui.update(session({ generation: 2 }));
  await ledger();
  await openOffer();
  emptyOffer();
  enterOffer();
  review();
  await ui.update(session({ phase: "locked", generation: 2 }));
  expect(await screen.findByTestId("privacy-lock-banner")).toBeVisible();
  noOffer();
  noCash();
  expect(screen.queryByText("Bicycle fitting")).not.toBeInTheDocument();
  await ui.update(session({ generation: 3 }));
  await ledger();
  await openOffer();
  emptyOffer();
  noOffer("result");
  await waitFor(() => expect(fixture.existingReads).toHaveBeenCalled());
});

const recovery=(part:string)=>screen.getByTestId("offer-recovery-"+part);
const changeCost=(k:string,val:string)=>fireEvent.change(recovery(k),{target:{value:val}});
function checkCost(lot:string,prep:string,fee:string){
  changeCost("lot",lot);changeCost("prep",prep);changeCost("fee",fee);
  fireEvent.click(recovery("confirm"));fireEvent.click(recovery("check"));
}
test.each([["en","6.00","0","0.01", "4", "₹0.01", "₹2.02"],
 ["te","౬.౦౦","౦","౦.౦౧","౪","₹౦.౦౧","₹౨.౦౨"],
 ["hi","६.००","०","०.०१","४","₹०.०१","₹२.०२"]] as const)("actual %s offer recovers a full-lot cost only from distinct paid units; revising price starts a fresh basis",async(locale,lot,prep,fee,needed,shortage,minimum)=>{
  fixture.session=session({language:locale,effectiveLanguage:locale});
  await renderApp(true,false);await ledger(locale);await waitForEmptyLedger(locale);await openOffer();enterOffer();
  setOffer("quantity","3");setOffer("unitPrice","2.01");review();
  const reads=fixture.existingReads.mock.calls.length,writes=fixture.localWrite.mock.calls.length;
  fireEvent.click(recovery("open"));checkCost(lot,prep,fee);
  expect(recovery("result")).toHaveAttribute("data-status","covered-on-terms");
  const three=locale==="hi"?"३":locale==="te"?"౩":"3";
  expect(recovery("needed")).toHaveTextContent(three);
  changeCost("lot",locale==="hi"?"६.०१":locale==="te"?"౬.౦౧":"6.01");fireEvent.click(recovery("confirm"));fireEvent.click(recovery("check"));
  expect(recovery("needed")).toHaveTextContent(needed);expect(recovery("short").textContent).toEqual(shortage);expect(recovery("floor").textContent).toEqual(minimum);
  fireEvent.click(recovery("edit-price"));expect(offer("unitPrice")).toHaveFocus();expect(offer("unitPrice")).toHaveValue("2.01");
  noOffer("result");setOffer("unitPrice","2.02");review();expect(screen.queryByTestId("offer-recovery-panel")).toBeNull();
  expect(fixture.existingReads.mock.calls.length).toBe(reads);expect(fixture.localWrite.mock.calls.length).toBe(writes);
});
test("unknown cost is not zero; no/negative net proceeds never produce an invented paid-unit break-even",async()=>{
  fixture.session=session();await renderApp(true,false);await ledger();await openOffer();enterOffer();setOffer("unitPrice","0.00");review();
  fireEvent.click(recovery("open"));checkCost("6","","0");expect(recovery("unknown")).toBeVisible();expect(screen.queryByTestId("offer-recovery-result")).toBeNull();
  changeCost("prep","0");fireEvent.click(recovery("confirm"));fireEvent.click(recovery("check"));
  expect(recovery("result")).toHaveAttribute("data-status","short");expect(recovery("short")).toHaveTextContent("₹6.00");
  expect(screen.queryByTestId("offer-recovery-needed")).toBeNull();
  changeCost("lot","0");fireEvent.click(recovery("confirm"));fireEvent.click(recovery("check"));expect(recovery("needed")).toHaveTextContent("0");
  changeCost("fee","0.01");fireEvent.click(recovery("confirm"));fireEvent.click(recovery("check"));
  expect(recovery("short")).toHaveTextContent("₹0.12");expect(screen.queryByTestId("offer-recovery-needed")).toBeNull();
});
test("previous cost actions cannot revive results after quote edit, price undo, Hide or owner change",async()=>{
  fixture.session=session();const ui=await renderApp(true,false);await ledger();await openOffer();enterOffer();review();fireEvent.click(recovery("open"));checkCost("75","0","0");
  const node=recovery("check"), key=Object.keys(node).find(k=>k.startsWith("__reactProps$"))!;
  const old=(node as unknown as Record<string,{onClick:()=>void}>)[key].onClick;
  setOffer("unitPrice","22");setOffer("unitPrice","19.95");review();act(()=>old());
  expect(screen.queryByTestId("offer-recovery-result")).toBeNull();fireEvent.click(recovery("open"));expect(recovery("lot")).toHaveValue("");
  await ui.update(session({hideAmounts:true}));act(()=>old());expect(screen.queryByTestId("offer-recovery-open")).toBeNull();
});
