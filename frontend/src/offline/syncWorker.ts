import {
  ApiError,
  apiClient,
  type OfflineSyncBatchResponse,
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
import { isMoneyAction, safeAmount, safeOfflineText, safeQueuePayload } from "./privacy";

export const CLAIM_LEASE_MS = 30_000;

export interface EnqueueOperationInput {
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

export async function enqueueOfflineOperation(
  input: EnqueueOperationInput,
): Promise<PendingOperationRecord> {
  const epoch = queueEpoch.signal;
  if (!isMoneyAction(input.action_type) || input.payload.practice_mode === true
    || input.owner_id?.startsWith("@practice:")
    || (input.owner_id && managedOwner !== undefined && input.owner_id !== managedOwner)) {
    throw new Error("Cannot queue an entry for this session");
  }
  const clean = safeQueuePayload(input.payload);
  const db = await getOfflineDb();
  if (epoch.aborted) throw new Error("Offline session changed");
  const nowIso = new Date().toISOString();
  const operationId = input.operation_id ?? generateOperationId();
  const record: PendingOperationRecord = {
    operation_id: operationId,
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
    client_created_at: nowIso,
    updated_at: nowIso,
    status: clean.review ? "needs_review" : (input.status ?? "pending"),
    reason: clean.review ? "entry_recheck_needed" : null,
    claim_id: null,
    claimed_at: input.status === "syncing" && !clean.review ? Date.now() : null,
  };
  const tx = db.transaction("pending_operations", "readwrite");
  const existing = await tx.store.get(operationId);
  if (existing) {
    await tx.done;
    if (existing.owner_id !== record.owner_id || existing.action_id !== record.action_id
      || existing.action_type !== record.action_type || existing.expected_record_version !== record.expected_record_version
      || existing.payload.amount_inr !== record.payload.amount_inr || existing.preview_hash !== record.preview_hash) {
      throw new Error("Operation ID already belongs to another entry");
    }
    return existing; // Same idempotency key, never replace its original lease or payload.
  }
  if (epoch.aborted) {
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
    } else if (row.status === "needs_review" || row.status === "rejected") {
      needsReview.push(row);
    } else {
      pending.push(row);
    }
  }
  return { pending, unknown, needsReview, lastReceipt };
}

export async function deletePendingOperation(operationId: string): Promise<void> {
  const db = await getOfflineDb();
  await db.delete("pending_operations", operationId);
  emitSyncUpdated();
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
  const db = await getOfflineDb();
  const tx = db.transaction("pending_operations", "readwrite");
  const index = tx.store.index("by-owner");
  const claimed: PendingOperationRecord[] = [];
  let expiredCount = 0;

  let cursor = await index.openCursor(ownerId);
  while (cursor && claimed.length < 20) {
    const op = cursor.value;
    if (op.status === "syncing") {
      if (typeof op.claimed_at !== "number" || nowMs - op.claimed_at >= CLAIM_LEASE_MS) {
        await cursor.update({ ...op, status: "unknown", reason: "lease_interrupted",
          claim_id: null, claimed_at: null, updated_at: new Date(nowMs).toISOString() });
        expiredCount++;
      }
      cursor = await cursor.continue();
      continue;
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

function normalizeReceiptFromStatus(
  statusRes: OperationStatusResponse,
  ownerId: string,
  fallbackItem = "",
): VerifiedReceiptRecord {
  return {
    operation_id: statusRes.operation_id,
    owner_id: ownerId,
    transaction_id: statusRes.transaction_id,
    action_type: (statusRes.action_type as PendingOperationActionType) ?? "expense",
    amount_inr: statusRes.amount_inr,
    item: safeOfflineText(fallbackItem, 100),
    note: "",
    status: statusRes.status,
    reversal_txn_id: statusRes.reversal_txn_id ?? null,
    recorded_at: new Date().toISOString(),
  };
}

function isVerifiedStatus(
  remote: OperationStatusResponse, operationId: string, op?: PendingOperationRecord,
): boolean {
  return remote.operation_id === operationId && typeof remote.transaction_id === "string"
    && remote.transaction_id.length > 0 && isMoneyAction(remote.action_type)
    && safeAmount(remote.amount_inr) !== undefined
    && (!op || (safeAmount(remote.amount_inr) === safeAmount(op.payload.amount_inr)
      && remote.action_type === op.action_type))
    && (remote.status === "committed" || remote.status === "reversed");
}

/** Claim results never modify a replacement, a different owner's row, or a cleared cache. */
async function mutateClaimed(
  db: Awaited<ReturnType<typeof getOfflineDb>>, id: string, owner: string, claimId: string,
  next: (row: PendingOperationRecord) => PendingOperationRecord | null, receipt?: VerifiedReceiptRecord,
): Promise<PendingOperationRecord | null> {
  const tx = db.transaction(["pending_operations", "receipts"], "readwrite");
  const ops = tx.objectStore("pending_operations");
  const row = await ops.get(id);
  if (!row || row.owner_id !== owner || row.claim_id !== claimId || row.status !== "syncing") {
    await tx.done;
    return null;
  }
  const replacement = next(row);
  if (replacement) await ops.put(replacement);
  else {
    if (receipt) {
      const receipts = tx.objectStore("receipts");
      const existing = await receipts.get(receipt.operation_id);
      if (!existing || (existing.owner_id === owner && (existing.status !== "reversed" || receipt.status === "reversed"))) {
        await receipts.put(receipt);
      }
    }
    await ops.delete(id);
  }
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

export function flushPendingOperations(
  token: string, ownerId?: string, nowMs = Date.now(), outerSignal?: AbortSignal,
): Promise<FlushSyncResult> {
  if (!token || !permitted(ownerId) || outerSignal?.aborted) return Promise.resolve(EMPTY_SYNC);
  const existing = activeFlushes.get(ownerId);
  if (existing) return existing;
  const scope = syncScope(outerSignal);
  const work = runSync(token, ownerId, nowMs, scope.signal).finally(() => {
    scope.cleanup();
    if (activeFlushes.get(ownerId) === work) activeFlushes.delete(ownerId);
  });
  activeFlushes.set(ownerId, work);
  return work;
}

async function runSync(token: string, ownerId: string, nowMs: number, signal: AbortSignal): Promise<FlushSyncResult> {
  const claimId = generateOperationId("claim");
  const db = await getOfflineDb();
  if (signal.aborted) return EMPTY_SYNC;
  const { claimed } = await claimPendingOperations(ownerId, claimId, nowMs);
  let sent = false;
  const finish = async (op: PendingOperationRecord, status: PendingOperationStatus, reason: string) => {
    await mutateClaimed(db, op.operation_id, ownerId, claimId, (row) =>
      ({ ...row, status, reason, claim_id: null, claimed_at: null, updated_at: new Date().toISOString() }));
  };
  try {
    const ready: PendingOperationRecord[] = [];
    for (const op of claimed) {
      if (signal.aborted) return EMPTY_SYNC;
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
          if (signal.aborted) return EMPTY_SYNC;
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
          if (signal.aborted) return EMPTY_SYNC;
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
      const refreshed = await mutateClaimed(db, op.operation_id, ownerId, claimId,
        () => ({ ...entry, claimed_at: Date.now(), updated_at: new Date().toISOString() }));
      if (refreshed) ready.push(refreshed);
    }
    if (signal.aborted) return EMPTY_SYNC;
    if (!ready.length) return await summaryResult(ownerId);

    // All ready rows share the same owner, original operation ID and atomic claim.
    sent = true;
    const response = await apiClient.syncOfflineBatch({
      atomic_batch: false,
      operations: ready.map((op) => ({
        operation_id: op.operation_id, action_type: op.action_type,
        expected_record_version: op.expected_record_version, preview_hash: op.preview_hash,
        expires_at: op.expires_at ?? undefined,
        payload: { ...op.payload, action_id: op.action_id },
        client_created_at: op.client_created_at,
      })),
    }, token, signal);
    if (signal.aborted) return EMPTY_SYNC;

    const byId = new Map<string, OfflineSyncBatchResponse["results"][number][]>();
    for (const result of response.results) byId.set(result.operation_id, [...(byId.get(result.operation_id) ?? []), result]);
    let syncedCount = 0;
    for (const op of ready) {
      if (signal.aborted) return EMPTY_SYNC;
      const outcomes = byId.get(op.operation_id) ?? [];
      const res = outcomes.length === 1 ? outcomes[0] : undefined;
      if (!res) {
        await finish(op, "unknown", "missing_batch_result");
        continue;
      }
      if (!response.batch_rolled_back && (res.status === "committed" || res.status === "deduplicated")) {
        let receipt: VerifiedReceiptRecord | undefined;
        try {
          const remote = await apiClient.getOperationStatus(op.operation_id, token, signal);
          if (isVerifiedStatus(remote, op.operation_id, op)) {
            receipt = normalizeReceiptFromStatus(remote, ownerId, String(op.payload.item ?? ""));
          }
        } catch {
          // Batch verifies that the operation was accepted; it is not proof of any receipt fields.
        }
        if (signal.aborted) return EMPTY_SYNC;
        if (await mutateClaimed(db, op.operation_id, ownerId, claimId, () => null, receipt)) syncedCount++;
      } else {
        await finish(op, "needs_review", "server_review_required");
      }
    }
    return await summaryResult(ownerId, syncedCount, response);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401 && !signal.aborted) {
      for (const op of claimed) await finish(op, "pending", "auth_required");
      throw err;
    }
    for (const op of claimed) {
      try { await finish(op, sent ? "unknown" : "pending", sent ? "lost_reply" : "sync_interrupted"); }
      catch { /* Database could be closed by purge. */ }
    }
    return signal.aborted ? EMPTY_SYNC : await summaryResult(ownerId);
  } finally {
    // Claims cannot survive a lock, cancelled fetch, timeout, or crashed worker.
    // Once sent, status must be queried before considering another dispatch.
    for (const op of claimed) {
      try {
        await finish(op, sent ? "unknown" : "pending", sent ? "lost_reply" : "sync_interrupted");
      } catch {
        // A purge may already have closed the database; never reopen it here.
      }
    }
    if (!signal.aborted) emitSyncUpdated();
  }
}

/**
 * Reconciles an uncertain (`unknown`) lost-reply operation via B1 GET /v1/compiler/operations/{id}.
 * - 200 committed -> saves verified receipt, removes from pending queue
 * - 200 reversed  -> saves reversed receipt, removes from pending queue
 * - 404 not found -> marks `needs_review` (`not_found_on_server`) for explicit user review
 */
export async function reconcileOperation(
  operationId: string,
  token: string,
  ownerId: string,
): Promise<ReconcileOperationResult> {
  if (!token || !permitted(ownerId)) return { outcome: "error" };
  const { signal } = syncScope();
  const db = await getOfflineDb();
  if (signal.aborted) return { outcome: "error" };
  const existing = await db.get("pending_operations", operationId);
  if (signal.aborted || (existing && existing.owner_id !== ownerId)) return { outcome: "error" };

  try {
    const statusRes = await apiClient.getOperationStatus(operationId, token, signal);
    if (signal.aborted || !isVerifiedStatus(statusRes, operationId, existing)) return { outcome: "error" };
    const receipt = normalizeReceiptFromStatus(statusRes, ownerId, String(existing?.payload.item ?? ""));
    const tx = db.transaction(["pending_operations", "receipts"], "readwrite");
    const ops = tx.objectStore("pending_operations");
    const receipts = tx.objectStore("receipts");
    const latest = await ops.get(operationId);
    const previous = await receipts.get(operationId);
    if (signal.aborted || (latest && (latest.owner_id !== ownerId || !isVerifiedStatus(statusRes, operationId, latest)))
      || (previous && previous.owner_id !== ownerId)) {
      await tx.done;
      return { outcome: "error" };
    }
    const verified = previous?.status === "reversed" && receipt.status === "committed" ? previous : receipt;
    await receipts.put(verified);
    await ops.delete(operationId);
    await tx.done;
    if (signal.aborted) return { outcome: "error" };
    emitSyncUpdated();
    return { outcome: verified.status, receipt: verified, operationStatus: statusRes };
  } catch (err) {
    if (signal.aborted) return { outcome: "error" };
    if (err instanceof ApiError && err.status === 404) {
      const tx = db.transaction("pending_operations", "readwrite");
      const row = await tx.store.get(operationId);
      if (!signal.aborted && row?.owner_id === ownerId && row.status === "unknown") {
        await tx.store.put({ ...row, status: "needs_review", reason: "not_found_on_server",
          claim_id: null, claimed_at: null, updated_at: new Date().toISOString() });
      }
      await tx.done;
      if (!signal.aborted) emitSyncUpdated();
      return { outcome: "not_found" };
    }
    return { outcome: "error" };
  }
}

export async function reconcileAllUnknown(
  token: string,
  ownerId: string,
): Promise<ReconcileOperationResult[]> {
  const summary = await getOwnerSyncSummary(ownerId);
  const results: ReconcileOperationResult[] = [];
  for (const op of summary.unknown) {
    results.push(await reconcileOperation(op.operation_id, token, ownerId));
  }
  return results;
}
