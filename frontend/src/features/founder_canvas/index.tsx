import { useEffect, useRef, useState, type FormEvent } from "react";
import { canvasCopy } from "./copy";
import { CustomerPractice } from "./customer";
import { firstCustomerCopy } from "./customer-copy";
import { openCustomerDraft, type CustomerDraft } from "./customer-model";
import { authoredText, exactNumber, firstTrialEstimate, formatPaise, type CanvasLocale, type NumberDraft, type TextIssue } from "./model";

type Step = "start" | "idea" | "trial" | "customer" | "cost";
const textLimits = { idea: 160, buyer: 80, sell: 80, work: 80, delivery: 80, trial: 160, unit: 40 };
type TextField = keyof typeof textLimits;
type NumberField = "qty" | "setup" | "perUnit";
type Field = TextField | NumberField;
type Issue = { field: Field; reason: TextIssue | "wholeError" | "moneyError" };
const baseContext = { idea: "", buyer: "", sell: "", work: "", delivery: "", trial: "", unit: "" };
const roleFields = ["buyer", "sell", "work", "delivery"] as const;
const shortInput = "min-h-[48px] w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base text-ink";
const action = "min-h-[48px] max-w-full break-words rounded-xl border border-borderStrong px-4 py-2 text-left font-semibold";
const primary = action + " border-primary bg-primarySoft text-ink";
const blankNumber = (locale: CanvasLocale): NumberDraft => ({ text: "", locale });
const id = (field: string) => "founder-canvas-" + field;

export default function FounderCanvasView({ locale, hideAmounts, onExit }: {
  locale: CanvasLocale; hideAmounts: boolean; onExit: () => void;
}) {
  const c = canvasCopy[locale];
  const fc = firstCustomerCopy[locale];
  const [step, setStep] = useState<Step>("start");
  const [customerDraft, setCustomerDraft] = useState<CustomerDraft | null>(null);
  const [ageChoice, setAgeChoice] = useState(false);
  const [context, setContext] = useState(baseContext);
  const [quantity, setQuantity] = useState(() => blankNumber(locale));
  const [setup, setSetup] = useState(() => blankNumber(locale));
  const [perUnit, setPerUnit] = useState(() => blankNumber(locale));
  const [issue, setIssue] = useState<Issue | null>(null);
  const [extraOpen, setExtraOpen] = useState(false);
  const [estimate, setEstimate] = useState<ReturnType<typeof firstTrialEstimate> | null>(null);
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const result = useRef<HTMLDivElement>(null);

  function clearCosts() {
    setSetup(blankNumber(locale));
    setPerUnit(blankNumber(locale));
    setEstimate(null);
  }
  function clear() {
    setAgeChoice(false);
    setContext(baseContext);
    setCustomerDraft(null);
    setQuantity(blankNumber(locale));
    clearCosts();
    setIssue(null);
    setExtraOpen(false);
    setStep("start");
  }
  function go(next: Step) {
    setIssue(null);
    setStep(next);
  }
  useEffect(() => { heading.current?.focus(); }, [step]);
  useEffect(() => {
    if (issue) section.current?.querySelector<HTMLElement>("#" + id(issue.field))?.focus();
  }, [issue]);
  useEffect(() => { if (estimate && !hideAmounts) result.current?.focus(); }, [estimate, hideAmounts]);
  useEffect(() => {
    function onPageHide() { clear(); }
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
    // Never captures the draft; a blank field's locale is refreshed on entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);
  useEffect(() => {
    if (hideAmounts && step === "cost") {
      clearCosts();
      go("trial");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hideAmounts, step]);

  function updateField(field: TextField, value: string) {
    setContext(old => ({ ...old, [field]: value }));
    if (issue?.field === field) setIssue(null);
    if (field === "idea" && value !== context.idea) {
      setContext(old => ({ ...old, trial: "", unit: "" }));
      setQuantity(blankNumber(locale));
      setCustomerDraft(null);
    } else if ((field === "trial" || field === "buyer") && value !== context[field]) {
      // Rebase the edited field only on the next explicit open. Never reuse a
      // reviewed plan after an edit, even if the text is then restored.
      setCustomerDraft(old => old?.plan ? { ...old, plan: null } : old);
    }
    clearCosts();
  }
  function checkText(fields: readonly TextField[]): boolean {
    for (const field of fields) {
      const textarea = field === "idea" || field === "trial";
      const checked = authoredText(context[field], textLimits[field], textarea, textarea);
      if (checked.ok) {
        if (checked.value !== context[field]) setContext(old => ({ ...old, [field]: checked.value }));
        continue;
      }
      if (checked.issue === "private" || checked.issue === "unsupported") updateField(field, "");
      if (roleFields.some(role => role === field)) setExtraOpen(true);
      setIssue({ field, reason: checked.issue });
      return false;
    }
    return true;
  }
  function checkIdea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkText(["idea", ...roleFields])) go("trial");
  }
  function checkTrial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (hideAmounts || !checkText(["trial", "unit"])) return;
    if (exactNumber(quantity, "quantity").status === "invalid") {
      setIssue({ field: "qty", reason: "wholeError" });
      return;
    }
    go("cost");
  }
  function openCustomer() {
    if (!checkText(["trial"])) return;
    const draft = openCustomerDraft({ idea: context.idea, trial: context.trial, buyer: context.buyer }, customerDraft);
    if (!draft) { setCustomerDraft(null); go("idea"); return; }
    setCustomerDraft(draft);
    go("customer");
  }
  function showEstimate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (hideAmounts) return;
    const fixed = exactNumber(setup, "rupees");
    const unitCost = exactNumber(perUnit, "rupees");
    if (fixed.status === "invalid" || unitCost.status === "invalid") {
      setEstimate(null);
      setIssue({ field: fixed.status === "invalid" ? "setup" : "perUnit", reason: "moneyError" });
      return;
    }
    setIssue(null);
    setEstimate(firstTrialEstimate(fixed, exactNumber(quantity, "quantity"), unitCost));
  }

  function textInput(field: TextField, useTextarea = false) {
    const invalid = issue?.field === field;
    const props = {
      id: id(field), "data-testid": id(field), value: context[field], autoComplete: "off", spellCheck: false,
      maxLength: textLimits[field], "aria-invalid": invalid || undefined,
      "aria-describedby": invalid ? id(field + "-error") : undefined,
      "aria-required": field === "idea" || field === "trial" || undefined,
      className: shortInput + (useTextarea ? " min-h-[76px] py-2" : ""),
      onChange: (event: { target: { value: string } }) => updateField(field, event.target.value),
    };
    return (
      <div key={field} className="space-y-1">
        <label className="block font-semibold" htmlFor={id(field)}>{c[field]}</label>
        {useTextarea ? <textarea {...props} rows={2} /> : <input {...props} type="text" />}
        {invalid && <p role="alert" id={id(field + "-error")} className="text-dangerInk">{c[issue.reason]}</p>}
      </div>
    );
  }
  function numberInput(field: NumberField, draft: NumberDraft, setter: (draft: NumberDraft) => void) {
    const invalid = issue?.field === field;
    return (
      <div className="space-y-1">
        <label className="block font-semibold" htmlFor={id(field)}>{c[field]}</label>
        <input id={id(field)} data-testid={id(field)} type="text" inputMode={field === "qty" ? "numeric" : "decimal"}
          className={shortInput} autoComplete="off" spellCheck={false} maxLength={32} value={draft.text}
          aria-invalid={invalid || undefined} aria-describedby={invalid ? id(field + "-error") : undefined}
          onChange={event => {
            setter({ text: event.target.value, locale });
            setIssue(null);
            setEstimate(null);
          }} />
        {invalid && <p role="alert" id={id(field + "-error")} className="text-dangerInk">{c[issue.reason]}</p>}
      </div>
    );
  }
  function amount(field: "setupSum" | "trialSum" | "total", paise: number | null) {
    return <div className="flex flex-wrap justify-between gap-x-3">
      <dt>{c[field]}</dt>
      <dd className="font-bold" data-testid={id(field)} data-paise={paise === null ? undefined : paise}>
        {paise === null ? c.unknown : formatPaise(paise, locale)}
      </dd>
    </div>;
  }

  return (
    <section ref={section} lang={locale} aria-labelledby={id("title")} data-testid="founder-canvas-view"
      className="min-w-0 space-y-4 break-words rounded-2xl border border-borderSubtle bg-canvas px-3 py-4 text-ink sm:px-5">
      <h1 ref={heading} tabIndex={-1} id={id("title")} className="text-xl font-extrabold outline-offset-4">
        {step === "start" ? c.title : step === "idea" ? c.ideaHead : step === "trial" ? c.tryStep
          : step === "customer" ? fc.title : c.estimateHead}
      </h1>
      <p className="text-sm text-inkMuted">{c.note}</p>
      {step === "start" && <form className="space-y-3" onSubmit={event => { event.preventDefault(); if (ageChoice) go("idea"); }}>
        <label className="flex min-h-[48px] items-center gap-3">
          <input data-testid={id("adult")} type="checkbox" checked={ageChoice} onChange={event => setAgeChoice(event.target.checked)}
            className="h-5 w-5 shrink-0" />
          <span>{c.adult}</span>
        </label>
        <button type="submit" data-testid={id("begin")} disabled={!ageChoice} className={primary + " disabled:opacity-50"}>{c.begin}</button>
      </form>}
      {step === "idea" && <form onSubmit={checkIdea} noValidate className="space-y-3">
        <p className="text-sm text-inkMuted">{c.privacy}</p>
        {textInput("idea", true)}
        <details open={extraOpen} onToggle={event => setExtraOpen(event.currentTarget.open)}>
          <summary className="min-h-[48px] cursor-pointer rounded-xl py-2 font-semibold">{c.context}</summary>
          <div className="space-y-2 pb-2">{roleFields.map(field => textInput(field))}</div>
        </details>
        <button type="submit" data-testid={id("next-trial")} className={primary}>{c.tryStep}</button>
      </form>}
      {step === "trial" && <form onSubmit={checkTrial} noValidate className="space-y-3">
        <p data-testid={id("idea-summary")} className="whitespace-pre-wrap font-semibold">{context.idea}</p>
        {textInput("trial", true)}
        {textInput("unit")}
        {numberInput("qty", quantity, value => { setQuantity(value); clearCosts(); })}
        <div className="flex flex-wrap gap-2">
          <button type="button" data-testid={id("next-customer")} onClick={openCustomer} className={action}>{fc.entry}</button>
          {!hideAmounts && <button type="submit" data-testid={id("next-cost")} className={primary}>{c.estimate}</button>}
          {hideAmounts && <p role="status">{c.masked}</p>}
          <button type="button" onClick={() => go("idea")} data-testid={id("edit-idea")} className={action}>{c.ideaBack}</button>
        </div>
      </form>}
      {step === "customer" && customerDraft && <CustomerPractice draft={customerDraft} locale={locale}
        onChange={setCustomerDraft} onBack={() => go("trial")} />}
      {step === "cost" && !hideAmounts && <form onSubmit={showEstimate} noValidate className="space-y-3">
        <p className="text-sm text-inkMuted">{c.assumption}</p>
        <p className="whitespace-pre-wrap" data-testid={id("trial-summary")}>{context.trial}</p>
        <p className="text-sm">{c.quantitySummary}: {quantity.text || c.unknown}{context.unit && <> · {context.unit}</>}</p>
        {numberInput("setup", setup, setSetup)}
        {numberInput("perUnit", perUnit, setPerUnit)}
        <div className="flex flex-wrap gap-2">
          <button type="submit" data-testid={id("calculate")} className={primary}>{c.math}</button>
          <button type="button" onClick={() => go("trial")} data-testid={id("edit-trial")} className={action}>{c.trialBack}</button>
        </div>
        {estimate && <div ref={result} tabIndex={-1} className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3"
          data-testid={id("estimate-result")} data-status={estimate.totalPaise === null ? "unknown" : "complete"}>
          <dl className="space-y-2">
            {amount("setupSum", estimate.setupPaise)}
            {amount("trialSum", estimate.trialPaise)}
            {amount("total", estimate.totalPaise)}
          </dl>
          {estimate.totalPaise === null && <p className="mt-2 text-sm">{c.partial}</p>}
        </div>}
      </form>}
      <div className="flex flex-wrap gap-2 pt-2">
        {step !== "start" && <button type="button" data-testid={id("reset")} onClick={clear} className={action}>{c.reset}</button>}
        <button type="button" data-testid={id("exit")} onClick={onExit} className={action}>{c.exit}</button>
      </div>
    </section>
  );
}
