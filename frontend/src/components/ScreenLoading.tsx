import type { Language } from "../i18n";

type PilotLanguage = "en" | "hi" | "te";
function displayLocale(language:Language|null|undefined):Language{
  return language==="kn"||language==="ta"||language==="ml"||language==="en"||language==="hi"?language:"te";
}

const loading: Record<Language, string> = {
  kn:"ಪುಟ ತೆರೆಯುತ್ತಿದ್ದೇವೆ.",ta:"பக்கத்தைத் திறக்கிறோம்.",ml:"പേജ് തുറക്കുന്നു.",
  en: "Opening this page…",
  hi: "पन्ना खुल रहा है…",
  te: "పేజీ తెరుచుకుంటోంది…",
};

// Do not read account or stored preferences here: this fallback is also used
// before any provider mounts on the private, no-write practice route.
export function ScreenLoading({ language = "te" }: { language?: Language | null }) {
  const locale = displayLocale(language);
  return <p role="status" lang={locale} className="px-4 py-3 text-base font-medium text-ink">
    {loading[locale]}
  </p>;
}

// Do not open session storage to identify a language before the privacy gate.
export function startupLanguage(): PilotLanguage {
  const preferred = typeof navigator === "undefined" ? [] : navigator.languages;
  for (const tag of preferred ?? []) {
    const language = tag.split("-")[0].toLowerCase();
    if (language === "en" || language === "hi" || language === "te") return language;
  }
  return "te";
}

const recovery: Record<Language, readonly [string, string]> = {
  kn:["ಪುಟ ತೆರೆಯಲಾಗಲಿಲ್ಲ.","ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ"],ta:["பக்கத்தைத் திறக்க முடியவில்லை.","மீண்டும் முயலுங்கள்"],ml:["പേജ് തുറക്കാനായില്ല.","വീണ്ടും ശ്രമിക്കൂ"],
  en: ["This page couldn’t open.", "Try again"],
  te: ["పేజీ తెరుచుకోలేదు.", "మళ్లీ ప్రయత్నించండి"],
  hi: ["पन्ना नहीं खुल पाया।", "फिर कोशिश करें"],
};

// This recovery action must work even when the app or its catalog cannot load.
export function StartupRecovery({ language }: { language: Language }) {
  const locale = displayLocale(language);
  const [message, retry] = recovery[locale];
  return <main role="alert" lang={locale} className="mx-auto max-w-md p-4 text-ink">
    <p>{message}</p>
    <button type="button" className="mt-3 min-h-[48px] rounded-xl border px-4" onClick={() => window.location.reload()}>
      {retry}
    </button>
  </main>;
}
