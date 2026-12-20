import { useEffect, useRef, useState, type FormEvent } from "react";
import { canvasCopy } from "./copy";
import { firstCustomerCopy } from "./customer-copy";
import { confirmCustomerPlan, customerDecision, customerFields, customerLimits, editCustomerField, reopenCustomerPlan,
  selectCustomerDecision, type CustomerDecision, type CustomerDraft, type CustomerIssue } from "./customer-model";
import type { CanvasLocale } from "./model";

const hook = (field: string) => "founder-canvas-customer-" + field;
const button = "min-h-[48px] max-w-full break-words rounded-xl border border-borderStrong px-4 py-2 text-left font-semibold";

export function CustomerPractice({ draft, locale, allowDecision, onChange, onBack }: {
  draft: CustomerDraft; locale: CanvasLocale; allowDecision: boolean;
  onChange: (next: CustomerDraft) => void; onBack: () => void;
}) {
  const c = firstCustomerCopy[locale];
  const [issue, setIssue] = useState<CustomerIssue | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLHeadingElement>(null);
  const editingAgain = useRef(false);
  const focusChoice = useRef(false);
  const choiceNote = useRef<HTMLParagraphElement>(null);
  const confirmed = draft.plan;
  const choice = allowDecision ? customerDecision(draft) : null;
  useEffect(() => {
    if (issue) root.current?.querySelector<HTMLElement>("#" + hook(issue.field))?.focus();
  }, [issue]);
  useEffect(() => {
    if (confirmed) summary.current?.focus();
    else if (editingAgain.current) {
      editingAgain.current = false;
      root.current?.querySelector<HTMLElement>("#" + hook("show"))?.focus();
    }
  }, [confirmed]);
  useEffect(() => {
    if (focusChoice.current) {
      focusChoice.current = false;
      choiceNote.current?.focus();
    }
  }, [choice]);

  function decide(selected: CustomerDecision) {
    if (!allowDecision) return;
    const next = selectCustomerDecision(draft, selected);
    if (next === draft) return;
    focusChoice.current = true;
    onChange(next);
  }

  function beginEdit() {
    editingAgain.current = true;
    onChange(reopenCustomerPlan(draft));
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = confirmCustomerPlan(draft);
    setIssue(next.ok ? null : next.issue);
    onChange(next.draft);
  }

  function noSpendRehearsal(Heading: "h2" | "h3") {
    return <div data-testid={hook("no-spend")}>
      <Heading className="font-bold">{c.noSpendTitle}</Heading>
      <p>{c.noSpend}</p>
    </div>;
  }

  return (
    <div ref={root} className="min-w-0 space-y-3" data-testid={hook("view")}>
      {confirmed ? (
        <div data-testid={hook("result")} className="space-y-3 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3">
          <h2 ref={summary} tabIndex={-1} id={hook("result-title")} className="text-lg font-extrabold">{c.plan}</h2>
          <dl className="space-y-2">
            {customerFields.map(field => <div key={field}>
              <dt className="font-semibold">{c[field]}</dt>
              <dd className="whitespace-pre-wrap" data-testid={hook("result-" + field)}>{confirmed[field]}</dd>
            </div>)}
          </dl>
          <p className="text-sm">{c.caution}</p>
          {noSpendRehearsal("h3")}
          {allowDecision ? <div className="space-y-2" role="group" aria-labelledby={hook("decision-prompt")} data-testid={hook("decision")}>
            <p id={hook("decision-prompt")} className="font-semibold">{c.decisionPrompt}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} data-testid={hook("edit")} onClick={beginEdit}>{c.changeOneThing}</button>
              {(["notSure", "pause"] as const).map(option =>
                <button key={option} type="button" className={button} data-testid={hook("decision-" + option)}
                  aria-pressed={choice === option} onClick={() => decide(option)}>{c[option]}</button>)}
            </div>
            {choice && <p ref={choiceNote} tabIndex={-1} data-testid={hook("decision-result")} data-decision={choice}>
              {choice === "notSure" ? c.notSureNext : c.pauseNext}
            </p>}
          </div> : <button type="button" className={button} data-testid={hook("edit")} onClick={beginEdit}>{c.edit}</button>}
        </div>
      ) : (
        <form onSubmit={review} noValidate className="space-y-3">
          <p className="text-sm text-inkMuted">{c.intro}</p>
          {noSpendRehearsal("h2")}
          {draft.reviewAgain && <p className="rounded-xl bg-surfaceSubtle p-2 text-sm" role="status"
            data-testid={hook("review-again")}>{c.reviewAgain}</p>}
          {choice && <p data-testid={hook("decision-result")} data-decision={choice}>
            {choice === "notSure" ? c.notSureNext : c.pauseNext}
          </p>}
          {customerFields.map(field => {
            const invalid = issue?.field === field;
            const hint = field === "show" ? c.reuse : field === "watch" ? c.watchHint : field === "signal" ? c.signalHint : null;
            const props = {
              id: hook(field), "data-testid": hook(field), value: draft.fields[field],
              maxLength: customerLimits[field], autoComplete: "off", spellCheck: false,
              "aria-required": true, "aria-invalid": invalid || undefined,
              "aria-describedby": [hint && hook(field + "-hint"), invalid && hook(field + "-error")].filter(Boolean).join(" ") || undefined,
              onChange: (event: { target: { value: string } }) => {
                if (issue?.field === field) setIssue(null);
                onChange(editCustomerField(draft, field, event.target.value));
              },
              className: "min-h-[48px] w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base text-ink",
            };
            return <div key={field} className="space-y-1">
              <label htmlFor={hook(field)} className="block font-semibold">{c[field]}</label>
              {hint && <p id={hook(field + "-hint")} className="text-sm text-inkMuted">{hint}</p>}
              {field === "show" ? <textarea {...props} rows={2} className={props.className + " py-2"} />
                : <input {...props} type="text" />}
              {invalid && <p id={hook(field + "-error")} className="text-dangerInk" role="alert">{canvasCopy[locale][issue.reason]}</p>}
            </div>;
          })}
          <button type="submit" className={button + " border-primary bg-primarySoft text-ink"} data-testid={hook("review")}>{c.review}</button>
        </form>
      )}
      <button type="button" className={button} data-testid={hook("back")} onClick={onBack}>{c.back}</button>
    </div>
  );
}
