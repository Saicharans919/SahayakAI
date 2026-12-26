import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { deleteLocalDraft, listLocalDrafts, saveLocalDraft } from "../offline/db";
import { VALID_APP_VIEWS, type AppViewId } from "./actions";
import {
  INITIAL_TASK_STATE,
  taskReducer,
  type BoundReviewState,
  type EntryDraft,
  type EntryKind,
  type QueuedEntryDraft,
  type TaskAction,
  type TaskState,
  type VerifiedReceiptState,
} from "./taskReducer";
import { useSession } from "./SessionProvider";

const ACTIVE_DRAFT_KEY = "active_entry_draft";

interface TaskContextValue {
  state: TaskState;
  dispatch: (action: TaskAction) => void;
  navigate: (view: AppViewId) => void;
  goBack: () => void;
  resetHome: () => void;
  setCaption: (caption: string, captionKey?: string | null) => void;
  clearCaption: () => void;
  // Available only after the current owner's persisted draft slot was read successfully and found empty.
  beginBillExpenseIfEmpty: ((paidPaise: number) => string | null) | null;
  startDraft: (init?: {
    draftId?: string;
    kind?: EntryKind;
    item?: string;
    amountInr?: string;
    note?: string;
    counterpartyLabel?: string;
    voiceFilled?: boolean;
  }) => void;
  startDraftQueue: (drafts: QueuedEntryDraft[], voiceFilled?: boolean) => void;
  selectQueuedDraft: (index: number) => void;
  discardQueuedDraft: () => void;
  editDraft: (
    patch: Partial<Pick<EntryDraft, "kind" | "item" | "amountInr" | "note" | "counterpartyLabel">>,
    options?: { source?: "manual" | "voice"; baseFieldRevisions?: Record<string, number> },
  ) => void;
  undoVoiceField: (field: keyof QueuedEntryDraft) => void;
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

function readInitialViewFromHash(): AppViewId {
  if (typeof window === "undefined") return "home";
  const raw = window.location.hash.replace(/^#\/?/, "").trim();
  if ((VALID_APP_VIEWS as ReadonlyArray<string>).includes(raw)) {
    return raw as AppViewId;
  }
  return "home";
}

function writeViewToHash(view: AppViewId) {
  if (typeof window === "undefined") return;
  const target = view === "home" ? "" : `#/${view}`;
  if (window.location.hash !== target) {
    try {
      window.history.replaceState(null, "", target || window.location.pathname + window.location.search);
    } catch {
      // Ignore history restrictions in tests
    }
  }
}

export function TaskProvider({ children }: { children: ReactNode }) {
  const { language, phase, founderId, practiceMode, generation } = useSession();
  const [state, dispatch] = useReducer(taskReducer, INITIAL_TASK_STATE, (init) => ({
    ...init,
    view: readInitialViewFromHash(),
  }));
  const confirmHandlerRef = useRef<(() => Promise<void>) | null>(null);
  const ownerKey = founderId ?? "";
  // A guest draft is memory-only; only the identified, unlocked owner can restore or persist.
  const draftScope = phase === "authenticated" && ownerKey && !practiceMode ? ownerKey + ":" + generation : null;
  const liveScope = useRef(draftScope);
  liveScope.current = draftScope;
  const liveDraft = useRef(state.draft);
  liveDraft.current = state.draft;
  const storedDraft = useRef<{ scope: string; seen: boolean } | null>(null);
  const [emptyBillSlot, setEmptyBillSlot] = useState<string | null>(null);
  const [hydratedScope, setHydratedScope] = useState<string | null>(null);

  // Sync active view to URL hash so accidental reloads or phone calls preserve route
  useEffect(() => {
    if (phase === "locked") return;
    writeViewToHash(state.view);
    if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
      try {
        window.scrollTo({ top: 0 });
      } catch {
        // Ignore jsdom scrollTo errors
      }
    }
  }, [state.view, phase]);

  // Clear stale spoken caption whenever language switches
  useEffect(() => {
    dispatch({ type: "CLEAR_CAPTION" });
  }, [language]);

  // Clear captions & previews when session locks for privacy
  useEffect(() => {
    if (phase === "locked") {
      dispatch({ type: "LOCK_PRIVACY_RESET" });
    }
  }, [phase]);

  // Restore any unsaved draft from IndexedDB once unlocked
  useEffect(() => {
    if (!draftScope) return;
    let active = true;
    void listLocalDrafts(ownerKey)
      .then((rows) => {
        if (!active || liveScope.current !== draftScope) return;
        setHydratedScope(draftScope);
        const absent = !rows.some(row => row.draft_id === ownerKey + ":" + ACTIVE_DRAFT_KEY);
        setEmptyBillSlot(absent ? draftScope : null);
        if (liveDraft.current) return; // An edit while loading is newer than the disk copy.
        const hit = rows.find((r) => r.draft_id === `${ownerKey}:${ACTIVE_DRAFT_KEY}`);
        if (!hit || !hit.payload) return;
        const p = hit.payload;
        if (typeof p.amountInr === "string" && (p.amountInr || p.item || p.note)) {
          dispatch({
            type: "RESTORE_DRAFT",
            draft: {
              draftId: typeof p.draftId === "string" ? p.draftId : makeDraftId(),
              revision: Number(hit.revision || 1),
              kind: (p.kind as EntryKind) ?? "expense",
              item: String(p.item ?? ""),
              amountInr: String(p.amountInr ?? ""),
              note: String(p.note ?? ""),
              counterpartyLabel: String(p.counterpartyLabel ?? ""),
              status: "editing",
              fieldRevisions:
                (p.fieldRevisions as Record<string, number>) ?? {
                  kind: 0,
                  item: 0,
                  amountInr: 0,
                  note: 0,
                  counterpartyLabel: 0,
                },
              voiceFilledFields: {},
            },
          });
        }
      })
      .catch(() => {
        // Ignore IDB unavailability in restricted contexts
      });
    return () => {
      active = false;
    };
  }, [ownerKey, draftScope]);

  // Auto-save unsaved non-practice entry draft to IndexedDB (500ms debounce)
  useEffect(() => {
    if (!draftScope || hydratedScope !== draftScope) return;
    const draft = state.draft;
    const current = () => liveScope.current === draftScope && liveDraft.current === draft;
    const key = `${ownerKey}:${ACTIVE_DRAFT_KEY}`;

    if (!draft || draft.status === "committed") {
      // Ignore the initial null before hydration and null on a different scope.
      // A draft explicitly cleared inside the active scope still removes its backup.
      const prior = storedDraft.current;
      if (prior?.scope === draftScope && prior.seen) {
        storedDraft.current = { scope: draftScope, seen: false };
        void deleteLocalDraft(key, ownerKey, current).then(() => {
          if (current()) setEmptyBillSlot(draftScope);
        }).catch(() => {});
      }
      return;
    }
    setEmptyBillSlot(null);
    storedDraft.current = { scope: draftScope, seen: true };

    const timer = setTimeout(() => {
      void saveLocalDraft({
        draft_id: key,
        owner_id: ownerKey,
        flow: "entries",
        revision: draft.revision,
        payload: {
          draftId: draft.draftId,
          kind: draft.kind,
          item: draft.item,
          amountInr: draft.amountInr,
          note: draft.note,
          counterpartyLabel: draft.counterpartyLabel,
          fieldRevisions: draft.fieldRevisions,
        },
        updated_at: new Date().toISOString(),
      }, current).catch(() => {});
    }, 500);

    return () => clearTimeout(timer);
  }, [ownerKey, draftScope, hydratedScope, state.draft]);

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
      voiceFilled?: boolean;
    }) =>
      dispatch({
        type: "START_DRAFT",
        draftId: init?.draftId ?? makeDraftId(),
        kind: init?.kind,
        item: init?.item,
        amountInr: init?.amountInr,
        note: init?.note,
        counterpartyLabel: init?.counterpartyLabel,
        voiceFilled: init?.voiceFilled,
      }),
    [],
  );
  const beginBillExpenseIfEmpty = phase === "authenticated" && !practiceMode && founderId && draftScope &&
    draftScope === hydratedScope && draftScope === emptyBillSlot && state.view === "bill" && !state.draft &&
    !state.review && !state.receipt && !state.draftQueue.length ? (paidPaise: number) => {
      if (liveScope.current !== draftScope || liveDraft.current || !Number.isSafeInteger(paidPaise) ||
          paidPaise <= 0 || paidPaise > 99_999_999) return null;
      const draftId = makeDraftId();
      dispatch({ type: "BEGIN_BILL_EXPENSE_IF_EMPTY", draftId, paidPaise });
      return draftId; // Intent only; caller opens the ordinary editor only if this exact ID won the reducer.
    } : null;
  const startDraftQueue = useCallback(
    (drafts: QueuedEntryDraft[], voiceFilled = true) =>
      dispatch({
        type: "START_DRAFT_QUEUE",
        draftId: makeDraftId(),
        drafts,
        voiceFilled,
      }),
    [],
  );
  const selectQueuedDraft = useCallback(
    (index: number) =>
      dispatch({
        type: "SELECT_QUEUED_DRAFT",
        index,
        draftId: makeDraftId(),
      }),
    [],
  );
  const discardQueuedDraft = useCallback(
    () => dispatch({ type: "DISCARD_QUEUED_DRAFT", draftId: makeDraftId() }),
    [],
  );
  const editDraft = useCallback(
    (
      patch: Partial<
        Pick<EntryDraft, "kind" | "item" | "amountInr" | "note" | "counterpartyLabel">
      >,
      options?: { source?: "manual" | "voice"; baseFieldRevisions?: Record<string, number> },
    ) =>
      dispatch({
        type: "EDIT_DRAFT",
        patch,
        source: options?.source,
        baseFieldRevisions: options?.baseFieldRevisions,
      }),
    [],
  );
  const undoVoiceField = useCallback(
    (field: keyof QueuedEntryDraft) => dispatch({ type: "UNDO_VOICE_FIELD", field }),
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
        startDraftQueue,
        beginBillExpenseIfEmpty,
        selectQueuedDraft,
        discardQueuedDraft,
        editDraft,
        undoVoiceField,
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
