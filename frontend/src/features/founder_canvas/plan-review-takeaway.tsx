import { useId, useState } from "react";
import type { CanvasLocale } from "./model";

export const fieldChecklistCopy = {
  en: {
    title: "Field checklist",
    steps: [
      ["Show", "Explain one part of your offer with a sketch, a short description or something you already have."],
      ["Listen", "Notice what people ask about or find unclear. Leave names out of your notes."],
      ["After", "Write down what you noticed separately from what you expected. Keep the plan or change one thing."],
    ],
  },
  te: {
    title: "చేసి చూసేటప్పుడు గుర్తుంచుకోవాల్సినవి",
    steps: [
      ["చూపించండి", "మీ ఆలోచనలో ఒక భాగాన్ని చిన్న బొమ్మతో, కొద్ది మాటల్లో లేదా మీ దగ్గరున్న దానితో వివరించండి."],
      ["వినండి", "వాళ్లు ఏం అడుగుతున్నారో, ఏది అర్థం కాలేదో గమనించండి. రాసుకునేటప్పుడు పేర్లు వద్దు."],
      ["తర్వాత", "మీరు గమనించినది, ముందుగా అనుకున్నది వేరుగా రాసుకోండి. ప్లాన్ అలాగే ఉంచండి లేదా ఒక్క విషయం మార్చండి."],
    ],
  },
  hi: {
    title: "आज़माते वक्त याद रखने की बातें",
    steps: [
      ["दिखाएँ", "अपने काम का एक हिस्सा किसी चित्र, थोड़े से शब्दों या पहले से मौजूद चीज़ से समझाएँ।"],
      ["सुनें", "ध्यान दें कि लोग क्या पूछते हैं या उन्हें क्या साफ़ नहीं लगा। अपने नोट में नाम न लिखें।"],
      ["फिर", "जो आपने देखा, उसे अपनी उम्मीद से अलग लिखें। योजना वैसी ही रखें या एक चीज़ बदलें।"],
    ],
  },
} as const;

// This preview accepts a locale only. It cannot render any founder field.
export function FieldChecklist({ locale }: { locale: CanvasLocale }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const copy = fieldChecklistCopy[locale];
  return <div data-testid="founder-canvas-field-checklist"
    className="min-w-0 space-y-2 rounded-xl border border-borderSubtle p-3">
    <button type="button" aria-expanded={open} aria-controls={panel}
      data-testid="founder-canvas-field-checklist-toggle"
      className="min-h-[48px] max-w-full break-words rounded-xl text-left font-semibold underline underline-offset-2"
      onClick={() => setOpen(!open)}>{copy.title}</button>
    <div id={panel} hidden={!open}>
      {open && <ul data-testid="founder-canvas-field-checklist-items" className="list-disc space-y-2 break-words ps-5">
        {copy.steps.map(([label, prompt]) => <li key={label}><strong>{label}:</strong> {prompt}</li>)}
      </ul>}
    </div>
  </div>;
}
