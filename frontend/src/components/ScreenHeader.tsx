import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  backLabel?: string;
  onBack?: () => void;
  rightSlot?: ReactNode;
  backTestId?: string;
}

export function ScreenHeader({
  title,
  subtitle,
  backLabel,
  onBack,
  rightSlot,
  backTestId = "back-home-btn",
}: ScreenHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2.5">
        {onBack && (
          <button
            type="button"
            data-testid={backTestId}
            onClick={onBack}
            className="inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised px-4 py-2.5 text-base font-bold text-ink transition-colors hover:border-primary"
          >
            <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden="true" />
            {backLabel && <span>{backLabel}</span>}
          </button>
        )}
        <div className="min-w-0">
          <h1 className="break-words text-lg font-extrabold text-ink">{title}</h1>
          {subtitle && <p className="break-words text-sm text-inkMuted">{subtitle}</p>}
        </div>
      </div>
      {rightSlot}
    </div>
  );
}
