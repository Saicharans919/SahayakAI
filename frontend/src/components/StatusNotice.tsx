import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";

type NoticeTone = "info" | "success" | "caution" | "danger";

interface StatusNoticeProps {
  tone?: NoticeTone;
  children: ReactNode;
  testId?: string;
  role?: "status" | "alert";
  className?: string;
}

const TONE_CLASSES: Record<NoticeTone, string> = {
  info: "border-borderSubtle bg-surfaceRaised text-ink",
  success: "border-primary bg-primarySoft text-ink",
  caution: "border-accent bg-practiceBg text-practiceInk",
  danger: "border-danger bg-dangerSoft text-dangerInk",
};

export function StatusNotice({
  tone = "info",
  children,
  testId,
  role,
  className = "",
}: StatusNoticeProps) {
  const Icon =
    tone === "success"
      ? CheckCircle2
      : tone === "caution"
        ? AlertTriangle
        : tone === "danger"
          ? XCircle
          : Info;

  return (
    <div
      data-testid={testId}
      role={role ?? (tone === "danger" || tone === "caution" ? "alert" : "status")}
      className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold ${TONE_CLASSES[tone]} ${className}`}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 break-words">{children}</div>
    </div>
  );
}
