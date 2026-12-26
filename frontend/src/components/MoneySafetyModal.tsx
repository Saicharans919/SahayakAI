import * as Dialog from "@radix-ui/react-dialog";
import { Mic, ShieldCheck, X } from "lucide-react";
import { lazy, Suspense, useEffect } from "react";

import { useTask } from "../app/TaskProvider";
import type { EntryKind } from "../app/taskReducer";
const EntryEditor = lazy(() => import("../features/entries/EntryEditor").then(module => ({ default: module.EntryEditor })));
import type { TranslationBundle } from "../i18n";

interface MoneySafetyModalProps {
  registerOfflineProofPrivacy?:(retire:()=>void)=>()=>void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialAmount: string;
  initialKind?: EntryKind;
  initialItem?: string;
  initialNote?: string;
  voiceDockOpen?: boolean;
  onOpenVoice?: () => void;
  voiceConsentAllowed?: boolean;
  t: TranslationBundle;
  onConfirm?: (amountInr: string) => void;
  onOpenAuth?: () => void;
}

export function MoneySafetyModal({
  registerOfflineProofPrivacy,
  open,
  onOpenChange,
  initialAmount,
  initialKind = "expense",
  initialItem = "",
  initialNote = "",
  voiceDockOpen = false,
  onOpenVoice,
  voiceConsentAllowed = false,
  t,
  onConfirm,
  onOpenAuth,
}: MoneySafetyModalProps) {
  const task = useTask();

  useEffect(() => {
    if (open && !task.state.draft && !task.state.receipt) {
      task.startDraft({
        kind: initialKind,
        item: initialItem,
        amountInr: initialAmount,
        note: initialNote,
      });
    }
  }, [open, initialAmount, initialKind, initialItem, initialNote, task]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange} modal={!voiceDockOpen}>
      <Dialog.Portal>
        {!voiceDockOpen && <Dialog.Overlay className="fixed inset-0 z-40 bg-black/55" />}
        <Dialog.Content
          data-testid="money-safety-modal"
          aria-describedby="money-safety-desc"
          onInteractOutside={(e) => {
            if (voiceDockOpen) e.preventDefault();
          }}
          className={`daybook-money-sheet fixed left-1/2 z-50 w-full max-w-[520px] -translate-x-1/2 overflow-y-auto bg-surfaceRaised px-5 pb-8 pt-4 text-ink shadow-xl ${
            voiceDockOpen
              ? "top-2 max-h-[calc(60dvh-12px)] rounded-3xl border-2 border-borderStrong lg:top-1/2 lg:max-h-[88dvh] lg:-translate-y-1/2"
              : "bottom-0 max-h-[88dvh] rounded-t-3xl border-t-2 border-borderStrong sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border-2"
          }`}
        >
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-borderStrong sm:hidden" aria-hidden="true" />

          <div className="daybook-entry-title mb-3 flex items-center justify-between gap-2">
            <Dialog.Title className="flex items-center gap-2.5 text-lg font-bold text-ink">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primarySoft text-primary">
                <ShieldCheck className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
              </span>
              <span>{t.moneySafetyTitle}</span>
            </Dialog.Title>

            <Dialog.Close
              aria-label={t.closeLabel}
              className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full border border-borderStrong bg-surfaceSubtle text-ink"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </Dialog.Close>
          </div>

          {!voiceDockOpen && onOpenVoice && (voiceConsentAllowed ? (
            <button type="button" data-testid="entry-voice-open" className="daybook-entry-mic" onClick={onOpenVoice}>
              <Mic aria-hidden="true" />{t.flows.f04.recordMicBtn} / {t.voice.uploadClipBtn}
            </button>
          ) : (
            <p className="daybook-private-note" data-testid="entry-voice-disabled">{t.voice.consentWithdrawnNotice}</p>
          ))}
          <Suspense fallback={<p role="status">{t.moneySafetyReadback}…</p>}>
          <EntryEditor
            registerOfflineProofPrivacy={registerOfflineProofPrivacy}
            t={t}
            initialAmount={initialAmount}
            initialKind={initialKind}
            initialItem={initialItem}
            initialNote={initialNote}
            autoStartDraft={false}
            registerVoiceConfirm={open}
            onCommitted={(amt) => onConfirm?.(amt)}
            onOpenAuth={() => {
              onOpenChange(false);
              onOpenAuth?.();
            }}
            onClose={() => onOpenChange(false)}
          />
          </Suspense>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
