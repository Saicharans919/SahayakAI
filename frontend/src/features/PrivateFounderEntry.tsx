import { useLayoutEffect, useRef, useState, type ComponentType } from "react";

type Locale = "te" | "hi" | "en";
type JourneyProps = { initialLocale?: Locale; onExit: () => void };
type Screen = Readonly<{ kind: "choose" | "practice"; locale: Locale; key: number }>;
const languages = [
  { locale: "te", name: "తెలుగు" },
  { locale: "hi", name: "हिन्दी" },
  { locale: "en", name: "English" },
] as const;
const copy: Readonly<Record<Locale, Readonly<{ title: string; intro: string; privacy: string; choose: string; start: string }>>> = {
  te: {
    title: "మీ చిన్న వ్యాపార ఆలోచనను చూసుకోండి",
    intro: "మీ భాషలో, మీకు అనుకూలమైన సమయంలో ఒక చిన్న ప్రయత్నాన్ని సిద్ధం చేసుకోండి.",
    privacy: "ఖాతా అవసరం లేదు. ఇది ప్రైవేట్‌గా చేసే అభ్యాసం. బయటకు వెళ్తే ఈ అభ్యాస వివరాలు తొలగిపోతాయి.",
    choose: "మీ భాష ఎంచుకోండి", start: "ప్రైవేట్ అభ్యాసం మొదలుపెట్టండి",
  },
  hi: {
    title: "अपने छोटे कारोबार का विचार देखें",
    intro: "अपनी भाषा में, अपने समय पर एक छोटा अभ्यास तैयार करें।",
    privacy: "खाता ज़रूरी नहीं है। यह निजी अभ्यास है। अभ्यास से बाहर निकलने पर भरी हुई जानकारी मिट जाएगी।",
    choose: "अपनी भाषा चुनें", start: "निजी अभ्यास शुरू करें",
  },
  en: {
    title: "Try a small business plan",
    intro: "Work through one small trial in your own language, at your own pace.",
    privacy: "No account is needed. This is private practice. Leaving the practice clears what you entered.",
    choose: "Choose your language", start: "Start private practice",
  },
};
const option = "min-h-[48px] min-w-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2 font-semibold text-ink";

export default function PrivateFounderEntry({ Journey, isCurrent }: {
  Journey: ComponentType<JourneyProps>; isCurrent: () => boolean;
}) {
  const [screen, setScreen] = useState<Screen>({ kind: "choose", locale: "te", key: 0 });
  const live = useRef(screen);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (screen.kind === "choose" && isCurrent()) heading.current?.focus();
    // Focus once on arrival or after Exit, not when a language button is pressed.
  }, [screen.kind, screen.key, isCurrent]);

  const publish = (next: Screen) => {
    if (live.current !== screen || !isCurrent()) return;
    // Retire old Start and Exit in the same event turn, before React commits.
    live.current = next;
    setScreen(next);
  };
  if (screen.kind === "practice") return <Journey key={screen.key} initialLocale={screen.locale}
    onExit={() => publish({ kind: "choose", locale: screen.locale, key: screen.key + 1 })} />;

  const c = copy[screen.locale];
  return <main lang={screen.locale} className="mx-auto max-w-lg space-y-5 px-4 py-8 text-ink" data-testid="private-founder-entry">
    <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold">{c.title}</h1>
    <p>{c.intro}</p>
    <p className="rounded-xl bg-surfaceSubtle p-3">{c.privacy}</p>
    <fieldset className="space-y-2">
      <legend className="font-semibold">{c.choose}</legend>
      <div className="flex flex-wrap gap-2">
        {languages.map(item => <button key={item.locale} type="button" className={option}
          lang={item.locale} aria-pressed={screen.locale === item.locale} data-testid={"private-founder-language-" + item.locale}
          onClick={() => { if (screen.locale !== item.locale) publish({ ...screen, locale: item.locale }); }}>{item.name}</button>)}
      </div>
    </fieldset>
    <button type="button" className={option + " bg-primarySoft border-primary"} data-testid="private-founder-start"
      onClick={() => publish({ kind: "practice", locale: screen.locale, key: screen.key + 1 })}>{c.start}</button>
  </main>;
}
