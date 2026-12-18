import type { Language } from "./index";

const loadedFonts = new Set<Language>(["te", "en"]);

/**
 * Lazy-loads Ek Type Anek variable font chunks per active language so the initial PWA
 * bundle stays compact while every Indic script renders with matched Latin glyphs offline.
 */
export async function ensureLanguageFontLoaded(language: Language): Promise<void> {
  if (loadedFonts.has(language)) {
    return;
  }
  loadedFonts.add(language);
  try {
    if (language === "hi") {
      await import("@fontsource-variable/anek-devanagari");
    } else if (language === "kn") {
      await import("@fontsource-variable/anek-kannada");
    } else if (language === "ta") {
      await import("@fontsource-variable/anek-tamil");
    } else if (language === "ml") {
      await import("@fontsource-variable/anek-malayalam");
    }
  } catch {
    loadedFonts.delete(language);
  }
}

/** Preloads remaining Anek variable scripts when the Language Picker sheet opens. */
export function preloadAllLanguageFonts(): void {
  void Promise.all([
    ensureLanguageFontLoaded("hi"),
    ensureLanguageFontLoaded("kn"),
    ensureLanguageFontLoaded("ta"),
    ensureLanguageFontLoaded("ml"),
  ]);
}
