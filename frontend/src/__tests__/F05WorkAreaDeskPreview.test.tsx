import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,test,vi} from "vitest";
import type {ReactNode} from "react";
import {App} from "../App";
import type {SessionContextValue} from "../app/SessionProvider";
import type {ReviewedDeskRequest,ReviewedDeskResponse} from "../api/client";

const f=vi.hoisted(()=>({s:null as SessionContextValue|null,wire:vi.fn(),forbid:vi.fn()}));
vi.mock("../app/SessionProvider",()=>({SessionProvider:({children}:{children:ReactNode})=>children,useSession:()=>f.s!}));
vi.mock("../api/client",async load=>{
  const r=await load<typeof import("../api/client")>();
  const blocked=Object.fromEntries(Object.keys(r.apiClient).map(k=>[k,()=>{f.forbid(k);throw Error(k); }]));
  return {...r,apiClient:{...blocked,getReviewedProfileBasis:r.apiClient.getReviewedProfileBasis,getWorkCatalogue:async(day:string,lang:"en"|"hi"|"te")=>({data:fakeNames(lang,day),displayDay:"2026-02-10"}),previewCatalogueWorkDesk:r.apiClient.previewCatalogueWorkDesk,
    listConsents:async()=>({consents:[]}),listSupportResources:async()=>[],listReferrals:async()=>[]}};
});
vi.mock("../offline/syncWorker",async load=>({...await load<typeof import("../offline/syncWorker")>(),
  getPendingOperationCount:async()=>0,setOfflineSyncOwner:()=>{},enqueueOfflineOperation:f.forbid}));
vi.mock("../app/coFounderStore",async load=>{
  const r=await load<typeof import("../app/coFounderStore")>();
  return {...r,loadCoFounderState:()=>r.EMPTY_COFOUNDER_STATE,saveCoFounderState:()=>{}};
});
const empty=()=>{}, profile={profile_id:"00000000-0000-0000-0000-000000000084",version:23};
const displayQuestions={en:"On this date, which government office, if any, should I ask about this work in my area?",te:"ఈ తేదీన, నా ప్రాంతంలో ఈ పని గురించి ఏ ప్రభుత్వ కార్యాలయంలో అడగాలి? అలాంటి కార్యాలయం ఉందా?",hi:"इस तारीख़ को मेरे इलाके में इस काम के लिए किस सरकारी दफ़्तर में पूछना चाहिए, अगर कोई है?"} as const;
const qs={en:"Which public desk, if any, handles this activity in my work area on the selected date?",
 te:"నేను ఎంచుకున్న తేదీన నా పని ప్రాంతంలో ఈ విషయం చూసే ప్రభుత్వ కౌంటర్ ఏదైనా ఉందా?",
 hi:"चुनी हुई तारीख पर मेरे काम के इलाके में यह काम कौन सा सरकारी काउंटर देखता है, अगर कोई है?"};
function session(language:"en"|"te"|"hi"="en",changes:Partial<SessionContextValue>={}):SessionContextValue{
  return {phase:"authenticated",generation:1,founderId:"owner-1",authToken:"token-1",founderName:"DO_NOT_SEND_ME",hasPin:true,
    hydrating:false,inactivityTimeoutSec:300,language,effectiveLanguage:language,theme:"light",silentMode:true,slowVoice:false,practiceMode:false,
    hideAmounts:false,bootstrap:null,sliceFlags:{ENABLE_OFFLINE_SYNC:false},domainPacks:[],consents:[],capitalFirewall:null,selectLanguage:empty,
    setTheme:empty,setSilentMode:empty,toggleSilentMode:empty,setSlowVoice:empty,toggleSlowVoice:empty,setPracticeMode:empty,togglePracticeMode:empty,
    setHideAmounts:empty,toggleHideAmounts:empty,lockNow:empty,unlockSession:empty,setSessionFromAuth:empty,setSessionFromQaReset:empty,
    refreshAccount:async()=>{},refreshCapitalFirewall:async()=>null,refreshConsents:async()=>{},logoutAndPurge:async()=>{},setHasPin:empty,
    setInactivityTimeoutSec:empty,setSliceFlags:empty,...changes};
}
const answer=(obj:unknown,status=200)=>new Response(JSON.stringify(obj),{status,headers:{"Content-Type":"application/json","Cache-Control":"private, no-store","X-Sahayak-Display-Day":"2026-02-10"}});
const gate={business_category:"custom",unit_label:"bag",economic_archetype:"make_to_order",profile_basis:profile};
function response(b:ReviewedDeskRequest,positive=false):ReviewedDeskResponse{
 const base={profile_basis:b.expected_profile,field:"responsible_desk" as const,scope_origin:"founder_declared_not_verified" as const,
  work_area:b.work_area,activity_key:b.activity_key,as_of:b.as_of,scope_confirmed_by_founder:true,paper_question:qs[b.language],
  action_authorized:false as const};
 return positive?{...base,state:"evidence_compatible",snapshot_revision:"fixture-rev-2",desk_label:"Fictional bag repair counter",
  sources:[{claim_revision:"r2",original_document:"notice-demo",authority:"Fictional Authority",original_url:"https://example.invalid/desk-notice",
  locator:"section 7",language:"te",published:"2026-01-01",effective:"2026-01-02",expires:"2026-02-24",retrieved:"2026-01-05",
  checked:"2026-01-06",review_by:"2026-02-20",permitted_reuse:"test-only"}]}:
  {...base,state:"needs_check",snapshot_revision:"empty-desk-register-v1",desk_label:null,sources:[]};
}
async function mount(s:SessionContextValue){
 f.s=s;history.replaceState(null,"","/#/f05");const ui=render(<App initialLanguage={s.language}/>);
 await screen.findByTestId("f05-scheme-preparation");await act(async()=>{});
 return async (fresh:SessionContextValue)=>{f.s=fresh;await act(async()=>{ui.rerender(<App initialLanguage={fresh.language}/>);});};
}
const get=(id:string)=>screen.getByTestId("desk-"+id),click=(id:string)=>fireEvent.click(get(id)),set=(id:string,val:string)=>fireEvent.change(get(id),{target:{value:val}});
const fakeNames=(language:"en"|"hi"|"te",date="2026-02-10")=>{
 const names={en:["Fictional State","District Workspace","Repair bags"],te:["ఊహా రాష్ట్రం","స్థానిక పరిధి","సంచులు బాగుచేయడం"],hi:["काल्पनिक राज्य","स्थानीय क्षेत्र","थैले ठीक करना"]}[language];
 return {status:"ready" as const,as_of:date,language,release_revision:"fixture:"+"a".repeat(64),areas:[{state_key:"demo-state",civil_area_key:"demo-authority",state_label:names[0],civil_area_label:names[1]}],
  activities:[{key:"repair-bags",label:names[2]}]};
};
async function prep(){click("open");click("names");set("day","2026-02-10");click("load");await screen.findByTestId("desk-area");
 set("area","0");set("act","0");click("review");}
function envelope(b:{catalogue:{language:"en"|"te"|"hi"};request:ReviewedDeskRequest},desk:unknown){
 const names=fakeNames(b.catalogue.language);return {catalogue:b.catalogue,work_area:names.areas[0],activity:names.activities[0],desk};
}
function wire(alter:(b:ReviewedDeskRequest)=>unknown=b=>response(b)){
 f.wire.mockImplementation(async (url:string,init:RequestInit)=>{
  expect(new Headers(init.headers).get("Authorization")).toBe("Bearer token-1");
  if(url.endsWith("/context/business-profile/reviewed-basis")) {expect(init.method??"GET").toBe("GET");return answer(gate);}
  expect(url).toMatch(/\/v1\/policy\/work-area\/catalogue\/desk-preview$/u);expect(init.method).toBe("POST");
  const b=JSON.parse(init.body as string);return answer(envelope(b,alter(b.request)));
 });
}
function deferred(){let done!:(v:Response)=>void;const p=new Promise<Response>(r=>{done=r;});return {p,done};}
function retained(el:HTMLElement){
 const k=Object.keys(el).find(n=>n.startsWith("__reactProps$"))!;
 return (el as unknown as Record<string,{onClick:()=>void}>)[k].onClick;
}
beforeEach(()=>{vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2026-02-10T10:00:00Z"));f.forbid.mockReset(); f.wire.mockReset(); vi.stubGlobal("fetch",f.wire);vi.spyOn(window,"scrollTo").mockImplementation(()=>{});});
afterEach(()=>{try{expect(f.forbid).not.toHaveBeenCalled();}finally{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();f.s=null;history.replaceState(null,"","/");}});

test.each(["en","te","hi"] as const)("founder explicitly checks only four scoped work details in %s",async lang=>{
 wire();await mount(session(lang));click("open");expect(get("question")).toHaveTextContent(displayQuestions[lang]);click("close");await prep();
 expect(get("reviewed")).toHaveTextContent(fakeNames(lang).areas[0].civil_area_label);expect(get("notice")).toBeVisible();expect(f.wire).not.toHaveBeenCalled();
 click("check");await screen.findByTestId("desk-result");expect(get("question")).toHaveTextContent(displayQuestions[lang]);expect(f.wire).toHaveBeenCalledTimes(2);
 expect(JSON.parse(f.wire.mock.calls[1][1].body).request).toEqual({expected_profile:profile,place_role:"work",work_area:{state_key:"demo-state",civil_area_key:"demo-authority"},
  activity_key:"repair-bags",as_of:"2026-02-10",founder_confirmed_scope:true,language:lang});
 expect(screen.queryByTestId("desk-label")).toBeNull();
});
test("mock dated-source label is not a permission or link",async()=>{
 wire(b=>({...response(b,true),snapshot_revision:"Fixture:v2/2026.02",desk_label:"Fictional counter 2"}));await mount(session());await prep();click("check");await screen.findByTestId("desk-result");
 expect(get("label")).toHaveTextContent("Fictional counter 2");expect(get("result")).toHaveTextContent("Practice example only");expect(get("result")).toHaveTextContent("does not confirm which desk to visit today or give you permission to act");
 expect(get("result")).toHaveTextContent("notice-demo (r2)");expect(get("result")).toHaveTextContent("2026-01-06");expect(get("result").querySelector("a")).toBeNull();
 expect(get("result")).not.toHaveTextContent("example.invalid");
});
test.each(["scope","profile","date","authorized","untrustedEmpty","expired","wrongLanguage","sourceURLAsLabel"] as const)("holds mismatched reply: %s",async kind=>{
 wire(b=>{const r=response(b,true);if(kind==="scope")r.activity_key="other";if(kind==="profile")r.profile_basis={...profile,version:24};
  if(kind==="date")r.as_of="2026-02-11";if(kind==="authorized")return {...r,action_authorized:true};if(kind==="untrustedEmpty")r.state="needs_check";
  if(kind==="expired")r.sources![0].review_by="2026-02-04";if(kind==="wrongLanguage")r.paper_question=qs.te;if(kind==="sourceURLAsLabel")r.desk_label="https://example.invalid";
  return r;});await mount(session());await prep();click("check");await screen.findByTestId("desk-hold");expect(screen.queryByTestId("desk-result")).toBeNull();
});
test.each(["edit","Hide","tab","owner","generation","token"] as const)("obsolete first read cannot send later desk POST after %s",async change=>{
 const pending=deferred();f.wire.mockReturnValueOnce(pending.p);const setSession=await mount(session());await prep();const old=retained(get("check"));
 click("check");if(change==="edit")click("edit");else if(change==="tab")fireEvent.click(screen.getByTestId("f05-tab-connect"));
 else{await setSession(session("en",change==="Hide"?{hideAmounts:true}:change==="generation"?{generation:2}:change==="owner"?{founderId:"owner-2"}:{authToken:"token-2"}));}
 await act(async()=>{old();pending.done(answer(gate));});expect(f.wire).toHaveBeenCalledTimes(1);expect(screen.queryByTestId("desk-result")).toBeNull();
});
test("late matching desk reply after edit and undo is discarded",async()=>{
 const d=deferred();f.wire.mockResolvedValueOnce(answer(gate)).mockReturnValueOnce(d.p);await mount(session());await prep();click("check");
 await waitFor(()=>expect(f.wire).toHaveBeenCalledTimes(2));const req=JSON.parse(f.wire.mock.calls[1][1].body);click("edit");set("day","2026-02-11");set("day","2026-02-10");
 await act(async()=>{d.done(answer(envelope(req,response(req.request,true))));});expect(screen.queryByTestId("desk-result")).toBeNull();expect(get("load")).toBeVisible();
});
test.each([404,409])("profile hold %i is not converted into a recommendation",async code=>{
 f.wire.mockResolvedValueOnce(code===404?answer({},404):answer(gate));if(code===409)f.wire.mockResolvedValueOnce(answer({},409));
 await mount(session());await prep();click("check");await screen.findByTestId("desk-hold");expect(get("hold")).toHaveTextContent("in Plan");
 expect(f.wire).toHaveBeenCalledTimes(code===404?1:2);
});
test.each([{phase:"guest",authToken:null,founderId:null},{practiceMode:true},{hideAmounts:true}] as const)("guest, practice and hidden routes never start a check",async delta=>{
 await mount(session("en",delta));expect(screen.queryByTestId("desk-open")).toBeNull();expect(f.wire).not.toHaveBeenCalled();
});
test("blank and PIN/place text cannot become code and paper exits without requests",async()=>{
 await mount(session());click("open");click("names");expect(get("day")).toHaveValue("");expect(screen.queryByTestId("desk-area")).toBeNull();click("load");
 expect(screen.queryByTestId("desk-check")).toBeNull();click("paper");expect(get("question")).toHaveTextContent(displayQuestions.en);expect(f.wire).not.toHaveBeenCalled();
});

test("official websites are visible without starting a desk check and require separate local scope confirmations",async()=>{
 wire();await mount(session("en"));
 expect(screen.getByTestId("f05-official-navigation")).toBeVisible();
 const details=screen.getByTestId("regional-public-links") as HTMLDetailsElement;
 expect(details.open).toBe(true);
 expect(screen.queryByTestId("regional-vja-inquiry-link")).not.toBeInTheDocument();
 fireEvent.change(screen.getByTestId("regional-public-area"),{target:{value:"vja"}});
 expect(screen.queryByTestId("regional-vja-inquiry-choice")).not.toBeInTheDocument();
 fireEvent.click(screen.getByTestId("regional-public-confirm"));
 expect(screen.queryByTestId("regional-vja-inquiry-link")).not.toBeInTheDocument();
 fireEvent.click(screen.getByTestId("regional-vja-inquiry-choice"));
 expect(screen.getByTestId("regional-vja-inquiry-link")).toHaveAttribute("href","https://vijayawada.cdma.ap.gov.in/ulbprofile/vijayawada/services/");
 expect(f.wire).not.toHaveBeenCalled();
 click("open");expect(screen.getAllByTestId("regional-public-links")).toHaveLength(1);
 click("close");
 // Closing the independent public-directory section retires its own scope.
 details.open=false;fireEvent(details,new Event("toggle"));
 expect(screen.queryByTestId("regional-vja-inquiry-link")).not.toBeInTheDocument();
 expect(screen.getByTestId("regional-public-area")).toHaveValue("");
});
