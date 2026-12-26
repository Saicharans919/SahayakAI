import { openDB } from "idb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../api/client";
import { EMPTY_COFOUNDER_STATE, loadCoFounderState, saveCoFounderState } from "../app/coFounderStore";
import { purgeAllSensitiveCaches } from "../offline/cachePurge";
import { getLatestVerifiedReceipt, listLocalDrafts, OFFLINE_DB_NAME, saveLocalDraft } from "../offline/db";
import {
  claimPendingOperations, CLAIM_LEASE_MS, enqueueOfflineOperation, flushPendingOperations,
  listPendingOperations, reconcileOperation, setOfflineSyncOwner,
} from "../offline/syncWorker";

const A = "owner_a";
const B = "owner_b";
const future = () => new Date(Date.now() + 90_000).toISOString();

const input = (id = "op_sample") => ({
  operation_id: id, owner_id: A, action_id: "act_sample", action_type: "expense" as const,
  expected_record_version: 2, preview_hash: "a".repeat(64), expires_at: future(),
  payload: { amount_inr: "12.50", item: "rice", items: [{ item: "rice" }] },
});

const verified = {
  operation_id: "op_sample", transaction_id: "txn_1", action_type: "expense" as const,
  amount_inr: "12.50", status: "committed" as const,
};

describe("V2 Offline privacy and owner-scoped atomic replay", () => {
  beforeEach(async () => {
    await purgeAllSensitiveCaches();
    setOfflineSyncOwner(A);
  });
  afterEach(() => {
    setOfflineSyncOwner(null);
    vi.restoreAllMocks();
  });

  it("retains structured approved values only, never raw utterance or payment receipt", async () => {
    const entry = await enqueueOfflineOperation({ ...input(), payload: { ...input().payload,
      note: "raw utterance from the recorder", authorization: "token", receipt: "raw sms",
      attachments: [new Uint8Array([1, 2])], pincode: "500020", hiddenId: "some id",
      counterparty_label: "१२३४ ५६७८ ९०१२",
    } });
    expect(entry.payload).toEqual(input().payload);
    expect(JSON.stringify(await listPendingOperations(A))).not.toContain("raw utterance");
    expect(await listPendingOperations(B)).toEqual([]);
    await expect(enqueueOfflineOperation({ ...input(), owner_id: "@practice:owner_a" })).rejects.toThrow();

    const unsafe = await enqueueOfflineOperation({ ...input("op_unsafe"),
      payload: { amount_inr: "12.50", items: [{ item: "rice", audio: "private" }] },
    });
    expect(unsafe.status).toBe("needs_review");
    expect(unsafe.payload).toEqual({ amount_inr: "12.50" });
  });

  it("keeps the current lease for a retry with the same ID and rejects cross-owner replacement", async () => {
    await enqueueOfflineOperation(input());
    const { claimed } = await claimPendingOperations(A, "first");
    expect(claimed[0]?.claim_id).toBe("first");
    expect((await enqueueOfflineOperation(input())).claim_id).toBe("first");
    await expect(enqueueOfflineOperation({ ...input(), payload: { amount_inr: "99.00" } })).rejects.toThrow();
    setOfflineSyncOwner(B);
    await expect(enqueueOfflineOperation({ ...input(), owner_id: B })).rejects.toThrow();
    expect((await listPendingOperations(A))[0]?.status).toBe("syncing");
  });

  it("moves interrupted leases to unknown without resending them", async () => {
    const now = Date.now();
    await enqueueOfflineOperation(input());
    await claimPendingOperations(A, "first", now);
    const second = await claimPendingOperations(A, "other", now + CLAIM_LEASE_MS + 1);
    expect(second.claimed).toEqual([]);
    expect((await listPendingOperations(A))[0]?.status).toBe("unknown");
    const batch = vi.spyOn(apiClient, "syncOfflineBatch");
    expect((await flushPendingOperations("test", A)).unknownCount).toBe(1);
    expect(batch).not.toHaveBeenCalled();
  });

  it("sends one stable mutation across concurrent reconnects; holds an unproven lost acknowledgement", async () => {
    await enqueueOfflineOperation(input());
    const batch = vi.spyOn(apiClient, "syncOfflineBatch").mockRejectedValue(new Error("lost response"));
    const a = flushPendingOperations("test", A);
    const b = flushPendingOperations("test", A);
    expect(a).toBe(b);
    expect((await a).unknownCount).toBe(1);
    await flushPendingOperations("test", A);
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0]?.[0].operations[0]?.operation_id).toBe("op_sample");
    vi.spyOn(apiClient, "getOperationStatus").mockResolvedValue({ ...verified, note: "receipt text" });
    expect((await reconcileOperation("op_sample", "test", A)).outcome).toBe("error");
    expect(await getLatestVerifiedReceipt(A)).toBeNull();
    expect((await listPendingOperations(A))[0]).toMatchObject({operation_id:"op_sample",status:"needs_review",reason:"offline_status_needs_review"});
    await flushPendingOperations("test", A);
    expect(batch).toHaveBeenCalledTimes(1);
  });

  it("does not recreate a receipt or retry an operation after lock while an acknowledgment is in flight", async () => {
    await enqueueOfflineOperation(input());
    let reply!: (data: Awaited<ReturnType<typeof apiClient.syncOfflineBatch>>) => void;
    let batchStarted!: (signal: AbortSignal) => void;
    const started = new Promise<AbortSignal>(resolve => { batchStarted = resolve; });
    const batch = vi.spyOn(apiClient, "syncOfflineBatch").mockImplementation((_request, _token, signal) => {
      batchStarted(signal!);
      return new Promise(resolve => { reply = resolve; });
    });
    const result = flushPendingOperations("test", A);
    const signal = await started;
    setOfflineSyncOwner(null);
    expect(signal.aborted).toBe(true);
    reply({ batch_rolled_back: false, results: [{ operation_id: "op_sample", status: "committed" }] });
    await result;
    expect(await getLatestVerifiedReceipt(A)).toBeNull();
    expect((await listPendingOperations(A))[0]?.status).toBe("unknown");
    setOfflineSyncOwner(B);
    await flushPendingOperations("test", A);
    expect(batch).toHaveBeenCalledTimes(1);
  });

  it("does not accept an authoritative status response for a different amount or operation", async () => {
    await enqueueOfflineOperation({ ...input(), status: "unknown" });
    vi.spyOn(apiClient, "getOperationStatus").mockResolvedValue({
      ...verified, amount_inr: "125.00",
    });
    expect((await reconcileOperation("op_sample", "test", A)).outcome).toBe("error");
    expect(await getLatestVerifiedReceipt(A)).toBeNull();
    expect((await listPendingOperations(A))[0]).toMatchObject({status:"needs_review",reason:"offline_status_needs_review"});
  });

  it("strips legacy v2 unsafe fields while keeping the accepted amount, owner and id", async () => {
    await purgeAllSensitiveCaches();
    const v2 = await openDB(OFFLINE_DB_NAME, 2, {
      upgrade(db) {
        const ops = db.createObjectStore("pending_operations", { keyPath: "operation_id" });
        ops.createIndex("by-owner", "owner_id"); ops.createIndex("by-status", "status");
        ops.createIndex("by-owner-status", ["owner_id", "status"]);
        db.createObjectStore("drafts", { keyPath: "draft_id" }).createIndex("by-owner", "owner_id");
        const receipts = db.createObjectStore("receipts", { keyPath: "operation_id" });
        receipts.createIndex("by-owner", "owner_id"); receipts.createIndex("by-recorded-at", "recorded_at");
      },
    });
    const raw = input("old_op");
    await v2.put("pending_operations", { ...raw, status: "pending",
      payload: { ...raw.payload, rawText: "private legacy text", note: "private note" } });
    v2.close();
    const row = (await listPendingOperations(A))[0];
    expect(row).toMatchObject({ operation_id: "old_op", payload: raw.payload, status: "pending" });
    expect(await listPendingOperations(B)).toEqual([]);
  });

  it("keeps durable editor drafts structured, allows no practice drafts or late-owner writes", async () => {
    const row = { draft_id: "a:entry", owner_id: A, revision: 3, flow: "entries", updated_at: "now",
      payload: { draftId: "drf_test", kind: "expense", item: "rice", amountInr: "12.50",
        note: "raw speech", transcript: "raw transcript",
      },
    };
    await saveLocalDraft(row, () => false);
    await saveLocalDraft({ ...row, draft_id: "p", owner_id: "@practice:owner_a" });
    expect(await listLocalDrafts(A)).toEqual([]);
    expect(await listLocalDrafts("@practice:owner_a")).toEqual([]);
    await saveLocalDraft(row);
    const [draft] = await listLocalDrafts(A);
    expect(draft?.payload).toMatchObject({ kind: "expense", amountInr: "12.50", item: "rice", note: "" });
    expect(JSON.stringify(draft)).not.toContain("raw");
  });

  it("isolates Co-Founder practice and owner storage, and omits old private note data", () => {
    saveCoFounderState({ ...EMPTY_COFOUNDER_STATE, pincode: "500020", entries: [{
      id: "local_entry", actionType: "expense", note: "private note", localizedActionLabel: "Expense",
      amountInr: 12.5, persistedRemotely: false, item: "rice", approvedAt: "now",
    }] }, A);
    saveCoFounderState({ ...EMPTY_COFOUNDER_STATE, pincode: "271831" }, "@practice:owner_a");
    expect(loadCoFounderState(A).pincode).toBe("500020");
    expect(loadCoFounderState(A).entries[0]?.note).toBe("");
    expect(loadCoFounderState(B)).toEqual(EMPTY_COFOUNDER_STATE);
    expect(loadCoFounderState("@practice:owner_a").pincode).toBe("271831");
  });
});
