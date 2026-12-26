import { Clock, FlaskConical, Gauge, KeyRound, ShieldCheck, Volume2, VolumeX } from "lucide-react";
import { useState, type FormEvent } from "react";

import { apiClient, type ConsentRecordResponse } from "../api/client";
import { formatApiError } from "../api/requestPolicy";
import type { ThemeMode } from "../app/SessionProvider";
import { ActionButton } from "../components/ActionButton";
import { PrivacyLock } from "../components/PrivacyLock";
import { ScreenHeader } from "../components/ScreenHeader";
import { StatusNotice } from "../components/StatusNotice";
import type { Language, TranslationBundle } from "../i18n";

interface PreferencesScreenProps {
  t: TranslationBundle;
  language: Language;
  authToken: string | null;
  hasPin: boolean;
  hideAmounts: boolean;
  locked: boolean;
  theme: ThemeMode;
  silentMode: boolean;
  slowVoice: boolean;
  inactivityTimeoutSec: number;
  practiceMode: boolean;
  pendingSyncCount: number;
  consents: ConsentRecordResponse[];
  onSetTheme: (mode: ThemeMode) => void;
  onToggleSilentMode: () => void;
  onSetSlowVoice: (slow: boolean) => void;
  onToggleHideAmounts: () => void;
  onToggleLock: () => void;
  onLogoutPurged: () => void | Promise<void>;
  onTogglePracticeMode: () => void;
  onPinUpdated: () => void;
  onTimeoutUpdated: (sec: number) => void;
  onRefreshConsents: () => Promise<void>;
  onOpenAuth: () => void;
  onBack: () => void;
}

const CONSENT_PURPOSES = [
  { key: "voice_transcription" as const, labelKey: "consentVoice" as const },
  { key: "business_analytics" as const, labelKey: "consentAnalytics" as const },
  { key: "referral_sharing" as const, labelKey: "consentReferral" as const },
  { key: "document_processing" as const, labelKey: "consentDocuments" as const },
] as const;

/**
 * Consolidated More / Settings screen.
 * Houses Display Theme, Voice Speed (Normal 1.0x vs Slow 0.84x), Sound On/Off,
 * Practice Mode, Shared-Phone Privacy Lock/Exit, PIN Setup/Recovery, and DPDP Consents.
 */
export function PreferencesScreen({
  t,
  language,
  authToken,
  hasPin,
  hideAmounts,
  locked,
  theme,
  silentMode,
  slowVoice,
  inactivityTimeoutSec,
  practiceMode,
  pendingSyncCount,
  consents,
  onSetTheme,
  onToggleSilentMode,
  onSetSlowVoice,
  onToggleHideAmounts,
  onToggleLock,
  onLogoutPurged,
  onTogglePracticeMode,
  onPinUpdated,
  onTimeoutUpdated,
  onRefreshConsents,
  onOpenAuth,
  onBack,
}: PreferencesScreenProps) {
  const [pinInput, setPinInput] = useState("");
  const [recoverPassword, setRecoverPassword] = useState("");
  const [recoverPin, setRecoverPin] = useState("");
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSavePin(e: FormEvent) {
    e.preventDefault();
    if (!authToken) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiClient.setPin(pinInput, authToken);
      setPinInput("");
      onPinUpdated();
      setNotice({ tone: "success", text: t.preferences.pinSavedNotice });
    } catch (err) {
      setNotice({ tone: "danger", text: formatApiError(err, language) });
    } finally {
      setBusy(false);
    }
  }

  async function handleRecoverPin(e: FormEvent) {
    e.preventDefault();
    if (!authToken) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiClient.recoverPin({ password: recoverPassword, new_pin: recoverPin }, authToken);
      setRecoverPassword("");
      setRecoverPin("");
      onPinUpdated();
      setNotice({ tone: "success", text: t.preferences.pinRecoveredNotice });
    } catch (err) {
      setNotice({ tone: "danger", text: formatApiError(err, language) });
    } finally {
      setBusy(false);
    }
  }

  async function handleTimeoutChange(sec: number) {
    if (!authToken || practiceMode) {
      onTimeoutUpdated(sec);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await apiClient.updatePreferences({ inactivity_timeout_sec: sec }, authToken);
      onTimeoutUpdated(sec);
    } catch (err) {
      setNotice({ tone: "danger", text: formatApiError(err, language) });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleConsent(purpose: (typeof CONSENT_PURPOSES)[number]["key"]) {
    if (!authToken || practiceMode) return;
    const current = consents.find((c) => c.purpose === purpose);
    const nextAction = current?.status === "granted" ? "withdraw" : "grant";
    setBusy(true);
    setNotice(null);
    try {
      await apiClient.updateConsent(
        { purpose, action: nextAction, policy_version: "2025-11-13" },
        authToken,
      );
      await onRefreshConsents();
    } catch (err) {
      setNotice({ tone: "danger", text: formatApiError(err, language) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="preferences-screen" className="daybook-settings">
      <ScreenHeader
        title={t.preferences.title}
        subtitle={t.preferences.subtitle}
        backLabel={t.backHome}
        onBack={onBack}
      />

      {notice && (
        <StatusNotice tone={notice.tone} testId="preferences-notice">
          {notice.text}
        </StatusNotice>
      )}

      <div className="daybook-settings-grid">
      <div className="daybook-settings-column">
      {/* Display Theme & Voice Controls (consolidated here, removed from page bottoms) */}
      <section
        aria-label={t.displaySettingsTitle}
        className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">{t.displaySettingsTitle}</h2>
          {pendingSyncCount > 0 && (
            <span
              data-testid="pending-sync-badge"
              className="rounded-full border border-accent bg-practiceBg px-3 py-1 text-sm font-bold tabular-nums text-practiceInk"
            >
              {t.pendingSync}: {pendingSyncCount}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2" role="group" aria-label={t.a11y.themeGroup}>
          {(
            [
              ["light", t.themeLight],
              ["dark", t.themeDark],
              ["high-contrast", t.themeHighContrast],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              data-testid={`theme-${mode}`}
              onClick={() => onSetTheme(mode)}
              aria-pressed={theme === mode}
              className={`min-h-[48px] rounded-xl border px-3 py-2 text-sm font-bold transition-colors ${
                theme === mode
                  ? "border-primary bg-primary text-primaryInk"
                  : "border-borderStrong bg-surfaceSubtle text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="space-y-2 border-t border-borderSubtle pt-3">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Gauge className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>{t.voiceSpeedTitle}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="voice-speed-normal"
              aria-pressed={!slowVoice}
              onClick={() => onSetSlowVoice(false)}
              className={`min-h-[48px] rounded-xl border px-3 py-2 text-sm font-bold ${
                !slowVoice
                  ? "border-primary bg-primary text-primaryInk"
                  : "border-borderStrong bg-surfaceSubtle text-ink"
              }`}
            >
              {t.voiceSpeedNormal}
            </button>
            <button
              type="button"
              data-testid="voice-speed-slow"
              aria-pressed={slowVoice}
              onClick={() => onSetSlowVoice(true)}
              className={`min-h-[48px] rounded-xl border px-3 py-2 text-sm font-bold ${
                slowVoice
                  ? "border-primary bg-primary text-primaryInk"
                  : "border-borderStrong bg-surfaceSubtle text-ink"
              }`}
            >
              {t.voiceSpeedSlow}
            </button>
          </div>
        </div>

        <button
          type="button"
          data-testid="silent-toggle"
          onClick={onToggleSilentMode}
          aria-pressed={silentMode}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink"
        >
          {silentMode ? (
            <VolumeX className="h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <Volume2 className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          )}
          <span>{silentMode ? t.silentModeOn : t.silentModeOff}</span>
        </button>
      </section>

      {/* ₹100 Practice Mode (Zero Writes) */}
      <section className="space-y-2.5 rounded-2xl border border-accent bg-practiceBg p-4 text-practiceInk">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h2 className="text-base font-bold">{t.preferences.practiceTitle}</h2>
        </div>
        <p className="text-sm">{t.preferences.practiceDesc}</p>
        <ActionButton
          variant={practiceMode ? "primary" : "secondary"}
          fullWidth
          data-testid="practice-toggle"
          onClick={onTogglePracticeMode}
        >
          {practiceMode ? t.practiceBannerExit : t.practiceMode}
        </ActionButton>
      </section>

      </div><div className="daybook-settings-column">
      {/* Shared-Phone Lock / Hide / Clear & Exit */}
      <PrivacyLock
        t={t}
        language={language}
        hideAmounts={hideAmounts}
        locked={locked}
        authToken={authToken}
        hasPin={hasPin}
        onToggleHideAmounts={onToggleHideAmounts}
        onToggleLock={onToggleLock}
        onLogoutPurged={onLogoutPurged}
      />

      {!authToken && (
        <div className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
          <p className="text-sm font-medium text-inkMuted">{t.preferences.signInPrompt}</p>
          <ActionButton fullWidth onClick={onOpenAuth} data-testid="preferences-signin-cta">
            {t.home.signInCta}
          </ActionButton>
        </div>
      )}

      {authToken && (
        <>
          {/* PIN Setup & Recovery — with explicit visible <label>s */}
          <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <h2 className="text-base font-bold text-ink">{t.preferences.pinSectionTitle}</h2>
            </div>

            <form onSubmit={(e) => void handleSavePin(e)} className="space-y-2">
              <label className="block space-y-1 text-sm font-bold text-ink">
                <span>{t.preferences.pinSetLabel}</span>
                <div className="flex gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="\d{4,6}"
                    required
                    maxLength={6}
                    data-testid="prefs-pin-input"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="••••"
                    className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2 text-base font-bold tabular-nums text-ink"
                  />
                  <ActionButton type="submit" disabled={busy || practiceMode} data-testid="prefs-pin-save">
                    {t.preferences.pinSaveBtn}
                  </ActionButton>
                </div>
              </label>
            </form>

            {hasPin && (
              <form
                onSubmit={(e) => void handleRecoverPin(e)}
                className="space-y-3 border-t border-borderSubtle pt-3"
              >
                <p className="text-sm font-bold text-inkMuted">{t.preferences.pinRecoverTitle}</p>
                <label className="block space-y-1 text-sm font-bold text-ink">
                  <span>{t.preferences.pinRecoverPassword}</span>
                  <input
                    type="password"
                    required
                    minLength={6}
                    data-testid="prefs-recover-password"
                    value={recoverPassword}
                    onChange={(e) => setRecoverPassword(e.target.value)}
                    className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2 text-base text-ink"
                  />
                </label>
                <label className="block space-y-1 text-sm font-bold text-ink">
                  <span>{t.preferences.pinRecoverNewPin}</span>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      pattern="\d{4,6}"
                      required
                      maxLength={6}
                      data-testid="prefs-recover-pin"
                      value={recoverPin}
                      onChange={(e) => setRecoverPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="••••"
                      className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2 text-base font-bold tabular-nums text-ink"
                    />
                    <ActionButton
                      type="submit"
                      variant="secondary"
                      disabled={busy || practiceMode}
                      data-testid="prefs-recover-btn"
                    >
                      {t.preferences.pinRecoverBtn}
                    </ActionButton>
                  </div>
                </label>
              </form>
            )}
          </section>

          {/* Auto-Lock Timer */}
          <section className="space-y-2.5 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <h2 className="text-base font-bold text-ink">{t.preferences.inactivityTitle}</h2>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  [60, t.preferences.inactivityOption60],
                  [300, t.preferences.inactivityOption300],
                  [900, t.preferences.inactivityOption900],
                ] as const
              ).map(([sec, label]) => (
                <button
                  key={sec}
                  type="button"
                  disabled={busy}
                  aria-pressed={inactivityTimeoutSec === sec}
                  onClick={() => void handleTimeoutChange(sec)}
                  className={`min-h-[48px] rounded-xl border px-2 py-2 text-sm font-bold ${
                    inactivityTimeoutSec === sec
                      ? "border-primary bg-primary text-primaryInk"
                      : "border-borderStrong bg-surfaceSubtle text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          {/* Granular Privacy Consents */}
          <section className="space-y-2.5 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <h2 className="text-base font-bold text-ink">{t.preferences.consentsTitle}</h2>
            </div>
            <div className="space-y-2">
              {CONSENT_PURPOSES.map(({ key, labelKey }) => {
                const record = consents.find((c) => c.purpose === key);
                const granted = record?.status === "granted";
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={busy || practiceMode}
                    data-testid={`consent-toggle-${key}`}
                    aria-pressed={granted}
                    onClick={() => void handleToggleConsent(key)}
                    className={`flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm font-bold ${
                      granted
                        ? "border-primary bg-primarySoft text-ink"
                        : "border-borderStrong bg-surfaceSubtle text-inkMuted"
                    }`}
                  >
                    <span>{t.preferences[labelKey]}</span>
                    <span className={granted ? "text-primary" : "text-inkMuted"}>
                      {granted ? t.preferences.consentGranted : t.preferences.consentWithdrawn}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}
      </div></div>
    </div>
  );
}
