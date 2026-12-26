import { useLayoutEffect, useRef, useState } from "react";
import { customerGoalChoices, type CustomerGoalChoice, type CustomerGoalReceipt } from "./customer-goal.ts";
import type { CanvasLocale } from "./model";

const words = {
  en: {
    open: "Choose what you want to practise", prompt: "What help do you want? We haven't chosen for you.",
    choice: { ownFirstBuyer: "I want to practise finding my first buyer", existingOrder: "I’m asking about an existing order",
      quoteOrDescribe: "I’m describing something or quoting someone", unsure: "I’m not sure" },
    first: "This would open the existing paper practice. It won't contact anyone or create an order.",
    existing: "On paper, what is the last step for this order that you can check in your own notes?",
    neutral: "No exercise chosen. You can leave this here or reword your question.",
    idea: "What would you offer for this practice? Add it to your idea first.",
    buyer: "Who would you try asking first? Add a kind of buyer in the idea details, not a person's name.",
    stop: "Leave this here", next: "Continue to first-buyer practice",
  },
  te: {
    open: "ఏది సాధన చేయాలో ఎంచుకోండి", prompt: "మీకు ఏ సహాయం కావాలి? మేము మీ బదులు ఎంచుకోలేదు.",
    choice: { ownFirstBuyer: "నా మొదటి కస్టమర్‌ను ఎలా వెతకాలో సాధన చేయాలి", existingOrder: "ఇప్పటికే ఉన్న ఆర్డర్ గురించి అడుగుతున్నాను",
      quoteOrDescribe: "జరిగింది చెబుతున్నాను లేదా ఇంకొకరి మాటలు చెబుతున్నాను", unsure: "ఇంకా తెలియదు" },
    first: "ఇది కాగితంపై చేసే సాధనను మాత్రమే తెరుస్తుంది. ఎవరికీ సమాచారం వెళ్లదు, ఆర్డర్ కూడా పెట్టదు.",
    existing: "కాగితంపై చూసుకోండి: మీ నోట్స్‌లో ఈ ఆర్డర్ గురించి నిర్ధారించగల చివరి దశ ఏది?",
    neutral: "ఏ సాధననూ ఎంచుకోలేదు. ఇక్కడే ఆపవచ్చు లేదా ప్రశ్నను మళ్లీ రాయవచ్చు.",
    idea: "ఈ సాధనలో ఏది అమ్మాలనుకుంటున్నారు? ముందు మీ ఆలోచనలో రాయండి.",
    buyer: "ముందుగా ఎలాంటి కస్టమర్‌ను అడుగుతారు? ఆలోచన వివరాల్లో ఆ రకాన్ని రాయండి, వ్యక్తి పేరు కాదు.",
    stop: "ఇక్కడే ఆపండి", next: "మొదటి కస్టమర్ సాధనకు వెళ్లండి",
  },
  hi: {
    open: "चुनें कि किस बात का अभ्यास करना है", prompt: "आपको किस बात में मदद चाहिए? हमने आपकी ओर से नहीं चुना है।",
    choice: { ownFirstBuyer: "मैं अपना पहला खरीदार ढूँढने का अभ्यास करना चाहता हूँ", existingOrder: "मैं पहले से दिए गए ऑर्डर के बारे में पूछ रहा हूँ",
      quoteOrDescribe: "मैं कोई बात बता रहा हूँ या किसी की बात दोहरा रहा हूँ", unsure: "अभी पक्का नहीं है" },
    first: "इससे सिर्फ़ कागज़ पर करने वाला अभ्यास खुलेगा। न किसी से संपर्क होगा, न ऑर्डर बनेगा।",
    existing: "कागज़ पर देखें: इस ऑर्डर का आख़िरी कौन-सा कदम आप अपने नोट्स में जाँच सकते हैं?",
    neutral: "कोई अभ्यास नहीं चुना गया। चाहें तो यहीं रुकें या सवाल फिर से लिखें।",
    idea: "इस अभ्यास में क्या बेचेंगे? पहले अपनी योजना में लिखें।",
    buyer: "पहले किस तरह के खरीदार से पूछेंगे? योजना की जानकारी में खरीदार का प्रकार लिखें, किसी का नाम नहीं।",
    stop: "यहीं रुकें", next: "पहला खरीदार ढूँढने का अभ्यास खोलें",
  },
} as const;
const id = (part: string) => "founder-canvas-question-goal-" + part;
const button = "min-h-[48px] max-w-full break-words rounded-xl border border-borderStrong px-4 py-2 text-left font-semibold";

type Props = Readonly<{
  locale: CanvasLocale; stamp: object; ideaReady: boolean; buyerReady: boolean; current: () => boolean;
  issue: (choice: CustomerGoalChoice) => CustomerGoalReceipt | null;
  revoke: (receipt: CustomerGoalReceipt) => void;
  follow: (receipt: CustomerGoalReceipt) => void;
}>;
type Frame = Readonly<{ open: boolean; choice: CustomerGoalChoice | null; receipt: CustomerGoalReceipt | null }>;
const closed: Frame = { open: false, choice: null, receipt: null };

export function CustomerGoalView({ locale, stamp, ideaReady, buyerReady, current, issue, revoke, follow }: Props) {
  const c = words[locale];
  const [selection, setSelection] = useState<Readonly<{ stamp: object; frame: Frame }> | null>(null);
  const frame = selection?.stamp === stamp ? selection.frame : closed;
  const setFrame = (next: Frame) => setSelection({ stamp, frame: next });
  const committed = useRef<object | null>(null);
  const token = {};
  useLayoutEffect(() => {
    committed.current = token;
    return () => { committed.current = null; };
  }, [token]);
  function canAct() { return committed.current === token && current(); }
  function open() {
    if (!canAct()) return;
    committed.current = null;
    setFrame({ ...closed, open: true });
  }
  function choose(choice: CustomerGoalChoice) {
    if (!canAct() || !frame.open || choice === frame.choice) return;
    committed.current = null;
    if (frame.receipt) revoke(frame.receipt);
    setFrame({ open: true, choice, receipt: choice === "ownFirstBuyer" && ideaReady && buyerReady ? issue(choice) : null });
  }
  function close() {
    if (!canAct()) return;
    committed.current = null;
    if (frame.receipt) revoke(frame.receipt);
    setFrame(closed);
  }
  function continueToPractice() {
    if (!canAct() || frame.choice !== "ownFirstBuyer" || !frame.receipt || !ideaReady || !buyerReady) return;
    committed.current = null;
    follow(frame.receipt);
  }
  if (!frame.open) return <button type="button" className={button} data-testid={id("open")}
    onClick={open}>{c.open}</button>;
  return <section aria-label={c.open} data-testid={id("panel")} className="min-w-0 space-y-2 rounded-xl border border-borderSubtle p-3">
    <fieldset className="min-w-0 space-y-2">
      <legend>{c.prompt}</legend>
      <div className="flex flex-wrap gap-2">{customerGoalChoices.map(choice =>
        <button key={choice} type="button" className={button} data-testid={id(choice)}
          aria-pressed={frame.choice === choice} onClick={() => choose(choice)}>{c.choice[choice]}</button>)}</div>
    </fieldset>
    <div aria-live="polite">
      {frame.choice === "ownFirstBuyer" && <>
        {(!ideaReady || !buyerReady) ? <p data-testid={id("need-context")} data-field={!ideaReady ? "idea" : "buyer"}>
          {!ideaReady ? c.idea : c.buyer}
        </p> : <p data-testid={id("first-buyer")}>{c.first}</p>}
      </>}
      {frame.choice === "existingOrder" && <p data-testid={id("existing-paper")}>{c.existing}</p>}
      {(frame.choice === "quoteOrDescribe" || frame.choice === "unsure") && <p data-testid={id("neutral")}>{c.neutral}</p>}
    </div>
    {frame.choice === "ownFirstBuyer" && frame.receipt && ideaReady && buyerReady && <button type="button" className={button}
      data-testid="founder-canvas-question-follow" data-practice="firstCustomer" onClick={continueToPractice}>{c.next}</button>}
    <button type="button" className={button} data-testid={id("close")} onClick={close}>{c.stop}</button>
  </section>;
}
