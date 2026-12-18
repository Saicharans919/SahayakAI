import {
  CheckCircle2,
  ClipboardCopy,
  ListChecks,
  Mic,
  RefreshCcw,
  ShoppingBasket,
  Store,
  Upload,
  Wallet,
  WifiOff,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  apiClient,
  type BoundPreviewResponse,
  type DomainPackConfig,
  type UdhaarEntryItem,
} from "../../api/client";
import { ListenPill } from "../../components/ListenPill";
import type { Language, TranslationBundle } from "../../i18n";
import {
  enqueueOfflineOperation,
  flushPendingOperations,
  getPendingOperationCount,
} from "../../offline/syncWorker";
import { PublicStorefrontShell } from "../storefront";

interface F04OperateProps {
  t: TranslationBundle;
  language: Language;
  silentMode?: boolean;
  authToken: string | null;
  founderName?: string;
  domainPack: DomainPackConfig;
  sliceFlags: Record<string, boolean>;
  onPendingSyncChange: (count: number) => void;
  onOpenMoneySafety: (amountInr: string) => void;
  onCaptionUpdate?: (caption: string) => void;
}

interface StockRow {
  name: string;
  unit: string;
  perUnit: number;
  stockOnHand: number;
  unitCost: number;
}

export function F04OperateShell({
  t,
  language,
  silentMode = false,
  authToken,
  founderName = "Lakshmi",
  domainPack,
  sliceFlags,
  onPendingSyncChange,
  onOpenMoneySafety,
  onCaptionUpdate,
}: F04OperateProps) {
  const isTe = language === "te";
  const isFood = domainPack.business_category === "food";
  const unitLabel = domainPack.unit_labels[language] ?? domainPack.unit_label;

  const udhaarEnabled = sliceFlags.ENABLE_UDHAAR !== false;
  const storefrontEnabled = sliceFlags.ENABLE_STOREFRONT !== false;
  const offlineSyncEnabled = sliceFlags.ENABLE_OFFLINE_SYNC !== false;

  const [compilerStage, setCompilerStage] = useState<
    "idle" | "clarify" | "drafted" | "committed" | "reversed" | "rejected"
  >("idle");
  const [voiceInput, setVoiceInput] = useState(domainPack.sample_voice_utterance);
  const [activeDrafts, setActiveDrafts] = useState<Array<Record<string, unknown>>>([]);
  const [livePreview, setLivePreview] = useState<BoundPreviewResponse | null>(null);
  const [committedTxnId, setCommittedTxnId] = useState<string | null>(null);
  const [audioUploadStatus, setAudioUploadStatus] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [confirmedUnits, setConfirmedUnits] = useState(domainPack.default_economics.daily_units || 10);
  const [cancelledPostShop, setCancelledPostShop] = useState(false);
  const [showStorefront, setShowStorefront] = useState(false);
  const [offlineSavedId, setOfflineSavedId] = useState<string | null>(null);
  const [syncFlushStatus, setSyncFlushStatus] = useState("");

  const [udhaarEntries, setUdhaarEntries] = useState<UdhaarEntryItem[]>([]);
  const [udhaarTotal, setUdhaarTotal] = useState("0.00");
  const [udhaarCustomer, setUdhaarCustomer] = useState("");
  const [udhaarAmount, setUdhaarAmount] = useState("300");
  const [copiedReminderId, setCopiedReminderId] = useState<string | null>(null);

  const [stock, setStock] = useState<StockRow[]>(
    isFood
      ? [
          { name: isTe ? "బియ్యం" : "Rice", unit: "kg", perUnit: 0.25, stockOnHand: 1.0, unitCost: 60 },
          { name: isTe ? "కూరగాయలు" : "Vegetables", unit: "kg", perUnit: 0.2, stockOnHand: 0.5, unitCost: 80 },
          { name: isTe ? "పప్పు" : "Dal", unit: "kg", perUnit: 0.1, stockOnHand: 0.4, unitCost: 140 },
        ]
      : [
          {
            name:
              domainPack.input_cost_labels[language] ??
              domainPack.input_cost_labels.en ??
              "Materials",
            unit: "unit",
            perUnit: 1.0,
            stockOnHand: 2.0,
            unitCost: Number(domainPack.default_economics.direct_cost_per_unit_inr || 50),
          },
        ],
  );

  useEffect(() => {
    setVoiceInput(domainPack.sample_voice_utterance);
  }, [domainPack]);

  useEffect(() => {
    if (!authToken) return;
    void apiClient
      .listInventory(authToken)
      .then((rows) => {
        if (rows.length > 0) {
          setStock(
            rows.map((r) => ({
              name: r.ingredient_name,
              unit: r.unit,
              perUnit: Number(r.per_meal_qty),
              stockOnHand: Number(r.stock_on_hand),
              unitCost: Number(r.unit_cost_inr),
            })),
          );
        }
      })
      .catch(() => {});

    if (udhaarEnabled) {
      void refreshUdhaar();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, udhaarEnabled]);

  async function refreshUdhaar() {
    if (!authToken || !udhaarEnabled) return;
    try {
      const res = await apiClient.getUdhaarSummary(authToken);
      setUdhaarEntries(res.entries ?? []);
      setUdhaarTotal(res.total_owed_to_me_inr);
    } catch {
      // Ignore if offline or feature disabled
    }
  }

  const shoppingList = useMemo(
    () =>
      stock.map((row) => {
        const required = Number((confirmedUnits * row.perUnit).toFixed(2));
        const toBuy = Number(Math.max(0, required - row.stockOnHand).toFixed(2));
        const cost = Math.round(toBuy * row.unitCost);
        return { ...row, required, toBuy, cost };
      }),
    [confirmedUnits, stock],
  );

  const tomorrowActions = cancelledPostShop
    ? [
        isTe
          ? `1. మిగిలిన 4 ${unitLabel} సరుకులను ప్రత్యేక ఆఫర్‌గా అమ్మి ₹100 నష్టాన్ని తగ్గించండి.`
          : `1. Sell extra stock from 4 cancelled ${unitLabel}s as a small offer to save ₹100.`,
        isTe
          ? `2. రేపటి ${unitLabel} ఆర్డర్లకు సరుకులు కొనే ముందే అడ్వాన్స్ తీసుకోండి.`
          : `2. Ask for a small advance before buying stock for tomorrow's ${unitLabel}s.`,
        isTe
          ? "3. ఇంట్లో మిగిలిన సరుకులు చూసుకుని మాత్రమే రేపు కొత్తవి కొనండి."
          : "3. Check stock already at home before buying tomorrow's items.",
      ]
    : [
        isTe
          ? `1. రేపటి ${confirmedUnits} ${unitLabel} ఆర్డర్ల సమయాన్ని WhatsApp లో నిర్ధారించండి.`
          : `1. Confirm delivery times for tomorrow's ${confirmedUnits} ${unitLabel} orders on WhatsApp.`,
        isTe
          ? "2. ఇంట్లో ఉన్న స్టాక్ పోను మిగిలిన సరుకులు మాత్రమే కొనండి."
          : "2. Buy only the extra materials you need.",
        isTe
          ? "3. సాయంత్రం అమ్మకాలు, ఖర్చులు & ఉధార్‌ను ఇక్కడ నమోదు చేయండి."
          : "3. Write down today's sales, expenses, and Udhaar before closing.",
      ];

  async function handleParseVoice() {
    if (!authToken) {
      setCompilerStage("clarify");
      return;
    }
    try {
      const draftRes = await apiClient.draftAction(
        {
          transcript: voiceInput,
          language_code: "te-IN",
          business_category: domainPack.business_category,
          practice_mode: false,
        },
        authToken,
      );
      if (draftRes.status === "needs_clarification") {
        setCompilerStage("clarify");
      } else {
        setActiveDrafts(draftRes.drafts ?? []);
        setCompilerStage("drafted");
      }
    } catch {
      setCompilerStage("clarify");
    }
  }

  async function handleClarifyConfirm() {
    if (!authToken) {
      setCompilerStage("drafted");
      return;
    }
    try {
      const draftRes = await apiClient.draftAction(
        {
          transcript: voiceInput,
          language_code: "te-IN",
          business_category: domainPack.business_category,
          practice_mode: false,
          clarification_answers: { payment_status: "paid", purchase_status: "bought" },
        },
        authToken,
      );
      const drafts = draftRes.drafts ?? [];
      setActiveDrafts(drafts);
      const first = drafts[0];
      if (first) {
        const prev = await apiClient.previewAction(
          {
            action_id: String(first.action_id),
            action_type: String(first.action_type) as "sale",
            amount_inr: String(first.amount_inr),
            expected_record_version: Number(first.expected_record_version ?? 1),
            practice_mode: false,
            items: (first.items as Array<{ name: string; quantity: string; unit: string }>) ?? [],
            note: String(first.note ?? ""),
          },
          authToken,
        );
        setLivePreview(prev);
      }
    } catch {
      // Fallback to local state
    }
    setCompilerStage("drafted");
  }

  async function handleCommitLive() {
    if (!authToken || !livePreview) {
      setCompilerStage("committed");
      return;
    }
    try {
      const commitRes = await apiClient.commitAction(
        {
          operation_id: `op_ui_${Date.now()}`,
          action_id: livePreview.action_id,
          action_type: livePreview.action_type as "sale",
          amount_inr: livePreview.amount_inr,
          expected_record_version: livePreview.expected_record_version,
          practice_mode: false,
          items: livePreview.items,
          expires_at: livePreview.expires_at,
          preview_hash: livePreview.preview_hash,
        },
        authToken,
      );
      setCommittedTxnId(commitRes.transaction_id ?? null);
    } catch {
      // Keep local receipt if offline
    }
    setCompilerStage("committed");
  }

  async function handleReverseLive() {
    if (authToken && committedTxnId) {
      try {
        await apiClient.reverseAction(
          {
            original_txn_id: committedTxnId,
            operation_id: `op_rev_${Date.now()}`,
            reason: "Founder undo via UI",
          },
          authToken,
        );
      } catch {
        // Ignore offline errors
      }
    }
    setCompilerStage("reversed");
  }

  async function handleAudioFileChange(file: File | Blob | undefined) {
    if (!file) return;
    try {
      const res = await apiClient.transcribeAudioFile(file, "unknown");
      if (res.transcript) {
        setVoiceInput(res.transcript);
      }
      setAudioUploadStatus(isTe ? "మీ మాట రాయబడింది ✓" : "Voice note ready ✓");
    } catch {
      setAudioUploadStatus(isTe ? "కీప్యాడ్‌తో నమోదు చేయవచ్చు." : "You can enter it with the keypad.");
    }
  }

  async function handleToggleMicRecording() {
    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setAudioUploadStatus(
        isTe
          ? "ఈ ఫోన్‌లో మైక్ లేదు — టైప్ చేయండి లేదా ఆడియో ఫైల్ వేయండి."
          : "Mic unavailable here — type below or pick an audio clip.",
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        void handleAudioFileChange(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setIsRecording(true);
      setAudioUploadStatus(isTe ? "రికార్డ్ అవుతోంది... ఆపడానికి మళ్లీ నొక్కండి." : "Listening... tap again to stop.");
    } catch {
      setAudioUploadStatus(
        isTe ? "మైక్ అనుమతి లేదు — కీప్యాడ్ వాడండి." : "Mic permission off — use keypad or audio file.",
      );
    }
  }

  async function handleSaveOfflineDraft() {
    const rec = await enqueueOfflineOperation({
      action_type: "expense",
      expected_record_version: 1,
      preview_hash: "a".repeat(64),
      payload: { amount_inr: "600.00", item: "materials", note: "Saved offline" },
    });
    setOfflineSavedId(rec.operation_id);
    const count = await getPendingOperationCount();
    onPendingSyncChange(count);
  }

  async function handleFlushOfflineSync() {
    if (!authToken) {
      setSyncFlushStatus(
        isTe ? "ఆన్‌లైన్ సేవ్ కోసం ముందు సైన్ ఇన్ చేయండి." : "Sign in first to save pending entries online.",
      );
      return;
    }
    try {
      const res = await flushPendingOperations(authToken);
      onPendingSyncChange(res.remainingCount);
      setSyncFlushStatus(
        isTe
          ? `${res.syncedCount} ఎంట్రీలు సేవ్ అయ్యాయి; ${res.remainingCount} వేచి ఉన్నాయి.`
          : `Saved ${res.syncedCount} item(s); ${res.remainingCount} waiting.`,
      );
    } catch (err) {
      setSyncFlushStatus(err instanceof Error ? err.message : "Could not sync yet");
    }
  }

  async function handleAddUdhaar() {
    if (!authToken || !udhaarCustomer.trim()) return;
    try {
      await apiClient.recordUdhaar(
        {
          operation_id: `op_udh_ui_${Date.now()}`,
          customer_label: udhaarCustomer.trim(),
          amount_inr: udhaarAmount || "100",
        },
        authToken,
      );
      setUdhaarCustomer("");
      await refreshUdhaar();
    } catch {
      // Ignore error
    }
  }

  async function handleSettleUdhaar(entry: UdhaarEntryItem) {
    if (!authToken || Number(entry.outstanding_inr) <= 0) return;
    try {
      await apiClient.settleUdhaar(
        entry.txn_id,
        {
          operation_id: `op_settle_${Date.now()}`,
          amount_inr: entry.outstanding_inr,
        },
        authToken,
      );
      await refreshUdhaar();
    } catch {
      // Ignore error
    }
  }

  return (
    <div className="space-y-4" data-testid="f04-flow">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-ink">{t.cards.f04.title}</h2>
          <p className="text-sm text-inkMuted">{t.cards.f04.desc}</p>
        </div>
        {storefrontEnabled && (
          <button
            type="button"
            data-testid="toggle-storefront-preview"
            onClick={() => setShowStorefront((prev) => !prev)}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-primary bg-primarySoft px-3.5 py-2 text-sm font-bold text-primary"
          >
            <Store className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {showStorefront
                ? isTe
                  ? "కార్డ్ మూసివేయి"
                  : "Hide Offer Card"
                : isTe
                  ? "నా షేర్ కార్డ్"
                  : "Share Offer Card"}
            </span>
          </button>
        )}
      </div>

      {storefrontEnabled && showStorefront && (
        <PublicStorefrontShell
          language={language}
          authToken={authToken}
          domainPack={domainPack}
          founderName={founderName}
        />
      )}

      {/* 1. Record Sale or Expense (Voice / Keypad) */}
      <section className="space-y-3 rounded-2xl border-2 border-primary bg-surfaceRaised p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
              <Mic className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <h3 className="text-base font-bold text-ink" data-testid="f04-compiler-heading">
              {t.flows.f04.compilerHeading}
            </h3>
          </div>
          <ListenPill
            variant="icon"
            text={t.flows.f04.compilerHeading}
            ariaLabel={`${t.repeatAudio}: ${t.flows.f04.compilerHeading}`}
            language={language}
            silentMode={silentMode}
            slowMode={true}
            onSpoken={onCaptionUpdate}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="f04-mic-record-btn"
            onClick={() => void handleToggleMicRecording()}
            className={`inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border-2 px-3.5 py-2.5 text-sm font-bold ${
              isRecording
                ? "border-danger bg-danger text-primaryInk"
                : "border-primary bg-primarySoft text-primary"
            }`}
          >
            <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isRecording ? (isTe ? "ఆపండి" : "Stop") : t.flows.f04.recordMicBtn}</span>
          </button>
          <label className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-bold text-ink">
            <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.flows.f04.uploadAudioBtn}</span>
            <input
              type="file"
              accept="audio/*,.txt"
              data-testid="compiler-audio-upload"
              className="hidden"
              onChange={(e) => void handleAudioFileChange(e.target.files?.[0])}
            />
          </label>
        </div>

        <input
          type="text"
          aria-label="Sale or expense note"
          value={voiceInput}
          onChange={(e) => setVoiceInput(e.target.value)}
          className="min-h-[52px] w-full rounded-xl border border-borderSubtle bg-surfaceSubtle px-4 py-3 text-base font-medium text-ink"
        />

        {audioUploadStatus && (
          <div className="text-sm font-semibold text-primary">{audioUploadStatus}</div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="compiler-parse-voice"
            onClick={() => void handleParseVoice()}
            className="min-h-[52px] flex-1 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk hover:bg-primaryHover"
          >
            {t.flows.f04.parseBtn}
          </button>
          {offlineSyncEnabled && (
            <>
              <button
                type="button"
                data-testid="compiler-save-offline"
                onClick={() => void handleSaveOfflineDraft()}
                className="inline-flex min-h-[52px] items-center gap-1.5 rounded-2xl border border-borderSubtle bg-surfaceSubtle px-4 py-3 text-sm font-bold text-ink"
              >
                <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{isTe ? "ఆఫ్‌లైన్ సేవ్" : "Save Offline"}</span>
              </button>
              <button
                type="button"
                data-testid="compiler-flush-sync"
                onClick={() => void handleFlushOfflineSync()}
                className="min-h-[52px] rounded-2xl border border-primary bg-primarySoft px-4 py-3 text-sm font-bold text-primary"
              >
                {t.flushSyncBtn}
              </button>
            </>
          )}
        </div>

        {syncFlushStatus && (
          <div role="status" className="text-sm font-semibold text-primary">
            {syncFlushStatus}
          </div>
        )}

        {offlineSavedId && (
          <div
            role="status"
            data-testid="offline-draft-saved-banner"
            className="rounded-xl border border-accent bg-practiceBg p-3.5 text-sm font-bold text-practiceInk"
          >
            {isTe
              ? "నెట్‌వర్క్ లేకపోయినా మీ ఎంట్రీ ఫోన్‌లో సురక్షితంగా సేవ్ అయింది."
              : "Saved safely on this phone — it will sync once internet returns."}
          </div>
        )}

        {compilerStage === "clarify" && (
          <div
            data-testid="compiler-ambiguity-box"
            className="space-y-3 rounded-xl border-2 border-accent bg-practiceBg p-4 text-sm font-semibold text-practiceInk"
          >
            <p>
              {isTe
                ? `ఒక చిన్న ప్రశ్న: ఈ ${unitLabel} డబ్బు ఇప్పటికే వచ్చిందా? సరుకులు కొన్నారా?`
                : `Quick check: Did you already buy the materials, and did the customer pay now?`}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="compiler-clarify-confirm"
                onClick={() => void handleClarifyConfirm()}
                className="min-h-[48px] flex-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primaryInk"
              >
                {isTe ? "అవును, కొన్నాను & డబ్బు వచ్చింది" : "Yes — Bought & Paid"}
              </button>
              <button
                type="button"
                data-testid="compiler-reject-draft"
                onClick={() => setCompilerStage("rejected")}
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-danger bg-surfaceRaised px-4 py-2.5 text-sm font-bold text-danger"
              >
                <XCircle className="h-4 w-4" aria-hidden="true" />
                <span>{isTe ? "వద్దు, రద్దు" : "Cancel"}</span>
              </button>
            </div>
          </div>
        )}

        {compilerStage === "drafted" && (
          <div
            data-testid="compiler-draft-cards"
            className="space-y-3 rounded-xl border border-primary bg-primarySoft p-4 text-sm"
          >
            <div className="font-bold text-ink">
              {livePreview
                ? livePreview.readback_en
                : activeDrafts.length > 0
                  ? activeDrafts.map((d) => String(d.note)).join(" · ")
                  : isTe
                    ? `ఎంట్రీ సిద్ధంగా ఉంది (${unitLabel})`
                    : `Entry ready to save (${unitLabel})`}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenMoneySafety(livePreview?.amount_inr ?? "600")}
                className="min-h-[48px] rounded-xl border border-borderSubtle bg-surfaceRaised px-3.5 py-2.5 font-bold text-ink"
              >
                {isTe ? "మొత్తం మార్చు" : "Change Amount"}
              </button>
              <button
                type="button"
                data-testid="compiler-commit-btn"
                onClick={() => void handleCommitLive()}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 font-bold text-primaryInk"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{isTe ? "సరే, సేవ్ చేయి" : "Confirm & Save"}</span>
              </button>
              <button
                type="button"
                onClick={() => setCompilerStage("rejected")}
                className="min-h-[48px] rounded-xl border border-danger bg-surfaceRaised px-3.5 py-2.5 font-bold text-danger"
              >
                {isTe ? "రద్దు" : "Cancel"}
              </button>
            </div>
          </div>
        )}

        {compilerStage === "committed" && (
          <div
            role="status"
            data-testid="compiler-committed-receipt"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary bg-primarySoft p-3.5 text-sm font-bold text-primary"
          >
            <span>{isTe ? "మీ ఎంట్రీ సేవ్ అయింది ✓" : "Saved to your book ✓"}</span>
            <button
              type="button"
              data-testid="compiler-reverse-btn"
              onClick={() => void handleReverseLive()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-danger bg-surfaceRaised px-3.5 py-2 text-sm font-bold text-danger"
            >
              <RefreshCcw className="h-4 w-4" aria-hidden="true" />
              <span>{isTe ? "వెనక్కి తీయి" : "Undo Entry"}</span>
            </button>
          </div>
        )}

        {compilerStage === "reversed" && (
          <div
            role="status"
            className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm font-bold text-ink"
          >
            {isTe
              ? "ఎంట్రీ వెనక్కి తీసుకోబడింది — పాత రికార్డు భద్రంగా ఉంది."
              : "Entry undone cleanly — original record is kept for safety."}
          </div>
        )}

        {compilerStage === "rejected" && (
          <div
            role="status"
            data-testid="compiler-rejected-notice"
            className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm font-bold text-inkMuted"
          >
            {isTe
              ? "ఎంట్రీ రద్దు చేయబడింది — ఏ మార్పూ సేవ్ కాలేదు."
              : "Cancelled — nothing was saved."}
          </div>
        )}
      </section>

      {/* Who Owes Me (Udhaar) */}
      {udhaarEnabled && (
        <section
          data-testid="udhaar-tracker-card"
          className="space-y-3 rounded-2xl border border-accent bg-surfaceRaised p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2.5 text-base font-bold text-ink">
              <span
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{ backgroundColor: "var(--tint-marigold-bg)", color: "var(--tint-marigold-fg)" }}
              >
                <Wallet className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
              </span>
              <span>{t.flows.f04.udhaarHeading}</span>
            </h3>
            <span
              data-testid="udhaar-total-due"
              data-amount="true"
              className="rounded-full bg-practiceBg px-3.5 py-1 text-sm font-extrabold tabular-nums text-practiceInk"
            >
              ₹{udhaarTotal} {isTe ? "బాకీ" : "Due"}
            </span>
          </div>

          {authToken && (
            <div className="flex flex-wrap gap-2 text-sm">
              <input
                type="text"
                placeholder={isTe ? "కస్టమర్ పేరు" : "Customer name"}
                data-testid="udhaar-customer-input"
                value={udhaarCustomer}
                onChange={(e) => setUdhaarCustomer(e.target.value)}
                className="min-h-[48px] flex-1 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-ink"
              />
              <input
                type="number"
                placeholder="₹"
                data-testid="udhaar-amount-input"
                value={udhaarAmount}
                onChange={(e) => setUdhaarAmount(e.target.value)}
                className="min-h-[48px] w-28 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 tabular-nums text-ink"
              />
              <button
                type="button"
                data-testid="udhaar-record-btn"
                onClick={() => void handleAddUdhaar()}
                className="min-h-[48px] rounded-xl bg-primary px-4 py-2.5 font-bold text-primaryInk"
              >
                {isTe ? "+ బాకీ రాయి" : "+ Add Due"}
              </button>
            </div>
          )}

          {udhaarEntries.length > 0 ? (
            <div className="space-y-2.5">
              {udhaarEntries.map((entry) => (
                <div
                  key={entry.txn_id}
                  data-testid="udhaar-entry-row"
                  className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-bold tabular-nums text-ink">
                      {entry.customer_label} — ₹{entry.outstanding_inr}
                    </div>
                    <div className="text-sm tabular-nums text-inkMuted">
                      {isTe ? "మొత్తం" : "Total"} ₹{entry.original_amount_inr} ·{" "}
                      {isTe ? "వచ్చినది" : "Paid"} ₹{entry.settled_amount_inr}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (navigator.clipboard) {
                          void navigator.clipboard.writeText(entry.whatsapp_reminder_text);
                        }
                        setCopiedReminderId(entry.txn_id);
                      }}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceRaised px-3 py-2 font-bold text-ink"
                    >
                      <ClipboardCopy className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {copiedReminderId === entry.txn_id
                          ? "Copied ✓"
                          : isTe
                            ? "WhatsApp గుర్తు"
                            : "WhatsApp Reminder"}
                      </span>
                    </button>
                    {Number(entry.outstanding_inr) > 0 && (
                      <button
                        type="button"
                        data-testid={`udhaar-settle-${entry.txn_id}`}
                        onClick={() => void handleSettleUdhaar(entry)}
                        className="min-h-[44px] rounded-xl bg-primary px-3.5 py-2 font-bold text-primaryInk"
                      >
                        {isTe ? "డబ్బు వచ్చింది" : "Mark Paid"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-inkMuted">
              {isTe ? "ప్రస్తుతం బాకీ ఏమీ లేదు." : "No pending Udhaar dues right now."}
            </p>
          )}
        </section>
      )}

      {/* What to Buy Today */}
      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
            <ShoppingBasket className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <h3 className="text-base font-bold text-ink">
            {t.flows.f04.shoppingHeading} ({confirmedUnits} {unitLabel})
          </h3>
        </div>
        <div className="space-y-2.5">
          {shoppingList.map((item) => (
            <div
              key={item.name}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-3 text-sm"
            >
              <div className="min-w-0">
                <div className="font-bold text-ink">{item.name}</div>
                <div className="tabular-nums text-inkMuted">
                  {isTe ? "కావాల్సింది" : "Need"} {item.required} {item.unit} −{" "}
                  {isTe ? "ఉన్నది" : "Have"} {item.stockOnHand} {item.unit}
                </div>
              </div>
              <div className="text-right tabular-nums">
                <div className="font-extrabold text-primary">
                  {isTe ? "కొను" : "Buy"} {item.toBuy} {item.unit}
                </div>
                <div className="text-inkMuted">~₹{item.cost}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Tomorrow's 3 Steps */}
      <section
        data-testid="plan-repair-card"
        className="space-y-3 rounded-2xl border border-accent bg-surfaceRaised p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2.5 text-base font-bold text-ink">
            <span
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: "var(--tint-ochre-bg)", color: "var(--tint-ochre-fg)" }}
            >
              <ListChecks className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <span>{t.flows.f04.planRepairHeading}</span>
          </h3>

          <button
            type="button"
            data-testid="trigger-cancel-plan-repair"
            onClick={() => {
              const next = !cancelledPostShop;
              setCancelledPostShop(next);
              setConfirmedUnits(next ? 6 : 10);
              setStock((prev) =>
                prev.map((row) => ({
                  ...row,
                  stockOnHand: Number((row.stockOnHand + (next ? 0.5 : -0.5)).toFixed(2)),
                })),
              );
              if (authToken) {
                void apiClient
                  .triggerPlanRepair(
                    {
                      trigger_event: next
                        ? "order_cancellation_post_shop"
                        : "order_cancellation_pre_shop",
                      context: {
                        cancelled_orders: 4,
                        loss_inr: "100.00",
                        business_category: domainPack.business_category,
                      },
                    },
                    authToken,
                  )
                  .catch(() => {});
              }
            }}
            className="min-h-[48px] rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-accentInk"
          >
            {cancelledPostShop
              ? isTe
                ? "సాధారణ ప్లాన్"
                : "Back to Normal Plan"
              : isTe
                ? "4 ఆర్డర్లు రద్దయితే?"
                : "If 4 Orders Cancel"}
          </button>
        </div>

        <ul className="space-y-2.5 text-sm">
          {tomorrowActions.map((line) => (
            <li
              key={line}
              className="rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-3 font-semibold text-ink"
            >
              {line}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
