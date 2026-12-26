import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import cases from "../../api/earningOpportunity.synthetic.fixture.json";
type Locale="en"|"te"|"hi";
const q=(id:string)=>screen.getByTestId(id),click=(id:string)=>fireEvent.click(q(id)),
  set=(id:string,value:string)=>fireEvent.change(q(id),{target:{value}}),rw=(k:string)=>"resource-window-"+k,earn=(k:string)=>"earning-offer-"+k;
const stamp="2031-12-03",savedURL=location.href;
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();localStorage.clear();history.replaceState(null,"",savedURL)});
async function app(l:Locale){
 vi.resetModules();
 for(const k of ["COFOUNDER_LOCAL_CONTEXT_REVIEW","COFOUNDER_REVIEWED_INTENT_STREAM","REVIEWED_DISCOVERY_COMPARE","REVIEWED_DISCOVERY_OFFERS"])vi.stubEnv("VITE_ENABLE_"+k,"true");
 for(const k of ["COFOUNDER_FOUNDER_TURN_REVIEW","REVIEWED_DISCOVERY_GOODS","FOUNDER_CANVAS","FOUNDER_LOCAL_JOURNEY"])vi.stubEnv("VITE_ENABLE_"+k,"false");
 history.replaceState(null,"","/");localStorage.setItem("sahayak_auth_token","synthetic-owner-only");
 const sample=cases.cases.find(x=>x.name==="both_mixed"&&x.request.language===l)!;
 const turn="turn_"+"a".repeat(32),calls:{path:string;body:string}[]=[];
 const fetch=vi.fn(async(url:string,init:RequestInit)=>{const path=new URL(url).pathname;
 if(path==="/v1/cofounder/stream"){calls.push({path,body:String(init.body)});const data={version:1,turn_id:turn,seq:1,type:"final_turn",payload:{reviewed_intent_result:{version:1,intent:"discover",status:"one_check",next_check:"compare_no_spend_tasks",evidence:"noneAdmitted",action_authorized:false}}};
 return new Response("id: "+turn+":1\nevent: final_turn\ndata: "+JSON.stringify(data)+"\n\n",{status:200,headers:{"Content-Type":"text/event-stream"}})}
 if(path==="/v1/cofounder/reviewed-discovery/compare"){calls.push({path,body:String(init.body)});return new Response(JSON.stringify(sample.response),{status:200,headers:{"Content-Type":"application/json"}})}
 throw Error("No other service for this synthetic founder");});
 vi.stubGlobal("fetch",fetch);const deny=()=>{throw Error("No external service")};
 vi.stubGlobal("WebSocket",vi.fn(deny));vi.stubGlobal("Worker",vi.fn(deny));vi.spyOn(XMLHttpRequest.prototype,"open").mockImplementation(deny);
 const {apiClient}=await import("../../api/client");vi.spyOn(apiClient,"getBootstrap").mockRejectedValue(Error("fixture only"));
 vi.spyOn(apiClient,"getMe").mockResolvedValue({id:"fixture",display_name:"Test",preferred_language:l+"-IN",has_pin:false,inactivity_timeout_sec:300} as never);
 vi.spyOn(apiClient,"getBusinessProfile").mockResolvedValue({business_category:"custom",entry_mode:"start_new",unit_label:"piece",offering_name:"Fictional repair",daily_hours:"1",status:"confirmed",skills:[],equipment:[],economic_archetype:"make_to_order",offer_card_type:"catalogue",requires_fssai:false,version:1} as never);
 vi.spyOn(apiClient,"getCapitalFirewall").mockRejectedValue(Error("No figures"));vi.spyOn(apiClient,"listConsents").mockResolvedValue({dpdp_notice:"fixture",consents:[]});
 vi.spyOn(apiClient,"coFounderApply").mockImplementation(deny);vi.spyOn(apiClient,"coFounderVoiceStream").mockImplementation(deny);vi.spyOn(apiClient,"coFounderStream").mockImplementation(deny);
 const {App}=await import("../../App");render(<App initialLanguage={l}/>);await screen.findByTestId("reviewed-intent-open",{},{timeout:8000});
 return {calls,sample,stored:vi.spyOn(Storage.prototype,"setItem")};
}
function mark(start:number,end:number){const input=q("cofounder-text-input") as HTMLInputElement;input.setSelectionRange(start,end);fireEvent(input,new Event("select",{bubbles:true}))}
function capture(raw:string,b=0,e=raw.length){set("cofounder-text-input",raw);mark(b,e);click("private-duration-open");click("private-duration-affirm");click("private-duration-review");}
async function trial(s:Awaited<ReturnType<typeof app>>){
 click("reviewed-intent-open");set("reviewed-intent-purpose","discover");set("reviewed-intent-basis","available_tools_time_reported");click("reviewed-intent-review");click("reviewed-intent-send");
 await screen.findByTestId(earn("open"));click(earn("open"));set(earn("task"),"repair a bag");set(earn("shape"),"service_task");
 for(const [k,v] of Object.entries(s.sample.request))if(!["version","purpose","confirmed","language","task_shape"].includes(k))set(earn(k),String(v));
 click(earn("review"));click(earn("send"));await screen.findByTestId(earn("result"));click(earn("choose-deliver_task"));click(rw("helper"));
 for(const [k,v] of Object.entries({ownDay:stamp,borrowDay:stamp,ownStart:"11:00",ownEnd:"12:15",borrowStart:"11:15",borrowEnd:"12:00"}))set(rw(k),v);
}
test.each([["en","30 minutes"],["te","౩౦ నిమిషాలు"],["hi","३० मिनट"]] as const)("%s actual App private note narrows a selected dated trial without being sent",async(l,raw)=>{
 const m=await app(l);capture(raw);expect(q("private-duration-readback")).toHaveTextContent("30");expect(m.calls).toHaveLength(0);await trial(m);
 click(rw("check"));expect(q(rw("duration-need"))).toBeVisible();set(rw("minutes"),"40");click(rw("check"));expect(q(rw("use"))).toBeVisible();
 click(rw("adopt-duration"));expect(q(rw("duration-short"))).toHaveTextContent("10");expect(screen.queryByTestId(rw("use"))).toBeNull();expect(screen.queryByTestId(earn("start"))).toBeNull();
 expect(m.calls.map(x=>x.path)).toEqual(["/v1/cofounder/stream","/v1/cofounder/reviewed-discovery/compare"]);
 expect(m.calls.some(x=>x.body.includes(raw))).toBe(false);expect(m.stored).not.toHaveBeenCalled();
 set(rw("minutes"),"30");click(rw("check"));expect(screen.queryByTestId(rw("use"))).toBeNull();click(rw("adopt-duration"));expect(screen.queryByTestId(rw("use"))).toBeNull();
 click(rw("duration-continuous"));click(rw("use"));expect(q(earn("start"))).toBeVisible();click("private-duration-close");expect(screen.queryByTestId(earn("start"))).toBeNull();expect(q(rw("duration-held"))).toBeVisible();
},15000);
test("an old use callback cannot resurrect an edited day or source; 60 personal minutes cannot extend equipment's 45",async()=>{
 const m=await app("en");capture("1 hour");await trial(m);set(rw("minutes"),"46");click(rw("check"));click(rw("adopt-duration"));expect(q(rw("duration-short"))).toHaveTextContent("1");expect(screen.queryByTestId(rw("use"))).toBeNull();
 set(rw("minutes"),"45");click(rw("check"));click(rw("adopt-duration"));click(rw("duration-continuous"));const el=q(rw("use")) as any, use=el[Object.keys(el).find(k=>k.startsWith("__reactProps$"))!].onClick;
 set(rw("ownDay"),"2031-12-04");set(rw("ownDay"),stamp);act(()=>use());expect(screen.queryByTestId(rw("tentative"))).toBeNull();click(rw("check"));expect(screen.queryByTestId(rw("use"))).toBeNull();click(rw("adopt-duration"));expect(q(rw("duration-continuous"))).not.toBeChecked();
},15000);
test.each(["It takes 2 hours","I don't have 2 hours","in 2 hours","about 2 hours"])("manual mixed narrative %s never transfers",async raw=>{
 const m=await app("en");const i=raw.indexOf("2 hours");capture(raw,i,i+7);expect(q("private-duration-held")).toBeVisible();expect(m.calls).toHaveLength(0);
});
test.each(["owner","business"] as const)("same visit but replacement %s cannot show or reuse a prior time readback",async(which)=>{
 const {PrivateTimeBridge}=await import("./PrivateTimeBridge"),{ManualDurationReview}=await import("./ManualDurationReview");
 const raw="30 minutes",m={start:0,end:raw.length},visit={live:true,selection:m,onSelectionChange:null},a={},b={},c={};
 const v=(owner:object,business:object)=><PrivateTimeBridge owner={owner} business={business} visit={visit}><ManualDurationReview raw={raw} locale="en" scope={visit} currentMark={()=>m}/></PrivateTimeBridge>;
 const ui=render(v(a,b));click("private-duration-open");click("private-duration-affirm");click("private-duration-review");expect(q("private-duration-readback")).toHaveTextContent("30");
 const el=q("private-duration-review") as any,old=el[Object.keys(el).find(k=>k.startsWith("__reactProps$"))!].onClick;
 ui.rerender(which==="owner"?v(c,b):v(a,c));expect(screen.queryByTestId("private-duration-readback")).toBeNull();act(()=>old());expect(screen.queryByTestId("private-duration-readback")).toBeNull();
 ui.rerender(v(a,b));act(()=>old());expect(screen.queryByTestId("private-duration-readback")).toBeNull();expect(q("private-duration-open")).toBeVisible();
});
test.each(["owner","business","context case"] as const)("a live source cannot be offered across a different %s even while both workspaces are open",async kind=>{
 const {PrivateTimeBridge,useTimeBridge}=await import("./PrivateTimeBridge"),{reviewManualAvailability}=await import("./reviewedAvailability");
 const owner={},business={},v1={live:true},v2=kind==="context case"?{live:true}:v1;
 const bus:{a:ReturnType<typeof useTimeBridge>,b:ReturnType<typeof useTimeBridge>}={a:null,b:null};
 function Read({id}:{id:"a"|"b"}){const x=useTimeBridge();bus[id]=x;return <output data-testid={"scope-"+id}>{x?.source&&x.isOffered(x.source)?x.source.minutes:"none"}</output>}
 render(<><PrivateTimeBridge owner={owner} business={business} visit={v1}><Read id="a"/></PrivateTimeBridge>
 <PrivateTimeBridge owner={kind==="owner"?{}:owner} business={kind==="business"?{}:business} visit={v2}><Read id="b"/></PrivateTimeBridge></>);
 const a=bus.a!, b=bus.b!, raw="30 minutes";const issued=reviewManualAvailability(raw,"en",{start:0,end:raw.length},"ownCurrent",true,()=>true,a.origin)!;
 expect(issued).not.toBeNull();act(()=>a.offer(issued));expect(q("scope-a")).toHaveTextContent("30");act(()=>b.offer(issued));
 expect(q("scope-b")).toHaveTextContent("none");expect(bus.b!.isOffered(issued)).toBe(false);expect(bus.a!.isOffered(issued)).toBe(true);
});
