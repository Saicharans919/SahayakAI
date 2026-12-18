import * as Dialog from "@radix-ui/react-dialog";
import { ShieldCheck, X } from "lucide-react";
import { useEffect } from "react";

import { useTask } from "../app/TaskProvider";
import type { EntryKind } from "../app/taskReducer";
import { EntryEditor } from "../features/entries/EntryEditor";
import type { TranslationBundle } from "../i18n";

interface MoneySafetyModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialAmount: string;
  initialKind?: EntryKind;
  initialItem?: string;
  initialNote?: string;
  voiceDockOpen?: boolean;
  t: TranslationBundle;
  onConfirm?: (amountInr: string) => void;
  onOpenAuth?: () => void;
}

export function MoneySafetyModal({
  open,
  onOpenChange,
  initialAmount,
  initialKind = "expense",
  initialItem = "",
  initialNote = "",
  voiceDockOpen = false,
  t,
  onConfirm,
  onOpenAuth,
}: MoneySafetyModalProps) {
  const task = useTask();

  // Seed a fresh draft ONLY if there isn't already an active draft or receipt
  // (so voice-started or sync-reopened drafts survive seamlessly).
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
          className={`fixed left-1/2 z-50 w-full max-w-[440px] -translate-x-1/2 overflow-y-auto bg-surfaceRaised px-5 pb-6 pt-4 text-ink shadow-xl ${
            voiceDockOpen
              ? "bottom-auto top-2 max-h-[calc(100dvh-410px)] rounded-3xl border border-borderSubtle sm:top-4 sm:translate-y-0"
              : "bottom-0 max-h-[94dvh] rounded-t-3xl border-t border-borderSubtle sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border"
          }`}
        >
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-borderSubtle sm:hidden" aria-hidden="true" />

          <div className="mb-3 flex items-center justify-between gap-2">
            <Dialog.Title className="flex items-center gap-2.5 text-lg font-bold text-ink">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primarySoft text-primary">
                <ShieldCheck className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
              </span>
              <span>{t.moneySafetyTitle}</span>
            </Dialog.Title>

            <Dialog.Close
              aria-label={t.closeLabel}
              className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full border border-borderSubtle bg-surfaceSubtle text-ink"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </Dialog.Close>
          </div>

          <EntryEditor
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
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
