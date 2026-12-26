import {afterEach, expect, test, vi} from "vitest";
import {apiClient, type ReviewedIntentRequest} from "../api/client";

const body: ReviewedIntentRequest = {reviewed_intent:{version:1,intent:"critique",basis:"buyer_signal_reported"},
  language_code:"hi",hide_amounts:false};
const id = "turn_" + "1".repeat(32);
const result = {version:1,intent:"critique",status:"one_check",next_check:"ask_buyer_alternative",
  evidence:"noneAdmitted",action_authorized:false};
const event = {version:1,turn_id:id,seq:1,type:"final_turn",payload:{reviewed_intent_result:result}};
const closed = (json: unknown = event) => "id: "+id+":1\nevent: final_turn\ndata: "+JSON.stringify(json)+"\n\n";
const ok = (text: string) => new Response(text, {status:200,headers:{"Content-Type":"text/event-stream; charset=utf-8"}});
const call = (signal = new AbortController().signal, typed = body, token = "fixture-auth") =>
  apiClient.streamReviewedIntent(typed,token,signal);

afterEach(() => {vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks();localStorage.clear();});

test("exact authenticated wire, no Arena override, split CRLF response only admitted after EOF", async () => {
  localStorage.setItem("sahayak_arena_models", JSON.stringify({llmModel:"not-for-this-call",asrModel:"forbidden-override"}));
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const fake = vi.fn(() => Promise.resolve(new Response(new ReadableStream<Uint8Array>({start(c){stream=c;}}),
    {headers:{"Content-Type":"text/event-stream; charset=utf-8"}})));
  vi.stubGlobal("fetch",fake);
  const admitted = vi.fn();
  const pending = call().then(admitted);
  await Promise.resolve();
  const bytes = new TextEncoder().encode(closed().replaceAll("\n","\r\n"));
  for (let i=0;i<bytes.length;i+=13) stream.enqueue(bytes.slice(i,i+13));
  await Promise.resolve();
  expect(admitted).not.toHaveBeenCalled();
  stream.close();
  await pending;
  expect(admitted).toHaveBeenCalledOnce();
  expect(admitted).toHaveBeenCalledWith(event);
  expect(fake).toHaveBeenCalledOnce();
  const [url, request] = fake.mock.calls[0] as unknown as [string, RequestInit];
  expect(new URL(url).pathname).toBe("/v1/cofounder/stream");
  expect(request).toMatchObject({method:"POST",credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer"});
  expect(request.headers).toEqual({Authorization:"Bearer fixture-auth",Accept:"text/event-stream",
    "Accept-Language":"hi","Content-Type":"application/json"});
  expect(JSON.parse(String(request.body))).toEqual(body);
});

test.each([
  ["second frame", closed()+closed()],
  ["extra line", closed()+"\n"],
  ["missing terminator", closed().slice(0,-1)],
  ["different SSE id", closed().replace("id: "+id,"id: turn_"+"2".repeat(32))],
  ["bad event type", closed().replace("event: final_turn","event: tool_result")],
  ["duplicate SSE field", closed().replace("event:","event: final_turn\nevent:")],
  ["old version", closed({...event,version:2})],
  ["skipped seq", closed({...event,seq:2})],
  ["legacy final data", closed({...event,payload:{turn:{message:"DO NOT SHOW"}}})],
  ["extra envelope", closed({...event,message:"DO NOT SHOW"})],
  ["extra result text", closed({...event,payload:{reviewed_intent_result:{...result,text:"DO NOT SHOW"}}})],
  ["extra evidence", closed({...event,payload:{reviewed_intent_result:{...result,evidence:"admitted"}}})],
  ["authorize action", closed({...event,payload:{reviewed_intent_result:{...result,action_authorized:true}}})],
  ["mismatch purpose", closed({...event,payload:{reviewed_intent_result:{...result,intent:"operate"}}})],
  ["mismatch basis", closed({...event,payload:{reviewed_intent_result:{...result,status:"needs_clarification",next_check:"clarify_buyer_signal"}}})],
  ["duplicate decoded key", closed().replace('"action_authorized":false','"action_authorized":true,"action_\\u0061uthorized":false')],
  ["oversized", closed().replace('"seq":1','"seq":'+" ".repeat(2048)+"1")],
  ["BOM", "\uFEFF"+closed()],
  ["invalid JSON", closed().replace('{"version":1','{"version":NEVER ECHO')],
])("withholds %s", async (_case,wire) => {
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(ok(wire)));
  await expect(call()).rejects.toMatchObject({code:"INVALID_COFOUNDER_STREAM"});
});

test("request refuses hidden, guest, extra raw/history, wrong roles and unsupported locale without HTTP", async () => {
  const fake = vi.fn();
  vi.stubGlobal("fetch",fake);
  for (const invalid of [
    {...body, hide_amounts:true}, {...body, message:"DO NOT SEND"}, {...body, history:[]},
    {...body, language_code:"kn"}, {...body, reviewed_intent:{...body.reviewed_intent,basis:"handover_question"}},
    {...body, reviewed_intent:{...body.reviewed_intent,amount:"42"}},
  ]) await expect(call(undefined,invalid as ReviewedIntentRequest)).rejects.toMatchObject({code:"REVIEWED_INTENT_INVALID"});
  await expect(call(undefined,body,"")).rejects.toMatchObject({code:"REVIEWED_INTENT_INVALID"});
  expect(fake).not.toHaveBeenCalled();
});

test("wrong content type, disabled condition, incomplete disconnect, timeout and cancellation are not results", async () => {
  const text = new TextEncoder().encode(closed());
  const fake = vi.fn();
  vi.stubGlobal("fetch",fake);
  fake.mockResolvedValueOnce(new Response("NOT SHOWN",{status:404}));
  await expect(call()).rejects.toMatchObject({status:404,code:"REVIEWED_INTENT_UNAVAILABLE"});
  fake.mockResolvedValueOnce(new Response(closed(),{headers:{"Content-Type":"application/json"}}));
  await expect(call()).rejects.toMatchObject({code:"INVALID_COFOUNDER_STREAM"});
  fake.mockResolvedValueOnce(new Response(Uint8Array.of(0xc0,0xaf),{headers:{"Content-Type":"text/event-stream"}}));
  await expect(call()).rejects.toBeInstanceOf(TypeError);
  fake.mockResolvedValueOnce(new Response(new ReadableStream<Uint8Array>({
    pull(c){c.enqueue(text);c.error(new Error("interrupted transport"));}
  }),{headers:{"Content-Type":"text/event-stream"}}));
  await expect(call()).rejects.toThrow("interrupted transport");
  const cancelled = vi.fn();
  const pending = () => new Response(new ReadableStream<Uint8Array>({
    start(c){c.enqueue(text);},cancel:cancelled,
  }),{headers:{"Content-Type":"text/event-stream"}});
  const stop = new AbortController(); fake.mockResolvedValueOnce(pending());
  const stopped = expect(call(stop.signal)).rejects.toMatchObject({name:"AbortError"});
  await Promise.resolve(); stop.abort(); await stopped;
  expect(cancelled).toHaveBeenCalledOnce();
  vi.useFakeTimers(); fake.mockResolvedValueOnce(pending());
  const expired = expect(call()).rejects.toMatchObject({name:"TimeoutError"});
  await vi.advanceTimersByTimeAsync(10_000); await expired;
  expect(cancelled).toHaveBeenCalledTimes(2);
});
