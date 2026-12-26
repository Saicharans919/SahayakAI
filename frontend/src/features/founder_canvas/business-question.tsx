import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { businessQuestionCopy } from "./business-question-copy";
import { founderQuestionLimit, type QuestionGuide } from "./business-question-model";
import { customerClarificationFor } from "./business-question-clarification";
import { hasPolicyVerificationReceipt } from "./business-question-policy-verification-model";
import { PolicyVerificationHelp } from "./business-question-policy-verification";
import { QuestionPaperPracticeHelp } from "./business-question-paper-help";
import { SellingEvidenceNeedView } from "./selling-evidence-need-view";
import { CustomerGoalView } from "./customer-goal-view";
import type { CustomerGoalControl, CustomerGoalReceipt } from "./customer-goal";
import { canvasCopy } from "./copy";
import type { CanvasLocale } from "./model";

export const founderQuestionFixtureEnabled = import.meta.env.VITE_ENABLE_FOUNDER_TRANSCRIPT_FIXTURE === "true";
const QuestionSample = founderQuestionFixtureEnabled ? lazy(() => import("./question-transcript-sample")) : null;

export type QuestionPractice = "firstCustomer" | "assumptionEstimate" | "writtenQuoteTerms" | "operatingPlan";
const id = (part: string) => "founder-canvas-question-" + part;
const button = "min-h-[48px] max-w-full break-words rounded-xl border border-borderStrong px-4 py-2 text-left font-semibold";
const priceRoles = ["buy", "sell", "unsure"] as const;
type PriceRole = typeof priceRoles[number];
type PriceGuide = Extract<QuestionGuide, { kind: "localPriceUnavailable" }>;
type PriceDecision = Readonly<{ guide: PriceGuide; locale: CanvasLocale; role: PriceRole }>;
const writerRoles = ["looking", "existing", "unsure"] as const;
type WriterRole = typeof writerRoles[number];
export function questionPracticeFor(guide: QuestionGuide | null): QuestionPractice | null {
  if (customerClarificationFor(guide)) return null;
  return guide?.kind === "practice" || guide?.kind === "localPriceUnavailable" ? guide.next : null;
}
export function QuestionTrialCue({ locale, next }: { locale: CanvasLocale; next: QuestionPractice }) {
  const c = businessQuestionCopy[locale];
  return <p data-testid={id("trial-cue")} data-practice={next} className="rounded-xl bg-surfaceSubtle p-3 text-sm">
    {next === "firstCustomer" ? c.trialFirst : next === "assumptionEstimate" ? c.trialEstimate
      : next === "operatingPlan" ? c.trialOperating : c.trialQuote}
  </p>;
}
// Optional writing tips only. The helper receives no authored text or answer.
function CustomerQuestionWritingHelp({ locale, parentOpen }: { locale: CanvasLocale; parentOpen: () => boolean }) {
  const c = businessQuestionCopy[locale];
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<WriterRole | null>(null);
  return <div className="min-w-0" data-testid={id("writer-help")}>
    <button type="button" data-testid={id("writer-help-toggle")} aria-expanded={open} aria-controls={id("writer-help-content")}
      className="min-h-[48px] max-w-full break-words text-left text-sm font-semibold underline underline-offset-2"
      onClick={() => {
        if (!parentOpen()) return;
        setChosen(null);
        setOpen(!open);
      }}>{c.writerHelpOpen}</button>
    <div id={id("writer-help-content")} hidden={!open} className="min-w-0 space-y-2">
      {open && <>
        <fieldset data-testid={id("writer-help-roles")} className="min-w-0 space-y-2">
          <legend className="max-w-full whitespace-normal break-words font-semibold">{c.writerHelpPrompt}</legend>
          {writerRoles.map(role => <label key={role}
            className="flex min-h-[48px] min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-borderStrong px-3 py-2">
            <input type="radio" name={id("writer-help-role")} value={role} checked={chosen === role}
              data-testid={id("writer-help-" + role)} className="h-5 w-5 shrink-0"
              onChange={() => { if (parentOpen()) setChosen(role); }} />
            <span className="min-w-0 break-words">
              {role === "looking" ? c.writerHelpLooking : role === "existing" ? c.writerHelpExisting : c.writerHelpUnsure}
            </span>
          </label>)}
        </fieldset>
        <div aria-live="polite">
          {chosen && <p data-testid={id("writer-help-note")}>
            {chosen === "looking" ? c.writerHelpLookingNote
              : chosen === "existing" ? c.writerHelpExistingNote : c.writerHelpUnsureNote}
          </p>}
        </div>
      </>}
    </div>
  </div>;
}

export function FounderBusinessQuestion({ locale, value, guide, needsIdea, writerHelpRevision, onChange, onCheck, onFollow, onAddIdea,
  customerGoal, sample }: {
  locale: CanvasLocale; value: string; guide: QuestionGuide | null; needsIdea: boolean; writerHelpRevision?: number;
  onChange: (value: string) => void; onCheck: () => void; onFollow: (receipt?: CustomerGoalReceipt) => void; onAddIdea: () => void;
  customerGoal?: CustomerGoalControl;
  sample?: Readonly<{ revision: number; insert: (value: string, revision: number) => boolean }>;
}) {
  const c = businessQuestionCopy[locale];
  const input = useRef<HTMLTextAreaElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const [priceDecision, setPriceDecision] = useState<PriceDecision | null>(null);
  const [priceEpoch, setPriceEpoch] = useState(0);
  const committedPriceLease = useRef<object | null>(null);
  const committedSellDecision = useRef<PriceDecision | null>(null);
  function retirePrice() {
    committedPriceLease.current = null;
    committedSellDecision.current = null;
    setPriceDecision(null);
    setPriceEpoch(epoch => epoch + 1);
  }
  const [paperEpoch, setPaperEpoch] = useState(0);
  const committedPaperReceipt = useRef<object | null>(null);
  const committedGoalPanel = useRef<object | null>(null);
  const goalSelection = useRef<Readonly<{ receipt: CustomerGoalReceipt; revoke: CustomerGoalControl["revoke"] }> | null>(null);
  function retireGoalPanel() {
    committedGoalPanel.current = null;
    const prior = goalSelection.current;
    goalSelection.current = null;
    if (prior) prior.revoke(prior.receipt);
  }
  function retirePaperHelp() {
    retireGoalPanel();
    committedPaperReceipt.current = null;
    setPaperEpoch(epoch => epoch + 1);
  }
  const outcome = useRef<HTMLDivElement>(null);
  // Match the exact accepted question (with the same CRLF normalization as authoredText).
  const question = value.replace(/\r\n/g, "\n");
  const customerGuide = customerClarificationFor(guide);
  const clarifyCustomer = customerGuide?.question === question;
  const priceGuide = guide?.kind === "localPriceUnavailable" && guide.question === question ? guide : null;
  // The guide cannot distinguish every safe but compound request from a
  // standalone refusal. Offer neutral options separately; never a prescribed
  // customer route. Blocked, unrelated and specifically clarified results stay out.
  const offerPaperHelp = open && !clarifyCustomer && guide?.kind === "cannotAnswerOffline" &&
    guide.question === question && question.trim() !== "" &&
    (guide.reason === "unrecognized" || guide.reason === "mixed" || guide.reason === "evidence");
  const paperReceipt = useMemo(() => offerPaperHelp ? {} : null, [offerPaperHelp, guide, locale, paperEpoch, question]);
  useLayoutEffect(() => {
    committedPaperReceipt.current = paperReceipt;
    return () => { committedPaperReceipt.current = null; };
  }, [paperReceipt]);
  const goalPanel = useMemo(() => open && customerGoal?.stamp ? {} : null, [open, customerGoal?.stamp, paperEpoch]);
  useLayoutEffect(() => {
    committedGoalPanel.current = goalPanel;
    return () => { retireGoalPanel(); };
  }, [goalPanel]);
  const goalCurrent = () => !!goalPanel && committedGoalPanel.current === goalPanel &&
    details.current?.open === true && customerGoal?.current() === true;
  // Only an opaque identity reaches the optional helper; never authored text.
  const policyReceipt = useMemo(() => open && hasPolicyVerificationReceipt(guide, question) ? {} : null,
    [guide, locale, open, question]);
  const priceRole = priceGuide && priceDecision?.guide === priceGuide && priceDecision.locale === locale
    ? priceDecision.role : null;
  const priceLease = useMemo(() => priceGuide ? {} : null, [priceGuide, locale, priceEpoch, priceDecision]);
  const sellingDecision = open && priceRole === "sell" ? priceDecision : null;
  useLayoutEffect(() => {
    committedPriceLease.current = priceLease;
    committedSellDecision.current = sellingDecision;
    return () => { committedPriceLease.current = null; committedSellDecision.current = null; };
  }, [priceLease, sellingDecision]);
  const showIdeaPrompt = !customerGoal && !clarifyCustomer && needsIdea && (guide?.kind !== "localPriceUnavailable" || priceRole === "buy");
  // Preserve Buy and all noncustomer paths, but never follow a customer clue.
  const practice = questionPracticeFor(guide);
  const next = practice === "firstCustomer" || (guide?.kind === "localPriceUnavailable" && priceRole !== "buy") ? null : practice;
  useEffect(() => { setPriceDecision(null); }, [priceGuide, locale]);
  useEffect(() => {
    if (guide?.kind === "blocked") input.current?.focus();
    else if (guide) outcome.current?.focus();
  }, [guide]);

  return (
    <details ref={details} className="rounded-xl border border-borderSubtle px-3" data-testid={id("panel")}
      onToggle={event => {
        if (event.target !== event.currentTarget) return;
        setOpen(event.currentTarget.open);
        if (!event.currentTarget.open) {
          retirePrice();
          retirePaperHelp();
        }
      }}>
      <summary data-testid={id("open")} className="min-h-[48px] cursor-pointer py-2 font-semibold"
        onClick={event => {
          // Mouse and native keyboard activation both click this actual
          // summary. Revoke before the default close; a quick reopening can
          // coalesce toggle events, so the toggle listener alone is not enough.
          if (!event.defaultPrevented && details.current?.open) { retirePrice(); retirePaperHelp(); }
        }}>{c.entry}</summary>
      <div className="space-y-2 pb-3">
        <p className="text-sm text-inkMuted" id={id("hint")}>{c.note}</p>
        <label htmlFor={id("input")} className="block font-semibold">{c.label}</label>
        <textarea ref={input} id={id("input")} data-testid={id("input")} value={value} maxLength={founderQuestionLimit}
          autoComplete="off" spellCheck={false} rows={2} aria-invalid={guide?.kind === "blocked" || undefined}
          aria-describedby={id("hint") + (guide?.kind === "blocked" ? " " + id("error") : "")}
          className="min-h-[76px] w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base"
          onChange={event => { retirePrice(); retirePaperHelp(); onChange(event.target.value); }} />
        {guide?.kind === "blocked" && <p role="alert" id={id("error")} data-testid={id("error")}
          data-issue={guide.issue} className="text-dangerInk">{canvasCopy[locale][guide.issue]}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" data-testid={id("check")} className={button} onClick={() => { retirePrice(); retirePaperHelp(); onCheck(); }}>{c.submit}</button>
          {value && <button type="button" data-testid={id("clear")} className={button}
            onClick={() => { retirePrice(); retirePaperHelp(); onChange(""); input.current?.focus(); }}>{c.clear}</button>}
        </div>
        {open && value === "" && guide === null && writerHelpRevision !== undefined &&
          <CustomerQuestionWritingHelp key={locale + ":" + writerHelpRevision} locale={locale}
            parentOpen={() => details.current?.open === true} />}
        {QuestionSample && locale === "te" && value === "" && open && sample && <Suspense fallback={null}>
          <QuestionSample key={sample.revision} revision={sample.revision}
            openNow={() => details.current?.open === true}
            onInsert={(text, revision) => {
              if (!details.current?.open || !sample.insert(text, revision)) return false;
              input.current?.focus();
              return true;
            }} />
        </Suspense>}
        {guide && guide.kind !== "blocked" && (guide.kind !== "localPriceUnavailable" || priceGuide) &&
          (!customerGuide || clarifyCustomer) && <div ref={outcome} tabIndex={-1} className="min-w-0 space-y-2 rounded-xl bg-surfaceSubtle p-3"
          data-testid={id("result")} data-kind={clarifyCustomer ? "clarifyCustomer" : guide.kind}
          data-reason={!clarifyCustomer && guide.kind === "cannotAnswerOffline" ? guide.reason : undefined}>
          {"question" in guide && <p data-testid={id("accepted")} className="whitespace-pre-wrap [overflow-wrap:anywhere]">{guide.question}</p>}
          {guide.kind === "empty" && <p>{c.empty}</p>}
          {clarifyCustomer && <>
            <p id={id("customer-clarification")}>{c.customerClarification}</p>
            <button type="button" className={button} data-testid={id("edit-clarification")}
              aria-describedby={id("customer-clarification")} onClick={() => input.current?.focus()}>
              {c.editQuestion}
            </button>
          </>}
          {!clarifyCustomer && needsIdea && <p id={id("prerequisite")} data-testid={id("prerequisite")} hidden={!showIdeaPrompt}>
            {showIdeaPrompt ? c.addIdea : null}
          </p>}
          {!clarifyCustomer && guide.kind === "practice" && guide.next !== "firstCustomer" && <>
            <p>{c.notAnswer}</p><p>{guide.next === "operatingPlan" ? c.trialOperating : c[guide.next]}</p>
          </>}
          {priceGuide && <>
            <p data-testid={id("price-unavailable")}>{c.priceUnavailable}</p>
            <fieldset data-testid={id("price-roles")} className="min-w-0 space-y-2">
              <legend className="max-w-full whitespace-normal break-words font-semibold">{c.priceRoleLegend}</legend>
              {priceRoles.map(role => <label key={role}
                className="flex min-h-[48px] min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-borderStrong px-3 py-2">
                <input type="radio" name={id("price-role")} value={role} checked={priceRole === role}
                  data-testid={id("price-" + role)} className="h-5 w-5 shrink-0"
                  onChange={() => {
                    if (!details.current?.open || !priceLease || committedPriceLease.current !== priceLease || priceRole === role) return;
                    committedPriceLease.current = null;
                    committedSellDecision.current = null;
                    setPriceDecision({ guide: priceGuide, locale, role });
                  }} />
                <span className="min-w-0 break-words">
                  {role === "buy" ? c.priceRoleBuy : role === "sell" ? c.priceRoleSell : c.priceRoleUnsure}
                </span>
              </label>)}
            </fieldset>
            <div aria-live="polite">
              {priceRole === "buy" && <p>{c.writtenQuoteTerms}</p>}
              {priceRole === "sell" && <div data-testid={id("price-sell-checklist")} className="space-y-2">
                <p>{c.priceSellIntro}</p>
                <ul className="list-disc space-y-1 ps-5">
                  <li>{c.priceSellMarket}</li>
                  <li>{c.priceSellProduct}</li>
                  <li>{c.priceSellTrade}</li>
                </ul>
              </div>}
              {priceRole === "unsure" && <p data-testid={id("price-unsure-note")}>{c.priceUnsureNote}</p>}
            </div>
            {sellingDecision && <SellingEvidenceNeedView locale={locale} current={() =>
              committedSellDecision.current === sellingDecision && committedPriceLease.current === priceLease &&
              details.current?.open === true} />}
          </>}
          {!clarifyCustomer && guide.kind === "cannotAnswerOffline" && <>
            <p>{c.offline}</p>
            <p>{guide.reason === "mixed" || guide.reason === "unrelated" || guide.reason === "evidence" ? c[guide.reason] : c.unknown}</p>
            {policyReceipt && <PolicyVerificationHelp locale={locale} receipt={policyReceipt} />}
          </>}
          {showIdeaPrompt && <button type="button" data-testid={id("add-idea")} className={button}
            aria-describedby={id("prerequisite")} onClick={onAddIdea}>{c.addIdeaAction}</button>}
          {next && !needsIdea && <button type="button" data-testid={id("follow")} className={button} data-practice={next} onClick={() => onFollow()}>
            {next === "assumptionEstimate" ? c.chooseEstimate
              : next === "operatingPlan" ? canvasCopy[locale].tryStep : c.chooseQuote}
          </button>}
        </div>}
        {goalPanel && customerGoal && <CustomerGoalView locale={locale} stamp={goalPanel}
          ideaReady={customerGoal.ideaReady} buyerReady={customerGoal.buyerReady} current={goalCurrent}
          issue={choice => {
            if (!goalCurrent()) return null;
            const receipt = customerGoal.issue(choice);
            if (receipt) goalSelection.current = { receipt, revoke: customerGoal.revoke };
            return receipt;
          }}
          revoke={receipt => {
            if (goalSelection.current?.receipt !== receipt) return;
            goalSelection.current = null;
            customerGoal.revoke(receipt);
          }}
          follow={receipt => {
            if (goalCurrent() && goalSelection.current?.receipt === receipt) onFollow(receipt);
          }} />}
        {paperReceipt && <QuestionPaperPracticeHelp locale={locale} receipt={paperReceipt}
          current={() => committedPaperReceipt.current === paperReceipt && details.current?.open === true} />}
      </div>
    </details>
  );
}
