import { Keyboard, Mic, ShieldCheck, Square, Upload, Volume2, X } from "lucide-react";

import { useSession } from "../app/SessionProvider";
import { getTranslations } from "../i18n";
import { useVoice } from "./VoiceProvider";

interface VoiceDockProps {
  onUseKeypad?: () => void;
}

export function VoiceDock({ onUseKeypad }: VoiceDockProps) {
  const session = useSession();
  const voice = useVoice();
  const t = getTranslations(session.effectiveLanguage);
  const { state } = voice;

  if (!state.open || session.phase === "locked") {
    return null;
  }

  const phaseLabel = (() => {
    switch (state.phase) {
      case "consent_needed":
        return t.voice.statusConsent;
      case "listening":
        return t.voice.statusListening;
      case "transcribing":
        return t.voice.statusTranscribing;
      case "thinking":
        return t.voice.statusThinking;
      case "speaking":
        return t.voice.statusSpeaking;
      case "error":
        return t.voice.statusError;
      default:
        return t.voice.statusIdle;
    }
  })();

  return (
    <section
      data-testid="voice-dock"
      role="dialog"
      aria-label={t.voice.dockTitle}
      className="fixed bottom-[76px] left-1/2 z-[60] w-[calc(100%-1rem)] max-w-[424px] -translate-x-1/2 space-y-2 rounded-3xl border-2 border-primary bg-surfaceRaised p-3 text-ink shadow-xl"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
              state.phase === "listening"
                ? "bg-danger text-primaryInk"
                : "bg-primarySoft text-primary"
            }`}
          >
            {state.phase === "speaking" ? (
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Mic className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold text-ink">{t.voice.dockTitle}</h2>
            <p
              data-testid="voice-dock-phase"
              className="truncate text-xs font-semibold text-inkMuted"
            >
              {phaseLabel}
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="voice-dock-close"
          onClick={voice.closeDock}
          aria-label={t.voice.closeDock}
          className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full border border-borderSubtle bg-surfaceSubtle text-ink"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Explicit Mic Permission Explainer BEFORE getUserMedia */}
      {state.phase === "consent_needed" && (
        <div
          data-testid="voice-permission-explainer"
          className="space-y-3 rounded-2xl border border-accent bg-practiceBg p-3.5 text-sm text-practiceInk"
        >
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-bold">{t.voice.permissionTitle}</p>
              <p className="text-xs font-medium">{t.voice.permissionBody}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              data-testid="voice-permission-allow"
              onClick={() => void voice.allowMicAndStart()}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-bold text-primaryInk"
            >
              <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.voice.permissionAllowBtn}</span>
            </button>
            <button
              type="button"
              data-testid="voice-permission-cancel"
              onClick={voice.closeDock}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-borderSubtle bg-surfaceRaised px-3.5 py-2 text-sm font-semibold text-ink"
            >
              {t.voice.permissionCancelBtn}
            </button>
          </div>
        </div>
      )}

      {/* Transcript & Reply readouts */}
      {state.transcript && (
        <div
          data-testid="voice-transcript-box"
          className="rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2 text-sm"
        >
          <span className="block text-xs font-semibold text-inkMuted">{t.voice.youSaidLabel}</span>
          <span className="font-bold text-ink">{state.transcript}</span>
        </div>
      )}

      {state.replyText && (
        <div
          data-testid="voice-reply-box"
          role="status"
          className="rounded-xl border border-primary bg-primarySoft px-3 py-2 text-sm font-semibold text-primary"
        >
          {session.hideAmounts ? t.voice.maskedVoiceNotice : state.replyText}
        </div>
      )}

      {state.errorMessage && (
        <div
          role="alert"
          data-testid="voice-error-box"
          className="rounded-xl border border-danger bg-dangerSoft px-3 py-2 text-sm font-semibold text-dangerInk"
        >
          {state.errorMessage}
        </div>
      )}

      {/* Primary Mic Controls */}
      {state.phase !== "consent_needed" && (
        <div className="flex flex-wrap items-center gap-2">
          {state.phase === "listening" ? (
            <button
              type="button"
              data-testid="voice-stop-btn"
              onClick={() => void voice.stopAndTranscribe()}
              className="inline-flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-2xl bg-danger px-4 py-3 text-base font-bold text-primaryInk"
            >
              <Square className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t.voice.tapToStop}</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="voice-listen-btn"
              disabled={state.phase === "transcribing" || state.phase === "thinking"}
              onClick={() => voice.requestMicPermissionAndStart()}
              className="inline-flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk disabled:opacity-50"
            >
              <Mic className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t.voice.tapToSpeak}</span>
            </button>
          )}

          <label className="inline-flex min-h-[56px] cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-3 text-sm font-bold text-ink">
            <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.voice.uploadClipBtn}</span>
            <input
              type="file"
              accept="audio/*"
              data-testid="voice-dock-upload"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void voice.uploadAudioClip(file);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      )}

      {onUseKeypad && (
        <button
          type="button"
          data-testid="voice-keypad-fallback"
          onClick={() => {
            voice.closeDock();
            onUseKeypad();
          }}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2 text-sm font-semibold text-ink hover:border-primary"
        >
          <Keyboard className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.voice.useKeypadFallback}</span>
        </button>
      )}
    </section>
  );
}
