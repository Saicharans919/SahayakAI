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
  fireEvent.click(await screen.findByTestId("biz-tab-profit"));
  await screen.findByTestId("f03-flow");
  return (next: SessionContextValue)=>act(async()=>{fx.session=next;ui.rerender(<App initialLanguage={next.effectiveLanguage}/>);});
}
async function recorded(){
  fireEvent.click(await screen.findByTestId("f03-use-recorded-unit"));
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

async function ceiling(paise:number) {
  await recorded();openAmount(formatPaise(paise,language).slice(1));await act(async()=>{click("lot-run");});
  await screen.findByTestId("f03-lot-cash-open");expect(fx.calls).toHaveBeenCalledTimes(1);
}
const day="2028-02-29";
function cash(text:string, other=day) {
  click("lot-cash-open");expect(g("lot-cash-amount")).toHaveValue("");expect(g("lot-cash-due")).toHaveValue("");
  expect(g("lot-cash-day")).toHaveValue("");expect(g("lot-cash-attest")).not.toBeChecked();expect(g("lot-cash-review")).toBeDisabled();
  edit("lot-cash-due",day);edit("lot-cash-day",other);edit("lot-cash-amount",text);click("lot-cash-attest");
}
test.each([
 ["en",1500001,"15000.01","covers","over"],["te",1500001,"౧౫౦౦౦","short","over"],
 ["hi",1500000,"१४९९९.९९","short","at"],["te",0,"౦","covers","at"],["hi",1500000,"०","short","at"],
] as const)("actual %s reviewed lot %i / cash %s: checks stay independent",async(locale,upfront,held,outcome,limit)=>{
 language=locale;await mount();absent("lot-cash-open");await ceiling(upfront);
 const before=g("lot-result").textContent;cash(held);absent("lot-cash-result");
 click("lot-cash-review");expect(g("lot-cash-"+outcome)).toBeVisible();
 if(outcome==="short")expect(g("lot-cash-short").textContent).toContain(formatPaise(held==="०"?1500000:1,locale));
 expect(g("lot-result").textContent).toBe(before);if(limit==="over")expect(before).toContain(formatPaise(1,locale));
 expect(g("lot-cash-result")).toHaveTextContent(day);expect(fx.calls).toHaveBeenCalledTimes(1);expect(fx.save).not.toHaveBeenCalled();
});
test("unknown or mismatched cash stays unknown; edits require another affirmation and explicit Review",async()=>{
 await mount();await ceiling(1500000);cash("","2028-03-01");expect(g("lot-cash-review")).toBeDisabled();
 edit("lot-cash-amount","15000");click("lot-cash-attest");expect(g("lot-cash-missing")).toHaveTextContent("dates differ");
 expect(g("lot-cash-review")).toBeDisabled();edit("lot-cash-day",day);expect(g("lot-cash-attest")).not.toBeChecked();
 click("lot-cash-attest");const old=oldClick(g("lot-cash-review"));click("lot-cash-review");expect(g("lot-cash-covers")).toBeVisible();
 edit("lot-cash-amount","0");old();absent("lot-cash-result");expect(g("lot-cash-attest")).not.toBeChecked();
 click("lot-cash-attest");click("lot-cash-review");expect(g("lot-cash-short")).toHaveTextContent("₹15000.00");
 expect(fx.calls).toHaveBeenCalledTimes(1);
});
test.each(["parent-edit","parent-close","cash-close","hide","owner","pair","scenario","locale"] as const)(
 "a retained cash Review cannot survive %s",async change=>{
 const update=await mount();await ceiling(1500001);cash("15000");const go=oldClick(g("lot-cash-review"));
 if(change==="parent-edit")edit("lot-input","15000");else if(change==="parent-close")click("lot-close");
 else if(change==="cash-close"){click("lot-cash-close");click("lot-cash-open");}
 else if(change==="hide")await update(session({hideAmounts:true}));
 else if(change==="owner")await update(session({founderId:"another",generation:4,authToken:"synthetic-next"}));
 else if(change==="scenario")edit("unit-units","5");
 else if(change==="locale")await update(session({effectiveLanguage:"hi",language:"hi"}));
 else click("open-pair");
 await act(async()=>{go();});absent("lot-cash-result");expect(fx.calls).toHaveBeenCalledTimes(1);
});
test("late or held owner-ceiling reply cannot open cash panel or fabricate money",async()=>{
 await mount();await recorded();openAmount("15000");
 fx.calls.mockResolvedValueOnce(json({error:{code:"DECISION_CONTEXT_REVIEW_REQUIRED",message_en:"Synthetic hold"}},409));
 await act(async()=>{click("lot-run");});expect(g("lot-held")).toBeVisible();absent("lot-cash-open");absent("lot-cash-result");
});
