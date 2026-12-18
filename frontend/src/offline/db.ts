import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export const OFFLINE_DB_NAME = "sahayakai_offline_v1";
export const OFFLINE_DB_VERSION = 2;
export const LEGACY_UNOWNED_OWNER_ID = "__legacy_unowned__";
export const SYNC_UPDATED_EVENT = "sahayak-sync-updated";

export type PendingOperationActionType =
  | "sale"
  | "expense"
  | "advance"
  | "owner_draw"
  | "order_cancel"
  | "udhaar_sale";

export type PendingOperationStatus =
  | "pending"
  | "syncing"
  | "unknown"
  | "needs_review"
  | "rejected";

export interface PendingOperationRecord {
  operation_id: string;
  owner_id: string;
  action_id: string;
  action_type: PendingOperationActionType;
  expected_record_version: number;
  preview_hash: string;
  expires_at: string | null;
  payload: Record<string, unknown>;
  client_created_at: string;
  updated_at: string;
  status: PendingOperationStatus;
  reason?: string | null;
  claim_id?: string | null;
  claimed_at?: number | null;
}

export interface LocalDraftRecord {
  draft_id: string;
  owner_id: string;
  flow: string;
  revision: number;
  payload: Record<string, unknown>;
  updated_at: string;
}

export interface VerifiedReceiptRecord {
  operation_id: string;
  owner_id: string;
  transaction_id: string;
  action_type: PendingOperationActionType;
  amount_inr: string;
  item: string;
  note: string;
  status: "committed" | "reversed";
  reversal_txn_id?: string | null;
  warning_text?: string | null;
  recorded_at: string;
}

interface SahayakOfflineSchema extends DBSchema {
  pending_operations: {
    key: string;
    value: PendingOperationRecord;
    indexes: {
      "by-status": string;
      "by-owner": string;
      "by-owner-status": [string, string];
    };
  };
  drafts: {
    key: string;
    value: LocalDraftRecord;
    indexes: {
      "by-owner": string;
    };
  };
  receipts: {
    key: string;
    value: VerifiedReceiptRecord;
    indexes: {
      "by-owner": string;
      "by-recorded-at": string;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<SahayakOfflineSchema>> | null = null;

export function emitSyncUpdated(): void {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new CustomEvent(SYNC_UPDATED_EVENT));
  }
}

export function getOfflineDb(): Promise<IDBPDatabase<SahayakOfflineSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<SahayakOfflineSchema>(OFFLINE_DB_NAME, OFFLINE_DB_VERSION, {
      async upgrade(db, oldVersion, _newVersion, tx) {
        // Ensure v1 stores exist for fresh installs
        if (oldVersion < 1) {
          const opsStore = db.createObjectStore("pending_operations", {
            keyPath: "operation_id",
          });
          opsStore.createIndex("by-status", "status");
          opsStore.createIndex("by-owner", "owner_id");
          opsStore.createIndex("by-owner-status", ["owner_id", "status"]);

          const draftsStore = db.createObjectStore("drafts", { keyPath: "draft_id" });
          draftsStore.createIndex("by-owner", "owner_id");

          const receiptsStore = db.createObjectStore("receipts", {
            keyPath: "operation_id",
          });
          receiptsStore.createIndex("by-owner", "owner_id");
          receiptsStore.createIndex("by-recorded-at", "recorded_at");
          return;
        }

        // Upgrade v1 -> v2: isolate unowned legacy records, add owner indexes & receipts store
        if (oldVersion < 2) {
          const opsStore = tx.objectStore("pending_operations");
          if (!opsStore.indexNames.contains("by-owner")) {
            opsStore.createIndex("by-owner", "owner_id");
          }
          if (!opsStore.indexNames.contains("by-owner-status")) {
            opsStore.createIndex("by-owner-status", ["owner_id", "status"]);
          }

          let opCursor = await opsStore.openCursor();
          while (opCursor) {
            const raw = opCursor.value as Partial<PendingOperationRecord>;
            const migrated: PendingOperationRecord = {
              operation_id: String(raw.operation_id ?? opCursor.key),
              owner_id: raw.owner_id ? String(raw.owner_id) : LEGACY_UNOWNED_OWNER_ID,
              action_id:
                raw.action_id ??
                (typeof raw.payload?.action_id === "string"
                  ? raw.payload.action_id
                  : String(raw.operation_id ?? opCursor.key)),
              action_type: (raw.action_type ?? "expense") as PendingOperationActionType,
              expected_record_version: Number(raw.expected_record_version ?? 1),
              preview_hash: String(raw.preview_hash ?? ""),
              expires_at:
                raw.expires_at ??
                (typeof raw.payload?.expires_at === "string" ? raw.payload.expires_at : null),
              payload: raw.payload ?? {},
              client_created_at: raw.client_created_at ?? new Date().toISOString(),
              updated_at: raw.updated_at ?? raw.client_created_at ?? new Date().toISOString(),
              status: (raw.status ?? "pending") as PendingOperationStatus,
              reason: raw.reason ?? null,
              claim_id: raw.claim_id ?? null,
              claimed_at: raw.claimed_at ?? null,
            };
            await opCursor.update(migrated);
            opCursor = await opCursor.continue();
          }

          const draftsStore = tx.objectStore("drafts");
          if (!draftsStore.indexNames.contains("by-owner")) {
            draftsStore.createIndex("by-owner", "owner_id");
          }

          let draftCursor = await draftsStore.openCursor();
          while (draftCursor) {
            const raw = draftCursor.value as Partial<LocalDraftRecord>;
            const migrated: LocalDraftRecord = {
              draft_id: String(raw.draft_id ?? draftCursor.key),
              owner_id: raw.owner_id ? String(raw.owner_id) : LEGACY_UNOWNED_OWNER_ID,
              flow: raw.flow ?? "entries",
              revision: Number(raw.revision ?? 1),
              payload: raw.payload ?? {},
              updated_at: raw.updated_at ?? new Date().toISOString(),
            };
            await draftCursor.update(migrated);
            draftCursor = await draftCursor.continue();
          }

          if (!db.objectStoreNames.contains("receipts")) {
            const receiptsStore = db.createObjectStore("receipts", {
              keyPath: "operation_id",
            });
            receiptsStore.createIndex("by-owner", "owner_id");
            receiptsStore.createIndex("by-recorded-at", "recorded_at");
          }
        }
      },
    });
  }
  return dbPromise;
}

export function resetOfflineDbHandle(): void {
  dbPromise = null;
}

export async function saveLocalDraft(record: LocalDraftRecord): Promise<void> {
  const db = await getOfflineDb();
  await db.put("drafts", record);
}

export async function listLocalDrafts(ownerId: string): Promise<LocalDraftRecord[]> {
  const db = await getOfflineDb();
  return db.getAllFromIndex("drafts", "by-owner", ownerId);
}

export async function deleteLocalDraft(draftId: string): Promise<void> {
  const db = await getOfflineDb();
  await db.delete("drafts", draftId);
}

export async function saveVerifiedReceipt(record: VerifiedReceiptRecord): Promise<void> {
  const db = await getOfflineDb();
  await db.put("receipts", record);
  emitSyncUpdated();
}

export async function listVerifiedReceipts(ownerId: string): Promise<VerifiedReceiptRecord[]> {
  const db = await getOfflineDb();
  const rows = await db.getAllFromIndex("receipts", "by-owner", ownerId);
  return rows.sort((a, b) => (b.recorded_at > a.recorded_at ? 1 : b.recorded_at < a.recorded_at ? -1 : 0));
}

export async function getLatestVerifiedReceipt(
  ownerId: string,
): Promise<VerifiedReceiptRecord | null> {
  const rows = await listVerifiedReceipts(ownerId);
  return rows[0] ?? null;
}

export async function markStoredReceiptReversed(
  operationId: string,
  reversalTxnId: string,
): Promise<void> {
  const db = await getOfflineDb();
  const existing = await db.get("receipts", operationId);
  if (!existing) return;
  await db.put("receipts", {
    ...existing,
    status: "reversed",
    reversal_txn_id: reversalTxnId,
  });
  emitSyncUpdated();
}
