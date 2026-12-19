import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ShieldCheck,
  Trash2,
  Upload,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
  apiClient,
  type DocumentRecordResponse,
  type DocumentScanResponse,
  type DomainPackConfig,
} from "../../api/client";
import { useSession } from "../../app/SessionProvider";
import { ListenPill } from "../../components/ListenPill";
import { toBcp47Language, type Language, type TranslationBundle } from "../../i18n";
import { humanizeDocStatus, humanizeDocType } from "../../i18n/humanize";
import { interpolate, pickLocalized } from "../../i18n/localize";
import { audioController, useAudioState } from "../../voice/audioController";

const MAX_OCR_IMAGE_DIM = 1280;
const TARGET_OCR_BYTES = 300 * 1024;

type DocTypeOption = "supplier_bill" | "application_form" | "bank_rejection_letter";

/** Client-side <canvas> resize + JPEG compression for slow-3G bill/letter uploads (<=300KB). */
export async function compressImageForUpload(file: File): Promise<File> {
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

interface ReadBillViewProps {
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  hideAmounts: boolean;
  authToken: string | null;
  domainPack: DomainPackConfig;
  onCaptionUpdate: (caption: string) => void;
}

/**
 * Dedicated 3-step progressive Read a Bill flow, cleanly split out of Local Help (F05):
 * Step 1: Plain-language Privacy Promise + Consent + Take Photo / Choose File
 * Step 2: Plain-language localized summary + Listen / Stop Audio (retry if blurry)
 * Step 3: Confirm & Save or Discard
 */
export function ReadBillView({
  t,
  language,
  silentMode,
  hideAmounts,
  authToken,
  domainPack,
  onCaptionUpdate,
}: ReadBillViewProps) {
  const session = useSession();
  const audioState = useAudioState();

  const getLatestDocConsent = useCallback((): boolean | null => {
    for (const row of session.consents) {
      if (row.purpose === "document_processing") {
        return row.status === "granted";
      }
    }
    return null;
  }, [session.consents]);

  const serverDocConsent = getLatestDocConsent();
  const [guestConsent, setGuestConsent] = useState(true);
  const hasDocConsent = authToken ? serverDocConsent === true : guestConsent;

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [docType, setDocType] = useState<DocTypeOption>("supplier_bill");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeScan, setActiveScan] = useState<DocumentScanResponse | null>(null);
  const [resultText, setResultText] = useState<string | null>(null);
  const [confirmationStatus, setConfirmationStatus] = useState<
    "unconfirmed" | "confirmed" | "rejected"
  >("unconfirmed");
  const [savedDocs, setSavedDocs] = useState<DocumentRecordResponse[]>([]);

  useEffect(() => {
    if (!authToken) return;
    void apiClient
      .listDocuments(authToken)
      .then((docs) => setSavedDocs(docs))
      .catch(() => {});
  }, [authToken]);

  async function handleGrantConsent(checked: boolean) {
    if (!authToken) {
      setGuestConsent(checked);
      return;
    }
    try {
      await apiClient.updateConsent(
        {
          purpose: "document_processing",
          action: checked ? "grant" : "withdraw",
          policy_version: "2025-11-13",
        },
        authToken,
      );
      await session.refreshConsents();
    } catch {
      setError(t.flows.f05.docUploadError);
    }
  }

  async function handleScanSample() {
    setError(null);
    setActiveScan(null);
    setConfirmationStatus("unconfirmed");

    if (!hasDocConsent) return;

    if (!authToken) {
      setResultText(t.flows.f05.billFallbackBody);
      setStep(2);
      return;
    }

    setUploading(true);
    try {
      const res = await apiClient.scanDocument(
        {
          doc_type: docType,
          ocr_text: "Supplier Wholesale Bill — ₹600.00",
          business_category: domainPack.business_category,
          language_code: toBcp47Language(language) as "te-IN",
        },
        authToken,
      );
      setActiveScan(res);
      setConfirmationStatus(res.confirmation_status);
      setResultText(
        pickLocalized(language, {
          te: res.plain_telugu_summary,
          hi: res.plain_hindi_summary,
          en: res.plain_english_summary,
        }),
      );
      setStep(2);
      void apiClient
        .listDocuments(authToken)
        .then((docs) => setSavedDocs(docs))
        .catch(() => {});
    } catch {
      setError(t.flows.f05.docUploadError);
    } finally {
      setUploading(false);
    }
  }

  async function handleUploadFile(file: File | undefined) {
    if (!file || !hasDocConsent) return;
    setError(null);
    setActiveScan(null);
    setConfirmationStatus("unconfirmed");

    if (!authToken) {
      setResultText(interpolate(t.flows.f05.fileReadyNotice, { name: file.name }));
      setStep(2);
      return;
    }

    setUploading(true);
    try {
      const prepared = await compressImageForUpload(file);
      const res = await apiClient.uploadDocumentFile(
        prepared,
        docType,
        domainPack.business_category,
        authToken,
        language,
      );
      setActiveScan(res);
      setConfirmationStatus(res.confirmation_status);
      const summary = pickLocalized(language, {
        te: res.plain_telugu_summary,
        hi: res.plain_hindi_summary,
        en: res.plain_english_summary,
      });
      setResultText(res.is_legible === false && res.retry_hint ? res.retry_hint : summary);
      setStep(2);
      void apiClient
        .listDocuments(authToken)
        .then((docs) => setSavedDocs(docs))
        .catch(() => {});
    } catch {
      setError(t.flows.f05.docUploadError);
    } finally {
      setUploading(false);
    }
  }

  async function handleDecision(decision: "confirmed" | "rejected") {
    if (!authToken || !activeScan) {
      setConfirmationStatus(decision);
      return;
    }
    setError(null);
    try {
      const updated = await apiClient.confirmDocument(activeScan.document_id, decision, authToken);
      setConfirmationStatus(updated.confirmation_status);
      void apiClient
        .listDocuments(authToken)
        .then((docs) => setSavedDocs(docs))
        .catch(() => {});
    } catch {
      setError(t.flows.f05.docUploadError);
    }
  }

  const redactionTotal = activeScan
    ? Object.values(activeScan.redaction_counts ?? {}).reduce((a, b) => a + b, 0)
    : 0;
  const isBlurry = activeScan?.is_legible === false;
  const spokenSummary = hideAmounts ? t.home.summaryVoiceMasked : (resultText ?? "");

  return (
    <div className="space-y-4" data-testid="read-bill-view">
      {/* Clean Header with Step Indicator */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="min-w-0">
          <h1 className="text-lg font-extrabold text-ink">{t.bill.title}</h1>
          <p className="text-sm font-bold text-primary">
            {interpolate(t.bill.stepLabel, { step })}
          </p>
        </div>
        <div className="flex gap-1.5" aria-hidden="true">
          {[1, 2, 3].map((n) => (
            <span
              key={n}
              className={`h-2.5 w-8 rounded-full ${n <= step ? "bg-primary" : "bg-surfaceSubtle"}`}
            />
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          data-testid="doc-upload-error"
          className="rounded-xl border-2 border-danger bg-dangerSoft px-4 py-3 text-sm font-bold text-dangerInk"
        >
          {error}
        </div>
      )}

      {/* Step 1: Privacy Promise + Consent + Photo/File */}
      {step === 1 && (
        <section
          data-testid="doc-sandbox-card"
          className="space-y-4 rounded-2xl border border-borderStrong bg-surfaceRaised p-4"
        >
          <h2 className="flex items-center gap-2 text-base font-bold text-ink">
            <ShieldCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <span>{t.bill.privacyPromiseTitle}</span>
          </h2>
          <p className="rounded-xl border border-primary bg-primarySoft p-3.5 text-base font-medium text-ink">
            {t.bill.privacyPromiseBody}
          </p>

          <button
            type="button"
            role="checkbox"
            data-testid="grant-doc-consent-btn"
            aria-checked={hasDocConsent}
            onClick={() => void handleGrantConsent(!hasDocConsent)}
            className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-bold transition-colors ${
              hasDocConsent
                ? "border-primary bg-primarySoft text-ink"
                : "border-borderStrong bg-surfaceSubtle text-ink"
            }`}
          >
            <span
              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${
                hasDocConsent
                  ? "border-primary bg-primary text-primaryInk"
                  : "border-borderStrong bg-surfaceRaised"
              }`}
              aria-hidden="true"
            >
              {hasDocConsent && <Check className="h-4 w-4" strokeWidth={3} />}
            </span>
            <span>{t.bill.consentCheck}</span>
          </button>

          <label className="block space-y-1.5 text-sm font-bold text-ink">
            <span>{t.bill.docTypeLabel}</span>
            <select
              data-testid="doc-type-select"
              value={docType}
              onChange={(e) => setDocType(e.target.value as DocTypeOption)}
              className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2.5 text-base font-semibold text-ink"
            >
              <option value="supplier_bill">{t.flows.f05.docTypeSupplier}</option>
              <option value="application_form">{t.flows.f05.docTypeApplication}</option>
              <option value="bank_rejection_letter">{t.flows.f05.docTypeBank}</option>
            </select>
          </label>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label
              className={`inline-flex min-h-[56px] cursor-pointer items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk hover:bg-primaryHover ${
                !hasDocConsent || uploading ? "pointer-events-none opacity-50" : ""
              }`}
            >
              <Camera className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t.bill.takePhotoBtn}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                data-testid="doc-camera-upload"
                disabled={!hasDocConsent || uploading}
                className="hidden"
                onChange={(e) => {
                  void handleUploadFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>

            <label
              className={`inline-flex min-h-[56px] cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-borderStrong bg-surfaceSubtle px-4 py-3 text-base font-bold text-ink ${
                !hasDocConsent || uploading ? "pointer-events-none opacity-50" : ""
              }`}
            >
              <Upload className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t.bill.chooseFileBtn}</span>
              <input
                type="file"
                accept="image/*,.pdf,.txt"
                data-testid="doc-file-upload"
                disabled={!hasDocConsent || uploading}
                className="hidden"
                onChange={(e) => {
                  void handleUploadFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </div>

          <button
            type="button"
            data-testid="scan-bill-btn"
            disabled={!hasDocConsent || uploading}
            onClick={() => void handleScanSample()}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border border-primary bg-primarySoft px-4 py-2.5 text-sm font-bold text-primary disabled:opacity-50"
          >
            {uploading ? t.flows.f05.uploadingDoc : t.flows.f05.scanBillBtn}
          </button>
        </section>
      )}

      {/* Step 2: Plain-Language Summary + Listen / Stop */}
      {step === 2 && (
        <section
          data-testid="doc-sandbox-result"
          data-tool-calls={activeScan ? String(activeScan.tool_calls_attempted) : "0"}
          className="space-y-4 rounded-2xl border border-borderStrong bg-surfaceRaised p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">
              {isBlurry ? t.bill.blurryRetryTitle : t.bill.step2Title}
            </h2>
            <div className="flex items-center gap-2">
              {!isBlurry && (
                <ListenPill
                  text={spokenSummary}
                  label={t.repeatAudio}
                  ariaLabel={`${t.repeatAudio}: ${t.bill.title}`}
                  language={language}
                  silentMode={silentMode}
                  hideAmounts={hideAmounts}
                  onSpoken={onCaptionUpdate}
                />
              )}
              {audioState.isPlaying && (
                <button
                  type="button"
                  onClick={() => audioController.stop()}
                  className="inline-flex min-h-[48px] items-center gap-1.5 rounded-full border border-danger bg-dangerSoft px-4 py-2 text-sm font-bold text-dangerInk"
                >
                  <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t.stopAudioBtn}</span>
                </button>
              )}
            </div>
          </div>

          {isBlurry ? (
            <div className="flex items-start gap-2.5 rounded-xl border-2 border-accent bg-practiceBg p-4 text-sm font-bold text-practiceInk">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <p>{resultText || t.bill.blurryRetryBody}</p>
            </div>
          ) : (
            <p className="rounded-xl border border-primary bg-primarySoft p-4 text-base font-medium text-ink">
              {hideAmounts ? t.home.summaryVoiceMasked : (resultText ?? t.flows.f05.billFallbackBody)}
            </p>
          )}

          {activeScan && (
            <p className="text-sm font-semibold text-inkMuted">
              {interpolate(t.flows.f05.redactionCountLabel, { count: redactionTotal })}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="min-h-[48px] flex-1 rounded-2xl border border-borderStrong bg-surfaceSubtle px-4 py-3 text-base font-bold text-ink"
            >
              {t.bill.retakeBtn}
            </button>
            {!isBlurry && (
              <button
                type="button"
                data-testid="bill-next-step-btn"
                onClick={() => setStep(3)}
                className="min-h-[56px] flex-1 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk"
              >
                {t.bill.nextStepBtn}
              </button>
            )}
          </div>
        </section>
      )}

      {/* Step 3: Confirm & Save or Discard */}
      {step === 3 && (
        <section className="space-y-4 rounded-2xl border-2 border-primary bg-surfaceRaised p-4">
          <h2 className="text-base font-bold text-ink">{t.bill.step3Title}</h2>
          <p className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-4 text-base text-ink">
            {hideAmounts ? t.home.summaryVoiceMasked : (resultText ?? t.flows.f05.billFallbackBody)}
          </p>

          <p data-testid="doc-confirmation-status" className="text-sm font-bold text-primary">
            {interpolate(t.flows.f05.docStatusLabel, {
              status: humanizeDocStatus(confirmationStatus, language),
            })}
          </p>

          {confirmationStatus === "unconfirmed" ? (
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                data-testid="doc-confirm-btn"
                onClick={() => void handleDecision("confirmed")}
                className="inline-flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk"
              >
                <Check className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{t.bill.confirmSaveBtn}</span>
              </button>
              <button
                type="button"
                data-testid="doc-reject-btn"
                onClick={() => void handleDecision("rejected")}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-danger bg-dangerSoft px-4 py-3 text-base font-bold text-dangerInk"
              >
                <Trash2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{t.bill.discardBtn}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-primary bg-primarySoft p-3.5 text-sm font-bold text-primary">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{humanizeDocStatus(confirmationStatus, language)}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setStep(1);
              setActiveScan(null);
              setResultText(null);
              setConfirmationStatus("unconfirmed");
            }}
            className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink"
          >
            {t.bill.retakeBtn}
          </button>
        </section>
      )}

      {/* Recent Documents with humanized types & statuses */}
      {authToken && savedDocs.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
          <h3 className="text-sm font-bold text-inkMuted">{t.flows.f05.savedDocsHeading}</h3>
          <ul className="space-y-2">
            {savedDocs.slice(0, 3).map((d) => (
              <li
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm"
              >
                <span className="font-bold text-ink">{humanizeDocType(d.doc_type, language)}</span>
                <span className="font-semibold text-primary">
                  {humanizeDocStatus(d.confirmation_status, language)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
