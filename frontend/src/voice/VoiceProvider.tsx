import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
  type ReactNode,
} from "react";

import { apiClient, type DomainPackConfig } from "../api/client";
import { useSession } from "../app/SessionProvider";
import { useTask } from "../app/TaskProvider";
import type { EntryKind } from "../app/taskReducer";
import { getTranslations, LANGUAGE_META, toBcp47Language, type Language } from "../i18n";
import { interpolate } from "../i18n/localize";
import { createVoiceCaptureController, type VoiceCaptureController } from "./capture";
import { interpretUtterance, validateServerDraftAgainstUtterance } from "./interpret";
import { createVoicePlaybackController, type VoicePlaybackController } from "./playback";
import { INITIAL_VOICE_TURN_STATE, voiceTurnReducer, type VoiceTurnState } from "./turnReducer";

interface VoiceContextValue {
  state: VoiceTurnState;
  openDock: () => void;
  closeDock: () => void;
  requestMicPermissionAndStart: () => void;
  allowMicAndStart: () => Promise<void>;
  stopAndTranscribe: () => Promise<void>;
  uploadAudioClip: (file: File | Blob) => Promise<void>;
  processTranscript: (transcript: string) => Promise<void>;
  cancelActiveTurn: () => void;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

interface VoiceProviderProps {
  children: ReactNode;
  activeBusinessCategory?: DomainPackConfig["business_category"];
  onOpenEntryModal?: () => void;
  onStartPractice?: () => void;
}

export function VoiceProvider({
  children,
  activeBusinessCategory = "food",
  onOpenEntryModal,
  onStartPractice,
}: VoiceProviderProps) {
  const session = useSession();
  const task = useTask();
  const language = session.effectiveLanguage;
  const t = getTranslations(language);
  const locked = session.phase === "locked";
  const hideAmounts = session.hideAmounts || locked;

  const [state, dispatch] = useReducer(voiceTurnReducer, INITIAL_VOICE_TURN_STATE);

  const captureRef = useRef<VoiceCaptureController | null>(null);
  const playbackRef = useRef<VoicePlaybackController | null>(null);
  const consentGivenRef = useRef(false);
  const lastReplyRef = useRef("");
  const asrAbortRef = useRef<AbortController | null>(null);

  if (!captureRef.current) {
    captureRef.current = createVoiceCaptureController();
  }
  if (!playbackRef.current) {
    playbackRef.current = createVoicePlaybackController();
  }

  const stopAllMedia = useCallback(() => {
    asrAbortRef.current?.abort();
    asrAbortRef.current = null;
    captureRef.current?.cancel();
    playbackRef.current?.stop();
  }, []);

  // Release mic & TTS on privacy lock
  useEffect(() => {
    if (locked) {
      stopAllMedia();
      lastReplyRef.current = "";
      dispatch({ type: "PRIVACY_LOCK_RESET" });
    }
  }, [locked, stopAllMedia]);

  // Release mic tracks cleanly when app is backgrounded or unmounted
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden && captureRef.current?.isCapturing()) {
        captureRef.current.cancel();
        dispatch({ type: "RESET_IDLE" });
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      stopAllMedia();
    };
  }, [stopAllMedia]);

  const speakReply = useCallback(
    async (text: string, maskSensitive = false, langOverride?: Language) => {
      // Pause capture before playback so mic never picks up TTS audio
      captureRef.current?.cancel();
      const activeLang = langOverride ?? language;
      const activeT = langOverride ? getTranslations(langOverride) : t;
      const safeText = hideAmounts && maskSensitive ? activeT.voice.maskedVoiceNotice : text;
      lastReplyRef.current = safeText;
      task.setCaption(safeText);
      if (session.silentMode || locked) {
        dispatch({ type: "SET_REPLY", replyText: safeText });
        return;
      }
      dispatch({ type: "START_SPEAKING", replyText: safeText });
      await playbackRef.current?.speak(safeText, {
        language: activeLang,
        silentMode: session.silentMode,
        hideAmounts,
        locked,
        slowMode: false,
      });
      dispatch({ type: "FINISH_SPEAKING" });
    },
    [hideAmounts, language, locked, session.silentMode, t, task],
  );

  const processTranscript = useCallback(
    async (rawTranscript: string) => {
      const cleaned = rawTranscript.trim();
      if (!cleaned) {
        dispatch({ type: "SET_ERROR", message: t.voice.statusError });
        return;
      }

      dispatch({ type: "SET_TRANSCRIPT", transcript: cleaned });
      dispatch({ type: "START_THINKING" });

      const intent = interpretUtterance(cleaned, {
        language,
        hasActiveDraft: Boolean(task.state.draft),
        draftKind: task.state.draft?.kind,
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
            task.editDraft({
              amountInr: intent.amountInr,
              ...(intent.item ? { item: intent.item } : {}),
            });
          } else {
            task.startDraft({
              kind: "expense",
              item: intent.item ?? "",
              amountInr: intent.amountInr,
              note: cleaned,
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
          const invoked = await task.invokeConfirmHandler();
          if (!invoked) {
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
          try {
            const res = await apiClient.draftAction(
              {
                transcript: cleaned,
                language_code: toBcp47Language(language) as "te-IN",
                business_category: activeBusinessCategory,
                practice_mode: false,
              },
              session.authToken,
            );
            const drafts = res.drafts ?? [];
            const check = validateServerDraftAgainstUtterance(drafts, cleaned, language);
            if (!check.valid || drafts.length === 0) {
              await speakReply(t.voice.fallbackRejectedNotice, false);
              return;
            }
            const first = drafts[0]!;
            const rawKind = String(first.action_type ?? "expense");
            const allowed: EntryKind[] = ["expense", "sale", "advance", "owner_draw", "udhaar_sale"];
            const kind: EntryKind = allowed.includes(rawKind as EntryKind)
              ? (rawKind as EntryKind)
              : "expense";
            const amount = String(first.amount_inr ?? "").replace(/\.00$/, "");
            const note = String(first.note ?? cleaned);
            const firstItems = Array.isArray(first.items) ? first.items : [];
            const itemName =
              typeof (firstItems[0] as Record<string, unknown> | undefined)?.item === "string"
                ? String((firstItems[0] as Record<string, unknown>).item)
                : "";

            task.startDraft({
              kind,
              item: itemName,
              amountInr: amount,
              note,
            });
            onOpenEntryModal?.();
            await speakReply(interpolate(t.voice.draftStarted, { amount }), true);
            return;
          } catch {
            dispatch({ type: "SET_ERROR", message: t.voice.fallbackRejectedNotice });
            return;
          }
        }

        case "unknown": {
          await speakReply(t.voice.helpPrompt, false);
        }
      }
    },
    [
      activeBusinessCategory,
      hideAmounts,
      language,
      onOpenEntryModal,
      onStartPractice,
      session,
      speakReply,
      stopAllMedia,
      t,
      task,
    ],
  );

  const allowMicAndStart = useCallback(async () => {
    if (locked) return;
    consentGivenRef.current = true;
    playbackRef.current?.stop();

    if (session.authToken && session.phase === "authenticated") {
      void apiClient
        .updateConsent(
          { purpose: "voice_transcription", action: "grant", policy_version: "2025-11-13" },
          session.authToken,
        )
        .catch(() => {});
    }

    if (!captureRef.current?.isSupported()) {
      dispatch({ type: "SET_ERROR", message: t.voice.micUnavailable });
      return;
    }

    try {
      await captureRef.current.start();
      dispatch({ type: "START_LISTENING" });
    } catch {
      dispatch({ type: "SET_ERROR", message: t.voice.micDenied });
    }
  }, [locked, session.authToken, session.phase, t.voice.micDenied, t.voice.micUnavailable]);

  const requestMicPermissionAndStart = useCallback(() => {
    if (locked) return;
    playbackRef.current?.stop();
    if (!consentGivenRef.current) {
      dispatch({ type: "REQUEST_CONSENT" });
      return;
    }
    void allowMicAndStart();
  }, [locked, allowMicAndStart]);

  const uploadAudioClip = useCallback(
    async (file: File | Blob) => {
      if (locked) return;
      captureRef.current?.cancel();
      playbackRef.current?.stop();
      asrAbortRef.current?.abort();
      const controller = new AbortController();
      asrAbortRef.current = controller;

      dispatch({ type: "OPEN_DOCK" });
      dispatch({ type: "START_TRANSCRIBING" });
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
      } finally {
        if (asrAbortRef.current === controller) {
          asrAbortRef.current = null;
        }
      }
    },
    [language, locked, processTranscript, session.authToken, t.voice.micUnavailable, t.voice.statusError],
  );

  const stopAndTranscribe = useCallback(async () => {
    const blob = await captureRef.current?.stop();
    if (!blob) {
      dispatch({ type: "RESET_IDLE" });
      return;
    }
    await uploadAudioClip(blob);
  }, [uploadAudioClip]);

  const openDock = useCallback(() => {
    if (locked) return;
    dispatch({ type: "OPEN_DOCK" });
    if (!consentGivenRef.current) {
      dispatch({ type: "REQUEST_CONSENT" });
    }
  }, [locked]);

  const closeDock = useCallback(() => {
    stopAllMedia();
    dispatch({ type: "CLOSE_DOCK" });
  }, [stopAllMedia]);

  const cancelActiveTurn = useCallback(() => {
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
        uploadAudioClip,
        processTranscript,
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
