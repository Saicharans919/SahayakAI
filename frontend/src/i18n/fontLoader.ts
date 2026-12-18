import type { Language } from "./index";

const loadedFonts = new Set<Language>(["te", "hi", "en"]);

/**
 * Ensures Ek Type Anek variable font chunks are attached for every active script.
 * Tier-1 languages (te, hi, en) are preloaded in main.tsx; Beta scripts (kn, ta, ml) lazy-load.
 */
export async function ensureLanguageFontLoaded(language: Language): Promise<void> {
  if (loadedFonts.has(language)) {
    return;
  }
  loadedFonts.add(language);
  try {
    if (language === "kn") {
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
    ensureLanguageFontLoaded("kn"),
    ensureLanguageFontLoaded("ta"),
    ensureLanguageFontLoaded("ml"),
  ]);
}
