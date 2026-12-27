import { Languages, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";

import { BrandMark } from "../components/BrandMark";

import { getTranslations, LANGUAGE_META, type Language } from "../i18n";
import { speakText, stopSpeaking } from "../i18n/audioHelper";
import { preloadAllLanguageFonts } from "../i18n/fontLoader";
import { interpolate } from "../i18n/localize";

const PRIMARY_LANGS: ReadonlyArray<Language> = ["te", "hi", "en"];
const BETA_LANGS: ReadonlyArray<Language> = ["kn", "ta", "ml"];

interface LanguageStartProps {
  onSelectLanguage: (lang: Language) => void;
  silentMode?: boolean;
  showBetaLanguages?: boolean;
}

/**
 * First-visit language picker (M2):
 * - Prominent Telugu, Hindi, and English cards with independent Listen Example (zero mic prompt!)
 *   and Select buttons.
 * - Optional "More languages (Beta)" group gated by ENABLE_BETA_LANGUAGES (default false).
 * - Never writes an implicit language choice to localStorage until the user explicitly taps Select.
 */
export function LanguageStart({
  onSelectLanguage,
  silentMode = false,
  showBetaLanguages = false,
}: LanguageStartProps) {
  const [previewLang, setPreviewLang] = useState<Language>("en");
  const [playingLang, setPlayingLang] = useState<Language | null>(null);
  const [caption, setCaption] = useState("");
  const ui = getTranslations(previewLang);

  useEffect(() => {
    if (showBetaLanguages) preloadAllLanguageFonts();
  }, [showBetaLanguages]);

  useEffect(() => () => stopSpeaking(true), []);

  function handleListenExample(lang: Language) {
    const sentence = getTranslations(lang).languageStart.exampleSentence;
    setPreviewLang(lang);
    setPlayingLang(null);
    setCaption(sentence);
    // No adult consent has been granted here. Speak only via a verified
    // on-device browser voice; when absent, the caption is the entire preview.
    speakText(sentence, {
      language: lang, silentMode, slowMode: true, localOnly: true,
      onStart: () => setPlayingLang(lang),
      onEnd: () => setPlayingLang((current) => (current === lang ? null : current)),
    });
  }

  return (
    <div
      data-testid="language-start-screen"
      lang={previewLang}
      className="min-h-dvh w-full overflow-x-hidden bg-backdrop text-ink [overflow-wrap:anywhere]"
    >
      <div className="daybook-welcome">
        {/* Brand mark */}
        <header className="daybook-wordmark flex items-center gap-3">
          <BrandMark size="md" />
          <div className="min-w-0">
            <p className="text-xl font-extrabold text-ink">SahayakAI</p>
            <p className="text-sm font-medium text-inkMuted">{ui.appSubtitle}</p>
          </div>
        </header>

        <section className="daybook-welcome-intro space-y-1.5">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-ink">
            <Languages className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0">{ui.languageStart.title}</span>
          </h1>
          <p className="text-base text-inkMuted">{ui.languageStart.subtitle}</p>
        </section>

        {caption && (
          <div
            role="status"
            data-testid="language-start-caption"
            className="rounded-2xl border border-primary bg-primarySoft px-4 py-3 text-sm font-semibold text-ink"
          >
            {caption}
          </div>
        )}

        {/* Tier-1 Languages: Telugu, Hindi, English */}
        <section className="daybook-languages" aria-label={ui.languageStart.title}>
          {PRIMARY_LANGS.map((code) => {
            const meta = LANGUAGE_META.find((m) => m.short === code)!;
            const bundle = getTranslations(code);
            const isPlaying = playingLang === code;
            return (
              <article
                key={code}
                lang={code}
                data-testid={`start-card-${code}`}
                className="flex min-w-0 flex-col gap-3 rounded-2xl border-2 border-borderSubtle bg-surfaceRaised p-4 transition-colors hover:border-primary"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-2xl font-extrabold text-ink">{meta.nativeLabel}</h2>
                  <span className="text-sm font-semibold text-inkMuted">{meta.englishLabel}</span>
                </div>

                <div className="daybook-language-actions max-[390px]:!grid-cols-1">
                  <button
                    type="button"
                    data-testid={`start-listen-${code}`}
                    onClick={() => handleListenExample(code)}
                    aria-busy={isPlaying}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-sm font-bold text-ink transition-colors hover:border-primary"
                  >
                    <Volume2 className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                    <span className="min-w-0">{bundle.languageStart.listenExample}</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`start-select-${code}`}
                    onClick={() => onSelectLanguage(code)}
                    className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-base font-bold text-primaryInk transition-colors hover:bg-primaryHover"
                  >
                    {interpolate(bundle.languageStart.selectBtn, { language: meta.nativeLabel })}
                  </button>
                </div>
              </article>
            );
          })}
        </section>

        {/* Beta Languages: Kannada, Tamil, Malayalam (gated by ENABLE_BETA_LANGUAGES) */}
        {showBetaLanguages && (
          <section
            data-testid="language-start-beta-section"
            aria-label={ui.languageStart.moreLanguages}
            className="space-y-2.5 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
          >
            <h2 className="text-sm font-bold text-inkMuted">{ui.languageStart.moreLanguages}</h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {BETA_LANGS.map((code) => {
                const meta = LANGUAGE_META.find((m) => m.short === code)!;
                return (
                  <button
                    key={code}
                    type="button"
                    lang={code}
                    data-testid={`start-select-${code}`}
                    onClick={() => onSelectLanguage(code)}
                    className="flex min-h-[52px] flex-col items-center justify-center rounded-xl border border-borderSubtle bg-surfaceSubtle px-2 py-2 text-center transition-colors hover:border-primary"
                  >
                    <span className="text-sm font-bold text-ink">{meta.nativeLabel}</span>
                    <span className="text-sm font-medium text-inkMuted">{meta.englishLabel}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
