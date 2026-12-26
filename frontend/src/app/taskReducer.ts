import type { BoundPreviewResponse } from "../api/client";
import type { AppViewId } from "./actions";

export type EntryKind = "expense" | "sale" | "advance" | "owner_draw" | "udhaar_sale";

export interface VoiceFieldChange {
  previousValue: string;
  newValue: string;
}

export interface QueuedEntryDraft {
  kind: EntryKind;
  item: string;
  amountInr: string;
  note: string;
  counterpartyLabel: string;
}

export interface EntryDraft {
  draftId: string;
  revision: number;
  kind: EntryKind;
  item: string;
  amountInr: string;
  note: string;
  counterpartyLabel: string;
  status: "editing" | "previewing" | "ready" | "submitting" | "committed" | "unknown" | "needs_review";
  fieldRevisions: Record<string, number>;
  voiceFilledFields: Record<string, VoiceFieldChange>;
}

export interface BoundReviewState {
  draftId: string;
  revision: number;
  generation: number;
  preview: BoundPreviewResponse;
}

export interface VerifiedReceiptState {
  operationId: string;
  transactionId: string | null;
  actionType: EntryKind;
  amountInr: string;
  item: string;
  note: string;
  practiceMode: boolean;
  status: "committed" | "reversed" | "practice";
  reversalTxnId?: string | null;
  warningText?: string | null;
  recordedAt: string;
}

export interface TaskState {
  view: AppViewId;
  backStack: AppViewId[];
  draft: EntryDraft | null;
  draftQueue: QueuedEntryDraft[];
  draftQueueIndex: number;
  review: BoundReviewState | null;
  receipt: VerifiedReceiptState | null;
  caption: string;
  captionKey: string | null;
}

export type TaskAction =
  | { type: "NAVIGATE"; view: AppViewId }
  | { type: "GO_BACK" }
  | { type: "BEGIN_BILL_EXPENSE_IF_EMPTY"; draftId: string; paidPaise: number }
  | { type: "RESET_HOME" }
  | {
      type: "START_DRAFT";
      draftId: string;
      kind?: EntryKind;
      item?: string;
      amountInr?: string;
      note?: string;
      counterpartyLabel?: string;
      voiceFilled?: boolean;
    }
  | {
      type: "START_DRAFT_QUEUE";
      draftId: string;
      drafts: QueuedEntryDraft[];
      voiceFilled?: boolean;
    }
  | { type: "SELECT_QUEUED_DRAFT"; index: number; draftId: string }
  | { type: "DISCARD_QUEUED_DRAFT"; draftId: string }
  | {
      type: "EDIT_DRAFT";
      patch: Partial<Pick<EntryDraft, "kind" | "item" | "amountInr" | "note" | "counterpartyLabel">>;
      source?: "manual" | "voice";
      baseFieldRevisions?: Record<string, number>;
    }
  | { type: "UNDO_VOICE_FIELD"; field: keyof QueuedEntryDraft }
  | { type: "RESTORE_DRAFT"; draft: EntryDraft }
  | { type: "SET_DRAFT_STATUS"; status: EntryDraft["status"] }
  | { type: "SET_BOUND_PREVIEW"; review: BoundReviewState }
  | { type: "INVALIDATE_PREVIEW" }
  | { type: "SET_RECEIPT"; receipt: VerifiedReceiptState }
  | { type: "MARK_RECEIPT_REVERSED"; reversalTxnId: string }
  | { type: "CLEAR_DRAFT_AND_RECEIPT" }
  | { type: "SET_CAPTION"; caption: string; captionKey?: string | null }
  | { type: "CLEAR_CAPTION" }
  | { type: "LOCK_PRIVACY_RESET" };

export const INITIAL_TASK_STATE: TaskState = {
  view: "home",
  backStack: [],
  draft: null,
  draftQueue: [],
  draftQueueIndex: 0,
  review: null,
  receipt: null,
  caption: "",
  captionKey: null,
};

const DRAFT_FIELDS: ReadonlyArray<keyof QueuedEntryDraft> = [
  "kind",
  "item",
  "amountInr",
  "note",
  "counterpartyLabel",
];

function makeInitialDraft(
  draftId: string,
  init: Partial<QueuedEntryDraft>,
  voiceFilled = false,
): EntryDraft {
  const voiceFilledFields: Record<string, VoiceFieldChange> = {};
  if (voiceFilled) {
    for (const f of DRAFT_FIELDS) {
      const val = String(init[f] ?? "");
      if (val && f !== "kind") {
        voiceFilledFields[f] = { previousValue: "", newValue: val };
      }
    }
  }
  return {
    draftId,
    revision: 1,
    kind: init.kind ?? "expense",
    item: init.item ?? "",
    amountInr: init.amountInr ?? "",
    note: init.note ?? "",
    counterpartyLabel: init.counterpartyLabel ?? "",
    status: "editing",
    fieldRevisions: { kind: 0, item: 0, amountInr: 0, note: 0, counterpartyLabel: 0 },
    voiceFilledFields,
  };
}

/**
 * Pure reducer owning view navigation, revisioned drafts, multi-draft queues,
 * voice-vs-manual field revision guards, bound previews, verified receipts, and captions.
 */
export function taskReducer(state: TaskState, action: TaskAction): TaskState {
  switch (action.type) {
    case "NAVIGATE": {
      if (state.view === action.view) return state;
      return {
        ...state,
        view: action.view,
        backStack: [...state.backStack, state.view],
        caption: "",
        captionKey: null,
      };
    }

    case "GO_BACK": {
      if (state.backStack.length === 0) {
        return { ...state, view: "home", caption: "", captionKey: null };
      }
      const nextStack = state.backStack.slice(0, -1);
      const prevView = state.backStack[state.backStack.length - 1] ?? "home";
      return {
        ...state,
        view: prevView,
        backStack: nextStack,
        caption: "",
        captionKey: null,
      };
    }

    case "RESET_HOME": {
      return {
        ...state,
        view: "home",
        backStack: [],
        caption: "",
        captionKey: null,
      };
    }

    case "BEGIN_BILL_EXPENSE_IF_EMPTY": {
      if (state.view !== "bill" || state.draft || state.review || state.receipt || state.draftQueue.length ||
          !Number.isSafeInteger(action.paidPaise) || action.paidPaise <= 0 || action.paidPaise > 99_999_999) return state;
      const paise = BigInt(action.paidPaise);
      const amountInr = String(paise / 100n) + "." + String(paise % 100n).padStart(2, "0");
      return { ...state, draft: makeInitialDraft(action.draftId, { kind: "expense", amountInr }) };
    }

    case "START_DRAFT": {
      const nextDraft = makeInitialDraft(action.draftId, action, Boolean(action.voiceFilled));
      return {
        ...state,
        draft: nextDraft,
        draftQueue: [],
        draftQueueIndex: 0,
        review: null,
        receipt: null,
      };
    }

    case "START_DRAFT_QUEUE": {
      if (!action.drafts || action.drafts.length === 0) return state;
      const first = action.drafts[0]!;
      return {
        ...state,
        draft: makeInitialDraft(action.draftId, first, Boolean(action.voiceFilled)),
        draftQueue: action.drafts,
        draftQueueIndex: 0,
        review: null,
        receipt: null,
      };
    }

    case "SELECT_QUEUED_DRAFT": {
      const target = state.draftQueue[action.index];
      if (!target) return state;
      return {
        ...state,
        draft: makeInitialDraft(action.draftId, target, true),
        draftQueueIndex: action.index,
        review: null,
        receipt: null,
      };
    }

    case "DISCARD_QUEUED_DRAFT": {
      if (state.draftQueue.length <= 1) {
        return {
          ...state,
          draft: null,
          draftQueue: [],
          draftQueueIndex: 0,
          review: null,
          receipt: null,
        };
      }
      const nextQueue = state.draftQueue.filter((_, idx) => idx !== state.draftQueueIndex);
      const nextIdx = Math.min(state.draftQueueIndex, nextQueue.length - 1);
      const nextItem = nextQueue[nextIdx]!;
      return {
        ...state,
        draft: makeInitialDraft(action.draftId, nextItem, true),
        draftQueue: nextQueue,
        draftQueueIndex: nextIdx,
        review: null,
        receipt: null,
      };
    }

    case "EDIT_DRAFT": {
      if (!state.draft) return state;
      const source = action.source ?? "manual";
      const nextFieldRevs = { ...state.draft.fieldRevisions };
      const nextVoiceFilled = { ...state.draft.voiceFilledFields };
      const appliedPatch: Partial<QueuedEntryDraft> = {};
      let changed = false;

      for (const field of DRAFT_FIELDS) {
        if (!(field in action.patch)) continue;
        const incoming = action.patch[field];
        if (incoming === undefined) continue;
        const currentVal = String(state.draft[field] ?? "");
        const nextVal = String(incoming);

        // Revision guard: never let an in-flight voice update overwrite a manually edited field
        if (source === "voice" && action.baseFieldRevisions) {
          const baseRev = action.baseFieldRevisions[field] ?? 0;
          const currentRev = state.draft.fieldRevisions[field] ?? 0;
          if (currentRev > baseRev) {
            continue;
          }
        }

        if (source === "manual") {
          nextFieldRevs[field] = (nextFieldRevs[field] ?? 0) + 1;
          delete nextVoiceFilled[field];
        } else if (nextVal !== currentVal) {
          nextVoiceFilled[field] = {
            previousValue: currentVal,
            newValue: nextVal,
          };
        }

        (appliedPatch as Record<string, string>)[field] = nextVal;
        changed = true;
      }

      if (!changed) return state;

      const updatedDraft: EntryDraft = {
        ...state.draft,
        ...appliedPatch,
        revision: state.draft.revision + 1,
        status: "editing",
        fieldRevisions: nextFieldRevs,
        voiceFilledFields: nextVoiceFilled,
      };

      const nextQueue = [...state.draftQueue];
      if (nextQueue[state.draftQueueIndex]) {
        nextQueue[state.draftQueueIndex] = {
          kind: updatedDraft.kind,
          item: updatedDraft.item,
          amountInr: updatedDraft.amountInr,
          note: updatedDraft.note,
          counterpartyLabel: updatedDraft.counterpartyLabel,
        };
      }

      return {
        ...state,
        draft: updatedDraft,
        draftQueue: nextQueue,
        // Invalidate previous preview_hash immediately on every edit
        review: null,
        receipt: null,
      };
    }

    case "UNDO_VOICE_FIELD": {
      if (!state.draft) return state;
      const change = state.draft.voiceFilledFields[action.field];
      if (!change) return state;
      const nextVoiceFilled = { ...state.draft.voiceFilledFields };
      delete nextVoiceFilled[action.field];
      const nextFieldRevs = {
        ...state.draft.fieldRevisions,
        [action.field]: (state.draft.fieldRevisions[action.field] ?? 0) + 1,
      };
      return {
        ...state,
        draft: {
          ...state.draft,
          [action.field]: change.previousValue,
          revision: state.draft.revision + 1,
          status: "editing",
          fieldRevisions: nextFieldRevs,
          voiceFilledFields: nextVoiceFilled,
        },
        review: null,
        receipt: null,
      };
    }

    case "RESTORE_DRAFT": {
      if (state.draft || state.receipt) return state;
      return {
        ...state,
        draft: action.draft,
        review: null,
      };
    }

    case "SET_DRAFT_STATUS": {
      if (!state.draft) return state;
      return {
        ...state,
        draft: {
          ...state.draft,
          status: action.status,
        },
      };
    }

    case "SET_BOUND_PREVIEW": {
      if (!state.draft) return state;
      if (
        action.review.draftId !== state.draft.draftId ||
        action.review.revision !== state.draft.revision
      ) {
        return state;
      }
      return {
        ...state,
        review: action.review,
        draft: {
          ...state.draft,
          status: "ready",
        },
      };
    }

    case "INVALIDATE_PREVIEW": {
      return {
        ...state,
        review: null,
        draft: state.draft ? { ...state.draft, status: "editing" } : null,
      };
    }

    case "SET_RECEIPT": {
      return {
        ...state,
        receipt: action.receipt,
        review: null,
        draft: state.draft
          ? {
              ...state.draft,
              status: action.receipt.status === "reversed" ? "needs_review" : "committed",
            }
          : null,
      };
    }

    case "MARK_RECEIPT_REVERSED": {
      if (!state.receipt) return state;
      return {
        ...state,
        receipt: {
          ...state.receipt,
          status: "reversed",
          reversalTxnId: action.reversalTxnId,
        },
      };
    }

    case "CLEAR_DRAFT_AND_RECEIPT": {
      return {
        ...state,
        draft: null,
        draftQueue: [],
        draftQueueIndex: 0,
        review: null,
        receipt: null,
      };
    }

    case "SET_CAPTION": {
      return {
        ...state,
        caption: action.caption,
        captionKey: action.captionKey ?? null,
      };
    }

    case "CLEAR_CAPTION": {
      return {
        ...state,
        caption: "",
        captionKey: null,
      };
    }

    case "LOCK_PRIVACY_RESET": {
      return {
        ...state,
        caption: "",
        captionKey: null,
        review: null,
      };
    }

    default:
      return state;
  }
}
