import { lazy, Suspense, type ComponentType, type ReactNode } from "react";
import type { CanvasLocale } from "../founder_canvas/model";

const copy = {
  en: { loading: "Opening cost checks…", held: "The cost checks could not open. No cost review is confirmed here." },
  te: { loading: "ఖర్చుల తనిఖీలు తెరుస్తున్నాం…", held: "ఖర్చుల తనిఖీలు తెరుచుకోలేదు. ఇక్కడ ఖర్చుల లెక్క నిర్ధారించలేదు." },
  hi: { loading: "खर्च की जाँच खुल रही है…", held: "खर्च की जाँच नहीं खुल पाई। यहाँ खर्च की पुष्टि नहीं हुई है।" },
} as const;

/** Only a chunk import failure becomes a local unavailable notice. A render
 * error from the loaded financial component still reaches the existing screen
 * error boundary, rather than concealing a possible authority defect. */
export function lazyReviewTool<P extends { locale: CanvasLocale }>(load: () => Promise<{ default: ComponentType<P> }>) {
  return lazy(() => load().catch(() => ({ default: ({ locale }: P) =>
    <p role="alert" lang={locale} data-testid="local-founder-cost-check-held">{copy[locale].held}</p> })));
}

/** Loading/failure of an optional reviewed cost tool never replaces the primary
 * question, reviewed plan summary or no-spend path. No fallback or retry that
 * could manufacture a reviewed result. */
export function OptionalReviewTool({ locale, children }: { locale: CanvasLocale; children: ReactNode }) {
  return <Suspense fallback={<p role="status" lang={locale} data-testid="local-founder-cost-check-loading">{copy[locale].loading}</p>}>
      {children}
    </Suspense>;
}
