
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionContextValue } from "../app/SessionProvider";
import { App } from "../App";
import { FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";
import { ApiError } from "../api/client";

const fx = vi.hoisted(() => ({
  session: null as SessionContextValue | null, planned: false, check: vi.fn(), preview: vi.fn(), reserve: vi.fn(), profile: vi.fn(), refresh: vi.fn(),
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
  return { ...real, apiClient: { ...deny, getReviewedProfileBasis: fx.check, saveCapitalFirewall: fx.reserve, previewBusinessProfile: fx.preview, saveReviewedBusinessProfile: fx.profile,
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
  return { ...real, loadCoFounderState: () => !fx.planned ? real.EMPTY_COFOUNDER_STATE : ({...real.EMPTY_COFOUNDER_STATE, approvedPlan:{businessCategory:"food",offeringName:"Fictional paper plan",unitLabel:"box",startupCostInr:3000,totalSavingsInr:15000,householdReserveInr:7000,businessLimitInr:8000,expectedDailyProfitMinInr:1,expectedDailyProfitMaxInr:2,firstThreeSteps:[],schemes:[],approvedAt:"2026-01-01T00:00:00Z"}}), saveCoFounderState: fx.writes };
});

const idle = () => {};
function session(patch: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-budget-token", founderId: "synthetic-budget-owner",
    founderName: "Paper fixture", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false,
    bootstrap: null, sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: FALLBACK_DOMAIN_PACKS, consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage: idle, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle, toggleSlowVoice: idle,
    setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle, lockNow: idle, unlockSession: idle,
    setSessionFromAuth: idle, setSessionFromQaReset: idle, refreshAccount: async () => {}, refreshCapitalFirewall: fx.refresh,
    refreshConsents: async () => {}, logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...patch,
  };
}
const basis = {profile_basis:{profile_id:"da5bcef0-b125-4b76-812b-f589b6d47319",version:3},business_category:"food",economic_archetype:"make_to_order",unit_label:"synthetic box"};
const g = (id:string) => screen.getByTestId(id);
const patch = (extra: Partial<SessionContextValue> = {}) => session({capitalFirewall:{hydrated:true,businessLimitInr:15000,householdReserveInr:10000,totalSavingsInr:25000,spentSoFarInr:14999,remainingLimitInr:1,exceedsBusinessLimit:false},...extra});
async function mount(value:SessionContextValue=patch()) {
  fx.session=value; history.replaceState(null,"","/#/business");
  const ui=render(<App initialLanguage={value.effectiveLanguage} />);
  await screen.findByTestId("my-business-view");
  return (next:SessionContextValue)=>{fx.session=next;ui.rerender(<App initialLanguage={next.effectiveLanguage}/>);};
}
const click=async(id:string)=>act(async()=>{fireEvent.click(g(id));});
const missing=(id:string)=>expect(screen.queryByTestId(id)).not.toBeInTheDocument();
function retained(el:HTMLElement) {
  const key=Object.keys(el).find(k=>k.startsWith("__reactProps$"))!;
  return (el as unknown as Record<string,{onClick:()=>void}>)[key].onClick;
}
beforeEach(()=>{vi.clearAllMocks();fx.planned=false;fx.check.mockReset().mockResolvedValue(basis);fx.fetch.mockRejectedValue(Error("No network"));vi.stubGlobal("fetch",fx.fetch);});
afterEach(()=>{try {expect(fx.unexpected).not.toHaveBeenCalled();expect(fx.fetch).not.toHaveBeenCalled();expect(fx.refresh).not.toHaveBeenCalled();expect(fx.writes).not.toHaveBeenCalled();}
  finally {cleanup();history.replaceState(null,"","/");vi.unstubAllGlobals();fx.session=null;}});
test.each(["en","te","hi"] as const)("current %s owner ceiling is not remaining balance and readiness does not forecast",async(locale)=>{
  await mount(patch({language:locale,effectiveLanguage:locale}));
  expect(g("home-business-budget").textContent).toContain("15,000");
  expect(g("readiness-check").textContent).toMatch(locale==="te"?/మొదటి/:locale==="hi"?/पहली/:/first lot/);
  expect(fx.check).not.toHaveBeenCalled();
  const submit=retained(g("readiness-check"));await act(async()=>{submit();submit();});
  expect(fx.check).toHaveBeenCalledTimes(1);expect(fx.check).toHaveBeenCalledWith("synthetic-budget-token");
  expect(g("readiness-next")).toBeVisible();expect(g("biz-tab-plan")).toHaveAttribute("aria-selected","true");
  await click("readiness-open");expect(g("biz-tab-profit")).toHaveFocus();
  expect(g("biz-tab-plan")).toHaveAttribute("aria-selected","true");expect(fx.check).toHaveBeenCalledTimes(1);
});
test.each([0,NaN,Infinity,-1])("zero valid, but unusable cap %s never marks a budget ready", async (n)=>{
  const s=patch();s.capitalFirewall={...s.capitalFirewall!,businessLimitInr:n};await mount(s);await click("readiness-check");
  if(n===0){expect(g("readiness-next")).toBeVisible();expect(g("home-business-budget").textContent).toMatch(/0/);}
  else {expect(g("readiness-budget")).toBeVisible();expect(g("home-business-budget")).toHaveTextContent("Not set yet");}
});
test.each([[404,"BUSINESS_PROFILE_NOT_SET",true,"profile"],[409,"BUSINESS_PROFILE_REVIEW_REQUIRED",false,"both"],
  [404,"OTHER",true,"retry"],[503,"BUSINESS_PROFILE_REVIEW_REQUIRED",false,"retry"]] as const)(
  "distinguishes typed %s %s from unavailable transport",async(status,code,hasCap,result)=>{
    fx.check.mockRejectedValueOnce(new ApiError("Synthetic",status,code));await mount(hasCap?patch():patch({capitalFirewall:null}));
    await click("readiness-check");expect(g("readiness-"+result)).toBeVisible();
    if(result==="retry"){expect(screen.queryByTestId("readiness-open")).toBeNull();await click("readiness-check");}
    else {await click("readiness-open");expect(await screen.findByTestId("f01-flow")).toBeVisible();missing("decision-readiness");}
  });
test.each(["owner","mask","tab","edit","cap","locale"] as const)("pending check and retained control retire on %s",async why=>{
  let resolve!:(r:typeof basis)=>void;fx.check.mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
  const original=patch(),update=await mount(original);const check=retained(g("readiness-check"));
  await act(async()=>{check();});expect(g("readiness-loading")).toBeVisible();
  if(why==="edit")await click("biz-manual-edit-plan");
  else if(why==="tab"){await act(async()=>{fireEvent.click(g("biz-tab-ledger"));fireEvent.click(g("biz-tab-plan"));});}
  else {const delta=why==="owner"?{founderId:"synthetic-other",authToken:"other",generation:2}:why==="mask"?{hideAmounts:true}:why==="locale"?{language:"hi" as const,effectiveLanguage:"hi" as const}:{capitalFirewall:null};
    await act(async()=>{update({...original,...delta});});}
  await act(async()=>{check();resolve(basis);});
  expect(fx.check).toHaveBeenCalledTimes(1);missing("readiness-next");if(why==="mask")expect(g("home-business-budget")).not.toHaveTextContent(/\d/);
});
test.each([{practiceMode:true},{hydrating:true},{phase:"guest" as const,founderId:null,authToken:null}])("noncurrent or practice has no review or owner amount",async extra=>{
  await mount(patch(extra));missing("decision-readiness");expect(g("home-business-budget")).not.toHaveTextContent("15,000");
});
test("malformed receipt doesn't fabricate unknown profile; a fresh retry can proceed",async()=>{
  fx.check.mockResolvedValueOnce({...basis,profile_basis:{...basis.profile_basis,version:0}});await mount();
  await click("readiness-check");expect(g("readiness-retry")).toBeVisible();await click("readiness-check");expect(g("readiness-next")).toBeVisible();
});

test("a saved plan stays a planned allocation, never a substitute for a current ceiling",async()=>{
  fx.planned=true;await mount(patch({capitalFirewall:null}));expect(g("home-money-summary")).toHaveTextContent("Planned allocation");
  expect(g("home-business-budget")).toHaveTextContent("8,000");await click("readiness-check");expect(g("readiness-budget")).toBeVisible();
  expect(screen.queryByTestId("readiness-next")).toBeNull();
});
test.each(["mask","owner","manual"] as const)("retired success cannot focus Profit or open any screen after %s",async why=>{
  const original=patch(),update=await mount(original);await click("readiness-check");const go=retained(g("readiness-open"));
  if(why==="manual"){await click("biz-manual-edit-plan");await click("biz-manual-edit-plan");}
  else {await act(async()=>update({...original,...(why==="mask"?{hideAmounts:true}:{founderId:"another-fictional-owner",generation:3})}));}
  await act(async()=>{go();});expect(g("biz-tab-profit")).not.toHaveFocus();expect(g("biz-tab-plan")).toHaveAttribute("aria-selected","true");
  expect(fx.check).toHaveBeenCalledTimes(1);
});
