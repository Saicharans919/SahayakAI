// @vitest-environment-options {"url":"http://127.0.0.1:42421/"}
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
vi.hoisted(()=>{vi.stubEnv("VITE_API_BASE_URL","")});
import {COOKIE_SESSION_SENTINEL,setActiveCsrfToken,setClientAudienceMode,setCookieSessionModeForTest} from "../../api/client";
import {createOwnerTransport,createOwnerContractTestTransport,type OwnerScope} from "./planner-owner-live-transport";
const A="a1000000-0000-4000-8000-000000000001",B="b1000000-0000-4000-8000-000000000002",CSRF="test-csrf";
const baseScope:OwnerScope={ownerId:A,sessionGeneration:1,authToken:COOKIE_SESSION_SENTINEL,locale:()=>"en",isCurrent:()=>true,onOwnerMismatch:()=>{}};
const sig=()=>new AbortController().signal;
const flags={planner_enabled:true,live_model_enabled:true,real_founder_data_allowed:true,emergency_stop_egress:false,emergency_stop_writes:false,pinned_model:"gemini-3.5-flash-lite",real_calls_observed:0};
const granted=(purpose:string)=>({purpose,status:"granted",policy_version:"2025-11-13",granted_at:"2026-12-31T00:00:00Z",withdrawn_at:null});
function fixture(){let owner=A,epoch=1,adult=true,consent=true,serverFlags=flags,noStore=true;
 const fetcher=vi.fn(async (path:string,opts:RequestInit)=>{
   let raw:unknown,status=200;
   if(path==="/v1/auth/session")raw={authenticated:true,auth_mode:"cookie",founder_id:owner,permission_epoch:epoch,csrf_token:CSRF};
   else if(path==="/v1/auth/me")raw={id:owner,practice_mode_enabled:false};
   else if(path==="/v1/cofounder/planner/status")raw=serverFlags;
   else if(path==="/v1/consents"&&opts.method==="POST"){consent=true;raw=granted("founder_planner_egress");status=201;}
   else if(path==="/v1/consents")raw={consents:[...(adult?[granted("adult_audience_attested")]:[]),...(consent?[granted("founder_planner_egress")]:[])]};
   else raw={result:true};
   return new Response(JSON.stringify(raw),{status,headers:{"Content-Type":"application/json","Cache-Control":noStore?"private, no-store":"public"}});
 });
 vi.stubGlobal("fetch",fetcher);
 return {fetcher,changeOwner:(x:string)=>{owner=x},changeEpoch:(x:number)=>{epoch=x},changeAdult:(x:boolean)=>{adult=x},changeConsent:(x:boolean)=>{consent=x},changeFlags:(x:typeof flags)=>{serverFlags=x},changeCache:(x:boolean)=>{noStore=x}};
}
beforeEach(()=>{
 vi.stubEnv("MODE","authenticated-owner-planner");vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_AUTHENTICATED_LIVE","true");
 for(const name of ["VITE_ENABLE_FOUNDER_PLANNER_OWNER_CONTRACT_TEST","VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API","VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE","VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION","VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE","VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE","VITE_RENDER_AUTH_TEST","VITE_RENDER_READ_ONLY_STAGING"])vi.stubEnv(name,"false");
 setCookieSessionModeForTest(true);setClientAudienceMode("adult");setActiveCsrfToken(CSRF);
});
afterEach(()=>{setCookieSessionModeForTest(null);setClientAudienceMode(null);setActiveCsrfToken(null);vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe("owner transport authorization boundary (fixture-only network tests)",()=>{
 it("does not create normal production, private or hosted test transports",()=>{const f=fixture();vi.stubEnv("MODE","production");expect(createOwnerTransport(baseScope)).toBeNull();vi.stubEnv("MODE","authenticated-owner-planner");vi.stubEnv("VITE_RENDER_AUTH_TEST","true");expect(createOwnerTransport(baseScope)).toBeNull();expect(f.fetcher).not.toHaveBeenCalled()});
 it("separates disposable ordinary-owner mock mode; cannot grant consent or reuse live gates",async()=>{
   const f=fixture();vi.stubEnv("MODE","owner-planner-contract-test");vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_OWNER_CONTRACT_TEST","true");
   vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_AUTHENTICATED_LIVE","false");
   expect(createOwnerTransport(baseScope)).toBeNull();
   const p=createOwnerContractTestTransport(baseScope)!;expect(p).not.toBeNull();
   await expect(p.checked(sig(),{consent:true,writes:false},async()=>null)).rejects.toMatchObject({kind:"authority"});
   f.changeFlags({...flags,live_model_enabled:false,real_founder_data_allowed:false,real_calls_observed:0});
   await expect(p.checked(sig(),{consent:true,writes:false},async()=>true)).resolves.toBe(true);
   await expect(p.grantConsent(sig())).rejects.toMatchObject({kind:"authority"});
   expect(f.fetcher.mock.calls.filter(([,opts])=>opts.method==="POST")).toHaveLength(0);
 });
 it("one checked operation uses exact cookie and CSRF, no bearer/model override, no redirect or cache",async()=>{
 const f=fixture(),p=createOwnerTransport(baseScope)!;
 await p.checked(sig(),{consent:true,writes:false},async(csrf,locale)=>p.json("/v1/cofounder/planner/turn",sig(),{},csrf,locale));
 const rows=f.fetcher.mock.calls.filter(([path])=>path==="/v1/cofounder/planner/turn");expect(rows).toHaveLength(1);
 expect(rows[0]![1]).toMatchObject({method:"POST",credentials:"same-origin",redirect:"error",cache:"no-store",headers:{"X-Sahayak-Audience":"adult","X-CSRF-Token":CSRF,"Accept-Language":"en"}});
 expect(rows[0]![1].headers).not.toHaveProperty("Authorization");expect(rows[0]![1].headers).not.toHaveProperty("X-LLM-Model");
 });
 it("holds without explicit current guardian or egress permission and never grants by itself",async()=>{
 const f=fixture(),p=createOwnerTransport(baseScope)!;f.changeAdult(false);
 await expect(p.checked(sig(),{consent:true,writes:false},async()=>null)).rejects.toMatchObject({kind:"audience"});
 f.changeAdult(true);f.changeConsent(false);
 await expect(p.checked(sig(),{consent:true,writes:false},async()=>null)).rejects.toMatchObject({kind:"consent"});
 expect(f.fetcher.mock.calls.filter(([,opts])=>opts.method==="POST")).toHaveLength(0);
 await p.grantConsent(sig());const posts=f.fetcher.mock.calls.filter(([,opts])=>opts.method==="POST");
 expect(posts).toHaveLength(1);expect(posts[0]![0]).toBe("/v1/consents");expect(JSON.parse(String(posts[0]![1].body))).toEqual({purpose:"founder_planner_egress",policy_version:"2025-11-13",action:"grant"});
 });
 it("permits scoped non-egress saved reads without granting AI consent",async()=>{
 const f=fixture(),p=createOwnerTransport(baseScope)!;f.changeConsent(false);
 await p.checked(sig(),{consent:false,writes:false},async()=>p.json("/v1/cofounder/planner/saved-cases",sig()));
 expect(f.fetcher.mock.calls.some(([path])=>path==="/v1/cofounder/planner/saved-cases")).toBe(true);
 expect(f.fetcher.mock.calls.filter(([,opts])=>opts.method==="POST")).toHaveLength(0);
 await expect(p.checked(sig(),{consent:true,writes:false},async()=>null)).rejects.toMatchObject({kind:"consent"});
 });
 it("keeps verified non-egress reads and consented save available during intentional model-off while blocking live turn and writes stop",async()=>{
 const f=fixture(),p=createOwnerTransport(baseScope)!;f.changeFlags({...flags,live_model_enabled:false,emergency_stop_egress:true});
 await expect(p.checked(sig(),{consent:false,writes:false},async()=>true)).resolves.toBe(true);
 await expect(p.checked(sig(),{consent:true,writes:true,model:false},async()=>true)).resolves.toBe(true);
 await expect(p.checked(sig(),{consent:true,writes:false},async()=>true)).rejects.toMatchObject({kind:"authority"});
 f.changeFlags({...flags,live_model_enabled:false,emergency_stop_writes:true});
 await expect(p.checked(sig(),{consent:true,writes:true,model:false},async()=>true)).rejects.toMatchObject({kind:"authority"});
 });
 it("retires on owner or permission epoch mismatch",async()=>{
 const f=fixture(),mismatch=vi.fn(),p=createOwnerTransport({...baseScope,onOwnerMismatch:mismatch})!;
 await p.checked(sig(),{consent:true,writes:false},async()=>null);f.changeEpoch(2);
 await expect(p.checked(sig(),{consent:true,writes:false},async()=>null)).rejects.toMatchObject({kind:"authority"});expect(mismatch).toHaveBeenCalledOnce();
 const other=createOwnerTransport({...baseScope,onOwnerMismatch:mismatch})!;f.changeOwner(B);
 await expect(other.checked(sig(),{consent:true,writes:false},async()=>null)).rejects.toMatchObject({kind:"authority"});
 });
 it("holds provider-off and non-private response before dispatch; refuses unrelated routes",async()=>{
 const f=fixture(),p=createOwnerTransport(baseScope)!;f.changeFlags({...flags,live_model_enabled:false});
 await expect(p.checked(sig(),{consent:true,writes:false},async()=>null)).rejects.toMatchObject({kind:"authority"});
 f.changeFlags(flags);f.changeCache(false);await expect(p.checked(sig(),{consent:true,writes:false},async()=>null)).rejects.toMatchObject({kind:"uncertain"});
 f.fetcher.mockClear();await expect(p.json("/v1/ops/orders",sig(),{},CSRF)).rejects.toMatchObject({kind:"authority"});expect(f.fetcher).not.toHaveBeenCalled();
 });
});
