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
  fireEvent.click(await screen.findByTestId("f03-use-recorded-unit"));
  await screen.findByTestId("f03-recorded-unit-entry");absent("lot-open");
  ["price","cost","units","hours","time","waste","overhead"].forEach((f,i)=>edit("unit-"+f,["80","30.50","3","2","0.50","0","0"][i]));
  click("unit-assumptions");click("preview-current");await screen.findByTestId("f03-lot-open");
}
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

// This fixture remains fully synthetic. It uses the registered wire contract
// (exact basis and integer paise), not the server/database or a real quote.
const cap = 1500000;
beforeEach(() => {
  fx.calls.mockReset().mockImplementation(async(url:string,init:RequestInit) => {
    expect(url).toMatch(/\/v1\/finance\/decision-context\/preview$/);
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer synthetic-review-token");
    const body = JSON.parse(String(init.body));
    expect(body).toEqual({expected_profile_basis:ref,proposed_first_lot_upfront_paise:expect.any(Number)});
    const paise = body.proposed_first_lot_upfront_paise;
    const result = paise > cap
      ? {...wire["1500001"], proposed_first_lot_upfront_paise:paise, excess_above_ceiling_paise:paise-cap}
      : {...wire["0"], proposed_first_lot_upfront_paise:paise};
    return json(result);
  });
});
const sent = (index:number) => JSON.parse(String(fx.calls.mock.calls[index][1].body)).proposed_first_lot_upfront_paise;
async function enterRecorded() {
  fireEvent.click(await screen.findByTestId("f03-use-recorded-unit"));
  await screen.findByTestId("f03-recorded-unit-entry");
  ["price","cost","units","hours","time","waste","overhead"].forEach((f,i)=>edit("unit-"+f,["80","30.50","3","2","0.50","0","0"][i]));
  click("unit-assumptions");click("preview-current");
}
function hypothetical() {
  click("lot-use-estimate");
  expect(g("lot-hypothetical")).toBeVisible();
  absent("lot-cash-open");
  absent("lot-actual-attest");
}
test.each([
  ["en","91.50",9150],["te","0.00",0],["hi","15000.01",1500001],["en","999999.99",99999999],
] as const)("exact %s reviewed working capital %s is only a hypothetical ceiling comparison", async(lang,value,paise)=>{
  language=lang;fx.preview.mockResolvedValue({...projection(),working_capital_needed_inr:value});
  await mount();await recorded();
  expect(g("lot-estimate-reference")).toHaveTextContent(formatPaise(paise,lang));
  expect(fx.calls).not.toHaveBeenCalled();
  hypothetical();
  expect(g("lot-input")).toHaveValue(formatPaise(paise,lang).slice(1));
  expect(fx.calls).not.toHaveBeenCalled();
  click("lot-review");
  expect(fx.calls).not.toHaveBeenCalled();
  const run=oldClick(g("lot-run"));
  await act(async()=>{run();run();});
  expect(await screen.findByTestId("f03-lot-result")).toBeVisible();
  expect(g("lot-hypothetical")).toBeVisible();
  absent("lot-cash-open");absent("lot-cash");
  expect(sent(0)).toBe(paise);expect(fx.calls).toHaveBeenCalledTimes(1);
  expect(fx.save).not.toHaveBeenCalled();
});
test.each(["0","123","091.50","91.5","+91.50","-0.00","9.15e1","91.50 ","91.50\n"," 91.50","1,234.00","1000000.00","NaN","९१.५०",91.5,null,undefined,{},[]])(
  "noncanonical wire %j does not supply an estimate reference",async(value)=>{
    fx.preview.mockResolvedValue({...projection(),working_capital_needed_inr:value});
    await mount();await recorded();
    absent("lot-estimate-reference");absent("lot-use-estimate");expect(fx.calls).not.toHaveBeenCalled();
    // Independent manual route remains blank and usable.
    click("lot-open");expect(g("lot-input")).toHaveValue("");expect(g("lot-review")).toBeDisabled();
    absent("lot-actual-attest");
  },
);
test.each(["bad key","saved result","scenario id","wrong unit"] as const)("bad reviewed result (%s) cannot create estimate reference",async(v)=>{
  const fields=v==="bad key"?{review_key:"x".repeat(64)}:v==="saved result"?{saved:true}:v==="scenario id"?{scenario_id:"synthetic-only"}:{unit_label:"other unit"};
  fx.preview.mockResolvedValue({...projection(),...fields});
  await mount();await enterRecorded();await act(async()=>{});
  absent("lot-estimate-reference");absent("lot-use-estimate");
  expect(fx.calls).not.toHaveBeenCalled();expect(fx.save).not.toHaveBeenCalled();
});
test.each(["en","te","hi"] as const)("edited hypothetical still requires independent actual amount and attestation in %s",async(lang)=>{
  language=lang;await mount();await recorded();
  hypothetical();edit("lot-input",formatPaise(1500001,lang).slice(1));
  expect(g("lot-hypothetical")).toBeVisible();click("lot-review");click("lot-run");
  await screen.findByTestId("f03-lot-result");expect(sent(0)).toBe(1500001);absent("lot-cash-open");
  const stale=oldClick(g("lot-switch-actual"));click("lot-switch-actual");
  expect(g("lot-input")).toHaveValue("");expect(g("lot-review")).toBeDisabled();absent("lot-hypothetical");absent("lot-result");
  expect(g("lot-actual-attest")).not.toBeChecked();
  edit("lot-input",formatPaise(1500001,lang).slice(1));expect(g("lot-review")).toBeDisabled();click("lot-actual-attest");
  expect(g("lot-review")).toBeEnabled();
  edit("lot-input",formatPaise(9150,lang).slice(1));expect(g("lot-actual-attest")).not.toBeChecked();expect(g("lot-review")).toBeDisabled();
  click("lot-actual-attest");click("lot-review");
  await act(async()=>{stale();});expect(g("lot-run")).toBeVisible();expect(fx.calls).toHaveBeenCalledTimes(1);
  click("lot-run");await screen.findByTestId("f03-lot-result");expect(sent(1)).toBe(9150);
  click("lot-cash-open");expect(g("lot-cash-amount")).toHaveValue("");expect(g("lot-cash-due")).toHaveValue("");
  expect(g("lot-cash-day")).toHaveValue("");expect(g("lot-cash-attest")).not.toBeChecked();expect(g("lot-cash-review")).toBeDisabled();
  expect(fx.calls).toHaveBeenCalledTimes(2);expect(fx.save).not.toHaveBeenCalled();
});
test("closing hypothetical cannot silently reclassify it on manual reopen",async()=>{
  await mount();await recorded();hypothetical();click("lot-close");click("lot-open");
  expect(g("lot-input")).toHaveValue("");expect(g("lot-actual-attest")).not.toBeChecked();
  edit("lot-input","91.50");expect(g("lot-review")).toBeDisabled();click("lot-actual-attest");click("lot-review");
  expect(fx.calls).not.toHaveBeenCalled();absent("lot-cash-open");
});
test("hypothetical pending response is inert after explicit actual switch",async()=>{
  await mount();await recorded();hypothetical();click("lot-review");
  let resolve!:(v:Response)=>void;fx.calls.mockReturnValueOnce(new Promise<Response>(r=>{resolve=r;}));
  const stale=oldClick(g("lot-run"));click("lot-run");click("lot-switch-actual");
  await act(async()=>{resolve(json({...wire["0"],proposed_first_lot_upfront_paise:9150}));stale();});
  expect(g("lot-input")).toHaveValue("");expect(g("lot-actual-attest")).not.toBeChecked();
  absent("lot-result");absent("lot-cash-open");expect(fx.calls).toHaveBeenCalledTimes(1);
});
test("pending hypothetical and retained estimate control retire on scenario edit and same key reissue",async()=>{
  await mount();await recorded();const oldEstimate=oldClick(g("lot-use-estimate"));hypothetical();click("lot-review");
  let resolve!:(v:Response)=>void;fx.calls.mockReturnValueOnce(new Promise<Response>(r=>{resolve=r;}));click("lot-run");
  fx.preview.mockResolvedValue({...projection(),working_capital_needed_inr:"92.00"});
  edit("unit-cost","31.00");click("unit-assumptions");click("preview-current");
  await screen.findByTestId("f03-lot-use-estimate");
  await act(async()=>{oldEstimate();resolve(json({...wire["0"],proposed_first_lot_upfront_paise:9150}));});
  absent("lot-hypothetical");absent("lot-result");expect(g("lot-estimate-reference")).toHaveTextContent(formatPaise(9200,"en"));
  hypothetical();expect(g("lot-input")).toHaveValue("92.00");expect(fx.calls).toHaveBeenCalledTimes(1);
});
test.each(["mask","owner","locale","pair","standard"] as const)("retained estimate and pending response retire on %s",async(kind)=>{
  const s=session(),refresh=await mount(s);await recorded();const oldEstimate=oldClick(g("lot-use-estimate"));hypothetical();click("lot-review");
  let resolve!:(v:Response)=>void;fx.calls.mockReturnValueOnce(new Promise<Response>(r=>{resolve=r;}));click("lot-run");
  if(kind==="mask")await refresh({...s,hideAmounts:true});
  if(kind==="owner")await refresh({...s,founderId:"synthetic-other",generation:2,authToken:"other-token"});
  if(kind==="locale")await refresh({...s,language:"hi",effectiveLanguage:"hi"});
  if(kind==="pair")click("open-pair");
  if(kind==="standard")click("return-standard-unit");
  await act(async()=>{oldEstimate();resolve(json({...wire["0"],proposed_first_lot_upfront_paise:9150}));});
  absent("lot-hypothetical");absent("lot-result");absent("lot-cash-open");expect(fx.calls).toHaveBeenCalledTimes(1);
});
test("save attempt retires hypothetical reference and pending comparison; no duplicate or auto cash",async()=>{
  await mount();await recorded();const oldEstimate=oldClick(g("lot-use-estimate"));hypothetical();click("lot-review");
  let resolve!:(v:Response)=>void;fx.calls.mockReturnValueOnce(new Promise<Response>(r=>{resolve=r;}));click("lot-run");
  let finish!:(v:unknown)=>void;fx.save.mockImplementationOnce(()=>new Promise(r=>{finish=r;}));click("save-scenario-btn");
  await act(async()=>{oldEstimate();resolve(json({...wire["0"],proposed_first_lot_upfront_paise:9150}));
    finish({...projection(),scenario_id:"synthetic-scenario"});});
  absent("lot-use-estimate");absent("lot-hypothetical");absent("lot-result");absent("lot-cash-open");expect(fx.calls).toHaveBeenCalledTimes(1);expect(fx.save).toHaveBeenCalledTimes(1);
});
test.each(["guest","standard","hydrating"] as const)("%s path receives no reviewed estimate handoff",async(kind)=>{
  await mount(session(kind==="guest"?{phase:"guest",authToken:null,founderId:null}:kind==="hydrating"?{hydrating:true}:{}));
  absent("lot-use-estimate");absent("lot-estimate-reference");expect(fx.calls).not.toHaveBeenCalled();
});
