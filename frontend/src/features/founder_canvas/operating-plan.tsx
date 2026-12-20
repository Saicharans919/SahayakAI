import { useEffect, useRef, useState, type FormEvent } from "react";
import FulfilmentReadiness from "../fulfilment_readiness";
import type { CanvasLocale } from "./model";
import { canvasCopy } from "./copy";
import { operatingPlanCopy } from "./operating-plan-copy";
import { OperatingOrderClose } from "./operating-order-close";
import { operatingPlanMissingStepCopy } from "./operating-plan-recovery-copy";
import { trialCapacityCopy } from "./trial-capacity-copy";
import { editOperatingField, operatingLimits, reviewOperatingPlan, skipOperatingPlan,
  type OperatingDraft, type OperatingField, type OperatingIssue, type OperatingScope } from "./operating-plan-model";

const id = (part: string) => "founder-canvas-operating-" + part;
const button = "min-h-[48px] max-w-full break-words rounded-xl border border-borderStrong px-4 py-2 text-left font-semibold";
const control = "min-h-[48px] w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base text-ink";
const basic = ["prepare", "do", "handover"] as const;
const optional = ["workArea", "handoverArea", "interruption", "response"] as const;

export function OperatingPlan({ draft, scope, locale, onChange, onBack }: {
  draft: OperatingDraft; scope: OperatingScope; locale: CanvasLocale;
  onChange: (next: OperatingDraft | null) => void; onBack: () => void;
}) {
  const c = operatingPlanCopy[locale];
  const capacityCopy = trialCapacityCopy[locale];
  const [details, setDetails] = useState(false);
  const [editing, setEditing] = useState(draft.status !== "self_reviewed");
  const [issue, setIssue] = useState<OperatingIssue | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const editFocus = useRef<"prepare" | "interruption" | null>(null);
  const reviewed = !editing && draft.status === "self_reviewed" ? draft.review : null;

  useEffect(() => {
    if (issue?.field) root.current?.querySelector<HTMLElement>("#" + id(issue.field))?.focus();
  }, [issue]);
  useEffect(() => {
    if (reviewed) title.current?.focus();
    else if (editFocus.current) {
      const field = editFocus.current;
      editFocus.current = null;
      root.current?.querySelector<HTMLElement>("#" + id(field))?.focus();
    }
  }, [reviewed]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = reviewOperatingPlan(scope, draft);
    if (result.ok) {
      setIssue(null);
      onChange(result.draft);
      setEditing(false);
      return;
    }
    if (!result.draft) { onChange(null); onBack(); return; }
    onChange(result.draft);
    if (optional.some(field => field === result.issue.field)) setDetails(true);
    setIssue(result.issue);
  }

  function issueMessage(problem: OperatingIssue) {
    const { reason } = problem;
    if (reason === "missing_step") return operatingPlanMissingStepCopy[locale];
    return reason === "missing" || reason === "private" || reason === "unsupported" || reason === "format"
      ? canvasCopy[locale][reason] : c[reason];
  }

  function fieldInput(key: OperatingField) {
    const formatArea = key === "workArea" || key === "handoverArea";
    const error = issue?.field === key ? issue : null;
    const props = {
      id: id(key), "data-testid": id(key), value: draft.fields[key], className: control,
      autoComplete: "off", spellCheck: false, maxLength: operatingLimits[key],
      "aria-invalid": !!error || undefined,
      "aria-describedby": [formatArea && id("area-help"), error && id(key + "-error")].filter(Boolean).join(" ") || undefined,
      onChange: (event: { target: { value: string } }) => {
        const next = editOperatingField(draft, key, event.target.value);
        onChange(next.draft);
        setIssue(next.issue);
      },
    };
    return <div className="space-y-1" key={key}>
      <label className="block font-semibold" htmlFor={id(key)}>{c[key]}</label>
      {formatArea ? <input {...props} type="text" /> : <textarea {...props} rows={2} />}
      {error && <p role="alert" id={id(key + "-error")} data-testid={id("issue")} data-reason={error.reason}
        className="text-sm text-dangerInk">{issueMessage(error)}</p>}
    </div>;
  }

  function resultLine(key: OperatingField, value: string | null) {
    return <div key={key}>
      <dt className="font-semibold">{c[key]}</dt>
      <dd className="whitespace-pre-wrap" data-testid={id("result-" + key)}>{value || c.notSet}</dd>
    </div>;
  }

  return <div ref={root} className="min-w-0 space-y-3" data-testid={id("view")}>
    <p className="text-sm text-inkMuted">{c.note}</p>
    {draft.scope.capacityNote && <div className="space-y-1 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3">
      <p className="font-semibold">{capacityCopy.authored}</p>
      <p className="whitespace-pre-wrap break-words" data-testid={id("capacity-note")}>{draft.scope.capacityNote}</p>
    </div>}
    {reviewed ? (
      <div className="space-y-3 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3"
        data-testid={id("result")} data-status="self_reviewed">
        <h2 ref={title} tabIndex={-1} className="text-lg font-extrabold">{c.summary}</h2>
        <dl className="space-y-2">
          {basic.map(field => resultLine(field, reviewed.steps[field]))}
          {reviewed.areas.work && resultLine("workArea", reviewed.areas.work)}
          {reviewed.areas.handover && resultLine("handoverArea", reviewed.areas.handover)}
          {reviewed.interruption && <>
            {resultLine("interruption", reviewed.interruption.what)}
            {resultLine("response", reviewed.interruption.response)}
          </>}
        </dl>
        <p className="text-sm">{c.self_reviewed}</p>
        <button type="button" className={button} data-testid={id("edit")} onClick={() => {
          const fallbackOnly = !!reviewed.interruption?.response && basic.every(field => reviewed.steps[field] === null);
          if (fallbackOnly) setDetails(true);
          editFocus.current = fallbackOnly ? "interruption" : "prepare";
          setEditing(true);
          setIssue(null);
        }}>{c.edit}</button>
        {basic.every(field => Boolean(reviewed.steps[field]?.trim())) &&
          <OperatingOrderClose key={locale + ":" + reviewed.scope.revision} locale={locale} />}
      </div>
    ) : (
      <form noValidate onSubmit={submit} className="space-y-3">
        <p className="whitespace-pre-wrap font-semibold" data-testid={id("trial")}>{draft.scope.trial}</p>
        <p className="text-sm text-inkMuted">{c.stepHelp}</p>
        {draft.scope.capacityNote && <p className="text-sm" data-testid={id("capacity-prepare")}>{capacityCopy.prepare}</p>}
        {basic.map(fieldInput)}
        <details open={details} onToggle={event => setDetails(event.currentTarget.open)}>
          <summary data-testid={id("details")} className="min-h-[48px] cursor-pointer py-2 font-semibold">{c.details}</summary>
          <div className="space-y-2">
            <p id={id("area-help")} className="text-sm text-inkMuted">{c.areaHelp}</p>
            {optional.map(fieldInput)}
          </div>
        </details>
        {issue?.field === null && <p role="alert" data-testid={id("issue")} data-reason={issue.reason}>{issueMessage(issue)}</p>}
        <button type="submit" className={button + " border-primary bg-primarySoft text-ink"} data-testid={id("review")}>{c.review}</button>
      </form>
    )}
    {/* Optional fictional check before review; kept outside both operating outcomes and the plan form. */}
    {!reviewed && (locale === "en" || locale === "te" || locale === "hi") &&
      <FulfilmentReadiness key={scope.revision} locale={locale} />}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} data-testid={id("back")} onClick={onBack}>{c.back}</button>
      <button type="button" className={button} data-testid={id("skip")} onClick={() => {
        onChange(skipOperatingPlan(draft));
        onBack();
      }}>{c.skip}</button>
    </div>
  </div>;
}
