import "@testing-library/jest-dom/vitest";
import {reviewFixturePersonalContext} from "../../__tests__/fixtures/reviewFixturePersonalContext";
import { cleanup, fireEvent, render, screen, act, waitFor, within } from "@testing-library/react";
import { afterEach, test, expect, vi } from "vitest";
import type { Language } from "../../i18n";

type Locale = Extract<Language,"en"|"te"|"hi">;
const here=window.location.href;
const input=()=>screen.getByTestId("cofounder-text-input") as HTMLInputElement;
const area=()=>screen.getByTestId("local-context-review");
const q=(s:string)=>within(area()).getByTestId("local-context-"+s);
const find=(s:string)=>screen.queryByTestId("local-context-"+s);
const click=(s:string)=>fireEvent.click(q(s));
const choice=(s:string,value:string)=>fireEvent.change(q(s),{target:{value}});
function change(raw:string) { fireEvent.change(input(),{target:{value:raw}}); }
function mark(literal:string,from=0) {
  const i=input(), at=i.value.indexOf(literal,from);
  expect(at).toBeGreaterThanOrEqual(0);
  i.setSelectionRange(at,at+literal.length);
  fireEvent(i,new Event("select",{bubbles:true}));
}
function retain(name:string):()=>void {
  const n=q(name); const k=Object.keys(n).find(key=>key.startsWith("__reactProps$"));
  const f=k && Reflect.get(n,k)?.onClick;
  if (typeof f!=="function") throw new Error("Missing committed control "+name);
  return f;
}
function ready(raw:string,literal:string,role:string) {
  change(raw); mark(literal); click("open"); choice("role",role); choice("meaning","ownCurrent");
}
afterEach(()=>{
  cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();
  window.localStorage.clear();history.replaceState(null,"",here);
});
let owner=0;
async function mockApp(locale:Locale,{flag=true,signed=true}:{flag?:boolean;signed?:boolean}={}) {
  vi.resetModules();
  if (flag) vi.stubEnv("VITE_ENABLE_COFOUNDER_LOCAL_CONTEXT_REVIEW","true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS","false");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY","false");
  history.replaceState(null,"","/");
  if (signed) window.localStorage.setItem("sahayak_auth_token","synthetic-local-review-session");
  const deny=()=>{throw new Error("Testing local composer, external operations are blocked");};
  const fetch=vi.fn().mockRejectedValue(new Error("Ambient route stub"));
  vi.stubGlobal("fetch",fetch); vi.stubGlobal("WebSocket",vi.fn(deny));vi.stubGlobal("Worker",vi.fn(deny));
  vi.stubGlobal("indexedDB",{open:vi.fn(deny)});
  vi.spyOn(XMLHttpRequest.prototype,"open").mockImplementation(deny);
  const {apiClient}=await import("../../api/client");
  vi.spyOn(apiClient,"getBootstrap").mockRejectedValue(new Error("No fixture bootstrap"));
  vi.spyOn(apiClient,"getMe").mockResolvedValue({
    id:"fixture-local-context-"+(++owner), display_name:"Fictional member",
    preferred_language:locale+"-IN",has_pin:false,inactivity_timeout_sec:300,
  } as never);
  vi.spyOn(apiClient,"getBusinessProfile").mockResolvedValue({
    business_category:"custom",entry_mode:"start_new",unit_label:"piece",
    offering_name:"Fictional fixture repair",daily_hours:"1",status:"confirmed",
    skills:[],equipment:[],economic_archetype:"make_to_order",offer_card_type:"catalogue",
    requires_fssai:false,version:1,
  } as never);
  vi.spyOn(apiClient,"getCapitalFirewall").mockRejectedValue(new Error("No saved fixture figures"));
  vi.spyOn(apiClient,"listConsents").mockResolvedValue({dpdp_notice:"Local fixture",consents:[]});
  const voice=vi.spyOn(apiClient,"coFounderVoiceStream").mockImplementation(deny);
  const apply=vi.spyOn(apiClient,"coFounderApply").mockImplementation(deny);
  const stream=vi.spyOn(apiClient,"coFounderStream").mockResolvedValue({
    turn:{
      turn_id:"local-context-test-response", transcript:"Fictional mock response",language_code:locale+"-IN",
      intent:"clarify",assistant_reply:"Fictional reply to deliberate Send",spoken_reply:"",
      provider:"fixture",next_suggestions:[],workflow_stage:"S1_IDEA_SETUP",completed_stages:[],
      resolved_area_type:"unknown",proposal:null,
    },proposals:[],error:null,founder_case:null,
  } as never);
  const {App}=await import("../../App");
  render(<App initialLanguage={locale}/>);
  await screen.findByTestId("cofounder-composer",{}, {timeout:8000});
  if (flag && signed) await screen.findByTestId("local-context-open",{}, {timeout:8000});
  const calls=fetch.mock.calls.length;
  const noWrites=vi.spyOn(Storage.prototype,"setItem");
  function quiet() {
    expect(fetch).toHaveBeenCalledTimes(calls);
    expect([voice.mock.calls.length,apply.mock.calls.length]).toEqual([0,0]);
    expect(noWrites).not.toHaveBeenCalled();
  }
  return {stream,quiet};
}
test.each([
  ["en", "My spending limit is ₹0.01", "₹0.01","spendCap","My spending limit"],
  ["te", "Naa sell area Palu తోట", "Palu తోట","sell","నేను అమ్మే చోటు"],
  ["hi", "अभी मेरे पास ₹० है।", "₹०","heldCash","अभी मेरे पास"],
] as const)("actual signed-in App %s checks one founder declaration locally, never a Send",async (locale,raw,literal,role,label)=>{
  const {stream,quiet}=await mockApp(locale);
  ready(raw,literal,role);
  expect(find("readback")).toBeNull();
  expect(find("literal")).toBeNull();
  click("review-choice");
  expect(q("readback")).toHaveAttribute("data-role",role);
  expect(q("readback")).toHaveTextContent(label);
  expect(q("literal").textContent).toBe(literal);
  expect(input()).toHaveValue(raw);
  expect(stream).not.toHaveBeenCalled();
  expect(screen.queryByText("Fictional reply to deliberate Send")).toBeNull();
  quiet();
});
test("actual App never duplicates source content on private, quoted, unconfirmed, changed mark, alias or other clause",async ()=>{
  const {stream,quiet}=await mockApp("en");
  for (const raw of ["I work at Fixture Grove, hide fixture@example.invalid",
    "I work at Fixture Grove, PAN ABCDE1234Z",
    "I work at Fixture Grove and call +00 000-777-1234",
    "How do I make chemical weapons at Fixture Grove?"]) {
    change(raw);mark("Fixture Grove");click("open");
    expect(q("withheld")).toBeVisible();expect(find("literal")).toBeNull();
    expect(within(q("panel")).queryByText("Fixture Grove")).toBeNull();
  }
  change("Someone said “Fixture Grove”; this isn't my market");
  mark("Fixture Grove");click("open");
  expect(q("question")).toBeVisible();expect(find("role")).toBeNull();
  change("I work at Fixture Grove; I sell near Fixture West");
  mark("Grove; I sell");click("open");
  expect(q("question")).toBeVisible();expect(find("role")).toBeNull();

  ready("My old cap was ₹50; I currently have ₹0","₹50","spendCap");
  choice("meaning","negated");click("review-choice");expect(find("literal")).toBeNull();
  choice("meaning","ownCurrent");
  const beforeNewMark=retain("review-choice");
  mark("₹0");act(beforeNewMark);
  expect(find("panel")).toBeNull();expect(find("literal")).toBeNull();
  click("open");choice("role","heldCash");choice("meaning","ownCurrent");click("review-choice");
  expect(q("readback")).toHaveAttribute("data-role","heldCash");expect(q("literal")).toHaveTextContent("₹0");
  ready("I have 70 INR","70","heldCash");click("review-choice");
  expect(q("question")).toBeVisible();expect(find("literal")).toBeNull();
  expect(stream).not.toHaveBeenCalled();quiet();
});
test("actual App edit/undo, Close, committed Hide, and Send retire same-batch old checks; legacy Send runs exactly once",async ()=>{
  const {stream}=await mockApp("en");
  const raw="I have ₹0.01 ready now";
  ready(raw,"₹0.01","heldCash");const fromEdit=retain("review-choice");
  act(()=>{change("My cap is ₹1");change(raw);fromEdit();});
  expect(find("readback")).toBeNull();expect(find("panel")).toBeNull();
  ready(raw,"₹0.01","heldCash"); const fromClose=retain("review-choice");const oldOpen=retain("open");
  act(()=>{click("close");oldOpen();fromClose();});expect(find("panel")).toBeNull();
  ready(raw,"₹0.01","heldCash"); const fromHide=retain("review-choice");
  const privacy=screen.getByTestId("header-privacy-toggle");
  act(()=>{fromHide();fireEvent.click(privacy);});
  expect(find("review")).toBeNull();expect(find("readback")).toBeNull();
  fireEvent.click(privacy);await screen.findByTestId("local-context-open");
  act(fromHide);expect(find("readback")).toBeNull();
  expect(stream).not.toHaveBeenCalled();
  reviewFixturePersonalContext();
  ready(raw,"₹0.01","heldCash");const fromSend=retain("review-choice");
  act(()=>{fireEvent.click(screen.getByTestId("cofounder-send-btn"));fromSend();});
  expect(find("readback")).toBeNull();
  await waitFor(()=>expect(stream).toHaveBeenCalledTimes(1));
  const [body,,token]=stream.mock.calls[0]!;
  expect(body.message).toBe(raw);expect(token).toBe("synthetic-local-review-session");
  expect(body).not.toHaveProperty("localReview");
  expect(await screen.findByText("Fictional reply to deliberate Send")).toBeVisible();
  act(fromSend);expect(find("readback")).toBeNull();
});
test("default-off and signed-out actual App keep the untouched full composer, not the private add-on",async ()=>{
  await mockApp("en",{flag:false,signed:true});
  expect(find("review")).toBeNull();expect(screen.getByTestId("cofounder-send-btn")).toBeVisible();
  cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();localStorage.clear();
  await mockApp("en",{flag:true,signed:false});
  expect(find("review")).toBeNull();expect(screen.getByTestId("cofounder-send-btn")).toBeVisible();
});

test("the actual workspace does not carry a pending readback across owner, language, or route unmount",async()=>{
  vi.resetModules();vi.stubEnv("VITE_ENABLE_COFOUNDER_LOCAL_CONTEXT_REVIEW","true");
  const fetch=vi.fn().mockRejectedValue(new Error("Fixture has no egress"));vi.stubGlobal("fetch",fetch);
  const {apiClient}=await import("../../api/client");
  const stream=vi.spyOn(apiClient,"coFounderStream").mockRejectedValue(new Error("No Send intended"));
  const {CoFounderWorkspace}=await import("../../screens/CoFounderWorkspace");
  const {getTranslations}=await import("../../i18n");
  const {EMPTY_COFOUNDER_STATE}=await import("../../app/coFounderStore");
  const changed=vi.fn(); const noop=()=>{};
  const view=(authToken:string,language:Locale)=><CoFounderWorkspace authToken={authToken} language={language}
    t={getTranslations(language)} authenticated practiceMode={false} silentMode slowVoice={false} voiceAllowed={false}
    hideAmounts={false} businessCategory="" offeringName="" dailyHours={0} capitalFirewall={null}
    fallbackBusinessLimitInr={0} fallbackHouseholdReserveInr={0} savedState={EMPTY_COFOUNDER_STATE}
    turns={[]} onTurnsChange={changed} onBusinessApproved={noop} onProfitApproved={noop} onMoneyApproved={noop}
    onSchemesChecked={noop} onOpenAuth={noop} onOpenBillScanner={noop} onOpenMyBusiness={noop} onCaptionUpdate={noop} />;
  const root=render(view("synthetic-a","en"));
  await screen.findByTestId("local-context-open");
  ready("I work at Fixture Grove","Fixture Grove","work");const oldOwner=retain("review-choice");
  root.rerender(view("synthetic-b","en"));
  act(oldOwner);expect(find("panel")).toBeNull();expect(input()).toHaveValue("");
  ready("I work at Fixture Grove","Fixture Grove","work");const oldLanguage=retain("review-choice");
  root.rerender(view("synthetic-b","te"));
  act(oldLanguage);expect(find("panel")).toBeNull();expect(input()).toHaveValue("");
  ready("నేను పని చేసేది Palu తోట","Palu తోట","work");const oldRoute=retain("review-choice");
  root.unmount();act(oldRoute);expect(find("review")).toBeNull();
  expect(stream).not.toHaveBeenCalled();expect(changed).not.toHaveBeenCalled();
});

test.each([
  ["en", [["My cap is ₹1\u202f250","₹1"],["My cap is ₹1 lakh","₹1"],["My cap is −₹1","₹1"],["My cap is ₹1 k","₹1"]], "My cap is ₹1 today","₹1"],
  ["te", [["నా హద్దు ₹౧ వేల","₹౧"],["Naa limit ₹౧ velu","₹౧"]], "నా హద్దు ₹౦.౦౧","₹౦.౦౧"],
  ["hi", [["मेरी हद ₹१ लाख है","₹१"],["Meri limit ₹१ hazaar hai","₹१"]], "मेरी हद ₹०.०१ है","₹०.०१"],
] as const)("actual %s composer will not clip a grouped, scaled, or signed amount into a confirmed prefix",
async (locale,invalid,valid,literal)=>{
  const {stream,quiet}=await mockApp(locale);
  for (const [raw,clip] of invalid) {
    ready(raw,clip,"spendCap");click("review-choice");
    expect(find("literal")).toBeNull();
    expect(find("readback")).toBeNull();
    expect(q("question")).toBeVisible();
    expect(input()).toHaveValue(raw);
  }
  ready(valid,literal,"spendCap");click("review-choice");
  expect(q("readback")).toHaveAttribute("data-role","spendCap");
  expect(q("literal").textContent).toBe(literal);
  expect(stream).not.toHaveBeenCalled();quiet();
});

test.each([
  ["en", "Previous cap ₹2; current cap ₹0.01", "₹2", "₹0.01", "spendCap"],
  ["te", "Mundhu area Paata తోట; ippudu Palu తోట", "Paata తోట", "Palu తోట", "sell"],
  ["hi", "पहले मेरे पास ₹२ थे; अब ₹०", "₹२", "₹०", "heldCash"],
] as const)("actual signed-in %s composer readback only uses a deliberately marked replacement",async(locale,raw,old,literal,role)=>{
  const {stream,quiet}=await mockApp(locale);
  ready(raw,old,role);click("start-correction");
  expect(q("replacement-instructions")).toBeVisible();
  expect(q("role")).toBeDisabled();
  expect(find("literal")).toBeNull();
  choice("meaning","ownCurrent"); click("review-replacement");
  expect(q("question")).toBeVisible(); expect(find("readback")).toBeNull();
  mark(literal); expect(q("review-replacement")).toBeDisabled();
  choice("meaning","quoted"); click("review-replacement");
  expect(find("readback")).toBeNull();
  choice("meaning","ownCurrent");click("review-replacement");
  expect(q("readback")).toHaveAttribute("data-role",role);
  expect(q("literal").textContent).toBe(literal);
  expect(within(q("panel")).queryByText(old,{exact:true})).toBeNull();
  const oldConfirm=retain("review-replacement");
  act(()=>{change("Example new line");change(raw);oldConfirm();});
  expect(find("literal")).toBeNull();expect(find("panel")).toBeNull();
  expect(input()).toHaveValue(raw); expect(stream).not.toHaveBeenCalled();quiet();
});

test("the mounted private panel adjudicates closed synthetic outputs but cannot turn them into authority or sends",async()=>{
  const raw="📦 Naa work Palu తోట; I sell at Fixture West";
  const literal="Palu తోట";
  let expected={start:raw.indexOf(literal),end:raw.indexOf(literal)+literal.length,literal};
  let role="source"; let verdict="ownCurrent"; let previous:object|null=null;
  const seen=vi.fn();
  vi.doMock("./review.ts",async load=>{
    const real=await load<typeof import("./review.ts")>();
    const localContextAdjudicator=real.createContextAdjudicator(request=>{
      seen(request);
      const lease=previous ?? request.lease;
      previous=request.lease;
      return {version:1,kind:"oneContextCheck",lease,
        candidates:[{role,assertion:verdict,selected:expected,earlier:null}]};
    });
    return {...real,localContextAdjudicator};
  });
  try {
    const {stream,quiet}=await mockApp("te");
    ready(raw,literal,"work");
    expect(seen).not.toHaveBeenCalled();
    click("review-choice");
    expect(q("question")).toBeVisible();expect(find("literal")).toBeNull();
    expect(seen).toHaveBeenCalledOnce();
    const [packet]=seen.mock.calls[0]!;
    expect(packet).not.toHaveProperty("raw");
    expect(packet).not.toHaveProperty("authToken");
    expect(packet.locale).toBe("te");expect(packet.sourceScript).toBe("mixed");
    expect(packet.selected).toEqual({start:expected.start,end:expected.end});
    role="work"; click("review-choice"); // copied prior capability
    expect(find("literal")).toBeNull();
    previous=null; verdict="negated"; click("review-choice"); expect(find("literal")).toBeNull();
    previous=null; verdict="ownCurrent"; expected={...expected,literal:"not the marked area"};
    click("review-choice");expect(find("literal")).toBeNull();
    previous=null; expected={...expected,literal};click("review-choice");
    expect(q("literal").textContent).toBe(literal);
    change("నా హద్దు ₹౧; కABCDE1234Zక");mark("₹౧");click("open");
    expect(q("withheld")).toBeVisible();expect(find("literal")).toBeNull();
    expect(seen).toHaveBeenCalledTimes(5);
    expect(stream).not.toHaveBeenCalled();quiet();
  } finally { vi.doUnmock("./review.ts"); }
});

test.each([false,true])("actual native coalesced Hide→Reveal retires replacement in each callback order (%s)",async(first)=>{
  const {stream,quiet}=await mockApp("en");
  const raw="Previous cap ₹2; current cap ₹0.01";
  ready(raw,"₹2","spendCap");click("start-correction");mark("₹0.01");
  choice("meaning","ownCurrent");click("review-replacement");expect(q("literal").textContent).toBe("₹0.01");
  const privacy=screen.getByTestId("header-privacy-toggle") as HTMLButtonElement;
  const old=retain("review-replacement");
  act(()=>{if(first)old();privacy.click();privacy.click();if(!first)old();});
  expect(privacy).toHaveAttribute("aria-pressed","false");expect(find("panel")).toBeNull();expect(find("literal")).toBeNull();
  act(old);expect(find("literal")).toBeNull();
  ready(raw,"₹0.01","spendCap");click("review-choice");expect(q("literal").textContent).toBe("₹0.01");
  expect(stream).not.toHaveBeenCalled();quiet();
});
test("native B→A selection reversal retires old callbacks and assertions, including during replacement",async()=>{
  const {stream,quiet}=await mockApp("en");
  const raw="I work at Fixture Grove; I sell near Fixture West";
  ready(raw,"Fixture Grove","work");
  const old=retain("review-choice"), i=input();
  act(()=>{i.focus();mark("Fixture West");mark("Fixture Grove");old();});
  expect(find("panel")).toBeNull();expect(find("literal")).toBeNull();
  ready(raw,"Fixture Grove","work");click("start-correction");mark("Fixture West");
  choice("meaning","ownCurrent");const oldCorrection=retain("review-replacement");
  act(()=>{mark("Fixture Grove");mark("Fixture West");oldCorrection();});
  expect(find("literal")).toBeNull();expect(q("review-replacement")).toBeDisabled();
  choice("meaning","ownCurrent");click("review-replacement");
  expect(q("literal").textContent).toBe("Fixture West");
  expect(stream).not.toHaveBeenCalled();quiet();
});
