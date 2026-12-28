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
export function AudienceGate({ locale, onAdult, onLearning, onLanguage, onSignIn }: {
  locale: CanvasLocale; onAdult: () => void; onLearning: () => void; onLanguage: () => void; onSignIn?:()=>void;
}) {
  const c = copy[locale];
  const direct={en:{title:"What would you like to do?",note:"Adults can sign in or check an idea privately. Under 18 or unsure? Choose learning.",owner:"I run a business — sign in (18+)",guide:"I want to start or check a business (adult)",learning:"Learn about business (under 18 or unsure)"},te:{title:"మీరు ఏం చేయాలనుకుంటున్నారు?",note:"18 ఏళ్లు నిండితే ఖాతాలోకి వెళ్లండి లేదా వ్యాపార ఆలోచనను ఇక్కడ చూసుకుందాం. 18 లోపు ఉంటే లేదా వయసు గురించి సందేహముంటే నేర్చుకునే భాగాన్ని ఎంచుకోండి.",owner:"నాకు వ్యాపారం ఉంది — సైన్ ఇన్ (18+)",guide:"వ్యాపార ఆలోచనను చూద్దాం (18+)",learning:"వ్యాపారం గురించి నేర్చుకోవాలి (18 లోపు / తెలియదు)"},hi:{title:"आप क्या करना चाहते हैं?",note:"18 साल या उससे ज़्यादा उम्र है तो साइन इन करें या अपने विचार पर बात करें। कम उम्र या तय नहीं? सीखने वाला विकल्प चुनें।",owner:"मेरा कारोबार है — साइन इन (18+)",guide:"कारोबार शुरू करना है या विचार जाँचना है (18+)",learning:"कारोबार के बारे में सीखें (18 से कम / पता नहीं)"}} as const;
  const d=direct[locale];
  return <main data-testid="audience-gate" lang={locale} className="practice-page">
    <header className="practice-heading">
      <h1>{onSignIn?d.title:c.title}</h1>
      <p>{onSignIn?d.note:c.note}</p>
    </header>
    <div className="practice-choices">
      {onSignIn&&<button type="button" data-testid="auth-test-sign-in" className={audienceButton} onClick={onSignIn}><BriefcaseBusiness aria-hidden="true" focusable="false"/><span>{d.owner}</span><ChevronRight className="practice-arrow" aria-hidden="true" focusable="false"/></button>}
      <button type="button" data-testid="audience-adult" className={audienceButton} onClick={onAdult}>
        <BriefcaseBusiness aria-hidden="true" focusable="false" /><span>{onSignIn?d.guide:c.adult}</span><ChevronRight className="practice-arrow" aria-hidden="true" focusable="false" />
      </button>
      <button type="button" data-testid="audience-learning" className={audienceButton} onClick={onLearning}>
        <BookOpen aria-hidden="true" focusable="false" /><span>{onSignIn?d.learning:c.learning}</span><ChevronRight className="practice-arrow" aria-hidden="true" focusable="false" />
      </button>
    </div>
    <button type="button" data-testid="audience-language" className="practice-back" onClick={onLanguage}>
      <ArrowLeft aria-hidden="true" focusable="false" />{c.back}
    </button>
  </main>;
}
