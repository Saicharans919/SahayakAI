import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import wire from "./ventureSelectionWire.fixture.json";
type Locale="en"|"te"|"hi";
type Case=typeof wire.cases[number];
type Step={fixture:Case;reply?:(signal:AbortSignal)=>Promise<Response>|Response};
const fixture=(name:string)=>{const value=wire.cases.find(c=>c.case===name);if(!value)throw Error("Missing registered fixture");return value;};
const reply=(body:string,status=200)=>new Response(body,{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const step=(name:string,override?:Step["reply"]):Step=>({fixture:fixture(name),reply:override});
const q=(name:string)=>screen.getByTestId("venture-context-"+name);
const find=(name:string)=>screen.queryByTestId("venture-context-"+name);
const click=(name:string)=>fireEvent.click(q(name));
const wait=(name:string)=>screen.findByTestId("venture-context-"+name,{},{timeout:8000});
function retained(name:string):()=>void{
  const node=q(name),key=Object.keys(node).find(k=>k.startsWith("__reactProps$"));
  const f=key&&Reflect.get(node,key)?.onClick;if(typeof f!=="function")throw Error("No committed handler");return f;
}
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return {resolve,promise};}
const originalUrl=window.location.href;
let owners=0;
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();localStorage.clear();history.replaceState(null,"",originalUrl);});
async function mount(locale:Locale,sequence:Step[],options:{flag?:boolean;signed?:boolean}={}){
  const {flag=true,signed=true}=options;
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_VENTURE_SELECTION_CONTEXT",String(flag));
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
  if(signed&&flag) await wait("open");
  const money=screen.getByTestId("home-business-budget").textContent;
  const storage=vi.spyOn(Storage.prototype,"setItem");
  function quiet(){
    expect(stream).not.toHaveBeenCalled();expect(apply).not.toHaveBeenCalled();expect(voice).not.toHaveBeenCalled();
    expect(storage).not.toHaveBeenCalled();expect(screen.getByTestId("home-business-budget").textContent).toBe(money);
    expect(screen.queryByTestId("approved-business-plan-card")).toBeNull();
  }
  return {requests,fetcher,quiet,apiClient};
}
async function select(index=0){
  click("open");await wait("choice-0");expect(q("confirm-issue")).toBeDisabled();
  click("choice-"+index);expect(q("confirm-issue")).toBeEnabled();
}
async function recorded(){
  await select();click("confirm-issue");await wait("receipt");
  expect(q("receipt")).toHaveAttribute("data-state","active");
}
const hide=()=>screen.getByTestId("header-privacy-toggle") as HTMLButtonElement;
const tab=(id:string)=>screen.getByTestId("biz-tab-"+id) as HTMLButtonElement;

test.each(["en","te","hi"] as const)("registered %s wire: deliberate select, read and end only exact visit",async locale=>{
  const {requests,quiet}=await mount(locale,[step("catalogue-ready"),step("issue-recorded"),step("read-observed"),step("revoke-recorded")]);
  expect(requests).toHaveLength(0);await select();expect(requests).toHaveLength(1);
  expect(q("choice-0")).toHaveTextContent("00000000…00000002");
  expect(q("choice-0")).not.toHaveTextContent("00000000-0000-0000-0000-000000000002");
  click("confirm-issue");await wait("receipt");expect(requests).toHaveLength(2);
  expect(q("receipt")).toHaveAttribute("data-state","active");
  click("read");await waitFor(()=>expect(requests).toHaveLength(3));await wait("receipt");
  click("request-revoke");expect(requests).toHaveLength(3);click("cancel-revoke");
  click("request-revoke");expect(requests).toHaveLength(3);click("confirm-revoke");
  await waitFor(()=>expect(q("receipt")).toHaveAttribute("data-state","revoked"));
  expect(requests).toHaveLength(4);expect(find("read")).toBeNull();expect(find("request-revoke")).toBeNull();quiet();
});
test.each([{flag:false,signed:true},{flag:true,signed:false}])("no scoped entry for %j",async options=>{
  const {fetcher}=await mount("en",[],options);expect(find("panel")).toBeNull();expect(fetcher).not.toHaveBeenCalled();
});
test.each([["catalogue-empty-other-synthetic-owner","empty"],["catalogue-disabled","held"]])("registered %s has no selectable business",async(name,result)=>{
  const {requests,quiet}=await mount("en",[step(name)]);click("open");await wait(result);
  expect(find("choice-0")).toBeNull();expect(find("confirm-issue")).toBeNull();expect(requests).toHaveLength(1);quiet();
});
test("unknown registered issue result stays held across privacy, tab and navigation",async()=>{
  const {requests}=await mount("en",[step("catalogue-ready"),step("issue-unknown-completion")]);
  await select(1);click("confirm-issue");await wait("unknown");expect(find("open")).toBeNull();expect(requests).toHaveLength(2);
  act(()=>{hide().click();hide().click();});await wait("unknown");
  fireEvent.click(tab("profit"));expect(find("panel")).toBeNull();fireEvent.click(tab("plan"));await wait("unknown");
  fireEvent.click(screen.getByTestId("nav-cofounder"));await screen.findByTestId("cofounder-composer");
  fireEvent.click(screen.getByTestId("nav-business"));await wait("unknown");
  expect(find("open")).toBeNull();expect(find("confirm-issue")).toBeNull();expect(requests).toHaveLength(2);
});
test("same authenticated owner practice on/off remount cannot clear an unknown selection",async()=>{
  const {requests,apiClient}=await mount("en",[step("catalogue-ready"),step("issue-unknown-completion")]);
  await select(1);click("confirm-issue");await wait("unknown");
  const token=localStorage.getItem("sahayak_auth_token"),meCalls=vi.mocked(apiClient.getMe).mock.calls.length;
  fireEvent.click(screen.getByTestId("header-settings-btn"));await screen.findByTestId("preferences-screen");
  fireEvent.click(screen.getByTestId("practice-toggle"));await screen.findByTestId("practice-banner");
  fireEvent.click(screen.getByTestId("nav-business"));await screen.findByTestId("my-business-view");
  expect(find("panel")).toBeNull();
  fireEvent.click(screen.getByTestId("header-settings-btn"));await screen.findByTestId("preferences-screen");
  fireEvent.click(screen.getByTestId("practice-toggle"));await waitFor(()=>expect(screen.queryByTestId("practice-banner")).toBeNull());
  fireEvent.click(screen.getByTestId("nav-business"));await wait("unknown");
  expect(find("open")).toBeNull();expect(requests).toHaveLength(2);
  expect(localStorage.getItem("sahayak_auth_token")).toBe(token);
  expect(vi.mocked(apiClient.getMe).mock.calls.length).toBe(meCalls);
});
test("retained A to B to A confirmation has no current review authority",async()=>{
  const {requests}=await mount("en",[step("catalogue-ready"),step("issue-recorded")]);
  await select();const old=retained("confirm-issue");
  click("choice-1");click("choice-0");act(()=>old());expect(requests).toHaveLength(1);
  click("confirm-issue");await wait("receipt");expect(requests).toHaveLength(2);
});
test("coalesced Hide/reveal before stale confirmation and a fresh deliberate visit",async()=>{
  const {requests}=await mount("en",[step("catalogue-ready"),step("catalogue-ready"),step("issue-recorded")]);
  await select();const old=retained("confirm-issue");
  act(()=>{hide().click();hide().click();old();});await wait("open");
  expect(requests).toHaveLength(1);await select();click("confirm-issue");await wait("receipt");expect(requests).toHaveLength(3);
});
test("late acknowledged issue after privacy retirement cannot display receipt or retry",async()=>{
  const pending=deferred<Response>();
  const {requests}=await mount("en",[step("catalogue-ready"),step("issue-recorded",()=>pending.promise)]);
  await select();click("confirm-issue");await waitFor(()=>expect(requests).toHaveLength(2));
  act(()=>{hide().click();hide().click();});await wait("unknown");expect(requests[1].signal.aborted).toBe(true);
  await act(async()=>pending.resolve(reply(fixture("issue-recorded").response.body)));
  expect(find("receipt")).toBeNull();expect(find("open")).toBeNull();expect(requests).toHaveLength(2);
});
test("tab retirement before captured confirmation aborts review, not another selection",async()=>{
  const {requests}=await mount("en",[step("catalogue-ready")]);await select();const old=retained("confirm-issue");
  act(()=>{tab("profit").click();old();});expect(requests).toHaveLength(1);
  fireEvent.click(tab("plan"));await wait("open");expect(find("receipt")).toBeNull();
});
test.each([false,true])("batched app route ABA retires queued issue, old click first=%s",async first=>{
  const {requests}=await mount("en",[step("catalogue-ready"),step("catalogue-ready"),step("issue-recorded")]);
  await select();const old=retained("confirm-issue");
  const home=screen.getByTestId("nav-cofounder") as HTMLButtonElement;
  const business=screen.getByTestId("nav-business") as HTMLButtonElement;
  act(()=>{if(first)old();home.click();business.click();if(!first)old();});
  await wait("open");expect(find("unknown")).toBeNull();expect(requests).toHaveLength(1);
  await select();click("confirm-issue");await wait("receipt");expect(requests).toHaveLength(3);
});
test("batched route exit before retained command cannot dispatch or mark unknown",async()=>{
  const {requests}=await mount("en",[step("catalogue-ready")]);await select();const old=retained("confirm-issue");
  const home=screen.getByTestId("nav-cofounder") as HTMLButtonElement;
  act(()=>{home.click();old();});await screen.findByTestId("cofounder-composer");
  expect(requests).toHaveLength(1);fireEvent.click(screen.getByTestId("nav-business"));await wait("open");
  expect(find("unknown")).toBeNull();
});
test("held historical scope read is not a current receipt claim",async()=>{
  const {requests}=await mount("hi",[step("catalogue-ready"),step("issue-recorded"),step("read-other-owner-held")]);
  await recorded();click("read");await waitFor(()=>expect(requests).toHaveLength(3));await wait("receipt");
  expect(q("receipt")).toHaveTextContent("मौजूदा चयन सत्यापित नहीं हो सका");
  expect(find("confirm-revoke")).toBeNull();
});
test("retained ending confirmation after cancellation cannot issue revoke",async()=>{
  const {requests}=await mount("en",[step("catalogue-ready"),step("issue-recorded")]);
  await recorded();click("request-revoke");const old=retained("confirm-revoke");click("cancel-revoke");
  act(()=>old());expect(requests).toHaveLength(2);expect(find("confirm-revoke")).toBeNull();
});
test("ambiguous catalogue response cannot create choices",async()=>{
  const body=fixture("catalogue-ready").response.body;
  const {requests}=await mount("en",[step("catalogue-ready",()=>reply(body.replace('"status":"ready"','"status":"held","sta\\u0074us":"ready"')))]);
  click("open");await wait("held");expect(find("choice-0")).toBeNull();expect(requests).toHaveLength(1);
});
test("mismatched issue receipt is an unknown completion, not a successful selection",async()=>{
  const body=fixture("issue-recorded").response.body.replace("00000000-0000-0000-0000-000000000002","00000000-0000-0000-0000-000000000003");
  const {requests}=await mount("en",[step("catalogue-ready"),step("issue-recorded",()=>reply(body))]);
  await select();click("confirm-issue");await wait("unknown");expect(find("receipt")).toBeNull();expect(requests).toHaveLength(2);
});
test("ambiguous lost revoke acknowledgment holds rather than recreating a visit",async()=>{
  const {requests}=await mount("en",[step("catalogue-ready"),step("issue-recorded"),step("revoke-recorded",()=>{throw Error("Synthetic lost ACK");})]);
  await recorded();click("request-revoke");click("confirm-revoke");await wait("unknown");
  expect(find("open")).toBeNull();expect(find("receipt")).toBeNull();expect(requests).toHaveLength(3);
});
test("closed malformed command request fields never reach fetch",async()=>{
  const {apiClient,fetcher}=await mount("en",[]);
  const scope=(fixture("read-observed").request as {scope:{venture_id:string;selection_id:string;version:1}}).scope;
  await expect(apiClient.issueVentureSelection({venture_id:scope.venture_id,confirmed:false} as never,"synthetic-venture-wire-only")).rejects.toThrow();
  await expect(apiClient.revokeVentureSelection({scope:{...scope,version:2},confirmed:true},"synthetic-venture-wire-only")).rejects.toThrow();
  await expect(apiClient.readVentureSelection({scope,owner_id:"forbidden"} as never,"synthetic-venture-wire-only")).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
