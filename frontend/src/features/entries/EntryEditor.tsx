import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Delete,
  RefreshCcw,
  ShieldCheck,
  Info,
  WifiOff,
  X,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { formatApiError } from "../../api/requestPolicy";
import { useSession } from "../../app/SessionProvider";
import { useTask } from "../../app/TaskProvider";
import type { EntryKind, QueuedEntryDraft } from "../../app/taskReducer";
import { ListenPill } from "../../components/ListenPill";
import type { TranslationBundle } from "../../i18n";
import { formatInr, humanizeActionType } from "../../i18n/humanize";
import { interpolate } from "../../i18n/localize";
import { generateOperationId } from "../../offline/operationId";
import { enqueueOfflineOperation, reconcileOperation, offlineExpenseProofEnabled, isOfflineProofOperation } from "../../offline/syncWorker";
import { useRegisterVoiceFields, VoiceFieldBadge } from "../../voice/VoiceFieldContext";
import {
  ALLOWED_ENTRY_KINDS,
  convertIndicDigits,
  hasAmbiguousDigitScript,
  normalizeAmountInput,
  parsePositiveAmountInr,
  validateDraft,
} from "./draft";
import { EntryReceipt } from "./EntryReceipt";
import {
  getLocalizedReadback,
  getLocalizedWarning,
  uncheckedBudgetNote,
  withinReviewedLimitNote,
  isPreviewExpired,
  isReviewValidForDraft,
  requestBoundPreview,
} from "./preview";
import { createSingleFlightGuard, reverseCommittedEntry, submitBoundEntry } from "./submit";

const KEYPAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "BACK"] as const;

interface EntryEditorProps {
  registerOfflineProofPrivacy?:(retire:()=>void)=>()=>void;
  t: TranslationBundle;
  initialAmount?: string;
  initialKind?: EntryKind;
  initialItem?: string;
  initialNote?: string;
  autoStartDraft?: boolean;
  registerVoiceConfirm?: boolean;
  onCommitted?: (amountInr: string) => void;
  onOpenAuth?: () => void;
  onClose?: () => void;
}

export function EntryEditor({
  registerOfflineProofPrivacy,
  t,
  initialAmount = "",
  initialKind = "expense",
  initialItem = "",
  initialNote = "",
  autoStartDraft = true,
  registerVoiceConfirm = false,
  onCommitted,
  onOpenAuth,
  onClose,
}: EntryEditorProps) {
  const session = useSession();
  const task = useTask();
  const language = session.effectiveLanguage;
  const locked = session.phase === "locked";
  const hideAmounts = session.hideAmounts || locked;

  const draft = task.state.draft;
  const draftQueue = task.state.draftQueue;
  const draftQueueIndex = task.state.draftQueueIndex;
  const review = task.state.review;
  const receipt = task.state.receipt;

  // Native keystrokes and unresolved mixed input are displayed only in
  // this editor. The existing draft/cache continues to use canonical ASCII,
  // or an empty amount while mixed input is awaiting manual correction.
  const [manualAmount, setManualAmount] = useState<{
    draftId: string; fieldRevision: number; generation: number; owner: string | null;
    canonical: string; text: string;
  } | null>(null);
  const manualAmountCurrent = !hideAmounts && !receipt && draft && manualAmount &&
    manualAmount.draftId === draft.draftId &&
    manualAmount.fieldRevision === (draft.fieldRevisions.amountInr ?? 0) &&
    manualAmount.generation === session.generation && manualAmount.owner === session.founderId &&
    manualAmount.canonical === draft.amountInr && !draft.voiceFilledFields.amountInr;
  const visibleAmount = manualAmountCurrent ? manualAmount.text : draft?.amountInr ?? "";
  useLayoutEffect(() => {
    if (manualAmount && !manualAmountCurrent) setManualAmount(null);
  }, [manualAmount, manualAmountCurrent]);

  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewRefreshTick, setPreviewRefreshTick] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    tone: "info" | "caution" | "danger" | "success";
    text: string;
  } | null>(null);
  const [unknownOpId, setUnknownOpId] = useState<string | null>(null);

  const previewAbortRef = useRef<AbortController | null>(null);
  const commitGuardRef = useRef(createSingleFlightGuard());
  const visit=useMemo(()=>({}),[draft?.draftId,draft?.revision,session.generation,session.founderId,
    session.authToken,session.phase,session.practiceMode,hideAmounts,Boolean(receipt)]);
  const liveVisit=useRef<object|null>(null);
  const offlineCheck=useRef<AbortController|null>(null);
  const proofVersion=useRef(0);
  const [proofRender,setProofRender]=useState(0);
  useLayoutEffect(()=>registerOfflineProofPrivacy?.(()=>{
    proofVersion.current++;
    offlineCheck.current?.abort();offlineCheck.current=null;
    setProofRender(proofVersion.current);
  }),[registerOfflineProofPrivacy]);
  useLayoutEffect(()=>{
    liveVisit.current=visit;
    return ()=>{liveVisit.current=null;offlineCheck.current?.abort();offlineCheck.current=null;};
  },[visit]);
  const checkPending=useRef<{id:string;owner:string|null;draftId:string;revision:number}|null>(null);
  const proofCurrent=()=>liveVisit.current===visit&&proofVersion.current===proofRender&&!hideAmounts;
  const isExpenseProofId=(id:string)=>id.startsWith("ce1_")||id.startsWith("ose1_");
  const expensePending=!!unknownOpId && isExpenseProofId(unknownOpId) && checkPending.current?.id===unknownOpId
    && checkPending.current.owner===session.founderId && checkPending.current.draftId===draft?.draftId
    && checkPending.current.revision===draft?.revision;


  useEffect(() => {
    if (autoStartDraft && !draft && !receipt) {
      task.startDraft({
        kind: initialKind,
        item: initialItem,
        amountInr: initialAmount,
        note: initialNote,
      });
    }
  }, [autoStartDraft, draft, receipt, initialKind, initialItem, initialAmount, initialNote, task]);

  // Register Entry Sheet fields in VoiceFieldContext with higher modal priority (20)
  useRegisterVoiceFields(
    "entry_sheet",
    registerVoiceConfirm && !hideAmounts && !receipt
      ? {
          screenId: "entry_sheet",
          priority: 20,
          fields: [
            {
              name: "kind",
              label: t.entries.typeExpense,
              type: "enum",
              enumValues: [...ALLOWED_ENTRY_KINDS],
            },
            { name: "item", label: t.entries.itemLabel, type: "text" },
            { name: "amount_inr", label: t.entries.amountLabel, type: "number" },
            { name: "counterparty_label", label: t.entries.counterpartyLabel, type: "text" },
            { name: "note", label: t.entries.noteLabel, type: "text" },
          ],
          getFieldRevisions: () => ({
            kind: task.state.draft?.fieldRevisions.kind ?? 0,
            item: task.state.draft?.fieldRevisions.item ?? 0,
            amount_inr: task.state.draft?.fieldRevisions.amountInr ?? 0,
            counterparty_label: task.state.draft?.fieldRevisions.counterpartyLabel ?? 0,
            note: task.state.draft?.fieldRevisions.note ?? 0,
          }),
          applyVoiceUpdates: (updates, baseRevs) => {
            const applied: string[] = [];
            const skipped: string[] = [];
            const patch: Partial<QueuedEntryDraft> = {};
            const mappedBase: Record<string, number> = {
              kind: baseRevs.kind ?? 0,
              item: baseRevs.item ?? 0,
              amountInr: baseRevs.amount_inr ?? baseRevs.amountInr ?? 0,
              counterpartyLabel: baseRevs.counterparty_label ?? baseRevs.counterpartyLabel ?? 0,
              note: baseRevs.note ?? 0,
            };
            const fieldMap: Array<[string, keyof QueuedEntryDraft]> = [
              ["kind", "kind"],
              ["item", "item"],
              ["amount_inr", "amountInr"],
              ["amountInr", "amountInr"],
              ["counterparty_label", "counterpartyLabel"],
              ["counterpartyLabel", "counterpartyLabel"],
              ["note", "note"],
            ];
            for (const [extKey, localKey] of fieldMap) {
              if (!(extKey in updates) || updates[extKey] === undefined || updates[extKey] === null) {
                continue;
              }
              const curRev = task.state.draft?.fieldRevisions[localKey] ?? 0;
              const bRev = mappedBase[localKey] ?? 0;
              if (curRev > bRev) {
                skipped.push(localKey);
                continue;
              }
              const val = String(updates[extKey]);
              if (localKey === "kind") {
                if (ALLOWED_ENTRY_KINDS.includes(val as EntryKind)) {
                  patch.kind = val as EntryKind;
                  applied.push(localKey);
                }
              } else if (localKey === "amountInr") {
                if (hasAmbiguousDigitScript(val)) {
                  skipped.push(localKey);
                  continue;
                }
                patch.amountInr = normalizeAmountInput(val);
                applied.push(localKey);
              } else {
                patch[localKey] = val;
                applied.push(localKey);
              }
            }
            if (applied.length > 0) {
              task.editDraft(patch, { source: "voice", baseFieldRevisions: mappedBase });
            }
            return { applied, skipped };
          },
        }
      : null,
  );

  const draftId = draft?.draftId ?? null;
  const draftRevision = draft?.revision ?? 0;
  const draftAmount = draft?.amountInr ?? "";
  const draftKind = draft?.kind ?? "expense";
  const draftItem = draft?.item ?? "";
  const draftNote = draft?.note ?? "";

  useEffect(() => {
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;

    if (!draft || receipt || hideAmounts) {
      setPreviewLoading(false);
      return;
    }

    if (session.practiceMode || !session.authToken) {
      setPreviewLoading(false);
      setPreviewError(null);
      return;
    }

    const validation = validateDraft(draft);
    if (!validation.valid) {
      setPreviewLoading(false);
      setPreviewError(null);
      return;
    }

    if (isReviewValidForDraft(review, draft, session.generation)) {
      setPreviewLoading(false);
      setPreviewError(null);
      return;
    }

    const controller = new AbortController();
    previewAbortRef.current = controller;
    const reqGen = session.generation;
    const token = session.authToken;

    const timer = setTimeout(() => {
      if (controller.signal.aborted) return;
      setPreviewLoading(true);
      setPreviewError(null);
      void requestBoundPreview({
        draft,
        token,
        generation: reqGen,
        practiceMode: false,
        signal: controller.signal,
      })
        .then((bound) => {
          if (controller.signal.aborted) return;
          if (reqGen !== session.generation) return;
          if (bound) {
            task.setBoundPreview(bound);
          }
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          if (err instanceof DOMException && err.name === "AbortError") return;
          setPreviewError(formatApiError(err, language));
        })
        .finally(() => {
          if (previewAbortRef.current === controller) {
            previewAbortRef.current = null;
          }
          if (!controller.signal.aborted) {
            setPreviewLoading(false);
          }
        });
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    draftId,
    draftRevision,
    draftAmount,
    draftKind,
    draftItem,
    draftNote,
    session.authToken,
    session.practiceMode,
    session.generation,
    hideAmounts,
    previewRefreshTick,
  ]);

  const handleEditField = useCallback(
    (patch: Partial<QueuedEntryDraft>) => {
      if(expensePending || liveVisit.current!==visit)return;
      setStatusMessage(null);
      setPreviewError(null);
      setUnknownOpId(null);
      previewAbortRef.current?.abort();
      previewAbortRef.current = null;
      if (!task.state.draft) {
        task.startDraft({
          kind: patch.kind ?? initialKind,
          item: patch.item ?? initialItem,
          amountInr: patch.amountInr ?? initialAmount,
          note: patch.note ?? initialNote,
          counterpartyLabel: patch.counterpartyLabel ?? "",
        });
        return;
      }
      task.editDraft(patch, { source: "manual" });
    },
    [task, initialKind, initialItem, initialAmount, initialNote, expensePending, visit],
  );

  function handleManualAmount(raw: string) {
    if (expensePending || liveVisit.current !== visit || hideAmounts) return;
    const canonical = normalizeAmountInput(raw);
    const display = normalizeAmountInput(raw, true);
    if (draft && canonical !== display) {
      setManualAmount({
        draftId: draft.draftId, fieldRevision: (draft.fieldRevisions.amountInr ?? 0) + 1,
        generation: session.generation, owner: session.founderId,
        canonical, text: display,
      });
    } else {
      setManualAmount(null);
    }
    handleEditField({ amountInr: canonical });
  }

  function handleKeypadKey(key: (typeof KEYPAD_KEYS)[number]) {
    const current = draft ? visibleAmount : initialAmount;
    if (key === "C") {
      handleManualAmount("0");
      return;
    }
    if (key === "BACK") {
      const next = current.length <= 1 ? "0" : current.slice(0, -1);
      handleManualAmount(next);
      return;
    }
    // The visible ASCII keypad is an explicit edit; allow it to continue a
    // valid native-script value, but not to hide an unresolved mixed token.
    if (hasAmbiguousDigitScript(current)) return;
    const asciiCurrent = convertIndicDigits(current);
    const next = asciiCurrent === "0" ? key : `${asciiCurrent}${key}`.slice(0, 7);
    handleManualAmount(next);
  }

  const hasValidPreview = isReviewValidForDraft(review, draft, session.generation);
  const previewExpired = Boolean(review && isPreviewExpired(review.preview));
  const positiveAmount = parsePositiveAmountInr(draft?.amountInr);
  const canConfirm =
    !submitting &&
    !locked &&
    Boolean(draft) &&
    Boolean(positiveAmount) && !expensePending &&
    (session.practiceMode || (Boolean(session.authToken) && hasValidPreview && !previewLoading));

  const handleConfirm = useCallback(async (offlineOnly=false) => {
    if (!draft || hideAmounts || liveVisit.current!==visit || expensePending) return;
    const markedOffline=draft.kind==="expense"&&offlineExpenseProofEnabled()&&
      (offlineOnly||(typeof navigator!=="undefined"&&navigator.onLine===false));
    if(markedOffline&&!proofCurrent())return;
    const currentReview=()=>liveVisit.current===visit&&(!markedOffline||proofCurrent());
    if (!session.practiceMode && !hasValidPreview) {
      setStatusMessage({ tone: "caution", text: t.entries.stalePreviewError });
      return;
    }
    setStatusMessage(null);
    setSubmitting(true);
    try {
      const outcome = await submitBoundEntry({
        guard: commitGuardRef.current,
        draft,
        review,
        phase: session.phase,
        practiceMode: session.practiceMode,
        authToken: session.authToken,
        founderId: session.founderId,
        generation: session.generation,
        offlineOnly,
        stillCurrent:currentReview,
        language,
      });

      if (!outcome || !currentReview()) return;

      if (outcome.kind === "practice_done") {
        task.setReceipt(outcome.receipt);
        const cap = hideAmounts
          ? t.home.summaryVoiceMasked
          : `${t.practiceMode}: ${formatInr(outcome.receipt.amountInr)}`;
        task.setCaption(cap);
        onCommitted?.(draft.amountInr);
        return;
      }

      if (outcome.kind === "committed") {
        task.setReceipt(outcome.receipt);
        const cap = hideAmounts
          ? t.home.summaryVoiceMasked
          : `${t.entries.receiptTitle}: ${formatInr(outcome.receipt.amountInr)}`;
        task.setCaption(cap);
        onCommitted?.(draft.amountInr);
        void session.refreshCapitalFirewall();
        return;
      }

      if (outcome.kind === "queued_offline") {
        task.dispatch({ type: "SET_DRAFT_STATUS", status: "editing" });
        setStatusMessage({ tone: "caution", text: t.entries.queuedOfflineNotice });
        return;
      }

      if (outcome.kind === "unknown") {
        checkPending.current={id:outcome.operationId,owner:session.founderId,draftId:draft.draftId,revision:draft.revision};
        setUnknownOpId(outcome.operationId);
        task.dispatch({ type: "SET_DRAFT_STATUS", status: "unknown" });
        setStatusMessage({ tone: "caution", text: t.entries.unknownOutcomeNotice });
        return;
      }

      setStatusMessage({ tone: "danger", text: outcome.message });
      if (outcome.reason === "expired_preview" || outcome.reason === "stale_preview") {
        task.dispatch({ type: "INVALIDATE_PREVIEW" });
        setPreviewRefreshTick((n) => n + 1);
      }
    } finally {
      setSubmitting(false);
    }
  }, [draft, review, session, language, t, task, hideAmounts, hasValidPreview, onCommitted, visit, expensePending,proofRender]);

  useEffect(() => {
    if (!registerVoiceConfirm || hideAmounts) return;
    task.registerConfirmHandler(handleConfirm);
    return () => {
      task.registerConfirmHandler(null);
    };
  }, [registerVoiceConfirm, hideAmounts, task, handleConfirm]);

  async function handleSaveOfflineNow() {
    if (!draft || hideAmounts || liveVisit.current!==visit || expensePending || session.phase !== "authenticated" || !session.founderId) return;
    if (session.practiceMode) {
      setStatusMessage({ tone: "info", text: t.entries.practiceReadyNote });
      return;
    }
    if(draft.kind==="expense"&&offlineExpenseProofEnabled()){
      if(hideAmounts||!hasValidPreview||previewLoading||!session.authToken||!session.founderId){
        setStatusMessage({tone:"caution",text:t.entries.stalePreviewError});return;
      }
      // Explicit offline save uses the exact same current review-bound producer.
      // No placeholder, re-preview, note downgrade or online commit.
      await handleConfirm(true);return;
    }
    const amt = parsePositiveAmountInr(draft.amountInr);
    if (!amt) {
      setStatusMessage({ tone: "caution", text: t.entries.emptyAmountError });
      return;
    }
    const opId = generateOperationId("op");
    try {
    const kept=await enqueueOfflineOperation({
      operation_id: opId,
      owner_id: session.founderId,
      stillCurrent: () => liveVisit.current === visit,
      action_id: review?.preview.action_id ?? `act_${draft.draftId}_r${draft.revision}`,
      action_type: draft.kind,
      expected_record_version: review?.preview.expected_record_version ?? draft.revision,
      preview_hash: review?.preview.preview_hash ?? "0".repeat(64),
      expires_at: review?.preview.expires_at ?? null,
      status: "pending",
      payload: {
        action_id: review?.preview.action_id ?? `act_${draft.draftId}_r${draft.revision}`,
        amount_inr: amt,
        items: review?.preview.items ?? (draft.item.trim() ? [{ item: draft.item.trim() }] : []),
        item: draft.item.trim(),
        note: draft.note.trim() || draft.item.trim(),
        counterparty_label: draft.counterpartyLabel.trim() || undefined,
        expires_at: review?.preview.expires_at ?? undefined,
      },
    });
    if(liveVisit.current!==visit)return;
    if(kept.recovery || kept.operation_id.startsWith("ce1_") || isOfflineProofOperation(kept)){
      checkPending.current={id:kept.operation_id,owner:session.founderId,draftId:draft.draftId,revision:draft.revision};
      setUnknownOpId(kept.operation_id);
      setStatusMessage({tone:"caution",text:t.entries.unknownOutcomeNotice});return;
    }
    setStatusMessage({ tone: "caution", text: t.entries.queuedOfflineNotice });
    } catch {
      if (liveVisit.current === visit) setStatusMessage({ tone: "caution", text: t.founderHelp.apiIssue });
    }
  }

  async function handleCheckUnknownStatus() {
    if (!unknownOpId || !session.authToken || !session.founderId) return;
    if(hideAmounts || liveVisit.current!==visit || (isExpenseProofId(unknownOpId) && !expensePending) ||
       (unknownOpId.startsWith("ose1_")&&(!offlineExpenseProofEnabled()||!proofCurrent())))return;
    const scope=unknownOpId.startsWith("ose1_")?new AbortController():undefined;
    if(scope){offlineCheck.current?.abort();offlineCheck.current=scope;}
    const guard=scope?proofCurrent:()=>liveVisit.current===visit;
    const res = await reconcileOperation(unknownOpId, session.authToken, session.founderId,
      guard,undefined,scope?.signal);
    if(!guard())return;
    if (res.outcome === "committed" && res.receipt) {
      setUnknownOpId(null);
      setStatusMessage(null);
      task.setReceipt({
        operationId: res.receipt.operation_id,
        transactionId: res.receipt.transaction_id,
        actionType: res.receipt.action_type as EntryKind,
        amountInr: res.receipt.amount_inr,
        item: res.receipt.item,
        note: res.receipt.note,
        practiceMode: false,
        status: "committed",
        recordedAt: res.receipt.recorded_at,
      });
      void session.refreshCapitalFirewall();
    } else if (res.outcome === "reversed" && res.receipt) {
      setUnknownOpId(null);
      setStatusMessage(null);
      task.setReceipt({
        operationId: res.receipt.operation_id,
        transactionId: res.receipt.transaction_id,
        actionType: res.receipt.action_type as EntryKind,
        amountInr: res.receipt.amount_inr,
        item: res.receipt.item,
        note: res.receipt.note,
        practiceMode: false,
        status: "reversed",
        reversalTxnId: res.receipt.reversal_txn_id,
        recordedAt: res.receipt.recorded_at,
      });
      void session.refreshCapitalFirewall();
    } else if (res.outcome === "error" && expensePending) {
      setStatusMessage({tone:"caution",text:t.entries.unknownOutcomeNotice});
    } else if (res.outcome === "not_found") {
      setUnknownOpId(null);
      setStatusMessage({ tone: "caution", text: t.sync.needsReviewNotFound });
      task.dispatch({ type: "INVALIDATE_PREVIEW" });
      setPreviewRefreshTick((n) => n + 1);
    }
  }

  async function handleReverseReceipt() {
    if (!receipt || !session.authToken) return;
    try {
      const res = await reverseCommittedEntry({
        receipt,
        authToken: session.authToken,
        language,
      });
      task.dispatch({ type: "MARK_RECEIPT_REVERSED", reversalTxnId: res.reversalTxnId });
      task.setCaption(res.message);
      void session.refreshCapitalFirewall();
    } catch (err) {
      const msg = formatApiError(err, language);
      setStatusMessage({ tone: "danger", text: msg });
      task.setCaption(msg);
    }
  }

  function handleStartNewEntry() {
    setStatusMessage(null);
    setUnknownOpId(null);
    setPreviewError(null);
    if (draftQueue.length > 1 && draftQueueIndex < draftQueue.length - 1) {
      task.selectQueuedDraft(draftQueueIndex + 1);
      return;
    }
    task.startDraft({ kind: initialKind, item: "", amountInr: "", note: "" });
  }

  if (hideAmounts) {
    return (
      <div className="daybook-private-note" data-testid="entry-editor">
        <p id="money-safety-desc">{t.home.summaryVoiceMasked}</p>
        <p aria-label={t.home.maskedAriaBudget} data-testid="money-safety-amount">••••</p>
        {!locked && <button type="button" className="daybook-ask" onClick={session.toggleHideAmounts}>{t.privacyShowAmounts}</button>}
      </div>
    );
  }
  if (receipt) {
    return (
      <EntryReceipt
        receipt={receipt}
        t={t}
        language={language}
        silentMode={session.silentMode}
        hideAmounts={hideAmounts}
        onReverse={session.authToken && !receipt.practiceMode ? handleReverseReceipt : undefined}
        onNewEntry={handleStartNewEntry}
        onClose={onClose}
      />
    );
  }

  const ambiguousAmount = hasAmbiguousDigitScript(visibleAmount);
  const amountText = ambiguousAmount ? null : convertIndicDigits(draft?.amountInr || "0");
  const formattedHero = hideAmounts ? "₹ ••••" : formatInr(amountText, { showDecimals: false });
  const activeKind = draft?.kind ?? initialKind;
  const realExpense = activeKind === "expense" && !session.practiceMode;
  const budgetCompared = realExpense && hasValidPreview && review?.preview.budget_review_needed === false;
  const hasLocalLimit = !session.practiceMode && session.phase === "authenticated" &&
    session.founderId && session.capitalFirewall?.hydrated;
  const budgetUnknown = !session.practiceMode && (realExpense ? !budgetCompared : !review && !hasLocalLimit);
  const neutralNote = budgetUnknown
    ? uncheckedBudgetNote(language, hasValidPreview && review?.preview.budget_review_needed === true)
    : null;
  const warningText = review && !budgetUnknown ? getLocalizedWarning(review.preview, language) : null;
  // Only the old non-expense/practice presentation uses its local display allowance.
  const localExceeds = !realExpense && !review && !!hasLocalLimit && !!session.capitalFirewall &&
    Number(parsePositiveAmountInr(draft?.amountInr) ?? 0) > session.capitalFirewall.remainingLimitInr;
  const reserveNote = neutralNote ?? warningText ?? (budgetCompared
    ? withinReviewedLimitNote(language)
    : localExceeds ? t.moneySafetyReserveNote : t.moneySafetySafeNote);
  const readbackLine = hideAmounts
    ? t.home.summaryVoiceMasked
    : ambiguousAmount ? t.entries.mixedDigitsError
    : review && (!realExpense || hasValidPreview)
      ? `${getLocalizedReadback(review.preview, language)} ${neutralNote ?? warningText ?? ""}`.trim()
      : `${t.moneySafetyReadback}: ${formatInr(amountText)}. ${reserveNote}`;

  const showCounterparty = activeKind === "udhaar_sale" || activeKind === "advance";
  const vf = draft?.voiceFilledFields ?? {};

  return (
    <div data-testid="entry-editor" className="daybook-entry-fields space-y-4">
      {/* Multi-draft Queue Stepper (never silently drops drafts[1..N]) */}
      {draftQueue.length > 1 && (
        <div
          data-testid="draft-queue-stepper"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary bg-primarySoft px-3 py-2"
        >
          <span className="text-sm font-bold text-primary">
            {interpolate(t.voice.draftQueueProgress, {
              current: draftQueueIndex + 1,
              total: draftQueue.length,
            })}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="draft-queue-prev"
              disabled={draftQueueIndex <= 0}
              onClick={() => task.selectQueuedDraft(draftQueueIndex - 1)}
              className="inline-flex min-h-[48px] items-center gap-1 rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-1.5 text-sm font-bold text-ink disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>{t.voice.draftQueuePrev}</span>
            </button>
            <button
              type="button"
              data-testid="draft-queue-next"
              disabled={draftQueueIndex >= draftQueue.length - 1}
              onClick={() => task.selectQueuedDraft(draftQueueIndex + 1)}
              className="inline-flex min-h-[48px] items-center gap-1 rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-1.5 text-sm font-bold text-ink disabled:opacity-40"
            >
              <span>{t.voice.draftQueueNext}</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Action Type Selector */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.moneySafetyTitle}>
        {ALLOWED_ENTRY_KINDS.map((kind) => {
          const active = activeKind === kind;
          return (
            <button
              key={kind}
              type="button"
              data-testid={`entry-type-${kind}`}
              aria-pressed={active}
              onClick={() => handleEditField({ kind })}
              className={`min-h-[48px] rounded-xl border px-3 py-2 text-sm font-bold transition-colors ${
                active
                  ? "border-primary bg-primary text-primaryInk"
                  : "border-borderStrong bg-surfaceSubtle text-ink hover:border-primary"
              }`}
            >
              {humanizeActionType(kind, language)}
            </button>
          );
        })}
      </div>

      {/* Hero Amount + Readback */}
      <div className="rounded-2xl border border-borderStrong bg-surfaceSubtle px-4 py-4 text-center">
        <div className="flex items-center justify-between gap-2">
          <p id="money-safety-desc" className="text-sm font-semibold text-inkMuted">
            {t.moneySafetyReadback}
          </p>
          <ListenPill
            variant="icon"
            text={readbackLine}
            ariaLabel={`${t.repeatAudio}: ${t.moneySafetyTitle}`}
            language={language}
            silentMode={session.silentMode}
            hideAmounts={hideAmounts}
            slowMode={session.slowVoice}
          />
        </div>

        <div
          data-testid="money-safety-amount"
          data-amount="true"
          aria-label={
            hideAmounts
              ? t.home.maskedAriaBudget
              : ambiguousAmount ? t.entries.mixedDigitsError : `${t.moneySafetyReadback}: ${formatInr(amountText)}`
          }
          className="mt-1 text-4xl font-extrabold tabular-nums text-ink"
        >
          {formattedHero}
        </div>

        <div
          className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold ${
            ambiguousAmount || budgetUnknown ? "bg-slate-100 text-slate-700" : warningText || localExceeds
              ? "bg-practiceBg text-practiceInk"
              : "bg-primarySoft text-primary"
          }`}
        >
          {ambiguousAmount || budgetUnknown ? <Info className="h-4 w-4 shrink-0" aria-hidden="true" /> : warningText || localExceeds ? (
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span data-testid="entry-reserve-pill">
            {ambiguousAmount ? t.entries.mixedDigitsError : session.practiceMode ? t.entries.practiceReadyNote : reserveNote}
          </span>
        </div>
      </div>

      {/* Editable Fields with Voice-Filled highlight & 1-tap Undo */}
      <div className="daybook-fields grid gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="entry-item-field" className="text-sm font-bold text-ink">
              {t.entries.itemLabel}
            </label>
            {vf.item && (
              <VoiceFieldBadge
                fieldName="item"
                label={t.voice.voiceFilledBadge}
                undoLabel={t.voice.undoFieldBtn}
                onUndo={() => task.undoVoiceField("item")}
              />
            )}
          </div>
          <input
            id="entry-item-field"
            type="text"
            data-testid="entry-item-input"
            value={draft?.item ?? ""}
            onChange={(e) => handleEditField({ item: e.target.value })}
            placeholder={t.entries.itemPlaceholder}
            className={`min-h-[48px] w-full rounded-xl border px-3.5 py-2.5 text-base font-medium text-ink ${
              vf.item ? "border-2 border-primary bg-primarySoft" : "border-borderStrong bg-surfaceRaised"
            }`}
          />
        </div>

        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="entry-amount-field" className="text-sm font-bold text-ink">
              {t.entries.amountLabel}
            </label>
            {vf.amountInr && (
              <VoiceFieldBadge
                fieldName="amountInr"
                label={t.voice.voiceFilledBadge}
                undoLabel={t.voice.undoFieldBtn}
                onUndo={() => task.undoVoiceField("amountInr")}
              />
            )}
          </div>
          <input
            id="entry-amount-field"
            type="text"
            inputMode="decimal"
            data-testid="entry-amount-input"
            value={visibleAmount}
            aria-invalid={ambiguousAmount}
            aria-describedby={ambiguousAmount ? "entry-mixed-digit-error" : undefined}
            onChange={(e) => handleManualAmount(e.target.value)}
            placeholder="0"
            className={`min-h-[48px] w-full rounded-xl border px-3.5 py-2.5 text-base font-bold tabular-nums text-ink ${
              vf.amountInr
                ? "border-2 border-primary bg-primarySoft"
                : "border-borderStrong bg-surfaceRaised"
            }`}
          />
          {ambiguousAmount && (
            <p id="entry-mixed-digit-error" role="status" className="text-sm font-semibold text-practiceInk">
              {t.entries.mixedDigitsError}
            </p>
          )}
        </div>

        {showCounterparty && (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="entry-counterparty-field" className="text-sm font-bold text-ink">
                {t.entries.counterpartyLabel}
              </label>
              {vf.counterpartyLabel && (
                <VoiceFieldBadge
                  fieldName="counterpartyLabel"
                  label={t.voice.voiceFilledBadge}
                  undoLabel={t.voice.undoFieldBtn}
                  onUndo={() => task.undoVoiceField("counterpartyLabel")}
                />
              )}
            </div>
            <input
              id="entry-counterparty-field"
              type="text"
              data-testid="entry-counterparty-input"
              value={draft?.counterpartyLabel ?? ""}
              onChange={(e) => handleEditField({ counterpartyLabel: e.target.value })}
              placeholder={t.entries.counterpartyPlaceholder}
              className={`min-h-[48px] w-full rounded-xl border px-3.5 py-2.5 text-base font-medium text-ink ${
                vf.counterpartyLabel
                  ? "border-2 border-primary bg-primarySoft"
                  : "border-borderStrong bg-surfaceRaised"
              }`}
            />
          </div>
        )}

        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="entry-note-field" className="text-sm font-bold text-ink">
              {t.entries.noteLabel}
            </label>
            {vf.note && (
              <VoiceFieldBadge
                fieldName="note"
                label={t.voice.voiceFilledBadge}
                undoLabel={t.voice.undoFieldBtn}
                onUndo={() => task.undoVoiceField("note")}
              />
            )}
          </div>
          <input
            id="entry-note-field"
            type="text"
            data-testid="entry-note-input"
            value={draft?.note ?? ""}
            onChange={(e) => handleEditField({ note: e.target.value })}
            placeholder={t.entries.notePlaceholder}
            className={`min-h-[48px] w-full rounded-xl border px-3.5 py-2.5 text-base font-medium text-ink ${
              vf.note ? "border-2 border-primary bg-primarySoft" : "border-borderStrong bg-surfaceRaised"
            }`}
          />
        </div>
      </div>

      {/* Preview Verification State */}
      {!session.practiceMode && session.authToken && positiveAmount && (
        <div
          role="status"
          data-testid="entry-preview-status"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold ${
            hasValidPreview
              ? "border-primary bg-primarySoft text-primary"
              : previewExpired || previewError
                ? "border-accent bg-practiceBg text-practiceInk"
                : "border-borderStrong bg-surfaceSubtle text-inkMuted"
          }`}
        >
          <span>
            {previewLoading
              ? t.entries.checkingPreview
              : hasValidPreview
                ? t.entries.previewReady
                : previewExpired
                  ? t.entries.previewExpired
                  : previewError ?? t.entries.checkingPreview}
          </span>
          {(previewExpired || previewError) && (
            <button
              type="button"
              data-testid="entry-refresh-preview-btn"
              onClick={() => setPreviewRefreshTick((n) => n + 1)}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-primary bg-surfaceRaised px-3.5 py-2 text-sm font-bold text-primary"
            >
              <RefreshCcw className="h-4 w-4" aria-hidden="true" />
              <span>{t.entries.refreshPreview}</span>
            </button>
          )}
        </div>
      )}

      {!session.practiceMode && !session.authToken && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent bg-practiceBg px-3.5 py-2.5 text-sm font-semibold text-practiceInk"
        >
          <span>{t.entries.signInToSave}</span>
          {onOpenAuth && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[48px] rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
            >
              {t.home.signInCta}
            </button>
          )}
        </div>
      )}

      {statusMessage && (
        <div
          role={statusMessage.tone === "danger" || statusMessage.tone === "caution" ? "alert" : "status"}
          data-testid="entry-status-notice"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold ${
            statusMessage.tone === "danger"
              ? "border-danger bg-dangerSoft text-dangerInk"
              : statusMessage.tone === "caution"
                ? "border-accent bg-practiceBg text-practiceInk"
                : statusMessage.tone === "success"
                  ? "border-primary bg-primarySoft text-primary"
                  : "border-borderStrong bg-surfaceSubtle text-ink"
          }`}
        >
          <span>{statusMessage.text}</span>
          {unknownOpId && (!unknownOpId.startsWith("ose1_")||offlineExpenseProofEnabled()) && (
            <button
              type="button"
              data-testid="entry-check-status-btn"
              onClick={() => void handleCheckUnknownStatus()}
              className="min-h-[48px] rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
            >
              {t.entries.checkStatusNow}
            </button>
          )}
        </div>
      )}

      {/* Tactile Numeric Keypad (56px targets, localized aria-labels) */}
      <div className="daybook-keypad grid grid-cols-3 gap-2" aria-label={t.entries.amountLabel}>
        {KEYPAD_KEYS.map((key) => {
          const isAction = key === "C" || key === "BACK";
          return (
            <button
              key={key}
              type="button"
              onClick={() => handleKeypadKey(key)}
              className={`inline-flex min-h-[56px] items-center justify-center rounded-2xl border text-xl font-bold tabular-nums transition-colors ${
                isAction
                  ? "border-borderStrong bg-surfaceSubtle text-ink hover:border-primary"
                  : "border-borderStrong bg-surfaceRaised text-ink hover:bg-surfaceSubtle"
              }`}
              aria-label={
                key === "BACK"
                  ? t.entries.keypadBackspace
                  : key === "C"
                    ? t.entries.keypadClear
                    : interpolate(t.entries.keypadDigit, { digit: key })
              }
            >
              {key === "BACK" ? <Delete className="h-5 w-5" aria-hidden="true" /> : key}
            </button>
          );
        })}
      </div>

      {/* Confirm / Cancel / Save Offline */}
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <button
          type="button"
          data-testid="entry-confirm-btn"
          disabled={!canConfirm}
          onClick={() => void handleConfirm()}
          className="inline-flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3.5 text-base font-bold text-primaryInk transition-colors hover:bg-primaryHover disabled:opacity-50 sm:order-2"
        >
          <Check className="h-5 w-5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
          <span>{submitting ? t.entries.submittingBtn : t.moneySafetyConfirm}</span>
        </button>

        {onClose && (
          <button
            type="button"
            data-testid="entry-cancel-btn"
            onClick={() => {
              previewAbortRef.current?.abort();
              setStatusMessage(null);
              onClose();
            }}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border border-borderStrong bg-surfaceSubtle px-5 py-3 text-base font-bold text-ink sm:order-1"
          >
            <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.moneySafetyUndo}</span>
          </button>
        )}
      </div>

      {!session.practiceMode && session.phase === "authenticated" && Boolean(session.founderId) && !hideAmounts && session.sliceFlags.ENABLE_OFFLINE_SYNC !== false && (
        <button
          type="button"
          data-testid="entry-save-offline-btn"
            disabled={expensePending}
          onClick={() => void handleSaveOfflineNow()}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink hover:border-primary"
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.entries.saveOfflineBtn}</span>
        </button>
      )}
    </div>
  );
}
