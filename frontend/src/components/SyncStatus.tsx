import { useLayoutEffect, useMemo, useRef } from "react";
import { isProofOperation, PROOF_ID_PREFIX } from "../features/entries/expense-recovery-proof";
import { AlertTriangle, CheckCircle2, HelpCircle, RefreshCcw, RotateCcw, Trash2, UploadCloud } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import type { EntryKind } from "../app/taskReducer";
import type { Language, TranslationBundle } from "../i18n";
import { formatInr, humanizeActionType } from "../i18n/humanize";
import { interpolate } from "../i18n/localize";
import { SYNC_UPDATED_EVENT, type PendingOperationRecord, type VerifiedReceiptRecord } from "../offline/db";
import {
  deletePendingOperation,
  flushPendingOperations,
  getOwnerSyncSummary,
  isUnresolvedLegacyOperation,
  isOfflineProofOperation,
  offlineExpenseProofEnabled,
  issueMarkedExpenseFlushLease,
  reconcileAllUnknown,
  reconcileOperation,
} from "../offline/syncWorker";

interface SyncStatusProps {
  registerOfflineProofPrivacy?:(retire:()=>void)=>()=>void;
  t: TranslationBundle;
  language: Language;
  ownerId: string | null;
  authToken: string | null;
  hideAmounts: boolean;
  onPendingCountChange?: (count: number) => void;
  onReopenOperation: (op: {
    actionType: EntryKind;
    item: string;
    amountInr: string;
    note: string;
  }) => void;
  onFirewallRefresh?: () => void;
}

export function SyncStatus({
  registerOfflineProofPrivacy,
  t,
  language,
  ownerId,
  authToken,
  hideAmounts,
  onPendingCountChange,
  onReopenOperation,
  onFirewallRefresh,
}: SyncStatusProps) {
  const [pending, setPending] = useState<PendingOperationRecord[]>([]);
  const [unknown, setUnknown] = useState<PendingOperationRecord[]>([]);
  const [needsReview, setNeedsReview] = useState<PendingOperationRecord[]>([]);
  const [lastReceipt, setLastReceipt] = useState<VerifiedReceiptRecord | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const visit=useMemo(()=>({}),[ownerId,authToken,hideAmounts,language]);
  const live=useRef<object|null>(null);
  const proofCheck=useRef<AbortController|null>(null);
  const proofVersion=useRef(0);
  const [proofRender,setProofRender]=useState(0);
  useLayoutEffect(()=>registerOfflineProofPrivacy?.(()=>{
    proofVersion.current++;
    proofCheck.current?.abort();proofCheck.current=null;
    setProofRender(proofVersion.current);
  }),[registerOfflineProofPrivacy]);
  useLayoutEffect(()=>{
    live.current=visit;
    return ()=>{live.current=null;proofCheck.current?.abort();proofCheck.current=null;};
  },[visit]);
  const current=()=>live.current===visit && !hideAmounts;
  const proofCurrent=()=>current()&&proofVersion.current===proofRender;

  const reload = useCallback(async () => {
    if (!ownerId) {
      setPending([]);
      setUnknown([]);
      setNeedsReview([]);
      setLastReceipt(null);
      onPendingCountChange?.(0);
      return;
    }
    try {
      const summary = await getOwnerSyncSummary(ownerId);
      if(live.current!==visit)return;
      setPending(summary.pending);
      setUnknown(summary.unknown);
      setNeedsReview(summary.needsReview);
      setLastReceipt(summary.lastReceipt);
      onPendingCountChange?.(
        summary.pending.length + summary.unknown.length + summary.needsReview.length,
      );
    } catch {
      // Ignore transient IDB errors
    }
  }, [ownerId, onPendingCountChange, visit]);

  useEffect(() => {
    void reload();
    const handler = () => {
      void reload();
    };
    window.addEventListener(SYNC_UPDATED_EVENT, handler);
    return () => window.removeEventListener(SYNC_UPDATED_EVENT, handler);
  }, [reload]);

  const formatAmt = (raw: unknown) => formatInr(raw as string | number, { hideAmounts });
  const acceptedWithoutReceipt = language==="te"
    ? "పంపిన నమోదులను సర్వర్ స్వీకరించింది. వాటికి నిర్ధారించిన రసీదు ఇక్కడ లేదు."
    : language==="hi" ? "भेजी गई प्रविष्टियाँ सर्वर ने स्वीकार कीं। उनकी पक्की रसीद यहाँ उपलब्ध नहीं है."
    : "The synced entries were accepted. A verified receipt for them is not available here.";
  const legacyOutcomeHeld = language==="te"
    ? "ఈ నమోదు జరిగిందో లేదో ఇంకా నిర్ధారించలేదు. మీ లెక్కల్లో చూసుకోండి. ఇక్కడ మళ్లీ నమోదు చేయవద్దు."
    : language==="hi" ? "यह प्रविष्टि हुई या नहीं, अभी पक्का नहीं है। अपने हिसाब में जाँचें। यहाँ फिर से दर्ज न करें।"
    : "This entry could not be verified. Check your own records. Do not enter it again here.";


  async function handleFlush() {
    // Under the opt-in even a render with only ordinary rows can race a new
    // marked queue row. Bind manual flush to the same synchronous proof
    // generation as Check Again, rather than trusting its rendered rows.
    const scoped=offlineExpenseProofEnabled()||pending.some(isOfflineProofOperation);
    if (!ownerId || !authToken || busy || (scoped&&!proofCurrent())) return;
    const scope=scoped?new AbortController():undefined;
    const marked=scope&&offlineExpenseProofEnabled()?issueMarkedExpenseFlushLease(ownerId,scope.signal,proofCurrent)??undefined:undefined;
    if(offlineExpenseProofEnabled()&&!marked)return;
    if(scope){proofCheck.current?.abort();proofCheck.current=scope;}
    setBusy("flush");
    setNotice("");
    try {
      const res = await flushPendingOperations(authToken, ownerId,Date.now(),scope?.signal,marked);
      if(live.current!==visit||(scope&&(!proofCurrent()||scope.signal.aborted)))return;
      setNotice(interpolate(t.sync.syncedSummary, {
        synced: res.syncedCount,
        remaining: res.remainingCount,
      })+(res.syncedCount>0?" "+acceptedWithoutReceipt:""));
      if (res.syncedCount > 0) {
        onFirewallRefresh?.();
      }
      await reload();
    } finally {
      setBusy(null);
    }
  }

  async function handleReconcileOne(operationId: string) {
    if (!ownerId || !authToken || busy) return;
    setBusy(operationId);
    setNotice("");
    try {
      const seen=[...unknown,...needsReview].find(r=>r.operation_id===operationId);
      if(!seen||!current()||(isOfflineProofOperation(seen)&&(!offlineExpenseProofEnabled()||!proofCurrent())))return;
      const scope=isOfflineProofOperation(seen)?new AbortController():undefined;
      if(scope){proofCheck.current?.abort();proofCheck.current=scope;}
      const guard=scope?proofCurrent:current;
      const res = await reconcileOperation(operationId, authToken, ownerId,guard,seen,scope?.signal);
      if(!guard())return;
      if (res.outcome === "committed" || res.outcome === "reversed") {
        onFirewallRefresh?.();
      }
      await reload();
    } finally {
      setBusy(null);
    }
  }

  async function handleReconcileAll() {
    if (!ownerId || !authToken || busy || !current()) return;
    setBusy("reconcile_all");
    setNotice("");
    try {
      const results = await reconcileAllUnknown(authToken, ownerId, current);
      if(!current())return;
      if (results.some((r) => r.outcome === "committed" || r.outcome === "reversed")) {
        onFirewallRefresh?.();
      }
      await reload();
    } finally {
      setBusy(null);
    }
  }

  async function handleReopen(op: PendingOperationRecord) {
    if(isProofOperation(op)||isOfflineProofOperation(op)||isUnresolvedLegacyOperation(op)||!current())return;
    const allowed: EntryKind[] = ["expense", "sale", "advance", "owner_draw", "udhaar_sale"];
    const actionType: EntryKind = allowed.includes(op.action_type as EntryKind)
      ? (op.action_type as EntryKind)
      : "expense";
    const item = typeof op.payload.item === "string" ? op.payload.item : "";
    const amountRaw = op.payload.amount_inr;
    const amountInr = amountRaw !== undefined && amountRaw !== null ? String(amountRaw).replace(/\.00$/, "") : "";
    const note = typeof op.payload.note === "string" ? op.payload.note : "";
    if(!await deletePendingOperation(op.operation_id,op,current)||!current())return;
    onReopenOperation({ actionType, item, amountInr, note });
  }

  async function handleDiscard(operationId: string) {
    const seen=needsReview.find(r=>r.operation_id===operationId);
    if(operationId.startsWith(PROOF_ID_PREFIX)||!seen||isProofOperation(seen)||isOfflineProofOperation(seen)||isUnresolvedLegacyOperation(seen)||!current())return;
    if(await deletePendingOperation(operationId,seen,current)&&current())await reload();
  }

  const hasContent =
    pending.length > 0 || unknown.length > 0 || needsReview.length > 0 || lastReceipt !== null;
  if (!ownerId || !hasContent) {
    return null;
  }

  const reasonText = (reason?: string | null) => {
    if (reason === "preview_expired") return t.sync.needsReviewExpired;
    if (reason === "not_found_on_server") return t.sync.needsReviewNotFound;
    return t.sync.needsReviewRejected;
  };

  return (
    <section
      data-testid="sync-status-panel"
      aria-label={t.sync.title}
      className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-ink">{t.sync.title}</h2>
        {pending.length > 0 && (
          <span
            data-testid="sync-pending-pill"
            className="rounded-full border border-accent bg-practiceBg px-3 py-1 text-sm font-bold tabular-nums text-practiceInk"
          >
            {interpolate(t.sync.pendingCount, { count: pending.length })}
          </span>
        )}
      </div>

      {notice && (
        <p role="status" className="text-sm font-semibold text-primary">
          {notice}
        </p>
      )}

      {/* Pending Sync */}
      {pending.length > 0 && (
        <div
          data-testid="sync-pending-section"
          className="space-y-2 rounded-xl border border-accent bg-practiceBg p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-practiceInk">
              <UploadCloud className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.sync.pendingHeading}</span>
            </span>
            {authToken && (
              <button
                type="button"
                data-testid="sync-flush-btn"
                disabled={busy !== null}
                onClick={() => void handleFlush()}
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-bold text-primaryInk disabled:opacity-50"
              >
                <RefreshCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{busy === "flush" ? t.sync.syncingBtn : t.sync.saveNowBtn}</span>
              </button>
            )}
          </div>
          <ul className="space-y-1.5 text-sm text-ink">
            {pending.map((op) => (
              <li
                key={op.operation_id}
                className="flex items-center justify-between gap-2 rounded-lg bg-surfaceRaised px-3 py-2"
              >
                <span className="min-w-0 truncate font-medium">
                  {!(hideAmounts && (isProofOperation(op)||isOfflineProofOperation(op)||isUnresolvedLegacyOperation(op))) && typeof op.payload.item === "string" && op.payload.item
                    ? op.payload.item
                    : humanizeActionType(op.action_type, language)}
                </span>
                <span className="shrink-0 font-bold tabular-nums">
                  {formatAmt(op.payload.amount_inr)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Unknown (Lost Reply) -> Reconcile via B1 */}
      {unknown.length > 0 && (
        <div
          data-testid="sync-unknown-section"
          className="space-y-2 rounded-xl border-2 border-accent bg-surfaceSubtle p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-ink">
              <HelpCircle className="h-4 w-4 shrink-0 text-practiceInk" aria-hidden="true" />
              <span>{t.sync.unknownHeading}</span>
            </span>
            {authToken && unknown.filter(op=>!isOfflineProofOperation(op)).length > 1 && (
              <button
                type="button"
                data-testid="sync-reconcile-all"
                disabled={busy !== null || hideAmounts}
                onClick={() => void handleReconcileAll()}
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-bold text-primaryInk disabled:opacity-50"
              >
                <span>{busy === "reconcile_all" ? t.sync.reconcilingBtn : t.sync.reconcileBtn}</span>
              </button>
            )}
          </div>
          <p className="text-sm text-inkMuted">{t.sync.unknownDesc}</p>
          <ul className="space-y-2">
            {unknown.map((op) => (
              <li
                key={op.operation_id}
                data-testid={`sync-unknown-item-${op.operation_id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-borderSubtle bg-surfaceRaised px-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <div className="font-bold tabular-nums text-ink">
                    {formatAmt(op.payload.amount_inr)}
                  </div>
                  <div className="truncate text-sm text-inkMuted">
                    {!(hideAmounts && (isProofOperation(op)||isOfflineProofOperation(op)||isUnresolvedLegacyOperation(op))) && typeof op.payload.item === "string" && op.payload.item
                      ? op.payload.item
                      : humanizeActionType(op.action_type, language)}
                  </div>
                </div>
                {authToken && (!isOfflineProofOperation(op)||offlineExpenseProofEnabled()) && (
                  <button
                    type="button"
                    data-testid={`sync-reconcile-${op.operation_id}`}
                    disabled={busy !== null || hideAmounts}
                    onClick={() => void handleReconcileOne(op.operation_id)}
                    className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-primary bg-primarySoft px-3.5 py-2 text-sm font-bold text-primary disabled:opacity-50"
                  >
                    <RefreshCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {busy === op.operation_id ? t.sync.reconcilingBtn : t.sync.reconcileBtn}
                    </span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Needs Review (expired / rejected / 404) */}
      {needsReview.length > 0 && (
        <div
          data-testid="sync-needs-review-section"
          className="space-y-2 rounded-xl border border-danger bg-dangerSoft p-3"
        >
          <div className="flex items-center gap-1.5 text-sm font-bold text-dangerInk">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.sync.needsReviewHeading}</span>
          </div>
          <ul className="space-y-2">
            {needsReview.map((op) => (
              <li
                key={op.operation_id}
                data-testid={`sync-review-item-${op.operation_id}`}
                className="space-y-2 rounded-lg border border-borderSubtle bg-surfaceRaised p-3 text-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold tabular-nums text-ink">
                    {formatAmt(op.payload.amount_inr)}
                  </span>
                  <span className="truncate text-inkMuted">
                    {!(hideAmounts && (isProofOperation(op)||isOfflineProofOperation(op)||isUnresolvedLegacyOperation(op))) && typeof op.payload.item === "string" && op.payload.item
                      ? op.payload.item
                      : humanizeActionType(op.action_type, language)}
                  </span>
                </div>
                <p className="text-sm font-semibold text-dangerInk">{isProofOperation(op)?t.entries.unknownOutcomeNotice:isOfflineProofOperation(op)?legacyOutcomeHeld:
                  isUnresolvedLegacyOperation(op)?legacyOutcomeHeld:reasonText(op.reason)}</p>
                {(isProofOperation(op)||isOfflineProofOperation(op))?(!isOfflineProofOperation(op)||offlineExpenseProofEnabled())?(
                  <button type="button" data-testid={`sync-reconcile-${op.operation_id}`}
                    disabled={!authToken||hideAmounts||busy!==null} onClick={()=>void handleReconcileOne(op.operation_id)}
                    className="min-h-[48px] rounded-xl border px-3 py-2">{t.sync.reconcileBtn}</button>
                ):null:isUnresolvedLegacyOperation(op)?null:(<div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid={`sync-reopen-${op.operation_id}`}
                    onClick={() => void handleReopen(op)}
                    className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-bold text-primaryInk"
                  >
                    <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.sync.reopenBtn}</span>
                  </button>
                  <button
                    type="button"
                    data-testid={`sync-discard-${op.operation_id}`}
                    onClick={() => void handleDiscard(op.operation_id)}
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2 text-sm font-semibold text-ink"
                  >
                    <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.sync.discardBtn}</span>
                  </button>
                </div>)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Last Verified Receipt */}
      {lastReceipt && (
        <div
          data-testid="sync-last-receipt"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary bg-primarySoft px-3.5 py-2.5 text-sm"
        >
          <div className="flex min-w-0 items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-inkMuted">{t.sync.lastReceiptHeading}</div>
              <div className="truncate font-bold text-ink">
                {hideAmounts&&lastReceipt.operation_id.startsWith("ose1_")?humanizeActionType(lastReceipt.action_type,language):lastReceipt.item || humanizeActionType(lastReceipt.action_type, language)} ·{" "}
                {lastReceipt.status === "reversed"
                  ? t.sync.receiptReversed
                  : t.sync.receiptCommitted}
              </div>
            </div>
          </div>
          <span className="shrink-0 text-base font-extrabold tabular-nums text-primary">
            {formatAmt(lastReceipt.amount_inr)}
          </span>
        </div>
      )}
    </section>
  );
}
