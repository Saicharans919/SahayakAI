import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { businessQuestionCopy } from "./business-question-copy";
import { founderQuestionLimit, type QuestionGuide } from "./business-question-model";
import { canvasCopy } from "./copy";
import type { CanvasLocale } from "./model";

export const founderQuestionFixtureEnabled = import.meta.env.VITE_ENABLE_FOUNDER_TRANSCRIPT_FIXTURE === "true";
const QuestionSample = founderQuestionFixtureEnabled ? lazy(() => import("./question-transcript-sample")) : null;

export type QuestionPractice = "firstCustomer" | "assumptionEstimate" | "writtenQuoteTerms" | "operatingPlan";
const id = (part: string) => "founder-canvas-question-" + part;
const button = "min-h-[48px] max-w-full break-words rounded-xl border border-borderStrong px-4 py-2 text-left font-semibold";
export function questionPracticeFor(guide: QuestionGuide | null): QuestionPractice | null {
  return guide?.kind === "practice" || guide?.kind === "localPriceUnavailable" ? guide.next : null;
}
export function QuestionTrialCue({ locale, next }: { locale: CanvasLocale; next: QuestionPractice }) {
  const c = businessQuestionCopy[locale];
  return <p data-testid={id("trial-cue")} data-practice={next} className="rounded-xl bg-surfaceSubtle p-3 text-sm">
    {next === "firstCustomer" ? c.trialFirst : next === "assumptionEstimate" ? c.trialEstimate
      : next === "operatingPlan" ? c.trialOperating : c.trialQuote}
  </p>;
}
export function FounderBusinessQuestion({ locale, value, guide, needsIdea, onChange, onCheck, onFollow, onAddIdea, sample }: {
  locale: CanvasLocale; value: string; guide: QuestionGuide | null; needsIdea: boolean;
  onChange: (value: string) => void; onCheck: () => void; onFollow: () => void; onAddIdea: () => void;
  sample?: Readonly<{ revision: number; insert: (value: string, revision: number) => boolean }>;
}) {
  const c = businessQuestionCopy[locale];
  const input = useRef<HTMLTextAreaElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const outcome = useRef<HTMLDivElement>(null);
  const next = questionPracticeFor(guide);
  useEffect(() => {
    if (guide?.kind === "blocked") input.current?.focus();
    else if (guide) outcome.current?.focus();
  }, [guide]);

  return (
    <details ref={details} className="rounded-xl border border-borderSubtle px-3" data-testid={id("panel")}
      onToggle={QuestionSample ? event => setOpen(event.currentTarget.open) : undefined}>
      <summary data-testid={id("open")} className="min-h-[48px] cursor-pointer py-2 font-semibold">{c.entry}</summary>
      <div className="space-y-2 pb-3">
        <p className="text-sm text-inkMuted" id={id("hint")}>{c.note}</p>
        <label htmlFor={id("input")} className="block font-semibold">{c.label}</label>
        <textarea ref={input} id={id("input")} data-testid={id("input")} value={value} maxLength={founderQuestionLimit}
          autoComplete="off" spellCheck={false} rows={2} aria-invalid={guide?.kind === "blocked" || undefined}
          aria-describedby={id("hint") + (guide?.kind === "blocked" ? " " + id("error") : "")}
          className="min-h-[76px] w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base"
          onChange={event => onChange(event.target.value)} />
        {guide?.kind === "blocked" && <p role="alert" id={id("error")} data-testid={id("error")}
          data-issue={guide.issue} className="text-dangerInk">{canvasCopy[locale][guide.issue]}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" data-testid={id("check")} className={button} onClick={onCheck}>{c.submit}</button>
          {value && <button type="button" data-testid={id("clear")} className={button}
            onClick={() => { onChange(""); input.current?.focus(); }}>{c.clear}</button>}
        </div>
        {QuestionSample && locale === "te" && value === "" && open && sample && <Suspense fallback={null}>
          <QuestionSample key={sample.revision} revision={sample.revision}
            openNow={() => details.current?.open === true}
            onInsert={(text, revision) => {
              if (!details.current?.open || !sample.insert(text, revision)) return false;
              input.current?.focus();
              return true;
            }} />
        </Suspense>}
        {guide && guide.kind !== "blocked" && <div ref={outcome} tabIndex={-1} className="space-y-2 rounded-xl bg-surfaceSubtle p-3"
          data-testid={id("result")} data-kind={guide.kind} data-reason={guide.kind === "cannotAnswerOffline" ? guide.reason : undefined}>
          {"question" in guide && <p data-testid={id("accepted")} className="whitespace-pre-wrap">{guide.question}</p>}
          {guide.kind === "empty" && <p>{c.empty}</p>}
          {needsIdea && <p id={id("prerequisite")} data-testid={id("prerequisite")}>{c.addIdea}</p>}
          {guide.kind === "practice" && <>
            <p>{c.notAnswer}</p><p>{guide.next === "operatingPlan" ? c.trialOperating : c[guide.next]}</p>
          </>}
          {guide.kind === "localPriceUnavailable" && <p>{c.writtenQuoteTerms}</p>}
          {guide.kind === "cannotAnswerOffline" && <>
            <p>{c.offline}</p>
            <p>{guide.reason === "mixed" || guide.reason === "unrelated" || guide.reason === "evidence" ? c[guide.reason] : c.unknown}</p>
          </>}
          {needsIdea && <button type="button" data-testid={id("add-idea")} className={button}
            aria-describedby={id("prerequisite")} onClick={onAddIdea}>{c.addIdeaAction}</button>}
          {next && !needsIdea && <button type="button" data-testid={id("follow")} className={button} data-practice={next} onClick={onFollow}>
            {next === "firstCustomer" ? c.chooseFirst : next === "assumptionEstimate" ? c.chooseEstimate
              : next === "operatingPlan" ? canvasCopy[locale].tryStep : c.chooseQuote}
          </button>}
        </div>}
      </div>
    </details>
  );
}
