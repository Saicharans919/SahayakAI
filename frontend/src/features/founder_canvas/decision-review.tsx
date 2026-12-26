import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { decisionCopy } from "./decision-copy";
import { decisionLimits, decisionText, reviewFounderDecision, type Capacity, type DecisionMode,
  type DecisionReview, type OptionKey } from "./decision-model";
import type { CanvasLocale } from "./model";

type Core = Readonly<{ idea: string; buyer: string; sell: string; work: string; delivery: string }>;
const testId = (suffix: string) => "founder-decision-" + suffix;
const btn = "min-h-[48px] max-w-full break-words rounded-xl border border-borderStrong px-3 py-2 text-left font-semibold";
const field = "min-h-[48px] w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink";
const blank = { skill: "", substitute: "" };
export function FounderDecisionReview({ locale, core, onFocusIdea, registerPrivacy }: {
  locale: CanvasLocale;
  core: Core;
  onFocusIdea: () => void;
  registerPrivacy?: (retire: () => void) => () => void;
}) {
  const c = decisionCopy[locale];
  const uid = useId();
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const [mode, setMode] = useState<DecisionMode | null>(null);
  const [draft, setDraft] = useState(blank);
  const [capacity, setCapacity] = useState<Capacity>("unknown");
  const [blocked, setBlocked] = useState<keyof typeof blank | null>(null);
  const [reviewed, setReviewed] = useState<Readonly<{ scope: object; value: DecisionReview; focusIdea: () => void }> | null>(null);
  const [picked, setPicked] = useState<OptionKey | "none" | null>(null);
  const [revision, setRevision] = useState(0);
  // Parent text revisions include edit→undo even when the strings end up equal.
  const scope = useMemo(() => ({}), [core, locale]);
  const lease = useMemo(() => ({}), [scope, revision]);
  const active = useRef<object | null>(null);
  const committed = useRef<object | null>(null);
  useLayoutEffect(() => {
    active.current = lease;
    committed.current = lease;
    return () => {
      if (active.current === lease) active.current = null;
      if (committed.current === lease) committed.current = null;
    };
  }, [lease]);

  const current = reviewed?.scope === scope && mode ? reviewed.value : null;
  const result = current?.status === "ready" && current.mode === mode ? current : null;
  const issue = current?.status === "needsInput" ? current : null;
  const reset = useCallback(() => {
    // Native privacy or lifecycle events can retire this render before React commits.
    active.current = null;
    committed.current = null;
    setRevision(revision => revision + 1);
    setMode(null);
    setDraft(blank);
    setCapacity("unknown");
    setBlocked(null);
    setReviewed(null);
    setPicked(null);
  }, []);

  useLayoutEffect(() => registerPrivacy?.(reset), [registerPrivacy, reset]);
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === "hidden") reset(); };
    window.addEventListener("pagehide", reset);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", reset);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [reset]);
  useLayoutEffect(() => {
    setReviewed(prior => prior?.scope === scope ? prior : null);
    setPicked(null);
  }, [scope]);
  useLayoutEffect(() => {
    if (result) resultHeading.current?.focus();
    else if (issue?.field === "idea" && reviewed?.scope === scope) reviewed.focusIdea();
  }, [result, issue, reviewed, scope]);

  function takeCurrent() {
    if (active.current !== lease) return false;
    active.current = null;
    setRevision(revision => revision + 1);
    return true;
  }

  function close() {
    // Current Close still wins if a Review was already queued in this render.
    if (committed.current === lease) reset();
  }

  function switchMode(which: DecisionMode) {
    if (!takeCurrent()) return;
    setMode(which);
    setDraft(blank);
    setCapacity("unknown");
    setBlocked(null);
    setReviewed(null);
    setPicked(null);
  }
  function change(which: keyof typeof blank, text: string) {
    if (!takeCurrent()) return;
    const parsed = decisionText(which, text);
    setDraft(old => ({ ...old, [which]: parsed.ok ? text : "" }));
    setBlocked(parsed.ok ? null : which);
    setReviewed(null);
    setPicked(null);
  }
  function review() {
    if (!mode || blocked || !takeCurrent()) return;
    const value = reviewFounderDecision({ mode, idea: core.idea, buyer: core.buyer,
      sell: core.sell, operate: core.work, delivery: core.delivery, capacity, ...draft });
    setPicked(null);
    // This can be queued in the same batch as a parent edit; render and focus
    // only if the actual committed founder context still matches.
    setReviewed({ scope, value, focusIdea: onFocusIdea });
  }

  function choose(option: OptionKey | "none") {
    if (result?.mode !== "discover" || (option !== "none" && !result.options.includes(option)) || !takeCurrent()) return;
    setPicked(option);
  }

  function key(event: KeyboardEvent<HTMLInputElement>) {
    if (active.current === lease && event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      review();
    }
  }
  function input(name: keyof typeof blank, label: string) {
    return <div className="space-y-1">
      <label className="block font-semibold" htmlFor={uid + name}>{label}</label>
      <input type="text" id={uid + name} className={field} maxLength={decisionLimits[name]}
        data-testid={testId(name)} value={draft[name]} autoComplete="off" spellCheck={false}
        aria-invalid={blocked === name || issue?.field === name || undefined} aria-describedby={uid + "private"}
        onKeyDown={key} onChange={event => change(name, event.currentTarget.value)} />
    </div>;
  }

  return <section className="min-w-0 space-y-2 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3"
    aria-labelledby={uid + "title"} data-testid={testId("entry")}>
    <h2 className="font-bold" id={uid + "title"}>{c.title}</h2>
    <p className="text-sm text-inkMuted">{c.intro}</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={btn} aria-pressed={mode === "critique"} data-testid={testId("critique")}
        onClick={() => switchMode("critique")}>{c.critique}</button>
      <button type="button" className={btn} aria-pressed={mode === "discover"} data-testid={testId("discover")}
        onClick={() => switchMode("discover")}>{c.discover}</button>
    </div>
    {mode && <div className="space-y-2">
      {mode === "discover" && input("skill", c.skill)}
      <details className="rounded-lg border border-borderSubtle px-2">
        <summary className="min-h-[48px] cursor-pointer py-2 font-semibold">{c.extra}</summary>
        <div className="space-y-2 pb-2">
          <label className="block font-semibold" htmlFor={uid + "capacity"}>{c.capacity}</label>
          <select id={uid + "capacity"} className={field} value={capacity} data-testid={testId("capacity")}
            onChange={event => {
              const value = event.currentTarget.value;
              if ((value !== "unknown" && value !== "notReady" && value !== "ready") || !takeCurrent()) return;
              setCapacity(value); setReviewed(null); setPicked(null);
            }}>
            <option value="unknown">{c.unknown}</option><option value="notReady">{c.notReady}</option><option value="ready">{c.ready}</option>
          </select>
          {mode === "critique" && input("substitute", c.substitute)}
        </div>
      </details>
      <p id={uid + "private"} className="text-sm text-inkMuted">{c.privateText}</p>
      {(issue || blocked) && <p role="alert" data-testid={testId("issue")}>{blocked ? c.privateText :
        issue?.reason === "missing" && issue.field === "skill" ? c.missingSkill :
        issue?.reason === "missing" && issue.field === "idea" ? c.missingIdea : c.fix}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn + " border-primary bg-primarySoft disabled:opacity-50"} data-testid={testId("review")}
          onClick={review} disabled={!!blocked}>{c.review}</button>
        <button type="button" className={btn} onClick={close} data-testid={testId("close")}>{c.close}</button>
      </div>
    </div>}
    {result && <section className="space-y-2 border-t border-borderSubtle pt-2" aria-labelledby={uid + "result"}
      data-testid={testId("result")} data-mode={result.mode} data-stance={result.mode === "critique" ? result.stance : undefined}>
      <h3 id={uid + "result"} ref={resultHeading} tabIndex={-1} className="font-bold">{c.result}</h3>
      <p className="whitespace-pre-wrap"><strong>{c.yourWords}:</strong>{" "}
        <span data-testid={testId("authored")}>{result.mode === "critique" ? result.observations.idea : result.observations.skill}</span></p>
      {result.observations.buyer && <p><strong>{c.possibleBuyer}:</strong> {result.observations.buyer}</p>}
      {result.mode === "critique" ? <>
        <p data-testid={testId("stance")}>{c.stance[result.stance]}</p>
        {result.observations.substitute && <p><strong>{c.currentChoice}:</strong> {result.observations.substitute}</p>}
        <details className="rounded-lg border border-borderSubtle px-2">
          <summary className="min-h-[48px] cursor-pointer py-2 font-semibold">{c.hypothetical}</summary>
          <ul className="list-disc space-y-1 pb-2 ps-5 text-sm">
            {[c.buyerRisk, c.costRisk, c.scopeRisk, c.toolsRisk].map(line => <li key={line}>{line}</li>)}
          </ul>
        </details>
      </> : <>
        <p><strong>{c.possibleOptions}</strong> {c.optionNote}</p>
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          {result.options.map(option => <div className="space-y-1 rounded-lg border border-borderSubtle p-2" key={option}>
            <h4 className="font-semibold">{c.options[option][0]}</h4>
            <p>{c.options[option][1]}</p>
            <p className="text-sm">{c.options[option][2]}</p>
            <button type="button" className={btn} aria-pressed={picked === option}
              data-testid={testId(option)} onClick={() => choose(option)}>{c.pick}</button>
          </div>)}
        </div>
        <button type="button" className={btn} onClick={() => choose("none")} data-testid={testId("reject")}>{c.reject}</button>
        {picked && <p role="status">{picked === "none" ? c.rejected : c.picked}</p>}
      </>}
      {picked !== "none" && <p data-testid={testId("next")} data-next={result.next}><strong>{c.nextLabel}:</strong>{" "}{c.next[result.next]}</p>}
      <p className="text-sm text-inkMuted">{c.unknownFacts}</p>
    </section>}
  </section>;
}