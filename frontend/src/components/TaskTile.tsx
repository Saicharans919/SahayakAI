import type { ReactNode } from "react";

interface TaskTileProps {
  icon: ReactNode;
  title: string;
  desc?: string;
  bgVar?: string;
  fgVar?: string;
  onClick: () => void;
  testId?: string;
  trailing?: ReactNode;
  deemphasized?: boolean;
}

/**
 * Accessible tile primitive for 2×3 Simple Mode cards & action pickers (48px+ targets).
 */
export function TaskTile({
  icon,
  title,
  desc,
  bgVar = "var(--tint-green-bg)",
  fgVar = "var(--tint-green-fg)",
  onClick,
  testId,
  trailing,
  deemphasized = false,
}: TaskTileProps) {
  return (
    <article
      data-testid={testId}
      className={`relative flex min-h-[124px] min-w-0 flex-col rounded-2xl border border-borderSubtle bg-surfaceRaised transition-colors hover:border-primary ${
        deemphasized ? "opacity-85" : ""
      }`}
    >
      <button
        type="button"
        onClick={onClick}
        className="flex h-full min-h-[124px] w-full flex-col items-start justify-between gap-3 rounded-2xl p-3.5 text-left"
      >
        <span
          className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
          style={{ backgroundColor: bgVar, color: fgVar }}
        >
          {icon}
        </span>
        <div className="w-full min-w-0">
          <h2 className="w-full break-words pr-1 text-base font-bold text-ink">{title}</h2>
          {desc && <p className="mt-0.5 break-words text-sm text-inkMuted">{desc}</p>}
        </div>
      </button>
      {trailing && <div className="absolute right-2.5 top-2.5">{trailing}</div>}
    </article>
  );
}
