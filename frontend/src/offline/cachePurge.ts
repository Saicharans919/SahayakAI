import { deleteDB } from "idb";

import { OFFLINE_DB_NAME, resetOfflineDbHandle } from "./db";
import { abortOfflineQueueWork } from "./syncWorker";

export const SAHAYAK_LOGOUT_SIGNAL_KEY = "sahayak_logout_signal";

/**
 * Shared-phone logout hygiene: purges all local sensitive queues, drafts,
 * web storage keys, and PWA runtime caches, and notifies other tabs.
 */
export async function purgeAllSensitiveCaches(options: { requireComplete?: boolean } = {}): Promise<void> {
  abortOfflineQueueWork();
  let incomplete = false;
  // Remove the token explicitly before any storage await. A sibling tab
  // listens for a credential-removal storage event, not just a clear event.
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem("sahayak_auth_token");
      window.localStorage.setItem(SAHAYAK_LOGOUT_SIGNAL_KEY, String(Date.now()));
    } catch { incomplete = true; }
    try { window.localStorage.clear(); } catch { incomplete = true; }
    try { window.sessionStorage.clear(); } catch { incomplete = true; }
  }

  // Deleting the DB triggers each existing app connection's blocking handler
  // to close itself. Do not open (and potentially create) it just to clear it.
  const clearDb = async () => {
    try {
      await deleteDB(OFFLINE_DB_NAME);
      resetOfflineDbHandle();
    } catch { incomplete = true; }
  };
  const clearCaches = async () => {
    try {
      if (typeof window !== "undefined" && "caches" in window && window.caches) {
        const names = await window.caches.keys();
        await Promise.all(names.map((name) => window.caches.delete(name)));
        if ((await window.caches.keys()).length !== 0) incomplete = true;
      }
    } catch { incomplete = true; }
  };
  const work = Promise.all([clearDb(), clearCaches()]);
  // A foreign open IDB connection can delay deletion. The crash screen
  // must stay closed to the account rather than remount with unpurged data.
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    if (options.requireComplete) {
      await Promise.race([
        work,
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error("Device cleanup not confirmed")), 5_000);
        }),
      ]);
      if (incomplete) throw new Error("Device cleanup not confirmed");
    } else {
      await work;
    }
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}
