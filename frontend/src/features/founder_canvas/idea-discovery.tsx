import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { authoredText, type CanvasLocale } from "./model";
import { discoveryCopy } from "./idea-discovery-copy";

const limit = 180;
type Phase = "draft" | "choices" | "observeStep" | "sketchStep" | "fallback";
type Issue = "private" | "unsupported" | "format";
const button = "min-h-[48px] max-w-full break-words rounded-xl border border-borderStrong px-3 py-2 text-left font-semibold";

// Mount only on the unlocked Idea step, before the founder has supplied an idea.
// No business is generated and no observation/choice crosses the parent boundary.
export default function IdeaDiscovery({ locale, onWriteIdea }: {
  locale: CanvasLocale; onWriteIdea: () => void;
}) {
  const c = discoveryCopy[locale];
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [phase, setPhase] = useState<Phase>("draft");
  const [issue, setIssue] = useState<Issue | null>(null);
  const choices = useRef<HTMLButtonElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (phase === "choices") choices.current?.focus();
    else if (phase !== "draft") result.current?.focus();
  }, [phase]);
  useEffect(() => {
    function discard() { setOpen(false); setPhase("draft"); setIssue(null); setDraft(""); }
    function onVisibility() { if (document.visibilityState === "hidden") discard(); }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", discard);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", discard);
    };
  }, []);
  function reset() { setPhase("draft"); setIssue(null); setDraft(""); }
  function edit(value: string) {
    setPhase("draft");
    // A local observation never needs a contact link or personal ID. Inspect
    // normalized projections only; do not rewrite accepted founder wording.
    const probe = value.normalize("NFKC");
    if (/[a-z]{5}[-\s]?\p{Nd}{4}[-\s]?[a-z]/iu.test(probe) ||
        /(?:\p{Nd}[\s.()/\-]*){9,}/u.test(probe) ||
        /(?:https?:\/\/|www\.|mailto:|tel:|@\S)/iu.test(probe)) {
      setDraft(""); setIssue("private"); return;
    }
    const parsed = authoredText(value, limit, false, true);
    if (!parsed.ok) { setDraft(""); setIssue(parsed.issue === "missing" ? null : parsed.issue); return; }
    setDraft(value); setIssue(null);
  }
  function start() {
    const parsed = authoredText(draft, limit, false, true);
    if (!parsed.ok) return;
    setIssue(null);
    setPhase(parsed.value ? "choices" : "fallback");
  }
  return <div className="min-w-0 space-y-2" data-testid="founder-canvas-discovery">
    <button type="button" aria-expanded={open} aria-controls={id + "-panel"} className={button}
      onClick={() => { reset(); setOpen(!open); }}>{c.open}</button>
    <div id={id + "-panel"} hidden={!open}>
      {open && <div className="space-y-2 rounded-xl border border-borderSubtle p-3">
        <label htmlFor={id + "-note"} className="block font-semibold">{c.prompt}</label>
        <p id={id + "-help"} className="text-sm text-inkMuted">{c.privacy}</p>
        <textarea id={id + "-note"} rows={2} maxLength={limit} value={draft} autoComplete="off" spellCheck={false}
          aria-invalid={!!issue || undefined} aria-describedby={[id + "-help", issue ? id + "-issue" : ""].filter(Boolean).join(" ")}
          className="min-h-[76px] w-full rounded-xl border border-borderStrong px-3 py-2" onChange={e => edit(e.target.value)} />
        {issue && <p role="alert" id={id + "-issue"}>{c[issue]}</p>}
        {phase === "draft" && <button type="button" className={button} onClick={start}>{c.show}</button>}
        {phase === "choices" && <div className="flex flex-wrap gap-2">
          <button ref={choices} type="button" className={button} onClick={() => setPhase("observeStep")}>{c.observe}</button>
          <button type="button" className={button} onClick={() => setPhase("sketchStep")}>{c.sketch}</button>
          <button type="button" className={button} onClick={() => setPhase("fallback")}>{c.neither}</button>
        </div>}
        {phase !== "draft" && phase !== "choices" && <>
          <p ref={result} tabIndex={-1} className="break-words">{c[phase]}</p>
          <button type="button" className={button} onClick={() => { reset(); setOpen(false); onWriteIdea(); }}>{c.writeIdea}</button>
        </>}
      </div>}
    </div>
  </div>;
}
