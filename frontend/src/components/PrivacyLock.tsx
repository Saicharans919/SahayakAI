import { Eye, EyeOff, Lock, LogOut, Unlock } from "lucide-react";

import type { TranslationBundle } from "../i18n";
import { purgeAllSensitiveCaches } from "../offline/cachePurge";

interface PrivacyLockProps {
  t: TranslationBundle;
  hideAmounts: boolean;
  locked: boolean;
  onToggleHideAmounts: () => void;
  onToggleLock: () => void;
  onLogoutPurged: () => void;
}

export function PrivacyLock({
  t,
  hideAmounts,
  locked,
  onToggleHideAmounts,
  onToggleLock,
  onLogoutPurged,
}: PrivacyLockProps) {
  async function handleLogoutPurge() {
    await purgeAllSensitiveCaches();
    onLogoutPurged();
  }

  return (
    <section
      aria-label="Shared phone privacy controls"
      className="flex flex-col gap-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          onClick={onToggleHideAmounts}
          className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle px-4 py-3 text-sm font-semibold text-ink transition-colors hover:border-primary"
        >
          {hideAmounts ? (
            <Eye className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          ) : (
            <EyeOff className="h-4 w-4 shrink-0 text-inkMuted" aria-hidden="true" />
          )}
          <span>{hideAmounts ? t.privacyShowAmounts : t.privacyHideAmounts}</span>
        </button>

        <button
          type="button"
          onClick={onToggleLock}
          className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle px-4 py-3 text-sm font-semibold text-ink transition-colors hover:border-primary"
        >
          {locked ? (
            <Unlock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          ) : (
            <Lock className="h-4 w-4 shrink-0 text-inkMuted" aria-hidden="true" />
          )}
          <span>{locked ? t.privacyUnlock : t.privacyLockNow}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleLogoutPurge()}
          className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-danger bg-dangerSoft px-4 py-3 text-sm font-bold text-dangerInk"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.privacyLogoutPurge}</span>
        </button>
      </div>

      {locked && (
        <div
          role="alert"
          data-testid="privacy-lock-banner"
          className="rounded-xl border border-primary bg-primarySoft p-4 text-base font-semibold text-ink"
        >
          {t.privacyLockedNotice}
        </div>
      )}
    </section>
  );
}
