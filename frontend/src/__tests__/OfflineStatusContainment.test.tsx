import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,test,vi} from "vitest";
import {ApiError,apiClient,type OperationStatusResponse} from "../api/client";
import {SyncStatus} from "../components/SyncStatus";
import {getTranslations,type Language} from "../i18n";
import {purgeAllSensitiveCaches} from "../offline/cachePurge";
import {getLatestVerifiedReceipt,getOfflineDb,type PendingOperationRecord,type VerifiedReceiptRecord} from "../offline/db";
import {enqueueOfflineOperation,reconcileOperation,reconcileAllUnknown,deletePendingOperation,
  flushPendingOperations,setOfflineSyncOwner,updatePendingOperationStatus} from "../offline/syncWorker";
const A="fixture-owner-a",B="fixture-owner-b",id="op_expense_held";
const original=()=>({operation_id:id,owner_id:A,action_id:"fixture_action",action_type:"expense" as const,
  expected_record_version:1,preview_hash:"a".repeat(64),expires_at:new Date(Date.now()+60000).toISOString(),
  payload:{amount_inr:"12.50",item:"Fixture stock",items:[{item:"Fixture stock"}]}});
const remote=(status:"committed"|"reversed"="committed"):OperationStatusResponse=>({
  operation_id:id,transaction_id:"fixture-remote-txn",action_type:"expense",amount_inr:"12.50",status,
  reversal_txn_id:status==="committed"?null:"fixture-reverse",note:"NOT a receipt binding",
});
const prior:VerifiedReceiptRecord={operation_id:"prior-verified",owner_id:A,transaction_id:"fixture-prior",
  action_type:"expense",amount_inr:"2.00",item:"Verified prior",note:"",status:"committed",recorded_at:"2024-01-01T00:00:00.000Z"};
const get=async(op=id)=>(await getOfflineDb()).get("pending_operations",op);
const seed=()=>enqueueOfflineOperation({...original(),status:"unknown"});
function replacement(seen:PendingOperationRecord):PendingOperationRecord{
  return {...seen,updated_at:"2025-01-01T00:00:00.000Z",action_id:"replacement-identity",
    expected_record_version:2,payload:{...seen.payload,item:"different item, same amount"}};
}
function delayed(){
  let deliver!:(v:OperationStatusResponse)=>void,start!:()=>void;
  const started=new Promise<void>(resolve=>{start=resolve;});
  const get=vi.spyOn(apiClient,"getOperationStatus").mockImplementation(()=>{start();return new Promise(resolve=>{deliver=resolve;});});
  return {get,started,deliver:(v:OperationStatusResponse)=>deliver(v)};
}
beforeEach(async()=>{
  await purgeAllSensitiveCaches();setOfflineSyncOwner(A);
  vi.stubGlobal("fetch",vi.fn().mockRejectedValue(new Error("No actual network allowed")));
});
afterEach(()=>{cleanup();setOfflineSyncOwner(null);vi.restoreAllMocks();vi.unstubAllGlobals();});
test.each(["committed","reversed","not_found","network"] as const)(
  "weak %s can never resolve the exact queued row, create or replace receipt, or authorize retry",async mode=>{
    await seed();const db=await getOfflineDb();await db.put("receipts",prior);
    const read=vi.spyOn(apiClient,"getOperationStatus");
    if(mode==="not_found")read.mockRejectedValue(new ApiError("No response",404,"OPERATION_NOT_FOUND"));
    else if(mode==="network")read.mockRejectedValue(new Error("network"));
    else read.mockResolvedValue(remote(mode));
    const send=vi.spyOn(apiClient,"syncOfflineBatch").mockRejectedValue(new Error("never"));
    expect((await reconcileOperation(id,"fake-token",A)).outcome).toBe("error");
    expect(read).toHaveBeenCalledOnce();
    expect(await get()).toMatchObject({operation_id:id,status:"needs_review",reason:"offline_status_needs_review"});
    expect(await getLatestVerifiedReceipt(A)).toEqual(prior);
    expect(await deletePendingOperation(id)).toBe(false);
    expect(await updatePendingOperationStatus(id,{status:"pending",reason:null})).toBeNull();
    await expect(enqueueOfflineOperation(original())).rejects.toThrow("Earlier expense outcome needs review");
    await expect(enqueueOfflineOperation({...original(),operation_id:"op_fresh_id_same_review",
      action_id:original().action_id+"_r2"})).rejects.toThrow("Earlier expense outcome needs review");
    expect((await flushPendingOperations("fake-token",A)).needsReviewCount).toBe(1);
    expect(send).not.toHaveBeenCalled();
    expect(await get()).toBeDefined();
});
test.each(["committed","deduplicated"] as const)("an exact accepted %s ACK removes only that row and supplies no synthetic receipt",async status=>{
  await enqueueOfflineOperation(original());const db=await getOfflineDb();await db.put("receipts",prior);
  const read=vi.spyOn(apiClient,"getOperationStatus").mockResolvedValue(remote("reversed"));
  vi.spyOn(apiClient,"syncOfflineBatch").mockResolvedValue({batch_rolled_back:false,results:[{operation_id:id,status}]});
  expect((await flushPendingOperations("fake-token",A)).syncedCount).toBe(1);
  expect(await get()).toBeUndefined();
  expect(read).not.toHaveBeenCalled();
  expect(await getLatestVerifiedReceipt(A)).toEqual(prior);
});
test("missing queue, rejected current scope and old owner cannot obtain receipt or weak read",async()=>{
  const seen=await seed(),read=vi.spyOn(apiClient,"getOperationStatus").mockResolvedValue(remote());
  expect((await reconcileOperation("missing","fake",A)).outcome).toBe("error");
  expect((await reconcileOperation(id,"fake",A,()=>false)).outcome).toBe("error");
  setOfflineSyncOwner(B);
  expect((await reconcileOperation(id,"fake",A)).outcome).toBe("error");
  expect(read).not.toHaveBeenCalled();expect(await get()).toEqual(seen);
});
test.each(["same-owner replacement","retired current","owner switched"] as const)("late weak status: %s is inert",async kind=>{
  const seen=await seed(),d=delayed();let live=true;
  const check=reconcileOperation(id,"fake",A,()=>live);await d.started;
  let expected=seen;
  if(kind==="same-owner replacement"){
    expected=replacement(seen);await (await getOfflineDb()).put("pending_operations",expected);
  }else if(kind==="retired current")live=false;
  else setOfflineSyncOwner(B);
  d.deliver(remote());expect((await check).outcome).toBe("error");
  expect(await get()).toEqual(expected);expect(await getLatestVerifiedReceipt(A)).toBeNull();
});
test("aggregate current guard retires before the next read and stale same-amount ACK cannot delete replacement",async()=>{
  const seen=await seed();let live=true;const d=delayed();
  await enqueueOfflineOperation({...original(),operation_id:"op_expense_second",action_id:"separate-second-review",status:"unknown"});
  const all=reconcileAllUnknown("fake",A,()=>live);await d.started;live=false;d.deliver(remote());await all;
  expect(d.get).toHaveBeenCalledOnce();
  expect(await get()).toEqual(seen);
  await enqueueOfflineOperation({...original(),operation_id:"ready_expense",action_id:"separate-ready-review"});
  let give!:(x:Awaited<ReturnType<typeof apiClient.syncOfflineBatch>>)=>void;
  let begin!:()=>void;const started=new Promise<void>(resolve=>{begin=resolve;});
  vi.spyOn(apiClient,"syncOfflineBatch").mockImplementation(()=>{begin();return new Promise(resolve=>{give=resolve;});});
  const batch=flushPendingOperations("fake",A);
  await started;const ready=await get("ready_expense");expect(ready?.status).toBe("syncing");
  const newer=replacement(ready!);await (await getOfflineDb()).put("pending_operations",newer);
  give({batch_rolled_back:false,results:[{operation_id:"ready_expense",status:"committed"}]});
  expect((await batch).syncedCount).toBe(0);expect(await get("ready_expense")).toEqual(newer);
  expect(await getLatestVerifiedReceipt(A)).toBeNull();
});
function view(lang:Language="en",hide=false,owner=A,reopen=vi.fn()){
  return <SyncStatus t={getTranslations(lang)} language={lang} ownerId={owner} authToken="fake-ui-token" hideAmounts={hide}
    onReopenOperation={reopen} onFirewallRefresh={vi.fn()}/>;
}
test.each([["en","This entry could not be verified"],["te","ఈ నమోదు జరిగిందో లేదో"],["hi","यह प्रविष्टि हुई या नहीं"]] as const)(
  "%s actual SyncStatus shows unresolved, not rejected; no discard/reopen",async (lang,label)=>{
  await seed();vi.spyOn(apiClient,"getOperationStatus").mockResolvedValue(remote());
  render(view(lang));fireEvent.click(await screen.findByTestId("sync-reconcile-"+id));
  const row=await screen.findByTestId("sync-review-item-"+id);
  expect(row).toHaveTextContent(label);
  expect(screen.queryByTestId("sync-reopen-"+id)).toBeNull();
  expect(screen.queryByTestId("sync-discard-"+id)).toBeNull();
  expect(screen.queryByTestId("sync-last-receipt")).toBeNull();
  expect(await get()).toMatchObject({status:"needs_review",reason:"offline_status_needs_review"});
});
test("retained reopen from a known rejection cannot delete/transfer the later uncertain same-ID row",async()=>{
  const old=await enqueueOfflineOperation({...original(),status:"needs_review"});
  const reopen=vi.fn();render(view("en",false,A,reopen));
  const node=await screen.findByTestId("sync-reopen-"+id);
  const key=Object.keys(node).find(k=>k.startsWith("__reactProps$"));
  expect(key).toBeDefined();
  const call=Reflect.get(node,key!).onClick as ()=>void;
  const later={...replacement(old),status:"unknown" as const,reason:"lost_reply"};
  await (await getOfflineDb()).put("pending_operations",later);
  await act(async()=>{call();});
  expect(reopen).not.toHaveBeenCalled();expect(await get()).toEqual(later);
});
test.each([
  ["omitted rollback flag",{results:[{operation_id:id,status:"committed"}]}],
  ["null rollback flag",{batch_rolled_back:null,results:[{operation_id:id,status:"committed"}]}],
  ["numeric zero rollback flag",{batch_rolled_back:0,results:[{operation_id:id,status:"committed"}]}],
  ["unrecognized result status",{batch_rolled_back:false,results:[{operation_id:id,status:"success"}]}],
  ["malformed result reason",{batch_rolled_back:false,results:[{operation_id:id,status:"committed",reason:{}}]}],
  ["foreign result ID",{batch_rolled_back:false,results:[{operation_id:id,status:"committed"},{operation_id:"other",status:"committed"}]}],
  ["duplicate acknowledgement",{batch_rolled_back:false,results:[{operation_id:id,status:"committed"},{operation_id:id,status:"committed"}]}],
  ["rolled back with accepted item",{batch_rolled_back:true,results:[{operation_id:id,status:"deduplicated"}]}],
] as const)("real API JSON %s: never treat as acceptance or rejection",async (_case,body)=>{
  await enqueueOfflineOperation(original());await (await getOfflineDb()).put("receipts",prior);
  const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify(body),{status:200,headers:{"Content-Type":"application/json"}}));
  vi.stubGlobal("fetch",fetch); // use the actual apiClient + requestJson, not a fabricated typed result
  const status=vi.spyOn(apiClient,"getOperationStatus").mockRejectedValue(new Error("No weak read"));
  expect((await flushPendingOperations("fake-json-boundary",A)).syncedCount).toBe(0);
  expect(await get()).toMatchObject({operation_id:id,status:"unknown",reason:"missing_batch_result"});
  expect(await getLatestVerifiedReceipt(A)).toEqual(prior);
  expect(await deletePendingOperation(id)).toBe(false);
  expect(await updatePendingOperationStatus(id,{status:"pending",reason:null})).toBeNull();
  await flushPendingOperations("fake-json-boundary",A);
  expect(fetch).toHaveBeenCalledOnce();expect(status).not.toHaveBeenCalled();
});
test("real API JSON coherent rollback rejection remains a reviewable rejection, never an ACK",async()=>{
  await enqueueOfflineOperation(original());
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({batch_rolled_back:true,
    results:[{operation_id:id,status:"rejected",reason:"atomic_batch_rolled_back"}]}),{status:200,headers:{"Content-Type":"application/json"}})));
  expect((await flushPendingOperations("fake-json-boundary",A)).syncedCount).toBe(0);
  expect(await get()).toMatchObject({status:"needs_review",reason:"server_review_required"});
  expect(await getLatestVerifiedReceipt(A)).toBeNull();
});

const ackText='{"operation_id":"'+id+'","status":"committed"}';
const duplicateCases=[
  ["literal duplicate rollback",'{"batch_rolled_back":true,"batch_rolled_back":false,"results":['+ackText+']}'],
  ["escaped duplicate rollback",'{"batch_rolled_back":true,"batch_\\u0072olled_back":false,"results":['+ackText+']}'],
  ["duplicate item status",'{"batch_rolled_back":false,"results":[{"operation_id":"'+id+'","status":"rejected","status":"committed"}]}'],
  ["escaped duplicate item status",'{"batch_rolled_back":false,"results":[{"operation_id":"'+id+'","status":"rejected","sta\\u0074us":"committed"}]}'],
  ["nested duplicate decoded key",'{"batch_rolled_back":false,"results":[{"operation_id":"'+id+'","status":"committed","reason":{"x":1,"\\u0078":2}}]}'],
  ["incomplete JSON",'{"batch_rolled_back":false,"results":['+ackText+']'],
  ["second JSON value",'{"batch_rolled_back":false,"results":['+ackText+']}{}'],
  ["oversize JSON",'{"batch_rolled_back":false,"results":[{"operation_id":"'+id+'","status":"committed","reason":"'+"x".repeat(65537)+'"}]}'],
  ["too-deep nested JSON",'{"batch_rolled_back":false,"results":[{"operation_id":"'+id+'","status":"committed","reason":'+"[".repeat(18)+"0"+"]".repeat(18)+'}]}'],
  ["invalid string escape",'{"batch_rolled_back":false,"results":[{"operation_id":"'+id+'","status":"committed","reason":"bad\\q"}]}'],
  ["too-many JSON nodes",'{"batch_rolled_back":false,"results":[{"operation_id":"'+id+'","status":"committed","reason":['+"0,".repeat(4096)+"0]}]}"],
] as const;
test.each(duplicateCases)("raw real API %s never acknowledges a row",async (_case,raw)=>{
  await enqueueOfflineOperation(original());await (await getOfflineDb()).put("receipts",prior);
  const fetch=vi.fn().mockResolvedValue(new Response(raw,{status:200,headers:{"Content-Type":"application/json"}}));
  vi.stubGlobal("fetch",fetch);
  const read=vi.spyOn(apiClient,"getOperationStatus").mockRejectedValue(new Error("not a proof"));
  expect((await flushPendingOperations("fake-raw-boundary",A)).syncedCount).toBe(0);
  expect(await get()).toMatchObject({operation_id:id,status:"unknown",reason:"lost_reply"});
  expect(await getLatestVerifiedReceipt(A)).toEqual(prior);
  expect(await deletePendingOperation(id)).toBe(false);
  await flushPendingOperations("fake-raw-boundary",A);
  expect(fetch).toHaveBeenCalledOnce();expect(read).not.toHaveBeenCalled();
});
test("exact escaped ordinary JSON keys, a string with key-like text/escaped quotes and sibling arrays are valid ACKs",async()=>{
  const other="op_second_valid";
  await enqueueOfflineOperation(original());
  await enqueueOfflineOperation({...original(),operation_id:other,action_id:"review_second"});
  // Real JSON escapes (not already decoded objects); both sibling result rows
  // may legally contain the same field names. The reason cannot create a key.
  const raw='{"batch_\\u0072olled_back":false,"res\\u0075lts":[{"operation_id":"'+id+'","sta\\u0074us":"committed",'
    +'"reason":"literal \\"status\\": \\"rejected\\", a backslash \\\\ and \\u0c05"},'
    +'{"operation_id":"'+other+'","status":"deduplicated","reason":null}]}';
  const bytes=new TextEncoder().encode(raw);
  const fetch=vi.fn().mockResolvedValue(new Response(new ReadableStream<Uint8Array>({
    start(c){for(const n of bytes)c.enqueue(Uint8Array.of(n));c.close();}
  }),{status:200,headers:{"Content-Type":"application/json"}}));
  vi.stubGlobal("fetch",fetch);
  expect((await flushPendingOperations("fake-raw-boundary",A)).syncedCount).toBe(2);
  expect(await get()).toBeUndefined();expect(await get(other)).toBeUndefined();
  expect(await getLatestVerifiedReceipt(A)).toBeNull();expect(fetch).toHaveBeenCalledOnce();
});
test("fatal UTF-8 error is unresolved; no replacement decoding can authorize an ACK",async()=>{
  await enqueueOfflineOperation(original());
  const head=new TextEncoder().encode('{"batch_rolled_back":false,"results":[{"operation_id":"'+id+'","status":"committed","reason":"');
  const tail=new TextEncoder().encode('"}]}');
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(Uint8Array.from([...head,0xc0,0xaf,...tail]))));
  expect((await flushPendingOperations("fake-raw-boundary",A)).syncedCount).toBe(0);
  expect(await get()).toMatchObject({status:"unknown",reason:"lost_reply"});
  expect(await getLatestVerifiedReceipt(A)).toBeNull();
});
const directRequest=()=>{
  const row=original();
  return {atomic_batch:false,operations:[{operation_id:row.operation_id,action_type:row.action_type,
    expected_record_version:row.expected_record_version,preview_hash:row.preview_hash,expires_at:row.expires_at,
    payload:row.payload,client_created_at:"2026-01-01T00:00:00.000Z"}]};
};
test("scanner catches duplicate at decoded object level rather than relying on worker shape validation",async()=>{
  const raw='{"batch_rolled_back":false,"results":[{"operation_id":"'+id+'","status":"committed","reason":{"x":1,"\\u0078":2}}]}';
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(raw,{status:200})));
  await expect(apiClient.syncOfflineBatch(directRequest(),"fake")).rejects.toMatchObject({code:"INVALID_OFFLINE_SYNC_RESPONSE"});
});
test("successful known frame stays pending until actual EOF; abort cancels the reader without a result",async()=>{
  let stream!:ReadableStreamDefaultController<Uint8Array>;
  const cancel=vi.fn(),admitted=vi.fn();const abort=new AbortController();
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(new ReadableStream<Uint8Array>({
    start(c){stream=c;},cancel,
  }))));
  const pending=expect(apiClient.syncOfflineBatch(directRequest(),"fake",abort.signal).then(admitted)).rejects.toMatchObject({name:"AbortError"});
  await Promise.resolve();
  stream.enqueue(new TextEncoder().encode('{"batch_rolled_back":false,"results":['+ackText+']}'));
  await Promise.resolve();expect(admitted).not.toHaveBeenCalled();
  abort.abort();await pending;expect(cancel).toHaveBeenCalledOnce();expect(admitted).not.toHaveBeenCalled();
});
test("non-OK batch responses retain previous status/code and localized error semantics",async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({error:{code:"FIXTURE_ERROR",message_en:"Fixture only",
    message_te:"Fixture TE",message_hi:"Fixture HI"}}),{status:401}))
    .mockResolvedValueOnce(new Response("not-json",{status:503}));
  vi.stubGlobal("fetch",fetch);
  await expect(apiClient.syncOfflineBatch(directRequest(),"fake")).rejects.toMatchObject({
    status:401,code:"FIXTURE_ERROR",message:"Fixture only",messageTe:"Fixture TE",messageHi:"Fixture HI"});
  await expect(apiClient.syncOfflineBatch(directRequest(),"fake")).rejects.toMatchObject({
    status:503,code:"API_ERROR",message:"We couldn’t confirm the result. Check before trying again."});
});

test("known batch acknowledgement in mounted UI is accepted without a new verified receipt; old receipt unchanged",async()=>{
  await enqueueOfflineOperation(original());await (await getOfflineDb()).put("receipts",prior);
  const get=vi.spyOn(apiClient,"getOperationStatus").mockResolvedValue(remote());
  vi.spyOn(apiClient,"syncOfflineBatch").mockResolvedValue({batch_rolled_back:false,results:[{operation_id:id,status:"committed"}]});
  render(view());fireEvent.click(await screen.findByTestId("sync-flush-btn"));
  expect(await screen.findByText(/verified receipt for them is not available here/)).toBeVisible();
  await waitFor(()=>expect(screen.queryByTestId("sync-pending-section")).toBeNull());
  expect(screen.getByTestId("sync-last-receipt")).toHaveTextContent("Verified prior");
  expect(await getLatestVerifiedReceipt(A)).toEqual(prior);expect(get).not.toHaveBeenCalled();
});
