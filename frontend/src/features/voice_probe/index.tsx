import { useLayoutEffect, useRef, useState } from "react";
import { captureTelugu, type CaptureResult } from "./capture";
import { probeCopy } from "./copy";
import { exampleTotals, fixture, reservePreview, reserveScripts, scoreJSON, type Engine, type Locale, type Noise, type Score } from "./fixture";

type Props = { adultOperator: boolean; locale: Locale; amountsHidden?: boolean };
type Status = "idle" | "waiting" | "listening" | "unsupported" | "empty";
type View = {
  consent: boolean; raw: string; engine: Engine; status: Status; applied: number; noise: Noise;
  score: Score | null; revision: number;
};
const blank = (): View => ({ consent: false, raw: "", engine: "typed", status: "idle", applied: fixture.reserve_paise, noise: "unspecified", score: null, revision: 0 });
const foreground = () => document.visibilityState === "visible" && document.hasFocus();
const control = "min-w-[48px] min-h-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 break-words";

/** Deliberately NOT imported by App/BlueprintApp or any guest or child route. */
export function OperatorVoiceProbe({ adultOperator, locale, amountsHidden = false }: Props) {
  const [masked, setMasked] = useState(false);
  const c = probeCopy[locale];
  if (!adultOperator) return <p lang={locale}>{c.gate}</p>;
  if (masked || amountsHidden) return <section lang={locale}><p role="status">{c.hidden}</p>
    {!amountsHidden && <button className={control} type="button" onClick={() => setMasked(false)}>{c.show}</button>}</section>;
  return <Form key={locale} locale={locale} onHide={() => setMasked(true)} />;
}

function Form({ locale, onHide }: { locale: Locale; onHide(): void }) {
  const c = probeCopy[locale];
  const [view, setView] = useState<View>(blank);
  const current = useRef(view);
  const counter = useRef(0);
  const mounted = useRef(false);
  const active = useRef<{ controller: AbortController; stop?: () => void } | null>(null);
  const set = (patch: Partial<View>) => {
    if (!mounted.current) return;
    const next = { ...current.current, ...patch, revision: current.current.revision + 1 };
    current.current = next;
    setView(next);
  };
  const retire = () => { const was = active.current; active.current = null; was?.controller.abort(); };
  const reset = () => { retire(); set(blank()); };
  useLayoutEffect(() => {
    mounted.current = true;
    const visible = () => { if (document.visibilityState !== "visible") reset(); };
    window.addEventListener("blur", reset); window.addEventListener("pagehide", reset);
    document.addEventListener("visibilitychange", visible);
    return () => {
      mounted.current = false; retire(); current.current = blank();
      window.removeEventListener("blur", reset); window.removeEventListener("pagehide", reset);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  const ownView = () => mounted.current && current.current === view && foreground();
  const run = () => {
    if (!ownView() || !view.consent || active.current) return;
    const token = { controller: new AbortController(), stop: undefined as undefined | (() => void) };
    const id = ++counter.current;
    let readyMs: number | null = null;
    active.current = token;
    // Single-use consent. Retire the prior text/score before issuing a fresh query.
    set({ consent: false, status: "waiting", raw: "", score: null, engine: "local-te-IN" });
    const same = () => mounted.current && active.current === token && !token.controller.signal.aborted && foreground();
    const finish = (outcome: CaptureResult, raw: string, ms: number) => {
      if (!same()) return;
      active.current = null;
      const engine = outcome === "unavailable" ? "unavailable" : "local-te-IN";
      const preview = reservePreview(raw, engine, "te");
      set({ raw, engine, status: outcome === "final" ? "idle" : outcome === "empty" ? "empty" : "unsupported",
        score: { turn_id: id, language: preview?.language ?? "te", noise_profile: view.noise, engine_label: engine,
          slot_match: !preview ? "abstained" : preview.reserve_paise === 300000 ? "match" : "mismatch",
          press_to_ready_ms: readyMs, press_to_preview_ms: outcome === "final" ? ms : null } });
    };
    token.stop = captureTelugu(token.controller.signal, {
      ready(ms) { if (same()) { readyMs = ms; set({ status: "listening" }); } }, done: finish,
    }).stop;
  };
  const edit = (raw: string) => {
    if (!ownView()) return;
    retire();
    // Invalidate recognition and every earlier Apply before exposing a manual preview.
    const preview = reservePreview(raw, "typed", locale);
    const id = view.engine === "typed" && view.score ? view.score.turn_id : ++counter.current;
    set({ raw, consent: false, engine: "typed", status: "idle", score: raw ? {
      turn_id: id, language: preview?.language ?? locale, noise_profile: view.noise, engine_label: "typed",
      slot_match: !preview ? "abstained" : preview.reserve_paise === 300000 ? "match" : "mismatch",
      press_to_ready_ms: null, press_to_preview_ms: null,
    } : null });
  };
  const preview = reservePreview(view.raw, view.engine, locale);
  const totals = exampleTotals(view.applied);
  const exported = view.score && scoreJSON(view.score);
  const money = (paise: number) => new Intl.NumberFormat(locale + "-IN", { style: "currency", currency: "INR" }).format(paise / 100);
  const pending = view.status === "waiting" || view.status === "listening";
  return <section lang={locale} aria-labelledby="probe-heading" className="practice-page space-y-3">
    <header className="practice-heading"><h1 id="probe-heading">{c.title}</h1><p>{c.about}</p></header>
    <button type="button" className={control} onClick={() => { if (ownView()) { reset(); onHide(); } }}>{c.hide}</button>
    <dl className="tabular-nums">{[[c.total, fixture.total_paise], [c.quote, fixture.quote_paise], [c.saved, totals.reserve_paise], [c.gap, totals.gap_paise]].map(([label, amount]) =>
      <div key={label}><dt>{label}</dt><dd data-testid={label === c.saved ? "probe-applied" : label === c.gap ? "probe-gap" : undefined}>{money(Number(amount))}</dd></div>)}</dl>
    <p>{c.prompt}: <span lang="te">{reserveScripts.te}</span></p>
    <label className="block">{c.noise} <select className={control} disabled={pending} value={view.noise} onChange={e => {
      if (!ownView()) return;
      const v = e.currentTarget.value; if (v === "quiet" || v === "fan" || v === "unspecified") set({ noise: v });
    }}>{(["unspecified", "quiet", "fan"] as const).map(n => <option key={n} value={n}>{c[n]}</option>)}</select></label>
    <div className="flex flex-wrap gap-2">
      {!pending && <button type="button" data-testid="probe-consent" className={control} aria-pressed={view.consent} onClick={() => {
        if (!ownView()) return; if (view.consent) reset(); else set({ consent: true });
      }}>{view.consent ? c.revoke : c.consent}</button>}
      <button type="button" data-testid="probe-start" className={control} disabled={!view.consent || pending} onClick={run}>{c.start}</button>
      <button type="button" data-testid="probe-stop" className={control} disabled={!pending} onClick={() => { if (ownView()) active.current?.stop?.(); }}>{c.stop}</button>
      <button type="button" data-testid="probe-cancel" className={control} onClick={() => { if (ownView()) reset(); }}>{c.cancel}</button>
    </div>
    <p role="status">{view.status !== "idle" ? c[view.status] : ""}</p>
    <label className="block">{c.edit}<textarea className={control + " block w-full"} data-testid="probe-transcript" rows={2}
      maxLength={160} spellCheck={false} autoComplete="off" value={view.raw} onChange={e => edit(e.currentTarget.value)} /></label>
    <p aria-live="polite" data-testid="probe-preview" className="tabular-nums">{preview ? c.preview + ": " + money(preview.reserve_paise) + " (reserve_paise: " + preview.reserve_paise + ")" : view.raw ? c.clarify : ""}</p>
    <button type="button" className={control} data-testid="probe-apply" disabled={pending || !preview} onClick={() => {
      if (!ownView() || active.current || !preview) return;
      set({ applied: preview.reserve_paise, raw: "", consent: false });
    }}>{c.apply}</button>
    {exported && <a className={control + " inline-flex items-center"} data-testid="probe-score" download="voice-probe-score.json"
      href={"data:application/json;charset=utf-8," + encodeURIComponent(exported)}>{c.download}</a>}
  </section>;
}
export default OperatorVoiceProbe;
