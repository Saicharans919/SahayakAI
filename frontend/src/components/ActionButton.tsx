import type { ButtonHTMLAttributes, ReactNode } from "react";

type ActionButtonVariant = "primary" | "secondary" | "caution" | "danger" | "ghost";

interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ActionButtonVariant;
  fullWidth?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ActionButtonVariant, string> = {
  primary: "bg-primary text-primaryInk hover:bg-primaryHover border border-transparent",
  secondary: "bg-surfaceSubtle text-ink border border-borderSubtle hover:border-primary",
  caution: "bg-practiceBg text-practiceInk border border-accent",
  danger: "bg-dangerSoft text-dangerInk border border-danger",
  ghost: "bg-transparent text-primary border border-transparent hover:bg-primarySoft",
};

/**
 * Shared accessible button primitive enforcing 48px+ touch target & 3px focus ring.
 */
export function ActionButton({
  variant = "primary",
  fullWidth = false,
  className = "",
  type = "button",
  children,
  ...rest
}: ActionButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl px-4 py-3 text-base font-bold transition-colors focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${fullWidth ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
