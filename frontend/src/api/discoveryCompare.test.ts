import registered from "./discoveryCompare.synthetic.fixture.json";
import {afterEach,expect,test,vi} from "vitest";
import {sendDiscoveryComparison,type DiscoveryPacket} from "./discoveryCompare";
const packet:DiscoveryPacket={version:"discovery_compare_v1",purpose:"compare_no_spend_trials",confirmed:true,language:"te",time:"yes",tools:"unknown",person:"no"};
const result={version:packet.version,language:"te",evidence:"founder_report_only",action_authorized:false,
  options:[{route:"sample",status:"unknown",requirements:["time","tools"],blocked_by:[],unknowns:["tools"]},
  {route:"conversation",status:"blocked",requirements:["time","person"],blocked_by:["person"],unknowns:[]}],next:"clarify",question:"ask_tools"};
afterEach(()=>vi.unstubAllGlobals());
function response(body:string,code=200,type="application/json"){const fn=vi.fn(async()=>new Response(body,{status:code,headers:{"content-type":type}}));vi.stubGlobal("fetch",fn);return fn;}
const send=()=>sendDiscoveryComparison(packet,"synthetic-token",new AbortController().signal);
test("a closed multilingual contract matches both feasible and blocked evidence scopes",async()=>{
  response(JSON.stringify(result));expect(await send()).toEqual(result);
});
test.each([
  [JSON.stringify({...result,feature:"unrequested"}),200,"application/json"],
  [JSON.stringify({...result,options:[...result.options].reverse()}),200,"application/json"],
  [JSON.stringify({...result,next:"plan_sample"}),200,"application/json"],
  [JSON.stringify({...result,question:"ask_person"}),200,"application/json"],
  [JSON.stringify({...result,language:"en"}),200,"application/json"],
  [JSON.stringify(result).replace('"action_authorized":false','"action_authorized":true,"action_authorized":false'),200,"application/json"],
  [" ".repeat(4100)+JSON.stringify(result),200,"application/json"],
  [JSON.stringify(result),401,"application/json"],
  [JSON.stringify(result),200,"text/plain"],
] as const)("rejects response drift, overrun or unavailable transport %#",async(body,code,type)=>{
  response(body,code,type);await expect(send()).rejects.toThrow("unavailable");
});
test("never serializes extra case content; invalid packets and cancelled consent cause no call",async()=>{
  const fn=response(JSON.stringify(result));
  const c=new AbortController();c.abort();await expect(sendDiscoveryComparison(packet,"token",c.signal)).rejects.toThrow();
  await expect(sendDiscoveryComparison({...packet,raw:"synthetic"} as DiscoveryPacket,"token",new AbortController().signal)).rejects.toThrow();
  expect(fn).not.toHaveBeenCalled();
});

// Values are generated from A4's registered synthetic ASGI endpoint; no endpoint is called by this suite.
test.each(registered.cases)("registered synthetic decision $request.language/$request.time/$request.tools/$request.person agrees across the client boundary",async row=>{
  response(JSON.stringify(row.response),row.status);
  const out=await sendDiscoveryComparison(row.request as DiscoveryPacket,"synthetic-token",new AbortController().signal);
  expect(out).toEqual(row.response);
});
