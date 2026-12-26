import registered from "./offline-proof-registered-wire.fixture.json";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {apiClient,type BoundPreviewResponse} from "../api/client";
import {SessionProvider} from "../app/SessionProvider";
import {TaskProvider} from "../app/TaskProvider";
import {MoneySafetyModal} from "../components/MoneySafetyModal";
import {SyncStatus} from "../components/SyncStatus";
import {getTranslations,type Language} from "../i18n";
import {getOfflineDb,type PendingOperationRecord} from "../offline/db";
import {purgeAllSensitiveCaches} from "../offline/cachePurge";
import {createOfflineExpenseProof,OFFLINE_EXPENSE_PROOF_SCHEME} from "../offline/expense-recovery-proof";
import {claimPendingOperations,deletePendingOperation,enqueueOfflineOperation,flushPendingOperations,listPendingOperations,
 reconcileAllUnknown,reconcileOperation,setOfflineSyncOwner,updatePendingOperationStatus,issueMarkedExpenseFlushLease} from "../offline/syncWorker";
const {webcrypto,createHash}=await vi.importActual<{webcrypto:Crypto;createHash:(name:string)=>{update:(s:string,encoding:string)=>{digest:(form:string)=>string}}}>("node:crypto");
const owner="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000005";
const nonce="00000000-0000-4000-8000-000000000002",id="ose1_00000000-0000-4000-8000-000000000003";
const tx="00000000-0000-4000-8000-000000000004",rev="00000000-0000-4000-8000-000000000006";
const item="పిండి",item2="आटा",time="2026-12-23T12:34:56.123Z";
const action="review_action_synthetic_01";
const payload={amount_inr:"48.35",items:[{item},{item:item2}],item:"Paper sample",counterparty_label:null};
const golden="06e3ee14c2ad4e6127ff1266d078a8b5bfdf78d6db79f1ff92e6a23273444b21";
const receipt=(op:string,status:"committed"|"reversed"="committed")=>({operation_id:op,transaction_id:tx,status,reversal_txn_id:status==="reversed"?rev:null});
const get=async(op=id)=>(await getOfflineDb()).get("pending_operations",op);
const stored=async(op=id)=>(await getOfflineDb()).get("receipts",op);
const response=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json"}});
function independentDigest(row:PendingOperationRecord){
 const p=row.payload;
 const [rupees,paisa=""]=String(p.amount_inr).split(".");
 const paise=(BigInt(rupees)*100n+BigInt(paisa.padEnd(2,"0"))).toString();
 return createHash("sha256").update(JSON.stringify([OFFLINE_EXPENSE_PROOF_SCHEME,row.owner_id,row.offline_recovery?.nonce,
 row.operation_id,row.action_id,"expense",row.expected_record_version,"INR",paise,row.client_created_at,
 (p.items as {item:string}[]).map(v=>v.item),p.item??null,p.counterparty_label??null,"Offline sync commit"]),"utf8").digest("hex");
}
async function seed(){
 const expiry=new Date(Date.now()+600000).toISOString();
 const meta=await createOfflineExpenseProof({owner_id:owner,operation_id:id,action_id:action,action_type:"expense",
 expected_record_version:7,currency:"INR",client_created_at:time,...payload},nonce);
 expect(meta?.expected_proof).toBe(golden);
 return enqueueOfflineOperation({operation_id:id,owner_id:owner,action_id:action,action_type:"expense",expected_record_version:7,
 preview_hash:"a".repeat(64),expires_at:expiry,payload,client_created_at:time,offline_recovery:meta!,status:"pending"});
}
function flushMarked(token="synthetic-token"){
 const scope=new AbortController(),lease=issueMarkedExpenseFlushLease(owner,scope.signal,()=>true);
 if(!lease)throw new Error("Missing explicit synthetic marked lease");
 return flushPendingOperations(token,owner,Date.now(),scope.signal,lease);
}
async function lose(){
 const row=await seed();
 vi.mocked(fetch).mockRejectedValue(new TypeError("lost ACK"));
 expect((await flushMarked()).syncedCount).toBe(0);
 expect(await get()).toMatchObject({status:"unknown",offline_recovery:row.offline_recovery});
 return (await get())!;
}
function panel(lang:Language="en",hide=false,who=owner){
 return <SyncStatus t={getTranslations(lang)} language={lang} ownerId={who} authToken="synthetic-token"
 hideAmounts={hide} onReopenOperation={vi.fn()} onFirewallRefresh={vi.fn()}/>;
}
beforeEach(async()=>{
 await purgeAllSensitiveCaches();setOfflineSyncOwner(owner);
 vi.stubEnv("VITE_ENABLE_OFFLINE_EXPENSE_RECOVERY_PROOF","true");
 vi.stubGlobal("crypto",webcrypto);
 vi.stubGlobal("fetch",vi.fn(async()=>{throw new Error("No real network permitted");}));
});
afterEach(()=>{cleanup();setOfflineSyncOwner(null);vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();});
async function mount(note="",review=true){
 window.localStorage.setItem("sahayak_auth_token","synthetic-token");window.localStorage.setItem("sahayak_lang","en");
 vi.spyOn(apiClient,"getBootstrap").mockRejectedValue(new Error("unused"));
 vi.spyOn(apiClient,"getMe").mockResolvedValue({id:owner,display_name:"Fictional",preferred_language:"en-IN",has_pin:false,inactivity_timeout_sec:300} as never);
 vi.spyOn(apiClient,"getBusinessProfile").mockResolvedValue({business_category:"food",entry_mode:"start_new",unit_label:"meal",
 daily_hours:"4",skills:[],equipment:[],status:"confirmed",economic_archetype:"make_to_order",offer_card_type:"menu",requires_fssai:true,version:1} as never);
 vi.spyOn(apiClient,"getCapitalFirewall").mockRejectedValue(new Error("unused"));
 vi.spyOn(apiClient,"listConsents").mockResolvedValue({consents:[]} as never);
 vi.spyOn(apiClient,"previewAction").mockImplementation(async b=>{
   if(!review)throw new Error("not reviewed");
   return {action_id:b.action_id,action_type:b.action_type,expected_record_version:b.expected_record_version,amount_inr:String(b.amount_inr),
    items:b.items??[],preview_hash:"a".repeat(64),expires_at:new Date(Date.now()+600000).toISOString(),
    practice_mode:false,blocks_recording:false,capital_reserve_warning:false,over_limit_by_inr:null,readback_en:"Example expense"} as BoundPreviewResponse;
 });
 const commit=vi.spyOn(apiClient,"commitAction").mockRejectedValue(new Error("no online commit"));
 const view=render(<SessionProvider initialLanguage="en"><TaskProvider>
 <MoneySafetyModal open={true} onOpenChange={()=>{}} initialAmount="48.35" t={getTranslations("en")}/>
 </TaskProvider></SessionProvider>);
 await screen.findByTestId("entry-item-input");
 fireEvent.change(screen.getByTestId("entry-item-input"),{target:{value:item}});
 if(note){
   const more=screen.queryByTestId("entry-more-toggle");if(!screen.queryByTestId("entry-note-input")&&more)fireEvent.click(more);
   fireEvent.change(screen.getByTestId("entry-note-input"),{target:{value:note}});
 }
 if(review)await waitFor(()=>expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
 else await waitFor(()=>expect(vi.mocked(apiClient.previewAction)).toHaveBeenCalled());
 return {view,commit};
}
it("explicit mounted offline Save mints fresh secure purpose/nonce and exact persisted reviewed snapshot, no online commit",async()=>{
 const {view,commit}=await mount();
 fireEvent.click(screen.getByTestId("entry-save-offline-btn"));
 await waitFor(async()=>expect(await listPendingOperations(owner)).toHaveLength(1));
 const [row]=await listPendingOperations(owner);expect(row.operation_id).toMatch(/^ose1_/);
 expect(row.offline_recovery?.nonce).not.toBe(row.operation_id.slice(5));expect(row.offline_recovery?.expected_proof).toBe(independentDigest(row));
 expect(new Date(row.client_created_at).toISOString()).toBe(row.client_created_at);
 expect(row.payload).toEqual({amount_inr:"48.35",items:[{item}],item,counterparty_label:null});
 expect(row.preview_hash).toBe("a".repeat(64));expect(commit).not.toHaveBeenCalled();
 view.unmount();
 const fetcher=vi.mocked(fetch);fetcher.mockImplementation(async (url,init)=>{
   expect(String(url)).toContain("/v1/sync/batch");const sent=JSON.parse(String(init?.body)).operations[0];
   expect(sent).toEqual({operation_id:row.operation_id,action_type:"expense",expected_record_version:row.expected_record_version,
    preview_hash:row.preview_hash,expires_at:row.expires_at,client_created_at:row.client_created_at,
    payload:{...row.payload,action_id:row.action_id},recovery:row.offline_recovery});
   throw new TypeError("lost reply");
 });
 await flushMarked();
 expect(await get(row.operation_id)).toMatchObject({status:"unknown"});
 expect(await stored(row.operation_id)).toBeUndefined();
 fetcher.mockImplementation(async(url,init)=>{
   expect(String(url)).toContain("/v1/sync/operations/status-proof");
   expect(JSON.parse(String(init?.body))).toEqual({operation_id:row.operation_id,scheme:OFFLINE_EXPENSE_PROOF_SCHEME,expected_proof:row.offline_recovery!.expected_proof});
   return response(receipt(row.operation_id));
 });
 render(panel());fireEvent.click(await screen.findByTestId("sync-reconcile-"+row.operation_id));
 await waitFor(async()=>expect(await stored(row.operation_id)).toMatchObject({transaction_id:tx,status:"committed",amount_inr:"48.35",item,note:""}));
 expect(await get(row.operation_id)).toBeUndefined();
});
it.each([true,false])("offline opt-in rejects absent review or authored note before queue %s",async review=>{
 const {commit}=await mount(review?"authored note":"",review);
 fireEvent.click(screen.getByTestId("entry-save-offline-btn"));
 await waitFor(()=>expect(screen.getByTestId("entry-status-notice")).toBeTruthy());
 expect(await listPendingOperations(owner)).toEqual([]);expect(commit).not.toHaveBeenCalled();
});
it.each(["committed","deduplicated"] as const)("exact batch %s still counts/removes with no fabricated receipt",async status=>{
 await seed();vi.mocked(fetch).mockResolvedValue(response({batch_rolled_back:false,results:[{operation_id:id,status}]}));
 expect((await flushMarked()).syncedCount).toBe(1);
 expect(await get()).toBeUndefined();expect(await stored()).toBeUndefined();expect(fetch).toHaveBeenCalledOnce();
});
it.each(["en","te","hi"] as const)("lost ACK, %s deliberate current check only, exact reversal",async lang=>{
 await lose();vi.mocked(fetch).mockClear().mockResolvedValue(response(receipt(id,"reversed")));
 expect(await reconcileAllUnknown("synthetic-token",owner)).toEqual([]);expect(fetch).not.toHaveBeenCalled();
 render(panel(lang));const button=await screen.findByTestId("sync-reconcile-"+id);
 expect(screen.queryByTestId("sync-reopen-"+id)).toBeNull();expect(screen.queryByTestId("sync-discard-"+id)).toBeNull();
 fireEvent.click(button);
 await waitFor(async()=>expect(await stored()).toMatchObject({transaction_id:tx,reversal_txn_id:rev,status:"reversed",amount_inr:"48.35"}));
 expect(await get()).toBeUndefined();expect(fetch).toHaveBeenCalledOnce();
});
it.each(["duplicate","missing","mismatch","extra","404","self-reversal"] as const)("unproven status %s held, no receipt/delete/retry",async kind=>{
 await lose();vi.mocked(fetch).mockClear().mockImplementation(async()=>{
   if(kind==="404")return response({},404);
   if(kind==="duplicate")return new Response('{"operation_id":"wrong","operation_\\u0069d":"'+id+'","transaction_id":"'+tx+'","status":"committed","reversal_txn_id":null}',{status:200});
   if(kind==="missing"){const {reversal_txn_id,...rest}=receipt(id);expect(reversal_txn_id).toBeNull();return response(rest);}
   if(kind==="mismatch")return response(receipt("wrong"));
   if(kind==="extra")return response({...receipt(id),amount_inr:"48.35"});
   return response({...receipt(id,"reversed"),reversal_txn_id:tx});
 });
 expect((await reconcileOperation(id,"synthetic-token",owner)).outcome).toBe("error");
 expect(await get()).toMatchObject({status:"needs_review",reason:"offline_expense_status_needs_review"});
 expect(await stored()).toBeUndefined();expect(await deletePendingOperation(id)).toBe(false);
 expect(await updatePendingOperationStatus(id,{status:"pending"})).toBeNull();
 await flushPendingOperations("synthetic-token",owner);expect(fetch).toHaveBeenCalledOnce();
});
it.each(["owner","replacement","hidden"] as const)("late proof %s cannot settle stale row",async which=>{
 const seen=await lose();vi.mocked(fetch).mockClear();
 let deliver!:(r:Response)=>void;let signal:AbortSignal|null|undefined;
 vi.mocked(fetch).mockImplementation((_url,init)=>{signal=init?.signal;return new Promise(resolve=>{deliver=resolve;});});
 const view=render(panel());fireEvent.click(await screen.findByTestId("sync-reconcile-"+id));
 await waitFor(()=>expect(fetch).toHaveBeenCalledOnce());
 let expected=seen;
 if(which==="owner"){setOfflineSyncOwner(other);view.rerender(panel("en",false,other));}
 if(which==="hidden"){view.rerender(panel("en",true));expect(signal?.aborted).toBe(true);}
 if(which==="replacement"){expected={...seen,updated_at:"2024-01-01T00:00:00.000Z",payload:{...seen.payload,item:"different"}};await (await getOfflineDb()).put("pending_operations",expected);}
 await act(async()=>{deliver(response(receipt(id)));await new Promise(resolve=>setTimeout(resolve,30));});
 expect(await stored()).toBeUndefined();expect(await get()).toEqual(expected);
});
it("default-off and corrupt marked rows cannot dispatch, downgrade, reopen, or weak lookup",async()=>{
 const row=await seed();vi.stubEnv("VITE_ENABLE_OFFLINE_EXPENSE_RECOVERY_PROOF","false");
 expect((await claimPendingOperations(owner,"hold")).claimed).toEqual([]);
 expect((await reconcileOperation(id,"synthetic-token",owner)).outcome).toBe("error");
 expect(fetch).not.toHaveBeenCalled();
 expect(await get()).toEqual(row);
 vi.stubEnv("VITE_ENABLE_OFFLINE_EXPENSE_RECOVERY_PROOF","true");
 await (await getOfflineDb()).put("pending_operations",{...row,offline_recovery:undefined,payload:{...row.payload,amount_inr:"48.36"},status:"pending"});
 await flushMarked();expect(fetch).not.toHaveBeenCalled();
 expect(await get()).toMatchObject({status:"needs_review"});expect(await stored()).toBeUndefined();
});
it("a different fresh ID cannot recreate the same reviewed root while its purpose row is unresolved",async()=>{
 const row=await lose();
 const prior=await enqueueOfflineOperation({operation_id:"caller_supplied_legacy_id",owner_id:owner,action_id:action+"_r8",
 action_type:"expense",expected_record_version:8,preview_hash:"b".repeat(64),payload:{amount_inr:"91.00"},status:"pending"});
 expect(prior.operation_id).toBe(row.operation_id);expect(await listPendingOperations(owner)).toEqual([row]);
});

it.each(registered.cases)("registered server raw wire, exact $variant vector and one-time receipt recovery",async ({wire,statusRequest,batchRaw,statusRaw,variant})=>{
 expect(registered.serverFreeze).toBe("84039438403d084ff4d36aedcf9e81461bbfd46ecd71ca58a418796e583b92db");
 const expected=variant==="unicode"?golden:"907320866f2909fe475050607b8d8a0313b86490171c23acf5d19307a8bbfce1";
 expect(wire.recovery.expected_proof).toBe(expected);
 const {action_id,...fields}=wire.payload;
 const meta=await createOfflineExpenseProof({owner_id:owner,operation_id:wire.operation_id,action_id,action_type:"expense",
 expected_record_version:wire.expected_record_version,currency:"INR",client_created_at:wire.client_created_at,...fields},wire.recovery.nonce);
 expect(meta?.expected_proof).toBe(expected);
 // Fix only the local review clock to its original fake server window; don't renew
 // or change the existing binding. All HTTP is intercepted; exact raw body reused.
 const clock=vi.spyOn(Date,"now").mockReturnValue(Date.parse(wire.expires_at)-1000);
 const saved=await enqueueOfflineOperation({...wire,action_type:"expense",owner_id:owner,action_id,
 payload:fields,offline_recovery:meta!,recovery:undefined,status:"pending"});
 vi.mocked(fetch).mockImplementation(async (url,init)=>{
   expect(String(url)).toContain("/v1/sync/batch");
   expect(JSON.parse(String(init?.body))).toEqual({atomic_batch:false,operations:[wire]});
   return new Response(batchRaw,{status:200});
 });
 expect((await flushMarked("fake-token")).syncedCount).toBe(1);
 expect(await stored(wire.operation_id)).toBeUndefined();expect(await get(wire.operation_id)).toBeUndefined();
 clock.mockRestore();
 // Independent alternate delivery: server received same operation but ACK was lost.
 // Restore the exact synthetic snapshot as unknown, never re-send or modify expiry.
 await (await getOfflineDb()).put("pending_operations",{...saved,status:"unknown",reason:"lost_reply"});
 vi.mocked(fetch).mockClear().mockImplementation(async (url,init)=>{
   expect(String(url)).toContain("/v1/sync/operations/status-proof");
   expect(JSON.parse(String(init?.body))).toEqual(statusRequest);return new Response(statusRaw,{status:200});
 });
 const outcome=await reconcileOperation(wire.operation_id,"fake-token",owner);
 expect(outcome.receipt).toMatchObject({operation_id:wire.operation_id,transaction_id:JSON.parse(statusRaw).transaction_id,
   status:"committed",amount_inr:fields.amount_inr,note:""});
 expect(await get(wire.operation_id)).toBeUndefined();expect(fetch).toHaveBeenCalledOnce();
});

it("a known exact reversal never downgrades on a later committed status",async()=>{
 await lose();
 const prior={operation_id:id,owner_id:owner,transaction_id:tx,action_type:"expense" as const,
 amount_inr:"48.35",item:"Paper sample",note:"",status:"reversed" as const,reversal_txn_id:rev,recorded_at:time};
 await (await getOfflineDb()).put("receipts",prior);
 vi.mocked(fetch).mockResolvedValue(response(receipt(id)));
 const out=await reconcileOperation(id,"synthetic-token",owner);
 expect(out.outcome).toBe("reversed");expect(await stored()).toEqual(prior);expect(await get()).toBeUndefined();
});
it("conflicting saved transaction identity forbids replacing its receipt or removing the row",async()=>{
 const seen=await lose();
 const prior={operation_id:id,owner_id:owner,transaction_id:other,action_type:"expense" as const,
 amount_inr:"48.35",item:"Paper sample",note:"",status:"committed" as const,recorded_at:time};
 await (await getOfflineDb()).put("receipts",prior);
 vi.mocked(fetch).mockResolvedValue(response(receipt(id)));
 expect((await reconcileOperation(id,"synthetic-token",owner)).outcome).toBe("error");
 expect(await stored()).toEqual(prior);expect(await get()).toEqual(seen);
});

function retain(testId:string):()=>void{
 const n=screen.getByTestId(testId),key=Object.keys(n).find(k=>k.startsWith("__reactProps$"));
 const action=key&&Reflect.get(n,key)?.onClick;
 if(typeof action!=="function")throw new Error("No current handler "+testId);
 return action;
}
async function actualApp(){
 vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS","false");vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY","false");
 history.replaceState(null,"","/");window.localStorage.setItem("sahayak_auth_token","synthetic-token");
 vi.spyOn(apiClient,"getBootstrap").mockRejectedValue(new Error("unused"));
 vi.spyOn(apiClient,"getMe").mockResolvedValue({id:owner,display_name:"Fictional",preferred_language:"en-IN",has_pin:false,inactivity_timeout_sec:300} as never);
 vi.spyOn(apiClient,"getBusinessProfile").mockResolvedValue({business_category:"food",entry_mode:"start_new",unit_label:"meal",
 daily_hours:"4",skills:[],equipment:[],status:"confirmed",economic_archetype:"make_to_order",offer_card_type:"menu",
 requires_fssai:true,version:1} as never);
 vi.spyOn(apiClient,"getCapitalFirewall").mockRejectedValue(new Error("unused"));
 vi.spyOn(apiClient,"listConsents").mockResolvedValue({consents:[]} as never);
 vi.spyOn(apiClient,"previewAction").mockImplementation(async b=>({
 action_id:b.action_id,action_type:b.action_type,expected_record_version:b.expected_record_version,
 amount_inr:String(b.amount_inr),items:b.items??[],preview_hash:"a".repeat(64),expires_at:new Date(Date.now()+600000).toISOString(),
 practice_mode:false,blocks_recording:false,capital_reserve_warning:false,readback_en:"Example expense",
 } as BoundPreviewResponse));
 const commit=vi.spyOn(apiClient,"commitAction").mockRejectedValue(new Error("no online commit"));
 const {App}=await import("../App");render(<App initialLanguage="en"/>);
 await screen.findByTestId("cofounder-composer",{}, {timeout:8000});
 await waitFor(()=>expect(screen.getByTestId("header-privacy-toggle")).toHaveAttribute("aria-pressed","false"));
 return commit;
}
it("actual App native coalesced Hide/Reveal retires captured marked Check both orders and aborts in-flight read; fresh action can settle",async()=>{
 await actualApp();const seen=await lose();
 const testId="sync-reconcile-"+id;
 await screen.findByTestId(testId);
 const privacy=screen.getByTestId("header-privacy-toggle") as HTMLButtonElement;
 const proofCalls=()=>vi.mocked(fetch).mock.calls.filter(([url])=>String(url).includes("/v1/sync/operations/status-proof"));
 vi.mocked(fetch).mockClear().mockRejectedValue(new Error("no external fetch"));
 for(const first of [true,false]){
   const old=retain(testId);
   act(()=>{if(first)old();privacy.click();privacy.click();if(!first)old();});
   expect(privacy).toHaveAttribute("aria-pressed","false");
   act(old);
   await act(async()=>{await new Promise(resolve=>setTimeout(resolve,30));});
   expect(proofCalls()).toHaveLength(0);expect(await get()).toEqual(seen);expect(await stored()).toBeUndefined();
 }
 let deliver!:(r:Response)=>void;let signal:AbortSignal|null|undefined;
 vi.mocked(fetch).mockImplementation((url,init)=>{
  if(!String(url).includes("/v1/sync/operations/status-proof"))return Promise.reject(new Error("ambient mock"));
  signal=init?.signal;return new Promise(resolve=>{deliver=resolve;});
 });
 fireEvent.click(screen.getByTestId(testId));
 await waitFor(()=>expect(proofCalls()).toHaveLength(1));
 act(()=>{privacy.click();privacy.click();});expect(signal?.aborted).toBe(true);
 await act(async()=>{deliver(response(receipt(id)));await new Promise(resolve=>setTimeout(resolve,30));});
 expect(await stored()).toBeUndefined();expect(await get()).toEqual(seen);
 vi.mocked(fetch).mockImplementation(async url=>String(url).includes("/v1/sync/operations/status-proof")?response(receipt(id)):Promise.reject(new Error("ambient mock")));
 fireEvent.click(screen.getByTestId(testId));
 await waitFor(async()=>expect(await stored()).toMatchObject({transaction_id:tx,status:"committed"}));
 expect(await get()).toBeUndefined();expect(proofCalls()).toHaveLength(2);
});
it("actual App modal registered alongside SyncStatus retires old offline Save in both coalesced action orders",async()=>{
 const commit=await actualApp();
 fireEvent.click(await screen.findByTestId("nav-business"));
 fireEvent.click(await screen.findByTestId("biz-tab-ledger"));
 fireEvent.click(await screen.findByTestId("open-money-safety"));
 await screen.findByTestId("entry-item-input");
 fireEvent.change(screen.getByTestId("entry-item-input"),{target:{value:item}});
 fireEvent.change(screen.getByTestId("entry-amount-input"),{target:{value:"48.35"}});
 await waitFor(()=>expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
 const privacy=screen.getByTestId("header-privacy-toggle") as HTMLButtonElement;
 for(const first of [true,false]){
   const old=retain("entry-save-offline-btn");
   act(()=>{if(first)old();privacy.click();privacy.click();if(!first)old();});
   act(old);
   await act(async()=>{await new Promise(resolve=>setTimeout(resolve,35));});
   expect(privacy).toHaveAttribute("aria-pressed","false");
   expect(await listPendingOperations(owner)).toHaveLength(0);expect(commit).not.toHaveBeenCalled();
 }
 fireEvent.click(screen.getByTestId("entry-save-offline-btn"));
 await waitFor(async()=>expect(await listPendingOperations(owner)).toHaveLength(1));
 const [row]=await listPendingOperations(owner);expect(row.operation_id).toMatch(/^ose1_/);
 expect(row.offline_recovery?.expected_proof).toBe(independentDigest(row));expect(commit).not.toHaveBeenCalled();
});

it("purpose-specific transport rejects extra or wrong request fields before Fetch and wrong typed response",async()=>{
 const request={operation_id:id,scheme:OFFLINE_EXPENSE_PROOF_SCHEME,expected_proof:golden};
 for(const bad of [{...request,amount_inr:"48.35"},{...request,operation_id:"legacy"},{...request,expected_proof:"bad"}]){
   await expect(apiClient.checkOfflineExpenseRecovery(bad,"synthetic-token")).rejects.toMatchObject({status:422});
 }
 expect(fetch).not.toHaveBeenCalled();
 vi.mocked(fetch).mockResolvedValue(response({...receipt(id),unexpected:"not authorized"}));
 await expect(apiClient.checkOfflineExpenseRecovery(request,"synthetic-token")).rejects.toMatchObject({status:502});
 expect(fetch).toHaveBeenCalledOnce();
});

it.each(["synchronous delete throw","async transaction abort"] as const)(
 "a receipt and its pending deletion are atomic on %s",async kind=>{
 const seen=await lose();vi.mocked(fetch).mockResolvedValue(response(receipt(id)));
 const normal=IDBObjectStore.prototype.delete;
 const injection=vi.spyOn(IDBObjectStore.prototype,"delete").mockImplementation(function(this:IDBObjectStore,key){
   if(this.name!=="pending_operations"||key!==id)return normal.call(this,key);
   if(kind==="synchronous delete throw")throw new Error("Synthetic second write failure");
   const request=normal.call(this,key);
   request.addEventListener("success",()=>this.transaction.abort(),{once:true});
   return request;
 });
 try{
   expect((await reconcileOperation(id,"synthetic-token",owner)).outcome).toBe("error");
 }finally{injection.mockRestore();}
 expect(await stored()).toBeUndefined();
 expect(await get()).toMatchObject({operation_id:id,status:"needs_review",payload:seen.payload,offline_recovery:seen.offline_recovery});
 expect(await deletePendingOperation(id)).toBe(false);
});
const batchCalls=()=>vi.mocked(fetch).mock.calls.filter(([url])=>String(url).includes("/v1/sync/batch"));
const exactBatch=()=>({batch_rolled_back:false,results:[{operation_id:id,status:"committed"}]});
it("actual App native coalesced privacy retires retained manual marked flush both action orders; fresh flush works",async()=>{
 await actualApp();const initial=await seed();
 const testId="sync-flush-btn";await screen.findByTestId(testId);
 const privacy=screen.getByTestId("header-privacy-toggle") as HTMLButtonElement;
 vi.mocked(fetch).mockClear().mockImplementation(async url=>String(url).includes("/v1/sync/batch")?response(exactBatch()):Promise.reject(new Error("ambient mock")));
 for(const first of [true,false]){
   const old=retain(testId);
   act(()=>{if(first)old();privacy.click();privacy.click();if(!first)old();});
   act(old);await act(async()=>{await new Promise(resolve=>setTimeout(resolve,40));});
   expect(privacy).toHaveAttribute("aria-pressed","false");expect(batchCalls()).toHaveLength(0);
   expect(await get()).toEqual(initial);expect(await stored()).toBeUndefined();
   await waitFor(()=>expect(screen.getByTestId(testId)).toBeEnabled());
 }
 fireEvent.click(screen.getByTestId(testId));
 await waitFor(async()=>expect(await get()).toBeUndefined());expect(batchCalls()).toHaveLength(1);expect(await stored()).toBeUndefined();
});
it("privacy retirement after marked claim but before dispatch makes exact pending row available to fresh deliberate flush",async()=>{
 await actualApp();const initial=await seed();const testId="sync-flush-btn";await screen.findByTestId(testId);
 const privacy=screen.getByTestId("header-privacy-toggle") as HTMLButtonElement;
 let resume!:()=>Promise<void>;
 const digest=vi.fn((algorithm:AlgorithmIdentifier,data:BufferSource)=>new Promise<ArrayBuffer>((resolve,reject)=>{
   resume=async()=>{try{resolve(await webcrypto.subtle.digest(algorithm,data));}catch(error){reject(error);}};
 }));
 vi.stubGlobal("crypto",{randomUUID:webcrypto.randomUUID.bind(webcrypto),subtle:{digest}});
 vi.mocked(fetch).mockClear().mockImplementation(async url=>String(url).includes("/v1/sync/batch")?response(exactBatch()):Promise.reject(new Error("ambient mock")));
 fireEvent.click(screen.getByTestId(testId));
 await waitFor(()=>expect(digest).toHaveBeenCalledOnce());
 expect(await get()).toMatchObject({status:"syncing"});
 act(()=>{privacy.click();privacy.click();});
 vi.stubGlobal("crypto",webcrypto);
 await act(async()=>{await resume();});
 await waitFor(async()=>expect(await get()).toMatchObject({status:"pending",reason:null,claim_id:null,claimed_at:null,
   payload:initial.payload,offline_recovery:initial.offline_recovery,preview_hash:initial.preview_hash,expires_at:initial.expires_at}));
 expect(batchCalls()).toHaveLength(0);
 await waitFor(()=>expect(screen.getByTestId(testId)).toBeEnabled());
 fireEvent.click(screen.getByTestId(testId));await waitFor(async()=>expect(await get()).toBeUndefined());
 expect(batchCalls()).toHaveLength(1);expect(await stored()).toBeUndefined();
});
it("privacy retirement after actual marked batch egress ignores late ACK, leaves unknown for deliberate proof status, never resubmits",async()=>{
 await actualApp();const initial=await seed();const privacy=screen.getByTestId("header-privacy-toggle") as HTMLButtonElement;
 let deliver!:(r:Response)=>void;let signal:AbortSignal|null|undefined;
 vi.mocked(fetch).mockClear().mockImplementation((url,init)=>{
   if(!String(url).includes("/v1/sync/batch"))return Promise.reject(new Error("ambient mock"));
   signal=init?.signal;return new Promise(resolve=>{deliver=resolve;});
 });
 fireEvent.click(await screen.findByTestId("sync-flush-btn"));
 await waitFor(()=>expect(batchCalls()).toHaveLength(1));
 act(()=>{privacy.click();privacy.click();});expect(signal?.aborted).toBe(true);
 await act(async()=>{deliver(response(exactBatch()));});
 await waitFor(async()=>expect(await get()).toMatchObject({status:"unknown",reason:"offline_expense_status_needs_review",
   payload:initial.payload,offline_recovery:initial.offline_recovery}));
 expect(await stored()).toBeUndefined();
 await flushPendingOperations("synthetic-token",owner);expect(batchCalls()).toHaveLength(1);
 expect(screen.queryByText(/The synced entries were accepted/)).toBeNull();
 const check=await screen.findByTestId("sync-reconcile-"+id);
 vi.mocked(fetch).mockImplementation(async url=>String(url).includes("/v1/sync/operations/status-proof")?response(receipt(id)):Promise.reject(new Error("ambient mock")));
 fireEvent.click(check);await waitFor(async()=>expect(await stored()).toMatchObject({transaction_id:tx,status:"committed"}));
 expect(await get()).toBeUndefined();expect(batchCalls()).toHaveLength(1);
});

it("bare older/manual and browser-online-equivalent flush only settle legacy rows and leave marked bytes unchanged",async()=>{
 const initial=await seed();
 await enqueueOfflineOperation({operation_id:"legacy-safe",owner_id:owner,action_id:"legacy-action",action_type:"expense",
   expected_record_version:1,preview_hash:"b".repeat(64),expires_at:new Date(Date.now()+600000).toISOString(),
   payload:{amount_inr:"12.00",items:[]},status:"pending"});
 expect((await claimPendingOperations(owner,"bare-claim")).claimed.map(x=>x.operation_id)).toEqual(["legacy-safe"]);
 // Restore the unrelated synthetic legacy row for the ordinary batch control.
 await updatePendingOperationStatus("legacy-safe",{status:"pending",claim_id:null,claimed_at:null});
 expect(await get()).toEqual(initial);
 vi.mocked(fetch).mockImplementation(async (_url,init)=>{
   const body=JSON.parse(String(init?.body));
   expect(body.operations.map((o:{operation_id:string})=>o.operation_id)).toEqual(["legacy-safe"]);
   return response({batch_rolled_back:false,results:[{operation_id:"legacy-safe",status:"committed"}]});
 });
 expect((await flushPendingOperations("synthetic-token",owner)).syncedCount).toBe(1);
 expect(await get()).toEqual(initial);expect(await get("legacy-safe")).toBeUndefined();expect(batchCalls()).toHaveLength(1);
 const outer=new AbortController();
 expect((await flushPendingOperations("synthetic-token",owner,Date.now(),outer.signal)).syncedCount).toBe(0);
 expect(await get()).toEqual(initial);expect(batchCalls()).toHaveLength(1);
 vi.mocked(fetch).mockResolvedValue(response(exactBatch()));
 expect((await flushMarked()).syncedCount).toBe(1);
 expect(await get()).toBeUndefined();expect(batchCalls()).toHaveLength(2);
});
it("only current issued exact owner/signal lease permits a marked dispatch; copied, retired and replayed cannot act",async()=>{
 const initial=await seed(),scope=new AbortController();
 let current=true;const lease=issueMarkedExpenseFlushLease(owner,scope.signal,()=>current)!;
 const copied={...lease} as typeof lease;
 expect((await flushPendingOperations("synthetic-token",owner,Date.now(),scope.signal,copied)).syncedCount).toBe(0);
 current=false;
 expect((await flushPendingOperations("synthetic-token",owner,Date.now(),scope.signal,lease)).syncedCount).toBe(0);
 current=true;
 expect((await flushPendingOperations("synthetic-token",owner,Date.now(),scope.signal,lease)).syncedCount).toBe(0);
 expect(await get()).toEqual(initial);expect(fetch).not.toHaveBeenCalled();
 expect(issueMarkedExpenseFlushLease(owner,scope.signal,()=>false)).toBeNull();
 const oldOwnerScope=issueMarkedExpenseFlushLease(owner,scope.signal,()=>true)!;
 setOfflineSyncOwner(other);setOfflineSyncOwner(owner);
 expect((await flushPendingOperations("synthetic-token",owner,Date.now(),scope.signal,oldOwnerScope)).syncedCount).toBe(0);
 const missingAuth=issueMarkedExpenseFlushLease(owner,scope.signal,()=>true)!;
 expect((await flushPendingOperations("",owner,Date.now(),scope.signal,missingAuth)).syncedCount).toBe(0);
 expect((await flushPendingOperations("synthetic-token",owner,Date.now(),scope.signal,missingAuth)).syncedCount).toBe(0);
 expect(await get()).toEqual(initial);expect(fetch).not.toHaveBeenCalled();
 vi.mocked(fetch).mockResolvedValue(response(exactBatch()));expect((await flushMarked()).syncedCount).toBe(1);
 expect(await get()).toBeUndefined();expect(batchCalls()).toHaveLength(1);
});
