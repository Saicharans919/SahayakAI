import { useLayoutEffect, useRef } from "react";
import type { CanvasLocale } from "../founder_canvas/model";
import { sellerCheckCopy } from "./copy";
import type { SellerCheckAction } from "./model";

const id = (suffix: string) => "local-founder-seller-check-" + suffix;
const button = "min-h-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2 text-left font-semibold break-words";

export function SellerEvidenceCheck({ locale, scope, open, canChooseNoSpend, onAction }: {
  locale: CanvasLocale; scope: "areaUnknown" | "marketUnresolved"; open: boolean; canChooseNoSpend: boolean;
  onAction: (action: SellerCheckAction["type"]) => void;
}) {
  const c = sellerCheckCopy[locale];
  const wasOpen = useRef(open), trigger = useRef<HTMLButtonElement>(null), statement = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (open) statement.current?.focus();
    else if (wasOpen.current) trigger.current?.focus();
    wasOpen.current = open;
  }, [open]);
  if (!open) return <button type="button" ref={trigger} className={button} data-testid={id("open")} aria-expanded={false}
    onClick={() => onAction("openSellerCheck")}>{c.open}</button>;
  return <section className="space-y-2 rounded-xl border border-borderSubtle p-3" aria-label={c.open}
    data-testid={id("panel")} data-status="noVerifiedPrice" data-scope={scope}>
    <p ref={statement} tabIndex={-1} data-testid={id("status")}><strong>{c.noPrice}</strong></p>
    <p data-testid={id("question")}>{c[scope]}</p>
    {scope === "marketUnresolved" && <p className="text-sm" data-testid={id("basis")}>{c.basis}</p>}
    <p>{c.next}</p>
    <div className="flex flex-wrap gap-2">
      {canChooseNoSpend && <button type="button" className={button + " bg-primarySoft"} data-testid={id("no-spend")}
        onClick={() => onAction("sellerCheckNoSpend")}>{c.noSpend}</button>}
      <button type="button" className={button} data-testid={id("close")} onClick={() => onAction("closeSellerCheck")}>{c.close}</button>
    </div>
  </section>;
}
