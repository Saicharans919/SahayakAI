import type { Language } from "../i18n";

type PilotLanguage = "en" | "hi" | "te";
function pilot(language: Language | null | undefined): PilotLanguage {
  return language === "en" || language === "hi" || language === "te" ? language : "te";
}

const loading: Record<PilotLanguage, string> = {
  en: "Opening this page…",
  hi: "पन्ना खुल रहा है…",
  te: "పేజీ తెరుచుకుంటోంది…",
};

// Do not read account or stored preferences here: this fallback is also used
// before any provider mounts on the private, no-write practice route.
export function ScreenLoading({ language = "te" }: { language?: Language | null }) {
  const locale = pilot(language);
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

const recovery: Record<PilotLanguage, readonly [string, string]> = {
  en: ["This page couldn’t open.", "Try again"],
  te: ["పేజీ తెరుచుకోలేదు.", "మళ్లీ ప్రయత్నించండి"],
  hi: ["पन्ना नहीं खुल पाया।", "फिर कोशिश करें"],
};

// This recovery action must work even when the app or its catalog cannot load.
export function StartupRecovery({ language }: { language: Language }) {
  const locale = pilot(language);
  const [message, retry] = recovery[locale];
  return <main role="alert" lang={locale} className="mx-auto max-w-md p-4 text-ink">
    <p>{message}</p>
    <button type="button" className="mt-3 min-h-[48px] rounded-xl border px-4" onClick={() => window.location.reload()}>
      {retry}
    </button>
  </main>;
}
