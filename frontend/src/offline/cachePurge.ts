import { deleteDB } from "idb";

import { OFFLINE_DB_NAME, getOfflineDb, resetOfflineDbHandle } from "./db";

/**
 * Shared-phone logout hygiene: purges all local sensitive queues, drafts,
 * web storage keys, and PWA runtime caches so the next family member sees zero data.
 */
export async function purgeAllSensitiveCaches(): Promise<void> {
  try {
    const db = await getOfflineDb();
    db.close();
  } catch {
    // Ignore if DB was not initialized yet
  }
  resetOfflineDbHandle();

  try {
    await deleteDB(OFFLINE_DB_NAME);
  } catch {
    // Ignore deletion errors in restricted environments
  }

  if (typeof window !== "undefined") {
    try {
      window.localStorage.clear();
      window.sessionStorage.clear();
    } catch {
      // Ignore storage access restrictions
    }

    if ("caches" in window) {
      try {
        const names = await window.caches.keys();
        await Promise.all(names.map((name) => window.caches.delete(name)));
      } catch {
        // Ignore CacheStorage errors
      }
    }
  }
}
