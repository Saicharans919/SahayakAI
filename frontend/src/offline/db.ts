import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export const OFFLINE_DB_NAME = "sahayakai_offline_v1";
export const OFFLINE_DB_VERSION = 1;

export interface PendingOperationRecord {
  operation_id: string;
  action_type: "sale" | "expense" | "advance" | "owner_draw" | "order_cancel" | "udhaar_sale";
  expected_record_version: number;
  preview_hash: string;
  payload: Record<string, unknown>;
  client_created_at: string;
  status: "pending" | "syncing" | "rejected";
}

export interface LocalDraftRecord {
  draft_id: string;
  flow: string;
  payload: Record<string, unknown>;
  updated_at: string;
}

interface SahayakOfflineSchema extends DBSchema {
  pending_operations: {
    key: string;
    value: PendingOperationRecord;
    indexes: { "by-status": string };
  };
  drafts: {
    key: string;
    value: LocalDraftRecord;
  };
}

let dbPromise: Promise<IDBPDatabase<SahayakOfflineSchema>> | null = null;

export function getOfflineDb(): Promise<IDBPDatabase<SahayakOfflineSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<SahayakOfflineSchema>(OFFLINE_DB_NAME, OFFLINE_DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("pending_operations")) {
          const opsStore = db.createObjectStore("pending_operations", {
            keyPath: "operation_id",
          });
          opsStore.createIndex("by-status", "status");
        }
        if (!db.objectStoreNames.contains("drafts")) {
          db.createObjectStore("drafts", { keyPath: "draft_id" });
        }
      },
    });
  }
  return dbPromise;
}

export function resetOfflineDbHandle(): void {
  dbPromise = null;
}
