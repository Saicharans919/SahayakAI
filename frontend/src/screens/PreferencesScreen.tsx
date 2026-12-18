import { Clock, FlaskConical, KeyRound, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";

import { apiClient, type ConsentRecordResponse } from "../api/client";
import { formatApiError } from "../api/requestPolicy";
import { ActionButton } from "../components/ActionButton";
import { ScreenHeader } from "../components/ScreenHeader";
import { StatusNotice } from "../components/StatusNotice";
import type { Language, TranslationBundle } from "../i18n";

interface PreferencesScreenProps {
  t: TranslationBundle;
  language: Language;
  authToken: string | null;
  hasPin: boolean;
  inactivityTimeoutSec: number;
  practiceMode: boolean;
  consents: ConsentRecordResponse[];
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

export function PreferencesScreen({
  t,
  language,
  authToken,
  hasPin,
  inactivityTimeoutSec,
  practiceMode,
  consents,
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
    <div data-testid="preferences-screen" className="space-y-4">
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

      {/* ₹100 Practice Mode (Zero Writes) */}
      <section className="space-y-2.5 rounded-2xl border border-accent bg-practiceBg p-4 text-practiceInk">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h2 className="text-base font-bold">{t.preferences.practiceTitle}</h2>
        </div>
        <p className="text-sm">{t.preferences.practiceDesc}</p>
        <ActionButton
          variant={practiceMode ? "primary" : "caution"}
          fullWidth
          data-testid="preferences-practice-toggle"
          onClick={onTogglePracticeMode}
        >
          {practiceMode ? t.practiceBannerExit : t.practiceMode}
        </ActionButton>
      </section>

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
          {/* PIN Setup & Recovery */}
          <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <h2 className="text-base font-bold text-ink">{t.preferences.pinSectionTitle}</h2>
            </div>

            <form onSubmit={(e) => void handleSavePin(e)} className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                pattern="\d{4,6}"
                required
                maxLength={6}
                data-testid="prefs-pin-input"
                aria-label={t.preferences.pinSetLabel}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="2468"
                className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2 text-base font-bold tabular-nums text-ink"
              />
              <ActionButton type="submit" disabled={busy || practiceMode} data-testid="prefs-pin-save">
                {t.preferences.pinSaveBtn}
              </ActionButton>
            </form>

            {hasPin && (
              <form
                onSubmit={(e) => void handleRecoverPin(e)}
                className="space-y-2 border-t border-borderSubtle pt-3"
              >
                <p className="text-sm font-bold text-inkMuted">{t.preferences.pinRecoverTitle}</p>
                <input
                  type="password"
                  required
                  minLength={6}
                  data-testid="prefs-recover-password"
                  aria-label={t.preferences.pinRecoverPassword}
                  value={recoverPassword}
                  onChange={(e) => setRecoverPassword(e.target.value)}
                  placeholder={t.preferences.pinRecoverPassword}
                  className="min-h-[48px] w-full rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2 text-sm text-ink"
                />
                <div className="flex gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="\d{4,6}"
                    required
                    maxLength={6}
                    data-testid="prefs-recover-pin"
                    aria-label={t.preferences.pinRecoverNewPin}
                    value={recoverPin}
                    onChange={(e) => setRecoverPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder={t.preferences.pinRecoverNewPin}
                    className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2 text-sm tabular-nums text-ink"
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
                      : "border-borderSubtle bg-surfaceSubtle text-ink"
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
                        : "border-borderSubtle bg-surfaceSubtle text-inkMuted"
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
    </div>
  );
}
