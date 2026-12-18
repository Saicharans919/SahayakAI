import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, Check, Delete, ShieldCheck, X } from "lucide-react";
import { useState } from "react";

import type { Language, TranslationBundle } from "../i18n";
import { ListenPill } from "./ListenPill";

interface MoneySafetyModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialAmount: string;
  businessLimitInr?: number;
  householdReserveInr?: number;
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  hideAmounts: boolean;
  onConfirm: (amountInr: string) => void;
}

const KEYPAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "BACK"] as const;

export function MoneySafetyModal({
  open,
  onOpenChange,
  initialAmount,
  businessLimitInr = 4000,
  householdReserveInr = 6000,
  t,
  language,
  silentMode,
  hideAmounts,
  onConfirm,
}: MoneySafetyModalProps) {
  const [amount, setAmount] = useState(initialAmount);
  const [previewDirty, setPreviewDirty] = useState(false);

  const numericVal = Number(amount || "0");
  const exceedsBudget = numericVal > businessLimitInr;
  const formattedDisplay = hideAmounts ? "₹ ••••" : `₹${amount || "0"}`;
  const safeSummaryText = exceedsBudget
    ? t.moneySafetyReserveNote
    : `${t.moneySafetySafeNote} (${hideAmounts ? "₹••••" : `₹${householdReserveInr.toLocaleString("en-IN")}`})`;
  const readbackLine = `${t.moneySafetyReadback}: ₹${amount || "0"}. ${safeSummaryText}`;

  function handleKey(key: (typeof KEYPAD_KEYS)[number]) {
    setPreviewDirty(true);
    if (key === "C") {
      setAmount("0");
      return;
    }
    if (key === "BACK") {
      setAmount((prev) => (prev.length <= 1 ? "0" : prev.slice(0, -1)));
      return;
    }
    setAmount((prev) => (prev === "0" ? key : `${prev}${key}`.slice(0, 7)));
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/55" />
        <Dialog.Content
          aria-describedby="money-safety-desc"
          className="fixed bottom-0 left-1/2 z-50 max-h-[94dvh] w-full max-w-[440px] -translate-x-1/2 overflow-y-auto rounded-t-3xl border-t border-borderSubtle bg-surfaceRaised px-5 pb-6 pt-4 text-ink shadow-xl sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border"
        >
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-borderSubtle sm:hidden" aria-hidden="true" />

          {/* Header row */}
          <div className="flex items-center justify-between gap-2">
            <Dialog.Title className="flex items-center gap-2.5 text-lg font-bold text-ink">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primarySoft text-primary">
                <ShieldCheck className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
              </span>
              <span>{t.moneySafetyTitle}</span>
            </Dialog.Title>

            <ListenPill
              text={readbackLine}
              label={t.repeatAudio}
              ariaLabel={`${t.repeatAudio}: ${t.moneySafetyTitle}`}
              language={language}
              silentMode={silentMode}
              slowMode={true}
            />
          </div>

          {/* UPI-style Hero Amount Card */}
          <div className="mt-4 rounded-2xl border border-borderSubtle bg-surfaceSubtle px-4 py-5 text-center">
            <p id="money-safety-desc" className="text-sm font-medium text-inkMuted">
              {t.moneySafetyReadback}
            </p>
            <div
              data-testid="money-safety-amount"
              data-amount="true"
              className="mt-1 text-4xl font-extrabold tabular-nums text-ink"
            >
              {formattedDisplay}
            </div>

            {/* Plain-language Home Savings safety pill */}
            <div
              className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold ${
                exceedsBudget
                  ? "bg-practiceBg text-practiceInk"
                  : "bg-primarySoft text-primary"
              }`}
            >
              {exceedsBudget ? (
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{safeSummaryText}</span>
            </div>
          </div>

          {previewDirty && (
            <p
              role="status"
              className="mt-3 rounded-xl border border-accent bg-practiceBg px-3.5 py-2.5 text-sm font-semibold text-practiceInk"
            >
              {t.moneySafetyEditNotice}
            </p>
          )}

          {/* Tactile Numeric Keypad */}
          <div className="mt-4 grid grid-cols-3 gap-2.5" aria-label="Numeric keypad">
            {KEYPAD_KEYS.map((key) => {
              const isAction = key === "C" || key === "BACK";
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleKey(key)}
                  className={`inline-flex min-h-[54px] items-center justify-center rounded-2xl border text-xl font-bold tabular-nums transition-colors ${
                    isAction
                      ? "border-borderSubtle bg-surfaceSubtle text-inkMuted hover:border-primary hover:text-ink"
                      : "border-borderSubtle bg-surfaceRaised text-ink hover:bg-surfaceSubtle"
                  }`}
                  aria-label={key === "BACK" ? "Backspace" : key === "C" ? "Clear" : `Digit ${key}`}
                >
                  {key === "BACK" ? <Delete className="h-5 w-5" aria-hidden="true" /> : key}
                </button>
              );
            })}
          </div>

          {/* Primary Confirm + Secondary Cancel */}
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                onConfirm(amount);
                setPreviewDirty(false);
                onOpenChange(false);
              }}
              className="inline-flex min-h-[54px] flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3.5 text-base font-bold text-primaryInk transition-colors hover:bg-primaryHover sm:order-2"
            >
              <Check className="h-5 w-5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
              <span>{t.moneySafetyConfirm}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAmount(initialAmount);
                setPreviewDirty(false);
                onOpenChange(false);
              }}
              className="inline-flex min-h-[52px] items-center justify-center gap-1.5 rounded-2xl border border-borderSubtle bg-surfaceSubtle px-5 py-3.5 text-base font-semibold text-ink sm:order-1"
            >
              <X className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.moneySafetyUndo}</span>
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
