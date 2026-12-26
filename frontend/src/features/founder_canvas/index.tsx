import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { canvasCopy } from "./copy";
import IdeaDiscovery from "./idea-discovery";
import { ideaReplacementCopy } from "./idea-replacement-copy";
import { protectAuthoredTrial, replacementToApply, stageIdeaReplacement, type IdeaReplacement } from "./idea-replacement";
import { FounderBusinessQuestion, founderQuestionFixtureEnabled, QuestionTrialCue, questionPracticeFor, type QuestionPractice } from "./business-question";
import { founderQuestionLimit, guideFounderQuestion, type QuestionGuide } from "./business-question-model";
import { createCustomerGoalAuthority, customerGoalInvitation, type CustomerGoalControl, type CustomerGoalReceipt } from "./customer-goal";
import { founderQuestionIntake } from "./question-engine/intake.js";
import { CustomerPractice } from "./customer";
import { WrittenQuoteEditor, WrittenQuotePractice } from "./written-quote";
import { writtenQuoteCopy } from "./written-quote-copy";
import { FounderPlanReview } from "./plan-review";
import { OperatingPlan } from "./operating-plan";
import { operatingPlanCopy } from "./operating-plan-copy";
import { clearOperatingPlan, openOperatingPlan, operatingCapacityLimit, readOperatingCapacity,
  type OperatingDraft } from "./operating-plan-model";
import { trialCapacityCopy } from "./trial-capacity-copy";
import { planReviewCopy } from "./plan-review-copy";
import { buildPlanReview, type CostProgress } from "./plan-review-model";
import { firstCustomerCopy } from "./customer-copy";
import { FounderDecisionReview } from "./decision-review";
import { clearCustomerDecision, openCustomerDraft, reopenCustomerPlan, recheckCustomerSellingArea, type CustomerDraft } from "./customer-model";
import { addedCostLimits, authoredText, estimateWithAddedCosts, exactNumber, formatPaise, maxAddedCosts,
  type AddedCost, type CanvasLocale, type NumberDraft, type TextIssue } from "./model";

type Step = "start" | "idea" | "trial" | "customer" | "cost" | "review" | "operating" | "quote";
const textLimits = { idea: 160, buyer: 80, sell: 80, work: 80, delivery: 80, trial: 160, unit: 40 };
const founderDecisionEnabled = import.meta.env.VITE_ENABLE_FOUNDER_DECISION_REVIEW === "true";
type TextField = keyof typeof textLimits;
type NumberField = "qty" | "setup" | "perUnit";
type Field = TextField | NumberField;
type Issue = { field: Field; reason: TextIssue | "wholeError" | "moneyError" };
type CostField = "item" | "unit" | "amount";
type CostIssue = { line: number; field: CostField; reason: TextIssue | "moneyError" };
const baseContext = { idea: "", buyer: "", sell: "", work: "", delivery: "", trial: "", unit: "" };
const roleFields = ["buyer", "sell", "work", "delivery"] as const;
const shortInput = "min-h-[48px] w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base text-ink";
const action = "min-h-[48px] max-w-full break-words rounded-xl border border-borderStrong px-4 py-2 text-left font-semibold";
const primary = action + " border-primary bg-primarySoft text-ink";
const blankNumber = (locale: CanvasLocale): NumberDraft => ({ text: "", locale });
const id = (field: string) => "founder-canvas-" + field;
const costId = (key: number, field: string) => id("cost-line-" + key + "-" + field);

export default function FounderCanvasView({ locale, hideAmounts, onExit, registerCustomerGoalPrivacy }: {
  locale: CanvasLocale; hideAmounts: boolean; onExit: () => void;
  registerCustomerGoalPrivacy?: (retire: () => void) => () => void;
}) {
  const c = canvasCopy[locale];
  const fc = firstCustomerCopy[locale];
  const reviewCopy = planReviewCopy[locale];
  const operatingCopy = operatingPlanCopy[locale];
  const capacityCopy = trialCapacityCopy[locale];
  const replaceCopy = ideaReplacementCopy[locale];
  const [step, setStep] = useState<Step>("start");
  const [customerDraft, setCustomerDraft] = useState<CustomerDraft | null>(null);
  const [operatingDraft, setOperatingDraft] = useState<OperatingDraft | null>(null);
  const [operatingRevision, setOperatingRevision] = useState(0);
  const [capacityNote, setCapacityNote] = useState("");
  const [capacityIssue, setCapacityIssue] = useState<TextIssue | null>(null);
  const [question, setQuestion] = useState("");
  const [questionSampleRevision, setQuestionSampleRevision] = useState(0);
  const currentSampleRevision = useRef(0);
  const [goalAuthority] = useState(createCustomerGoalAuthority);
  const [privacyRetiredGoal, setPrivacyRetiredGoal] = useState<object | null>(null);
  const [queuedGoal, setQueuedGoal] = useState<Readonly<{ stamp: object; receipt: CustomerGoalReceipt }> | null>(null);
  const retireQuestionSample = useCallback(() => {
    goalAuthority.retire();
    if (founderQuestionFixtureEnabled) setQuestionSampleRevision(++currentSampleRevision.current);
  }, [goalAuthority]);
  useLayoutEffect(() => { retireQuestionSample(); }, [locale, hideAmounts, retireQuestionSample]);
  const [questionGuide, setQuestionGuide] = useState<QuestionGuide | null>(null);
  const [questionNext, setQuestionNext] = useState<QuestionPractice | null>(null);
  const [ageChoice, setAgeChoice] = useState(false);
  const [context, setContext] = useState(baseContext);
  const [ideaReplacement, setIdeaReplacement] = useState<IdeaReplacement | null>(null);
  const [ideaReturn, setIdeaReturn] = useState<"trial" | "review" | null>(null);
  const protectedTrial = step === "idea" && protectAuthoredTrial(context.trial, textLimits.trial);
  const visibleIdeaReplacement = protectedTrial && !hideAmounts ? ideaReplacement : null;
  const nextIdea = replacementToApply(visibleIdeaReplacement, context.idea, textLimits.idea);
  const acceptedSellingArea = useRef("");
  const [quantity, setQuantity] = useState(() => blankNumber(locale));
  const [setup, setSetup] = useState(() => blankNumber(locale));
  const [perUnit, setPerUnit] = useState(() => blankNumber(locale));
  const [issue, setIssue] = useState<Issue | null>(null);
  const [extraOpen, setExtraOpen] = useState(false);
  const [estimate, setEstimate] = useState<ReturnType<typeof estimateWithAddedCosts> | null>(null);
  const [costProgress, setCostProgress] = useState<CostProgress>("notStarted");
  const [addedCosts, setAddedCosts] = useState<readonly AddedCost[]>([]);
  const [costIssue, setCostIssue] = useState<CostIssue | null>(null);
  const [focusNewCost, setFocusNewCost] = useState<number | null>(null);
  const addCostButton = useRef<HTMLButtonElement>(null);
  const nextCostId = useRef(1);
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const operatingScope = { idea: context.idea, trial: context.trial, revision: operatingRevision, capacityNote };
  const latestOperating = operatingDraft && openOperatingPlan(operatingScope, operatingDraft);
  const currentOperating = latestOperating === operatingDraft ? operatingDraft : null;
  const review = step === "review" ? buildPlanReview(context, customerDraft, costProgress, hideAmounts) : null;
  const writerHelpRevision = !hideAmounts && question === "" && authoredText(context.idea, textLimits.idea, true, true).ok
    ? operatingRevision : undefined;
  const questionNeedsIdea = !hideAmounts && !context.idea.trim() &&
    (questionGuide?.kind === "addIdea" || questionPracticeFor(questionGuide) !== null);
  const goalKind = customerGoalInvitation(questionGuide);
  const checkedGoalStamp = useMemo(() => !hideAmounts && ageChoice && step === "idea" && goalKind &&
    questionGuide && "question" in questionGuide && questionGuide.question === question.replace(/\r\n/g, "\n")
      ? goalAuthority.createScope() : null, [hideAmounts, ageChoice, step, goalKind, questionGuide, question, context, locale, goalAuthority]);
  const goalStamp = checkedGoalStamp === privacyRetiredGoal ? null : checkedGoalStamp;
  const decisionPrivacy = useRef<Readonly<{ retire: () => void }> | null>(null);
  const registerDecisionPrivacy = useCallback((retire: () => void) => {
    const registration = { retire };
    decisionPrivacy.current = registration;
    return () => { if (decisionPrivacy.current === registration) decisionPrivacy.current = null; };
  }, []);
  const decisionReviewVisible = founderDecisionEnabled && step === "idea" && !hideAmounts && !visibleIdeaReplacement;
  useLayoutEffect(() => {
    if ((!goalStamp && !decisionReviewVisible) || !registerCustomerGoalPrivacy) return;
    return registerCustomerGoalPrivacy(() => {
      if (goalStamp) {
        goalAuthority.retire();
        setQueuedGoal(null);
        setPrivacyRetiredGoal(goalStamp);
      }
      decisionPrivacy.current?.retire();
    });
  }, [goalStamp, goalAuthority, decisionReviewVisible, registerCustomerGoalPrivacy]);
  useLayoutEffect(() => {
    goalAuthority.activate(goalStamp);
    return () => goalAuthority.retire();
  }, [goalAuthority, goalStamp]);
  const goalIdeaReady = authoredText(context.idea, textLimits.idea, true, true).ok;
  const goalBuyerReady = authoredText(context.buyer, textLimits.buyer, true).ok;
  const customerGoal: CustomerGoalControl | undefined = goalStamp ? {
    stamp: goalStamp, ideaReady: goalIdeaReady, buyerReady: goalBuyerReady,
    current: () => goalAuthority.current(goalStamp),
    issue: choice => goalIdeaReady && goalBuyerReady ? goalAuthority.issue(goalStamp, choice) : null,
    revoke: goalAuthority.revoke,
  } : undefined;

  function clearCosts() {
    setSetup(blankNumber(locale));
    setPerUnit(blankNumber(locale));
    setAddedCosts([]);
    setCostIssue(null);
    setFocusNewCost(null);
    setEstimate(null);
  }
  function clear() {
    setIdeaReplacement(null);
    setIdeaReturn(null);
    retireQuestionSample();
    setAgeChoice(false);
    setContext(baseContext);
    acceptedSellingArea.current = "";
    setCustomerDraft(null);
    setOperatingDraft(null);
    setOperatingRevision(revision => revision + 1);
    clearCapacityNote();
    setQuestion("");
    setQuestionGuide(null);
    setQuestionNext(null);
    setCostProgress("notStarted");
    setQuantity(blankNumber(locale));
    clearCosts();
    setIssue(null);
    setExtraOpen(false);
    setStep("start");
  }
  function go(next: Step) {
    if (next !== "idea") {
      retireQuestionSample();
      setIdeaReplacement(null);
      setIdeaReturn(null);
    }
    if (next === "customer" || next === "cost" || next === "operating") setQuestionNext(null);
    setIssue(null);
    setStep(next);
  }
  useEffect(() => { heading.current?.focus(); }, [step]);
  useEffect(() => {
    if (issue) section.current?.querySelector<HTMLElement>("#" + id(issue.field))?.focus();
  }, [issue]);
  useEffect(() => { if (estimate && !hideAmounts) result.current?.focus(); }, [estimate, hideAmounts]);
  useEffect(() => {
    if (costIssue) section.current?.querySelector<HTMLElement>("#" + costId(costIssue.line, costIssue.field))?.focus();
  }, [costIssue]);
  useEffect(() => {
    if (focusNewCost !== null) section.current?.querySelector<HTMLElement>("#" + costId(focusNewCost, "item"))?.focus();
  }, [focusNewCost]);
  useEffect(() => {
    function onPageHide() { clear(); }
    function onVisibility() {
      if (document.visibilityState !== "visible") {
        goalAuthority.retire();
        setIdeaReplacement(null);
      }
    }
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // Never captures the draft; a blank field's locale is refreshed on entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);
  useEffect(() => {
    if (hideAmounts) {
      setOperatingDraft(null);
      if (step === "cost") {
        clearCosts();
        go("trial");
      } else if (step === "operating" || step === "quote") go("trial");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hideAmounts, step]);

  useEffect(() => {
    if (hideAmounts) {
      setQuestion("");
      setQuestionGuide(null);
      setQuestionNext(null);
      setCustomerDraft(clearCustomerDecision);
      clearCapacityNote();
    }
  }, [hideAmounts]);

  useLayoutEffect(() => {
    if (hideAmounts) setIdeaReplacement(null);
  }, [hideAmounts]);

  function clearCapacityNote() {
    setCapacityNote("");
    setCapacityIssue(null);
  }
  function editCapacityNote(raw: string) {
    if (hideAmounts) return;
    const checked = readOperatingCapacity(raw);
    setCapacityNote(checked.ok ? checked.value : "");
    setCapacityIssue(checked.ok ? null : checked.issue);
    if (raw !== capacityNote) setOperatingRevision(revision => revision + 1);
  }
  function updateField(field: TextField, value: string) {
    setContext(old => ({ ...old, [field]: value }));
    if (issue?.field === field) setIssue(null);
    if (field === "idea" && value !== context.idea) {
      setContext(old => ({ ...old, trial: "", unit: "" }));
      setQuantity(blankNumber(locale));
      clearCapacityNote();
      setCustomerDraft(null);
    } else if ((field === "trial" || field === "buyer") && value !== context[field]) {
      // Rebase the edited field only on the next explicit open. Never reuse a
      // reviewed plan after an edit, even if the text is then restored.
      setCustomerDraft(old => old?.plan || old?.selection ? { ...reopenCustomerPlan(old), reviewAgain: true } : old);
    }
    if (value !== context[field]) {
      setCostProgress("notStarted");
      if (field === "idea" || field === "trial") {
        setOperatingRevision(revision => revision + 1);
        setOperatingDraft(null);
      }
      if (field === "idea" || roleFields.some(role => role === field)) {
        retireQuestionSample();
        setQuestionGuide(null);
        setQuestionNext(null);
      }
    }
    clearCosts();
  }
  function editIdeaFrom(source: "trial" | "review") {
    setIdeaReturn(source);
    go("idea");
  }
  function editIdea(value: string) {
    if (!ideaReplacement && !protectedTrial) {
      updateField("idea", value);
      return;
    }
    if (hideAmounts || (!ideaReplacement && value === context.idea)) return;
    setIdeaReplacement(stageIdeaReplacement(value, textLimits.idea));
    retireQuestionSample();
    setQuestionGuide(null);
    setQuestionNext(null);
    setIssue(null);
  }
  function keepCurrentIdea() {
    if (hideAmounts || !ideaReplacement) return;
    setIdeaReplacement(null);
    setIdeaReturn(null);
    go(ideaReturn ?? "trial");
  }
  function applyNewIdea() {
    if (hideAmounts || step !== "idea") return;
    const value = replacementToApply(ideaReplacement, context.idea, textLimits.idea);
    if (value === null) return;
    setIdeaReplacement(null);
    setIdeaReturn(null);
    updateField("idea", value);
    section.current?.querySelector<HTMLElement>("#" + id("idea"))?.focus();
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
  function acceptSellingArea() {
    // Called only when an explicit, successfully validated transition accepts
    // the idea context, never when a standalone Question is merely checked.
    const next = context.sell.trim().normalize("NFC");
    if (next === acceptedSellingArea.current) return;
    acceptedSellingArea.current = next;
    setCustomerDraft(recheckCustomerSellingArea);
  }
  function checkIdea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ideaReplacement) return;
    if (checkText(["idea", ...roleFields])) {
      acceptSellingArea();
      setQuestionNext(null);
      go("trial");
    }
  }
  function editQuestion(value: string) {
    retireQuestionSample();
    setQuestion(value);
    setQuestionGuide(null);
    setQuestionNext(null);
  }
  function insertQuestionSample(value: string, revision: number): boolean {
    if (!founderQuestionFixtureEnabled || locale !== "te" || hideAmounts || !ageChoice || step !== "idea" ||
        question !== "" || revision !== currentSampleRevision.current) return false;
    const checked = authoredText(value, founderQuestionLimit, true, true);
    if (!checked.ok || !checked.value || checked.value !== value) return false;
    editQuestion(checked.value);
    return true;
  }
  function checkQuestion() {
    if (hideAmounts) return;
    retireQuestionSample();
    setQuestionNext(null);
    // Catch input at its own field, without projecting or echoing private text.
    const ownText = authoredText(question, founderQuestionLimit, false, true);
    if (!ownText.ok) {
      if (ownText.issue === "private" || ownText.issue === "unsupported") setQuestion("");
      setQuestionGuide({ kind: "blocked", issue: ownText.issue === "missing" ? "format" : ownText.issue });
      return;
    }
    if (!checkText(context.idea.trim() ? ["idea", ...roleFields] : roleFields)) {
      setQuestionGuide(null);
      return;
    }
    const checked = guideFounderQuestion({ question, idea: context.idea, buyer: context.buyer }, founderQuestionIntake);
    if (checked.kind === "blocked" && (checked.issue === "private" || checked.issue === "unsupported")) setQuestion("");
    setQuestionGuide(checked);
  }
  function focusQuestionIdea() {
    if (issue?.field === "idea" && issue.reason === "missing") setIssue(null);
    section.current?.querySelector<HTMLElement>("#" + id("idea"))?.focus();
  }
  function followQuestion(receipt?: CustomerGoalReceipt) {
    if (receipt !== undefined) {
      if (goalStamp && goalAuthority.queue(goalStamp, receipt)) setQueuedGoal({ stamp: goalStamp, receipt });
      return;
    }
    if (hideAmounts || !questionGuide) return;
    const requested = questionPracticeFor(questionGuide);
    if (requested === "firstCustomer") return; // a clue or old no-receipt callback is not a choice
    if (questionNeedsIdea) { focusQuestionIdea(); return; }
    if (!requested) return;
    const current = guideFounderQuestion({ question, idea: context.idea, buyer: context.buyer }, founderQuestionIntake);
    if (questionPracticeFor(current) !== requested || !("question" in current) ||
        !("question" in questionGuide) || current.question !== questionGuide.question) {
      setQuestionGuide(null);
      return;
    }
    if (!checkText(["idea", ...roleFields])) return;
    acceptSellingArea();
    setQuestionNext(requested);
    go("trial");
  }
  useLayoutEffect(() => {
    if (!queuedGoal) return;
    setQueuedGoal(null);
    const { stamp, receipt } = queuedGoal;
    // An external Hide may have been queued before this old Continue.
    // Read the committed owner and never use that old render to advance.
    if (stamp !== goalStamp || !goalKind || !goalIdeaReady || !goalBuyerReady || !questionGuide ||
        !("question" in questionGuide) || !goalAuthority.consume(stamp, receipt)) {
      goalAuthority.revoke(receipt);
      return;
    }
    const current = guideFounderQuestion({ question, idea: context.idea, buyer: context.buyer }, founderQuestionIntake);
    if (customerGoalInvitation(current) !== goalKind || !("question" in current) || current.question !== questionGuide.question ||
        !checkText(["idea", ...roleFields])) return;
    acceptSellingArea();
    setQuestionNext("firstCustomer");
    go("trial");
  });
  function openGuidedQuote() {
    if (hideAmounts || step !== "trial" || questionNext !== "writtenQuoteTerms" || !checkText(["trial"])) return;
    go("quote");
  }
  function openEstimate() {
    if (hideAmounts) return;
    if (!checkText(["trial", "unit"])) { setStep("trial"); return; }
    if (exactNumber(quantity, "quantity").status === "invalid") {
      setStep("trial");
      setIssue({ field: "qty", reason: "wholeError" });
      return;
    }
    go("cost");
  }
  function checkTrial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    openReview();
  }
  function openReview() {
    if (!checkText(["trial"])) return;
    if (!buildPlanReview(context, customerDraft, costProgress, hideAmounts)) return;
    go("review");
  }
  function openOperating() {
    if (hideAmounts) return;
    if (!checkText(["trial"])) { setStep("trial"); return; }
    const draft = openOperatingPlan(operatingScope, operatingDraft);
    if (!draft) { setOperatingDraft(null); go("idea"); return; }
    setOperatingDraft(draft.status === "skipped" ? clearOperatingPlan(draft) : draft);
    go("operating");
  }
  function openCustomer() {
    if (!checkText(["trial"])) return;
    const draft = openCustomerDraft({ idea: context.idea, trial: context.trial, buyer: context.buyer }, customerDraft);
    if (!draft) { setCustomerDraft(null); go("idea"); return; }
    setCustomerDraft(draft);
    go("customer");
  }
  function addCost() {
    if (addedCosts.length >= maxAddedCosts || hideAmounts) return;
    const key = nextCostId.current++;
    setAddedCosts(lines => lines.length < maxAddedCosts
      ? [...lines, { id: key, phase: "oneTime", item: "", unit: "", amount: blankNumber(locale) }] : lines);
    setFocusNewCost(key);
    setCostIssue(null);
    setCostProgress("incomplete");
    setEstimate(null);
  }
  function updateCost(key: number, patch: Partial<Omit<AddedCost, "id">>) {
    setAddedCosts(lines => lines.map(row => row.id === key ? { ...row, ...patch } : row));
    setCostIssue(null);
    setCostProgress("incomplete");
    setEstimate(null);
  }
  function removeCost(key: number) {
    setAddedCosts(lines => lines.filter(row => row.id !== key));
    setCostIssue(null);
    setCostProgress("incomplete");
    setEstimate(null);
    // The add button remains mounted when the cap is reached.
    requestAnimationFrame(() => addCostButton.current?.focus());
  }
  function leaveCost() { clearCosts(); go("trial"); }
  function showEstimate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (hideAmounts) return;
    setCostProgress("incomplete");
    const fixed = exactNumber(setup, "rupees");
    const unitCost = exactNumber(perUnit, "rupees");
    if (fixed.status === "invalid" || unitCost.status === "invalid") {
      setEstimate(null);
      setIssue({ field: fixed.status === "invalid" ? "setup" : "perUnit", reason: "moneyError" });
      return;
    }
    setIssue(null);
    for (const line of addedCosts) {
      for (const field of ["item", "unit"] as const) {
        const checked = authoredText(line[field], addedCostLimits[field]);
        if (!checked.ok) {
          if (checked.issue === "private" || checked.issue === "unsupported") {
            updateCost(line.id, { [field]: "" });
          }
          setCostIssue({ line: line.id, field, reason: checked.issue });
          setEstimate(null);
          return;
        }
      }
      if (exactNumber(line.amount, "rupees").status === "invalid") {
        setCostIssue({ line: line.id, field: "amount", reason: "moneyError" });
        setEstimate(null);
        return;
      }
    }
    setCostIssue(null);
    const next = estimateWithAddedCosts(fixed, exactNumber(quantity, "quantity"), unitCost, addedCosts, context.unit);
    setEstimate(next);
    setCostProgress(next.totalPaise === null ? "incomplete" : "entered");
  }

  function textInput(field: TextField, useTextarea = false) {
    const pending = field === "idea" ? visibleIdeaReplacement : null;
    const reason = pending?.issue ?? (issue?.field === field ? issue.reason : null);
    const props = {
      id: id(field), "data-testid": id(field), value: pending?.text ?? context[field], autoComplete: "off", spellCheck: false,
      maxLength: textLimits[field], "aria-invalid": !!reason || undefined,
      "aria-describedby": [reason && id(field + "-error"), pending && id("idea-replacement-detail"),
        field === "idea" && questionNeedsIdea && id("question-prerequisite")].filter(Boolean).join(" ") || undefined,
      "aria-required": field === "idea" || field === "trial" || undefined,
      className: shortInput + (useTextarea ? " min-h-[76px] py-2" : ""),
      disabled: field === "idea" && protectedTrial && hideAmounts,
      onChange: (event: { target: { value: string } }) => {
        if (field === "idea") editIdea(event.target.value);
        else updateField(field, event.target.value);
      },
    };
    return (
      <div key={field} className="space-y-1">
        <label className="block font-semibold" htmlFor={id(field)}>{c[field]}</label>
        {useTextarea ? <textarea {...props} rows={2} /> : <input {...props} type="text" />}
        {reason && <p role="alert" id={id(field + "-error")} className="text-dangerInk">{c[reason]}</p>}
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
            setCostProgress(field === "qty" ? "notStarted" : "incomplete");
            setEstimate(null);
          }} />
        {invalid && <p role="alert" id={id(field + "-error")} className="text-dangerInk">{c[issue.reason]}</p>}
      </div>
    );
  }
  function amount(field: "setupSum" | "trialSum" | "total", paise: number | null, partial = false) {
    const label = paise !== null && partial && field === "setupSum" ? c.partialSetup
      : paise !== null && partial && field === "trialSum" ? c.partialTrial : c[field];
    return <div className="flex flex-wrap justify-between gap-x-3">
      <dt data-testid={id(field + "-label")}>{label}</dt>
      <dd className="font-bold" data-testid={id(field)} data-paise={paise === null ? undefined : paise}
        data-partial={partial && paise !== null || undefined}>
        {paise === null ? c.unknown : formatPaise(paise, locale)}
      </dd>
    </div>;
  }

  return (
    <section ref={section} lang={locale} aria-labelledby={id("title")} data-testid="founder-canvas-view"
      className="min-w-0 space-y-4 break-words rounded-2xl border border-borderSubtle bg-canvas px-3 py-4 text-ink sm:px-5">
      <h1 ref={heading} tabIndex={-1} id={id("title")} className="text-xl font-extrabold outline-offset-4">
        {step === "start" ? c.title : step === "idea" ? c.ideaHead : step === "trial" ? c.tryStep
          : step === "customer" ? fc.title : step === "review" ? reviewCopy.title
            : step === "operating" ? operatingCopy.title : step === "quote" ? writtenQuoteCopy[locale].entry : c.estimateHead}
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
        {!hideAmounts && !context.idea.trim() && <IdeaDiscovery key={locale} locale={locale} onWriteIdea={focusQuestionIdea} />}
        {visibleIdeaReplacement ? <section data-testid={id("idea-replacement")} aria-labelledby={id("idea-replacement-title")}
          className="min-w-0 space-y-2 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3">
          <h2 id={id("idea-replacement-title")} className="font-bold">{replaceCopy.title}</h2>
          <p id={id("idea-replacement-detail")} role="status">{replaceCopy.detail}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primary} data-testid={id("idea-replacement-keep")} onClick={keepCurrentIdea}>{replaceCopy.keep}</button>
            <button type="button" className={action + " disabled:opacity-50"} data-testid={id("idea-replacement-apply")}
              onClick={applyNewIdea} disabled={nextIdea === null}>{replaceCopy.apply}</button>
          </div>
        </section> : <>
          {hideAmounts && protectedTrial && <p role="status">{replaceCopy.masked}</p>}
        <details open={extraOpen} data-testid={id("idea-context")} onToggle={event => setExtraOpen(event.currentTarget.open)}>
          <summary className="min-h-[48px] cursor-pointer rounded-xl py-2 font-semibold">{c.context}</summary>
          <div className="space-y-2 pb-2">{roleFields.map(field => textInput(field))}</div>
        </details>
        {!hideAmounts && <FounderBusinessQuestion locale={locale} value={question} guide={questionGuide} needsIdea={questionNeedsIdea}
          writerHelpRevision={writerHelpRevision} onChange={editQuestion} onCheck={checkQuestion} onFollow={followQuestion} onAddIdea={focusQuestionIdea}
          customerGoal={customerGoal}
          sample={founderQuestionFixtureEnabled && ageChoice ? { revision: questionSampleRevision, insert: insertQuestionSample } : undefined} />}
        {founderDecisionEnabled && !hideAmounts && <FounderDecisionReview key={locale} locale={locale} core={context}
          onFocusIdea={focusQuestionIdea} registerPrivacy={registerDecisionPrivacy} />}
        <button type="submit" data-testid={id("next-trial")} className={primary}>{c.tryStep}</button>
        </>}
      </form>}
      {step === "trial" && <form onSubmit={checkTrial} noValidate className="space-y-3">
        <p data-testid={id("idea-summary")} className="whitespace-pre-wrap font-semibold">{context.idea}</p>
        {!hideAmounts && questionNext && <QuestionTrialCue locale={locale} next={questionNext} />}
        {textInput("trial", true)}
        {!hideAmounts && <details className="rounded-xl border border-borderSubtle px-3" data-testid={id("capacity-context")}>
          <summary className="min-h-[48px] cursor-pointer py-2 font-semibold" data-testid={id("capacity-open")}>{capacityCopy.entry}</summary>
          <div className="space-y-1 pb-3">
            <label htmlFor={id("capacity-note")} className="block font-semibold">{capacityCopy.prompt}</label>
            <p id={id("capacity-help")} className="text-sm text-inkMuted">{capacityCopy.help}</p>
            <textarea id={id("capacity-note")} data-testid={id("capacity-note")} rows={2} maxLength={operatingCapacityLimit}
              autoComplete="off" spellCheck={false} value={capacityNote} onChange={event => editCapacityNote(event.target.value)}
              className={shortInput + " min-h-[76px] py-2"} aria-invalid={!!capacityIssue || undefined}
              aria-describedby={id("capacity-help") + (capacityIssue ? " " + id("capacity-issue") : "")} />
            {capacityIssue && <p id={id("capacity-issue")} data-testid={id("capacity-issue")} data-reason={capacityIssue}
              role="alert" className="text-dangerInk">{c[capacityIssue]}</p>}
          </div>
        </details>}
        {textInput("unit")}
        {numberInput("qty", quantity, value => { setQuantity(value); clearCosts(); })}
        <div className="flex flex-wrap gap-2">
          <button type="submit" data-testid={id("next-review")} className={primary}>{reviewCopy.entry}</button>
          <button type="button" data-testid={id("next-customer")} onClick={openCustomer} className={action}>{fc.entry}</button>
          {!hideAmounts && questionNext === "writtenQuoteTerms" && <button type="button" data-testid={id("next-quote")}
            onClick={openGuidedQuote} className={action}>{writtenQuoteCopy[locale].entry}</button>}
          {!hideAmounts && <button type="button" data-testid={id("next-cost")} onClick={openEstimate} className={action}>{c.estimate}</button>}
          {hideAmounts && <p role="status">{c.masked}</p>}
          {!hideAmounts && <button type="button" data-testid={id("next-operating")} onClick={openOperating}
            className={action}>{operatingCopy.entry}</button>}
          <button type="button" onClick={() => editIdeaFrom("trial")} data-testid={id("edit-idea")} className={action}>{c.ideaBack}</button>
        </div>
      </form>}
      {step === "customer" && customerDraft && <CustomerPractice draft={customerDraft} locale={locale} allowDecision={!hideAmounts}
        onChange={next => setCustomerDraft(current => current === customerDraft ? next : current)} onBack={() => go("trial")} />}
      {step === "operating" && !hideAmounts && currentOperating &&
        <OperatingPlan draft={currentOperating} scope={operatingScope} locale={locale}
          onChange={setOperatingDraft} onBack={() => go("trial")} />}
      {review && <FounderPlanReview view={review} locale={locale} operatingStatus={latestOperating?.status ?? "notStarted"}
        onIdea={() => editIdeaFrom("review")} onTrial={() => go("trial")} onCustomer={openCustomer}
        onOperating={hideAmounts ? undefined : openOperating}
        onEstimate={hideAmounts ? undefined : openEstimate} onSkip={() => setCostProgress("skipped")} />}
      {step === "cost" && !hideAmounts && <form onSubmit={showEstimate} noValidate className="space-y-3">
        <p className="text-sm text-inkMuted">{c.assumption}</p>
        <p className="whitespace-pre-wrap" data-testid={id("trial-summary")}>{context.trial}</p>
        <p className="text-sm">{c.quantitySummary}: {quantity.text || c.unknown}{context.unit && <> · {context.unit}</>}</p>
        {numberInput("setup", setup, setSetup)}
        {numberInput("perUnit", perUnit, setPerUnit)}
        {addedCosts.map((line, index) => {
          const lineResult = estimate?.lines.find(row => row.id === line.id);
          const error = costIssue?.line === line.id ? costIssue : null;
          function costInput(field: CostField) {
            const invalid = error?.field === field;
            const help = field === "unit" && line.phase === "perTrialUnit";
            return <div className="space-y-1">
              <label className="block font-semibold" htmlFor={costId(line.id, field)}>
                {field === "item" ? c.costItem : field === "unit" ? c.costUnit : c.costAmount}
              </label>
              {help && <p className="text-sm text-inkMuted" id={costId(line.id, "unit-hint")}>{c.unitHint}</p>}
              <input id={costId(line.id, field)} data-testid={costId(line.id, field)} className={shortInput} type="text"
                inputMode={field === "amount" ? "decimal" : undefined} autoComplete="off" spellCheck={false}
                maxLength={field === "amount" ? 32 : addedCostLimits[field]}
                aria-invalid={invalid || undefined}
                aria-describedby={[help && costId(line.id, "unit-hint"), invalid && costId(line.id, field + "-error")].filter(Boolean).join(" ") || undefined}
                value={field === "amount" ? line.amount.text : line[field]}
                onChange={event => {
                  const value = event.target.value;
                  updateCost(line.id, field === "amount" ? { amount: { text: value, locale } } : { [field]: value });
                }} />
              {invalid && <p role="alert" id={costId(line.id, field + "-error")} className="text-dangerInk">{c[error.reason]}</p>}
            </div>;
          }
          return <fieldset key={line.id} className="min-w-0 space-y-2 rounded-xl border border-borderSubtle p-3"
            data-testid={costId(line.id, "row")}>
            <legend className="px-1 font-bold">{c.costRow} {new Intl.NumberFormat(locale).format(index + 1)}</legend>
            {costInput("item")}
            <div className="space-y-1">
              <label className="block font-semibold" htmlFor={costId(line.id, "phase")}>{c.costBasis}</label>
              <select id={costId(line.id, "phase")} data-testid={costId(line.id, "phase")} className={shortInput} value={line.phase}
                onChange={event => {
                  const phase = event.target.value === "perTrialUnit" ? "perTrialUnit" : "oneTime";
                  updateCost(line.id, { phase, unit: phase === "perTrialUnit" ? context.unit : "", amount: blankNumber(locale) });
                }}>
                <option value="oneTime">{c.oneTime}</option>
                <option value="perTrialUnit">{c.perTrialUnit}</option>
              </select>
            </div>
            {costInput("unit")}
            {costInput("amount")}
            {lineResult && <p className="text-sm" data-testid={costId(line.id, "result")}
              data-reason={lineResult.missing || undefined} data-paise={lineResult.paise ?? undefined}>
              {lineResult.paise === null ? c[lineResult.missing ?? "amountMissing"] : <>
                {line.phase === "perTrialUnit" && <>{c.costRowFor.replace("{n}", quantity.text)}: </>}
                {formatPaise(lineResult.paise, locale)}
              </>}
            </p>}
            <button type="button" className={action} data-testid={costId(line.id, "remove")}
              aria-label={c.removeCost + " " + (index + 1)} onClick={() => removeCost(line.id)}>{c.removeCost}</button>
          </fieldset>;
        })}
        <div className="flex flex-wrap gap-2">
          <button type="submit" data-testid={id("calculate")} className={primary}>{c.math}</button>
          <button ref={addCostButton} type="button" onClick={addCost} data-testid={id("add-cost")}
            className={action + " disabled:opacity-50"} disabled={addedCosts.length >= maxAddedCosts}
            aria-describedby={addedCosts.length >= maxAddedCosts ? id("cost-limit") : undefined}>{c.addCost}</button>
          <button type="button" onClick={leaveCost} data-testid={id("edit-trial")} className={action}>{c.trialBack}</button>
        </div>
        {addedCosts.length >= maxAddedCosts && <p id={id("cost-limit")} className="text-sm text-inkMuted">{c.costLimit}</p>}
        {estimate && <div ref={result} tabIndex={-1} className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3"
          data-testid={id("estimate-result")} data-status={estimate.totalPaise === null ? "unknown" : "complete"}>
          <dl className="space-y-2">
            {amount("setupSum", estimate.setupPaise, estimate.setupPartial)}
            {amount("trialSum", estimate.trialPaise, estimate.trialPartial)}
            {amount("total", estimate.totalPaise)}
          </dl>
          {estimate.totalPaise === null && <p className="mt-2 text-sm">{c.partial}</p>}
        </div>}
      </form>}
      {step === "cost" && !hideAmounts && <WrittenQuotePractice locale={locale} />}
      {step === "quote" && !hideAmounts && <div className="space-y-3" data-testid={id("quote-only")}>
        <WrittenQuoteEditor locale={locale} />
        <button type="button" data-testid={id("quote-only-back")} onClick={() => go("trial")} className={action}>{c.trialBack}</button>
      </div>}
      <div className="flex flex-wrap gap-2 pt-2">
        {step !== "start" && !visibleIdeaReplacement && <button type="button" data-testid={id("reset")} onClick={clear} className={action}>{c.reset}</button>}
        <button type="button" data-testid={id("exit")} onClick={() => { retireQuestionSample(); onExit(); }}
          className={action}>{c.exit}</button>
      </div>
    </section>
  );
}
