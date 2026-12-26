import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,beforeEach,expect,test,vi} from "vitest";
import type {ReactNode} from "react";
import {App} from "../App";
import type {SessionContextValue} from "../app/SessionProvider";
import { formatPaise } from "../i18n/localNumbers";

const f=vi.hoisted(()=>({s:null as SessionContextValue|null,wire:vi.fn(),forbid:vi.fn()}));
vi.mock("../app/SessionProvider",()=>({SessionProvider:({children}:{children:ReactNode})=>children,useSession:()=>f.s!}));
vi.mock("../api/client",async load=>{
  const r=await load<typeof import("../api/client")>();
  const blocked=Object.fromEntries(Object.keys(r.apiClient).map(k=>[k,()=>{f.forbid(k);throw Error(k); }]));
  return {...r,apiClient:{...blocked,
    listConsents:async()=>({consents:[]}),listSupportResources:async()=>[],listReferrals:async()=>[]}};
});
vi.mock("../offline/syncWorker",async load=>({...await load<typeof import("../offline/syncWorker")>(),
  getPendingOperationCount:async()=>0,setOfflineSyncOwner:()=>{},enqueueOfflineOperation:f.forbid}));
vi.mock("../app/coFounderStore",async load=>{
  const r=await load<typeof import("../app/coFounderStore")>();
  return {...r,loadCoFounderState:()=>r.EMPTY_COFOUNDER_STATE,saveCoFounderState:f.forbid};
});
const empty=()=>{};
function session(language:"en"|"te"|"hi"="en",changes:Partial<SessionContextValue>={}):SessionContextValue{
  return {phase:"authenticated",generation:1,founderId:"owner-1",authToken:"token-1",founderName:"DO_NOT_SEND_ME",hasPin:true,
    hydrating:false,inactivityTimeoutSec:300,language,effectiveLanguage:language,theme:"light",silentMode:true,slowVoice:false,practiceMode:false,
    hideAmounts:false,bootstrap:null,sliceFlags:{ENABLE_OFFLINE_SYNC:false},domainPacks:[],consents:[],capitalFirewall:null,selectLanguage:empty,
    setTheme:empty,setSilentMode:empty,toggleSilentMode:empty,setSlowVoice:empty,toggleSlowVoice:empty,setPracticeMode:empty,togglePracticeMode:empty,
    setHideAmounts:empty,toggleHideAmounts:empty,lockNow:empty,unlockSession:empty,setSessionFromAuth:empty,setSessionFromQaReset:empty,
    refreshAccount:async()=>{},refreshCapitalFirewall:async()=>null,refreshConsents:async()=>{},logoutAndPurge:async()=>{},setHasPin:empty,
    setInactivityTimeoutSec:empty,setSliceFlags:empty,...changes};
}
async function mount(s:SessionContextValue){
 f.s=s;history.replaceState(null,"","/#/f05");const ui=render(<App initialLanguage={s.language}/>);
 await screen.findByTestId("f05-scheme-preparation");await act(async()=>{});
 return async (fresh:SessionContextValue)=>{f.s=fresh;await act(async()=>{ui.rerender(<App initialLanguage={fresh.language}/>);});};
}
const get=(id:string)=>screen.getByTestId("finance-quote-"+id),click=(id:string)=>fireEvent.click(get(id)),set=(id:string,v:string)=>fireEvent.change(get(id),{target:{value:v}});
const topic=(v:string)=>fireEvent.change(screen.getByTestId("f05-scheme-topic"),{target:{value:v}});
function oldClick(el:HTMLElement){const k=Object.keys(el).find(x=>x.startsWith("__reactProps$"))!;return (el as unknown as Record<string,{onClick:()=>void}>)[k].onClick;}
function fill(l:"en"|"te"|"hi"="en") {
 topic("finance");click("open");expect(get("net")).toHaveValue("");expect(get("payDay")).toHaveValue("");expect(get("review")).toBeDisabled();
 const amounts=l==="te"?["౯౫౦౦","౧౦౦౦","౧౦","౨౦౦"]:l==="hi"?["९५००","१०००","१०","२००"]:["9500","1000","10","200"];
 set("net",amounts[0]);set("payDay","2027-03-01");set("instalment",amounts[1]);set("count",amounts[2]);set("first","2027-04-01");set("last","2028-01-01");
 set("fee","separate");set("feeAmount",amounts[3]);set("feeDay","2027-02-28");set("final","none");click("fixed");
}
beforeEach(()=>{f.forbid.mockReset();f.wire.mockReset();vi.stubGlobal("fetch",f.wire);vi.spyOn(window,"scrollTo").mockImplementation(()=>{});});
afterEach(()=>{try{expect(f.forbid).not.toHaveBeenCalled();expect(f.wire).not.toHaveBeenCalled();}finally{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();f.s=null;history.replaceState(null,"","/");}});
test.each(["en","te","hi"] as const)("signed-in %s Finance quote total, fee before net arrives; no scheme or network",async lang=>{
 await mount(session(lang));expect(screen.queryByTestId("finance-quote-open")).toBeNull();fill(lang);expect(screen.queryByTestId("finance-quote-result")).toBeNull();
 click("review");expect(get("total")).toHaveTextContent(formatPaise(1020000,lang));expect(get("excess")).toHaveTextContent(formatPaise(70000,lang));expect(get("before")).toBeVisible();expect(screen.getByTestId("f05-scheme-not-checked")).toBeVisible();
});
test("already withheld vs separately paid; an unknown or possibly duplicate fee yields a question, no total",async()=>{
 await mount(session());fill();click("review");set("fee","deducted");expect(screen.queryByTestId("finance-quote-result")).toBeNull();expect(screen.queryByTestId("finance-quote-feeAmount")).toBeNull();
 click("fixed");click("review");expect(get("total")).toHaveTextContent("₹10000.00");expect(get("excess")).toHaveTextContent("₹500.00");
 set("fee","unknown");expect(get("question")).toBeVisible();expect(get("review")).toBeDisabled();
 set("fee","separate");set("feeAmount","200");set("feeDay","2028-01-01");set("final","separate");set("finalAmount","200");set("finalDay","2028-01-01");click("distinct");click("fixed");
 expect(get("question")).toHaveTextContent("same amount twice");expect(get("review")).toBeDisabled();expect(screen.queryByTestId("finance-quote-result")).toBeNull();
});
test.each(["owner","topic","tab","hide","locale","edit","close"] as const)("retained quote Review retired after %s",async v=>{
 const update=await mount(session());fill();const run=oldClick(get("review"));
 if(v==="owner")await update(session("en",{founderId:"other",authToken:"other",generation:4}));else if(v==="topic"){topic("registration");topic("finance");}
 else if(v==="hide")await update(session("en",{hideAmounts:true}));else if(v==="locale")await update(session("hi"));
 else if(v==="edit")set("instalment","999");else if(v==="close"){click("close");click("open");}else {fireEvent.click(screen.getByTestId("f05-tab-connect"));fireEvent.click(screen.getByTestId("f05-tab-schemes"));}
 await act(async()=>{run();});expect(screen.queryByTestId("finance-quote-result")).toBeNull();
});
test.each([{practiceMode:true},{hydrating:true},{phase:"guest" as const,authToken:null,founderId:null}])("no personal quote in guest/practice/hydrating",async extra=>{
 await mount(session("en",extra));topic("finance");expect(screen.queryByTestId("finance-quote-open")).toBeNull();expect(screen.getByTestId("f05-scheme-question")).toBeVisible();
});
