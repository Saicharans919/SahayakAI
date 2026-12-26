import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiClient, type ActionCommitRequest, type BoundPreviewResponse } from "../api/client";
import { SessionProvider } from "../app/SessionProvider";
import { TaskProvider } from "../app/TaskProvider";
import { MoneySafetyModal } from "../components/MoneySafetyModal";
import { SyncStatus } from "../components/SyncStatus";
import { getTranslations } from "../i18n";
import { getOfflineDb, type PendingOperationRecord } from "../offline/db";
import { purgeAllSensitiveCaches } from "../offline/cachePurge";
import { claimPendingOperations,enqueueOfflineOperation,listPendingOperations,reconcileOperation,setOfflineSyncOwner } from "../offline/syncWorker";
import { expenseProofTuple,digestTuple } from "../features/entries/expense-recovery-proof";

const {webcrypto,createHash}=await vi.importActual<{webcrypto:Crypto;createHash:(algorithm:string)=>{
  update:(input:string,encoding:string)=>{digest:(format:string)=>string}
}}>("node:crypto");
const O="00000000-0000-0000-0000-000000000065", B="00000000-0000-0000-0000-000000000066";
const TX="705c745a-4ba9-49fc-997a-29d65ee5f21a", REV="150bff53-183b-4fa9-ad1f-abebae10e4db";
const t=getTranslations("en"),scheme="compiler-expense-v1",item="పాలు";
const legacy=()=>vi.spyOn(apiClient,"getOperationStatus").mockImplementation(()=>{throw new Error("basic status is not proof");});
function independentWire(body:ActionCommitRequest){
  const amount=String(body.amount_inr).split(".");
  const paise=BigInt(amount[0])*100n+BigInt((amount[1]??"").padEnd(2,"0"));
  return createHash("sha256").update(JSON.stringify([scheme,O,body.recovery_nonce,body.operation_id,
    body.action_id,"expense",body.expected_record_version,String(paise),body.items?.map(v=>v.item),
    body.counterparty_label??null,body.note??null]),"utf8").digest("hex");
}
const status=(row:PendingOperationRecord,reverse=false)=>({operation_id:row.operation_id,
  transaction_id:TX,status:reverse?"reversed" as const:"committed" as const,reversal_txn_id:reverse?REV:null});
beforeEach(async()=>{
  await purgeAllSensitiveCaches();setOfflineSyncOwner(O);vi.stubGlobal("crypto",webcrypto);
  vi.stubGlobal("fetch",vi.fn(async()=>{throw new Error("no external requests");}));
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();setOfflineSyncOwner(null);});

async function mount(capture: (b:ActionCommitRequest)=>Promise<never>,freeNote=""){
  window.localStorage.setItem("sahayak_auth_token","fictional-token");window.localStorage.setItem("sahayak_lang","en");
  vi.spyOn(apiClient,"getBootstrap").mockRejectedValue(new Error("not used"));
  vi.spyOn(apiClient,"getMe").mockResolvedValue({id:O,display_name:"Fictional",preferred_language:"en-IN",has_pin:false,inactivity_timeout_sec:300} as never);
  vi.spyOn(apiClient,"getBusinessProfile").mockResolvedValue({business_category:"food",entry_mode:"start_new",unit_label:"meal",daily_hours:"4",skills:[],equipment:[],status:"confirmed",economic_archetype:"make_to_order",offer_card_type:"menu",requires_fssai:true,version:1} as never);
  vi.spyOn(apiClient,"getCapitalFirewall").mockRejectedValue(new Error("not used"));
  vi.spyOn(apiClient,"listConsents").mockResolvedValue({consents:[]} as never);
  vi.spyOn(apiClient,"previewAction").mockImplementation(async b=>({
    action_id:b.action_id,action_type:b.action_type,expected_record_version:b.expected_record_version,
    amount_inr:String(b.amount_inr),items:b.items??[],preview_hash:"a".repeat(64),
    expires_at:new Date(Date.now()+600_000).toISOString(),practice_mode:false,blocks_recording:false,
    capital_reserve_warning:false,over_limit_by_inr:null,readback_en:"Example expense",readback_te:"ఉదాహరణ"
  } as BoundPreviewResponse));
  const commit=vi.spyOn(apiClient,"commitAction").mockImplementation(capture);
  const view=render(<SessionProvider initialLanguage="en"><TaskProvider>
    <MoneySafetyModal open={true} onOpenChange={()=>{}} initialAmount="48.35" t={t}/>
  </TaskProvider></SessionProvider>);
  await waitFor(()=>expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
  fireEvent.change(screen.getByTestId("entry-item-input"),{target:{value:item}});
  if(freeNote){
    const more=screen.queryByTestId("entry-more-toggle");
    if(!screen.queryByTestId("entry-note-input")&&more)fireEvent.click(more);
    fireEvent.change(screen.getByTestId("entry-note-input"),{target:{value:freeNote}});
  }
  await waitFor(()=>expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
  expect(commit).not.toHaveBeenCalled();fireEvent.click(screen.getByTestId("entry-confirm-btn"));
  await waitFor(()=>expect(screen.queryByTestId("entry-check-status-btn")).not.toBeNull()).catch(async()=>{
    throw new Error("fixture status="+screen.queryByTestId("entry-status-notice")?.textContent+
      " button="+screen.queryByTestId("entry-confirm-btn")?.textContent+" commits="+commit.mock.calls.length+
      " queued="+JSON.stringify((await listPendingOperations(O)).map(r=>[r.operation_id,r.status,r.reason]))+
      " preview="+JSON.stringify(vi.mocked(apiClient.previewAction).mock.calls.map(([r])=>[r.action_id,r.expected_record_version,r.amount_inr,r.items])));
  });
  return {view,commit,rows:await listPendingOperations(O)};
}
async function lost(conflict=false){
  let wire:ActionCommitRequest|undefined,saved:PendingOperationRecord|undefined;
  const ctx=await mount(async b=>{
    wire=b;saved=(await listPendingOperations(O)).find(r=>r.operation_id===b.operation_id);
    if(conflict)throw new ApiError("review needed",409,"OPERATION_CONTENT_CONFLICT");
    throw new TypeError("lost response");
  });
  expect(saved?.status).toBe("syncing");expect(wire?.note).toBe(item);
  expect(saved?.recovery).toEqual({scheme,nonce:wire?.recovery_nonce,expected_proof:independentWire(wire!)});
  expect(saved?.payload.note).toBeUndefined();expect(ctx.rows).toHaveLength(1);
  expect(screen.getByTestId("entry-confirm-btn")).toBeDisabled();return {...ctx,row:ctx.rows[0]};
}
function panel(hide=false,owner=O){
  return <SyncStatus ownerId={owner} authToken="synthetic-token" hideAmounts={hide} language="en" t={t} onReopenOperation={vi.fn()}/>;
}
describe("ordinary expense recovery using the existing editor, local queue and typed status call",()=>{
  it("matches the independent native-script and empty-value server vectors",async()=>{
    const base={operation_id:"fictional-entry-id",action_id:"authored-expense",action_type:"expense" as const,
      expected_record_version:3,amount_inr:"48.35",items:[{item:"కాగితం"},{item:"डोरी"}],counterparty_label:"సంత",note:null};
    const n="f5530e86-8090-4ba6-bf64-68e7271b5935";
    expect(await digestTuple(expenseProofTuple(O,n,base)!)).toBe("67f4b675295d6702f1cf3ada4b3e2d5476082632773bf00fbc0e0934575097b2");
    expect(await digestTuple(expenseProofTuple(O,n,{...base,items:[],counterparty_label:null,note:""})!)).toBe("f373f32da783271d4b6b9fe65bbf4afd5c2ef8d5f01959b6c00de86a22602d7f");
  });
  it("lost ACK → exact checked receipt, no second Confirm, no generic lookup",async()=>{
    const get=legacy();const {row,commit}=await lost();
    const wire=vi.mocked(fetch);wire.mockImplementation(async (_u,init)=>{
      const body=JSON.parse(String(init?.body));expect(body).toEqual({operation_id:row.operation_id,scheme,expected_proof:row.recovery!.expected_proof});
      expect(init?.method).toBe("POST");expect(String(_u)).toContain("/compiler/operations/status-proof");
      return new Response(JSON.stringify(status(row)),{status:200,headers:{"Content-Type":"application/json"}});
    });
    fireEvent.click(screen.getByTestId("entry-check-status-btn"));
    await waitFor(()=>expect(screen.getByTestId("entry-receipt-txnid")).toHaveTextContent(TX));
    const db=await getOfflineDb();expect(await db.get("pending_operations",row.operation_id)).toBeUndefined();
    const receipt=await db.get("receipts",row.operation_id);expect(receipt).toMatchObject({owner_id:O,amount_inr:"48.35",item,note:"",status:"committed"});
    expect(commit).toHaveBeenCalledTimes(1);expect(get).not.toHaveBeenCalled();
  });
  it("conflict survives reload, can only check existing status, reversal is not a new payment",async()=>{
    const get=legacy();const {row,view,commit}=await lost(true);view.unmount();expect(row.status).toBe("needs_review");
    const lookup=vi.spyOn(apiClient,"checkExpenseRecovery").mockResolvedValue(status(row,true));
    render(panel());const btn=await screen.findByTestId("sync-reconcile-"+row.operation_id);
    expect(screen.queryByTestId("sync-reopen-"+row.operation_id)).toBeNull();expect(screen.queryByTestId("sync-discard-"+row.operation_id)).toBeNull();
    fireEvent.click(btn);const db=await getOfflineDb();
    await waitFor(async()=>expect((await db.get("receipts",row.operation_id))?.status).toBe("reversed"));
    expect(lookup).toHaveBeenCalledTimes(1);expect(commit).toHaveBeenCalledTimes(1);expect(get).not.toHaveBeenCalled();
  });
  it.each(["changed amount","foreign owner","changed claim","changed proof","hidden control","owner switch"])
    ("late exact answer cannot resolve a replacement or hidden visit: %s",async which=>{
    const get=legacy(),{row,view}=await lost();view.unmount();
    let release!:(x:ReturnType<typeof status>)=>void;
    const lookup=vi.spyOn(apiClient,"checkExpenseRecovery").mockImplementation(()=>new Promise(r=>{release=r;}));
    const v=render(panel());fireEvent.click(await screen.findByTestId("sync-reconcile-"+row.operation_id));
    await waitFor(()=>expect(lookup).toHaveBeenCalledTimes(1));
    const db=await getOfflineDb();const next={...row};
    if(which==="changed amount")next.payload={...row.payload,amount_inr:"84.35"};
    if(which==="foreign owner")next.owner_id=B;
    if(which==="changed claim")next.claim_id="replacement-claim";
    if(which==="changed proof")next.recovery={...row.recovery!,expected_proof:"b".repeat(64)};
    if(which==="hidden control")v.rerender(panel(true));
    if(which==="owner switch")v.rerender(panel(false,B));
    if(!["hidden control","owner switch"].includes(which))await db.put("pending_operations",next);
    await act(async()=>{release(status(row));await new Promise(r=>setTimeout(r,30));});
    expect(await db.get("receipts",row.operation_id)).toBeUndefined();expect(await db.get("pending_operations",row.operation_id)).toEqual(next);
    expect(get).not.toHaveBeenCalled();
  });
  it("altered local amount and missing proof metadata fail closed before any lookup or batch dispatch",async()=>{
    const get=legacy(),{row,view}=await lost();view.unmount();const db=await getOfflineDb();
    const lookup=vi.spyOn(apiClient,"checkExpenseRecovery");
    await db.put("pending_operations",{...row,payload:{...row.payload,amount_inr:"84.35"}});
    expect((await reconcileOperation(row.operation_id,"t",O)).outcome).toBe("error");
    const damaged={...row,status:"pending" as const};delete damaged.recovery;
    await db.put("pending_operations",damaged);
    expect((await claimPendingOperations(O,"test-claim")).claimed).toEqual([]);
    expect((await reconcileOperation(row.operation_id,"t",O)).outcome).toBe("error");
    await db.delete("pending_operations",row.operation_id);
    expect((await reconcileOperation(row.operation_id,"t",O)).outcome).toBe("error");
    expect(lookup).not.toHaveBeenCalled();expect(get).not.toHaveBeenCalled();
  });
  it("a restored or edited draft cannot schedule another expense under a new operation id while its first reply is uncertain",async()=>{
    const {row,view,commit}=await lost();view.unmount();
    const next=await enqueueOfflineOperation({operation_id:"later-offline-id",owner_id:O,action_type:"expense",
      action_id:row.action_id.replace(/_r[0-9]+$/,"_r99"),expected_record_version:99,
      preview_hash:"a".repeat(64),status:"pending",payload:{amount_inr:"91.00",items:[{item}],item}});
    expect(next.operation_id).toBe(row.operation_id);expect(await listPendingOperations(O)).toEqual([row]);
    expect(commit).toHaveBeenCalledTimes(1);
  });
  it("an explicitly authored free-form note stays outside the new recovery metadata and queue payload",async()=>{
    const secret="an ordinary but private free note";
    const {rows,commit}=await mount(async()=>{throw new TypeError("lost response");},secret);
    expect(commit.mock.calls[0][0].note).toBe(secret);expect(commit.mock.calls[0][0].recovery_nonce).toBeUndefined();
    expect(rows[0].operation_id.startsWith("ce1_")).toBe(false);
    expect(JSON.stringify(rows[0])).not.toContain(secret);expect(rows[0].recovery).toBeUndefined();
  });
});