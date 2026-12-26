import { useEffect, useRef, useState, type FormEvent } from "react";
import { canvasCopy } from "./copy";
import { formatPaise, type CanvasLocale } from "./model";
import { writtenQuoteCopy } from "./written-quote-copy";
import {
  matchQuoteScopes, quoteFields, quoteTextLimits, reviewQuoteRequest, reviewWrittenQuote, reviewWrittenQuotePair,
  type ChargeMode, type QuoteIssue, type QuotePairReview, type QuoteScope, type QuoteSide, type QuotedOfferTerms,
} from "./written-quote-model";

type Stage = "request" | "offer" | "terms";
type QuoteOutcome = Readonly<{ kind: "single"; totalPaise: number }>
  | (Readonly<{ kind: "pair" }> & Extract<QuotePairReview, { state: "ready" }>);
const id = (field: string) => "founder-canvas-written-quote-" + field;
const control = "min-h-[48px] w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base text-ink";
const button = "min-h-[48px] max-w-full rounded-xl border border-borderStrong px-4 py-2 text-left font-semibold";
const blank = (locale: CanvasLocale) => ({ text: "", locale });
const emptyScope = (locale: CanvasLocale): QuoteScope => ({ item: "", spec: "", unit: "", quantity: blank(locale), delivery: "" });
const emptyTerms = (locale: CanvasLocale): QuotedOfferTerms => ({
  issued: "", validThrough: "", basis: "", price: blank(locale),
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
      {open && <WrittenQuoteEditor locale={locale} />}
    </details>
  );
}

export function WrittenQuoteEditor({ locale }: { locale: CanvasLocale }) {
  const c = writtenQuoteCopy[locale];
  const [stage, setStage] = useState<Stage>("request");
  const [paired, setPaired] = useState(false);
  const [side, setSide] = useState<QuoteSide>("a");
  const [request, setRequest] = useState(() => emptyScope(locale));
  const [asOf, setAsOf] = useState("");
  const [offerA, setOfferA] = useState(() => emptyScope(locale));
  const [offerB, setOfferB] = useState(() => emptyScope(locale));
  const [termsA, setTermsA] = useState(() => emptyTerms(locale));
  const [termsB, setTermsB] = useState(() => emptyTerms(locale));
  const [issue, setIssue] = useState<QuoteIssue | null>(null);
  const [result, setResult] = useState<QuoteOutcome | null>(null);
  const [offer, setOffer] = side === "a" ? [offerA, setOfferA] : [offerB, setOfferB];
  const [terms, setTerms] = side === "a" ? [termsA, setTermsA] : [termsB, setTermsB];
  const currentSide = stage === "request" ? "common" : side;
  const form = useRef<HTMLFormElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const outcome = useRef<HTMLDivElement>(null);
  useEffect(() => { title.current?.focus(); }, [stage, side, paired]);
  useEffect(() => {
    if (issue) form.current?.querySelector<HTMLElement>("#" + id(issue.section + "-" + issue.field))?.focus();
  }, [issue]);
  useEffect(() => { if (result) outcome.current?.focus(); }, [result]);

  function clearReview() {
    setIssue(null);
    setResult(null);
  }
  function switchTo(next: Stage, nextSide: QuoteSide = side) {
    setStage(next);
    setSide(nextSide);
    clearReview();
  }
  function report(problem: QuoteIssue, checkedSide: QuoteSide = side) {
    if (problem.section !== "terms" && (problem.reason === "private" || problem.reason === "unsupported")) {
      const field = problem.field;
      if (field !== "quantity") {
        const set = problem.section === "request" ? setRequest : checkedSide === "a" ? setOfferA : setOfferB;
        set(old => ({ ...old, [field]: "" }));
      }
    }
    setStage(problem.section);
    setSide(problem.section === "request" || problem.field === "asOf" ? "a" : checkedSide);
    setResult(null);
    setIssue(problem);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (stage === "request") {
      const problem = reviewQuoteRequest(request);
      if (problem) { report(problem); return; }
      switchTo("offer", "a");
    } else if (stage === "offer") {
      const match = matchQuoteScopes(request, offer);
      if (match.state === "check") { report(match); return; }
      switchTo("terms");
    } else if (paired && side === "b") {
      const checked = reviewWrittenQuotePair(request, asOf, { scope: offerA, terms: termsA }, { scope: offerB, terms: termsB });
      if (checked.state === "check") { report(checked.issue, checked.side === "b" ? "b" : "a"); return; }
      setIssue(null);
      setResult({ ...checked, kind: "pair" });
    } else {
      const checked = reviewWrittenQuote(request, offer, { ...terms, asOf });
      if (checked.state === "check") { report(checked); return; }
      if (paired) { switchTo("offer", "b"); return; }
      setIssue(null);
      setResult({ kind: "single", totalPaise: checked.totalPaise });
    }
  }
  function back() {
    if (stage === "terms") switchTo("offer");
    else if (paired && side === "b") switchTo("terms", "a");
    else switchTo("request", "a");
  }
  function restart(compareFictional: boolean) {
    setPaired(compareFictional);
    setRequest(emptyScope(locale));
    setAsOf("");
    setOfferA(emptyScope(locale));
    setOfferB(emptyScope(locale));
    setTermsA(emptyTerms(locale));
    setTermsB(emptyTerms(locale));
    switchTo("request", "a");
    title.current?.focus();
  }
  function editTerms(patch: Partial<QuotedOfferTerms>) {
    setTerms(old => ({ ...old, ...patch }));
    clearReview();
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
      ? canvasCopy[locale][reason] : paired && reason === "expired" ? c.pairExpired : c[reason];
    return <p id={id(stage + "-" + field) + "-check"} role="alert" data-testid={id("next-check")}
      data-field={field} data-reason={reason} data-side={field === "asOf" ? "common" : currentSide}
      className="text-sm text-dangerInk">{message}</p>;
  }

  return (
    <form ref={form} noValidate onSubmit={submit} className="min-w-0 space-y-3 pb-2" data-testid={id("form")}
      data-stage={stage} data-mode={paired ? "pair" : "single"} data-side={currentSide}>
      <p className="text-sm text-inkMuted">{paired ? c.pairNote : c.note}</p>
      <h2 ref={title} tabIndex={-1} className="text-lg font-extrabold">
        {paired && stage !== "request" && <>{side === "a" ? c.pairA : c.pairB}: </>}{c[stage]}
      </h2>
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
              // A quote-scope edit invalidates that quote's own terms.
              // Editing the common request doesn't silently edit either offer.
              if (stage === "offer" || !paired) setTerms(emptyTerms(locale));
              if (!paired) setAsOf("");
              clearReview();
            }} />
          {checkMessage(field)}
        </div>;
      })}
      {stage === "terms" && <>
        {side === "a" ? <div className="space-y-1">
          <label htmlFor={id("terms-asOf")} className="block font-semibold">{c.asOf}</label>
          <input {...attrs("asOf")} type="date" autoComplete="off" value={asOf}
            onChange={event => { setAsOf(event.target.value); clearReview(); }} />
          {checkMessage("asOf")}
        </div> : <p data-testid={id("common-asOf")} className="text-sm text-inkMuted">{c.asOf}: <bdi>{asOf}</bdi></p>}
        {(["issued", "validThrough"] as const).map(field => (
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
          {stage === "request" ? c.nextOffer : stage === "offer" ? c.match
            : !paired ? c.review : side === "a" ? c.pairNext : c.pairCheck}
        </button>
        {stage !== "request" && <button type="button" className={button} data-testid={id("back")} onClick={back}>{c.back}</button>}
        <button type="button" className={button} data-testid={id("clear")} onClick={() => restart(false)}>
          {paired ? c.pairClear : c.clear}
        </button>
        {!paired && stage === "request" && <button type="button" className={button} data-testid={id("pair-start")}
          onClick={() => restart(true)}>{c.pairStart}</button>}
      </div>
      {result?.kind === "single" && <div ref={outcome} tabIndex={-1} data-testid={id("result")}
        className="space-y-1 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3">
        <p className="font-bold">{c.total}: <span data-testid={id("total")} data-paise={result.totalPaise}>
          {formatPaise(result.totalPaise, locale)}
        </span></p>
        <p className="text-sm">{c.outcome}</p>
      </div>}
      {result?.kind === "pair" && <div ref={outcome} tabIndex={-1} data-testid={id("pair-result")} data-equal={result.equal}
        className="space-y-1 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3">
        <p className="font-bold">{c.total}</p>
        <dl className="space-y-1">
          <div><dt className="font-semibold">{c.pairA}</dt>
            <dd data-testid={id("pair-total-a")} data-paise={result.aTotalPaise}>{formatPaise(result.aTotalPaise, locale)}</dd></div>
          <div><dt className="font-semibold">{c.pairB}</dt>
            <dd data-testid={id("pair-total-b")} data-paise={result.bTotalPaise}>{formatPaise(result.bTotalPaise, locale)}</dd></div>
        </dl>
        {result.equal && <p>{c.pairTie}</p>}
        <p className="text-sm">{c.outcome}</p>
      </div>}
    </form>
  );
}
