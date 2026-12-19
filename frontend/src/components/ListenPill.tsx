import { Volume2 } from "lucide-react";

import type { Language } from "../i18n";
import { audioController } from "../voice/audioController";

interface ListenPillProps {
  text: string;
  label?: string;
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
  ariaLabel,
  language,
  silentMode,
  hideAmounts = false,
  slowMode = false,
  variant = "pill",
  onSpoken,
  className = "",
}: ListenPillProps) {
  function handleClick() {
    onSpoken?.(text);
    audioController.speakText(text, {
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
        aria-label={ariaLabel}
        className={`inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-full border border-borderStrong bg-surfaceSubtle text-primary transition-colors hover:bg-primarySoft ${className}`}
      >
        <Volume2 className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={ariaLabel}
      className={`inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-borderStrong bg-primarySoft px-4 py-2 text-sm font-bold text-primary transition-colors hover:border-primary ${className}`}
    >
      <Volume2 className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
      {label && <span>{label}</span>}
    </button>
  );
}
