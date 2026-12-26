import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Language } from "../../i18n";

const words = {
  en: {
    title: "My help sheet", intro: "Write what you want help with. Leave out names, phone numbers and money details.",
    purpose: "What are you trying to do?", question: "What question do you want to ask?",
    offer: "What you offer (optional)", unit: "Your unit, in your words (optional)",
    review: "Review my sheet", edit: "Edit my words", clear: "Clear sheet",
    required: "Write both what you want to do and what you want to ask.",
    invalid: "Use a short line of plain text for each answer.",
    paper: "You can copy these words onto paper yourself. Nothing here has been sent, saved, or checked.",
    masked: "Your help sheet is closed. Start a new one when you return.",
  },
  te: {
    title: "నా సహాయ చిట్టీ", intro: "మీకు ఏ విషయంలో సహాయం కావాలో రాయండి. పేర్లు, ఫోన్ నంబర్లు, డబ్బు వివరాలు రాయొద్దు.",
    purpose: "మీరు ఏం చేయాలనుకుంటున్నారు?", question: "మీరు ఏం అడగాలనుకుంటున్నారు?",
    offer: "మీరు అందించేది (కావాలంటే)", unit: "మీరు వాడే కొలత, మీ మాటల్లో (కావాలంటే)",
    review: "నా చిట్టీ చూసుకుంటాను", edit: "నా మాటలు మార్చాలి", clear: "చిట్టీ ఖాళీ చేయండి",
    required: "మీరు ఏం చేయాలనుకుంటున్నారో, ఏం అడగాలనుకుంటున్నారో రెండూ రాయండి.",
    invalid: "ప్రతి జవాబును ఒక చిన్న వాక్యంలో రాయండి.",
    paper: "కావాలంటే ఈ మాటలను మీరే కాగితం మీద రాసుకోండి. ఇక్కడ ఏదీ పంపలేదు, సేవ్ చేయలేదు, తనిఖీ చేయలేదు.",
    masked: "మీ సహాయ చిట్టీ మూసివేశాం. తిరిగి వచ్చాక కొత్త చిట్టీ రాయండి.",
  },
  hi: {
    title: "मेरी मदद की पर्ची", intro: "लिखें कि आपको किस बात में मदद चाहिए। नाम, फ़ोन नंबर और पैसों का ब्यौरा न लिखें।",
    purpose: "आप क्या करना चाहते हैं?", question: "आप क्या पूछना चाहते हैं?",
    offer: "आप क्या देते हैं (अगर लिखना चाहें)", unit: "अपनी इकाई अपने शब्दों में (अगर लिखना चाहें)",
    review: "मेरी पर्ची देखें", edit: "अपने शब्द बदलें", clear: "पर्ची खाली करें",
    required: "आप क्या करना चाहते हैं और क्या पूछना चाहते हैं, दोनों लिखें।",
    invalid: "हर जवाब एक छोटी पंक्ति में लिखें।",
    paper: "चाहें तो ये शब्द खुद कागज़ पर लिख लें। यहाँ कुछ भेजा, सेव या जाँचा नहीं गया है।",
    masked: "आपकी पर्ची बंद है। वापस आकर नई पर्ची लिखें।",
  },
} as const;
const fields = ["purpose", "question", "offer", "unit"] as const;
type Field = typeof fields[number];
type Phase = "compose" | "review";
type Draft = { scope: object; phase: Phase; issue: "required" | "invalid" | null } & Record<Field, string>;
const limits = { purpose: 120, question: 180, offer: 100, unit: 50 };
const plain = (s: string) => !/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(s);
const blank = (scope: object): Draft => ({ scope, phase: "compose", issue: null, purpose: "", question: "", offer: "", unit: "" });
const button = "min-h-[48px] rounded-xl border border-borderStrong px-4 py-2 text-sm font-bold";
function locale(language: Language) { return language === "te" || language === "hi" ? language : "en"; }

// The case supplies only an opaque visit identity, not a profile, account token, or export service.
export function PrivateHelpSheet({ language, visit, currentVisit }: {
  language: Language; visit: object; currentVisit: () => boolean;
}) {
  const copy = words[locale(language)];
  const start = useMemo(() => blank({}), [visit, language]);
  const [stored, setStored] = useState<Draft | null>(null);
  const draft = stored?.scope === start.scope ? stored : start;
  const active = useRef<Draft | null>(null);
  useLayoutEffect(() => {
    active.current = start;
    return () => { active.current = null; };
  }, [start]);

  function change(next: Draft) {
    if (!currentVisit() || active.current !== draft) return;
    active.current = next;
    setStored(next);
  }
  function review() {
    if (!draft.purpose.trim() || !draft.question.trim()) return change({ ...draft, issue: "required" });
    if (fields.some(f => draft[f].length > limits[f] || !plain(draft[f]))) return change({ ...draft, issue: "invalid" });
    change({ ...draft, phase: "review", issue: null });
  }
  return <div className="space-y-3" lang={locale(language)}>
    <h2 className="text-base font-bold text-ink">{copy.title}</h2>
    {draft.phase === "compose" ? <>
      <p className="text-sm text-inkMuted">{copy.intro}</p>
      {fields.map(f => <label key={f} className="block text-sm font-semibold text-ink">
        {copy[f]}
        <input type="text" data-testid={"f05-sheet-" + f} autoComplete="off" maxLength={limits[f]}
          aria-required={f === "question" || f === "purpose"} className="mt-1 min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base"
          value={draft[f]} onChange={e => change({ ...draft, [f]: e.currentTarget.value, issue: null })} />
      </label>)}
      {draft.issue && <p role="status" data-testid="f05-sheet-issue">{copy[draft.issue]}</p>}
      <button type="button" data-testid="f05-sheet-review" className={button + " bg-primary text-primaryInk"} onClick={review}>{copy.review}</button>
    </> : <>
      <dl data-testid="f05-sheet-readback" className="space-y-2 rounded-xl bg-surfaceSubtle p-3">
        {fields.filter(f => draft[f].trim()).map(f => <div key={f}>
          <dt className="text-sm text-inkMuted">{copy[f]}</dt>
          <dd data-testid={"f05-sheet-read-" + f} className="whitespace-pre-wrap break-words text-base font-semibold">{draft[f]}</dd>
        </div>)}
      </dl>
      <p className="text-sm text-ink">{copy.paper}</p>
      <button type="button" data-testid="f05-sheet-edit" className={button} onClick={() => change({ ...draft, phase: "compose", issue: null })}>{copy.edit}</button>
    </>}
    <button type="button" data-testid="f05-sheet-clear" className={button} onClick={() => change(blank(start.scope))}>{copy.clear}</button>
  </div>;
}

export function PrivateHelpSheetClosed({ language }: { language: Language }) {
  return <p role="status" data-testid="f05-sheet-closed" lang={locale(language)}>{words[locale(language)].masked}</p>;
}
