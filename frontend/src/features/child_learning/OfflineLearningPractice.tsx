import { useState } from "react";
import type { CanvasLocale } from "../founder_canvas/model";
import { audienceButton } from "../../screens/AudienceGate";

const copy = {
  en: { title: "Learning practice", note: "This is a made-up example. Nothing is saved or bought.", story: "Five notebooks cost ₹10 each. Three are sold for ₹15 each. How many notebooks are left?", left: "2 notebooks", wrong: "3 notebooks", answer: "Two are left: 5 − 3 = 2. The pretend sales total is 3 × ₹15 = ₹45; this is not profit.", tryAgain: "Try subtracting the three sold notebooks from five.", exit: "Back to start" },
  te: { title: "నేర్చుకునే అభ్యాసం", note: "ఇది ఊహా ఉదాహరణ. ఏదీ సేవ్ చేయం లేదా కొనము.", story: "ఐదు నోట్‌బుక్స్ ఒక్కొక్కటి ₹10. మూడింటిని ఒక్కొక్కటి ₹15కు అమ్మారు. ఎన్ని మిగిలాయి?", left: "2 నోట్‌బుక్స్", wrong: "3 నోట్‌బుక్స్", answer: "రెండు మిగిలాయి: 5 − 3 = 2. ఊహా అమ్మకం మొత్తం 3 × ₹15 = ₹45; ఇది లాభం కాదు.", tryAgain: "ఐదింటిలో అమ్మిన మూడింటిని తీసివేయండి.", exit: "మొదటికి వెళ్లండి" },
  hi: { title: "सीखने का अभ्यास", note: "यह काल्पनिक उदाहरण है। कुछ सहेजा या खरीदा नहीं जाएगा।", story: "पाँच कॉपियों की कीमत ₹10 प्रति कॉपी है। तीन कॉपियाँ ₹15 प्रति कॉपी में बेचीं। कितनी बचीं?", left: "2 कॉपियाँ", wrong: "3 कॉपियाँ", answer: "दो बचीं: 5 − 3 = 2। काल्पनिक बिक्री की कुल रकम 3 × ₹15 = ₹45 है; यह मुनाफ़ा नहीं है।", tryAgain: "पाँच में से बेची गई तीन कॉपियाँ घटाएँ।", exit: "शुरू में वापस जाएँ" },
} as const;
export function OfflineLearningPractice({ locale, onExit }: { locale: CanvasLocale; onExit: () => void }) {
  const [answer, setAnswer] = useState<"correct" | "retry" | null>(null);
  const c = copy[locale];
  return <main data-testid="offline-learning-practice" lang={locale} className="mx-auto max-w-lg min-w-0 space-y-4 p-4 sm:p-8">
    <h1 className="text-2xl font-extrabold break-words">{c.title}</h1>
    <p className="text-inkMuted">{c.note}</p>
    <p>{c.story}</p>
    <div className="grid gap-3">
      <button type="button" data-testid="offline-learning-two" className={audienceButton} onClick={() => setAnswer("correct")}>{c.left}</button>
      <button type="button" data-testid="offline-learning-three" className={audienceButton} onClick={() => setAnswer("retry")}>{c.wrong}</button>
    </div>
    {answer && <p role="status" className="rounded-xl border border-borderStrong p-3">{answer === "correct" ? c.answer : c.tryAgain}</p>}
    <button type="button" data-testid="offline-learning-exit" className={audienceButton} onClick={onExit}>{c.exit}</button>
  </main>;
}
