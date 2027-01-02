
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";

// Mounted App/F05 modules are lazy and reset between cases. Keep a bounded
// realistic wait for this suite's route mounts; the full test's deadline
// must exceed the per-mount timeout. All assertions remain unchanged.
vi.setConfig({testTimeout:30000});
afterAll(()=>vi.resetConfig());
const findMounted=(id:string)=>screen.findByTestId(id,undefined,{timeout:10000});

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
  // The real App and F05 are both lazy-loaded. Wait for the actual mount
  // instead of treating the CI/cloud process's cold transform as a missing tab.
  fireEvent.click(await findMounted("biz-tab-schemes"));
  await findMounted("f05-scheme-preparation");
}
async function mount(route: "business" | "f05" | "connect" | "home", incomingTask?: "schemes") {
  vi.resetModules();
  history.replaceState(null, "", "/#/" + route);
  const { audioController } = await import("../voice/audioController");
  vi.spyOn(audioController, "playServerTts").mockImplementation(fixture.speech);
  const { App } = await import("../App");
  const { AuthTestTaskContext } = await import("../app/authTestTasks");
  const screenForVisit=()=>incomingTask?<AuthTestTaskContext.Provider value={incomingTask}><App /></AuthTestTaskContext.Provider>:<App />;
  let ui!: ReturnType<typeof render>;
  await act(async () => { ui = render(screenForVisit()); });
  return { update: async (session: SessionContextValue) => act(async () => { fixture.session = session; ui.rerender(screenForVisit()); }) };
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
    vi.unstubAllEnvs();
    fixture.session = null;
  }
});

test.each([
  ["en", "No current rules have been checked", "Andhra Pradesh", "what would I pay in total"],
  ["te", "ఇప్పటి ప్రభుత్వ నియమాలు ఇంకా చూడలేదు", "ఆంధ్రప్రదేశ్", "మొత్తం ఎంత చెల్లించాలి"],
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
  await findMounted("f05-scheme-preparation");
  change("region", "andhra");
  change("vendor", "yes");
  expect(fixture.directory).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("f05-tab-connect"));
  expect(await findMounted("connect-referral-card")).toBeVisible();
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

const official = (key: string)=>screen.getByTestId("f05-official-"+key);
const regional = (key: string)=>screen.getByTestId("regional-"+key);
function assertLink(node: HTMLElement, href: string) {
  expect(node).toBeVisible();
  expect(node).toHaveAttribute("href", href);
  expect(node).toHaveAttribute("target", "_blank");
  expect(node).toHaveAttribute("rel", "noopener noreferrer");
  expect(node).toHaveAttribute("referrerpolicy", "no-referrer");
}
function retainedLink(node: HTMLElement) {
  const key=Object.keys(node).find(k=>k.startsWith("__reactProps$"))!;
  return (node as unknown as Record<string,{onClick:(e:{preventDefault:()=>void})=>void}>)[key].onClick;
}

test.each(["en","te","hi"] as const)("owner in %s sees official navigation before any desk or scheme request", async language=>{
  fixture.session=own({language,effectiveLanguage:language});
  await mount("business");await enterMyBusinessSchemes();
  expect(official("navigation")).toBeVisible();
  expect(official("navigation")).toHaveAttribute("lang",language);
  assertLink(official("schemes"),"https://www.myscheme.gov.in/search");
  assertLink(official("registration"),"https://udyamregistration.gov.in/Important.aspx");
  assertLink(official("finance"),"https://www.financialservices.gov.in/jansamarth");
  expect(node("not-checked")).toBeVisible();
  expect(regional("public-area")).toHaveValue("");
  expect(screen.queryByTestId("regional-public-link")).toBeNull();
  expect(screen.queryByTestId("regional-food-link")).toBeNull();
  expect(fixture.directory).not.toHaveBeenCalled();
  expect(fixture.referrals).not.toHaveBeenCalled();
});

test("g2 signed-in task opens useful official links; regional and activity choices remain independent and no writes/read requests occur",async()=>{
  vi.stubEnv("VITE_RENDER_AUTH_TEST","true");
  vi.stubEnv("VITE_RENDER_READ_ONLY_STAGING","false");
  fixture.session=own();
  // An explicit Schemes task selected before sign-in takes precedence over
  // the now-default saved plan. Keep this visit's zero unrelated-read contract.
  await mount("home","schemes");
  expect(await findMounted("f05-official-navigation")).toBeVisible();
  const topicDirectory=screen.getByTestId("official-source-topic-directory");
  expect(topicDirectory).toBeVisible();
  expect(within(topicDirectory).queryAllByRole("link")).toHaveLength(0);
  // The source topic is chosen independently, not inferred from region/shop/vendor.
  change("region","andhra");change("vendor","yes");
  expect(within(topicDirectory).queryAllByRole("link")).toHaveLength(0);
  fireEvent.click(screen.getByTestId("official-source-topic-micro"));
  assertLink(screen.getByTestId("official-source-link-esdp"),"https://www.msme.gov.in/offerings/schemes-and-services/details/entrepreneurship-and-skill-development-programs-gzMxMTMtQWa");
  fireEvent.click(screen.getByTestId("official-source-topic-street"));
  expect(screen.queryByTestId("official-source-link-esdp")).toBeNull();
  expect(screen.queryByTestId("official-source-link-svanidhi")).toBeNull();
  fireEvent.click(screen.getByTestId("official-source-street-borrowing"));
  assertLink(screen.getByTestId("official-source-link-svanidhi"),"https://www.pib.gov.in/PressReleasePage.aspx?PRID=2303797&lang=2&reg=48");
  fireEvent.click(screen.getByTestId("official-source-street-borrowing"));
  expect(screen.queryByTestId("official-source-link-svanidhi")).toBeNull();
  assertLink(official("schemes"),"https://www.myscheme.gov.in/search");
  expect(official("navigation")).toHaveTextContent("In this test");
  expect(regional("public-area")).toHaveValue("");
  expect(screen.queryByTestId("regional-public-link")).toBeNull();
  fireEvent.change(regional("public-area"),{target:{value:"mkp"}});
  expect(screen.queryByTestId("regional-public-link")).toBeNull();
  fireEvent.click(regional("public-confirm"));
  assertLink(regional("public-link"),"https://markapur.cdma.ap.gov.in/services");
  expect(screen.queryByTestId("regional-mepma-link")).toBeNull();
  fireEvent.click(regional("mepma-choice"));
  assertLink(regional("mepma-link"),"https://www.apmepma.gov.in/");
  expect(screen.queryByTestId("regional-food-link")).toBeNull();
  fireEvent.click(regional("food-choice"));
  assertLink(regional("food-link"),"https://foscos.fssai.gov.in/");
  fireEvent.change(regional("public-area"),{target:{value:"knl-city"}});
  expect(screen.queryByTestId("regional-mepma-link")).toBeNull();
  expect(screen.queryByTestId("regional-food-link")).toBeNull();
  fireEvent.click(regional("public-confirm"));
  expect(screen.queryByTestId("regional-kurnool-link")).toBeNull();
  fireEvent.click(regional("kurnool-choice"));
  assertLink(regional("kurnool-link"),"https://kurnool.cdma.ap.gov.in/ulbprofile/kurnool/services/");
  fireEvent.change(regional("public-area"),{target:{value:"knl"}});
  expect(screen.queryByTestId("regional-kurnool-link")).toBeNull();
  fireEvent.click(regional("public-confirm"));
  assertLink(regional("public-link"),"https://kurnool.ap.gov.in/industries/");
  expect(screen.queryByTestId("regional-kurnool-choice")).toBeNull();
  expect(screen.queryByTestId("regional-mepma-choice")).toBeNull();
  const retained=retainedLink(official("schemes"));
  fireEvent.click(screen.getByTestId("auth-task-back"));
  expect(screen.queryByTestId("f05-official-navigation")).toBeNull();
  const denied=vi.fn();retained({preventDefault:denied});expect(denied).toHaveBeenCalledOnce();
  fireEvent.click(await findMounted("auth-task-schemes"));
  expect(await findMounted("regional-public-area")).toHaveValue("");
  expect(screen.queryByTestId("official-source-card-vending")).toBeNull();
  expect(screen.queryByTestId("official-source-card-svanidhi")).toBeNull();
  expect(fixture.directory).not.toHaveBeenCalled();
  expect(fixture.referrals).not.toHaveBeenCalled();
});

test("ordinary guest can browse, but fictional preview keeps all national and regional links out",async()=>{
  fixture.session=own({phase:"guest",founderId:null,authToken:null});
  await mount("f05");expect(await findMounted("f05-official-navigation")).toBeVisible();
  cleanup();
  vi.stubEnv("VITE_RENDER_READ_ONLY_STAGING","true");
  await mount("f05");await findMounted("f05-scheme-preparation");
  expect(screen.queryByTestId("f05-official-navigation")).toBeNull();
  expect(screen.queryByTestId("regional-public-links")).toBeNull();
  expect(screen.queryByTestId("official-source-topic-directory")).toBeNull();
});

test.each([{practiceMode:true},{hydrating:true},{hideAmounts:true}])("privacy/practice/loading boundary does not expose official navigation: %o",async condition=>{
  fixture.session=own(condition);
  await mount("f05");await findMounted("f05-flow");
  expect(screen.queryByTestId("f05-official-navigation")).toBeNull();
  expect(screen.queryByTestId("regional-public-links")).toBeNull();
  expect(screen.queryByTestId("official-source-topic-directory")).toBeNull();
});

test("a changed owner retires previously captured public-link handlers and regional choice",async()=>{
  fixture.session=own();
  const ui=await mount("f05");await findMounted("f05-official-navigation");
  const retained=retainedLink(official("schemes"));
  fireEvent.change(regional("public-area"),{target:{value:"mkp"}});
  fireEvent.click(regional("public-confirm"));
  expect(regional("public-link")).toBeVisible();
  await ui.update(own({generation:2,founderId:"second-synthetic-owner",authToken:"other-token"}));
  expect(await findMounted("regional-public-area")).toHaveValue("");
  expect(screen.queryByTestId("regional-public-link")).toBeNull();
  const denied=vi.fn();retained({preventDefault:denied});expect(denied).toHaveBeenCalledOnce();
});


test("authentication-test default plan does not override an explicitly opened Schemes route",async()=>{
 vi.stubEnv("VITE_RENDER_AUTH_TEST","true");vi.stubEnv("VITE_RENDER_READ_ONLY_STAGING","false");
 fixture.session=own();
 await mount("f05");
 expect(await findMounted("f05-scheme-preparation")).toBeVisible();
 expect(await findMounted("f05-official-navigation")).toBeVisible();
 expect(screen.queryByTestId("venture-cases-panel")).toBeNull();
 expect(fixture.directory).not.toHaveBeenCalled();expect(fixture.referrals).not.toHaveBeenCalled();
});
