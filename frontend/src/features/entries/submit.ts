import { ApiError, apiClient, type ActionCommitResponse } from "../../api/client";
import { assertRequestAllowed, formatApiError, type SessionPhase } from "../../api/requestPolicy";
import type { BoundReviewState, EntryDraft, VerifiedReceiptState } from "../../app/taskReducer";
import type { Language } from "../../i18n";
import { pickLocalized } from "../../i18n/localize";
import { markStoredReceiptReversed, saveVerifiedReceipt } from "../../offline/db";
import { generateOperationId } from "../../offline/operationId";
import {
  deletePendingOperation,
  enqueueOfflineOperation,
  updatePendingOperationStatus,
} from "../../offline/syncWorker";
import { amountsMatch, parsePositiveAmountInr } from "./draft";
import { isReviewValidForDraft } from "./preview";

export interface SingleFlightGuard {
  tryAcquire: () => boolean;
  release: () => void;
  isBusy: () => boolean;
}

/** Synchronous mutex guard preventing double-tap / concurrent commits on one draft. */
export function createSingleFlightGuard(): SingleFlightGuard {
  let busy = false;
  return {
    tryAcquire() {
      if (busy) return false;
      busy = true;
      return true;
    },
    release() {
      busy = false;
    },
    isBusy() {
      return busy;
    },
  };
}

export type SubmitEntryOutcome =
  | {
      kind: "committed";
      receipt: VerifiedReceiptState;
      deduplicated: boolean;
      warningText: string | null;
    }
  | {
      kind: "practice_done";
      receipt: VerifiedReceiptState;
    }
  | {
      kind: "queued_offline";
      operationId: string;
    }
  | {
      kind: "unknown";
      operationId: string;
      message: string;
    }
  | {
      kind: "error";
      reason: "auth" | "stale_preview" | "expired_preview" | "validation" | "policy" | "other";
      message: string;
    };

function pickCommitWarning(res: ActionCommitResponse, language: Language): string | null {
  if (!res.capital_reserve_warning) return null;
  return pickLocalized(language, {
    te: res.warning_te,
    hi: res.warning_hi,
    en: res.warning_en ?? "Exceeds business budget limit.",
  });
}

function isLikelyNetworkOrTimeoutError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === "AbortError") return true;
  if (err instanceof ApiError) return err.status >= 500 || err.status === 408;
  if (err instanceof TypeError) return true;
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    return msg.includes("fetch") || msg.includes("network") || msg.includes("timeout");
  }
  return false;
}

export async function submitBoundEntry(params: {
  guard: SingleFlightGuard;
  draft: EntryDraft;
  review: BoundReviewState | null;
  phase: SessionPhase;
  practiceMode: boolean;
  authToken: string | null;
  founderId: string | null;
  generation: number;
  language: Language;
  timeoutMs?: number;
}): Promise<SubmitEntryOutcome | null> {
  if (!params.guard.tryAcquire()) {
    return null;
  }

  try {
    // Strictly memory-only Practice mode — zero DB, zero IndexedDB, zero network writes
    if (params.practiceMode) {
      const amount = parsePositiveAmountInr(params.draft.amountInr);
      if (!amount) {
        return {
          kind: "error",
          reason: "validation",
          message: pickLocalized(params.language, {
            te: "₹0 కంటే ఎక్కువ మొత్తాన్ని నమోదు చేయండి.",
            hi: "₹0 से ज़्यादा रकम दर्ज करें।",
            en: "Enter an amount above ₹0.",
          }),
        };
      }
      return {
        kind: "practice_done",
        receipt: {
          operationId: `practice_${params.draft.draftId}_r${params.draft.revision}`,
          transactionId: null,
          actionType: params.draft.kind,
          amountInr: amount,
          item: params.draft.item.trim(),
          note: params.draft.note.trim(),
          practiceMode: true,
          status: "practice",
          recordedAt: new Date().toISOString(),
        },
      };
    }

    // Real write policy check
    try {
      assertRequestAllowed("write_ledger", {
        phase: params.phase,
        practiceMode: params.practiceMode,
      });
    } catch (err) {
      return {
        kind: "error",
        reason: "policy",
        message: formatApiError(err, params.language),
      };
    }

    if (!params.authToken || !params.founderId) {
      return {
        kind: "error",
        reason: "auth",
        message: pickLocalized(params.language, {
          te: "దయచేసి ముందు సైన్ ఇన్ చేయండి.",
          hi: "कृपया पहले साइन इन करें।",
          en: "Please sign in first.",
        }),
      };
    }

    if (!isReviewValidForDraft(params.review, params.draft, params.generation)) {
      return {
        kind: "error",
        reason: "stale_preview",
        message: pickLocalized(params.language, {
          te: "వివరాలు మారాయి లేదా సమయం ముగిసింది. మళ్లీ సరిచూడండి.",
          hi: "विवरण बदल गया या समय समाप्त हो गया। कृपया फिर जाँचें।",
          en: "Details changed or check expired. Please verify again.",
        }),
      };
    }

    const activeReview = params.review!;
    const preview = activeReview.preview;
    const operationId = generateOperationId("op");
    const noteValue = params.draft.note.trim() || params.draft.item.trim() || undefined;
    const isOffline =
      typeof navigator !== "undefined" && typeof navigator.onLine === "boolean" && !navigator.onLine;

    // Persist operation to IndexedDB BEFORE network dispatch for crash/lost-reply durability (M4/M6)
    await enqueueOfflineOperation({
      operation_id: operationId,
      owner_id: params.founderId,
      action_id: preview.action_id,
      action_type: params.draft.kind,
      expected_record_version: preview.expected_record_version,
      preview_hash: preview.preview_hash,
      expires_at: preview.expires_at,
      status: isOffline ? "pending" : "syncing",
      payload: {
        action_id: preview.action_id,
        amount_inr: preview.amount_inr,
        items: preview.items ?? [],
        item: params.draft.item.trim(),
        note: noteValue ?? "",
        counterparty_label: params.draft.counterpartyLabel.trim() || undefined,
        expires_at: preview.expires_at,
      },
    });

    if (isOffline) {
      return { kind: "queued_offline", operationId };
    }

    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), params.timeoutMs ?? 15_000);

    try {
      const res = await apiClient.commitAction(
        {
          operation_id: operationId,
          action_id: preview.action_id,
          action_type: params.draft.kind,
          amount_inr: preview.amount_inr,
          expected_record_version: preview.expected_record_version,
          practice_mode: false,
          items: preview.items ?? [],
          expires_at: preview.expires_at,
          preview_hash: preview.preview_hash,
          note: noteValue,
          counterparty_label: params.draft.counterpartyLabel.trim() || undefined,
        },
        params.authToken,
        controller.signal,
      );

      // Strict receipt verification: NEVER show a receipt unless server confirms committed === true
      // with matching operation_id, exact amount_inr, and a non-empty transaction_id.
      const isVerified =
        res.committed === true &&
        res.operation_id === operationId &&
        Boolean(res.transaction_id) &&
        amountsMatch(res.amount_inr, preview.amount_inr);

      if (!isVerified) {
        await updatePendingOperationStatus(operationId, {
          status: "unknown",
          reason: "unverified_commit_response",
        });
        return {
          kind: "unknown",
          operationId,
          message: pickLocalized(params.language, {
            te: "సమాధానం సరిపోలలేదు. మళ్లీ సేవ్ చేయకుండా స్థితిని చూడండి.",
            hi: "जवाब मेल नहीं खाया। दोबारा सेव करने से पहले स्थिति जाँचें।",
            en: "Response could not be verified. Check status before saving again.",
          }),
        };
      }

      const warningText = pickCommitWarning(res, params.language);
      const receipt: VerifiedReceiptState = {
        operationId: res.operation_id,
        transactionId: res.transaction_id ?? null,
        actionType: params.draft.kind,
        amountInr: res.amount_inr,
        item: params.draft.item.trim(),
        note: noteValue ?? "",
        practiceMode: false,
        status: "committed",
        warningText,
        recordedAt: new Date().toISOString(),
      };

      await deletePendingOperation(operationId);
      await saveVerifiedReceipt({
        operation_id: res.operation_id,
        owner_id: params.founderId,
        transaction_id: res.transaction_id!,
        action_type: params.draft.kind,
        amount_inr: res.amount_inr,
        item: params.draft.item.trim(),
        note: noteValue ?? "",
        status: "committed",
        warning_text: warningText,
        recorded_at: receipt.recordedAt,
      });

      return {
        kind: "committed",
        receipt,
        deduplicated: Boolean(res.deduplicated),
        warningText,
      };
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          await deletePendingOperation(operationId);
          return {
            kind: "error",
            reason: "auth",
            message: formatApiError(err, params.language),
          };
        }
        if (err.status === 409) {
          await deletePendingOperation(operationId);
          const isExpired = err.message.toLowerCase().includes("expir");
          return {
            kind: "error",
            reason: isExpired ? "expired_preview" : "stale_preview",
            message: formatApiError(err, params.language),
          };
        }
        if (err.status === 422) {
          await deletePendingOperation(operationId);
          return {
            kind: "error",
            reason: "validation",
            message: formatApiError(err, params.language),
          };
        }
      }

      if (isLikelyNetworkOrTimeoutError(err)) {
        await updatePendingOperationStatus(operationId, {
          status: "unknown",
          reason: "lost_reply",
        });
        return {
          kind: "unknown",
          operationId,
          message: pickLocalized(params.language, {
            te: "సమాధానం అందలేదు — మళ్లీ సేవ్ చేయకండి. స్థితిని తనిఖీ చేయండి.",
            hi: "जवाब नहीं मिला — दोबारा सेव न करें। पहले स्थिति जाँचें।",
            en: "Reply timed out — do not save again. Tap Check Status to verify.",
          }),
        };
      }

      await deletePendingOperation(operationId);
      return {
        kind: "error",
        reason: "other",
        message: formatApiError(err, params.language),
      };
    } finally {
      clearTimeout(timeoutHandle);
    }
  } finally {
    params.guard.release();
  }
}

export async function reverseCommittedEntry(params: {
  receipt: VerifiedReceiptState;
  authToken: string;
  language: Language;
  reason?: string;
}): Promise<{ reversalTxnId: string; message: string }> {
  if (!params.receipt.transactionId) {
    throw new Error("Missing transaction ID for reversal");
  }
  const revOpId = generateOperationId("rev");
  const res = await apiClient.reverseAction(
    {
      original_txn_id: params.receipt.transactionId,
      operation_id: revOpId,
      reason: params.reason ?? "Founder undo via UI",
    },
    params.authToken,
  );
  await markStoredReceiptReversed(params.receipt.operationId, res.reversal_txn_id);
  return {
    reversalTxnId: res.reversal_txn_id,
    message: pickLocalized(params.language, {
      te: res.receipt_te,
      hi: res.receipt_hi,
      en: res.receipt_en,
    }),
  };
}
