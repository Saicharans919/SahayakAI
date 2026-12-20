import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  type ReactNode,
} from "react";

import { apiClient, type DomainPackConfig } from "../api/client";
import { useSession } from "../app/SessionProvider";
import { useTask } from "../app/TaskProvider";
import type { EntryKind, QueuedEntryDraft } from "../app/taskReducer";
import { getTranslations, LANGUAGE_META, toBcp47Language, type Language } from "../i18n";
import { interpolate } from "../i18n/localize";
import { audioController } from "./audioController";
import {
  createVoiceCaptureController,
  DEFAULT_MAX_RECORDING_MS,
  getAudioFilenameForMime,
  type VoiceCaptureController,
} from "./capture";
import { interpretUtterance, validateServerDraftAgainstUtterance } from "./interpret";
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
  const voiceConsentWithdrawn = voiceConsentRows.some((c) => c.status !== "granted") ||
    (Boolean(session.authToken) && !voiceConsentRows.some((c) => c.status === "granted"));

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
    if (!enabled || hideAmounts || voiceConsentWithdrawn) {
      stopAllMedia();
      lastReplyRef.current = "";
      audioController.stop(true);
      dispatch({ type: "PRIVACY_LOCK_RESET" });
    }
    return () => { generation.current++; stopAllMedia(); };
  }, [enabled, hideAmounts, voiceConsentWithdrawn, stopAllMedia]);

  // Backgrounding is not consent to upload. Discard any interrupted clip.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        const last = generation.current++;
        // A native picker may briefly background mobile browsers. Only carry the
        // one explicit selection permission across that interruption, not media.
        if (chosenClipGeneration.current === last) chosenClipGeneration.current = generation.current;
        stopAllMedia();
        dispatch({ type: "RESET_IDLE" });
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      stopAllMedia();
    };
  }, [stopAllMedia]);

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
      await audioController.playServerTts(safeText, {
        language: activeLang,
        silentMode: session.silentMode,
        hideAmounts,
        locked,
        slowMode: session.slowVoice,
      });
      if (was === generation.current) dispatch({ type: "FINISH_SPEAKING" });
    },
    [hideAmounts, language, locked, session.silentMode, session.slowVoice, t, task],
  );

  const processTranscript = useCallback(
    async (rawTranscript: string) => {
      if (!enabled || hideAmounts || voiceConsentWithdrawn) return;
      const started = generation.current;
      const cleaned = rawTranscript.trim();
      if (!cleaned) {
        dispatch({ type: "SET_ERROR", message: t.voice.statusError });
        return;
      }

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
          stopAllMedia();
          dispatch({ type: "CLEAR_CLARIFICATION" });
          task.dispatch({ type: "INVALIDATE_PREVIEW" });
          await speakReply(t.voice.cancelledNotice, false);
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

        case "confirm": {
          if (!task.state.draft) {
            await speakReply(t.voice.helpPrompt, false);
            return;
          }
          onOpenEntryModal?.();
          await speakReply(t.voice.confirmingNotice, false);
          if (started !== generation.current) return;
          const invoked = await task.invokeConfirmHandler();
          if (started === generation.current && !invoked) {
            dispatch({ type: "SET_REPLY", replyText: t.voice.previewNotReady });
          }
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
    ],
  );

  const resolveClarification = useCallback(
    async (choice: VoiceClarificationChoice) => {
      if (!enabled || hideAmounts || voiceConsentWithdrawn) return;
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
    ],
  );

  const transcribeAudio = useCallback(
    async (file: File | Blob) => {
      if (!enabled || hideAmounts) return;
      if (voiceConsentWithdrawn) { dispatch({ type: "SET_ERROR", message: t.voice.consentWithdrawnNotice }); return; }
      captureRef.current?.cancel();
      audioController.stop(false);
      asrAbortRef.current?.abort();
      const controller = new AbortController();
      asrAbortRef.current = controller;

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
        if (controller.signal.aborted) return;

        if (vtRes.transcript) {
          dispatch({ type: "SET_TRANSCRIPT", transcript: vtRes.transcript });
        }

        if (vtRes.status === "cancel") {
          task.dispatch({ type: "INVALIDATE_PREVIEW" });
          await speakReply(vtRes.spoken_confirmation || t.voice.cancelledNotice, false);
          return;
        }

        const fieldUpdates =
          vtRes.field_updates && typeof vtRes.field_updates === "object"
            ? (vtRes.field_updates as Record<string, unknown>)
            : {};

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
        if (controller.signal.aborted) return;
        // Fallback cleanly to legacy transcribeAudioFile + processTranscript
        try {
          const res = await apiClient.transcribeAudioFile(
            file,
            toBcp47Language(language),
            controller.signal,
            session.authToken ?? undefined,
          );
          if (controller.signal.aborted) return;
          if (res.fallback_required || !res.transcript) {
            dispatch({ type: "SET_ERROR", message: t.voice.micUnavailable });
            return;
          }
          await processTranscript(res.transcript);
        } catch {
          if (!controller.signal.aborted) {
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
    ],
  );

  const stopAndTranscribe = useCallback(async () => {
    if (!enabled) return;
    const was = generation.current;
    const blob = await captureRef.current?.stop();
    if (was !== generation.current) return;
    if (!blob) {
      dispatch({ type: "RESET_IDLE" });
      return;
    }
    await transcribeAudio(blob);
  }, [enabled, transcribeAudio]);

  stopAndTranscribeRef.current = stopAndTranscribe;

  const requestClipSelection = useCallback(() => {
    if (!enabled || hideAmounts || !state.open) return false;
    if (voiceConsentWithdrawn) {
      dispatch({ type: "SET_ERROR", message: t.voice.consentWithdrawnNotice });
      return false;
    }
    // This user action permits one selected file, not microphone use or a lasting account grant.
    chosenClipGeneration.current = generation.current;
    return true;
  }, [enabled, hideAmounts, state.open, t.voice.consentWithdrawnNotice, voiceConsentWithdrawn]);

  const uploadAudioClip = useCallback(async (file: File | Blob) => {
    if (chosenClipGeneration.current !== generation.current) return;
    chosenClipGeneration.current = null;
    await transcribeAudio(file);
  }, [transcribeAudio]);

  const allowMicAndStart = useCallback(async () => {
    if (!enabled) return;
    const was = generation.current;
    if (voiceConsentWithdrawn) {
      dispatch({ type: "SET_ERROR", message: t.voice.consentWithdrawnNotice });
      return;
    }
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
    enabled,
    session.authToken,
    session.phase,
    t.voice.consentWithdrawnNotice,
    t.voice.micDenied,
    t.voice.micUnavailable,
    voiceConsentWithdrawn,
  ]);

  const requestMicPermissionAndStart = useCallback(() => {
    if (!enabled) return;
    // Barge-in: tapping Speak immediately stops ongoing AI speech!
    audioController.stop(false);
    if (!consentGivenRef.current) {
      dispatch({ type: "REQUEST_CONSENT" });
      return;
    }
    void allowMicAndStart();
  }, [enabled, allowMicAndStart]);

  const openDock = useCallback(() => {
    if (!enabled) return;
    audioController.stop(false);
    dispatch({ type: "OPEN_DOCK" });
    if (!consentGivenRef.current) {
      dispatch({ type: "REQUEST_CONSENT" });
    }
  }, [enabled]);

  const closeDock = useCallback(() => {
    generation.current++;
    stopAllMedia();
    dispatch({ type: "CLOSE_DOCK" });
  }, [stopAllMedia]);

  const cancelActiveTurn = useCallback(() => {
    generation.current++;
    stopAllMedia();
    dispatch({ type: "RESET_IDLE" });
  }, [stopAllMedia]);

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
