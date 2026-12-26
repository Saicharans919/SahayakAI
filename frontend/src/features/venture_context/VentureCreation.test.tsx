import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import wire from "./ventureCreationWire.fixture.json";
// @ts-expect-error Node's real WebCrypto exists in the Vitest harness, not the browser TS type package.
import {webcrypto} from "node:crypto";
type Locale="en"|"te"|"hi";
type Case=typeof wire.cases[number];
type Step={fixture:Case;reply?:(signal:AbortSignal)=>Promise<Response>|Response};
const fixture=(name:string)=>{const value=wire.cases.find(c=>c.name===name);if(!value)throw Error("Missing registered fixture");return value;};
const reply=(body:string,status=200)=>new Response(body,{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const step=(name:string,override?:Step["reply"]):Step=>({fixture:fixture(name),reply:override});
const q=(name:string)=>screen.getByTestId("venture-creation-"+name);
const find=(name:string)=>screen.queryByTestId("venture-creation-"+name);
const click=(name:string)=>fireEvent.click(q(name));
const wait=(name:string)=>screen.findByTestId("venture-creation-"+name,{},{timeout:8000});
function retained(name:string):()=>void{
  const node=q(name),key=Object.keys(node).find(k=>k.startsWith("__reactProps$"));
  const f=key&&Reflect.get(node,key)?.onClick;if(typeof f!=="function")throw Error("No committed handler");return f;
}
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return {resolve,promise};}
const originalUrl=window.location.href;
let owners=0;
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();localStorage.clear();history.replaceState(null,"",originalUrl);});
async function mount(locale:Locale,sequence:Step[],options:{flag?:boolean;selection?:boolean;signed?:boolean}={}){
  const {flag=true,selection=true,signed=true}=options;
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_VENTURE_SELECTION_CONTEXT",String(selection));
  vi.stubEnv("VITE_ENABLE_VENTURE_CREATION",String(flag));
  vi.stubGlobal("crypto",webcrypto);
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS","false");vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY","false");
  vi.stubEnv("VITE_ENABLE_COFOUNDER_LOCAL_CONTEXT_REVIEW","false");
  vi.stubEnv("VITE_ENABLE_QA_INSPECTOR","false");
  history.replaceState(null,"","/");
  if(signed)localStorage.setItem("sahayak_auth_token","synthetic-venture-wire-only");
  const requests:{method:string;path:string;body:unknown;signal:AbortSignal}[]=[];
  const denied=()=>{throw Error("Synthetic venture wire only; no external actions");};
  const fetcher=vi.fn(async(url:unknown,init:RequestInit)=>{
    const expected=sequence[requests.length];
    if(!expected)throw Error("Unexpected request, no fetch allowed");
    const c=expected.fixture;
    expect(String(url)).toBe("http://127.0.0.1:8000"+c.path);
    expect(init.method).toBe(c.method);
    const h=new Headers(init.headers);
    expect(h.get("authorization")).toBe("Bearer synthetic-venture-wire-only");
    expect([...h.keys()].sort()).toEqual(c.method==="GET"?["authorization"]:["authorization","content-type"]);
    expect(init.credentials).toBe("omit");expect(init.redirect).toBe("error");expect(init.cache).toBe("no-store");
    const body=c.method==="GET"?null:JSON.parse(String(init.body));
    if(c.method==="GET")expect(init.body).toBeUndefined();
    expect(body).toEqual(c.request);
    requests.push({method:c.method,path:c.path,body,signal:init.signal!});
    return expected.reply?await expected.reply(init.signal!):reply(c.response.body,c.response.status);
  });
  vi.stubGlobal("fetch",fetcher);vi.stubGlobal("WebSocket",vi.fn(denied));vi.stubGlobal("Worker",vi.fn(denied));
  vi.stubGlobal("indexedDB",{open:vi.fn(denied)});vi.spyOn(XMLHttpRequest.prototype,"open").mockImplementation(denied);
  const {apiClient}=await import("../../api/client");
  vi.spyOn(apiClient,"getBootstrap").mockRejectedValue(Error("No bootstrap fixture"));
  vi.spyOn(apiClient,"getMe").mockResolvedValue({id:"venture-fixture-"+(++owners),display_name:"Fictional",preferred_language:locale+"-IN",has_pin:false,inactivity_timeout_sec:300} as never);
  vi.spyOn(apiClient,"getBusinessProfile").mockResolvedValue({business_category:"custom",entry_mode:"start_new",unit_label:"piece",offering_name:"Fictional repair",daily_hours:"1",status:"confirmed",skills:[],equipment:[],economic_archetype:"make_to_order",offer_card_type:"catalogue",requires_fssai:false,version:1} as never);
  vi.spyOn(apiClient,"getCapitalFirewall").mockRejectedValue(Error("No saved figures"));
  vi.spyOn(apiClient,"listConsents").mockResolvedValue({dpdp_notice:"Fixture",consents:[]});
  vi.spyOn(apiClient,"listFinancialScenarios").mockResolvedValue([]);
  const stream=vi.spyOn(apiClient,"coFounderStream").mockImplementation(denied);
  const apply=vi.spyOn(apiClient,"coFounderApply").mockImplementation(denied);
  const voice=vi.spyOn(apiClient,"coFounderVoiceStream").mockImplementation(denied);
  const {App}=await import("../../App");render(<App initialLanguage={locale}/>);
  await screen.findByTestId("cofounder-composer",{},{timeout:8000});
  fireEvent.click(await screen.findByTestId("nav-business"));
  await screen.findByTestId("my-business-view");
  if(signed&&selection&&flag) await wait("open");
  const money=screen.getByTestId("home-business-budget").textContent;
  const storage=vi.spyOn(Storage.prototype,"setItem");
  function quiet(){
    expect(stream).not.toHaveBeenCalled();expect(apply).not.toHaveBeenCalled();expect(voice).not.toHaveBeenCalled();
    expect(storage).not.toHaveBeenCalled();expect(screen.getByTestId("home-business-budget").textContent).toBe(money);
    expect(screen.queryByTestId("approved-business-plan-card")).toBeNull();
  }
  return {requests,fetcher,quiet,apiClient};
}

const label=(locale:Locale)=>fixture(locale+"-preview").request!.label!;
const hide=()=>screen.getByTestId("header-privacy-toggle") as HTMLButtonElement;
const tab=(id:string)=>screen.getByTestId("biz-tab-"+id) as HTMLButtonElement;
const vq=(id:string)=>screen.getByTestId("venture-context-"+id);
const vfind=(id:string)=>screen.queryByTestId("venture-context-"+id);
async function prepare(locale:Locale){
  click("open");expect(q("label")).toHaveValue("");
  expect(q("preview")).toBeDisabled();
  fireEvent.change(q("label"),{target:{value:label(locale)}});
  click("preview");await wait("review-name");
  expect(q("review-name")).toHaveTextContent(label(locale));
}
async function create(locale:Locale){
  await prepare(locale);click("confirm");await wait(locale==="hi"?"unknown":"receipt");
}
test.each(["en","te"] as const)("actual registered %s preview and explicit confirm; no implicit selection/records",async locale=>{
  const {requests,quiet}=await mount(locale,[step(locale+"-preview"),step(locale+"-confirm"),step(locale+"-named-catalogue")]);
  expect(requests).toHaveLength(0);
  await prepare(locale);expect(requests).toHaveLength(1);
  expect(vfind("confirm-issue")).toBeNull();expect(find("receipt")).toBeNull();
  click("confirm");await wait("receipt");expect(requests).toHaveLength(2);
  expect(q("receipt")).toHaveTextContent(label(locale));
  const created=JSON.parse(fixture(locale+"-confirm").response.body).receipt;
  expect(q("receipt")).not.toHaveTextContent(created.venture_id);
  expect(q("receipt")).not.toHaveTextContent(created.creation_id);
  expect(vfind("receipt")).toBeNull();
  fireEvent.click(vq("open"));await screen.findByTestId("venture-context-choice-0");
  const labels=[vq("choice-0").textContent,vq("choice-1").textContent];
  expect(labels.some(s=>s?.includes(label(locale)))).toBe(true);
  expect(vq("confirm-issue")).toBeDisabled();expect(requests).toHaveLength(3);
  const index=labels.findIndex(s=>s?.includes(label(locale)));
  fireEvent.click(vq("choice-"+index));expect(vq("confirm-issue")).toBeEnabled();
  expect(requests).toHaveLength(3);quiet();
});
test.each([{flag:false},{selection:false},{signed:false}])("creation never opens with missing gate %j",async options=>{
  const {fetcher}=await mount("en",[],options);
  expect(find("panel")).toBeNull();expect(fetcher).not.toHaveBeenCalled();
});
test("legacy references remain unnamed; empty catalogue has no inferred business",async()=>{
  const {requests,quiet}=await mount("en",[step("en-legacy-catalogue"),step("en-empty-catalogue")]);
  fireEvent.click(vq("open"));await screen.findByTestId("venture-context-choice-0");
  expect(vq("choice-0")).toHaveTextContent("Unnamed reference");
  expect(vq("choice-0")).not.toHaveTextContent("Fictional repair");
  fireEvent.click(vq("close"));fireEvent.click(vq("open"));await screen.findByTestId("venture-context-empty");
  expect(vfind("confirm-issue")).toBeNull();expect(find("open")).not.toBeNull();
  expect(requests).toHaveLength(2);quiet();
});
test("disabled named catalogue stays held, no automatic ID-only fallback",async()=>{
  const {requests}=await mount("en",[step("disabled-catalogue")]);
  fireEvent.click(vq("open"));await screen.findByTestId("venture-context-held");
  expect(vfind("choice-0")).toBeNull();expect(requests).toHaveLength(1);
});
test("exact Hindi unknown survives Hide, Plan navigation, Practice ABA; held and mismatched status do not clear; exact status does",async()=>{
  const wrong=JSON.parse(fixture("hi-status").response.body);wrong.receipt.label="Different craft";
  const {requests,apiClient}=await mount("hi",[step("hi-preview"),step("hi-confirm"),step("hi-foreign-status"),
    step("hi-status",()=>reply(JSON.stringify(wrong))),step("hi-status")]);
  await create("hi");expect(q("unknown")).not.toHaveTextContent(label("hi"));
  expect(find("open")).toBeNull();
  act(()=>{hide().click();hide().click();});await wait("unknown");
  fireEvent.click(tab("profit"));fireEvent.click(tab("plan"));await wait("unknown");
  const token=localStorage.getItem("sahayak_auth_token"),meCalls=vi.mocked(apiClient.getMe).mock.calls.length;
  fireEvent.click(screen.getByTestId("header-settings-btn"));await screen.findByTestId("preferences-screen");
  fireEvent.click(screen.getByTestId("practice-toggle"));await screen.findByTestId("practice-banner");
  fireEvent.click(screen.getByTestId("nav-business"));await screen.findByTestId("my-business-view");expect(find("panel")).toBeNull();
  fireEvent.click(screen.getByTestId("header-settings-btn"));await screen.findByTestId("preferences-screen");
  fireEvent.click(screen.getByTestId("practice-toggle"));await waitFor(()=>expect(screen.queryByTestId("practice-banner")).toBeNull());
  fireEvent.click(screen.getByTestId("nav-business"));await wait("unknown");
  expect(localStorage.getItem("sahayak_auth_token")).toBe(token);expect(vi.mocked(apiClient.getMe).mock.calls.length).toBe(meCalls);
  expect(requests).toHaveLength(2);expect(find("open")).toBeNull();
  click("status");await wait("unknown");expect(requests).toHaveLength(3);expect(find("receipt")).toBeNull();
  click("status");await wait("unknown");expect(requests).toHaveLength(4);expect(find("receipt")).toBeNull();
  click("status");await wait("receipt");expect(requests).toHaveLength(5);
  expect(q("receipt")).toHaveTextContent(label("hi"));expect(vfind("receipt")).toBeNull();
  expect(requests.filter(x=>x.path.endsWith("/confirm"))).toHaveLength(1);
});
test("dispatched confirm then native Hide/reveal, late success ignored; explicit exact status only",async()=>{
  const late=deferred<Response>();
  const {requests}=await mount("en",[step("en-preview"),step("en-confirm",()=>late.promise),step("en-status")]);
  await prepare("en");click("confirm");await waitFor(()=>expect(requests).toHaveLength(2));
  act(()=>{hide().click();hide().click();});await wait("unknown");expect(requests[1].signal.aborted).toBe(true);
  await act(async()=>late.resolve(reply(fixture("en-confirm").response.body)));
  expect(find("receipt")).toBeNull();expect(find("open")).toBeNull();expect(q("unknown")).not.toHaveTextContent(label("en"));
  click("status");await wait("receipt");expect(requests).toHaveLength(3);
});
test.each([false,true])("native coalesced Hide before/after captured confirm (%) predispatch has no hold",async first=>{
  const {requests}=await mount("en",[step("en-preview"),step("en-preview"),step("en-confirm")]);
  await prepare("en");const old=retained("confirm");
  act(()=>{if(first)old();hide().click();hide().click();if(!first)old();});
  await wait("open");expect(find("unknown")).toBeNull();expect(requests).toHaveLength(1);
  await create("en");expect(requests).toHaveLength(3);
});
test.each([false,true])("same-batch route ABA retires unstarted confirm (%)",async first=>{
  const {requests}=await mount("en",[step("en-preview"),step("en-preview"),step("en-confirm")]);
  await prepare("en");const old=retained("confirm");
  const home=screen.getByTestId("nav-cofounder") as HTMLButtonElement;
  const business=screen.getByTestId("nav-business") as HTMLButtonElement;
  act(()=>{if(first)old();home.click();business.click();if(!first)old();});
  await wait("open");expect(requests).toHaveLength(1);expect(find("unknown")).toBeNull();
  await create("en");expect(requests).toHaveLength(3);
});
test("retained review after exact label edit/undo cannot create",async()=>{
  const {requests}=await mount("en",[step("en-preview"),step("en-preview"),step("en-confirm")]);
  await prepare("en");const old=retained("confirm");click("edit");
  fireEvent.change(q("label"),{target:{value:"Different"}});
  fireEvent.change(q("label"),{target:{value:label("en")}});click("preview");await wait("review-name");
  act(()=>old());expect(requests).toHaveLength(2);
  click("confirm");await wait("receipt");expect(requests).toHaveLength(3);
});
test("malformed duplicate-key confirm is unknown, not receipt",async()=>{
  const raw=fixture("en-confirm").response.body.replace('"status":"recorded"','"status":"held","sta\\u0074us":"recorded"');
  const {requests}=await mount("en",[step("en-preview"),step("en-confirm",()=>reply(raw)),step("en-status")]);
  await prepare("en");click("confirm");await wait("unknown");expect(find("receipt")).toBeNull();
  click("status");await wait("receipt");expect(requests).toHaveLength(3);
});
test("changed preview label or extra fields cannot obtain confirmation",async()=>{
  const wrong=JSON.parse(fixture("en-preview").response.body);wrong.preview.label="Other";
  const {requests}=await mount("en",[step("en-preview",()=>reply(JSON.stringify(wrong)))]);
  click("open");fireEvent.change(q("label"),{target:{value:label("en")}});click("preview");await wait("held");
  expect(find("confirm")).toBeNull();expect(requests).toHaveLength(1);
});
test("private or malformed label is held before any request, no truncation",async()=>{
  const {requests}=await mount("en",[]);
  click("open");
  for(const invalid of [" private","Business 123456","mail@example.invalid","A".repeat(81),"ABCD0XYZABC shop","\u0c15ABCDE1234Z\u0c15","name\u202e"]){
    fireEvent.change(q("label"),{target:{value:invalid}});
    expect(q("label")).toHaveValue(invalid);expect(q("preview")).toBeDisabled();
  }
  expect(requests).toHaveLength(0);
});
test("strict direct API requests and closed replies: no invalid egress",async()=>{
  const {requests,apiClient}=await mount("en",[]);
  const p=JSON.parse(fixture("en-preview").response.body).preview;
  const bad=[{preview:p,confirmed:false},{preview:{...p,label:"mail@example.invalid"},confirmed:true},
    {preview:{...p,expires_at:p.expires_at.replace("Z","+00:00")},confirmed:true},
    {preview:{...p,review_key:p.review_key.replace(/\.[0-9]+\./,".1.")},confirmed:true},
    {preview:p,confirmed:true,owner_id:"private"}];
  for(const b of bad)await expect(apiClient.confirmVentureCreation(b as never,"synthetic")).rejects.toThrow();
  await expect(apiClient.readVentureCreation({...fixture("en-status").request,labelFingerprint:"private"} as never,"synthetic")).rejects.toThrow();
  await expect(apiClient.previewVentureCreation({label:"A".repeat(81)},"synthetic")).rejects.toThrow();
  expect(requests).toHaveLength(0);
});


// The server-signed expiry identifies a fixed 300-second issuance window.
// Neither receipt confirmation nor recovery can accept a date outside it.
function receiptAt(name:string,fromExpiryMicros:bigint){
  const fixtureCase=fixture(name);
  const req=fixtureCase.request as {review_key?:string;preview?:{review_key:string}};
  const key=req.review_key??req.preview?.review_key;
  if(!key)throw Error("Missing synthetic review key");
  const expiry=BigInt(key.split(".")[1]);
  const epoch=expiry+fromExpiryMicros;
  const base=new Date(Number(epoch/1000n)).toISOString().slice(0,19);
  const micros=String(epoch%1000000n).padStart(6,"0");
  const stamp=base+(micros==="000000"?"":"."+micros)+"Z";
  const value=JSON.parse(fixtureCase.response.body);
  value.receipt.created_at=stamp;
  return reply(JSON.stringify(value));
}
const temporalCases=[
  {delta:-300000001n,valid:false,name:"before issuance by one microsecond"},
  {delta:-300000000n,valid:true,name:"exact issuance"},
  {delta:-1n,valid:true,name:"before expiry by one microsecond"},
  {delta:0n,valid:false,name:"exact expiry"},
];
test.each(temporalCases)("confirm chronology $name",async({delta,valid})=>{
  const {requests}=await mount("en",[step("en-preview"),step("en-confirm",()=>receiptAt("en-confirm",delta))]);
  await prepare("en");click("confirm");await wait(valid?"receipt":"unknown");
  expect(requests).toHaveLength(2);
  expect(find("receipt")!==null).toBe(valid);
  expect(find("unknown")!==null).toBe(!valid);
});
test.each(temporalCases)("read-only recovery chronology $name",async({delta,valid})=>{
  const {requests}=await mount("hi",[step("hi-preview"),step("hi-confirm"),step("hi-status",()=>receiptAt("hi-status",delta))]);
  await create("hi");
  // Read after expiry according to the device clock: only the historical
  // server timestamp inside the original signed window is authoritative.
  vi.spyOn(Date,"now").mockReturnValue(Date.parse("2099-01-01T00:00:00Z"));
  click("status");await wait(valid?"receipt":"unknown");
  expect(requests).toHaveLength(3);
  expect(find("receipt")!==null).toBe(valid);
  expect(find("unknown")!==null).toBe(!valid);
  if(!valid)expect(find("open")).toBeNull();
});
