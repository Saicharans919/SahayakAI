import "@testing-library/jest-dom/vitest";
import {reviewFixturePersonalContext} from "../../__tests__/fixtures/reviewFixturePersonalContext";
import {act, cleanup, fireEvent, render, screen, waitFor} from "@testing-library/react";
import {afterEach, expect, test, vi} from "vitest";
import type {ReviewedIntentRequest, ReviewedIntentResult} from "../../api/client";

type Locale = ReviewedIntentRequest["language_code"];
const url = location.href;
const q = (name: string) => screen.getByTestId("reviewed-intent-"+name);
const find = (name: string) => screen.queryByTestId("reviewed-intent-"+name);
const click = (name: string) => fireEvent.click(q(name));
const choose = (name: string, value: string) => fireEvent.change(q(name),{target:{value}});
const input = () => screen.getByTestId("cofounder-text-input") as HTMLInputElement;
const change = (raw: string) => fireEvent.change(input(),{target:{value:raw}});
function mark(a: number,b: number) {
  input().setSelectionRange(a,b);
  fireEvent(input(),new Event("select",{bubbles:true}));
}
function hold(name: string) {
  const node = q(name);
  const key = Object.keys(node).find(key=>key.startsWith("__reactProps$"));
  const action: unknown = key && Reflect.get(node,key).onClick;
  if (typeof action !== "function") throw new Error("Missing committed control");
  return () => action();
}
function prepare(intent="critique",basis="unknown") {
  click("open"); choose("purpose",intent); choose("basis",basis);
  expect(find("preview")).toBeNull(); click("review");
  expect(q("preview")).toBeVisible();
}
function sse(intent: string, next: ReviewedIntentResult["next_check"], status: string, turn = 1, extra?: object) {
  const id = "turn_" + turn.toString(16).padStart(32,"0");
  return "id: "+id+":1\nevent: final_turn\ndata: "+JSON.stringify({version:1,turn_id:id,seq:1,type:"final_turn",
    payload:{reviewed_intent_result:{version:1,intent,status,next_check:next,evidence:"noneAdmitted",action_authorized:false,...extra}}})+"\n\n";
}
const good = (wire: string) => new Response(wire,{headers:{"Content-Type":"text/event-stream"}});
afterEach(() => {
  cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();
  localStorage.clear();history.replaceState(null,"",url);
});
let signIns = 0;
async function mockApp(locale: Locale, {signed=true,local=true,remote=true}: {signed?:boolean;local?:boolean;remote?:boolean} = {}) {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_COFOUNDER_LOCAL_CONTEXT_REVIEW",String(local));
  vi.stubEnv("VITE_ENABLE_COFOUNDER_REVIEWED_INTENT_STREAM",String(remote));
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS","false");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY","false");
  history.replaceState(null,"","/");
  if (signed) localStorage.setItem("sahayak_auth_token","only-fake-reviewed-intent-session");
  localStorage.setItem("sahayak_arena_models",JSON.stringify({llmModel:"never-on-reviewed-intent"}));
  const deny = () => {throw new Error("No external calls in this fixture");};
  const wire = vi.fn<(_p: string,_init: RequestInit)=>Promise<Response>>().mockRejectedValue(new Error("No fixture response"));
  const fetch = vi.fn((p: string,init: RequestInit) =>
    new URL(p).pathname==="/v1/cofounder/stream" ? wire(p,init) : Promise.reject(new Error("Ambient mock")));
  vi.stubGlobal("fetch",fetch); vi.stubGlobal("WebSocket",vi.fn(deny));vi.stubGlobal("Worker",vi.fn(deny));
  vi.stubGlobal("indexedDB",{open:vi.fn(deny)});vi.spyOn(XMLHttpRequest.prototype,"open").mockImplementation(deny);
  const {apiClient}=await import("../../api/client");
  vi.spyOn(apiClient,"getBootstrap").mockRejectedValue(new Error("No fixture bootstrap"));
  vi.spyOn(apiClient,"getMe").mockResolvedValue({id:"fixture-account-"+(++signIns),display_name:"Only a fixture",
    preferred_language:locale+"-IN",has_pin:false,inactivity_timeout_sec:300} as never);
  vi.spyOn(apiClient,"getBusinessProfile").mockResolvedValue({business_category:"custom",entry_mode:"start_new",unit_label:"piece",
    offering_name:"Fictional repair",daily_hours:"1",status:"confirmed",skills:[],equipment:[],economic_archetype:"make_to_order",
    offer_card_type:"catalogue",requires_fssai:false,version:1} as never);
  vi.spyOn(apiClient,"getCapitalFirewall").mockRejectedValue(new Error("No saved fixture figures"));
  vi.spyOn(apiClient,"listConsents").mockResolvedValue({dpdp_notice:"Fixture",consents:[]});
  const voice=vi.spyOn(apiClient,"coFounderVoiceStream").mockImplementation(deny);
  const apply=vi.spyOn(apiClient,"coFounderApply").mockImplementation(deny);
  const legacy=vi.spyOn(apiClient,"coFounderStream").mockResolvedValue({turn:{
    turn_id:"legacy-fixture",transcript:"Fixture",language_code:locale+"-IN",intent:"clarify",
    assistant_reply:"Only deliberate legacy Send",spoken_reply:"",provider:"fixture",next_suggestions:[],
    workflow_stage:"S1_IDEA_SETUP",completed_stages:[],resolved_area_type:"unknown",proposal:null},
    proposals:[],error:null,founder_case:null} as never);
  const {App}=await import("../../App"); render(<App initialLanguage={locale}/>);
  await screen.findByTestId("cofounder-composer",{}, {timeout:8000});
  if(local && signed) await screen.findByTestId("local-context-open");
  if(local && signed && remote) await screen.findByTestId("reviewed-intent-open");
  const storage=vi.spyOn(Storage.prototype,"setItem");
  return {wire,voice,apply,legacy,storage};
}

test.each([
  ["en","critique","buyer_signal_reported","ask_buyer_alternative","one_check","What does that buyer do instead today?",
    "I can buy in Fictional Grove, but ₹2.50 is just an example."],
  ["te","discover","unknown","clarify_available_tools_time","needs_clarification","ఇప్పుడు మీ దగ్గర ఏ పనిముట్లు, ఎంత సమయం ఉన్నాయి?",
    "Naa skill ప్రకారం money not ready ₹౧౦ Palu తోట"],
  ["hi","operate","payment_status_question","check_payment_record","one_check","क्या आप अपने हिसाब में देख सकते हैं",
    "Kal ka order सिर्फ़ उदाहरण है ₹०; nakli मोहल्ला"],
] as const)("actual App %s sends only explicitly reviewed coarse choices and offers one local question without a turn",
  async (locale,intent,basis,check,status,display,raw) => {
    const {wire,voice,apply,legacy,storage} = await mockApp(locale);
    wire.mockResolvedValueOnce(good(sse(intent,check,status)));
    change(raw);mark(0,raw.length);
    prepare(intent,basis);
    expect(wire).not.toHaveBeenCalled();
    const preview = JSON.parse(q("wire-preview").textContent!);
    expect(preview).toEqual({reviewed_intent:{version:1,intent,basis},language_code:locale,hide_amounts:false});
    expect(q("preview")).not.toHaveTextContent(raw);
    click("send");
    expect(await screen.findByTestId("reviewed-intent-result")).toHaveTextContent(display);
    expect(wire).toHaveBeenCalledOnce();
    const [,init] = wire.mock.calls[0];
    expect(JSON.parse(String(init.body))).toEqual(preview);
    expect(init.headers).toEqual({Authorization:"Bearer only-fake-reviewed-intent-session",
      "Content-Type":"application/json",Accept:"text/event-stream","Accept-Language":locale});
    expect(input()).toHaveValue(raw);
    expect(legacy).not.toHaveBeenCalled();
    expect(voice).not.toHaveBeenCalled(); expect(apply).not.toHaveBeenCalled(); expect(storage).not.toHaveBeenCalled();
  });

test.each([[true,false,true],[false,true,true],[true,true,false]] as const)(
  "local=%s, separate=%s, signed=%s does not expose a server choice",
  async (local,remote,signed) => {
    const {wire,legacy}=await mockApp("en",{signed,local,remote});
    expect(find("open")).toBeNull();expect(wire).not.toHaveBeenCalled();
    expect(screen.getByTestId("cofounder-send-btn")).toBeVisible();expect(legacy).not.toHaveBeenCalled();
  });

test("native coalesced header Hide→Reveal before or after queued Send and actual selection edit→undo retire without sending", async () => {
  const {wire}=await mockApp("en");
  for (const oldFirst of [true,false]) {
    prepare(); const send=hold("send");
    const privacy=screen.getByTestId("header-privacy-toggle");
    act(()=>{if(oldFirst)send();privacy.click();privacy.click();if(!oldFirst)send();});
    expect(privacy).toHaveAttribute("aria-pressed","false");
    expect(find("panel")).toBeNull();expect(wire).not.toHaveBeenCalled();
    await screen.findByTestId("reviewed-intent-open");
  }
  change("fixture one and two");
  mark(0,7);prepare();
  const stale=hold("send");
  act(()=>{stale();mark(8,11);mark(0,7);});
  expect(find("panel")).toBeNull();expect(wire).not.toHaveBeenCalled();
  prepare();
  const late=hold("send");
  act(()=>{late();change("changed fixture");change("fixture one and two");});
  expect(find("panel")).toBeNull();expect(wire).not.toHaveBeenCalled();
  prepare(); const closing=hold("send");
  act(()=>{closing();click("close");closing();});
  expect(find("panel")).toBeNull();expect(wire).not.toHaveBeenCalled();
  wire.mockResolvedValueOnce(good(sse("critique","clarify_buyer_signal","needs_clarification")));
  prepare();click("send");expect(await screen.findByTestId("reviewed-intent-result")).toBeVisible();
});

test("silent warm-up, purpose edit retires preview, old id/malformed/disabled result stays unavailable, deliberate ordinary Send unaffected", async () => {
  const {wire,legacy,storage}=await mockApp("en");
  // The separate choices can be made without typing or marking anything.
  expect(input()).toHaveValue("");
  prepare(); const stale=hold("send"); choose("purpose","operate");
  expect(find("preview")).toBeNull();act(stale);expect(wire).not.toHaveBeenCalled();
  choose("basis","handover_question");click("review");
  wire.mockResolvedValueOnce(good(sse("operate","rehearse_handover","one_check",5)));
  const current=hold("send");act(()=>{current();current();});
  expect(await screen.findByTestId("reviewed-intent-result")).toHaveTextContent("What needs to be ready");
  expect(wire).toHaveBeenCalledOnce();
  const header=screen.getByTestId("header-privacy-toggle");
  fireEvent.click(header);fireEvent.click(header);
  await screen.findByTestId("reviewed-intent-open");
  expect(find("panel")).toBeNull();
  for (const response of [
    good(sse("operate","rehearse_handover","one_check",5)),
    good(sse("operate","rehearse_handover","one_check",6,{text:"BAD FIXTURE NEVER SHOWN"})),
    new Response("BAD FIXTURE NEVER SHOWN",{status:404}),
  ]) {
    if (find("close")) click("close");
    prepare("operate","handover_question");
    wire.mockResolvedValueOnce(response);
    click("send");expect(await screen.findByTestId("reviewed-intent-unavailable")).toBeVisible();
    expect(find("result")).toBeNull();expect(screen.queryByText(/BAD FIXTURE/)).toBeNull();
    expect(legacy).not.toHaveBeenCalled();
  }
  expect(storage).not.toHaveBeenCalled();
  reviewFixturePersonalContext();
  change("This deliberate legacy message should still Send");
  prepare();
  const queued=hold("send");
  act(()=>{queued();fireEvent.click(screen.getByTestId("cofounder-send-btn"));});
  await waitFor(()=>expect(legacy).toHaveBeenCalledOnce());
  expect(legacy.mock.calls[0][0].message).toBe("This deliberate legacy message should still Send");
  expect(wire).toHaveBeenCalledTimes(4);
  expect(await screen.findByText("Only deliberate legacy Send")).toBeVisible();
});

test("in-flight exact frame cannot outlive Close or same-batch native header retirement even if fake transport resolves late", async () => {
  const {wire}=await mockApp("en");
  for (const action of [() => click("close"),() => {
    const p=screen.getByTestId("header-privacy-toggle");p.click();p.click();
  }]) {
    let resolve!: (r: Response)=>void;
    wire.mockImplementationOnce(()=>new Promise<Response>(resume=>{resolve=resume;}));
    prepare();click("send");
    const signal=wire.mock.calls.at(-1)?.[1].signal!;
    expect(signal.aborted).toBe(false);
    act(action);
    expect(signal.aborted).toBe(true);
    await act(async()=>{resolve(good(sse("critique","clarify_buyer_signal","needs_clarification")));});
    expect(find("result")).toBeNull();expect(find("unavailable")).toBeNull();
    await screen.findByTestId("reviewed-intent-open");
  }
});

test("workspace owner, language and unmount abort pending auth scope, with no parent update", async () => {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_COFOUNDER_LOCAL_CONTEXT_REVIEW","true");
  vi.stubEnv("VITE_ENABLE_COFOUNDER_REVIEWED_INTENT_STREAM","true");
  const fake=vi.fn<(_p: string,_i: RequestInit)=>Promise<Response>>();
  vi.stubGlobal("fetch",fake);
  const {CoFounderWorkspace}=await import("../../screens/CoFounderWorkspace");
  const {getTranslations}=await import("../../i18n");
  const {EMPTY_COFOUNDER_STATE}=await import("../../app/coFounderStore");
  const changed=vi.fn(), noop=()=>{};
  const view=(authToken:string,language:Locale)=><CoFounderWorkspace authToken={authToken} language={language}
    t={getTranslations(language)} authenticated practiceMode={false} silentMode slowVoice={false} voiceAllowed={false}
    hideAmounts={false} businessCategory="" offeringName="" dailyHours={0} capitalFirewall={null}
    fallbackBusinessLimitInr={0} fallbackHouseholdReserveInr={0} savedState={EMPTY_COFOUNDER_STATE}
    turns={[]} onTurnsChange={changed} onBusinessApproved={noop} onProfitApproved={noop} onMoneyApproved={noop}
    onSchemesChecked={noop} onOpenAuth={noop} onOpenBillScanner={noop} onOpenMyBusiness={noop} onCaptionUpdate={noop} />;
  const root=render(view("owner-fixture-a","en"));
  for (const next of [()=>root.rerender(view("owner-fixture-b","en")),()=>root.rerender(view("owner-fixture-b","hi")),
    ()=>root.unmount()]) {
    let resolve!: (r: Response)=>void;
    fake.mockImplementationOnce(()=>new Promise<Response>(resume=>{resolve=resume;}));
    await screen.findByTestId("reviewed-intent-open");prepare();const old=hold("send");click("send");
    const signal=fake.mock.calls.at(-1)?.[1].signal!;
    expect(signal.aborted).toBe(false);
    next(); expect(signal.aborted).toBe(true); act(old);
    await act(async()=>{resolve(good(sse("critique","clarify_buyer_signal","needs_clarification")));});
    expect(find("result")).toBeNull();
  }
  expect(changed).not.toHaveBeenCalled();expect(fake).toHaveBeenCalledTimes(3);
});
