import { afterEach, expect, it, vi } from "vitest";

const load = vi.hoisted(() => ({
  kn: vi.fn(), ta: vi.fn(), ml: vi.fn(),
}));
vi.mock("@fontsource-variable/anek-kannada", () => { load.kn(); return {}; });
vi.mock("@fontsource-variable/anek-tamil", () => { load.ta(); return {}; });
vi.mock("@fontsource-variable/anek-malayalam", () => { load.ml(); return {}; });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  for (const spy of Object.values(load)) spy.mockClear();
});

it.each(["false", "true"])("never imports draft-font assets in Phase 1, regardless of the retired build flag (%s)", async flag => {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_BETA_LANGUAGE_FONTS", flag);
  const { ensureLanguageFontLoaded, preloadAllLanguageFonts } = await import("../i18n/fontLoader");
  preloadAllLanguageFonts();
  for (const lang of ["kn", "ta", "ml", "en", "hi", "te"] as const) await ensureLanguageFontLoaded(lang);
  await vi.dynamicImportSettled();
  for (const spy of Object.values(load)) expect(spy).not.toHaveBeenCalled();
});
