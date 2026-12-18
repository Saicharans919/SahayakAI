import * as Switch from "@radix-ui/react-switch";
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  FlaskConical,
  KeyRound,
  MicOff,
  Shield,
} from "lucide-react";
import { useEffect, useState } from "react";

import { apiClient, type DomainPackConfig } from "../../api/client";
import { ListenPill } from "../../components/ListenPill";
import type { Language, TranslationBundle } from "../../i18n";
import { speakText } from "../../i18n/audioHelper";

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
  onOpenExpenseSafety: (amountInr: string) => void;
  onCaptionUpdate: (caption: string) => void;
}

const HOUR_CHOICES = [2, 3, 4, 5, 6, 8] as const;

const CONSENT_ITEMS = [
  {
    key: "voice_transcription",
    te: "వాయిస్ రికార్డింగ్ అనుమతి",
    en: "Allow voice notes",
  },
  {
    key: "business_analytics",
    te: "లాభం & ఖర్చు లెక్కలు సేవ్ చేయి",
    en: "Save profit & expense numbers",
  },
  {
    key: "referral_sharing",
    te: "స్థానిక మెంటార్/SHG తో సమాచారం పంచుకో",
    en: "Share summary with local mentor / SHG",
  },
] as const;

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
  onOpenExpenseSafety,
  onCaptionUpdate,
}: F01UnderstandProps) {
  const [consents, setConsents] = useState<Record<string, boolean>>({
    voice_transcription: true,
    business_analytics: true,
    referral_sharing: false,
  });
  const [asrOutageMode, setAsrOutageMode] = useState(false);
  const [reserveTestTriggered, setReserveTestTriggered] = useState(false);
  const [pinSaved, setPinSaved] = useState(false);
  const [syncNotice, setSyncNotice] = useState("");

  const isTe = language === "te";
  const formatMoney = (val: number) => (hideAmounts ? "₹ ••••" : `₹${val.toLocaleString("en-IN")}`);

  useEffect(() => {
    if (!authToken) return;
    void apiClient
      .listConsents(authToken)
      .then((res) => {
        const next: Record<string, boolean> = { ...consents };
        const seen = new Set<string>();
        for (const row of res.consents) {
          if (!seen.has(row.purpose)) {
            seen.add(row.purpose);
            next[row.purpose] = row.status === "granted";
          }
        }
        setConsents(next);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken]);

  function toggleChip(list: string[], item: string): string[] {
    return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
  }

  function updateSavingsAndReserve(totalSavingsInr: number, householdReserveInr: number) {
    const safeSavings = Math.max(0, totalSavingsInr);
    const safeReserve = Math.max(0, Math.min(householdReserveInr, safeSavings));
    const businessLimitInr = Math.max(0, safeSavings - safeReserve);
    onUpdateOnboarding({
      ...onboarding,
      totalSavingsInr: safeSavings,
      householdReserveInr: safeReserve,
      businessLimitInr,
    });
  }

  async function handleConfirmContextLive() {
    onUpdateOnboarding({ ...onboarding, confirmed: true });
    const msg = isTe
      ? `మీ వివరాలు సేవ్ అయ్యాయి. వ్యాపార బడ్జెట్ ₹${onboarding.businessLimitInr}.`
      : `Details saved. Safe business budget: ₹${onboarding.businessLimitInr}.`;
    onCaptionUpdate(msg);
    speakText(msg, { language, silentMode });

    if (authToken) {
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
        await apiClient.saveCapitalFirewall(
          {
            total_savings_inr: String(onboarding.totalSavingsInr),
            household_reserve_inr: String(onboarding.householdReserveInr),
          },
          authToken,
        );
        setSyncNotice(isTe ? "మీ వివరాలు సురక్షితంగా సేవ్ అయ్యాయి ✓" : "Saved safely ✓");
      } catch (err) {
        setSyncNotice(err instanceof Error ? err.message : "Saved on this phone");
      }
    }
  }

  async function handleToggleAsrOutage() {
    const next = !asrOutageMode;
    setAsrOutageMode(next);
    if (next) {
      try {
        await apiClient.transcribeSpeech({
          audio_text_stub: activePack.sample_voice_utterance,
          language_hint: "te-IN",
          simulate_outage: true,
        });
      } catch {
        // Fallback UI banner handles offline/jsdom cleanly
      }
    }
  }

  async function handleConsentToggle(
    purpose: "voice_transcription" | "business_analytics" | "referral_sharing",
    checked: boolean,
  ) {
    setConsents((prev) => ({ ...prev, [purpose]: checked }));
    if (authToken) {
      try {
        await apiClient.updateConsent(
          { purpose, action: checked ? "grant" : "withdraw", policy_version: "2025-11-13" },
          authToken,
        );
      } catch {
        // Ignore offline errors
      }
    }
  }

  async function handleSetPin() {
    setPinSaved(true);
    if (authToken) {
      try {
        await apiClient.setPin("2468", authToken);
        setSyncNotice(isTe ? "4-అంకెల PIN సేవ్ అయింది ✓" : "4-digit PIN saved ✓");
      } catch {
        // Keep local indicator
      }
    }
  }

  const reservePercent =
    onboarding.totalSavingsInr > 0
      ? Math.round((onboarding.householdReserveInr / onboarding.totalSavingsInr) * 100)
      : 0;

  const firewallVoiceText = isTe
    ? `మీ మొత్తం పొదుపు ${onboarding.totalSavingsInr} రూపాయలు. ఇంటి పొదుపు ${onboarding.householdReserveInr} రూపాయలు సురక్షితం. వ్యాపార బడ్జెట్ ${onboarding.businessLimitInr} రూపాయలు.`
    : `Total savings ₹${onboarding.totalSavingsInr}, home savings ₹${onboarding.householdReserveInr} safe, business budget ₹${onboarding.businessLimitInr}.`;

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

        <div className="flex flex-wrap gap-2" role="group" aria-label="Business categories">
          {domainPacks.map((pack) => {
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
            <p className="text-base text-inkMuted">
              {isTe
                ? "టైప్ చేయకుండా ట్యాప్ చేసి మీ వివరాలను ఎంచుకోండి."
                : "Tap your choices below — no typing needed."}
            </p>
          </div>
          <ListenPill
            text={firewallVoiceText}
            label={t.repeatAudio}
            ariaLabel={`${t.repeatAudio}: ${t.cards.f01.title}`}
            language={language}
            silentMode={silentMode}
            slowMode={true}
            onSpoken={onCaptionUpdate}
          />
        </div>

        {/* Skills */}
        <div className="space-y-2">
          <p className="text-sm font-bold text-inkMuted">
            {isTe ? "మీ పని నైపుణ్యాలు" : "Your Skills"}
          </p>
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
          <p className="text-sm font-bold text-inkMuted">
            {isTe ? "రోజుకు పని చేసే గంటలు" : "Hours Available Each Day"}
          </p>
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
                {hrs} {isTe ? "గం" : "hr"}
              </button>
            ))}
          </div>
        </div>

        {/* Equipment */}
        <div className="space-y-2">
          <p className="text-sm font-bold text-inkMuted">
            {isTe ? "మీ దగ్గర ఉన్న సాధనాలు" : "Tools You Have"}
          </p>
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
            slowMode={true}
            onSpoken={onCaptionUpdate}
          />
        </div>

        <p className="text-base text-inkMuted">
          {isTe
            ? "ముందు ఇంటి ఖర్చులకు డబ్బు పక్కన పెట్టండి. మిగిలినది మాత్రమే వ్యాపారానికి వాడండి."
            : "Set aside home savings first. Use only the extra money for business."}
        </p>

        <div className="space-y-3">
          <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-inkMuted">
                {isTe ? "మొత్తం పొదుపు" : "Total Savings"}
              </span>
              <span
                data-testid="fw-savings"
                data-amount="true"
                className="text-xl font-extrabold tabular-nums text-ink"
              >
                {formatMoney(onboarding.totalSavingsInr)}
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  updateSavingsAndReserve(
                    Math.max(1000, onboarding.totalSavingsInr - 1000),
                    onboarding.householdReserveInr,
                  )
                }
                className="min-h-[44px] rounded-xl border border-borderSubtle bg-surfaceRaised px-3 py-2 text-sm font-bold tabular-nums text-ink"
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
                className="min-h-[44px] rounded-xl border border-borderSubtle bg-surfaceRaised px-3 py-2 text-sm font-bold tabular-nums text-ink"
              >
                +₹1,000
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-inkMuted">
                {isTe ? "ఇంటి పొదుపు (సురక్షితం)" : "Home Savings (Safe)"}
              </span>
              <span
                data-testid="fw-reserve"
                data-amount="true"
                className="text-xl font-extrabold tabular-nums text-ink"
              >
                {formatMoney(onboarding.householdReserveInr)}
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  updateSavingsAndReserve(
                    onboarding.totalSavingsInr,
                    Math.max(0, onboarding.householdReserveInr - 1000),
                  )
                }
                className="min-h-[44px] rounded-xl border border-borderSubtle bg-surfaceRaised px-3 py-2 text-sm font-bold tabular-nums text-ink"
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
                className="min-h-[44px] rounded-xl border border-borderSubtle bg-surfaceRaised px-3 py-2 text-sm font-bold tabular-nums text-ink"
              >
                +₹1,000
              </button>
            </div>
          </div>

          <div className="rounded-xl border-2 border-primary bg-primarySoft p-4">
            <div className="text-sm font-bold text-primary">
              {isTe ? "వ్యాపార బడ్జెట్" : "Safe Business Budget"}
            </div>
            <div
              data-testid="fw-business-limit"
              data-amount="true"
              className="mt-1 text-3xl font-extrabold tabular-nums text-primary"
            >
              {formatMoney(onboarding.businessLimitInr)}
            </div>
            <div className="mt-1 text-sm font-medium text-inkMuted tabular-nums">
              {reservePercent}% {isTe ? "ఇంటికి సురక్షితం" : "kept safe for home"}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            data-testid="confirm-onboarding-btn"
            onClick={() => void handleConfirmContextLive()}
            className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3.5 text-base font-bold text-primaryInk hover:bg-primaryHover"
          >
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              {onboarding.confirmed ? t.flows.f01.confirmedBtn : t.flows.f01.confirmBtn}
            </span>
          </button>

          <button
            type="button"
            data-testid="test-a02-reserve-warning"
            onClick={() => {
              setReserveTestTriggered(true);
              onOpenExpenseSafety("4500");
            }}
            className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-accent bg-practiceBg px-4 py-3 text-sm font-bold text-practiceInk"
          >
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{isTe ? "₹4,500 ఖర్చు హెచ్చరిక చూడండి" : "Check ₹4,500 Budget Alert"}</span>
          </button>
        </div>

        {syncNotice && (
          <div role="status" data-testid="f01-sync-notice" className="text-sm font-bold text-primary">
            {syncNotice}
          </div>
        )}

        {reserveTestTriggered && (
          <div
            role="status"
            data-testid="a02-nonblocking-notice"
            className="rounded-xl border border-accent bg-practiceBg p-3.5 text-sm font-semibold text-practiceInk"
          >
            {isTe
              ? `గమనిక: ₹4,500 మీ ₹${onboarding.businessLimitInr} వ్యాపార బడ్జెట్ కంటే ఎక్కువ. అయినా నిజమైన ఖర్చు అయితే మీరు సేవ్ చేయవచ్చు.`
              : `Note: ₹4,500 is above your ₹${onboarding.businessLimitInr} business budget. We alert you, never block real expenses.`}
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
          {isTe ? "₹100 అభ్యాస ఎంట్రీ ప్రయత్నించండి" : "Try ₹100 Practice Entry"}
        </button>

        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <MicOff className="h-5 w-5 shrink-0 text-inkMuted" aria-hidden="true" />
            <span className="text-sm font-semibold text-ink">
              {isTe
                ? "వాయిస్ పని చేయకపోతే కీప్యాడ్ వాడండి"
                : "If voice doesn't work, use the keypad"}
            </span>
          </div>
          <button
            type="button"
            data-testid="toggle-asr-outage"
            onClick={() => void handleToggleAsrOutage()}
            className="min-h-[44px] rounded-xl border border-borderSubtle bg-surfaceRaised px-3.5 py-2 text-sm font-bold text-ink"
          >
            {asrOutageMode
              ? isTe
                ? "వాయిస్ ఆన్"
                : "Use Voice"
              : isTe
                ? "కీప్యాడ్ మోడ్"
                : "Try Keypad Mode"}
          </button>
        </div>

        {asrOutageMode && (
          <div
            role="status"
            data-testid="asr-outage-keypad-banner"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-primary bg-primarySoft p-3.5 text-sm font-semibold text-ink"
          >
            <span>
              {isTe
                ? "వాయిస్ తాత్కాలికంగా అందుబాటులో లేదు — కీప్యాడ్‌తో సులభంగా కొనసాగండి."
                : "Voice is offline right now — continue easily using the number keypad."}
            </span>
            <button
              type="button"
              onClick={() => onOpenExpenseSafety("1500")}
              className="min-h-[44px] rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
            >
              {isTe ? "కీప్యాడ్ తెరువు" : "Open Keypad"}
            </button>
          </div>
        )}
      </section>

      {/* Privacy & Shared-Phone PIN */}
      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
            <KeyRound className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <h3 className="text-base font-bold text-ink">{t.flows.f01.consentsHeading}</h3>
        </div>
        <p className="text-sm text-inkMuted">
          {isTe
            ? "మీరు ఎప్పుడైనా ఈ అనుమతులను ఆన్ లేదా ఆఫ్ చేయవచ్చు."
            : "Turn these permissions on or off anytime you wish."}
        </p>

        <div className="space-y-2.5">
          {CONSENT_ITEMS.map((item) => (
            <div
              key={item.key}
              className="flex items-center justify-between gap-3 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-3"
            >
              <label htmlFor={`consent-${item.key}`} className="text-sm font-semibold text-ink">
                {isTe ? item.te : item.en}
              </label>
              <Switch.Root
                id={`consent-${item.key}`}
                checked={Boolean(consents[item.key])}
                onCheckedChange={(checked) => void handleConsentToggle(item.key, checked)}
                className="relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border border-borderSubtle bg-surfaceRaised data-[state=checked]:bg-primary"
              >
                <Switch.Thumb className="block h-6 w-6 translate-x-1 rounded-full bg-ink transition-transform data-[state=checked]:translate-x-7 data-[state=checked]:bg-primaryInk" />
              </Switch.Root>
            </div>
          ))}
        </div>

        <button
          type="button"
          data-testid="save-pin-demo-btn"
          onClick={() => void handleSetPin()}
          className="min-h-[52px] w-full rounded-2xl border border-primary bg-primarySoft px-4 py-3 text-sm font-bold text-primary"
        >
          {pinSaved
            ? isTe
              ? "4-అంకెల ఫోన్ PIN సిద్ధంగా ఉంది ✓"
              : "4-Digit Phone PIN Active ✓"
            : isTe
              ? "4-అంకెల ఫోన్ PIN సెట్ చేయండి"
              : "Set 4-Digit Phone PIN"}
        </button>
      </section>
    </div>
  );
}
