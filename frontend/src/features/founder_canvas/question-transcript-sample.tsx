import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createFounderQuestionPractice, founderQuestionFixture, transcriptReviewWindowMs } from "../../voice/transcriptPractice";

const id = (part: string) => "founder-canvas-transcript-" + part;
const button = "min-h-[48px] max-w-full break-words rounded-xl border border-borderStrong px-4 py-2 text-left font-semibold";
const copy = {
  note: "ముందే రాసిన నమూనా మాత్రమే. మైక్ వాడం.",
  show: "నమూనా ప్రశ్న చూడండి",
  review: "ఈ వాక్యాన్ని చూశాను",
  insert: "ఈ వాక్యాన్ని ప్రశ్నగా పెట్టండి",
  cancel: "నమూనా వద్దు",
  unavailable: "ఈ నమూనా ఇప్పుడు అందుబాటులో లేదు. మీరే టైప్ చేయొచ్చు.",
} as const;
type Phase = "idle" | "preview" | "reviewed";
type Moment = { controller: AbortController; turn: symbol; review: symbol | null; timer: number };

function visible() { return document.visibilityState !== "hidden"; }

export default function FounderQuestionSample({ revision, openNow, onInsert }: {
  revision: number; openNow: () => boolean; onInsert: (value: string, revision: number) => boolean;
}) {
  const [engine] = useState(() => createFounderQuestionPractice(() => performance.now()));
  const [phase, setPhase] = useState<Phase>("idle");
  const [unavailable, setUnavailable] = useState(false);
  const run = useRef<Moment | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLParagraphElement>(null);
  const insert = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  const release = useCallback(() => {
    const current = run.current;
    run.current = null;
    if (current) {
      window.clearTimeout(current.timer);
      current.controller.abort();
    }
    engine.cancel();
  }, [engine]);

  const reset = useCallback((failed = false) => {
    release();
    setUnavailable(failed);
    setPhase("idle");
  }, [release]);

  useLayoutEffect(() => release, [release]);
  useEffect(() => {
    const background = () => { if (!visible()) reset(); };
    const pagehide = () => reset();
    document.addEventListener("visibilitychange", background);
    window.addEventListener("pagehide", pagehide);
    return () => {
      document.removeEventListener("visibilitychange", background);
      window.removeEventListener("pagehide", pagehide);
    };
  }, [reset]);
  useLayoutEffect(() => {
    if (!visible()) return;
    if (phase === "preview") preview.current?.focus();
    else if (phase === "reviewed") insert.current?.focus();
    else if (returnFocus.current) opener.current?.focus();
    returnFocus.current = false;
  }, [phase]);

  function start() {
    if (phase !== "idle" || !visible() || !openNow()) return;
    release();
    const controller = new AbortController();
    engine.configure({ trial: "fixture-only", audience: "adult", consent: "granted", consentLocale: "te-IN",
      policy: "allowed", locale: "te-IN", signal: controller.signal });
    const turn = engine.begin();
    const received = turn !== null && engine.receiveFinal(turn, "te-IN", true, founderQuestionFixture);
    const result = engine.snapshot();
    if (!turn || !received || result.stage !== "preview" || result.text !== founderQuestionFixture) {
      controller.abort();
      reset(true);
      return;
    }
    const timer = window.setTimeout(() => {
      if (run.current?.turn === turn) { returnFocus.current = true; reset(true); }
    }, transcriptReviewWindowMs);
    run.current = { controller, turn, review: null, timer };
    setUnavailable(false);
    setPhase("preview");
  }
  function review() {
    const current = run.current;
    if (!current || phase !== "preview" || !visible() || !openNow()) { reset(); return; }
    current.review = engine.review(current.turn, true);
    if (!current.review) { reset(true); return; }
    setPhase("reviewed");
  }
  function useText() {
    const current = run.current;
    if (!current?.review || phase !== "reviewed" || !visible() || !openNow()) { reset(); return; }
    const used = engine.apply(current.turn, current.review, true);
    const result = engine.snapshot();
    if (!used || result.stage !== "local-draft" || result.draft.locale !== "te-IN" ||
        result.draft.text !== founderQuestionFixture) { reset(true); return; }
    // The receipt is spent before crossing into the ordinary typed field.
    release();
    if (!onInsert(result.draft.text, revision)) reset(true);
  }

  return <div className="space-y-2 rounded-xl border border-borderSubtle p-3" data-testid={id("sample")} data-phase={phase}>
    <p className="text-sm text-inkMuted">{copy.note}</p>
    {phase === "idle" ? <>
      {unavailable && <p role="status" data-testid={id("unavailable")}>{copy.unavailable}</p>}
      <button ref={opener} type="button" className={button} data-testid={id("show")} onClick={start}>{copy.show}</button>
    </> : <>
      <p ref={preview} tabIndex={-1} data-testid={id("preview")}>{founderQuestionFixture}</p>
      <div className="flex flex-wrap gap-2">
        {phase === "preview"
          ? <button type="button" className={button} data-testid={id("review")} onClick={review}>{copy.review}</button>
          : <button ref={insert} type="button" className={button} data-testid={id("insert")} onClick={useText}>{copy.insert}</button>}
        <button type="button" className={button} data-testid={id("cancel")} onClick={() => {
          returnFocus.current = true;
          reset();
        }}>{copy.cancel}</button>
      </div>
    </>}
  </div>;
}
