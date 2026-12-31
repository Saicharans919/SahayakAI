import registeredGoods from "../../api/goodsOpportunity.synthetic.fixture.json";
import earningCases from "../../api/earningOpportunity.synthetic.fixture.json";
import registeredDiscovery from "../../api/discoveryCompare.synthetic.fixture.json";
import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import type {ReviewedDeskRequest, ReviewedDeskResponse, ReviewedIntentResult} from "../../api/client";
import fixture from "./synthetic-reviewed-critique-wire-v2.json";

type Locale="en"|"te"|"hi";
type V2Case=typeof fixture.cases[number];
const origin=location.href, DATE="2032-02-10", TOKEN="synthetic-decision-desk-session";
const RAW="Synthetic only: private phrase and sample cost 19.25";
const PROFILE={profile_id:"00000000-0000-4000-8000-000000000084",version:23};
const REV="fixture:"+"b".repeat(64);
const questions={en:"Which public desk, if any, handles this activity in my work area on the selected date?",
 te:"నేను ఎంచుకున్న తేదీన నా పని ప్రాంతంలో ఈ విషయం చూసే ప్రభుత్వ కౌంటర్ ఏదైనా ఉందా?",
 hi:"चुनी हुई तारीख पर मेरे काम के इलाके में यह काम कौन सा सरकारी काउंटर देखता है, अगर कोई है?"};
const label={en:["Fictional State","Fictional District","Repair bags"],
  te:["\u0c0a\u0c39\u0c3e \u0c30\u0c3e\u0c37\u0c4d\u0c1f\u0c4d\u0c30\u0c02","\u0c38\u0c4d\u0c25\u0c3e\u0c28\u0c3f\u0c15 \u0c2a\u0c30\u0c3f\u0c27\u0c3f","\u0c38\u0c02\u0c1a\u0c41\u0c32\u0c41 \u0c2c\u0c3e\u0c17\u0c41\u0c1a\u0c47\u0c2f\u0c21\u0c02"],
  hi:["\u0915\u093e\u0932\u094d\u092a\u0928\u093f\u0915 \u0930\u093e\u091c\u094d\u092f","\u0938\u094d\u0925\u093e\u0928\u0940\u092f \u0915\u094d\u0937\u0947\u0924\u094d\u0930","\u0925\u0948\u0932\u0947 \u0920\u0940\u0915 \u0915\u0930\u0928\u093e"]};
const href=(p:string)=>new URL(p);
const desk=(id:string)=>screen.getByTestId("desk-"+id);
const q=(id:string)=>screen.getByTestId(id);
const click=(id:string)=>fireEvent.click(q(id));
const set=(id:string,value:string)=>fireEvent.change(q(id),{target:{value}});
const input=()=>q("cofounder-text-input") as HTMLInputElement;
const change=(value:string)=>fireEvent.change(input(),{target:{value}});
function mark(a:number,b:number){input().setSelectionRange(a,b);fireEvent(input(),new Event("select",{bubbles:true}));}
const answer=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"private, no-store","X-Sahayak-Display-Day":DATE}});
function names(locale:Locale,empty=false){
  return empty?{status:"empty",as_of:DATE,language:locale,release_revision:null,areas:[],activities:[]}:
    {status:"ready",as_of:DATE,language:locale,release_revision:REV,
      areas:[{state_key:"demo-state",civil_area_key:"demo-district",state_label:label[locale][0],civil_area_label:label[locale][1]}],
      activities:[{key:"repair-bags",label:label[locale][2]}]};
}
const gate={business_category:"custom",unit_label:"piece",economic_archetype:"make_to_order",profile_basis:PROFILE};
function expectedRequest(locale:Locale){
  return {catalogue:{release_revision:REV,as_of:DATE,language:locale},
    request:{expected_profile:PROFILE,place_role:"work",work_area:{state_key:"demo-state",civil_area_key:"demo-district"},
      activity_key:"repair-bags",as_of:DATE,founder_confirmed_scope:true,language:locale}};
}
function deskResponse(locale:Locale, positive=true, mismatch=false){
  const request=expectedRequest(locale).request as ReviewedDeskRequest;
  const base={profile_basis:request.expected_profile,field:"responsible_desk" as const,scope_origin:"founder_declared_not_verified" as const,
    work_area:request.work_area,activity_key:mismatch?"different-work":request.activity_key,as_of:DATE,
    scope_confirmed_by_founder:true,paper_question:questions[locale],action_authorized:false as const};
  const decision:ReviewedDeskResponse=positive?{...base,state:"evidence_compatible",snapshot_revision:"fixture-rev",
    desk_label:"Fictional repair desk",sources:[{claim_revision:"fixture-r1",original_document:"fixture-note",
      authority:"Synthetic Authority",original_url:"https://example.invalid/synthetic",locator:"section 1",language:locale,
      published:"2032-01-01",effective:"2032-01-02",expires:"2032-03-01",retrieved:"2032-01-05",
      checked:"2032-01-06",review_by:"2032-02-20",permitted_reuse:"test-only"}]}:
    {...base,state:"needs_check",snapshot_revision:"empty-desk-register-v1",desk_label:null,sources:[]};
  const n=names(locale);
  return answer({catalogue:expectedRequest(locale).catalogue,work_area:n.areas[0],activity:n.activities[0],desk:decision});
}
function v1(intent:string,next:ReviewedIntentResult["next_check"],status="one_check",turn=1){
  const id="turn_"+turn.toString(16).padStart(32,"0");
  return new Response("id: "+id+":1\nevent: final_turn\ndata: "+JSON.stringify({version:1,turn_id:id,seq:1,type:"final_turn",
    payload:{reviewed_intent_result:{version:1,intent,status,next_check:next,evidence:"noneAdmitted",action_authorized:false}}})+"\n\n",
    {headers:{"Content-Type":"text/event-stream"}});
}
const v2=(row:V2Case)=>new Response(Uint8Array.from(atob(row.sseBase64),c=>c.charCodeAt(0)),{
  status:row.status,headers:{"Content-Type":row.contentType,"Cache-Control":row.cacheControl}});
function retained(id:string){
  const node=q(id),key=Object.keys(node).find(k=>k.startsWith("__reactProps$"));
  const cb:unknown=key&&Reflect.get(node,key).onClick;
  if(typeof cb!=="function")throw Error("No committed handler");
  return ()=>cb();
}
function deferred(){let resolve!:(r:Response)=>void;return {promise:new Promise<Response>(r=>{resolve=r;}),resolve};}
type WireCall={url:URL;init:RequestInit};
function wire(locale:Locale,{empty=false,mismatch=false,profileDelay,deskDelay}:{goods?:boolean;offers?:boolean;discovery?:boolean;empty?:boolean;mismatch?:boolean;profileDelay?:Promise<Response>;deskDelay?:Promise<Response>}={}){
  const calls:WireCall[]=[], stream=vi.fn<()=>Promise<Response>>(), compare=vi.fn<()=>Promise<Response>>();
  const debt=vi.fn<()=>Promise<Response>>(),orders=vi.fn<()=>Promise<Response>>();
  const fetch=vi.fn((p:string,init:RequestInit)=>{
    const url=href(p);
    if(url.pathname==="/v1/ops/orders"){calls.push({url,init});return orders();}
    if(url.pathname==="/v1/ops/udhaar"){calls.push({url,init});return debt();}
    if(url.pathname==="/v1/cofounder/reviewed-discovery/compare"){calls.push({url,init});return compare();}
    if(url.pathname==="/v1/cofounder/stream"){calls.push({url,init});return stream();}
    if(url.pathname==="/v1/policy/work-area/catalogue"){calls.push({url,init});return Promise.resolve(answer(names(locale,empty)));}
    if(url.pathname==="/v1/context/business-profile/reviewed-basis"){calls.push({url,init});return profileDelay??Promise.resolve(answer(gate));}
    if(url.pathname==="/v1/policy/work-area/catalogue/desk-preview"){calls.push({url,init});return deskDelay??Promise.resolve(deskResponse(locale,true,mismatch));}
    return Promise.reject(new Error("Unrelated ambient fixture call denied"));
  });
  vi.stubGlobal("fetch",fetch);
  return {calls,stream,compare,fetch,debt,orders};
}
function flags(signed=true){
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_COFOUNDER_LOCAL_CONTEXT_REVIEW","true");
  vi.stubEnv("VITE_ENABLE_COFOUNDER_REVIEWED_INTENT_STREAM","true");
  vi.stubEnv("VITE_ENABLE_COFOUNDER_REVIEWED_CRITIQUE_V2","true");
  vi.stubEnv("VITE_ENABLE_COFOUNDER_FOUNDER_TURN_REVIEW","false");
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS","false");vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY","false");
  history.replaceState(null,"","/");
  if(signed)localStorage.setItem("sahayak_auth_token",TOKEN);
}
async function app(locale:Locale,options:Parameters<typeof wire>[1]={}){
  flags();vi.stubEnv("VITE_ENABLE_REVIEWED_DISCOVERY_GOODS",String(options?.goods===true));vi.stubEnv("VITE_ENABLE_REVIEWED_DISCOVERY_OFFERS",String(options?.offers===true));vi.stubEnv("VITE_ENABLE_REVIEWED_DISCOVERY_COMPARE",String(options?.discovery===true));
  const w=wire(locale,options);
  const deny=()=>{throw Error("Fixture prevents external calls");};
  vi.stubGlobal("WebSocket",vi.fn(deny));vi.stubGlobal("Worker",vi.fn(deny));
  vi.stubGlobal("indexedDB",{open:vi.fn(deny)});vi.spyOn(XMLHttpRequest.prototype,"open").mockImplementation(deny);
  const {apiClient}=await import("../../api/client");
  vi.spyOn(apiClient,"getBootstrap").mockRejectedValue(Error("No fixture bootstrap"));
  vi.spyOn(apiClient,"getMe").mockResolvedValue({id:"fixture-owner",display_name:"Only a fixture",
    preferred_language:locale+"-IN",has_pin:false,inactivity_timeout_sec:300} as never);
  vi.spyOn(apiClient,"getBusinessProfile").mockResolvedValue({business_category:"custom",entry_mode:"start_new",unit_label:"piece",
    offering_name:"Fictional repair",daily_hours:"1",status:"confirmed",skills:[],equipment:[],economic_archetype:"make_to_order",
    offer_card_type:"catalogue",requires_fssai:false,version:1} as never);
  vi.spyOn(apiClient,"getCapitalFirewall").mockRejectedValue(Error("No fixture amounts"));
  vi.spyOn(apiClient,"listConsents").mockResolvedValue({dpdp_notice:"Fixture",consents:[]});
  const apply=vi.spyOn(apiClient,"coFounderApply").mockImplementation(deny),voice=vi.spyOn(apiClient,"coFounderVoiceStream").mockImplementation(deny);
  const legacy=vi.spyOn(apiClient,"coFounderStream").mockImplementation(deny);
  const {App}=await import("../../App");render(<App initialLanguage={locale}/>);
  await screen.findByTestId("reviewed-intent-open",{},{timeout:8000});
  return {...w,apply,voice,legacy,storage:vi.spyOn(Storage.prototype,"setItem")};
}
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();localStorage.clear();history.replaceState(null,"",origin);});
async function intent(w:ReturnType<typeof wire>,purpose="critique",basis="buyer_signal_reported",check:ReviewedIntentResult["next_check"]="ask_buyer_alternative",status="one_check"){
  w.stream.mockResolvedValueOnce(v1(purpose,check,status,w.calls.length+1));
  click("reviewed-intent-open");set("reviewed-intent-purpose",purpose);set("reviewed-intent-basis",basis);
  click("reviewed-intent-review");click("reviewed-intent-send");
  await screen.findByTestId("reviewed-intent-result");
}
async function critique(w:ReturnType<typeof wire>,row:V2Case){
  w.stream.mockResolvedValueOnce(v2(row));click("reviewed-critique-open");
  const choice=row.request.reviewed_intent;
  set("reviewed-critique-friction",choice.friction);set("reviewed-critique-conversation",choice.buyer_conversation);
  set("reviewed-critique-observation",choice.observe_current_process);click("reviewed-critique-review");click("reviewed-critique-ask");
  await screen.findByTestId("reviewed-critique-result");
}
async function dateOnly(){
  vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date(DATE+"T10:00:00Z"));
  expect(q("reviewed-decision-desk-handoff")).toBeVisible();click("desk-open");
  expect(desk("question")).toBeVisible();click("desk-names");expect(desk("day")).toHaveValue("");
  set("desk-day",DATE);
}
async function prepareDesk(){
  await dateOnly();click("desk-load");await screen.findByTestId("desk-area");
  expect(desk("area")).toHaveValue("");expect(desk("act")).toHaveValue("");
  set("desk-area","0");set("desk-act","0");click("desk-review");
  expect(desk("notice")).toBeVisible();
}
function paths(w:ReturnType<typeof wire>){return w.calls.map(c=>c.url.pathname);}
function exactDeskCalls(w:ReturnType<typeof wire>,locale:Locale){
  const [stream,catalogue,profile,post]=w.calls;
  expect(stream.url.pathname).toBe("/v1/cofounder/stream");
  expect(catalogue.url.pathname).toBe("/v1/policy/work-area/catalogue");
  expect(Object.fromEntries(catalogue.url.searchParams)).toEqual({as_of:DATE,language:locale});
  expect(catalogue.init.body).toBeUndefined();
  expect(profile.url.pathname).toBe("/v1/context/business-profile/reviewed-basis");
  expect(profile.init.body).toBeUndefined();
  expect(post.url.pathname).toBe("/v1/policy/work-area/catalogue/desk-preview");
  expect(JSON.parse(String(post.init.body))).toEqual(expectedRequest(locale));
  for(const call of [catalogue,profile,post]){
    expect(new Headers(call.init.headers).get("Authorization")).toBe("Bearer "+TOKEN);
    expect(call.url.href+String(call.init.body??"")).not.toContain(RAW);
  }
}
test("positive V1 without marked text opens a separate paper question, empty catalogue holds",async()=>{
  const w=await app("en",{empty:true});expect(input()).toHaveValue("");
  await intent(w);expect(w.calls).toHaveLength(1);
  await dateOnly();expect(w.calls).toHaveLength(1);click("desk-load");
  expect(await screen.findByTestId("desk-no-names")).toBeVisible();
  expect(w.calls).toHaveLength(2);expect(paths(w)).toEqual(["/v1/cofounder/stream","/v1/policy/work-area/catalogue"]);
  expect(Object.fromEntries(w.calls[1].url.searchParams)).toEqual({as_of:DATE,language:"en"});
  expect(screen.queryByTestId("desk-check")).toBeNull();expect(desk("question")).toBeVisible();
},15000);
test("positive V1 discovery explicitly reviews fresh scope and shows only exact synthetic source",async()=>{
  const w=await app("te");change(RAW);mark(0,7);
  await intent(w,"discover","available_tools_time_reported","compare_no_spend_tasks");expect(w.calls).toHaveLength(1);
  await prepareDesk();expect(w.calls).toHaveLength(2);click("desk-check");
  expect(await screen.findByTestId("desk-label")).toHaveTextContent("Fictional repair desk");
  expect(desk("result")).toHaveTextContent("fixture-note (fixture-r1)");
  expect(desk("result").querySelector("a")).toBeNull();expect(w.calls).toHaveLength(4);
  exactDeskCalls(w,"te");expect(input()).toHaveValue(RAW);
  expect(w.apply).not.toHaveBeenCalled();expect(w.legacy).not.toHaveBeenCalled();expect(w.voice).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
});
test.each(fixture.cases.filter(row=>row.expectedStatus!=="needs_clarification"))("exact registered V2 $name allows separate verified desk, no automatic lookup",async row=>{
  const locale=row.request.language_code as Locale;
  const w=await app(locale,{mismatch:locale==="hi"});
  await critique(w,row);expect(w.calls).toHaveLength(1);
  await prepareDesk();expect(w.calls).toHaveLength(2);click("desk-check");
  if(locale==="hi"){expect(await screen.findByTestId("desk-hold")).toBeVisible();expect(screen.queryByTestId("desk-label")).toBeNull();}
  else expect(await screen.findByTestId("desk-label")).toHaveTextContent("Fictional repair desk");
  expect(w.calls).toHaveLength(4);exactDeskCalls(w,locale);
});
test.each([
  ["critique","unknown","clarify_buyer_signal","needs_clarification"],
  ["discover","unknown","clarify_available_tools_time","needs_clarification"],
  ["operate","payment_status_question","check_payment_record","one_check"],
  ["operate","handover_question","rehearse_handover","one_check"],
] as const)("V1 %s %s does not expose desk handoff",async(purpose,basis,check,status)=>{
  const w=await app("en");await intent(w,purpose,basis,check,status);
  expect(screen.queryByTestId("desk-open")).toBeNull();expect(w.calls).toHaveLength(1);
});
test("V2 clarification never exposes desk handoff",async()=>{
  const row=fixture.cases.find(row=>row.name==="en-hypothesis")!;
  const w=await app("en");await critique(w,row);expect(screen.queryByTestId("desk-open")).toBeNull();expect(w.calls).toHaveLength(1);
});
test.each(["hideReveal","editUndo","selectUndo","close","changeDecision"] as const)("retained desk load cannot dispatch after %s",async mode=>{
  const w=await app("en");change(RAW);mark(0,7);await intent(w);await dateOnly();const old=retained("desk-load");
  act(()=>{
    if(mode==="hideReveal"){const header=q("header-privacy-toggle");header.click();header.click();}
    if(mode==="editUndo"){change("Changed fixture");change(RAW);}
    if(mode==="selectUndo"){mark(3,8);mark(0,7);}
    if(mode==="close")click("reviewed-intent-close");
    if(mode==="changeDecision")set("reviewed-intent-purpose","discover");
    old();
  });
  expect(w.calls).toHaveLength(1);expect(screen.queryByTestId("work-area-desk")).toBeNull();
});
test("retirement during profile read suppresses subsequent reviewed desk POST",async()=>{
  const d=deferred(),w=await app("en",{profileDelay:d.promise});
  await intent(w);await prepareDesk();click("desk-check");
  await waitFor(()=>expect(w.calls).toHaveLength(3));
  click("reviewed-intent-close");await act(async()=>{d.resolve(answer(gate));});
  expect(w.calls).toHaveLength(3);expect(screen.queryByTestId("desk-result")).toBeNull();
});
test("same-batch privacy retirement ignores an already dispatched synthetic desk result",async()=>{
  const d=deferred(),w=await app("en",{deskDelay:d.promise});
  await intent(w);await prepareDesk();click("desk-check");
  await waitFor(()=>expect(w.calls).toHaveLength(4));
  act(()=>{const header=q("header-privacy-toggle");header.click();header.click();});
  await act(async()=>{d.resolve(deskResponse("en"));});expect(screen.queryByTestId("desk-label")).toBeNull();
  expect(w.calls).toHaveLength(4);
});
test("workspace owner and language revision retire the exact decision desk scope",async()=>{
  flags(false);const d=deferred(),w=wire("en",{profileDelay:d.promise});
  const {CoFounderWorkspace}=await import("../../screens/CoFounderWorkspace");
  const {getTranslations}=await import("../../i18n");
  const {EMPTY_COFOUNDER_STATE}=await import("../../app/coFounderStore");
  const noop=()=>{},changed=vi.fn();
  const view=(authToken:string,language:Locale)=><CoFounderWorkspace authToken={authToken} language={language}
    t={getTranslations(language)} authenticated practiceMode={false} silentMode slowVoice={false} voiceAllowed={false}
    hideAmounts={false} businessCategory="" offeringName="" dailyHours={0} capitalFirewall={null}
    fallbackBusinessLimitInr={0} fallbackHouseholdReserveInr={0} savedState={EMPTY_COFOUNDER_STATE}
    turns={[]} onTurnsChange={changed} onBusinessApproved={noop} onProfitApproved={noop} onMoneyApproved={noop}
    onSchemesChecked={noop} onOpenAuth={noop} onOpenBillScanner={noop} onOpenMyBusiness={noop} onCaptionUpdate={noop}/>;
  const mounted=render(view(TOKEN,"en"));await screen.findByTestId("reviewed-intent-open");
  await intent(w);await prepareDesk();const old=retained("desk-check");click("desk-check");
  await waitFor(()=>expect(w.calls).toHaveLength(3));mounted.rerender(view("synthetic-other-owner","hi"));
  act(old);await act(async()=>{d.resolve(answer(gate));});
  expect(w.calls).toHaveLength(3);expect(changed).not.toHaveBeenCalled();expect(screen.queryByTestId("desk-open")).toBeNull();
});

// Discovery is unlocked only by the exact reviewed signed-in result. The next
// choices are local and do not silently inherit any rights from that result.
test.each([
 ["en","yes","yes","yes","ready","ready"],
 ["te","yes","no","yes","held","ready"],
 ["hi","yes","yes","unsure","ready","unknown"],
 ["en","no","unsure","yes","held","held"],
 ["te","unsure","yes","yes","unknown","unknown"],
] as const)("current discovery compares separately in %s (%s/%s/%s)",async (lang,time,tools,person,sample,conversation)=>{
 const w=await app(lang);
 expect(screen.queryByTestId("reviewed-discovery-open")).toBeNull();
 await intent(w,"discover","available_tools_time_reported","compare_no_spend_tasks");
 expect(w.calls).toHaveLength(1);click("reviewed-discovery-open");
 for(const f of ["time","tools","person"])expect(q("reviewed-discovery-"+f)).toHaveValue("");
 expect(q("reviewed-discovery-compare")).toBeDisabled();
 set("reviewed-discovery-time",time);set("reviewed-discovery-tools",tools);set("reviewed-discovery-person",person);
 const prior=retained("reviewed-discovery-compare");
 click("reviewed-discovery-compare");
 expect(q("reviewed-discovery-oneExample")).toHaveAttribute("data-status",sample);
 expect(q("reviewed-discovery-guidedStep")).toHaveAttribute("data-status",conversation);
 set("reviewed-discovery-time",time==="yes"?"no":"yes");
 act(()=>prior());expect(screen.queryByTestId("reviewed-discovery-result")).toBeNull();
 click("reviewed-discovery-close"); click("reviewed-discovery-open");
 expect(q("reviewed-discovery-time")).toHaveValue("");expect(w.calls).toHaveLength(1);
 expect(w.apply).not.toHaveBeenCalled();expect(w.legacy).not.toHaveBeenCalled();expect(w.voice).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
},15000);
test.each([
 ["discover","unknown","clarify_available_tools_time","needs_clarification"],
 ["critique","buyer_signal_reported","ask_buyer_alternative","one_check"],
 ["operate","payment_status_question","check_payment_record","one_check"],
] as const)("does not offer the discovery comparison for %s/%s",async(p,b,c,status)=>{
 const w=await app("en");await intent(w,p,b,c,status);expect(screen.queryByTestId("reviewed-discovery-open")).toBeNull();
});
test("hide and reveal ends the reviewed discovery visit, including old comparison controls",async()=>{
 const w=await app("en");await intent(w,"discover","available_tools_time_reported","compare_no_spend_tasks");
 click("reviewed-discovery-open");for(const f of ["time","tools","person"])set("reviewed-discovery-"+f,"yes");
 const old=retained("reviewed-discovery-compare");
 act(()=>{const toggle=q("header-privacy-toggle");toggle.click();toggle.click();old();});
 expect(screen.queryByTestId("reviewed-discovery-panel")).toBeNull();expect(screen.queryByTestId("reviewed-discovery-result")).toBeNull();expect(w.calls).toHaveLength(1);
});

test.each([
 ["en","oneExample","sampleMiss","guidedStep"],["te","guidedStep","described","oneExample"],["hi","oneExample","notTried","guidedStep"],
] as const)("signed-in founder chooses %s first trial, records only an explicit observation",async(locale,kind,outcome,other)=>{
 const w=await app(locale);
 await intent(w,"discover","available_tools_time_reported","compare_no_spend_tasks");
 click("reviewed-discovery-open");for(const f of ["time","tools","person"])set("reviewed-discovery-"+f,"yes");
 click("reviewed-discovery-compare");const oldChoose=retained("reviewed-discovery-choose-"+other);
 click("reviewed-discovery-choose-"+kind);
 expect(q("reviewed-discovery-brief")).toHaveAttribute("data-kind",kind);
 expect(q("reviewed-discovery-outcome")).toHaveValue("");expect(q("reviewed-discovery-use-outcome")).toBeDisabled();
 set("reviewed-discovery-outcome",outcome);expect(screen.queryByTestId("reviewed-discovery-next-step")).toBeNull();
 const oldSave=retained("reviewed-discovery-use-outcome");click("reviewed-discovery-use-outcome");
 expect(q("reviewed-discovery-next-step")).toHaveAttribute("data-observation",outcome);
 click("reviewed-discovery-back");act(()=>{oldChoose();oldSave();});
 expect(screen.queryByTestId("reviewed-discovery-brief")).toBeNull();click("reviewed-discovery-choose-"+other);
 expect(q("reviewed-discovery-brief")).toHaveAttribute("data-kind",other);expect(q("reviewed-discovery-outcome")).toHaveValue("");
 set("reviewed-discovery-time","no");act(()=>oldSave());expect(screen.queryByTestId("reviewed-discovery-brief")).toBeNull();
 click("reviewed-discovery-compare");
 expect(screen.queryByTestId("reviewed-discovery-choose-"+kind)).toBeNull();
 expect(screen.queryByTestId("reviewed-discovery-choose-"+other)).toBeNull();
 expect(w.calls).toHaveLength(1);expect(w.storage).not.toHaveBeenCalled();expect(w.apply).not.toHaveBeenCalled();expect(w.voice).not.toHaveBeenCalled();
},15000);
test("only the feasible route can be chosen; observation does not survive close and reopen",async()=>{
 const w=await app("en");await intent(w,"discover","available_tools_time_reported","compare_no_spend_tasks");
 click("reviewed-discovery-open");set("reviewed-discovery-time","yes");set("reviewed-discovery-tools","unsure");set("reviewed-discovery-person","yes");click("reviewed-discovery-compare");
 expect(screen.queryByTestId("reviewed-discovery-choose-oneExample")).toBeNull();click("reviewed-discovery-choose-guidedStep");
 expect(q("reviewed-discovery-outcome")).not.toHaveTextContent("The sample met the check I chose");
 set("reviewed-discovery-outcome","noConversation");click("reviewed-discovery-use-outcome");expect(q("reviewed-discovery-next-step")).toHaveTextContent("Do not count this as rejection");
 click("reviewed-discovery-close");click("reviewed-discovery-open");expect(q("reviewed-discovery-person")).toHaveValue("");expect(screen.queryByTestId("reviewed-discovery-brief")).toBeNull();
 expect(w.calls).toHaveLength(1);
});

test.each([
 ["en","oneExample","sampleMiss","onePart","sampleFail"],
 ["hi","oneExample","sampleMet","repeat","samplePass"],
 ["te","guidedStep","described","workaround","account"],
 ["hi","guidedStep","noneDescribed","longest","unclear"],
] as const)("revises only the chosen trial and starts a new observation in %s: %s/%s",async(l,kind,first,changeKey,second)=>{
 const w=await app(l);await intent(w,"discover","available_tools_time_reported","compare_no_spend_tasks");
 click("reviewed-discovery-open");for(const f of ["time","tools","person"])set("reviewed-discovery-"+f,"yes");
 click("reviewed-discovery-compare");click("reviewed-discovery-choose-"+kind);set("reviewed-discovery-outcome",first);
 expect(screen.queryByTestId("reviewed-revised-open")).toBeNull();click("reviewed-discovery-use-outcome");click("reviewed-revised-open");
 expect(q("reviewed-revised-change")).toHaveValue("");expect(q("reviewed-revised-capacity")).not.toBeChecked();
 set("reviewed-revised-change",changeKey);expect(q("reviewed-revised-preview")).toBeDisabled();click("reviewed-revised-capacity");click("reviewed-revised-preview");
 expect(q("reviewed-revised-instruction")).toHaveAttribute("data-change",changeKey);expect(screen.queryByTestId("reviewed-revised-outcome")).toBeNull();
 const oldAdopt=retained("reviewed-revised-adopt");click("reviewed-revised-adopt");
 expect(q("reviewed-discovery-next-step")).toHaveAttribute("data-observation",first);
 expect(q("reviewed-revised-outcome")).toHaveValue("");expect(q("reviewed-revised-unknown")).toBeVisible();expect(q("reviewed-revised-record")).toBeDisabled();
 set("reviewed-revised-outcome",second);click("reviewed-revised-record");expect(q("reviewed-revised-reported")).toHaveAttribute("data-outcome",second);
 click("reviewed-revised-edit");act(()=>oldAdopt());expect(screen.queryByTestId("reviewed-revised-reported")).toBeNull();expect(q("reviewed-revised-preview")).toBeDisabled();expect(q("reviewed-revised-capacity")).not.toBeChecked();
 set("reviewed-discovery-outcome","notTried");click("reviewed-discovery-use-outcome");expect(screen.queryByTestId("reviewed-revised-panel")).toBeNull();expect(screen.queryByTestId("reviewed-revised-open")).toBeNull();expect(w.calls).toHaveLength(1);expect(w.storage).not.toHaveBeenCalled();expect(w.apply).not.toHaveBeenCalled();
},15000);
test("a missed conversation is not an observed difficulty and cannot seed a changed trial",async()=>{
 const w=await app("en");await intent(w,"discover","available_tools_time_reported","compare_no_spend_tasks");
 click("reviewed-discovery-open");for(const f of ["time","tools","person"])set("reviewed-discovery-"+f,"yes");click("reviewed-discovery-compare");click("reviewed-discovery-choose-guidedStep");set("reviewed-discovery-outcome","noConversation");click("reviewed-discovery-use-outcome");expect(screen.queryByTestId("reviewed-revised-open")).toBeNull();expect(w.calls).toHaveLength(1);
});

const remoteId=(v:string)=>"discovery-service-"+v;
const serviceReply=(language:Locale)=>({version:"discovery_compare_v1",language,evidence:"founder_report_only",action_authorized:false,
  options:[{route:"sample",status:"ready",requirements:["time","tools"],blocked_by:[],unknowns:[]},
    {route:"conversation",status:"unknown",requirements:["time","person"],blocked_by:[],unknowns:["person"]}],
  next:"plan_sample",question:"ask_person"});
async function serviceChoices(locale:Locale,enabled=true){
  const w=await app(locale,{discovery:enabled});await intent(w,"discover","available_tools_time_reported","compare_no_spend_tasks");
  click("reviewed-discovery-open");set("reviewed-discovery-time","yes");set("reviewed-discovery-tools","yes");set("reviewed-discovery-person","unsure");click("reviewed-discovery-compare");
  return w;
}
test.each(["en","te","hi"] as const)("discovery service %s: consented checked packet, reasons and fresh first trial in the signed-in app",async locale=>{
  const w=await serviceChoices(locale);await screen.findByTestId(remoteId("open"));click(remoteId("open"));
  const packet={version:"discovery_compare_v1",purpose:"compare_no_spend_trials",confirmed:true,language:locale,time:"yes",tools:"yes",person:"unknown"};
  expect(JSON.parse(q(remoteId("packet")).textContent!)).toEqual(packet);expect(w.compare).not.toHaveBeenCalled();
  const registered=registeredDiscovery.cases.find(r=>r.request.language===locale&&r.request.time==="yes"&&r.request.tools==="yes"&&r.request.person==="unknown")!;
  w.compare.mockResolvedValueOnce(answer(registered.response,registered.status));click(remoteId("send"));await screen.findByTestId(remoteId("result"));
  expect(w.compare).toHaveBeenCalledTimes(1);const call=w.calls.find(c=>c.url.pathname==="/v1/cofounder/reviewed-discovery/compare")!;
  expect(call.init.method).toBe("POST");expect(call.init.redirect).toBe("error");expect(call.init.credentials).toBe("omit");expect(call.init.cache).toBe("no-store");
  expect((call.init.headers as Record<string,string>).Authorization).toBe("Bearer "+TOKEN);expect(JSON.parse(String(call.init.body))).toEqual(packet);
  expect(q(remoteId("result"))).toHaveAttribute("data-next","plan_sample");expect(q(remoteId("conversation"))).toHaveAttribute("data-status","unknown");
  click(remoteId("question"));expect(q("reviewed-discovery-person")).toHaveFocus();click(remoteId("use-sample"));
  expect(q("reviewed-discovery-brief")).toHaveAttribute("data-kind","oneExample");expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
},15000);
test("switch off leaves the complete local comparison usable without any optional packet or request",async()=>{
  const w=await serviceChoices("en",false);expect(screen.queryByTestId(remoteId("open"))).toBeNull();
  click("reviewed-discovery-choose-oneExample");expect(q("reviewed-discovery-brief")).toBeVisible();expect(w.compare).not.toHaveBeenCalled();
});
test("an edited answer or revoked scope cannot reuse consent or render a stale discovery service response",async()=>{
  const w=await serviceChoices("en");await screen.findByTestId(remoteId("open"));click(remoteId("open"));const old=retained(remoteId("send"));
  set("reviewed-discovery-tools","no");set("reviewed-discovery-tools","yes");click("reviewed-discovery-compare");act(()=>old());
  expect(w.compare).not.toHaveBeenCalled();await screen.findByTestId(remoteId("open"));click(remoteId("open"));
  let resolve!:(v:Response)=>void;w.compare.mockImplementationOnce(()=>new Promise(r=>resolve=r));click(remoteId("send"));
  await waitFor(()=>expect(w.compare).toHaveBeenCalledTimes(1));set("reviewed-discovery-time","no");
  await act(async()=>{resolve(answer(serviceReply("en")));await Promise.resolve();});
  expect(screen.queryByTestId(remoteId("result"))).toBeNull();expect(w.apply).not.toHaveBeenCalled();
});
test("a plausible but contradictory returned choice cannot be used; a local trial is still available",async()=>{
  const w=await serviceChoices("en");await screen.findByTestId(remoteId("open"));click(remoteId("open"));
  const bad={...serviceReply("en"),action_authorized:true};w.compare.mockResolvedValueOnce(answer(bad));click(remoteId("send"));
  await screen.findByTestId(remoteId("unavailable"));expect(screen.queryByTestId(remoteId("result"))).toBeNull();click(remoteId("cancel"));
  click("reviewed-discovery-choose-oneExample");expect(q("reviewed-discovery-brief")).toBeVisible();
});

const earn=(k:string)=>"earning-offer-"+k;
async function startOffers(loc:Locale,opts:{remote?:boolean;offers?:boolean;unknownBasis?:boolean}={}){
  const w=await app(loc,{discovery:opts.remote!==false,offers:opts.offers!==false});
  if(opts.unknownBasis)await intent(w,"discover","unknown","clarify_available_tools_time","needs_clarification");
  else await intent(w,"discover","available_tools_time_reported","compare_no_spend_tasks");
  return w;
}
const offerFactKeys=["can_deliver","delivery_time","delivery_assets","buyer_reach","can_guide","guidance_time","guidance_assets","learner_reach"] as const;
test.each([["en","deliver_task","task_discussed","Repair a bike brake"],["te","guide_one_step","step_discussed","సైకిల్ బ్రేక్ సరిచేయడం"],
 ["hi","guide_one_step","declined","साइकिल का ब्रेक ठीक करना"]] as const)("signed-in %s skill → two earning hypotheses → chosen first trial → founder observation, no prior trial required",async(loc,route,observed,skill)=>{
  const w=await startOffers(loc,{unknownBasis:loc==="te"});await screen.findByTestId(earn("open"));click(earn("open"));
  expect(screen.queryByTestId("reviewed-discovery-panel")).toBeNull();set(earn("task"),skill);set(earn("shape"),"service_task");
  const fixture=earningCases.cases.find(x=>x.name==="both_mixed"&&x.request.language===loc)!;
  for(const k of offerFactKeys)set(earn(k),fixture.request[k]);
  click(earn("review"));expect(w.compare).not.toHaveBeenCalled();expect(JSON.parse(q(earn("packet")).textContent!)).toEqual(fixture.request);
  expect(q(earn("packet")).textContent).not.toContain(skill);w.compare.mockResolvedValueOnce(answer(fixture.response,200));click(earn("send"));
  await screen.findByTestId(earn("result"));expect(q(earn("deliver_task"))).toHaveAttribute("data-state","scope_offer");
  expect(q(earn("guide_one_step"))).toHaveAttribute("data-state","ask_interest");
  const call=w.calls[w.calls.length-1];expect(call.url.pathname).toBe("/v1/cofounder/reviewed-discovery/compare");
  expect(JSON.parse(String(call.init.body))).toEqual(fixture.request);expect(String(call.init.body)).not.toContain(skill);
  click(earn("choose-"+route));expect(q(earn("choice"))).toHaveTextContent(skill);
  expect(screen.queryByTestId(earn("observed"))).toBeNull();click(earn("start"));expect(q(earn("observed"))).toHaveValue("");
  expect(screen.queryByTestId(earn("observed-next"))).toBeNull();set(earn("observed"),observed);
  click(earn("review-observation"));expect(q(earn("observed-next"))).toHaveAttribute("data-observation",observed);
  click(earn("reject"));expect(q(earn("blank"))).toBeVisible();click(earn("open"));
  expect(q(earn("task"))).toHaveValue("");expect(q(earn("shape"))).toHaveValue("");
  expect(w.compare).toHaveBeenCalledTimes(1);expect(w.apply).not.toHaveBeenCalled();expect(w.legacy).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
},15000);
test("unknowns can be compared with no eight-field form; outside ideas do not get service/teaching advice or an upload",async()=>{
  const w=await startOffers("en");await screen.findByTestId(earn("open"));click(earn("open"));set(earn("shape"),"outside");
  expect(q(earn("outside"))).toBeVisible();expect(screen.queryByTestId(earn("review"))).toBeNull();expect(w.compare).not.toHaveBeenCalled();
  set(earn("shape"),"service_task");click(earn("review"));const p=JSON.parse(q(earn("packet")).textContent!);
  expect(offerFactKeys.every(k=>p[k]==="unknown")).toBe(true);
  const fx=earningCases.cases.find(c=>c.name==="two_pending"&&c.request.language==="en")!;
  click(earn("edit"));for(const k of offerFactKeys){if(fx.request[k]!=="unknown")set(earn(k),fx.request[k]);}
  click(earn("review"));w.compare.mockResolvedValueOnce(answer(fx.response));click(earn("send"));await screen.findByTestId(earn("clarify"));
  expect(screen.queryByTestId(earn("choose-deliver_task"))).toBeNull();click(earn("clarify"));expect(q(earn("can_deliver"))).toHaveFocus();
});
test("late or contradictory offer result cannot become an earning option; declining while pending makes the old answer inert",async()=>{
  const w=await startOffers("en");await screen.findByTestId(earn("open"));click(earn("open"));set(earn("shape"),"service_task");
  const fx=earningCases.cases.find(c=>c.name==="both_mixed"&&c.request.language==="en")!;
  for(const k of offerFactKeys)set(earn(k),fx.request[k]);click(earn("review"));
  w.compare.mockResolvedValueOnce(answer({...fx.response,action_authorized:true}));click(earn("send"));await screen.findByTestId(earn("unavailable"));
  expect(screen.queryByTestId(earn("result"))).toBeNull();click(earn("edit"));click(earn("review"));
  let done!:(r:Response)=>void;w.compare.mockImplementationOnce(()=>new Promise(r=>done=r));click(earn("send"));
  await waitFor(()=>expect(w.compare).toHaveBeenCalledTimes(2));click(earn("reject"));await act(async()=>{done(answer(fx.response));});
  expect(q(earn("blank"))).toBeVisible();expect(screen.queryByTestId(earn("result"))).toBeNull();expect(w.apply).not.toHaveBeenCalled();
});
test.each([[false,true],[true,false]])("earning options need both independent switches (%s,%s)",async(remote,offers)=>{
  const w=await startOffers("en",{remote,offers});expect(screen.queryByTestId(earn("open"))).toBeNull();expect(w.compare).not.toHaveBeenCalled();
  expect(q("reviewed-discovery-open")).toBeVisible();
});

const unitId=(k:string)=>"chosen-unit-"+k;
async function chosenTrial(locale:Locale,route:"deliver_task"|"guide_one_step",observation:"task_discussed"|"step_discussed"|"no_answer"|"not_tried"|"declined"){
  const w=await startOffers(locale,{unknownBasis:true});await screen.findByTestId(earn("open"));click(earn("open"));
  set(earn("shape"),"service_task");set(earn("task"),"Fixture task");const fx=earningCases.cases.find(v=>v.name==="both_mixed"&&v.request.language===locale)!;
  for(const k of offerFactKeys)set(earn(k),fx.request[k]);click(earn("review"));w.compare.mockResolvedValueOnce(answer(fx.response));click(earn("send"));
  await screen.findByTestId(earn("result"));click(earn("choose-"+route));click(earn("start"));
  expect(screen.queryByTestId(unitId("open"))).toBeNull();set(earn("observed"),observation);click(earn("review-observation"));click(unitId("open"));return w;
}
const digitsFor=(text:string,locale:Locale)=>text.replace(/\d/g,k=>String.fromCharCode(k.charCodeAt(0)+(locale==="te"?0xc66-48:locale==="hi"?0x966-48:0)));
function priceUnit(locale:Locale,feeTiming="withheld"){
  set(unitId("gross"),digitsFor("205",locale));
  for(const [k,v,timing] of [["materials","100","before_work"],["transport","10","before_work"],["fee","5",feeTiming],["other","0","after_work"]]){
    set(unitId(k),digitsFor(v,locale));set(unitId(k+"-timing"),timing);}
  click(unitId("complete"));
}
function timeUnit(locale:Locale,available:string){for(const [k,v] of [["setupMinutes","5"],["unitMinutes","20"],["availableMinutes",available]])set(unitId(k),digitsFor(v,locale));}
function cashUnit(locale:Locale,date:string,amount:string){vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2032-02-12T05:00:00Z"));act(()=>window.dispatchEvent(new Event("focus")));set(unitId("needOn"),"2032-02-12");set(unitId("cashOn"),date);set(unitId("heldCash"),digitsFor(amount,locale));click(unitId("held"));}
test.each([["en","deliver_task","task_discussed"],["te","guide_one_step","step_discussed"],["hi","deliver_task","no_answer"]] as const)(
"chosen %s %s opens a fresh one-unit decision after trial, distinguishes retained margin, dated shortage and time capacity",async(loc,route,observation)=>{
  const w=await chosenTrial(loc,route,observation);const snapshot=w.calls.length;
  expect(q(unitId("panel"))).toHaveTextContent("Fixture task");expect(q(unitId("gross"))).toHaveValue("");expect(q(unitId("materials"))).toHaveValue("");
  expect(q(unitId("complete"))).not.toBeChecked();expect(q(unitId("held"))).not.toBeChecked();
  expect(!!screen.queryByTestId(unitId("hypothetical"))).toBe(observation==="no_answer");
  timeUnit(loc,"45");click(unitId("review"));expect(q(unitId("directCostPaise"))).toHaveAttribute("data-known","false");
  expect(q(unitId("maxUnits"))).toHaveTextContent(digitsFor("2",loc));expect(q(unitId("minutesForOne"))).toHaveTextContent(digitsFor("25",loc));
  priceUnit(loc);expect(screen.queryByTestId(unitId("result"))).toBeNull();cashUnit(loc,"2032-02-12","109.99");click(unitId("review"));
  expect(q(unitId("result"))).toHaveAttribute("data-unit",route==="deliver_task"?"job":"session");
  for(const [k,expected] of [["directCostPaise","115.00"],["marginPaise","90.00"],["upfrontPaise","110.00"],["cashGapPaise","0.01"]])
    expect(q(unitId(k)).textContent).toBe("\u20b9"+digitsFor(expected,loc));
  expect(q(unitId("cashShort"))).toBeVisible();expect(screen.queryByTestId(unitId("timeShort"))).toBeNull();
  set(unitId("fee-timing"),"before_work");expect(q(unitId("complete"))).not.toBeChecked();click(unitId("complete"));
  set(unitId("availableMinutes"),digitsFor("24",loc));set(unitId("heldCash"),digitsFor("115",loc));expect(q(unitId("held"))).not.toBeChecked();click(unitId("held"));
  click(unitId("review"));expect(q(unitId("cashGapPaise")).textContent).toBe("\u20b9"+digitsFor("0.00",loc));expect(q(unitId("timeShort"))).toBeVisible();
  expect(q(unitId("marginPaise")).textContent).toBe("\u20b9"+digitsFor("90.00",loc));expect(q(unitId("maxUnits")).textContent).toBe(digitsFor("0",loc));
  set(unitId("cashOn"),"2032-02-13");click(unitId("held"));click(unitId("review"));expect(q(unitId("cashGapPaise"))).toHaveAttribute("data-known","false");
  set(unitId("transport"),"");click(unitId("complete"));click(unitId("review"));expect(q(unitId("marginPaise"))).toHaveAttribute("data-known","false");
  expect(q(unitId("timeShort"))).toBeVisible();expect(w.calls.length).toBe(snapshot);expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
},15000);
test("new observation, reject and Hide prevent replaying a former unit review or reviving its figures",async()=>{
  const w=await chosenTrial("en","deliver_task","task_discussed");const stale=retained(unitId("review"));const calls=w.calls.length;
  priceUnit("en");click(unitId("review"));set(earn("observed"),"declined");expect(screen.queryByTestId(unitId("panel"))).toBeNull();click(earn("review-observation"));
  act(()=>stale());expect(screen.queryByTestId(unitId("result"))).toBeNull();click(unitId("open"));expect(q(unitId("hypothetical"))).toBeVisible();
  expect(q(unitId("gross"))).toHaveValue("");set(unitId("gross"),"19.95");const again=retained(unitId("review"));click(unitId("close"));act(()=>again());
  expect(screen.queryByTestId(unitId("result"))).toBeNull();click(unitId("open"));expect(q(unitId("gross"))).toHaveValue("");
  fireEvent.click(q("header-privacy-toggle"));act(()=>again());expect(screen.queryByTestId(unitId("panel"))).toBeNull();
  expect(w.calls.length).toBe(calls);expect(w.storage).not.toHaveBeenCalled();
});
test("a proposed deduction bigger than the gross needs fresh payout terms; zero cash needed is not shown",async()=>{
  const w=await chosenTrial("en","guide_one_step","not_tried");priceUnit("en");set(unitId("gross"),"4.99");
  timeUnit("en","45");cashUnit("en","2032-02-12","1000");click(unitId("review"));
  expect(q(unitId("paymentConflict"))).toBeVisible();expect(q(unitId("upfrontPaise"))).toHaveAttribute("data-known","false");
  expect(q(unitId("cashGapPaise"))).toHaveAttribute("data-known","false");expect(q(unitId("maxUnits"))).toHaveTextContent("2");
  expect(screen.queryByTestId(unitId("reviewScope"))).toBeNull();expect(w.apply).not.toHaveBeenCalled();
  set(unitId("gross"),"");click(unitId("review"));expect(q(unitId("pendingFee"))).toBeVisible();expect(q(unitId("cashGapPaise"))).toHaveAttribute("data-known","false");
  expect(q(unitId("directCostPaise")).textContent).toBe("\u20b9115.00");
});

const gd=(k:string)=>"goods-offer-"+k;
const goodsKeys=["can_make","make_materials","make_time","make_handover","make_buyer_reach","resale_basis","resale_time","resale_handover","resale_buyer_reach"] as const;
async function startGoods(loc:Locale,opts:{goods?:boolean;offers?:boolean;discovery?:boolean}={}){
 const w=await app(loc,{goods:opts.goods!==false,offers:!!opts.offers,discovery:opts.discovery!==false});
 await intent(w,"discover","unknown","clarify_available_tools_time","needs_clarification");return w;
}
const goodsFixture=(n:string,l:Locale)=>registeredGoods.cases.find(r=>r.name===n&&r.request.language===l)!;
function fillGoods(n:string,loc:Locale,item="Fictional cloth cover per piece"){
 const fx=goodsFixture(n,loc);set(gd("item_shape"),"tangible_item");set(gd("item"),item);for(const k of goodsKeys)set(gd(k),fx.request[k]);click(gd("review"));
 expect(JSON.parse(q(gd("packet")).textContent!)).toEqual(fx.request);expect(q(gd("packet")).textContent).not.toContain(item);return fx;
}
test.each([["en","both_counted","make_to_order","buyer_spec"],["te","both_counted","resell_item","stock_mismatch"],
 ["hi","supplier_lead","resell_item","supplier_terms"],["en","supplier_matched","resell_item","supplier_unknown"]] as const)(
 "signed %s goods: %s chooses %s → private check → founder-reported %s, not an order or inventory",async(loc,n,route,observed)=>{
 const w=await startGoods(loc);await screen.findByTestId(gd("open"), {}, { timeout: 10_000 });click(gd("open"));expect(screen.queryByTestId(earn("open"))).toBeNull();
 const item="Fictional cloth cover per piece",fx=fillGoods(n,loc,item);expect(w.compare).not.toHaveBeenCalled();
 w.compare.mockResolvedValueOnce(answer(fx.response));click(gd("send"));await screen.findByTestId(gd("result"));expect(q(gd("result"))).toHaveAttribute("data-next",fx.response.next);
 click(gd("choose-"+route));expect(q(gd("trial"))).toHaveTextContent(item);expect(q(gd("trial"))).toHaveAttribute("data-check",fx.response.options.find(o=>o.route===route)!.next_test);
 const select=q(gd("observed")) as HTMLSelectElement;expect(select.value).toBe("");const allowed=[...select.options].map(x=>x.value);
 if(n.startsWith("supplier")){expect(q(gd("question-draft"))).toHaveTextContent(item);expect(allowed).not.toContain("buyer_spec");}
 else{expect(screen.queryByTestId(gd("question-draft"))).toBeNull();expect(allowed).not.toContain("supplier_terms");}
 set(gd("observed"),observed);expect(screen.queryByTestId(gd("next"))).toBeNull();click(gd("review-outcome"));expect(q(gd("next"))).toHaveAttribute("data-observation",observed);
 set(gd("observed"),"declined");expect(screen.queryByTestId(gd("next"))).toBeNull();click(gd("review-outcome"));expect(q(gd("next"))).toHaveAttribute("data-observation","declined");
 expect(JSON.parse(String(w.calls[w.calls.length-1].init.body))).toEqual(fx.request);
 click(gd("reject"));expect(q(gd("blank"))).toBeVisible();click(gd("open"));expect(q(gd("item"))).toHaveValue("");expect(w.compare).toHaveBeenCalledTimes(1);
 expect(w.apply).not.toHaveBeenCalled();expect(w.legacy).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
},15000);
test("no goods comparison for out-of-scope item; unknown reach with a supplier lead cannot become a ready resale offer",async()=>{
 const w=await startGoods("en");await screen.findByTestId(gd("open"));click(gd("open"));set(gd("item_shape"),"outside");
 expect(q(gd("outside"))).toBeVisible();expect(screen.queryByTestId(gd("review"))).toBeNull();set(gd("item_shape"),"tangible_item");click(gd("review"));
 const packet=JSON.parse(q(gd("packet")).textContent!);expect(goodsKeys.every(k=>packet[k]==="unknown")).toBe(true);
 click(gd("edit"));const fx=fillGoods("lead_buyer_missing","en");
 w.compare.mockResolvedValueOnce(answer(fx.response));click(gd("send"));await screen.findByTestId(gd("result"));
 expect(screen.queryByTestId(gd("choose-resell_item"))).toBeNull();click(gd("clarify"));expect(q(gd("resale_buyer_reach"))).toHaveFocus();expect(w.apply).not.toHaveBeenCalled();
});
test("switching to service retires a pending signed goods comparison and its sensitive local item; switching back begins blank",async()=>{
 const w=await startGoods("en",{offers:true});await screen.findByTestId(gd("open"));click(gd("open"));const fx=fillGoods("both_counted","en");const stale=retained(gd("send"));
 const d=deferred();w.compare.mockImplementationOnce(()=>d.promise);click(gd("send"));await waitFor(()=>expect(w.compare).toHaveBeenCalledTimes(1));
 click(earn("open"));expect(screen.queryByTestId(gd("panel"))).toBeNull();act(()=>stale());await act(async()=>{d.resolve(answer(fx.response));});
 expect(screen.queryByTestId(gd("result"))).toBeNull();click(gd("open"));expect(q(gd("item"))).toHaveValue("");expect(screen.queryByTestId(earn("panel"))).toBeNull();
 expect(w.compare).toHaveBeenCalledTimes(1);expect(w.apply).not.toHaveBeenCalled();
});
test("a source lead cannot use a plausible contradictory ready-stock response; ordinary local no-spend path stays available",async()=>{
 const w=await startGoods("hi");await screen.findByTestId(gd("open"));click(gd("open"));fillGoods("supplier_lead","hi");w.compare.mockResolvedValueOnce(answer(goodsFixture("both_counted","hi").response));
 click(gd("send"));await screen.findByTestId(gd("unavailable"));expect(screen.queryByTestId(gd("result"))).toBeNull();
 expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
});
test.each([[false,true],[true,false]])("goods work requires both independent flags: goods=%s base=%s",async(goods,discovery)=>{
 const w=await startGoods("en",{goods,discovery});expect(screen.queryByTestId(gd("open"))).toBeNull();expect(w.compare).not.toHaveBeenCalled();
});

const ic=(k:string)=>"idea-check-"+k;
test.each([["en-two","en","ask_buyer_current_alternative","buyer_reports_alternative_works","reconsider_differentiator","reported_words_not_observed_behavior"],
 ["te-talk","te","ask_buyer_current_alternative","buyer_reports_unmet_need","limited_retest","reported_words_not_observed_behavior"],
 ["hi-watch","hi","observe_current_process_without_contact","workflow_friction_observed","limited_retest","observed_workflow_not_buyer_preference"]] as const)(
 "actual V2 %s: choose returned check only, review %s %s, propose one changed feature and do a separate retest",async(n,loc,route,finding,decision,basis)=>{
 const w=await app(loc);await critique(w,fixture.cases.find(c=>c.name===n)!);await screen.findByTestId(ic("choose-"+route));const requests=w.calls.length;
 const other=route.startsWith("ask")?"observe_current_process_without_contact":"ask_buyer_current_alternative";expect(!!screen.queryByTestId(ic("choose-"+other))).toBe(n==="en-two");
 click(ic("choose-"+route));expect(q(ic("trial"))).toHaveAttribute("data-round","1");expect(q(ic("finding"))).toHaveValue("");
 const listed=[...(q(ic("finding")) as HTMLSelectElement).options].map(o=>o.value);expect(listed).not.toContain(route.startsWith("ask")?"workflow_observed_works":"buyer_reports_unmet_need");
 set(ic("finding"),finding);click(ic("review-finding"));expect(q(ic("decision"))).toHaveAttribute("data-decision",decision);expect(q(ic("decision"))).toHaveAttribute("data-basis",basis);
 expect(q(ic("use-change"))).toBeDisabled();const local=loc==="en"?"Offer just one pickup window.":loc==="te"?"రోజుకు ఒక సమయం మాత్రమే.":"केवल एक तय समय पर देना।";
 set(ic("difference"),local);expect(screen.queryByTestId(ic("retest-plan"))).toBeNull();click(ic("use-change"));
 expect(q(ic("retest-plan"))).toHaveAttribute("data-stage","proposed_not_tested");expect(q(ic("retest-plan"))).toHaveTextContent(local);
 const stale=retained(ic("retest"));set(ic("difference"),local+"?");act(()=>stale());expect(screen.queryByTestId(ic("retest-plan"))).toBeNull();expect(q(ic("trial"))).toHaveAttribute("data-round","1");
 click(ic("use-change"));click(ic("retest"));expect(q(ic("trial"))).toHaveAttribute("data-round","2");expect(q(ic("retest-brief"))).toHaveTextContent(local+"?");
 expect(q(ic("finding"))).toHaveValue("");expect(screen.queryByTestId(ic("decision"))).toBeNull();set(ic("finding"),"inconclusive");click(ic("review-finding"));
 expect(q(ic("decision"))).toHaveAttribute("data-decision","clarify");expect(screen.queryByTestId(ic("difference"))).toBeNull();
 click(ic("pause"));expect(q(ic("paused"))).toBeVisible();expect(screen.queryByTestId(ic("retest-brief"))).toBeNull();act(()=>stale());
 expect(w.calls.length).toBe(requests);expect(w.calls.every(c=>!String(c.init.body).includes(local))).toBe(true);expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
},15000);
test("clarification never becomes a usable check; earlier retained change cannot be adopted after source edit or Hide",async()=>{
 const w=await app("en");await critique(w,fixture.cases.find(c=>c.name==="en-hypothesis")!);expect(screen.queryByTestId(ic("panel"))).toBeNull();
 click("reviewed-critique-close");await critique(w,fixture.cases.find(c=>c.name==="en-two")!);await screen.findByTestId(ic("panel"));
 click(ic("choose-observe_current_process_without_contact"));set(ic("finding"),"not_tried");click(ic("review-finding"));
 expect(q(ic("decision"))).toHaveAttribute("data-decision","pause");expect(screen.queryByTestId(ic("use-change"))).toBeNull();
 set(ic("finding"),"workflow_observed_works");click(ic("review-finding"));set(ic("difference"),"One shorter prep step");const stale=retained(ic("use-change"));
 set("reviewed-critique-observation","no");act(()=>stale());expect(screen.queryByTestId(ic("panel"))).toBeNull();
 fireEvent.click(q("header-privacy-toggle"));act(()=>stale());expect(screen.queryByTestId(ic("retest-plan"))).toBeNull();
 expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
});

const rc=(k:string)=>"owner-receipt-"+k;
const FIRST_DEBT="11111111-1111-4111-8111-111111111111", SECOND_DEBT="22222222-2222-4222-8222-222222222222";
const creditAnswer=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"private, no-store",...(status===200?{"X-Sahayak-Credit-Basis":"owner-linked-reversals-v1"}:{})}});
const debtSnapshot=()=>{
 const r=(id:string,label:string,original:string,settled:string,outstanding:string)=>({txn_id:id,customer_label:label,original_amount_inr:original,
 settled_amount_inr:settled,outstanding_inr:outstanding,created_at:"2031-05-02T08:00:00+05:30",whatsapp_reminder_text:"PRIVATE NEVER SHARED",needs_review:false,over_settled_discrepancy_inr:"0.00"});
 return {entries:[r(FIRST_DEBT,"Private same-name fixture","200.00","50.00","150.00"),r(SECOND_DEBT,"Private same-name fixture","85.40","10.00","75.40"),
  r("33333333-3333-4333-8333-333333333333","Fully recorded","11.00","11.00","0.00")],
  total_owed_to_me_inr:"225.40",open_accounts_count:2};};
test.each(["en","te","hi"] as const)("signed %s returning owner chooses one actual receivable and gets a reconciliation step without applying any receipt",async loc=>{
 const w=await app(loc);await intent(w,"operate","payment_status_question","check_payment_record");
 await screen.findByTestId(rc("open"));expect(w.debt).not.toHaveBeenCalled();click(rc("open"));expect(w.debt).not.toHaveBeenCalled();
 w.debt.mockResolvedValueOnce(creditAnswer(debtSnapshot()));click(rc("read"));await screen.findByTestId("f04-due-select");
 expect(w.debt).toHaveBeenCalledTimes(1);const call=w.calls[w.calls.length-1];expect(call.url.pathname).toBe("/v1/ops/udhaar");
 expect(call.init.method??"GET").toBe("GET");expect(call.init.body).toBeUndefined();const committed=w.calls.length;
 const sel=q("f04-due-select") as HTMLSelectElement;expect(sel.value).toBe("");expect([...sel.options].map(o=>o.value)).toEqual(["",FIRST_DEBT,SECOND_DEBT]);
 expect(screen.queryByTestId(rc("inconsistent"))).toBeNull();expect(screen.queryByTestId("f04-due-records")).toBeNull();
 set("f04-due-select",SECOND_DEBT);expect(q(rc("source")).textContent).toContain("\u20b9"+digitsFor("85.40",loc));expect(q(rc("source")).textContent).toContain("\u20b9"+digitsFor("10.00",loc));
 set("f04-due-mode","received");set("f04-due-relation","new_excluded");set("f04-due-amount",digitsFor("50.05",loc));click("f04-due-review");
 expect(q("f04-due-remaining").textContent).toBe("\u20b9"+digitsFor("25.35",loc));expect(q(rc("decision"))).toHaveAttribute("data-reason","partial");click(rc("use"));
 expect(q(rc("plan"))).toHaveTextContent("Private same-name fixture");expect(q(rc("plan"))).toHaveTextContent("2031-05-02");
 set("f04-due-amount",digitsFor("75.40",loc));expect(screen.queryByTestId(rc("plan"))).toBeNull();click("f04-due-review");expect(q(rc("decision"))).toHaveAttribute("data-reason","full");
 const stale=retained(rc("use"));set("f04-due-select",FIRST_DEBT);act(()=>stale());expect(screen.queryByTestId(rc("plan"))).toBeNull();
 set("f04-due-mode","unknown");click("f04-due-review");expect(q(rc("decision"))).toHaveAttribute("data-reason","unknownResult");expect(screen.queryByTestId("f04-due-remaining")).toBeNull();
 set("f04-due-mode","received");set("f04-due-relation","new_excluded");set("f04-due-amount",digitsFor("300",loc));click("f04-due-review");expect(q(rc("decision"))).toHaveAttribute("data-reason","above");expect(screen.queryByTestId("f04-due-remaining")).toBeNull();
 set("f04-due-mode","none");click("f04-due-review");expect(q(rc("decision"))).toHaveAttribute("data-reason","no_receipt");
 expect(document.body.textContent).not.toContain("PRIVATE NEVER SHARED");expect(w.calls.length).toBe(committed);
 expect(w.calls.every(c=>!String(c.init.body).includes("Private same-name")&&!String(c.init.body).includes("75.40"))).toBe(true);
 expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();click(rc("close"));expect(screen.queryByTestId(rc("panel"))).toBeNull();
},15000);
test("withdrawn operating review cannot reopen the ledger or show late private reception; no generic handover path auto-loads records",async()=>{
 const w=await app("en");await intent(w,"operate","payment_status_question","check_payment_record");await screen.findByTestId(rc("open"));
 click(rc("open"));const stale=retained(rc("read")),wait=deferred();w.debt.mockImplementationOnce(()=>wait.promise);click(rc("read"));await waitFor(()=>expect(w.debt).toHaveBeenCalledTimes(1));
 fireEvent.click(q("header-privacy-toggle"));act(()=>stale());await act(async()=>{wait.resolve(creditAnswer(debtSnapshot()));});expect(screen.queryByTestId(rc("panel"))).toBeNull();
 expect(document.body.textContent).not.toContain("Private same-name fixture");expect(w.debt).toHaveBeenCalledTimes(1);expect(w.apply).not.toHaveBeenCalled();
});

const hand=(k:string)=>"owner-handover-"+k;
const recordedOrders=()=>{
 const row=(id:string,day:string,status:string,name:string)=>({id,record_version:4,status,scheduled_for:day,unit_label:"case",customer_label:"Synthetic buyer "+name,
   items:[{name,qty:11,unit:"pieces",price_inr:"98765.43",private_note:"NEVER READ INTO PLAN"}],amount_paid_inr:"91827.36",total_amount_inr:"99137.27","secret_extra":"NEVER READ INTO PLAN"});
 return [row("ok","2032-02-12","confirmed","Cloth bag"),row("later","2032-02-13","confirmed","Paper bag"),row("cancel","2032-02-11","cancelled","Cancelled"),
 row("dup","2032-02-14","confirmed","Repeated"),row("dup","2032-02-14","draft","Another"),row("timestamp","2032-02-11T23:00:00Z","confirmed","No local civil day")];};
test.each(["en","te","hi"] as const)("signed %s handover routes actual recorded item and fresh physical count into effort, split and later-date comparison",async loc=>{
 const w=await app(loc);await intent(w,"operate","handover_question","rehearse_handover");await screen.findByTestId(hand("open"));
 expect(w.orders).not.toHaveBeenCalled();click(hand("open"));expect(w.orders).not.toHaveBeenCalled();expect(screen.queryByTestId(rc("read"))).toBeNull();
 w.orders.mockResolvedValueOnce(answer(recordedOrders()));click(hand("read"));await screen.findByTestId("f04-day-open");
 expect(w.orders).toHaveBeenCalledTimes(1);const c=w.calls[w.calls.length-1],n=w.calls.length;expect(c.url.pathname).toBe("/v1/ops/orders");expect(c.init.method??"GET").toBe("GET");
 click("f04-day-open");expect(q(hand("dates"))).toHaveValue("");const dates=[...(q(hand("dates")) as HTMLSelectElement).options].map(o=>o.value);expect(dates).toEqual(["","2032-02-12","2032-02-13"]);
 set("f04-day-date","2032-02-18");expect(q(hand("no-match"))).toBeVisible();expect(screen.queryByTestId("f04-day-stock-select")).toBeNull();
 set(hand("dates"),"2032-02-12");click("f04-day-stock-select");expect(q("f04-day-stock-item")).toHaveTextContent("Cloth bag");expect(q("f04-day-stock-needed")).toHaveTextContent(digitsFor("11",loc));
 expect(q("f04-day-stock-count")).toHaveValue("");set("f04-day-stock-count",digitsFor("4",loc));click("f04-day-stock-attest");click("f04-day-stock-review");expect(q("f04-day-stock-gap")).toHaveTextContent(digitsFor("7",loc));
 for(const [k,v] of [["spare","70"],["each","20"],["setup","10"]])set("line-time-"+k,digitsFor(v,loc));click("line-time-confirm");click("line-time-review");
 expect(q("line-time-result")).toHaveAttribute("data-path","split");expect(q("line-time-extra")).toHaveTextContent(digitsFor("3",loc));expect(q("line-time-left")).toHaveTextContent(digitsFor("4",loc));
 click("line-time-ask");expect(q("line-time-next")).toBeVisible();click("line-time-dates");set("line-later-date","2032-02-13");set("line-later-free",digitsFor("140",loc));click("line-later-confirm");click("line-later-review");
 expect(q("line-later-result")).toHaveAttribute("data-comparison","less-short");expect(q("line-later-left")).toHaveTextContent(digitsFor("1",loc));
 expect(document.body.textContent).not.toMatch(/98765|91827|99137|NEVER READ INTO PLAN|Repeated|Cancelled/);expect(w.calls.length).toBe(n);expect(w.debt).not.toHaveBeenCalled();expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
 const stale=retained("line-later-review");set(hand("dates"),"2032-02-13");act(()=>stale());expect(screen.queryByTestId("line-later-result")).toBeNull();click("f04-day-stock-select");expect(q("f04-day-stock-count")).toHaveValue("");expect(q("f04-day-stock-item")).toHaveTextContent("Paper bag");
},15000);
test.each(["en","te","hi"] as const)("signed %s handover rechecks only the selected-date overload without changing the order",async loc=>{
 const w=await app(loc);await intent(w,"operate","handover_question","rehearse_handover");await screen.findByTestId(hand("open"));
 click(hand("open"));w.orders.mockResolvedValueOnce(answer(recordedOrders()));click(hand("read"));await screen.findByTestId("f04-day-open");
 click("f04-day-open");set(hand("dates"),"2032-02-12");
 for(const [k,v] of [["prep","120"],["available","90"]])set("f04-day-time-"+k,digitsFor(v,loc));
 set("f04-day-time-packing","included"); click("f04-day-time-review");
 expect(q("f04-day-time-gap")).toHaveTextContent(digitsFor("30",loc));
 const r=(k:string)=>"f04-day-recovery-"+k,n=w.calls.length;
 click(r("open"));expect(q(r("order"))).toHaveValue("");
 expect([...(q(r("order")) as HTMLSelectElement).options].map(o=>o.value)).toEqual(["","0"]);
 set(r("order"),"0");set(r("minutes"),digitsFor("100",loc));click(r("attest"));click(r("review"));
 expect(q(r("result"))).toHaveAttribute("data-outcome","better");expect(q(r("after"))).toHaveTextContent(digitsFor("10",loc));
 set(r("minutes"),digitsFor("70",loc));click(r("attest"));click(r("review"));
 expect(q(r("result"))).toHaveAttribute("data-outcome","fits"); expect(q(r("after"))).toHaveTextContent(digitsFor("0",loc));
 expect(w.calls.length).toBe(n);expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
 expect(document.body.textContent).not.toMatch(/98765|91827|99137|NEVER READ INTO PLAN/);
 const stale=retained(r("review"));set(hand("dates"),"2032-02-13");act(()=>stale());expect(screen.queryByTestId(r("result"))).toBeNull();
 expect(q("f04-day-time-prep")).toHaveValue("");
},15000);
test("empty eligible order dates, refresh and late reply under privacy never create a selected line or autoreschedule",async()=>{
 const w=await app("en");await intent(w,"operate","handover_question","rehearse_handover");await screen.findByTestId(hand("open"));click(hand("open"));w.orders.mockResolvedValueOnce(answer(recordedOrders().slice(2)));click(hand("read"));
 await screen.findByTestId(hand("empty"));expect(screen.queryByTestId("f04-day-open")).toBeNull();const reply=deferred(),stale=retained(hand("refresh"));
 w.orders.mockImplementationOnce(()=>reply.promise);click(hand("refresh"));await waitFor(()=>expect(w.orders).toHaveBeenCalledTimes(2));fireEvent.click(q("header-privacy-toggle"));act(()=>stale());
 await act(async()=>{reply.resolve(answer(recordedOrders()));});expect(screen.queryByTestId(hand("panel"))).toBeNull();expect(document.body.textContent).not.toContain("Cloth bag");expect(w.orders).toHaveBeenCalledTimes(2);expect(w.apply).not.toHaveBeenCalled();
});

test("rereading orders retires the exact selected line revision; a changed quantity must be selected and counted afresh",async()=>{
 const w=await app("en");await intent(w,"operate","handover_question","rehearse_handover");await screen.findByTestId(hand("open"));click(hand("open"));w.orders.mockResolvedValueOnce(answer(recordedOrders()));click(hand("read"));
 await screen.findByTestId("f04-day-open");click("f04-day-open");set(hand("dates"),"2032-02-12");click("f04-day-stock-select");set("f04-day-stock-count","4");click("f04-day-stock-attest");const stale=retained("f04-day-stock-review");
 const changed=recordedOrders();changed[0]={...changed[0],record_version:5,items:[{...changed[0].items[0],qty:7}]};w.orders.mockResolvedValueOnce(answer(changed));click(hand("refresh"));
 await screen.findByTestId("f04-day-open");act(()=>stale());expect(screen.queryByTestId("f04-day-stock-result")).toBeNull();click("f04-day-open");
 expect(q(hand("dates"))).toHaveValue("");set(hand("dates"),"2032-02-12");click("f04-day-stock-select");expect(q("f04-day-stock-needed")).toHaveTextContent("7");
 expect(q("f04-day-stock-count")).toHaveValue("");act(()=>stale());expect(screen.queryByTestId("f04-day-stock-result")).toBeNull();expect(w.orders).toHaveBeenCalledTimes(2);expect(w.apply).not.toHaveBeenCalled();
});
const literalId=(target:"task"|"item",k:string)=>"earning-literal-"+target+"-"+k;
test.each([["te","task","bag repair పని","marked"],["hi","item","kapde का cover","whole"],["en","task","silai repairing","whole"]] as const)
("A10 exact %s %s wording requires a separate local preview and never enters comparison wire",async(locale,target,words,mode)=>{
  const w=await app(locale,{discovery:true,offers:target==="task",goods:target==="item"});
  const raw=mode==="marked"?"naaku "+words+" telusu":words;change(raw);
  if(mode==="marked")mark(raw.indexOf(words),raw.indexOf(words)+words.length);
  await intent(w,"discover","unknown","clarify_available_tools_time","needs_clarification");
  const prefix=target==="task"?earn:gd;
  await screen.findByTestId(prefix("open"));click(prefix("open"));
  expect(q(prefix(target))).toHaveValue("");click(literalId(target,mode));
  expect(q(literalId(target,"literal"))).toHaveTextContent(words);expect(q(prefix(target))).toHaveValue("");
  expect(w.calls).toHaveLength(1);click(literalId(target,"confirm"));expect(q(prefix(target))).toHaveValue(words);
  if(target==="task"){
    expect(q(earn("shape"))).toHaveValue("");set(earn("shape"),"service_task");
    const fx=earningCases.cases.find(c=>c.name==="both_mixed"&&c.request.language===locale)!;
    for(const k of offerFactKeys)set(earn(k),fx.request[k]);click(earn("review"));expect(JSON.parse(q(earn("packet")).textContent!)).toEqual(fx.request);
    expect(q(earn("packet")).textContent).not.toContain(words);w.compare.mockResolvedValueOnce(answer(fx.response));click(earn("send"));
    await screen.findByTestId(earn("result"));click(earn("choose-deliver_task"));click(earn("start"));
    expect(q(earn("first-trial"))).toBeVisible();expect(q(earn("result"))).toHaveTextContent(words);
  }else{
    expect(q(gd("item_shape"))).toHaveValue("");set(gd("item_shape"),"tangible_item");
    const fx=goodsFixture("both_counted",locale);for(const k of goodsKeys)set(gd(k),fx.request[k]);
    click(gd("review"));expect(JSON.parse(q(gd("packet")).textContent!)).toEqual(fx.request);expect(q(gd("packet")).textContent).not.toContain(words);
    w.compare.mockResolvedValueOnce(answer(fx.response));click(gd("send"));await screen.findByTestId(gd("result"));
    click(gd("choose-make_to_order"));expect(q(gd("trial"))).toHaveTextContent(words);
  }
  expect(w.calls).toHaveLength(2);
  for(const call of w.calls)expect(String(call.init.body)).not.toContain(words);
  expect(w.voice).not.toHaveBeenCalled();expect(w.legacy).not.toHaveBeenCalled();expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
},15000);
test("A10 cancel, manual subject edit, source edit/undo and Hide retire old preview/facts",async()=>{
  const w=await app("te",{discovery:true,offers:true});const text="bag repair పని";change(text);
  await intent(w,"discover","unknown","clarify_available_tools_time","needs_clarification");await screen.findByTestId(earn("open"));click(earn("open"));
  click(literalId("task","whole"));click(literalId("task","cancel"));expect(q(earn("task"))).toHaveValue("");
  click(literalId("task","whole"));click(literalId("task","confirm"));set(earn("shape"),"service_task");set(earn("can_deliver"),"yes");
  set(earn("task"),"new task");expect(q(earn("shape"))).toHaveValue("");set(earn("shape"),"service_task");expect(q(earn("can_deliver"))).toHaveValue("");
  set(earn("task"),"");click(literalId("task","whole"));const old=retained(literalId("task","confirm"));change("another task");change(text);
  act(()=>old());expect(screen.queryByTestId(earn("panel"))).toBeNull();
  await intent(w,"discover","unknown","clarify_available_tools_time","needs_clarification");await screen.findByTestId(earn("open"));click(earn("open"));
  expect(q(earn("task"))).toHaveValue("");click(literalId("task","whole"));const hidden=retained(literalId("task","confirm"));
  click("header-privacy-toggle");act(()=>hidden());expect(screen.queryByTestId(earn("panel"))).toBeNull();
  expect(w.compare).not.toHaveBeenCalled();expect(w.apply).not.toHaveBeenCalled();
},15000);
test("A10 whole-source private guard does not reuse a harmless interior of a sensitive input",async()=>{
  const w=await app("en",{discovery:true,offers:true});const raw="repair bags phone: 9999999999";change(raw);mark(0,"repair bags".length);
  await intent(w,"discover","unknown","clarify_available_tools_time","needs_clarification");await screen.findByTestId(earn("open"));click(earn("open"));
  click(literalId("task","marked"));expect(q(literalId("task","hold"))).toBeVisible();expect(screen.queryByTestId(literalId("task","literal"))).toBeNull();
  expect(q(earn("task"))).toHaveValue("");expect(w.compare).not.toHaveBeenCalled();
},15000);

test("A10 selection changes retire captured marked-word consent rather than applying a different selected phrase",async()=>{
  const w=await app("en",{discovery:true,offers:true});const raw="repair bags and stitch covers";change(raw);mark(0,"repair bags".length);
  await intent(w,"discover","unknown","clarify_available_tools_time","needs_clarification");await screen.findByTestId(earn("open"));click(earn("open"));
  click(literalId("task","marked"));expect(q(literalId("task","literal"))).toHaveTextContent("repair bags");const old=retained(literalId("task","confirm"));
  mark(raw.indexOf("stitch covers"),raw.length);act(()=>old());expect(screen.queryByTestId(earn("panel"))).toBeNull();
  await intent(w,"discover","unknown","clarify_available_tools_time","needs_clarification");await screen.findByTestId(earn("open"));click(earn("open"));
  click(literalId("task","marked"));expect(q(literalId("task","literal"))).toHaveTextContent("stitch covers");expect(q(earn("task"))).toHaveValue("");
  click(literalId("task","confirm"));expect(q(earn("task"))).toHaveValue("stitch covers");expect(w.compare).not.toHaveBeenCalled();
},15000);

const channelId=(k:string)=>"trial-channel-"+k;
function checkReport(kind:"direct"|"seller"|"delivery",source:string){set(channelId(kind+"-status"),"reported_works");set(channelId(kind+"-source"),source);set(channelId(kind+"-checkedOn"),DATE);click(channelId(kind+"-scopeConfirmed"));}
test("A12 actual reviewed service trial opens direct-only pickup check without marketplace fields or request",async()=>{
  const w=await chosenTrial("en","deliver_task","task_discussed");const before=w.calls.length;click(channelId("open"));set(channelId("route"),"direct");
  expect(q(channelId("activity"))).toHaveValue("Fixture task");expect(screen.queryByTestId(channelId("workArea"))).toBeNull();expect(screen.queryByTestId(channelId("destination"))).toBeNull();
  set(channelId("asOf"),DATE);set(channelId("sellArea"),"Kurnool");checkReport("direct","buyer_confirmed");click(channelId("review"));
  expect(q(channelId("next"))).toHaveAttribute("data-next","review_direct");expect(q(channelId("direct-result"))).toHaveAttribute("data-state","reported_works");
  expect(w.calls).toHaveLength(before);expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
},15000);
test("A12 actual goods trial compares separate work/sell/destination scope and distinct founder-reported seller/coverage",async()=>{
  const w=await startGoods("te");await screen.findByTestId(gd("open"));click(gd("open"));
  const fx=fillGoods("both_counted","te");w.compare.mockResolvedValueOnce(answer(fx.response));click(gd("send"));await screen.findByTestId(gd("result"));click(gd("choose-make_to_order"));
  expect(screen.queryByTestId(channelId("open"))).toBeNull();set(gd("observed"),"buyer_spec");click(gd("review-outcome"));const before=w.calls.length;
  click(channelId("open"));set(channelId("route"),"compare");set(channelId("asOf"),DATE);set(channelId("sellArea"),"Vijayawada");checkReport("direct","own_check");
  set(channelId("workArea"),"Kurnool");set(channelId("platform"),"Fictional Platform");set(channelId("destination"),"500020");checkReport("seller","platform_written");click(channelId("review"));
  expect(q(channelId("seller-result"))).toHaveAttribute("data-state","reported_works");expect(q(channelId("delivery-result"))).toHaveAttribute("data-question","delivery_status");
  expect(q(channelId("next"))).toHaveAttribute("data-next","review_direct");checkReport("delivery","platform_support");click(channelId("review"));
  expect(q(channelId("next"))).toHaveAttribute("data-next","compare_routes");set(gd("observed"),"declined");expect(screen.queryByTestId(channelId("panel"))).toBeNull();
  expect(w.calls).toHaveLength(before);expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
},15000);

import {formatPaise} from "../../i18n/localNumbers";

async function quotePairForDecision(loc:Locale){
 const w=await startGoods(loc),item="Synthetic cloth sleeve",p=(s:string)=>"supplier-packs-"+s,
 r=(s:string)=>"supplier-reply-"+s,c=(s:string)=>"supplier-pack-cash-"+s;
 await screen.findByTestId(gd("open"));click(gd("open"));const fx=fillGoods("supplier_matched",loc,item);
 w.compare.mockResolvedValueOnce(answer(fx.response));click(gd("send"));await screen.findByTestId(gd("result"));click(gd("choose-resell_item"));
 set(gd("observed"),"supplier_terms");click(gd("review-outcome"));click(p("open"));const initial=paths(w);
 for(const [k,v] of Object.entries({saleUnit:"piece",packUnit:"piece",wanted:"7",perPack:"5",minimum:"minimum_packs",minPacks:"3",validFrom:"2032-02-27",validUntil:"2032-03-02",buyOn:"2032-03-01",packPrice:"121.05"}))set(p(k),v);
 click(p("match"));set(p("delivery"),"extra");set(p("delivery-amount"),"15.59");set(p("tax"),"no_extra");set(p("other"),"no_extra");click(p("complete"));set(p("payTiming"),"all_on_purchase");click(p("review"));
 click(r("open"));set(r("type"),"fresh_quote");const second=(s:string)=>r("second-"+s);
 for(const [k,v] of Object.entries({item,saleUnit:"piece",packUnit:"piece",perPack:"7",minimum:"no_minimum",validFrom:"2032-02-27",validUntil:"2032-03-02",packPrice:"301.02"}))set(second(k),v);
 click(second("match"));for(const k of ["delivery","tax","other"])set(second(k),"no_extra");click(second("complete"));set(second("payTiming"),"split_or_later");click(r("same"));click(r("review"));
 expect(q(r("result"))).toHaveAttribute("data-status","comparable");expect(screen.queryByTestId(c("open"))).toBeNull();
 return {w,r,c,initial,item};
}
test.each(["en","te","hi"] as const)("signed %s: compare supplier terms, choose one, check its payment-day cash without reusing the sibling or sending funds",async loc=>{
 const {w,r,c,initial}=await quotePairForDecision(loc);
 click(r("select-original"));click(c("open"));set(c("held-on"),"2020-02-29");set(c("amount"),"300.01");click(c("reserve"));click(c("review"));
 expect(q(c("result"))).toHaveAttribute("data-reason","short");expect(q(c("gap"))).toHaveTextContent(formatPaise(7873,loc));click(c("smaller"));
 click(r("select-second"));expect(screen.queryByTestId(c("gap"))).toBeNull();click(c("open"));expect(screen.queryByTestId(c("amount"))).toBeNull();click(c("review"));
 expect(q(c("result"))).toHaveAttribute("data-reason","unknown_due");click(c("terms"));expect(q(c("next"))).toBeVisible();click(r("choose-neither"));expect(q(r("neither-selected"))).toBeVisible();expect(screen.queryByTestId(c("panel"))).toBeNull();expect(screen.queryByTestId(c("open"))).toBeNull();expect(q(r("original"))).toBeVisible();expect(q(r("second"))).toBeVisible();
 expect(paths(w)).toEqual(initial);expect(w.apply).not.toHaveBeenCalled();
});

test.each(["en","te","hi"] as const)("joined %s one buyer response and selected lot give a conditional choice, never demand or payment",async loc=>{
 const {w,r,c,initial,item}=await quotePairForDecision(loc),j=(s:string)=>"selected-lot-"+s,b=(s:string)=>"lot-buyer-"+s;
 click(r("select-original"));click(c("open"));set(c("held-on"),"2020-02-29");set(c("amount"),"500");click(c("reserve"));click(c("review"));
 expect(q(c("result"))).toHaveAttribute("data-reason","covered");click(j("review"));expect(q(j("readback"))).toHaveAttribute("data-next","findBuyer");expect(screen.queryByTestId(j("gross"))).toBeNull();
 click(b("open"));set(b("response"),"stated_terms");for(const [k,v] of Object.entries({observedOn:"2020-03-01",appliesOn:"2032-03-01",item,unit:"piece",price:"55",units:"4"}))set(b(k),v);click(b("affirmed"));click(b("review"));
 expect(q(b("readback"))).toHaveAttribute("data-response","stated_terms");expect(q(c("result"))).toHaveAttribute("data-reason","covered");expect(screen.queryByTestId(j("readback"))).toBeNull();click(j("review"));
 expect(q(j("readback"))).toHaveAttribute("data-next","reduceMinimum");expect(q(j("used"))).toHaveTextContent("4");expect(q(j("other"))).toHaveTextContent("11");
 expect(q(j("gross"))).toHaveTextContent(formatPaise(22000,loc));expect(q(j("uncovered"))).toHaveTextContent(formatPaise(15874,loc));expect(q(j("numbers"))).toHaveAttribute("data-basis","supplier_only");
 click(j("adopt-next"));expect(q(j("readback"))).toHaveAttribute("data-status","adopted");const stale=retained(j("unresolved-next"));
 set(j("extra"),"10");set(j("fee"),"2");click(j("complete"));click(j("review"));act(()=>stale());
 expect(q(j("readback"))).toHaveAttribute("data-status","ready");expect(q(j("numbers"))).toHaveAttribute("data-basis","stated_direct_costs");expect(q(j("uncovered"))).toHaveTextContent(formatPaise(17674,loc));
 click(r("choose-neither"));expect(screen.queryByTestId(j("readback"))).toBeNull();expect(screen.queryByTestId(c("panel"))).toBeNull();expect(paths(w)).toEqual(initial);expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
});

test.each([["en","kg","2.5","1.5","80.00","57.33",14333,1668],["te","L","0.01","0.01","0.13","12.50",13,1],["hi","kg","2.5","1.5","80.00","57.33",14333,1668]] as const)("signed %s: measured buyer upper bound and unrounded comparison in %s",async(loc,unit,wanted,pack,packPrice,price,gross,short)=>{
 const w=await startGoods(loc),it="Synthetic measured goods",p=(k:string)=>"supplier-packs-"+k,r=(k:string)=>"supplier-reply-"+k,
 c=(k:string)=>"supplier-pack-cash-"+k,b=(k:string)=>"lot-buyer-"+k,j=(k:string)=>"selected-lot-"+k;
 await screen.findByTestId(gd("open"));click(gd("open"));const fx=fillGoods("supplier_matched",loc,it);w.compare.mockResolvedValueOnce(answer(fx.response));click(gd("send"));await screen.findByTestId(gd("result"));
 click(gd("choose-resell_item"));set(gd("observed"),"supplier_terms");click(gd("review-outcome"));click(p("open"));const initial=paths(w);set(p("measure"),unit);
 for(const [k,v] of Object.entries({packUnit:unit,wanted,perPack:pack,minimum:"no_minimum",validFrom:"2032-02-28",validUntil:"2032-03-02",buyOn:"2032-03-01",packPrice}))set(p(k),v);
 click(p("match"));for(const k of ["delivery","tax","other"])set(p(k),"no_extra");click(p("complete"));set(p("payTiming"),"all_on_purchase");click(p("review"));
 click(r("open"));set(r("type"),"no_reply");click(r("review"));click(r("select-original"));click(c("open"));set(c("held-on"),"2020-02-29");set(c("amount"),"200");click(c("reserve"));click(c("review"));
 expect(q(c("result"))).toHaveAttribute("data-reason","covered");click(b("open"));set(b("response"),"stated_terms");for(const [k,v] of Object.entries({item:it,unit,price,units:wanted,observedOn:"2020-02-29",appliesOn:"2032-03-01"}))set(b(k),v);
 click(b("affirmed"));click(b("review"));click(j("review"));expect(q(j("readback"))).toHaveAttribute("data-next","reduceMinimum");
 expect(q(j("gross"))).toHaveTextContent(formatPaise(gross,loc));expect(q(j("uncovered"))).toHaveTextContent(formatPaise(short,loc));expect(q(j("rounding"))).toBeVisible();expect(q(j("used"))).toHaveTextContent(unit);
 expect(paths(w)).toEqual(initial);expect(w.storage).not.toHaveBeenCalled();expect(w.apply).not.toHaveBeenCalled();
});

test.each(["en","te","hi"] as const)("signed %s: a reported response can lead to an independently scoped revised trial, never a cheaper order by assumption",async loc=>{
 const {w,r,c,initial,item}=await quotePairForDecision(loc), b=(s:string)=>"lot-buyer-"+s, z=(s:string)=>"lot-revision-"+s,p=(s:string)=>"lot-trial-pick-"+s,j=(s:string)=>"selected-lot-"+s;
 click(r("select-original"));click(c("open"));set(c("held-on"),"2020-02-29");set(c("amount"),"450");click(c("reserve"));click(c("review"));expect(q(c("result"))).toHaveAttribute("data-reason","covered");
 click(b("open"));set(b("response"),"stated_terms");for(const [k,v] of Object.entries({observedOn:"2020-02-29",appliesOn:"2032-03-01",item,unit:"piece",price:"55",units:"4"}))set(b(k),v);click(b("affirmed"));click(b("review"));
 click(z("open"));set(z("target"),"4");set(z("buyOn"),"2032-03-01");set(z("mode"),"no_reply");click(z("review"));expect(q(z("hold"))).toHaveAttribute("data-issue","no_reply");expect(screen.queryByTestId(p("panel"))).toBeNull();
 set(z("mode"),"same_conditions_reconfirmed");set(z("reported"),"2020-02-29");click(z("fresh"));click(z("review"));
 expect(q(p("outlay"))).toHaveTextContent(formatPaise(0,loc));expect(q(p("due"))).toHaveTextContent(formatPaise(0,loc));expect(q(p("surplus"))).toHaveTextContent("+3 piece");expect(screen.queryByTestId(c("result"))).toBeNull();
 click(p("revised"));expect(q(p("active"))).toHaveAttribute("data-target","revised");expect(q("revised-lot-buyer-open")).toBeVisible();expect(screen.queryByTestId("revised-lot-buyer-readback")).toBeNull();click(c("open"));
 expect(q(c("amount"))).toHaveValue("");click(c("review"));expect(q(c("result"))).toHaveAttribute("data-reason","unknown_cash");set(c("held-on"),"2020-03-01");set(c("amount"),"450");click(c("reserve"));click(c("review"));click(j("review"));expect(q(j("readback"))).toHaveAttribute("data-next","findBuyer");
 const stale=retained(p("previous"));click(p("pause"));act(()=>stale());expect(q(p("paused"))).toBeVisible();expect(screen.queryByTestId(c("open"))).toBeNull();click(p("previous"));expect(q(p("active"))).toHaveAttribute("data-target","previous");expect(screen.queryByTestId("revised-lot-buyer-open")).toBeNull();
 click(r("choose-neither"));expect(screen.queryByTestId(p("panel"))).toBeNull();expect(paths(w)).toEqual(initial);expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
});

test.each(["en","te","hi"] as const)("signed %s: check physically usable stock for the revised lot and reprice only the balance",async loc=>{
 const {w,r,c,initial}=await quotePairForDecision(loc),b=(s:string)=>"lot-buyer-"+s,z=(s:string)=>"lot-revision-"+s,p=(s:string)=>"lot-trial-pick-"+s,n=(s:string)=>"lot-stock-need-"+s,f=(s:string)=>"lot-physical-"+s;
 const day=(await import("./supplierPackCashMath")).businessDay();
 click(r("select-original"));click(b("open"));set(b("response"),"no_reply");click(b("review"));click(z("open"));
 set(z("target"),"4");set(z("buyOn"),"2032-03-01");set(z("mode"),"same_conditions_reconfirmed");set(z("reported"),day);click(z("fresh"));click(z("review"));click(p("revised"));click(n("open"));
 expect(q(n("unknown"))).toBeVisible();expect(screen.queryByTestId(c("open"))).toBeNull();click(f("open"));
 set(f("site"),"Trial table");set(f("countedOn"),day);click(f("sameSite"));click(f("sameItemAndUnit"));set(f("form"),"same");
 for(const [k,v] of Object.entries({onHand:"5",reserved:"2",unusable:"1"}))set(f(k),v);set(f("piles"),"separate");click(f("review"));
 expect(q(n("result"))).toHaveAttribute("data-kind","short_before_trial");expect(q(n("remaining"))).toHaveTextContent("2 piece");
 click(n("new"));expect(q(n("terms-packPrice"))).toHaveValue("");click(n("review"));expect(q(n("missing"))).toBeVisible();
 const t=(k:string)=>n("terms-"+k);for(const [k,v] of Object.entries({packUnit:"piece",perPack:"3",minimum:"minimum_packs",minPacks:"2",validFrom:"2032-02-27",validUntil:"2032-03-02",packPrice:"12.15"}))set(t(k),v);
 click(t("match"));for(const k of ["delivery","tax","other"])set(t(k),"no_extra");click(t("complete"));set(t("payTiming"),"split_or_later");click(n("affirm"));click(n("review"));expect(q(n("outlay"))).toHaveTextContent(formatPaise(2430,loc));
 click(c("open"));click(c("review"));expect(q(c("result"))).toHaveAttribute("data-reason","unknown_due");
 const stale=retained(n("review"));set(f("onHand"),"7");act(()=>stale());expect(screen.queryByTestId(n("quote"))).toBeNull();expect(q(n("unknown"))).toBeVisible();set(f("piles"),"separate");click(f("review"));
 expect(q(n("result"))).toHaveAttribute("data-kind","enough_before_trial");expect(screen.queryByTestId(n("new"))).toBeNull();click(p("pause"));expect(screen.queryByTestId(n("panel"))).toBeNull();expect(paths(w)).toEqual(initial);expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
});

test.each(["en","te","hi"] as const)("%s operating owner reconciles reported vs recorded basis on one exact credit sale, no payment action",async loc=>{
 const w=await app(loc);await intent(w,"operate","payment_status_question","check_payment_record");await screen.findByTestId(rc("open"));click(rc("open"));const s=debtSnapshot();
 s.entries[0]={...s.entries[0],original_amount_inr:"500.00",settled_amount_inr:"120.00",outstanding_inr:"380.00"};s.total_owed_to_me_inr="455.40";
 w.debt.mockResolvedValueOnce(creditAnswer(s));click(rc("read"));await screen.findByTestId("f04-due-select");
 set("f04-due-select",FIRST_DEBT);set("f04-due-mode","received");set("f04-due-amount",digitsFor("120",loc));click("f04-due-review");
 expect(q("f04-due-clarify")).toHaveAttribute("data-reason","unknown_basis");const n=w.calls.length,check=(mode:string,a:string,reason:string,remain:string,extra:string)=>{
 set("f04-due-relation",mode);set("f04-due-amount",digitsFor(a,loc));click("f04-due-review");expect(q("f04-due-remaining").textContent).toBe("₹"+digitsFor(remain,loc));expect(q("f04-due-additional").textContent).toBe("₹"+digitsFor(extra,loc));expect(q(rc("decision"))).toHaveAttribute("data-reason",reason);};
 check("already_reflected","120","already","380.00","0.00");check("total_received_to_date","120","cumulative","380.00","0.00");check("new_excluded","120","partial","260.00","120.00");check("total_received_to_date","150","cumulative","350.00","30.00");
 const adopt=retained(rc("use"));set("f04-due-select",SECOND_DEBT);set("f04-due-select",FIRST_DEBT);act(()=>adopt());expect(screen.queryByTestId(rc("plan"))).toBeNull();expect(screen.queryByTestId("f04-due-remaining")).toBeNull();
 set("f04-due-mode","received");set("f04-due-relation","total_received_to_date");set("f04-due-amount",digitsFor("0",loc));click("f04-due-review");expect(q("f04-due-clarify")).toHaveAttribute("data-reason","below_recorded");expect(screen.queryByTestId("f04-due-remaining")).toBeNull();
 expect(w.debt).toHaveBeenCalledTimes(1);expect(w.calls).toHaveLength(n);expect(w.storage).not.toHaveBeenCalled();expect(w.apply).not.toHaveBeenCalled();
},15000);

test.each(["en","te","hi"] as const)("%s owner receipt handoff holds the entire disputed ledger response instead of offering a false usable balance",async loc=>{
 const w=await app(loc);await intent(w,"operate","payment_status_question","check_payment_record");await screen.findByTestId(rc("open"));click(rc("open"));
 const s=debtSnapshot();s.entries[0]={...s.entries[0],settled_amount_inr:"230.00",outstanding_inr:"0.00",needs_review:true,over_settled_discrepancy_inr:"30.00"};s.total_owed_to_me_inr="75.40";s.open_accounts_count=1;
 w.debt.mockResolvedValueOnce(creditAnswer(s));click(rc("read"));const {debtCopy}=await import("../f04_operate/private-receipt-check");await waitFor(()=>expect(q("f04-due-read-status")).toHaveTextContent(debtCopy.unavailable[loc]));
 expect(screen.queryByTestId("f04-due-select")).toBeNull();expect(screen.queryByTestId(rc("source"))).toBeNull();expect(screen.queryByTestId(rc("plan"))).toBeNull();
 expect(document.body.textContent).not.toContain("Private same-name fixture");expect(w.debt).toHaveBeenCalledTimes(1);expect(w.apply).not.toHaveBeenCalled();expect(w.storage).not.toHaveBeenCalled();
},15000);
