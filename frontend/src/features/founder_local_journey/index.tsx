import { Compass, Eye, EyeOff, Lightbulb, Store } from "lucide-react";
import { useEffect, useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore, type ReactNode, type SyntheticEvent } from "react";
import { exactNumber, formatPaise, type CanvasLocale } from "../founder_canvas/model";
import { advanceJourney, activeFirstCycleAuthority, alternativeContext, alternativeStamp, canBeginCurrentPractice, canChooseNoSpendReview, canContinueCurrentPractice, canDeclineReview, canReviewNoNamedSkillObservation, canReviewSkillObservation, cashTimingStamp, currentSkillObservation, deliveryCheckScope, entryModes, hypotheses, sellerCheckScope, skillObservationStamp,
  currentCustomerScope, customerStamp, currentDecisionBasis, currentFirstHandover, firstHandoverHold,
  availableOpeningReuseTargets, currentOpeningReuse, type OpeningReuseTarget,
  currentNextBatch, matchesNextBatch, type NextBatchAction, currentPrivateTrialReview, currentTrialCostBasis, currentTrialCostForComparison, firstCycleDecision, firstCyclePaperOnly, firstCycleSalesSelected, firstCycleStamp, handoverOutcomes, hasCurrentTimingShortfall, itemizedReceiptCashCost, journeyAllowsReceiptChoice, recoveryCauses, recoveryContext, recoveryStamp, resourceAvailabilities, resourceNeedsCheck, type RecoveryAction,
  type Action, type JourneyState, type AlternativeAction, type BuyerAction, type CaseAction, type CashChoice, type Choice, type CostTerms, type Issue,
  type CustomerAction, type NumericField, type Payment, type SkillObservationAction, type TextField, type TimingAction, usesFirstCycle } from "./model";
import { caseTextLimits, placeRoles, sellingChannels, type PlaceRole } from "./case-packet";
import { alternativeCopy, buyerCopy, journeyCopy, placeCopy, scenarioCopy, timingCopy } from "./copy";
import { DatedCycleCashTiming, ReceiptCashTiming, datedCycleCashCopy } from "./receipt-cash-timing";
import { ReceiptSmallerBatch } from "./receipt-smaller-batch";
import { BuyerBasisCheck, BuyerBasisPanel, CustomerValidationPanel } from "./buyer-basis-panel";
import { SellerEvidenceCheck } from "./seller-evidence-check";
import { DeliveryAreaCheck } from "./delivery-area-check";
import { handoverRecoveryCopy } from "./handover-recovery-copy";
import { resourceReadinessCopy } from "./resource-readiness-copy";
import { hideAmountsCopy } from "./hide-amounts-copy";
import { sellingChannelCopy } from "./selling-channel-copy";
import { deterministicTrialRationale } from "./private-trial-rationale";
import { privateTrialCopy } from "./private-trial-rationale-copy";
import { DecisionBasisReadout, FixtureSourceNotice } from "./decision-basis-view";
import { ideaDifferenceContext } from "./idea-difference";
import { IdeaDifferenceReview } from "./idea-difference-view";
import { PreSpendCheck } from "../pre_spend_check/PreSpendCheck";
import { UsableSupplyCheck, type StockQuoteSeed } from "../usable_supply_check/UsableSupplyCheck";
import { FirstHandoverPlan, firstHandoverHoldCopy } from "../first_handover_plan";
import { skillObservationCopy } from "./skill-observation-copy";
import { IntakeProgress, intakeWords, type IntakeStep } from "./guided-intake";
import "./guided-intake.css";
import { ChosenFamily, FamilyComparison, familyText } from "./cross-family-view";
import { supplierFirst } from "./cross-family";
import { DiscoveryTrialPanel, discoveryTrialCopy } from "./discovery-trial-view";
import { openingLineCopy } from "./opening-line-copy";
import { useFocusedSpeechCapability, voiceCopy } from "../../voice/focusedSpeechCapability";
import { GuidedFieldVoice,type SpokenSlot } from "../../voice/GuidedFieldVoice";
import { OpeningPhraseReview } from "../../voice/OpeningPhraseReview";
import { FocusedEntrySpeech } from "../../voice/FocusedEntrySpeech";
import { focusedSpokenRationale } from "../../voice/focusedSpokenRationale";
import { DecisionReadAloud } from "../../voice/DecisionReadAloud";
import { nextBatchCopy } from "./next-batch-copy";
import { advanceJourneyLanguage, mustConfirmLanguageSwitch, openJourneyLanguage } from "./language-switch";
import { languageSwitchCopy } from "./language-switch-copy";
import { OptionalReviewTool, lazyReviewTool } from "./optional-review-tool";
import { cycleEstimateCopy, firstCycleDecisionCopy } from "./first-cycle-copy";
import { firstCycleHasReviewedQuote, firstCycleSourceIsCurrent } from "./first-cycle-estimate";
import { currentProcurementQuoteReader, localFixtureQuotePort, type FixtureQuotePort } from "./procurement-quote-port";
import { fixtureEvidenceDisclosure } from "./decision-basis";
import { cycleSalesCopy } from "./first-cycle-sales-view";
import { customerCheckCopy, revisedTrialCopy } from "./customer-check-copy";
import { RevisedTrialComparison } from "./revised-trial-comparison-view";
import { AuthTestTaskMenu, type AuthTestTask } from "../../app/authTestTasks";
import { focusedConversationCopy } from "./focused-conversation-copy";
import { focusedDiscoveryInquiryCopy, focusedExistingTasksCopy, focusedGuideCopy, focusedOutcomeCopy, focusedSkills, skillLabel, skillOptions } from "./focused-guide-copy";
import { issueDemoTransfer, demoWords, type DemoTransfer } from "../../demo/joinedDecision";
import { issueAuthTestPlanHandoff, type AuthTestPlanEnvelope } from "./auth-test-plan-handoff";
import { GuidedContinuation } from "./guided-continuation";

type ReviewedPurchaseProps = Parameters<typeof import("./reviewed-purchase-line").ReviewedPurchaseLine>[0];
const ReviewedPurchaseLine = lazyReviewTool<ReviewedPurchaseProps>(() => import("./reviewed-purchase-line").then(m => ({ default: m.ReviewedPurchaseLine })));

const name = (field: string) => "local-founder-" + field;
const btn = "min-h-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-4 py-2 text-left font-semibold break-words";
const input = "w-full min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 min-h-[48px] text-base";
const primary = btn + " trial-primary bg-primarySoft border-primary";
const intentIcons = { "mode-critique": Lightbulb, "mode-discover": Compass, "mode-operate": Store };
const locales: readonly CanvasLocale[] = ["te", "hi", "en"];
const languageNames: Readonly<Record<CanvasLocale, string>> = { te: "తెలుగు", hi: "हिन्दी", en: "English" };
const allTerms: readonly CostTerms[] = ["partial", "complete", "noOther"];
const cashOptions: readonly CashChoice[] = ["unknown", "estimate", "noSpend"];
const nonOperatorHandovers = handoverOutcomes.filter(value => value !== "buyerCancelled");
const payments: readonly Payment[] = ["cash", "digital", "partial", "unpaid", "unknown"];
const choices: readonly Choice[] = ["try", "revise", "decline", "notYet", "pause", "keepRunning"];
const numeralLocale: Record<CanvasLocale, string> = { en: "en-IN", hi: "hi-IN-u-nu-latn", te: "te-IN-u-nu-latn" };

const optionalIntakeWords = {
  en: { unknown: "Not known yet", costs: "Enter only amounts you know. Leave the rest blank; unknown does not mean zero.", partial: "Some costs are still unknown", sellUnknown: "I don't know where I'll sell yet" },
  te: { unknown: "ఇంకా తెలియదు", costs: "తెలిసిన ఖర్చులు మాత్రమే రాయండి. మిగతావి ఖాళీగా వదలండి; తెలియదు అంటే సున్నా కాదు.", partial: "కొన్ని ఖర్చులు ఇంకా తెలియవు", sellUnknown: "ఎక్కడ అమ్మాలో ఇంకా తెలియదు" },
  hi: { unknown: "अभी पता नहीं", costs: "सिर्फ़ पता वाली रकमें भरें। बाकी खाली छोड़ें; अज्ञात रकम शून्य नहीं है।", partial: "कुछ खर्च अभी पता नहीं हैं", sellUnknown: "अभी नहीं पता कहाँ बेचूँगा/बेचूँगी" },
} as const;

const noviceIntakeCopy = {
  en: { hours: "How much time can you work on this?", hour: "hour", hoursUnit: "hours", minutes: "Time in minutes (if different)", timeHelp: "Choose hours or enter minutes. Both set the same amount of time.", locations: "Places are optional. Without work and selling places the cost is still unconfirmed.", termsReview: "Check that the costs still apply to these places. If any cost is unknown, keep it unknown.", reviewCosts: "Check my places and costs", moreChecks: "Other selling and delivery checks" },
  te: { hours: "ఈ పనికి ఎంత సమయం పెట్టగలరు?", hour: "గంట", hoursUnit: "గంటలు", minutes: "వేరే సమయమైతే నిమిషాలు రాయండి", timeHelp: "గంటలు ఎంచుకోండి లేదా నిమిషాలు రాయండి. రెండూ ఒకే సమయానికి.", locations: "ప్రాంతాలు తెలియకపోతే వదిలేయండి. పని చేసే చోటు, అమ్మే చోటు తెలిస్తేనే ఖర్చు లెక్క నిర్ధారించగలం.", termsReview: "ఈ ప్రాంతాల్లో ఈ ఖర్చులే అవుతాయో చూసుకోండి. ఏదైనా ఖర్చు తెలియకపోతే అలాగే వదిలేయండి.", reviewCosts: "ప్రాంతాలు, ఖర్చులు సరిచూసుకుంటాను", moreChecks: "అమ్మకం, సరుకు అందించే వివరాలు" },
  hi: { hours: "इस काम को कितना समय दे सकते हैं?", hour: "घंटा", hoursUnit: "घंटे", minutes: "अलग समय हो तो मिनट लिखें", timeHelp: "घंटे चुनें या मिनट लिखें। दोनों में वही समय दर्ज होगा।", locations: "जगह पता नहीं है तो छोड़ दें। काम और बिक्री की जगह के बिना खर्च की पुष्टि नहीं होगी।", termsReview: "जाँचें कि ये खर्च इन जगहों पर भी लागू हैं। कोई खर्च पता नहीं है तो उसे अज्ञात ही रखें।", reviewCosts: "मेरी जगह और खर्च जाँचें", moreChecks: "बिक्री और सामान पहुँचाने की बाकी जाँच" },
} as const;

const realRecordsCopy = {
  en: { label: "Open My Business records", boundary: "This is only practice, not a transaction. Enter only what actually happened." },
  te: { label: "నా వ్యాపార లెక్కలు తెరవండి", boundary: "ఇది కేవలం అభ్యాసం, నిజమైన లావాదేవీ కాదు. నిజంగా జరిగినదాన్ని మాత్రమే నమోదు చేయండి." },
  hi: { label: "मेरे कारोबार का हिसाब खोलें", boundary: "यह सिर्फ़ अभ्यास है, असली लेन-देन नहीं। जो सच में हुआ है, केवल वही दर्ज करें।" },
} as const;

const noEvidenceSubscription = () => () => {};
const noEvidenceRevision = () => 0;

export default function FounderLocalJourney({ initialLocale, onExit, onOpenRecords, adultConfirmed, fixtureQuotes, onOpenOwner, onDemoTransfer, onOpenOwnerTask, onTestPlanHandoff, presentation = "worksheet" }: {
  initialLocale?: CanvasLocale; onExit: () => void; onOpenRecords?: () => void; adultConfirmed?: boolean;
  presentation?: "guided" | "worksheet" | "focused";
  onOpenOwnerTask?: (task:AuthTestTask)=>void; fixtureQuotes?: FixtureQuotePort;
  onOpenOwner?: () => void;
  onDemoTransfer?: (transfer:DemoTransfer)=>void;
  onTestPlanHandoff?: (envelope:AuthTestPlanEnvelope)=>void;
}) {
  // An injected lab snapshot is bound to this mount; swapping props cannot
  // revive old evidence. Production passes no fixture and admits no source.
  const [quotePort] = useState(() => fixtureQuotes ? localFixtureQuotePort(fixtureQuotes) : undefined);
  const snapshotRevision = useSyncExternalStore(quotePort?.subscribe ?? noEvidenceSubscription,
    quotePort?.getRevision ?? noEvidenceRevision, noEvidenceRevision);
  const reader = quotePort?.read ?? currentProcurementQuoteReader;
  const [frame, dispatch] = useReducer(advanceJourneyLanguage, initialLocale ?? "te", locale => {
    const opened = openJourneyLanguage(locale);
    return adultConfirmed === true ? { ...opened, journey: advanceJourney(opened.journey, { type: "adult" }) } : opened;
  });
  const { locale, journey: state, requestedLocale } = frame;
  const [stockGap, setStockGap] = useState<StockQuoteSeed | null>(null);
  const focused = presentation === "focused", guided = presentation === "guided" || focused;
  const fc=focusedGuideCopy(locale), conversation=focusedConversationCopy(locale), fo=focusedOutcomeCopy(locale), speechText=voiceCopy[locale], inquiryCopy=focusedDiscoveryInquiryCopy(locale), existingTasksCopy=focusedExistingTasksCopy(locale);
  const speech=useFocusedSpeechCapability(locale,focused&&import.meta.env.VITE_ENABLE_LOCAL_OPENING_VOICE==="true"&&!!adultConfirmed&&state.audience==="adultPractice"&&!state.amountsHidden&&requestedLocale===null);
  const [operatorPractice,setOperatorPractice]=useState(false), [customSkill,setCustomSkill]=useState(false), [differentSell,setDifferentSell]=useState(false);
  // Only this deliberate opening of the secondary owner-task disclosure
  // can navigate away from private practice. Closing retires it synchronously.
  const ownerTaskLeaseRef=useRef<object|null>(null);
  const [ownerTaskLease,setOwnerTaskLease]=useState<object|null>(null);
  const ownerChoiceAvailable=focused&&state.stage==="offer"&&state.mode==="operate"&&!operatorPractice&&
    state.audience==="adultPractice"&&!state.amountsHidden&&requestedLocale===null;
  useLayoutEffect(()=>{
    if(!ownerChoiceAvailable){ownerTaskLeaseRef.current=null;setOwnerTaskLease(null);}
  },[ownerChoiceAvailable,locale]);
  const reviewTools=useRef<HTMLElement|null>(null);
  const [setupCheckRequest,setSetupCheckRequest]=useState<{kind:"cost"|"rules";identity:object;display:number;locale:CanvasLocale}|null>(null);
  const pendingFocusStep=useRef<IntakeStep|null>(null), revealPlacesOnEdit=useRef(false);
  const [reducedReview,setReducedReview]=useState(false);
  const [step,setStep]=useState<IntakeStep>(0), [reviewAttempt,setReviewAttempt]=useState(0);
  // Financial planning is an explicit second task, not the first screen.
  const [planningOpened,setPlanningOpened]=useState(false);
  const [discoveryOfferOpened,setDiscoveryOfferOpened]=useState(false);
  const lastIssue=useRef(""), pendingIssueFocus=useRef<IntakeStep|null>(null);
  const stepLease=useRef(0),renderLease=stepLease.current,stepHeading=useRef<HTMLHeadingElement>(null);
  const showOfferIntake=state.stage==="offer"&&!(state.mode==="discover"&&state.familyChoices)&&!(focused&&state.mode==="operate"&&!operatorPractice);
  // The focused intake question owns the page heading and the step focus target.
  const focusedIntakeHeading=focused&&showOfferIntake&&!state.amountsHidden;
  const focusedHeadingLocale=focusedIntakeHeading?locale:null;
  const discoveryNeedsIdea=focused&&showOfferIntake&&state.mode==="discover"&&!state.fields.offer;
  const waitingForOffer=focused&&showOfferIntake&&!state.fields.offer;
  // Both new-founder entry paths can check buyers before optional quantities and costs.
  // The reducer stores only accepted offer text; an empty/rejected own idea remains blank.
  const earlyInquiry=focused&&showOfferIntake&&step===0&&
    (state.mode==="discover"||state.mode==="critique")&&!!state.fields.offer;
  const focusedStepTitle=step===0?(state.mode==="discover"?fc.skill:state.mode==="operate"?fc.operator:fc.offer):step===1?fc.time:fc.cost;
  // A display-only Hide can preserve an unchanged founder note, but a
  // different case revision (including opening/closing idea comparison) may
  // not use the old review. Match the exact independent buyer dependencies.
  const checkedBuyer=state.buyerCheck;
  const currentBuyerCheck=checkedBuyer&&checkedBuyer.scope.caseRevision===state.revision&&
    checkedBuyer.scope.intent===state.mode&&checkedBuyer.scope.activityRevision===state.buyerDependencies.activityRevision&&
    checkedBuyer.scope.sellRevision===state.buyerDependencies.sellRevision&&checkedBuyer.scope.offerRevision===state.buyerDependencies.offerRevision?checkedBuyer:null;
  const directNoSpendAvailable=focused&&showOfferIntake&&step===0&&!!state.fields.offer&&!planningOpened&&
    (state.mode==="operate"||!!currentBuyerCheck)&&state.cashChoice!=="estimate"&&!state.issue&&
    Object.values(state.numbers).every(value=>value===null||!value.text);
  const words=intakeWords(locale);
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
  const voiceGeneration=useRef(0),voiceBasis=voiceGeneration.current;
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
    if(guided && state.stage==="offer" && renderLease!==stepLease.current && next.type!=="clear")return;
    // An estimate review retained before withdrawal cannot admit an outdated
    // fixture even if callback timing outruns the subscribed render.
    if (quotePort && next.type === "reviewFirstCycle" && next.authority &&
        !firstCycleSourceIsCurrent(next.authority, reader)) return;
    if (next.type === "nextBatch") {
      if (committedCommandRender.current !== commandRender || queuedLanguageDecision.current) return;
      const live = queuedJourney.current ?? state;
      if (!matchesNextBatch(live, next.stamp)) return;
      if ((next.command.type === "open" || next.command.type === "confirm") &&
          !firstCycleSourceIsCurrent(next.stamp.authority, reader)) {
        send({ type: "expireFirstCycle", firstCycleStamp: firstCycleStamp(live), authority: next.stamp.authority });
        return;
      }
    }
    if ((next.type === "openTiming" || next.type === "reviewTiming") && next.datedCycleAuthority) {
      if (committedCommandRender.current !== commandRender) return;
      const live = queuedJourney.current ?? state;
      const expected = cashTimingStamp(live), stamp = next.timingStamp;
      if (state.displayRevision !== live.displayRevision || stamp.caseRevision !== expected.caseRevision ||
          stamp.outcomeRevision !== expected.outcomeRevision || stamp.timingRevision !== expected.timingRevision ||
          activeFirstCycleAuthority(live) !== next.datedCycleAuthority) return;
      if (!firstCycleSourceIsCurrent(next.datedCycleAuthority, reader)) {
        send({ type: "expireFirstCycle", firstCycleStamp: firstCycleStamp(live), authority: next.datedCycleAuthority });
        return;
      }
    }
    if (next.type === "beginPractice" || next.type === "reviewResult" ||
        next.type === "choice" && (next.value === "try" || next.value === "keepRunning")) {
      if (committedCommandRender.current !== commandRender) return;
      const live = queuedJourney.current ?? state;
      const authority = activeFirstCycleAuthority(live);
      if (authority?.grade === "fitsThisCycle" && next.caseRevision === live.revision &&
          next.outcomeRevision === live.outcomeRevision && next.estimateRevision === live.firstCycle?.revision &&
          !firstCycleSourceIsCurrent(authority, reader)) {
        send({ type: "expireFirstCycle", firstCycleStamp: firstCycleStamp(live), authority });
        return;
      }
    }
    const stamped = { ...next, displayRevision: state.displayRevision };
    if (next.type === "mode" || next.type === "editOpeningLine" ||
        next.type === "skipOpeningLine" || next.type === "confirmOpeningMode" || next.type === "chooseOpeningReuse" ||
        next.type === "cancelOpeningReuse" || next.type === "confirmOpeningReuse") {
      if (openingCommandRender.current !== commandRender || committedCommandRender.current !== commandRender) return;
      const accepted = advanceJourney(state, stamped);
      if (accepted === state) return;
      // The first accepted opening change owns this batch's exact draft.
      // A stale second command cannot consume the independent lifecycle lease.
      openingCommandRender.current = null;
      if (accepted.stage !== "mode") committedCommandRender.current = null;
    }
    // Track accepted work synchronously: a retained language button must not
    // clear newer work queued earlier in the same batch or consume its lease.
    const basis = queuedJourney.current ?? state;
    const nextJourney = advanceJourney(basis, stamped);
    if (nextJourney !== basis) {
      voiceGeneration.current++;
      queuedJourney.current = nextJourney;
      if(focused && (next.type==="reduce"||next.type==="switchToNoSpend"||next.type==="sellerCheckNoSpend") && nextJourney.stage==="offer"){pendingFocusStep.current=2;setReducedReview(next.type==="reduce");}
      if(focused && next.type==="clear"){setReducedReview(false);setOperatorPractice(false);setCustomSkill(false);setDifferentSell(false);setPlanningOpened(false);setDiscoveryOfferOpened(false);}
      if (next.type === "nextBatch" && nextJourney.stage === "offer") committedCommandRender.current = null;
      if (next.type === "startFreshOperation") {
        committedCommandRender.current = null;
        setOperatorPractice(false);setCustomSkill(false);setDifferentSell(false);setReducedReview(false);setPlanningOpened(false);setDiscoveryOfferOpened(false);
      }
    }
    dispatch({ type: "journey", action: stamped });
  }
  useLayoutEffect(() => {
    if (!quotePort) return;
    const authority = activeFirstCycleAuthority(state);
    if (authority && !firstCycleSourceIsCurrent(authority, reader)) {
      // The reducer retires the exact dependent estimate, timing and receipt
      // choice. Independent case text, skill and buyer observations survive.
      send({ type: "expireFirstCycle", firstCycleStamp: firstCycleStamp(state), authority });
    }
  }, [state, quotePort, snapshotRevision]);
  const reviewedAuthority = activeFirstCycleAuthority(state);
  const fixtureStatus = fixtureEvidenceDisclosure(!!(quotePort && reviewedAuthority &&
    firstCycleHasReviewedQuote(reviewedAuthority)), state.firstCycle?.sourceRetired === true);

  function clearFromCurrentRender() {
    if (committedCommandRender.current !== commandRender) return false;
    committedCommandRender.current = null;
    send({ type: "clear" });
    return true;
  }
  const currentOwnerChoice=()=>ownerChoiceAvailable&&committedCommandRender.current===commandRender&&
    !queuedJourney.current&&!queuedLanguageDecision.current;
  const closeOwnerTasks=()=>{ownerTaskLeaseRef.current=null;setOwnerTaskLease(null);};
  const toggleOwnerTasks=()=>{
    if(!currentOwnerChoice()||!onOpenOwnerTask)return;
    const next=ownerTaskLeaseRef.current===null?{}:null;
    ownerTaskLeaseRef.current=next;setOwnerTaskLease(next);
  };
  function selectLanguage(language: CanvasLocale) {
    if (committedCommandRender.current !== commandRender || queuedJourney.current || queuedLanguageDecision.current ||
        language === locale || language === requestedLocale) return;
    voiceGeneration.current++;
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
  const customerTaskRef = useRef<HTMLDivElement>(null);
  const ReviewDetails = guided ? "details" : "div";
  const openSetupCheck=(kind:"cost"|"rules")=>{
    if(!continuationCurrent())return;
    const node=reviewTools.current;if(!node||!node.isConnected||!preSpend?.reviewIdentity)return;
    if(node instanceof HTMLDetailsElement)node.open=true;
    setSetupCheckRequest({kind,identity:preSpend.reviewIdentity,display:state.displayRevision,locale});
  };
  // Keep revoked evidence visible without expanding unrelated optional tools.
  const showRetiredSourceNotice = guided && fixtureStatus === "fixtureRetired";
  const detailsSourceStatus = showRetiredSourceNotice ? undefined : fixtureStatus;
  const customerTaskOpen = guided && state.stage === "review" && !!state.customerCheck && !state.amountsHidden && requestedLocale === null;
  useLayoutEffect(() => {
    if (!customerTaskOpen) return;
    const task = customerTaskRef.current;
    task?.focus({ preventScroll: true });
    task?.scrollIntoView?.({ block: "start" });
  }, [customerTaskOpen]);
  const receiptSummary = useRef<HTMLDivElement>(null);
  const offerField = useRef<HTMLTextAreaElement>(null);
  const intentGrid = useRef<HTMLDivElement>(null);
  const openingInput = useRef<HTMLTextAreaElement>(null);
  const placesDisclosure = useRef<HTMLDetailsElement>(null);
  const intakeVoiceAnchor=useRef<HTMLDivElement>(null);
  const dayField = useRef<HTMLInputElement>(null);
  const placeLabels: Record<PlaceRole,string> = focused ? {work:fc.work,sell:fc.sell,source:fc.source,deliver:fc.deliver} : { work: c.work, sell: c.sell, source: pc.sourcing, deliver: pc.delivery };
  const current = (action: CaseAction): Action => ({ ...action, caseRevision: state.revision,
    outcomeRevision: state.outcomeRevision, estimateRevision: state.firstCycle?.revision, customerRevision: state.customerRevision,
    timingRevision: state.timingRevision, firstHandoverRevision: state.firstHandover?.revision });
  const continuationCurrent=()=>committedCommandRender.current===commandRender&&!queuedJourney.current&&
    !queuedLanguageDecision.current&&requestedLocale===null&&!state.amountsHidden;
  const startDailyPractice=()=>{if(continuationCurrent())send(current({type:"startFreshOperation"}))};
  function reviewWithoutMoney() {
    if(!directNoSpendAvailable||!continuationCurrent()||renderLease!==stepLease.current)return;
    // This explicit choice is a paper-only practice. The existing cash action
    // retires any prior buyer review; never carry that review forward as evidence.
    if(state.cashChoice!=="noSpend")send(current({type:"cash",value:"noSpend"}));
    const live=queuedJourney.current??state;
    if(live.stage!=="offer"||live.cashChoice!=="noSpend")return;
    send({type:"checkOffer",caseRevision:live.revision,outcomeRevision:live.outcomeRevision,
      estimateRevision:live.firstCycle?.revision,customerRevision:live.customerRevision,
      timingRevision:live.timingRevision,firstHandoverRevision:live.firstHandover?.revision});
  }
  const buyerPrimary=useRef<HTMLButtonElement>(null),skillSuggestionHeading=useRef<HTMLHeadingElement>(null);
  useLayoutEffect(()=>{
    if(focused&&state.stage==="offer"&&step===0&&!state.amountsHidden&&state.mode==="discover"&&!state.fields.offer&&state.focusedSkill&&state.focusedSkill!=="authored")skillSuggestionHeading.current?.focus();
  },[state.focusedSkill,state.stage,step,state.amountsHidden,focused]);
  useLayoutEffect(()=>{
    if(focused&&state.stage==="offer"&&step===0&&!state.amountsHidden&&state.focusedSuggestion)buyerPrimary.current?.focus();
  },[state.focusedSuggestion?.skill,state.focusedSuggestion?.option,state.stage,step,state.amountsHidden,focused]);
  const buyerAction = (action: BuyerAction) => send(current(action));
  // The new explicit early entry must not revive a retired offer, hidden
  // session or old step. The existing buyer reducer owns the review itself.
  const earlyBuyerAction = (action: BuyerAction) => {
    if(!earlyInquiry||state.amountsHidden||requestedLocale!==null||
       committedCommandRender.current!==commandRender||renderLease!==stepLease.current||
       queuedJourney.current||queuedLanguageDecision.current)return;
    buyerAction(action);
  };
  function chooseOpeningWords(target: OpeningReuseTarget) {
    const input = openingInput.current;
    if (!input || input.value !== state.openingLine.text) return;
    const start = input.selectionStart, end = input.selectionEnd;
    send(current({ type: "chooseOpeningReuse", target, selection: start < end ? { start, end } : null }));
  }
  const { activityRevision, sellRevision, offerRevision } = state.buyerDependencies;
  const batch = currentNextBatch(state), batchCopy = nextBatchCopy[locale];
  const batchAction = (command: NextBatchAction) => {
    if (batch) send({ type: "nextBatch", command, stamp: batch.stamp });
  };
  const batchHistory = state.nextBatchHistory && <aside data-testid={name("next-batch-history")}
    className="space-y-1 rounded-xl border border-borderSubtle p-3">
    <p><strong>{batchCopy.prior}:</strong> {c.payments[state.nextBatchHistory.payment]}</p>
    <p>{batchCopy.fresh}</p>
  </aside>;
  const datedCost = itemizedReceiptCashCost(state);
  const datedCycleAuthority = datedCost ? activeFirstCycleAuthority(state) ?? undefined : undefined;
  const datedCopy = datedCycleCashCopy[locale];
  const timingAction = (action: TimingAction) => {
    if (datedCycleAuthority && committedCommandRender.current !== commandRender) return;
    send({ ...action, timingStamp: cashTimingStamp(state), ...(datedCycleAuthority ? { datedCycleAuthority } : {}) });
  };
  const skillAction = (action: SkillObservationAction): Action => ({ ...action, skillObservationStamp: skillObservationStamp(state) });
  const startDiscoveryObservation=()=>{
    if(!discoveryNeedsIdea||step!==0||state.amountsHidden||requestedLocale!==null||
       committedCommandRender.current!==commandRender||renderLease!==stepLease.current||
       queuedJourney.current||queuedLanguageDecision.current)return;
    if(canReviewSkillObservation(state))send(skillAction({type:"reviewSkillObservation"}));
    else if(canReviewNoNamedSkillObservation(state))send(skillAction({type:"reviewNoNamedSkillObservation"}));
  };
  const smaller = alternativeContext(state);
  const canRecover = recoveryContext(state) !== null;
  const recoveryAction = (action: RecoveryAction): Action => ({ ...action, recoveryStamp: recoveryStamp(state) });
  const sellerScope = sellerCheckScope(state);
  const deliveryScope = deliveryCheckScope(state);
  const smallerAction = (action: AlternativeAction) => send({ ...action, alternativeStamp: alternativeStamp(state) });
  const nextBatchShort = hasCurrentTimingShortfall(state);
  const holdForCash = nextBatchShort || state.timingReviewRequired;
  const handoverCheck = currentFirstHandover(state), handoverHold = firstHandoverHold(state);
  const handoverNote = handoverHold ? firstHandoverHoldCopy[locale][handoverHold] : null;
  const receiptHandoverHold = handoverHold && state.receipt?.reason !== "buyerCancelled";
  const cycle = firstCycleDecision(state), cycleCopy = firstCycleDecisionCopy[locale], salesCopy = cycleSalesCopy[locale];
  const salesSelected = firstCycleSalesSelected(state);
  const itemized = usesFirstCycle(state), paperOnly = firstCyclePaperOnly(state);
  const cycleHold = cycle !== null && cycle !== "fitsThisCycle" && state.receipt?.reason !== "buyerCancelled";
  const cycleNote = cycle === "reviewRequired" ? salesSelected ? salesCopy.reviewRequired : cycleCopy.reviewRequired
    : cycle === "incomplete" ? cycleCopy.incomplete : cycle === null ? null
    : cycle === "fullCannotCover" || cycle === "paidUnitsShort" || cycle === "salesUnknown" ? salesCopy[cycle]
    : cycle === "fitsThisCycle" && salesSelected ? salesCopy.conditionalFit : cycleEstimateCopy[locale].next[cycle];
  const moveStep=(next:IntakeStep)=>{
    if(!guided||committedCommandRender.current!==commandRender||renderLease!==stepLease.current||
       queuedJourney.current||queuedLanguageDecision.current||state.amountsHidden||requestedLocale!==null||state.stage!=="offer"||
       (waitingForOffer&&next!==0))return;
    if(next!==step){if(focused&&next!==0)setPlanningOpened(true);stepLease.current++;setStep(next);}
  };
  useLayoutEffect(()=>{const next=guided&&state.stage==="offer"?pendingFocusStep.current??0:0;pendingFocusStep.current=null;setStep(next);if(state.stage==="mode"){setOperatorPractice(false);setCustomSkill(false);setReducedReview(false);setDifferentSell(false);setPlanningOpened(false);setDiscoveryOfferOpened(false);}if(next!==0)setPlanningOpened(true);},[state.stage,state.amountsHidden,locale,focused]);
  useLayoutEffect(()=>{if(focused&&(state.amountsHidden||waitingForOffer)){setPlanningOpened(false);if(state.amountsHidden)setDiscoveryOfferOpened(false);}},[focused,state.amountsHidden,waitingForOffer]);
  useLayoutEffect(()=>{
    if(guided&&state.stage==="offer"&&step===2&&revealPlacesOnEdit.current&&placesDisclosure.current&&!state.amountsHidden){
      revealPlacesOnEdit.current=false;placesDisclosure.current.open=true;
    }
    if(state.stage!=="offer"&&state.stage!=="review"||state.amountsHidden)revealPlacesOnEdit.current=false;
  },[guided,state.stage,step,state.amountsHidden]);
  useLayoutEffect(()=>{if(guided&&state.stage==="offer"&&!state.amountsHidden)stepHeading.current?.focus();},[guided,step,state.stage,state.amountsHidden,focusedIntakeHeading,focusedHeadingLocale]);
  useLayoutEffect(() => { heading.current?.focus(); }, [state.stage, locale]);
  useLayoutEffect(() => { if (requestedLocale !== null) stayInLanguage.current?.focus(); }, [requestedLocale]);
  useLayoutEffect(() => {
    if(guided && state.stage==="offer" && !state.amountsHidden){
      const key=JSON.stringify([state.issue,state.issueField,reviewAttempt]);
      if(lastIssue.current===key && pendingIssueFocus.current!==step)return;
      lastIssue.current=key;pendingIssueFocus.current=null;
      const target:IntakeStep|undefined=state.issue==="offer"?0:state.issue==="asOf"||state.issueField==="unitCost"||state.issueField==="fixedCost"||state.issueField==="businessCash"?2:
        state.issueField?1:undefined;
      if(target!==undefined && target!==step){pendingIssueFocus.current=target;stepLease.current++;setStep(target);return;}
    }
    if (state.issue === "offer") offerField.current?.focus();
    if (state.issue === "asOf" && placesDisclosure.current) {
      placesDisclosure.current.open = true;
      dayField.current?.focus();
    }
    if (state.issueField) document.getElementById(name(state.issueField))?.focus();
  }, [state.issue, state.issueField, guided, state.stage, state.amountsHidden,step,reviewAttempt]);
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
    const Icon = guided && Object.hasOwn(intentIcons, test) ? intentIcons[test as keyof typeof intentIcons] : null;
    return <button key={test} type="button" className={main ? primary : next.type === "clear" ? btn + " trial-clear" : btn} data-testid={name(test)}
      aria-pressed={pressed} onClick={() => {
        if (next.type === "clear") { clearFromCurrentRender(); return; }
        if (next.type === "chooseFocusedSuggestion" && (committedCommandRender.current !== commandRender || queuedJourney.current || queuedLanguageDecision.current || requestedLocale !== null)) return;
        if ((next.type === "handover" || next.type === "payment" || next.type === "reviewResult" || next.type === "choice" || next.type === "editOffer") &&
            committedCommandRender.current !== commandRender) return;
        send(next);
      }}>{Icon ? <><Icon aria-hidden="true" focusable="false" /><span>{label}</span></> : label}</button>;
  }
  function spokenFields(fields:readonly SpokenSlot[]){
    if(import.meta.env.VITE_ENABLE_LOCAL_OPENING_VOICE!=="true"||!guided||!adultConfirmed||state.audience!=="adultPractice"||requestedLocale!==null||state.amountsHidden||state.stage!=="offer")return null;
    const blank=(id:TextField)=>id==="offer"||id==="skill"||id==="unit"?state.fields[id]==="":state.places[id].state==="unknown";
    const slots=fields.filter(s=>blank(s.id)&&(!focused||speech.dictation==="available"));
    if(focused&&speech.command!=="available"&&!slots.length)return null;
    const currentVisit=()=>voiceGeneration.current===voiceBasis&&renderLease===stepLease.current&&committedCommandRender.current===commandRender&&!queuedJourney.current&&!queuedLanguageDecision.current;
    return <GuidedFieldVoice key={step} localDictation={focused} allowNavigation={!focused||speech.command==="available"} locale={locale} basis={frame} slots={slots} isCurrent={currentVisit}
      navigation={{anchor:intakeVoiceAnchor,step,forward:!discoveryNeedsIdea&&!(step===0&&state.issue==="offer"||step===1&&["quantity","minutesPerUnit","availableMinutes"].includes(state.issueField??"")),onMove:move=>{
        if(!currentVisit())return;if(move==="pause")toggleAmounts();else if(move==="next"&&step<2)moveStep(step===0?1:2);else if(move==="back"&&step>0)moveStep(step===2?1:0);
      }}}
      onReturn={()=>{if(currentVisit())stepHeading.current?.focus();}}
      onUse={(id,value)=>{if(!currentVisit()||!blank(id)||!slots.some(s=>s.id===id))return;
        const input=document.getElementById(name(id));if(!input?.isConnected||input.closest("details:not([open])"))return;
        send(current(focused&&id==="skill"?{type:"editFocusedSkill",value}:{type:"text",field:id,value}));input.focus();
      }}/>;
  }
  function field(which: Exclude<TextField, PlaceRole>, label: string, describedBy?:string) {
    const change = (value: string) => {
      // Typing or deleting the last character must not fold the editor shut.
      if(focused&&state.mode==="discover"&&which==="offer"&&committedCommandRender.current===commandRender)setDiscoveryOfferOpened(true);
      send(current(focused&&which==="skill"?{type:"editFocusedSkill", value}:{type:"text", field:which, value}));
    };
    const area = which === "skill" || which === "offer";
    return <div className="space-y-1">
      <label className="block font-semibold" htmlFor={name(which)}>{label}</label>
      {area ? <textarea className={input + " min-h-[76px]"} rows={2} maxLength={caseTextLimits[which]}
        id={name(which)} data-testid={name(which)} ref={which === "offer" ? offerField : undefined}
        aria-invalid={which === "offer" && state.issue === "offer" || undefined} aria-describedby={describedBy}
        autoComplete="off" spellCheck={false} value={state.fields[which]} onChange={event => change(event.currentTarget.value)} />
        : <input className={input} type="text" maxLength={caseTextLimits[which]} id={name(which)} data-testid={name(which)} aria-describedby={describedBy}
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
      <label className="block font-semibold" htmlFor={name(which)}>{guided&&which==="availableMinutes"?noviceIntakeCopy[locale].minutes:focused?fc.numbers[which]:sc.fields[which]}</label>
      <input className={input} type="text" inputMode={decimal ? "decimal" : "numeric"} maxLength={10}
        id={name(which)} data-testid={name(which)} aria-invalid={state.issueField === which || undefined}
        autoComplete="off" spellCheck={false} value={state.numbers[which]?.text ?? ""}
        onChange={event => send(current({ type: "number", field: which, value: { text: event.currentTarget.value, locale } }))} />
      {(state.issueField === which || !!state.numbers[which]?.text) && <button type="button" className={btn}
        data-testid={name(which+"-unknown")} onClick={() => {
          if (committedCommandRender.current === commandRender) send(current({ type: "number", field: which, value: { text: "", locale } }));
        }}>{optionalIntakeWords[locale].unknown}</button>}
    </div>;
  }
  function availableTime() {
    const raw=state.numbers.availableMinutes;
    const parsed=raw&&(raw.locale==="en"||raw.locale==="te"||raw.locale==="hi")
      ?exactNumber({text:raw.text,locale:raw.locale},"rupees"):null;
    const minutes=parsed?.status==="ok"?parsed.value/100:null;
    const w=noviceIntakeCopy[locale];
    return <div className="space-y-2" data-testid={name("hours-first")}>
      {group(w.hours, [1,2,4,6].map(hours=>action("available-hours-"+hours,
        hours+" "+(hours===1?w.hour:w.hoursUnit),
        current({type:"number",field:"availableMinutes",value:{text:String(hours*60),locale}}),minutes===hours*60)))}
      <p className="text-sm text-inkMuted">{w.timeHelp}</p>
      {numeric("availableMinutes")}
    </div>;
  }
  function group(label: string, content: ReactNode) {
    return <fieldset className="max-w-full min-w-0 space-y-2">
      <legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{label}</legend><div className="flex flex-wrap gap-2">{content}</div>
    </fieldset>;
  }
  function planSummary() {
    const plan = state.plan;
    if (!plan) return null;
    const { packet } = plan;
    const trialCost = currentTrialCostBasis(state);
    const channel = packet.sellingChannel?.state === "founderStated" ? packet.sellingChannel.channel : packet.sellingChannel?.state;
    const authority = activeFirstCycleAuthority(state);
    return <div className="space-y-2 rounded-xl border border-borderSubtle p-3" data-testid={name("accepted")}
      data-case-version={packet.version} data-case-revision={packet.caseRevision} data-intent={packet.intent} data-evidence={packet.evidence}>
      <p><strong>{c.youSaid}:</strong>{" "}<span className="whitespace-pre-wrap break-words" data-testid={name("authored-offer")}>{packet.offer}</span></p>
      <details className="space-y-2" data-testid={name("reviewed-scope")}>
        <summary className="min-h-[48px] cursor-pointer font-semibold">{pc.summary}</summary>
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
      {trialCost && <OptionalReviewTool key={trialCost.caseRevision + ":" + trialCost.displayRevision} locale={locale}>
        <ReviewedPurchaseLine openRequest={activeSetupCheck?.kind==="cost"?activeSetupCheck:undefined} key={trialCost.caseRevision + ":" + trialCost.displayRevision}
        locale={locale} basis={trialCost} gap={stockGap} quotePort={quotePort} isCurrent={() => committedCommandRender.current === commandRender && !queuedJourney.current}
        cycleSelected={itemized} reviewCurrent={authority !== null} comparisonAuthority={authority}
        comparisonPlaces={{ sell: packet.places.sell, deliver: packet.places.deliver }}
        onComparedRoute={(comparison, route) => {
          if (committedCommandRender.current === commandRender && !queuedJourney.current)
            send({ type: "chooseComparedSellingRoute", firstCycleStamp: firstCycleStamp(state), comparison, route });
        }}
        estimateRevision={firstCycleStamp(state).estimateRevision}
        onCycleReview={authority => send({ type: "reviewFirstCycle", firstCycleStamp: firstCycleStamp(state), authority })}
        outputUnit={packet.requested.state === "founderStated" ? packet.requested.unit : null}
        salesSelected={salesSelected}
        revisedSalesPrice={state.revisedTrialPrice?.locale === locale ? state.revisedTrialPrice.text : undefined}
        onSelectSales={() => send({ type: "selectFirstCycleSales", firstCycleStamp: firstCycleStamp(state), authority: null })}
        onNoSpend={!itemized && canChooseNoSpendReview(state) ? () => send(current({ type: "switchToNoSpend" })) : undefined} />
      </OptionalReviewTool>}
      {itemized ? <p role="status" data-testid={name("cycle-authority")} data-status={cycle}>{cycleNote}</p>
        : !(handoverHold && plan.binding === "neither") && <p data-testid={name("constraint")} data-binding={plan.binding}>{plan.smallerPracticeDay
          ? <><strong>{ac.datedPractice}:</strong> {plan.smallerPracticeDay}</>
          : plan.binding === "unknown" && resourceNeedsCheck(plan.resource) ? resources.figuresUnknown : sc.binding[plan.binding]}</p>}
    </div>;
  }
  const observation = currentSkillObservation(state), observationCopy = skillObservationCopy[locale];
  const discovery = discoveryTrialCopy[locale];
  const entry = openingLineCopy[locale];
  const reuseTargets = availableOpeningReuseTargets(state), reuse = currentOpeningReuse(state);
  const stageTitle = focused ? ({adult:fc.modeTitle,mode:fc.modeTitle,offer:state.mode==="operate"?fc.existing:state.mode==="discover"?(state.familyChoices?fc.moreIdeas:fc.skill):fc.offer,observation:observationCopy.title,review:fc.reviewHeading,practice:fc.practiceHeading,receipt:fc.receiptHeading})[state.stage] : {
    adult: c.title, mode: c.modeTitle, offer: c.offer, observation: observationCopy.title, review: c.review, practice: c.handover, receipt: c.receipt,
  }[state.stage];
  const showOptions = hypotheses(state);
  const localityCopy=({en:{same:"I will sell at my work place",different:"I sell somewhere else",question:"Where will you sell this?",scopeMissing:"Confirm where you work and sell before relying on cost estimates.",termsMissing:"Some costs are still missing; check them before relying on the total.",moneyMissing:"We need the cost and money available before deciding whether the batch is affordable."},te:{same:"పని చేసే చోటే అమ్ముతాను",different:"వేరే చోట అమ్ముతాను",question:"ఇది ఎక్కడ అమ్ముతారు?",scopeMissing:"ఖర్చు లెక్క చూసే ముందు పని చేసే చోటు, అమ్మే చోటు చెప్పండి.",termsMissing:"కొన్ని ఖర్చులు ఇంకా తెలియవు. మొత్తం ఖర్చు అనుకునే ముందు అవి చూడండి.",moneyMissing:"ఈ పని ఖర్చు, చేతిలో ఉన్న డబ్బు తెలిసిన తర్వాతే నిర్ణయిద్దాం."},hi:{same:"जहाँ काम करूँगा, वहीं बेचूँगा",different:"कहीं और बेचूँगा",question:"इसे कहाँ बेचेंगे?",scopeMissing:"खर्च के हिसाब से पहले काम और बिक्री की जगह बताएं।",termsMissing:"कुछ खर्च अभी छूटे हैं। कुल खर्च मानने से पहले उन्हें जाँचें।",moneyMissing:"खर्च और पास में रखे पैसे पता हों, तभी तय करें कि इतना बना सकते हैं या नहीं।"}} as const)[locale];
  const focusedSkill=state.focusedSkill&&state.focusedSkill!=="authored"?state.focusedSkill:"other";
  // A reviewed spoken detail must always have a visible editable destination.
  // On a dictation-ready device, offer the custom field immediately, without
  // making a founder who has no chosen category tap "Something else" first.
  const showFocusedSkillField=customSkill||!!state.fields.skill&&focusedSkill==="other"||
    speech.dictation==="available"&&!state.fields.skill;
  const explainAuthoredOffer=focused&&state.mode==="discover"&&state.focusedSkill==="authored"&&!!state.fields.skill&&!state.fields.offer;
  const basis = currentDecisionBasis(state);
  const preSpend = state.audience === "adultPractice" && basis?.phase === "review" ? currentTrialCostBasis(state) : null;
  const activeSetupCheck=state.stage==="review"&&setupCheckRequest&&setupCheckRequest.identity===preSpend?.reviewIdentity&&setupCheckRequest.display===state.displayRevision&&setupCheckRequest.locale===locale?setupCheckRequest:undefined;
  if (stockGap && (!preSpend || stockGap.reviewIdentity !== preSpend.reviewIdentity ||
      stockGap.caseRevision !== state.revision || stockGap.displayRevision !== state.displayRevision ||
      stockGap.estimateRevision !== firstCycleStamp(state).estimateRevision)) setStockGap(null);
  const customer = currentCustomerScope(state);
  const revisionCopy = revisedTrialCopy[locale];
  const priorTrial = state.priorTrialFinding && <section aria-label={revisionCopy.history} data-testid={name("prior-trial-history")}
    className="rounded-xl border border-borderSubtle p-3">
    <p><strong>{revisionCopy.history}:</strong> {customerCheckCopy[locale].findings[state.priorTrialFinding]}</p>
    <p>{revisionCopy.boundary}</p>
  </section>;
  const customerStep = customer && <CustomerValidationPanel locale={locale} offer={customer.offer} unit={customer.unit}
    draft={state.customerCheck} onAction={(action: CustomerAction) => {
      if (committedCommandRender.current === commandRender) send({ ...action, customerStamp: customerStamp(state) });
    }} />;
  const trialReview = currentPrivateTrialReview(state);
  const rationale = trialReview ? deterministicTrialRationale(trialReview) : null;
  const why = privateTrialCopy[locale];
  const isOfflineOnly = state.audience === "offlineOnly";
  const reviewActions=state.plan&&<div className={guided ? "trial-decision-actions" : "flex flex-wrap gap-2"}>
        {!itemized && state.plan!.reducedQuantity !== null && !resourceNeedsCheck(state.plan!.resource) && action("reduce", (focused?fo.reduce:sc.reduce) + ": " + count(state.plan!.reducedQuantity, state.plan!.packet.requested.unit ?? ""),
          current({ type: "reduce" }), undefined, true)}
        {canBeginCurrentPractice(state) && action("begin-practice", paperOnly ? cycleCopy.startPaper : focused?(state.plan!.cash.state==="noSpend"?({en:"Imagine one order without spending",te:"ఖర్చు లేకుండా ఒక ఆర్డర్‌ని ఊహించి చూద్దాం",hi:"बिना खर्च के एक ऑर्डर की कल्पना करें"})[locale]:fo.begin):c.start,
          current({ type: "beginPractice" }), undefined, true)}
        {canChooseNoSpendReview(state) && (handoverHold || itemized || !state.sellerCheck.open) &&
          action("no-spend", itemized ? cycleCopy.switchToPaper : focused?fo.noSpend:sc.noSpend, current({ type: "switchToNoSpend" }))}
        {!itemized && canDeclineReview(state.plan!) && action("decline-review", focused?fo.decline:sc.decline, current({ type: "declineReview" }))}
        {action("edit", itemized ? cycleCopy.revise : focused?fo.edit:c.edit, current({ type: "editOffer" }))}
      </div>;
  const focusedDecision=state.plan&&(()=>{
    const p=state.plan,requested=p.packet.requested;
    const headline=resourceNeedsCheck(p.resource)?fc.resourceCheck:cycleHold||handoverHold?fc.unknown:
      p.cash.state==="noSpend"?fc.noSpend:p.binding==="time"||p.binding==="cash"||p.binding==="both"?fc.reduceHeadline:
      canBeginCurrentPractice(state)?fc.fit:fc.unknown;
    return <section data-testid={name(focused?"focused-decision":"guided-decision")} className="rounded-xl border border-borderStrong bg-surfaceRaised p-4 space-y-2"><h2 className="font-extrabold text-lg">{headline}</h2>
      {requested.state==="founderStated"&&p.capacity!==null&&<p>{fc.capacity}: {count(p.capacity,requested.unit)}. {fc.requested}: {count(requested.count,requested.unit)}.</p>}
      {!itemized&&p.cash.state==="assumption"&&<><p>{fc.need}: {formatPaise(p.cash.paise,locale)}.</p><p>{fc.cashKnown}: {p.cash.businessCash===null?fc.notKnown:formatPaise(p.cash.businessCash,locale)}.</p>{p.cash.shortfall!==null&&p.cash.shortfall>0&&<p className="font-semibold">{fc.short}: {formatPaise(p.cash.shortfall,locale)}.</p>}</>}
      {!itemized&&p.cash.state==="unknown"&&<p>{p.cash.reason==="scopeNotKnown"?localityCopy.scopeMissing:p.cash.reason==="incompleteTerms"?localityCopy.termsMissing:localityCopy.moneyMissing}</p>}
      {itemized&&cycleNote&&<p>{cycleNote}</p>}
      {handoverNote&&<p>{handoverNote}</p>}{resourceNeedsCheck(p.resource)&&<p>{p.resource==="unavailable"?resources.unavailableNext:resources.unsureNext}</p>}
      <p className="text-sm text-inkMuted">{fc.conditional}</p>
      {!focused&&p.cash.state==="unknown"&&state.cashChoice==="estimate"&&<button type="button" data-testid={name("review-costs")} className={btn} onClick={()=>{
        if(committedCommandRender.current!==commandRender||queuedJourney.current||requestedLocale!==null)return;
        pendingFocusStep.current=2;revealPlacesOnEdit.current=p.cash.state==="unknown"&&p.cash.reason==="scopeNotKnown";
        send(current({type:"editOffer"}));
      }}>{noviceIntakeCopy[locale].reviewCosts}</button>}
    </section>
  })();

  const otherChecks = <>      {sellerScope && <SellerEvidenceCheck locale={locale} scope={sellerScope} open={state.sellerCheck.open}
        canChooseNoSpend={!itemized && canChooseNoSpendReview(state)}
        onAction={type => send(current({ type, epoch: state.sellerCheck.epoch }))} />}
      {(deliveryScope === "founderStated" || deliveryScope === "unknown") &&
        <DeliveryAreaCheck locale={locale} scope={deliveryScope} open={state.deliveryCheck.open}
          onAction={type => {
            if (committedCommandRender.current === commandRender)
              send(current({ type, epoch: state.deliveryCheck.epoch }));
          }} />}</>;
  const otherChecksAvailable = !!sellerScope || deliveryScope==="founderStated" || deliveryScope==="unknown";
  const focusedSkillGrid=<>
    <div className="grid gap-2 sm:grid-cols-2">{focusedSkills.map(skill=><button type="button" className={btn} key={skill} data-testid={name("skill-"+skill)} aria-pressed={skill==="other"?customSkill||state.focusedSkill==="authored":state.focusedSkill===skill} onClick={()=>{
      if(committedCommandRender.current!==commandRender||queuedJourney.current||queuedLanguageDecision.current||requestedLocale!==null)return;
      setCustomSkill(skill==="other");send(current(skill==="other"?{type:"editFocusedSkill",value:""}:{type:"chooseFocusedSkill",skill,locale}));
    }}>{skillLabel(locale,skill)}</button>)}</div>
    {showFocusedSkillField&&field("skill",fc.otherSkill)}
  </>;
  const focusedSkillChoices=<section className="space-y-3">
    {focusedSkill!=="other"&&!!state.fields.skill&&!state.fields.offer?<section className="space-y-2">
      <h2 tabIndex={-1} ref={skillSuggestionHeading} className="font-semibold">{fc.chooseOption}</h2>
      <p className="text-sm">{fc.conditional}</p>
      <div className="grid gap-2">{skillOptions(locale,focusedSkill,state.fields.skill).map((option,i)=>action("skill-idea-"+i,option,current({type:"chooseFocusedSuggestion",suggestion:{skill:focusedSkill,option:i===0?0:1},locale}),state.focusedSuggestion?.skill===focusedSkill&&state.focusedSuggestion.option===i))}</div>
      <details data-testid={name("choose-different-skill")}><summary className="cursor-pointer font-semibold">{conversation.changeSkills}</summary>{focusedSkillGrid}</details>
    </section>:<>{focusedSkillGrid}
      {focusedSkill!=="other"&&!!state.fields.skill&&<section className="space-y-2"><h3 className="font-semibold">{fc.chooseOption}</h3><div className="grid gap-2">{skillOptions(locale,focusedSkill,state.fields.skill).map((option,i)=>action("skill-idea-"+i,option,current({type:"chooseFocusedSuggestion",suggestion:{skill:focusedSkill,option:i===0?0:1},locale}),state.focusedSuggestion?.skill===focusedSkill&&state.focusedSuggestion.option===i))}</div></section>}
    </>}
    {action("families-open",fc.moreIdeas,current({type:"familyOpen"}))}
  </section>;

  return <main lang={locale} data-testid={name("route")} data-stage={state.stage} onClickCapture={continuedEditing}
    onChangeCapture={continuedEditing} onSubmitCapture={continuedEditing}
    className={(focused?"trial-page trial-shell focused-trial":guided?"trial-page trial-shell":"mx-auto max-w-2xl rounded-2xl border border-borderSubtle p-4 sm:p-6")+" min-w-0 space-y-4 break-words bg-canvas text-ink [&_summary]:min-h-[48px] [&_label:has(input[type=checkbox])]:min-h-[48px] [&_label:has(input[type=checkbox])]:cursor-pointer"}>
    {!focusedIntakeHeading&&<div className={guided ? "trial-heading" : "space-y-2"}>
    <h1 ref={heading} tabIndex={-1} className="text-xl font-extrabold outline-offset-4">{state.amountsHidden ? privacy.hidden : stageTitle}</h1>
    {(!focused||state.stage==="mode")&&<p className="text-sm text-inkMuted">{focused?fc.private:c.privatePractice}</p>}
    </div>}
    <div className={guided ? "trial-controls" : "space-y-2"}>
    <details open={!guided||undefined} data-testid={name("language-menu")} data-language-control=""><summary className="max-w-fit font-semibold">{words.language}: {languageNames[locale]}</summary><div className="flex flex-wrap gap-2" data-language-control="">
      {locales.map(language => <button key={language} type="button" className={btn} aria-pressed={locale === language}
        ref={button => { languageButtons.current[language] = button; }} data-testid={name("language-" + language)}
        lang={language} onClick={() => selectLanguage(language)}>{languageNames[language]}</button>)}
    </div></details>
    <div className={guided && state.audience === "adultPractice" ? "trial-privacy" : undefined}>
    {state.audience === "adultPractice" && <button type="button" className={btn} data-testid={name("amounts-visibility")}
      aria-describedby={name("amounts-scope")}
      onClick={toggleAmounts}>
      {guided && (state.amountsHidden ? <Eye aria-hidden="true" focusable="false" /> : <EyeOff aria-hidden="true" focusable="false" />)}
      {state.amountsHidden ? privacy.reviewShow : privacy.hide}
    </button>}
    {state.audience === "adultPractice" && <p id={name("amounts-scope")} role="status" className={focused&&!state.amountsHidden?"sr-only":"text-sm text-inkMuted"}>
      {state.amountsHidden ? privacy.paused : privacy.scope}
    </p>}
    </div>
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
    {state.stage === "mode" && <section className={guided ? "trial-entry space-y-3" : "space-y-3"}>
      {focused&&import.meta.env.VITE_ENABLE_LOCAL_OPENING_VOICE==="true"&&adultConfirmed&&state.audience==="adultPractice"&&requestedLocale===null&&<section className={speech.command==="available"||speech.readAloud?"space-y-2 rounded-xl border border-borderSubtle bg-surfaceRaised p-3":"text-sm text-inkMuted"} data-testid={name("voice-capability")} data-command={speech.command} data-dictation={speech.dictation}>
      <p role="status">{speech.command==="available"?(speech.dictation==="available"?speechText.available:speechText.commandOnly):speech.dictation==="available"?speechText.dictationOnly:speechText[speech.command]}</p>
      {(speech.command==="available"||speech.readAloud)&&<FocusedEntrySpeech locale={locale} basis={frame} commandReady={speech.command==="available"} readReady={speech.readAloud}
        isCurrent={()=>voiceGeneration.current===voiceBasis&&!queuedJourney.current&&!queuedLanguageDecision.current}
        returnFocus={()=>{if(voiceGeneration.current===voiceBasis)intentGrid.current?.querySelector("button")?.focus()}}
        onChoose={mode=>{if(voiceGeneration.current===voiceBasis&&openingCommandRender.current===commandRender&&committedCommandRender.current===commandRender)send(current({type:"mode",mode}))}}/>}
      </section>}
      {guided&&<div ref={intentGrid} className="trial-intent-grid">{entryModes.map(mode=>action("mode-"+mode,focused?fc.modes[mode]:c.modes[mode],current({type:"mode",mode}),
        state.openingLine.text?state.openingLine.selected===mode:undefined))}</div>}
      {!focused&&<><div className={guided ? "trial-opening space-y-1" : "space-y-1"}>
        <label htmlFor={name("opening-line")} className="block font-semibold">{entry.label}</label>
        <p id={name("opening-line-help")} className="text-sm text-inkMuted">{entry.help}</p>
        <textarea id={name("opening-line")} data-testid={name("opening-line")} ref={openingInput}
          className={input + " min-h-[76px]"} rows={2}
          maxLength={caseTextLimits.offer} autoComplete="off" spellCheck={false}
          aria-describedby={name("opening-line-help")} aria-invalid={state.openingLine.issue || undefined}
          value={state.openingLine.text} onChange={event => send(current({ type: "editOpeningLine", value: event.currentTarget.value }))} />
        {state.openingLine.issue && <p role="alert" data-testid={name("opening-line-issue")}>{entry.issue}</p>}
        {import.meta.env.VITE_ENABLE_LOCAL_OPENING_VOICE==="true" && guided && adultConfirmed && state.audience==="adultPractice" &&
          requestedLocale===null && !state.openingLine.issue && <OpeningPhraseReview
            allowPhrase={!state.openingLine.text} intents={{labels:c.modes,returnFocus:()=>{if(voiceGeneration.current===voiceBasis)intentGrid.current?.querySelector("button")?.focus();},choose:mode=>{
              if(voiceGeneration.current!==voiceBasis||openingCommandRender.current!==commandRender||committedCommandRender.current!==commandRender)return;
              send(current({type:"mode",mode}));
            }}}
            locale={locale} audience="adult" allowed basis={frame} isCurrent={()=>voiceGeneration.current===voiceBasis}
            onReturnToTyping={()=>{if(voiceGeneration.current===voiceBasis && committedCommandRender.current===commandRender)openingInput.current?.focus();}}
            onUse={words=>{if(voiceGeneration.current!==voiceBasis || queuedJourney.current || queuedLanguageDecision.current ||
              committedCommandRender.current!==commandRender || openingCommandRender.current!==commandRender || state.openingLine.text)return;
              send(current({type:"editOpeningLine",value:words})); openingInput.current?.focus();
            }}/>}

      </div>
      {onOpenOwner && state.audience === "adultPractice" && requestedLocale === null && !state.amountsHidden &&
        <button type="button" className={btn} data-testid="blueprint-owner-entry"
          onClick={() => {
            if (queuedJourney.current || queuedLanguageDecision.current || !clearFromCurrentRender()) return;
            onOpenOwner();
          }}>{import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" ? ({en:"Explore my fictional business",te:"నమూనా వ్యాపారాన్ని చూడండి",hi:"नमूना कारोबार देखें"})[locale] : ({ en: "Sign in to open my business", te: "నా వ్యాపారం తెరవడానికి సైన్ ఇన్ చేయండి", hi: "अपना कारोबार खोलने के लिए साइन इन करें" } as const)[locale]}</button>}
      {!guided && group(entry.choose, entryModes.map(mode => action("mode-" + mode, c.modes[mode], current({ type: "mode", mode }),
        state.openingLine.text ? state.openingLine.selected === mode : undefined)))}
      {reuseTargets.length > 0 && <div className="space-y-2">
        <p className="text-sm" id={name("opening-reuse-help")}>{entry.reuseHelp}</p>
        <div className="flex flex-wrap gap-2">{reuseTargets.map((target,index) => <button type="button" className={guided&&!reuse&&index===0?primary:btn}
          key={target} data-testid={name("opening-reuse-" + target)} aria-describedby={name("opening-reuse-help")}
          aria-pressed={reuse?.target === target} onClick={() => chooseOpeningWords(target)}>{entry.reuse[target]}</button>)}</div>
        {reuse && <div className="space-y-2 rounded-xl border border-borderSubtle p-3" data-testid={name("opening-reuse-preview")}>
          {reuse.canConfirm ? <p className="space-y-1" role="status">
            <strong className="block">{entry.readback} · {entry.reuse[reuse.target]}</strong>
            <span className="block whitespace-pre-wrap break-words" data-testid={name("opening-reuse-literal")}>{reuse.excerpt}</span>
          </p> : <p role="status" data-testid={name("opening-reuse-issue")}>{entry.tooLong}</p>}
          <div className="flex flex-wrap gap-2">
            {reuse.canConfirm && action("opening-reuse-confirm", entry.use, current({ type: "confirmOpeningReuse" }), undefined, true)}
            {action("opening-reuse-cancel", entry.cancelUse, current({ type: "cancelOpeningReuse" }))}
          </div>
        </div>}
      </div>}
      {(state.openingLine.text || state.openingLine.issue) && <div className="flex flex-wrap gap-2">
        {state.openingLine.selected && action("opening-line-continue", entry.next, current({ type: "confirmOpeningMode" }), undefined, reuseTargets.length===0&&!reuse?.canConfirm)}
        {action("opening-line-skip", entry.skip, current({ type: "skipOpeningLine" }))}
      </div>}
      </>}
    </section>}
    {focused&&state.stage==="offer"&&state.mode==="operate"&&!operatorPractice&&<section className="space-y-3">
      <p>{fc.existingNote}</p>
      <button type="button" className={primary+" w-full"} data-testid={name("private-one-order")} disabled={!ownerChoiceAvailable} onClick={()=>{
        if(!currentOwnerChoice())return;
        closeOwnerTasks();committedCommandRender.current=null;setOperatorPractice(true);
      }}>{fc.privateOrder}</button>
      {onOpenOwnerTask&&<section className="space-y-2 rounded-xl border border-borderSubtle p-3">
        <button type="button" className={btn+" w-full"} data-testid={name("existing-owner-tasks-toggle")}
          aria-expanded={ownerTaskLease!==null} aria-controls={name("existing-owner-tasks")} disabled={!ownerChoiceAvailable}
          onClick={toggleOwnerTasks}>{ownerTaskLease===null?existingTasksCopy.show:existingTasksCopy.hide}</button>
        <div id={name("existing-owner-tasks")} hidden={ownerTaskLease===null}>
          {ownerTaskLease!==null&&<AuthTestTaskMenu locale={locale} compact onChoose={target=>{
            if(!currentOwnerChoice()||ownerTaskLeaseRef.current!==ownerTaskLease)return;
            closeOwnerTasks();if(clearFromCurrentRender())onOpenOwnerTask(target);
          }}/>}
        </div>
      </section>}
    </section>}
    {state.stage === "offer" && state.mode==="discover"&&state.familyChoices&&<FamilyComparison draft={state.familyChoices} locale={locale}
          onEdit={e=>send(current(e))} onChoose={family=>send(current({type:"familyPick",family,locale}))} onClose={()=>send(current({type:"familyClose"}))}/>}
    {showOfferIntake && <form noValidate className={guided?"trial-intake":"space-y-4"} onSubmit={event => {
      event.preventDefault(); if(guided&&step<2){if(!focused||step!==0)moveStep(step===0?1:2);return;}
      if(guided){if(committedCommandRender.current!==commandRender||renderLease!==stepLease.current||queuedJourney.current)return;setReviewAttempt(n=>n+1);}
      send(current({ type: "checkOffer" }));
    }}>
      {guided&&(!focused||planningOpened||step>0)&&!waitingForOffer&&!discoveryNeedsIdea&&<IntakeProgress locale={locale} step={step} onMove={moveStep}/>}
      <div className="trial-step space-y-4">
      {guided&&<header>{focused?<h1 tabIndex={-1} ref={stepHeading} className="outline-offset-4">{focusedStepTitle}</h1>:<><h2 tabIndex={-1} ref={stepHeading}>{words.questions[step]}</h2><p className="text-inkMuted">{words.hints[step]}</p></>}{focused&&step===2&&reducedReview&&<p className="text-sm" data-testid={name("reduced-review")}>{fc.smaller}</p>}</header>}
      {(!guided||step===0)&&<>
      {batchHistory}
      {state.familyPick && <ChosenFamily picked={state.familyPick} locale={locale} onChange={()=>send(current({type:"familyCompareAgain"}))}/>}
      {state.mode==="discover"&&focused&&!state.fields.offer&&focusedSkillChoices}
      {state.mode === "discover" && !focused && <>
        {action("families-open",familyText("open",locale),current({type:"familyOpen"}))}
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
      {priorTrial}
      {state.revisedTrialPrice && <p data-testid={name("revised-trial-price")}>
        <strong>{revisionCopy.authoredPrice}:</strong> {state.revisedTrialPrice.text}
      </p>}
      {explainAuthoredOffer&&<p id={name("authored-offer-prompt")} data-testid={name("authored-offer-prompt")} className="text-sm">{inquiryCopy.authoredOfferPrompt}</p>}
      {focused&&state.mode==="discover"?<details data-testid={name("own-idea-disclosure")} open={discoveryOfferOpened||!!state.fields.offer||explainAuthoredOffer||speech.dictation==="available"}>
        <summary className="cursor-pointer font-semibold">{state.fields.offer?conversation.yourIdea:conversation.ownIdea}</summary>
        {field("offer",fc.editIdea,explainAuthoredOffer?name("authored-offer-prompt"):undefined)}
      </details>:field("offer", focused?(state.mode==="operate"?fc.operator:fc.offer):c.offer)}
      {spokenFields(state.mode==="discover"?[
        ...(!focused||showFocusedSkillField?[{id:"skill" as const,label:focused?fc.otherSkill:c.skill}]:[]),
        {id:"offer",label:focused?fc.editIdea:c.offer}
      ]:[{id:"offer",label:focused?(state.mode==="operate"?fc.operator:fc.offer):c.offer}])}
      {discoveryNeedsIdea&&<section className="space-y-2" data-testid={name("choose-before-batch")}>
        <p className="text-sm">{state.focusedSkill==="authored"&&state.fields.skill?inquiryCopy.authorOrObserve:inquiryCopy.chooseFirst}</p>
        {canReviewSkillObservation(state)&&<button type="button" className={primary} data-testid={name("skill-observation-open")} onClick={startDiscoveryObservation}>{inquiryCopy.observeFirst}</button>}
        {canReviewNoNamedSkillObservation(state)&&<button type="button" className={primary} data-testid={name("no-skill-observation-open")} onClick={startDiscoveryObservation}>{observationCopy.noSkillOpen}</button>}
      </section>}
      {earlyInquiry?<section className="space-y-3" data-testid={name("early-buyer-inquiry")}>
        <p className="text-sm">{inquiryCopy.note}</p>
        {state.buyerBasis
          ? <BuyerBasisPanel key={[activityRevision, sellRevision, offerRevision].join(":")} locale={locale} basis={state.buyerBasis} check={currentBuyerCheck} earlySuggestion={state.mode==="discover"?state.focusedSuggestion:null} rehearseReply={state.audience==="adultPractice"&&requestedLocale===null} onAction={earlyBuyerAction}/>
          : <button type="button" ref={buyerPrimary} className={primary+" w-full"} data-testid={name("buyer-open")} aria-expanded={false} onClick={()=>earlyBuyerAction({type:"openBuyer"})}>{inquiryCopy.open}</button>}
        {currentBuyerCheck&&<p className="font-semibold" role="status">{inquiryCopy.stop}</p>}
        {directNoSpendAvailable&&<button type="button" className={primary+" w-full"} data-testid={name("no-spend-next")} onClick={reviewWithoutMoney}>{conversation.startWithoutCosts}</button>}
        <p className="text-sm text-inkMuted" data-testid={name("optional-batch-tools")}>{conversation.costsLater}</p>
      </section>:focused?(!state.fields.offer?null:<details><summary>{fc.preSpend}</summary>{state.buyerBasis
        ? <BuyerBasisPanel key={[activityRevision, sellRevision, offerRevision].join(":")} locale={locale} basis={state.buyerBasis} check={state.buyerCheck} onAction={buyerAction}/>
        : <button type="button" className={btn} data-testid={name("buyer-open")} aria-expanded={false} onClick={()=>buyerAction({type:"openBuyer"})}>{bc.title}</button>}</details>):state.buyerBasis
        ? <BuyerBasisPanel key={[activityRevision, sellRevision, offerRevision].join(":")} locale={locale}
            basis={state.buyerBasis} check={state.buyerCheck} onAction={buyerAction} />
        : <button type="button" className={btn} data-testid={name("buyer-open")} aria-expanded={false}
            onClick={() => buyerAction({ type: "openBuyer" })}>{bc.title}</button>}
      {focused&&state.mode==="discover"&&state.fields.offer&&<details data-testid={name("change-skills")}><summary className="cursor-pointer font-semibold">{conversation.changeSkills}</summary>{focusedSkillChoices}</details>}
      {directNoSpendAvailable&&state.mode==="operate"&&<button type="button" className={primary+" w-full"} data-testid={name("no-spend-next")} onClick={reviewWithoutMoney}>{conversation.practiceWithoutCosts}</button>}
      </>}
      {(!guided||step===1)&&<fieldset className="max-w-full min-w-0 space-y-2 rounded-xl border border-borderSubtle p-3">
        {!focused&&<><legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{sc.size}</legend>
        {!guided&&<p className="text-sm">{sc.sizeHelp}</p>}</>}
        {focused&&<p className="text-sm text-inkMuted">{conversation.unknownIsFine}</p>}
        {field("unit", focused?fc.unit:sc.unit)}
      {spokenFields([{id:"unit",label:sc.unit}])}
        {numeric("quantity")}{guided?availableTime():numeric("availableMinutes")}{numeric("minutesPerUnit")}
      </fieldset>}
      {(!guided||step===2)&&<>{focused&&<><p className="text-sm text-inkMuted">{conversation.unknownIsFine}</p>{placeField("work")}{spokenFields([{id:"work",label:fc.work}])}</>}<details className="space-y-3 rounded-xl border border-borderSubtle p-3" ref={placesDisclosure} data-testid={name("scope")}>
        <summary className="min-h-[48px] cursor-pointer font-semibold">{focused?fc.places:channels.scope}</summary>
        <p className="text-sm">{focused?fc.unknownOther:pc.scopeHelp}</p>
        {placeRoles.filter(role=>!focused||role!=="work"&&(role!=="sell"||state.cashChoice!=="estimate")).map(role => <div key={role}>{placeField(role)}{focused&&state.places.work.state==="founderStated"&&action(role+"-same-as-work",fc.same,current({type:"text",field:role,value:state.places.work.label}))}</div>)}
        {!focused&&spokenFields(placeRoles.map(id=>({id,label:placeLabels[id]})))}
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
      {group(focused?fc.cash:c.cash, cashOptions.map(value => action("cash-" + value, focused?fc.cashChoices[value]:c.choices[value], current({ type: "cash", value }), state.cashChoice === value)))}
      {state.cashChoice === "estimate" && <div className="space-y-2 rounded-xl border border-borderSubtle p-3">
        {focused&&<section className="space-y-2"><h3 className="font-semibold">{localityCopy.question}</h3>
          {state.places.work.state==="founderStated"&&<button type="button" className={btn} data-testid={name("sell-same-as-work")} aria-pressed={state.places.sell.state==="founderStated"&&state.places.sell.label===state.places.work.label} onClick={()=>{if(committedCommandRender.current===commandRender&&state.places.work.state==="founderStated"){setDifferentSell(false);send(current({type:"text",field:"sell",value:state.places.work.label}))}}}>{localityCopy.same}</button>}
          <button type="button" className={btn} data-testid={name("sell-different")} onClick={()=>{if(committedCommandRender.current===commandRender){setDifferentSell(true);send(current({type:"text",field:"sell",value:""}))}}}>{localityCopy.different}</button>
          {(differentSell||state.places.work.state!=="founderStated"||state.places.sell.state==="founderStated"&&state.places.sell.label!==state.places.work.label)&&placeField("sell")}
          <button type="button" className={btn} data-testid={name("sell-unknown")} aria-pressed={state.places.sell.state==="unknown"} onClick={()=>{
            if(committedCommandRender.current===commandRender){setDifferentSell(false);send(current({type:"placeState",role:"sell",value:"unknown"}));}
          }}>{optionalIntakeWords[locale].sellUnknown}</button>
        </section>}
        <p className="text-sm text-inkMuted">{optionalIntakeWords[locale].costs}</p>
        {guided&&(state.places.work.state!=="founderStated"||state.places.sell.state!=="founderStated")&&<p data-testid={name("cost-place-note")} className="text-sm text-inkMuted">{noviceIntakeCopy[locale].locations}</p>}
        {guided&&state.costTerms==="partial"&&state.places.work.state==="founderStated"&&state.places.sell.state==="founderStated"&&
          (state.numbers.unitCost?.text||state.numbers.fixedCost?.text)&&<p data-testid={name("cost-terms-review")} role="status" className="text-sm font-semibold">{noviceIntakeCopy[locale].termsReview}</p>}
        {numeric("unitCost", true)}
        {group(focused?fc.terms:sc.terms, allTerms.map(value => action("terms-" + value, value==="partial"?optionalIntakeWords[locale].partial:focused?fc.termsChoices[value]:sc.costTerms[value], current({ type: "terms", value }), state.costTerms === value)))}
        {state.costTerms !== "noOther" && numeric("fixedCost", true)}
        {numeric("businessCash", true)}
        {!focused&&state.costTerms === "partial" && <p className="text-sm">{sc.afterReduce}</p>}
      </div>}
      </>}
      {import.meta.env.VITE_ENABLE_LOCAL_OPENING_VOICE==="true"&&guided&&adultConfirmed&&<div ref={intakeVoiceAnchor} data-testid="intake-voice-tools"/>}
      <div className="flex flex-wrap justify-end gap-2">
      {guided && step>0&&<button type="button" className={btn} data-testid={name("step-back")} onClick={()=>moveStep(step===2?1:0)}>{words.back}</button>}
      {discoveryNeedsIdea||waitingForOffer?null:guided&&step<2?<button key="continue" type="button" className={earlyInquiry||directNoSpendAvailable?btn:primary} data-testid={name("step-next")} onClick={event=>{event.preventDefault();moveStep(step===0?1:2);}}>{earlyInquiry?inquiryCopy.next:focused&&state.mode==="operate"&&step===0?conversation.planCosts:focused&&step===1&&!state.fields.unit&&[state.numbers.quantity,state.numbers.availableMinutes,state.numbers.minutesPerUnit].every(value=>!value?.text)?conversation.skipUnknown:focused?fc.next:words.next}</button>:
        <button key="review" type="submit" className={primary} data-testid={name("review-offer")}>{focused?fc.review:c.check}</button>}
      </div></div>
    </form>}
    {observation && <section className="space-y-3 rounded-xl border border-borderSubtle p-4"
      aria-label={observationCopy.title} data-testid={name("skill-observation")} data-status={observation.paused ? "paused" : "reviewed"}>
      {observation.basis !== "noNamedSkill" && <p><strong>{observationCopy.skill}:</strong>{" "}
        <span className="whitespace-pre-wrap break-words" data-testid={name("skill-observation-words")}>{state.fields.skill}</span></p>}
      {observation.paused ? <p role="status">{observationCopy.paused}</p> : <>
        <p className="text-sm">{observationCopy.boundary}</p>
        <p data-testid={name("skill-observation-basis")}>{observationCopy.basis[observation.basis]}</p>
        <p data-testid={name("skill-observation-step")}>{state.focusedSkill==="authored"&&observation.basis!=="noNamedSkill"?observationCopy.steps.noNamedSkill:observationCopy.steps[observation.basis]}</p>
        {state.focusedSkill==="authored"&&observation.basis!=="noNamedSkill"?null:state.discoveryTrial
          ? <DiscoveryTrialPanel draft={state.discoveryTrial}
            skill={observation.basis === "noNamedSkill" ? null : state.fields.skill} locale={locale}
            onAction={next => {
              if (committedCommandRender.current === commandRender) send(skillAction(next));
            }} />
          : action("discovery-open", discovery.open, skillAction({ type: "openDiscoveryTrial" }))}
      </>}
      <div className="flex flex-wrap gap-2">
        {!observation.paused && action("skill-observation-pause", observationCopy.pause, skillAction({ type: "pauseSkillObservation" }))}
        {observation.basis === "noNamedSkill"
          ? action("no-skill-observation-back", observationCopy.back, skillAction({ type: "backToDiscovery" }))
          : action("skill-observation-author", observationCopy.author, skillAction({ type: "authorOwnOffer" }))}
      </div>
    </section>}
    {state.stage === "review" && state.plan && <>
      {showRetiredSourceNotice && <FixtureSourceNotice locale={locale} status="fixtureRetired" emphasized />}
      {fixtureStatus === "fixtureRetired" && !customerStep && state.customerCheck?.finding &&
        <aside data-testid={name("source-retired-buyer-note")} className="rounded-xl border border-borderSubtle p-3">
          <strong>{({ en: "Your earlier buyer note", te: "మీ ముందరి కొనుగోలుదారు గమనిక", hi: "आपका पहले का ग्राहक नोट" } as const)[locale]}:</strong>{" "}
          {customerCheckCopy[locale].findings[state.customerCheck.finding]}
        </aside>}
      {guided&&focusedDecision}
      {guided&&state.familyPick&&supplierFirst(state.familyPick)&&<ChosenFamily picked={state.familyPick} locale={locale} onChange={()=>send(current({type:"familyCompareAgain"}))}/>}
      {guided&&!focused&&reviewActions}
      {guided&&rationale&&import.meta.env.VITE_ENABLE_LOCAL_DECISION_READ_ALOUD==="true"&&state.audience==="adultPractice"&&requestedLocale===null&&
       (!focused||speech.readAloud?<DecisionReadAloud inline locale={locale} reason={rationale.reason} next={rationale.next} basis={voiceBasis} current={()=>voiceGeneration.current===voiceBasis&&!queuedLanguageDecision.current&&!queuedJourney.current}/>:<section className="space-y-1"><p className="font-semibold">{focusedSpokenRationale[locale].reasons[rationale.reason]}</p><p>{focusedSpokenRationale[locale].steps[rationale.next]}</p><p className="text-sm text-inkMuted" data-testid={name("read-unavailable")}>{speechText.readUnavailable}</p></section>)}
      {guided && state.customerCheck && <div ref={customerTaskRef} tabIndex={-1} className="trial-active-task">{customerStep}</div>}
      {guided && !state.customerCheck && !focused&&customerStep}
      {guided&&adultConfirmed&&state.mode!=="operate"&&requestedLocale===null&&focused&&!planningOpened&&state.plan.cash.state==="noSpend"&&
       <GuidedContinuation key={state.revision+":"+state.displayRevision+":"+state.outcomeRevision+":"+locale}
        locale={locale} stage="review" compact={!focused} isCurrent={continuationCurrent} onDailyPractice={startDailyPractice} onOpenCheck={preSpend?.reviewIdentity?openSetupCheck:undefined}/>}
      {focused&&reviewActions}
      {focused&&!state.customerCheck&&customerStep}
      {guided&&adultConfirmed&&state.mode!=="operate"&&requestedLocale===null&&(!focused||planningOpened||state.plan.cash.state!=="noSpend")&&
       <GuidedContinuation key={state.revision+":"+state.displayRevision+":"+state.outcomeRevision+":"+locale}
        locale={locale} stage="review" isCurrent={continuationCurrent} onDailyPractice={startDailyPractice} onOpenCheck={preSpend?.reviewIdentity?openSetupCheck:undefined}/>}
      <ReviewDetails ref={(node:HTMLElement|null)=>{reviewTools.current=node}} className={guided ? "trial-review-details" : undefined} {...(guided ? { open: false } : {})}>
        {guided && <summary data-testid={name("review-details")} className="min-h-[48px] font-semibold cursor-pointer">{focused?fc.detail:({en:"Trial details and other checks",te:"చిన్న పరీక్ష వివరాలు, ఇతర తనిఖీలు",hi:"छोटे टेस्ट की जानकारी और बाकी जाँच"} as const)[locale]}</summary>}
      {state.familyPick && (!guided||!supplierFirst(state.familyPick)) && <ChosenFamily picked={state.familyPick} locale={locale} onChange={()=>send(current({type:"familyCompareAgain"}))}/>}
      {batchHistory}
      {priorTrial}
      {planSummary()}
      {state.priorTrialFinding && !paperOnly && <RevisedTrialComparison
        key={state.revision + ":" + state.displayRevision + ":" + firstCycleStamp(state).estimateRevision}
        original={state.priorTrialCost} revised={currentTrialCostForComparison(state)} locale={locale} />}
      {state.buyerCheck?.scope.caseRevision === state.plan.packet.caseRevision &&
        <BuyerBasisCheck locale={locale} reviewed={state.buyerCheck} />}
      {(!focused||import.meta.env.VITE_ENABLE_LOCAL_DECISION_READ_ALOUD!=="true")&&!handoverHold && trialReview && rationale && <details className="space-y-2 rounded-xl border border-borderSubtle p-3"
        key={"rationale:" + trialReview.scope.caseRevision + ":" + trialReview.scope.displayRevision} data-testid={name("private-trial-rationale")}>
        <summary className="flex min-h-[48px] cursor-pointer items-center font-semibold">{why.open}</summary>
        <p data-testid={name("private-trial-reason")}>{why.reasons[rationale.reason]}</p>
        <p data-testid={name("private-trial-next")}>{why.steps[rationale.next]}</p>
        {!guided&&import.meta.env.VITE_ENABLE_LOCAL_DECISION_READ_ALOUD==="true" && state.audience==="adultPractice" && !state.amountsHidden && requestedLocale===null &&
          <DecisionReadAloud locale={locale} reason={rationale.reason} next={rationale.next} basis={voiceBasis}
            current={()=>voiceGeneration.current===voiceBasis&&!queuedLanguageDecision.current&&!queuedJourney.current}/>}
        <p className="text-sm text-inkMuted">{why.boundary}</p>
      </details>}
      {!guided && customerStep}
      {basis?.phase === "review" && state.mode === "critique" && preSpend?.reviewIdentity
        ? <IdeaDifferenceReview key={state.revision + ":" + state.displayRevision} locale={locale}
          context={ideaDifferenceContext(state.plan.packet, state.revision, state.displayRevision, preSpend.reviewIdentity)}
          isCurrent={() => committedCommandRender.current === commandRender && !queuedJourney.current && !queuedLanguageDecision.current}
          renderBasis={idea => <DecisionBasisReadout basis={basis} locale={locale} idea={idea} sourceStatus={detailsSourceStatus} />} />
        : basis?.phase === "review" ? <DecisionBasisReadout basis={basis} locale={locale} sourceStatus={detailsSourceStatus} />
          : <p className="text-sm">{c.noVerifiedFacts}</p>}
      {preSpend?.reviewIdentity && <PreSpendCheck openRequest={activeSetupCheck?.kind==="rules"?activeSetupCheck:undefined} locale={locale} reviewIdentity={preSpend.reviewIdentity}
        caseRevision={preSpend.caseRevision} currentRevision={state.revision} displayRevision={preSpend.displayRevision}
        activity={state.plan.packet.offer} work={state.plan.packet.places.work} asOf={state.plan.packet.asOf}
        currentVisit={() => committedCommandRender.current === commandRender && !queuedJourney.current && !queuedLanguageDecision.current} />}
      {preSpend?.reviewIdentity && <UsableSupplyCheck locale={locale} reviewIdentity={preSpend.reviewIdentity}
        onGap={!preSpend.cash.noSpend && preSpend.asOf ? next => {
          if (committedCommandRender.current === commandRender && !queuedJourney.current) setStockGap(next);
        } : undefined}
        caseRevision={preSpend.caseRevision} currentRevision={state.revision} displayRevision={preSpend.displayRevision}
        estimateRevision={firstCycleStamp(state).estimateRevision} />}
      {handoverCheck && <FirstHandoverPlan basis={handoverCheck.basis} locale={locale}
        control={{ frame: handoverCheck.frame, send: command => {
          if (committedCommandRender.current === commandRender) send({ type: "firstHandover", command, stamp: handoverCheck.stamp });
        } }} />}
      </ReviewDetails>
      {handoverNote && <p data-testid={name("first-handover-hold")}  data-state={handoverHold} role="status">{handoverNote}</p>}
      {resourceNeedsCheck(state.plan.resource) && <p className="rounded-xl bg-surfaceSubtle p-3"
        data-testid={name("resource-next")} role="status">
        {state.plan.resource === "unavailable" ? resources.unavailableNext : resources.unsureNext}
      </p>}
      {otherChecksAvailable&&(guided&&!focused?<details className="space-y-2 rounded-xl border border-borderSubtle p-3" open={state.sellerCheck.open||state.deliveryCheck.open}>
        <summary className="min-h-[48px] cursor-pointer font-semibold" data-testid={name("other-checks")}>{noviceIntakeCopy[locale].moreChecks}</summary>{otherChecks}
      </details>:otherChecks)}
      {!guided&&reviewActions}
    </>}
    {state.stage === "practice" && <>
      {!focused&&planSummary()}
      {handoverNote && <p data-testid={name("first-handover-hold")} data-state={handoverHold} role="status">{handoverNote}</p>}
      {paperOnly ? <>
        <div data-testid={name("cycle-paper-step")}>
          {customerStep ?? <p role="status">{state.firstCyclePaperPaused ? cycleCopy.paperPaused : cycleCopy.paperStep}</p>}
        </div>
        {!state.firstCyclePaperPaused && action("cycle-paper-pause", c.decisions.pause, current({ type: "pauseFirstCyclePaper" }))}
      </> : canContinueCurrentPractice(state) && <>
        <p>{c.practice}</p>
        {state.retryCue && <p className="rounded-xl bg-surfaceSubtle p-3" data-testid={name("recovery-practice")}>
          <strong>{rc.practice}</strong> {rc.steps[state.retryCue]}
        </p>}
        {group(focused?fc.handover:c.handover, (state.mode === "operate" ? handoverOutcomes : nonOperatorHandovers).map(value =>
          action("handover-" + value, focused?fo.handover[value]:c.handovers[value], current({ type: "handover", value }), state.handover === value)))}
        {state.handover === "handedOver" && group(focused?fc.payment:c.payment,
          payments.map(value => action("payment-" + value, focused?fo.payment[value]:c.payments[value], current({ type: "payment", value }), state.payment === value)))}
      </>}
      <div className={guided ? "trial-decision-actions" : "flex flex-wrap gap-2"}>
        {canContinueCurrentPractice(state) && (!focused||paperOnly||state.handover!==null&&(state.handover!=="handedOver"||state.payment!==null)) && action("next-receipt", focused?fc.nextDecision:c.result, current({ type: "reviewResult" }), undefined, true)}
        {action("edit", itemized ? cycleCopy.revise : focused?fo.edit:c.edit, current({ type: "editOffer" }))}
      </div>
      {focused&&<details><summary>{fc.math}</summary>{planSummary()}</details>}
    </>}
    {state.stage === "receipt" && state.receipt && <>
      {showRetiredSourceNotice && <FixtureSourceNotice locale={locale} status="fixtureRetired" emphasized />}
      {!focused&&state.receipt.reason !== "buyerCancelled" && planSummary()}
      <div ref={receiptSummary} tabIndex={-1} className="space-y-2" data-testid={name("receipt")} data-case-revision={state.receipt.caseRevision}
        data-outcome-revision={state.receipt.outcomeRevision}
        data-reason={receiptHandoverHold ? "firstHandoverReviewRequired" : cycleHold ? "firstCycleReviewRequired"
          : state.timingReviewRequired ? "cashTimingReviewRequired" : nextBatchShort ? "nextBatchCashShort" : state.receipt.reason}
        data-suggested={receiptHandoverHold || holdForCash || cycleHold ? "revise" : state.receipt.suggested} data-chosen={state.receipt.chosen ?? undefined}>
        <p className="font-semibold">{(focused?fo.decision:c.decisions)[receiptHandoverHold || holdForCash || cycleHold ? "revise" : state.receipt.suggested]}</p>
        <p><strong>{c.binding}:</strong> {receiptHandoverHold ? handoverNote : cycleHold ? cycleNote : state.timingReviewRequired
          ? privacy.cashRecheck : nextBatchShort ? (itemized ? datedCopy.short : tc.shorter) : c.reasons[state.receipt.reason]}</p>
        <p data-testid={name("rehearsal-outcome")}>{state.receipt.handover
          ? <>{c.handovers[state.receipt.handover]}{state.receipt.payment && <> · {c.payments[state.receipt.payment]}</>}</>
          : sc.noHandover}</p>
        <p><strong>{c.next}:</strong> {receiptHandoverHold ? c.decisions.revise : cycleHold ? cycleCopy.revise : state.timingReviewRequired ? privacy.cashNext
          : nextBatchShort && itemized ? datedCopy.short : c.steps[nextBatchShort ? "smallerOrPause" : state.receipt.next]}</p>
      </div>
      {!focused&&basis?.phase === "receipt" && <DecisionBasisReadout basis={basis} locale={locale} sourceStatus={detailsSourceStatus} />}
      <div className="flex flex-wrap gap-2">
        {choices.filter(value => journeyAllowsReceiptChoice(state, value))
          .map(value => action("choose-" + value, focused?fo.decision[value]:c.decisions[value], current({ type: "choice", value }), state.receipt?.chosen === value))}
      </div>
      {focused&&<details><summary>{fc.math}</summary>{state.receipt.reason!=="buyerCancelled"&&planSummary()}{basis?.phase==="receipt"&&<DecisionBasisReadout basis={basis} locale={locale} sourceStatus={detailsSourceStatus}/>}</details>}
      {guided&&adultConfirmed&&state.mode!=="operate"&&requestedLocale===null&&
       <GuidedContinuation key={state.revision+":"+state.displayRevision+":"+state.outcomeRevision+":"+locale}
        locale={locale} stage="receipt" isCurrent={continuationCurrent} onDailyPractice={startDailyPractice}/>}
      {state.receipt.chosen && <p role="status">{focused?fo.decision[state.receipt.chosen]:c.decisions[state.receipt.chosen]}. {c.selected}</p>}
      {import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" && onDemoTransfer && state.receipt.chosen && state.audience==="adultPractice" && !state.amountsHidden && requestedLocale===null &&
       <section className="rounded-xl border border-primary bg-primarySoft p-4 space-y-3" data-testid={name("demo-handoff-review")}>
         <p>{demoWords(locale).handoffNote}</p>
         <button type="button" className={primary} data-testid={name("demo-transfer-case")} onClick={()=>{
           if(queuedJourney.current||queuedLanguageDecision.current||committedCommandRender.current!==commandRender)return;
           const t=issueDemoTransfer(state,locale);
           if(t&&clearFromCurrentRender())onDemoTransfer(t);
         }}>{demoWords(locale).handoff}</button>
       </section>}
      {import.meta.env.VITE_RENDER_AUTH_TEST==="true"&&onTestPlanHandoff&&state.receipt.chosen&&state.audience==="adultPractice"&&requestedLocale===null&&
        <section className="rounded-xl border border-primary bg-primarySoft p-3 space-y-2" data-testid={name("test-plan-handoff")}>
          <p>{({en:"Carry the name and written details of this first customer trial to a Test account. You will sign in and check exactly what to save. No practice money, quantity, price, order, customer result or launch approval transfers.",te:"ఈ మొదటి చిన్న పరీక్ష పేరు, రాసిన పని వివరాలు టెస్ట్ ఖాతాలోకి తీసుకెళ్లండి. సైన్ ఇన్ అయిన తర్వాత ఏమి సేవ్ చేయాలో చూస్తారు. అభ్యాసంలోని డబ్బు, సంఖ్యలు, ధర, ఆర్డర్, కొనేవారి స్పందన లేదా వ్యాపారం మొదలుపెట్టే అనుమతి వెళ్లవు.",hi:"इस पहले छोटे ग्राहक टेस्ट का नाम और लिखी बातें टेस्ट खाते में ले जाएँ। साइन इन के बाद ठीक क्या सेव करना है, जाँचेंगे। अभ्यास की रकम, मात्रा, भाव, ऑर्डर, ग्राहक की प्रतिक्रिया या कारोबार शुरू करने की मंज़ूरी नहीं जाएगी।"})[locale]}</p>
          <button type="button" className={primary} data-testid={name("test-plan-carry")} onClick={()=>{
            if(queuedJourney.current||queuedLanguageDecision.current||committedCommandRender.current!==commandRender||requestedLocale!==null)return;
            const envelope=issueAuthTestPlanHandoff(state,locale);
            if(envelope&&clearFromCurrentRender())onTestPlanHandoff(envelope);
          }}>{({en:"Sign in and review this trial plan",te:"సైన్ ఇన్ చేసి ఈ చిన్న పరీక్ష ప్లాన్ చూడండి",hi:"साइन इन करें और इस छोटे टेस्ट का प्लान जाँचें"})[locale]}</button>
        </section>}
      {onOpenRecords && state.audience === "adultPractice" && requestedLocale === null && <section className="rounded-xl border border-borderSubtle p-3 space-y-2">
        <p id={name("records-boundary")} data-testid={name("records-boundary")}>{import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" ? ({en:"Open a separate fictional business; this rehearsal will not become a real record.",te:"ఇది వేరే నమూనా వ్యాపారం. అభ్యాసం నిజమైన రికార్డు కాదు.",hi:"अलग नमूना कारोबार खोलें। अभ्यास असली रिकॉर्ड नहीं बनेगा।"})[locale] : realRecordsCopy[locale].boundary}</p>
        <button type="button" className={btn} data-testid={name("open-records")}
          aria-describedby={name("records-boundary")} onClick={() => {
            // Reject retired or same-batch edited/hidden/language-changing receipts.
            // Navigation receives no draft, receipt, revision or founder data.
            if (queuedJourney.current || queuedLanguageDecision.current ||
                state.amountsHidden || state.stage !== "receipt" || !state.receipt ||
                requestedLocale !== null || !clearFromCurrentRender()) return;
            onOpenRecords();
          }}>{import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" ? ({en:"Explore fictional business records",te:"నమూనా వ్యాపార రికార్డులు చూడండి",hi:"नमूना कारोबार के रिकॉर्ड देखें"})[locale] : import.meta.env.VITE_RENDER_AUTH_TEST==="true"&&onTestPlanHandoff?({en:"Open My Business without this trial",te:"ఈ చిన్న పరీక్ష లేకుండా నా వ్యాపారం తెరవండి",hi:"यह छोटा टेस्ट लिए बिना मेरा कारोबार खोलें"})[locale]:focused?fc.owner:realRecordsCopy[locale].label}</button>
      </section>}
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
      {itemized && state.receipt.handover === "handedOver" && (datedCost ? <>
        <button type="button" className={btn} data-testid={name("dated-cycle-toggle")}
          aria-expanded={state.receiptTiming !== null} aria-controls={state.receiptTiming ? name("dated-cycle-section") : undefined}
          onClick={() => timingAction({ type: state.receiptTiming ? "closeTiming" : "openTiming" })}>
          {state.receiptTiming ? datedCopy.close : datedCopy.open}
        </button>
        {state.receiptTiming && <DatedCycleCashTiming panel={state.receiptTiming} locale={locale}
          cost={datedCost} onAction={timingAction} />}
      </> : <p data-testid={name("cycle-timing-unavailable")}>{cycleCopy.timing}</p>)}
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
      {batch && <section aria-label={batchCopy.title} className="space-y-2">
        <button type="button" className={btn} data-testid={name("draft-next-batch")}
          aria-expanded={batch.picks !== null} aria-controls={batch.picks ? name("next-batch-scope") : undefined}
          onClick={() => batchAction({ type: "open" })}>{batchCopy.open}</button>
        {batch.picks && <fieldset id={name("next-batch-scope")} data-testid={name("next-batch-scope")}
          className="max-w-full min-w-0 space-y-2 rounded-xl border border-borderSubtle p-3">
          <legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{batchCopy.title}</legend>
          <p>{batchCopy.boundary}</p>
          <label className="flex min-h-[48px] items-start gap-2 py-2">
            <input type="checkbox" className="mt-1 size-5" data-testid={name("next-batch-keep-offer")}
              checked={batch.picks.includes("offerUnit")} onChange={() => batchAction({ type: "toggleScope", pick: "offerUnit" })} />
            <span className="min-w-0 break-words">{batchCopy.carryOffer}: {batch.offer} · {batch.unit}</span>
          </label>
          {placeRoles.map(role => {
            const place = batch.places[role];
            return place.state === "founderStated" && <label key={role} className="flex min-h-[48px] items-start gap-2 py-2">
              <input type="checkbox" className="mt-1 size-5" data-testid={name("next-batch-keep-" + role)}
                checked={batch.picks?.includes(role) ?? false} onChange={() => batchAction({ type: "toggleScope", pick: role })} />
              <span className="min-w-0 break-words">{batchCopy.carryRole} ({placeLabels[role]}): {place.label}</span>
            </label>;
          })}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primary} data-testid={name("next-batch-confirm")}
              onClick={() => batchAction({ type: "confirm" })}>{batchCopy.confirm}</button>
            <button type="button" className={btn} data-testid={name("next-batch-cancel")}
              onClick={() => batchAction({ type: "cancel" })}>{batchCopy.cancel}</button>
          </div>
        </fieldset>}
      </section>}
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