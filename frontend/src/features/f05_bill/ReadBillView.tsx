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
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import {
  ApiError,
  apiClient,
  type DocumentRecordResponse,
  type DocumentStatusEntry,
  type DomainPackConfig,
} from "../../api/client";
import { useSession } from "../../app/SessionProvider";
import type { Language, TranslationBundle } from "../../i18n";
import { humanizeDocStatus, humanizeDocType } from "../../i18n/humanize";
import { interpolate, pickLocalized } from "../../i18n/localize";
import { audioController, useAudioState } from "../../voice/audioController";
import { BillManualCheck, billManualOpen } from "./bill-manual-check";
import { BillPracticeExample, billPracticeIntro } from "./bill-practice-example";


type ReviewStatus = "unconfirmed" | "confirmed" | "rejected";
type BillMode = "file" | "practice" | "manual";
import betaWithheld from "../../i18n/beta-bill-withheld.json";
import betaStatus from "../../i18n/beta-bill-status.json";
const withheldCopy = {
  ...betaWithheld,
  en: { title: "Document details hidden", note: "Only the review status is shown here. Rejection does not mean the file was deleted.", reject: "Reject without opening the document" },
  te: { title: "పత్రం వివరాలు దాచాం", note: "ఇక్కడ పరిశీలన స్థితి మాత్రమే కనిపిస్తుంది. తిరస్కరించడం అంటే ఫైల్ తొలగించినట్టు కాదు.", reject: "పత్రం తెరవకుండా తిరస్కరించండి" },
  hi: { title: "दस्तावेज़ की जानकारी छिपी है", note: "यहाँ सिर्फ़ जाँच की स्थिति दिखती है। अस्वीकार करने का मतलब फ़ाइल मिटाना नहीं है।", reject: "दस्तावेज़ खोले बिना अस्वीकार करें" },
} as const;
const statusListCopy = {
  ...betaStatus,
  en: { open: "View recent document statuses", close: "Close statuses", loading: "Loading statuses…", empty: "No recorded document statuses.", failed: "Statuses could not be loaded. Close and try again.", help: "Up to 20 records. This shows the document type and recorded review decision only. It does not open or delete a document.", unknown: "Not known", rejected: "Rejected in review" },
  te: { open: "ఇటీవలి పత్రాల స్థితి చూడండి", close: "స్థితుల జాబితా మూయండి", loading: "స్థితులు తెస్తున్నాం…", empty: "నమోదైన పత్రాల స్థితులు లేవు.", failed: "స్థితులు కనిపించలేదు. మూసి మళ్లీ ప్రయత్నించండి.", help: "ఇటీవలి 20 పత్రాల వరకు రకం, సమీక్ష స్థితి మాత్రమే కనిపిస్తాయి. పత్రం తెరవడం లేదా తొలగించడం జరగదు.", unknown: "తెలియదు", rejected: "సమీక్షలో తిరస్కరించారు" },
  hi: { open: "हाल के दस्तावेज़ों की स्थिति देखें", close: "स्थिति सूची बंद करें", loading: "स्थिति लोड हो रही है…", empty: "कोई दर्ज स्थिति नहीं मिली।", failed: "स्थिति नहीं दिख पाई। बंद करके फिर कोशिश करें।", help: "हाल के 20 दस्तावेज़ों तक केवल प्रकार और समीक्षा का दर्ज निर्णय दिखता है। दस्तावेज़ खुलता या मिटता नहीं है।", unknown: "पता नहीं", rejected: "समीक्षा में अस्वीकार" },
} as const;

function consentRequired(error: unknown) {
  return error instanceof ApiError && error.code === "DOCUMENT_CONSENT_REQUIRED";
}
function withheld(result: unknown) {
  return typeof result === "object" && result !== null && "contents_withheld" in result && result.contents_withheld === true;
}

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
  onPreparePaidExpense?: (paidPaise: number) => void;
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
  onPreparePaidExpense,
}: ReadBillViewProps) {
  const session = useSession();
  const audioState = useAudioState();
  const scope = useMemo(() => ({}), [session.founderId, session.generation, session.phase, session.practiceMode,
    session.hideAmounts, session.hydrating, session.authToken, authToken, hideAmounts, language]);
  const canPractise = !hideAmounts && !session.hideAmounts && !session.hydrating && session.phase !== "locked";
  const [lane, setLane] = useState<{ scope: typeof scope; mode: BillMode }>(() => ({ scope, mode: "file" }));
  const currentLane = useRef(lane);
  const committedScope = useRef<typeof scope | null>(null);
  const pendingFile = useRef(false);
  const practiceShown = canPractise && lane.scope === scope && lane.mode === "practice";
  const intro = billPracticeIntro(language);

  function changeLane(mode: BillMode) {
    const next = { scope, mode };
    currentLane.current = next;
    setLane(next);
    return next;
  }
  function isCurrentLane(mode: BillMode) {
    return committedScope.current === scope && currentLane.current === lane && lane.mode === mode;
  }
  useLayoutEffect(() => {
    committedScope.current = scope;
    if (currentLane.current.scope !== scope) changeLane("file");
    return () => { committedScope.current = null; };
  }, [scope]);
  useEffect(() => {
    const clearLocalLane = () => {
      if (committedScope.current === scope && currentLane.current.mode !== "file") changeLane("file");
    };
    const onVisibility = () => { if (document.visibilityState !== "visible") clearLocalLane(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", clearLocalLane);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", clearLocalLane);
    };
  }, [scope]);


  const ownerScope = useMemo(() => ({}), [session.founderId, session.authToken, session.generation,
    session.phase, session.practiceMode, session.hydrating, authToken]);
  const ownerToken = session.phase === "authenticated" && !!session.founderId && authToken &&
    authToken === session.authToken && !session.practiceMode && !session.hydrating ? authToken : null;
  const localFile = !authToken && (session.phase === "guest" && !session.authToken || session.practiceMode);
  const canManual = canPractise && (!!ownerToken || localFile);
  const manualShown = canManual && lane.scope === scope && lane.mode === "manual";
  const localShown = practiceShown || manualShown;
  const grant = session.consents.find(row => row.purpose === "document_processing");
  const grantKey = JSON.stringify(grant ? [grant.id, grant.status, grant.policy_version, grant.granted_at] : null);
  const [guestConsent, setGuestConsent] = useState(true);
  const [blocked, setBlocked] = useState<{ owner: typeof ownerScope; grant: string } | null>(null);
  const blockRef = useRef(blocked);
  const canReveal = !hideAmounts && !session.hideAmounts && !session.hydrating && session.phase !== "locked";
  const currentBlock = blocked?.owner === ownerScope && blocked.grant === grantKey;
  const reportedConsent = ownerToken ? grant?.status === "granted" && !currentBlock : localFile && guestConsent;
  const hasDocConsent = canReveal && reportedConsent;
  const privacy = useMemo(() => ({ scope, hasDocConsent }), [scope, grantKey, hasDocConsent, currentBlock]);
  const activePrivacy = useRef<typeof privacy | null>(null);
  const historyRevision = useRef(0);
  const consentRevision = useRef(0);
  const billAudio = useRef<string | null>(null);
  const pendingUploadAbort = useRef<AbortController | null>(null);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [docType, setDocType] = useState<DocTypeOption>("supplier_bill");
  const [uploading, setUploading] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  type RecordPointer = { scope: typeof scope; id: string; state: ReviewStatus };
  type FileSummary = { privacy: typeof privacy; text: string; legible: boolean; blurry: boolean; redactions: number; attempts: number; ownerFile: boolean };
  type HistoryRow = Pick<DocumentRecordResponse, "id" | "doc_type" | "confirmation_status">;
  const [documentRef, setDocumentRef] = useState<RecordPointer | null>(null);
  const [details, setDetails] = useState<FileSummary | null>(null);
  const [history, setHistory] = useState<{ privacy: typeof privacy; rows: HistoryRow[] } | null>(null);
  const record = documentRef?.scope === scope ? documentRef : null;
  const visibleDetails = hasDocConsent && details?.privacy === privacy && !localShown ? details : null;
  const savedDocs = hasDocConsent && history?.privacy === privacy ? history.rows : [];
  const currentStep = visibleDetails ? step : 1;
  type StatusTicket = { privacy: typeof privacy; lane: typeof lane };
  type StatusView = { ticket: StatusTicket; phase: "loading" | "ready" | "error"; rows: DocumentStatusEntry[] };
  const [statusView, setStatusView] = useState<StatusView | null>(null);
  const statusRequest = useRef<StatusTicket | null>(null);
  const [statusEpoch, setStatusEpoch] = useState<object>(() => ({}));
  const statusEpochRef = useRef(statusEpoch);
  const mayViewStatuses = !!ownerToken && canReveal && !hasDocConsent && !localShown;
  const currentStatuses = mayViewStatuses && statusView?.ticket.privacy === privacy &&
    statusView.ticket.lane === lane ? statusView : null;
  const statusText = statusListCopy[language];

  function dismissStatusView() {
    statusRequest.current = null;
    setStatusView(null);
    const next = {};
    statusEpochRef.current = next;
    setStatusEpoch(next);
  }
  useLayoutEffect(() => {
    statusRequest.current = null;
    setStatusView(null);
    return () => { statusRequest.current = null; };
  }, [privacy, lane]);
  useEffect(() => {
    const visibility = () => { if (document.visibilityState !== "visible") dismissStatusView(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", dismissStatusView);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", dismissStatusView);
    };
  }, []);

  function viewRecordedStatuses() {
    if (!mayViewStatuses || !ownerToken || !isCurrentLane("file") || !isLiveBasis(privacy) ||
        statusEpochRef.current !== statusEpoch || statusRequest.current) return;
    const ticket = { privacy, lane };
    statusRequest.current = ticket;
    setStatusView({ ticket, phase: "loading", rows: [] });
    const stillCurrent = () => statusRequest.current === ticket && statusEpochRef.current === statusEpoch &&
      isCurrentLane("file") && isLiveBasis(privacy);
    void apiClient.listDocumentStatuses(ownerToken).then(response => {
      if (!stillCurrent()) return;
      // Select the three allowed fields even if an old server returns extra data.
      const rows = response.slice(0, 20).map((row): DocumentStatusEntry => ({
        id: row.id,
        doc_type: ["supplier_bill", "application_form", "bank_rejection_letter"].includes(row.doc_type) ? row.doc_type : "unknown",
        confirmation_status: ["unconfirmed", "confirmed", "rejected"].includes(row.confirmation_status) ? row.confirmation_status : "unknown",
      }));
      setStatusView({ ticket, phase: "ready", rows });
    }).catch(() => { if (stillCurrent()) setStatusView({ ticket, phase: "error", rows: [] }); });
  }
  const statusOnly = !localShown && canReveal && !!ownerToken && !!record && !visibleDetails;
  const resultText = visibleDetails?.text?.trim() || undefined;
  const confirmationStatus = record?.state ?? "unconfirmed";
  const redactionTotal = visibleDetails?.redactions ?? 0;
  const isBlurry = visibleDetails?.blurry ?? false;
  const spokenSummary = resultText ?? "";

  type Intent = { lane: typeof lane; privacy: typeof privacy } & (
    { kind: "upload"; file: File; docType: DocTypeOption } |
    { kind: "review"; record: RecordPointer; decision: "confirmed" | "rejected" }
  );
  const [intent, setIntent] = useState<Intent | null>(null);
  const claimed = useRef(new WeakSet<Intent>());
  const pendingDecision = useRef(false);
  const recordRef = useRef<RecordPointer | null>(null);

  function clearBillAudio() {
    const text = billAudio.current;
    billAudio.current = null;
    if (text && audioController.getSnapshot().lastText === text) audioController.stop(true);
  }
  function hideContents() {
    ++historyRevision.current;
    pendingUploadAbort.current?.abort();
    setIntent(null);
    setHistory(null);
    setDetails(null);
    setError(null);
    setStep(1);
    clearBillAudio();
  }
  function setPointer(next: RecordPointer | null) {
    recordRef.current = next;
    setDocumentRef(next);
  }
  function isLiveBasis(want: typeof privacy) {
    return activePrivacy.current === want && committedScope.current === want.scope && document.visibilityState === "visible";
  }
  function canRead(want: typeof privacy) {
    return isLiveBasis(want) && want.hasDocConsent && document.visibilityState === "visible" &&
      !(blockRef.current?.owner === ownerScope && blockRef.current.grant === grantKey);
  }
  function blockRead() {
    if (blockRef.current?.owner !== ownerScope || blockRef.current.grant !== grantKey) {
      const next = { owner: ownerScope, grant: grantKey };
      blockRef.current = next;
      activePrivacy.current = null;
      setBlocked(next);
    }
    hideContents();
  }
  function moveToStart() {
    if (!isCurrentLane("file") || !isLiveBasis(privacy)) return;
    changeLane("file");
    setPointer(null);
    setDetails(null);
    setStep(1);
    setError(null);
    clearBillAudio();
  }

  const lastPrivacy = useRef(privacy);
  useLayoutEffect(() => {
    if (lastPrivacy.current !== privacy) {
      lastPrivacy.current = privacy;
      hideContents();
      if (recordRef.current?.scope !== scope) setPointer(null);
    }
    activePrivacy.current = privacy;
    return () => { activePrivacy.current = null; ++historyRevision.current; pendingUploadAbort.current?.abort(); clearBillAudio(); };
  }, [privacy]);

  function loadHistory(token: string, basis: typeof privacy) {
    if (!canRead(basis) || currentLane.current.mode !== "file") return;
    const request = ++historyRevision.current;
    void apiClient.listDocuments(token).then(rows => {
      if (!canRead(basis) || request !== historyRevision.current) return;
      // History only needs a label and state; do not retain the returned document body.
      setHistory({ privacy: basis, rows: rows.map(({ id, doc_type, confirmation_status }) => ({ id, doc_type, confirmation_status })) });
    }).catch(error => {
      if (canRead(basis) && request === historyRevision.current && consentRequired(error)) blockRead();
    });
  }
  useEffect(() => {
    if (ownerToken) loadHistory(ownerToken, privacy);
  }, [ownerToken, privacy]);

  async function handleGrantConsent(checked: boolean) {
    if (!isCurrentLane("file") || !isLiveBasis(privacy) || !canReveal) return;
    if (!ownerToken) {
      if (localFile) {
        if (!checked) { activePrivacy.current = null; hideContents(); }
        setGuestConsent(checked);
      }
      return;
    }
    const ticket = ++consentRevision.current;
    if (!checked) {
      changeLane("file");
      blockRead();
    }
    try {
      await apiClient.updateConsent({
        purpose: "document_processing", action: checked ? "grant" : "withdraw", policy_version: "2025-11-13",
      }, ownerToken);
      if (committedScope.current === scope && consentRevision.current === ticket) await session.refreshConsents();
    } catch {
      if (committedScope.current === scope && consentRevision.current === ticket) setError(t.flows.f05.docUploadError);
    }
  }

  function handleUploadFile(file: File | undefined) {
    if (!file || !isCurrentLane("file") || !canRead(privacy) || pendingFile.current || pendingDecision.current) return;
    const fileLane = changeLane("file");
    setPointer(null);
    setDetails(null);
    setError(null);
    if (!ownerToken && localFile) {
      setDetails({ privacy, text: interpolate(t.flows.f05.fileReadyNotice, { name: file.name }), legible: false, blurry: false, redactions: 0, attempts: 0, ownerFile: false });
      setStep(2);
      return;
    }
    if (!ownerToken) return;
    setUploading(true);
    setIntent({ kind: "upload", file, docType, lane: fileLane, privacy });
  }

  function handleDecision(decision: "confirmed" | "rejected") {
    if (!ownerToken || !record || record.state !== "unconfirmed" || pendingDecision.current || !canReveal ||
        !isCurrentLane("file") || !isLiveBasis(privacy) || recordRef.current !== record) return;
    if (decision === "confirmed" && (!visibleDetails?.legible || !resultText || !canRead(privacy) || currentStep !== 3)) return;
    const requestLane = changeLane("file");
    setError(null);
    setReviewing(true);
    setIntent({ kind: "review", decision, record, lane: requestLane, privacy });
  }

  // Requests are issued only from the committed lane and current privacy
  // lease. Same-turn consent loss/Hide/owner reset retires queued commands.
  useEffect(() => {
    if (!intent || !ownerToken || claimed.current.has(intent)) return;
    const token = ownerToken;
    const request = intent;
    const current = () => isLiveBasis(request.privacy) && currentLane.current === request.lane && request.lane.mode === "file";
    claimed.current.add(request);
    setIntent(null);
    const permitted = current() && (request.kind === "review" && request.decision === "rejected" || canRead(request.privacy));
    if (!permitted) { setUploading(false); setReviewing(false); setIntent(null); return; }
    if (request.kind === "upload") {
      pendingFile.current = true;
      const abort = new AbortController();
      pendingUploadAbort.current = abort;
      void (async () => {
        try {
          const prepared = await compressImageForUpload(request.file);
          if (!current() || !canRead(request.privacy)) return;
          const res = await apiClient.uploadDocumentFile(prepared, request.docType, domainPack.business_category, token, language, abort.signal);
          if (!current() || !canRead(request.privacy)) return;
          const summary = pickLocalized(language, {
            te: res.plain_telugu_summary, hi: res.plain_hindi_summary, en: res.plain_english_summary,
          });
          setPointer({ scope, id: res.document_id, state: res.confirmation_status });
          setDetails({ privacy: request.privacy, ownerFile: true, legible: res.is_legible === true, blurry: res.is_legible === false,
            text: res.is_legible === false && res.retry_hint ? res.retry_hint : summary,
            redactions: Object.values(res.redaction_counts ?? {}).reduce((a, b) => a + b, 0), attempts: res.tool_calls_attempted });
          setStep(2);
          loadHistory(token, request.privacy);
        } catch (error) {
          if (!current()) return;
          if (consentRequired(error)) blockRead();
          else setError(t.flows.f05.docUploadError);
        } finally {
          pendingFile.current = false;
          if (pendingUploadAbort.current === abort) pendingUploadAbort.current = null;
          setUploading(false);
          setIntent(prev => prev === request ? null : prev);
        }
      })();
    } else if (recordRef.current === request.record) {
      pendingDecision.current = true;
      void (async () => {
        try {
          const updated = await apiClient.confirmDocument(request.record.id, request.decision, token);
          if (!current() || recordRef.current !== request.record) return;
          if (withheld(updated)) {
            blockRead();
            if (updated.id === request.record.id && request.decision === "rejected" && updated.confirmation_status === "rejected") {
              setPointer({ ...request.record, state: "rejected" });
            } else {
              setError(t.flows.f05.docUploadError);
            }
            return;
          }
          if (updated.id !== request.record.id || updated.confirmation_status !== request.decision) {
            setError(t.flows.f05.docUploadError);
            return;
          }
          setPointer({ ...request.record, state: request.decision });
          if (canRead(request.privacy)) loadHistory(token, request.privacy);
        } catch (error) {
          if (!current()) return;
          if (consentRequired(error)) blockRead();
          else setError(t.flows.f05.docUploadError);
        } finally {
          pendingDecision.current = false;
          setReviewing(false);
          setIntent(prev => prev === request ? null : prev);
        }
      })();
    } else {
      setReviewing(false);
      setIntent(null);
    }
  }, [intent, privacy, ownerToken]);

  const labels = withheldCopy[language];

  return (
    <div className="daybook-bill" data-testid="read-bill-view">
      <header className="daybook-bill-heading">
        <h1>{t.bill.title}</h1>
        {!localShown && <>
        <p>{interpolate(t.bill.stepLabel, { step: currentStep })}</p>
        <ol aria-label={t.bill.title}>
          {[t.bill.step1Title, t.bill.step2Title, t.bill.step3Title].map((label, index) => (
            <li key={index} aria-current={index + 1 === currentStep ? "step" : undefined}>{label}</li>
          ))}
        </ol>
        </>}
      </header>
      <div className="daybook-bill-page">
      {!localShown && currentStep === 1 && canPractise && (
        <section lang={intro.lang} className="space-y-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
          <p className="text-sm text-inkMuted">{intro.intro}</p>
          <button type="button" data-testid="bill-practice-open" disabled={uploading}
            className="min-h-[48px] rounded-xl border border-primary bg-primarySoft px-4 py-2 font-bold text-primary disabled:opacity-50"
            onClick={() => {
              if (isCurrentLane("file") && canPractise && !pendingFile.current && document.visibilityState === "visible") changeLane("practice");
            }}>{intro.open}</button>
          {canManual && <button type="button" data-testid="bill-manual-open" disabled={uploading || reviewing}
            className="min-h-[48px] rounded-xl border border-primary px-4 py-2 font-bold text-primary disabled:opacity-50"
            onClick={() => {
              if (isCurrentLane("file") && canManual && !pendingFile.current && !pendingDecision.current &&
                  document.visibilityState === "visible") changeLane("manual");
            }}>{billManualOpen(language)}</button>}
        </section>
      )}
      {practiceShown && <BillPracticeExample language={language}
        isCurrent={() => isCurrentLane("practice") && document.visibilityState === "visible"}
        onDismiss={() => { if (isCurrentLane("practice")) changeLane("file"); }} />}
      {manualShown && <BillManualCheck language={language}
        onPrepare={ownerToken && onPreparePaidExpense ? (paidPaise) => {
          if (isCurrentLane("manual") && committedScope.current === scope && document.visibilityState === "visible") onPreparePaidExpense(paidPaise);
        } : undefined}
        isCurrent={() => isCurrentLane("manual") && document.visibilityState === "visible"}
        onDismiss={() => { if (isCurrentLane("manual")) changeLane("file"); }} />}
      {!localShown && error && (
        <div
          role="alert"
          data-testid="doc-upload-error"
          className="rounded-xl border-2 border-danger bg-dangerSoft px-4 py-3 text-sm font-bold text-dangerInk"
        >
          {error}
        </div>
      )}

      {/* Step 1: Privacy Promise + Consent + Photo/File */}
      {!localShown && currentStep === 1 && (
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
            aria-checked={reportedConsent}
            disabled={(import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" || import.meta.env.VITE_RENDER_AUTH_TEST==="true") || !canReveal || (!ownerToken && !localFile)}
            onClick={() => void handleGrantConsent(!reportedConsent)}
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
              onChange={(e) => { if (isCurrentLane("file")) { changeLane("file"); setDocType(e.target.value as DocTypeOption); } }}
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
        </section>
      )}

      {/* Step 2: Plain-Language Summary + Listen / Stop */}
      {!localShown && currentStep === 2 && (
        <section
          data-testid="doc-sandbox-result"
          data-tool-calls={String(visibleDetails?.attempts ?? 0)}
          className="space-y-4 rounded-2xl border border-borderStrong bg-surfaceRaised p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">
              {isBlurry ? t.bill.blurryRetryTitle : t.bill.step2Title}
            </h2>
            <div className="flex items-center gap-2">
              {!isBlurry && visibleDetails && resultText && (
                <button type="button" data-testid="doc-listen-btn" aria-label={t.repeatAudio}
                  className="min-h-[48px] rounded-full border border-borderStrong px-4 py-2 font-semibold"
                  onClick={() => {
                    if (!isCurrentLane("file") || !canRead(privacy) || !spokenSummary) return;
                    billAudio.current = spokenSummary;
                    void audioController.playServerTts(spokenSummary, { language, silentMode, hideAmounts });
                  }}>{t.repeatAudio}</button>
              )}
              {billAudio.current && audioState.isPlaying && (
                <button
                  type="button"
                  onClick={() => { if (isCurrentLane("file") && canRead(privacy)) clearBillAudio(); }}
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

          {visibleDetails?.ownerFile && (
            <p className="text-sm font-semibold text-inkMuted">
              {interpolate(t.flows.f05.redactionCountLabel, { count: redactionTotal })}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={moveToStart}
              className="min-h-[48px] flex-1 rounded-2xl border border-borderStrong bg-surfaceSubtle px-4 py-3 text-base font-bold text-ink"
            >
              {t.bill.retakeBtn}
            </button>
            {!isBlurry && record && visibleDetails?.ownerFile && (
              <button
                type="button"
                data-testid="bill-next-step-btn"
                onClick={() => { if (isCurrentLane("file") && canRead(privacy)) { changeLane("file"); setStep(3); } }}
                className="min-h-[56px] flex-1 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk"
              >
                {t.bill.nextStepBtn}
              </button>
            )}
          </div>
        </section>
      )}

      {statusOnly && (
        <section data-testid="doc-withheld-state" className="space-y-2 rounded-2xl border border-borderSubtle p-4">
          <h2 className="font-bold">{labels.title}</h2>
          <p>{labels.note}</p>
          <p data-testid="doc-confirmation-status" data-state={confirmationStatus}>{humanizeDocStatus(confirmationStatus, language)}</p>
          {confirmationStatus === "unconfirmed" && (
            <button type="button" data-testid="doc-withheld-reject" disabled={reviewing}
              className="min-h-[48px] rounded-xl border border-borderStrong px-4 py-2 font-semibold"
              onClick={() => handleDecision("rejected")}>{labels.reject}</button>
          )}
          <button type="button" data-testid="doc-withheld-dismiss"
            className="min-h-[48px] rounded-xl border border-borderStrong px-4 py-2" onClick={moveToStart}>
            {t.bill.retakeBtn}
          </button>
        </section>
      )}

      {/* Step 3: Confirm & Save or Discard */}
      {!localShown && currentStep === 3 && (
        <section className="space-y-4 rounded-2xl border-2 border-primary bg-surfaceRaised p-4">
          <h2 className="text-base font-bold text-ink">{t.bill.step3Title}</h2>
          <p className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-4 text-base text-ink">
            {hideAmounts ? t.home.summaryVoiceMasked : (resultText ?? t.flows.f05.billFallbackBody)}
          </p>

          <p data-testid="doc-confirmation-status" data-state={confirmationStatus} className="text-sm font-bold text-primary">
            {interpolate(t.flows.f05.docStatusLabel, {
              status: humanizeDocStatus(confirmationStatus, language),
            })}
          </p>

          {confirmationStatus === "unconfirmed" ? (
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                data-testid="doc-confirm-btn"
                disabled={reviewing || !visibleDetails?.legible || !resultText}
                onClick={() => handleDecision("confirmed")}
                className="inline-flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk"
              >
                <Check className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{t.bill.confirmSaveBtn}</span>
              </button>
              <button
                type="button"
                data-testid="doc-reject-btn"
                disabled={reviewing}
                onClick={() => handleDecision("rejected")}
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
            onClick={moveToStart}
            className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink"
          >
            {t.bill.retakeBtn}
          </button>
        </section>
      )}

      {mayViewStatuses && (
        <section aria-label={statusText.open} className="space-y-2 rounded-2xl border border-borderSubtle p-4">
          {!currentStatuses ? (
            <button type="button" data-testid="doc-status-history-open" className="min-h-[48px] font-semibold" onClick={viewRecordedStatuses}>{statusText.open}</button>
          ) : (
            <div data-testid="doc-status-history-view" className="space-y-2">
              <p>{statusText.help}</p>
              {currentStatuses.phase === "loading" ? <p role="status">{statusText.loading}</p> :
                currentStatuses.phase === "error" ? <p role="alert">{statusText.failed}</p> :
                currentStatuses.rows.length === 0 ? <p>{statusText.empty}</p> : (
                  <ul>{currentStatuses.rows.map(row => (
                    <li key={row.id}>
                      {row.doc_type === "unknown" ? statusText.unknown : humanizeDocType(row.doc_type, language)}
                      {": "}
                      {row.confirmation_status === "unknown" ? statusText.unknown :
                        row.confirmation_status === "rejected" ? statusText.rejected : humanizeDocStatus(row.confirmation_status, language)}
                    </li>
                  ))}</ul>
                )}
              <button type="button" data-testid="doc-status-history-close" className="min-h-[48px] font-semibold"
                onClick={() => {
                  if (statusRequest.current === currentStatuses.ticket && isLiveBasis(privacy) && isCurrentLane("file")) dismissStatusView();
                }}>{statusText.close}</button>
            </div>
          )}
        </section>
      )}

      {/* Recent Documents with humanized types & statuses */}
      {!localShown && ownerToken && savedDocs.length > 0 && (
        <section data-testid="doc-history" className="space-y-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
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
    </div>
  );
}
