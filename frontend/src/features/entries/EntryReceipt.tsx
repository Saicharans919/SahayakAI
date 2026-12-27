import { AlertTriangle, CheckCircle2, Plus, RefreshCcw } from "lucide-react";
import { useState } from "react";

import type { VerifiedReceiptState } from "../../app/taskReducer";
import { ListenPill } from "../../components/ListenPill";
import type { Language, TranslationBundle } from "../../i18n";
import { interpolate, pickLocalized } from "../../i18n/localize";
import { formatInrDisplay } from "./draft";

interface EntryReceiptProps {
  receipt: VerifiedReceiptState;
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  hideAmounts: boolean;
  onReverse?: () => Promise<void>;
  onNewEntry: () => void;
  onClose?: () => void;
}

export function EntryReceipt({
  receipt,
  t,
  language,
  silentMode,
  hideAmounts,
  onReverse,
  onNewEntry,
  onClose,
}: EntryReceiptProps) {
  const [reversing, setReversing] = useState(false);

  const isReversed = receipt.status === "reversed";
  const isPractice = receipt.practiceMode || receipt.status === "practice";
  const displayAmount = hideAmounts ? "₹ ••••" : formatInrDisplay(receipt.amountInr);
  const demo = import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true";
  const title = demo ? pickLocalized(language,{en:"Fictional entry receipt",te:"నమూనా నమోదు రసీదు",hi:"नमूना प्रविष्टि रसीद"}) : isPractice ? t.entries.practiceReceiptTitle : t.entries.receiptTitle;
  const readbackText = hideAmounts
    ? t.home.summaryVoiceMasked
    : `${title}. ${t.entries.receiptAmountLabel}: ${formatInrDisplay(receipt.amountInr)}.`;

  async function handleReverse() {
    if (!onReverse || reversing || isReversed || isPractice) return;
    setReversing(true);
    try {
      await onReverse();
    } finally {
      setReversing(false);
    }
  }

  return (
    <div
      data-testid="entry-receipt"
      role="status"
      className="space-y-4 rounded-2xl border-2 border-primary bg-surfaceRaised p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primarySoft text-primary">
            <CheckCircle2 className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-lg font-extrabold text-ink">{title}</h3>
            {!isPractice && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primarySoft px-2.5 py-0.5 text-xs font-bold text-primary">
                {isReversed ? t.entries.reversedBadge : demo ? pickLocalized(language,{en:"In-memory only · not a real transaction",te:"తాత్కాలిక నమూనా మాత్రమే",hi:"केवल अस्थायी नमूना"}) : t.entries.receiptVerifiedTag}
              </span>
            )}
          </div>
        </div>

        <ListenPill
          variant="icon"
          text={readbackText}
          ariaLabel={`${t.repeatAudio}: ${title}`}
          language={language}
          silentMode={silentMode}
          hideAmounts={hideAmounts}
          slowMode={true}
        />
      </div>

      <div className="rounded-2xl border border-borderSubtle bg-surfaceSubtle px-4 py-4 text-center">
        <p className="text-sm font-medium text-inkMuted">{t.entries.receiptAmountLabel}</p>
        <p
          data-testid="entry-receipt-amount"
          data-amount="true"
          className="mt-1 text-4xl font-extrabold tabular-nums text-ink"
        >
          {displayAmount}
        </p>
        {!hideAmounts && receipt.item && <p className="mt-1 text-sm font-semibold text-ink">{receipt.item}</p>}
        {!hideAmounts && receipt.transactionId && (
          <details className="mt-2 text-sm text-inkMuted">
            <summary className="min-h-[48px] cursor-pointer content-center font-semibold">
              {interpolate(t.entries.receiptTxnId, { id: `…${receipt.transactionId.slice(-8)}` })}
            </summary>
            <p data-testid="entry-receipt-txnid" className="break-all">
              {receipt.transactionId}
            </p>
          </details>
        )}
      </div>

      {receipt.warningText && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-accent bg-practiceBg px-3.5 py-2.5 text-sm font-semibold text-practiceInk"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{hideAmounts ? t.home.summaryVoiceMasked : receipt.warningText}</span>
        </div>
      )}

      {isReversed && (
        <div
          data-testid="entry-receipt-reversed-badge"
          className="rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-bold text-ink"
        >
          {t.entries.reversedNotice}
        </div>
      )}

      <div className="flex flex-wrap gap-2.5">
        {!isPractice && !isReversed && onReverse && (
          <button
            type="button"
            data-testid="entry-receipt-reverse-btn"
            disabled={reversing}
            onClick={() => void handleReverse()}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-danger bg-dangerSoft px-4 py-3 text-sm font-bold text-dangerInk disabled:opacity-50"
          >
            <RefreshCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{reversing ? t.entries.reversingBtn : t.entries.reverseBtn}</span>
          </button>
        )}

        <button
          type="button"
          data-testid="entry-receipt-new-btn"
          onClick={onNewEntry}
          className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-primary px-4 py-3 text-sm font-bold text-primaryInk hover:bg-primaryHover"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.entries.newEntryBtn}</span>
        </button>

        {onClose && (
          <button
            type="button"
            data-testid="entry-receipt-close-btn"
            onClick={onClose}
            className="inline-flex min-h-[48px] items-center justify-center rounded-2xl border border-borderSubtle bg-surfaceSubtle px-4 py-3 text-sm font-bold text-ink"
          >
            {t.closeLabel}
          </button>
        )}
      </div>
    </div>
  );
}
