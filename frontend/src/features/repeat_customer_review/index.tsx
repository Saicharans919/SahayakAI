import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { repeatCopy } from "./copy";
import { acceptsRepeatMonthDraft, acceptsRepeatNumberDraft, reviewRepeatCustomers, type RepeatDraft, type RepeatField, type RepeatLocale, type RepeatReview } from "./model";

const id = (name: string) => "repeat-customer-review-" + name;
const button = "min-h-[48px] min-w-[48px] max-w-full whitespace-normal break-words rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-start font-semibold";
const control = "min-h-[48px] min-w-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base";
const valueFields = ["month", "days", "firstBuyers", "repeatBuyers"] as const;
type ValueField = (typeof valueFields)[number];
type Issue = Extract<RepeatReview, { field: RepeatField }>;
type Review = Extract<RepeatReview, { status: "reviewed" }>;
const formats = { en: "en-IN", te: "te-IN-u-nu-latn", hi: "hi-IN-u-nu-latn" };

export default function RepeatCustomerReview({ locale, hideAmounts }: { locale: RepeatLocale; hideAmounts: boolean }) {
  // Owner, lock and route gating belong to the future host; do not read accounts here.
  return hideAmounts ? null : <VisibleReview key={locale} locale={locale} />;
}

function VisibleReview({ locale }: { locale: RepeatLocale }) {
  const c = repeatCopy[locale];
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const entry = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const clear = () => { flushSync(() => setOpen(false)); };
    const onVisibility = () => { if (document.visibilityState !== "visible") clear(); };
    const onRestore = (event: PageTransitionEvent) => { if (event.persisted) clear(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", onRestore);
    window.addEventListener("popstate", clear);
    window.addEventListener("hashchange", clear);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", onRestore);
      window.removeEventListener("popstate", clear);
      window.removeEventListener("hashchange", clear);
    };
  }, []);

  return <section lang={locale} className="min-w-0 space-y-2" data-testid={id("preview")}>
    <button ref={entry} type="button" className={button} data-testid={id("entry")}
      aria-expanded={open} aria-controls={open ? panelId : undefined}
      onClick={() => setOpen(wasOpen => document.visibilityState === "visible" && !wasOpen)}>{c.entry}</button>
    {open && <Draft locale={locale} panelId={panelId} onClose={() => {
      setOpen(false);
      entry.current?.focus();
    }} />}
  </section>;
}

function Draft({ locale, panelId, onClose }: { locale: RepeatLocale; panelId: string; onClose: () => void }) {
  const c = repeatCopy[locale];
  const [draft, setDraft] = useState<RepeatDraft>({ locale, month: "", days: "", firstBuyers: "", repeatBuyers: "", complete: false });
  const [rejected, setRejected] = useState<Partial<Record<ValueField, boolean>>>({});
  const [issue, setIssue] = useState<Issue | null>(null);
  const [result, setResult] = useState<Review | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const outcome = useRef<HTMLHeadingElement>(null);
  const inputs = useRef<Partial<Record<RepeatField, HTMLInputElement>>>({});
  const format = new Intl.NumberFormat(formats[locale], { useGrouping: false });
  const title = panelId + "-title";

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (issue) inputs.current[issue.field]?.focus();
    else if (result) outcome.current?.focus();
  }, [issue, result]);

  function edit(field: ValueField, raw: string) {
    const invalid = field === "month" ? !acceptsRepeatMonthDraft(raw) : !acceptsRepeatNumberDraft(raw);
    const changedCohort = field === "month" || field === "days";
    setDraft(previous => ({
      ...previous, ...(changedCohort ? { firstBuyers: "", repeatBuyers: "" } : {}),
      [field]: invalid ? "" : raw, complete: false,
    }));
    setRejected(previous => ({
      ...previous, ...(changedCohort ? { firstBuyers: false, repeatBuyers: false } : {}), [field]: invalid,
    }));
    setIssue(null);
    setResult(null);
  }
  function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (document.visibilityState !== "visible") { onClose(); return; }
    const invalid = valueFields.find(field => rejected[field]);
    const checked: RepeatReview = invalid ? { status: "invalid", field: invalid } : reviewRepeatCustomers(draft);
    if (checked.status !== "reviewed") {
      setResult(null);
      setIssue(checked);
    } else {
      setIssue(null);
      setResult(checked);
    }
  }

  function error(field: RepeatField) {
    return field !== "complete" && rejected[field] ? c.errors.invalid
      : issue?.field === field ? c.errors[issue.status] : null;
  }
  function bind(field: RepeatField, input: HTMLInputElement | null) {
    if (input) inputs.current[field] = input;
    else delete inputs.current[field];
  }
  const checkId = panelId + "-complete";
  const confirmationError = error("complete");

  return <section id={panelId} aria-labelledby={title} className="min-w-0 space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-3"
    data-testid={id("panel")} onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
    <h3 id={title} ref={heading} tabIndex={-1} className="text-lg font-bold">{c.title}</h3>
    <p>{c.intro}</p><p>{c.equalTime}</p><p>{c.boundary}</p>
    <form noValidate autoComplete="off" onSubmit={check} className="space-y-3">
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {valueFields.map(field => {
          const fieldId = panelId + "-" + field;
          const hint = fieldId + "-hint";
          const problem = fieldId + "-issue";
          const problemText = error(field);
          return <div key={field} className="min-w-0 space-y-1">
            <label htmlFor={fieldId} className="block font-semibold">{c.fields[field]}</label>
            <input type="text" id={fieldId} data-testid={id(field)} inputMode={field === "month" ? "text" : "numeric"}
              autoComplete="off" spellCheck={false} value={draft[field]} className={control + " w-full"}
              aria-invalid={problemText ? true : undefined} aria-describedby={problemText ? hint + " " + problem : hint}
              ref={input => bind(field, input)} onChange={event => edit(field, event.currentTarget.value)} />
            <p className="text-sm text-inkMuted" id={hint}>{c.hints[field]}</p>
            {problemText && <p id={problem} role="alert" data-testid={id(field + "-issue")}>{problemText}</p>}
          </div>;
        })}
      </div>
      <label htmlFor={checkId} className="flex min-h-[48px] min-w-0 items-start gap-2 rounded-xl border border-borderSubtle p-3">
        <input id={checkId} type="checkbox" ref={input => bind("complete", input)} data-testid={id("complete")}
          className="mt-1 h-5 w-5 shrink-0" checked={draft.complete}
          aria-invalid={confirmationError ? true : undefined} aria-describedby={confirmationError ? checkId + "-issue" : undefined}
          onChange={event => {
            const complete = event.currentTarget.checked;
            setDraft(previous => ({ ...previous, complete }));
            setIssue(null);
            setResult(null);
          }} />
        <span>{c.fields.complete}</span>
      </label>
      {confirmationError && <p id={checkId + "-issue"} role="alert" data-testid={id("complete-issue")}>{confirmationError}</p>}
      <button type="submit" className={button} data-testid={id("review")}>{c.review}</button>
    </form>
    {result && <section className="min-w-0 space-y-2 rounded-xl bg-surfaceSubtle p-3" data-testid={id("result")}>
      <h4 ref={outcome} tabIndex={-1} className="font-bold">{c.result}</h4>
      <p className="font-semibold" data-testid={id("summary")}>
        {c.summary.replace("{first}", format.format(result.firstBuyers)).replace("{repeat}", format.format(result.repeatBuyers))}
      </p>
      <dl className="grid min-w-0 gap-2 sm:grid-cols-2">
        <div><dt>{c.fields.month}</dt><dd><time dateTime={result.month} data-testid={id("reviewed-month")}>{result.month}</time></dd></div>
        <div><dt>{c.fields.days}</dt><dd data-testid={id("reviewed-days")}>{format.format(result.days)}</dd></div>
      </dl>
      <p>{c.next}</p>
    </section>}
    <button type="button" className={button} data-testid={id("close")} onClick={onClose}>{c.close}</button>
  </section>;
}
