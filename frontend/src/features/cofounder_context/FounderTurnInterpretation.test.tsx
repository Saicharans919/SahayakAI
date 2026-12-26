
import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import wire from "./founderTurnInterpretationWire.fixture.json";
type Locale="en"|"te"|"hi";
type Wire={status:number;body:string};
const q=(name:string)=>screen.getByTestId("founder-turn-candidate-"+name);
const find=(name:string)=>screen.queryByTestId("founder-turn-candidate-"+name);
const input=()=>screen.getByTestId("cofounder-text-input") as HTMLInputElement;
const click=(name:string)=>fireEvent.click(q(name));
function change(raw:string){fireEvent.change(input(),{target:{value:raw}});}
function mark(value:string){const start=input().value.indexOf(value);expect(start).toBeGreaterThanOrEqual(0);input().setSelectionRange(start,start+value.length);fireEvent(input(),new Event("select",{bubbles:true}));}
const respond=(x:Wire)=>new Response(x.body,{status:x.status,headers:{"Content-Type":"application/json"}});
function hold<T>(){let resolve!:(x:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return {promise,resolve};}
function retained(name:string):()=>void{
  const n=q(name),k=Object.keys(n).find(x=>x.startsWith("__reactProps$"));
  const f=k&&Reflect.get(n,k)?.onClick;if(typeof f!=="function")throw Error("No committed control");return f;
}
const originalUrl=window.location.href;
let owners=0;
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();localStorage.clear();history.replaceState(null,"",originalUrl);});
async function mount(locale:Locale,{ready=wire.getReady,reply=wire.cases[0].response,flag=true,signed=true,onPost,onGet}:{
  ready?:Wire;reply?:Wire;flag?:boolean;signed?:boolean;onPost?:(signal:AbortSignal)=>Promise<Wire>;onGet?:(signal:AbortSignal)=>Promise<Wire>;
}={}){
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_COFOUNDER_LOCAL_CONTEXT_REVIEW","true");
  vi.stubEnv("VITE_ENABLE_COFOUNDER_FOUNDER_TURN_REVIEW",String(flag));
  vi.stubEnv("VITE_ENABLE_COFOUNDER_REVIEWED_INTENT_STREAM","false");
  vi.stubEnv("VITE_ENABLE_COFOUNDER_REVIEWED_CRITIQUE_V2","false");
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS","false");vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY","false");
  history.replaceState(null,"","/");
  if(signed)localStorage.setItem("sahayak_auth_token","synthetic-interpret-wire-only");
  const requests:{method:string;body:unknown;signal:AbortSignal}[]=[];
  const denied=()=>{throw Error("Synthetic wire only, no external action");};
  const fetcher=vi.fn(async (url:unknown,init:RequestInit)=>{
    expect(String(url)).toBe("http://127.0.0.1:8000"+wire.registeredPath);
    const h=new Headers(init.headers);
    expect(h.get("authorization")).toBe("Bearer synthetic-interpret-wire-only");
    expect([...h.keys()].sort()).toEqual(init.method==="GET"?["authorization"]:["authorization","content-type"]);
    expect(init.credentials).toBe("omit");expect(init.redirect).toBe("error");
    if(init.method==="GET"){
      expect(init.body).toBeUndefined();requests.push({method:"GET",body:null,signal:init.signal!});
      return respond(onGet?await onGet(init.signal!):ready);
    }
    expect(init.method).toBe("POST");
    expect(h.get("content-type")).toBe("application/json");
    const b=JSON.parse(String(init.body));expect(Object.keys(b).sort()).toEqual(["clause","consent","expected"]);
    expect(b.consent).toBe(true);requests.push({method:"POST",body:b,signal:init.signal!});
    return respond(onPost?await onPost(init.signal!):reply);
  });
  vi.stubGlobal("fetch",fetcher);vi.stubGlobal("WebSocket",vi.fn(denied));vi.stubGlobal("Worker",vi.fn(denied));
  vi.stubGlobal("indexedDB",{open:vi.fn(denied)});vi.spyOn(XMLHttpRequest.prototype,"open").mockImplementation(denied);
  const {apiClient}=await import("../../api/client");
  vi.spyOn(apiClient,"getBootstrap").mockRejectedValue(Error("No bootstrap fixture"));
  vi.spyOn(apiClient,"getMe").mockResolvedValue({id:"interpretation-fixture-"+(++owners),display_name:"Fictional",preferred_language:locale+"-IN",has_pin:false,inactivity_timeout_sec:300} as never);
  vi.spyOn(apiClient,"getBusinessProfile").mockResolvedValue({business_category:"custom",entry_mode:"start_new",unit_label:"piece",offering_name:"Fictional repair",daily_hours:"1",status:"confirmed",skills:[],equipment:[],economic_archetype:"make_to_order",offer_card_type:"catalogue",requires_fssai:false,version:1} as never);
  vi.spyOn(apiClient,"getCapitalFirewall").mockRejectedValue(Error("No saved figures"));
  vi.spyOn(apiClient,"listConsents").mockResolvedValue({dpdp_notice:"Fixture",consents:[]});
  const stream=vi.spyOn(apiClient,"coFounderStream").mockImplementation(denied);
  const voice=vi.spyOn(apiClient,"coFounderVoiceStream").mockImplementation(denied),apply=vi.spyOn(apiClient,"coFounderApply").mockImplementation(denied);
  const {App}=await import("../../App");render(<App initialLanguage={locale}/>);
  await screen.findByTestId("cofounder-composer",{},{timeout:8000});
  if(signed)await screen.findByTestId("local-context-open",{},{timeout:8000});
  if(signed&&flag)await screen.findByTestId("founder-turn-candidate-open");
  const storage=vi.spyOn(Storage.prototype,"setItem");
  function quiet(){expect(stream).not.toHaveBeenCalled();expect(voice).not.toHaveBeenCalled();expect(apply).not.toHaveBeenCalled();expect(storage).not.toHaveBeenCalled();}
  return {requests,quiet};
}
async function readyToSend(clause:string,raw=clause){
  change(raw);mark(clause);click("open");
  await screen.findByTestId("founder-turn-candidate-egress",{},{timeout:8000});
  expect(q("selected-clause").textContent).toBe(clause);
  expect(q("descriptor")).toHaveTextContent("gemini-2.5-flash");expect(q("consent-send")).toBeEnabled();
}
test.each(wire.cases.slice(0,3))("actual registered $locale fake wire: exact whole selection, consent, then separate role affirmation",async c=>{
  const clause=c.request.clause;
  const {requests,quiet}=await mount(c.locale as Locale,{reply:c.response});
  change(clause);mark(clause);expect(requests).toHaveLength(0);click("open");
  await screen.findByTestId("founder-turn-candidate-egress",{},{timeout:8000});
  expect(q("selected-clause").textContent).toBe(clause);expect(q("descriptor")).toHaveTextContent("gemini-2.5-flash");
  expect(requests.map(x=>x.method)).toEqual(["GET"]);click("consent-send");
  await screen.findByTestId("founder-turn-candidate-item-0");
  expect(requests.map(x=>x.method)).toEqual(["GET","POST"]);expect(requests[1].body).toEqual(c.request);
  expect(q("suggested-0").textContent).toBe(clause);expect(find("readback-0")).toBeNull();expect(q("review-0")).toBeDisabled();
  fireEvent.change(q("role-0"),{target:{value:"skill"}});fireEvent.change(q("meaning-0"),{target:{value:"ownCurrent"}});click("affirm-0");click("review-0");
  expect(q("literal-0").textContent).toBe(clause);expect(q("readback-0")).toHaveAttribute("data-role","skill");
  expect(input().value).toBe(clause);quiet();
});
test("nonzero raw offset, real provider subspan suggestion remains manually unconfirmed",async()=>{
  const c=wire.cases[3],{requests,quiet}=await mount("en",{reply:c.response});
  const raw="I work at a shop; "+c.request.clause;
  await readyToSend(c.request.clause,raw);click("consent-send");
  await screen.findByTestId("founder-turn-candidate-item-0");
  expect(requests[1].body).toEqual(c.request);expect(q("suggested-0").textContent).toBe("sew");
  expect(q("role-0")).toBeDisabled();expect(find("readback-0")).toBeNull();
  mark("sew");expect(find("panel")).toBeNull();expect(requests).toHaveLength(2);quiet();
});
test("shipped manual, no provider available; no POST or selected text egress",async()=>{
  const {requests,quiet}=await mount("en",{ready:wire.getManual});
  change(wire.cases[0].request.clause);mark(input().value);click("open");
  await screen.findByTestId("founder-turn-candidate-manual");
  expect(requests.map(x=>x.method)).toEqual(["GET"]);expect(find("consent-send")).toBeNull();
  expect(screen.getByTestId("local-context-open")).toBeVisible();quiet();
});
test("descriptor drift/manual on POST does not suggest or apply anything",async()=>{
  const {requests,quiet}=await mount("en",{reply:wire.postManual.response});
  await readyToSend(wire.cases[0].request.clause);click("consent-send");
  await screen.findByTestId("founder-turn-candidate-manual");expect(requests.map(x=>x.method)).toEqual(["GET","POST"]);
  expect(find("item-0")).toBeNull();expect(screen.getByTestId("local-context-open")).toBeVisible();quiet();
});
test.each([
 ["My work has PAN ABCDE1234Z. I stitch bags","I stitch bags"],
 ["Buyer said ₹50","Buyer said ₹50"],
 ["My budget is − ₹18.25","My budget is − ₹18.25"],
 ["I have -₹12.50","I have -₹12.50"],
 ["I do not have ₹50","₹50"],
 ["I stitch bags","stitch bags"],
])("unsafe or clipped local selection never sends request",async(raw,clause)=>{
  const {requests,quiet}=await mount("en");change(raw);mark(clause);click("open");
  await screen.findByTestId("founder-turn-candidate-manual");expect(requests).toHaveLength(0);expect(find("selected-clause")).toBeNull();quiet();
});
test.each([
 {status:200,body:'{"status":"ready","status":"manual"}'},
 {status:200,body:'{"status":"ready","descriptor":{"provider":"gemini","model":"gemini-2.5-flash","purpose":"founder_turn_interpretation_v1","revision":1,"extra":true}}'},
 {status:503,body:'{"detail":"synthetic"}'}
])("invalid readiness held locally, no POST",async ready=>{
  const {requests}=await mount("en",{ready});change(wire.cases[0].request.clause);mark(input().value);click("open");
  await screen.findByTestId("founder-turn-candidate-manual");expect(requests.map(x=>x.method)).toEqual(["GET"]);expect(find("consent-send")).toBeNull();
});
test("malformed candidate literal/data injection is manual, not displayed",async()=>{
  const c=JSON.parse(wire.cases[0].response.body);
  c.candidate.claims[0].literal="Synthetic injected text must never appear";
  const {requests,quiet}=await mount("en",{reply:{status:200,body:JSON.stringify(c)}});
  await readyToSend(wire.cases[0].request.clause);click("consent-send");
  await screen.findByTestId("founder-turn-candidate-manual");expect(requests).toHaveLength(2);
  expect(q("panel")).not.toHaveTextContent("Synthetic injected text");expect(find("item-0")).toBeNull();quiet();
});
test("bare stock unit claim cannot become money even from malformed synthetic candidate",async()=>{
  const clause="I have 12.50 units";
  const c=JSON.parse(wire.cases[0].response.body);
  c.candidate.claims=[{kind:"money",role:"budget_cap",status:"current",span:{start:7,end:12},value:{paise:"1250"},replaces:null}];
  const {requests,quiet}=await mount("en",{reply:{status:200,body:JSON.stringify(c)}});
  await readyToSend(clause);click("consent-send");
  await waitFor(()=>expect(find("pending")).toBeNull());expect(requests).toHaveLength(2);
  expect(find("item-0")).toBeNull();expect(find("value-0")).toBeNull();quiet();
});
test("ABA selection retires readiness and retained consent before dispatch",async()=>{
  const {requests,quiet}=await mount("en");const clause=wire.cases[0].request.clause;
  await readyToSend(clause);const old=retained("consent-send");
  act(()=>{mark("bags");mark(clause);old();});
  expect(find("panel")).toBeNull();expect(requests.map(x=>x.method)).toEqual(["GET"]);quiet();
});
test("same-batch header Hide→Reveal retires queued consent before dispatch",async()=>{
  const {requests,quiet}=await mount("en");await readyToSend(wire.cases[0].request.clause);
  const old=retained("consent-send"),h=screen.getByTestId("header-privacy-toggle") as HTMLButtonElement;
  act(()=>{old();h.click();h.click();});
  expect(find("panel")).toBeNull();expect(requests.map(x=>x.method)).toEqual(["GET"]);quiet();
});
test("late GET after close or selection change cannot reveal a readback",async()=>{
  const delayed=hold<Wire>(),{requests,quiet}=await mount("en",{onGet:()=>delayed.promise});
  change(wire.cases[0].request.clause);mark(input().value);click("open");await waitFor(()=>expect(requests).toHaveLength(1));
  click("close");expect(requests[0].signal.aborted).toBe(true);
  await act(async()=>delayed.resolve(wire.getReady));
  expect(find("panel")).toBeNull();expect(requests).toHaveLength(1);quiet();
});
test("late POST after native header Hide→Reveal is aborted; no local authority",async()=>{
  const delayed=hold<Wire>(),{requests,quiet}=await mount("en",{onPost:()=>delayed.promise});
  await readyToSend(wire.cases[0].request.clause);click("consent-send");
  await waitFor(()=>expect(requests).toHaveLength(2));
  const h=screen.getByTestId("header-privacy-toggle") as HTMLButtonElement;act(()=>{h.click();h.click();});
  expect(requests[1].signal.aborted).toBe(true);await act(async()=>delayed.resolve(wire.cases[0].response));
  expect(find("panel")).toBeNull();expect(find("readback-0")).toBeNull();quiet();
});
test("default flag off and guest preserve existing manual surface without egress",async()=>{
  const {requests}=await mount("en",{flag:false});expect(find("open")).toBeNull();expect(screen.getByTestId("local-context-open")).toBeVisible();expect(requests).toHaveLength(0);
});
