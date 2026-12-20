import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { weeklyCopy } from "./copy";
import {
  acceptsWeekCountDraft, acceptsWeekEndDraft, reviewWeeklySales, weekFields, type WeeklyLocale, type WeeklySalesDraft, type WeeklySalesReview as WeeklyResult, type WeekField,
} from "./model";

const id = (suffix: string) => "weekly-sales-review-" + suffix;
const control = "min-h-[48px] min-w-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base text-ink";
const button = control + " whitespace-normal break-words py-2 text-start font-semibold";
type EntryField = "earlierEnd" | "laterEnd" | "earlierCount" | "laterCount";
type Confirmation = "earlierComplete" | "laterComplete" | "sameMetric";
type Rejected = Partial<Record<EntryField, boolean>>;
type Reply = Extract<WeeklyResult, { status: "reviewed" }>;
type Issue = Extract<WeeklyResult, { field: WeekField }>;
const numberFormat = { en: "en-IN", te: "te-IN-u-nu-telu", hi: "hi-IN-u-nu-deva" };

export default function WeeklySalesReview({ locale, hideAmounts }: { locale: WeeklyLocale; hideAmounts: boolean }) {
  // Future authenticated host removes this component on lock or owner/route changes.
  if (hideAmounts) return null;
  return <VisibleWeekReview key={locale} locale={locale} />;
}

function VisibleWeekReview({ locale }: { locale: WeeklyLocale }) {
  const c = weeklyCopy[locale];
  const [open, setOpen] = useState(false);
  const entry = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  useEffect(() => {
    const clear = () => { flushSync(() => setOpen(false)); };
    const visibility = () => { if (document.visibilityState !== "visible") clear(); };
    const restoration = (event: PageTransitionEvent) => { if (event.persisted) clear(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", restoration);
    window.addEventListener("popstate", clear);
    window.addEventListener("hashchange", clear);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", restoration);
      window.removeEventListener("popstate", clear);
      window.removeEventListener("hashchange", clear);
    };
  }, []);
  return <section lang={locale} className="min-w-0 space-y-2" data-testid={id("preview")}>
    <button type="button" ref={entry} aria-expanded={open} aria-controls={open ? panelId : undefined}
      className={button} data-testid={id("entry")} onClick={() =>
        setOpen(previous => document.visibilityState === "visible" && !previous)}>{c.entry}</button>
    {open && <ReviewDraft locale={locale} panelId={panelId} onClose={() => {
      setOpen(false);
      entry.current?.focus();
    }} />}
  </section>;
}

function ReviewDraft({ locale, panelId, onClose }: { locale: WeeklyLocale; panelId: string; onClose: () => void }) {
  const c = weeklyCopy[locale];
  const format = new Intl.NumberFormat(numberFormat[locale], { useGrouping: false });
  const titleId = panelId + "-title";
  const dateHelpId = panelId + "-date-help";
  const noteRef = useRef<HTMLHeadingElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const inputRefs = useRef<Partial<Record<WeekField, HTMLInputElement>>>({});
  const [draft, setDraft] = useState<WeeklySalesDraft>({
    locale, earlierEnd: "", laterEnd: "", earlierCount: "", laterCount: "",
    earlierComplete: false, laterComplete: false, sameMetric: false,
  });
  const [rejected, setRejected] = useState<Rejected>({});
  const [issue, setIssue] = useState<Issue | null>(null);
  const [result, setResult] = useState<Reply | null>(null);

  useEffect(() => { noteRef.current?.focus(); }, []);
  useEffect(() => {
    if (issue) inputRefs.current[issue.field]?.focus();
    else if (result) resultRef.current?.focus();
  }, [issue, result]);

  function edit(field: EntryField, text: string) {
    const date = field === "earlierEnd" || field === "laterEnd";
    const denied = date ? !acceptsWeekEndDraft(text) : !acceptsWeekCountDraft(text, locale);
    const earlier = field === "earlierEnd" || field === "earlierCount";
    const count = earlier ? "earlierCount" : "laterCount";
    const coverage = earlier ? "earlierComplete" : "laterComplete";
    setDraft(previous => ({
      ...previous, ...(date ? { [count]: "" } : {}), [field]: denied ? "" : text,
      [coverage]: false, sameMetric: false,
    }));
    setRejected(previous => ({ ...previous, ...(date ? { [count]: false } : {}), [field]: denied }));
    setResult(null);
    setIssue(null);
  }

  function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (document.visibilityState !== "visible") { onClose(); return; }
    const bad = weekFields.find(field => rejected[field as EntryField]);
    const checked: WeeklyResult = bad ? { status: "invalid", field: bad } : reviewWeeklySales(draft);
    if (checked.status !== "reviewed") {
      setResult(null);
      setIssue(checked);
    } else {
      setIssue(null);
      setResult(checked);
    }
  }
  const errorFor = (field: WeekField) => rejected[field as EntryField] ? c.issue.invalid
    : issue?.field === field ? c.issue[issue.status] : null;
  const bind = (field: WeekField, node: HTMLInputElement | null) => {
    if (node) inputRefs.current[field] = node;
    else delete inputRefs.current[field];
  };

  function fieldInput(field: EntryField) {
    const fieldId = panelId + "-" + field;
    const issueId = fieldId + "-issue";
    const error = errorFor(field);
    const isDate = field === "earlierEnd" || field === "laterEnd";
    return <div className="min-w-0 space-y-1">
      <label className="block font-semibold" htmlFor={fieldId}>{c.labels[field]}</label>
      <input type="text" id={fieldId} data-testid={id(field)} inputMode={isDate ? "text" : "numeric"} autoComplete="off" spellCheck={false}
        className={control + " w-full"} aria-invalid={error ? true : undefined}
        aria-describedby={[isDate ? dateHelpId : null, error ? issueId : null].filter(Boolean).join(" ") || undefined}
        value={draft[field]} ref={node => bind(field, node)} onChange={event => edit(field, event.currentTarget.value)} />
      {error && <p role="alert" id={issueId} data-testid={id(field + "-issue")}>{error}</p>}
    </div>;
  }

  function confirmation(field: Confirmation) {
    const fieldId = panelId + "-" + field;
    const issueId = fieldId + "-issue";
    const error = errorFor(field);
    return <div className="space-y-1">
      <label htmlFor={fieldId} className="flex min-h-[48px] min-w-0 items-start gap-2 rounded-xl border border-borderSubtle p-3">
        <input type="checkbox" id={fieldId} data-testid={id(field)} className="mt-1 h-5 w-5 shrink-0"
          aria-invalid={error ? true : undefined} aria-describedby={error ? issueId : undefined}
          checked={draft[field]} ref={node => bind(field, node)} onChange={event => {
            const value = event.currentTarget.checked;
            setDraft(previous => ({ ...previous, [field]: value }));
            setIssue(null);
            setResult(null);
          }} />
        <span>{c.labels[field]}</span>
      </label>
      {error && <p role="alert" id={issueId} data-testid={id(field + "-issue")}>{error}</p>}
    </div>;
  }

  const summary = result && (result.change === "unchanged" ? c.unchanged
    : (result.change === "higher" ? (result.delta === 1 ? c.higherOne : c.higher) : (result.delta === -1 ? c.lowerOne : c.lower))
      .replace("{n}", format.format(Math.abs(result.delta))));

  return <section id={panelId} aria-labelledby={titleId} data-testid={id("panel")}
    className="min-w-0 space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-3"
    onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
    <h3 ref={noteRef} id={titleId} tabIndex={-1} className="text-lg font-bold">{c.title}</h3>
    <p>{c.intro}</p><p>{c.localOnly}</p>
    <p id={dateHelpId} className="text-sm text-inkMuted">{c.dateHelp}</p>
    <form noValidate autoComplete="off" onSubmit={compare} className="space-y-3">
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {(["earlier", "later"] as const).map(period => <fieldset key={period} className="min-w-0 space-y-2">
          <legend className="mb-2 font-bold">{c[period]}</legend>
          {fieldInput(`${period}End`)}{fieldInput(`${period}Count`)}{confirmation(`${period}Complete`)}
        </fieldset>)}
      </div>
      {confirmation("sameMetric")}
      <button type="submit" className={button} data-testid={id("compare")}>{c.review}</button>
    </form>
    {result && <section className="min-w-0 space-y-2 rounded-xl bg-surfaceSubtle p-3" data-testid={id("result")} data-change={result.change}>
      <h4 ref={resultRef} tabIndex={-1} className="font-bold">{c.result}</h4>
      <p className="font-semibold" data-testid={id("summary")}>{summary}</p>
      <dl className="grid min-w-0 gap-2 sm:grid-cols-2">
        {(["earlier", "later"] as const).map(period => <div key={period}>
          <dt>{c[period]}</dt>
          <dd className="min-w-0 break-words" data-testid={id(period + "-range")}>
            <time dateTime={result[period].start}>{result[period].start}</time>{" "}{c.rangeTo}{" "}
            <time dateTime={result[period].end}>{result[period].end}</time>{locale === "en" ? null : locale === "te" ? " వరకు" : " तक"}
          </dd>
          <dd className="font-semibold tabular-nums" data-testid={id(period + "-count")}>{format.format(result[period].count)}</dd>
        </div>)}
      </dl>
      <p>{c.enteredOnly}</p>
      <p data-testid={id("next-check")}>{c.next[result.change]}</p>
    </section>}
    <button type="button" className={button} data-testid={id("close")} onClick={onClose}>{c.close}</button>
  </section>;
}
