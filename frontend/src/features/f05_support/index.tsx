import * as Switch from "@radix-ui/react-switch";
import {
  AlertOctagon,
  Camera,
  CheckCircle2,
  Download,
  FileCheck2,
  Handshake,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  ApiError,
  apiClient,
  type DocumentRecordResponse,
  type DocumentScanResponse,
  type DomainPackConfig,
  type PolicyScreenAllResponse,
  type ReferralResponse,
  type SupportResourceResponse,
} from "../../api/client";
import { useSession } from "../../app/SessionProvider";
import { ListenPill } from "../../components/ListenPill";
import { toBcp47Language, type Language, type TranslationBundle } from "../../i18n";
import { interpolate, pickLocalized } from "../../i18n/localize";
import type { FounderOnboardingState } from "../f01_understand";

const MAX_OCR_IMAGE_DIM = 1280;
const TARGET_OCR_BYTES = 300 * 1024;

/** Client-side <canvas> resize + JPEG compression for slow-3G bill/letter uploads (<=300KB). */
async function compressImageForUpload(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= TARGET_OCR_BYTES) {
    return file;
  }
  if (typeof document === "undefined" || typeof Image === "undefined" || typeof URL === "undefined") {
    return file;
  }
  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("image_decode_failed"));
        el.src = objectUrl;
      });
      const longest = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
      const scale = longest > MAX_OCR_IMAGE_DIM ? MAX_OCR_IMAGE_DIM / longest : 1;
      const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
      const height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.drawImage(img, 0, 0, width, height);

      for (const quality of [0.82, 0.65, 0.5]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality),
        );
        if (blob && (blob.size <= TARGET_OCR_BYTES || quality === 0.5)) {
          const baseName = file.name.replace(/\.[^.]+$/, "") || "document";
          return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
        }
      }
      return file;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return file;
  }
}

interface F05SupportProps {
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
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
    effective: "2020-06-01",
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

type DocTypeOption = "supplier_bill" | "application_form" | "bank_rejection_letter";

export function F05SupportShell({
  t,
  language,
  silentMode,
  authToken,
  founderName = "",
  domainPack,
  sliceFlags,
  initialSection = "support",
  onboarding,
  businessLimitInr,
  onCaptionUpdate,
}: F05SupportProps) {
  const session = useSession();
  const docOcrEnabled = sliceFlags.ENABLE_DOC_OCR !== false;

  // Derive document_processing & referral_sharing consents from session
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

  const hasDocConsent = authToken ? getLatestConsent("document_processing") === true : true;
  const serverReferralConsent = getLatestConsent("referral_sharing");

  const [docType, setDocType] = useState<DocTypeOption>("supplier_bill");
  const [docScanned, setDocScanned] = useState(false);
  const [docUploading, setDocUploading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [injectionTested, setInjectionTested] = useState(false);
  const [activeScan, setActiveScan] = useState<DocumentScanResponse | null>(null);
  const [docResultText, setDocResultText] = useState<string | null>(null);
  const [docConfirmationStatus, setDocConfirmationStatus] = useState<
    "unconfirmed" | "confirmed" | "rejected"
  >("unconfirmed");
  const [savedDocs, setSavedDocs] = useState<DocumentRecordResponse[]>([]);

  // Founder-supplied policy facts (NO hardcoded demo assumptions)
  const [annualTurnoverInput, setAnnualTurnoverInput] = useState("");
  const [hasCommercialShop, setHasCommercialShop] = useState(false);
  const [isStreetVendor, setIsStreetVendor] = useState(
    domainPack.business_category === "retail_vending",
  );
  const [liveScreened, setLiveScreened] = useState<PolicyScreenAllResponse | null>(null);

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

  // Debounce turnover/toggle changes by 400ms and cancel superseded in-flight calls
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

  // Load verified Connect directory resources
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

  // Load persisted documents & referrals when authenticated
  useEffect(() => {
    if (!authToken) return;
    void apiClient
      .listDocuments(authToken)
      .then((docs) => setSavedDocs(docs))
      .catch(() => {});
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
  const pitchText = interpolate(t.flows.f05.pitchTemplate, {
    name: founderName || t.appTitle,
    domain: domainDisplay,
    limit: businessLimitInr,
  });

  async function handleGrantDocConsent() {
    if (!authToken) return;
    try {
      await apiClient.updateConsent(
        { purpose: "document_processing", action: "grant", policy_version: "2025-11-13" },
        authToken,
      );
      await session.refreshConsents();
    } catch {
      setDocError(t.flows.f05.docUploadError);
    }
  }

  async function handleScanDoc() {
    setDocError(null);
    setDocScanned(true);
    setInjectionTested(false);
    setDocConfirmationStatus("unconfirmed");
    setActiveScan(null);

    if (!authToken) {
      setDocResultText(null);
      return;
    }

    if (!hasDocConsent) {
      setDocScanned(false);
      return;
    }

    setDocUploading(true);
    try {
      const res = await apiClient.scanDocument(
        {
          doc_type: "supplier_bill",
          ocr_text: "Supplier Wholesale Bill — ₹600.00",
          business_category: domainPack.business_category,
          language_code: toBcp47Language(language) as "te-IN",
        },
        authToken,
      );
      setActiveScan(res);
      setDocConfirmationStatus(res.confirmation_status);
      setDocResultText(
        pickLocalized(language, {
          te: res.plain_telugu_summary,
          hi: res.plain_hindi_summary,
          en: res.plain_english_summary,
        }),
      );
      void apiClient
        .listDocuments(authToken)
        .then((docs) => setSavedDocs(docs))
        .catch(() => {});
    } catch {
      setDocResultText(null);
      setDocError(t.flows.f05.docUploadError);
    } finally {
      setDocUploading(false);
    }
  }

  async function handleUploadFile(file: File | undefined) {
    if (!file) return;
    setDocError(null);
    setInjectionTested(false);
    setDocConfirmationStatus("unconfirmed");
    setActiveScan(null);

    if (!authToken) {
      setDocScanned(true);
      setDocResultText(interpolate(t.flows.f05.fileReadyNotice, { name: file.name }));
      return;
    }

    if (!hasDocConsent) {
      return;
    }

    setDocUploading(true);
    setDocScanned(false);
    try {
      const preparedFile = await compressImageForUpload(file);
      const res = await apiClient.uploadDocumentFile(
        preparedFile,
        docType,
        domainPack.business_category,
        authToken,
        language,
      );
      setActiveScan(res);
      setDocScanned(true);
      setDocConfirmationStatus(res.confirmation_status);
      const localizedSummary = pickLocalized(language, {
        te: res.plain_telugu_summary,
        hi: res.plain_hindi_summary,
        en: res.plain_english_summary,
      });
      setDocResultText(
        res.is_legible === false && res.retry_hint ? res.retry_hint : localizedSummary,
      );
      void apiClient
        .listDocuments(authToken)
        .then((docs) => setSavedDocs(docs))
        .catch(() => {});
    } catch {
      setDocError(t.flows.f05.docUploadError);
      setDocResultText(null);
      setDocScanned(false);
    } finally {
      setDocUploading(false);
    }
  }

  async function handleConfirmDocument(decision: "confirmed" | "rejected") {
    if (!authToken || !activeScan) return;
    setDocError(null);
    try {
      const updated = await apiClient.confirmDocument(
        activeScan.document_id,
        decision,
        authToken,
      );
      setDocConfirmationStatus(updated.confirmation_status);
      void apiClient
        .listDocuments(authToken)
        .then((docs) => setSavedDocs(docs))
        .catch(() => {});
    } catch {
      setDocError(t.flows.f05.docUploadError);
    }
  }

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
        name: item.evaluation.scheme_name,
        outcome: item.evaluation.outcome,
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
        name: s.name,
        outcome: s.outcome,
        isPaused: s.status === "paused",
        desc: t.flows.f05.schemeFallback[s.code],
        meta: `${s.source} · ${s.effective}`,
      }));

  const docStatusLabel =
    docConfirmationStatus === "confirmed"
      ? t.flows.f05.docStatusConfirmed
      : docConfirmationStatus === "rejected"
        ? t.flows.f05.docStatusRejected
        : t.flows.f05.docStatusUnconfirmed;

  const redactionTotal = activeScan
    ? Object.values(activeScan.redaction_counts ?? {}).reduce((a, b) => a + b, 0)
    : 0;

  return (
    <div className="space-y-4" data-testid="f05-flow">
      <div className="flex items-start justify-between gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-ink">
            {initialSection === "connect" ? t.cards.connect.title : t.cards.f05.title}
          </h2>
          <p className="text-sm text-inkMuted">
            {initialSection === "connect" ? t.cards.connect.desc : t.cards.f05.desc}
          </p>
        </div>
        <ListenPill
          variant="icon"
          text={initialSection === "connect" ? t.cards.connect.desc : t.cards.f05.desc}
          ariaLabel={`${t.repeatAudio}: ${initialSection === "connect" ? t.cards.connect.title : t.cards.f05.title}`}
          language={language}
          silentMode={silentMode}
          slowMode={true}
          onSpoken={onCaptionUpdate}
        />
      </div>

      {/* 1. Read a Bill or Bank Letter (ENABLE_DOC_OCR + document_processing consent) */}
      {docOcrEnabled && (
        <section
          data-testid="doc-sandbox-card"
          className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2.5 text-base font-bold text-ink">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
                <Camera className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
              </span>
              <span>{t.flows.f05.docScanHeading}</span>
            </h3>
            {hasDocConsent && (
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2 text-sm font-bold text-ink">
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>{t.flows.f05.uploadPhotoBtn}</span>
                <input
                  type="file"
                  accept="image/*,.pdf,.txt"
                  capture="environment"
                  data-testid="doc-file-upload"
                  className="hidden"
                  onChange={(e) => void handleUploadFile(e.target.files?.[0])}
                />
              </label>
            )}
          </div>

          {!hasDocConsent && authToken ? (
            <div
              role="status"
              data-testid="doc-consent-gate"
              className="space-y-2.5 rounded-xl border-2 border-accent bg-practiceBg p-3.5 text-sm text-practiceInk"
            >
              <p className="font-bold">{t.flows.f05.docConsentTitle}</p>
              <p>{t.flows.f05.docConsentDesc}</p>
              <button
                type="button"
                data-testid="grant-doc-consent-btn"
                onClick={() => void handleGrantDocConsent()}
                className="min-h-[48px] rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
              >
                {t.flows.f05.grantDocConsentBtn}
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label={t.flows.f05.docScanHeading}
                  data-testid="doc-type-select"
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as DocTypeOption)}
                  className="min-h-[44px] rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2 text-sm font-semibold text-ink"
                >
                  <option value="supplier_bill">{t.flows.f05.docTypeSupplier}</option>
                  <option value="application_form">{t.flows.f05.docTypeApplication}</option>
                  <option value="bank_rejection_letter">{t.flows.f05.docTypeBank}</option>
                </select>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="scan-bill-btn"
                  disabled={docUploading}
                  onClick={() => void handleScanDoc()}
                  className="min-h-[48px] flex-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primaryInk disabled:opacity-50"
                >
                  {t.flows.f05.scanBillBtn}
                </button>
              </div>
            </>
          )}

          {docUploading && (
            <p role="status" className="text-sm font-semibold text-inkMuted">
              {t.flows.f05.uploadingDoc}
            </p>
          )}

          {docError && (
            <p role="alert" data-testid="doc-upload-error" className="text-sm font-bold text-danger">
              {docError}
            </p>
          )}

          {docScanned && !docUploading && (
            <div
              role="status"
              data-testid="doc-sandbox-result"
              data-tool-calls={activeScan ? String(activeScan.tool_calls_attempted) : "0"}
              className="space-y-2.5 rounded-xl border border-primary bg-primarySoft p-3.5 text-sm"
            >
              <div className="flex flex-wrap items-center gap-2 font-bold text-primary">
                <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>
                  {injectionTested
                    ? t.flows.f05.injectionResultHeader
                    : t.flows.f05.billResultHeader}
                </span>
              </div>
              <p className="text-ink">
                {docResultText ??
                  (injectionTested
                    ? t.flows.f05.injectionFallbackBody
                    : t.flows.f05.billFallbackBody)}
              </p>

              {activeScan && (
                <>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-inkMuted">
                    <span>
                      {interpolate(t.flows.f05.redactionCountLabel, { count: redactionTotal })}
                    </span>
                    <span
                      data-testid="doc-confirmation-status"
                      className="rounded-full bg-surfaceRaised px-2.5 py-0.5 text-primary"
                    >
                      {interpolate(t.flows.f05.docStatusLabel, { status: docStatusLabel })}
                    </span>
                  </div>
                  {docConfirmationStatus === "unconfirmed" && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        data-testid="doc-confirm-btn"
                        onClick={() => void handleConfirmDocument("confirmed")}
                        className="min-h-[44px] flex-1 rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primaryInk"
                      >
                        {t.flows.f05.confirmDocBtn}
                      </button>
                      <button
                        type="button"
                        data-testid="doc-reject-btn"
                        onClick={() => void handleConfirmDocument("rejected")}
                        className="min-h-[44px] rounded-xl border border-danger bg-surfaceRaised px-3 py-2 text-sm font-bold text-danger"
                      >
                        {t.flows.f05.rejectDocBtn}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {authToken && savedDocs.length > 0 && (
            <div className="space-y-1.5 text-xs">
              <p className="font-bold text-inkMuted">{t.flows.f05.savedDocsHeading}</p>
              <ul className="space-y-1">
                {savedDocs.slice(0, 3).map((d) => (
                  <li
                    key={d.id}
                    className="flex items-center justify-between rounded-lg border border-borderSubtle bg-surfaceSubtle px-3 py-1.5"
                  >
                    <span className="font-semibold text-ink">{d.doc_type}</span>
                    <span className="text-inkMuted">{d.confirmation_status}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* 2. Government Schemes for You (Real founder facts) */}
      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
            <FileCheck2 className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <h3 className="text-base font-bold text-ink">
            {domainDisplay} — {t.flows.f05.schemesHeading}
          </h3>
        </div>

        <div className="space-y-2 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3 text-sm">
          <p className="text-xs font-bold text-inkMuted">{t.flows.f05.factsHeading}</p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min="0"
              data-testid="policy-turnover-input"
              placeholder={t.flows.f05.turnoverPlaceholder}
              aria-label={t.flows.f05.turnoverPlaceholder}
              value={annualTurnoverInput}
              onChange={(e) => setAnnualTurnoverInput(e.target.value)}
              className="min-h-[44px] flex-1 rounded-xl border border-borderSubtle bg-surfaceRaised px-3 py-2 tabular-nums text-ink"
            />
            <button
              type="button"
              onClick={() => runPolicyScreening()}
              className="min-h-[44px] rounded-xl bg-primary px-3.5 py-2 text-sm font-bold text-primaryInk"
            >
              {t.flows.f05.screenSchemesBtn}
            </button>
          </div>
          <div className="flex flex-wrap gap-3 text-xs font-semibold text-ink">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={hasCommercialShop}
                onChange={(e) => setHasCommercialShop(e.target.checked)}
              />
              <span>{t.flows.f05.commercialShopLabel}</span>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={isStreetVendor}
                onChange={(e) => setIsStreetVendor(e.target.checked)}
              />
              <span>{t.flows.f05.streetVendorLabel}</span>
            </label>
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
                <span className="font-bold text-ink">{s.name}</span>
                <span
                  className={`rounded-full px-3 py-0.5 text-sm font-bold ${
                    s.isPaused
                      ? "bg-danger text-white"
                      : "bg-primarySoft text-primary"
                  }`}
                >
                  {s.outcome}
                </span>
              </div>
              <p className="mt-1.5 text-inkMuted">{s.desc}</p>
              <div className="mt-2 text-sm font-semibold text-primary">{s.meta}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. My Business Summary */}
      <section
        data-testid="business-pack-card"
        className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-ink">{t.flows.f05.businessPackHeading}</h3>
            <span className="mt-1 inline-block rounded-full bg-practiceBg px-3 py-0.5 text-sm font-bold text-practiceInk">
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
              slowMode={true}
              onSpoken={onCaptionUpdate}
            />
            <button
              type="button"
              data-testid="download-business-pack-pdf"
              onClick={() => void handleDownloadBusinessPackPdf()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-bold text-primaryInk"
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
        <p data-testid="shared-phone-pdf-warning" className="text-sm font-semibold text-accent">
          {t.flows.f05.sharedPhoneWarning}
        </p>
      </section>

      {/* 4. Local Help Directory & Consent-Gated Referral Steps */}
      <section
        data-testid="connect-referral-card"
        className="space-y-3 rounded-2xl border-2 border-primary bg-surfaceRaised p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2.5 text-base font-bold text-ink">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
              <Handshake className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <span>{t.flows.f05.connectHeading}</span>
          </h3>
          <span
            data-testid="referral-current-step"
            className="rounded-full bg-primarySoft px-3.5 py-1 text-sm font-bold tabular-nums text-primary"
          >
            {REFERRAL_STEPS[stepIdx]} ({stepIdx + 1}/7)
          </span>
        </div>

        {/* Verified Local Directory */}
        <div data-testid="connect-resources-list" className="space-y-2 text-sm">
          <p className="font-bold text-inkMuted">{t.flows.f05.directoryHeading}</p>
          {resources.length === 0 ? (
            <p className="text-xs text-inkMuted">{t.flows.f05.noDirectoryItems}</p>
          ) : (
            <div className="space-y-1.5">
              {resources.slice(0, 4).map((res) => (
                <button
                  key={res.id}
                  type="button"
                  onClick={() => setSelectedResourceId(res.id)}
                  aria-pressed={selectedResourceId === res.id}
                  className={`w-full rounded-xl border p-2.5 text-left ${
                    selectedResourceId === res.id
                      ? "border-primary bg-primarySoft text-primary"
                      : "border-borderSubtle bg-surfaceSubtle text-ink"
                  }`}
                >
                  <div className="font-bold">{res.name}</div>
                  <div className="text-xs text-inkMuted">
                    {res.category} · {res.district} · {res.contact_channel}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-3">
          <label htmlFor="connect-consent-switch" className="text-sm font-bold text-ink">
            {t.flows.f05.consentSharingLabel}
          </label>
          <Switch.Root
            id="connect-consent-switch"
            data-testid="connect-consent-switch"
            checked={sharingConsent}
            onCheckedChange={(checked) => void handleSharingConsentChange(checked)}
            className="relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border border-borderSubtle bg-surfaceRaised data-[state=checked]:bg-primary"
          >
            <Switch.Thumb className="block h-6 w-6 translate-x-1 rounded-full bg-ink transition-transform data-[state=checked]:translate-x-7 data-[state=checked]:bg-primaryInk" />
          </Switch.Root>
        </div>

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
                ? `${fallbackResource.name} — ${fallbackResource.district} · ${fallbackResource.contact_channel} · ${fallbackResource.address_or_portal}`
                : t.flows.f05.fallbackDefaultInfo}
            </p>
            <p className="mt-1 text-inkMuted">{t.flows.f05.fallbackAddedNote}</p>
          </div>
        )}
      </section>
    </div>
  );
}
