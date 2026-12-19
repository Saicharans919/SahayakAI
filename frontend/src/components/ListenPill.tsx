import { Volume2, VolumeX } from "lucide-react";

import type { Language } from "../i18n";
import { audioController, useAudioState } from "../voice/audioController";

interface ListenPillProps {
  text: string;
  label?: string;
  stopLabel?: string;
  ariaLabel: string;
  language: Language;
  silentMode: boolean;
  hideAmounts?: boolean;
  slowMode?: boolean;
  variant?: "pill" | "icon";
  onSpoken?: (text: string) => void;
  className?: string;
}

export function ListenPill({
  text,
  label,
  stopLabel,
  ariaLabel,
  language,
  silentMode,
  hideAmounts = false,
  slowMode = false,
  variant = "pill",
  onSpoken,
  className = "",
}: ListenPillProps) {
  const audioState = useAudioState();
  const isPlayingThis = audioState.isPlaying && audioState.lastText === text;

  function handleClick() {
    if (isPlayingThis) {
      audioController.stop();
      return;
    }
    onSpoken?.(text);
    void audioController.playServerTts(text, {
      language,
      silentMode,
      hideAmounts,
      slowMode,
    });
  }

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-label={isPlayingThis ? stopLabel ?? ariaLabel : ariaLabel}
        aria-pressed={isPlayingThis}
        className={`inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-full border transition-colors ${
          isPlayingThis
            ? "border-danger bg-dangerSoft text-dangerInk"
            : "border-borderStrong bg-surfaceSubtle text-primary hover:bg-primarySoft"
        } ${className}`}
      >
        {isPlayingThis ? (
          <VolumeX className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
        ) : (
          <Volume2 className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={isPlayingThis ? stopLabel ?? ariaLabel : ariaLabel}
      aria-pressed={isPlayingThis}
      className={`inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center gap-1.5 rounded-full border px-4 py-2 text-sm font-bold transition-colors ${
        isPlayingThis
          ? "border-danger bg-dangerSoft text-dangerInk"
          : "border-borderStrong bg-primarySoft text-primary hover:border-primary"
      } ${className}`}
    >
      {isPlayingThis ? (
        <VolumeX className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
      ) : (
        <Volume2 className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
      )}
      {label && <span>{isPlayingThis ? stopLabel ?? label : label}</span>}
    </button>
  );
}
