import { Volume2 } from "lucide-react";

import type { Language } from "../i18n";
import { speakText } from "../i18n/audioHelper";

interface ListenPillProps {
  text: string;
  label?: string;
  ariaLabel: string;
  language: Language;
  silentMode: boolean;
  slowMode?: boolean;
  staticAudioClipPath?: string;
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
  slowMode = true,
  staticAudioClipPath,
  variant = "pill",
  onSpoken,
  className = "",
}: ListenPillProps) {
  function handleClick() {
    onSpoken?.(text);
    speakText(text, {
      language,
      silentMode,
      slowMode,
      staticAudioClipPath,
    });
  }

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-label={ariaLabel}
        className={`inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-borderSubtle bg-surfaceSubtle text-primary transition-colors hover:bg-primarySoft ${className}`}
      >
        <Volume2 className="h-[18px] w-[18px]" strokeWidth={2.25} aria-hidden="true" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={ariaLabel}
      className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-borderSubtle bg-primarySoft px-3.5 py-2 text-sm font-semibold text-primary transition-colors hover:border-primary ${className}`}
    >
      <Volume2 className="h-[18px] w-[18px] shrink-0" strokeWidth={2.25} aria-hidden="true" />
      {label && <span>{label}</span>}
    </button>
  );
}
