import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import wire from "./ventureExpenseWire.fixture.json";
// @ts-expect-error Node's real WebCrypto exists in the Vitest harness, not the browser TS type package.
import {webcrypto} from "node:crypto";
type Locale="en"|"te"|"hi";
type Case=typeof wire.cases[number]["calls"][number];
type Step={fixture:Case;reply?:(signal:AbortSignal)=>Promise<Response>|Response};
const fixture=(name:string)=>{const [group,stage]=name.split(":");const value=wire.cases.find(c=>c.case===group)?.calls.find(c=>c.step===stage);
  if(!value)throw Error("Missing registered fixture");return value;};
const reply=(body:string,status=200)=>new Response(body,{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const step=(name:string,override?:Step["reply"]):Step=>({fixture:fixture(name),reply:override});
const q=(name:string)=>screen.getByTestId("venture-expense-"+name);
const find=(name:string)=>screen.queryByTestId("venture-expense-"+name);
const click=(name:string)=>fireEvent.click(q(name));
const wait=(name:string)=>screen.findByTestId("venture-expense-"+name,{},{timeout:8000});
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
  vi.stubEnv("VITE_ENABLE_VENTURE_CREATION","false");
  vi.stubEnv("VITE_ENABLE_VENTURE_EXPENSE",String(flag));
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
    return expected.reply?await expected.reply(init.signal!):reply(c.response_body_utf8,c.status_code);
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
  if(signed&&selection) await screen.findByTestId("venture-context-open",{},{timeout:8000});
  const money=screen.getByTestId("home-business-budget").textContent;
  const storage=vi.spyOn(Storage.prototype,"setItem");
  function quiet(){
    expect(stream).not.toHaveBeenCalled();expect(apply).not.toHaveBeenCalled();expect(voice).not.toHaveBeenCalled();
    expect(storage).not.toHaveBeenCalled();expect(screen.getByTestId("home-business-budget").textContent).toBe(money);
    expect(screen.queryByTestId("approved-business-plan-card")).toBeNull();
  }
  return {requests,fetcher,quiet,apiClient};
}


const vq=(id:string)=>screen.getByTestId("venture-context-"+id);
const vclick=(id:string)=>fireEvent.click(vq(id));
const hide=()=>screen.getByTestId("header-privacy-toggle") as HTMLButtonElement;
const group=(name:string)=>["catalogue","issue","observe_visit"].map(s=>step(name+":"+s));
const body=(name:string)=>fixture(name+":preview").request as {scope:{venture_id:string;selection_id:string;version:1};revision:number;amount:string;item:string;note:null;counterparty:null};
const nativeNumber=(amount:string,locale:Locale)=>Array.from(amount,c=>/^[0-9]$/.test(c)&&locale!=="en"?
  String.fromCodePoint((locale==="te"?0xc66:0x966)+Number(c)):c).join("");
async function observe(name:string,openExpected=true){
  vclick("open");await screen.findByTestId("venture-context-choice-0");
  const cat=JSON.parse(fixture(name+":catalogue").response_body_utf8).venture_ids as string[];
  const selected=(fixture(name+":issue").request as {venture_id:string}).venture_id;
  const index=cat.indexOf(selected);expect(index).toBeGreaterThanOrEqual(0);
  vclick("choice-"+index);vclick("confirm-issue");await screen.findByTestId("venture-context-receipt");
  expect(find("open")).toBeNull();
  vclick("read");
  if(openExpected)await wait("open");else await screen.findByTestId("venture-context-receipt");
}
function fill(name:string,locale:Locale="en"){
  const d=body(name);
  fireEvent.change(q("amount"),{target:{value:nativeNumber(d.amount,locale)}});
  fireEvent.change(q("item"),{target:{value:d.item}});
}
async function prepare(name:string,locale:Locale="en"){
  click("open");
  for(const field of ["amount","item","note","counterparty"])expect(q(field)).toHaveValue("");
  expect(q("preview")).toBeDisabled();fill(name,locale);click("preview");
  await wait("review");expect(q("review")).toHaveTextContent("₹"+body(name).amount);
  expect(q("review")).toHaveTextContent(body(name).item);
}
async function unknownVisible(name="unknown"){
  await observe(name);await prepare(name);click("confirm");await wait("unknown");
}
test.each(["en","te","hi"] as const)("registered localized %s observed visit -> deliberate review -> record only exact expense",async locale=>{
  const {requests,quiet}=await mount(locale,[...group(locale),step(locale+":preview"),step(locale+":commit")]);
  expect(requests).toHaveLength(0);expect(find("panel")).toBeNull();
  await observe(locale);expect(requests).toHaveLength(3);
  await prepare(locale,locale);expect(requests).toHaveLength(4);
  expect(requests[3].body).toEqual(body(locale));expect(find("receipt")).toBeNull();
  expect(q("owner-cap")).toBeVisible();
  click("confirm");await wait("receipt");expect(requests).toHaveLength(5);
  expect(q("receipt")).toHaveTextContent("₹19.25");
  const r=JSON.parse(fixture(locale+":commit").response_body_utf8).receipt;
  expect(q("receipt")).not.toHaveTextContent(r.transaction_id);
  expect(q("receipt")).not.toHaveTextContent(r.operation_id);
  expect(find("status")).toBeNull();quiet();
});
test("cap warning is owner comparison only, and confirmation remains deliberate",async()=>{
  const {requests,quiet}=await mount("en",[...group("warning"),step("warning:preview"),step("warning:commit")]);
  await observe("warning");await prepare("warning");
  const budget=JSON.parse(fixture("warning:preview").response_body_utf8).owner_budget;
  expect(q("owner-cap")).toHaveTextContent("not this business's budget, available cash, or permission to spend");
  expect(q("owner-cap")).toHaveTextContent("₹"+budget.over_limit_by);
  expect(requests).toHaveLength(4);
  click("confirm");await wait("receipt");expect(requests).toHaveLength(5);quiet();
});
test("held preview does not permit a confirmation or a substitute expense",async()=>{
  const {requests}=await mount("en",[...group("held"),step("held:preview")]);
  await observe("held");click("open");fill("held");click("preview");await wait("held");
  expect(find("confirm")).toBeNull();expect(find("receipt")).toBeNull();expect(requests).toHaveLength(4);
});
test("flag off even after observed matching selection",async()=>{
  const {requests}=await mount("en",group("en"),{flag:false});
  await observe("en",false);expect(find("panel")).toBeNull();expect(requests).toHaveLength(3);
});
test.each([{selection:false},{signed:false}])("no expense rail without selection and owner %j",async options=>{
  const {fetcher}=await mount("en",[],options);expect(find("panel")).toBeNull();expect(fetcher).not.toHaveBeenCalled();
});
test("visible unknown retains exact current review and deliberate status needs no re-entry",async()=>{
  const {requests,quiet}=await mount("en",[...group("unknown"),step("unknown:preview"),step("unknown:commit"),step("unknown:status")]);
  await unknownVisible();expect(q("unknown")).toHaveTextContent(body("unknown").item);
  expect(find("reenter")).toBeNull();expect(find("open")).toBeNull();expect(requests).toHaveLength(5);
  click("status");await wait("receipt");expect(requests).toHaveLength(6);
  expect(q("receipt")).toHaveTextContent("₹19.25");expect(q("owner-cap")).toHaveTextContent("not recalculated");quiet();
});
test("native Hide/reveal clears raw fields but exact proof survives; mismatched re-entry never sends, exact status only",async()=>{
  const {requests}=await mount("en",[...group("unknown"),step("unknown:preview"),step("unknown:commit"),step("unknown:status")]);
  await unknownVisible();act(()=>{hide().click();hide().click();});
  await wait("reenter");expect(q("unknown")).not.toHaveTextContent(body("unknown").item);
  expect(q("unknown")).not.toHaveTextContent("₹19.25");expect(find("amount")).toBeNull();expect(requests).toHaveLength(5);
  click("reenter");for(const k of ["amount","item","note","counterparty"])expect(q(k)).toHaveValue("");
  fill("unknown");fireEvent.change(q("note"),{target:{value:"Different note"}});
  click("status");await wait("mismatch");expect(requests).toHaveLength(5);expect(find("confirm")).toBeNull();
  fireEvent.change(q("note"),{target:{value:""}});
  click("status");await wait("receipt");expect(requests).toHaveLength(6);
  expect(requests.filter(r=>r.path.endsWith("/commit"))).toHaveLength(1);
});
test("same owner Practice ABA retains unknown proof, not private draft or an open command",async()=>{
  const {requests,apiClient}=await mount("en",[...group("unknown"),step("unknown:preview"),step("unknown:commit"),step("unknown:status")]);
  await unknownVisible();
  const token=localStorage.getItem("sahayak_auth_token"),meCalls=vi.mocked(apiClient.getMe).mock.calls.length;
  fireEvent.click(screen.getByTestId("header-settings-btn"));await screen.findByTestId("preferences-screen");
  fireEvent.click(screen.getByTestId("practice-toggle"));await screen.findByTestId("practice-banner");
  fireEvent.click(screen.getByTestId("nav-business"));await screen.findByTestId("my-business-view");expect(find("panel")).toBeNull();
  fireEvent.click(screen.getByTestId("header-settings-btn"));await screen.findByTestId("preferences-screen");
  fireEvent.click(screen.getByTestId("practice-toggle"));await waitFor(()=>expect(screen.queryByTestId("practice-banner")).toBeNull());
  fireEvent.click(screen.getByTestId("nav-business"));await wait("reenter");
  expect(find("open")).toBeNull();expect(q("unknown")).not.toHaveTextContent(body("unknown").item);
  expect(requests).toHaveLength(5);expect(localStorage.getItem("sahayak_auth_token")).toBe(token);
  expect(vi.mocked(apiClient.getMe).mock.calls.length).toBe(meCalls);
  click("reenter");fill("unknown");click("status");await wait("receipt");expect(requests).toHaveLength(6);
});
test("dispatched confirm late response after Hide is never displayed; exact re-entry status recovers",async()=>{
  const pending=deferred<Response>();
  const {requests}=await mount("en",[...group("en"),step("en:preview"),step("en:commit",()=>pending.promise),step("en:status")]);
  await observe("en");await prepare("en");click("confirm");await waitFor(()=>expect(requests).toHaveLength(5));
  act(()=>{hide().click();hide().click();});await wait("reenter");expect(requests[4].signal.aborted).toBe(true);
  await act(async()=>pending.resolve(reply(fixture("en:commit").response_body_utf8)));
  expect(find("receipt")).toBeNull();expect(find("open")).toBeNull();
  click("reenter");fill("en");click("status");await wait("receipt");expect(requests).toHaveLength(6);
});
test.each([false,true])("same-batch Hide before/after retained confirm (%) no predispatch mutation or false hold",async first=>{
  const {requests}=await mount("en",[...group("en"),step("en:preview")]);
  await observe("en");await prepare("en");const old=retained("confirm");
  act(()=>{if(first)old();hide().click();hide().click();if(!first)old();});
  await screen.findByTestId("venture-context-open");
  expect(find("unknown")).toBeNull();expect(find("panel")).toBeNull();expect(requests).toHaveLength(4);
});
test.each([false,true])("batched Plan route ABA before/after confirm (%) does not dispatch",async first=>{
  const {requests}=await mount("en",[...group("en"),step("en:preview")]);
  await observe("en");await prepare("en");const old=retained("confirm");
  const home=screen.getByTestId("nav-cofounder") as HTMLButtonElement;
  const business=screen.getByTestId("nav-business") as HTMLButtonElement;
  act(()=>{if(first)old();home.click();business.click();if(!first)old();});
  await screen.findByTestId("venture-context-open");
  expect(find("unknown")).toBeNull();expect(requests).toHaveLength(4);expect(find("panel")).toBeNull();
});
test("retained confirmation after local edit/undo or selection visit retirement is inert",async()=>{
  const {requests}=await mount("en",[...group("en"),step("en:preview")]);
  await observe("en");await prepare("en");const old=retained("confirm");click("edit");
  fireEvent.change(q("item"),{target:{value:"Other paper"}});fireEvent.change(q("item"),{target:{value:body("en").item}});
  act(()=>old());expect(requests).toHaveLength(4);
  vclick("request-revoke");expect(find("panel")).toBeNull();act(()=>old());expect(requests).toHaveLength(4);
});
test("malformed duplicate committed response is unknown; held status and wrong receipt do not clear",async()=>{
  const malformed=fixture("en:commit").response_body_utf8.replace('"status":"recorded"','"status":"held","sta\\u0074us":"recorded"');
  const wrong=JSON.parse(fixture("en:status").response_body_utf8);wrong.receipt.amount="19.26";
  const {requests}=await mount("en",[...group("en"),step("en:preview"),step("en:commit",()=>reply(malformed)),
    step("en:status",()=>reply('{"status":"held"}')),step("en:status",()=>reply(JSON.stringify(wrong))),step("en:status")]);
  await observe("en");await prepare("en");click("confirm");await wait("unknown");
  click("status");await wait("unknown");expect(find("open")).toBeNull();expect(find("receipt")).toBeNull();
  click("status");await wait("unknown");expect(find("receipt")).toBeNull();expect(find("open")).toBeNull();
  expect(find("reenter")).toBeNull();expect(q("unknown")).toHaveTextContent(body("en").item);
  click("status");await wait("receipt");expect(requests).toHaveLength(8);
});
test("preview expiry beyond the observed visit or unverified cap never promotes a review",async()=>{
  const wrong=JSON.parse(fixture("en:preview").response_body_utf8);
  wrong.preview.expires_at="2099-01-01T00:00:00Z";
  const {requests}=await mount("en",[...group("en"),step("en:preview",()=>reply(JSON.stringify(wrong)))]);
  await observe("en");click("open");fill("en");click("preview");await wait("held");
  expect(find("confirm")).toBeNull();expect(requests).toHaveLength(4);
});
test("strict exact expense API rejects noncanonical amounts, missing fields or arbitrary operation payloads without egress",async()=>{
  const {requests,apiClient}=await mount("en",[]);
  const d=body("en"),p=JSON.parse(fixture("en:preview").response_body_utf8).preview;
  for(const amount of ["19","19.250","019.25","-19.25","0.00","1e3","19,25",19.25]){
    await expect(apiClient.previewVentureExpense({...d,amount} as never,"synthetic")).rejects.toThrow();
  }
  await expect(apiClient.previewVentureExpense({...d,owner_id:"private"} as never,"synthetic")).rejects.toThrow();
  await expect(apiClient.previewVentureExpense({...d,scope:{...d.scope,version:2}} as never,"synthetic")).rejects.toThrow();
  await expect(apiClient.commitVentureExpense({preview:p,confirmed:false} as never,"synthetic")).rejects.toThrow();
  await expect(apiClient.readVentureExpense({preview:p,operation_id:p.operation_id} as never,"synthetic")).rejects.toThrow();
  expect(requests).toHaveLength(0);
});
