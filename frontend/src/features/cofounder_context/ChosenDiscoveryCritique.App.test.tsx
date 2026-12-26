import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import cases from "../../api/earningOpportunity.synthetic.fixture.json";
import goods from "../../api/goodsOpportunity.synthetic.fixture.json";
import critique from "./synthetic-reviewed-critique-wire-v2.json";
type Locale="en"|"te"|"hi";
const q=(id:string)=>screen.getByTestId(id),click=(id:string)=>fireEvent.click(q(id)),
  set=(id:string,value:string)=>fireEvent.change(q(id),{target:{value}});
const savedURL=location.href;
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();localStorage.clear();history.replaceState(null,"",savedURL)});
async function app(l:Locale,family:"service"|"goods",cross=false){
 vi.resetModules();
 for(const k of ["COFOUNDER_LOCAL_CONTEXT_REVIEW","COFOUNDER_REVIEWED_INTENT_STREAM","REVIEWED_DISCOVERY_COMPARE","REVIEWED_DISCOVERY_OFFERS"])vi.stubEnv("VITE_ENABLE_"+k,"true");
 for(const k of ["COFOUNDER_FOUNDER_TURN_REVIEW","REVIEWED_DISCOVERY_GOODS","FOUNDER_CANVAS","FOUNDER_LOCAL_JOURNEY"])vi.stubEnv("VITE_ENABLE_"+k,"false");
 history.replaceState(null,"","/");localStorage.setItem("sahayak_auth_token","synthetic-owner-only");
 vi.stubEnv("VITE_ENABLE_COFOUNDER_REVIEWED_CRITIQUE_V2","true");vi.stubEnv("VITE_ENABLE_REVIEWED_DISCOVERY_GOODS",String(cross||family==="goods"));
 const row=critique.cases.find(c=>c.name===({en:"en-two",te:"te-talk",hi:"hi-watch"}[l]))!;
 const sample=family==="goods"?goods.cases.find(c=>c.name==="both_counted"&&c.request.language===l)!:cases.cases.find(x=>x.name==="both_mixed"&&x.request.language===l)!;
 const turn="turn_"+"a".repeat(32),calls:{path:string;body:string}[]=[];
 const fetch=vi.fn(async(url:string,init:RequestInit)=>{const path=new URL(url).pathname;
 if(path==="/v1/cofounder/stream"){calls.push({path,body:String(init.body)});if(JSON.parse(String(init.body)).reviewed_intent.version===2)return new Response(Uint8Array.from(atob(row.sseBase64),c=>c.charCodeAt(0)),{status:row.status,headers:{"Content-Type":row.contentType,"Cache-Control":row.cacheControl}});
 const data={version:1,turn_id:turn,seq:1,type:"final_turn",payload:{reviewed_intent_result:{version:1,intent:"discover",status:"one_check",next_check:"compare_no_spend_tasks",evidence:"noneAdmitted",action_authorized:false}}};
 return new Response("id: "+turn+":1\nevent: final_turn\ndata: "+JSON.stringify(data)+"\n\n",{status:200,headers:{"Content-Type":"text/event-stream"}})}
 if(path==="/v1/cofounder/reviewed-discovery/compare"){calls.push({path,body:String(init.body)});const packet=JSON.parse(String(init.body));const reply=!cross?sample.response:packet.version==="discovery_goods_v3"?(await import("../../api/goodsOpportunityContract")).expectedGoods(packet):(await import("../../api/earningOpportunityContract")).expectedOpportunity(packet);return new Response(JSON.stringify(reply),{status:200,headers:{"Content-Type":"application/json"}})}
 throw Error("No other service for this synthetic founder");});
 vi.stubGlobal("fetch",fetch);const deny=()=>{throw Error("No external service")};
 vi.stubGlobal("WebSocket",vi.fn(deny));vi.stubGlobal("Worker",vi.fn(deny));vi.spyOn(XMLHttpRequest.prototype,"open").mockImplementation(deny);
 const {apiClient}=await import("../../api/client");vi.spyOn(apiClient,"getBootstrap").mockRejectedValue(Error("fixture only"));
 vi.spyOn(apiClient,"getMe").mockResolvedValue({id:"fixture",display_name:"Test",preferred_language:l+"-IN",has_pin:false,inactivity_timeout_sec:300} as never);
 vi.spyOn(apiClient,"getBusinessProfile").mockResolvedValue({business_category:"custom",entry_mode:"start_new",unit_label:"piece",offering_name:"Fictional repair",daily_hours:"1",status:"confirmed",skills:[],equipment:[],economic_archetype:"make_to_order",offer_card_type:"catalogue",requires_fssai:false,version:1} as never);
 vi.spyOn(apiClient,"getCapitalFirewall").mockRejectedValue(Error("No figures"));vi.spyOn(apiClient,"listConsents").mockResolvedValue({dpdp_notice:"fixture",consents:[]});
 vi.spyOn(apiClient,"coFounderApply").mockImplementation(deny);vi.spyOn(apiClient,"coFounderVoiceStream").mockImplementation(deny);vi.spyOn(apiClient,"coFounderStream").mockImplementation(deny);
 const {App}=await import("../../App");render(<App initialLanguage={l}/>);await screen.findByTestId("reviewed-intent-open",{},{timeout:8000});
 return {calls,sample,row,stored:vi.spyOn(Storage.prototype,"setItem")};
}
const fam=(k:string)=>"local-founder-families-"+k;
async function openCross(l:Locale){
 const m=await app(l,"service",true);click("reviewed-intent-open");set("reviewed-intent-purpose","discover");set("reviewed-intent-basis","available_tools_time_reported");click("reviewed-intent-review");click("reviewed-intent-send");
 await screen.findByTestId("signed-discovery-compare",{},{timeout:8000});click("signed-discovery-compare");return m;
}
function fillBoth(label:string,stock="supplier_lead"){
 set(fam("service-route"),"deliver_task");set(fam("service-name"),label);
 for(const k of ["ready","assets","time"])set(fam("service-"+k),"yes");set(fam("service-reach"),"reachable_not_asked");
 set(fam("goods-route"),"resell_item");set(fam("goods-name"),label);set(fam("goods-basis"),stock);for(const k of ["handover","time"])set(fam("goods-"+k),"yes");set(fam("goods-reach"),"reachable_not_asked");
}
test.each([["en","service"],["te","goods"],["hi","goods"]] as const)("%s signed-in compare: equally named candidates stay separate; exact chosen facts only enter the existing editable %s review",async(l,family)=>{
 const m=await openCross(l),label="Canvas cover";expect(screen.queryByTestId(fam("option-service"))).toBeNull();expect(screen.queryByTestId(fam("option-goods"))).toBeNull();
 fillBoth(label);expect(q(fam("option-service"))).toHaveTextContent(label);expect(q(fam("option-goods"))).toHaveTextContent(label);expect(m.calls).toHaveLength(1);
 click(fam("choose-"+family));expect(q(fam("chosen"))).toHaveTextContent(label);expect(!!screen.queryByTestId(fam("supplier-first"))).toBe(family==="goods");
 click("signed-discovery-detail");const id=(k:string)=>(family==="goods"?"goods-offer-":"earning-offer-")+k;
 await screen.findByTestId(id("panel"));expect(q(id(family==="goods"?"item":"task"))).toHaveValue(label);
 expect(q(id(family==="goods"?"resale_basis":"can_deliver"))).toHaveValue(family==="goods"?"supplier_lead":"yes");
 expect(q(id(family==="goods"?"can_make":"can_guide"))).toHaveValue("unknown");click(id("review"));expect(m.calls).toHaveLength(1);click(id("send"));await screen.findByTestId(id("result"));
 expect(m.calls).toHaveLength(2);const packet=JSON.parse(m.calls[1].body);expect(packet.language).toBe(l);expect(JSON.stringify(packet)).not.toContain(label);expect(packet).not.toHaveProperty(family==="goods"?"can_deliver":"resale_basis");
 click(id("choose-"+(family==="goods"?"resell_item":"deliver_task")));if(family==="goods"){expect(q(id("trial"))).toHaveAttribute("data-check","ask_supplier_about_item");expect(q(id("question-draft"))).toHaveTextContent(label);expect(screen.queryByTestId("discovery-challenge-offer")).toBeNull();}else{expect(q("discovery-challenge-offer")).toBeVisible();}
 expect(m.stored).not.toHaveBeenCalled();
},20000);
test("replacing one named idea clears only its facts; a retained choice cannot cross edits or Hide",async()=>{
 const m=await openCross("en");fillBoth("Canvas cover");const old=retained(fam("choose-service"));
 set(fam("service-name"),"Repair a handle");expect(screen.queryByTestId(fam("option-service"))).toBeNull();expect(q(fam("option-goods"))).toBeVisible();act(()=>old());expect(screen.queryByTestId(fam("chosen"))).toBeNull();
 click(fam("choose-goods"));const detail=retained("signed-discovery-detail");click("header-privacy-toggle");act(()=>detail());expect(screen.queryByTestId("goods-offer-panel")).toBeNull();expect(document.body).not.toHaveTextContent("Canvas cover");expect(m.calls).toHaveLength(1);
},20000);
const hd=(s:string)=>"discovery-challenge-"+s;
const cf=(s:string)=>"reviewed-critique-"+s;
const ck=(s:string)=>"idea-check-"+s;
const retained=(id:string)=>{const e=q(id) as any;return e[Object.keys(e).find(x=>x.startsWith("__reactProps$"))!].onClick as ()=>void};
async function choose(l:Locale,which:"service"|"goods",label:string){
 const m=await app(l,which);click("reviewed-intent-open");set("reviewed-intent-purpose","discover");set("reviewed-intent-basis","available_tools_time_reported");click("reviewed-intent-review");click("reviewed-intent-send");
 const id=(s:string)=>(which==="goods"?"goods-offer-":"earning-offer-")+s;
 await screen.findByTestId(id("open"));click(id("open"));if(which==="goods"){set(id("item_shape"),"tangible_item");set(id("item"),label)}else{set(id("task"),label);set(id("shape"),"service_task")}
 for(const [k,v] of Object.entries(m.sample.request))if(!["version","purpose","confirmed","language","task_shape","item_shape"].includes(k))set(id(k),String(v));
 click(id("review"));click(id("send"));await screen.findByTestId(id("result"));
 const route=which==="goods"?"resell_item":"deliver_task";
 expect(screen.queryByTestId(hd("pending"))).toBeNull();expect(screen.queryByTestId(hd("offer"))).toBeNull();
 click(id("choose-"+route));return {...m,id,route};
}
test.each([["en","service","Repair a travel bag","ask_buyer_current_alternative","buyer_reports_alternative_works","reconsider_differentiator"],
 ["te","goods","Stitch a red cotton cover","ask_buyer_current_alternative","not_tried","pause"],
 ["hi","goods","Sell a cotton pouch","observe_current_process_without_contact","workflow_observed_works","reconsider_differentiator"]] as const)("%s %s selected actual option -> fresh challenge -> own evidence/alternative",async(l,family,label,check,finding,expected)=>{
 const m=await choose(l,family,label);expect(m.calls.length).toBe(2);
 click(hd("offer"));expect(q(hd("pending"))).toHaveTextContent(label);expect(screen.queryByTestId(cf("panel"))).toBeNull();
 const stale=retained(hd("use")),skip=retained(hd("skip"));click(hd("use"));expect(q(hd("subject"))).toHaveAttribute("data-route",m.route);expect(q(hd("subject"))).toHaveTextContent(label);
 for(const k of ["friction","conversation","observation"])expect(q(cf(k))).toHaveValue("");expect(q(cf("review"))).toBeDisabled();expect(m.calls).toHaveLength(2);
 const r=m.row.request.reviewed_intent;set(cf("friction"),r.friction);act(()=>{stale();skip()});expect(q(cf("friction"))).toHaveValue(r.friction);
 set(cf("conversation"),r.buyer_conversation);set(cf("observation"),r.observe_current_process);click(cf("review"));expect(JSON.parse(q(cf("wire-preview")).textContent!)).toEqual(m.row.request);
 click(cf("ask"));await screen.findByTestId(ck("choose-"+check));click(ck("choose-"+check));set(ck("finding"),finding);click(ck("review-finding"));
 expect(q(ck("decision"))).toHaveAttribute("data-decision",expected);expect(q(hd("subject"))).toHaveTextContent(label);
 if(expected==="pause"){expect(screen.queryByTestId(ck("use-change"))).toBeNull()}else{set(ck("difference"),"One stated change");click(ck("use-change"));click(ck("retest"));expect(q(ck("trial"))).toHaveAttribute("data-round","2");expect(q(ck("finding"))).toHaveValue("")}
 expect(m.calls).toHaveLength(3);expect(m.calls.some(v=>v.body.includes(label))).toBe(false);expect(m.stored).not.toHaveBeenCalled();
 click(m.id("reject"));expect(screen.queryByTestId(hd("subject"))).toBeNull();expect(screen.queryByTestId(ck("decision"))).toBeNull();act(()=>stale());expect(screen.queryByTestId(hd("subject"))).toBeNull();
},20000);
test.each(["skip","hide","change","reject"] as const)("a held adoption cannot revive a selected named option after %s",async k=>{
 const m=await choose("en","service","Sew a pencil case");click(hd("offer"));const stale=retained(hd("use"));
 if(k==="skip")click(hd("skip"));if(k==="hide"){click("header-privacy-toggle");click("header-privacy-toggle")}
 if(k==="change"){click(m.id("edit"));set(m.id("task"),"Attach one handle");set(m.id("task"),"Sew a pencil case")}if(k==="reject")click(m.id("reject"));
 act(()=>stale());expect(screen.queryByTestId(hd("subject"))).toBeNull();expect(screen.queryByTestId(hd("pending"))).toBeNull();expect(m.calls).toHaveLength(2);
},20000);
