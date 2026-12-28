import { ChevronRight, Languages, Volume2, MessageSquareText } from "lucide-react";
import "../styles/language-welcome.css";
import { useEffect, useState } from "react";

import { BrandMark } from "../components/BrandMark";

import { getTranslations, LANGUAGE_META, type Language } from "../i18n";
import { speakText, stopSpeaking } from "../i18n/audioHelper";
import { preloadAllLanguageFonts } from "../i18n/fontLoader";
import { interpolate } from "../i18n/localize";

const PRIMARY_LANGS: ReadonlyArray<Language> = ["te", "hi", "en"];
const fictionalStage=import.meta.env.VITE_RENDER_READ_ONLY_STAGING==="true" || import.meta.env.VITE_RENDER_AUTH_TEST==="true";
const demoTextPreview={en:"Read example",te:"ఉదాహరణ చదవండి",hi:"उदाहरण पढ़ें"} as const;
const demoSubtitle={en:"Choose a language. Read an example first if you like.",te:"మీ భాషను ఎంచుకోండి. కావాలంటే ముందుగా ఉదాహరణ చదవండి.",hi:"अपनी भाषा चुनें। चाहें तो पहले एक उदाहरण पढ़ें।"} as const;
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
    if(fictionalStage)return;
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
      className="welcome-page min-h-dvh w-full bg-canvas text-ink"
    >
      <div className="welcome-shell">
        {/* Brand mark */}
        <header className="welcome-brand">
          <BrandMark size="md" />
          <div className="min-w-0">
            <p className="welcome-brand-name">SahayakAI</p>
            <p className="welcome-brand-sub">{ui.appSubtitle}</p>
          </div>
        </header>

        <section className="welcome-intro">
          <h1 className="welcome-title">
            <Languages className="welcome-language-icon" aria-hidden="true" />
            <span className="min-w-0">{ui.languageStart.title}</span>
          </h1>
          <p className="welcome-description">{fictionalStage?demoSubtitle[previewLang==="te"||previewLang==="hi"?previewLang:"en"]:ui.languageStart.subtitle}</p>
        </section>

        {caption && (
          <div
            role="status"
            data-testid="language-start-caption"
            className="welcome-caption"
          >
            {caption}
          </div>
        )}

        {/* Tier-1 Languages: Telugu, Hindi, English */}
        <section className="welcome-language-list" aria-label={ui.languageStart.title}>
          {PRIMARY_LANGS.map((code) => {
            const meta = LANGUAGE_META.find((m) => m.short === code)!;
            const bundle = getTranslations(code);
            const isPlaying = playingLang === code;
            return (
              <article
                key={code}
                lang={code}
                data-testid={`start-card-${code}`}
                className="welcome-language-row"
              >
                <button
                  type="button"
                  data-testid={`start-select-${code}`}
                  onClick={() => onSelectLanguage(code)}
                  className="welcome-select"
                >
                  <span className="welcome-selection-text">
                    <span className="welcome-native">{meta.nativeLabel}</span>
                    <span className="welcome-select-hint">{interpolate(bundle.languageStart.selectBtn, { language: meta.nativeLabel })}</span>
                  </span>
                  <ChevronRight aria-hidden="true" focusable="false" />
                </button>
                <button
                  type="button"
                  data-testid={`start-listen-${code}`}
                  onClick={() => handleListenExample(code)}
                  aria-busy={isPlaying}
                  className="welcome-listen"
                >
                  {fictionalStage?<MessageSquareText aria-hidden="true" focusable="false"/>:<Volume2 aria-hidden="true" focusable="false" />}
                  <span>{fictionalStage?demoTextPreview[code==="te"||code==="hi"?code:"en"]:bundle.languageStart.listenExample}</span>
                </button>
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
