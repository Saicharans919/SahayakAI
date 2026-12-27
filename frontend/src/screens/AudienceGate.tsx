import { ArrowLeft, ChevronRight, BookOpen, BriefcaseBusiness } from "lucide-react";
import type { CanvasLocale } from "../features/founder_canvas/model";

const copy = {
  en: {
    title: "How would you like to use SahayakAI?",
    note: "Choose a way to start. This choice is not saved. Learning practice never opens business records.",
    adult: "Adult exploring business",
    learning: "Learning practice (under 18 / unsure)",
    back: "Choose language again",
    owner: "Sign in to manage my business",
    ownerNote: "Only open business records after choosing to sign in. Nothing from practice is transferred.",
    appearance: "Display",
    light: "Light", dark: "Dark", contrast: "High contrast",
  },
  te: {
    title: "సహాయక్ AIని ఎలా ఉపయోగించాలనుకుంటున్నారు?",
    note: "ఎలా మొదలుపెట్టాలో ఎంచుకోండి. ఈ ఎంపికను సేవ్ చేయం. నేర్చుకునే అభ్యాసంలో వ్యాపార రికార్డులు తెరవవు.",
    adult: "వ్యాపారం గురించి తెలుసుకునే పెద్దవారు",
    learning: "నేర్చుకునే అభ్యాసం (18 లోపు / తెలియదు)",
    back: "మళ్లీ భాషను ఎంచుకోండి",
    owner: "నా వ్యాపారం కోసం ఖాతాలోకి వెళ్లండి",
    ownerNote: "ఖాతాలోకి వెళ్లాలని ఎంచుకున్న తర్వాతే వ్యాపార రికార్డులు తెరవండి. అభ్యాస వివరాలు పంపం.",
    appearance: "తెర రంగులు", light: "వెలుతురు", dark: "చీకటి", contrast: "ఎక్కువ వ్యత్యాసం",
  },
  hi: {
    title: "सहायक AI का इस्तेमाल कैसे करना चाहेंगे?",
    note: "शुरू करने का तरीका चुनें। यह चुनाव सहेजा नहीं जाएगा। सीखने के अभ्यास में कारोबार के रिकॉर्ड नहीं खुलेंगे।",
    adult: "वयस्क, कारोबार के बारे में जानना चाहते हैं",
    learning: "सीखने का अभ्यास (18 से कम / पता नहीं)",
    back: "फिर से भाषा चुनें",
    owner: "अपना कारोबार संभालने के लिए खाते में जाएँ",
    ownerNote: "खाते में जाने का विकल्प चुनने के बाद ही कारोबार के रिकॉर्ड खोलें। अभ्यास की जानकारी नहीं भेजी जाएगी।",
    appearance: "स्क्रीन का रंग", light: "हल्का", dark: "गहरा", contrast: "ज़्यादा अंतर",
  },
} as const;

export const audienceCopy = copy;
export const audienceButton = "practice-choice";
export function AudienceGate({ locale, onAdult, onLearning, onLanguage }: {
  locale: CanvasLocale; onAdult: () => void; onLearning: () => void; onLanguage: () => void;
}) {
  const c = copy[locale];
  return <main data-testid="audience-gate" lang={locale} className="practice-page">
    <header className="practice-heading">
      <h1>{c.title}</h1>
      <p>{c.note}</p>
    </header>
    <div className="practice-choices">
      <button type="button" data-testid="audience-adult" className={audienceButton} onClick={onAdult}>
        <BriefcaseBusiness aria-hidden="true" focusable="false" /><span>{c.adult}</span><ChevronRight className="practice-arrow" aria-hidden="true" focusable="false" />
      </button>
      <button type="button" data-testid="audience-learning" className={audienceButton} onClick={onLearning}>
        <BookOpen aria-hidden="true" focusable="false" /><span>{c.learning}</span><ChevronRight className="practice-arrow" aria-hidden="true" focusable="false" />
      </button>
    </div>
    <button type="button" data-testid="audience-language" className="practice-back" onClick={onLanguage}>
      <ArrowLeft aria-hidden="true" focusable="false" />{c.back}
    </button>
  </main>;
}
