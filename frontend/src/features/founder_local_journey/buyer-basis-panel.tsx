import { useState } from "react";
import type { CanvasLocale } from "../founder_canvas/model";
import { observedBuyerSignals, type BuyerBasis } from "./buyer-basis";
import { buyerCopy } from "./copy";
import type { AcceptedBuyerCheck, BuyerAction } from "./model";

const id = (suffix: string) => "local-founder-buyer-" + suffix;
const btn = "min-h-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2 text-left font-semibold break-words";

export function BuyerBasisCheck({ reviewed, locale }: { reviewed: AcceptedBuyerCheck; locale: CanvasLocale }) {
  const c = buyerCopy[locale];
  return <div className="space-y-1" data-testid={id("result")} data-basis={reviewed.basis.state}
    data-check={reviewed.next.check} data-source-status={reviewed.sourceStatus} aria-live="polite">
    <p><strong>{c.checkTitle}:</strong> {c.checks[reviewed.next.check]}</p>
    <p className="text-sm">{c.notDemand}</p>
  </div>;
}

export function BuyerBasisPanel({ basis, check, locale, onAction }: {
  basis: BuyerBasis; check: AcceptedBuyerCheck | null; locale: CanvasLocale; onAction: (action: BuyerAction) => void;
}) {
  const c = buyerCopy[locale];
  const [showSignals, setShowSignals] = useState(basis.state === "founderObserved");
  const select = (value: BuyerBasis) => onAction({ type: "selectBuyer", basis: value });
  return <section id={id("panel")} data-testid={id("panel")} aria-label={c.title} className="space-y-3 rounded-xl border border-borderSubtle p-3">
    <p className="text-sm">{c.intro}</p>
    <fieldset className="space-y-2">
      <legend className="font-semibold">{c.basis}</legend>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} data-testid={id("unknown")} aria-pressed={!showSignals && basis.state === "unknown"}
          onClick={() => { setShowSignals(false); select({ state: "unknown" }); }}>{c.unknown}</button>
        <button type="button" className={btn} data-testid={id("hypothesis")} aria-pressed={!showSignals && basis.state === "founderHypothesis"}
          onClick={() => { setShowSignals(false); select({ state: "founderHypothesis" }); }}>{c.hypothesis}</button>
        <button type="button" className={btn} data-testid={id("observed")} aria-pressed={showSignals || basis.state === "founderObserved"}
          onClick={() => { setShowSignals(true); select({ state: "unknown" }); }}>{c.observed}</button>
      </div>
      {(showSignals || basis.state === "founderObserved") && <div className="flex flex-wrap gap-2">
        {observedBuyerSignals.map(signal => <button type="button" key={signal} className={btn}
          data-testid={id(signal)} aria-pressed={basis.state === "founderObserved" && basis.signal === signal}
          onClick={() => select({ state: "founderObserved", signal })}>{c.signals[signal]}</button>)}
      </div>}
    </fieldset>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={btn + " bg-primarySoft"} data-testid={id("review")}
        disabled={showSignals && basis.state !== "founderObserved"}
        onClick={() => onAction({ type: "reviewBuyer" })}>{c.review}</button>
      <button type="button" className={btn} data-testid={id("close")} onClick={() => onAction({ type: "closeBuyer" })}>{c.close}</button>
    </div>
    {check && <BuyerBasisCheck locale={locale} reviewed={check} />}
  </section>;
}
