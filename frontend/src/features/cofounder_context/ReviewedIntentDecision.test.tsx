import "@testing-library/jest-dom/vitest";
import {reviewFixturePersonalContext} from "../../__tests__/fixtures/reviewFixturePersonalContext";
import {act, cleanup, fireEvent, render, screen, waitFor} from "@testing-library/react";
import {afterEach, expect, test, vi} from "vitest";
import type {ReviewedCritiqueRequest} from "../../api/client";

import fixture from "./synthetic-reviewed-critique-wire-v2.json";

type Locale = ReviewedCritiqueRequest["language_code"];
const url = location.href;
const q = (name: string) => screen.getByTestId("reviewed-critique-"+name);
const find = (name: string) => screen.queryByTestId("reviewed-critique-"+name);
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
function fill(v:{friction:string;buyer_conversation:string;observe_current_process:string}) {
  choose("friction",v.friction);choose("conversation",v.buyer_conversation);choose("observation",v.observe_current_process);
}
function prepare() {
  click("open");fill({friction:"founder_reported_current",buyer_conversation:"yes",observe_current_process:"yes"});click("review");
}
afterEach(() => {
  cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();
  localStorage.clear();history.replaceState(null,"",url);
});
let signIns = 0;
async function mockApp(locale: Locale, {signed=true,local=true,remote=true,v2=true}: {signed?:boolean;local?:boolean;remote?:boolean;v2?:boolean} = {}) {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_COFOUNDER_LOCAL_CONTEXT_REVIEW",String(local));
  vi.stubEnv("VITE_ENABLE_COFOUNDER_REVIEWED_INTENT_STREAM",String(remote));
  vi.stubEnv("VITE_ENABLE_COFOUNDER_REVIEWED_CRITIQUE_V2", String(v2));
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
  if(local && signed && remote && v2) await screen.findByTestId("reviewed-critique-open");
  const storage=vi.spyOn(Storage.prototype,"setItem");
  return {wire,voice,apply,legacy,storage};
}


const expected:Record<string,{q:string;options:number;held?:string}> = {
  "en-two":{q:"Which is more useful to learn first",options:2},
  "te-talk":{q:"కొనుగోలుదారు ఇప్పుడు దీనికి బదులుగా ఏం చేస్తున్నారు?",options:1,held:"పనిని గమనించగలరో లేదో ఇంకా తెలియదు."},
  "hi-watch":{q:"अभी काम करने में दिक्कत कहाँ आती है?",options:1,held:"आपने कहा कि अभी खरीदार से पूछना मुमकिन नहीं है।"},
  "en-hypothesis":{q:"What could you look for to see whether the problem actually occurs?",options:0},
  "te-unknown":{q:"ఆ ఇబ్బందిని మీరు గమనించారా, లేక ఉండొచ్చని అనుకుంటున్నారా?",options:0},
  "hi-neither":{q:"क्या बाद में बिना खर्च इनमें से कोई जाँच कर सकते हैं?",options:0},
};
const bytes=(row:typeof fixture.cases[number])=>Uint8Array.from(atob(row.sseBase64),c=>c.charCodeAt(0));
const res=(row:typeof fixture.cases[number])=>new Response(bytes(row),{status:row.status,
  headers:{"Content-Type":row.contentType,"Cache-Control":row.cacheControl}});
test.each(fixture.cases)("$name exact registered ASGI bytes yield only the current v2 checks", async row=>{
  const locale=row.request.language_code as Locale;
  const {wire,voice,apply,legacy,storage}=await mockApp(locale);
  const raw="I think only ఊహ ₹0.01 शहर; never send this fixture";
  change(raw);mark(0,7);click("open");
  expect(q("review")).toBeDisabled();
  fill(row.request.reviewed_intent); click("review");
  expect(find("result")).toBeNull();expect(wire).not.toHaveBeenCalled();
  expect(JSON.parse(q("wire-preview").textContent!)).toEqual(row.request);
  wire.mockResolvedValueOnce(res(row));
  click("ask");
  expect(await screen.findByTestId("reviewed-critique-result")).toHaveAttribute("data-status",row.expectedStatus);
  expect(q("question")).toHaveTextContent(expected[row.name].q);
  expect(screen.queryAllByTestId("reviewed-critique-option")).toHaveLength(expected[row.name].options);
  if(expected[row.name].held)expect(q("held")).toHaveTextContent(expected[row.name].held!);else expect(find("held")).toBeNull();
  expect(wire).toHaveBeenCalledOnce();
  const [,init]=wire.mock.calls[0];
  expect(init.headers).toEqual({Authorization:"Bearer only-fake-reviewed-intent-session",Accept:"text/event-stream",
    "Accept-Language":locale,"Content-Type":"application/json"});
  expect(JSON.parse(String(init.body))).toEqual(row.request);
  expect(String(init.body)).not.toContain(raw);expect(input()).toHaveValue(raw);
  expect(legacy).not.toHaveBeenCalled();expect(apply).not.toHaveBeenCalled();expect(voice).not.toHaveBeenCalled();expect(storage).not.toHaveBeenCalled();
});
test.each([[true,true,false,true],[true,false,true,true],[false,true,true,true],[true,true,true,false]])(
  "critique off unless local=%s v1=%s v2=%s and signed=%s all hold",async(local,remote,v2,signed)=>{
    const {wire}=await mockApp("en",{local,remote,v2,signed});
    expect(find("open")).toBeNull();expect(wire).not.toHaveBeenCalled();
    expect(screen.getByTestId("cofounder-send-btn")).toBeVisible();
});
test("coalesced header privacy, selection undo, raw edit undo and Close retire queued consent",async()=>{
  const {wire}=await mockApp("en");
  for(const first of [true,false]){
    prepare();const old=hold("ask"),privacy=screen.getByTestId("header-privacy-toggle");
    act(()=>{if(first)old();privacy.click();privacy.click();if(!first)old();});
    expect(find("panel")).toBeNull();expect(wire).not.toHaveBeenCalled();
    await screen.findByTestId("reviewed-critique-open");
  }
  change("fixture only two marked words");mark(0,7);prepare();
  const old=hold("ask");act(()=>{old();mark(8,12);mark(0,7);});
  expect(find("panel")).toBeNull();expect(wire).not.toHaveBeenCalled();
  prepare();const edit=hold("ask");
  act(()=>{edit();change("edited");change("fixture only two marked words");});
  expect(find("panel")).toBeNull();expect(wire).not.toHaveBeenCalled();
  prepare();const close=hold("ask");
  act(()=>{close();click("close");close();});expect(find("panel")).toBeNull();expect(wire).not.toHaveBeenCalled();
});
test("choice edit requires fresh review; pending reply aborts on edit and on legacy Send",async()=>{
  const {wire,legacy}=await mockApp("en");
  prepare();const old=hold("ask");choose("conversation","unknown");act(old);
  expect(find("preview")).toBeNull();expect(wire).not.toHaveBeenCalled();
  choose("conversation","yes");click("review");
  let deliver!:(value:Response)=>void;
  wire.mockImplementationOnce(()=>new Promise<Response>(resolve=>{deliver=resolve;}));
  click("ask");
  const signal=wire.mock.calls[0][1].signal!;
  expect(signal.aborted).toBe(false);
  choose("observation","no");
  expect(signal.aborted).toBe(true);
  await act(async()=>deliver(res(fixture.cases[0])));
  expect(find("result")).toBeNull();
  reviewFixturePersonalContext();
  change("Fictional text for normal send");prepare();
  const queued=hold("ask");
  act(()=>{queued();fireEvent.click(screen.getByTestId("cofounder-send-btn"));});
  await waitFor(()=>expect(legacy).toHaveBeenCalledOnce());
  expect(wire).toHaveBeenCalledTimes(1);
});
test("switching from v2 to explicit v1 closes v2; an invalid terminal never falls back",async()=>{
  const {wire,legacy}=await mockApp("en");
  prepare();const old=hold("ask");
  act(()=>{old();fireEvent.click(screen.getByTestId("reviewed-intent-open"));});
  expect(find("panel")).toBeNull();expect(wire).not.toHaveBeenCalled();
  prepare();
  const id="turn_"+"1".repeat(32);
  const v1="id: "+id+":1\nevent: final_turn\ndata: "+JSON.stringify({version:1,turn_id:id,seq:1,type:"final_turn",
    payload:{reviewed_intent_result:{version:1,intent:"critique",status:"one_check",next_check:"ask_buyer_alternative",
      evidence:"noneAdmitted",action_authorized:false}}})+"\n\n";
  wire.mockResolvedValueOnce(new Response(v1,{headers:{"Content-Type":"text/event-stream"}}));
  click("ask");
  expect(await screen.findByTestId("reviewed-critique-unavailable")).toBeVisible();
  expect(find("result")).toBeNull();expect(legacy).not.toHaveBeenCalled();expect(wire).toHaveBeenCalledOnce();
});
