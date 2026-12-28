// @vitest-environment-options {"url":"http://127.0.0.1:42421/"}
import {afterEach,expect,it,vi} from "vitest";
import {parsePrivateSessionJson,admitPrivateHttpRequest,readPrivateSessionResponse} from "./planner-private-session-http";
import {PRIVATE_SESSION_HEADER,type PrivateSessionHttpRequest} from "./planner-private-session-port";
import {PRIVATE_CASH_PATH,privateCashHeaders} from "./planner-private-cash-contract";
import {cashEventLabel,type PlannerCashRequest} from "./planner-dated-cash";
import {PRIVATE_SESSION_PLAN as plan} from "./planner-private-session-contract";
const base="/v1/cofounder/planner",run="synth-1234567890abcdef",csrf="test-csrf";
const headers={"Accept-Language":"hi","X-Sahayak-Audience":"adult"};
const baseReq={credentials:"same-origin",cache:"no-store",redirect:"error",maxResponseBytes:512000,timeoutMs:30000,signal:new AbortController().signal} as const;
const req=(path:string,method:PrivateSessionHttpRequest["method"],body?:PrivateSessionHttpRequest["body"],id?:string):PrivateSessionHttpRequest=>({...baseReq,path,method,headers:{...headers,...(method!=="GET"?{"X-CSRF-Token":csrf}:{}),...(id?{[PRIVATE_SESSION_HEADER]:id}:{}),...(body?{"Content-Type":"application/json"}:{})},...(body?{body}:{})});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()});
it("strict JSON accepts native text and rejects duplicate decoded keys, invalid grammar, overflow, surrogate and nesting",()=>{
 expect(parsePrivateSessionJson('{"a":[{"b":"తెలుగు हिन्दी \u20b9","n":1.05}],"ok":true}')).toEqual({a:[{b:"తెలుగు हिन्दी ₹",n:1.05}],ok:true});
 for(const s of ['{"a":1,"a":2}',String.raw`{"a":1,"\u0061":2}`,'{"x":[{"b":1,"b":2}]}','{"x":1e500}','{"x":NaN}','{"x":Infinity}',String.raw`{"x":"\ud800"}`,'{"x":01}','{"a":1,}','[1,]','{}{}',String.raw`{"x":"bad\q"}`,'['.repeat(42)+']'.repeat(42)])expect(()=>parsePrivateSessionJson(s)).toThrow();
 expect(parsePrivateSessionJson('{"a":1,"b":{"a":2},"v":-1.25e2}')).toEqual({a:1,b:{a:2},v:-125});
});
it("closed exact route, method, lease and synthetic text allowlist",()=>{
 const start={version:"founder-planner-ui-v1",locale:"hi",case_ref:null,action:{kind:"start",text:plan.opening}} as const;
 const open={scenario_id:plan.scenario_id,ttl_seconds:900,max_attempts:3};
 const good=[req("/v1/auth/me","GET"),req(base+"/synthetic-session-status","GET"),req(base+"/synthetic-session-status","GET",undefined,run),req(base+"/synthetic-session-status?case_id=plan1","GET",undefined,run),req(base+"/cases/plan1","GET",undefined,run),req(base+"/synthetic-session","POST",open),req(base+"/turn","POST",start,run),req(base+"/synthetic-session","DELETE",undefined,run)];
 for(const r of good)expect(admitPrivateHttpRequest(r)).toBe(true);
 for(const r of [req("https://example.invalid","GET"),req(base+"/cases/plan1/edit","POST",start,run),req(base+"/cases/plan1","GET"),req(base+"/synthetic-session-status?case_id=plan1&x=2","GET",undefined,run),req(base+"/synthetic-session","DELETE"),req(base+"/turn","POST",start),req(base+"/turn","POST",{...start,action:{kind:"start",text:"unapproved"}},run),req(base+"/synthetic-session","POST",{...open,max_attempts:4}),{...good[6],headers:{...good[6].headers,Authorization:"unsafe"}},{...good[6],headers:{...good[6].headers,[PRIVATE_SESSION_HEADER]:"synth-other"}},{...good[6],path:base+"/turn/"}])expect(admitPrivateHttpRequest(r)).toBe(false);
});
it("only exact synthetic cash body, current case headers and one same-origin preview path are admissible",()=>{
 const body:PlannerCashRequest={dated_cash:{opening_cash_paise:200000,events:[{day_index:1,label:cashEventLabel("hi","outflow",0),kind:"outflow",amount_paise:180000,sequence:0},{day_index:2,label:cashEventLabel("hi","outflow",1),kind:"outflow",amount_paise:70000,sequence:1}],outflows_before_inflows:true}};
 const request=req(PRIVATE_CASH_PATH,"POST",body,run),h={...request.headers,...privateCashHeaders({case_id:"plan1",snapshot_id:"snap3",revision:3,as_of:"2026-12-29"},"turn3")},good={...request,headers:h};expect(admitPrivateHttpRequest(good)).toBe(true);
 for(const x of [request,{...good,path:"/v1/finance/scenario-estimate?x=1"},{...good,path:"/v1/finance/save"},{...good,method:"PUT"},{...good,headers:{...h,"X-Sahayak-Cash-Confirmed":"false"}},{...good,headers:{...h,"X-Sahayak-Cash-As-Of":"2026-02-30"}},{...good,headers:{...h,"X-Sahayak-Cash-Revision":"03"}},{...good,headers:{...h,"X-Sahayak-Cash-Case-Id":undefined}},{...good,headers:{...h,extra:"no"}},{...good,body:{...body,dated_cash:{...body.dated_cash,opening_cash_paise:0}}},{...good,body:{...body,dated_cash:{...body.dated_cash,events:[...body.dated_cash.events,{day_index:4,label:"Expected",kind:"inflow",amount_paise:90000,sequence:2}]}}}])expect(admitPrivateHttpRequest(x as PrivateSessionHttpRequest)).toBe(false);
});
const response=(body:BodyInit,headers:Record<string,string>={},status=200)=>new Response(body,{status,headers:{"content-type":"application/json","cache-control":"private, no-store",...headers}});
it("bounded stream reads strict JSON only, no cached/public/oversized or undefined byte payload",async()=>{
 expect(await readPrivateSessionResponse(response('{"a":1}',{},201))).toMatchObject({status:201,body:{a:1}});
 for(const r of [response('{"x":1,"x":2}'),response('{}',{"cache-control":"public, no-store"}),response('{}',{"cache-control":"private"}),response('{}',{"content-type":"text/html"}),response('{}',{"content-length":"1000000"}),response(new Uint8Array([0xff,0xff])),response('{"a":"1234567890"}')]){
  await expect(readPrivateSessionResponse(r,16)).rejects.toThrow();
 }
 const stream=new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode('{"h":"'));c.enqueue(new TextEncoder().encode('हिन्दी"}'));c.close()}});
 expect(await readPrivateSessionResponse(response(stream))).toMatchObject({body:{h:"हिन्दी"}});
});
it("cash response exact no-store is a separate narrow gate, never relax planner readback",async()=>{
 await expect(readPrivateSessionResponse(response('{}',{"cache-control":"no-store"}),512000,true)).resolves.toMatchObject({status:200,body:{}});
 await expect(readPrivateSessionResponse(response('{}',{"cache-control":"no-store"}))).rejects.toThrow();
 for(const cache of ["public, no-store","private, no-store","no-cache",""])await expect(readPrivateSessionResponse(response('{}',{"cache-control":cache}),512000,true)).rejects.toThrow();
});
it("compile mode off cannot create transport; actual adapter passes fixed fetch protections and same-origin route",async()=>{
 vi.resetModules();vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION","false");vi.stubEnv("VITE_API_BASE_URL","");
 const client=await import("../../api/client");client.setCookieSessionModeForTest(true);client.setClientAudienceMode("adult");client.setActiveCsrfToken(csrf);
 const off=await import("./planner-private-session-http");expect(off.createPrivateSessionHttpTransport()).toBeNull();
 vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION","true");
 const transport=off.createPrivateSessionHttpTransport()!;
 const f=vi.fn(async(_url:string,_init:RequestInit)=>response('{"a":1}'));vi.stubGlobal("fetch",f);
 await expect(transport(req("/v1/auth/me","GET"))).resolves.toMatchObject({body:{a:1}});
 expect(f.mock.calls[0][0]).toBe("/v1/auth/me");expect(f.mock.calls[0][1]).toMatchObject({method:"GET",credentials:"same-origin",cache:"no-store",redirect:"error",headers});
 await expect(transport(req("https://example.invalid","GET"))).rejects.toThrow();expect(f).toHaveBeenCalledOnce();
});
