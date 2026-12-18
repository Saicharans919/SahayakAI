import { describe, expect, it } from "vitest";

import { purgeAllSensitiveCaches } from "../offline/cachePurge";
import { generateOperationId } from "../offline/operationId";
import {
  enqueueOfflineOperation,
  getPendingOperationCount,
  listPendingOperations,
} from "../offline/syncWorker";

describe("IndexedDB Offline Queue & Shared-Phone Cache Purge", () => {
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
      action_type: "expense",
      expected_record_version: 1,
      preview_hash: "a".repeat(64),
      payload: { amount_inr: "600.00", item: "vegetables" },
    });

    expect(await getPendingOperationCount()).toBe(1);
    const items = await listPendingOperations();
    expect(items[0]?.operation_id).toBe(op.operation_id);

    await purgeAllSensitiveCaches();
    expect(window.localStorage.length).toBe(0);
    expect(await getPendingOperationCount()).toBe(0);
  });
});
