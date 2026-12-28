
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";

const fixture = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  screen: vi.fn(), directory: vi.fn(), referrals: vi.fn(), writes: vi.fn(), local: vi.fn(), speech: vi.fn(), fetch: vi.fn(),
}));
vi.mock("../app/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => {
    if (!fixture.session) throw new Error("Expected a synthetic session");
    return fixture.session;
  },
}));
vi.mock("../api/client", async load => {
  const real = await load<typeof import("../api/client")>();
  return { ...real, apiClient: {
    ...real.apiClient, screenAllSchemes: fixture.screen, listSupportResources: fixture.directory, listReferrals: fixture.referrals,
    updateConsent: fixture.writes, createReferral: fixture.writes, transitionReferral: fixture.writes,
    downloadBusinessPackPdf: fixture.writes,
  } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(),
  getPendingOperationCount: async () => 0, setOfflineSyncOwner: () => {},
}));
vi.mock("../app/coFounderStore", async load => {
  const real = await load<typeof import("../app/coFounderStore")>();
  return { ...real,
    loadCoFounderState: () => ({ ...real.EMPTY_COFOUNDER_STATE, state: "HISTORICAL_STATE_CANARY", checkedSchemes: [{
      rule_code: "UNADMITTED_RULE_CANARY", scheme_name: "Historical applicability canary",
      outcome: "applicable", summary: "Do not show historical eligibility canary",
    }] }),
    saveCoFounderState: fixture.local,
  };
});

const idle = () => {};
const own = (patch: Partial<SessionContextValue> = {}): SessionContextValue => ({
  phase: "authenticated", generation: 1, authToken: "synthetic-owner-test", founderId: "synthetic-owner-f05",
  founderName: "Synthetic owner", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
  theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false,
  bootstrap: null, sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
  selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle, toggleSlowVoice: idle,
  setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle, lockNow: idle, unlockSession: idle,
  setSessionFromAuth: idle, setSessionFromQaReset: idle, refreshAccount: async () => {}, refreshCapitalFirewall: async () => null,
  refreshConsents: async () => {}, logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...patch,
});
const node = (name: string) => screen.getByTestId("f05-scheme-" + name);
const change = (name: string, value: string) => fireEvent.change(node(name), { target: { value } });
const view = () => node("preparation");
const noPromotion = () => {
  expect(view()).not.toHaveTextContent(/Historical applicability canary|eligibility canary|HISTORICAL_STATE_CANARY|DELAYED_CANARY|PMMY|PMEGP|FSSAI|SVANidhi|MUDRA/i);
  expect(screen.queryByText("Historical applicability canary")).not.toBeInTheDocument();
  expect(screen.queryByText("Do not show historical eligibility canary")).not.toBeInTheDocument();
  expect(screen.queryByTestId("scheme-PMEGP_KVIC_STATUS")).not.toBeInTheDocument();
  expect(screen.queryByTestId("policy-turnover-input")).not.toBeInTheDocument();
  expect(within(view()).queryByRole("link")).not.toBeInTheDocument();
};
async function enterMyBusinessSchemes() {
  fireEvent.click(await screen.findByTestId("biz-tab-schemes"));
  await screen.findByTestId("f05-scheme-preparation");
}
async function mount(route: "business" | "f05" | "connect") {
  vi.resetModules();
  history.replaceState(null, "", "/#/" + route);
  const { audioController } = await import("../voice/audioController");
  vi.spyOn(audioController, "playServerTts").mockImplementation(fixture.speech);
  const { App } = await import("../App");
  let ui!: ReturnType<typeof render>;
  await act(async () => { ui = render(<App />); });
  return { update: async (session: SessionContextValue) => act(async () => { fixture.session = session; ui.rerender(<App />); }) };
}
beforeEach(() => {
  vi.clearAllMocks();
  fixture.directory.mockResolvedValue([]);
  fixture.referrals.mockResolvedValue([]);
  fixture.fetch.mockRejectedValue(new Error("Network is forbidden in Schemes tests"));
  fixture.writes.mockRejectedValue(new Error("Writes are forbidden in Schemes tests"));
  fixture.speech.mockResolvedValue(undefined);
  vi.stubGlobal("fetch", fixture.fetch);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
  try {
    expect(fixture.screen).not.toHaveBeenCalled();
    expect(fixture.fetch).not.toHaveBeenCalled();
    expect(fixture.writes).not.toHaveBeenCalled();
    expect(fixture.speech).not.toHaveBeenCalled();
  } finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    fixture.session = null;
  }
});

test.each([
  ["en", "No current rules have been checked", "Andhra Pradesh", "what would I pay in total"],
  ["te", "ఇప్పటి ప్రభుత్వ నియమాలు ఇంకా చూడలేదు", "ఆంధ్రప్రదేశ్", "మొత్తంగా ఎంత చెల్లించాలి"],
  ["hi", "मौजूदा सरकारी नियम अभी जाँचे नहीं गए हैं", "आंध्र प्रदेश", "कुल कितना चुकाना होगा"],
] as const)("owner in %s prepares a question without screening or inheriting suggested facts", async (locale, unknown, andhra, finance) => {
  fixture.session = own({ language: locale, effectiveLanguage: locale });
  let finish!: (value: unknown) => void;
  fixture.screen.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  await mount("business");
  await enterMyBusinessSchemes();
  expect(view()).toHaveAttribute("lang", locale);
  expect(node("not-checked")).toHaveTextContent(unknown);
  expect(node("region")).toHaveValue("unknown");
  expect(node("shop")).toHaveValue("unknown");
  expect(node("vendor")).toHaveValue("unknown");
  expect(node("region-entered")).not.toHaveTextContent(andhra);
  expect(node("question")).not.toHaveTextContent(finance);
  const writesBefore = fixture.local.mock.calls.length;
  const initialStorage = [JSON.stringify(window.localStorage), JSON.stringify(window.sessionStorage)];
  change("region", "andhra");
  change("shop", "no");
  expect(node("vendor")).toHaveValue("unknown");
  expect(node("shop")).toHaveValue("no");
  expect(node("region-entered")).toHaveTextContent(andhra);
  expect(node("not-checked")).toHaveTextContent(unknown);
  change("topic", "finance");
  expect(node("question")).toHaveTextContent(finance);
  await act(async () => { finish({ items: [{ evaluation: { scheme_name: "DELAYED_CANARY", outcome: "applicable" } }] }); });
  noPromotion();
  expect(fixture.directory).not.toHaveBeenCalled();
  expect(fixture.referrals).not.toHaveBeenCalled();
  expect(fixture.local).toHaveBeenCalledTimes(writesBefore);
  expect([JSON.stringify(window.localStorage), JSON.stringify(window.sessionStorage)]).toEqual(initialStorage);
});

test("direct guest Schemes ignores rejected or delayed Connect reads; returning to Schemes starts blank", async () => {
  fixture.session = own({ phase: "guest", founderId: null, authToken: null });
  let fail!: (error: Error) => void;
  fixture.directory.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  await mount("f05");
  await screen.findByTestId("f05-scheme-preparation");
  change("region", "andhra");
  change("vendor", "yes");
  expect(fixture.directory).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("f05-tab-connect"));
  expect(await screen.findByTestId("connect-referral-card")).toBeVisible();
  expect(fixture.directory).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByTestId("f05-tab-schemes"));
  await act(async () => { fail(new Error("Synthetic rejected Connect directory")); });
  expect(node("region")).toHaveValue("unknown");
  expect(node("vendor")).toHaveValue("unknown");
  expect(fixture.referrals).not.toHaveBeenCalled();
  noPromotion();
});

test("mask, tab and owner boundary keep founder answers out of the next visit", async () => {
  fixture.session = own();
  const ui = await mount("business");
  await enterMyBusinessSchemes();
  change("region", "andhra");
  await ui.update(own({ hideAmounts: true }));
  expect(screen.queryByTestId("f05-scheme-region")).not.toBeInTheDocument();
  expect(screen.queryByText("Historical applicability canary")).not.toBeInTheDocument();
  await ui.update(own());
  expect(node("region")).toHaveValue("unknown");
  change("region", "andhra");
  fireEvent.click(screen.getByTestId("biz-tab-plan"));
  await enterMyBusinessSchemes();
  expect(node("region")).toHaveValue("unknown");
  change("region", "andhra");
  change("vendor", "no");
  await ui.update(own({ founderId: "other-synthetic-owner-f05", authToken: "other-synthetic-test" }));
  await enterMyBusinessSchemes();
  expect(node("region")).toHaveValue("unknown");
  expect(node("shop")).toHaveValue("unknown");
  expect(node("vendor")).toHaveValue("unknown");
  expect(fixture.directory).not.toHaveBeenCalled();
  expect(fixture.referrals).not.toHaveBeenCalled();
});
