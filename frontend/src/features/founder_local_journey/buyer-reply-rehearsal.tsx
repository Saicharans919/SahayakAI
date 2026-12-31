import { useId, useState } from "react";
import en from "../../i18n/buyer-rehearsal/en.json";
import hi from "../../i18n/buyer-rehearsal/hi.json";
import te from "../../i18n/buyer-rehearsal/te.json";
import type { CanvasLocale } from "../founder_canvas/model";

const copy = { en, hi, te };
const replies = ["praise", "difficulty", "works"] as const;
type Reply = typeof replies[number];
const id = (suffix: string) => "local-founder-reply-practice-" + suffix;

// A private role-play, never input to buyer evidence, case state, or a handoff.
export function BuyerReplyRehearsal({ locale }: { locale: CanvasLocale }) {
  const [open, setOpen] = useState(false), [reply, setReply] = useState<Reply | null>(null);
  const panelId = useId(), c = copy[locale], result = reply && c.replies[reply];
  return <section className="min-w-0">
    <button type="button" data-testid={id("toggle")} aria-expanded={open} aria-controls={open ? panelId : undefined}
      className="min-h-[48px] max-w-full break-words rounded-xl border border-borderStrong px-3 py-2 text-left font-semibold"
      onClick={() => { setOpen(!open); setReply(null); }}>{c.open}</button>
    {open && <fieldset id={panelId} className="mt-2 min-w-0 space-y-2 rounded-xl border border-borderSubtle p-3">
      <legend className="max-w-full whitespace-normal break-words px-1">{c.prompt}</legend>
      <div className="grid gap-2">{replies.map(key =>
        <button key={key} type="button" data-testid={id(key)} aria-pressed={reply === key}
          className="min-h-[48px] min-w-0 max-w-full whitespace-normal break-words rounded-xl border border-borderStrong px-3 py-2 text-left aria-pressed:bg-primarySoft"
          onClick={() => setReply(key)}>{c.replies[key][0]}</button>)}</div>
      <div role="status" aria-live="polite" aria-atomic="true" className="space-y-1">
        {result && <div data-testid={id("result")}><p><strong>{c.question}:</strong> {result[1]}</p>
          <p><strong>{c.decision}:</strong> {result[2]}</p></div>}
      </div>
    </fieldset>}
  </section>;
}
