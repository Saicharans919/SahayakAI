
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";

const fixture = vi.hoisted(() => ({
  session: null as SessionContextValue | null,
  compliance: vi.fn(), pilotCreate: vi.fn(), evidence: vi.fn(), pilots: vi.fn(), score: vi.fn(), competitorWrites: vi.fn(), local: vi.fn(), fetch: vi.fn(),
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
    ...real.apiClient, runComplianceCheck: fixture.compliance, createPilotExperiment: fixture.pilotCreate,
    recordPilotEvidence: fixture.evidence, listPilotExperiments: fixture.pilots, getPilotScore: fixture.score,
    listConsents: async () => ({ consents: [] }),
    listCompetitors: async () => [], getDemandRange: async () => ({ observation_count: 0 }),
    getOpportunityOptions: async () => ({ options: [] }), createCompetitor: fixture.competitorWrites,
  } };
});
vi.mock("../offline/syncWorker", async load => ({
  ...await load<typeof import("../offline/syncWorker")>(),
  getPendingOperationCount: async () => 0, setOfflineSyncOwner: () => {},
}));
vi.mock("../app/coFounderStore", async load => {
  const real = await load<typeof import("../app/coFounderStore")>();
  return { ...real,
    loadCoFounderState: () => ({ ...real.EMPTY_COFOUNDER_STATE, state: "OLD_WORK_AREA_CANARY" }),
    saveCoFounderState: fixture.local,
  };
});

const idle = () => {};
const own = (patch: Partial<SessionContextValue> = {}): SessionContextValue => ({
  phase: "authenticated", generation: 1, authToken: "synthetic-owner-test", founderId: "synthetic-owner-f02",
  founderName: "Synthetic owner", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
  theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false,
  bootstrap: null, sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: [], consents: [], capitalFirewall: null, hydrating: false,
  selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle, toggleSlowVoice: idle,
  setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle, lockNow: idle, unlockSession: idle,
  setSessionFromAuth: idle, setSessionFromQaReset: idle, refreshAccount: async () => {}, refreshCapitalFirewall: async () => null,
  refreshConsents: async () => {}, logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...patch,
});

const get = (part: string) => screen.getByTestId("f02-paper-" + part);
const change = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const click = (part: string) => fireEvent.click(get(part));
const absent = (part: string) => expect(screen.queryByTestId("f02-paper-" + part)).not.toBeInTheDocument();
const scope = () => within(screen.getByTestId("f02-compliance-card"));
const choicesAbsent = () => {
  for (const id of ["acknowledge-compliance-btn", "launch-pilot-btn", "add-paid-neighbour-order", "evidence-tier-badge", "gst-outcome"]) {
    expect(screen.queryByTestId(id)).not.toBeInTheDocument();
  }
};
async function app(route: "business" | "f02") {
  vi.resetModules();
  history.replaceState(null, "", "/#/" + route);
  const { App } = await import("../App");
  let ui!: ReturnType<typeof render>;
  await act(async () => { ui = render(<App />); });
  if (route === "business") fireEvent.click(await screen.findByTestId("biz-manual-edit-plan"));
  await screen.findByTestId("f02-compliance-card");
  return { update: async (session: SessionContextValue) => act(async () => { fixture.session = session; ui.rerender(<App />); }) };
}
beforeEach(() => {
  vi.clearAllMocks();
  fixture.pilots.mockResolvedValue([]);
  fixture.fetch.mockRejectedValue(new Error("No real network in paper trial tests"));
  fixture.compliance.mockResolvedValue({ acknowledged: true, can_proceed_to_paid_sales: true, supplier: "PERMISSIVE_CANARY" });
  fixture.pilotCreate.mockRejectedValue(new Error("Never create a pilot"));
  fixture.evidence.mockRejectedValue(new Error("Never submit evidence"));
  vi.stubGlobal("fetch", fixture.fetch);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(window, "open").mockImplementation(() => null);
  vi.spyOn(window, "print").mockImplementation(() => {});
});
afterEach(() => {
  try {
    for (const fn of [fixture.compliance, fixture.pilotCreate, fixture.evidence, fixture.score, fixture.competitorWrites, fixture.fetch, window.open, window.print]) {
      expect(fn).not.toHaveBeenCalled();
    }
  } finally {
    cleanup();
    history.replaceState(null, "", "/");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    fixture.session = null;
  }
});
const blank = () => {
  for (const field of ["offer", "area", "buyer", "channel"]) expect(get(field)).toHaveValue("");
  absent("result");
};

test.each([
  ["en", "haven’t been checked", "what would matter most", "Jute bag"],
  ["te", "ఇక్కడ పరిశీలించలేదు", "మీకు ఏది ముఖ్యం", "చేతి సంచి"],
  ["hi", "जाँच नहीं हुई", "सबसे ज़रूरी बात", "कपड़े का बैग"],
] as const)("guest %s gets an explicitly authored local paper check with no inherited cap or sale capability", async (locale, noCheck, delivery, offer) => {
  fixture.session = own({ phase: "guest", authToken: null, founderId: null, language: locale, effectiveLanguage: locale });
  await app("f02");
  blank();
  choicesAbsent();
  expect(get("not-checked")).toHaveTextContent(noCheck);
  expect(scope().queryByText(/OLD_WORK_AREA_CANARY|PERMISSIVE_CANARY|₹/u)).not.toBeInTheDocument();
  const localWrites = fixture.local.mock.calls.length;
  const stores = [JSON.stringify(window.localStorage), JSON.stringify(window.sessionStorage)];
  click("choose");
  expect(get("question")).toBeVisible();
  change("offer", offer);
  absent("result");
  change("buyer", "shop");
  change("channel", "delivery");
  change("area", "Warangal");
  click("choose");
  expect(get("question")).toHaveTextContent(delivery);
  expect(get("offer-readback")).toHaveTextContent(offer);
  expect(get("area-readback")).toHaveTextContent("Warangal");
  click("pause");
  blank();
  expect(get("paused")).toBeVisible();
  expect(fixture.pilots).not.toHaveBeenCalled();
  expect(fixture.local).toHaveBeenCalledTimes(localWrites);
  expect([JSON.stringify(window.localStorage), JSON.stringify(window.sessionStorage)]).toEqual(stores);
});

test.each(["en", "te", "hi"] as const)("owner %s sees a saved pilot as recorded, not control authority", async locale => {
  fixture.session = own({ language: locale, effectiveLanguage: locale, capitalFirewall: {
    totalSavingsInr: 0, householdReserveInr: 0, businessLimitInr: 0, spentSoFarInr: 0,
    remainingLimitInr: 0, exceedsBusinessLimit: false, hydrated: true,
  } });
  fixture.pilots.mockResolvedValueOnce([{ status: "active", menu_card_payload: { price: "999.01", title: "DORMANT_MENU_CANARY" } }]);
  await app("business");
  const record = await screen.findByTestId("f02-recorded-pilot");
  expect(record).toHaveAttribute("lang", locale);
  expect(record.textContent).not.toMatch(/999\.01|DORMANT_MENU_CANARY/u);
  expect(within(record).queryByRole("button")).not.toBeInTheDocument();
  expect(within(record).queryByRole("link")).not.toBeInTheDocument();
  choicesAbsent();
  blank();
  click("choose");
  expect(get("result")).toBeVisible();
  expect(record).toBeVisible();
});

type RetiredClick = () => void;
function retain(button: HTMLElement): RetiredClick {
  const props = Object.keys(button).find(key => key.startsWith("__reactProps$"))!;
  return (button as unknown as Record<string, { onClick: RetiredClick }>)[props].onClick;
}

test("same-turn edited scope, Hide and owner swap retire the outstanding choice and old pilot read", async () => {
  fixture.session = own();
  let settle!: (value: unknown) => void;
  fixture.pilots.mockReturnValueOnce(new Promise(resolve => { settle = resolve; }));
  const screenUi = await app("f02");
  change("offer", "Clay pots");
  change("buyer", "shop");
  change("channel", "direct");
  change("area", "Vijayawada");
  const oldClick = retain(get("choose"));
  act(() => { change("channel", "delivery"); oldClick(); });
  absent("result");
  click("choose");
  expect(get("question")).toHaveTextContent("delivery");
  const beforeHide = retain(get("choose"));
  await screenUi.update(own({ hideAmounts: true }));
  expect(screen.queryByTestId("f02-flow")).not.toBeInTheDocument();
  await screenUi.update(own());
  blank();
  act(() => beforeHide());
  absent("result");
  await screenUi.update(own({ founderId: "synthetic-other-owner-f02", authToken: "synthetic-other-f02" }));
  await act(async () => { settle([{ status: "active" }]); });
  blank();
  expect(screen.queryByTestId("f02-recorded-pilot")).not.toBeInTheDocument();
  click("choose");
  expect(get("result")).toBeVisible();
});

test("invalid contact-like text is not retained in a paper question", async () => {
  fixture.session = own({ phase: "guest", authToken: null, founderId: null });
  await app("f02");
  change("offer", "private@example.invalid");
  expect(get("offer")).toHaveValue("");
  expect(get("choose")).toBeDisabled();
  expect(get("invalid")).toBeVisible();
  click("pause");
  expect(get("paused")).toBeVisible();
  expect(get("choose")).toBeEnabled();
  absent("invalid");
});
