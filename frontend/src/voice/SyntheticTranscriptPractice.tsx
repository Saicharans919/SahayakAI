import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createTranscriptPractice, type TranscriptPracticeScope, type TranscriptPracticeSnapshot } from "./transcriptPractice";
import type { LocalAsrLocale } from "./localReadiness";
import "./synthetic-transcript-practice.css";

/** Standalone local UI; it has no parent write, speech, sensor, provider or transcript-input interface. */
type SyntheticTranscriptPracticeProps = Readonly<{
  locale: string;
  audience: TranscriptPracticeScope["audience"];
  policy: TranscriptPracticeScope["policy"];
  trial?: TranscriptPracticeScope["trial"];
  /** Defaults to performance.now; deterministic fixture tests can supply a clock. */
  clock?: () => number;
}>;

type Sample = "reserve" | "mixed";
type Engine = ReturnType<typeof createTranscriptPractice>;
type StopReason = "stopped" | "cancelled" | "manual-takeover";
type Focus = "consent" | "sample" | "preview" | "apply" | "draft" | "manual";
const reviewWindowMs = 120_000;
const globals = { speechEnabled: false, typedAvailable: true } as const;

// Exact literals from the currently reviewed corpus in transcriptPractice.ts.
// This is purposefully not a free-form editor or a capture-result channel.
const approvedFixtures = {
  "te-IN": {
    reserve: "కాదు, ఇంటి కోసం మూడు వేలు పక్కన పెట్టు.",
    mixed: "Actually, home reserve మూడు వేలు. ఈసారి మాత్రమే, remember చేయొద్దు.",
    correction: "కాదు, ఇంటి కోసం రెండు వేలు పక్కన పెట్టు.",
  },
  "hi-IN": {
    reserve: "अभ्यास के मसौदे में तीन हज़ार रुपये अलग रखो।",
    correction: "अभ्यास के मसौदे में दो हज़ार रुपये अलग रखो।",
  },
  "en-IN": {
    reserve: "Set aside three thousand rupees in the practice draft.",
    correction: "Set aside two thousand rupees in the practice draft.",
  },
} as const;

const copy = {
  title: ["మాటల నమూనాను సరిచూడండి", "नमूने की लिखावट जाँचें", "Practise correcting a sample"],
  badge: ["నమూనా వాక్యం మాత్రమే — మైక్ లేదు", "सिर्फ़ नमूना पाठ — माइक नहीं", "Sample text, no microphone"],
  intro: ["ముందే రాసిన వాక్యాన్ని చూడండి, దానికి ఇచ్చిన మార్పు ప్రయత్నించండి. ఏదీ పంపరు, గుర్తుపెట్టుకోరు లేదా డబ్బు కదలదు.", "पहले से लिखा वाक्य देखें और उसका दिया हुआ सुधार आज़माएँ। कुछ भेजा या सहेजा नहीं जाता, कोई पैसा नहीं जाता।", "Look at a sentence written in advance, then try its approved correction. Nothing is sent, remembered, or paid."],
  consent: ["నేను పెద్దవాణ్ని. ఈ భాషలో కల్పిత వాక్యాన్ని చూడటానికి ఒప్పుకుంటున్నాను.", "मैं वयस्क हूँ और इस भाषा का काल्पनिक नमूना देखने के लिए सहमत हूँ।", "I’m an adult and agree to use a fictional sample in this language."],
  permitted: ["నమూనా చూడటానికి మాత్రమే ఒప్పుకున్నారు. ఇది మైక్‌కు అనుమతి కాదు.", "आपने सिर्फ़ नमूना देखने की सहमति दी है। यह माइक की अनुमति नहीं है।", "You agreed to sample text only. This is not microphone permission."],
  unavailable: ["ఇక్కడ నమూనా అందుబాటులో లేదు. విడిగా టైప్ చేయొచ్చు.", "यहाँ नमूना उपलब्ध नहीं है। आप अलग से लिख सकते हैं।", "The sample is unavailable here. You can type separately."],
  sample: ["ఏ నమూనా చూడాలి?", "कौन-सा नमूना देखें?", "Choose a sample"],
  reserve: ["సాధారణ నమూనా", "साधारण नमूना", "Plain sample"],
  mixed: ["తెలుగు, ఇంగ్లీష్ కలిసిన నమూనా", "तेलुगु और अंग्रेज़ी वाला नमूना", "Mixed Telugu and English sample"],
  load: ["నమూనా వాక్యం చూపించండి", "नमूना पाठ दिखाएँ", "Show sample text"],
  preview: ["సాధన వాక్యం", "अभ्यास का वाक्य", "Sample preview"],
  edit: ["ఇచ్చిన సవరణ వాడండి", "दिया हुआ सुधार लगाएँ", "Use the approved correction"],
  original: ["మొదటి వాక్యం పెట్టండి", "पहला वाक्य वापस लाएँ", "Restore the original sample"],
  review: ["ఈ వాక్యాన్ని చూసాను", "मैंने यह वाक्य देख लिया", "I reviewed this text"],
  reviewed: ["సరిచూశారు. ఇంకా సాధన ముసాయిదాలో పెట్టలేదు.", "पाठ देख लिया। अभी अभ्यास के मसौदे में नहीं गया।", "Reviewed. Not yet applied to the practice draft."],
  apply: ["సాధన ముసాయిదాలో మాత్రమే పెట్టండి", "सिर्फ़ अभ्यास के मसौदे में रखें", "Apply to practice draft only"],
  draft: ["ఇప్పటి సాధన ముసాయిదా", "इस अभ्यास का मसौदा", "Current practice draft"],
  draftHint: ["ఇది ఇక్కడే తాత్కాలికంగా ఉంది. డబ్బు లెక్క, అసలు చెల్లింపు లేదా వేరే ఫారం ఏదీ మారలేదు.", "यह अस्थायी पाठ यहीं है। असली रकम, भुगतान या कोई दूसरा फ़ॉर्म नहीं बदला।", "This temporary text stays here. It did not change any amount, payment, or other form."],
  manual: ["విడిగా టైప్ చేయండి", "अलग से लिखें", "Type separately"],
  manualText: ["మీ కల్పిత సాధన నోట్ (విడిగా)", "आपका काल्पनिक अभ्यास नोट (अलग)", "Separate fictional manual note"],
  manualHint: ["ఇది నమూనా ముసాయిదా కాదు. ఇక్కడ టైప్ చేస్తే మాటల సాధన ఆగుతుంది. అసలు వివరాలు వద్దు.", "यह नमूने का मसौदा नहीं है। यहाँ लिखने से नमूना बंद रहता है। असली जानकारी न दें।", "This note is separate. Typing here keeps sample practice stopped. Leave out real details."],
  stop: ["ఆపి ఖాళీ చేయండి", "रोकें और साफ़ करें", "Stop and clear"],
  cleared: ["సాధన ఖాళీ అయింది. మళ్లీ ప్రారంభించాలంటే మీ ఒప్పుకోలు కావాలి.", "अभ्यास साफ़ हो गया। दोबारा शुरू करने के लिए फिर सहमति दें।", "Practice cleared. Agree again before starting another sample."],
  expired: ["ఈ నమూనా సమయం ముగిసింది. మళ్లీ ఒప్పుకుని మొదలుపెట్టండి.", "इस नमूने का समय पूरा हुआ। फिर सहमति देकर शुरू करें।", "This sample timed out. Agree again to start another one."],
  blocked: ["ఆ వాక్యం సాధనలో వాడలేదు. ఇచ్చిన నమూనానే వాడండి.", "उस पाठ का अभ्यास में उपयोग नहीं हुआ। दिया हुआ नमूना ही इस्तेमाल करें।", "That text was not used. Start again with an approved sample."],
} as const;

type Words = keyof typeof copy;
type View = {
  scopeKey: string;
  consent: boolean;
  sample: Sample;
  snapshot: TranscriptPracticeSnapshot;
  manualOpen: boolean;
  manual: string;
  notice: "cleared" | "expired" | "blocked" | null;
};
const initialSnapshot = { ...globals, stage: "tap", reason: "disabled" } as const;
function initial(scopeKey: string): View {
  return { scopeKey, consent: false, sample: "reserve", snapshot: initialSnapshot,
    manualOpen: false, manual: "", notice: null };
}
function knownLocale(locale: string): locale is LocalAsrLocale {
  return locale === "te-IN" || locale === "hi-IN" || locale === "en-IN";
}
function approvedText(locale: LocalAsrLocale, text: string) {
  return (Object.values(approvedFixtures[locale]) as string[]).includes(text);
}
function sampleText(locale: LocalAsrLocale, sample: Sample) {
  const entries = approvedFixtures[locale];
  return sample === "reserve" ? entries.reserve : ("mixed" in entries ? entries.mixed : null);
}
function visibleNow() {
  return typeof document !== "undefined" && document.visibilityState !== "hidden";
}

export function SyntheticTranscriptPractice({
  locale, audience, policy, trial = "off", clock,
}: SyntheticTranscriptPracticeProps) {
  const supported = knownLocale(locale);
  const allowed = supported && trial === "fixture-only" && audience === "adult" && policy === "allowed";
  const lang = supported ? locale : "en-IN";
  const index = lang === "te-IN" ? 0 : lang === "hi-IN" ? 1 : 2;
  const T = (key: Words) => copy[key][index];
  const id = useId();
  const scopeKey = [locale, audience, policy, trial].join("|");
  const currentScope = useRef(scopeKey);
  currentScope.current = scopeKey;
  const clockRef = useRef(clock);
  clockRef.current = clock;
  const [engine] = useState<Engine>(() => createTranscriptPractice(() => clockRef.current?.() ?? performance.now()));
  const [view, setView] = useState<View>(() => initial(scopeKey));
  const state = view.scopeKey === scopeKey ? view : initial(scopeKey);
  const run = useRef<{
    scopeKey: string; abort: AbortController | null; turn: symbol | null;
    review: symbol | null; timer: number | null;
  }>({ scopeKey, abort: null, turn: null, review: null, timer: null });
  const pendingFocus = useRef<Focus | null>(null);
  const panel = useRef<HTMLElement>(null);

  const retire = useCallback((reason: StopReason) => {
    const r = run.current;
    if (r.timer !== null) window.clearTimeout(r.timer);
    r.abort?.abort();
    r.abort = null;
    r.turn = null;
    r.review = null;
    r.timer = null;
    engine.cancel(reason);
  }, [engine]);

  const stop = useCallback((reason: StopReason, target?: Focus, notice: View["notice"] = "cleared") => {
    retire(reason);
    pendingFocus.current = target ?? null;
    run.current.scopeKey = scopeKey;
    setView({ ...initial(scopeKey), notice, manualOpen: reason === "manual-takeover" });
  }, [retire, scopeKey]);

  useLayoutEffect(() => {
    if (run.current.scopeKey !== scopeKey) stop("cancelled", undefined);
  }, [scopeKey, stop]);
  useEffect(() => {
    const onVisibility = () => { if (!visibleNow()) stop("cancelled", undefined); };
    const onPageHide = () => stop("cancelled", undefined);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      retire("cancelled");
    };
  }, [retire, stop]);
  useLayoutEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (target && visibleNow()) panel.current?.querySelector<HTMLElement>(
      '[data-practice-focus="' + target + '"]',
    )?.focus();
  }, [view]);

  function failure() {
    const s = engine.snapshot();
    stop("cancelled", allowed ? "consent" : undefined,
      s.stage === "tap" && s.reason === "timed-out" ? "expired" : "blocked");
  }
  function actionAllowed() {
    return allowed && currentScope.current === scopeKey && run.current.scopeKey === scopeKey && visibleNow();
  }
  function agree() {
    if (!actionAllowed()) return;
    retire("cancelled");
    const controller = new AbortController();
    run.current.abort = controller;
    engine.configure({ trial, audience, policy, locale, consent: "granted", consentLocale: lang, signal: controller.signal });
    const snapshot = engine.snapshot();
    if (snapshot.stage !== "tap" || snapshot.reason !== "fixture-ready") { failure(); return; }
    pendingFocus.current = "sample";
    setView({ ...initial(scopeKey), consent: true, snapshot });
  }
  function load() {
    if (!state.consent || !actionAllowed() || run.current.abort?.signal.aborted !== false) return;
    const text = sampleText(lang, state.sample);
    const answer = engine.begin();
    if (!answer || text === null || !engine.receive(answer, state.sample, text)) { failure(); return; }
    const snapshot = engine.snapshot();
    if (snapshot.stage !== "preview" || snapshot.locale !== lang || !approvedText(lang, snapshot.text)) { failure(); return; }
    run.current.turn = answer;
    run.current.review = null;
    if (run.current.timer !== null) window.clearTimeout(run.current.timer);
    run.current.timer = window.setTimeout(() => {
      if (run.current.turn === answer && currentScope.current === scopeKey) stop("cancelled", undefined, "expired");
    }, reviewWindowMs);
    pendingFocus.current = "preview";
    setView({ ...state, snapshot, notice: null });
  }
  function edit(variant: "original" | "correction") {
    if (!state.consent || !actionAllowed() || !run.current.turn) return;
    const text = variant === "correction" ? approvedFixtures[lang].correction : sampleText(lang, state.sample);
    run.current.review = null;
    if (text === null || !engine.edit(run.current.turn, text)) { failure(); return; }
    const snapshot = engine.snapshot();
    if (snapshot.stage !== "preview" || snapshot.locale !== lang || !approvedText(lang, snapshot.text)) { failure(); return; }
    pendingFocus.current = "preview";
    setView({ ...state, snapshot });
  }
  function review() {
    if (!state.consent || !actionAllowed() || !run.current.turn || state.snapshot.stage !== "preview") return;
    const ticket = engine.review(run.current.turn, true);
    const snapshot = engine.snapshot();
    if (!ticket || snapshot.stage !== "reviewed" || snapshot.locale !== lang || !approvedText(lang, snapshot.text)) {
      failure(); return;
    }
    run.current.review = ticket;
    pendingFocus.current = "apply";
    setView({ ...state, snapshot });
  }
  function apply() {
    if (!state.consent || !actionAllowed() || state.snapshot.stage !== "reviewed" || !run.current.turn || !run.current.review) return;
    const reviewed = run.current.review;
    run.current.review = null;
    if (!engine.apply(run.current.turn, reviewed, true)) { failure(); return; }
    const snapshot = engine.snapshot();
    if (snapshot.stage !== "local-draft" || snapshot.draft.kind !== "fixture-text-only" ||
      snapshot.draft.locale !== lang || !approvedText(lang, snapshot.draft.text)) { failure(); return; }
    pendingFocus.current = "draft";
    setView({ ...state, snapshot });
  }

  const snapshot = state.snapshot;
  const current = allowed && state.consent;
  const preview = current && (snapshot.stage === "preview" || snapshot.stage === "reviewed") &&
    snapshot.locale === lang && approvedText(lang, snapshot.text) ? snapshot : null;
  const draft = current && snapshot.stage === "local-draft" && snapshot.draft.locale === lang &&
    approvedText(lang, snapshot.draft.text) ? snapshot.draft : null;
  const liveText = state.notice ? T(state.notice) :
    preview?.stage === "reviewed" ? T("reviewed") : state.consent && !preview && !draft ? T("permitted") : "";
  return (
    <section className="synthetic-transcript-practice" lang={lang} aria-labelledby={id + "-title"} ref={panel}>
      <h2 id={id + "-title"}>{T("title")}</h2>
      <p className="synthetic-transcript-practice__badge">{T("badge")}</p>
      <p>{T("intro")}</p>
      {!allowed && <p>{T("unavailable")}</p>}
      {!state.consent && allowed && (
        <button type="button" onClick={agree} data-practice-focus="consent">{T("consent")}</button>
      )}
      <p role="status" hidden={!liveText}>{liveText}</p>
      {current && !preview && !draft && (
        <div className="synthetic-transcript-practice__group">
          <label htmlFor={id + "-sample"}>{T("sample")}</label>
          <select id={id + "-sample"} data-practice-focus="sample" value={state.sample} onChange={event => {
            const selected = event.currentTarget.value;
            if (selected === "reserve" || (selected === "mixed" && lang === "te-IN")) {
              setView({ ...state, sample: selected });
            }
          }}>
            <option value="reserve">{T("reserve")}</option>
            {lang === "te-IN" && <option value="mixed">{T("mixed")}</option>}
          </select>
          <button type="button" onClick={load}>{T("load")}</button>
        </div>
      )}
      {preview && (
        <div className="synthetic-transcript-practice__group">
          <h3 tabIndex={-1} data-practice-focus="preview">{T("preview")}</h3>
          <blockquote data-practice-content="preview">{preview.text}</blockquote>
          <div className="synthetic-transcript-practice__actions">
            <button type="button" onClick={() => edit("correction")}>{T("edit")}</button>
            <button type="button" onClick={() => edit("original")}>{T("original")}</button>
            {preview.stage === "preview" ? (
              <button type="button" onClick={review}>{T("review")}</button>
            ) : (
              <button type="button" onClick={apply} data-practice-focus="apply">{T("apply")}</button>
            )}
          </div>
        </div>
      )}
      {draft && (
        <div className="synthetic-transcript-practice__group">
          <h3 tabIndex={-1} data-practice-focus="draft">{T("draft")}</h3>
          <blockquote data-practice-content="draft">{draft.text}</blockquote>
          <p>{T("draftHint")}</p>
        </div>
      )}
      <div className="synthetic-transcript-practice__actions">
        {!state.manualOpen && (
          <button type="button" onClick={() => stop("manual-takeover", "manual", null)}>{T("manual")}</button>
        )}
        {(state.consent || state.manualOpen) && (
          <button type="button" onClick={() => stop("stopped", allowed ? "consent" : undefined)}>{T("stop")}</button>
        )}
      </div>
      {state.manualOpen && (
        <div className="synthetic-transcript-practice__group">
          <label htmlFor={id + "-manual"}>{T("manualText")}</label>
          <p id={id + "-hint"}>{T("manualHint")}</p>
          <textarea id={id + "-manual"} maxLength={240} rows={3} data-practice-focus="manual"
            autoComplete="off" spellCheck={false} aria-describedby={id + "-hint"}
            value={state.manual} onChange={event => setView({ ...state, manual: event.currentTarget.value })} />
        </div>
      )}
    </section>
  );
}
