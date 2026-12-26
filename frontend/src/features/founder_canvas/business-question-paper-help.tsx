import { useLayoutEffect, useRef, useState } from "react";
import type { CanvasLocale } from "./model";

export const questionPaperHelpCopy = {
  en: {
    open: "Paper practice options",
    separate: "This is separate from your question. Choose a made-up exercise only if you want to practise.",
    buyer: "Practise finding a first customer",
    step: "On paper, choose one kind of buyer. Write what you’d show them and one thing you’d look for to tell if they’re interested.",
    close: "Close paper practice",
  },
  te: {
    open: "కాగితం మీద సాధనకు ఎంపికలు",
    separate: "దీనికి మీ ప్రశ్నతో సంబంధం లేదు. సాధన చేయాలనుకుంటేనే ఒక ఊహా పని ఎంచుకోండి.",
    buyer: "మొదటి కస్టమర్‌ని వెతకడం సాధన చేయండి",
    step: "కాగితం మీద ఒక రకం కొనేవాళ్లను ఎంచుకోండి. వాళ్లకు ఏం చూపిస్తారో, వాళ్లకు ఆసక్తి ఉందో లేదో ఎలా గమనిస్తారో ఒక్క మాటలో రాయండి.",
    close: "సాధన మూసేయండి",
  },
  hi: {
    open: "कागज़ पर अभ्यास के विकल्प",
    separate: "यह आपके सवाल से अलग है। अभ्यास करना चाहें, तभी कोई काल्पनिक काम चुनें।",
    buyer: "पहला ग्राहक ढूँढने का अभ्यास करें",
    step: "कागज़ पर एक तरह के खरीदार चुनें। लिखें कि उन्हें क्या दिखाएँगे और किस एक बात से पता चलेगा कि उन्हें दिलचस्पी है।",
    close: "अभ्यास बंद करें",
  },
} as const;

const id = (part: string) => "founder-canvas-question-paper-help-" + part;
const button = "min-h-[48px] max-w-full break-words rounded-xl border border-borderStrong px-4 py-2 text-left font-semibold";
type View = "closed" | "pick" | "paper";

// Receives only an opaque revocable lease, never the question, guide, founder
// details or a navigation callback. This exercise answers no checked question.
export function QuestionPaperPracticeHelp({ locale, receipt, current }: {
  locale: CanvasLocale; receipt: object; current: () => boolean;
}) {
  const copy = questionPaperHelpCopy[locale];
  const [selection, setSelection] = useState<Readonly<{ receipt: object; view: View }> | null>(null);
  const view = selection?.receipt === receipt ? selection.view : "closed";
  const trigger = useRef<HTMLButtonElement>(null);
  const statement = useRef<HTMLParagraphElement>(null);
  const prior = useRef({ receipt, view });
  const committed = useRef<object | null>(null);
  const renderToken = {};
  useLayoutEffect(() => {
    committed.current = renderToken;
    return () => { committed.current = null; };
  }, [renderToken]);
  useLayoutEffect(() => {
    if (view !== "closed") statement.current?.focus();
    else if (prior.current.receipt === receipt && prior.current.view !== "closed") trigger.current?.focus();
    prior.current = { receipt, view };
  }, [receipt, view]);

  function move(next: View) {
    if (committed.current !== renderToken || !current()) return;
    // Retire retained callbacks synchronously, including during a batched Close.
    committed.current = null;
    setSelection({ receipt, view: next });
  }

  if (view === "closed") return <button type="button" ref={trigger} className={button} aria-expanded={false}
    data-testid={id("open")} onClick={() => move("pick")}>{copy.open}</button>;

  return <section className="space-y-2 rounded-xl border border-borderSubtle p-3" aria-label={copy.open}
    data-testid={id("panel")}>
    {view === "pick" ? <>
      <p ref={statement} tabIndex={-1} data-testid={id("separate")}>{copy.separate}</p>
      <button type="button" className={button} data-testid={id("buyer")} onClick={() => move("paper")}>{copy.buyer}</button>
    </> : <>
      <p className="text-sm">{copy.separate}</p>
      <p ref={statement} tabIndex={-1} data-testid={id("step")}>{copy.step}</p>
    </>}
    <button type="button" className={button} data-testid={id("close")} onClick={() => move("closed")}>{copy.close}</button>
  </section>;
}
