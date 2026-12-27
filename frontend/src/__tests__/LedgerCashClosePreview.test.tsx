import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import CashClosePreview from "../features/f04_operate/cash-close";
import { cashCloseCopy, type CashCloseLocale } from "../features/f04_operate/cash-close-copy";
import { cashCloseFields } from "../features/f04_operate/cash-close-model";
import { getTranslations, type Language } from "../i18n";

const { state, fetchBlocked, draftWrite } = vi.hoisted(() => ({
  state: { current: null as SessionContextValue | null },
  fetchBlocked: vi.fn(() => Promise.reject(new Error("No network in cash-close preview tests"))),
  draftWrite: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => {
    if (!state.current) throw new Error("Missing synthetic session fixture");
    return state.current;
  },
}));
vi.mock("../features/f04_operate", () => ({
  F04OperateShell: () => <div data-testid="fixture-existing-ledger" />,
}));
vi.mock("../offline/db", async importOriginal => ({
  ...await importOriginal<typeof import("../offline/db")>(),
  listLocalDrafts: async () => [],
  deleteLocalDraft: async () => { draftWrite(); },
  saveLocalDraft: async () => { draftWrite(); },
}));
vi.mock("../offline/syncWorker", async importOriginal => ({
  ...await importOriginal<typeof import("../offline/syncWorker")>(),
  getPendingOperationCount: async () => 0,
  setOfflineSyncOwner: () => {},
}));
vi.mock("../app/coFounderStore", async importOriginal => {
  const existing = await importOriginal<typeof import("../app/coFounderStore")>();
  return {
    ...existing,
    loadCoFounderState: () => ({ ...existing.EMPTY_COFOUNDER_STATE, entries: [{
      id: "fixture-ledger-row", actionType: "sale", localizedActionLabel: "Synthetic recorded row",
      amountInr: 713.24, item: "Fixture ledger entry only", note: "", persistedRemotely: false, approvedAt: "",
    }] }),
    saveCoFounderState: () => { draftWrite(); },
  };
});

const id = (part: string) => "ledger-cash-close-" + part;
const get = (part: string) => screen.getByTestId(id(part));
const absent = (part: string) => expect(screen.queryByTestId(id(part))).not.toBeInTheDocument();
const click = (part: string) => fireEvent.click(get(part));
const fill = (values: readonly string[]) => cashCloseFields.forEach((field, i) =>
  fireEvent.change(get(field), { target: { value: values[i] } }));
const emptyDraft = () => {
  absent("result");
  cashCloseFields.forEach(field => expect(get(field)).toHaveValue(""));
};
const compare = (values: readonly string[]) => {
  fill(values);
  click("check");
};
const digitStart = { en: 0x30, te: 0x0c66, hi: 0x0966 };
const typed = (value: string, locale: CashCloseLocale) => value.replace(/\d/gu,
  digit => String.fromCodePoint(digitStart[locale] + Number(digit)));
beforeEach(() => {
  fetchBlocked.mockClear();
  draftWrite.mockClear();
  vi.stubGlobal("fetch", fetchBlocked);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});
afterEach(() => {
  try {
    expect(fetchBlocked).not.toHaveBeenCalled();
    expect(draftWrite).not.toHaveBeenCalled();
  } finally {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    window.history.replaceState(null, "", "/");
    state.current = null;
  }
});

test.each(["en", "te", "hi"] as const)("an optional %s check distinguishes blank, exact zero, shortage and excess", locale => {
  const c = cashCloseCopy[locale];
  const storage = vi.spyOn(Storage.prototype, "setItem");
  render(<CashClosePreview locale={locale} hideAmounts={false} />);
  absent("panel");
  expect(get("entry")).toHaveAccessibleName(c.entry);
  click("entry");
  const panel = within(get("panel"));
  expect(panel.getByRole("heading", { name: c.title })).toHaveFocus();
  expect(panel.getByText(c.intro)).toBeVisible();
  expect(get("preview")).toHaveAttribute("lang", locale);
  for (const field of cashCloseFields) {
    expect(panel.getByRole("textbox", { name: c.fields[field] })).toBe(get(field));
    expect(get(field)).toHaveAttribute("inputmode", "decimal");
    expect(get(field)).toHaveClass("min-h-[48px]");
  }
  emptyDraft();
  click("check");
  expect(get("opening")).toHaveFocus();
  expect(get("opening-issue")).toHaveTextContent(c.missing);
  absent("expected");
  fill(["0", "0", "0", ""]);
  click("check");
  expect(get("counted-issue")).toHaveTextContent(c.missing);
  absent("result");
  compare(["0", "0", "0", "0"].map(x => typed(x, locale)));
  expect(get("result")).toHaveAttribute("data-status", "exact");
  expect(get("expected")).toHaveTextContent("₹" + typed("0.00", locale));
  expect(get("difference")).toHaveTextContent("₹" + typed("0.00", locale));
  expect(panel.getByRole("heading", { name: c.result.exact })).toHaveFocus();
  for (const [counted, status, difference] of [
    ["150", "short", "10.00"], ["170", "excess", "10.00"], ["160", "exact", "0.00"],
  ] as const) {
    compare(["100", "80", "20", counted].map(x => typed(x, locale)));
    expect(get("result")).toHaveAttribute("data-status", status);
    expect(get("expected")).toHaveTextContent("₹" + typed("160.00", locale));
    expect(get("difference")).toHaveTextContent("₹" + typed(difference, locale));
    expect(get("result")).toHaveTextContent(status === "exact" ? c.exactNote : c.recount);
  }
  fireEvent.change(get("paid"), { target: { value: "21" } });
  absent("result");
  compare(["0.01", "0.02", "0.01", "0.01"].map(x => typed(x, locale)));
  expect(get("expected")).toHaveTextContent("₹" + typed("0.02", locale));
  expect(get("result")).toHaveAttribute("data-status", "short");
  expect(get("difference")).toHaveTextContent("₹" + typed("0.01", locale));
  expect(storage).not.toHaveBeenCalled();
});

test("malformed and oversized tokens are not retained or rounded, and an impossible cash-out withholds all totals", () => {
  render(<CashClosePreview locale="en" hideAmounts={false} />);
  click("entry");
  for (const entered of ["fixture@example.invalid", "123456789012", "1,000", "₹500"]) {
    compare([entered, "0", "0", "0"]);
    expect(get("opening")).toHaveValue("");
    expect(get("opening-issue")).toHaveTextContent(cashCloseCopy.en.invalid);
    expect(get("panel")).not.toHaveTextContent(entered);
    absent("expected");
  }
  for (const entered of ["1.001", ".", "1000000", "१२"]) {
    compare([entered, "0", "0", "0"]);
    expect(get("opening-issue")).toHaveTextContent(cashCloseCopy.en.invalid);
    absent("result");
  }
  compare(["100", "0", "101", "0"]);
  expect(get("paid")).toHaveFocus();
  expect(get("paid-issue")).toHaveTextContent(cashCloseCopy.en.inconsistent);
  absent("result");
  compare(["999999.99", "999999.99", "0", "0"]);
  expect(get("expected").textContent).toBe("₹1999999.98");
  expect(get("difference").textContent).toBe("₹1999999.98");
});

test.each(["close", "toggle", "visibility", "pagehide", "bfcache", "back", "hash", "mask", "locale", "refresh"] as const)(
  "%s discards inputs and results before a fresh explicit open", event => {
    const ui = render(<CashClosePreview locale="en" hideAmounts={false} />);
    click("entry");
    compare(["100.01", "20", "0", "100"]);
    expect(get("result")).toBeVisible();
    if (event === "close") {
      click("close");
      expect(get("entry")).toHaveFocus();
    } else if (event === "toggle") click("entry");
    else if (event === "visibility") {
      const visibility = vi.mocked(Object.getOwnPropertyDescriptor(document, "visibilityState")!.get!);
      visibility.mockReturnValue("hidden");
      fireEvent(document, new Event("visibilitychange"));
      absent("panel");
      click("entry");
      absent("panel");
      visibility.mockReturnValue("visible");
    } else if (event === "pagehide") fireEvent(window, new Event("pagehide"));
    else if (event === "bfcache") fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
    else if (event === "back") fireEvent(window, new PopStateEvent("popstate"));
    else if (event === "hash") fireEvent(window, new HashChangeEvent("hashchange"));
    else if (event === "mask") {
      ui.rerender(<CashClosePreview locale="en" hideAmounts />);
      absent("entry");
      ui.rerender(<CashClosePreview locale="en" hideAmounts={false} />);
    } else if (event === "locale") ui.rerender(<CashClosePreview locale="hi" hideAmounts={false} />);
    else {
      ui.unmount();
      render(<CashClosePreview locale="en" hideAmounts={false} />);
    }
    absent("panel");
    absent("result");
    click("entry");
    emptyDraft();
  },
);

const idle = () => {};
function session(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-local-owner-token",
    founderId: "synthetic-local-owner", founderName: "Fictional founder", hasPin: true,
    inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en", theme: "light",
    silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false,
    bootstrap: null, sliceFlags: { ENABLE_OFFLINE_SYNC: false, enable_cash_close: true, ENABLE_LEDGER_CASH_CLOSE_PREVIEW: true },
    domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle,
    setSlowVoice: idle, toggleSlowVoice: idle, setPracticeMode: idle, togglePracticeMode: idle,
    setHideAmounts: idle, toggleHideAmounts: idle, lockNow: idle, unlockSession: idle,
    setSessionFromAuth: idle, setSessionFromQaReset: idle, refreshAccount: async () => {},
    refreshCapitalFirewall: async () => null, refreshConsents: async () => {}, logoutAndPurge: async () => {},
    setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle,
    ...overrides,
  };
}
async function scopedApp(optIn: boolean) {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_LEDGER_CASH_CLOSE_PREVIEW", optIn ? "true" : "");
  const { App } = await import("../App");
  window.history.replaceState(null, "", "/?VITE_ENABLE_LEDGER_CASH_CLOSE_PREVIEW=true#/business");
  return App;
}
async function ledger(locale: Language = "en") {
  const tab = await screen.findByRole("tab", { name: getTranslations(locale).myBusiness.tabLedger });
  fireEvent.click(tab);
  expect(screen.getByTestId("my-business-view")).toBeVisible();
}

test("the default real Ledger ignores both bootstrap flags and a query override with a synthetic owner", async () => {
  const App = await scopedApp(false);
  state.current = session();
  render(<App />);
  await ledger();
  expect(await screen.findByTestId("fixture-existing-ledger")).toBeVisible();
  absent("preview");
});

test("opt-in still requires identified, non-practice, fully opened local auth and a supported unmasked Ledger", async () => {
  const App = await scopedApp(true);
  state.current = session({ phase: "guest", authToken: null, founderId: null });
  const ui = render(<App />);
  await ledger();
  absent("entry");

  for (const patch of [{ practiceMode: true }, { hydrating: true }, { hideAmounts: true }, { language: "ta", effectiveLanguage: "ta" }] as const) {
    state.current = session(patch);
    ui.rerender(<App />);
    await ledger("language" in patch ? patch.language : "en");
    absent("entry");
  }

  state.current = session({ founderId: null });
  ui.rerender(<App />);
  expect(await screen.findByText("Your account could not be opened.", { exact: false })).toBeVisible();
  absent("entry");
});

test("authorized Ledger starts empty, and leaving its tab or the app's real lock boundary prevents restoration", async () => {
  const App = await scopedApp(true);
  state.current = session();
  const ui = render(<App />);
  await screen.findByTestId("my-business-view");
  absent("entry"); // Plan is the first tab.
  await ledger();
  await screen.findByTestId(id("entry"));
  absent("panel");
  click("entry");
  emptyDraft();
  expect(get("panel")).not.toHaveTextContent("Fixture ledger entry only");
  compare(["100", "80", "20", "150"]);
  expect(get("result")).toHaveAttribute("data-status", "short");
  fireEvent.click(screen.getByRole("tab", { name: getTranslations("en").myBusiness.tabPlan }));
  absent("entry");
  await ledger();
  click("entry");
  emptyDraft();
  compare(["100.01", "80", "20", "150"]);
  expect(get("expected").textContent).toBe("₹160.01");

  state.current = session({ phase: "locked" });
  ui.rerender(<App />);
  expect(await screen.findByTestId("privacy-lock-banner")).toBeVisible();
  absent("entry");
  absent("result");
  expect(screen.queryByText("₹160.01")).not.toBeInTheDocument();

  state.current = session({ generation: 2 });
  ui.rerender(<App />);
  await ledger();
  await screen.findByTestId(id("entry"));
  absent("panel");
  click("entry");
  emptyDraft();
});
