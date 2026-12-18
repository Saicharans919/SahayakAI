import type { BoundPreviewResponse } from "../api/client";
import type { AppViewId } from "./actions";

export type EntryKind = "expense" | "sale" | "advance" | "owner_draw" | "udhaar_sale";

export interface EntryDraft {
  draftId: string;
  revision: number;
  kind: EntryKind;
  item: string;
  amountInr: string;
  note: string;
  counterpartyLabel: string;
  status: "editing" | "previewing" | "ready" | "submitting" | "committed" | "unknown" | "needs_review";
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
  review: BoundReviewState | null;
  receipt: VerifiedReceiptState | null;
  caption: string;
  captionKey: string | null;
}

export type TaskAction =
  | { type: "NAVIGATE"; view: AppViewId }
  | { type: "GO_BACK" }
  | { type: "RESET_HOME" }
  | {
      type: "START_DRAFT";
      draftId: string;
      kind?: EntryKind;
      item?: string;
      amountInr?: string;
      note?: string;
      counterpartyLabel?: string;
    }
  | {
      type: "EDIT_DRAFT";
      patch: Partial<Pick<EntryDraft, "kind" | "item" | "amountInr" | "note" | "counterpartyLabel">>;
    }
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
  review: null,
  receipt: null,
  caption: "",
  captionKey: null,
};

/**
 * Pure reducer owning view navigation, revisioned drafts, bound previews, verified receipts,
 * and spoken captions. Every edit to a draft IMMEDIATELY increments revision and invalidates
 * any prior SHA-256 bound preview (A01).
 */
export function taskReducer(state: TaskState, action: TaskAction): TaskState {
  switch (action.type) {
    case "NAVIGATE": {
      if (state.view === action.view) return state;
      return {
        ...state,
        view: action.view,
        backStack: [...state.backStack, state.view],
      };
    }

    case "GO_BACK": {
      if (state.backStack.length === 0) {
        return { ...state, view: "home" };
      }
      const nextStack = state.backStack.slice(0, -1);
      const prevView = state.backStack[state.backStack.length - 1] ?? "home";
      return {
        ...state,
        view: prevView,
        backStack: nextStack,
      };
    }

    case "RESET_HOME": {
      return {
        ...state,
        view: "home",
        backStack: [],
      };
    }

    case "START_DRAFT": {
      return {
        ...state,
        draft: {
          draftId: action.draftId,
          revision: 1,
          kind: action.kind ?? "expense",
          item: action.item ?? "",
          amountInr: action.amountInr ?? "",
          note: action.note ?? "",
          counterpartyLabel: action.counterpartyLabel ?? "",
          status: "editing",
        },
        review: null,
        receipt: null,
      };
    }

    case "EDIT_DRAFT": {
      if (!state.draft) return state;
      return {
        ...state,
        draft: {
          ...state.draft,
          ...action.patch,
          revision: state.draft.revision + 1,
          status: "editing",
        },
        // Invalidate previous preview_hash immediately on every edit
        review: null,
        receipt: null,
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
      // Reject stale async previews whose draftId or revision no longer matches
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
