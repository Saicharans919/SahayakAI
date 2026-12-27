
import { useId, useState } from "react";
import type { Language } from "../../i18n";

import beta from "../../i18n/beta-bill-practice.json";
const copy = {
  ...beta,
  en: {
    open: "Practice with a fictional bill", title: "Practice example, not a real bill",
    intro: "Nothing is scanned, sent or saved in this example.",
    line: "Fictional bill: Amount due ₹600.",
    date: "Example date: 12 May 2028",
    question: "Does “amount due” show that this bill was already paid?",
    yes: "Yes, paid", no: "No, it shows what is owed",
    correct: "Right. The amount due is not evidence of payment. Look for a paid mark or matching payment receipt before treating a real bill as paid.",
    retry: "Not necessarily. The amount due is not evidence of payment. Look for a paid mark or matching payment receipt before treating a real bill as paid.",
    close: "Close practice example",
  },
  te: {
    open: "ఊహా బిల్లుతో అభ్యాసం చేయండి", title: "అభ్యాసం కోసం ఉదాహరణ, నిజమైన బిల్లు కాదు",
    intro: "ఈ ఉదాహరణలో ఏదీ స్కాన్ చేయం, పంపం లేదా సేవ్ చేయం.",
    line: "ఊహా బిల్లు: చెల్లించాల్సిన మొత్తం ₹౬౦౦.",
    date: "ఉదాహరణ తేదీ: ౧౨ మే ౨౦౨౮",
    question: "“చెల్లించాల్సిన మొత్తం” అంటే ఈ బిల్లు ఇప్పటికే చెల్లించారని అర్థమా?",
    yes: "అవును, చెల్లించారు", no: "కాదు, ఎంత చెల్లించాలో మాత్రమే చూపుతుంది",
    correct: "సరే. చెల్లించాల్సిన మొత్తం రాసి ఉన్నంత మాత్రాన చెల్లించినట్టు కాదు. నిజమైన బిల్లును చెల్లించినట్టుగా తీసుకునే ముందు, చెల్లించిన గుర్తు లేదా సరిపోలే రసీదు చూడండి.",
    retry: "అలా కాదు. చెల్లించాల్సిన మొత్తం రాసి ఉన్నంత మాత్రాన చెల్లించినట్టు కాదు. నిజమైన బిల్లులో చెల్లించిన గుర్తు లేదా సరిపోలే రసీదు చూడండి.",
    close: "అభ్యాసం ముగించండి",
  },
  hi: {
    open: "काल्पनिक बिल से अभ्यास करें", title: "अभ्यास का उदाहरण, असली बिल नहीं",
    intro: "इस उदाहरण में कुछ स्कैन, भेजा या सहेजा नहीं जाता।",
    line: "काल्पनिक बिल: चुकाने की रकम ₹६००।",
    date: "उदाहरण की तारीख़: १२ मई २०२८",
    question: "क्या “चुकाने की रकम” से पता चलता है कि यह बिल पहले ही चुका दिया गया है?",
    yes: "हाँ, चुका दिया", no: "नहीं, बस बताता है कि कितना चुकाना है",
    correct: "सही। चुकाने की रकम भुगतान का सबूत नहीं है। असली बिल को चुका हुआ मानने से पहले ‘भुगतान हुआ’ का निशान या मिलती-जुलती भुगतान रसीद देखें।",
    retry: "ज़रूरी नहीं। चुकाने की रकम भुगतान का सबूत नहीं है। असली बिल पर ‘भुगतान हुआ’ का निशान या मिलती-जुलती भुगतान रसीद देखें।",
    close: "अभ्यास बंद करें",
  },
} as const;
function locale(language: Language) { return language; }
export function billPracticeIntro(language: Language) {
  const lang = locale(language);
  return { lang, open: copy[lang].open, intro: copy[lang].intro };
}

export function BillPracticeExample({ language, isCurrent, onDismiss }: {
  language: Language; isCurrent: () => boolean; onDismiss: () => void;
}) {
  const lang = locale(language);
  const c = copy[lang];
  const heading = useId();
  const [answer, setAnswer] = useState<"paid" | "owed" | null>(null);
  const button = "min-h-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2 text-base font-semibold";
  return <section lang={lang} data-testid="bill-practice-card" aria-labelledby={heading}
    className="space-y-3 rounded-2xl border border-borderStrong bg-surfaceRaised p-4">
    <h2 className="text-base font-bold" id={heading}>{c.title}</h2>
    <p>{c.line}</p>
    <p><time dateTime="2028-05-12" data-testid="bill-practice-date">{c.date}</time></p>
    <p>{c.intro}</p>
    <fieldset className="space-y-2">
      <legend className="font-semibold">{c.question}</legend>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} data-testid="bill-practice-paid" aria-pressed={answer === "paid"}
          onClick={() => { if (isCurrent()) setAnswer("paid"); }}>{c.yes}</button>
        <button type="button" className={button} data-testid="bill-practice-owed" aria-pressed={answer === "owed"}
          onClick={() => { if (isCurrent()) setAnswer("owed"); }}>{c.no}</button>
      </div>
    </fieldset>
    {answer && <p role="status" data-testid="bill-practice-feedback" data-answer={answer}>{answer === "owed" ? c.correct : c.retry}</p>}
    <button type="button" className={button} data-testid="bill-practice-dismiss" onClick={onDismiss}>{c.close}</button>
  </section>;
}
