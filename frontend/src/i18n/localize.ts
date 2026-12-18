import type { Language } from "./index";

export interface LocalizedText {
  te?: string | null;
  hi?: string | null;
  en: string;
}

/**
 * Selects native Telugu, Hindi, or English copy cleanly (falling back to English
 * only when a specific backend field is missing).
 */
export function pickLocalized(language: Language, text: LocalizedText): string {
  if (language === "te" && text.te) {
    return text.te;
  }
  if (language === "hi" && text.hi) {
    return text.hi;
  }
  return text.en;
}

/** Simple `{key}` interpolation helper compatible across all locales. */
export function interpolate(
  template: string,
  params: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : `{${key}}`,
  );
}
