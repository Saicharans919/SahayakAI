import { Eye, EyeOff, Lock, LogOut, Unlock } from "lucide-react";
import { useState, type FormEvent } from "react";

import { apiClient } from "../api/client";
import { formatApiError } from "../api/requestPolicy";
import type { Language, TranslationBundle } from "../i18n";
import { purgeAllSensitiveCaches } from "../offline/cachePurge";

interface PrivacyLockProps {
  t: TranslationBundle;
  language?: Language;
  hideAmounts: boolean;
  locked: boolean;
  authToken?: string | null;
  hasPin?: boolean;
  onToggleHideAmounts: () => void;
  onToggleLock: () => void;
  onLogoutPurged: () => void | Promise<void>;
}

export function PrivacyLock({
  t,
  language = "en",
  hideAmounts,
  locked,
  authToken = null,
  hasPin = false,
  onToggleHideAmounts,
  onToggleLock,
  onLogoutPurged,
}: PrivacyLockProps) {
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleLogoutPurge() {
    if (onLogoutPurged) {
      await onLogoutPurged();
      return;
    }
    await purgeAllSensitiveCaches();
  }

  async function handlePinUnlock(e: FormEvent) {
    e.preventDefault();
    if (!authToken || !hasPin) {
      onToggleLock();
      return;
    }
    setBusy(true);
    setPinError(null);
    try {
      const res = await apiClient.verifyPin(pin, authToken);
      if (res.verified) {
        setPin("");
        onToggleLock();
      } else {
        setPinError(t.preferences.pinWrongNotice);
      }
    } catch (err) {
      setPinError(formatApiError(err, language));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Shared phone privacy controls"
      className="flex flex-col gap-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          data-testid="privacy-toggle-hide"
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
          data-testid="privacy-toggle-lock"
          onClick={() => {
            if (locked && authToken && hasPin) {
              return;
            }
            onToggleLock();
          }}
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
          data-testid="privacy-logout-purge"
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
          className="space-y-3 rounded-xl border-2 border-primary bg-primarySoft p-4 text-ink"
        >
          <div>
            <p className="text-base font-extrabold">{t.privacy.lockOverlayTitle}</p>
            <p className="text-sm font-medium text-inkMuted">{t.privacyLockedNotice}</p>
          </div>

          {authToken && hasPin ? (
            <form onSubmit={(e) => void handlePinUnlock(e)} className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  data-testid="pin-unlock-input"
                  aria-label={t.preferences.pinVerifyLabel}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder={t.preferences.pinVerifyLabel}
                  className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-borderSubtle bg-surfaceRaised px-3.5 py-2 text-base font-bold tabular-nums text-ink"
                />
                <button
                  type="submit"
                  disabled={busy}
                  data-testid="pin-unlock-submit"
                  className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk disabled:opacity-50"
                >
                  {t.preferences.pinUnlockBtn}
                </button>
              </div>
              {pinError && (
                <p role="alert" data-testid="pin-unlock-error" className="text-sm font-bold text-dangerInk">
                  {pinError}
                </p>
              )}
            </form>
          ) : (
            <button
              type="button"
              data-testid="guest-unlock-btn"
              onClick={onToggleLock}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-base font-bold text-primaryInk"
            >
              <Unlock className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t.privacy.unlockGuestBtn}</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
