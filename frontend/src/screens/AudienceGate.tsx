import { ArrowLeft, ChevronRight, BookOpen, BriefcaseBusiness } from "lucide-react";
import type { CanvasLocale } from "../features/founder_canvas/model";

const copy = {
  en: {
    title: "Choose how to use SahayakAI",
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
    title: "సహాయక్ AIని ఎలా వాడాలో ఎంచుకోండి",
    note: "ఎలా మొదలుపెట్టాలో ఎంచుకోండి. ఈ ఎంపికను సేవ్ చేయం. నేర్చుకునే అభ్యాసంలో వ్యాపార రికార్డులు తెరవవు.",
    adult: "వ్యాపారం గురించి తెలుసుకునే పెద్దవారు",
    learning: "నేర్చుకునే అభ్యాసం (18 లోపు / తెలియదు)",
    back: "మళ్లీ భాషను ఎంచుకోండి",
    owner: "నా వ్యాపారం కోసం ఖాతాలోకి వెళ్లండి",
    ownerNote: "ఖాతాలోకి వెళ్లాలని ఎంచుకున్న తర్వాతే వ్యాపార రికార్డులు తెరవండి. అభ్యాస వివరాలు పంపం.",
    appearance: "తెర రంగులు", light: "వెలుతురు", dark: "చీకటి", contrast: "ఎక్కువ వ్యత్యాసం",
  },
  hi: {
    title: "सहायक AI का इस्तेमाल करने का तरीका चुनें",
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
export function AudienceGate({ locale, onAdult, onLearning, onLanguage, onSignIn, onOpenSavedBusiness, ownerPlannerProfile,ownerReturnHint=false,legacyOwnerEntry=false }: {
  locale: CanvasLocale; onAdult: () => void; onLearning: () => void; onLanguage: () => void; onSignIn?:()=>void; onOpenSavedBusiness?:()=>void; ownerPlannerProfile?:"live"|"test"; ownerReturnHint?:boolean; legacyOwnerEntry?:boolean;
}) {
  const c = copy[locale];
  const direct={en:{title:"Choose your next step",note:"Adults can sign in or check an idea privately. Under 18 or unsure? Choose learning.",owner:"I run a business — sign in (18+)",guide:"I want to start or check a business (adult)",learning:"Learn about business (under 18 or unsure)"},te:{title:"మీకు కావాల్సినది ఎంచుకోండి",note:"18 ఏళ్లు నిండితే ఖాతాలోకి వెళ్లండి లేదా వ్యాపార ఆలోచనను ఇక్కడ చూసుకుందాం. 18 లోపు ఉంటే లేదా వయసు గురించి సందేహముంటే నేర్చుకునే భాగాన్ని ఎంచుకోండి.",owner:"నాకు వ్యాపారం ఉంది — సైన్ ఇన్ (18+)",guide:"వ్యాపార ఆలోచనను చూద్దాం (18+)",learning:"వ్యాపారం గురించి నేర్చుకోవాలి (18 లోపు / తెలియదు)"},hi:{title:"अपना अगला कदम चुनें",note:"18 साल या उससे ज़्यादा उम्र है तो साइन इन करें या अपने विचार पर बात करें। कम उम्र या तय नहीं? सीखने वाला विकल्प चुनें।",owner:"मेरा कारोबार है — साइन इन (18+)",guide:"कारोबार शुरू करना है या विचार जाँचना है (18+)",learning:"कारोबार के बारे में सीखें (18 से कम / पता नहीं)"}} as const;
  const d=direct[locale];
  const ownerCopy={en:{note:"Adults can sign in to start or continue their business. Under 18 or unsure? Choose learning.",plan:"Help me start a business — sign in (18+)",owner:"Open my saved business — sign in (18+)",test:"Test example only. Live AI is off."},te:{note:"18 ఏళ్లు నిండినవారు వ్యాపారం మొదలుపెట్టడానికి లేదా కొనసాగించడానికి ఖాతాలోకి వెళ్లవచ్చు. 18 లోపు లేదా సందేహం ఉంటే నేర్చుకునే భాగాన్ని ఎంచుకోండి.",plan:"వ్యాపారం మొదలుపెట్టడానికి సాయం కావాలి — సైన్ ఇన్ (18+)",owner:"సేవ్ చేసిన నా వ్యాపారాన్ని తెరవండి — సైన్ ఇన్ (18+)",test:"కల్పిత పరీక్ష మాత్రమే. లైవ్ AI లేదు."},hi:{note:"18 साल या ज़्यादा उम्र के लोग कारोबार शुरू करने या जारी रखने के लिए साइन इन करें। कम उम्र या तय नहीं? सीखने वाला विकल्प चुनें।",plan:"कारोबार शुरू करने में मदद चाहिए — साइन इन (18+)",owner:"मेरा सेव किया कारोबार खोलें — साइन इन (18+)",test:"केवल काल्पनिक परीक्षण। लाइव AI बंद है।"}}[locale];
  const returnHint=({en:"Returning to your saved business? Sign in again to reopen your saved records. No records are opened on this screen.",te:"సేవ్ చేసిన వ్యాపారానికి తిరిగి వెళ్తున్నారా? మీ ఖాతాలోకి మళ్లీ వెళ్లండి. ఈ తెరపై రికార్డులు తెరవం.",hi:"सेव किए कारोबार में लौटना है? दोबारा साइन इन करें। इस स्क्रीन पर कोई रिकॉर्ड नहीं खुलता।"})[locale];
  const legacyCopy=({
    en:{note:"Sign in for help starting a business or to manage your records. Private practice is not saved or copied to your account. Re-enter and review any details you want to save.",owner:"Start or manage my business — sign in (18+)",start:"Help me start a business — sign in (18+)",saved:"Open my saved business — sign in (18+)",guide:"Try a business idea privately (18+)"},
    te:{note:"వ్యాపారం మొదలుపెట్టడానికి సాయం కావాలన్నా, మీ వ్యాపార లెక్కలు చూసుకోవాలన్నా ఖాతాలోకి వెళ్లండి. ఇక్కడ విడిగా చేసే అభ్యాసం సేవ్ కాదు. సేవ్ చేయాలంటే వివరాలు మళ్లీ రాసి సరిచూసుకోండి.",owner:"వ్యాపారం మొదలుపెట్టాలి లేదా నడపాలి — ఖాతాలోకి వెళ్లండి (18+)",start:"వ్యాపారం మొదలుపెట్టడానికి సాయం కావాలి — ఖాతాలోకి వెళ్లండి (18+)",saved:"నా వ్యాపార లెక్కలు తెరవండి — ఖాతాలోకి వెళ్లండి (18+)",guide:"వ్యాపార ఆలోచనను విడిగా చూసుకుంటాను (18+)"},
    hi:{note:"कारोबार शुरू करने में मदद चाहिए या अपना हिसाब देखना है, तो साइन इन करें। निजी अभ्यास खाते में सेव या कॉपी नहीं होगा। सेव करने के लिए जानकारी फिर भरकर जाँच लें।",owner:"कारोबार शुरू करें या चलाएँ — साइन इन (18+)",start:"कारोबार शुरू करने में मदद चाहिए — साइन इन (18+)",saved:"अपने कारोबार का हिसाब खोलें — साइन इन (18+)",guide:"कारोबार का विचार निजी तौर पर परखें (18+)"}
  })[locale];
  // Copy only: the existing adult auth-test entry opens either a new or an
  // existing founder's synthetic planner. Never imply a real guest planner.
  const testLoopback=import.meta.env.VITE_RENDER_AUTH_TEST==="true"&&typeof window!=="undefined"&&window.location.hostname==="127.0.0.1"&&window.location.protocol==="http:";
  const localPlannerEntry=import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API==="true"&&testLoopback;
  const privatePlannerEntry=import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE==="true"&&testLoopback;
  const privateSessionEntry=import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION==="true"&&testLoopback;
  const testOwner={en:"Open a test account (18+)",te:"టెస్ట్ ఖాతాలోకి వెళ్లండి (18+)",hi:"टेस्ट खाते में जाएँ (18+)"} as const;
  const plannerEntry = {
    en: {note:"Use invented details. If you're under 18 or unsure, choose learning.", plan:"Plan a business with sample replies", practice:"Try an idea privately (18+)", learn:"Learn with examples (under 18 or unsure)"},
    te: {note:"ఊహించిన వివరాలే వాడండి. 18 ఏళ్లు నిండకపోతే లేదా సందేహం ఉంటే నేర్చుకునే భాగాన్ని ఎంచుకోండి.", plan:"నమూనా జవాబులతో వ్యాపార ప్లాన్ చేసుకోండి", practice:"నా ఆలోచనను విడిగా చూసుకుంటాను (18+)", learn:"ఉదాహరణలతో నేర్చుకుంటాను (18 లోపు లేదా సందేహం ఉంటే)"},
    hi: {note:"बनाई हुई जानकारी ही दें। उम्र 18 से कम है या पक्का नहीं पता तो सीखने का विकल्प चुनें।", plan:"नमूना जवाबों के साथ कारोबार की योजना बनाएँ", practice:"अपने विचार को निजी तौर पर परखें (18+)", learn:"उदाहरणों से सीखें (18 से कम या उम्र पक्की नहीं)"}
  }[locale];
  const privateEntry = {
    en:{plan:"Private check of one approved Hindi example",note:"Only the fixed invented example may be sent. No real details. Under 18 or unsure? Choose learning."},
    te:{plan:"ముందే నిర్ణయించిన హిందీ ఉదాహరణపై ఒక్క ప్రైవేట్ పరీక్ష",note:"ముందే నిర్ణయించిన కల్పిత ఉదాహరణ మాత్రమే పంపుతాం. నిజమైన వివరాలు వద్దు. 18 లోపు లేదా సందేహం ఉంటే నేర్చుకునే భాగం ఎంచుకోండి."},
    hi:{plan:"पहले से तय उदाहरण पर एक निजी AI जाँच",note:"सिर्फ तय काल्पनिक उदाहरण भेजेंगे। असली जानकारी न दें। उम्र 18 से कम है या पक्का नहीं पता तो सीखने का विकल्प चुनें।"}
  }[locale];
  const sessionEntry={
    en:{plan:"Private test of a Hindi shop conversation",note:"One invented shop example, at most three AI requests. No real details. Under 18 or unsure? Choose learning."},
    te:{plan:"హిందీలో ఒక కల్పిత దుకాణం గురించి సంభాషణ పరీక్ష",note:"ఒక కల్పిత దుకాణం, గరిష్ఠంగా మూడు AI ప్రశ్నలు. నిజమైన వివరాలు వద్దు. 18 లోపు లేదా తెలియకపోతే నేర్చుకునే భాగం ఎంచుకోండి."},
    hi:{plan:"काल्पनिक किराना बातचीत की निजी जाँच",note:"एक तय उदाहरण, अधिकतम तीन AI अनुरोध। असली जानकारी न दें। 18 से कम या उम्र पक्की नहीं? सीखने का विकल्प चुनें।"}
  }[locale];
  const planner = onSignIn ? privateSessionEntry ? {...plannerEntry,...sessionEntry} : privatePlannerEntry ? {...plannerEntry,...privateEntry} : localPlannerEntry ? plannerEntry : null : null;
  return <main data-testid="audience-gate" lang={locale} className="practice-page">
    <header className="practice-heading">
      <h1>{onSignIn?d.title:c.title}</h1>
      <p>{ownerPlannerProfile==="test"?ownerCopy.note+" "+ownerCopy.test:ownerPlannerProfile?ownerCopy.note:planner?.note ?? (legacyOwnerEntry?legacyCopy.note:onSignIn?d.note:c.note)}</p>
      {(ownerPlannerProfile||legacyOwnerEntry)&&ownerReturnHint&&<p data-testid="owner-route-hint">{returnHint}</p>}
    </header>
    <div className="practice-choices">
      {onSignIn&&<button type="button" data-testid="auth-test-sign-in" className={audienceButton} onClick={onSignIn}><BriefcaseBusiness aria-hidden="true" focusable="false"/><span>{planner?<>{planner.plan}<span className="block text-sm font-medium text-inkMuted">{testOwner[locale]}</span></>:ownerPlannerProfile?ownerCopy.owner:legacyOwnerEntry?(onOpenSavedBusiness?legacyCopy.start:legacyCopy.owner):d.owner}</span><ChevronRight className="practice-arrow" aria-hidden="true" focusable="false"/></button>}
      {legacyOwnerEntry&&onSignIn&&onOpenSavedBusiness&&!planner&&!ownerPlannerProfile&&<button type="button" data-testid="legacy-owner-saved" className={audienceButton} onClick={onOpenSavedBusiness}><BriefcaseBusiness aria-hidden="true" focusable="false"/><span>{legacyCopy.saved}</span><ChevronRight className="practice-arrow" aria-hidden="true" focusable="false"/></button>}
      <button type="button" data-testid="audience-adult" className={audienceButton} onClick={onAdult}>
        <BriefcaseBusiness aria-hidden="true" focusable="false" /><span>{ownerPlannerProfile?ownerCopy.plan:planner?.practice ?? (legacyOwnerEntry?legacyCopy.guide:onSignIn?d.guide:c.adult)}</span><ChevronRight className="practice-arrow" aria-hidden="true" focusable="false" />
      </button>
      <button type="button" data-testid="audience-learning" className={audienceButton} onClick={onLearning}>
        <BookOpen aria-hidden="true" focusable="false" /><span>{planner?.learn ?? (onSignIn?d.learning:c.learning)}</span><ChevronRight className="practice-arrow" aria-hidden="true" focusable="false" />
      </button>
    </div>
    <button type="button" data-testid="audience-language" className="practice-back" onClick={onLanguage}>
      <ArrowLeft aria-hidden="true" focusable="false" />{c.back}
    </button>
  </main>;
}
