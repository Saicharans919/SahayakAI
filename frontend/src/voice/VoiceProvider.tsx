import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from "react";

import { apiClient, type DomainPackConfig } from "../api/client";
import { useSession } from "../app/SessionProvider";
import { useTask } from "../app/TaskProvider";
import type { EntryKind, QueuedEntryDraft } from "../app/taskReducer";
import { getTranslations, LANGUAGE_META, resolveEnabledLanguage, toBcp47Language, type Language } from "../i18n";
import { interpolate } from "../i18n/localize";
import { audioController } from "./audioController";
import {
  createVoiceCaptureController,
  DEFAULT_MAX_RECORDING_MS,
  getAudioFilenameForMime,
  type VoiceCaptureController,
} from "./capture";
import { interpretUtterance, isExplicitVoiceStopCommand, validateServerDraftAgainstUtterance, type VoiceIntent } from "./interpret";
import {
  INITIAL_VOICE_TURN_STATE,
  voiceTurnReducer,
  type VoiceClarificationChoice,
  type VoiceTurnState,
} from "./turnReducer";
import { useVoiceFieldContext } from "./VoiceFieldContext";

interface VoiceContextValue {
  state: VoiceTurnState;
  openDock: () => void;
  closeDock: () => void;
  requestMicPermissionAndStart: () => void;
  allowMicAndStart: () => Promise<void>;
  stopAndTranscribe: () => Promise<void>;
  stopAudioPlayback: () => void;
  requestClipSelection: () => boolean;
  uploadAudioClip: (file: File | Blob) => Promise<void>;
  processTranscript: (transcript: string) => Promise<void>;
  resolveClarification: (choice: VoiceClarificationChoice) => Promise<void>;
  cancelActiveTurn: () => void;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

interface VoiceProviderProps {
  children: ReactNode;
  activeBusinessCategory?: DomainPackConfig["business_category"];
  entrySheetOpen?: boolean;
  onOpenEntryModal?: () => void;
  onStartPractice?: () => void;
}

function normalizeServerDrafts(
  drafts: Array<Record<string, unknown>>,
  fallbackNote: string,
): QueuedEntryDraft[] {
  const allowed: EntryKind[] = ["expense", "sale", "advance", "owner_draw", "udhaar_sale"];
  const out: QueuedEntryDraft[] = [];
  for (const d of drafts) {
    const rawKind = String(d.action_type ?? "expense");
    const kind: EntryKind = allowed.includes(rawKind as EntryKind) ? (rawKind as EntryKind) : "expense";
    const amountInr = String(d.amount_inr ?? "").replace(/\.00$/, "");
    if (!amountInr) continue;
    const note = String(d.note ?? fallbackNote);
    const items = Array.isArray(d.items) ? d.items : [];
    const item =
      typeof (items[0] as Record<string, unknown> | undefined)?.item === "string"
        ? String((items[0] as Record<string, unknown>).item)
        : "";
    const counterpartyLabel =
      typeof d.counterparty_label === "string" ? d.counterparty_label : "";
    out.push({ kind, item, amountInr, note, counterpartyLabel });
  }
  return out;
}

export function VoiceProvider({
  children,
  activeBusinessCategory = "food",
  entrySheetOpen = true,
  onOpenEntryModal,
  onStartPractice,
}: VoiceProviderProps) {
  const session = useSession();
  const task = useTask();
  const voiceFields = useVoiceFieldContext();
  const language = session.effectiveLanguage;
  const t = getTranslations(language);
  const locked = session.phase === "locked";
  const hideAmounts = session.hideAmounts || locked;

  const [state, dispatch] = useReducer(voiceTurnReducer, INITIAL_VOICE_TURN_STATE);

  const captureRef = useRef<VoiceCaptureController | null>(null);
  const consentGivenRef = useRef(false);
  const lastReplyRef = useRef("");
  const asrAbortRef = useRef<AbortController | null>(null);
  const draftAbortRef = useRef<AbortController | null>(null);
  const stopAndTranscribeRef = useRef<() => Promise<void>>(async () => {});

  if (!captureRef.current) {
    captureRef.current = createVoiceCaptureController();
  }

  // Sync voice consent from authenticated server consent records when present
  const voiceConsentRows = session.consents.filter((c) => c.purpose === "voice_transcription");
  const voiceConsentGranted = Boolean(session.authToken) && !session.hydrating &&
    voiceConsentRows.some((c) => c.status === "granted") &&
    voiceConsentRows.every((c) => c.status === "granted");
  const voiceConsentWithdrawn = voiceConsentRows.some((c) => c.status !== "granted") ||
    (Boolean(session.authToken) && !voiceConsentGranted);

  const stopAudioPlayback = useCallback(() => {
    audioController.stop(false);
    dispatch({ type: "FINISH_SPEAKING" });
  }, []);

  const stopAllMedia = useCallback(() => {
    asrAbortRef.current?.abort();
    asrAbortRef.current = null;
    draftAbortRef.current?.abort();
    draftAbortRef.current = null;
    captureRef.current?.cancel();
    audioController.stop(false);
  }, []);

  // Prevent a pending permission dialog, upload, or replay from crossing a sheet/owner boundary.
  const enabled = !locked && entrySheetOpen;
  const generation = useRef(0);
  const chosenClipGeneration = useRef<number | null>(null);
  // A speech command has no write authority. Its local review notice is also
  // scoped to the exact current draft and review rather than a later edit.
  const reviewGeneration = useRef(0);
  const heldReviewGeneration = useRef<number | null>(null);
  const reviewedEntryNow = Boolean(
    task.state.draft && task.state.review &&
    task.state.review.draftId === task.state.draft.draftId &&
    task.state.review.revision === task.state.draft.revision,
  );
  const reviewedEntryRef = useRef(reviewedEntryNow);
  reviewedEntryRef.current = reviewedEntryNow;
  const ownerLocale = useMemo(() => ({}), [
    session.authToken, session.founderId, session.generation, session.practiceMode, language,
  ]);
  const previousOwnerLocale = useRef(ownerLocale);
  const hasReceipt = Boolean(task.state.receipt);
  const voiceScope = useMemo(() => ({ live: false, explain: false }), [
    ownerLocale, enabled, hideAmounts, voiceConsentWithdrawn, hasReceipt,
  ]);
  const clearReviewReadout = useCallback(() => {
    heldReviewGeneration.current = null;
    dispatch({ type: "SET_TRANSCRIPT", transcript: "" });
    dispatch({ type: "CLEAR_CLARIFICATION" });
    dispatch({ type: "SET_REPLY", replyText: "" });
  }, []);
  useLayoutEffect(() => {
    reviewGeneration.current++;
    if (heldReviewGeneration.current !== null) clearReviewReadout();
  }, [task.state.draft?.draftId, task.state.draft?.revision, task.state.review, task.state.receipt, clearReviewReadout]);
  const beginDraftRequest = useCallback(() => {
    draftAbortRef.current?.abort();
    const controller = new AbortController();
    const started = generation.current;
    draftAbortRef.current = controller;
    return {
      signal: controller.signal,
      isCurrent: () => !controller.signal.aborted && started === generation.current,
      finish: () => {
        if (draftAbortRef.current === controller) draftAbortRef.current = null;
      },
    };
  }, []);
  useLayoutEffect(() => {
    const changedOwnerLocale = previousOwnerLocale.current !== ownerLocale;
    previousOwnerLocale.current = ownerLocale;
    // The current visible scope may explain why consent is off; it may
    // never acquire a mic, accept a clip, or dispatch speech in that state.
    voiceScope.explain = enabled && !hideAmounts && !hasReceipt;
    voiceScope.live = voiceScope.explain && !voiceConsentWithdrawn;
    if (!voiceScope.live || changedOwnerLocale) {
      stopAllMedia();
      lastReplyRef.current = "";
      heldReviewGeneration.current = null;
      chosenClipGeneration.current = null;
      if (changedOwnerLocale || hideAmounts || voiceConsentWithdrawn) consentGivenRef.current = false;
      audioController.stop(true);
      dispatch({ type: "PRIVACY_LOCK_RESET" });
    }
    return () => {
      voiceScope.live = false;
      voiceScope.explain = false;
      generation.current++;
      stopAllMedia();
    };
  }, [voiceScope, ownerLocale, enabled, hideAmounts, voiceConsentWithdrawn, hasReceipt, stopAllMedia]);

  const explainWithdrawnConsent = useCallback(() => {
    if (!voiceScope.explain || !voiceConsentWithdrawn) return false;
    dispatch({ type: "OPEN_DOCK" });
    dispatch({ type: "SET_ERROR", message: t.voice.consentWithdrawnNotice });
    return true;
  }, [voiceScope, voiceConsentWithdrawn, t.voice.consentWithdrawnNotice]);

  const showManualReview = useCallback((transcript: string, expectedReview: number) => {
    if (!voiceScope.live) return;
    if (expectedReview !== reviewGeneration.current) {
      clearReviewReadout();
      return;
    }
    // This is a local aria-live notice only. Do not send the transcript or
    // notice to TTS, open a replacement editor, or invoke a confirm handler.
    stopAllMedia();
    lastReplyRef.current = "";
    heldReviewGeneration.current = expectedReview;
    dispatch({ type: "SET_TRANSCRIPT", transcript });
    dispatch({ type: "CLEAR_CLARIFICATION" });
    dispatch({ type: "SET_REPLY", replyText: t.voice.confirmingNotice });
  }, [voiceScope, clearReviewReadout, stopAllMedia, t.voice.confirmingNotice]);

  const showControlReview = useCallback((transcript: string, expectedReview: number, intent: VoiceIntent) => {
    // A contextual negation or quoted/ambiguous control does not discard or
    // invalidate an existing entry. Only the exact standalone local Stop or
    // Cancel command may invalidate this same current ephemeral review.
    if (intent.type !== "stop_cancel" || !isExplicitVoiceStopCommand(transcript)) {
      showManualReview(transcript, expectedReview);
      return;
    }
    if (!voiceScope.live) return;
    if (expectedReview !== reviewGeneration.current) {
      clearReviewReadout();
      return;
    }
    stopAllMedia();
    lastReplyRef.current = "";
    heldReviewGeneration.current = null;
    dispatch({ type: "SET_TRANSCRIPT", transcript: "" });
    dispatch({ type: "CLEAR_CLARIFICATION" });
    task.dispatch({ type: "INVALIDATE_PREVIEW" });
    dispatch({ type: "SET_REPLY", replyText: t.voice.cancelledNotice });
  }, [voiceScope, clearReviewReadout, stopAllMedia, showManualReview, task, t.voice.cancelledNotice]);

  // Backgrounding is not consent to upload. Discard any interrupted clip.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        const last = generation.current++;
        // A native picker may briefly background mobile browsers. Only carry the
        // one explicit selection permission across that interruption, not media.
        if (chosenClipGeneration.current === last) chosenClipGeneration.current = generation.current;
        stopAllMedia();
        if (heldReviewGeneration.current !== null) clearReviewReadout();
        dispatch({ type: "RESET_IDLE" });
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      stopAllMedia();
    };
  }, [stopAllMedia, clearReviewReadout]);

  const buildClarificationChoices = useCallback(
    (lang: Language): VoiceClarificationChoice[] => {
      const b = getTranslations(lang);
      return [
        {
          id: "paid_cash",
          label: b.voice.clarifyPaidCash,
          answers: { payment_status: "paid", purchase_status: "bought" },
          kind: "expense",
        },
        {
          id: "udhaar_credit",
          label: b.voice.clarifyCredit,
          answers: { payment_status: "credit", purchase_status: "delivered" },
          kind: "udhaar_sale",
        },
        {
          id: "planned",
          label: b.voice.clarifyPlanned,
          answers: { payment_status: "unpaid", purchase_status: "planned" },
          kind: "advance",
        },
      ];
    },
    [],
  );

  const speakReply = useCallback(
    async (text: string, _maskSensitive = false, langOverride?: Language) => {
      if (!voiceScope.live) return;
      const was = generation.current;
      // Stop capture before playback so mic never hears TTS
      captureRef.current?.cancel();
      const activeLang = langOverride ?? language;
      const activeT = langOverride ? getTranslations(langOverride) : t;
      const safeText = hideAmounts ? activeT.voice.maskedVoiceNotice : text;
      lastReplyRef.current = safeText;
      task.setCaption(safeText);
      if (session.silentMode || locked || hideAmounts) {
        dispatch({ type: "SET_REPLY", replyText: safeText });
        return;
      }
      dispatch({ type: "START_SPEAKING", replyText: safeText });
      const options = {
        language: activeLang,
        silentMode: session.silentMode,
        hideAmounts,
        locked,
        slowMode: session.slowVoice,
      };
      if (voiceConsentGranted) {
        await audioController.playServerTts(safeText, options);
      } else {
        // A guest's one-clip/mic choice is not approval to send reply text
        // to a speech provider. Keep this readout on-device or as a caption.
        audioController.speakText(safeText, { ...options, localOnly: true });
      }
      if (was === generation.current) dispatch({ type: "FINISH_SPEAKING" });
    },
    [hideAmounts, language, locked, session.silentMode, session.slowVoice, t, task, voiceConsentGranted, voiceScope],
  );

  const processTranscript = useCallback(
    async (rawTranscript: string) => {
      if (!voiceScope.live) return;
      const expectedReview = reviewGeneration.current;
      const cleaned = rawTranscript.trim();
      if (!cleaned) {
        dispatch({ type: "SET_ERROR", message: t.voice.statusError });
        return;
      }

      if (heldReviewGeneration.current !== null) clearReviewReadout();
      dispatch({ type: "SET_TRANSCRIPT", transcript: cleaned });
      dispatch({ type: "START_THINKING" });

      const activeDraftSnapshot = task.state.draft;
      const baseDraftRevisions = activeDraftSnapshot
        ? { ...activeDraftSnapshot.fieldRevisions }
        : undefined;

      const intent = interpretUtterance(cleaned, {
        language,
        hasActiveDraft: Boolean(activeDraftSnapshot),
        draftKind: activeDraftSnapshot?.kind,
      });

      switch (intent.type) {
        case "switch_language": {
          if (!resolveEnabledLanguage(intent.language, session.sliceFlags.ENABLE_BETA_LANGUAGES === true)) {
            // An inactive pack is not activated or claimed as the reply
            // language by recognizing a spoken request for it.
            dispatch({ type: "SET_REPLY", replyText: t.chooseLanguage });
            return;
          }
          session.selectLanguage(intent.language);
          const meta = LANGUAGE_META.find((m) => m.short === intent.language);
          const targetT = getTranslations(intent.language);
          const msg = interpolate(targetT.voice.languageSwitched, {
            language: meta?.nativeLabel ?? intent.language,
          });
          await speakReply(msg, false, intent.language);
          return;
        }

        case "help": {
          await speakReply(t.voice.helpPrompt, false);
          return;
        }

        case "repeat": {
          const msg = lastReplyRef.current || t.voice.helpPrompt;
          await speakReply(msg, hideAmounts);
          return;
        }

        case "stop_cancel": {
          showControlReview(cleaned, expectedReview, intent);
          return;
        }

        case "start_practice": {
          onStartPractice?.();
          await speakReply(t.practiceBannerTitle, false);
          return;
        }

        case "navigate": {
          task.navigate(intent.view);
          dispatch({ type: "RESET_IDLE" });
          return;
        }

        case "correction": {
          if (task.state.draft) {
            task.editDraft(
              {
                amountInr: intent.amountInr,
                ...(intent.item ? { item: intent.item } : {}),
              },
              { source: "voice", baseFieldRevisions: baseDraftRevisions },
            );
          } else {
            task.startDraft({
              kind: "expense",
              item: intent.item ?? "",
              amountInr: intent.amountInr,
              note: cleaned,
              voiceFilled: true,
            });
          }
          onOpenEntryModal?.();
          const msg = interpolate(t.voice.draftUpdated, { amount: intent.amountInr });
          await speakReply(msg, true);
          return;
        }

        case "confirm":
        case "review_required": {
          showManualReview(cleaned, expectedReview);
          return;
        }

        case "create_entry": {
          task.startDraft({
            kind: intent.kind,
            item: intent.item,
            amountInr: intent.amountInr,
            note: intent.note,
            voiceFilled: true,
          });
          onOpenEntryModal?.();
          const msg = interpolate(t.voice.draftStarted, { amount: intent.amountInr });
          await speakReply(msg, true);
          return;
        }

        case "complex_draft": {
          // A complex/uncertain transcript cannot replace a checked existing
          // entry through a second provider proposal.
          if (reviewedEntryRef.current) {
            showManualReview(cleaned, expectedReview);
            return;
          }
          if (!session.authToken || session.practiceMode) {
            dispatch({ type: "SET_ERROR", message: t.voice.fallbackRejectedNotice });
            return;
          }
          const request = beginDraftRequest();
          try {
            const res = await apiClient.draftAction(
              {
                transcript: cleaned,
                language_code: toBcp47Language(language) as "te-IN",
                business_category: activeBusinessCategory,
                practice_mode: false,
              },
              session.authToken,
              request.signal,
            );
            if (!request.isCurrent()) return;
            if (res.status === "needs_clarification") {
              const prompt =
                (language === "te"
                  ? res.clarification_question_te
                  : language === "hi"
                    ? res.clarification_question_hi
                    : res.clarification_question_en) || t.voice.clarifyPromptDefault;
              dispatch({
                type: "SET_CLARIFICATION",
                clarification: {
                  prompt,
                  transcript: cleaned,
                  choices: buildClarificationChoices(language),
                },
                replyText: prompt,
              });
              task.setCaption(prompt);
              return;
            }
            const rawDrafts = res.drafts ?? [];
            const check = validateServerDraftAgainstUtterance(rawDrafts, cleaned, language);
            if (!check.valid || rawDrafts.length === 0) {
              await speakReply(t.voice.fallbackRejectedNotice, false);
              return;
            }
            const normalized = normalizeServerDrafts(rawDrafts, cleaned);
            if (normalized.length === 0) {
              await speakReply(t.voice.fallbackRejectedNotice, false);
              return;
            }
            task.startDraftQueue(normalized, true);
            onOpenEntryModal?.();
            const msg =
              normalized.length > 1
                ? interpolate(t.voice.multiDraftReady, { count: normalized.length })
                : interpolate(t.voice.draftStarted, { amount: normalized[0]!.amountInr });
            await speakReply(msg, true);
            return;
          } catch {
            if (request.isCurrent()) dispatch({ type: "SET_ERROR", message: t.voice.fallbackRejectedNotice });
            return;
          } finally {
            request.finish();
          }
        }

        case "unknown": {
          await speakReply(t.voice.helpPrompt, false);
        }
      }
    },
    [
      activeBusinessCategory,
      beginDraftRequest,
      buildClarificationChoices,
      enabled,
      hideAmounts,
      language,
      onOpenEntryModal,
      onStartPractice,
      session,
      speakReply,
      stopAllMedia,
      t,
      task,
      voiceConsentWithdrawn,
      voiceScope,
      showManualReview,
      showControlReview,
      clearReviewReadout,
    ],
  );

  const resolveClarification = useCallback(
    async (choice: VoiceClarificationChoice) => {
      if (!voiceScope.live) return;
      const clar = state.clarification;
      if (!clar) return;
      dispatch({ type: "CLEAR_CLARIFICATION" });
      dispatch({ type: "START_THINKING" });

      if (session.authToken && !session.practiceMode) {
        const request = beginDraftRequest();
        try {
          const res = await apiClient.draftAction(
            {
              transcript: clar.transcript,
              language_code: toBcp47Language(language) as "te-IN",
              business_category: activeBusinessCategory,
              practice_mode: false,
              clarification_answers: choice.answers,
            },
            session.authToken,
            request.signal,
          );
          if (!request.isCurrent()) return;
          const rawDrafts = res.drafts ?? [];
          const normalized = normalizeServerDrafts(rawDrafts, clar.transcript);
          if (normalized.length > 0) {
            task.startDraftQueue(normalized, true);
            onOpenEntryModal?.();
            await speakReply(
              interpolate(t.voice.draftStarted, { amount: normalized[0]!.amountInr }),
              true,
            );
            return;
          }
        } catch {
          if (!request.isCurrent()) return;
          // Fall through to a local draft only if the unchanged sheet is still active.
        } finally {
          request.finish();
        }
      }

      task.startDraft({
        kind: choice.kind ?? "expense",
        item: "",
        amountInr: "",
        note: clar.transcript,
        voiceFilled: true,
      });
      onOpenEntryModal?.();
      dispatch({ type: "RESET_IDLE" });
    },
    [
      activeBusinessCategory,
      beginDraftRequest,
      enabled,
      hideAmounts,
      language,
      onOpenEntryModal,
      session.authToken,
      session.practiceMode,
      speakReply,
      state.clarification,
      t.voice.draftStarted,
      task,
      voiceConsentWithdrawn,
      voiceScope,
    ],
  );

  const transcribeAudio = useCallback(
    async (file: File | Blob) => {
      if (!voiceScope.live) return;
      const expectedReview = reviewGeneration.current;
      const hadReviewedEntry = reviewedEntryRef.current;
      const protectsReviewedEntry = () => hadReviewedEntry || reviewedEntryRef.current;
      if (heldReviewGeneration.current !== null) clearReviewReadout();
      captureRef.current?.cancel();
      audioController.stop(false);
      asrAbortRef.current?.abort();
      const controller = new AbortController();
      asrAbortRef.current = controller;
      const isCurrent = () => voiceScope.live && !controller.signal.aborted;
      const localIntent = (text: string) => interpretUtterance(text, { language, hasActiveDraft: Boolean(task.state.draft) });
      const isControl = (intent: VoiceIntent) =>
        intent.type === "confirm" || intent.type === "review_required" || intent.type === "stop_cancel";
      const isLocalEdit = (intent: VoiceIntent) => intent.type === "correction" || intent.type === "create_entry";

      // Snapshot active target & field revisions BEFORE network call so manual edits win!
      const targetSnapshot = voiceFields?.getActiveTarget() ?? null;
      const baseFieldRevisions = targetSnapshot ? { ...targetSnapshot.getFieldRevisions() } : {};
      const activeScreenId = targetSnapshot?.screenId ?? null;
      const fieldSchemaPayload = targetSnapshot
        ? Object.fromEntries(
            targetSnapshot.fields.map((f) => [
              f.name,
              { label: f.label, type: f.type, ...(f.enumValues ? { enum: f.enumValues } : {}) },
            ]),
          )
        : null;

      dispatch({ type: "OPEN_DOCK" });
      dispatch({ type: "START_TRANSCRIBING" });

      try {
        const form = new FormData();
        const filename =
          file instanceof File ? file.name : getAudioFilenameForMime(file.type || "audio/webm");
        form.append("file", file, filename);
        form.append("language_code", language);
        form.append("business_category", activeBusinessCategory);
        if (activeScreenId) {
          form.append("active_screen", activeScreenId);
        }
        if (fieldSchemaPayload) {
          form.append("field_schema", JSON.stringify(fieldSchemaPayload));
        }

        const vtRes = await apiClient.voiceTurn(
          form,
          session.authToken ?? undefined,
          controller.signal,
        );
        if (!isCurrent()) return;
        // Local control meaning always wins before any provider field/draft
        // projection, status-specific behaviour, or spoken response.
        const spoken = typeof vtRes.transcript === "string" ? vtRes.transcript : "";
        const intent = localIntent(spoken);
        if (isControl(intent) || vtRes.status === "cancel") {
          showControlReview(spoken, expectedReview, intent);
          return;
        }

        const fieldUpdates =
          vtRes.field_updates && typeof vtRes.field_updates === "object"
            ? (vtRes.field_updates as Record<string, unknown>)
            : {};
        const hasProjection = Object.keys(fieldUpdates).length > 0 ||
          (Array.isArray(vtRes.drafts) && vtRes.drafts.length > 0);
        if (protectsReviewedEntry() &&
            (hasProjection || (vtRes.status === "ready" && (isLocalEdit(intent) || intent.type === "complex_draft")))) {
          if (expectedReview !== reviewGeneration.current) {
            clearReviewReadout();
            return;
          }
          // On an already-reviewed entry only a current, local, explicit
          // correction/new draft intent can change the draft. Use the existing
          // deterministic draft-only path, never the provider's conflicting
          // amount, kind, fields, or spoken confirmation.
          if (vtRes.status === "ready" && isLocalEdit(intent)) {
            await processTranscript(spoken);
          } else {
            showManualReview(spoken, expectedReview);
          }
          return;
        }
        if (vtRes.transcript) {
          dispatch({ type: "SET_TRANSCRIPT", transcript: vtRes.transcript });
        }

        if (targetSnapshot && Object.keys(fieldUpdates).length > 0) {
          const { applied, skipped } = targetSnapshot.applyVoiceUpdates(
            fieldUpdates,
            baseFieldRevisions,
          );
          if (applied.length > 0) {
            const summary =
              skipped.length > 0
                ? t.voice.partialVoiceApplied
                : vtRes.spoken_confirmation || t.voice.fieldsUpdatedNotice;
            await speakReply(summary, true);
            return;
          }
          if (skipped.length > 0) {
            await speakReply(t.voice.manualEditKeptNotice, false);
            return;
          }
        }

        if (vtRes.status === "needs_clarification") {
          const prompt = vtRes.clarification_text || t.voice.clarifyPromptDefault;
          dispatch({
            type: "SET_CLARIFICATION",
            clarification: {
              prompt,
              transcript: vtRes.transcript || "",
              choices: buildClarificationChoices(language),
            },
            replyText: prompt,
          });
          task.setCaption(prompt);
          return;
        }

        const serverDrafts = normalizeServerDrafts(
          (vtRes.drafts ?? []) as Array<Record<string, unknown>>,
          vtRes.transcript || "",
        );
        if (serverDrafts.length > 0) {
          const currentDraft = task.state.draft;
          const userEditedWhileWaiting =
            currentDraft &&
            activeScreenId === "entry_sheet" &&
            Object.entries(baseFieldRevisions).some(
              ([k, rev]) => (currentDraft.fieldRevisions[k] ?? 0) > rev,
            );
          if (userEditedWhileWaiting) {
            await speakReply(t.voice.manualEditKeptNotice, false);
            return;
          }
          task.startDraftQueue(serverDrafts, true);
          onOpenEntryModal?.();
          const msg =
            serverDrafts.length > 1
              ? interpolate(t.voice.multiDraftReady, { count: serverDrafts.length })
              : vtRes.spoken_confirmation ||
                interpolate(t.voice.draftStarted, { amount: serverDrafts[0]!.amountInr });
          await speakReply(msg, true);
          return;
        }

        if (vtRes.transcript) {
          await processTranscript(vtRes.transcript);
          return;
        }
        dispatch({ type: "SET_ERROR", message: t.voice.statusError });
      } catch {
        if (!isCurrent()) return;
        // Fallback cleanly to legacy transcribeAudioFile + processTranscript
        try {
          const res = await apiClient.transcribeAudioFile(
            file,
            toBcp47Language(language),
            controller.signal,
            session.authToken ?? undefined,
          );
          if (!isCurrent()) return;
          if (res.fallback_required || !res.transcript) {
            dispatch({ type: "SET_ERROR", message: t.voice.micUnavailable });
            return;
          }
          // This legacy field is an explicit provider readback requirement:
          // missing, malformed, or true is not permission to edit a draft.
          if (res.requires_readback_confirmation !== false) {
            showManualReview(res.transcript, expectedReview);
            return;
          }
          const intent = localIntent(res.transcript);
          if (isControl(intent)) {
            showControlReview(res.transcript, expectedReview, intent);
            return;
          }
          if (protectsReviewedEntry()) {
            if (expectedReview !== reviewGeneration.current) {
              clearReviewReadout();
              return;
            }
            if (intent.type === "complex_draft") {
              showManualReview(res.transcript, expectedReview);
              return;
            }
          }
          await processTranscript(res.transcript);
        } catch {
          if (isCurrent()) {
            dispatch({ type: "SET_ERROR", message: t.voice.statusError });
          }
        }
      } finally {
        if (asrAbortRef.current === controller) {
          asrAbortRef.current = null;
        }
      }
    },
    [
      activeBusinessCategory,
      buildClarificationChoices,
      language,
      enabled,
      hideAmounts,
      voiceConsentWithdrawn,
      onOpenEntryModal,
      processTranscript,
      session.authToken,
      speakReply,
      t,
      task,
      voiceFields,
      voiceScope,
      showManualReview,
      showControlReview,
      clearReviewReadout,
    ],
  );

  const stopAndTranscribe = useCallback(async () => {
    if (!voiceScope.live) return;
    const was = generation.current;
    const blob = await captureRef.current?.stop();
    if (was !== generation.current) return;
    if (!blob) {
      dispatch({ type: "RESET_IDLE" });
      return;
    }
    await transcribeAudio(blob);
  }, [voiceScope, transcribeAudio]);

  stopAndTranscribeRef.current = stopAndTranscribe;

  const requestClipSelection = useCallback(() => {
    if((import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" || import.meta.env.VITE_RENDER_AUTH_TEST === "true")) return false;
    if (explainWithdrawnConsent() || !voiceScope.live || !state.open) return false;
    // This user action permits one selected file, not microphone use or a lasting account grant.
    chosenClipGeneration.current = generation.current;
    return true;
  }, [voiceScope, state.open, explainWithdrawnConsent]);

  const uploadAudioClip = useCallback(async (file: File | Blob) => {
    if (!voiceScope.live || chosenClipGeneration.current !== generation.current) return;
    chosenClipGeneration.current = null;
    await transcribeAudio(file);
  }, [voiceScope, transcribeAudio]);

  const allowMicAndStart = useCallback(async () => {
    if((import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" || import.meta.env.VITE_RENDER_AUTH_TEST === "true")) return;
    if (explainWithdrawnConsent() || !voiceScope.live) return;
    const was = generation.current;
    consentGivenRef.current = true;
    audioController.stop(false);

    // Browser microphone permission does not grant permission to send audio to a provider.
    if (!captureRef.current?.isSupported()) {
      dispatch({ type: "SET_ERROR", message: t.voice.micUnavailable });
      return;
    }

    try {
      await captureRef.current.start({
        maxDurationMs: DEFAULT_MAX_RECORDING_MS,
        onInterrupted: () => { generation.current++; dispatch({ type: "RESET_IDLE" }); },
        onLevel: (level) => dispatch({ type: "SET_AUDIO_LEVEL", level }),
        onElapsedMs: (elapsedMs) => dispatch({ type: "SET_ELAPSED_MS", elapsedMs }),
        onAutoStop: () => {
          void stopAndTranscribeRef.current();
        },
      });
      if (was === generation.current) dispatch({ type: "START_LISTENING" });
    } catch (error) {
      if (was !== generation.current || (error instanceof Error && error.name === "AbortError")) return;
      if (error instanceof Error && error.message === "MIC_BUSY") return;
      dispatch({ type: "SET_ERROR", message: t.voice.micDenied, micDenied: true });
    }
  }, [
    voiceScope,
    explainWithdrawnConsent,
    t.voice.micDenied,
    t.voice.micUnavailable,
  ]);

  const requestMicPermissionAndStart = useCallback(() => {
    if((import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" || import.meta.env.VITE_RENDER_AUTH_TEST === "true")) return;
    if (explainWithdrawnConsent() || !voiceScope.live) return;
    // Barge-in: tapping Speak immediately stops ongoing AI speech!
    audioController.stop(false);
    if (!consentGivenRef.current) {
      dispatch({ type: "REQUEST_CONSENT" });
      return;
    }
    void allowMicAndStart();
  }, [voiceScope, allowMicAndStart, explainWithdrawnConsent]);

  const openDock = useCallback(() => {
    if (explainWithdrawnConsent() || !voiceScope.live) return;
    audioController.stop(false);
    dispatch({ type: "OPEN_DOCK" });
    if (!consentGivenRef.current) {
      dispatch({ type: "REQUEST_CONSENT" });
    }
  }, [voiceScope, explainWithdrawnConsent]);

  const closeDock = useCallback(() => {
    generation.current++;
    heldReviewGeneration.current = null;
    chosenClipGeneration.current = null;
    stopAllMedia();
    dispatch({ type: "CLOSE_DOCK" });
  }, [stopAllMedia]);

  const cancelActiveTurn = useCallback(() => {
    generation.current++;
    if (heldReviewGeneration.current !== null) clearReviewReadout();
    chosenClipGeneration.current = null;
    stopAllMedia();
    dispatch({ type: "RESET_IDLE" });
  }, [stopAllMedia, clearReviewReadout]);

  return (
    <VoiceContext.Provider
      value={{
        state,
        openDock,
        closeDock,
        requestMicPermissionAndStart,
        allowMicAndStart,
        stopAndTranscribe,
        stopAudioPlayback,
        requestClipSelection,
        uploadAudioClip,
        processTranscript,
        resolveClarification,
        cancelActiveTurn,
      }}
    >
      {children}
    </VoiceContext.Provider>
  );
}

export function useVoice(): VoiceContextValue {
  const ctx = useContext(VoiceContext);
  if (!ctx) {
    throw new Error("useVoice must be used inside VoiceProvider");
  }
  return ctx;
}
