import {test,expect,vi,afterEach} from "vitest";
import {sendReviewedOpportunity} from "./discoveryCompare";
import {expectedOpportunity,type OpportunityPacket} from "./earningOpportunityContract";
import f from "./earningOpportunity.synthetic.fixture.json";
afterEach(()=>vi.unstubAllGlobals());
test.each(f.cases)("real registered synthetic response $name/$request.language",async row=>{
  const packet=row.request as OpportunityPacket;
  const spy=vi.fn(async()=>new Response(JSON.stringify(row.response),{status:row.status,headers:{"content-type":"application/json"}}));
  vi.stubGlobal("fetch",spy);
  if(packet.task_shape!=="service_task"){expect(expectedOpportunity(packet)).toEqual(row.response);
    await expect(sendReviewedOpportunity(packet,"internal-fixture",new AbortController().signal)).rejects.toThrow();
    expect(spy).not.toHaveBeenCalled();return;}
  await expect(sendReviewedOpportunity(packet,"internal-fixture",new AbortController().signal)).resolves.toEqual(row.response);
});
