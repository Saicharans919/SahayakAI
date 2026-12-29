import "@testing-library/jest-dom/vitest";
import {reviewFixturePersonalContext} from "../../__tests__/fixtures/reviewFixturePersonalContext";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import type {FounderTurnCandidateSupplier} from "./FounderTurnCandidateReview";
import type {ClaimKind,ClaimRole,FounderTurnRequest} from "./founderTurnReview";

type Locale="en"|"te"|"hi";
type Script="en"|"native_te"|"native_hi"|"roman_te"|"roman_hi"|"mixed"|"unknown";
type Status="current"|"negated"|"quoted"|"hypothetical"|"superseded"|"unknown";
const url=window.location.href;
const q=(name:string)=>screen.getByTestId("founder-turn-candidate-"+name);
const find=(name:string)=>screen.queryByTestId("founder-turn-candidate-"+name);
const input=()=>screen.getByTestId("cofounder-text-input") as HTMLInputElement;
const click=(name:string)=>fireEvent.click(q(name));
const choice=(name:string,v:string)=>fireEvent.change(q(name),{target:{value:v}});
function change(raw:string){fireEvent.change(input(),{target:{value:raw}});}
function span(raw:string,literal:string,from=0){
  const start=raw.indexOf(literal,from);expect(start).toBeGreaterThanOrEqual(0);
  return {start,end:start+literal.length};
}
function mark(literal:string,from=0){
  const {start,end}=span(input().value,literal,from);
  input().setSelectionRange(start,end);fireEvent(input(),new Event("select",{bubbles:true}));
}
function retain(name:string):()=>void {
  const n=q(name),k=Object.keys(n).find(key=>key.startsWith("__reactProps$"));
  const f=k&&Reflect.get(n,k)?.onClick;
  if(typeof f!=="function")throw new Error("Missing committed candidate control");return f;
}
function claim(raw:string,literal:string,kind:ClaimKind,role:ClaimRole,status:Status="current",value:unknown=null,
  replaces:{start:number;end:number}|null=null){
  return {kind,role,status,span:span(raw,literal),literal,value,replaces};
}
function candidate(script:Script,claims:readonly unknown[]){
  return {id:"synthetic-mounted-fixture",script,intent:"operate",resolution:"propose_review",claims,
    clarification:null,v2:null,evidence:"noneAdmitted",action_authorized:false};
}
function supply(proposal:unknown){
  return vi.fn((request:FounderTurnRequest,signal:AbortSignal)=>{
    expect(Object.keys(request).sort()).toEqual(["lease","locale","version"]);
    expect(request.version).toBe(1);expect(Object.keys(request.lease)).toEqual([]);
    expect(signal.aborted).toBe(false);
    return {version:1,lease:request.lease,candidate:proposal};
  });
}
async function open(){
  click("open");await waitFor(()=>expect(find("pending")).toBeNull());
  expect(q("panel")).toBeVisible();
}
function fill(index:number,role:ClaimRole){
  choice("role-"+index,role);choice("meaning-"+index,"ownCurrent");click("affirm-"+index);
}
afterEach(()=>{
  cleanup();vi.doUnmock("./FounderTurnCandidateReview");vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();
  localStorage.clear();history.replaceState(null,"",url);
});
let signIns=0;
async function mockApp(locale:Locale,{flag=true,signed=true,supplier,dated=false}:{flag?:boolean;signed?:boolean;supplier?:FounderTurnCandidateSupplier;dated?:boolean}={}){
  vi.resetModules();
  if(supplier)vi.doMock("./FounderTurnCandidateReview",async()=>{
    const real=await vi.importActual<typeof import("./FounderTurnCandidateReview")>("./FounderTurnCandidateReview");
    return {...real,getFounderTurnCandidateSupplier:()=>supplier};
  });
  else vi.doUnmock("./FounderTurnCandidateReview");
  vi.stubEnv("VITE_ENABLE_COFOUNDER_LOCAL_CONTEXT_REVIEW","true");
  vi.stubEnv("VITE_ENABLE_COFOUNDER_FOUNDER_TURN_REVIEW",String(flag));
  vi.stubEnv("VITE_ENABLE_COFOUNDER_REVIEWED_INTENT_STREAM",String(dated));
  vi.stubEnv("VITE_ENABLE_COFOUNDER_REVIEWED_CRITIQUE_V2","false");
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS","false");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY","false");
  history.replaceState(null,"","/");
  if(signed)localStorage.setItem("sahayak_auth_token","synthetic-candidate-session");
  const deny=()=>{throw new Error("External action blocked by fixture");};
  const fetch=vi.fn().mockRejectedValue(new Error("Ambient mock only"));
  vi.stubGlobal("fetch",fetch);vi.stubGlobal("WebSocket",vi.fn(deny));vi.stubGlobal("Worker",vi.fn(deny));
  vi.stubGlobal("indexedDB",{open:vi.fn(deny)});vi.spyOn(XMLHttpRequest.prototype,"open").mockImplementation(deny);
  const {apiClient}=await import("../../api/client");
  vi.spyOn(apiClient,"getBootstrap").mockRejectedValue(new Error("No bootstrap fixture"));
  vi.spyOn(apiClient,"getMe").mockResolvedValue({id:"candidate-fixture-"+(++signIns),display_name:"Fictional founder",
    preferred_language:locale+"-IN",has_pin:false,inactivity_timeout_sec:300} as never);
  vi.spyOn(apiClient,"getBusinessProfile").mockResolvedValue({business_category:"custom",entry_mode:"start_new",unit_label:"piece",
    offering_name:"Fictional repair",daily_hours:"1",status:"confirmed",skills:[],equipment:[],economic_archetype:"make_to_order",
    offer_card_type:"catalogue",requires_fssai:false,version:1} as never);
  vi.spyOn(apiClient,"getCapitalFirewall").mockRejectedValue(new Error("No saved figures"));
  vi.spyOn(apiClient,"listConsents").mockResolvedValue({dpdp_notice:"Fixture",consents:[]});
  const voice=vi.spyOn(apiClient,"coFounderVoiceStream").mockImplementation(deny);
  const apply=vi.spyOn(apiClient,"coFounderApply").mockImplementation(deny);
  const stream=vi.spyOn(apiClient,"coFounderStream").mockResolvedValue({turn:{
    turn_id:"candidate-normal-send-fixture",transcript:"Synthetic reply",language_code:locale+"-IN",intent:"clarify",
    assistant_reply:"Only deliberate Send reply",spoken_reply:"",provider:"fixture",next_suggestions:[],
    workflow_stage:"S1_IDEA_SETUP",completed_stages:[],resolved_area_type:"unknown",proposal:null},proposals:[],error:null,founder_case:null} as never);
  const {App}=await import("../../App");
  render(<App initialLanguage={locale}/>);
  await screen.findByTestId("cofounder-composer",{}, {timeout:8000});
  if(signed)await screen.findByTestId("local-context-open",{}, {timeout:8000});
  if(signed && flag && supplier)await screen.findByTestId("founder-turn-candidate-open");
  const initialFetch=fetch.mock.calls.length,storage=vi.spyOn(Storage.prototype,"setItem");
  function quiet(){
    expect(fetch).toHaveBeenCalledTimes(initialFetch);expect(voice).not.toHaveBeenCalled();expect(apply).not.toHaveBeenCalled();
    expect(stream).not.toHaveBeenCalled();expect(storage).not.toHaveBeenCalled();
  }
  return {stream,quiet};
}
test.each([
  ["en","My spending limit is ₹0.01","₹0.01","en"],
  ["te","Naa limit ₹౦.౦౧","₹౦.౦౧","mixed"],
  ["hi","मेरी सीमा ₹०.०१ है","₹०.०१","native_hi"],
] as const)("actual %s App candidate is only a suggestion; explicit role/current/affirm yields private one paisa",
async(locale,raw,literal,script)=>{
  const supplier=supply(candidate(script,[claim(raw,literal,"money","budget_cap","current",{paise:"1"})]));
  const {quiet}=await mockApp(locale,{supplier});
  change(raw);mark(literal);
  expect(supplier).not.toHaveBeenCalled();await open();expect(supplier).toHaveBeenCalledTimes(1);
  expect(q("suggested-0")).toHaveTextContent(literal);
  expect(q("role-0")).toHaveValue("");expect(q("meaning-0")).toHaveValue("");
  expect(q("review-0")).toBeDisabled();expect(find("readback-0")).toBeNull();expect(find("value-0")).toBeNull();
  fill(0,"budget_cap");click("review-0");
  expect(q("readback-0")).toHaveAttribute("data-role","budget_cap");expect(q("literal-0").textContent).toBe(literal);
  expect(q("value-0").textContent).toBe("₹0.01");expect(input()).toHaveValue(raw);quiet();
});

test.each([
  ["te","Naaku ₹1200 kadhu","roman_te"],
  ["te","Naaku ₹1200 ledhu","roman_te"],
  ["hi","Mere paas ₹1200 nahin","roman_hi"],
  ["hi","मेरे पास ₹1200 नहीं हैं","native_hi"],
  ["en","I do not have ₹1200","en"],
  ["te","Naaku ₹1200 dabbu ledhu","roman_te"],
  ["te","నా దగ్గర ₹1200 డబ్బు లేదు","native_te"],
  ["hi","Mere paas ₹1200 cash nahin hai","roman_hi"],
  ["hi","मेरे पास ₹1200 रुपये नहीं हैं","native_hi"],
  ["en","I have no cash, ₹1200","en"],
] as const)("actual %s App rejects mislabelled current cash when founder denied it: %s",async(locale,raw,script)=>{
  const supplier=supply(candidate(script,[claim(raw,"₹1200","money","available_cash","current",{paise:"120000"})]));
  const {quiet}=await mockApp(locale,{supplier});
  change(raw);mark("₹1200");await open();
  expect(supplier).toHaveBeenCalledTimes(1);
  expect(q("question")).toBeVisible();
  expect(find("role-0")).toBeNull();expect(find("readback-0")).toBeNull();expect(find("value-0")).toBeNull();
  expect(input()).toHaveValue(raw);quiet();
});
test("exact multiple anchors remain independent and role mismatch cannot borrow another value",async()=>{
  const raw="My work area is Willow Yard; cash now ₹0.01";
  const supplier=supply(candidate("en",[claim(raw,"Willow Yard","place","work"),claim(raw,"₹0.01","money","available_cash","current",{paise:"1"})]));
  const {quiet}=await mockApp("en",{supplier});
  change(raw);mark("₹0.01");await open();
  expect(q("item-0")).toBeVisible();expect(q("role-0")).toBeDisabled();expect(find("value-0")).toBeNull();
  fill(1,"budget_cap");click("review-1");expect(find("readback-1")).toBeNull();expect(find("readback-0")).toBeNull();
  await open();fill(1,"available_cash");click("review-1");
  expect(q("readback-1")).toHaveAttribute("data-role","available_cash");expect(find("readback-0")).toBeNull();
  mark("Willow Yard");expect(find("panel")).toBeNull();await open();fill(0,"work");click("review-0");
  expect(q("literal-0")).toHaveTextContent("Willow Yard");expect(find("readback-1")).toBeNull();quiet();
});

test("default off even with a fake; flag-on optional network opener with no request; guest has no candidate",async()=>{
  const supplier=supply(candidate("en",[]));
  await mockApp("en",{flag:false,supplier});expect(find("open")).toBeNull();expect(supplier).not.toHaveBeenCalled();
  cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();localStorage.clear();
  const optional=await mockApp("en",{flag:true});expect(await screen.findByTestId("founder-turn-candidate-open")).toBeVisible();expect(screen.getByTestId("local-context-open")).toBeVisible();optional.quiet();
  cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();localStorage.clear();
  await mockApp("en",{supplier,signed:false});expect(find("open")).toBeNull();expect(supplier).not.toHaveBeenCalled();
});
test("noncurrent, uncertain and blocked private claims never become readback or egress",async()=>{
  const raw="Not Cedar Lane; quoted Pine Road; maybe Oak Court; old Birch Way; unsure Maple Yard";
  const supplier=supply(candidate("en",[
    claim(raw,"Cedar Lane","place","work","negated"),claim(raw,"Pine Road","place","source","quoted"),
    claim(raw,"Oak Court","place","sell","hypothetical"),claim(raw,"Birch Way","place","delivery","superseded"),
    claim(raw,"Maple Yard","place","unknown","unknown"),
  ]));
  const {quiet}=await mockApp("en",{supplier});
  change(raw);mark("Cedar Lane");await open();expect(find("readback-0")).toBeNull();expect(find("role-0")).toBeNull();
  expect(supplier).toHaveBeenCalledTimes(1);
  change("I work at Cedar Lane, PAN ABCDE1234Z");mark("Cedar Lane");await open();
  expect(q("question")).toBeVisible();expect(q("panel")).not.toHaveTextContent("ABCDE1234Z");
  expect(q("panel")).not.toHaveTextContent("Cedar Lane");expect(supplier).toHaveBeenCalledTimes(1);quiet();
});
test("unique wrong offset prompts manual marking only; fresh exact supplier needed",async()=>{
  const raw="Work at Cedar Bend; sell at River Yard";
  const good=claim(raw,"River Yard","place","sell");
  const shifted={...good,span:{start:good.span.start-1,end:good.span.end-1}};
  let proposal=candidate("en",[shifted]);
  const supplier=vi.fn((request:FounderTurnRequest)=>({version:1,lease:request.lease,candidate:proposal}));
  const {quiet}=await mockApp("en",{supplier});change(raw);mark("Cedar Bend");const a=input().selectionStart,b=input().selectionEnd;
  await open();expect(q("mark-suggestion-0")).toHaveTextContent("River Yard");
  expect(find("role-0")).toBeNull();expect(find("readback-0")).toBeNull();
  expect([input().selectionStart,input().selectionEnd]).toEqual([a,b]);
  mark("River Yard");expect(find("panel")).toBeNull();proposal=candidate("en",[good]);
  await open();fill(0,"sell");click("review-0");expect(q("literal-0")).toHaveTextContent("River Yard");quiet();
});
test("correction remembers only a deliberately marked old anchor, then requires a fresh new-mark review",async()=>{
  const raw="Old budget ₹50; current budget ₹62";
  const old=claim(raw,"₹50","money","budget_cap","superseded",{paise:"5000"});
  const replacement=claim(raw,"₹62","money","budget_cap","current",{paise:"6200"},old.span);
  const supplier=supply(candidate("en",[old,replacement]));
  const {quiet}=await mockApp("en",{supplier});change(raw);mark("₹50");await open();
  expect(find("readback-0")).toBeNull();expect(q("remember-old-0")).toBeEnabled();
  const oldButton=retain("remember-old-0");click("remember-old-0");expect(find("panel")).toBeNull();expect(q("old-mark")).toBeVisible();
  mark("₹62");act(oldButton);expect(find("panel")).toBeNull();await open();
  fill(0,"budget_cap");expect(q("review-0")).toBeDisabled();click("replacement-0");expect(q("review-0")).toBeDisabled();click("affirm-0");click("review-0");
  expect(q("literal-0")).toHaveTextContent("₹62");expect(q("readback-0")).not.toHaveTextContent("₹50");
  expect(find("old-mark")).toBeNull();quiet();
});
test("pending fake sees only opaque request; selection A→B→A and Hide→Reveal abort before stale response",async()=>{
  const raw="Work at Alder Yard; sell near Birch Lane";
  const proposal=candidate("en",[claim(raw,"Alder Yard","place","work")]);
  const delayed:Array<{request:FounderTurnRequest;signal:AbortSignal;resolve:(v:unknown)=>void}>=[];
  const supplier=vi.fn((request:FounderTurnRequest,signal:AbortSignal)=>new Promise(resolve=>delayed.push({request,signal,resolve})));
  const {quiet}=await mockApp("en",{supplier});change(raw);mark("Alder Yard");click("open");
  await waitFor(()=>expect(delayed).toHaveLength(1));expect(q("pending")).toBeVisible();
  expect(Object.keys(delayed[0]!.request).sort()).toEqual(["lease","locale","version"]);
  const first=delayed[0]!;act(()=>{mark("Birch Lane");mark("Alder Yard");expect(first.signal.aborted).toBe(true);});
  await act(async()=>first.resolve({version:1,lease:first.request.lease,candidate:proposal}));expect(find("panel")).toBeNull();
  click("open");await waitFor(()=>expect(delayed).toHaveLength(2));const second=delayed[1]!;
  const privacy=screen.getByTestId("header-privacy-toggle");
  act(()=>{privacy.click();privacy.click();expect(second.signal.aborted).toBe(true);});
  await act(async()=>second.resolve({version:1,lease:second.request.lease,candidate:proposal}));
  expect(find("panel")).toBeNull();expect(find("readback-0")).toBeNull();quiet();
});
test("retained review cannot revive after same-batch edit undo, Close, either Hide→Reveal order, or actual normal Send",async()=>{
  const raw="I work in Alder Yard";
  const supplier=supply(candidate("en",[claim(raw,"Alder Yard","place","work")]));
  const {stream}=await mockApp("en",{supplier});
  async function ready(){change(raw);mark("Alder Yard");await open();fill(0,"work");}
  await ready();let stale=retain("review-0");
  act(()=>{change("I work elsewhere");change(raw);stale();});expect(find("panel")).toBeNull();
  await ready();stale=retain("review-0");const oldOpen=retain("open");
  act(()=>{click("close");oldOpen();stale();});expect(find("panel")).toBeNull();
  await ready();stale=retain("review-0");const privacy=screen.getByTestId("header-privacy-toggle");
  act(()=>{privacy.click();privacy.click();stale();});expect(find("readback-0")).toBeNull();expect(find("panel")).toBeNull();
  await ready();stale=retain("review-0");act(()=>{stale();privacy.click();privacy.click();});
  expect(find("readback-0")).toBeNull();expect(find("panel")).toBeNull();
  reviewFixturePersonalContext();
  await ready();stale=retain("review-0");act(()=>{fireEvent.click(screen.getByTestId("cofounder-send-btn"));stale();});
  expect(find("readback-0")).toBeNull();await waitFor(()=>expect(stream).toHaveBeenCalledTimes(1));
  expect(stream.mock.calls[0]![0].message).toBe(raw);
  expect(stream.mock.calls[0]![0]).not.toHaveProperty("candidate");
  expect(await screen.findByText("Only deliberate Send reply")).toBeVisible();act(stale);expect(find("readback-0")).toBeNull();
});

test("foreign response lease is not silently rebound; explicit current fresh response can be reviewed",async()=>{
  const raw="I sell in Meadow Court";
  const proposed=candidate("en",[claim(raw,"Meadow Court","place","sell")]);
  let foreign=true;
  const supplier=vi.fn((request:FounderTurnRequest)=>({version:1,lease:foreign?Object.freeze({}):request.lease,candidate:proposed}));
  const {quiet}=await mockApp("en",{supplier});change(raw);mark("Meadow Court");await open();
  expect(q("question")).toBeVisible();expect(find("item-0")).toBeNull();
  foreign=false;await open();fill(0,"sell");click("review-0");expect(q("literal-0")).toHaveTextContent("Meadow Court");quiet();
});
test("actual Workspace retires candidate on owner/language/route change, no state transfer",async()=>{
  vi.resetModules();vi.stubEnv("VITE_ENABLE_COFOUNDER_LOCAL_CONTEXT_REVIEW","true");
  vi.stubEnv("VITE_ENABLE_COFOUNDER_FOUNDER_TURN_REVIEW","true");
  vi.stubEnv("VITE_ENABLE_COFOUNDER_REVIEWED_INTENT_STREAM","false");
  const raw="I make things in Meadow Court";
  const supplier=supply(candidate("en",[claim(raw,"Meadow Court","place","work")]));
  vi.doMock("./FounderTurnCandidateReview",async()=>{
    const real=await vi.importActual<typeof import("./FounderTurnCandidateReview")>("./FounderTurnCandidateReview");
    return {...real,getFounderTurnCandidateSupplier:()=>supplier};
  });
  const fetch=vi.fn().mockRejectedValue(new Error("No external source"));vi.stubGlobal("fetch",fetch);
  const {apiClient}=await import("../../api/client");
  const stream=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(new Error("No Send intended"));
  const {CoFounderWorkspace}=await import("../../screens/CoFounderWorkspace");
  const {getTranslations}=await import("../../i18n");
  const {EMPTY_COFOUNDER_STATE}=await import("../../app/coFounderStore");
  const changed=vi.fn();const noop=()=>{};
  const view=(authToken:string,language:Locale)=><CoFounderWorkspace authToken={authToken} language={language}
    t={getTranslations(language)} authenticated practiceMode={false} silentMode slowVoice={false} voiceAllowed={false}
    hideAmounts={false} businessCategory="" offeringName="" dailyHours={0} capitalFirewall={null}
    fallbackBusinessLimitInr={0} fallbackHouseholdReserveInr={0} savedState={EMPTY_COFOUNDER_STATE}
    turns={[]} onTurnsChange={changed} onBusinessApproved={noop} onProfitApproved={noop} onMoneyApproved={noop}
    onSchemesChecked={noop} onOpenAuth={noop} onOpenBillScanner={noop} onOpenMyBusiness={noop} onCaptionUpdate={noop}/>;
  const mount=render(view("fixture-owner-a","en"));await screen.findByTestId("founder-turn-candidate-open");
  async function ready(){change(raw);mark("Meadow Court");await open();fill(0,"work");}
  await ready();const oldOwner=retain("review-0");mount.rerender(view("fixture-owner-b","en"));act(oldOwner);
  expect(find("panel")).toBeNull();expect(input()).toHaveValue("");
  await ready();const oldLanguage=retain("review-0");mount.rerender(view("fixture-owner-b","te"));act(oldLanguage);
  expect(find("panel")).toBeNull();expect(input()).toHaveValue("");
  await ready();const oldRoute=retain("review-0");mount.unmount();act(oldRoute);expect(find("review")).toBeNull();
  expect(stream).not.toHaveBeenCalled();expect(changed).not.toHaveBeenCalled();expect(fetch).not.toHaveBeenCalled();
});

test("time needs an independently selected matching unit and a fresh affirmation; only exact minutes read back",async()=>{
  const raw="I make products; time 2 hours available";
  const supplier=supply(candidate("en",[claim(raw,"2 hours","time","available_time","current",{minutes:"120"})]));
  const {quiet}=await mockApp("en",{supplier});change(raw);mark("2 hours");await open();
  fill(0,"available_time");expect(q("review-0")).toBeDisabled();
  choice("unit-0","minutes");expect(q("review-0")).toBeDisabled();click("affirm-0");click("review-0");
  expect(find("readback-0")).toBeNull();
  await open();fill(0,"available_time");choice("unit-0","hours");
  expect(q("review-0")).toBeDisabled();click("affirm-0");click("review-0");
  expect(q("literal-0")).toHaveTextContent("2 hours");expect(q("value-0")).toHaveTextContent("120 Minutes");quiet();
});

test("same-batch native Hide→Reveal prevents queued fake dispatch either order; pending Close aborts",async()=>{
  const raw="I sell at Juniper Yard", proposal=candidate("en",[claim(raw,"Juniper Yard","place","sell")]);
  const waits:Array<{request:FounderTurnRequest;signal:AbortSignal;resolve:(v:unknown)=>void}>=[];
  const supplier=vi.fn((request:FounderTurnRequest,signal:AbortSignal)=>new Promise(resolve=>waits.push({request,signal,resolve})));
  const {quiet}=await mockApp("en",{supplier});change(raw);mark("Juniper Yard");
  let old=retain("open");const privacy=screen.getByTestId("header-privacy-toggle");
  await act(async()=>{old();privacy.click();privacy.click();});
  expect(supplier).not.toHaveBeenCalled();expect(find("panel")).toBeNull();
  mark("Juniper Yard");old=retain("open");await act(async()=>{privacy.click();privacy.click();old();});
  expect(supplier).not.toHaveBeenCalled();expect(find("panel")).toBeNull();
  mark("Juniper Yard");click("open");await waitFor(()=>expect(waits).toHaveLength(1));
  const pending=waits[0]!;click("close");expect(pending.signal.aborted).toBe(true);
  await act(async()=>pending.resolve({version:1,lease:pending.request.lease,candidate:proposal}));
  expect(find("panel")).toBeNull();quiet();
});

test.each([["I have 30 minutes free",true],["This job takes 30 minutes",false]] as const)("a provider suggestion cannot itself offer personal minutes: %s",async(raw,supported)=>{
 const supplier=supply(candidate("en",[claim(raw,"30 minutes","time","available_time","current",{minutes:"30"})]));
 const {quiet}=await mockApp("en",{supplier,dated:true});change(raw);mark("30 minutes");await open();fill(0,"available_time");choice("unit-0","minutes");click("affirm-0");click("review-0");
 expect(q("readback-0")).toBeVisible();expect(find("offered-private-time-0")).toBeNull();click("offer-private-time-0");
 if(supported)expect(q("offered-private-time-0")).toBeVisible();else expect(q("clarify-private-time-0")).toBeVisible();quiet();
});
