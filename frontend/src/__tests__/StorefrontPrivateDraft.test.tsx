
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { FormEvent, ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  api: vi.fn(), fetch: vi.fn(), clipboard: vi.fn(), writes: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => { if (!fx.session) throw Error("Missing synthetic session"); return fx.session; },
}));
vi.mock("../api/client", async load => {
  const real = await load<typeof import("../api/client")>();
  const forbidden = Object.fromEntries(Object.keys(real.apiClient).map(key => [key, async () => {
    fx.api(key);
    throw Error("Unavailable API in private Storefront fixture");
  }]));
  return { ...real, apiClient: {
    ...forbidden, listOrders: async () => [], getUdhaarSummary: async () => ({ entries: [], total_owed_to_me_inr: "0" }),
    getShoppingList: async () => ({ confirmed_meals: 0, items: [], total_estimated_cost_inr: "0" }),
    getDailyActions: async () => [], listInventory: async () => [], listConsents: async () => ({ consents: [] }),
  } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(),
  getPendingOperationCount: async () => 0, setOfflineSyncOwner: () => {},
  enqueueOfflineOperation: async () => { fx.writes(); throw Error("No writes"); },
}));
vi.mock("../offline/db", async load => ({
  ...await load<typeof import("../offline/db")>(),
  listLocalDrafts: async () => [], saveLocalDraft: async () => { fx.writes(); }, deleteLocalDraft: async () => { fx.writes(); },
}));
vi.mock("../app/coFounderStore", async load => {
  const real = await load<typeof import("../app/coFounderStore")>();
  return { ...real, loadCoFounderState: () => ({ ...real.EMPTY_COFOUNDER_STATE, state: "OLD_AREA_CANARY" }), saveCoFounderState: fx.writes };
});

const idle = () => {};
function session(patch: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-storefront-token", founderId: "synthetic-storefront-owner",
    founderName: "PROFILE NAME CANARY", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false,
    bootstrap: null, sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle, toggleSlowVoice: idle,
    setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle, lockNow: idle, unlockSession: idle,
    setSessionFromAuth: idle, setSessionFromQaReset: idle, refreshAccount: async () => {}, refreshCapitalFirewall: async () => null,
    refreshConsents: async () => {}, logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...patch,
  };
}
const toggle = () => fireEvent.click(screen.getByTestId("toggle-storefront-preview"));
const card = () => screen.getByTestId("public-storefront-card");
const get = (part: string) => screen.getByTestId("storefront-draft-" + part);
const fill = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const click = (part: string) => fireEvent.click(get(part));
const absent = (part: string) => expect(screen.queryByTestId("storefront-draft-" + part)).not.toBeInTheDocument();
const hidden = () => expect(screen.queryByTestId("public-storefront-card")).not.toBeInTheDocument();
function blank() {
  for (const part of ["offer", "unit", "price", "displayName"]) expect(get(part)).toHaveValue("");
  absent("result");
  absent("name-readback");
}
function privateOnly() {
  expect(card()).not.toHaveTextContent(/PROFILE NAME CANARY|OLD_AREA_CANARY|\bv1\/ops\/storefront\b|\bcombo\b/iu);
  expect(within(card()).queryByRole("link")).not.toBeInTheDocument();
  for (const key of ["publish-storefront-btn", "storefront-owner-confirm", "storefront-slug-input", "storefront-verified-link"]) {
    expect(screen.queryByTestId(key)).not.toBeInTheDocument();
  }
}
async function app(s: SessionContextValue) {
  fx.session = s;
  history.replaceState(null, "", "/#/f04");
  const ui = render(<App initialLanguage={s.effectiveLanguage} />);
  await screen.findByTestId("f04-flow");
  return {
    update: async (next: SessionContextValue) => act(async () => {
      fx.session = next;
      ui.rerender(<App initialLanguage={next.effectiveLanguage} />);
    }),
  };
}
let previousClipboard: PropertyDescriptor | undefined;
beforeEach(() => {
  vi.clearAllMocks();
  fx.fetch.mockRejectedValue(Error("No network"));
  vi.stubGlobal("fetch", fx.fetch);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(window, "open").mockImplementation(() => null);
  vi.spyOn(window, "print").mockImplementation(() => {});
  previousClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: fx.clipboard } });
});
afterEach(() => {
  try {
    for (const call of [fx.api, fx.fetch, fx.clipboard, window.open, window.print]) expect(call).not.toHaveBeenCalled();
  } finally {
    cleanup();
    if (previousClipboard) Object.defineProperty(navigator, "clipboard", previousClipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
    history.replaceState(null, "", "/");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    fx.session = null;
  }
});

test.each([
  ["en", "Cloth bag", "one bag", "92.35", "₹92.35", "0", "₹0.00", "Thread House"],
  ["te", "బట్ట సంచి", "ఒక సంచి", "౯౨.౩౫", "₹౯౨.౩౫", "౦", "₹౦.౦౦", "నూలు ఇల్లు"],
  ["hi", "कपड़े की थैली", "एक थैली", "९२.३५", "₹९२.३५", "०", "₹०.००", "धागे का घर"],
] as const)("actual owner %s reviews just one authored offer and distinguishes a blank from explicit zero", async (locale, offer, unit, price, read, zero, zeroRead, name) => {
  await app(session({ language: locale, effectiveLanguage: locale }));
  hidden();
  toggle();
  expect(card()).toHaveAttribute("lang", locale);
  blank();
  privateOnly();
  const before = fx.writes.mock.calls.length;
  const stores = [JSON.stringify(localStorage), JSON.stringify(sessionStorage)];
  fill("offer", offer);
  fill("unit", unit);
  click("review");
  expect(get("paper")).toBeVisible();
  absent("price-readback");
  fill("price", price);
  absent("paper");
  absent("result");
  click("review");
  expect(get("offer-readback").textContent).toBe(offer);
  expect(get("unit-readback").textContent).toBe(unit);
  expect(get("price-readback").textContent).toBe(read);
  absent("name-readback");
  fill("displayName", name);
  absent("result");
  click("review");
  expect(get("name-readback").textContent).toBe(name);
  fill("price", zero);
  click("review");
  expect(get("price-readback").textContent).toBe(zeroRead);
  privateOnly();
  expect(fx.writes).toHaveBeenCalledTimes(before);
  expect([JSON.stringify(localStorage), JSON.stringify(sessionStorage)]).toEqual(stores);
});

function retainedSubmit(): (event: Pick<FormEvent, "preventDefault">) => void {
  const form = (get("review") as HTMLButtonElement).form!;
  const props = Object.keys(form).find(k => k.startsWith("__reactProps$"))!;
  return (form as unknown as Record<string, { onSubmit: (event: Pick<FormEvent, "preventDefault">) => void }>)[props].onSubmit;
}
const retiredEvent = { preventDefault: () => {} };
function author() {
  fill("offer", "Canvas bag");
  fill("unit", "bag");
  fill("price", "30.15");
}
test("same-turn edits and later close, Hide, new owner and route retire the prior private preview", async () => {
  const ui = await app(session());
  toggle();
  author();
  click("review");
  expect(get("price-readback")).toHaveTextContent("₹30.15");
  const old = retainedSubmit();
  act(() => { fill("price", "37.08"); old(retiredEvent); });
  absent("result");
  click("review");
  expect(get("price-readback")).toHaveTextContent("₹37.08");
  const oldVisit = retainedSubmit();
  toggle();
  hidden();
  toggle();
  blank();
  act(() => oldVisit(retiredEvent));
  absent("paper");
  author();
  click("review");
  await ui.update(session({ hideAmounts: true }));
  hidden();
  await ui.update(session());
  if (!screen.queryByTestId("public-storefront-card")) toggle();
  blank();
  author();
  click("review");
  await ui.update(session({ generation: 2, founderId: "other-synthetic-storefront-owner", authToken: "other-synthetic-storefront-token" }));
  hidden();
  toggle();
  blank();
  author();
  click("review");
  const beforeRoute = retainedSubmit();
  fireEvent.click(screen.getByTestId("nav-cofounder"));
  hidden();
  fireEvent.click(screen.getByTestId("nav-business"));
  const ledgerTab = await screen.findByTestId("biz-tab-ledger");
  await act(async () => { fireEvent.click(ledgerTab); });
  toggle();
  blank();
  act(() => beforeRoute(retiredEvent));
  absent("paper");
  absent("result");
});
test("guest blank and invalid price remain unresolved; the existing explicit off flag removes the preview", async () => {
  const guest = { phase: "guest", founderId: null, authToken: null } as const;
  const ui = await app(session(guest));
  toggle();
  blank();
  fill("offer", "private@example.invalid");
  expect(get("offer")).toHaveValue("");
  expect(get("offer-error")).toBeVisible();
  fill("offer", "Mixed సంచి");
  fill("unit", "500 g");
  fill("price", "15.999");
  click("review");
  expect(get("price-error")).toBeVisible();
  expect(get("paper")).toBeVisible();
  absent("result");
  fill("price", "12.00");
  click("review");
  expect(get("price-readback")).toHaveTextContent("₹12.00");
  await ui.update(session({ ...guest, sliceFlags: { ENABLE_STOREFRONT: false, ENABLE_OFFLINE_SYNC: false } }));
  expect(screen.queryByTestId("toggle-storefront-preview")).not.toBeInTheDocument();
  hidden();
});
