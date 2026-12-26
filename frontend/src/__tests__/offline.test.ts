import { openDB } from "idb";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiClient } from "../api/client";
import { purgeAllSensitiveCaches } from "../offline/cachePurge";
import {
  getLatestVerifiedReceipt,
  LEGACY_UNOWNED_OWNER_ID,
  OFFLINE_DB_NAME,
  resetOfflineDbHandle,
} from "../offline/db";
import { generateOperationId } from "../offline/operationId";
import {
  claimPendingOperations,
  enqueueOfflineOperation,
  flushPendingOperations,
  getPendingOperationCount,
  listPendingOperations,
  reconcileOperation,
} from "../offline/syncWorker";

describe("IndexedDB Offline Queue v2, Multi-Tab Lease, B4 Expiry & B1 Reconciliation (M6)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("generates unique operation_id values", () => {
    const a = generateOperationId();
    const b = generateOperationId();
    expect(a).not.toEqual(b);
    expect(a.startsWith("op_")).toBe(true);
  });

  it("enqueues offline operations and completely purges sensitive caches on logout", async () => {
    await purgeAllSensitiveCaches();
    window.localStorage.setItem("sahayak_session_hint", "lakshmi");

    const op = await enqueueOfflineOperation({
      owner_id: "founder_a",
      action_type: "expense",
      expected_record_version: 1,
      preview_hash: "a".repeat(64),
      payload: { amount_inr: "120.00", item: "milk" },
    });

    expect(await getPendingOperationCount()).toBe(1);
    const items = await listPendingOperations();
    expect(items[0]?.operation_id).toBe(op.operation_id);

    await purgeAllSensitiveCaches();
    expect(window.localStorage.length).toBe(0);
    expect(await getPendingOperationCount()).toBe(0);
  });

  it("rejects unowned and practice entries before creating new queue records", async () => {
    await purgeAllSensitiveCaches();
    const input = { action_type:"expense" as const, expected_record_version: 1, preview_hash: "a".repeat(64), payload:{amount_inr:"5.00"} };
    for (const owner_id of [undefined, "", "guest", LEGACY_UNOWNED_OWNER_ID, "@practice:owner"]) {
      await expect(enqueueOfflineOperation({...input, owner_id})).rejects.toThrow();
    }
    expect(await getPendingOperationCount()).toBe(0);
  });

  it("upgrades v1 IndexedDB to v2 isolating legacy unowned records from signed-in owners", async () => {
    await purgeAllSensitiveCaches();
    const v1 = await openDB(OFFLINE_DB_NAME, 1, {
      upgrade(db) {
        const s = db.createObjectStore("pending_operations", { keyPath: "operation_id" });
        s.createIndex("by-status", "status");
        db.createObjectStore("drafts", { keyPath: "draft_id" });
      },
    });
    await v1.put("pending_operations", {
      operation_id: "op_legacy_1",
      action_type: "expense",
      expected_record_version: 1,
      preview_hash: "b".repeat(64),
      payload: { amount_inr: "50.00" },
      client_created_at: new Date().toISOString(),
      status: "pending",
    });
    v1.close();
    resetOfflineDbHandle();

    const all = await listPendingOperations();
    expect(all[0]?.owner_id).toBe(LEGACY_UNOWNED_OWNER_ID);
    expect(await listPendingOperations("founder_a")).toEqual([]);
  });

  it("enforces atomic claim lease preventing duplicate multi-tab dispatch and pre-checks expires_at (B4)", async () => {
    await purgeAllSensitiveCaches();
    const now = Date.now();
    await enqueueOfflineOperation({
      operation_id: "op_fresh",
      owner_id: "founder_a",
      action_type: "expense",
      expected_record_version: 1,
      preview_hash: "c".repeat(64),
      expires_at: new Date(now + 60_000).toISOString(),
      payload: { amount_inr: "120.00", item: "milk" },
    });
    await enqueueOfflineOperation({
      operation_id: "op_expired",
      owner_id: "founder_a",
      action_type: "expense",
      expected_record_version: 1,
      preview_hash: "d".repeat(64),
      expires_at: new Date(now - 5_000).toISOString(),
      payload: { amount_inr: "80.00", item: "sugar" },
    });

    // Tab 1 claims fresh & marks expired as needs_review
    const tab1 = await claimPendingOperations("founder_a", "tab_1", now);
    expect(tab1.claimed.map((o) => o.operation_id)).toEqual(["op_fresh"]);
    expect(tab1.expiredCount).toBe(1);

    // Tab 2 cannot double-claim op_fresh while lease is active
    const tab2 = await claimPendingOperations("founder_a", "tab_2", now + 1000);
    expect(tab2.claimed).toEqual([]);

    const ops = await listPendingOperations("founder_a");
    const expired = ops.find((o) => o.operation_id === "op_expired");
    expect(expired?.status).toBe("needs_review");
    expect(expired?.reason).toBe("preview_expired");
  });

  it("counts exact partial batch acknowledgements and holds weak legacy B1 reads without receipts", async () => {
    await purgeAllSensitiveCaches();
    const future = new Date(Date.now() + 600_000).toISOString();
    await enqueueOfflineOperation({
      operation_id: "op_ok",
      owner_id: "founder_a",
      action_type: "expense",
      expected_record_version: 1,
      preview_hash: "1".repeat(64),
      expires_at: future,
      payload: { amount_inr: "120.00", item: "milk" },
    });
    await enqueueOfflineOperation({
      operation_id: "op_b4_exp",
      owner_id: "founder_a",
      action_type: "expense",
      expected_record_version: 1,
      preview_hash: "2".repeat(64),
      expires_at: future,
      payload: { amount_inr: "90.00", item: "tea" },
    });

    vi.spyOn(apiClient, "syncOfflineBatch").mockResolvedValue({
      batch_rolled_back: false,
      results: [
        { operation_id: "op_ok", status: "committed", reason: null },
        { operation_id: "op_b4_exp", status: "rejected", reason: "preview_expired" },
      ],
    });
    vi.spyOn(apiClient, "getOperationStatus").mockImplementation(async (opId) => {
      if (opId === "op_ok") {
        return {
          operation_id: "op_ok",
          transaction_id: "txn-ok-1",
          action_type: "expense",
          amount_inr: "120.00",
          note: "milk",
          status: "committed",
          reversal_txn_id: null,
        };
      }
      if (opId === "op_rev") {
        return {
          operation_id: "op_rev",
          transaction_id: "txn-rev-orig",
          action_type: "expense",
          amount_inr: "150.00",
          note: "milk",
          status: "reversed",
          reversal_txn_id: "txn-rev-linked",
        };
      }
      throw new ApiError("Not found", 404, "OPERATION_NOT_FOUND");
    });

    const flush = await flushPendingOperations("tok_a", "founder_a");
    expect(flush.syncedCount).toBe(1);
    expect(flush.needsReviewCount).toBe(1);
    expect(await getLatestVerifiedReceipt("founder_a")).toBeNull();

    // Weak reversal and 404 reads both leave the exact entry unresolved
    await enqueueOfflineOperation({
      operation_id: "op_rev",
      owner_id: "founder_a",
      action_type: "expense",
      expected_record_version: 1,
      preview_hash: "3".repeat(64),
      status: "unknown",
      payload: { amount_inr: "150.00", item: "milk" },
    });
    await enqueueOfflineOperation({
      operation_id: "op_404",
      owner_id: "founder_a",
      action_type: "expense",
      expected_record_version: 1,
      preview_hash: "4".repeat(64),
      status: "unknown",
      payload: { amount_inr: "200.00", item: "oil" },
    });

    const r1 = await reconcileOperation("op_rev", "tok_a", "founder_a");
    expect(r1.outcome).toBe("error");
    expect(r1.receipt).toBeUndefined();

    const r2 = await reconcileOperation("op_404", "tok_a", "founder_a");
    expect(r2.outcome).toBe("error");
    const remaining = await listPendingOperations("founder_a");
    expect(remaining.find((o) => o.operation_id === "op_404")?.status).toBe("needs_review");
    expect(remaining.find((o) => o.operation_id === "op_rev")?.status).toBe("needs_review");
    expect(remaining.find((o) => o.operation_id === "op_ok")).toBeUndefined();
    expect(await getLatestVerifiedReceipt("founder_a")).toBeNull();
  });
});
