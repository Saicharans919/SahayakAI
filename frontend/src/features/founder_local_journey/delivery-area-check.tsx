import { useLayoutEffect, useRef } from "react";
import type { CanvasLocale } from "../founder_canvas/model";
import type { DeliveryCheckAction } from "./model";

type Scope = "founderStated" | "unknown";
type Copy = Readonly<{ open: string; status: string; question: Record<Scope, string>; close: string }>;

export const deliveryAreaCopy: Record<CanvasLocale, Copy> = {
  en: {
    open: "Check where I’d deliver", status: "Paper practice only. We haven’t checked whether delivery is possible.",
    question: {
      founderStated: "For the delivery area you entered, what would you need to check on paper before promising delivery in this practice?",
      unknown: "If this practice needed delivery, which area would you write down as the delivery area?",
    },
    close: "Back to review",
  },
  te: {
    open: "ఎక్కడికి డెలివరీ చేస్తానో చూడాలి", status: "ఇది కాగితం మీద చేసే సాధన మాత్రమే. డెలివరీ చేయగలరో లేదో మేము తనిఖీ చేయలేదు.",
    question: {
      founderStated: "మీరు రాసిన ప్రాంతానికి ఈ సాధనలో డెలివరీ చేస్తానని చెప్పేముందు, కాగితం మీద ఏ విషయం చూసుకోవాలి?",
      unknown: "ఈ సాధనలో డెలివరీ అవసరమైతే, డెలివరీ చేసే ప్రాంతంగా ఏ ప్రాంతాన్ని రాసుకుంటారు?",
    },
    close: "మళ్లీ సమీక్షకు",
  },
  hi: {
    open: "कहाँ डिलीवरी करूँ, देखें", status: "यह सिर्फ़ कागज़ पर अभ्यास है। डिलीवरी हो सकती है या नहीं, हमने इसकी जाँच नहीं की है।",
    question: {
      founderStated: "आपने जो डिलीवरी इलाका लिखा है, वहाँ इस अभ्यास में डिलीवरी का वादा करने से पहले कागज़ पर क्या जाँचेंगे?",
      unknown: "इस अभ्यास में अगर डिलीवरी करनी हो, तो डिलीवरी के लिए कौन-सा इलाका लिखेंगे?",
    },
    close: "फिर से समीक्षा देखें",
  },
};

const id = (suffix: string) => "local-founder-delivery-check-" + suffix;
const button = "min-h-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2 text-left font-semibold break-words";

export function DeliveryAreaCheck({ locale, scope, open, onAction }: {
  locale: CanvasLocale; scope: Scope; open: boolean; onAction: (action: DeliveryCheckAction["type"]) => void;
}) {
  const c = deliveryAreaCopy[locale];
  const wasOpen = useRef(open), trigger = useRef<HTMLButtonElement>(null), statement = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (open) statement.current?.focus();
    else if (wasOpen.current) trigger.current?.focus();
    wasOpen.current = open;
  }, [open]);
  if (!open) return <button type="button" ref={trigger} className={button} data-testid={id("open")} aria-expanded={false}
    onClick={() => onAction("openDeliveryCheck")}>{c.open}</button>;
  return <section className="space-y-2 rounded-xl border border-borderSubtle p-3" aria-label={c.open}
    data-testid={id("panel")} data-status="notVerified" data-scope={scope}>
    <p ref={statement} tabIndex={-1} data-testid={id("status")}><strong>{c.status}</strong></p>
    <p data-testid={id("question")}>{c.question[scope]}</p>
    <button type="button" className={button} data-testid={id("close")} onClick={() => onAction("closeDeliveryCheck")}>
      {c.close}
    </button>
  </section>;
}
