import { ArrowLeft, BookOpen, CheckCircle2, ChevronRight, CircleCheck, Coins, MessageCircle, PiggyBank, RotateCcw, ShieldAlert, Tags, Wallet } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { CanvasLocale } from "../founder_canvas/model";
import { audienceButton } from "../../screens/AudienceGate";
import { correctChoice, learningCopy, learningLessonIds } from "./learning-copy";
import "./learning-practice.css";

type Frame = Readonly<{ lesson: number; selected: 0 | 1 | null; done: boolean }>;
const start = (): Frame => ({ lesson: 0, selected: null, done: false });
const lessonIcons = { stock: BookOpen, idea: MessageCircle, price: Tags, change: Coins, saving: PiggyBank, payment: Wallet, scam: ShieldAlert } as const;

export function OfflineLearningPractice({ locale, onExit }: { locale: CanvasLocale; onExit: () => void }) {
  // All progress exists only in this mounted learning visit, not in an account,
  // URL, storage, voice subsystem or request. Stale callbacks cannot advance it.
  const [frame, setFrame] = useState<Frame>(start);
  const active = useRef<Frame | null>(frame);
  const heading = useRef<HTMLHeadingElement>(null);
  const c = learningCopy[locale];
  const lessonId = learningLessonIds[frame.lesson];
  const lesson = c.lessons[lessonId];
  const Icon = lessonIcons[lessonId];
  const isCorrect = frame.selected === correctChoice[lessonId];
  const isWrong = frame.selected !== null && !isCorrect;
  function change(next: Frame) {
    if (active.current !== frame) return;
    active.current = next;
    setFrame(next);
  }
  useLayoutEffect(() => {
    active.current = frame;
    return () => { if (active.current === frame) active.current = null; };
  }, [frame]);
  useLayoutEffect(() => { heading.current?.focus(); }, [frame.lesson, frame.done]);

  function answer(choice: 0 | 1) { if (!frame.done) change({ ...frame, selected: choice }); }
  function previous() {
    if (frame.done) change({ lesson: frame.lesson, selected: null, done: false });
    else if (frame.lesson > 0) change({ lesson: frame.lesson - 1, selected: null, done: false });
  }
  function next() {
    if (frame.done || !isCorrect) return;
    if (frame.lesson === learningLessonIds.length - 1) change({ ...frame, selected: null, done: true });
    else change({ lesson: frame.lesson + 1, selected: null, done: false });
  }
  function retry() {
    if (active.current !== frame || frame.done) return;
    change({ ...frame, selected: null });
    heading.current?.focus();
  }
  function restart() {
    if (active.current !== frame) return;
    change(start());
    heading.current?.focus();
  }
  function exit() {
    if (active.current !== frame) return;
    active.current = null;
    onExit();
  }

  return <main data-testid="offline-learning-practice" lang={locale} className="practice-page learning-practice">
    <header className="practice-heading"><h1>{c.title}</h1><p>{c.note}</p><p>{c.intro}</p></header>
    <div className="learning-progress" data-testid="offline-learning-progress">
      <span>{c.progress(frame.lesson + 1, learningLessonIds.length)}</span>
      <div className="learning-progress-bars" aria-hidden="true">
        {learningLessonIds.map((id, index) => <span key={id} data-current={index === frame.lesson && !frame.done} data-complete={index < frame.lesson || frame.done || (index === frame.lesson && isCorrect)} />)}
      </div>
    </div>
    <section className="practice-lesson" aria-labelledby="learning-lesson-heading" data-testid="offline-learning-lesson" data-lesson={frame.done ? "complete" : lessonId}>
      {frame.done ? <>
        <CheckCircle2 aria-hidden="true" focusable="false" />
        <h2 id="learning-lesson-heading" ref={heading} tabIndex={-1} data-testid="offline-learning-done">{c.done}</h2>
        <p>{c.recap}</p><p>{c.safety}</p>
        <button type="button" className="learning-primary" data-testid="offline-learning-replay" onClick={restart}>
          <RotateCcw aria-hidden="true" focusable="false" />{c.restart}
        </button>
      </> : <>
        <Icon aria-hidden="true" focusable="false" />
        <h2 id="learning-lesson-heading" ref={heading} tabIndex={-1}>{lesson.title}</h2>
        <p>{lesson.story}</p>
        <div className="practice-answers">
          {([0, 1] as const).map(choice => <button key={choice} type="button"
            data-testid={lessonId === "stock" ? (choice === 0 ? "offline-learning-two" : "offline-learning-three") : `offline-learning-choice-${choice}`}
            aria-pressed={frame.selected === choice} className={audienceButton} onClick={() => answer(choice)}>{lesson.choices[choice]}</button>)}
        </div>
        {frame.selected !== null && <p role="status" className="practice-feedback">
          {isCorrect ? <CircleCheck aria-hidden="true" focusable="false" /> : <RotateCcw aria-hidden="true" focusable="false" />}
          <span>{isCorrect ? lesson.answer : lesson.retry}</span>
        </p>}
        {isCorrect && <button type="button" className="learning-primary" data-testid="offline-learning-next" onClick={next}>
          {frame.lesson === learningLessonIds.length - 1 ? c.finish : c.next}<ChevronRight aria-hidden="true" focusable="false" />
        </button>}
        {isWrong && <button type="button" className="learning-primary" data-testid="offline-learning-retry" onClick={retry}>
          <RotateCcw aria-hidden="true" focusable="false" />{c.retry}
        </button>}
      </>}
      <div className="learning-actions">
        {(frame.lesson > 0 || frame.done) && <button type="button" data-testid="offline-learning-previous" className="practice-back" onClick={previous}>
          <ArrowLeft aria-hidden="true" focusable="false" />{c.previous}
        </button>}
        {!frame.done && <button type="button" data-testid="offline-learning-restart" className="practice-back" onClick={restart}>
          <RotateCcw aria-hidden="true" focusable="false" />{c.restart}
        </button>}
      </div>
    </section>
    <button type="button" data-testid="offline-learning-exit" className="practice-back" onClick={exit}>
      <ArrowLeft aria-hidden="true" focusable="false" />{c.exit}
    </button>
  </main>;
}
