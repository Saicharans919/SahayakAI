import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { formatPaise } from "../../i18n/localNumbers";
import { cashCloseCopy, type CashCloseLocale } from "./cash-close-copy";
import { cashCloseFields, checkCashClose, type CashCloseField, type CashCloseInput, type CashCloseResult } from "./cash-close-model";

const id = (part: string) => "ledger-cash-close-" + part;
const control = "min-h-[48px] min-w-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base text-ink";
const button = control + " whitespace-normal break-words py-2 text-start font-semibold";
const maxVisibleToken = 9; // Six rupee digits, a dot, and two paise digits; don't truncate a paste.
const cashCharacters = /^[\p{Decimal_Number}.]*$/u;

type Draft = Partial<Record<CashCloseField, { text: string; rejected: boolean }>>;
type Comparison = Extract<CashCloseResult, { expectedPaise: number }>;
type FieldIssue = { field: CashCloseField; status: "missing" | "invalid" | "inconsistent" };

export default function CashClosePreview({ locale, hideAmounts }: { locale: CashCloseLocale; hideAmounts: boolean }) {
  // The authorized Ledger host also unmounts on lock, owner change, tab or route exit.
  if (hideAmounts) return null;
  return <VisibleCashClose key={locale} locale={locale} />;
}

function VisibleCashClose({ locale }: { locale: CashCloseLocale }) {
  const [open, setOpen] = useState(false);
  const entry = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  useEffect(() => {
    // Discard before possible page suspension, and again when restoring from bfcache.
    const discard = () => { flushSync(() => setOpen(false)); };
    const onVisibility = () => { if (document.visibilityState !== "visible") discard(); };
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) discard(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", discard);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("popstate", discard);
    window.addEventListener("hashchange", discard);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", discard);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("popstate", discard);
      window.removeEventListener("hashchange", discard);
    };
  }, []);
  const c = cashCloseCopy[locale];
  return <section lang={locale} className="min-w-0 space-y-2" data-testid={id("preview")}>
    <button type="button" ref={entry} aria-expanded={open} aria-controls={open ? panelId : undefined}
      className={button} data-testid={id("entry")} onClick={() =>
        setOpen(wasOpen => document.visibilityState === "visible" && !wasOpen)}>{c.entry}</button>
    {open && <CashDraft locale={locale} panelId={panelId} onClose={() => {
      setOpen(false);
      entry.current?.focus();
    }} />}
  </section>;
}

function CashDraft({ locale, panelId, onClose }: { locale: CashCloseLocale; panelId: string; onClose: () => void }) {
  const [draft, setDraft] = useState<Draft>({});
  const [issue, setIssue] = useState<FieldIssue | null>(null);
  const [result, setResult] = useState<Comparison | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const outcome = useRef<HTMLHeadingElement>(null);
  const inputs = useRef<Partial<Record<CashCloseField, HTMLInputElement>>>({});
  const titleId = panelId + "-heading";
  const helpId = panelId + "-amount-help";
  const c = cashCloseCopy[locale];

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (issue) inputs.current[issue.field]?.focus();
    else if (result) outcome.current?.focus();
  }, [issue, result]);

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const blocked = cashCloseFields.find(field => draft[field]?.rejected);
    if (blocked) {
      setResult(null);
      setIssue({ status: "invalid", field: blocked });
      return;
    }
    const amounts: CashCloseInput = Object.fromEntries(cashCloseFields.map(field =>
      [field, { text: draft[field]?.text ?? "", locale }]));
    const checked = checkCashClose(amounts);
    if (checked.field !== null) {
      setResult(null);
      setIssue({ status: checked.status, field: checked.field });
      return;
    }
    setIssue(null);
    setResult(checked);
  }

  return <section id={panelId} aria-labelledby={titleId} className="min-w-0 space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-3"
    data-testid={id("panel")}>
    <h3 ref={heading} id={titleId} tabIndex={-1} className="text-lg font-bold">{c.title}</h3>
    <p>{c.intro}</p>
    <p>{c.localOnly}</p>
    <form noValidate autoComplete="off" onSubmit={calculate} className="space-y-3">
      <p id={helpId}>{c.amountHelp}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {cashCloseFields.map(field => {
          const fieldId = panelId + "-" + field;
          const issueId = fieldId + "-issue";
          const error = draft[field]?.rejected ? c.invalid : issue?.field === field ? c[issue.status] : null;
          return <div key={field} className="min-w-0 space-y-1">
            <label htmlFor={fieldId} className="block font-semibold">{c.fields[field]}</label>
            <input id={fieldId} data-testid={id(field)} aria-describedby={error ? helpId + " " + issueId : helpId}
              aria-invalid={error ? true : undefined} type="text" inputMode="decimal" autoComplete="off" spellCheck={false}
              className={control + " w-full tabular-nums"} value={draft[field]?.text ?? ""}
              ref={el => { if (el) inputs.current[field] = el; else delete inputs.current[field]; }}
              onChange={event => {
                const text = event.currentTarget.value;
                const rejected = text.length > maxVisibleToken || !cashCharacters.test(text);
                // A nonnumeric or oversized paste is not retained or submitted as zero.
                setDraft(previous => ({ ...previous, [field]: { text: rejected ? "" : text, rejected } }));
                setIssue(null);
                setResult(null);
              }} />
            {error && <p id={issueId} role="alert" data-testid={id(field + "-issue")}>{error}</p>}
          </div>;
        })}
      </div>
      <button type="submit" className={button} data-testid={id("check")}>{c.check}</button>
    </form>
    {result && <div className="space-y-2 rounded-xl bg-surfaceSubtle p-3" data-testid={id("result")} data-status={result.status}>
      <h4 ref={outcome} tabIndex={-1} className="font-bold">{c.result[result.status]}</h4>
      <dl className="space-y-1">
        <div><dt>{c.expected}</dt><dd className="font-bold tabular-nums" data-testid={id("expected")}>{formatPaise(result.expectedPaise, locale)}</dd></div>
        <div><dt>{c.difference}</dt><dd className="font-bold tabular-nums" data-testid={id("difference")}>{formatPaise(Math.abs(result.differencePaise), locale)}</dd></div>
      </dl>
      <p>{result.nextCheck === "recount_cash" ? c.recount : c.exactNote}</p>
    </div>}
    <button type="button" className={button} data-testid={id("close")} onClick={onClose}>{c.close}</button>
  </section>;
}
