import { Eye, EyeOff, Lock, LogOut, Shield, Unlock } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { apiClient } from "../api/client";
import { formatApiError } from "../api/requestPolicy";
import type { Language, TranslationBundle } from "../i18n";
import { purgeAllSensitiveCaches } from "../offline/cachePurge";
import { BrandMark } from "./BrandMark";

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

/**
 * Full-screen shared-phone PIN lock gate.
 * Mounted exclusively when session.phase === "locked" so header, nav, and modals are completely hidden.
 */
export function PinLockGate({
  t,
  language = "en",
  authToken = null,
  hasPin = false,
  onUnlock,
  onLogoutPurged,
}: {
  t: TranslationBundle;
  language?: Language;
  authToken?: string | null;
  hasPin?: boolean;
  onUnlock: () => void;
  onLogoutPurged: () => void | Promise<void>;
}) {
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const visit = useMemo(() => ({}), [authToken, hasPin]);
  const live = useRef<object | null>(null);
  const request = useRef<AbortController | null>(null);
  const signingOut = useRef(false);
  useLayoutEffect(() => {
    live.current = visit;
    signingOut.current = false;
    setBusy(false);
    setPin("");
    setPinError(null);
    return () => {
      live.current = null;
      request.current?.abort();
      request.current = null;
    };
  }, [visit]);
  const current = () => live.current === visit;

  async function handlePinUnlock(e: FormEvent) {
    e.preventDefault();
    // A signed-in account has no passwordless unlock, even without a PIN.
    if (!current() || !authToken || !hasPin || request.current || signingOut.current) return;
    const pending = new AbortController();
    request.current = pending;
    setBusy(true);
    setPinError(null);
    try {
      const res = await apiClient.verifyPin(pin, authToken, pending.signal);
      if (!current() || pending.signal.aborted || signingOut.current) return;
      if (res.verified) {
        setPin("");
        onUnlock();
      } else {
        setPinError(t.preferences.pinWrongNotice);
      }
    } catch (err) {
      if (current() && !pending.signal.aborted && !signingOut.current) {
        setPinError(formatApiError(err, language));
      }
    } finally {
      if (request.current === pending) request.current = null;
      if (current() && !signingOut.current) setBusy(false);
    }
  }

  async function handleLockLogout() {
    if (!current() || signingOut.current) return;
    signingOut.current = true;
    request.current?.abort();
    request.current = null;
    setBusy(true);
    setPin("");
    try {
      await onLogoutPurged();
      // An already-guest session may legitimately remain locked with the
      // same props after clearing. It is still eligible for guest unlock.
      if (!authToken && current()) {
        signingOut.current = false;
        setBusy(false);
      }
    } catch {
      if (current()) setPinError(t.founderHelp.clearDeviceFailed);
      signingOut.current = false;
      if (current()) setBusy(false);
    }
  }

  return (
    <div
      role="alert"
      data-testid="privacy-lock-banner"
      className="flex min-h-dvh w-full items-center justify-center bg-canvas px-4 py-8 text-ink"
    >
      <div className="w-full max-w-[420px] space-y-5 rounded-3xl border-2 border-borderStrong bg-surfaceRaised p-6">
        <div className="flex items-center gap-3">
          <BrandMark size="md" />
          <div>
            <h1 className="text-xl font-extrabold text-ink">{t.privacy.lockOverlayTitle}</h1>
            <p className="text-sm font-medium text-inkMuted">
              {authToken && !hasPin ? t.founderHelp.pinRequired : t.privacyLockedNotice}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-2xl border border-primary bg-primarySoft px-4 py-3 text-sm font-semibold text-primary">
          <Shield className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{t.appTitle}</span>
        </div>

        {authToken && hasPin ? (
          <form onSubmit={(e) => void handlePinUnlock(e)} className="space-y-3">
            <label className="block space-y-1.5 text-sm font-bold text-ink">
              <span>{t.preferences.pinVerifyLabel}</span>
              <input
                type="password"
                inputMode="numeric"
                required
                maxLength={6}
                autoFocus
                data-testid="pin-unlock-input"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="••••"
                className="min-h-[52px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-3 text-xl font-bold tabular-nums tracking-widest text-ink"
              />
            </label>

            {pinError && (
              <p role="alert" data-testid="pin-unlock-error" className="text-sm font-bold text-dangerInk">
                {pinError}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              data-testid="pin-unlock-submit"
              className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk hover:bg-primaryHover disabled:opacity-50"
            >
              <Unlock className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t.preferences.pinUnlockBtn}</span>
            </button>
          </form>
        ) : !authToken ? (
          <button
            type="button"
            data-testid="guest-unlock-btn"
            disabled={busy}
            onClick={() => { if (current() && !authToken && !signingOut.current) onUnlock(); }}
            className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk hover:bg-primaryHover"
          >
            <Unlock className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{t.privacy.unlockGuestBtn}</span>
          </button>
        ) : null}
        {!hasPin && pinError && <p role="alert">{pinError}</p>}

        <button
          type="button"
          data-testid="privacy-logout-purge"
          onClick={() => void handleLockLogout()}
          disabled={signingOut.current}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-danger bg-dangerSoft px-4 py-2.5 text-sm font-bold text-dangerInk"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.privacyLogoutPurge}</span>
        </button>
      </div>
    </div>
  );
}

/**
 * Compact Privacy controls card shown strictly inside Settings (PreferencesScreen),
 * never repeated at the bottom of content pages.
 */
export function PrivacyLock({
  t,
  hideAmounts,
  locked,
  onToggleHideAmounts,
  onToggleLock,
  onLogoutPurged,
}: PrivacyLockProps) {
  async function handleLogoutPurge() {
    if (onLogoutPurged) {
      await onLogoutPurged();
      return;
    }
    await purgeAllSensitiveCaches();
  }

  return (
    <section
      aria-label={t.preferences.title}
      className="flex flex-col gap-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          data-testid="privacy-toggle-hide"
          onClick={onToggleHideAmounts}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink transition-colors hover:border-primary"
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
          onClick={onToggleLock}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink transition-colors hover:border-primary"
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
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-danger bg-dangerSoft px-4 py-2.5 text-sm font-bold text-dangerInk"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.privacyLogoutPurge}</span>
        </button>
      </div>
    </section>
  );
}
