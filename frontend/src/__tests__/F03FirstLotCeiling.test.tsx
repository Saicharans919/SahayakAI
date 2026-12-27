/** First-lot cost, through the signed-in App and real typed client; all transport is synthetic. */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "../App";
import type { SessionContextValue } from "../app/SessionProvider";
import { FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";
import { formatPaise } from "../i18n/localNumbers";

const fx=vi.hoisted(()=>({session:null as SessionContextValue|null, profile:vi.fn(), preview:vi.fn(),
  pair:vi.fn(), save:vi.fn(), calls:vi.fn(), other:vi.fn(), mutation:vi.fn()}));
vi.mock("../app/SessionProvider",async()=>{
  const {createSyntheticF03ProfileProvider}=await import("./fixtures/syntheticF03Profile");
  return {SessionProvider:createSyntheticF03ProfileProvider(()=>fx.session!),useSession:()=>fx.session!};
});
vi.mock("../api/client",async load=>{
  const original=await load<typeof import("../api/client")>();
  const blocked=Object.fromEntries(Object.keys(original.apiClient).map(k=>[k,()=>{fx.other(k);throw Error("Not a fixture read");}]));
  return {...original,apiClient:{...blocked,previewDecisionContext:original.apiClient.previewDecisionContext,
    getReviewedProfileBasis:fx.profile, previewWhatIf:fx.preview, runWhatIf:fx.save, compareWhatIfQuantities:fx.pair,
    listFinancialScenarios:async()=>[],listPilotExperiments:async()=>[],listConsents:async()=>({consents:[]})}};
});
vi.mock("../offline/syncWorker",async load=>({...await load<typeof import("../offline/syncWorker")>(),
  getPendingOperationCount:async()=>0,setOfflineSyncOwner:()=>{},enqueueOfflineOperation:fx.mutation}));
vi.mock("../app/coFounderStore",async load=>{
  const real=await load<typeof import("../app/coFounderStore")>();
  return {...real,loadCoFounderState:()=>real.EMPTY_COFOUNDER_STATE,saveCoFounderState:fx.mutation};
});

const key="a".repeat(64),unitFixture="basket";
const idle=()=>{};
const selectLanguage:SessionContextValue["selectLanguage"]=idle;
function session(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    phase: "authenticated", generation: 1, authToken: "synthetic-review-token", founderId: "synthetic-review-owner",
    founderName: "Synthetic founder", hasPin: true, inactivityTimeoutSec: 300, language: "en", effectiveLanguage: "en",
    theme: "light", silentMode: true, slowVoice: false, practiceMode: false, hideAmounts: false, bootstrap: null,
    sliceFlags: { ENABLE_OFFLINE_SYNC: false }, domainPacks: FALLBACK_DOMAIN_PACKS, consents: [], capitalFirewall: null, hydrating: false,
    selectLanguage, setTheme: idle, setSilentMode: idle, toggleSilentMode: idle, setSlowVoice: idle,
    toggleSlowVoice: idle, setPracticeMode: idle, togglePracticeMode: idle, setHideAmounts: idle, toggleHideAmounts: idle,
    lockNow: idle, unlockSession: idle, setSessionFromAuth: idle, setSessionFromQaReset: idle,
    refreshAccount: async () => {}, refreshCapitalFirewall: async () => null, refreshConsents: async () => {},
    logoutAndPurge: async () => {}, setHasPin: idle, setInactivityTimeoutSec: idle, setSliceFlags: idle, ...overrides,
  };
}

function projection(review_key = key, actual_profit_inr = "148.50") {
  return {
    saved: false, review_key, business_category: "food", economic_archetype: "make_to_order", unit_label: unitFixture,
    fulfilled_meals: 3, fulfilled_units: 3, effective_unit_ingredient_cost_inr: "30.50",
    unit_contribution_margin_inr: "49.50", revenue_inr: "240.00", ingredient_cost_inr: "91.50",
    wastage_cost_inr: "0.00", committed_cancellation_loss_inr: "0.00", total_operating_cost_inr: "91.50",
    actual_profit_inr, cash_on_hand_inr: "148.50", customer_advances_liability_inr: "0.00",
    credit_receivables_inr: "0.00", supplier_credit_payable_inr: "0.00", owner_draw_inr: "0.00",
    working_capital_needed_inr: "91.50", exceeds_business_limit: false, zero_hour_guard_triggered: false,
    hourly_earnings_inr: "78.01", capacity_cap_exceeded: false, shocked_plus_20_profit_inr: "218.45",
    estimated_monthly_profit_inr: "12345.00", explanation_en: "Synthetic prior reviewed projection",
    explanation_hi: "Synthetic prior Hindi projection", explanation_te: "Synthetic prior Telugu projection",
  };
}

// Exact example output from the registered in-process finance route with a fictional owner and ₹15,000 cap.
const wire = {"0":{"action_authorized":false,"available_cash":"unknown","ceiling_relation":"not_above_owner_ceiling_only","comparison_basis":"owner_business_spending_ceiling_before_expenses_or_allocation","excess_above_ceiling_paise":null,"next_check":"check_funds_set_aside_for_this_venture","profile_basis":{"profile_id":"00000000-0000-0000-0000-0000000002bf","version":8},"proposed_first_lot_upfront_paise":0,"venture_headroom":"unknown_no_venture_attribution","verified_market_evidence":"none_admitted"},"1500000":{"action_authorized":false,"available_cash":"unknown","ceiling_relation":"not_above_owner_ceiling_only","comparison_basis":"owner_business_spending_ceiling_before_expenses_or_allocation","excess_above_ceiling_paise":null,"next_check":"check_funds_set_aside_for_this_venture","profile_basis":{"profile_id":"00000000-0000-0000-0000-0000000002bf","version":8},"proposed_first_lot_upfront_paise":1500000,"venture_headroom":"unknown_no_venture_attribution","verified_market_evidence":"none_admitted"},"1500001":{"action_authorized":false,"available_cash":"unknown","ceiling_relation":"above_owner_ceiling","comparison_basis":"owner_business_spending_ceiling_before_expenses_or_allocation","excess_above_ceiling_paise":1,"next_check":"check_a_smaller_or_no_spend_first_lot","profile_basis":{"profile_id":"00000000-0000-0000-0000-0000000002bf","version":8},"proposed_first_lot_upfront_paise":1500001,"venture_headroom":"unknown_no_venture_attribution","verified_market_evidence":"none_admitted"}};
const ref=wire["0"].profile_basis;
const g=(id:string)=>screen.getByTestId("f03-"+id);
const click=(id:string)=>fireEvent.click(g(id));
const edit=(id:string,value:string)=>fireEvent.change(g(id),{target:{value}});
const absent=(id:string)=>expect(screen.queryByTestId("f03-"+id)).toBeNull();
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{"Content-Type":"application/json"}});
function oldClick(el:HTMLElement):()=>void {
  const prop=Object.keys(el).find(k=>k.startsWith("__reactProps$"))!;
  return (el as unknown as Record<string,{onClick:()=>void}>)[prop].onClick;
}
let language:"en"|"te"|"hi"="en";
async function mount(s=session({language,effectiveLanguage:language})) {
  fx.session=s;history.replaceState(null,"","/#/business");
  const ui=render(<App initialLanguage={language}/>);
  const profit=await screen.findByTestId("biz-tab-profit");
  await act(async()=>{fireEvent.click(profit);});
  return (next: SessionContextValue)=>act(async()=>{fx.session=next;ui.rerender(<App initialLanguage={next.effectiveLanguage}/>);});
}
async function recorded(){
  const recordedChoice=await screen.findByTestId("f03-use-recorded-unit");
  await act(async()=>{fireEvent.click(recordedChoice);});
  await screen.findByTestId("f03-recorded-unit-entry");absent("lot-open");
  ["price","cost","units","hours","time","waste","overhead"].forEach((f,i)=>edit("unit-"+f,["80","30.50","3","2","0.50","0","0"][i]));
  click("unit-assumptions");click("preview-current");await screen.findByTestId("f03-lot-open");
}
function openAmount(v:string) { click("lot-open");expect(g("lot-input")).toHaveValue("");expect(g("lot-review")).toBeDisabled();edit("lot-input",v); click("lot-review"); }
beforeEach(()=>{
  vi.clearAllMocks();language="en";
  fx.profile.mockResolvedValue({profile_basis:ref,business_category:"food",economic_archetype:"make_to_order",unit_label:unitFixture});
  fx.preview.mockResolvedValue(projection());
  fx.calls.mockReset().mockImplementation(async(url:string,init:RequestInit)=>{
    expect(url).toMatch(/\/v1\/finance\/decision-context\/preview$/);expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer synthetic-review-token");
    const body=JSON.parse(String(init.body));expect(body).toEqual({expected_profile_basis:ref,
      proposed_first_lot_upfront_paise:expect.any(Number)});
    return json(wire[String(body.proposed_first_lot_upfront_paise) as keyof typeof wire]);
  });
  vi.stubGlobal("fetch",fx.calls);
});
afterEach(()=>{
  try {expect(fx.other).not.toHaveBeenCalled();expect(fx.mutation).not.toHaveBeenCalled();}
  finally {cleanup();history.replaceState(null,"","/");vi.unstubAllGlobals();fx.session=null;}
});

test.each([["en",1500001],["te",1500000],["hi",0]] as const)("current %s lot amount through actual typed client",async(lang,paise)=>{
  language=lang;await mount();absent("lot-open");expect(fx.calls).not.toHaveBeenCalled();
  await recorded();
  openAmount(formatPaise(paise,lang).slice(1));expect(fx.calls).not.toHaveBeenCalled();
  const go=oldClick(g("lot-run"));await act(async()=>{go();go();});
  const txt=await screen.findByTestId("f03-lot-result");
  if(paise===1500001)expect(txt).toHaveTextContent("₹0.01");else expect(txt.textContent).toMatch(lang==="te"?/దాటలేదు/:/ऊपर नहीं/);
  expect(fx.calls).toHaveBeenCalledTimes(1);expect(JSON.parse(String(fx.calls.mock.calls[0][1].body)).proposed_first_lot_upfront_paise).toBe(paise);
  expect(fx.profile).toHaveBeenCalledTimes(1);expect(fx.save).not.toHaveBeenCalled();expect(fx.pair).not.toHaveBeenCalled();
});
test.each(["wrong amount","wrong revision","bad excess","unknown safety","extra private value","false next step"])
("inconsistent %s cannot authorize the displayed comparison",async variant=>{
  await mount();await recorded();openAmount("15000.01");
  const changes:Record<string,unknown>={
    "wrong amount":{proposed_first_lot_upfront_paise:1},"wrong revision":{profile_basis:{...ref,version:ref.version+1}},
    "bad excess":{excess_above_ceiling_paise:0},"unknown safety":{action_authorized:true},
    "extra private value":{private_hint:"DO_NOT_ECHO"},"false next step":{next_check:"check_funds_set_aside_for_this_venture"}};
  fx.calls.mockResolvedValueOnce(json({...wire["1500001"],...changes[variant] as object}));
  click("lot-run");await screen.findByTestId("f03-lot-error");absent("lot-result");expect(document.body).not.toHaveTextContent("DO_NOT_ECHO");
});
test.each(["edit","pair","mask","owner","locale","new scenario"])("late optional reply after %s stays retired",async changed=>{
  const s=session(), refresh=await mount(s);await recorded();openAmount("15000.01");const obsolete=oldClick(g("lot-run"));
  let resolve!:(r:Response)=>void;fx.calls.mockReturnValueOnce(new Promise<Response>(res=>{resolve=res;}));click("lot-run");
  if(changed==="edit")edit("lot-input","15000.00");
  if(changed==="pair")click("open-pair");
  if(changed==="new scenario")edit("unit-cost","31");
  if(changed==="mask")await refresh({...s,hideAmounts:true});
  if(changed==="owner")await refresh({...s,founderId:"other",generation:2,authToken:"other-token"});
  if(changed==="locale")await refresh({...s,effectiveLanguage:"hi",language:"hi"});
  await act(async()=>{resolve(json(wire["1500001"])); obsolete();});absent("lot-result");expect(fx.calls).toHaveBeenCalledTimes(1);
});
test("optional conflict leaves existing scenario controls alone",async()=>{
  await mount();await recorded();openAmount("15000.01");
  fx.calls.mockResolvedValueOnce(json({error:{code:"DECISION_CONTEXT_REVIEW_REQUIRED",message_en:"DO_NOT_ECHO"}},409));
  click("lot-run");await screen.findByTestId("f03-lot-held");absent("lot-result");expect(g("lot-plan")).toBeVisible();
  click("lot-close");click("lot-open");absent("lot-input");absent("lot-run");
  expect(g("lot-held")).toBeVisible();expect(fx.calls).toHaveBeenCalledTimes(1);
  expect(g("open-pair")).toBeEnabled();expect(g("save-scenario-btn")).toBeEnabled();
  expect(fx.profile).toHaveBeenCalledTimes(1);expect(fx.save).not.toHaveBeenCalled();
});
test.each(["guest","standard","hydrating"])("%s cannot trigger the optional comparison",async kind=>{
  await mount(session(kind==="guest"?{phase:"guest",authToken:null,founderId:null}:kind==="hydrating"?{hydrating:true}:{}));
  absent("lot-open");expect(fx.profile).not.toHaveBeenCalled();expect(fx.calls).not.toHaveBeenCalled();
});
