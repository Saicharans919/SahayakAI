import registered from "./fixtures/registered-lot-decision-v2.json";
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


const d=(s:string)=>"lot-decision-"+s,f=(s:string)=>"lot-facts-"+s;
const active=()=>vi.stubEnv("VITE_ENABLE_REVIEWED_LOT_DECISION_V2","true");
const defaultFetch=()=>fx.calls.getMockImplementation()!;
const opt=(next_check:string,counterargument:string,question:string)=>({next_check,counterargument,question});
const pause=opt("pause_no_spend","no_verified_demand","market_evidence");
function scenario(p:any){
 const project=(x:any,sm:boolean)=>{
  const src=sm?"new_smaller_quote":x.source,paid=src==="already_paid",real=sm||src==="quote_not_paid",over=Math.max(0,x.paise-1500000),funds=p.set_aside,
    gap=funds&&(sm?funds.for_smaller:funds.for_original)?Math.max(0,x.paise-funds.paise):null;
  return {source:src,paise:x.paise,due:x.due,ceiling_relation:paid?"not_applicable_paid":over?"above_owner_ceiling":"not_above_owner_ceiling_only",
   excess_above_ceiling_paise:paid?null:over||null,cash_relation:paid?"not_due_reported_paid":!real?"not_a_due_quote":gap===null?"unknown":gap?"short_by_reported_set_aside":"covered_by_reported_set_aside_only",
   cash_gap_paise:gap,time_relation:"unknown",margin_relation:"unknown",...(sm?{units:x.units,original_units:x.original_units}:{})};
 };
 const choice=p.original.source==="already_paid"?opt("review_paid_record","paid_report_not_receipt","paid_record_review"):
  p.alternative?opt("verify_smaller_cash","ceiling_not_cash","smaller_set_aside"):opt("check_smaller_quote","lower_cost_not_affordability","smaller_quote");
 const primary=p.goal==="avoid_spend"?pause:choice,alts=p.goal==="avoid_spend"?[choice]:[pause];
 return {version:p.version,profile_basis:ref,ceiling_basis:{review_ref:"ceiling_"+"a".repeat(32),version:3},goal:p.goal,original:project(p.original,false),alternative:p.alternative?project(p.alternative,true):null,
  comparison_basis:"owner_business_spending_ceiling_before_expenses_or_allocation",venture_headroom:"unknown_no_venture_attribution",verified_market_evidence:"none_admitted",
  evidence:"founder_report_only",action_authorized:false,recommendation:primary,alternatives:alts,unknowns:p.original.source==="already_paid"?["paid_record_review","market_evidence"]:[...(p.original.due?["original_set_aside"]:["original_due_date"]),"original_capacity","original_margin",...(p.alternative?["smaller_set_aside","smaller_capacity","smaller_margin","next_reduced_terms"]:["smaller_quote"]),"market_evidence"],reasoning:"safe_deterministic"};
}
function route(fn:(p:any)=>Response|Promise<Response>){const prev=defaultFetch();fx.calls.mockImplementation(async(url:string,init:RequestInit)=>{
 const p=JSON.parse(String(init.body));if(!p.version)return prev(url,init);
 expect(url).toMatch(/\/v1\/finance\/decision-context\/preview$/);expect(init).toMatchObject({method:"POST",credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
 expect(new Headers(init.headers).get("accept-language")).toBe(language);return fn(p);
});}
async function start(source="quote_not_paid",alternative=false){
 await mount();await recorded();openAmount(formatPaise(1500001,language).slice(1));click("lot-run");await screen.findByTestId("f03-lot-result");
 await screen.findByTestId("f03-lot-decision-open");click(d("open"));await screen.findByTestId("f03-lot-facts-form");edit(f("source"),source);
 if(source==="quote_not_paid")edit(f("originalDue"),"2026-12-29");
 edit(f("smaller"),alternative?"new_quote":"no_quote");
 if(alternative){edit(f("originalUnits"),"15");edit(f("smallUnits"),"7");edit(f("smallAmount"),"7000.03");edit(f("smallDue"),"2026-12-30");click(f("sameScope"));click(f("freshQuote"));}
 edit(f("cash"),"unconfirmed");click(f("review"));edit(d("goal"),"reduce_upfront");
}
afterEach(()=>vi.unstubAllEnvs());
test.each(["en","te","hi"] as const)("explicit %s choice transmits exact bounded quote facts and offers a reversible next check",async lang=>{
 language=lang;active();let sent:any;route(p=>{sent=p;return json(scenario(p));});await start("quote_not_paid",true);
 expect(fx.calls).toHaveBeenCalledTimes(1);expect(g(d("packet"))).toHaveTextContent("1500001");
 click(d("send"));await screen.findByTestId("f03-lot-decision-result");
 expect(sent).toEqual({version:"lot_decision_v2",purpose:"compare_reviewed_batch",confirmed:true,expected_profile_basis:ref,goal:"reduce_upfront",
 original:{mode:"actual",source:"quote_not_paid",paise:1500001,due:"2026-12-29"},alternative:{original_units:15,units:7,paise:700003,due:"2026-12-30",same_scope:true,fresh_quote:true},
 cash_basis:"not_confirmed",set_aside:null,constraints:{original:{capacity:null,margin:null},alternative:null}});
 expect(g(d("next")).textContent).not.toContain("verify_smaller_cash");expect(g(d("caution")).textContent).not.toContain("ceiling_not_cash");expect(g(d("question")).textContent).not.toContain("smaller_set_aside");
 const q=g(d("question")).textContent!;click(d("follow"));expect(g(d("private-next")).textContent?.slice(0,10)).toBeTruthy();expect(q).not.toBe("");
 fireEvent.click(g(d("other")).querySelector("button")!);absent(d("private-next"));expect(g(d("next"))).not.toHaveTextContent("pause_no_spend");
 expect(fx.calls).toHaveBeenCalledTimes(2);expect(fx.save).not.toHaveBeenCalled();
});
test.each(["404","401","wrong 409","stale 409","bad result"] as const)("optional %s handles old limit separately",async mode=>{
 active();route(p=>mode==="404"?json({},404):mode==="401"?json({},401):mode==="wrong 409"?json({error:{code:"OTHER"}},409):mode==="stale 409"?json({error:{code:"DECISION_CONTEXT_REVIEW_REQUIRED"}},409):json({...scenario(p),action_authorized:true}));
 await start();click(d("send"));const stale=mode==="401"||mode==="stale 409";await screen.findByTestId(stale?"f03-lot-held":"f03-lot-decision-unavailable");
 if(stale)absent("lot-result");else expect(g("lot-result")).toBeVisible();absent(d("result"));
});
test("original already paid is not shown as another payment",async()=>{active();route(p=>json(scenario(p)));await start("already_paid");click(d("send"));
 await screen.findByTestId("f03-lot-decision-result");expect(g(d("actual"))).toHaveTextContent("already paid");expect(g(d("next"))).toHaveTextContent("not a new payment");});
test("new fresh checked cap projection can replace old ceiling, then requires recheck after editing",async()=>{
 active();route(p=>{const r=scenario(p);return json({...r,original:{...r.original,ceiling_relation:"not_above_owner_ceiling_only",excess_above_ceiling_paise:null}});});
 await start();click(d("send"));await screen.findByTestId("f03-lot-changed");absent("lot-result");absent(d("result"));expect(g("lot-changed")).toHaveTextContent("changed");const before=fx.calls.mock.calls.length;click("lot-recheck");expect(g("lot-run")).toBeVisible();expect(fx.calls).toHaveBeenCalledTimes(before);
});
test("disabled feature does not show a new consent or send any V2",async()=>{vi.stubEnv("VITE_ENABLE_REVIEWED_LOT_DECISION_V2","false");await mount();await recorded();openAmount("0");click("lot-run");await screen.findByTestId("f03-lot-result");absent(d("open"));expect(fx.calls).toHaveBeenCalledTimes(1);});
test("stale sent result after Hide cannot display and an old Send cannot repeat",async()=>{active();let finish!:(r:Response)=>void;let payload:any;route(p=>{payload=p;return new Promise(resolve=>{finish=resolve;});});
 const setOwner=await mount();await recorded();openAmount(formatPaise(1500001,language).slice(1));click("lot-run");await screen.findByTestId("f03-lot-result");await screen.findByTestId("f03-lot-decision-open");click(d("open"));edit(f("source"),"quote_not_paid");edit(f("smaller"),"no_quote");edit(f("cash"),"unconfirmed");click(f("review"));edit(d("goal"),"avoid_spend");
 const old=oldClick(g(d("send")));await act(async()=>{old();old();});await setOwner(session({hideAmounts:true}));await act(async()=>{finish(json(scenario(payload)));old();});absent(d("result"));expect(fx.calls).toHaveBeenCalledTimes(2);
});


test("literal registered A13 + V1 bytes on signed Finance -> two truly alternative batch quotes -> private next check",async()=>{
 const v1=registered.v1,v2=registered.covered;active();
 fx.calls.mockImplementation(async(url:string,init:RequestInit)=>{
  expect(url).toMatch(/\/v1\/finance\/decision-context\/preview$/);const p=JSON.parse(String(init.body));
  const row=p.version?v2:v1;expect(p).toEqual(row.request);return json(row.response,row.status);
 });
 await mount();await recorded();openAmount("15000.01");click("lot-run");await screen.findByTestId("f03-lot-decision-open");click(d("open"));
 edit(f("source"),"quote_not_paid");edit(f("originalDue"),"2032-02-29");edit(f("smaller"),"new_quote");
 edit(f("originalUnits"),"5");edit(f("smallUnits"),"3");edit(f("smallAmount"),"10000");edit(f("smallDue"),"2032-02-29");click(f("sameScope"));click(f("freshQuote"));
 edit(f("cash"),"set_aside");edit(f("cashFor"),"smaller");edit(f("heldAmount"),"10000");edit(f("heldOn"),"2032-02-29");click(f("reserved"));click(f("review"));edit(d("goal"),"compare");
 expect(fx.calls).toHaveBeenCalledTimes(1);click(d("send"));await screen.findByTestId("f03-lot-decision-result");
 expect(g(d("next"))).toHaveTextContent("separately quoted");expect(g(d("caution"))).toHaveTextContent("does not show that you can afford");
 expect(g(d("question"))).toHaveTextContent("smaller batch");expect(g(d("actual"))).toHaveTextContent("₹0.01");expect(g(d("smaller"))).toHaveTextContent("Covered only");
 click(d("follow"));expect(g(d("private-next"))).toHaveTextContent("Nothing was sent or saved");expect(fx.calls).toHaveBeenCalledTimes(2);absent("lot-result");
});

import originalWire from "./fixtures/original-lot-constraints-v2.json";
test.each([["en",0],["te",1],["hi",0]] as const)("confirmed original capacity and exact full-lot margin on signed App, %s",async(lang,index)=>{
 language=lang;active();const row=originalWire.cases[index],full=index===1,fulfilled=full?9:8,est=(k:string)=>"lot-estimate-"+k;
 fx.preview.mockResolvedValue({...projection(),fulfilled_meals:fulfilled,fulfilled_units:fulfilled,
   cancellation_mode:"none",revenue_inr:full?"27000.00":"24000.00",ingredient_cost_inr:full?"9000.00":"8000.00",
   total_operating_cost_inr:full?"9000.00":"8000.00",working_capital_needed_inr:full?"9000.00":"8000.00"});
 fx.calls.mockImplementation(async(url:string,init:RequestInit)=>{
  expect(url).toMatch(/\/v1\/finance\/decision-context\/preview$/);const p=JSON.parse(String(init.body));
  if(p.version){expect(p).toEqual(row.request);return new Response(atob(row.bodyBase64),{status:row.httpStatus,headers:row.headers});}
  expect(p).toEqual({expected_profile_basis:ref,proposed_first_lot_upfront_paise:1600000});
  return json({...wire["1500001"],proposed_first_lot_upfront_paise:1600000,excess_above_ceiling_paise:100000});
 });
 await mount();fireEvent.click(await screen.findByTestId("f03-use-recorded-unit"));await screen.findByTestId("f03-recorded-unit-entry");
 ["price","cost","units","hours","time","waste","overhead"].forEach((field,i)=>edit("unit-"+field,["3000","1000","9",full?"1.35":"1.30","0.15","0","0"][i]));
 click("unit-assumptions");click("preview-current");await screen.findByTestId("f03-lot-open");
 openAmount("16000");click("lot-run");await screen.findByTestId("f03-lot-decision-open");click(d("open"));edit(f("source"),"quote_not_paid");edit(f("originalDue"),"2032-02-29");
 edit(f("smaller"),"new_quote");edit(f("originalUnits"),"9");edit(f("smallUnits"),"3");edit(f("smallAmount"),"8000");edit(f("smallDue"),"2032-02-29");click(f("sameScope"));click(f("freshQuote"));
 edit(f("cash"),"set_aside");edit(f("cashFor"),"either");edit(f("heldAmount"),"9000");edit(f("heldOn"),"2032-02-29");click(f("reserved"));click(f("review"));
 click(est("open"));expect(g(est("day"))).toHaveValue("");edit(est("day"),"2032-02-28");
 expect(g(est("review"))).toBeDisabled();click(est("same"));click(est("time"));
 if(full){click(est("direct"));click(est("overhead"));}else{absent(est("direct"));absent(est("margin-value"));}
 click(est("review"));edit(d("goal"),"compare");expect(g(d("constraint-scope"))).toHaveTextContent("2032-02-28");
 expect(fx.calls).toHaveBeenCalledTimes(1);click(d("send"));await screen.findByTestId("f03-lot-decision-result");
 expect(g(d("actual-constraints"))).toBeVisible();expect(g(d("smaller-constraints"))).toBeVisible();
 expect(fx.calls).toHaveBeenCalledTimes(2);expect(fx.save).not.toHaveBeenCalled();
});
