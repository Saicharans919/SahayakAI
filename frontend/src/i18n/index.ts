import en from "./en.json";
import hi from "./hi.json";
import kn from "./kn.json";
import ml from "./ml.json";
import ta from "./ta.json";
import te from "./te.json";

export type Language = "te" | "hi" | "kn" | "ta" | "ml" | "en";
export type Bcp47Language = "te-IN" | "hi-IN" | "kn-IN" | "ta-IN" | "ml-IN" | "en-IN";
export type TranslationBundle = typeof te;

export const LANGUAGE_META: ReadonlyArray<{
  short: Language;
  bcp47: Bcp47Language;
  nativeLabel: string;
  englishLabel: string;
}> = [
  { short: "te", bcp47: "te-IN", nativeLabel: "తెలుగు", englishLabel: "Telugu" },
  { short: "hi", bcp47: "hi-IN", nativeLabel: "हिन्दी", englishLabel: "Hindi" },
  { short: "kn", bcp47: "kn-IN", nativeLabel: "ಕನ್ನಡ", englishLabel: "Kannada" },
  { short: "ta", bcp47: "ta-IN", nativeLabel: "தமிழ்", englishLabel: "Tamil" },
  { short: "ml", bcp47: "ml-IN", nativeLabel: "മലയാളം", englishLabel: "Malayalam" },
  { short: "en", bcp47: "en-IN", nativeLabel: "English", englishLabel: "English" },
];

const BUNDLES: Record<Language, TranslationBundle> = {
  te,
  hi,
  kn,
  ta,
  ml,
  en,
};

/** A stored/server-provided language is never authority to activate a draft pack.
 * Leave the locale undecided if an unavailable language was requested.
 * getTranslations deliberately retains all bundles for QA and translation parity.
 */
export function resolveEnabledLanguage(
  code: string | null | undefined,
  betaEnabled = false,
): Language | null {
  const short = code?.split("-")[0]?.toLowerCase();
  if (short === "te" || short === "hi" || short === "en") return short;
  if (betaEnabled && (short === "kn" || short === "ta" || short === "ml")) return short;
  return null;
}

export function toShortLanguage(code: string | null | undefined): Language {
  const short = (code ?? "te").split("-")[0]?.toLowerCase() ?? "te";
  if (short === "hi" || short === "kn" || short === "ta" || short === "ml" || short === "en") {
    return short;
  }
  return "te";
}

export function toBcp47Language(lang: Language | string): Bcp47Language {
  const short = toShortLanguage(lang);
  const found = LANGUAGE_META.find((item) => item.short === short);
  return found ? found.bcp47 : "te-IN";
}

export function getTranslations(lang: Language): TranslationBundle {
  return BUNDLES[lang] ?? te;
}
