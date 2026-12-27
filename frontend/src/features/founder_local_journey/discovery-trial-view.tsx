import { caseTextLimits } from "./case-packet";
import {
  discoveryTrialKinds, discoveryTrialSeed, trialHypothesis,
  type DiscoveryLocale, type DiscoveryTrialAction, type DiscoveryTrialDraft, type DiscoveryTrialKind, type Readiness, type TrialConstraint,
} from "./discovery-trial";

const id = (value: string) => "local-founder-discovery-" + value;
const button = "min-h-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-left font-semibold break-words";
type Copy = Readonly<{
  open: string; title: string; intro: string; subject: string; badSubject: string; needSubject: string;
  time: string; tools: string; person: string; spend: string; yes: string; no: string; unsure: string;
  noSpend: string; reviewCosts: string; seedNoSpend: string; seedReview: string; compare: string; cancel: string;
  use: string; readback: string; reset: string; unanswered: string; requirements: string; learnLabel: string;
  preview: Readonly<Record<DiscoveryTrialKind, string>>;
  required: Readonly<Record<TrialConstraint, string>>;
  notNeeded: Readonly<Record<"tools" | "person", string>>;
  readiness: Readonly<Record<"paper" | "usingWhatYouHave", string>>;
  learn: Readonly<Record<DiscoveryTrialKind, string>>;
  details: Readonly<Record<DiscoveryTrialKind, Readonly<Record<"paper" | "usingWhatYouHave", string>>>>;
}>;

export const discoveryTrialCopy: Readonly<Record<DiscoveryLocale, Copy>> = {
  en: {
    open: "Compare two ways to try this", title: "Two small trial ideas",
    intro: "Use the task you named to compare a sample and a conversation. Neither shows demand. Nothing is bought, sent, or booked here, and you can choose neither.",
    subject: "One task you noticed (no names or contact details)", badSubject: "Describe only the task. Leave out names, contact details or links.",
    needSubject: "Enter one task you noticed to see a draft, or go back without choosing.",
    time: "Can you set aside one short session?", tools: "Do you already have what one sample would need: tools, materials or help?",
    person: "Can you think of one person who might agree to a short conversation?",
    spend: "For a later draft, would you rather avoid spending or check possible costs first?", yes: "Yes", no: "No", unsure: "Not sure",
    noSpend: "No spending", reviewCosts: "Review any costs first", compare: "Compare the two ideas", cancel: "Close, without choosing",
    seedNoSpend: "This draft begins as a no-spend check.", seedReview: "Costs are still unknown. Review them in the new offer before any paid scenario.",
    use: "Use this editable draft", readback: "Draft you can edit",
    reset: "This starts a new draft. Previous location details, date, selling route, quantities and money figures are cleared. Enter them again only if they apply.",
    unanswered: "Not answered", requirements: "What this needs", learnLabel: "What you could learn",
    preview: { oneExample: "Make or sketch one sample", guidedStep: "Plan a no-tool conversation" },
    required: { time: "A short session", tools: "Tools, materials or help you already have", person: "One person who might agree" },
    notNeeded: { person: "You don't need another person to check your first sample.", tools: "No tools or materials are needed for this conversation." },
    readiness: { paper: "Paper option for later. You can pause.",
      usingWhatYouHave: "Possible to plan with what you confirmed." },
    learn: {
      oneExample: "Can you make or sketch one result you could check and repeat yourself?",
      guidedStep: "Where might the explanation be unclear, and what would you change in one step?",
    },
    details: {
      oneExample: { paper: "When you have time, sketch one finished example and circle one thing you could check about it.",
        usingWhatYouHave: "Plan one finished example with what you already have. Pick one part of the result you can inspect yourself." },
      guidedStep: { paper: "Write one sentence explaining a step, and one question about where someone might get stuck. No conversation is required.",
        usingWhatYouHave: "Plan a brief explanation and one question about the step. A conversation would still need the person's agreement." },
    },
  },
  te: {
    open: "దీన్ని ప్రయత్నించడానికి రెండు దారులు పోల్చండి", title: "చిన్నగా ప్రయత్నించడానికి రెండు దారులు",
    intro: "మీరు చెప్పిన పనికి ఒక నమూనా, ఒక చిన్న మాటల ప్రయత్నం పోల్చండి. ఇవి డిమాండ్‌కు ఆధారం కాదు. ఇక్కడ ఏదీ కొనము, పంపము, బుక్ చేయము. రెండూ వద్దనుకోవచ్చు.",
    subject: "మీరు గమనించిన ఒక పని (పేరు, నంబరు వద్దు)", badSubject: "పని గురించి మాత్రమే రాయండి. పేర్లు, సంప్రదింపు వివరాలు, లింకులు వద్దు.",
    needSubject: "ముసాయిదా చూడటానికి గమనించిన ఒక పని రాయండి. లేదా ఏదీ ఎంచుకోకుండా వెనక్కి వెళ్లండి.",
    time: "ఒక చిన్న ప్రయత్నానికి సమయం కేటాయించగలరా?", tools: "ఒక నమూనాకు అవసరమైన పనిముట్లు, సామగ్రి లేదా సహాయం ఇప్పటికే ఉందా?",
    person: "కొద్దిసేపు మాట్లాడటానికి ఒప్పుకోవచ్చని మీరు అనుకునే ఒకరు ఉన్నారా?",
    spend: "తర్వాతి ముసాయిదాలో ఖర్చు వద్దా, లేక ఉంటే ముందే చూసుకుంటారా?", yes: "ఉంది", no: "లేదు", unsure: "తెలియదు",
    noSpend: "ఖర్చు వద్దు", reviewCosts: "ఉంటే ఖర్చు ముందే చూడాలి", compare: "రెండు దారులు పోల్చండి", cancel: "ఏదీ ఎంచుకోకుండా మూసేయండి",
    seedNoSpend: "ఈ ముసాయిదా ఖర్చు లేని పరీక్షగా మొదలవుతుంది.", seedReview: "ఖర్చు ఇంకా తెలియదు. డబ్బు అవసరమయ్యే ప్రయత్నానికి ముందు కొత్త ఆఫర్‌లో ఖర్చు చూసుకోండి.",
    use: "మార్చుకోగల ఈ ముసాయిదాను వాడండి", readback: "మీరు మార్చుకోగల ముసాయిదా",
    reset: "ఇది కొత్త ముసాయిదా. పాత ప్రాంతాలు, తేదీ, అమ్మే విధానం, పరిమాణం, డబ్బు లెక్కలు ఖాళీ అవుతాయి. ఈ ఆలోచనకు వర్తిస్తేనే మళ్లీ రాయండి.",
    unanswered: "జవాబు రాయలేదు", requirements: "దీనికి కావాల్సినవి", learnLabel: "దీనితో ఏం తెలుసుకోవచ్చు",
    preview: { oneExample: "ఒక నమూనా చేయండి లేదా గీయండి", guidedStep: "పనిముట్లు లేకుండా చిన్న మాటల ప్రయత్నం" },
    required: { time: "కొద్దిసేపు సమయం", tools: "ఇప్పటికే ఉన్న పనిముట్లు, సామగ్రి లేదా సహాయం", person: "మాట్లాడటానికి ఒప్పుకోవచ్చని అనుకునే ఒకరు" },
    notNeeded: { person: "మొదటి నమూనా చూసుకోవడానికి మరో వ్యక్తి అవసరం లేదు.", tools: "ఈ మాటల ప్రయత్నానికి పనిముట్లు లేదా సామగ్రి అవసరం లేదు." },
    readiness: { paper: "తర్వాత కాగితం మీద చూసుకోవచ్చు. ఆగడం కూడా సరే.", usingWhatYouHave: "మీరు చెప్పిన వాటితో దీన్ని సిద్ధం చేసుకోవచ్చు." },
    learn: {
      oneExample: "మీరు చూసుకోగలిగే, మళ్లీ చేయగలిగే ఒక ఫలితాన్ని చేయగలరా?",
      guidedStep: "వివరణలో ఏ దశ అర్థం కాకపోవచ్చు? దాన్ని ఎలా మార్చగలరు?",
    },
    details: {
      oneExample: { paper: "సమయం దొరికినప్పుడు పూర్తయిన ఒక నమూనాను గీయండి. అందులో చూసుకోవాల్సిన ఒక విషయానికి గుర్తు పెట్టండి.",
        usingWhatYouHave: "ఇప్పటికే ఉన్న వాటితో ఒక నమూనా ఎలా చేయాలో ఆలోచించండి. ఫలితంలో మీరే చూసుకోగల ఒక భాగాన్ని ఎంచుకోండి." },
      guidedStep: { paper: "ఒక దశను ఒక వాక్యంలో చెప్పండి. ఎక్కడ ఇబ్బంది రావచ్చో తెలుసుకోవడానికి ఒక ప్రశ్న రాయండి. ఎవరితోనూ మాట్లాడాల్సిన అవసరం లేదు.",
        usingWhatYouHave: "ఒక చిన్న వివరణ, ఒక ప్రశ్న సిద్ధం చేసుకోండి. ఆ వ్యక్తి ఒప్పుకుంటేనే తర్వాత మాట్లాడవచ్చు." },
    },
  },
  hi: {
    open: "इसे आज़माने के दो तरीके मिलाएँ", title: "छोटे परीक्षण के दो तरीके",
    intro: "अपने बताए काम पर एक नमूना और एक बातचीत की तैयारी मिलाएँ। इनसे माँग साबित नहीं होती। यहाँ कुछ खरीदा, भेजा या बुक नहीं होता। दोनों छोड़ सकते हैं।",
    subject: "एक काम जो आपने देखा (नाम या संपर्क की जानकारी नहीं)", badSubject: "सिर्फ काम के बारे में लिखें। नाम, संपर्क या लिंक न दें।",
    needSubject: "मसौदा देखने के लिए देखा हुआ एक काम लिखें, या बिना चुने वापस जाएँ।",
    time: "क्या थोड़ी देर का समय निकाल सकते हैं?", tools: "एक नमूने के लिए ज़रूरी औज़ार, सामान या मदद क्या पहले से है?",
    person: "क्या कोई एक व्यक्ति है जो शायद थोड़ी देर बात करने को तैयार हो?",
    spend: "बाद के मसौदे में खर्च नहीं करना है या पहले खर्च देखना है?", yes: "हाँ", no: "नहीं", unsure: "पता नहीं",
    noSpend: "कोई खर्च नहीं", reviewCosts: "पहले खर्च देखें", compare: "दोनों तरीके मिलाकर देखें", cancel: "बिना चुने बंद करें",
    seedNoSpend: "यह मसौदा बिना खर्च की जाँच से शुरू होगा।", seedReview: "खर्च अभी पता नहीं है। किसी भी भुगतान वाले परीक्षण से पहले नई पेशकश में खर्च देखें।",
    use: "यह बदलने लायक मसौदा इस्तेमाल करें", readback: "मसौदा जिसे आप बदल सकते हैं",
    reset: "इससे नया मसौदा शुरू होगा। पहले की जगहें, तारीख, बिक्री का तरीका, मात्रा और पैसों की जानकारी हट जाएगी। लागू हो तो दोबारा लिखें।",
    unanswered: "जवाब नहीं दिया", requirements: "इसके लिए क्या चाहिए", learnLabel: "इससे क्या जान सकते हैं",
    preview: { oneExample: "एक नमूना बनाएँ या उसका खाका बनाएँ", guidedStep: "बिना औज़ार की बातचीत की तैयारी" },
    required: { time: "थोड़ी देर का समय", tools: "पहले से मौजूद औज़ार, सामान या मदद", person: "एक व्यक्ति जो शायद बात करने को राज़ी हो" },
    notNeeded: { person: "पहला नमूना जाँचने के लिए किसी और की ज़रूरत नहीं।", tools: "इस बातचीत के लिए औज़ार या सामान की ज़रूरत नहीं।" },
    readiness: { paper: "बाद के लिए कागज़ी विकल्प। आप रुक भी सकते हैं।", usingWhatYouHave: "आपने जो बताया, उससे इसकी तैयारी हो सकती है।" },
    learn: {
      oneExample: "क्या आप ऐसा नतीजा बना सकते हैं जिसे खुद जाँच सकें और फिर से बना सकें?",
      guidedStep: "समझाने में कहाँ उलझन हो सकती है और एक कदम में क्या बदलेंगे?",
    },
    details: {
      oneExample: { paper: "समय मिले तो एक तैयार नमूने का खाका बनाएँ। उसमें एक बात पर निशान लगाएँ जिसे बाद में जाँच सकें।",
        usingWhatYouHave: "जो पहले से है उससे एक नमूना बनाने की तैयारी करें। उसमें एक हिस्सा चुनें जिसे आप खुद जाँच सकें।" },
      guidedStep: { paper: "एक कदम एक वाक्य में समझाएँ और पूछने के लिए एक सवाल लिखें कि उलझन कहाँ हो सकती है। किसी से बात करना ज़रूरी नहीं।",
        usingWhatYouHave: "एक छोटी-सी बात समझाने और एक सवाल पूछने की तैयारी करें। बातचीत तभी होगी जब वह व्यक्ति राज़ी हो।" },
    },
  },
};

export function DiscoveryTrialPanel({ draft, skill, locale, onAction }: {
  draft: DiscoveryTrialDraft; skill: string | null; locale: DiscoveryLocale; onAction: (action: DiscoveryTrialAction) => void;
}) {
  const c = discoveryTrialCopy[locale], literal = skill ?? draft.subject;
  const selected = draft.selected && discoveryTrialSeed(draft.selected, draft, literal, locale);
  function readiness(field: "time" | "tools" | "person") {
    return <fieldset className="max-w-full min-w-0 space-y-1">
      <legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{c[field]}</legend>
      <div className="flex flex-wrap gap-2">{(["yes", "no", "unsure"] as const).map((value: Readiness) =>
        <button type="button" key={value} className={button} aria-pressed={draft[field] === value}
          data-testid={id(field + "-" + value)} onClick={() => onAction({ type: "editDiscoveryAnswer", field, value })}>{c[value]}</button>)}</div>
    </fieldset>;
  }
  return <section data-testid={id("panel")} aria-label={c.title} className="space-y-3 rounded-xl border border-borderSubtle p-3">
    <h3 className="font-semibold">{c.title}</h3>
    <p>{c.intro}</p>
    {skill === null && <div className="space-y-1">
      <label className="block font-semibold" htmlFor={id("subject")}>{c.subject}</label>
      <input type="text" id={id("subject")} data-testid={id("subject")}
        className="w-full min-w-0 min-h-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2"
        maxLength={caseTextLimits.skill} autoComplete="off" spellCheck={false} value={draft.subject}
        aria-invalid={draft.subjectRejected || undefined}
        onChange={event => onAction({ type: "editDiscoverySubject", value: event.currentTarget.value })} />
      {draft.subjectRejected && <p role="alert">{c.badSubject}</p>}
    </div>}
    {readiness("time")}{readiness("tools")}{readiness("person")}
    <fieldset className="max-w-full min-w-0 space-y-1">
      <legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{c.spend}</legend>
      <div className="flex flex-wrap gap-2">{(["noSpend", "reviewCosts"] as const).map(value =>
        <button type="button" key={value} className={button} aria-pressed={draft.spend === value}
          data-testid={id(value)} onClick={() => onAction({ type: "editDiscoveryAnswer", field: "spend", value })}>{c[value]}</button>)}</div>
    </fieldset>
    <fieldset className="max-w-full min-w-0 space-y-2">
      <legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{c.compare}</legend>
      <div className="grid gap-2 sm:grid-cols-2">{discoveryTrialKinds.map(kind => {
        const option = trialHypothesis(kind, draft);
        const seed = discoveryTrialSeed(kind, draft, literal, locale);
        return <article key={kind} data-testid={id(kind)} data-scope={option.scope} data-cash={option.cash}
          className="space-y-2 rounded-xl border border-borderSubtle p-2">
          <h4 className="font-semibold">{c.preview[kind]}</h4>
          <p data-testid={id(kind + "-status")}>{c.readiness[option.scope]}</p>
          <p>{c.details[kind][option.scope]}</p>
          <p data-testid={id(kind + "-learn")}><strong>{c.learnLabel}:</strong> {c.learn[kind]}</p>
          <p className="text-sm font-semibold">{c.requirements}</p>
          <ul className="space-y-1 text-sm">
            {option.requirements.map(({ field, answer }) => <li key={field}
              data-testid={id(kind + "-needs-" + field)} data-status={answer ?? "unanswered"}>
              {c.required[field]}: {answer ? c[answer] : c.unanswered}
            </li>)}
          </ul>
          <p className="text-sm" data-testid={id(kind + "-not-required")} data-field={option.notRequired}>
            {c.notNeeded[option.notRequired]}
          </p>
          {seed && <button type="button" className={button} aria-pressed={draft.selected === kind}
            data-testid={id("choose-" + kind)} onClick={() => onAction({ type: "chooseDiscoveryTrial", kind })}>{c.preview[kind]}</button>}
        </article>;
      })}</div>
    </fieldset>
    {!literal && !draft.subjectRejected && <p>{c.needSubject}</p>}
    {selected && <div role="status" data-testid={id("preview")} className="space-y-2 break-words">
      <p><strong>{c.readback}:</strong> {selected.offer}</p>
      <p>{selected.cash === "noSpend" ? c.seedNoSpend : c.seedReview}</p>
      <p data-testid={id("scope-reset")}>{c.reset}</p>
    </div>}
    <div className="flex flex-wrap gap-2">
      {selected && <button type="button" className={button + " bg-primarySoft"} data-testid={id("use")}
        onClick={() => onAction({ type: "confirmDiscoveryTrial", locale })}>{c.use}</button>}
      <button type="button" className={button} data-testid={id("cancel")}
        onClick={() => onAction({ type: "closeDiscoveryTrial" })}>{c.cancel}</button>
    </div>
  </section>;
}
