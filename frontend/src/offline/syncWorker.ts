import { apiClient, type OfflineSyncBatchResponse } from "../api/client";
import { getOfflineDb, type PendingOperationRecord } from "./db";
import { generateOperationId } from "./operationId";

export async function enqueueOfflineOperation(
  input: Omit<PendingOperationRecord, "operation_id" | "client_created_at" | "status"> & {
    operation_id?: string;
  },
): Promise<PendingOperationRecord> {
  const db = await getOfflineDb();
  const record: PendingOperationRecord = {
    operation_id: input.operation_id ?? generateOperationId(),
    action_type: input.action_type,
    expected_record_version: input.expected_record_version,
    preview_hash: input.preview_hash,
    payload: input.payload,
    client_created_at: new Date().toISOString(),
    status: "pending",
  };
  await db.put("pending_operations", record);
  return record;
}

export async function getPendingOperationCount(): Promise<number> {
  const db = await getOfflineDb();
  return db.count("pending_operations");
}

export async function listPendingOperations(): Promise<PendingOperationRecord[]> {
  const db = await getOfflineDb();
  return db.getAll("pending_operations");
}

export async function flushPendingOperations(token: string): Promise<{
  syncedCount: number;
  remainingCount: number;
  response?: OfflineSyncBatchResponse;
}> {
  const db = await getOfflineDb();
  const all = await db.getAll("pending_operations");
  if (all.length === 0) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  const response = await apiClient.syncOfflineBatch(
    {
      atomic_batch: false,
      operations: all.map((op) => ({
        operation_id: op.operation_id,
        action_type: op.action_type,
        expected_record_version: op.expected_record_version,
        preview_hash: op.preview_hash,
        expires_at: (op.payload.expires_at as string | undefined) ?? undefined,
        payload: op.payload,
        client_created_at: op.client_created_at,
      })),
    },
    token,
  );

  let syncedCount = 0;
  for (const res of response.results) {
    if (res.status === "committed" || res.status === "deduplicated") {
      await db.delete("pending_operations", res.operation_id);
      syncedCount += 1;
    } else {
      const existing = await db.get("pending_operations", res.operation_id);
      if (existing) {
        await db.put("pending_operations", { ...existing, status: "rejected" });
      }
    }
  }
  const remainingCount = await db.count("pending_operations");
  return { syncedCount, remainingCount, response };
}
