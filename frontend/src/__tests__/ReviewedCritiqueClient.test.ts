import {afterEach,expect,test,vi} from "vitest";
import {apiClient,type ReviewedCritiqueRequest} from "../api/client";
import fixture from "../features/cofounder_context/synthetic-reviewed-critique-wire-v2.json";
const original=fixture.cases[0];
const req=original.request as ReviewedCritiqueRequest;
const exact=atob(original.sseBase64);
const decoded=JSON.parse(exact.split("\ndata: ")[1]);
const core=decoded.payload.reviewed_intent_result;
const terminal=(result:unknown)=>exact.split("\ndata: ")[0]+"\ndata: "+JSON.stringify({...decoded,payload:{reviewed_intent_result:result}})+"\n\n";
const response=(content:string)=>new Response(content,{headers:{"Content-Type":"text/event-stream"}});
const call=(body=req,signal=new AbortController().signal)=>apiClient.streamReviewedCritique(body,"synthetic-token",signal);
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
test.each(fixture.cases)("$name admits the exact v2 response for its own request",async row=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(response(atob(row.sseBase64))));
  const answer=await call(row.request as ReviewedCritiqueRequest);
  expect(answer.payload.reviewed_intent_result.status).toBe(row.expectedStatus);
});
test.each([
  ["repeated envelope",exact+exact],
  ["incomplete terminal",exact.slice(0,-1)],
  ["trailing data",exact+" \n"],
  ["wrong event",exact.replace("event: final_turn","event: other")],
  ["wrong SSE id",exact.replace(/^id: turn_[0-9a-f]+/,"id: turn_"+"2".repeat(32))],
  ["duplicate key",exact.replace('"question":','"question":"fabricated","question":')],
  ["not v2",terminal({...core,version:1})],
  ["action",terminal({...core,action_authorized:true})],
  ["public evidence",terminal({...core,evidence:"admitted"})],
  ["wrong question",terminal({...core,question:"what_does_buyer_do_instead"})],
  ["duplicate options",terminal({...core,options:[core.options[0],core.options[0]]})],
  ["invented support",terminal({...core,options:[{...core.options[0],support:"observation_reported_feasible"},core.options[1]]})],
  ["wrong limitation",terminal({...core,options:[{...core.options[0],limitation:core.options[1].limitation},core.options[1]]})],
  ["freeform option",terminal({...core,options:[{...core.options[0],free_text:"not shown"},core.options[1]]})],
  ["freeform answer",terminal({...core,notes:"not shown"})],
  ["drops feasible option",atob(fixture.cases[1].sseBase64)],
  ["not a clarification for both yes",atob(fixture.cases[3].sseBase64)],
])("rejects %s",async (_label,frame)=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(response(frame)));
  await expect(call()).rejects.toMatchObject({code:"INVALID_COFOUNDER_STREAM"});
});
test("supports order independence and only the closed safe producer abstention",async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(response(terminal({...core,options:core.options.slice().reverse()})))
    .mockResolvedValueOnce(response(terminal({version:2,intent:"critique",evidence:"noneAdmitted",action_authorized:false,
      status:"needs_clarification",question:"recheck_reviewed_basis"})));
  vi.stubGlobal("fetch",fetch);
  expect((await call()).payload.reviewed_intent_result.status).toBe("compare_two");
  expect((await call()).payload.reviewed_intent_result.status).toBe("needs_clarification");
});
test("cannot start for an incomplete/legacy/mixed/hidden choice",async()=>{
  const fetch=vi.fn();vi.stubGlobal("fetch",fetch);
  for(const value of [
    {...req,message:"raw forbidden"}, {...req,hide_amounts:true}, {...req,language_code:"en-IN"},
    {...req,reviewed_intent:{...req.reviewed_intent,version:1}},
    {...req,reviewed_intent:{...req.reviewed_intent,mode:"spend"}},
    {...req,reviewed_intent:{...req.reviewed_intent,observe_current_process:null}},
    {...req,reviewed_intent:{...req.reviewed_intent,location:"private"}},
  ]) await expect(call(value as ReviewedCritiqueRequest)).rejects.toMatchObject({code:"REVIEWED_CRITIQUE_INVALID"});
  expect(fetch).not.toHaveBeenCalled();
});
test("one complete terminal stays pending until EOF; incomplete stream aborts without value",async()=>{
  let stream!:ReadableStreamDefaultController<Uint8Array>;
  const canceled=vi.fn(),seen=vi.fn();
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(new ReadableStream<Uint8Array>({start(c){stream=c;},cancel:canceled}),
    {headers:{"Content-Type":"text/event-stream"}})));
  const abort=new AbortController();
  const running=expect(call(req,abort.signal).then(seen)).rejects.toMatchObject({name:"AbortError"});
  await Promise.resolve();stream.enqueue(new TextEncoder().encode(exact));
  await Promise.resolve();expect(seen).not.toHaveBeenCalled();
  abort.abort();await running;expect(canceled).toHaveBeenCalledOnce();
});
