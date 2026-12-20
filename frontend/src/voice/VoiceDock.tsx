import { Keyboard, Loader2, Mic, ShieldCheck, Square, Upload, Volume2, VolumeX, X } from "lucide-react";
import { useRef } from "react";

import { useSession } from "../app/SessionProvider";
import { getTranslations } from "../i18n";
import { useAudioState } from "./audioController";
import { DEFAULT_MAX_RECORDING_MS } from "./capture";
import { useVoice } from "./VoiceProvider";

const voiceChoice = {
  en: ["Use your voice for this entry?", "If you choose a recording, it is sent for transcription. Uploading does not turn on the microphone.", "Allow and upload"],
  te: ["ఈ నమోదు కోసం మాట్లాడాలా?", "మీరు ఎంచుకున్న రికార్డింగ్‌ను మాటలు గుర్తించడానికి పంపుతాం. అప్‌లోడ్ చేస్తే మైక్ ఆన్ కాదు.", "అనుమతించి అప్‌లోడ్ చేయండి"],
  hi: ["इस एंट्री के लिए आवाज़ इस्तेमाल करें?", "चुनी हुई रिकॉर्डिंग को लिखने के लिए भेजा जाएगा। अपलोड करने पर माइक चालू नहीं होगा।", "अनुमति दें और अपलोड करें"],
  kn: ["ಈ ದಾಖಲೆಗೆ ಧ್ವನಿ ಬಳಸಬೇಕೆ?", "ಆಯ್ದ ರೆಕಾರ್ಡಿಂಗ್ ಅನ್ನು ಪಠ್ಯಕ್ಕೆ ಪರಿವರ್ತಿಸಲು ಕಳುಹಿಸಲಾಗುತ್ತದೆ. ಅಪ್‌ಲೋಡ್ ಮಾಡಿದರೆ ಮೈಕ್ ಆನ್ ಆಗುವುದಿಲ್ಲ.", "ಅನುಮತಿಸಿ ಮತ್ತು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ"],
  ta: ["இந்தப் பதிவுக்கு குரலைப் பயன்படுத்தவா?", "தேர்ந்தெடுத்த ஒலிப்பதிவு எழுத்தாக மாற்ற அனுப்பப்படும். பதிவேற்றும்போது மைக் இயங்காது.", "அனுமதித்துப் பதிவேற்றவும்"],
  ml: ["ഈ എൻട്രിക്ക് ശബ്ദം ഉപയോഗിക്കണോ?", "തിരഞ്ഞെടുത്ത റെക്കോർഡിങ് എഴുത്താക്കി മാറ്റാൻ അയയ്ക്കും. അപ്‌ലോഡ് ചെയ്യുമ്പോൾ മൈക്ക് ഓണാകില്ല.", "അനുവദിച്ച് അപ്‌ലോഡ് ചെയ്യുക"],
} as const;

interface VoiceDockProps {
  onUseKeypad?: () => void;
  modalOpen?: boolean;
}

function formatTimer(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const secs = String(totalSec % 60).padStart(2, "0");
  const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
  return `${mins}:${secs}`;
}

export function VoiceDock({ onUseKeypad, modalOpen = false }: VoiceDockProps) {
  const session = useSession();
  const voice = useVoice();
  const audioState = useAudioState();
  const t = getTranslations(session.effectiveLanguage);
  const { state } = voice;
  const fileInput = useRef<HTMLInputElement>(null);
  const [voiceTitle, uploadDisclosure, allowUpload] = voiceChoice[session.effectiveLanguage];
  const chooseFile = () => {
    if (voice.requestClipSelection()) fileInput.current?.click();
  };

  if (!state.open || session.phase === "locked") {
    return null;
  }

  const isSpeaking = !session.hideAmounts && (audioState.isPlaying || state.phase === "speaking");
  const isBusy = state.phase === "transcribing" || state.phase === "thinking";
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
        return session.hideAmounts ? t.voice.statusIdle : t.voice.statusSpeaking;
      case "error":
        return t.voice.statusError;
      default:
        return t.voice.statusIdle;
    }
  })();

  const levelPct = Math.max(8, Math.round(state.audioLevel * 100));

  return (
    <section
      data-testid="voice-dock"
      role="dialog"
      aria-label={t.voice.dockTitle}
      className={`fixed left-1/2 z-[60] w-[calc(100%-1rem)] max-w-[440px] -translate-x-1/2 overflow-y-auto rounded-3xl border-2 border-voiceAccent bg-surfaceRaised text-ink shadow-xl lg:bottom-6 lg:left-auto lg:right-6 lg:max-h-[80dvh] lg:translate-x-0 lg:space-y-2.5 lg:p-4 ${
        modalOpen
          ? "bottom-2 max-h-[calc(40dvh-12px)] space-y-2 p-3"
          : "bottom-[80px] max-h-[calc(100dvh-152px)] space-y-2.5 p-4"
      }`}
    >
      <input
        ref={fileInput}
        type="file"
        accept="audio/*"
        data-testid="voice-dock-upload"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void voice.uploadAudioClip(file);
        }}
      />
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
              state.phase === "listening"
                ? "bg-danger text-dangerSolidInk"
                : isSpeaking
                  ? "bg-primarySoft text-primary"
                  : "bg-voiceAccent text-voiceAccentInk"
            }`}
          >
            {isSpeaking ? (
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            ) : isBusy ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <Mic className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-base font-extrabold text-ink">{t.voice.dockTitle}</h2>
            <p
              data-testid="voice-dock-phase"
              aria-live="polite"
              className="truncate text-sm font-semibold text-inkMuted"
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
          className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-full border border-borderStrong bg-surfaceSubtle text-ink"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Live Web Audio Level Meter + 30s Safety Timer */}
      {state.phase === "listening" && (
        <div className="space-y-1.5 rounded-2xl border border-danger bg-dangerSoft px-3.5 py-2.5">
          <div className="flex items-center justify-between text-sm font-bold text-dangerInk">
            <span>{t.voice.statusListening}</span>
            <span className="tabular-nums">
              {formatTimer(state.elapsedMs)} / {formatTimer(DEFAULT_MAX_RECORDING_MS)}
            </span>
          </div>
          <div
            className="h-2.5 w-full overflow-hidden rounded-full bg-surfaceRaised"
            role="meter"
            aria-label={t.voice.micLevelLabel}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={levelPct}
          >
            <div
              className="h-full rounded-full bg-danger transition-all duration-100"
              style={{ width: `${levelPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Explicit Mic Permission Explainer BEFORE getUserMedia */}
      {state.phase === "consent_needed" && (
        <div
          data-testid="voice-permission-explainer"
          className="space-y-3 rounded-2xl border border-accent bg-practiceBg p-3.5 text-sm text-practiceInk"
        >
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-base font-bold">{voiceTitle}</p>
              <p className="text-sm font-medium">{t.voice.permissionBody}</p>
              <p className="text-sm font-medium">{uploadDisclosure}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="voice-permission-allow"
              onClick={() => void voice.allowMicAndStart()}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-voiceAccent px-3.5 py-2 text-sm font-bold text-voiceAccentInk hover:bg-voiceAccentHover"
            >
              <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.voice.permissionAllowBtn}</span>
            </button>
            <button
              type="button"
              data-testid="voice-consent-upload"
              onClick={chooseFile}
              className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-borderStrong bg-surfaceRaised px-3.5 py-2 text-sm font-bold text-ink"
            >
              <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{allowUpload}</span>
            </button>
            <button
              type="button"
              data-testid="voice-permission-cancel"
              onClick={voice.closeDock}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-borderStrong bg-surfaceRaised px-3.5 py-2 text-sm font-bold text-ink"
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
          className="rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2.5 text-sm"
        >
          <span className="block text-sm font-semibold text-inkMuted">{t.voice.youSaidLabel}</span>
          <span className="font-bold text-ink">{session.hideAmounts ? t.voice.maskedVoiceNotice : state.transcript}</span>
        </div>
      )}

      {state.replyText && (
        <div
          data-testid="voice-reply-box"
          role="status"
          aria-live="polite"
          className="rounded-xl border border-primary bg-primarySoft px-3.5 py-2.5 text-sm font-semibold text-primary"
        >
          {session.hideAmounts ? t.voice.maskedVoiceNotice : state.replyText}
        </div>
      )}

      {/* Interactive Clarification Choices */}
      {!session.hideAmounts && state.clarification && (
        <div
          data-testid="voice-clarification-box"
          className="space-y-2 rounded-2xl border-2 border-accent bg-practiceBg p-3 text-practiceInk"
        >
          <p className="text-sm font-bold">{state.clarification.prompt}</p>
          <div className="flex flex-wrap gap-2">
            {state.clarification.choices.map((choice) => (
              <button
                key={choice.id}
                type="button"
                data-testid={`voice-clarify-${choice.id}`}
                onClick={() => void voice.resolveClarification(choice)}
                className="min-h-[48px] flex-1 rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-sm font-bold text-ink hover:border-primary"
              >
                {choice.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {state.errorMessage && (
        <div
          role="alert"
          data-testid="voice-error-box"
          className="space-y-1.5 rounded-xl border border-danger bg-dangerSoft px-3.5 py-2.5 text-sm font-semibold text-dangerInk"
        >
          <p>{session.hideAmounts ? t.voice.statusError : state.errorMessage}</p>
          {state.micDenied && (
            <p className="text-sm font-medium">{t.voice.micUnblockSteps}</p>
          )}
        </div>
      )}

      {/* Barge-In Stop Audio Button whenever TTS is speaking */}
      {isSpeaking && (
        <button
          type="button"
          data-testid="voice-stop-audio-btn"
          onClick={voice.stopAudioPlayback}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border-2 border-danger bg-dangerSoft px-4 py-2 text-sm font-bold text-dangerInk"
        >
          <VolumeX className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{t.voice.stopAudioBtn}</span>
        </button>
      )}

      {/* Primary Mic Controls */}
      {state.phase !== "consent_needed" && (
        <div className="flex flex-wrap items-center gap-2">
          {state.phase === "listening" ? (
            <button
              type="button"
              data-testid="voice-stop-btn"
              onClick={() => void voice.stopAndTranscribe()}
              className="inline-flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-2xl bg-danger px-4 py-3 text-base font-bold text-dangerSolidInk"
            >
              <Square className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t.voice.tapToStop}</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="voice-listen-btn"
              disabled={isBusy}
              onClick={() => voice.requestMicPermissionAndStart()}
              className="inline-flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-2xl bg-voiceAccent px-4 py-3 text-base font-bold text-voiceAccentInk hover:bg-voiceAccentHover disabled:opacity-50"
            >
              <Mic className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t.voice.tapToSpeak}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="voice-choose-upload"
            onClick={chooseFile}
            disabled={isBusy || state.phase === "listening"}
            className="inline-flex min-h-[56px] min-w-[48px] items-center justify-center gap-1.5 rounded-2xl border border-borderStrong bg-surfaceSubtle px-3.5 py-3 text-sm font-bold text-ink disabled:opacity-50"
          >
            <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.voice.uploadClipBtn}</span>
          </button>
        </div>
      )}

      {onUseKeypad && !modalOpen && (
        <button
          type="button"
          data-testid="voice-keypad-fallback"
          onClick={() => {
            voice.closeDock();
            onUseKeypad();
          }}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-sm font-bold text-ink hover:border-primary"
        >
          <Keyboard className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.voice.useKeypadFallback}</span>
        </button>
      )}
    </section>
  );
}
