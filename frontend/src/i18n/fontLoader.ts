import type { Language } from "./index";

// Phase-one builds load Telugu, Hindi and Latin fonts statically in main.tsx.
// Keep these compatibility calls harmless: even unreachable CSS imports would
// emit inactive Kannada/Tamil/Malayalam font files for service-worker precache.
// Reintroduce their assets only with a separately approved language rollout.
export async function ensureLanguageFontLoaded(_language: Language): Promise<void> {}

export function preloadAllLanguageFonts(): void {}
