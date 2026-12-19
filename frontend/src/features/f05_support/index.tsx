import {
  AlertOctagon,
  CheckCircle2,
  Download,
  FileCheck2,
  Handshake,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  ApiError,
  apiClient,
  type DomainPackConfig,
  type PolicyScreenAllResponse,
  type ReferralResponse,
  type SupportResourceResponse,
} from "../../api/client";
import { useSession } from "../../app/SessionProvider";
import { ListenPill } from "../../components/ListenPill";
import { toBcp47Language, type Language, type TranslationBundle } from "../../i18n";
import {
  formatInr,
  humanizePolicyOutcome,
  humanizeReferralStep,
  humanizeRuleName,
  humanizeSupportCategory,
  humanizeSupportChannel,
} from "../../i18n/humanize";
import { interpolate, pickLocalized } from "../../i18n/localize";
import { useRegisterVoiceFields, VoiceFieldBadge } from "../../voice/VoiceFieldContext";
import type { FounderOnboardingState } from "../f01_understand";

interface F05SupportProps {
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  hideAmounts?: boolean;
  authToken: string | null;
  founderName?: string;
  domainPack: DomainPackConfig;
  sliceFlags: Record<string, boolean>;
  initialSection?: "support" | "connect";
  onboarding?: FounderOnboardingState;
  businessLimitInr: number;
  onCaptionUpdate: (caption: string) => void;
}

const FALLBACK_SCHEMES_BY_CATEGORY = [
  {
    code: "FSSAI_REG_2026",
    name: "FSSAI Basic Registration",
    status: "active",
    outcome: "applicable",
    source: "foscos.fssai.gov.in",
    effective: "2026-04-01",
    categories: ["food"],
  },
  {
    code: "PM_VISHWAKARMA_2023",
    name: "PM Vishwakarma Artisan Support",
    status: "active",
    outcome: "applicable",
    source: "pmvishwakarma.gov.in",
    effective: "2023-09-17",
    categories: ["tailoring", "care_repair", "crafts"],
  },
  {
    code: "PM_SVANIDHI_2020",
    name: "PM SVANidhi Street Vendor Loan",
    status: "active",
    outcome: "applicable",
    source: "pmsvanidhi.mohua.gov.in",
    effective: "2025-04-01",
    categories: ["retail_vending", "food"],
  },
  {
    code: "SHOP_ESTABLISHMENT_TRIAGE",
    name: "State Shop Registration",
    status: "active",
    outcome: "not_applicable",
    source: "labour.gov.in",
    effective: "2024-01-01",
    categories: ["retail_vending", "care_repair", "tailoring", "custom"],
  },
  {
    code: "UDYAM_MICRO_2025",
    name: "Udyam Micro Business Registration",
    status: "active",
    outcome: "applicable",
    source: "udyamregistration.gov.in",
    effective: "2025-04-01",
    categories: ["food", "tailoring", "retail_vending", "care_repair", "tuition", "crafts", "custom"],
  },
  {
    code: "PMMY_MUDRA",
    name: "PMMY (MUDRA) Business Loan",
    status: "active",
    outcome: "applicable",
    source: "jansamarth.in",
    effective: "2024-10-24",
    categories: ["food", "tailoring", "retail_vending", "care_repair", "tuition", "crafts", "custom"],
  },
  {
    code: "PMEGP_KVIC_STATUS",
    name: "PMEGP (KVIC / DIC)",
    status: "paused",
    outcome: "stale_or_paused",
    source: "pmegp.msme.gov.in",
    effective: "2026-04-01",
    categories: ["food", "tailoring", "retail_vending", "care_repair", "tuition", "crafts", "custom"],
  },
] as const;

const REFERRAL_STEPS = [
  "prepared",
  "consent_confirmed",
  "shared",
  "scheduled",
  "visited",
  "outcome_logged",
  "closed",
] as const;

/**
 * Cleanly tabbed Schemes & Local Help screen (OCR/Read a Bill moved to its own 3-step ReadBillView).
 * Zero raw snake_case enums, zero 13x13px bare checkboxes, >=48px targets everywhere.
 */
export function F05SupportShell({
  t,
  language,
  silentMode,
  hideAmounts = false,
  authToken,
  founderName = "",
  domainPack,
  initialSection = "support",
  onboarding,
  businessLimitInr,
  onCaptionUpdate,
}: F05SupportProps) {
  const session = useSession();
  const [activeTab, setActiveTab] = useState<"schemes" | "connect">(
    initialSection === "connect" ? "connect" : "schemes",
  );

  useEffect(() => {
    setActiveTab(initialSection === "connect" ? "connect" : "schemes");
  }, [initialSection]);

  const getLatestConsent = useCallback(
    (purpose: string): boolean | null => {
      for (const row of session.consents) {
        if (row.purpose === purpose) {
          return row.status === "granted";
        }
      }
      return null;
    },
    [session.consents],
  );

  const serverReferralConsent = getLatestConsent("referral_sharing");

  // Founder-supplied policy facts
  const [annualTurnoverInput, setAnnualTurnoverInput] = useState("");
  const [hasCommercialShop, setHasCommercialShop] = useState(false);
  const [isStreetVendor, setIsStreetVendor] = useState(
    domainPack.business_category === "retail_vending",
  );
  const [liveScreened, setLiveScreened] = useState<PolicyScreenAllResponse | null>(null);
  const turnoverRevRef = useRef(0);
  const [turnoverVoicePrev, setTurnoverVoicePrev] = useState<string | null>(null);

  // Connect directory & referrals
  const [resources, setResources] = useState<SupportResourceResponse[]>([]);
  const [selectedResourceId, setSelectedResourceId] = useState<string | null>(null);
  const [activeReferral, setActiveReferral] = useState<ReferralResponse | null>(null);
  const [sharingConsent, setSharingConsent] = useState<boolean>(
    authToken ? serverReferralConsent === true : true,
  );
  const [stepIdx, setStepIdx] = useState(0);
  const [consentBlockedAlert, setConsentBlockedAlert] = useState(false);
  const [fallbackSurfaced, setFallbackSurfaced] = useState(false);
  const [fallbackResource, setFallbackResource] = useState<SupportResourceResponse | null>(null);
  const [referralError, setReferralError] = useState<string | null>(null);
  const [pdfNotice, setPdfNotice] = useState("");
  const [pdfError, setPdfError] = useState<string | null>(null);

  useRegisterVoiceFields("f05_schemes", {
    screenId: "f05_schemes",
    priority: 10,
    fields: [
      {
        name: "annual_turnover_inr",
        label: t.flows.f05.turnoverLabel,
        type: "number",
      },
    ],
    getFieldRevisions: () => ({ annual_turnover_inr: turnoverRevRef.current }),
    applyVoiceUpdates: (updates, baseRevs) => {
      const raw = updates.annual_turnover_inr;
      if (raw === undefined || raw === null) return { applied: [], skipped: [] };
      if (turnoverRevRef.current > (baseRevs.annual_turnover_inr ?? 0)) {
        return { applied: [], skipped: ["annual_turnover_inr"] };
      }
      const cleaned = String(raw).replace(/[^\d.]/g, "");
      if (!cleaned) return { applied: [], skipped: [] };
      setTurnoverVoicePrev(annualTurnoverInput);
      setAnnualTurnoverInput(cleaned);
      return { applied: ["annual_turnover_inr"], skipped: [] };
    },
  });

  useEffect(() => {
    if (authToken && serverReferralConsent !== null) {
      setSharingConsent(serverReferralConsent);
    }
  }, [authToken, serverReferralConsent]);

  const policyAbortRef = useRef<AbortController | null>(null);

  const runPolicyScreening = useCallback(
    (signal?: AbortSignal) => {
      const facts: Record<string, unknown> = {
        business_category: domainPack.business_category,
        kind_of_business: domainPack.business_category,
        has_physical_commercial_shop: hasCommercialShop,
        is_urban_street_vendor: isStreetVendor,
        state: "Telangana",
      };
      if (onboarding?.dailyHours) {
        facts.daily_hours = String(onboarding.dailyHours);
      }
      if (domainPack.business_category === "food") {
        facts.daily_meal_capacity = domainPack.default_economics.daily_units;
      }
      if (annualTurnoverInput.trim()) {
        facts.annual_turnover_inr = annualTurnoverInput.trim();
      }

      void apiClient
        .screenAllSchemes(
          {
            business_category: domainPack.business_category,
            language_code: toBcp47Language(language) as "te-IN",
            facts,
          },
          signal,
        )
        .then((res) => {
          if (!signal?.aborted) setLiveScreened(res);
        })
        .catch((err) => {
          if (signal?.aborted) return;
          if (err instanceof DOMException && err.name === "AbortError") return;
          setLiveScreened(null);
        });
    },
    [
      annualTurnoverInput,
      domainPack.business_category,
      domainPack.default_economics.daily_units,
      hasCommercialShop,
      isStreetVendor,
      language,
      onboarding?.dailyHours,
    ],
  );

  // Debounce turnover/toggle changes by 400ms and abort superseded calls
  useEffect(() => {
    policyAbortRef.current?.abort();
    const controller = new AbortController();
    policyAbortRef.current = controller;
    const timer = setTimeout(() => {
      runPolicyScreening(controller.signal);
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [runPolicyScreening]);

  useEffect(() => {
    void apiClient
      .listSupportResources()
      .then((list) => {
        setResources(list);
        if (list.length > 0 && !selectedResourceId) {
          setSelectedResourceId(list[0]!.id);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!authToken) return;
    void apiClient
      .listReferrals(authToken)
      .then((refs) => {
        if (refs.length > 0 && refs[0]) {
          const ref = refs[0];
          setActiveReferral(ref);
          const idx = REFERRAL_STEPS.indexOf(ref.status);
          if (idx >= 0) setStepIdx(idx);
          if (ref.fallback_surfaced && ref.fallback_resource) {
            setFallbackSurfaced(true);
            setFallbackResource(ref.fallback_resource);
          }
        }
      })
      .catch(() => {});
  }, [authToken]);

  const domainDisplay = domainPack.display_names[language] ?? domainPack.display_names.en ?? "";
  const pitchText = hideAmounts
    ? t.home.summaryVoiceMasked
    : interpolate(t.flows.f05.pitchTemplate, {
        name: founderName || t.appTitle,
        domain: domainDisplay,
        limit: formatInr(businessLimitInr, { showDecimals: false }).replace(/^₹/, ""),
      });

  async function handleDownloadBusinessPackPdf() {
    setPdfError(null);
    setPdfNotice("");
    if (!authToken) {
      window.print();
      return;
    }
    try {
      const blob = await apiClient.downloadBusinessPackPdf(authToken);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sahayakai_${domainPack.business_category}_summary.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setPdfNotice(t.flows.f05.pdfSavedNotice);
    } catch {
      setPdfError(t.flows.f05.pdfErrorNotice);
    }
  }

  async function handleSharingConsentChange(checked: boolean) {
    setSharingConsent(checked);
    if (checked) setConsentBlockedAlert(false);
    setReferralError(null);
    if (authToken) {
      try {
        await apiClient.updateConsent(
          {
            purpose: "referral_sharing",
            action: checked ? "grant" : "withdraw",
            policy_version: "2025-11-13",
          },
          authToken,
        );
        await session.refreshConsents();
      } catch {
        setSharingConsent(!checked);
      }
    }
  }

  async function advanceReferral() {
    setReferralError(null);
    const nextIdx = Math.min(REFERRAL_STEPS.length - 1, stepIdx + 1);
    const nextStep = REFERRAL_STEPS[nextIdx]!;
    if ((nextStep === "consent_confirmed" || nextStep === "shared") && !sharingConsent) {
      setConsentBlockedAlert(true);
      return;
    }
    setConsentBlockedAlert(false);

    if (!authToken) {
      setStepIdx(nextIdx);
      return;
    }

    try {
      let current = activeReferral;
      if (!current) {
        const primaryId = selectedResourceId ?? resources[0]?.id;
        if (!primaryId) {
          setStepIdx(nextIdx);
          return;
        }
        current = await apiClient.createReferral(
          {
            resource_id: primaryId,
            summary_payload: {
              business_category: domainPack.business_category,
              business_limit_inr: businessLimitInr,
            },
          },
          authToken,
        );
        setActiveReferral(current);
      }
      const updated = await apiClient.transitionReferral(
        current.id,
        { target_status: nextStep },
        authToken,
      );
      setActiveReferral(updated);
      const updatedIdx = REFERRAL_STEPS.indexOf(updated.status);
      setStepIdx(updatedIdx >= 0 ? updatedIdx : nextIdx);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 403 || err.code === "SHARING_CONSENT_REQUIRED")) {
        setConsentBlockedAlert(true);
      } else {
        setReferralError(t.flows.f05.referralError);
      }
    }
  }

  async function handleUnresolvedReferral() {
    setReferralError(null);
    if (!authToken) {
      setStepIdx(5);
      setFallbackSurfaced(true);
      return;
    }

    try {
      let current = activeReferral;
      if (!current && sharingConsent) {
        const primaryId = selectedResourceId ?? resources[0]?.id;
        if (primaryId) {
          current = await apiClient.createReferral(
            {
              resource_id: primaryId,
              summary_payload: {
                business_category: domainPack.business_category,
                business_limit_inr: businessLimitInr,
              },
            },
            authToken,
          );
          setActiveReferral(current);
        }
      }
      if (current) {
        const updated = await apiClient.transitionReferral(
          current.id,
          { target_status: "outcome_logged", resolved: false, outcome_notes: "unresolved" },
          authToken,
        );
        setActiveReferral(updated);
        setStepIdx(5);
        setFallbackSurfaced(true);
        if (updated.fallback_resource) {
          setFallbackResource(updated.fallback_resource);
        }
      } else {
        setStepIdx(5);
        setFallbackSurfaced(true);
      }
    } catch {
      setReferralError(t.flows.f05.referralError);
    }
  }

  const schemeCards = liveScreened
    ? liveScreened.items.map((item) => ({
        code: item.evaluation.rule_code,
        name: humanizeRuleName(item.evaluation.rule_code, item.evaluation.scheme_name, language),
        outcomeLabel: humanizePolicyOutcome(item.evaluation.outcome, language),
        isPaused: item.evaluation.outcome === "stale_or_paused",
        desc: pickLocalized(language, {
          te: item.cited_explanation_te,
          hi: item.cited_explanation_hi,
          en: item.cited_explanation_en,
        }),
        meta: `${item.evaluation.source_url} · ${item.evaluation.effective_from}`,
      }))
    : FALLBACK_SCHEMES_BY_CATEGORY.filter((s) =>
        (s.categories as readonly string[]).includes(domainPack.business_category),
      ).map((s) => ({
        code: s.code,
        name: humanizeRuleName(s.code, s.name, language),
        outcomeLabel: humanizePolicyOutcome(s.outcome, language),
        isPaused: s.status === "paused",
        desc: t.flows.f05.schemeFallback[s.code],
        meta: `${s.source} · ${s.effective}`,
      }));

  return (
    <div className="space-y-4" data-testid="f05-flow">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="min-w-0">
          <h1 className="text-lg font-extrabold text-ink">
            {activeTab === "connect" ? t.cards.connect.title : t.flows.f05.tabSchemes}
          </h1>
          <p className="text-sm text-inkMuted">
            {activeTab === "connect" ? t.cards.connect.desc : t.flows.f05.schemesHeading}
          </p>
        </div>
        <ListenPill
          variant="icon"
          text={activeTab === "connect" ? t.cards.connect.desc : t.flows.f05.schemesHeading}
          ariaLabel={`${t.repeatAudio}: ${activeTab === "connect" ? t.cards.connect.title : t.flows.f05.tabSchemes}`}
          language={language}
          silentMode={silentMode}
          hideAmounts={hideAmounts}
          onSpoken={onCaptionUpdate}
        />
      </div>

      {/* Clean 2-Tab Split: Schemes vs Local Contacts & Summary */}
      <div className="grid grid-cols-2 gap-2" role="tablist">
        <button
          type="button"
          role="tab"
          data-testid="f05-tab-schemes"
          aria-selected={activeTab === "schemes"}
          onClick={() => setActiveTab("schemes")}
          className={`min-h-[48px] rounded-xl border px-3 py-2 text-sm font-bold ${
            activeTab === "schemes"
              ? "border-primary bg-primary text-primaryInk"
              : "border-borderStrong bg-surfaceRaised text-ink"
          }`}
        >
          {t.flows.f05.tabSchemes}
        </button>
        <button
          type="button"
          role="tab"
          data-testid="f05-tab-connect"
          aria-selected={activeTab === "connect"}
          onClick={() => setActiveTab("connect")}
          className={`min-h-[48px] rounded-xl border px-3 py-2 text-sm font-bold ${
            activeTab === "connect"
              ? "border-primary bg-primary text-primaryInk"
              : "border-borderStrong bg-surfaceRaised text-ink"
          }`}
        >
          {t.flows.f05.tabLocalHelp}
        </button>
      </div>

      {/* Tab 1: Government Schemes */}
      {activeTab === "schemes" && (
        <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
              <FileCheck2 className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <h2 className="text-base font-bold text-ink">
              {domainDisplay} — {t.flows.f05.schemesHeading}
            </h2>
          </div>

          <div className="space-y-3 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <label htmlFor="f05-turnover-field" className="text-sm font-bold text-ink">
                  {t.flows.f05.turnoverLabel}
                </label>
                {turnoverVoicePrev !== null && (
                  <VoiceFieldBadge
                    fieldName="annual_turnover_inr"
                    label={t.voice.voiceFilledBadge}
                    undoLabel={t.voice.undoFieldBtn}
                    onUndo={() => {
                      turnoverRevRef.current += 1;
                      setAnnualTurnoverInput(turnoverVoicePrev);
                      setTurnoverVoicePrev(null);
                    }}
                  />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="f05-turnover-field"
                  type="number"
                  min="0"
                  data-testid="policy-turnover-input"
                  value={annualTurnoverInput}
                  onChange={(e) => {
                    turnoverRevRef.current += 1;
                    setTurnoverVoicePrev(null);
                    setAnnualTurnoverInput(e.target.value);
                  }}
                  placeholder="0"
                  className={`min-h-[48px] min-w-[140px] flex-1 rounded-xl border px-3.5 py-2 text-base tabular-nums text-ink ${
                    turnoverVoicePrev !== null
                      ? "border-2 border-primary bg-primarySoft"
                      : "border-borderStrong bg-surfaceRaised"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => runPolicyScreening()}
                  className="min-h-[48px] rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
                >
                  {t.flows.f05.screenSchemesBtn}
                </button>
              </div>
            </div>

            {/* >=48px accessible toggle cards replacing 13x13px bare checkboxes */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                role="checkbox"
                aria-checked={hasCommercialShop}
                onClick={() => setHasCommercialShop((v) => !v)}
                className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm font-bold ${
                  hasCommercialShop
                    ? "border-primary bg-primarySoft text-primary"
                    : "border-borderStrong bg-surfaceRaised text-ink"
                }`}
              >
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{t.flows.f05.commercialShopLabel}</span>
              </button>

              <button
                type="button"
                role="checkbox"
                aria-checked={isStreetVendor}
                onClick={() => setIsStreetVendor((v) => !v)}
                className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm font-bold ${
                  isStreetVendor
                    ? "border-primary bg-primarySoft text-primary"
                    : "border-borderStrong bg-surfaceRaised text-ink"
                }`}
              >
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{t.flows.f05.streetVendorLabel}</span>
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {schemeCards.map((s) => (
              <div
                key={s.code}
                data-testid={`scheme-${s.code}`}
                className={`rounded-xl border-2 p-3.5 text-sm ${
                  s.isPaused
                    ? "border-danger bg-dangerSoft"
                    : "border-borderSubtle bg-surfaceSubtle"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-base font-bold text-ink">{s.name}</span>
                  <span
                    className={`rounded-full px-3 py-1 text-sm font-bold ${
                      s.isPaused
                        ? "bg-danger text-dangerSolidInk"
                        : "bg-primarySoft text-primary"
                    }`}
                  >
                    {s.outcomeLabel}
                  </span>
                </div>
                <p className="mt-1.5 text-inkMuted">{s.desc}</p>
                <div className="mt-2 text-sm font-semibold text-primary">{s.meta}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tab 2: Local Contacts & Business Summary */}
      {activeTab === "connect" && (
        <div className="space-y-4">
          <section
            data-testid="business-pack-card"
            className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-ink">{t.flows.f05.businessPackHeading}</h2>
                <span className="mt-1 inline-block rounded-full border border-accent bg-practiceBg px-3 py-0.5 text-sm font-bold text-practiceInk">
                  {t.flows.f05.draftCopyBadge}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <ListenPill
                  text={pitchText}
                  label={t.repeatAudio}
                  ariaLabel={`${t.repeatAudio}: ${t.flows.f05.businessPackHeading}`}
                  language={language}
                  silentMode={silentMode}
                  hideAmounts={hideAmounts}
                  onSpoken={onCaptionUpdate}
                />
                <button
                  type="button"
                  data-testid="download-business-pack-pdf"
                  onClick={() => void handleDownloadBusinessPackPdf()}
                  className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{t.flows.f05.downloadPdfBtn}</span>
                </button>
              </div>
            </div>
            {pdfNotice && <p className="text-sm font-bold text-primary">{pdfNotice}</p>}
            {pdfError && (
              <p role="alert" className="text-sm font-bold text-danger">
                {pdfError}
              </p>
            )}
            <p className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-base text-ink">
              {pitchText}
            </p>
            <p data-testid="shared-phone-pdf-warning" className="text-sm font-semibold text-practiceInk">
              {t.flows.f05.sharedPhoneWarning}
            </p>
          </section>

          <section
            data-testid="connect-referral-card"
            className="space-y-3 rounded-2xl border-2 border-primary bg-surfaceRaised p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2.5 text-base font-bold text-ink">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
                  <Handshake className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
                </span>
                <span>{t.flows.f05.connectHeading}</span>
              </h2>
              <span
                data-testid="referral-current-step"
                className="rounded-full bg-primarySoft px-3.5 py-1 text-sm font-bold tabular-nums text-primary"
              >
                {humanizeReferralStep(REFERRAL_STEPS[stepIdx], language)} ({stepIdx + 1}/7)
              </span>
            </div>

            <div data-testid="connect-resources-list" className="space-y-2 text-sm">
              <p className="font-bold text-inkMuted">{t.flows.f05.directoryHeading}</p>
              {resources.length === 0 ? (
                <p className="text-sm text-inkMuted">{t.flows.f05.noDirectoryItems}</p>
              ) : (
                <div className="space-y-2">
                  {resources.slice(0, 4).map((res) => (
                    <button
                      key={res.id}
                      type="button"
                      onClick={() => setSelectedResourceId(res.id)}
                      aria-pressed={selectedResourceId === res.id}
                      className={`min-h-[48px] w-full rounded-xl border p-3 text-left ${
                        selectedResourceId === res.id
                          ? "border-primary bg-primarySoft text-primary"
                          : "border-borderStrong bg-surfaceSubtle text-ink"
                      }`}
                    >
                      <div className="text-base font-bold">{res.name}</div>
                      <div className="text-sm text-inkMuted">
                        {humanizeSupportCategory(res.category, language)} · {res.district} ·{" "}
                        {humanizeSupportChannel(res.contact_channel, language)}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* >=48px accessible sharing consent toggle */}
            <button
              type="button"
              role="switch"
              data-testid="connect-consent-switch"
              aria-checked={sharingConsent}
              onClick={() => void handleSharingConsentChange(!sharingConsent)}
              className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm font-bold ${
                sharingConsent
                  ? "border-primary bg-primarySoft text-ink"
                  : "border-borderStrong bg-surfaceSubtle text-inkMuted"
              }`}
            >
              <span>{t.flows.f05.consentSharingLabel}</span>
              <span className={sharingConsent ? "text-primary" : "text-inkMuted"}>
                {sharingConsent ? t.preferences.consentGranted : t.preferences.consentWithdrawn}
              </span>
            </button>

            {referralError && (
              <p role="alert" className="text-sm font-bold text-danger">
                {referralError}
              </p>
            )}

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                data-testid="advance-referral-btn"
                onClick={() => void advanceReferral()}
                className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk hover:bg-primaryHover"
              >
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{t.flows.f05.nextStepBtn}</span>
              </button>

              <button
                type="button"
                data-testid="mark-referral-unresolved-btn"
                onClick={() => void handleUnresolvedReferral()}
                className="min-h-[48px] w-full rounded-2xl border border-accent bg-practiceBg px-4 py-3 text-sm font-bold text-practiceInk"
              >
                {t.flows.f05.needBackupBtn}
              </button>
            </div>

            {consentBlockedAlert && (
              <div
                role="alert"
                data-testid="a11-consent-blocked-banner"
                className="flex items-start gap-2.5 rounded-xl border-2 border-danger bg-dangerSoft p-3.5 text-sm font-bold text-dangerInk"
              >
                <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{t.flows.f05.consentBlockedAlert}</span>
              </div>
            )}

            {fallbackSurfaced && (
              <div
                role="status"
                data-testid="a12-fallback-contact-card"
                className="rounded-xl border-2 border-primary bg-primarySoft p-3.5 text-sm"
              >
                <div className="font-bold text-primary">{t.flows.f05.fallbackHeading}</div>
                <p className="mt-1 font-semibold text-ink">
                  {fallbackResource
                    ? `${fallbackResource.name} — ${fallbackResource.district} · ${humanizeSupportChannel(fallbackResource.contact_channel, language)} · ${fallbackResource.address_or_portal}`
                    : t.flows.f05.fallbackDefaultInfo}
                </p>
                <p className="mt-1 text-inkMuted">{t.flows.f05.fallbackAddedNote}</p>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
