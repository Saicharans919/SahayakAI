import { OFFLINE_EXPENSE_PROOF_PREFIX, canonicalOfflineClaimTime, matchesOfflineExpenseProof,
  offlineExpenseProofTuple, readOfflineExpenseProof, type OfflineExpenseProofBasis, type OfflineExpenseProofMeta } from "./expense-recovery-proof";
import { digestTuple, isProofOperation, pendingTuple, PROOF_ID_PREFIX, validProof, type ExpenseProofMeta } from "../features/entries/expense-recovery-proof";
import {
  ApiError,
  apiClient,
  type OfflineSyncBatchResponse,
  type OfflineSyncBatchRequest,
  type OfflineProofOperationItem,
  type OperationStatusResponse,
} from "../api/client";
import {
  emitSyncUpdated,
  getLatestVerifiedReceipt,
  getOfflineDb,
  LEGACY_UNOWNED_OWNER_ID,
  type PendingOperationActionType,
  type PendingOperationRecord,
  type PendingOperationStatus,
  type VerifiedReceiptRecord,
} from "./db";
import { generateOperationId } from "./operationId";
import { isMoneyAction, safeAmount, safeQueuePayload } from "./privacy";

export const CLAIM_LEASE_MS = 30_000;

export interface EnqueueOperationInput {
  recovery?:ExpenseProofMeta;
  offline_recovery?:OfflineExpenseProofMeta;
  client_created_at?:string;
  stillCurrent?:()=>boolean;
  operation_id?: string;
  owner_id?: string;
  action_id?: string;
  action_type: PendingOperationActionType;
  expected_record_version: number;
  preview_hash: string;
  expires_at?: string | null;
  payload: Record<string, unknown>;
  status?: PendingOperationStatus;
}

export interface FlushSyncResult {
  syncedCount: number;
  remainingCount: number;
  needsReviewCount: number;
  unknownCount: number;
  response?: OfflineSyncBatchResponse;
}

export interface ReconcileOperationResult {
  outcome: "committed" | "reversed" | "not_found" | "error";
  receipt?: VerifiedReceiptRecord;
  operationStatus?: OperationStatusResponse;
  error?: unknown;
}

export interface OwnerSyncSummary {
  pending: PendingOperationRecord[];
  unknown: PendingOperationRecord[];
  needsReview: PendingOperationRecord[];
  lastReceipt: VerifiedReceiptRecord | null;
}

const OFFLINE_PROOF_HELD="offline_expense_status_needs_review";
export function offlineExpenseProofEnabled():boolean {
  return import.meta.env.VITE_ENABLE_OFFLINE_EXPENSE_RECOVERY_PROOF==="true";
}
export function isOfflineProofOperation(op:PendingOperationRecord):boolean {
  return (typeof op.operation_id==="string"&&op.operation_id.startsWith(OFFLINE_EXPENSE_PROOF_PREFIX)) || Object.hasOwn(op,"offline_recovery");
}
function validExpiry(value:unknown):value is string {
  if(typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value))return false;
  // Strict civil time independently of offset (Date.parse alone rolls invalid dates).
  const local=value.slice(0,19)+".000Z";
  const zone=value.endsWith("Z")?"Z":value.slice(-6);
  return canonicalOfflineClaimTime(local) &&
    (zone==="Z" || (Number(zone.slice(1,3))<24 && Number(zone.slice(4,6))<60)) &&
    Number.isFinite(Date.parse(value));
}
function offlineBasis(op:PendingOperationRecord):OfflineExpenseProofBasis|null {
  if(op.action_type!=="expense" || op.recovery!==undefined ||
    !op.preview_hash || !/^[0-9a-f]{64}$/i.test(op.preview_hash) || op.preview_hash==="0".repeat(64) ||
    !validExpiry(op.expires_at))return null;
  const p=op.payload;
  if(!p || typeof p!=="object" || Array.isArray(p) ||
    Object.keys(p).some(k=>!["amount_inr","items","item","counterparty_label"].includes(k)) ||
    typeof p.amount_inr!=="string" || !Array.isArray(p.items))return null;
  const basis={owner_id:op.owner_id,operation_id:op.operation_id,action_id:op.action_id,
    action_type:"expense" as const,expected_record_version:op.expected_record_version,currency:"INR" as const,
    amount_inr:p.amount_inr,client_created_at:op.client_created_at,items:p.items,
    item:p.item as string|null|undefined,counterparty_label:p.counterparty_label as string|null|undefined};
  const proof=readOfflineExpenseProof(op.offline_recovery);
  return proof && offlineExpenseProofTuple(basis,proof.nonce)!==null?basis:null;
}
function offlineWire(op:PendingOperationRecord):OfflineProofOperationItem|null {
  const basis=offlineBasis(op),proof=readOfflineExpenseProof(op.offline_recovery);
  if(!basis||!proof||!op.expires_at)return null;
  return {operation_id:op.operation_id,action_type:"expense",client_created_at:op.client_created_at,
    expected_record_version:op.expected_record_version,preview_hash:op.preview_hash,expires_at:op.expires_at,
    payload:{action_id:op.action_id,amount_inr:basis.amount_inr,items:basis.items.map(x=>({item:x.item})),
      item:basis.item??null,counterparty_label:basis.counterparty_label??null},recovery:proof};
}

export async function enqueueOfflineOperation(
  input: EnqueueOperationInput,
): Promise<PendingOperationRecord> {
  const epoch = queueEpoch.signal;
  if (!isMoneyAction(input.action_type) || input.payload.practice_mode === true
    || input.owner_id?.startsWith("@practice:")
    || (input.owner_id && managedOwner !== undefined && input.owner_id !== managedOwner)) {
    throw new Error("Cannot queue an entry for this session");
  }
  const current=input.stillCurrent??(()=>true);
  const marked=typeof input.operation_id==="string" && input.operation_id.startsWith(OFFLINE_EXPENSE_PROOF_PREFIX) ||
    Object.hasOwn(input,"offline_recovery");
  const clean = marked?{payload:input.payload,review:false}:safeQueuePayload(input.payload);
  const db = await getOfflineDb();
  if (epoch.aborted) throw new Error("Offline session changed");
  const nowIso = new Date().toISOString();
  const operationId = input.operation_id ?? generateOperationId();
  const record: PendingOperationRecord = {
    operation_id: operationId,
    ...(input.recovery?{recovery:input.recovery}:{}),
    ...(marked?{offline_recovery:input.offline_recovery}:{}),
    owner_id: input.owner_id ?? LEGACY_UNOWNED_OWNER_ID,
    action_id:
      input.action_id ??
      (typeof input.payload.action_id === "string" ? input.payload.action_id : operationId),
    action_type: input.action_type,
    expected_record_version: input.expected_record_version,
    preview_hash: input.preview_hash,
    expires_at:
      input.expires_at ??
      (typeof input.payload.expires_at === "string" ? input.payload.expires_at : null),
    payload: clean.payload,
    client_created_at: marked?input.client_created_at??"":nowIso,
    updated_at: nowIso,
    status: clean.review ? "needs_review" : (input.status ?? "pending"),
    reason: clean.review ? "entry_recheck_needed" : null,
    claim_id: null,
    claimed_at: input.status === "syncing" && !clean.review ? Date.now() : null,
  };
  // Hash before starting the IDB transaction; never await crypto while the
  // transaction is open. Recheck the same immutable snapshot before add.
  const recordSnapshot=JSON.stringify(record);
  if(marked){
    const basis=offlineBasis(record);
    if(!offlineExpenseProofEnabled()||!basis||!current()||epoch.aborted||!permitted(record.owner_id)||
       input.status!=="pending"||!record.expires_at||Date.parse(record.expires_at)<=Date.now()||
       !await matchesOfflineExpenseProof(basis,record.offline_recovery)||
       JSON.stringify(record)!==recordSnapshot)throw new Error("Offline expense requires exact current review");
  }
  const tx = db.transaction("pending_operations", "readwrite");
  if(isProofOperation(record)){
    if(!validProof(record.recovery)||clean.review||!pendingTuple(record)||input.status!=="syncing"||epoch.aborted){
      await tx.done;throw new Error("Expense recovery details need a new review");
    }
  }
  // A lost reply must not become another write merely because the editor restored/edited its draft.
  if(record.action_type==="expense"){
    const rootAction=(s:string)=>s.replace(/_r[0-9]+$/,"");
    const ownerRows=await tx.store.index("by-owner").getAll(record.owner_id);
    const pending=ownerRows.find(r=>(isProofOperation(r)||isOfflineProofOperation(r)) && (
      rootAction(r.action_id)===rootAction(record.action_id) || r.operation_id===operationId));
    if(pending){await tx.done;if(marked&&(!current()||epoch.aborted))throw new Error("Offline session changed");return pending;}
    if(marked && ownerRows.some(r=>rootAction(r.action_id)===rootAction(record.action_id))){
      await tx.done;throw new Error("Earlier expense outcome needs review");
    }
    // An uncertain ordinary expense must not be recreated from the same
    // reviewed draft/root action under a fresh operation ID.
    if(ownerRows.some(r=>isUnresolvedLegacyOperation(r) &&
      (rootAction(r.action_id)===rootAction(record.action_id) || r.operation_id===operationId))){
      await tx.done;throw new Error("Earlier expense outcome needs review");
    }
  }
  const existing = await tx.store.get(operationId);
  if (existing) {
    await tx.done;
    if(isUnresolvedLegacyOperation(existing))throw new Error("Earlier entry outcome needs review");
    if(marked||isOfflineProofOperation(existing))throw new Error("Offline expense identity already exists");
    if (existing.owner_id !== record.owner_id || existing.action_id !== record.action_id
      || existing.action_type !== record.action_type || existing.expected_record_version !== record.expected_record_version
      || existing.payload.amount_inr !== record.payload.amount_inr || existing.preview_hash !== record.preview_hash) {
      throw new Error("Operation ID already belongs to another entry");
    }
    return existing; // Same idempotency key, never replace its original lease or payload.
  }
  if (epoch.aborted || !current() || (marked && (!permitted(record.owner_id) ||
      JSON.stringify(record)!==recordSnapshot || !offlineBasis(record) ||
      !record.expires_at || Date.parse(record.expires_at)<=Date.now()))) {
    await tx.done;
    throw new Error("Offline session changed");
  }
  await tx.store.add(record);
  await tx.done;
  emitSyncUpdated();
  return record;
}

export async function getPendingOperationCount(ownerId?: string): Promise<number> {
  const db = await getOfflineDb();
  if (!ownerId) {
    return db.count("pending_operations");
  }
  const rows = await db.getAllFromIndex("pending_operations", "by-owner", ownerId);
  return rows.length;
}

export async function listPendingOperations(ownerId?: string): Promise<PendingOperationRecord[]> {
  const db = await getOfflineDb();
  if (!ownerId) {
    return db.getAll("pending_operations");
  }
  return db.getAllFromIndex("pending_operations", "by-owner", ownerId);
}

export async function getOwnerSyncSummary(ownerId: string): Promise<OwnerSyncSummary> {
  const [rows, lastReceipt] = await Promise.all([
    listPendingOperations(ownerId),
    getLatestVerifiedReceipt(ownerId),
  ]);
  const pending: PendingOperationRecord[] = [];
  const unknown: PendingOperationRecord[] = [];
  const needsReview: PendingOperationRecord[] = [];
  for (const row of rows) {
    if (row.status === "unknown") {
      unknown.push(row);
    } else if (row.status === "needs_review" || row.status === "rejected" || isUnresolvedLegacyOperation(row)) {
      needsReview.push(row);
    } else {
      pending.push(row);
    }
  }
  return { pending, unknown, needsReview, lastReceipt };
}

const LEGACY_STATUS_HELD = "offline_status_needs_review";
const legacyUncertainReasons = new Set([LEGACY_STATUS_HELD, "lost_reply", "lease_interrupted", "missing_batch_result", "not_found_on_server"]);
/** Historic lost replies are not a rejection and must never become a new submission or be discarded. */
export function isUnresolvedLegacyOperation(op: PendingOperationRecord): boolean {
  return !isProofOperation(op) && !isOfflineProofOperation(op) && (op.status === "unknown" || legacyUncertainReasons.has(op.reason ?? ""));
}
function sameQueueRow(row: PendingOperationRecord | undefined, seen: PendingOperationRecord): boolean {
  return !!row && JSON.stringify(row) === JSON.stringify(seen);
}

export async function deletePendingOperation(operationId:string, seen?:PendingOperationRecord,
  current:()=>boolean=()=>true):Promise<boolean>{
  if(operationId.startsWith(PROOF_ID_PREFIX)||operationId.startsWith(OFFLINE_EXPENSE_PROOF_PREFIX)||!current())return false;
  const epoch=queueEpoch.signal;
  const db=await getOfflineDb(),tx=db.transaction("pending_operations","readwrite");
  const row=await tx.store.get(operationId);
  if(!current()||epoch.aborted||!row||!permitted(row.owner_id)||isProofOperation(row)||isOfflineProofOperation(row)||isUnresolvedLegacyOperation(row)||
      (seen && !sameQueueRow(row,seen))){await tx.done;return false;}
  await tx.store.delete(operationId);await tx.done;emitSyncUpdated();return !epoch.aborted&&current();
}

export async function updatePendingOperationStatus(
  operationId: string,
  patch: Partial<Pick<PendingOperationRecord, "status" | "reason" | "claim_id" | "claimed_at">>,
): Promise<PendingOperationRecord | null> {
  const db = await getOfflineDb();
  const tx = db.transaction("pending_operations", "readwrite");
  const existing = await tx.store.get(operationId);
  if (!existing) {
    await tx.done;
    return null;
  }
  if(isUnresolvedLegacyOperation(existing)||isOfflineProofOperation(existing)){await tx.done;return null;}
  const updated: PendingOperationRecord = {
    ...existing,
    ...patch,
    updated_at: new Date().toISOString(),
  };
  await tx.store.put(updated);
  await tx.done;
  emitSyncUpdated();
  return updated;
}

/**
 * Atomically claims eligible operations for a single owner inside one readwrite transaction
 * so two open tabs cannot dispatch duplicate sync batches.
 * Expired previews are moved immediately to `needs_review` (`preview_expired`).
 */
export async function claimPendingOperations(
  ownerId: string,
  claimId: string,
  nowMs = Date.now(),
): Promise<{ claimed: PendingOperationRecord[]; expiredCount: number }> {
  return claimPendingWithAuthority(ownerId,claimId,nowMs,()=>false);
}
async function claimPendingWithAuthority(ownerId:string,claimId:string,nowMs:number,permitMarked:()=>boolean):
  Promise<{claimed:PendingOperationRecord[];expiredCount:number}>{
  const db = await getOfflineDb();
  const tx = db.transaction("pending_operations", "readwrite");
  const index = tx.store.index("by-owner");
  const claimed: PendingOperationRecord[] = [];
  let expiredCount = 0;

  let cursor = await index.openCursor(ownerId);
  while (cursor && claimed.length < 20) {
    const op = cursor.value;
    // Background and older UI calls have no marked capability; do not even
    // change their queue row, expiry, held status, or abandoned claim.
    if(isOfflineProofOperation(op)&&!permitMarked()){cursor=await cursor.continue();continue;}
    if (op.status === "syncing") {
      if (typeof op.claimed_at !== "number" || nowMs - op.claimed_at >= CLAIM_LEASE_MS) {
        await cursor.update({ ...op, status: "unknown", reason: "lease_interrupted",
          claim_id: null, claimed_at: null, updated_at: new Date(nowMs).toISOString() });
        expiredCount++;
      }
      cursor = await cursor.continue();
      continue;
    }
    if(isOfflineProofOperation(op) && op.status==="pending" &&
       (!offlineExpenseProofEnabled() || !offlineBasis(op) || !op.expires_at || Date.parse(op.expires_at)<=nowMs || op.reason)){
      await cursor.update({...op,status:"needs_review",reason:OFFLINE_PROOF_HELD,claim_id:null,claimed_at:null,
        updated_at:new Date(nowMs).toISOString()});
      expiredCount++;cursor=await cursor.continue();continue;
    }
    if(isProofOperation(op)){
      if(op.status==="pending"){
        await cursor.update({...op,status:"needs_review",reason:"online_expense_status_only",claim_id:null,claimed_at:null});
        expiredCount++;
      }
      cursor=await cursor.continue();continue;
    }
    // Historical uncertain rows cannot be reopened by a changed status alone.
    if (isUnresolvedLegacyOperation(op) && op.status !== "unknown" && op.status !== "needs_review") {
      await cursor.update({...op,status:"needs_review",reason:LEGACY_STATUS_HELD,claim_id:null,claimed_at:null,
        updated_at:new Date(nowMs).toISOString()});
      expiredCount++;
      cursor=await cursor.continue();continue;
    }
    // Never auto-retry unknown lost replies or items awaiting user review
    if (op.status === "unknown" || op.status === "needs_review" || op.status === "rejected") {
      cursor = await cursor.continue();
      continue;
    }

    // Pre-check expires_at before hitting /v1/sync/batch (B4); allow placeholder hashes to re-preview
    const isPlaceholder = op.preview_hash === "0".repeat(64) || !op.preview_hash;
    if (!isPlaceholder && op.expires_at) {
      const expMs = Date.parse(op.expires_at);
      if (Number.isFinite(expMs) && expMs <= nowMs) {
        await cursor.update({
          ...op,
          status: "needs_review",
          reason: "preview_expired",
          claim_id: null,
          claimed_at: null,
          updated_at: new Date(nowMs).toISOString(),
        });
        expiredCount += 1;
        cursor = await cursor.continue();
        continue;
      }
    }

    const leased: PendingOperationRecord = {
      ...op,
      status: "syncing",
      claim_id: claimId,
      claimed_at: nowMs,
      updated_at: new Date(nowMs).toISOString(),
    };
    await cursor.update(leased);
    claimed.push(leased);
    cursor = await cursor.continue();
  }

  await tx.done;
  if (claimed.length > 0 || expiredCount > 0) {
    emitSyncUpdated();
  }
  return { claimed, expiredCount };
}

/** A reply only owns the exact claimed snapshot; it cannot remove a replacement. */
async function mutateClaimed(
  db: Awaited<ReturnType<typeof getOfflineDb>>, id: string, owner: string, claimId: string,
  seen: PendingOperationRecord, next: (row: PendingOperationRecord) => PendingOperationRecord | null,
  current:()=>boolean=()=>true, cancellation?:AbortSignal,
): Promise<PendingOperationRecord | null> {
  const tx = db.transaction("pending_operations", "readwrite");
  const row = await tx.store.get(id);
  if (!row || row.owner_id !== owner || row.claim_id !== claimId || row.status !== "syncing" ||
      !sameQueueRow(row,seen) || !current()) {
    await tx.done;return null;
  }
  const replacement = next(row);
  if(cancellation){
    // The marked ACK can only settle while that exact flush is current.
    // Queue the mutation and abort the transaction if privacy retires before
    // commit; drain the transaction on every failure.
    const done=tx.done;void done.catch(()=>{});
    const cancel=()=>{try{tx.abort();}catch{/* completed */}};
    cancellation.addEventListener("abort",cancel,{once:true});
    try{
      if(cancellation.aborted||!current()){cancel();await done.catch(()=>{});return null;}
      if(replacement)await tx.store.put(replacement);
      else await tx.store.delete(id);
      if(cancellation.aborted||!current())cancel();
      await done;
      return current()&&!cancellation.aborted?(replacement??row):null;
    }catch{
      cancel();await done.catch(()=>{});return null;
    }finally{cancellation.removeEventListener("abort",cancel);}
  }
  if (replacement) await tx.store.put(replacement);
  else await tx.store.delete(id);
  await tx.done;
  return replacement ?? row;
}

const PLACEHOLDER_HASH = "0".repeat(64);
const activeFlushes = new Map<string, Promise<FlushSyncResult>>();
let managedOwner: string | null | undefined;
let queueEpoch = new AbortController();

/** App updates the permitted owner on owner/practice/lock transitions. */
export function setOfflineSyncOwner(ownerId: string | null): void {
  if (managedOwner === ownerId) return;
  managedOwner = ownerId;
  abortOfflineQueueWork();
}

/** Used before logout/cache purge, so an old callback cannot recreate local state. */
export function abortOfflineQueueWork(): void {
  queueEpoch.abort();
  queueEpoch = new AbortController();
  activeFlushes.clear();
}

function permitted(owner: string | undefined): owner is string {
  return !!owner && owner !== LEGACY_UNOWNED_OWNER_ID && owner !== "guest"
    && !owner.startsWith("@practice:") && (managedOwner === undefined || managedOwner === owner);
}

function syncScope(outer?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
  const epoch = queueEpoch.signal;
  if (!outer) return { signal: epoch, cleanup: () => {} };
  const controller = new AbortController();
  const cancel = () => controller.abort();
  epoch.addEventListener("abort", cancel, { once: true });
  outer.addEventListener("abort", cancel, { once: true });
  if (epoch.aborted || outer.aborted) cancel();
  return { signal: controller.signal, cleanup: () => {
    epoch.removeEventListener("abort", cancel);
    outer.removeEventListener("abort", cancel);
  } };
}

const EMPTY_SYNC: FlushSyncResult = {
  syncedCount: 0, remainingCount: 0, needsReviewCount: 0, unknownCount: 0,
};

async function summaryResult(owner: string, syncedCount = 0, response?: OfflineSyncBatchResponse): Promise<FlushSyncResult> {
  const summary = await getOwnerSyncSummary(owner);
  return {
    syncedCount,
    remainingCount: summary.pending.length + summary.unknown.length + summary.needsReview.length,
    needsReviewCount: summary.needsReview.length, unknownCount: summary.unknown.length, response,
  };
}

type MarkedFlushAuthority={ownerId:string;signal:AbortSignal;epoch:AbortSignal;current:()=>boolean};
declare const markedLeaseBrand:unique symbol;
export type MarkedExpenseFlushLease=Readonly<{[markedLeaseBrand]:true}>;
const markedFlushLeases=new WeakMap<object,MarkedFlushAuthority>();
function liveMarkedFlush(authority:MarkedFlushAuthority):boolean {
  try{return offlineExpenseProofEnabled()&&!authority.signal.aborted&&!authority.epoch.aborted&&
    authority.epoch===queueEpoch.signal&&permitted(authority.ownerId)&&authority.current();}
  catch{return false;}
}
/** A current deliberate SyncStatus click supplies an opaque one-use lease.
 * Bare/legacy/background callers can still flush ordinary rows but cannot
 * claim or submit purpose-bound marked expenses.
 */
export function issueMarkedExpenseFlushLease(ownerId:string,signal:AbortSignal,current:()=>boolean):MarkedExpenseFlushLease|null {
  const authority={ownerId,signal,epoch:queueEpoch.signal,current};
  if(!liveMarkedFlush(authority))return null;
  const lease=Object.freeze({}) as MarkedExpenseFlushLease;
  markedFlushLeases.set(lease,authority);return lease;
}
export function flushPendingOperations(
  token: string, ownerId?: string, nowMs = Date.now(), outerSignal?: AbortSignal,markedLease?:MarkedExpenseFlushLease,
): Promise<FlushSyncResult> {
  let authority:MarkedFlushAuthority|undefined;
  if(markedLease!==undefined){
    if(!markedLease||typeof markedLease!=="object")return Promise.resolve(EMPTY_SYNC);
    authority=markedFlushLeases.get(markedLease);
    if(!authority)return Promise.resolve(EMPTY_SYNC);
    markedFlushLeases.delete(markedLease);
    if(authority.ownerId!==ownerId||authority.signal!==outerSignal||!liveMarkedFlush(authority))return Promise.resolve(EMPTY_SYNC);
  }
  if (!token || !permitted(ownerId) || outerSignal?.aborted) return Promise.resolve(EMPTY_SYNC);
  const existing = activeFlushes.get(ownerId);
  if (existing) return existing;
  const epoch=queueEpoch.signal;
  const scope = syncScope(outerSignal);
  const work = runSync(token, ownerId, nowMs, scope.signal,epoch,authority).finally(() => {
    scope.cleanup();
    if (activeFlushes.get(ownerId) === work) activeFlushes.delete(ownerId);
  });
  activeFlushes.set(ownerId, work);
  return work;
}

/** The generated type does not validate actual HTTP JSON. A default/falsey
 * rollback flag or an unbound item is not a batch acknowledgement. */
function validBatchResponse(value: unknown, submitted: readonly PendingOperationRecord[]): value is OfflineSyncBatchResponse {
  const record=(v:unknown):v is Record<string,unknown>=>!!v && typeof v==="object" && !Array.isArray(v);
  if(!record(value) || !Object.hasOwn(value,"batch_rolled_back") || typeof value.batch_rolled_back!=="boolean" ||
     !Object.hasOwn(value,"results") || !Array.isArray(value.results) ||
     Object.keys(value).some(k=>k!=="batch_rolled_back" && k!=="results"))return false;
  const ids=new Set(submitted.map(row=>row.operation_id));
  return value.results.every((row:unknown)=>{
    if(!record(row) || !Object.hasOwn(row,"operation_id") || !Object.hasOwn(row,"status") ||
       typeof row.operation_id!=="string" || !ids.has(row.operation_id) ||
       Object.keys(row).some(k=>k!=="operation_id" && k!=="status" && k!=="reason"))return false;
    return (row.status==="committed" || row.status==="deduplicated" || row.status==="rejected" || row.status==="conflict") &&
      (row.reason===undefined || row.reason===null || typeof row.reason==="string");
  });
}

async function runSync(token: string, ownerId: string, nowMs: number, signal: AbortSignal,epoch:AbortSignal,
  authority?:MarkedFlushAuthority): Promise<FlushSyncResult> {
  const active=()=>!signal.aborted&&permitted(ownerId)&&(!authority||liveMarkedFlush(authority));
  const markedCurrent=()=>!!authority&&active();
  const claimId = generateOperationId("claim");
  const db = await getOfflineDb();
  if (!active()) return EMPTY_SYNC;
  const { claimed } = await claimPendingWithAuthority(ownerId, claimId, nowMs,markedCurrent);
  let sent = false;
  const snapshots=new Map(claimed.map(op=>[op.operation_id,op]));
  const finish = async (op: PendingOperationRecord, status: PendingOperationStatus, reason: string) => {
    const seen=snapshots.get(op.operation_id);
    if(!seen)return;
    await mutateClaimed(db, op.operation_id, ownerId, claimId, seen, (row) =>
      ({ ...row, status:isOfflineProofOperation(row) && status==="pending"?"needs_review":status,
        reason:isOfflineProofOperation(row)?OFFLINE_PROOF_HELD:reason, claim_id: null, claimed_at: null, updated_at: new Date().toISOString() }),
      ()=>!isOfflineProofOperation(op)||markedCurrent());
  };
  try {
    const ready: PendingOperationRecord[] = [];
    for (const op of claimed) {
      if (!active()) return EMPTY_SYNC;
      if(isOfflineProofOperation(op)){
        const basis=offlineBasis(op);
        if(!markedCurrent()||!basis||!op.expires_at||Date.parse(op.expires_at)<=Date.now()||
          !await matchesOfflineExpenseProof(basis,op.offline_recovery)){
          await finish(op,"needs_review",OFFLINE_PROOF_HELD);continue;
        }
        if(!active())return EMPTY_SYNC;
        const refreshed=await mutateClaimed(db,op.operation_id,ownerId,claimId,op,
          row=>({...row,claimed_at:Date.now(),updated_at:new Date().toISOString()}),
          active);
        if(refreshed){snapshots.set(op.operation_id,refreshed);ready.push(refreshed);}
        continue;
      }
      const snapshot = safeQueuePayload(op.payload);
      if (snapshot.review) {
        await finish(op, "needs_review", "entry_recheck_needed");
        continue;
      }
      let entry = { ...op, payload: snapshot.payload };
      if (!entry.preview_hash || entry.preview_hash === PLACEHOLDER_HASH) {
        const amount = String(entry.payload.amount_inr);
        const items = Array.isArray(entry.payload.items)
          ? (entry.payload.items as Array<Record<string, unknown>>)
          : typeof entry.payload.item === "string" ? [{ item: entry.payload.item }] : [];
        try {
          const fresh = await apiClient.previewAction({
            action_id: entry.action_id, action_type: entry.action_type, amount_inr: amount,
            expected_record_version: entry.expected_record_version, items, practice_mode: false,
          }, token, signal);
          if (!active()) return EMPTY_SYNC;
          const freshPayload = safeQueuePayload({ ...entry.payload, amount_inr: fresh.amount_inr, items: fresh.items ?? [] });
          if (fresh.blocks_recording || fresh.capital_reserve_warning || fresh.practice_mode
            || fresh.action_id !== entry.action_id || fresh.action_type !== entry.action_type
            || fresh.expected_record_version !== entry.expected_record_version
            || safeAmount(fresh.amount_inr) !== amount || JSON.stringify(fresh.items ?? []) !== JSON.stringify(items)
            || fresh.preview_hash === PLACEHOLDER_HASH || !/^[0-9a-f]{64}$/i.test(fresh.preview_hash)
            || !Number.isFinite(Date.parse(fresh.expires_at)) || Date.parse(fresh.expires_at) <= Date.now()
            || freshPayload.review) {
            await finish(op, "needs_review", "preview_changed");
            continue;
          }
          entry = { ...entry, preview_hash: fresh.preview_hash, expires_at: fresh.expires_at, payload: freshPayload.payload };
        } catch (err) {
          if (!active()) return EMPTY_SYNC;
          if (err instanceof ApiError && err.status === 401) throw err;
          if (!(err instanceof ApiError) || err.status >= 500 || err.status === 429) {
            await finish(op, "pending", "preview_retry_later");
          } else {
            await finish(op, "needs_review", "repreview_failed");
          }
          continue;
        }
      }
      if (!entry.expires_at || Date.parse(entry.expires_at) <= Date.now()) {
        // Retain legacy test/legacy records without explicit expiry only when batch
        // can return authoritative binding rejection; never refresh expired approvals.
        if (entry.expires_at) {
          await finish(op, "needs_review", "preview_expired");
          continue;
        }
      }
      // Renew the lease and confirm its owner immediately before dispatch.
      const refreshed = await mutateClaimed(db, op.operation_id, ownerId, claimId, op,
        () => ({ ...entry, claimed_at: Date.now(), updated_at: new Date().toISOString() }),
        active);
      if (refreshed) { snapshots.set(op.operation_id,refreshed);ready.push(refreshed); }
    }
    if (!active()) return EMPTY_SYNC;
    if (!ready.length) return await summaryResult(ownerId);

    // Read all exact marked claims together, after any legacy preview waits,
    // and do not await further operations before dispatching their wire data.
    const markedReady=ready.filter(isOfflineProofOperation);
    const lastRows=markedReady.length?await Promise.all(markedReady.map(row=>db.get("pending_operations",row.operation_id))):[];
    const lastById=new Map(markedReady.map((row,i)=>[row.operation_id,lastRows[i]]));
    if(!active())return EMPTY_SYNC;
    // Recheck all marked rows at the last send boundary, after any legacy preview waits.
    const wire:OfflineSyncBatchRequest["operations"]=[];
    for(let i=0;i<ready.length;){
      const op=ready[i];
      if(isOfflineProofOperation(op)){
        const candidate=offlineWire(op);
        const latest=lastById.get(op.operation_id);
        if(!candidate||!sameQueueRow(latest,op)||Date.parse(candidate.expires_at)<=Date.now()||!markedCurrent()){
          // Do not let another await interleave a replacement of a previously
          // checked row before send; hold the whole local dispatch instead.
          for(const held of ready)await finish(held,"needs_review",isOfflineProofOperation(held)?OFFLINE_PROOF_HELD:"entry_recheck_needed");
          return await summaryResult(ownerId);
        }
        wire.push(candidate);
      }else wire.push({
        operation_id: op.operation_id, action_type: op.action_type,
        expected_record_version: op.expected_record_version, preview_hash: op.preview_hash,
        expires_at: op.expires_at ?? undefined,
        payload: { ...op.payload, action_id: op.action_id },
        client_created_at: op.client_created_at,
      });
      i++;
    }
    if(!active())return EMPTY_SYNC;
    if(!ready.length)return await summaryResult(ownerId);
    // A successful exact batch ACK still supplies no verified receipt.
    sent = true;
    const response=await apiClient.syncOfflineBatch({atomic_batch:false,operations:wire},token,signal);
    if (!active()) return EMPTY_SYNC;

    if(!validBatchResponse(response,ready)){
      for(const op of ready){
        if(!active())return EMPTY_SYNC;
        await finish(op,"unknown","missing_batch_result");
      }
      return !active()?EMPTY_SYNC:await summaryResult(ownerId);
    }

    const byId = new Map<string, OfflineSyncBatchResponse["results"][number][]>();
    for (const result of response.results) byId.set(result.operation_id, [...(byId.get(result.operation_id) ?? []), result]);
    let syncedCount = 0;
    for (const op of ready) {
      if (!active()) return EMPTY_SYNC;
      const outcomes = byId.get(op.operation_id) ?? [];
      const res = outcomes.length === 1 ? outcomes[0] : undefined;
      if (!res) {
        await finish(op, "unknown", "missing_batch_result");
        continue;
      }
      const acknowledged=res.status === "committed" || res.status === "deduplicated";
      if (response.batch_rolled_back === false && acknowledged) {
        // An exact batch acknowledgement resolves the submitted row, but contains
        // no transaction identity or receipt content. Do not enrich it with a
        // weaker status GET or synthesize an item from the local queue.
        if (await mutateClaimed(db, op.operation_id, ownerId, claimId, op, () => null,
          active,isOfflineProofOperation(op)?signal:undefined)) syncedCount++;
      } else if(acknowledged) {
        // With a rollback flag, even an accepted item cannot settle here.
        await finish(op,"unknown","missing_batch_result");
      } else {
        await finish(op, "needs_review", "server_review_required");
      }
    }
    const result=await summaryResult(ownerId,syncedCount,response);
    return active()?result:EMPTY_SYNC;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401 && active()) {
      for (const op of claimed) await finish(op, "pending", "auth_required");
      throw err;
    }
    for (const op of claimed) {
      try { await finish(op, sent ? "unknown" : "pending", sent ? "lost_reply" : "sync_interrupted"); }
      catch { /* Database could be closed by purge. */ }
    }
    return !active() ? EMPTY_SYNC : await summaryResult(ownerId);
  } finally {
    // Claims cannot survive a lock, cancelled fetch, timeout, or crashed worker.
    // Once sent, status must be queried before considering another dispatch.
    for (const op of claimed) {
      try {
        if(isOfflineProofOperation(op)&&!active()&&!epoch.aborted&&permitted(ownerId)){
          // Privacy cancelled this manual flush, not the owner's queue. If
          // the request was never invoked, preserve the original reviewed row
          // as pending for a fresh deliberate flush. If it might have reached
          // the server, only a checked status can resolve it; never re-send.
          const seen=snapshots.get(op.operation_id);
          if(seen)await mutateClaimed(db,op.operation_id,ownerId,claimId,seen,row=>({
            ...row,status:sent?"unknown":"pending",reason:sent?OFFLINE_PROOF_HELD:null,
            claim_id:null,claimed_at:null,updated_at:new Date().toISOString(),
          }),()=>!epoch.aborted&&permitted(ownerId));
        }else await finish(op, sent ? "unknown" : "pending", sent ? "lost_reply" : "sync_interrupted");
      } catch {
        // A purge may already have closed the database; never reopen it here.
      }
    }
    if (!signal.aborted||(authority&&!epoch.aborted&&permitted(ownerId))) emitSyncUpdated();
  }
}


function sameProofRow(current:PendingOperationRecord|undefined, seen:PendingOperationRecord):boolean {
  if(!current)return false;
  const tuple=pendingTuple(seen);
  return tuple!==null && pendingTuple(current)===tuple && current.recovery?.expected_proof===seen.recovery?.expected_proof &&
    current.preview_hash===seen.preview_hash && current.expires_at===seen.expires_at &&
    current.client_created_at===seen.client_created_at && current.updated_at===seen.updated_at &&
    current.claim_id===seen.claim_id && current.claimed_at===seen.claimed_at && current.status===seen.status;
}
export async function finishOnlineExpense(
  seen:PendingOperationRecord,
  result:{status:"committed"|"reversed";transaction_id:string;reversal_txn_id?:string|null}|null,
  reason:string, current:()=>boolean, warning?:string|null,
):Promise<VerifiedReceiptRecord|null> {
  if(!permitted(seen.owner_id)||!current())return null;
  const scope=queueEpoch.signal, db=await getOfflineDb(),tuple=pendingTuple(seen);
  if(scope.aborted||!current())return null;
  // Never await WebCrypto inside an open IDB transaction. Verify the hash outside it,
  // then rederive and compare the same exact canonical bytes from its current row inside.
  if(result && (!tuple || !validProof(seen.recovery) || await digestTuple(tuple)!==seen.recovery.expected_proof))return null;
  if(scope.aborted||!current())return null;
  const tx=db.transaction(["pending_operations","receipts"],"readwrite");
  const ops=tx.objectStore("pending_operations"),receipts=tx.objectStore("receipts");
  const latest=await ops.get(seen.operation_id); const prior=await receipts.get(seen.operation_id);
  if(!latest || scope.aborted||!current() || !permitted(seen.owner_id) || (prior && prior.owner_id!==seen.owner_id) ||
     (result ? !sameProofRow(latest,seen) : JSON.stringify(latest)!==JSON.stringify(seen))){
    await tx.done;return null;
  }
  if(!result){
    await ops.put({...latest,status:reason==="lost_reply"?"unknown":"needs_review",claim_id:null,claimed_at:null,reason,updated_at:new Date().toISOString()});
    await tx.done;emitSyncUpdated();return null;
  }
  if (prior && prior.transaction_id!==result.transaction_id){await tx.done;return null;}
  const stored:VerifiedReceiptRecord=prior?.status==="reversed" && result.status==="committed"?prior:{
    operation_id:latest.operation_id,owner_id:latest.owner_id,transaction_id:result.transaction_id,
    action_type:"expense",amount_inr:String(latest.payload.amount_inr),item:String(latest.payload.item??""),
    note:"",status:result.status,reversal_txn_id:result.reversal_txn_id??null,warning_text:warning??null,
    recorded_at:new Date().toISOString(),
  };
  await receipts.put(stored);await ops.delete(latest.operation_id);await tx.done;
  if(scope.aborted||!current())return null;
  emitSyncUpdated();return stored;
}
async function recoverOnlineExpense(seen:PendingOperationRecord, token:string, signal:AbortSignal,
  current:()=>boolean):Promise<ReconcileOperationResult>{
  const guard=()=>!signal.aborted && current() && permitted(seen.owner_id);
  const hold=async()=>{await finishOnlineExpense(seen,null,"expense_status_needs_review",guard);return {outcome:"error"} as const;};
  if(!guard())return {outcome:"error"};
  try{
    const tuple=pendingTuple(seen);
    if(!tuple||!validProof(seen.recovery)||await digestTuple(tuple)!==seen.recovery.expected_proof)return await hold();
    if(!guard())return {outcome:"error"};
    const res=await apiClient.checkExpenseRecovery({operation_id:seen.operation_id,scheme:seen.recovery.scheme,
      expected_proof:seen.recovery.expected_proof},token,signal);
    const id=(v:unknown)=>typeof v==="string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
    if(!guard())return {outcome:"error"};
    if(Object.keys(res).some(k=>!["operation_id","transaction_id","status","reversal_txn_id"].includes(k)) ||
      res.operation_id!==seen.operation_id||!id(res.transaction_id)||
      !(res.status==="committed" && res.reversal_txn_id==null || res.status==="reversed" &&
        id(res.reversal_txn_id) && res.reversal_txn_id!==res.transaction_id))return await hold();
    const receipt=await finishOnlineExpense(seen,res,"",guard);
    return receipt?{outcome:receipt.status,receipt}:{outcome:"error"};
  }catch{return await hold();}
}

async function recoverOfflineExpense(seen:PendingOperationRecord,token:string,signal:AbortSignal,
  current:()=>boolean):Promise<ReconcileOperationResult>{
  const guard=()=>!signal.aborted&&current()&&permitted(seen.owner_id);
  if(!guard() || (seen.status!=="unknown" && seen.status!=="needs_review" && seen.status!=="rejected"))return {outcome:"error"};
  const db=await getOfflineDb();
  const hold=async():Promise<ReconcileOperationResult>=>{
    if(!guard())return {outcome:"error"};
    const tx=db.transaction("pending_operations","readwrite");
    const row=await tx.store.get(seen.operation_id);
    if(row&&guard()&&sameQueueRow(row,seen)){
      await tx.store.put({...row,status:"needs_review",reason:OFFLINE_PROOF_HELD,claim_id:null,claimed_at:null,updated_at:new Date().toISOString()});
    }
    await tx.done;if(guard())emitSyncUpdated();return {outcome:"error"};
  };
  try{
    const proof=readOfflineExpenseProof(seen.offline_recovery),basis=offlineBasis(seen);
    if(!offlineExpenseProofEnabled()||!proof||!basis||!await matchesOfflineExpenseProof(basis,proof))return await hold();
    if(!guard()||!sameQueueRow(await db.get("pending_operations",seen.operation_id),seen)||!guard())return {outcome:"error"};
    const res=await apiClient.checkOfflineExpenseRecovery({operation_id:seen.operation_id,scheme:proof.scheme,expected_proof:proof.expected_proof},token,signal);
    if(!guard())return {outcome:"error"};
    const uuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
    if(!res||typeof res!=="object"||Array.isArray(res)||Object.keys(res).length!==4||
       !["operation_id","transaction_id","status","reversal_txn_id"].every(k=>Object.hasOwn(res,k))||
       res.operation_id!==seen.operation_id||!uuid(res.transaction_id)||
       !(res.status==="committed"&&res.reversal_txn_id===null||
         res.status==="reversed"&&uuid(res.reversal_txn_id)&&res.reversal_txn_id!==res.transaction_id))return await hold();
    const tx=db.transaction(["pending_operations","receipts"],"readwrite");
    const ops=tx.objectStore("pending_operations"),receipts=tx.objectStore("receipts");
    const row=await ops.get(seen.operation_id),prior=await receipts.get(seen.operation_id);
    if(!guard()||!sameQueueRow(row,seen)||(prior&&(prior.owner_id!==seen.owner_id||
       prior.transaction_id!==res.transaction_id||prior.action_type!=="expense"||
       prior.operation_id!==seen.operation_id||prior.amount_inr!==basis.amount_inr||prior.item!==(basis.item??"")||
       !(prior.status==="committed"&&prior.reversal_txn_id==null||
         prior.status==="reversed"&&uuid(prior.reversal_txn_id)&&prior.reversal_txn_id!==res.transaction_id)||
       (prior.status==="reversed"&&res.status==="reversed"&&prior.reversal_txn_id!==res.reversal_txn_id)))){
      await tx.done;return {outcome:"error"};
    }
    const stored:VerifiedReceiptRecord=prior?.status==="reversed"&&res.status==="committed"?prior:{
      operation_id:seen.operation_id,owner_id:seen.owner_id,transaction_id:res.transaction_id,
      action_type:"expense",amount_inr:basis.amount_inr,item:basis.item??"",note:"",
      status:res.status,reversal_txn_id:res.reversal_txn_id??null,warning_text:null,
      recorded_at:new Date().toISOString(),
    };
    // Both requests are queued synchronously in one transaction. Retire the
    // transaction if the active owner/visit changed before it commits.
    const cancel=()=>{try{tx.abort();}catch{/* completed */}};
    const done=tx.done;void done.catch(()=>{});
    const writes:Promise<unknown>[]=[];
    signal.addEventListener("abort",cancel,{once:true});
    try{
      if(!guard()){cancel();await done.catch(()=>{});return {outcome:"error"};}
      // One successful request is not a committed multi-store transaction.
      // Register its rejection handler before enqueueing the second request,
      // which can throw synchronously (e.g. removed/invalid object store).
      const put=receipts.put(stored);writes.push(put);void put.catch(()=>{});
      const remove=ops.delete(seen.operation_id);writes.push(remove);void remove.catch(()=>{});
      await Promise.all(writes);
      if(!guard())cancel();
      await done;
    }catch(error){
      // Abort before any await so a first queued request cannot commit alone.
      cancel();
      await Promise.allSettled(writes);
      await done.catch(()=>{});
      throw error;
    }finally{signal.removeEventListener("abort",cancel);}
    if(!guard())return {outcome:"error"};
    emitSyncUpdated();return {outcome:stored.status,receipt:stored};
  }catch{return await hold();}
}

/**
 * Online expense proof recovery has its existing stronger contract. A legacy
 * status GET cannot bind a commit to the exact submitted row: it can never
 * resolve the queue, supply receipt fields, or authorize another attempt.
 */
export async function reconcileOperation(
  operationId: string, token: string, ownerId: string, current:()=>boolean=()=>true,
  expected?:PendingOperationRecord,outerSignal?:AbortSignal,
): Promise<ReconcileOperationResult> {
  if (!token || !permitted(ownerId) || !current() || outerSignal?.aborted) return {outcome:"error"};
  const { signal, cleanup } = syncScope(outerSignal);
  try{
  const guard=()=>!signal.aborted && permitted(ownerId) && current();
  const db=await getOfflineDb();
  if(!guard())return {outcome:"error"};
  const seen=await db.get("pending_operations",operationId);
  if(!guard() || !seen || seen.owner_id!==ownerId || (expected && !sameQueueRow(seen,expected)))return {outcome:"error"};
  if(isOfflineProofOperation(seen))return await recoverOfflineExpense(seen,token,signal,current);
  if(operationId.startsWith(PROOF_ID_PREFIX) || isProofOperation(seen)){
    return recoverOnlineExpense(seen,token,signal,current);
  }
  if(seen.status==="needs_review" && seen.reason===LEGACY_STATUS_HELD)return {outcome:"error"};
  if(seen.status!=="unknown" && !isUnresolvedLegacyOperation(seen))return {outcome:"error"};
  if(seen.status==="unknown"){
    try{await apiClient.getOperationStatus(operationId,token,signal);}
    catch{/* No positive or negative weak answer is recovery authority. */}
  }
  if(!guard())return {outcome:"error"};
  const tx=db.transaction("pending_operations","readwrite");
  const latest=await tx.store.get(operationId);
  if(!guard() || !latest || latest.owner_id!==ownerId || !sameQueueRow(latest,seen) ||
      isProofOperation(latest) || !isUnresolvedLegacyOperation(latest)){
    await tx.done;return {outcome:"error"};
  }
  await tx.store.put({...latest,status:"needs_review",reason:LEGACY_STATUS_HELD,
    claim_id:null,claimed_at:null,updated_at:new Date().toISOString()});
  await tx.done;
  if(guard())emitSyncUpdated();
  return {outcome:"error"};
  }finally{cleanup();}
}

export async function reconcileAllUnknown(
  token: string,
  ownerId: string,
  current:()=>boolean=()=>true,
): Promise<ReconcileOperationResult[]> {
  const epoch=queueEpoch.signal,guard=()=>!epoch.aborted&&permitted(ownerId)&&current();
  if(!token || !guard())return [];
  const summary = await getOwnerSyncSummary(ownerId);
  const results: ReconcileOperationResult[] = [];
  for (const op of summary.unknown) {
    if(!guard())break;
    // New purpose-bound rows require an individual deliberate Check Again.
    if(isOfflineProofOperation(op))continue;
    // Bind each reconcile to the same row from the summary, not a replacement.
    results.push(await reconcileOperation(op.operation_id, token, ownerId,guard,op));
  }
  return results;
}
