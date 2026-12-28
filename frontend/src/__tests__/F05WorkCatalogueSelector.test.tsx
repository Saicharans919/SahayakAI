import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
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
  return {...r,apiClient:{...blocked,getReviewedProfileBasis:r.apiClient.getReviewedProfileBasis,getWorkCatalogue:r.apiClient.getWorkCatalogue,previewCatalogueWorkDesk:r.apiClient.previewCatalogueWorkDesk,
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
function nextNames(lang:"en"|"hi"|"te",date:string){return fakeNames(lang,date);}
type Sent = {catalogue:{release_revision:string;as_of:string;language:"en"|"te"|"hi"};request:ReviewedDeskRequest};
type Style = "ok"|"empty"|"expired"|"partial"|"bad-date"|"duplicate"|"no-revision"|"echo-release"|"echo-area"|"hold";
function service(style:Style="ok"){
 f.wire.mockImplementation(async(u:string,i:RequestInit)=>{
  const url=new URL(u,"http://fixture.invalid");expect(new Headers(i.headers).get("Authorization")).toBe("Bearer token-1");
  if(url.pathname.endsWith("/work-area/catalogue")){
   expect(i.method??"GET").toBe("GET");expect([...url.searchParams.keys()]).toEqual(["as_of","language"]);expect(i.body).toBeUndefined();
   const o=nextNames(url.searchParams.get("language") as "en"|"te"|"hi",url.searchParams.get("as_of")!);
   if(style==="empty"||style==="expired")return answer({status:style,as_of:o.as_of,language:o.language,areas:[],activities:[],release_revision:null});
   if(style==="partial")return answer({...o,activities:[]});
   if(style==="bad-date")return answer({...o,as_of:"2026-02-09"});
   if(style==="duplicate")return answer({...o,areas:[...o.areas,{...o.areas[0],civil_area_key:"second"}]});
   if(style==="no-revision")return answer({...o,release_revision:"not-a-release"});
   return answer(o);
  }
  if(url.pathname.endsWith("/context/business-profile/reviewed-basis"))return answer(gate);
  expect(url.pathname).toBe("/v1/policy/work-area/catalogue/desk-preview");expect(i.method).toBe("POST");
  const b=JSON.parse(i.body as string) as Sent;const o=nextNames(b.catalogue.language,b.catalogue.as_of);
  if(style==="hold")return answer({error:{code:"WORK_CATALOGUE_REVIEW_REQUIRED"}},409);
  return answer({catalogue:style==="echo-release"?{...b.catalogue,release_revision:"zero"}:b.catalogue,
   work_area:style==="echo-area"?{...o.areas[0],civil_area_label:"Different Area"}:o.areas[0],
   activity:o.activities[0],desk:response(b.request)});
 });
}
async function begin(){click("open");click("names");expect(get("day")).toHaveValue("");set("day","2026-02-10");expect(f.wire).not.toHaveBeenCalled();click("load");}
beforeEach(()=>{vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2026-02-10T10:00:00Z"));f.forbid.mockReset();f.wire.mockReset();vi.stubGlobal("fetch",f.wire);vi.spyOn(window,"scrollTo").mockImplementation(()=>{});});
afterEach(()=>{try{expect(f.forbid).not.toHaveBeenCalled();}finally{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();f.s=null;history.replaceState(null,"","/");}});

test.each(["en","te","hi"] as const)("actual %s typed options and exact label selection make one bounded request sequence",async l=>{
 service();await mount(session(l));await begin();await screen.findByTestId("desk-area");
 const o=nextNames(l,"2026-02-10");expect(get("area")).toHaveValue("");expect(get("act")).toHaveValue("");
 click("review");expect(screen.queryByTestId("desk-check")).toBeNull();expect(f.wire).toHaveBeenCalledTimes(1);
 set("area","0");set("act","0");click("review");expect(get("reviewed")).toHaveTextContent(o.areas[0].civil_area_label);
 expect(get("reviewed")).toHaveTextContent(o.activities[0].label);expect(get("reviewed")).not.toHaveTextContent("demo-authority");
 expect(get("notice")).toBeVisible();expect(f.wire).toHaveBeenCalledTimes(1);click("check");await screen.findByTestId("desk-result");
 expect(f.wire).toHaveBeenCalledTimes(3);const b=JSON.parse(f.wire.mock.calls[2][1].body);
 expect(b).toEqual({catalogue:{release_revision:o.release_revision,as_of:o.as_of,language:l},request:{expected_profile:profile,place_role:"work",
  work_area:{state_key:"demo-state",civil_area_key:"demo-authority"},activity_key:"repair-bags",as_of:o.as_of,founder_confirmed_scope:true,language:l}});
 expect(get("question")).toHaveTextContent(displayQuestions[l]);expect(screen.queryByTestId("desk-label")).toBeNull();
});
test.each(["empty","expired","partial","bad-date","duplicate","no-revision"] as const)("nonready %s is just a paper question",async style=>{
 service(style);await mount(session());await begin();await screen.findByTestId("desk-no-names");
 expect(get("question")).toHaveTextContent(displayQuestions.en);expect(screen.queryByTestId("desk-area")).toBeNull();expect(screen.queryByTestId("desk-check")).toBeNull();
 expect(f.wire).toHaveBeenCalledTimes(1);expect(screen.getByTestId("work-area-desk")).not.toHaveTextContent("Fictional State");
});
test.each(["echo-release","echo-area","hold"] as const)("retired/changed selection %s is never a desk response",async style=>{
 service(style);await mount(session());await begin();await screen.findByTestId("desk-area");
 set("area","0");set("act","0");click("review");click("check");await screen.findByTestId("desk-hold");
 expect(get("hold")).toHaveTextContent("Load them again");expect(screen.queryByTestId("desk-result")).toBeNull();expect(f.wire).toHaveBeenCalledTimes(3);
});
test.each(["date","Hide","owner","tab","language"] as const)("late options after %s are not re-enabled",async reason=>{
 let done!:(r:Response)=>void;const p=new Promise<Response>(r=>{done=r;});f.wire.mockReturnValueOnce(p);
 const setSession=await mount(session());await begin();if(reason==="date"){set("day","2026-02-11");set("day","2026-02-10");}
 if(reason==="Hide")await setSession(session("en",{hideAmounts:true}));if(reason==="owner")await setSession(session("en",{founderId:"next",generation:2}));
 if(reason==="language")await setSession(session("hi"));if(reason==="tab")fireEvent.click(screen.getByTestId("f05-tab-connect"));
 await act(async()=>{done(answer(nextNames("en","2026-02-10")));});expect(screen.queryByTestId("desk-area")).toBeNull();
 expect(screen.queryByTestId("desk-check")).toBeNull();expect(f.wire).toHaveBeenCalledTimes(1);
});

type DisplayFixture={catalogueDay?:string;profileDay?:string;previewDay?:string;policy?:"late"|"released";cache?:string};
function historicalDesk(v:DisplayFixture={}){
 const now="2026-02-20";vi.setSystemTime(new Date(now+"T10:00:00Z"));
 const receipt=(body:unknown,stamp=now,cache="private, no-store")=>new Response(JSON.stringify(body),{
  headers:{"Content-Type":"application/json","Cache-Control":cache,"X-Sahayak-Display-Day":stamp}});
 f.wire.mockImplementation(async (href:string,init:RequestInit)=>{
  const u=new URL(href),l=(u.searchParams.get("language")??"en") as "en"|"te"|"hi";
  if(u.pathname.endsWith("/work-area/catalogue")){expect(init.cache).toBe("no-store");return receipt(fakeNames(l,"2026-02-10"),v.catalogueDay??now,v.cache)}
  if(u.pathname.endsWith("/reviewed-basis"))return answer(gate);
  expect(init.cache).toBe("no-store");
  const q=JSON.parse(init.body as string) as Sent,n=fakeNames(q.catalogue.language),d=response(q.request,true);
  // Legal term ended Feb 12; today's steward renewed reuse through Feb 28 (or explicitly lapsed).
  d.sources=d.sources.map(s=>({...s,expires:"2026-02-12",review_by:v.policy==="late"?"2026-02-19":"2026-02-28"}));
  return receipt({catalogue:q.catalogue,work_area:n.areas[0],activity:n.activities[0],desk:d},v.previewDay??now,v.cache);
 });
}
async function inspectHistorical(opts:DisplayFixture={},loc:"en"|"te"|"hi"="en"){
 historicalDesk(opts);await mount(session(loc));await begin();await screen.findByTestId("desk-area");
 set("area","0");set("act","0");click("review");click("check");
}
test.each(["en","te","hi"] as const)("%s historic claim's effective end is not today's display authority",async l=>{
 await inspectHistorical({},l);await screen.findByTestId("desk-label");expect(get("as-of")).toHaveTextContent("2026-02-10");
 expect(get("display-day")).toHaveTextContent("2026-02-20");expect(f.wire).toHaveBeenCalledTimes(3);
});
test.each(["2026-02-19","2026-02-21","2026-02-10","not-a-day",""])("historical answer with wrong display day %s is held",async d=>{
 await inspectHistorical({previewDay:d});await screen.findByTestId("desk-stale");expect(screen.queryByTestId("desk-label")).toBeNull();
 expect(get("question")).toBeVisible();click("recheck");expect(get("day")).toHaveValue("2026-02-10");expect(f.wire).toHaveBeenCalledTimes(3);
});
test("known review lapse today with otherwise plausible historical source is not positive",async()=>{
 await inspectHistorical({policy:"late"});await screen.findByTestId("desk-hold");expect(screen.queryByTestId("desk-label")).toBeNull();
});
test.each(["public, no-store","private","no-store",""])("names without current private non-caching envelope %s never render",async cache=>{
 historicalDesk({cache});await mount(session());await begin();await screen.findByTestId("desk-stale");expect(screen.queryByTestId("desk-area")).toBeNull();expect(f.wire).toHaveBeenCalledTimes(1);
});
test.each(["online","focus","pagehide","visibilitychange"] as const)("local %s ends a live display without sending or silently rechecking",async e=>{
 await inspectHistorical();await screen.findByTestId("desk-label");act(()=>{(e==="visibilitychange"?document:window).dispatchEvent(new Event(e));});
 expect(get("stale")).toBeVisible();expect(screen.queryByTestId("desk-label")).toBeNull();expect(screen.queryByTestId("desk-reviewed")).toBeNull();expect(f.wire).toHaveBeenCalledTimes(3);
 click("recheck");expect(f.wire).toHaveBeenCalledTimes(3);click("load");await screen.findByTestId("desk-area");expect(get("area")).toHaveValue("");expect(screen.queryByTestId("desk-label")).toBeNull();
});
test("a visible desk expires at the Indian day boundary even without a lifecycle event or user click",async()=>{
 historicalDesk();await mount(session());await begin();await screen.findByTestId("desk-area");
 vi.useRealTimers();vi.useFakeTimers();vi.setSystemTime(new Date("2026-02-20T18:29:59.000Z"));
 set("area","0");set("act","0");click("review");await act(async()=>{click("check");});expect(get("label")).toBeVisible();
 act(()=>{vi.advanceTimersByTime(1002)});expect(get("stale")).toBeVisible();expect(screen.queryByTestId("desk-label")).toBeNull();expect(f.wire).toHaveBeenCalledTimes(3);
});
test.each(["replacement","withdrawal","other-owner"] as const)("an actually received %s affects only the matching mounted display, not a background fetch",async mode=>{
 historicalDesk();const original=f.wire.getMockImplementation()!;
 const {WorkAreaDeskPreview}=await import("../features/f05_support/work-area-desk-preview");
 const {within}=await import("@testing-library/react");
 const left={},right={};let changed=false;
 f.wire.mockImplementation(async (u:string,init:RequestInit)=>{
  const reply=await original(u,init) as Response;
  if(!changed)return reply;
  const body=await reply.json();
  if(u.includes("desk-preview")){
   if(mode!=="replacement"){body.desk.state="needs_check";body.desk.desk_label=null;body.desk.sources=[]}
   else body.desk.desk_label="Changed fictional counter";
  }
  return new Response(JSON.stringify(body),{headers:reply.headers});
 });
 render(<><div data-testid="history-one"><WorkAreaDeskPreview language="en" token="one" visit={left} currentVisit={()=>true}/></div>
 <div data-testid="history-two"><WorkAreaDeskPreview language="en" token={mode==="other-owner"?"two":"one"} visit={right} currentVisit={()=>true}/></div></>);
 async function read(which:string){const w=within(screen.getByTestId(which)),p=(k:string)=>w.getByTestId("desk-"+k),c=(k:string)=>fireEvent.click(p(k)),type=(k:string,v:string)=>fireEvent.change(p(k),{target:{value:v}});
  c("open");c("names");type("day","2026-02-10");c("load");await w.findByTestId("desk-area");type("area","0");type("act","0");c("review");c("check");await w.findByTestId("desk-result");return w;}
 const a=await read("history-one");expect(a.getByTestId("desk-label")).toBeVisible();changed=true;const b=await read("history-two");
 expect(f.wire).toHaveBeenCalledTimes(6);expect(b.getByTestId("desk-question")).toBeVisible();
 if(mode==="other-owner")expect(a.getByTestId("desk-label")).toBeVisible();else {expect(a.queryByTestId("desk-label")).toBeNull();expect(a.getByTestId("desk-stale")).toBeVisible();}
});

test.each(["names","desk"] as const)("an outstanding old %s reply cannot re-instate a later known matching withdrawal",async stage=>{
 historicalDesk();const original=f.wire.getMockImplementation()!;
 const {WorkAreaDeskPreview}=await import("../features/f05_support/work-area-desk-preview"),{within}=await import("@testing-library/react");
 const a={},b={};let release!:()=>void;const stall=new Promise<void>(r=>release=r);let hit=0;
 f.wire.mockImplementation(async(u:string,init:RequestInit)=>{
  const out=await original(u,init) as Response,isNames=new URL(u).pathname.endsWith("/work-area/catalogue");
  if(stage==="names"?!isNames:!u.endsWith("/desk-preview"))return out;
  const i=++hit;if(i===1){await stall;return out;}
  const body=await out.json();
  if(stage==="names"){body.status="empty";body.areas=[];body.activities=[];body.release_revision=null}
  else {body.desk.state="needs_check";body.desk.sources=[];body.desk.desk_label=null;}
  return new Response(JSON.stringify(body),{headers:out.headers});
 });
 render(<><div data-testid="one"><WorkAreaDeskPreview language="en" token="owner" visit={a} currentVisit={()=>true}/></div><div data-testid="two"><WorkAreaDeskPreview language="en" token="owner" visit={b} currentVisit={()=>true}/></div></>);
 async function start(n:"one"|"two"){const s=within(screen.getByTestId(n));const q=(k:string)=>s.getByTestId("desk-"+k),click=(k:string)=>fireEvent.click(q(k)),set=(k:string,v:string)=>fireEvent.change(q(k),{target:{value:v}});
  click("open");click("names");set("day","2026-02-10");await act(async()=>{click("load")});
  if(stage==="desk"){await s.findByTestId("desk-area");set("area","0");set("act","0");click("review");await act(async()=>{click("check")});}
  return s;}
 const first=await start("one"),second=await start("two");await second.findByTestId(stage==="desk"?"desk-result":"desk-no-names");
 expect(first.getByTestId("desk-stale")).toBeVisible();await act(async()=>release());expect(first.queryByTestId("desk-label")).toBeNull();expect(first.queryByTestId("desk-area")).toBeNull();expect(f.wire).toHaveBeenCalledTimes(stage==="desk"?6:2);
});