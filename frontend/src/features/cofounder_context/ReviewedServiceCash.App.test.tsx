import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import cases from "../../api/earningOpportunity.synthetic.fixture.json";
type Locale="en"|"te"|"hi";
const q=(id:string)=>screen.getByTestId(id),click=(id:string)=>fireEvent.click(q(id)),
  set=(id:string,value:string)=>fireEvent.change(q(id),{target:{value}}),earn=(k:string)=>"earning-offer-"+k;
const savedURL=location.href;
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

const u=(k:string)=>"chosen-unit-"+k;
const cash=(s:string)=>{set("cofounder-text-input",s);mark(0,s.length);click("private-cash-open");click("private-cash-affirm");click("private-cash-review");};
async function openJob(s:Awaited<ReturnType<typeof app>>){
 click("reviewed-intent-open");set("reviewed-intent-purpose","discover");set("reviewed-intent-basis","available_tools_time_reported");click("reviewed-intent-review");click("reviewed-intent-send");
 await screen.findByTestId(earn("open"));click(earn("open"));set(earn("task"),"repair a bag");set(earn("shape"),"service_task");
 for(const [k,v] of Object.entries(s.sample.request))if(!["version","purpose","confirmed","language","task_shape"].includes(k))set(earn(k),String(v));
 click(earn("review"));click(earn("send"));await screen.findByTestId(earn("result"));click(earn("choose-deliver_task"));click(earn("start"));set(earn("observed"),"task_discussed");click(earn("review-observation"));click(u("open"));
 set(u("gross"),"1200");
 for(const [k,v,t] of [["materials","700","before_work"],["transport","0","before_work"],["fee","0","withheld"],["other","0","after_work"]]){set(u(k),v);set(u(k+"-timing"),t)}
 click(u("complete"));click(u("cash-section"));set(u("needOn"),new Date(Date.now()+19800000).toISOString().slice(0,10));
}
const plainDigits=(t:string)=>t.replace(/[౦-౯]/gu,c=>String(c.charCodeAt(0)-0xc66)).replace(/[०-९]/gu,c=>String(c.charCodeAt(0)-0x966));
test.each([["en","₹500"],["te","₹౫౦౦"],["hi","₹५००"]] as const)("%s confirmed own cash stays separate until applied to exact observed service, never egresses",async(l,raw)=>{
 const m=await app(l);cash(raw);expect(q("private-cash-readback")).toBeVisible();await openJob(m);
 click(u("review"));expect(q(u("cashGapPaise"))).toHaveAttribute("data-known","false");click(u("use-reviewed-cash"));expect(q(u("earmarked-cash"))).toBeVisible();
 expect(q(u("heldCash"))).toHaveValue("");expect(q(u("cashOn"))).toHaveValue("");click(u("review"));expect(q(u("cashGapPaise"))).toHaveAttribute("data-known","true");expect(plainDigits(q(u("cashGapPaise")).textContent??"")).toContain("200.00");
 expect(m.calls.every(x=>!x.body.includes(raw)&&!x.body.includes("repair a bag"))).toBe(true);expect(m.stored).not.toHaveBeenCalled();
 click("private-cash-close");expect(screen.queryByTestId(u("earmarked-cash"))).toBeNull();expect(screen.queryByTestId(u("cashGapPaise"))).toBeNull();click(u("review"));expect(q(u("cashGapPaise"))).toHaveAttribute("data-known","false");
},15000);
test("manual figures not overwritten; edits and changing date cannot resurrect old quote earmark",async()=>{
 const m=await app("en");cash("₹500");await openJob(m);set(u("heldCash"),"80");expect(screen.queryByTestId(u("use-reviewed-cash"))).toBeNull();expect(q(u("heldCash"))).toHaveValue("80");set(u("heldCash"),"");
 const node=q(u("use-reviewed-cash")) as any;const old=node[Object.keys(node).find(k=>k.startsWith("__reactProps$"))!].onClick;
 click(u("use-reviewed-cash"));click(u("review"));expect(q(u("cashGapPaise"))).toHaveAttribute("data-known","true");
 set(u("materials"),"701");set(u("materials"),"700");act(()=>old());expect(screen.queryByTestId(u("earmarked-cash"))).toBeNull();expect(screen.queryByTestId(u("result"))).toBeNull();
 set(u("needOn"),"2040-01-01");expect(q(u("reviewed-cash-date-hold"))).toBeVisible();expect(screen.queryByTestId(u("use-reviewed-cash"))).toBeNull();
},15000);
test.each(["Budget ₹500","I am owed ₹500","I might get ₹500","Invoice: ₹500"])("dedicated review refuses embedded source %s",async raw=>{const m=await app("en");cash(raw);expect(q("private-cash-held")).toBeVisible();expect(screen.queryByTestId("private-cash-readback")).toBeNull();expect(m.calls.length).toBe(0)});
