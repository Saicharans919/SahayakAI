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
  saveVerifiedReceipt,
  type PendingOperationActionType,
  type PendingOperationRecord,
  type PendingOperationStatus,
  type VerifiedReceiptRecord,
} from "./db";
import { generateOperationId } from "./operationId";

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
  const db = await getOfflineDb();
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
    payload: input.payload,
    client_created_at: nowIso,
    updated_at: nowIso,
    status: input.status ?? "pending",
    reason: null,
    claim_id: null,
    claimed_at: null,
  };
  await db.put("pending_operations", record);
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
  const existing = await db.get("pending_operations", operationId);
  if (!existing) return null;
  const updated: PendingOperationRecord = {
    ...existing,
    ...patch,
    updated_at: new Date().toISOString(),
  };
  await db.put("pending_operations", updated);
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
  while (cursor) {
    const op = cursor.value;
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

    // Active multi-tab lease check
    if (
      op.status === "syncing" &&
      typeof op.claimed_at === "number" &&
      nowMs - op.claimed_at < CLAIM_LEASE_MS
    ) {
      cursor = await cursor.continue();
      continue;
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
    item: fallbackItem,
    note: statusRes.note ?? "",
    status: statusRes.status,
    reversal_txn_id: statusRes.reversal_txn_id ?? null,
    recorded_at: new Date().toISOString(),
  };
}

const PLACEHOLDER_HASH = "0".repeat(64);

function isPlaceholderOrMissingHash(hash: string | null | undefined, expiresAt?: string | null): boolean {
  if (!hash || hash === PLACEHOLDER_HASH) return true;
  if (expiresAt) {
    const expMs = Date.parse(expiresAt);
    if (Number.isFinite(expMs) && expMs <= Date.now()) return true;
  }
  return false;
}

export async function flushPendingOperations(
  token: string,
  ownerId?: string,
  nowMs = Date.now(),
): Promise<FlushSyncResult> {
  // Never sync unowned/legacy records automatically
  if (!ownerId || ownerId === LEGACY_UNOWNED_OWNER_ID) {
    return { syncedCount: 0, remainingCount: 0, needsReviewCount: 0, unknownCount: 0 };
  }

  const claimId = generateOperationId("claim");
  const { claimed } = await claimPendingOperations(ownerId, claimId, nowMs);
  if (claimed.length === 0) {
    const summary = await getOwnerSyncSummary(ownerId);
    return {
      syncedCount: 0,
      remainingCount: summary.pending.length + summary.unknown.length + summary.needsReview.length,
      needsReviewCount: summary.needsReview.length,
      unknownCount: summary.unknown.length,
    };
  }

  // Re-fetch fresh bound preview hashes for offline-queued placeholder entries before committing
  const db = await getOfflineDb();
  const readyOps: PendingOperationRecord[] = [];
  for (const op of claimed) {
    if (isPlaceholderOrMissingHash(op.preview_hash, op.expires_at)) {
      const amount = String(op.payload.amount_inr ?? "").trim();
      if (!amount || Number(amount) <= 0) {
        await updatePendingOperationStatus(op.operation_id, {
          status: "needs_review",
          reason: "missing_amount_for_repreview",
          claim_id: null,
          claimed_at: null,
        });
        continue;
      }
      try {
        const items = Array.isArray(op.payload.items)
          ? (op.payload.items as Array<Record<string, unknown>>)
          : typeof op.payload.item === "string" && op.payload.item.trim()
            ? [{ item: op.payload.item.trim() }]
            : [];
        const fresh = await apiClient.previewAction(
          {
            action_id: op.action_id,
            action_type: op.action_type,
            amount_inr: amount,
            expected_record_version: op.expected_record_version,
            items,
            practice_mode: false,
            note: typeof op.payload.note === "string" ? op.payload.note : undefined,
          },
          token,
        );
        const refreshed: PendingOperationRecord = {
          ...op,
          preview_hash: fresh.preview_hash,
          expires_at: fresh.expires_at,
          payload: {
            ...op.payload,
            action_id: fresh.action_id,
            expires_at: fresh.expires_at,
          },
          updated_at: new Date().toISOString(),
        };
        await db.put("pending_operations", refreshed);
        readyOps.push(refreshed);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await updatePendingOperationStatus(op.operation_id, {
            status: "pending",
            reason: "auth_required",
            claim_id: null,
            claimed_at: null,
          });
          throw err;
        }
        await updatePendingOperationStatus(op.operation_id, {
          status: "needs_review",
          reason: "repreview_failed",
          claim_id: null,
          claimed_at: null,
        });
      }
    } else {
      readyOps.push(op);
    }
  }

  if (readyOps.length === 0) {
    emitSyncUpdated();
    const summary = await getOwnerSyncSummary(ownerId);
    return {
      syncedCount: 0,
      remainingCount: summary.pending.length + summary.unknown.length + summary.needsReview.length,
      needsReviewCount: summary.needsReview.length,
      unknownCount: summary.unknown.length,
    };
  }

  let response: OfflineSyncBatchResponse;
  try {
    response = await apiClient.syncOfflineBatch(
      {
        atomic_batch: false,
        operations: readyOps.map((op) => ({
          operation_id: op.operation_id,
          action_type: op.action_type,
          expected_record_version: op.expected_record_version,
          preview_hash: op.preview_hash,
          expires_at: op.expires_at ?? undefined,
          payload: {
            ...op.payload,
            action_id: op.action_id,
          },
          client_created_at: op.client_created_at,
        })),
      },
      token,
    );
  } catch (err) {
    const isAuthError = err instanceof ApiError && err.status === 401;
    for (const op of readyOps) {
      const current = await db.get("pending_operations", op.operation_id);
      if (!current || current.claim_id !== claimId) continue;
      await db.put("pending_operations", {
        ...current,
        status: isAuthError ? "pending" : "unknown",
        reason: isAuthError ? "auth_required" : "lost_reply",
        claim_id: null,
        claimed_at: null,
        updated_at: new Date().toISOString(),
      });
    }
    emitSyncUpdated();
    if (isAuthError) {
      throw err;
    }
    const summary = await getOwnerSyncSummary(ownerId);
    return {
      syncedCount: 0,
      remainingCount: summary.pending.length + summary.unknown.length + summary.needsReview.length,
      needsReviewCount: summary.needsReview.length,
      unknownCount: summary.unknown.length,
    };
  }

  const resultMap = new Map(response.results.map((r) => [r.operation_id, r]));
  let syncedCount = 0;

  for (const op of readyOps) {
    const res = resultMap.get(op.operation_id);
    if (!res) {
      await updatePendingOperationStatus(op.operation_id, {
        status: "unknown",
        reason: "missing_batch_result",
        claim_id: null,
        claimed_at: null,
      });
      continue;
    }

    if (res.status === "committed" || res.status === "deduplicated") {
      await db.delete("pending_operations", op.operation_id);
      syncedCount += 1;
      try {
        const statusRes = await apiClient.getOperationStatus(op.operation_id, token);
        const itemLabel = typeof op.payload.item === "string" ? op.payload.item : "";
        await saveVerifiedReceipt(normalizeReceiptFromStatus(statusRes, ownerId, itemLabel));
      } catch {
        // Keep queue deletion; receipt fetch is best-effort after server confirmed commit/dedup
      }
    } else {
      await updatePendingOperationStatus(op.operation_id, {
        status: "needs_review",
        reason: res.reason ?? res.status,
        claim_id: null,
        claimed_at: null,
      });
    }
  }

  emitSyncUpdated();
  const summary = await getOwnerSyncSummary(ownerId);
  return {
    syncedCount,
    remainingCount: summary.pending.length + summary.unknown.length + summary.needsReview.length,
    needsReviewCount: summary.needsReview.length,
    unknownCount: summary.unknown.length,
    response,
  };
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
  const db = await getOfflineDb();
  const existing = await db.get("pending_operations", operationId);
  if (existing && existing.owner_id !== ownerId) {
    return { outcome: "error", error: new Error("Owner mismatch for reconciliation") };
  }

  try {
    const statusRes = await apiClient.getOperationStatus(operationId, token);
    const fallbackItem =
      existing && typeof existing.payload.item === "string" ? existing.payload.item : "";
    const receipt = normalizeReceiptFromStatus(statusRes, ownerId, fallbackItem);
    await saveVerifiedReceipt(receipt);
    await db.delete("pending_operations", operationId);
    emitSyncUpdated();
    return {
      outcome: statusRes.status,
      receipt,
      operationStatus: statusRes,
    };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      await updatePendingOperationStatus(operationId, {
        status: "needs_review",
        reason: "not_found_on_server",
        claim_id: null,
        claimed_at: null,
      });
      return { outcome: "not_found" };
    }
    return { outcome: "error", error: err };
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
