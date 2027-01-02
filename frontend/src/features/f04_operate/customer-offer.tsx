import { useLayoutEffect, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { OfferRecovery } from "./offer-recovery";
import { formatPaise } from "../../i18n/localNumbers";
import { customerOfferCopy, type CustomerOfferLocale } from "./customer-offer-copy";
import { checkOfferLabel, reviewCustomerOffer, type OfferDraft, type OfferField, type OfferReview } from "./customer-offer-model";

const fields = ["item", "quantity", "unit", "unitPrice", "validThrough"] as const satisfies readonly OfferField[];
const id = (part: string) => "customer-offer-" + part;
const control = "min-h-[48px] min-w-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base text-ink";
const button = control + " whitespace-normal break-words py-2 text-start font-semibold";
type Entry = { text: string; rejected: boolean };
type Issue = Extract<OfferReview, { field: OfferField }>;
type ReviewedOffer = Extract<OfferReview, { status: "complete" }>;

function keepDraftText(field: OfferField, text: string): boolean {
  switch (field) {
    case "item":
    case "unit":
      return checkOfferLabel(field, text) !== "invalid";
    case "quantity":
      return /^\p{Decimal_Number}{0,3}$/u.test(text);
    case "unitPrice":
      return /^[\p{Decimal_Number}.]{0,9}$/u.test(text);
    case "validThrough":
      // Accept partial numeric date while editing; only the model approves a full calendar date.
      return /^[0-9]{0,4}(?:-[0-9]{0,2}(?:-[0-9]{0,2})?)?$/u.test(text);
  }
}

export default function CustomerOfferPreview({ locale, hideAmounts }: { locale: CustomerOfferLocale; hideAmounts: boolean }) {
  // A future authorized host must remove this component when owner, session, route or tab changes.
  if (hideAmounts) return null;
  return <VisibleCustomerOffer key={locale} locale={locale} />;
}

function VisibleCustomerOffer({ locale }: { locale: CustomerOfferLocale }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const c = customerOfferCopy[locale];

  useEffect(() => {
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

  return <section lang={locale} className="min-w-0 space-y-2" data-testid={id("preview")}>
    <button type="button" ref={trigger} aria-expanded={open} aria-controls={open ? panelId : undefined}
      className={button} data-testid={id("entry")}
      onClick={() => setOpen(previous => document.visibilityState === "visible" && !previous)}>{c.entry}</button>
    {open && <CustomerOfferDraft locale={locale} panelId={panelId} onClose={() => {
      setOpen(false);
      trigger.current?.focus();
    }} />}
  </section>;
}

function CustomerOfferDraft({ locale, panelId, onClose }: { locale: CustomerOfferLocale; panelId: string; onClose: () => void }) {
  const [draft, setDraft] = useState<Partial<Record<OfferField, Entry>>>({});
  const [issue, setIssue] = useState<Issue | null>(null);
  const [result, setResult] = useState<ReviewedOffer | null>(null);
  const stamp = useRef(0);
  const issuedStamp=stamp.current;
  const liveDraft = useRef<typeof draft | null>(null);
  const liveResult = useRef<ReviewedOffer | null>(null);
  useLayoutEffect(()=>{liveDraft.current=draft;return ()=>{liveDraft.current=null;};},[draft]);
  useLayoutEffect(()=>{liveResult.current=result;return ()=>{liveResult.current=null;};},[result]);
  const heading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const inputs = useRef<Partial<Record<OfferField, HTMLInputElement>>>({});
  const c = customerOfferCopy[locale];
  const titleId = panelId + "-heading";

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (issue) inputs.current[issue.field]?.focus();
    else if (result) resultHeading.current?.focus();
  }, [issue, result]);

  const review = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if(stamp.current!==issuedStamp || liveDraft.current!==draft || event.currentTarget !== inputs.current.unitPrice?.form) return;
    if (document.visibilityState !== "visible") {
      onClose();
      return;
    }
    const rejected = fields.find(field => draft[field]?.rejected);
    const value = (field: OfferField) => draft[field]?.text ?? "";
    const input: OfferDraft = {
      item: value("item"), unit: value("unit"), validThrough: value("validThrough"),
      quantity: { text: value("quantity"), locale },
      unitPrice: { text: value("unitPrice"), locale },
    };
    const checked: OfferReview = rejected ? { status: "invalid", field: rejected } : reviewCustomerOffer(input);
    if (checked.status !== "complete") {
      setResult(null);
      setIssue(checked);
      return;
    }
    setIssue(null);
    stamp.current++;liveResult.current=checked;
    setResult(checked);
  };

  return <section id={panelId} aria-labelledby={titleId} data-testid={id("panel")}
    className="min-w-0 space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-3"
    onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
    <h3 ref={heading} id={titleId} tabIndex={-1} className="text-lg font-bold">{c.title}</h3>
    <p>{c.intro}</p>
    <p>{c.localOnly}</p>
    <form noValidate autoComplete="off" onSubmit={review} className="space-y-3">
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {fields.map(field => {
          const fieldId = panelId + "-" + field;
          const issueId = fieldId + "-issue";
          const helpId = fieldId + "-help";
          const error = draft[field]?.rejected ? c.invalid : issue?.field === field ? c[issue.status] : null;
          return <div key={field} className="min-w-0 space-y-1">
            <label htmlFor={fieldId} className="block font-semibold">{c.fields[field]}</label>
            <input id={fieldId} data-testid={id(field)} type="text"
              inputMode={field === "quantity" ? "numeric" : field === "unitPrice" ? "decimal" : "text"}
              aria-describedby={error ? helpId + " " + issueId : helpId} aria-invalid={error ? true : undefined}
              autoComplete="off" spellCheck={false} className={control + " w-full"}
              value={draft[field]?.text ?? ""}
              ref={el => { if (el) inputs.current[field] = el; else delete inputs.current[field]; }}
              onChange={event => {
                if(liveDraft.current!==draft || inputs.current[field]!==event.currentTarget) return;
                const submitted = event.currentTarget.value;
                const rejected = !keepDraftText(field, submitted);
                const next={...draft,[field]:{text:rejected?"":submitted,rejected}};
                liveDraft.current=next;liveResult.current=null;setDraft(next);
                setIssue(null);
                setResult(null);
              }} />
            <p id={helpId} className="text-sm text-inkMuted">{c.help[field]}</p>
            {error && <p id={issueId} role="alert" data-testid={id(field + "-issue")}>{error}</p>}
          </div>;
        })}
      </div>
      <button type="submit" className={button} data-testid={id("review")}>{c.review}</button>
    </form>
    {result && <div className="min-w-0 space-y-2 rounded-xl bg-surfaceSubtle p-3" data-testid={id("result")}>
      <h4 ref={resultHeading} tabIndex={-1} className="font-bold">{c.reviewed}</h4>
      <dl className="grid min-w-0 gap-2 sm:grid-cols-2">
        <div><dt>{c.fields.item}</dt><dd className="break-words font-semibold" data-testid={id("reviewed-item")}>{result.item}</dd></div>
        <div><dt>{c.fields.quantity}</dt><dd className="break-words font-semibold" data-testid={id("reviewed-quantity")}>
          {new Intl.NumberFormat(locale === "te" ? "te-IN-u-nu-latn" : locale === "hi" ? "hi-IN-u-nu-latn" : "en-IN", { useGrouping: false }).format(result.quantity)} {result.unit}
        </dd></div>
        <div><dt>{c.fields.unitPrice}</dt><dd className="break-words font-semibold" data-testid={id("reviewed-price")}>{formatPaise(result.unitPricePaise, locale)}</dd></div>
        <div><dt>{c.total}</dt><dd className="break-words font-semibold" data-testid={id("reviewed-total")}>{formatPaise(result.totalPaise, locale)}</dd></div>
        <div><dt>{c.enteredLastDay}</dt><dd className="break-words font-semibold">
          <time dateTime={result.validThrough} data-testid={id("reviewed-valid-through")}>{result.validThrough}</time>
        </dd></div>
      </dl>
      <OfferRecovery key={stamp.current} offer={result} locale={locale}
        current={()=>liveDraft.current===draft&&liveResult.current===result&&document.visibilityState==="visible"}
        editPrice={()=>{if(liveDraft.current!==draft||liveResult.current!==result)return;
          liveResult.current=null;setResult(null);inputs.current.unitPrice?.focus();}} />
      <p className="text-sm text-inkMuted" data-testid={id("date-note")}>{c.dateNotChecked}</p>
    </div>}
    <button type="button" className={button} data-testid={id("close")} onClick={onClose}>{c.close}</button>
  </section>;
}
