import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
  type ReactNode,
} from "react";

import type { AppViewId } from "./actions";
import {
  INITIAL_TASK_STATE,
  taskReducer,
  type BoundReviewState,
  type EntryDraft,
  type EntryKind,
  type TaskAction,
  type TaskState,
  type VerifiedReceiptState,
} from "./taskReducer";
import { useSession } from "./SessionProvider";

interface TaskContextValue {
  state: TaskState;
  dispatch: (action: TaskAction) => void;
  navigate: (view: AppViewId) => void;
  goBack: () => void;
  resetHome: () => void;
  setCaption: (caption: string, captionKey?: string | null) => void;
  clearCaption: () => void;
  startDraft: (init?: {
    draftId?: string;
    kind?: EntryKind;
    item?: string;
    amountInr?: string;
    note?: string;
    counterpartyLabel?: string;
  }) => void;
  editDraft: (
    patch: Partial<Pick<EntryDraft, "kind" | "item" | "amountInr" | "note" | "counterpartyLabel">>,
  ) => void;
  setBoundPreview: (review: BoundReviewState) => void;
  setReceipt: (receipt: VerifiedReceiptState) => void;
  registerConfirmHandler: (handler: (() => Promise<void>) | null) => void;
  invokeConfirmHandler: () => Promise<boolean>;
}

const TaskContext = createContext<TaskContextValue | null>(null);

function makeDraftId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `drf_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `drf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function TaskProvider({ children }: { children: ReactNode }) {
  const { language, phase } = useSession();
  const [state, dispatch] = useReducer(taskReducer, INITIAL_TASK_STATE);
  const confirmHandlerRef = useRef<(() => Promise<void>) | null>(null);

  // Immediately clear stale spoken caption whenever language switches (M2)
  useEffect(() => {
    dispatch({ type: "CLEAR_CAPTION" });
  }, [language]);

  // Immediately clear captions & previews when session locks for privacy (M3)
  useEffect(() => {
    if (phase === "locked") {
      dispatch({ type: "LOCK_PRIVACY_RESET" });
    }
  }, [phase]);

  const navigate = useCallback((view: AppViewId) => dispatch({ type: "NAVIGATE", view }), []);
  const goBack = useCallback(() => dispatch({ type: "GO_BACK" }), []);
  const resetHome = useCallback(() => dispatch({ type: "RESET_HOME" }), []);
  const setCaption = useCallback(
    (caption: string, captionKey?: string | null) =>
      dispatch({ type: "SET_CAPTION", caption, captionKey }),
    [],
  );
  const clearCaption = useCallback(() => dispatch({ type: "CLEAR_CAPTION" }), []);
  const startDraft = useCallback(
    (init?: {
      draftId?: string;
      kind?: EntryKind;
      item?: string;
      amountInr?: string;
      note?: string;
      counterpartyLabel?: string;
    }) =>
      dispatch({
        type: "START_DRAFT",
        draftId: init?.draftId ?? makeDraftId(),
        kind: init?.kind,
        item: init?.item,
        amountInr: init?.amountInr,
        note: init?.note,
        counterpartyLabel: init?.counterpartyLabel,
      }),
    [],
  );
  const editDraft = useCallback(
    (
      patch: Partial<
        Pick<EntryDraft, "kind" | "item" | "amountInr" | "note" | "counterpartyLabel">
      >,
    ) => dispatch({ type: "EDIT_DRAFT", patch }),
    [],
  );
  const setBoundPreview = useCallback(
    (review: BoundReviewState) => dispatch({ type: "SET_BOUND_PREVIEW", review }),
    [],
  );
  const setReceipt = useCallback(
    (receipt: VerifiedReceiptState) => dispatch({ type: "SET_RECEIPT", receipt }),
    [],
  );
  const registerConfirmHandler = useCallback((handler: (() => Promise<void>) | null) => {
    confirmHandlerRef.current = handler;
  }, []);
  const invokeConfirmHandler = useCallback(async () => {
    if (!confirmHandlerRef.current) return false;
    await confirmHandlerRef.current();
    return true;
  }, []);

  return (
    <TaskContext.Provider
      value={{
        state,
        dispatch,
        navigate,
        goBack,
        resetHome,
        setCaption,
        clearCaption,
        startDraft,
        editDraft,
        setBoundPreview,
        setReceipt,
        registerConfirmHandler,
        invokeConfirmHandler,
      }}
    >
      {children}
    </TaskContext.Provider>
  );
}

export function useTask(): TaskContextValue {
  const ctx = useContext(TaskContext);
  if (!ctx) {
    throw new Error("useTask must be used inside TaskProvider");
  }
  return ctx;
}
