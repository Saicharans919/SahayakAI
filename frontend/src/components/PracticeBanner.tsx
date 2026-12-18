import { ShieldCheck, X } from "lucide-react";

import type { TranslationBundle } from "../i18n";

interface PracticeBannerProps {
  active: boolean;
  t: TranslationBundle;
  onExit: () => void;
}

export function PracticeBanner({ active, t, onExit }: PracticeBannerProps) {
  if (!active) return null;

  return (
    <div
      role="status"
      data-testid="practice-banner"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent bg-practiceBg px-4 py-3 text-practiceInk"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surfaceRaised text-accent">
          <ShieldCheck className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
        </span>
        <span className="break-words text-sm font-bold">{t.practiceBannerTitle}</span>
      </div>
      <button
        type="button"
        onClick={onExit}
        className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-practiceInk bg-surfaceRaised px-3.5 py-2 text-sm font-bold text-practiceInk"
      >
        <X className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{t.practiceBannerExit}</span>
      </button>
    </div>
  );
}
