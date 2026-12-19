import {
  Briefcase,
  CheckCircle2,
  FlaskConical,
  KeyRound,
  Shield,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { ApiError, apiClient, type DomainPackConfig } from "../../api/client";
import { useSession } from "../../app/SessionProvider";
import { ListenPill } from "../../components/ListenPill";
import type { Language, TranslationBundle } from "../../i18n";
import { speakText } from "../../i18n/audioHelper";
import { interpolate } from "../../i18n/localize";
import { formatInr } from "../../i18n/humanize";
import { useRegisterVoiceFields, VoiceFieldBadge } from "../../voice/VoiceFieldContext";

export interface FounderOnboardingState {
  businessCategory: DomainPackConfig["business_category"];
  entryMode: "start_new" | "already_running";
  offeringName: string;
  unitLabel: string;
  skills: string[];
  dailyHours: number;
  equipment: string[];
  totalSavingsInr: number;
  householdReserveInr: number;
  businessLimitInr: number;
  confirmed: boolean;
}

interface F01UnderstandProps {
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  hideAmounts: boolean;
  authToken: string | null;
  domainPacks: DomainPackConfig[];
  activePack: DomainPackConfig;
  onboarding: FounderOnboardingState;
  onUpdateOnboarding: (next: FounderOnboardingState) => void;
  onSelectCategory: (category: DomainPackConfig["business_category"]) => void;
  onStartPractice100: () => void;
  onCaptionUpdate: (caption: string) => void;
}

const HOUR_CHOICES = [2, 3, 4, 5, 6, 8] as const;

type ConsentPurposeKey =
  | "voice_transcription"
  | "business_analytics"
  | "referral_sharing"
  | "document_processing";

type SaveStepState = "idle" | "saving" | "saved" | "error" | "protected";

export function F01UnderstandShell({
  t,
  language,
  silentMode,
  hideAmounts,
  authToken,
  domainPacks,
  activePack,
  onboarding,
  onUpdateOnboarding,
  onSelectCategory,
  onStartPractice100,
  onCaptionUpdate,
}: F01UnderstandProps) {
  const session = useSession();

  const [consents, setConsents] = useState<Record<ConsentPurposeKey, boolean>>({
    voice_transcription: true,
    business_analytics: true,
    referral_sharing: false,
    document_processing: false,
  });
  const [syncNotice, setSyncNotice] = useState("");
  const [profileSaveState, setProfileSaveState] = useState<SaveStepState>("idle");
  const [reserveSaveState, setReserveSaveState] = useState<SaveStepState>("idle");
  const [previewLimitInr, setPreviewLimitInr] = useState<number | null>(null);
  const [previewVerified, setPreviewVerified] = useState(false);

  const fwRevsRef = useRef<Record<string, number>>({
    total_savings_inr: 0,
    household_reserve_inr: 0,
    daily_hours: 0,
  });
  const [fwVoicePrev, setFwVoicePrev] = useState<Record<string, number>>({});

  useRegisterVoiceFields("f01_understand", {
    screenId: "f01_understand",
    priority: 10,
    fields: [
      { name: "total_savings_inr", label: t.flows.f01.totalSavingsLabel, type: "number" },
      { name: "household_reserve_inr", label: t.flows.f01.homeSavingsSafeLabel, type: "number" },
      { name: "daily_hours", label: t.flows.f01.dailyHoursLabel, type: "number" },
    ],
    getFieldRevisions: () => ({ ...fwRevsRef.current }),
    applyVoiceUpdates: (updates, baseRevs) => {
      const applied: string[] = [];
      const skipped: string[] = [];
      let nextSavings = onboarding.totalSavingsInr;
      let nextReserve = onboarding.householdReserveInr;
      let nextHours = onboarding.dailyHours;

      if (updates.total_savings_inr !== undefined && updates.total_savings_inr !== null) {
        if ((fwRevsRef.current.total_savings_inr ?? 0) > (baseRevs.total_savings_inr ?? 0)) {
          skipped.push("total_savings_inr");
        } else {
          const parsed = Number(String(updates.total_savings_inr).replace(/[₹,\s]/g, ""));
          if (Number.isFinite(parsed) && parsed >= 0) {
            setFwVoicePrev((p) => ({ ...p, total_savings_inr: onboarding.totalSavingsInr }));
            nextSavings = parsed;
            applied.push("total_savings_inr");
          }
        }
      }
      if (updates.household_reserve_inr !== undefined && updates.household_reserve_inr !== null) {
        if ((fwRevsRef.current.household_reserve_inr ?? 0) > (baseRevs.household_reserve_inr ?? 0)) {
          skipped.push("household_reserve_inr");
        } else {
          const parsed = Number(String(updates.household_reserve_inr).replace(/[₹,\s]/g, ""));
          if (Number.isFinite(parsed) && parsed >= 0) {
            setFwVoicePrev((p) => ({ ...p, household_reserve_inr: onboarding.householdReserveInr }));
            nextReserve = Math.min(parsed, nextSavings);
            applied.push("household_reserve_inr");
          }
        }
      }
      if (updates.daily_hours !== undefined && updates.daily_hours !== null) {
        if ((fwRevsRef.current.daily_hours ?? 0) > (baseRevs.daily_hours ?? 0)) {
          skipped.push("daily_hours");
        } else {
          const parsed = Number(String(updates.daily_hours).replace(/[^\d.]/g, ""));
          if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 16) {
            setFwVoicePrev((p) => ({ ...p, daily_hours: onboarding.dailyHours }));
            nextHours = parsed;
            applied.push("daily_hours");
          }
        }
      }

      if (applied.length > 0) {
        onUpdateOnboarding({
          ...onboarding,
          totalSavingsInr: nextSavings,
          householdReserveInr: nextReserve,
          businessLimitInr: Math.max(0, nextSavings - nextReserve),
          dailyHours: nextHours,
        });
      }
      return { applied, skipped };
    },
  });

  const visibleDomainPacks = domainPacks.filter(
    (pack) => session.bootstrap?.domains_enabled?.[pack.business_category] !== false,
  );

  const displayBusinessLimit =
    previewVerified && previewLimitInr !== null ? previewLimitInr : onboarding.businessLimitInr;

  const formatMoney = (val: number) => formatInr(val, { hideAmounts, showDecimals: false });

  const consentItems: ReadonlyArray<{ key: ConsentPurposeKey; label: string }> = [
    { key: "voice_transcription", label: t.preferences.consentVoice },
    { key: "business_analytics", label: t.preferences.consentAnalytics },
    { key: "referral_sharing", label: t.preferences.consentReferral },
    { key: "document_processing", label: t.preferences.consentDocuments },
  ];

  // Hydrate consents when authenticated
  useEffect(() => {
    if (!authToken) return;
    let active = true;
    void apiClient
      .listConsents(authToken)
      .then((res) => {
        if (!active) return;
        const next: Record<ConsentPurposeKey, boolean> = {
          voice_transcription: true,
          business_analytics: true,
          referral_sharing: false,
          document_processing: false,
        };
        const seen = new Set<string>();
        for (const row of res.consents) {
          if (!seen.has(row.purpose) && row.purpose in next) {
            seen.add(row.purpose);
            next[row.purpose as ConsentPurposeKey] = row.status === "granted";
          }
        }
        setConsents(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authToken]);

  // Compute safe business limit locally on +/- ₹1,000 taps (zero per-tap network round-trip; syncs on Save).
  useEffect(() => {
    const computed = Math.max(0, onboarding.totalSavingsInr - onboarding.householdReserveInr);
    setPreviewLimitInr(computed);
    setPreviewVerified(true);
  }, [onboarding.totalSavingsInr, onboarding.householdReserveInr]);

  function toggleChip(list: string[], item: string): string[] {
    return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
  }

  function updateSavingsAndReserve(totalSavingsInr: number, householdReserveInr: number) {
    const safeSavings = Math.max(0, totalSavingsInr);
    const safeReserve = Math.max(0, Math.min(householdReserveInr, safeSavings));
    const businessLimitInr = Math.max(0, safeSavings - safeReserve);
    setReserveSaveState("idle");
    setSyncNotice("");
    onUpdateOnboarding({
      ...onboarding,
      totalSavingsInr: safeSavings,
      householdReserveInr: safeReserve,
      businessLimitInr,
    });
  }

  async function saveProfileOnly(): Promise<SaveStepState> {
    if (!authToken) return "saved";
    setProfileSaveState("saving");
    try {
      await apiClient.saveBusinessProfile(
        {
          business_category: onboarding.businessCategory,
          entry_mode: onboarding.entryMode,
          offering_name: onboarding.offeringName,
          unit_label: onboarding.unitLabel,
          daily_hours: String(onboarding.dailyHours),
          skills: onboarding.skills,
          equipment: onboarding.equipment,
          status: "confirmed",
          provenance: "founder_onboarding",
        },
        authToken,
      );
      setProfileSaveState("saved");
      return "saved";
    } catch (err) {
      if (err instanceof ApiError && (err.status === 409 || err.code === "CONFIRMED_FACT_PROTECTED")) {
        setProfileSaveState("protected");
        return "protected";
      }
      setProfileSaveState("error");
      return "error";
    }
  }

  async function saveReserveOnly(): Promise<SaveStepState> {
    if (!authToken) return "saved";
    setReserveSaveState("saving");
    try {
      const saved = await apiClient.saveCapitalFirewall(
        {
          total_savings_inr: String(onboarding.totalSavingsInr),
          household_reserve_inr: String(onboarding.householdReserveInr),
        },
        authToken,
      );
      setPreviewLimitInr(Number(saved.business_limit_inr));
      setPreviewVerified(true);
      await session.refreshCapitalFirewall();
      setReserveSaveState("saved");
      return "saved";
    } catch (err) {
      if (err instanceof ApiError && (err.status === 409 || err.code === "CONFIRMED_FACT_PROTECTED")) {
        setReserveSaveState("protected");
        return "protected";
      }
      setReserveSaveState("error");
      return "error";
    }
  }

  async function handleConfirmContextLive() {
    setSyncNotice("");
    const limitForVoice = displayBusinessLimit;
    const msg = hideAmounts
      ? t.home.summaryVoiceMasked
      : interpolate(t.flows.f01.savedVoice, { amount: limitForVoice });

    if (!authToken) {
      onUpdateOnboarding({ ...onboarding, businessLimitInr: limitForVoice, confirmed: true });
      onCaptionUpdate(msg);
      speakText(msg, { language, silentMode, hideAmounts });
      setSyncNotice(t.flows.f01.savedLocalOnly);
      return;
    }

    const profileRes = await saveProfileOnly();
    const reserveRes = await saveReserveOnly();

    if (profileRes === "saved" && reserveRes === "saved") {
      onUpdateOnboarding({ ...onboarding, businessLimitInr: limitForVoice, confirmed: true });
      onCaptionUpdate(msg);
      speakText(msg, { language, silentMode, hideAmounts });
      setSyncNotice(t.flows.f01.savedSafely);
    } else if (profileRes === "protected" || reserveRes === "protected") {
      setSyncNotice(t.flows.f01.a20ProtectedAlert);
    } else if (profileRes === "saved" && reserveRes !== "saved") {
      setSyncNotice(t.flows.f01.partialProfileOnly);
    } else if (profileRes !== "saved" && reserveRes === "saved") {
      setSyncNotice(t.flows.f01.partialReserveOnly);
    } else {
      setSyncNotice(t.flows.f01.saveFailed);
    }
  }

  async function handleConsentToggle(purpose: ConsentPurposeKey, checked: boolean) {
    setConsents((prev) => ({ ...prev, [purpose]: checked }));
    if (authToken) {
      try {
        await apiClient.updateConsent(
          { purpose, action: checked ? "grant" : "withdraw", policy_version: "2025-11-13" },
          authToken,
        );
        await session.refreshConsents();
      } catch {
        setConsents((prev) => ({ ...prev, [purpose]: !checked }));
      }
    }
  }

  const reservePercent =
    onboarding.totalSavingsInr > 0
      ? Math.round((onboarding.householdReserveInr / onboarding.totalSavingsInr) * 100)
      : 0;

  const firewallVoiceText = hideAmounts
    ? t.home.summaryVoiceMasked
    : interpolate(t.flows.f01.firewallVoice, {
        savings: onboarding.totalSavingsInr,
        reserve: onboarding.householdReserveInr,
        limit: displayBusinessLimit,
      });

  const hasPartialFailure =
    (profileSaveState === "saved" && reserveSaveState === "error") ||
    (profileSaveState === "error" && reserveSaveState === "saved");
  const hasA20Protected = profileSaveState === "protected" || reserveSaveState === "protected";

  return (
    <div className="space-y-4" data-testid="f01-flow">
      {/* Entry Fork & Type of Work */}
      <section className="space-y-4 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
              <Briefcase className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <h2 className="break-words text-lg font-bold text-ink" data-testid="f01-domain-heading">
              {t.entryForkTitle} · {t.flows.f01.businessStageHeading}
            </h2>
          </div>

          <ListenPill
            variant="icon"
            text={`${t.entryForkTitle}. ${t.flows.f01.businessStageHeading}`}
            ariaLabel={`${t.repeatAudio}: ${t.flows.f01.businessStageHeading}`}
            language={language}
            silentMode={silentMode}
            slowMode={true}
            onSpoken={onCaptionUpdate}
          />
        </div>

        <div className="grid grid-cols-2 gap-2" role="group" aria-label={t.entryForkTitle}>
          <button
            type="button"
            data-testid="entry-mode-start-new"
            aria-pressed={onboarding.entryMode === "start_new"}
            onClick={() => onUpdateOnboarding({ ...onboarding, entryMode: "start_new" })}
            className={`min-h-[52px] rounded-xl border-2 px-3.5 py-3 text-sm font-bold transition-colors ${
              onboarding.entryMode === "start_new"
                ? "border-primary bg-primary text-primaryInk"
                : "border-borderSubtle bg-surfaceSubtle text-ink"
            }`}
          >
            {t.entryStartNew}
          </button>
          <button
            type="button"
            data-testid="entry-mode-already-running"
            aria-pressed={onboarding.entryMode === "already_running"}
            onClick={() => onUpdateOnboarding({ ...onboarding, entryMode: "already_running" })}
            className={`min-h-[52px] rounded-xl border-2 px-3.5 py-3 text-sm font-bold transition-colors ${
              onboarding.entryMode === "already_running"
                ? "border-primary bg-primary text-primaryInk"
                : "border-borderSubtle bg-surfaceSubtle text-ink"
            }`}
          >
            {t.entryAlreadyRunning}
          </button>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label={t.a11y.businessCategories}>
          {visibleDomainPacks.map((pack) => {
            const selected = onboarding.businessCategory === pack.business_category;
            const label =
              pack.display_names[language] ?? pack.display_names.en ?? pack.business_category;
            return (
              <button
                key={pack.business_category}
                type="button"
                data-testid={`domain-pack-${pack.business_category}`}
                aria-pressed={selected}
                onClick={() => onSelectCategory(pack.business_category)}
                className={`min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold transition-colors ${
                  selected
                    ? "border-primary bg-primary text-primaryInk"
                    : "border-borderSubtle bg-surfaceSubtle text-ink"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Skills, Hours & Tools (Tap Only — No Typing) */}
      <section className="space-y-4 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-ink">{t.cards.f01.title}</h2>
            <p className="text-base text-inkMuted">{t.flows.f01.tapHint}</p>
          </div>
          <ListenPill
            text={firewallVoiceText}
            label={t.repeatAudio}
            ariaLabel={`${t.repeatAudio}: ${t.cards.f01.title}`}
            language={language}
            silentMode={silentMode}
            hideAmounts={hideAmounts}
            onSpoken={onCaptionUpdate}
          />
        </div>

        {/* Skills */}
        <div className="space-y-2">
          <p className="text-sm font-bold text-inkMuted">{t.flows.f01.skillsLabel}</p>
          <div className="flex flex-wrap gap-2">
            {activePack.skill_chips.map((opt) => {
              const id = opt.id ?? "";
              const selected = onboarding.skills.includes(id);
              const label = opt[language] ?? opt.en ?? id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`skill-${id}`}
                  aria-pressed={selected}
                  onClick={() =>
                    onUpdateOnboarding({
                      ...onboarding,
                      skills: toggleChip(onboarding.skills, id),
                    })
                  }
                  className={`min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
                    selected
                      ? "border-primary bg-primary text-primaryInk"
                      : "border-borderSubtle bg-surfaceSubtle text-ink"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Daily Hours */}
        <div className="space-y-2">
          <p className="text-sm font-bold text-inkMuted">{t.flows.f01.dailyHoursLabel}</p>
          <div className="flex flex-wrap gap-2">
            {HOUR_CHOICES.map((hrs) => (
              <button
                key={hrs}
                type="button"
                data-testid={`hours-${hrs}`}
                aria-pressed={onboarding.dailyHours === hrs}
                onClick={() => onUpdateOnboarding({ ...onboarding, dailyHours: hrs })}
                className={`min-h-[48px] min-w-[64px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold tabular-nums ${
                  onboarding.dailyHours === hrs
                    ? "border-primary bg-primary text-primaryInk"
                    : "border-borderSubtle bg-surfaceSubtle text-ink"
                }`}
              >
                {hrs} {t.flows.f01.hourUnit}
              </button>
            ))}
          </div>
        </div>

        {/* Equipment */}
        <div className="space-y-2">
          <p className="text-sm font-bold text-inkMuted">{t.flows.f01.toolsLabel}</p>
          <div className="flex flex-wrap gap-2">
            {activePack.equipment_chips.map((eq) => {
              const id = eq.id ?? "";
              const selected = onboarding.equipment.includes(id);
              const label = eq[language] ?? eq.en ?? id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    onUpdateOnboarding({
                      ...onboarding,
                      equipment: toggleChip(onboarding.equipment, id),
                    })
                  }
                  className={`min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
                    selected
                      ? "border-primary bg-primary text-primaryInk"
                      : "border-borderSubtle bg-surfaceSubtle text-ink"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Protect Home Savings */}
      <section
        data-testid="capital-firewall-card"
        className="space-y-4 rounded-2xl border-2 border-primary bg-surfaceRaised p-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
              <Shield className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <h3 className="text-lg font-bold text-ink">{t.flows.f01.firewallHeading}</h3>
          </div>
          <ListenPill
            variant="icon"
            text={firewallVoiceText}
            ariaLabel={`${t.repeatAudio}: ${t.flows.f01.firewallHeading}`}
            language={language}
            silentMode={silentMode}
            hideAmounts={hideAmounts}
            onSpoken={onCaptionUpdate}
          />
        </div>

        <p className="text-base text-inkMuted">{t.flows.f01.firewallHint}</p>

        <div className="space-y-3">
          <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-inkMuted">
                {t.flows.f01.totalSavingsLabel}
              </span>
              <span
                data-testid="fw-savings"
                data-amount="true"
                className="text-xl font-extrabold tabular-nums text-ink"
              >
                {formatMoney(onboarding.totalSavingsInr)}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="f01-savings-input" className="text-sm font-bold text-ink">
                {t.flows.f01.savingsInputLabel}
              </label>
              {fwVoicePrev.total_savings_inr !== undefined && (
                <VoiceFieldBadge
                  fieldName="total_savings_inr"
                  label={t.voice.voiceFilledBadge}
                  undoLabel={t.voice.undoFieldBtn}
                  onUndo={() => {
                    fwRevsRef.current.total_savings_inr = (fwRevsRef.current.total_savings_inr ?? 0) + 1;
                    updateSavingsAndReserve(fwVoicePrev.total_savings_inr!, onboarding.householdReserveInr);
                    setFwVoicePrev((p) => {
                      const next = { ...p };
                      delete next.total_savings_inr;
                      return next;
                    });
                  }}
                />
              )}
            </div>
            <input
              id="f01-savings-input"
              type="number"
              min="0"
              data-testid="f01-savings-input"
              value={onboarding.totalSavingsInr}
              onChange={(e) => {
                fwRevsRef.current.total_savings_inr = (fwRevsRef.current.total_savings_inr ?? 0) + 1;
                setFwVoicePrev((p) => {
                  const next = { ...p };
                  delete next.total_savings_inr;
                  return next;
                });
                updateSavingsAndReserve(Number(e.target.value) || 0, onboarding.householdReserveInr);
              }}
              className={`min-h-[48px] w-full rounded-xl border px-3.5 py-2 text-base font-bold tabular-nums text-ink ${
                fwVoicePrev.total_savings_inr !== undefined
                  ? "border-2 border-primary bg-primarySoft"
                  : "border-borderStrong bg-surfaceRaised"
              }`}
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  updateSavingsAndReserve(
                    Math.max(1000, onboarding.totalSavingsInr - 1000),
                    onboarding.householdReserveInr,
                  )
                }
                className="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-sm font-bold tabular-nums text-ink"
              >
                -₹1,000
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSavingsAndReserve(
                    onboarding.totalSavingsInr + 1000,
                    onboarding.householdReserveInr,
                  )
                }
                className="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-sm font-bold tabular-nums text-ink"
              >
                +₹1,000
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-inkMuted">
                {t.flows.f01.homeSavingsSafeLabel}
              </span>
              <span
                data-testid="fw-reserve"
                data-amount="true"
                className="text-xl font-extrabold tabular-nums text-ink"
              >
                {formatMoney(onboarding.householdReserveInr)}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="f01-reserve-input" className="text-sm font-bold text-ink">
                {t.flows.f01.reserveInputLabel}
              </label>
              {fwVoicePrev.household_reserve_inr !== undefined && (
                <VoiceFieldBadge
                  fieldName="household_reserve_inr"
                  label={t.voice.voiceFilledBadge}
                  undoLabel={t.voice.undoFieldBtn}
                  onUndo={() => {
                    fwRevsRef.current.household_reserve_inr =
                      (fwRevsRef.current.household_reserve_inr ?? 0) + 1;
                    updateSavingsAndReserve(
                      onboarding.totalSavingsInr,
                      fwVoicePrev.household_reserve_inr!,
                    );
                    setFwVoicePrev((p) => {
                      const next = { ...p };
                      delete next.household_reserve_inr;
                      return next;
                    });
                  }}
                />
              )}
            </div>
            <input
              id="f01-reserve-input"
              type="number"
              min="0"
              data-testid="f01-reserve-input"
              value={onboarding.householdReserveInr}
              onChange={(e) => {
                fwRevsRef.current.household_reserve_inr =
                  (fwRevsRef.current.household_reserve_inr ?? 0) + 1;
                setFwVoicePrev((p) => {
                  const next = { ...p };
                  delete next.household_reserve_inr;
                  return next;
                });
                updateSavingsAndReserve(onboarding.totalSavingsInr, Number(e.target.value) || 0);
              }}
              className={`min-h-[48px] w-full rounded-xl border px-3.5 py-2 text-base font-bold tabular-nums text-ink ${
                fwVoicePrev.household_reserve_inr !== undefined
                  ? "border-2 border-primary bg-primarySoft"
                  : "border-borderStrong bg-surfaceRaised"
              }`}
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  updateSavingsAndReserve(
                    onboarding.totalSavingsInr,
                    Math.max(0, onboarding.householdReserveInr - 1000),
                  )
                }
                className="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-sm font-bold tabular-nums text-ink"
              >
                -₹1,000
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSavingsAndReserve(
                    onboarding.totalSavingsInr,
                    onboarding.householdReserveInr + 1000,
                  )
                }
                className="min-h-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-sm font-bold tabular-nums text-ink"
              >
                +₹1,000
              </button>
            </div>
          </div>

          <div className="rounded-xl border-2 border-primary bg-primarySoft p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-primary">
                {t.flows.f01.businessBudgetLabel}
              </div>
              {previewVerified && (
                <span
                  data-testid="f01-preview-verified"
                  className="rounded-full bg-surfaceRaised px-2.5 py-0.5 text-xs font-bold text-primary"
                >
                  {t.flows.f01.previewVerified}
                </span>
              )}
            </div>
            <div
              data-testid="fw-business-limit"
              data-amount="true"
              className="mt-1 text-3xl font-extrabold tabular-nums text-primary"
            >
              {formatMoney(displayBusinessLimit)}
            </div>
            <div className="mt-1 text-sm font-medium tabular-nums text-inkMuted">
              {interpolate(t.flows.f01.reservePercentNote, { percent: reservePercent })}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            data-testid="confirm-onboarding-btn"
            disabled={profileSaveState === "saving" || reserveSaveState === "saving"}
            onClick={() => void handleConfirmContextLive()}
            className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3.5 text-base font-bold text-primaryInk hover:bg-primaryHover disabled:opacity-50"
          >
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              {onboarding.confirmed ? t.flows.f01.confirmedBtn : t.flows.f01.confirmBtn}
            </span>
          </button>
        </div>

        {hasA20Protected && (
          <div
            role="alert"
            data-testid="f01-a20-protected-alert"
            className="space-y-2 rounded-xl border-2 border-danger bg-dangerSoft p-3.5 text-sm font-bold text-dangerInk"
          >
            <p>{t.flows.f01.a20ProtectedAlert}</p>
            <button
              type="button"
              data-testid="f01-retry-profile-btn"
              onClick={() => void saveProfileOnly()}
              className="min-h-[48px] rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
            >
              {t.flows.f01.retryConfirmedBtn}
            </button>
          </div>
        )}

        {hasPartialFailure && (
          <div
            role="alert"
            data-testid="f01-partial-error"
            className="space-y-2 rounded-xl border-2 border-accent bg-practiceBg p-3.5 text-sm font-bold text-practiceInk"
          >
            <p>
              {profileSaveState === "error"
                ? t.flows.f01.partialReserveOnly
                : t.flows.f01.partialProfileOnly}
            </p>
            <div className="flex flex-wrap gap-2">
              {profileSaveState === "error" && (
                <button
                  type="button"
                  data-testid="f01-retry-profile-btn"
                  onClick={() => void saveProfileOnly()}
                  className="min-h-[48px] rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
                >
                  {t.flows.f01.retryProfileBtn}
                </button>
              )}
              {reserveSaveState === "error" && (
                <button
                  type="button"
                  data-testid="f01-retry-reserve-btn"
                  onClick={() => void saveReserveOnly()}
                  className="min-h-[48px] rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
                >
                  {t.flows.f01.retryReserveBtn}
                </button>
              )}
            </div>
          </div>
        )}

        {syncNotice && !hasA20Protected && !hasPartialFailure && (
          <div role="status" data-testid="f01-sync-notice" className="text-sm font-bold text-primary">
            {syncNotice}
          </div>
        )}
      </section>

      {/* ₹100 Practice & Keypad Backup */}
      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex items-center gap-2.5">
          <span
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--tint-marigold-bg)", color: "var(--tint-marigold-fg)" }}
          >
            <FlaskConical className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <h3 className="text-base font-bold text-ink">{t.flows.f01.practiceHeading}</h3>
        </div>

        <button
          type="button"
          data-testid="f01-practice-100-btn"
          onClick={onStartPractice100}
          className="min-h-[52px] w-full rounded-2xl bg-accent px-4 py-3.5 text-base font-bold text-accentInk"
        >
          {t.flows.f01.practice100Btn}
        </button>
      </section>

      {/* Privacy & Shared-Phone PIN */}
      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
            <KeyRound className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <h3 className="text-base font-bold text-ink">{t.flows.f01.consentsHeading}</h3>
        </div>
        <p className="text-sm text-inkMuted">{t.flows.f01.consentsHint}</p>

        <div className="space-y-2.5">
          {consentItems.map((item) => (
          <button
            key={item.key}
            type="button"
            data-testid={`f01-consent-${item.key}`}
            role="switch"
            aria-checked={Boolean(consents[item.key])}
            onClick={() => void handleConsentToggle(item.key, !consents[item.key])}
            className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm font-bold ${
              consents[item.key]
                ? "border-primary bg-primarySoft text-ink"
                : "border-borderStrong bg-surfaceSubtle text-inkMuted"
            }`}
          >
            <span>{item.label}</span>
            <span className={consents[item.key] ? "text-primary" : "text-inkMuted"}>
              {consents[item.key] ? t.preferences.consentGranted : t.preferences.consentWithdrawn}
            </span>
          </button>
          ))}
        </div>
      </section>
    </div>
  );
}
