import { safeAmount } from "../../offline/privacy";
import { createOfflineExpenseProof,mintOfflineExpenseIdentity,type OfflineExpenseIdentity,type OfflineExpenseProofMeta } from "../../offline/expense-recovery-proof";
import { canRecoverAuthoredExpense, digestTuple, expenseProofTuple, EXPENSE_PROOF_SCHEME, PROOF_ID_PREFIX, secureV4, type ExpenseProofMeta } from "./expense-recovery-proof";
import { ApiError, apiClient, type ActionCommitResponse, type ActionCommitRequest } from "../../api/client";
import { assertRequestAllowed, formatApiError, type SessionPhase } from "../../api/requestPolicy";
import type { BoundReviewState, EntryDraft, VerifiedReceiptState } from "../../app/taskReducer";
import type { Language } from "../../i18n";
import { pickLocalized } from "../../i18n/localize";
import { markStoredReceiptReversed, saveVerifiedReceipt } from "../../offline/db";
import { generateOperationId } from "../../offline/operationId";
import {
  finishOnlineExpense,
  offlineExpenseProofEnabled,
  isOfflineProofOperation,
  deletePendingOperation,
  enqueueOfflineOperation,
  updatePendingOperationStatus,
} from "../../offline/syncWorker";
import { amountsMatch, buildPreviewItems, parsePositiveAmountInr } from "./draft";
import { isReviewValidForDraft, uncheckedBudgetNote } from "./preview";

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

function pickCommitWarning(res: ActionCommitResponse, language: Language, expense: boolean): string | null {
  if (expense && res.budget_review_needed !== false) {
    return uncheckedBudgetNote(language, res.budget_review_needed === true);
  }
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
  stillCurrent?:()=>boolean;
  offlineOnly?:boolean;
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
    let operationId = generateOperationId("op");
    const noteValue = params.draft.note.trim() || params.draft.item.trim() || undefined;
    const isOffline = params.offlineOnly===true ||
      typeof navigator !== "undefined" && typeof navigator.onLine === "boolean" && !navigator.onLine;

    const authoredBody:ActionCommitRequest={
      operation_id:operationId, action_id:preview.action_id, action_type:params.draft.kind,
      expected_record_version:preview.expected_record_version, amount_inr:preview.amount_inr,
      items:(preview.items??[]).map(line=>({...line})), practice_mode:false, expires_at:preview.expires_at,
      preview_hash:preview.preview_hash, note:noteValue, counterparty_label:params.draft.counterpartyLabel.trim() || undefined,
    };
    const item=params.draft.item.trim(), current=params.stillCurrent??(()=>true);
    let recovery:ExpenseProofMeta|undefined;
    let offlineRecovery:OfflineExpenseProofMeta|undefined,offlineIdentity:OfflineExpenseIdentity|null=null;
    let offlinePayload:Record<string,unknown>|undefined;
    const reviewedSnapshot=JSON.stringify([params.draft,activeReview,params.founderId]);
    const stillReviewed=()=>current() && JSON.stringify([params.draft,activeReview,params.founderId])===reviewedSnapshot &&
      isReviewValidForDraft(activeReview,params.draft,params.generation);
    const offlineHeld=():SubmitEntryOutcome=>({kind:"error",reason:"validation",message:pickLocalized(params.language,{
      en:"This expense needs a fresh exact review. The offline entry was not saved.",
      te:"ఈ ఖర్చును మళ్లీ సరిచూడాలి. ఆఫ్‌లైన్ నమోదు సేవ్ కాలేదు.",
      hi:"इस खर्च की फिर से सही जाँच करें। ऑफलाइन एंट्री सेव नहीं हुई।",
    })});
    if(isOffline && params.draft.kind==="expense" && offlineExpenseProofEnabled()){
      // Never preserve a different meaning by trimming, omitting authored memo,
      // changing the ordered reviewed items, or refreshing the approval.
      const party=params.draft.counterpartyLabel,amount=safeAmount(preview.amount_inr);
      if(!stillReviewed()||!amount||typeof preview.amount_inr!=="string"||
         preview.expected_record_version!==params.draft.revision||preview.practice_mode!==false||preview.blocks_recording||
         !/^[0-9a-f]{64}$/i.test(preview.preview_hash)||preview.preview_hash==="0".repeat(64)||
         params.draft.note!==""||params.draft.item!==item||party.trim()!==party||
         JSON.stringify(preview.items??[])!==JSON.stringify(buildPreviewItems(params.draft)))return offlineHeld();
      offlineIdentity=mintOfflineExpenseIdentity(new Date().toISOString());
      if(!offlineIdentity)return offlineHeld();
      operationId=offlineIdentity.operation_id;
      offlinePayload={amount_inr:amount,items:preview.items??[],item:item||null,counterparty_label:party||null};
      const basis={owner_id:params.founderId,operation_id:operationId,action_id:preview.action_id,
        action_type:"expense",expected_record_version:preview.expected_record_version,currency:"INR",
        client_created_at:offlineIdentity.client_created_at,...offlinePayload};
      offlineRecovery=await createOfflineExpenseProof(basis,offlineIdentity.nonce)??undefined;
      if(!offlineRecovery||!stillReviewed())return offlineHeld();
    }
    if(!isOffline && canRecoverAuthoredExpense(params.founderId,authoredBody,item)){
      try{
        if(preview.expected_record_version!==params.draft.revision || preview.practice_mode || preview.blocks_recording)return null;
        operationId=PROOF_ID_PREFIX+secureV4();authoredBody.operation_id=operationId;
        const nonce=secureV4();authoredBody.recovery_nonce=nonce;
        const tuple=expenseProofTuple(params.founderId,nonce,authoredBody);
        if(!tuple)throw new Error();
        recovery={scheme:EXPENSE_PROOF_SCHEME,nonce,expected_proof:await digestTuple(tuple)};
      }catch{return {kind:"error",reason:"validation",message:pickLocalized(params.language,{
        te:"ఈ ఖర్చును సురక్షితంగా నమోదు చేయలేకపోయాం. ఏమీ పంపలేదు.",
        hi:"इस खर्च को सुरक्षित रूप से दर्ज नहीं कर पाए। कुछ भेजा नहीं गया।",
        en:"Secure expense recovery is unavailable. Nothing was sent.",
      })};}
    }
    if(!current())return null;

    // Persist operation to IndexedDB BEFORE network dispatch for crash/lost-reply durability (M4/M6)
    let saved:Awaited<ReturnType<typeof enqueueOfflineOperation>>;
    try{saved=await enqueueOfflineOperation({
      ...(recovery?{recovery}:{}),
      ...(offlineRecovery&&offlineIdentity?{offline_recovery:offlineRecovery,
        client_created_at:offlineIdentity.client_created_at,stillCurrent:stillReviewed}:{}),
      operation_id: operationId,
      owner_id: params.founderId,
      action_id: preview.action_id,
      action_type: params.draft.kind,
      expected_record_version: preview.expected_record_version,
      preview_hash: preview.preview_hash,
      expires_at: preview.expires_at,
      status: isOffline ? "pending" : "syncing",
      payload: offlinePayload??{
        action_id: preview.action_id,
        amount_inr: preview.amount_inr,
        items: authoredBody.items ?? [],
        item: params.draft.item.trim(),
        note: noteValue ?? "",
        counterparty_label: params.draft.counterpartyLabel.trim() || undefined,
        expires_at: preview.expires_at,
      },
    });}catch(err){
      if(offlineIdentity)return offlineHeld();
      if(!recovery)throw err;
      return {kind:"error",reason:"validation",message:pickLocalized(params.language,{
        en:"Could not keep a local record for checking this expense. Nothing was sent.",
        te:"ఈ ఖర్చును తనిఖీ చేయడానికి స్థానికంగా ఉంచలేకపోయాం. ఏమీ పంపలేదు.",
        hi:"इस खर्च की जाँच के लिए स्थानीय विवरण नहीं रख पाए। कुछ भेजा नहीं गया।",
      })};
    }

    if(isOfflineProofOperation(saved) &&
      (!offlineRecovery||saved.operation_id!==operationId||saved.offline_recovery?.expected_proof!==offlineRecovery.expected_proof)){
      return {kind:"unknown",operationId:saved.operation_id,message:pickLocalized(params.language,{
        en:"Check the earlier expense before recording another.",te:"మరో ఖర్చు నమోదు చేసే ముందు పాత ఖర్చును సరిచూడండి.",
        hi:"दूसरा खर्च दर्ज करने से पहले पुराने खर्च की जाँच करें।",
      })};
    }
    if((saved.recovery || saved.operation_id.startsWith(PROOF_ID_PREFIX)) &&
       (saved.operation_id!==operationId || saved.recovery?.expected_proof!==recovery?.expected_proof)){
      return {kind:"unknown",operationId:saved.operation_id,message:"Check the earlier expense before recording another."};
    }
    if(!current())return null;
    if (isOffline) {
      return { kind: "queued_offline", operationId };
    }

    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), params.timeoutMs ?? 15_000);

    try {
      const res = await apiClient.commitAction(
        authoredBody,
        params.authToken,
        controller.signal,
      );

      if(recovery && !current())return null;
      // Strict receipt verification: NEVER show a receipt unless server confirms committed === true
      // with matching operation_id, exact amount_inr, and a non-empty transaction_id.
      const isVerified =
        res.committed === true &&
        res.operation_id === operationId &&
        Boolean(res.transaction_id) &&
        amountsMatch(res.amount_inr, preview.amount_inr);

      if (!isVerified) {
        if(recovery)await finishOnlineExpense(saved,null,"unverified_commit_response",current);
        else await updatePendingOperationStatus(operationId, {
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

      const warningText = pickCommitWarning(res, params.language, params.draft.kind === "expense");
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

      if(recovery){
        if(res.practice_mode!==false || res.deduplicated!==false || safeAmount(res.amount_inr)!==saved.payload.amount_inr || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(res.transaction_id??"") ||
           !current()){
          await finishOnlineExpense(saved,null,"lost_reply",current);return {kind:"unknown",operationId,message:"Check the expense status."};
        }
        const result=await finishOnlineExpense(saved,{status:"committed",transaction_id:res.transaction_id!},"",current,warningText);
        if(!result)return {kind:"unknown",operationId,message:"Check the expense status."};
        return {kind:"committed",receipt:{...receipt,item:result.item,note:result.note,recordedAt:result.recorded_at},
          deduplicated:false,warningText};
      }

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
      if(recovery){
        if(!current())return null;
        await finishOnlineExpense(saved,null,isLikelyNetworkOrTimeoutError(err)?"lost_reply":"expense_status_needs_review",current);
        return {kind:"unknown",operationId,message:"Check status before recording again."};
      }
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
