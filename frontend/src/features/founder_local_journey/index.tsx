import { useEffect, useLayoutEffect, useReducer, useRef, type ReactNode, type SyntheticEvent } from "react";
import { formatPaise, type CanvasLocale } from "../founder_canvas/model";
import { advanceJourney, activeFirstCycleAuthority, alternativeContext, alternativeStamp, canBeginCurrentPractice, canChooseNoSpendReview, canContinueCurrentPractice, canDeclineReview, canReviewNoNamedSkillObservation, canReviewSkillObservation, cashTimingStamp, currentSkillObservation, deliveryCheckScope, entryModes, hypotheses, sellerCheckScope, skillObservationStamp,
  currentDecisionBasis, currentPrivateTrialReview, currentTrialCostBasis, firstCycleDecision, firstCyclePaperOnly, firstCycleSalesSelected, firstCycleStamp, handoverOutcomes, journeyAllowsReceiptChoice, recoveryCauses, recoveryContext, recoveryStamp, resourceAvailabilities, resourceNeedsCheck, type RecoveryAction,
  type Action, type JourneyState, type AlternativeAction, type BuyerAction, type CaseAction, type CashChoice, type Choice, type CostTerms, type Issue,
  type NumericField, type Payment, type SkillObservationAction, type TextField, type TimingAction, usesFirstCycle } from "./model";
import { caseTextLimits, placeRoles, sellingChannels, type PlaceRole } from "./case-packet";
import { alternativeCopy, buyerCopy, journeyCopy, placeCopy, scenarioCopy, timingCopy } from "./copy";
import { ReceiptCashTiming } from "./receipt-cash-timing";
import { ReceiptSmallerBatch } from "./receipt-smaller-batch";
import { BuyerBasisCheck, BuyerBasisPanel } from "./buyer-basis-panel";
import { SellerEvidenceCheck } from "./seller-evidence-check";
import { DeliveryAreaCheck } from "./delivery-area-check";
import { handoverRecoveryCopy } from "./handover-recovery-copy";
import { resourceReadinessCopy } from "./resource-readiness-copy";
import { hideAmountsCopy } from "./hide-amounts-copy";
import { sellingChannelCopy } from "./selling-channel-copy";
import { deterministicTrialRationale } from "./private-trial-rationale";
import { privateTrialCopy } from "./private-trial-rationale-copy";
import { DecisionBasisReadout } from "./decision-basis-view";
import { skillObservationCopy } from "./skill-observation-copy";
import { openingLineCopy } from "./opening-line-copy";
import { advanceJourneyLanguage, mustConfirmLanguageSwitch, openJourneyLanguage } from "./language-switch";
import { languageSwitchCopy } from "./language-switch-copy";
import { ReviewedPurchaseLine } from "./reviewed-purchase-line";
import { cycleEstimateCopy, firstCycleDecisionCopy } from "./first-cycle-copy";
import { firstCycleSourceIsCurrent } from "./first-cycle-estimate";
import { currentProcurementQuoteReader } from "./procurement-quote-port";
import { cycleSalesCopy } from "./first-cycle-sales-view";

const name = (field: string) => "local-founder-" + field;
const btn = "min-h-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2 text-left font-semibold break-words";
const input = "w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 min-h-[48px] text-base";
const primary = btn + " bg-primarySoft border-primary";
const locales: readonly CanvasLocale[] = ["te", "hi", "en"];
const languageNames: Readonly<Record<CanvasLocale, string>> = { te: "తెలుగు", hi: "हिन्दी", en: "English" };
const allTerms: readonly CostTerms[] = ["partial", "complete", "noOther"];
const cashOptions: readonly CashChoice[] = ["unknown", "estimate", "noSpend"];
const nonOperatorHandovers = handoverOutcomes.filter(value => value !== "buyerCancelled");
const payments: readonly Payment[] = ["cash", "digital", "partial", "unpaid", "unknown"];
const choices: readonly Choice[] = ["try", "revise", "decline", "notYet", "pause", "keepRunning"];
const numeralLocale: Record<CanvasLocale, string> = { en: "en-IN", hi: "hi-IN-u-nu-deva", te: "te-IN-u-nu-telu" };

export default function FounderLocalJourney({ initialLocale, onExit }: {
  initialLocale?: CanvasLocale; onExit: () => void;
}) {
  const [frame, dispatch] = useReducer(advanceJourneyLanguage, initialLocale ?? "te", openJourneyLanguage);
  const { locale, journey: state, requestedLocale } = frame;
  const languageChange = languageSwitchCopy[locale];
  const c = journeyCopy[locale], rc = handoverRecoveryCopy[locale], resources = resourceReadinessCopy[locale];
  const sc = scenarioCopy[locale], pc = placeCopy[locale], tc = timingCopy[locale], ac = alternativeCopy[locale], bc = buyerCopy[locale];
  const count = (value: number, unit: string) => new Intl.NumberFormat(numeralLocale[locale]).format(value) + " · " + unit;
  const privacy = hideAmountsCopy[locale], channels = sellingChannelCopy[locale];
  // A retired render cannot be allowed to do something outside the reducer.
  // Publish both leases only on commit, including after Hide/reveal.
  const commandRender = {};
  const committedCommandRender = useRef<object | null>(null);
  const openingCommandRender = useRef<object | null>(null);
  const queuedJourney = useRef<JourneyState | null>(null);
  const queuedLanguageDecision = useRef(false);
  const stayInLanguage = useRef<HTMLButtonElement>(null);
  const languageButtons = useRef<Partial<Record<CanvasLocale, HTMLButtonElement | null>>>({});
  useLayoutEffect(() => {
    committedCommandRender.current = commandRender;
    queuedJourney.current = null;
    queuedLanguageDecision.current = false;
    openingCommandRender.current = state.stage === "mode" && !state.amountsHidden ? commandRender : null;
    return () => {
      committedCommandRender.current = null;
      openingCommandRender.current = null;
    };
  }, [commandRender, state.stage, state.amountsHidden]);
  function send(next: Action) {
    if (next.type === "beginPractice" || next.type === "reviewResult" ||
        next.type === "choice" && (next.value === "try" || next.value === "keepRunning")) {
      if (committedCommandRender.current !== commandRender) return;
      const live = queuedJourney.current ?? state;
      const authority = activeFirstCycleAuthority(live);
      if (authority?.grade === "fitsThisCycle" && next.caseRevision === live.revision &&
          next.outcomeRevision === live.outcomeRevision && next.estimateRevision === live.firstCycle?.revision &&
          !firstCycleSourceIsCurrent(authority, currentProcurementQuoteReader)) {
        send({ type: "expireFirstCycle", firstCycleStamp: firstCycleStamp(live), authority });
        return;
      }
    }
    const stamped = { ...next, displayRevision: state.displayRevision };
    if (next.type === "mode" || next.type === "editOpeningLine" ||
        next.type === "skipOpeningLine" || next.type === "confirmOpeningMode") {
      if (openingCommandRender.current !== commandRender || committedCommandRender.current !== commandRender) return;
      const accepted = advanceJourney(state, stamped);
      if (accepted === state) return;
      // The first accepted opening change owns this batch's exact draft.
      // A stale second command cannot consume the independent lifecycle lease.
      openingCommandRender.current = null;
      if (accepted.stage === "offer") committedCommandRender.current = null;
    }
    // Track accepted work synchronously: a retained language button must not
    // clear newer work queued earlier in the same batch or consume its lease.
    const basis = queuedJourney.current ?? state;
    const nextJourney = advanceJourney(basis, stamped);
    if (nextJourney !== basis) queuedJourney.current = nextJourney;
    dispatch({ type: "journey", action: stamped });
  }
  function clearFromCurrentRender() {
    if (committedCommandRender.current !== commandRender) return false;
    committedCommandRender.current = null;
    send({ type: "clear" });
    return true;
  }
  function selectLanguage(language: CanvasLocale) {
    if (committedCommandRender.current !== commandRender || queuedJourney.current || queuedLanguageDecision.current ||
        language === locale || language === requestedLocale) return;
    queuedLanguageDecision.current = true;
    if (!mustConfirmLanguageSwitch(state)) committedCommandRender.current = null;
    dispatch({ type: "selectLanguage", basis: frame, locale: language });
  }
  function answerLanguage(confirm: boolean) {
    if (committedCommandRender.current !== commandRender || queuedJourney.current || queuedLanguageDecision.current ||
        requestedLocale === null) return;
    queuedLanguageDecision.current = true;
    if (confirm) committedCommandRender.current = null;
    dispatch({ type: "answerLanguage", basis: frame, confirm });
    if (!confirm) languageButtons.current[requestedLocale]?.focus();
  }
  function continuedEditing(event: SyntheticEvent<HTMLElement>) {
    if (requestedLocale === null || committedCommandRender.current !== commandRender || queuedLanguageDecision.current ||
        !(event.target instanceof Element) || event.target.closest("[data-language-control]") ||
        event.type === "click" && !event.target.closest("button, input, textarea, select, label, summary")) return;
    // Some nested practice fields are owned by the mounted child, not the
    // Journey reducer. A new real editing gesture also withdraws consent.
    queuedLanguageDecision.current = true;
    dispatch({ type: "answerLanguage", basis: frame, confirm: false });
  }
  function toggleAmounts() {
    if (committedCommandRender.current !== commandRender) return;
    // Retire pre-Hide handlers immediately, even before React commits the mask.
    if (!state.amountsHidden) committedCommandRender.current = null;
    send({ type: state.amountsHidden ? "reviewAndShowAmounts" : "hideAmounts" });
  }
  const heading = useRef<HTMLHeadingElement>(null);
  const receiptSummary = useRef<HTMLDivElement>(null);
  const offerField = useRef<HTMLTextAreaElement>(null);
  const placesDisclosure = useRef<HTMLDetailsElement>(null);
  const dayField = useRef<HTMLInputElement>(null);
  const placeLabels: Record<PlaceRole,string> = { work: c.work, sell: c.sell, source: pc.sourcing, deliver: pc.delivery };
  const current = (action: CaseAction): Action => ({ ...action, caseRevision: state.revision,
    outcomeRevision: state.outcomeRevision, estimateRevision: state.firstCycle?.revision });
  const buyerAction = (action: BuyerAction) => send(current(action));
  const { activityRevision, sellRevision, offerRevision } = state.buyerDependencies;
  const timingAction = (action: TimingAction) => send({ ...action, timingStamp: cashTimingStamp(state) });
  const skillAction = (action: SkillObservationAction): Action => ({ ...action, skillObservationStamp: skillObservationStamp(state) });
  const timingResult = state.receiptTiming?.result;
  const smaller = alternativeContext(state);
  const canRecover = recoveryContext(state) !== null;
  const recoveryAction = (action: RecoveryAction): Action => ({ ...action, recoveryStamp: recoveryStamp(state) });
  const sellerScope = sellerCheckScope(state);
  const deliveryScope = deliveryCheckScope(state);
  const smallerAction = (action: AlternativeAction) => send({ ...action, alternativeStamp: alternativeStamp(state) });
  const nextBatchShort = timingResult?.state === "reviewed" && timingResult.shortfallPaise > 0;
  const holdForCash = nextBatchShort || state.timingReviewRequired;
  const cycle = firstCycleDecision(state), cycleCopy = firstCycleDecisionCopy[locale], salesCopy = cycleSalesCopy[locale];
  const salesSelected = firstCycleSalesSelected(state);
  const itemized = usesFirstCycle(state), paperOnly = firstCyclePaperOnly(state);
  const cycleHold = cycle !== null && cycle !== "fitsThisCycle" && state.receipt?.reason !== "buyerCancelled";
  const cycleNote = cycle === "reviewRequired" ? salesSelected ? salesCopy.reviewRequired : cycleCopy.reviewRequired
    : cycle === "incomplete" ? cycleCopy.incomplete : cycle === null ? null
    : cycle === "fullCannotCover" || cycle === "paidUnitsShort" || cycle === "salesUnknown" ? salesCopy[cycle]
    : cycle === "fitsThisCycle" && salesSelected ? salesCopy.conditionalFit : cycleEstimateCopy[locale].next[cycle];
  useLayoutEffect(() => { heading.current?.focus(); }, [state.stage, locale]);
  useLayoutEffect(() => { if (requestedLocale !== null) stayInLanguage.current?.focus(); }, [requestedLocale]);
  useLayoutEffect(() => {
    if (state.issue === "offer") offerField.current?.focus();
    if (state.issue === "asOf" && placesDisclosure.current) {
      placesDisclosure.current.open = true;
      dayField.current?.focus();
    }
    if (state.issueField) document.getElementById(name(state.issueField))?.focus();
  }, [state.issue, state.issueField]);
  useEffect(() => {
    const clear = () => { committedCommandRender.current = null; dispatch({ type: "journey", action: { type: "clear" } }); };
    const hidden = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("pagehide", clear);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", clear);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);

  const errorCopy: Record<Issue,string> = {
    wording: c.wordingError, offer: c.offerError, amount: c.amountError,
    count: sc.shortCount, minutes: sc.shortTime, asOf: pc.dateError,
    chooseHandover: c.handoverError, choosePayment: c.paymentError,
  };
  function action(test: string, label: string, next: Action, pressed?: boolean, main = false) {
    return <button key={test} type="button" className={main ? primary : btn} data-testid={name(test)}
      aria-pressed={pressed} onClick={() => {
        if (next.type === "clear") { clearFromCurrentRender(); return; }
        if ((next.type === "handover" || next.type === "payment" || next.type === "reviewResult" || next.type === "choice" || next.type === "editOffer") &&
            committedCommandRender.current !== commandRender) return;
        send(next);
      }}>{label}</button>;
  }
  function field(which: Exclude<TextField, PlaceRole>, label: string) {
    const change = (value: string) => send(current({ type: "text", field: which, value }));
    const area = which === "skill" || which === "offer";
    return <div className="space-y-1">
      <label className="block font-semibold" htmlFor={name(which)}>{label}</label>
      {area ? <textarea className={input + " min-h-[76px]"} rows={2} maxLength={caseTextLimits[which]}
        id={name(which)} data-testid={name(which)} ref={which === "offer" ? offerField : undefined}
        aria-invalid={which === "offer" && state.issue === "offer" || undefined}
        autoComplete="off" spellCheck={false} value={state.fields[which]} onChange={event => change(event.currentTarget.value)} />
        : <input className={input} type="text" maxLength={caseTextLimits[which]} id={name(which)} data-testid={name(which)}
          autoComplete="off" spellCheck={false} value={state.fields[which]} onChange={event => change(event.currentTarget.value)} />}
    </div>;
  }
  function placeField(role: PlaceRole) {
    const value = state.places[role];
    return <div className="space-y-1">
      {value.state === "notApplicable"
        ? <p><strong>{placeLabels[role]}:</strong> {pc.notApplicable}</p>
        : <>
          <label className="block font-semibold" htmlFor={name(role)}>{placeLabels[role]}</label>
          <input className={input} type="text" maxLength={caseTextLimits[role]} id={name(role)} data-testid={name(role)}
            autoComplete="off" spellCheck={false} value={value.state === "founderStated" ? value.label : ""}
            onChange={event => send(current({ type: "text", field: role, value: event.currentTarget.value }))} />
        </>}
      {value.state === "notApplicable"
        ? action(role + "-reset", pc.addPlace, current({ type: "placeState", role, value: "unknown" }))
        : action(role + "-not-applicable", pc.notApplicable, current({ type: "placeState", role, value: "notApplicable" }))}
    </div>;
  }
  function numeric(which: NumericField, decimal = false) {
    return <div className="w-full min-w-0 space-y-1">
      <label className="block font-semibold" htmlFor={name(which)}>{sc.fields[which]}</label>
      <input className={input} type="text" inputMode={decimal ? "decimal" : "numeric"} maxLength={10}
        id={name(which)} data-testid={name(which)} aria-invalid={state.issueField === which || undefined}
        autoComplete="off" spellCheck={false} value={state.numbers[which]?.text ?? ""}
        onChange={event => send(current({ type: "number", field: which, value: { text: event.currentTarget.value, locale } }))} />
    </div>;
  }
  function group(label: string, content: ReactNode) {
    return <fieldset className="min-w-0 space-y-2">
      <legend className="font-semibold">{label}</legend><div className="flex flex-wrap gap-2">{content}</div>
    </fieldset>;
  }
  function planSummary() {
    const plan = state.plan;
    if (!plan) return null;
    const { packet } = plan;
    const trialCost = currentTrialCostBasis(state);
    const channel = packet.sellingChannel?.state === "founderStated" ? packet.sellingChannel.channel : packet.sellingChannel?.state;
    return <div className="space-y-2 rounded-xl border border-borderSubtle p-3" data-testid={name("accepted")}
      data-case-version={packet.version} data-case-revision={packet.caseRevision} data-intent={packet.intent} data-evidence={packet.evidence}>
      <p><strong>{c.youSaid}:</strong>{" "}<span className="whitespace-pre-wrap break-words" data-testid={name("authored-offer")}>{packet.offer}</span></p>
      <details className="space-y-2" data-testid={name("reviewed-scope")}>
        <summary className="min-h-[44px] cursor-pointer font-semibold">{pc.summary}</summary>
        {placeRoles.map(role => {
          const place = packet.places[role];
          return <p key={role} data-testid={name("reviewed-" + role)} data-status={place.state}>
            <strong>{placeLabels[role]}:</strong>{" "}{place.state === "founderStated" ? place.label
              : place.state === "notApplicable" ? pc.notApplicable : pc.unknown}
          </p>;
        })}
        <p data-testid={name("reviewed-day")} data-status={packet.asOf.state}><strong>{pc.asOf}:</strong>{" "}
          {packet.asOf.state === "founderStated" ? packet.asOf.localDay : pc.unknown}</p>
      </details>
      {channel && <div className="space-y-1" data-testid={name("reviewed-selling-channel")}>
        <p><strong>{channels.reviewed}:</strong> {channels.choices[channel]}</p>
        {state.stage === "review" && <p className="text-sm" data-testid={name("selling-channel-next")}>{channels.next[channel]}</p>}
      </div>}
      <p data-testid={name("accepted-quantity")}>{packet.requested.state === "unknown" ? sc.quantityUnknown
        : <><strong>{sc.quantity}:</strong> {count(packet.requested.count, packet.requested.unit)}</>}</p>
      {plan.resource !== null && <p data-testid={name("reviewed-resource")} data-status={plan.resource}>
        <strong>{resources.summary}:</strong> {resources.reported[plan.resource]}
      </p>}
      <p data-testid={name("accepted-capacity")} data-capacity={plan.capacity ?? "unknown"}>{plan.capacity === null ? sc.capacityUnknown
        : <><strong>{sc.capacity}:</strong> {count(plan.capacity, packet.requested.unit ?? "")}</>}</p>
      {itemized && <p className="text-sm" data-testid={name("earlier-cash-basis")}>{cycleCopy.earlier}</p>}
      <p data-testid={name("scenario-cash")} data-cash-state={plan.cash.state}>
        {plan.cash.state === "assumption" ? <><strong>{plan.cash.reason === "founderConfirmedExactSmallerLot" ? ac.exactLot : c.assumption}:</strong> {formatPaise(plan.cash.paise, locale)}</>
          : plan.cash.state === "noSpend" ? c.noSpendCash : plan.cash.reason === "scopeNotKnown" ? c.scopeUnknown
          : plan.cash.reason === "incompleteTerms" ? sc.incomplete : c.cashUnknown}
      </p>
      {plan.cash.state === "assumption" && (plan.cash.shortfall === null || plan.cash.businessCash === null
        ? <p data-testid={name("cash-availability-unknown")}>{sc.availableUnknown}</p>
        : <>
          <p><strong>{sc.businessCash}:</strong> {formatPaise(plan.cash.businessCash, locale)}</p>
          <p data-testid={name("shortfall")}><strong>{sc.shortfall}:</strong> {formatPaise(plan.cash.shortfall, locale)}</p>
        </>)}
      {trialCost && <ReviewedPurchaseLine key={trialCost.caseRevision + ":" + trialCost.displayRevision}
        locale={locale} basis={trialCost} isCurrent={() => committedCommandRender.current === commandRender && !queuedJourney.current}
        cycleSelected={itemized} reviewCurrent={activeFirstCycleAuthority(state) !== null}
        estimateRevision={firstCycleStamp(state).estimateRevision}
        onCycleReview={authority => send({ type: "reviewFirstCycle", firstCycleStamp: firstCycleStamp(state), authority })}
        outputUnit={packet.requested.state === "founderStated" ? packet.requested.unit : null}
        salesSelected={salesSelected}
        onSelectSales={() => send({ type: "selectFirstCycleSales", firstCycleStamp: firstCycleStamp(state), authority: null })}
        onNoSpend={!itemized && canChooseNoSpendReview(state) ? () => send(current({ type: "switchToNoSpend" })) : undefined} />}
      {itemized ? <p role="status" data-testid={name("cycle-authority")} data-status={cycle}>{cycleNote}</p>
        : <p data-testid={name("constraint")} data-binding={plan.binding}>{plan.smallerPracticeDay
          ? <><strong>{ac.datedPractice}:</strong> {plan.smallerPracticeDay}</>
          : plan.binding === "unknown" && resourceNeedsCheck(plan.resource) ? resources.figuresUnknown : sc.binding[plan.binding]}</p>}
    </div>;
  }
  const observation = currentSkillObservation(state), observationCopy = skillObservationCopy[locale];
  const entry = openingLineCopy[locale];
  const stageTitle = {
    adult: c.title, mode: c.modeTitle, offer: c.offer, observation: observationCopy.title, review: c.review, practice: c.handover, receipt: c.receipt,
  }[state.stage];
  const showOptions = hypotheses(state);
  const basis = currentDecisionBasis(state);
  const trialReview = currentPrivateTrialReview(state);
  const rationale = trialReview ? deterministicTrialRationale(trialReview) : null;
  const why = privateTrialCopy[locale];
  const isOfflineOnly = state.audience === "offlineOnly";

  return <main lang={locale} data-testid={name("route")} onClickCapture={continuedEditing}
    onChangeCapture={continuedEditing} onSubmitCapture={continuedEditing}
    className="mx-auto min-w-0 max-w-2xl space-y-4 break-words rounded-2xl border border-borderSubtle bg-canvas p-4 text-ink sm:p-6">
    <div className="flex flex-wrap gap-2" data-language-control="">
      {locales.map(language => <button key={language} type="button" className={btn} aria-pressed={locale === language}
        ref={button => { languageButtons.current[language] = button; }} data-testid={name("language-" + language)}
        lang={language} onClick={() => selectLanguage(language)}>{languageNames[language]}</button>)}
    </div>
    {requestedLocale !== null && <section className="space-y-2 rounded-xl border border-borderStrong p-3"
      role="group" aria-labelledby={name("language-switch-title")} aria-describedby={name("language-switch-notice")}
      data-testid={name("language-switch")} data-language-control="">
      <h2 id={name("language-switch-title")} className="font-bold">{languageChange.title}</h2>
      <p>{languageChange.target} <span lang={requestedLocale}>{languageNames[requestedLocale]}</span></p>
      <p id={name("language-switch-notice")}>{languageChange.notice}</p>
      <div className="flex flex-wrap gap-2">
        <button ref={stayInLanguage} type="button" className={primary} data-testid={name("language-switch-stay")}
          onClick={() => answerLanguage(false)}>{languageChange.stay}</button>
        <button type="button" className={btn} data-testid={name("language-switch-clear")}
          onClick={() => answerLanguage(true)}>{languageChange.clear}</button>
      </div>
    </section>}
    <h1 ref={heading} tabIndex={-1} className="text-xl font-extrabold outline-offset-4">{state.amountsHidden ? privacy.hidden : stageTitle}</h1>
    <p className="text-sm text-inkMuted">{c.privatePractice}</p>
    {state.audience === "adultPractice" && <button type="button" className={btn} data-testid={name("amounts-visibility")}
      aria-describedby={name("amounts-scope")}
      onClick={toggleAmounts}>
      {state.amountsHidden ? privacy.reviewShow : privacy.hide}
    </button>}
    {state.audience === "adultPractice" && <p id={name("amounts-scope")} role="status" className="text-sm text-inkMuted">
      {state.amountsHidden ? privacy.paused : privacy.scope}
    </p>}
    {state.amountsHidden ? <>
      {state.receipt?.handover && <p data-testid={name("masked-outcome")}>
        <strong>{privacy.priorPractice}:</strong> {c.handovers[state.receipt.handover]}
        {state.receipt.payment && <> · {c.payments[state.receipt.payment]}</>}
      </p>}
    </> : <>
    {state.stage === "adult" && (isOfflineOnly
      ? <p role="status" data-testid={name("offline-only")}>{c.offlineOnly}</p>
      : <div className="flex flex-wrap gap-2">
        {action("adult", c.adult, { type: "adult" }, undefined, true)}
        {action("not-adult", c.no, { type: "notAdult" })}
      </div>)}
    {state.stage === "mode" && <section className="space-y-3">
      <div className="space-y-1">
        <label htmlFor={name("opening-line")} className="block font-semibold">{entry.label}</label>
        <p id={name("opening-line-help")} className="text-sm text-inkMuted">{entry.help}</p>
        <textarea id={name("opening-line")} data-testid={name("opening-line")} className={input + " min-h-[76px]"} rows={2}
          maxLength={caseTextLimits.offer} autoComplete="off" spellCheck={false}
          aria-describedby={name("opening-line-help")} aria-invalid={state.openingLine.issue || undefined}
          value={state.openingLine.text} onChange={event => send(current({ type: "editOpeningLine", value: event.currentTarget.value }))} />
        {state.openingLine.issue && <p role="alert" data-testid={name("opening-line-issue")}>{entry.issue}</p>}
      </div>
      {group(entry.choose, entryModes.map(mode => action("mode-" + mode, c.modes[mode], current({ type: "mode", mode }),
        state.openingLine.text ? state.openingLine.selected === mode : undefined)))}
      {(state.openingLine.text || state.openingLine.issue) && <div className="flex flex-wrap gap-2">
        {state.openingLine.selected && action("opening-line-continue", entry.next, current({ type: "confirmOpeningMode" }), undefined, true)}
        {action("opening-line-skip", entry.skip, current({ type: "skipOpeningLine" }))}
      </div>}
    </section>}
    {state.stage === "offer" && <form noValidate className="space-y-4" onSubmit={event => { event.preventDefault(); send(current({ type: "checkOffer" })); }}>
      {state.mode === "discover" && <>
        {canReviewNoNamedSkillObservation(state) && action("no-skill-observation-open", observationCopy.noSkillOpen,
          skillAction({ type: "reviewNoNamedSkillObservation" }))}
        {field("skill", c.skill)}
        {showOptions.length > 0 && <div className="space-y-2" data-testid={name("hypotheses")}>
          <p className="whitespace-pre-wrap">{c.youSaid}: <span>{state.fields.skill}</span></p>
          <div className="flex flex-wrap gap-2">
            {showOptions.map(value => action("hypothesis-" + value, c.options[value], current({ type: "hypothesis", value }), state.chosenHypothesis === value))}
            {action("hypothesis-none", c.noIdea, current({ type: "hypothesis", value: "none" }), state.chosenHypothesis === "none")}
          </div>
          {state.chosenHypothesis === "none" && <p role="status">{c.rejected}</p>}
        </div>}
        {canReviewSkillObservation(state) && action("skill-observation-open", observationCopy.open,
          skillAction({ type: "reviewSkillObservation" }))}
      </>}
      {field("offer", c.offer)}
      {state.buyerBasis
        ? <BuyerBasisPanel key={[activityRevision, sellRevision, offerRevision].join(":")} locale={locale}
            basis={state.buyerBasis} check={state.buyerCheck} onAction={buyerAction} />
        : <button type="button" className={btn} data-testid={name("buyer-open")} aria-expanded={false}
            onClick={() => buyerAction({ type: "openBuyer" })}>{bc.title}</button>}
      <fieldset className="space-y-2 rounded-xl border border-borderSubtle p-3">
        <legend className="font-semibold">{sc.size}</legend>
        <p className="text-sm">{sc.sizeHelp}</p>
        {field("unit", sc.unit)}
        {numeric("quantity")}{numeric("availableMinutes")}{numeric("minutesPerUnit")}
      </fieldset>
      <details className="space-y-3 rounded-xl border border-borderSubtle p-3" ref={placesDisclosure} data-testid={name("scope")}>
        <summary className="min-h-[44px] cursor-pointer font-semibold">{channels.scope}</summary>
        <p className="text-sm">{pc.scopeHelp}</p>
        {placeRoles.map(role => <div key={role}>{placeField(role)}</div>)}
        <p className="text-sm">{channels.help}</p>
        {group(channels.prompt, <>
          {sellingChannels.map(value => action("selling-channel-" + value, channels.choices[value],
            current({ type: "sellingChannel", value }), state.sellingChannel === value))}
          {action("selling-channel-skip", channels.skip, current({ type: "sellingChannel", value: null }))}
        </>)}
        <div className="space-y-1">
          <label className="block font-semibold" htmlFor={name("asOf")}>{pc.asOf}</label>
          <input className={input} type="date" id={name("asOf")} data-testid={name("asOf")} autoComplete="off"
            ref={dayField} aria-invalid={state.issue === "asOf" || undefined} value={state.asOf}
            onChange={event => send(current({ type: "asOf", value: event.currentTarget.value }))} />
        </div>
      </details>
      <details className="space-y-2 rounded-xl border border-borderSubtle p-3" data-testid={name("resource-section")}>
        <summary className="min-h-[48px] cursor-pointer font-semibold">{resources.entry}</summary>
        <p className="text-sm text-inkMuted">{resources.help}</p>
        {group(resources.prompt, resourceAvailabilities.map(value => action("resource-" + value, resources.choices[value],
          current({ type: "resource", value }), state.resource === value)))}
        {action("resource-skip", resources.skip, current({ type: "resource", value: null }))}
      </details>
      {group(c.cash, cashOptions.map(value => action("cash-" + value, c.choices[value], current({ type: "cash", value }), state.cashChoice === value)))}
      {state.cashChoice === "estimate" && <div className="space-y-2 rounded-xl border border-borderSubtle p-3">
        <p className="text-sm">{sc.moneyHelp}</p>
        {numeric("unitCost", true)}
        {group(sc.terms, allTerms.map(value => action("terms-" + value, sc.costTerms[value], current({ type: "terms", value }), state.costTerms === value)))}
        {state.costTerms !== "noOther" && numeric("fixedCost", true)}
        {numeric("businessCash", true)}
        {state.costTerms === "partial" && <p className="text-sm">{sc.afterReduce}</p>}
      </div>}
      <button type="submit" className={primary} data-testid={name("review-offer")}>{c.check}</button>
    </form>}
    {observation && <section className="space-y-3 rounded-xl border border-borderSubtle p-4"
      aria-label={observationCopy.title} data-testid={name("skill-observation")} data-status={observation.paused ? "paused" : "reviewed"}>
      {observation.basis !== "noNamedSkill" && <p><strong>{observationCopy.skill}:</strong>{" "}
        <span className="whitespace-pre-wrap break-words" data-testid={name("skill-observation-words")}>{state.fields.skill}</span></p>}
      {observation.paused ? <p role="status">{observationCopy.paused}</p> : <>
        <p className="text-sm">{observationCopy.boundary}</p>
        <p data-testid={name("skill-observation-basis")}>{observationCopy.basis[observation.basis]}</p>
        <p data-testid={name("skill-observation-step")}>{observationCopy.steps[observation.basis]}</p>
      </>}
      <div className="flex flex-wrap gap-2">
        {!observation.paused && action("skill-observation-pause", observationCopy.pause, skillAction({ type: "pauseSkillObservation" }))}
        {observation.basis === "noNamedSkill"
          ? action("no-skill-observation-back", observationCopy.back, skillAction({ type: "backToDiscovery" }))
          : action("skill-observation-author", observationCopy.author, skillAction({ type: "authorOwnOffer" }))}
      </div>
    </section>}
    {state.stage === "review" && state.plan && <>
      {planSummary()}
      {state.buyerCheck?.scope.caseRevision === state.plan.packet.caseRevision &&
        <BuyerBasisCheck locale={locale} reviewed={state.buyerCheck} />}
      {trialReview && rationale && <details className="space-y-2 rounded-xl border border-borderSubtle p-3"
        key={trialReview.scope.caseRevision + ":" + trialReview.scope.displayRevision} data-testid={name("private-trial-rationale")}>
        <summary className="flex min-h-[48px] cursor-pointer items-center font-semibold">{why.open}</summary>
        <p data-testid={name("private-trial-reason")}>{why.reasons[rationale.reason]}</p>
        <p data-testid={name("private-trial-next")}>{why.steps[rationale.next]}</p>
        <p className="text-sm text-inkMuted">{why.boundary}</p>
      </details>}
      {basis?.phase === "review" ? <DecisionBasisReadout basis={basis} locale={locale} />
        : <p className="text-sm">{c.noVerifiedFacts}</p>}
      {resourceNeedsCheck(state.plan.resource) && <p className="rounded-xl bg-surfaceSubtle p-3"
        data-testid={name("resource-next")} role="status">
        {state.plan.resource === "unavailable" ? resources.unavailableNext : resources.unsureNext}
      </p>}
      {sellerScope && <SellerEvidenceCheck locale={locale} scope={sellerScope} open={state.sellerCheck.open}
        canChooseNoSpend={!itemized && canChooseNoSpendReview(state)}
        onAction={type => send(current({ type, epoch: state.sellerCheck.epoch }))} />}
      {(deliveryScope === "founderStated" || deliveryScope === "unknown") &&
        <DeliveryAreaCheck locale={locale} scope={deliveryScope} open={state.deliveryCheck.open}
          onAction={type => {
            if (committedCommandRender.current === commandRender)
              send(current({ type, epoch: state.deliveryCheck.epoch }));
          }} />}
      <div className="flex flex-wrap gap-2">
        {!itemized && state.plan.reducedQuantity !== null && !resourceNeedsCheck(state.plan.resource) && action("reduce", sc.reduce + ": " + count(state.plan.reducedQuantity, state.plan.packet.requested.unit ?? ""),
          current({ type: "reduce" }), undefined, true)}
        {canBeginCurrentPractice(state) && action("begin-practice", paperOnly ? cycleCopy.startPaper : c.start,
          current({ type: "beginPractice" }), undefined, true)}
        {canChooseNoSpendReview(state) && (itemized || !state.sellerCheck.open) &&
          action("no-spend", itemized ? cycleCopy.switchToPaper : sc.noSpend, current({ type: "switchToNoSpend" }))}
        {!itemized && canDeclineReview(state.plan) && action("decline-review", sc.decline, current({ type: "declineReview" }))}
        {action("edit", itemized ? cycleCopy.revise : c.edit, current({ type: "editOffer" }))}
      </div>
    </>}
    {state.stage === "practice" && <>
      {planSummary()}
      {paperOnly ? <>
        <p role="status" data-testid={name("cycle-paper-step")}>{state.firstCyclePaperPaused ? cycleCopy.paperPaused : cycleCopy.paperStep}</p>
        {!state.firstCyclePaperPaused && action("cycle-paper-pause", c.decisions.pause, current({ type: "pauseFirstCyclePaper" }))}
      </> : canContinueCurrentPractice(state) && <>
        <p>{c.practice}</p>
        {state.retryCue && <p className="rounded-xl bg-surfaceSubtle p-3" data-testid={name("recovery-practice")}>
          <strong>{rc.practice}</strong> {rc.steps[state.retryCue]}
        </p>}
        {group(c.handover, (state.mode === "operate" ? handoverOutcomes : nonOperatorHandovers).map(value =>
          action("handover-" + value, c.handovers[value], current({ type: "handover", value }), state.handover === value)))}
        {state.handover === "handedOver" && group(c.payment,
          payments.map(value => action("payment-" + value, c.payments[value], current({ type: "payment", value }), state.payment === value)))}
      </>}
      <div className="flex flex-wrap gap-2">
        {canContinueCurrentPractice(state) && action("next-receipt", c.result, current({ type: "reviewResult" }), undefined, true)}
        {action("edit", itemized ? cycleCopy.revise : c.edit, current({ type: "editOffer" }))}
      </div>
    </>}
    {state.stage === "receipt" && state.receipt && <>
      {state.receipt.reason !== "buyerCancelled" && planSummary()}
      <div ref={receiptSummary} tabIndex={-1} className="space-y-2" data-testid={name("receipt")} data-case-revision={state.receipt.caseRevision}
        data-outcome-revision={state.receipt.outcomeRevision}
        data-reason={cycleHold ? "firstCycleReviewRequired" : state.timingReviewRequired ? "cashTimingReviewRequired" : nextBatchShort ? "nextBatchCashShort" : state.receipt.reason}
        data-suggested={holdForCash || cycleHold ? "revise" : state.receipt.suggested} data-chosen={state.receipt.chosen ?? undefined}>
        <p className="font-semibold">{c.decisions[holdForCash || cycleHold ? "revise" : state.receipt.suggested]}</p>
        <p><strong>{c.binding}:</strong> {cycleHold ? cycleNote : state.timingReviewRequired ? privacy.cashRecheck : nextBatchShort ? tc.shorter : c.reasons[state.receipt.reason]}</p>
        <p data-testid={name("rehearsal-outcome")}>{state.receipt.handover
          ? <>{c.handovers[state.receipt.handover]}{state.receipt.payment && <> · {c.payments[state.receipt.payment]}</>}</>
          : sc.noHandover}</p>
        <p><strong>{c.next}:</strong> {cycleHold ? cycleCopy.revise : state.timingReviewRequired ? privacy.cashNext
          : c.steps[nextBatchShort ? "smallerOrPause" : state.receipt.next]}</p>
      </div>
      {basis?.phase === "receipt" && <DecisionBasisReadout basis={basis} locale={locale} />}
      <div className="flex flex-wrap gap-2">
        {choices.filter(value => journeyAllowsReceiptChoice(state, value))
          .map(value => action("choose-" + value, c.decisions[value], current({ type: "choice", value }), state.receipt?.chosen === value))}
      </div>
      {state.receipt.chosen && <p role="status">{c.decisions[state.receipt.chosen]}. {c.selected}</p>}
      {canRecover && <section className="min-w-0 space-y-2">
        <button type="button" className={btn} data-testid={name("recovery-toggle")}
          aria-expanded={state.recovery !== null} aria-controls={name("recovery-section")}
          onClick={() => send(recoveryAction({ type: state.recovery ? "closeRecovery" : "openRecovery" }))}>
          {state.recovery ? rc.close : rc.open}
        </button>
        <div id={name("recovery-section")} hidden={!state.recovery} className="min-w-0 space-y-2 rounded-xl border border-borderSubtle p-3">
          {state.recovery && <>
            <p>{rc.boundary}</p>
            {group(rc.prompt, recoveryCauses.map(cause => action("recovery-" + cause, rc.choices[cause],
              recoveryAction({ type: "selectRecovery", cause }), state.recovery?.cause === cause)))}
            <div role="status">
              {state.recovery.cause && <p data-testid={name("recovery-next")}>{rc.steps[state.recovery.cause]}</p>}
            </div>
            {state.recovery.cause && <div className="flex flex-wrap gap-2">
              {state.recovery.cause !== "unknown" &&
                action("recovery-start", rc.start, recoveryAction({ type: "startRecovery" }), undefined, true)}
              <button type="button" className={btn} data-testid={name("recovery-pause")} onClick={() => {
                if (committedCommandRender.current !== commandRender) return;
                receiptSummary.current?.focus();
                send(recoveryAction({ type: "pauseRecovery" }));
              }}>{rc.pause}</button>
            </div>}
          </>}
        </div>
      </section>}
      {itemized && state.receipt.handover === "handedOver" && <p data-testid={name("cycle-timing-unavailable")}>{cycleCopy.timing}</p>}
      {!itemized && state.receipt.handover === "handedOver" && state.receipt.payment && <>
        <button type="button" className={btn} data-testid={name("timing-toggle")}
          aria-expanded={state.receiptTiming !== null} aria-controls={state.receiptTiming ? name("timing-section") : undefined}
          onClick={() => timingAction({ type: state.receiptTiming ? "closeTiming" : "openTiming" })}>
          {state.receiptTiming ? tc.close : tc.open}
        </button>
        {state.receiptTiming && <ReceiptCashTiming panel={state.receiptTiming} locale={locale} payment={state.receipt.payment}
          knownUpfront={state.receipt.planned.cash.state === "assumption"} onAction={timingAction} />}
        {smaller && (state.alternative
          ? <ReceiptSmallerBatch panel={state.alternative} locale={locale} day={smaller.timing.nextSpendDay}
            confirmedSpendable={smaller.timing.confirmedSpendablePaise} onAction={smallerAction} />
          : <button type="button" className={primary} data-testid={name("alternative-open")}
              aria-expanded={false} onClick={() => smallerAction({ type: "openAlternative" })}>{ac.title}</button>)}
      </>}
      {action("edit", c.edit, current({ type: "editOffer" }))}
    </>}
    {state.issue && <p role="alert" data-testid={name("neutral-issue")}>{errorCopy[state.issue]}</p>}
    </>}
    <div className="flex flex-wrap gap-2 border-t border-borderSubtle pt-3">
      {(state.audience !== "unconfirmed" || state.stage !== "adult") && action("clear", c.clear, { type: "clear" })}
      <button type="button" className={btn} data-testid={name("exit")} onClick={() => { if (clearFromCurrentRender()) onExit(); }}>{c.exit}</button>
    </div>
  </main>;
}