import { useEffect, useRef, useState, type FormEvent } from "react";
import { canvasCopy } from "./copy";
import { formatPaise, type CanvasLocale } from "./model";
import { writtenQuoteCopy } from "./written-quote-copy";
import {
  matchQuoteScopes, quoteFields, quoteTextLimits, reviewQuoteRequest, reviewWrittenQuote,
  type ChargeMode, type QuoteIssue, type QuoteScope, type QuoteTerms,
} from "./written-quote-model";

type Stage = "request" | "offer" | "terms";
type ReadyQuote = Extract<ReturnType<typeof reviewWrittenQuote>, { state: "ready" }>;
const id = (field: string) => "founder-canvas-written-quote-" + field;
const control = "min-h-[48px] w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base text-ink";
const button = "min-h-[48px] max-w-full rounded-xl border border-borderStrong px-4 py-2 text-left font-semibold";
const blank = (locale: CanvasLocale) => ({ text: "", locale });
const emptyScope = (locale: CanvasLocale): QuoteScope => ({ item: "", spec: "", unit: "", quantity: blank(locale), delivery: "" });
const emptyTerms = (locale: CanvasLocale): QuoteTerms => ({
  asOf: "", issued: "", validThrough: "", basis: "", price: blank(locale),
  tax: { mode: "unknown", amount: blank(locale) }, freight: { mode: "unknown", amount: blank(locale) },
});

export function WrittenQuotePractice({ locale }: { locale: CanvasLocale }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={event => setOpen(event.currentTarget.open)} data-testid={id("panel")}
      className="rounded-xl border border-borderSubtle px-3 py-2">
      <summary data-testid={id("open")} className="min-h-[48px] cursor-pointer py-2 font-semibold">
        {writtenQuoteCopy[locale].entry}
      </summary>
      {open && <QuoteDraft locale={locale} />}
    </details>
  );
}

function QuoteDraft({ locale }: { locale: CanvasLocale }) {
  const c = writtenQuoteCopy[locale];
  const [stage, setStage] = useState<Stage>("request");
  const [request, setRequest] = useState(() => emptyScope(locale));
  const [offer, setOffer] = useState(() => emptyScope(locale));
  const [terms, setTerms] = useState(() => emptyTerms(locale));
  const [issue, setIssue] = useState<QuoteIssue | null>(null);
  const [result, setResult] = useState<ReadyQuote | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const outcome = useRef<HTMLDivElement>(null);
  useEffect(() => { title.current?.focus(); }, [stage]);
  useEffect(() => {
    if (issue) form.current?.querySelector<HTMLElement>("#" + id(issue.section + "-" + issue.field))?.focus();
  }, [issue]);
  useEffect(() => { if (result) outcome.current?.focus(); }, [result]);

  function switchTo(next: Stage) {
    setStage(next);
    setIssue(null);
    setResult(null);
  }
  function report(problem: QuoteIssue) {
    if (problem.section !== "terms" && (problem.reason === "private" || problem.reason === "unsupported")) {
      const field = problem.field;
      if (field !== "quantity") {
        const set = problem.section === "request" ? setRequest : setOffer;
        set(old => ({ ...old, [field]: "" }));
      }
    }
    setStage(problem.section);
    setResult(null);
    setIssue(problem);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (stage === "request") {
      const problem = reviewQuoteRequest(request);
      if (problem) { report(problem); return; }
      switchTo("offer");
    } else if (stage === "offer") {
      const match = matchQuoteScopes(request, offer);
      if (match.state === "check") { report(match); return; }
      switchTo("terms");
    } else {
      const checked = reviewWrittenQuote(request, offer, terms);
      if (checked.state === "check") { report(checked); return; }
      setIssue(null);
      setResult(checked);
    }
  }
  function clear() {
    setRequest(emptyScope(locale));
    setOffer(emptyScope(locale));
    setTerms(emptyTerms(locale));
    switchTo("request");
    title.current?.focus();
  }
  function editTerms(patch: Partial<QuoteTerms>) {
    setTerms(old => ({ ...old, ...patch }));
    setIssue(null);
    setResult(null);
  }
  function attrs(field: string) {
    const invalid = issue?.section === stage && issue.field === field;
    const fieldId = id(stage + "-" + field);
    return {
      id: fieldId, "data-testid": fieldId, className: control,
      "aria-invalid": invalid || undefined, "aria-describedby": invalid ? fieldId + "-check" : undefined,
    };
  }
  function checkMessage(field: string) {
    if (issue?.section !== stage || issue.field !== field) return null;
    const reason = issue.reason;
    const message = reason === "missing" || reason === "format" || reason === "private" || reason === "unsupported"
      ? canvasCopy[locale][reason] : c[reason];
    return <p id={id(stage + "-" + field) + "-check"} role="alert" data-testid={id("next-check")}
      data-field={field} data-reason={reason} className="text-sm text-dangerInk">{message}</p>;
  }

  return (
    <form ref={form} noValidate onSubmit={submit} className="min-w-0 space-y-3 pb-2" data-testid={id("form")} data-stage={stage}>
      <p className="text-sm text-inkMuted">{c.note}</p>
      <h2 ref={title} tabIndex={-1} className="text-lg font-extrabold">{c[stage]}</h2>
      {stage === "offer" && <details>
        <summary className="min-h-[48px] cursor-pointer py-2 font-semibold">{c.request}</summary>
        <dl className="space-y-1 pb-2">
          {quoteFields.map(field => <div key={field}>
            <dt className="font-semibold">{c[field]}</dt>
            <dd className="break-words">{field === "quantity" ? request.quantity.text : request[field]}</dd>
          </div>)}
        </dl>
      </details>}
      {stage !== "terms" && quoteFields.map(field => {
        const scope = stage === "request" ? request : offer;
        const setScope = stage === "request" ? setRequest : setOffer;
        return <div key={field} className="space-y-1">
          <label htmlFor={id(stage + "-" + field)} className="block font-semibold">{c[field]}</label>
          <input {...attrs(field)} type="text" inputMode={field === "quantity" ? "numeric" : undefined}
            autoComplete="off" spellCheck={false} maxLength={field === "quantity" ? 32 : quoteTextLimits[field]}
            value={field === "quantity" ? scope.quantity.text : scope[field]}
            onChange={event => {
              const value = event.target.value;
              setScope(old => ({ ...old, [field]: field === "quantity" ? { text: value, locale } : value }));
              setTerms(emptyTerms(locale));
              setIssue(null);
              setResult(null);
            }} />
          {checkMessage(field)}
        </div>;
      })}
      {stage === "terms" && <>
        {(["asOf", "issued", "validThrough"] as const).map(field => (
          <div key={field} className="space-y-1">
            <label htmlFor={id("terms-" + field)} className="block font-semibold">{c[field]}</label>
            <input {...attrs(field)} type="date" autoComplete="off" value={terms[field]}
              onChange={event => editTerms({ [field]: event.target.value })} />
            {checkMessage(field)}
          </div>
        ))}
        <div className="space-y-1">
          <label htmlFor={id("terms-basis")} className="block font-semibold">{c.basis}</label>
          <select {...attrs("basis")} value={terms.basis} onChange={event => {
            const value = event.target.value;
            editTerms({ basis: value === "perUnit" || value === "wholeLot" ? value : "", price: blank(locale) });
          }}>
            <option value="">{c.basisBlank}</option><option value="perUnit">{c.perUnit}</option>
            <option value="wholeLot">{c.wholeLot}</option>
          </select>
          {checkMessage("basis")}
        </div>
        <div className="space-y-1">
          <label htmlFor={id("terms-price")} className="block font-semibold">{c.price}</label>
          <input {...attrs("price")} type="text" inputMode="decimal" maxLength={32} autoComplete="off"
            value={terms.price.text} onChange={event => editTerms({ price: { text: event.target.value, locale } })} />
          {checkMessage("price")}
        </div>
        {(["tax", "freight"] as const).map(field => {
          const amount = field === "tax" ? "taxAmount" : "freightAmount";
          return <div key={field} className="space-y-1">
            <label htmlFor={id("terms-" + field)} className="block font-semibold">{c[field]}</label>
            <select {...attrs(field)} value={terms[field].mode} onChange={event => {
              const value = event.target.value;
              const mode: ChargeMode = value === "included" || value === "additional" ? value : "unknown";
              editTerms({ [field]: { mode, amount: blank(locale) } });
            }}>
              <option value="unknown">{c.unknown}</option><option value="included">{c.included}</option>
              <option value="additional">{c.additional}</option>
            </select>
            {checkMessage(field)}
            {terms[field].mode === "additional" && <>
              <label htmlFor={id("terms-" + amount)} className="block font-semibold">{c[amount]}</label>
              <p className="text-sm text-inkMuted">{c.zeroHint}</p>
              <input {...attrs(amount)} type="text" inputMode="decimal" autoComplete="off" maxLength={32}
                value={terms[field].amount.text} onChange={event => editTerms({
                  [field]: { mode: "additional", amount: { text: event.target.value, locale } },
                })} />
              {checkMessage(amount)}
            </>}
          </div>;
        })}
      </>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" data-testid={id("continue")} className={button + " border-primary bg-primarySoft text-ink"}>
          {stage === "request" ? c.nextOffer : stage === "offer" ? c.match : c.review}
        </button>
        {stage !== "request" && <button type="button" className={button} data-testid={id("back")}
          onClick={() => switchTo(stage === "terms" ? "offer" : "request")}>{c.back}</button>}
        <button type="button" className={button} data-testid={id("clear")} onClick={clear}>{c.clear}</button>
      </div>
      {result && <div ref={outcome} tabIndex={-1} data-testid={id("result")}
        className="space-y-1 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3">
        <p className="font-bold">{c.total}: <span data-testid={id("total")} data-paise={result.totalPaise}>
          {formatPaise(result.totalPaise, locale)}
        </span></p>
        <p className="text-sm">{c.outcome}</p>
      </div>}
    </form>
  );
}
