import * as Dialog from "@radix-ui/react-dialog";
import { Check, Languages, X } from "lucide-react";
import { useEffect } from "react";

import { LANGUAGE_META, type Language, type TranslationBundle } from "../i18n";
import { preloadAllLanguageFonts } from "../i18n/fontLoader";

const PRIMARY_LANGS: ReadonlyArray<Language> = ["te", "hi", "en"];
const BETA_LANGS: ReadonlyArray<Language> = ["kn", "ta", "ml"];

interface LanguageSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeLanguage: Language;
  t: TranslationBundle;
  showBetaLanguages?: boolean;
  onSelectLanguage: (lang: Language) => void;
}

export function LanguageSheet({
  open,
  onOpenChange,
  activeLanguage,
  t,
  showBetaLanguages = false,
  onSelectLanguage,
}: LanguageSheetProps) {
  useEffect(() => {
    if (open && showBetaLanguages) {
      preloadAllLanguageFonts();
    }
  }, [open, showBetaLanguages]);

  function renderOption(short: Language) {
    const item = LANGUAGE_META.find((m) => m.short === short)!;
    const selected = activeLanguage === item.short;
    return (
      <button
        key={item.short}
        type="button"
        lang={item.short}
        data-testid={`lang-option-${item.short}`}
        aria-pressed={selected}
        onClick={() => {
          onSelectLanguage(item.short);
          onOpenChange(false);
        }}
        className={`flex min-h-[64px] min-w-[48px] flex-col items-start justify-between rounded-2xl border-2 px-3.5 py-3 text-left transition-colors ${
          selected
            ? "border-primary bg-primarySoft text-ink"
            : "border-borderSubtle bg-surfaceSubtle text-ink hover:border-primary"
        }`}
      >
        <div className="flex w-full items-center justify-between gap-2">
          <span className="min-w-0 text-lg font-bold text-ink">{item.nativeLabel}</span>
          {selected && (
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primaryInk">
              <Check className="h-4 w-4" strokeWidth={2.75} aria-hidden="true" />
            </span>
          )}
        </div>
        <span className="text-sm font-medium text-inkMuted">{item.englishLabel}</span>
      </button>
    );
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[65] bg-black/50" />
        <Dialog.Content
          data-testid="language-bottom-sheet"
          aria-describedby={undefined}
          className="fixed bottom-0 left-1/2 z-[70] max-h-[85dvh] w-full max-w-[440px] -translate-x-1/2 overflow-y-auto rounded-t-3xl border-t border-borderSubtle bg-surfaceRaised px-5 pb-6 pt-4 text-ink shadow-lg [overflow-wrap:anywhere]"
        >
          <div
            className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-borderSubtle"
            aria-hidden="true"
          />

          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="flex min-w-0 flex-wrap items-center gap-2 text-lg font-bold text-ink">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primarySoft text-primary">
                <Languages className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
              </span>
              <span className="min-w-0">{t.chooseLanguage}</span>
            </Dialog.Title>

            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t.closeLabel}
                className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-full border border-borderSubtle bg-surfaceSubtle text-ink"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {PRIMARY_LANGS.map((code) => renderOption(code))}
          </div>

          {showBetaLanguages && (
            <div
              data-testid="language-sheet-beta-section"
              className="mt-4 border-t border-borderSubtle pt-3"
            >
              <p className="mb-2 text-sm font-bold text-inkMuted">{t.languageStart.moreLanguages}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {BETA_LANGS.map((code) => renderOption(code))}
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
