import { useId, useState } from "react";
import type { CanvasLocale } from "./model";
import { learningNext, learningOutcomes, type LearningOutcome } from "./plan-review-learning-model";

export const postTestLearningCopy = {
  en: {
    title: "After a no-spend check",
    prompt: "What did you learn when you tried it outside this practice?",
    boundary: "Choose only if you already tried it without spending. This is your own reflection, not proof of demand or a sale. Nothing is saved or sent.",
    oneChange: "I found one thing I could change",
    notEnough: "I tried it, but I still can’t tell",
    changeSketch: "Change just that one thing on your sketch or in your description. Leave the rest as it was.",
    chooseOneSignal: "Before changing the sketch, pick one thing you’d want to notice next time.",
  },
  te: {
    title: "డబ్బు పెట్టకుండా చేసి చూసిన తర్వాత",
    prompt: "ప్రాక్టీస్ బయట నిజంగా చేసి చూసినప్పుడు ఏం తెలిసింది?",
    boundary: "డబ్బు పెట్టకుండా నిజంగా చేసి ఉంటేనే ఎంచుకోండి. ఇది మీకు తెలిసిన విషయం మాత్రమే. దీంతో అమ్మకం జరిగిందని గానీ, కొనేవాళ్లు ఉన్నారని గానీ తేలదు. ఏదీ సేవ్ చేయం, పంపం.",
    oneChange: "మార్చుకోగల విషయం ఒక్కటి తెలిసింది",
    notEnough: "చేసి చూశాను, కానీ ఇంకా తేలలేదు",
    changeSketch: "మీ బొమ్మలో లేదా మీరు చెప్పే మాటల్లో ఆ ఒక్క విషయమే మార్చండి. మిగతాది అలాగే ఉంచండి.",
    chooseOneSignal: "బొమ్మ మార్చే ముందు, ఈసారి ఏ ఒక్క విషయం గమనించాలో చూసుకోండి.",
  },
  hi: {
    title: "बिना खर्च किए आज़माने के बाद",
    prompt: "जब आपने अभ्यास से बाहर इसे सच में आज़माया, तो क्या समझ आया?",
    boundary: "तभी चुनें जब आपने बिना खर्च किए सच में आज़माया हो। यह बस आपकी अपनी समझ है, माँग या बिक्री का सबूत नहीं। कुछ सहेजा या भेजा नहीं जाता।",
    oneChange: "एक बात समझ आई जिसे मैं बदल सकता हूँ",
    notEnough: "आज़माया, पर अभी कुछ साफ़ नहीं है",
    changeSketch: "अपने चित्र में या बताने के तरीके में बस वही एक बात बदलें। बाकी जैसा है, वैसा रहने दें।",
    chooseOneSignal: "चित्र बदलने से पहले सोचें कि अगली बार किस एक बात पर ध्यान देना है।",
  },
} as const;

// A closed in-memory reflection; this view receives no authored text or data.
export function PostTestLearning({ locale }: { locale: CanvasLocale }) {
  const copy = postTestLearningCopy[locale];
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<LearningOutcome | null>(null);
  const panel = useId();
  const next = learningNext(outcome);
  return <div data-testid="founder-canvas-learning" className="min-w-0 space-y-2 rounded-xl border border-borderSubtle p-3">
    <button type="button" aria-expanded={open} aria-controls={panel}
      data-testid="founder-canvas-learning-toggle"
      className="min-h-[48px] max-w-full break-words rounded-xl text-left font-semibold underline underline-offset-2"
      onClick={() => { setOutcome(null); setOpen(!open); }}>{copy.title}</button>
    <div id={panel} hidden={!open} className="space-y-2">
      {open && <>
        <fieldset className="min-w-0 space-y-2" aria-describedby={panel + "-boundary"}>
          <legend className="max-w-full break-words font-semibold">{copy.prompt}</legend>
          <p id={panel + "-boundary"} className="text-sm text-inkMuted">{copy.boundary}</p>
          {learningOutcomes.map(option => <label key={option}
            className="flex min-h-[48px] min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-borderStrong px-3 py-2">
            <input type="radio" name={panel} value={option} checked={outcome === option}
              data-testid={"founder-canvas-learning-" + option} className="h-5 w-5 shrink-0"
              onChange={() => setOutcome(option)} />
            <span className="min-w-0 break-words">{copy[option]}</span>
          </label>)}
        </fieldset>
        <div aria-live="polite">
          {next && <p data-testid="founder-canvas-learning-next">{copy[next]}</p>}
        </div>
      </>}
    </div>
  </div>;
}
