import {redactFounderText} from "../features/cofounder_context/founder-text-redaction";
import {
  Camera,
  LogIn,
  Mic,
  Send,
  Square, BookOpen, ChevronRight, Sprout, Utensils, GraduationCap, ReceiptText, Upload, Wallet, Check, X,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getDaybookCopy } from "../i18n/daybookCopy";
import "../styles/cofounder-v2.css";
const FounderTools = lazy(() => import("../components/FounderTools").then(m => ({default:m.FounderTools})));
import type { LocalComposerReviewScope } from "../features/cofounder_context/LocalContextReview";
import { demoSamples,demoWords,demoPrompt,parseDemoRequest } from "../demo/joinedDecision";
import type { FinalVoiceCandidate } from "../features/cofounder_context/finalVoiceTranscript";
import type { PlannerFixturePort } from "../features/cofounder_context/planner-ui-contract";
import type { PlannerLocalApiPort } from "../features/cofounder_context/planner-local-api";
import {ownerPlannerProfileEnabled,type OwnerPlannerPort,type OwnerLiveCaseProjection} from "../features/cofounder_context/planner-owner-live-api";
const OwnerPlannerSurface=ownerPlannerProfileEnabled()?lazy(()=>import("../features/cofounder_context/OwnerPlannerConversationSurface")):null;
const PlannerConversationSurface=import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE==="true"||import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API==="true"
  ? lazy(()=>import("../features/cofounder_context/PlannerConversationSurface")) : null;


const localContextReviewEnabled = import.meta.env.VITE_ENABLE_COFOUNDER_LOCAL_CONTEXT_REVIEW === "true";
const LocalContextReview = localContextReviewEnabled ? lazy(() => import("../features/cofounder_context/LocalContextReview")) : null;
const reviewedIntentEnabled = import.meta.env.VITE_ENABLE_COFOUNDER_REVIEWED_INTENT_STREAM === "true";
const reviewedCritiqueV2Enabled = import.meta.env.VITE_ENABLE_COFOUNDER_REVIEWED_CRITIQUE_V2 === "true";
const finalVoiceTextReviewEnabled = localContextReviewEnabled && import.meta.env.VITE_ENABLE_COFOUNDER_FINAL_VOICE_TEXT_REVIEW === "true";
const FinalVoiceTextReview = finalVoiceTextReviewEnabled ? lazy(()=>import("../features/cofounder_context/FinalVoiceTranscriptReview").then(m=>({default:m.FinalVoiceTranscriptReview}))) : null;
type CurrentVoiceReview = Readonly<{scope:{live:boolean};generation:number;candidate:FinalVoiceCandidate}>;

import {
  apiClient, ApiError, COOKIE_SESSION_SENTINEL,
  type CoFounderActiveBusinessInput,
  type CoFounderHistoryTurn,
  type CoFounderContextInput,
  type CoFounderSchemeMatch, type CoFounderStreamEvent, type CoFounderFinalTurnPayload, type CoFounderProposal,
  type CoFounderTurnResponse,
} from "../api/client";
import { policyPresentation, retainedBusinessNarrative, retainedPolicyCopy, turnHasLegacyPolicy } from "../features/cofounder_context/retainedPolicyView";
import {followUpQuestion,followUpCaption,referenceCaption,notebookTopics,referenceOnly,topicForReturnedIntent,type FollowUpTopic} from "../features/cofounder_context/followUpQuestions";
import {starterQuestions,type ComposerQuestion} from "../features/cofounder_context/starterQuestions";
import {usePersonalContextReview} from "../features/cofounder_context/PersonalContextReview";
import type {ReceiptRequest} from "../app/signedReceiptNavigation";
import {ReturningOwnerStart,otherOwnerTopics} from "../features/cofounder_context/ReturningOwnerStart";
import { COFOUNDER_STAGES, currentPlanSummary } from "../app/coFounderStore";
import type {
  ApprovedBusinessPlan,
  ApprovedLedgerEntry,
  ApprovedProfitCheck,
  CoFounderSavedState,
} from "../app/coFounderStore";
import type { CapitalFirewallViewState } from "../app/SessionProvider";
import {
  CoFounderProposalCard,
  type VerifiedProfitView,
  type EditedBusinessApproval,
  type EditedMoneyApproval,
  type EditedProfitApproval,
} from "../components/CoFounderProposalCard";
import {sameProfitInputs} from "../features/cofounder_context/profit-inputs";
import { ListenPill } from "../components/ListenPill";
import type { Language, TranslationBundle } from "../i18n";
import { formatInr, humanizeActionType } from "../i18n/humanize";
import { audioController } from "../voice/audioController";
import { getAudioFilenameForMime, createVoiceCaptureController, type VoiceCaptureController } from "../voice/capture";

type ExpectedMoney = { actionType: ApprovedLedgerEntry["actionType"]; amountInr: string; venture: string | null };
export interface CoFounderTurnEntry {
  ventureAtRequest?: string | null;
  /** Exact durable setup receipt on this card; null means no verified ID yet. */
  linkedVentureId?: string|null;
  turn: CoFounderTurnResponse;
  userText: string;
  requestBusiness?: CoFounderActiveBusinessInput;
  status: "pending" | "saving" | "approved" | "cancelled" | "unknown";
  savedMessage?: string;
  extraProposals?: CoFounderProposal[];
  subCards?: Record<string, {status: CoFounderTurnEntry["status"]; savedMessage?:string; verifiedProfit?:VerifiedProfitView; expectedMoney?:ExpectedMoney; linkedVentureId?:string|null}>;
  officialResources?: ReadonlyArray<{record_id:string;title:string;source_label:string;source_url:string;locale:string}>;
  example?: boolean;
  verifiedProfit?: VerifiedProfitView;
}

interface CoFounderWorkspaceProps {
  // Only a test harness may inject this proposed port; no production API or
  // Render wiring until the actual server planner contract is reviewed.
  plannerFixture?: PlannerFixturePort;
  plannerLocalApi?: PlannerLocalApiPort;
  ownerPlannerLiveProfile?:boolean;
  ownerPlannerPort?:OwnerPlannerPort;
  ownerPlannerInitialCase?:OwnerLiveCaseProjection|null;
  ownerPlannerInitialSource?:"resume"|"continuity";
  onOpenOwnerPlannerSaved?:(ventureId:string)=>void;
  onOpenPlannerSaved?: (ventureId:string)=>void;
  compactVoiceOnly?: boolean;
  voiceAllowed?: boolean;
  onAnswerReady?: () => void;
  onResolvedContext?: (res: CoFounderTurnResponse) => void;
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  slowVoice: boolean;
  hideAmounts: boolean;
  registerLocalContextPrivacy?: (retire: () => void) => () => void;
  authToken: string | null;
  practiceMode: boolean;
  authenticated: boolean;
  businessCategory: string;
  offeringName: string;
  entryMode?: "start_new" | "already_running";
  dailyHours: number|null;
  capitalFirewall: CapitalFirewallViewState | null;
  fallbackBusinessLimitInr: number;
  fallbackTotalSavingsInr?: number;
  fallbackHouseholdReserveInr: number;
  savedState: CoFounderSavedState;
  turns: CoFounderTurnEntry[];
  onTurnsChange: React.Dispatch<React.SetStateAction<CoFounderTurnEntry[]>>;
  onBusinessApproved: (plan: ApprovedBusinessPlan, source: "remote" | "device") => void;
  onProfitApproved: (check: ApprovedProfitCheck, source: "remote" | "device", venture: string | null) => void;
  onMoneyApproved: (entry: ApprovedLedgerEntry, venture: string | null) => void;
  onSchemesChecked: (schemes: CoFounderSchemeMatch[]) => void;
  onOpenAuth: () => void;
  onOpenBillScanner: () => void;
  onOpenMyBusiness: () => void;
  onOpenLinkedBusiness?: (ventureId:string)=>void;
  onOpenOwnerRecords?:()=>void;
  returningOwnerReady?:boolean;
  onOpenReceipt?: (request:ReceiptRequest)=>void;
  onCaptionUpdate: (caption: string) => void;
}

/** One approval surface per wire draft. Keep IDs stable across edits and confirmed absences. */
function moneyRows(turn: CoFounderTurnEntry, proposal: CoFounderProposal) {
  const drafts = proposal.money_drafts ?? [];
  const related = [turn.turn.proposal, ...(turn.extraProposals ?? [])].flatMap(p => p?.money_drafts ?? []);
  return drafts.map((draft, index) => {
    const operationId = `cofounder-${turn.turn.turn_id}-${draft.action_id}`;
    const valid = !!draft.action_id && operationId.length <= 120 && related.filter(d => d.action_id === draft.action_id).length === 1;
    return {key: valid ? operationId : `invalid:${proposal.proposal_id}:${index}`,
      proposal: {...proposal, money_drafts:[draft], can_approve: valid && proposal.can_approve}};
  });
}
function ownsMoneyRow(turn: CoFounderTurnEntry, key: string) {
  return [turn.turn.proposal, ...(turn.extraProposals ?? [])].some(p => p?.intent === "record_money" && moneyRows(turn,p).some(r => r.key === key));
}
function applyMatchesScope(persisted: unknown, hasAccount: boolean) {
  return persisted === hasAccount;
}
// Approval DTOs are canonical decimal strings. Compare integer paise, never
// permissive Number coercion or a client-side substitute for missing receipts.
function canonicalSetupPaise(raw:unknown):number|null {
  if(typeof raw!=="string"||raw.length>32||!/^\d+(?:\.\d{1,2})?$/u.test(raw))return null;
  const [whole,fraction=""]=raw.split(".");
  const paise=BigInt(whole)*100n+BigInt(fraction.padEnd(2,"0"));
  return paise<=BigInt(Number.MAX_SAFE_INTEGER)?Number(paise):null;
}
function localSetupRupees(paise:number):number|null {
  const rupees=paise/100;
  return Math.round(rupees*100)===paise?rupees:null;
}
function positiveAmount(value: unknown): value is string {
  return typeof value === "string" && /^\d+(?:\.\d{1,2})?$/.test(value) && Number.isFinite(Number(value)) && Number(value) > 0;
}
function makeOpId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `cf_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  }
  return `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export {redactFounderText};
function uiProposal(wire:NonNullable<CoFounderFinalTurnPayload["proposals"]>[number]):CoFounderProposal {
  const g=wire.playbook_guide,o=wire.office_locator,p=wire.document_packet;
  return {...wire,playbook_guide:g?{...g,fee_tiers:g.fee_tiers??[],customer_acquisition_steps:g.customer_acquisition_steps??[],compliance_notes:g.compliance_notes??[],quick_actions:g.quick_actions??[]}:null,
    office_locator:o?{...o,offices:o.offices??[],official_portals:o.official_portals??[],documents_to_carry:o.documents_to_carry??[],
      catchment_disambiguation_required:o.catchment_disambiguation_required??false,
      catchment_boundary_note:o.catchment_boundary_note??"",
      jurisdiction_warning_code:o.jurisdiction_warning_code??null}:null,
    document_packet:p?{...p,checklist_items:p.checklist_items??[]}:null};
}
function hasProfitProposal(turn:CoFounderTurnResponse,extra?:CoFounderProposal[]){return turn.intent==="plan_profit"||turn.proposal?.intent==="plan_profit"||!!extra?.some(p=>p.intent==="plan_profit");}
export function coFounderHistory(turns: CoFounderTurnEntry[]): CoFounderHistoryTurn[] {
  return turns.filter(t => !t.example).slice(-3).flatMap(({turn, userText, savedMessage, extraProposals}): CoFounderHistoryTurn[] => {
    const profit=hasProfitProposal(turn,extraProposals),policy=turnHasLegacyPolicy(turn,extraProposals);
    const text=policy?(profit?null:retainedBusinessNarrative(turn,extraProposals)):profit?(savedMessage?redactFounderText(savedMessage):null):redactFounderText(turn.assistant_reply);
    return [{role:"user",text:redactFounderText(userText).slice(0,1000)},...(text?[{role:"assistant" as const,text:text.slice(0,1000),intent:turn.intent,stage:turn.workflow_stage}]:[])];
  }).slice(-6);
}
export function CoFounderWorkspace(props: CoFounderWorkspaceProps) {
  const fixture=props.plannerLocalApi??props.plannerFixture;
  const locale=props.language;
  if(props.ownerPlannerLiveProfile){
    // A selected real-owner profile must not fall through into legacy cofounder
    // or local fixture transport on a hold. The management view already owns
    // its own canonical case and no independent legacy voice composer.
    if(props.compactVoiceOnly)return null;
    if(OwnerPlannerSurface&&props.ownerPlannerPort&&props.ownerPlannerPort.isCurrent()&&props.authenticated&&props.authToken===COOKIE_SESSION_SENTINEL&&!props.practiceMode&&(locale==="en"||locale==="te"||locale==="hi")){
      const p=props.ownerPlannerPort;
      return <div data-testid="cofounder-workspace" lang={locale} className="min-w-0"><Suspense fallback={null}><OwnerPlannerSurface key={p.owner_id+":"+p.session_generation}
        locale={locale} port={p} hideAmounts={props.hideAmounts} sanitizeText={redactFounderText}
        onOpenSaved={props.onOpenOwnerPlannerSaved} initialCaseView={props.ownerPlannerInitialCase} initialCaseSource={props.ownerPlannerInitialSource}/></Suspense></div>;
    }
    return <p role="status" data-testid="owner-planner-held">{locale==="te"?"ప్లానర్ ఇప్పుడు అందుబాటులో లేదు. ఏ సమాచారమూ పంపలేదు.":locale==="hi"?"योजना सहायता अभी उपलब्ध नहीं है। कोई जानकारी नहीं भेजी गई है।":"The founder planner is unavailable. Nothing was sent."}</p>;
  }
  if(PlannerConversationSurface&&((fixture?.mode==="synthetic_fixture"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE==="true")||(fixture?.mode==="synthetic_api"&&import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API==="true"))&&props.authenticated&&props.authToken===COOKIE_SESSION_SENTINEL&&
      (fixture.owner_id==="a1000000-0000-4000-8000-000000000001"||(fixture.mode==="synthetic_fixture"&&fixture.owner_id==="a1000000-0000-4000-8000-000000000002")||(fixture.mode==="synthetic_api"&&fixture.owner_id==="b1000000-0000-4000-8000-000000000002"))&&Number.isSafeInteger(fixture.session_generation)&&fixture.session_generation>=1&&!props.practiceMode&&
      !props.compactVoiceOnly&&(locale==="en"||locale==="te"||locale==="hi")){
    return <Suspense fallback={null}><PlannerConversationSurface key={fixture.owner_id+":"+fixture.session_generation+":"+locale}
      locale={locale} port={fixture} hideAmounts={props.hideAmounts} sanitizeText={redactFounderText} onOpenSaved={props.onOpenPlannerSaved}/></Suspense>;
  }
  // An explicit invalid fixture must never dispatch through live legacy transport.
  if(PlannerConversationSurface&&fixture!==undefined)return <p role="status" data-testid="planner-fixture-disabled">{locale==="te"?"నమూనా సంభాషణ అందుబాటులో లేదు. ఏ సమాచారమూ పంపలేదు.":locale==="hi"?"नमूना बातचीत उपलब्ध नहीं है। कोई जानकारी नहीं भेजी गई है।":"Synthetic conversation fixture unavailable. No request was made."}</p>;
  return <LegacyCoFounderWorkspace {...props}/>;
}

function LegacyCoFounderWorkspace({
  compactVoiceOnly = false, voiceAllowed = true, onAnswerReady, onResolvedContext,
  t,
  language,
  silentMode,
  slowVoice,
  hideAmounts,
  registerLocalContextPrivacy,
  authToken,
  practiceMode,
  authenticated,
  businessCategory,
  offeringName,
  entryMode = "start_new",
  dailyHours,
  savedState,
  turns,
  onTurnsChange,
  onBusinessApproved,
  onProfitApproved,
  onMoneyApproved,
  onSchemesChecked,
  onOpenAuth,
  onOpenBillScanner,
  onOpenMyBusiness,
  onOpenLinkedBusiness,
  onOpenOwnerRecords,returningOwnerReady=true,
  onOpenReceipt,
  onCaptionUpdate,
}: CoFounderWorkspaceProps) {
  const cf = t.cofounder;
  const currentLinkedCardTurns=useRef(turns);
  useLayoutEffect(()=>{currentLinkedCardTurns.current=turns;return()=>{if(currentLinkedCardTurns.current===turns)currentLinkedCardTurns.current=[]};},[turns]);
  const baseCopy = getDaybookCopy(language);
  const demoLocale=language==="te"||language==="hi"?language:"en";
  const noAudioTest=import.meta.env.VITE_RENDER_AUTH_TEST === "true";
  const composerLabel=import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true"||noAudioTest?({en:"Type your business question",te:"మీ వ్యాపార ప్రశ్న టైప్ చేయండి",hi:"अपना कारोबार का सवाल लिखें"} as const)[demoLocale]:cf.composerPlaceholder;
  const samples=import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true"?demoSamples(demoLocale):null;
  const copy=samples?{...baseCopy,demoNames:samples.names,demoPrompts:samples.prompts}:baseCopy;
  const [trace,setTrace] = useState<string[]>([]);
  const [phase,setPhase] = useState("");
  const [micDenied,setMicDenied] = useState(false);
  const [handsFree,setHandsFree] = useState(false);
  const [shortType,setShortType]=useState(false);
  const [consentChoice,setConsentChoice]=useState<"speak"|"upload"|null>(null);
  const guestVoiceConsent=useRef(false);
  const [bands,setBands] = useState<readonly number[]>([]);
  const [cockpitOpen,setCockpitOpen] = useState(false);
  const [historyOpen,setHistoryOpen] = useState(false);
  const [desktop,setDesktop]=useState(()=>typeof matchMedia==="function" && matchMedia("(min-width:1024px)").matches);
  const cockpitButton=useRef<HTMLButtonElement>(null);
  const cockpitDialog=useRef<HTMLDialogElement>(null);
  const applyLock=useRef(new Set<string>());
  const profitOps=useRef(new Map<string,{revision:string;key:string}>());
  const setupOps=useRef(new Map<string,{revision:string;key:string}>());
  const writes=useRef(new Map<AbortController,{turnId:string;sent:boolean}>());
  const generation=useRef(0);
  const isHidden=useRef(hideAmounts);
  isHidden.current=hideAmounts;
  // Authored drafts belong to the current visit and approved venture, not to changing unapproved model/profile suggestions.
  const questionScope=useMemo(()=>({}),[authToken,authenticated,practiceMode,hideAmounts,language,savedState.approvedPlan?.approvedAt,savedState.approvedPlan?.offeringName,savedState.approvedPlan?.businessCategory,savedState.approvedPlan?.ventureId]);
  const returnPlan=returningOwnerReady&&authenticated&&!!authToken&&!practiceMode&&!hideAmounts&&!compactVoiceOnly&&!turns.length?currentPlanSummary(savedState):null;
  const returnScope=useMemo(()=>({}),[questionScope,returnPlan?.approval,returnPlan?.title,returnPlan?.unit,savedState.milestoneVentureApproval,savedState.milestoneEvidence?.S1_IDEA_SETUP]);
  const currentReturn=useRef<object|null>(null);
  useLayoutEffect(()=>{currentReturn.current=returnPlan?returnScope:null;return()=>{if(currentReturn.current===returnScope)currentReturn.current=null;};},[returnScope,!!returnPlan]);
  const [moreFor,setMoreFor]=useState<object|null>(null);
  const followScope=useMemo(()=>({}),[questionScope,turns]);
  const liveFollowScope=useRef<object|null>(null);
  useLayoutEffect(()=>{liveFollowScope.current=followScope;return()=>{if(liveFollowScope.current===followScope)liveFollowScope.current=null;};},[followScope]);
  const emptyQuestion=useMemo<ComposerQuestion>(()=>({text:""}),[questionScope]);
  const [storedQuestion,setComposerDraft]=useState(()=>({scope:questionScope,data:emptyQuestion}));
  const composerDraft=useMemo(()=>{
    if(storedQuestion.scope!==questionScope)return emptyQuestion;
    const d=storedQuestion.data;
    if(d.follow&&d.follow.scope!==followScope)return {text:d.proposed?"":d.text};
    return d;
  },[storedQuestion,questionScope,emptyQuestion,followScope]);
  const currentDraft=useRef(composerDraft);
  const inputText=composerDraft.text;
  useLayoutEffect(()=>{currentDraft.current=composerDraft;return()=>{if(currentDraft.current===composerDraft)currentDraft.current={text:""};};},[composerDraft]);
  function setInputText(update:string|((text:string)=>string),meta:Omit<ComposerQuestion,"text">={}){
    const next={...meta,text:typeof update==="string"?update:update(currentDraft.current.text)};
    currentDraft.current=next;setComposerDraft({scope:questionScope,data:next});return next;
  }
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const composerInput = useRef<HTMLInputElement>(null);
  const [contextReviewRevision, setContextReviewRevision] = useState(0);
  const reviewedTurnIds = useRef(new Set<string>());
  function claimReviewedTurn(id: string): boolean {
    const seen = reviewedTurnIds.current;
    if (seen.has(id)) return false;
    seen.add(id);
    if (seen.size > 64) {
      const oldest = seen.values().next().value;
      if (oldest !== undefined) seen.delete(oldest);
    }
    return true;
  }
  const reviewLocale = language === "en" || language === "te" || language === "hi" ? language : null;
  const canReviewContext = localContextReviewEnabled && !!reviewLocale && !!authToken && authenticated &&
    !practiceMode && !compactVoiceOnly && !hideAmounts && !busy && !recording;
  const voiceReviewAllowed=finalVoiceTextReviewEnabled&&!!reviewLocale&&!!authToken&&authenticated&&voiceAllowed&&
    !practiceMode&&!compactVoiceOnly&&!hideAmounts;
  const voiceReviewScope=useMemo(()=>({live:false}),[authToken,language,authenticated,voiceAllowed,practiceMode,compactVoiceOnly,hideAmounts,voiceReviewAllowed]);
  const voiceReviewRef=useRef<CurrentVoiceReview|null>(null);
  const voiceReviewRetire=useRef<(()=>void)|null>(null);
  const seenVoiceReviews=useRef(new Set<string>());
  const [voiceReview,setVoiceReview]=useState<CurrentVoiceReview|null>(null);
  const [voiceReviewActive,setVoiceReviewActive]=useState(false);
  const registerVoiceReviewRetire=useCallback((retire:()=>void)=>{
    voiceReviewRetire.current=retire;
    return ()=>{if(voiceReviewRetire.current===retire)voiceReviewRetire.current=null;};
  },[]);
  function clearVoiceReview(){
    voiceReviewRef.current=null;
    const retire=voiceReviewRetire.current;voiceReviewRetire.current=null;retire?.();
    if(mounted.current){setVoiceReview(null);setVoiceReviewActive(false);}
  }
  useLayoutEffect(()=>{
    voiceReviewScope.live=voiceReviewAllowed;
    seenVoiceReviews.current.clear();clearVoiceReview();
    return ()=>{voiceReviewScope.live=false;voiceReviewRef.current=null;voiceReviewRetire.current?.();voiceReviewRetire.current=null;};
  },[voiceReviewScope]);
  const currentVoiceReview=(entry:CurrentVoiceReview|null)=>entry!==null&&voiceReviewRef.current===entry&&entry.scope===voiceReviewScope&&
    voiceReviewScope.live&&entry.generation===generation.current&&mounted.current&&!isHidden.current&&voicePermitted.current&&
    !submittingRef.current&&!requestingMicRef.current;
  const beginVoiceReview=(entry:CurrentVoiceReview)=>{if(!currentVoiceReview(entry))return false;
    retireLocalReview();if(!currentVoiceReview(entry))return false;setVoiceReviewActive(true);return true;};

  // These opaque identities scope a private trial in this workspace, not account-wide order rows.
  const privateTimeOwner=useMemo(()=>({}),[authToken,authenticated]);
  const privateTimeBusiness=useMemo(()=>({}),[privateTimeOwner,savedState.approvedPlan?.approvedAt,savedState.approvedPlan?.offeringName,savedState.approvedPlan?.businessCategory,savedState.approvedPlan?.ventureId,offeringName,businessCategory]);
  const localReviewScope = useMemo<LocalComposerReviewScope>(() => ({
    live:false, selection:null, onSelectionChange:null, privateTimeOwner, privateTimeBusiness,
  }), [authToken, language, inputText, canReviewContext, contextReviewRevision,privateTimeOwner,privateTimeBusiness]);
  useLayoutEffect(() => {
    localReviewScope.live=canReviewContext;
    return () => {localReviewScope.live=false;};
  }, [canReviewContext, localReviewScope]);
  function retireLocalReview() {
    if (!canReviewContext) return;
    localReviewScope.live=false;
    localReviewScope.onRetireTime?.();
    localReviewScope.onRetireIntent?.();
    localReviewScope.onRetireCritique?.();
    localReviewScope.onRetireCandidate?.();
    setContextReviewRevision(revision=>revision+1);
  }
  function currentComposerMark() {
    const input=composerInput.current;
    if (!localReviewScope.live || !input || input.value!==inputText ||
        input.selectionStart===null || input.selectionEnd===null) return null;
    const next={start:input.selectionStart,end:input.selectionEnd};
    const before=localReviewScope.selection;
    if (!before || before.start!==next.start || before.end!==next.end) {
      localReviewScope.selection=next;
      localReviewScope.onSelectionChange?.();
    }
    return next;
  }
  useLayoutEffect(() => {
    const input=composerInput.current;
    if (!canReviewContext || !input) return;
    const retireOnSelection = () => { currentComposerMark(); };
    input.addEventListener("select",retireOnSelection);
    input.addEventListener("selectionchange",retireOnSelection);
    const unregister=registerLocalContextPrivacy?.(()=>{retireLocalReview();clearVoiceReview();});
    return () => {
      unregister?.();
      input.removeEventListener("select",retireOnSelection);
      input.removeEventListener("selectionchange",retireOnSelection);
    };
  }, [canReviewContext,localReviewScope,registerLocalContextPrivacy]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const requestingMicRef = useRef(false);
  const requestRef = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const voicePermitted = useRef(voiceAllowed);
  voicePermitted.current = voiceAllowed;
  const mic = useRef<VoiceCaptureController | null>(null);
  if(!mic.current) mic.current=createVoiceCaptureController();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  useEffect(()=>{
    if (typeof matchMedia !== "function") return;
    const q=matchMedia("(min-width:1024px)");
    const update=()=>{setDesktop(q.matches);setCockpitOpen(false);};
    q.addEventListener?.("change",update);return()=>q.removeEventListener?.("change",update);
  },[]);
  useEffect(()=>{
    const d=cockpitDialog.current;
    if(!d) return;
    if(cockpitOpen && !desktop && !d.open) { d.showModal?.(); }
    else if(d.open) d.close();
  },[cockpitOpen,desktop]);
  const notebookLease=useRef(0),notebookVisit=notebookLease.current;
  function closeNotebook(){notebookLease.current++;setCockpitOpen(false);cockpitButton.current?.focus();}
  useLayoutEffect(()=>{
    mounted.current=true;
    const drop=()=>{
      generation.current++;clearVoiceReview();requestRef.current?.abort();requestRef.current=null;
      submittingRef.current=false;requestingMicRef.current=false;mic.current?.cancel();
      for(const [controller,x] of writes.current){controller.abort();updateTurnStatus(x.turnId,x.sent?"unknown":"pending");}
      writes.current.clear();applyLock.current.clear();profitOps.current.clear();setupOps.current.clear();audioController.stop();
    };
    const offline=()=>{drop();setBusy(false);setRecording(false);setBands([]);setErrorMsg(copy.offlineSafe);};
    window.addEventListener("offline",offline);
    guestVoiceConsent.current=false;setConsentChoice(null);setShortType(false);
    setInputText("");setBusy(false);setRecording(false);setTrace([]);setPhase("");setBands([]);setErrorMsg(null);setMicDenied(false);
    return ()=>{mounted.current=false;drop();window.removeEventListener("offline",offline);};
  },[authToken,practiceMode,voiceAllowed,hideAmounts,language,copy.noNetwork]);
  useEffect(()=>{
    if (turns.length && !compactVoiceOnly && feedEndRef.current && document.activeElement?.closest?.("[data-testid=cofounder-composer]")) {
      feedEndRef.current.scrollIntoView?.({behavior:"auto",block:"nearest"});
    }
  },[turns.length,compactVoiceOnly]);
  // Send the approved cap, not the remaining amount. The backend ledger
  // accounts for committed spending independently.
  const activeBudgetInr = savedState.approvedPlan?.businessLimitInr??0;
  const activeReserveInr=savedState.approvedPlan?.householdReserveInr??0;
  const hasApprovedBusiness = Boolean(savedState.approvedPlan);
  // A founder's own first, exactly acknowledged setup is the same visit,
  // not a different venture. Keep its reviewed details only when the parent
  // installs the exact plan object handed to onBusinessApproved. All other
  // approved-identity transitions still retire the private context.
  const personalFirstApproval=useRef<{owner:object;scope:object;approved:ApprovedBusinessPlan;generation:number}|null>(null);
  const personalBusiness=useMemo(()=>{
    const carry=personalFirstApproval.current;
    return carry&&carry.owner===privateTimeOwner&&carry.generation===generation.current&&carry.approved===savedState.approvedPlan?carry.scope:{};
  },[privateTimeOwner,savedState.approvedPlan?.approvedAt,savedState.approvedPlan?.offeringName,savedState.approvedPlan?.businessCategory,savedState.approvedPlan?.ventureId]);
  useLayoutEffect(()=>{
    const carry=personalFirstApproval.current;
    if(carry&&(savedState.approvedPlan||carry.owner!==privateTimeOwner||carry.generation!==generation.current||hideAmounts))personalFirstApproval.current=null;
  },[privateTimeOwner,savedState.approvedPlan,hideAmounts,language,practiceMode]);
  const personal=usePersonalContextReview({business:personalBusiness,language,hidden:hideAmounts,hours:dailyHours,busy:busy||recording,mode:practiceMode});
  const displayName = savedState.approvedPlan?.offeringName || offeringName;
  const stageNumber = Math.max(1, COFOUNDER_STAGES.indexOf(savedState.currentStage) + 1);
  const plan=savedState.approvedPlan;
  // A returned playbook, a matching display name, or a budget limit is not an approved venture identity.
  const latestProfit = plan&&typeof plan.approvedAt==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(plan.approvedAt)?savedState.profitChecks.find(check=>check.ventureAtApproval===plan.approvedAt&&check.businessTitle===plan.offeringName):undefined;
  const history = coFounderHistory(turns);
  const activeBusiness: CoFounderActiveBusinessInput = {
    business_key:null,
    title: plan?redactFounderText(plan.offeringName).slice(0,160)||null:null,
    business_category: plan?.businessCategory??null,
    startup_budget_inr: hasApprovedBusiness?String(Math.max(0, activeBudgetInr)):null, safe_reserve_inr: hasApprovedBusiness?String(Math.max(0, activeReserveInr)):null,
    total_savings_inr: plan?.totalSavingsInr??null,
    // A lookup result is not a founder confirmation of either this question’s PIN or its area class.
    pincode:null,state:personal.shown?.state??null,area_type:null,
    current_stage: savedState.currentStage, completed_stages: savedState.completedStages,
    pricing_snapshot: latestProfit ? {
      selling_price_per_unit_inr: latestProfit.sellingPriceInr, unit_cost_inr: latestProfit.unitCostInr,
      units_per_day: latestProfit.unitsPerDay, daily_profit_inr: latestProfit.actualProfitInr,
      unit_label: savedState.approvedPlan?.unitLabel,
    } : null,
  };

  const contextPayload: CoFounderContextInput|null = personal.shown?.state?{
    business_category: plan?.businessCategory??null,
    offering_name: activeBusiness.title || undefined,
    business_limit_inr: hasApprovedBusiness?String(Math.max(0, activeBudgetInr)):undefined,
    household_reserve_inr: hasApprovedBusiness?String(Math.max(0, activeReserveInr)):undefined,
    total_savings_inr: activeBusiness.total_savings_inr != null ? String(activeBusiness.total_savings_inr) : undefined,
    daily_hours:String(personal.shown.hours),state:personal.shown.state,
    area_type:null,
    pincode: activeBusiness.pincode,
    stage_step: stageNumber,
  }:null;

  function handleTurnSuccess(payload: CoFounderFinalTurnPayload, userText: string, example=false) {
    if(!payload.turn || payload.error) throw new Error("Interrupted turn");
    const core=payload.turn;
    const founder=payload.founder_case;
    const res:CoFounderTurnResponse={...core,proposal:core.proposal?uiProposal(core.proposal):null,completed_stages:founder?.completed_stages ?? [],resolved_state:founder?.state??null,resolved_pincode:founder?.pincode??null,resolved_area_type:founder?.area_type??core.resolved_area_type};
    const proposals=(payload.proposals??[]).map(uiProposal).filter(p=>p.proposal_id!==res.proposal?.proposal_id);
    if(!res.proposal && proposals.length) res.proposal=proposals.shift();
    if (!mounted.current) return;
    if(!example) onResolvedContext?.(res);
    onTurnsChange((prev) => prev.some((entry) => entry.turn.turn_id === res.turn_id) ? prev : [
      ...prev.map((entry): CoFounderTurnEntry =>
        !example && res.intent === "cancel" ? cancelPendingMoney(entry) : entry),
      {
        turn: res, example, extraProposals:proposals, officialResources:isHidden.current ? [] : (payload.research_resources ?? []),
        userText: redactFounderText(userText),
        requestBusiness: example?undefined:activeBusiness, ventureAtRequest: example?null:savedState.approvedPlan?.approvedAt ?? null,
        status: res.intent === "cancel" ? "cancelled" : "pending",
      },
    ]);
    if (!example && res.proposal?.intent === "check_schemes" && (res.proposal.schemes ?? []).length > 0) {
      onSchemesChecked(res.proposal.schemes ?? []);
    }
    if (!hideAmounts) {
      const policy=turnHasLegacyPolicy(res,proposals),business=policy?retainedBusinessNarrative(res,proposals):null;
      const policyCopy=retainedPolicyCopy(language);
      onCaptionUpdate(hasProfitProposal(res,proposals)?t.cards.f03.title:policy?[business,policyCopy.summary,policyCopy.next].filter(Boolean).join(" "):redactFounderText(res.spoken_reply || res.assistant_reply));
    } else {
      onCaptionUpdate(t.home.summaryVoiceMasked);
    }
    onAnswerReady?.();
  }

  function beginRequest() {
    if (submittingRef.current || !mounted.current) return null;
    clearVoiceReview();submittingRef.current = true;
    const controller = new AbortController();
    requestRef.current = controller;
    setErrorMsg(null); setBusy(true);setTrace([]);setPhase(copy.received);
    return controller;
  }

  function finishRequest(controller: AbortController) {
    if (requestRef.current !== controller) return;
    requestRef.current = null;
    submittingRef.current = false;
    if (mounted.current) setBusy(false);
  }

  function receiveFrame(e:CoFounderStreamEvent, controller:AbortController) {
    if(controller.signal.aborted || requestRef.current!==controller || !mounted.current) return;
    if(e.type==="stage_update") setPhase(copy[e.payload.stage]);
    if(e.type==="tool_start") setPhase(copy[e.payload.tool]);
    if(e.type==="tool_result" && e.payload.status==="ok"){
      const label=copy[e.payload.tool]; setTrace(a=>a.includes(label)?a:[...a,label]);
    }
    // Show only validated final copy, never unreviewed partial speech.
  }
  async function submitText(rawText:string,example=false) {
    // The exact labelled synthetic packet is a local fictional calculation,
    // not a request to send/profile the founder. Arbitrary speech stays outside it.
    if(import.meta.env.VITE_RENDER_READ_ONLY_STAGING==="true"&&parseDemoRequest(rawText)!==null)example=true;
    // A previous DOM callback must not send an edited-away draft or replay a completed turn.
    if(currentDraft.current!==composerDraft||(!example&&!personal.isCurrent()))return;
    const clean=redactFounderText(rawText.trim()).slice(0,1000);
    if(!clean||recording||requestingMicRef.current) return;
    if(!example&&(!personal.read()?.state||!contextPayload)){if(!isHidden.current)setInputText(old=>old||clean);personal.ask();setErrorMsg(personal.notice);return;}
    retireLocalReview();
    if(navigator.onLine===false){setErrorMsg(copy.noNetwork);return;}
    const c=beginRequest();if(!c)return;
    const sentDraft=example?setInputText(composerDraft.text,{starter:composerDraft.starter,proposed:composerDraft.proposed}):setInputText("");
    try{
      const result=await apiClient.coFounderStream({message:clean,language_code:language,founder_context:example?undefined:contextPayload,
        active_business:example?undefined:activeBusiness,history:example?[]:history,hide_amounts:isHidden.current},
        e=>receiveFrame(e,c),practiceMode||example?undefined:authToken??undefined,c.signal);
      if(!c.signal.aborted)handleTurnSuccess(result,clean,example);
    }catch{if(mounted.current&&!c.signal.aborted){setErrorMsg(copy.interrupted);if(!example&&!isHidden.current&&currentDraft.current===sentDraft)setInputText(clean);}}
    finally{finishRequest(c);}
  }
  async function submitAudioBlob(blob:Blob){
    if(!personal.isCurrent())return;
    if(!personal.read()?.state||!contextPayload){personal.ask();setErrorMsg(personal.notice);return;}
    if(!voicePermitted.current || ((!authenticated||practiceMode)&&!guestVoiceConsent.current)){setErrorMsg(copy.voiceOff);return;}
    if(!blob.size || blob.size>8*1024*1024){setErrorMsg(cf.voiceError);return;}
    if(navigator.onLine===false){setErrorMsg(copy.noNetwork);return;}
    const c=beginRequest();if(!c)return;
    const requestGeneration=generation.current, reviewScope=voiceReviewScope;
    const currentRequest=()=>mounted.current&&generation.current===requestGeneration&&requestRef.current===c&&!c.signal.aborted;
    try{
      const form=new FormData();
      form.append("file",blob,getAudioFilenameForMime(blob.type));
      form.append("language_code",language);
      form.append("founder_context_json",JSON.stringify(contextPayload));form.append("history_json",JSON.stringify(history));
      form.append("active_business_json",JSON.stringify(activeBusiness));form.append("hide_amounts",String(isHidden.current));
      const result=await apiClient.coFounderVoiceStream(form,e=>receiveFrame(e,c),practiceMode?undefined:authToken??undefined,c.signal);
      if(currentRequest()){
        handleTurnSuccess(result,result.turn?.transcript||cf.speakBtn);
        // This is the already-returned successful voice result. No ASR, file or
        // transport is started by the optional local review; never use history or fallback text.
        if(finalVoiceTextReviewEnabled&&reviewLocale&&reviewScope.live&&!isHidden.current&&voicePermitted.current&&currentRequest()){
          try{
            const {admitReturnedVoiceText}=await import("../features/cofounder_context/finalVoiceTranscript");
            if(currentRequest()&&reviewScope.live&&!isHidden.current&&voicePermitted.current&&result.turn){
              const duplicate=seenVoiceReviews.current.has(result.turn.turn_id)||turns.some(entry=>entry.turn.turn_id===result.turn!.turn_id);
              const candidate=admitReturnedVoiceText(result,{source:"voice_final",locale:reviewLocale,current:true,permitted:true,duplicate},redactFounderText(result.turn.transcript));
              if(candidate){
                seenVoiceReviews.current.add(candidate.turnId);
                if(seenVoiceReviews.current.size>64){const oldest=seenVoiceReviews.current.values().next().value;if(oldest!==undefined)seenVoiceReviews.current.delete(oldest);}
                const entry={scope:reviewScope,generation:requestGeneration,candidate};
                voiceReviewRef.current=entry;setVoiceReview(entry);setVoiceReviewActive(false);
              }
            }
          }catch{/* A failure in optional local review does not change the completed voice answer. */}
        }
      }
    }catch{if(mounted.current&&!c.signal.aborted)setErrorMsg(copy.interrupted);}finally{finishRequest(c);}
  }
  const stopping=useRef(false);
  async function finishMic(){
    if(stopping.current)return;
    stopping.current=true;const id=generation.current;
    try{
      const blob=await mic.current?.stop();if(id!==generation.current||!mounted.current)return;
      setRecording(false);setBands([]);if(blob)await submitAudioBlob(blob);else setErrorMsg(cf.voiceError);
    }finally{stopping.current=false;}
  }
  async function toggleSpeak(){
    if(mic.current?.isCapturing()){await finishMic();return;}
    if(busy||submittingRef.current||requestingMicRef.current||stopping.current)return;
    clearVoiceReview();audioController.stop();
    if(!voiceAllowed||!mic.current?.isSupported()){setMicDenied(true);setErrorMsg(copy.permission);return;}
    const id=generation.current;requestingMicRef.current=true;setErrorMsg(null);
    try{
      await mic.current.start({onSpectrum:(levels:readonly number[])=>{if(id===generation.current)setBands(levels);},
        endpointSilenceMs:handsFree?1600:undefined,onInterrupted:()=>{if(id===generation.current&&mounted.current){setRecording(false);setBands([]);requestingMicRef.current=false;setErrorMsg(cf.voiceError);}},onAutoStop:()=>{if(id===generation.current)void finishMic();}});
      if(id!==generation.current||!mounted.current)return;
      setRecording(true);setMicDenied(false);
    }catch(e){if(id===generation.current&&mounted.current&&!(e instanceof DOMException&&e.name==="AbortError")){setMicDenied(true);setErrorMsg(copy.permission);}}
    finally{if(id===generation.current)requestingMicRef.current=false;}
  }
  function cancelPendingMoney(entry: CoFounderTurnEntry): CoFounderTurnEntry {
    const subCards = {...entry.subCards};
    for (const p of [entry.turn.proposal, ...(entry.extraProposals ?? [])]) {
      if (p?.intent !== "record_money") continue;
      for (const {key} of moneyRows(entry,p)) {
        if ((subCards[key]?.status ?? "pending") === "pending") subCards[key] = {status:"cancelled"};
      }
    }
    return {...entry, subCards};
  }
  function updateTurnStatus(
    turnId: string,
    status: CoFounderTurnEntry["status"],
    savedMessage?: string,
    verifiedProfit?: VerifiedProfitView,
    expectedMoney?: ExpectedMoney,
    linkedVentureId?:string|null,
  ) {
    onTurnsChange((prev) =>
      prev.map((item) =>
        item.turn.turn_id === turnId ? { ...item, status, savedMessage, verifiedProfit,...(linkedVentureId!==undefined?{linkedVentureId}:{}) } : ownsMoneyRow(item,turnId) || item.extraProposals?.some(p=>p.proposal_id===turnId) ? {...item,subCards:{...item.subCards,[turnId]:{...item.subCards?.[turnId],status,savedMessage,verifiedProfit,...(expectedMoney ? {expectedMoney} : {}),...(linkedVentureId!==undefined?{linkedVentureId}:{})}}} : item,
      ),
    );
  }

  function startApply(turnId:string,sent=true){const c=new AbortController();writes.current.set(c,{turnId,sent});return c;}
  function finishFailure(turnId:string,e:unknown,knownBeforeSend=false){
    const rejection=knownBeforeSend||e instanceof ApiError&&[400,401,403,404,405,413,415,422,429].includes(e.status);
    updateTurnStatus(turnId,rejection?"pending":"unknown");
    if(rejection)setErrorMsg(copy.invalidSave);
  }
  const durableBusinessSetup=authenticated&&!!authToken&&!practiceMode&&import.meta.env.VITE_RENDER_AUTH_TEST!=="true"&&import.meta.env.VITE_RENDER_READ_ONLY_STAGING!=="true";
  async function handleApproveBusiness(turnId: string, data: EditedBusinessApproval) {
    if(isHidden.current||applyLock.current.has(turnId))return;
    if(!personal.isCurrent())return;
    const facts=personal.read();if(!facts){personal.ask(true);setErrorMsg(personal.notice);return;}
    const requestedTotal=canonicalSetupPaise(data.totalSavingsInr),requestedReserve=canonicalSetupPaise(data.householdReserveInr);
    if(requestedTotal===null||requestedReserve===null||requestedReserve>requestedTotal||[requestedTotal,requestedReserve,requestedTotal-requestedReserve].some(p=>localSetupRupees(p)===null)){setErrorMsg(copy.invalidSave);return;}
    const offering=redactFounderText(data.offeringName),unit=redactFounderText(data.option.unit_label);
    const reviewedSetup={business_category:data.option.business_category,offering_name:offering,unit_label:unit,entry_mode:entryMode,daily_hours:String(facts.hours),total_savings_inr:data.totalSavingsInr,household_reserve_inr:data.householdReserveInr,skills:[],equipment:[]};
    let opKey:string|undefined;
    if(durableBusinessSetup){
      if(!offering.trim()||Array.from(offering).length>80){setErrorMsg(({en:"Enter a business name of 1–80 characters.",te:"వ్యాపారం పేరు 1–80 అక్షరాల్లో రాయండి.",hi:"कारोबार का नाम 1–80 अक्षरों में लिखें।"})[language==="hi"||language==="te"?language:"en"]);return;}
      const revision=JSON.stringify(reviewedSetup);
      let op=setupOps.current.get(turnId);
      if(!op||op.revision!==revision){const key=globalThis.crypto?.randomUUID?.();if(!key){setErrorMsg(copy.invalidSave);return;}op={revision,key};setupOps.current.set(turnId,op);}
      opKey=op.key;
    }
    applyLock.current.add(turnId);const id=generation.current;
    updateTurnStatus(turnId, "saving",undefined,undefined,undefined,durableBusinessSetup?null:undefined);
    const call=startApply(turnId);
    try {
      const res = await apiClient.coFounderApply(
        {
          apply_type: "business_setup",
          language_code: language,
          practice_mode: practiceMode,
          business_setup: {...reviewedSetup,...(opKey?{venture_operation_id:opKey}:{})},
        },
        practiceMode ? undefined : authToken ?? undefined, call.signal,
      );
      if (!mounted.current||id!==generation.current)return;
      const total=canonicalSetupPaise(res.total_savings_inr),reserve=canonicalSetupPaise(res.household_reserve_inr),limit=canonicalSetupPaise(res.business_limit_inr);
      // An existing authoritative cap may reduce, never increase, the reviewed money left after home expenses.
      if(!res.applied||res.apply_type!=="business_setup"||!applyMatchesScope(res.persisted_remotely,!!authToken&&!practiceMode)||total===null||reserve===null||limit===null||total!==requestedTotal||reserve!==requestedReserve||limit>requestedTotal-requestedReserve)throw new Error("Unverified plan receipt");
      const ventureId=res.venture_id;
      if(durableBusinessSetup&&(typeof ventureId!=="string"||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(ventureId)||res.venture_case_revision!==1))throw new Error("Missing durable business receipt");
      if(!durableBusinessSetup&&ventureId)throw new Error("Unexpected durable business receipt");
      const totalRupees=localSetupRupees(total),reserveRupees=localSetupRupees(reserve),limitRupees=localSetupRupees(limit);
      if(totalRupees===null||reserveRupees===null||limitRupees===null)throw new Error("Plan receipt cannot be represented exactly");
      const approved:ApprovedBusinessPlan={
        businessCategory: data.option.business_category,
        offeringName: offering,
        unitLabel: unit,
        ...(durableBusinessSetup&&ventureId?{ventureId}:{}),
        startupCostInr: Number(data.option.startup_cost_inr),
        totalSavingsInr: totalRupees,
        householdReserveInr: reserveRupees,
        businessLimitInr: limitRupees,
        expectedDailyProfitMinInr: Number(data.option.expected_daily_profit_min_inr),
        expectedDailyProfitMaxInr: Number(data.option.expected_daily_profit_max_inr),
        firstThreeSteps: data.option.first_three_steps ?? [],
        schemes: data.option.schemes ?? [],
        approvedAt: new Date().toISOString(),
      };
      if(!hasApprovedBusiness&&personal.isCurrent()&&personal.read()===facts&&!isHidden.current){
        personalFirstApproval.current={owner:privateTimeOwner,scope:personalBusiness,approved,generation:id};
      }
      onBusinessApproved(approved, res.persisted_remotely ? "remote" : "device");
      updateTurnStatus(turnId, "approved", res.persisted_remotely ? cf.savedToBusiness : practiceMode ? copy.practiceDone : copy.local,undefined,undefined,durableBusinessSetup&&typeof ventureId==="string"?ventureId:undefined);
    } catch(e) {
      if(personalFirstApproval.current?.generation===id)personalFirstApproval.current=null;
      if(!mounted.current||id!==generation.current)return;
      finishFailure(turnId,e);
    }finally{writes.current.delete(call);applyLock.current.delete(turnId);}
  }

  async function handleApproveProfit(turnId: string, data: EditedProfitApproval, venture: string | null) {
    if(isHidden.current||applyLock.current.has(turnId))return;
    const call=startApply(turnId);
    const revision=JSON.stringify([data.sellingPriceInr,data.unitCostInr,data.unitsPerDay,data.founderHoursPerDay,data.fixedDailyOverheadInr,data.wastagePercent,data.plan.scenario_name,venture]);
    let op=profitOps.current.get(turnId);
    if(!op||op.revision!==revision){op={revision,key:makeOpId()};profitOps.current.set(turnId,op);}
    applyLock.current.add(turnId);const id=generation.current;
    updateTurnStatus(turnId, "saving");
    setErrorMsg(null);
    try {
      const res = await apiClient.coFounderApply(
        {
          apply_type: "profit_plan",
          language_code: language,
          practice_mode: practiceMode,
          profit_plan: {
            ...{operation_id:op.key},
            scenario_name: redactFounderText(data.plan.scenario_name),
            business_category: data.plan.business_category,
            economic_archetype: data.plan.economic_archetype,
            unit_label: data.plan.unit_label,
            selling_price_per_unit_inr: data.sellingPriceInr,
            unit_cost_inr: data.unitCostInr,
            units_per_day: data.unitsPerDay,
            founder_hours_per_day: data.founderHoursPerDay,
            fixed_daily_overhead_inr: data.fixedDailyOverheadInr,
            wastage_percent: data.wastagePercent,
          },
        },
        practiceMode ? undefined : authToken ?? undefined, call.signal,
      );
      if(!mounted.current||id!==generation.current)return;
      const rawProfit = res.actual_profit_inr;
      const actualProfitInr = typeof rawProfit === "number" ? rawProfit
        : typeof rawProfit === "string" && rawProfit.trim() ? Number(rawProfit) : NaN;
      if (!res.applied || res.apply_type !== "profit_plan" || !Number.isFinite(actualProfitInr) || !applyMatchesScope(res.persisted_remotely, !!authToken && !practiceMode) || (res.persisted_remotely && !res.scenario_id)) {
        throw new Error("Verified daily profit was not returned");
      }
      const originalDetailsMatch = sameProfitInputs(data.plan, data)
        && data.plan.actual_profit_inr != null && String(data.plan.actual_profit_inr).trim() !== ""
        && Number(data.plan.actual_profit_inr) === actualProfitInr;
      onProfitApproved({
        businessTitle: redactFounderText(displayName),
        id: res.scenario_id ?? makeOpId(),
        scenarioName: redactFounderText(data.plan.scenario_name),
        sellingPriceInr: Number(data.sellingPriceInr),
        unitCostInr: Number(data.unitCostInr),
        unitsPerDay: data.unitsPerDay,
        actualProfitInr,
        ...(originalDetailsMatch ? {
          hourlyEarningsInr: data.plan.hourly_earnings_inr == null ? null : Number(data.plan.hourly_earnings_inr),
          ...(data.plan.shocked_plus_20_profit_inr==null?{}:{shockedPlus20ProfitInr:Number(data.plan.shocked_plus_20_profit_inr)}),
          explanation: redactFounderText(data.plan.explanation),
        } : {}),
        approvedAt: new Date().toISOString(),
      }, res.persisted_remotely ? "remote" : "device", venture);
      updateTurnStatus(turnId, "approved", res.persisted_remotely ? cf.savedToBusiness : practiceMode ? copy.practiceDone : copy.local, {dailyProfitInr: actualProfitInr, originalDetailsMatch});
    } catch(e) {
      if(!mounted.current||id!==generation.current)return;
      finishFailure(turnId,e);
    }finally{writes.current.delete(call);applyLock.current.delete(turnId);}
  }

  function acceptReceipt(key:string, expected:ExpectedMoney, transactionId:unknown, row:{operation_id:string; action_type:string; amount_inr:string}):boolean {
    if (typeof transactionId !== "string" || !transactionId.trim() || row.operation_id !== key || row.action_type !== expected.actionType ||
        !positiveAmount(row.amount_inr) || Number(row.amount_inr) !== Number(expected.amountInr)) return false;
    const label=humanizeActionType(expected.actionType,language);
    onMoneyApproved({id:transactionId,actionType:expected.actionType,localizedActionLabel:label,amountInr:Number(row.amount_inr),
      item:label,note:"",persistedRemotely:true,approvedAt:new Date().toISOString()},expected.venture);
    updateTurnStatus(key,"approved",cf.savedToBusiness);
    return true;
  }
  async function verifyMoney(key:string, expected:ExpectedMoney) {
    if (isHidden.current || !authToken || practiceMode || applyLock.current.has(key)) return;
    applyLock.current.add(key);
    const id=generation.current, controller=new AbortController();
    writes.current.set(controller,{turnId:key,sent:true});
    try {
      const row=await apiClient.getOperationStatus(key,authToken,controller.signal);
      if (mounted.current && generation.current===id && row.status==="committed" && !row.reversal_txn_id) acceptReceipt(key,expected,row.transaction_id,row);
    } catch(e) {
      // A positive absence from the authenticated ledger permits a fresh explicit
      // approval using the SAME operation ID. Timeouts never permit a replay.
      if (mounted.current && generation.current===id && e instanceof ApiError && e.status===404) updateTurnStatus(key,"pending");
    } finally { writes.current.delete(controller); applyLock.current.delete(key); }
  }
  const approvingMoney = applyLock;
  async function handleApproveMoney(turnId: string, data: EditedMoneyApproval) {
    const id=generation.current;
    const owner = turns.find(t => !t.example && ownsMoneyRow(t,turnId));
    const venture = owner?.ventureAtRequest ?? null;
    if (isHidden.current || !owner || (owner.subCards?.[turnId]?.status ?? "pending") !== "pending" ||
        venture !== (savedState.approvedPlan?.approvedAt ?? null) || approvingMoney.current.has(turnId)) return;
    const call=startApply(turnId,false);
    approvingMoney.current.add(turnId);
    const expected: ExpectedMoney = {actionType:data.actionType, amountInr:data.amountInr, venture};
    updateTurnStatus(turnId, "saving", undefined, undefined, expected);
    let previewHash = data.draft.preview_hash ?? undefined;
    let expiresAt = data.draft.expires_at ?? undefined;
    const token = practiceMode ? null : authToken;

    try {
      // Refresh preview_hash if founder edited any field or if authenticated without a hash
      if (token && (data.edited || !previewHash)) {
        const preview = await apiClient.previewAction(
          {
            action_id: data.draft.action_id,
            action_type: data.actionType === "order_cancel" ? "order_cancel" : data.actionType,
            amount_inr: data.amountInr,
            expected_record_version: data.draft.expected_record_version ?? 1,
            items: data.item ? [{ item: redactFounderText(data.item) }] : [],
            practice_mode: practiceMode,
            note: redactFounderText(data.draft.note || data.item),
          },
          token, call.signal,
        );
        if(id!==generation.current||!mounted.current)return;
        previewHash = preview.preview_hash;
        expiresAt = preview.expires_at;
      }

      writes.current.set(call,{turnId,sent:true});
      const res = await apiClient.coFounderApply(
        {
          apply_type: "money_entry",
          language_code: language,
          practice_mode: practiceMode,
          money_entry: {
            operation_id: turnId,
            action_id: data.draft.action_id,
            action_type: data.actionType,
            amount_inr: data.amountInr,
            item: redactFounderText(data.item),
            note: redactFounderText(data.draft.note || data.item),
            counterparty_label: data.draft.counterparty_label ? redactFounderText(data.draft.counterparty_label) : undefined,
            expected_record_version: data.draft.expected_record_version ?? 1,
            expires_at: expiresAt,
            preview_hash: previewHash,
          },
        },
        token ?? undefined, call.signal,
      );
      if(id!==generation.current||!mounted.current)return;
      if(!res.applied || res.apply_type!=="money_entry" || !applyMatchesScope(res.persisted_remotely, !!token)) throw new Error("Unconfirmed receipt");
      if(res.persisted_remotely){
        if (!res.money_receipt || !acceptReceipt(turnId, expected, res.transaction_id, res.money_receipt)) throw new Error("Unverified money receipt");
        return;
      }
      onMoneyApproved({
        id: turnId,
        actionType: data.actionType,
        localizedActionLabel: humanizeActionType(data.actionType, language),
        amountInr: Number(data.amountInr),
        item: redactFounderText(data.item),
        note: redactFounderText(data.draft.note || data.item),
        persistedRemotely: res.persisted_remotely,
        approvedAt: new Date().toISOString(),
      }, venture);
      updateTurnStatus(turnId, "approved", practiceMode ? copy.practiceDone : copy.local);
    } catch(e) {
      if(id===generation.current&&mounted.current)finishFailure(turnId,e,!writes.current.get(call)?.sent);
    } finally {
      writes.current.delete(call);approvingMoney.current.delete(turnId);
    }
  }

  const startCopy=starterQuestions(language);
  const canStage=()=>mounted.current&&!busy&&!submittingRef.current&&!recording&&!requestingMicRef.current&&!isHidden.current&&currentDraft.current===composerDraft&&personal.isCurrent();
  function stageStarter(i:number){
    if(!canStage())return;
    const candidate=startCopy.questions[i];if(!candidate)return;
    const preserve=composerDraft.text!==""&&!composerDraft.proposed;
    retireLocalReview();clearVoiceReview();setErrorMsg(null);
    setInputText(preserve?composerDraft.text:candidate,{starter:i,proposed:!preserve});
    if(!personal.read()?.state)personal.ask();composerInput.current?.focus();
  }
  const referenceForDisplay=(value:unknown)=>typeof value==="string"&&redactFounderText(value)===value?referenceOnly(value):null;
  function stageFollowup(topic:FollowUpTopic,{item,reference,quantity,notebook=false}:{item?:CoFounderTurnEntry;reference?:string;quantity?:number;notebook?:boolean}={}){
    if(!canStage()||liveFollowScope.current!==followScope||item&&(item!==turns.at(-1)||item.example)||notebook&&!desktop&&(!cockpitOpen||notebookLease.current!==notebookVisit))return;
    const candidate=followUpQuestion(language,topic,quantity);if(!candidate)return;
    const preserve=composerDraft.text!==""&&!composerDraft.proposed;
    retireLocalReview();clearVoiceReview();setErrorMsg(null);
    setInputText(preserve?composerDraft.text:candidate,{proposed:!preserve,follow:{scope:followScope,reference:referenceForDisplay(reference)}});
    if(!personal.read()?.state)personal.ask();if(notebook&&cockpitOpen)closeNotebook();composerInput.current?.focus();
  }
  function stageExample(i:number){
    if(!canStage()||!copy.demoPrompts[i])return;
    setInputText(composerDraft.text,{starter:composerDraft.starter,proposed:composerDraft.proposed,examplesOpen:true,exampleIndex:i});
  }
  const selectedExample=composerDraft.exampleIndex;

  const latest=turns[turns.length-1];
  const StageIcons=[Sprout,Wallet,Utensils,BookOpen,ReceiptText];
  const StageDemoIcons=[Sprout,Utensils,GraduationCap,ReceiptText];
  const starterIcons=[GraduationCap,Sprout,Wallet,BookOpen,ReceiptText];
  const scopeKey=String(practiceMode)+":"+String(hideAmounts)+":"+language;
  const safeMoney=(n:number)=>formatInr(n,{hideAmounts,showDecimals:n%1!==0});
  const status=recording?cf.listeningStatus:busy?(phase||cf.thinking):"";
  const statusBlock=<>{status&&<p role="status" aria-live="polite" data-testid={recording?"cofounder-listening":"cofounder-thinking"} className="cf-status">{status}</p>}
    {errorMsg&&<p role="alert" className="cf-alert">{errorMsg}</p>}</>;
  function audioAction(action:"speak"|"upload"){
    if(!personal.isCurrent())return;
    if(!recording&&(!personal.read()?.state||!contextPayload)){personal.ask();setErrorMsg(personal.notice);return;}
    if(!voicePermitted.current){setShortType(true);setErrorMsg(copy.voiceOff);return;}
    if((!authenticated||practiceMode)&&!guestVoiceConsent.current){setConsentChoice(action);setErrorMsg(null);return;}
    if(action==="speak")void toggleSpeak();else fileInputRef.current?.click();
  }
  const audioNotice=consentChoice&&<div role="group" aria-label={copy.typeInstead} className="cf-fold"><p>{copy.audioNotice}</p>
    <button type="button" className="cf-utility" data-testid="cofounder-consent-voice" onClick={()=>{const action=consentChoice;guestVoiceConsent.current=true;setConsentChoice(null);audioAction(action);}}>{copy.allowAudio}</button>
    <button type="button" className="cf-utility" onClick={()=>{setConsentChoice(null);setShortType(true);}}>{copy.typeInstead}</button></div>;
  const uploadInput=<input ref={fileInputRef} type="file" accept="audio/*" hidden data-testid="cofounder-audio-upload"
    onChange={e=>{const f=e.target.files?.[0];e.currentTarget.value="";if(f)void submitAudioBlob(f);}}/>;
  const speak=(compact:boolean)=><button type="button" disabled={busy||noAudioTest||import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true"} data-testid={compact?"nav-speak":"cofounder-speak-btn"}
    className="cf-mic" onClick={()=>audioAction("speak")} aria-pressed={recording} aria-label={recording?cf.stopRecordingBtn:cf.speakBtn}>
    {recording?<Square aria-hidden="true" size={21}/>:<Mic aria-hidden="true" size={24}/>}
    <span>{recording?cf.stopRecordingBtn:cf.speakBtn}</span>
    {recording&&<span aria-hidden="true" className="cf-spectrum">{bands.slice(0,7).map((n,i)=><i key={i} style={{height:Math.max(3,Math.min(22,n*22))}}/>)}</span>}
  </button>;
  if(compactVoiceOnly)return <div className="cf-compact">{speak(true)}{uploadInput}{personal.view}
    <button type="button" className="cf-utility" aria-expanded={shortType} onClick={()=>setShortType(v=>!v)}>{copy.typeInstead}</button>
    {micDenied&&voiceAllowed&&<button type="button" className="cf-utility" onClick={()=>audioAction("upload")}>{copy.upload}</button>}{audioNotice}{statusBlock}
    {shortType&&<form className="cf-type" onSubmit={e=>{e.preventDefault();void submitText(inputText);}}>
      <input type="text" data-testid="cofounder-text-input" maxLength={1000} autoComplete="off" aria-label={composerLabel} value={inputText}
        onChange={e=>setInputText(hideAmounts?e.target.value.replace(/[₹\p{Nd}]/gu,"•"):e.target.value)}/>
      <button type="submit" aria-label={cf.sendBtn} className="cf-icon" disabled={busy||!inputText.trim()}><Send aria-hidden="true" size={18}/></button></form>}</div>;

  const finance=hasApprovedBusiness&&!hideAmounts;
  const budget=Math.max(0,activeBudgetInr);const total=Math.max(0,activeReserveInr)+budget;
  const portion=total>0?Math.min(100,Math.max(0,100*activeReserveInr/total)):0;
  const ventureTitle=hideAmounts?copy.cockpit:(savedState.approvedPlan?.offeringName?redactFounderText(savedState.approvedPlan.offeringName):copy.noPlan);
  const notebook=<>
    <div className="cf-panel-heading"><div><span className="cf-kicker"><BookOpen size={16} aria-hidden="true"/>{copy.cockpit}</span><h2 id="cf-notebook-title">{ventureTitle}</h2></div>
      {!desktop&&<button type="button" className="cf-icon" aria-label={copy.close} onClick={closeNotebook}><X aria-hidden="true"/></button>}</div>
    {finance?<div data-testid="capital-firewall" className="cf-firewall"><div className="cf-tank" aria-hidden="true"><span style={{width:portion+"%"}}/></div>
      <dl><div><dt>{copy.protected}</dt><dd data-amount="true">{safeMoney(activeReserveInr)}</dd></div><div><dt>{personal.cap}</dt><dd data-amount="true">{safeMoney(activeBudgetInr)}</dd></div></dl></div>
      :<p className="cf-muted">{hideAmounts?copy.privacy:copy.start}</p>}
    {!hideAmounts && (["S1_IDEA_SETUP","S2_PRICING_FEES","S3_GET_CUSTOMERS"] as const).map(stage => {
      const source=savedState.milestoneEvidence?.[stage];
      return source ? <p className="cf-muted" key={stage} data-testid={`milestone-${stage}`}>{stage==="S1_IDEA_SETUP"?copy.setupDone:stage==="S2_PRICING_FEES"?copy.stages[1]:copy.firstSale} · {source==="remote"?copy.accountSaved:copy.local}</p> : null;
    })}
    <h3 className="cf-section-label">{copy.journey}</h3><ol className="cf-journey">
      {COFOUNDER_STAGES.map((stage,i)=>{const Icon=StageIcons[i]!;const done=savedState.completedStages.includes(stage);return <li key={stage}>
        <button type="button" disabled={busy} aria-current={stage===savedState.currentStage?"step":undefined} data-testid={"cofounder-notebook-step-"+i} onClick={()=>{const topic=notebookTopics[i];if(topic)stageFollowup(topic,{notebook:true});}}>
          <span className="cf-node">{done?<Check size={16} aria-hidden="true"/>:<Icon size={16} aria-hidden="true"/>}</span>{copy.stages[i]}<ChevronRight size={14} aria-hidden="true"/></button></li>;})}
    </ol>
    <Suspense fallback={null}><FounderTools key={scopeKey} language={language} hideAmounts={hideAmounts} activeBusiness={activeBusiness} founderContext={contextPayload}
      confirmedPrice={savedState.approvedPlan&&latestProfit?.businessTitle===savedState.approvedPlan.offeringName ? {amountInr:String(latestProfit.sellingPriceInr),unitLabel:savedState.approvedPlan.unitLabel}:null}
      token={practiceMode?null:authToken} silentMode={silentMode} onPrompt={topic=>stageFollowup(topic,{notebook:true})}/></Suspense>
    <button type="button" className="cf-utility" onClick={onOpenMyBusiness}>{cf.viewInBusiness}<ChevronRight size={16} aria-hidden="true"/></button></>;
  function cardTitle(p: CoFounderProposal) {
    const kind = policyPresentation(p);
    return p.intent === "plan_profit" ? t.cards.f03.title : kind ? retainedPolicyCopy(language)[kind] : redactFounderText(p.title || copy.more);
  }
  function renderCard(item:CoFounderTurnEntry,proposal:CoFounderProposal,isMain:boolean){
    // An example is not an operating surface. Never mount scanner, quantity, save, share, or business-record callbacks.
    if(item.example)return <section className="cf-private-card" data-testid="cofounder-example-result"><strong>{copy.sample}</strong>{!hideAmounts&&<p>{cardTitle(proposal)}</p>}<p>{startCopy.example}</p></section>;
    const money = proposal.intent === "record_money";
    const rows = money ? moneyRows(item,proposal) : [{key:isMain?item.turn.turn_id:proposal.proposal_id,proposal}];
    return rows.map(({key,proposal:each})=>{
    const state=!money && isMain ? item : item.subCards?.[key];
    const expected=item.subCards?.[key]?.expectedMoney;
    const stale=(money || proposal.intent==="plan_profit") && (item.ventureAtRequest ?? null) !== (savedState.approvedPlan?.approvedAt ?? null);
    return <CoFounderProposalCard key={key} proposal={item.example || stale ? {...each,can_approve:false} : each} t={t} language={language}
      hideAmounts={hideAmounts} policyWarningAlreadyShown={!hideAmounts&&!hasProfitProposal(item.turn,item.extraProposals)&&turnHasLegacyPolicy(item.turn,item.extraProposals)} status={state?.status??"pending"} authToken={practiceMode||item.example?undefined:authToken??undefined} requestBusiness={item.requestBusiness}
      savedMessage={state?.savedMessage} verifiedProfit={state?.verifiedProfit}
      durableBusinessSetup={durableBusinessSetup&&!item.example}
      onApproveBusiness={d=>handleApproveBusiness(key,d)} onApproveProfit={d=>handleApproveProfit(key,d,item.ventureAtRequest ?? null)} onApproveMoney={d=>handleApproveMoney(key,d)}
      onVerifyMoney={money && expected && authToken && !practiceMode ? ()=>void verifyMoney(key,expected) : undefined}
      onCancel={()=>updateTurnStatus(key,"cancelled")} onOpenBillScanner={onOpenBillScanner} onOpenMyBusiness={()=>{
        if(!mounted.current||isHidden.current||hideAmounts||item.example)return;
        if(durableBusinessSetup&&proposal.intent==="explore_business"&&state&&(state.linkedVentureId!==undefined||state.status==="approved"||state.status==="unknown")){
          const exact=state.linkedVentureId;
          if(state.status==="approved"&&typeof exact==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(exact)&&onOpenLinkedBusiness&&currentLinkedCardTurns.current.includes(item)){onOpenLinkedBusiness(exact);return;}
          setErrorMsg(({en:"Open saved businesses and choose this plan. Its exact saved link is not available here.",te:"సేవ్ చేసిన వ్యాపారాలు తెరిచి ఈ ప్లాన్ ఎంచుకోండి. ఈ ప్లాన్ లింక్ ఇక్కడ అందుబాటులో లేదు.",hi:"सेव किए कारोबार खोलकर यह प्लान चुनें। इसका सही सेव किया लिंक यहाँ उपलब्ध नहीं है।"})[demoLocale]);return;
        }
        if(authToken&&authenticated&&!practiceMode&&onOpenReceipt){
          if(state?.status!=="approved"&&state?.status!=="unknown")return;
          const tab=money?"ledger":proposal.intent==="plan_profit"?"profit":proposal.intent==="explore_business"?"plan":null;
          if(tab)onOpenReceipt({entry:item,cardKey:key,destination:{tab,status:state.status}});
        }else onOpenMyBusiness();
      }}
      onPreviewQuantity={!isMain||item!==turns.at(-1)?undefined:n=>stageFollowup("quantity",{item,quantity:n})} onSuggestedTopic={topic=>stageFollowup(topic,{item})} onQuickReply={s=>stageFollowup(topicForReturnedIntent(proposal.intent),{item,reference:s})}/>;
    });
  }
  function turnView(item:CoFounderTurnEntry){
    const isProfit=hasProfitProposal(item.turn,item.extraProposals);
    const policy=turnHasLegacyPolicy(item.turn,item.extraProposals);
    const business=policy&&!isProfit?retainedBusinessNarrative(item.turn,item.extraProposals):null;
    const policyCopy=retainedPolicyCopy(language),warning=policyCopy.summary+" "+policyCopy.next;
    const reply=hideAmounts?t.home.summaryVoiceMasked:isProfit?(item.status==="unknown"?getDaybookCopy(language).unknownSave:item.savedMessage||t.cards.f03.title):policy?business||warning:redactFounderText(item.turn.assistant_reply);
    const spoken=hideAmounts||isProfit?reply:policy?(business?`${business} ${warning}`:warning):redactFounderText(item.turn.spoken_reply||reply);
    return <article key={item.turn.turn_id} className="cf-turn">
      <small className="cf-kicker">{item.example?copy.sample:copy.guide}</small>
      {!hideAmounts&&<p className="cf-utterance">{redactFounderText(item.userText)}</p>}
      <div className="cf-response"><p className="whitespace-pre-wrap break-words" data-testid="cofounder-assistant-reply">{reply}</p><ListenPill variant="icon" text={spoken} ariaLabel={t.repeatAudio} stopLabel={t.stopAudioBtn}
        language={language} silentMode={silentMode} hideAmounts={hideAmounts} slowMode={slowVoice} onSpoken={onCaptionUpdate}/></div>
      {!hideAmounts&&!isProfit&&business&&<p className="text-sm text-inkMuted" role="note" data-testid="cofounder-policy-warning">{warning}</p>}
      {item.turn.proposal&&renderCard(item,item.turn.proposal,true)}
      {(item.extraProposals??[]).map(p=><details key={p.proposal_id} className="cf-fold"><summary>{hideAmounts?copy.more:cardTitle(p)}</summary>{renderCard(item,p,false)}</details>)}
      {!hideAmounts&&!!item.officialResources?.length&&<details className="cf-fold"><summary>{copy.resources}</summary>{item.officialResources.slice(0,3).map(s=>{
        let link:URL;try{link=new URL(s.source_url);}catch{return null;}
        if(link.protocol!=="https:"||link.username||link.password||link.port||!/(^|\.)(gov\.in|nic\.in|rbi\.org\.in|npci\.org\.in|jansamarth\.in)$/.test(link.hostname))return null;
        return <a key={s.record_id} lang={s.locale} href={link.href} target="_blank" rel="noreferrer noopener" className="cf-utility">{redactFounderText(s.title)} · {s.source_label}</a>;
      })}</details>}
    </article>;
  }
  const rawChips=latest&&!latest.example&&!hasProfitProposal(latest.turn,latest.extraProposals)&&!turnHasLegacyPolicy(latest.turn,latest.extraProposals)?latest.turn.next_suggestions:null;
  const chipList=!hideAmounts&&Array.isArray(rawChips)?rawChips.slice(0,8).map(referenceForDisplay).filter((s):s is string=>s!==null):[];
  const returnCurrent=()=>!!returnPlan&&currentReturn.current===returnScope&&canStage();
  const startPanel=<section className="cf-start" data-testid="cofounder-empty-state"><div className="cf-starters">{startCopy.labels.map((label,i)=>{
        const Icon=starterIcons[i]!;return <button type="button" disabled={busy||hideAmounts||recording} aria-pressed={composerDraft.starter===i} data-testid={"starter-prompt-"+i} key={i} onClick={()=>stageStarter(i)}>
          <span><Icon size={21} aria-hidden="true"/></span>{label}<ChevronRight size={15} aria-hidden="true"/></button>;})}</div>
        {!hideAmounts&&<section className="cf-fold"><button type="button" className="cf-utility" data-testid="cofounder-examples-open" aria-expanded={!!composerDraft.examplesOpen} disabled={busy||recording} onClick={()=>{if(canStage())setInputText(composerDraft.text,{starter:composerDraft.starter,proposed:composerDraft.proposed,examplesOpen:!composerDraft.examplesOpen});}}>{copy.examples}</button>{composerDraft.examplesOpen&&<><div className="cf-demos">{copy.demoNames.map((name,i)=>{const Icon=StageDemoIcons[i]!;return <button type="button" key={i} disabled={busy||recording} data-testid={"cofounder-example-"+i} className="cf-utility" onClick={()=>stageExample(i)}><Icon size={18} aria-hidden="true"/>{name}</button>;})}</div>
        {samples && <p className="cf-muted" data-testid="demo-structured-help">{demoWords(demoLocale).question}</p>}
        {samples && <button type="button" className="cf-utility" data-testid="demo-edit-decision" onClick={()=>{if(canStage())setInputText(demoPrompt(demoLocale,["10","120","10","80","100","1000"]));}}>{({en:"Edit sample figures",te:"నమూనా లెక్కలు మార్చండి",hi:"नमूना आंकड़े बदलें"})[demoLocale]}</button>}
        {selectedExample!==undefined&&<div className="space-y-2" data-testid="cofounder-example-review"><p>{startCopy.example}</p><blockquote>{copy.demoPrompts[selectedExample]}</blockquote>
          <button type="button" className="cf-utility" data-testid="cofounder-example-run" disabled={busy} onClick={()=>{if(canStage())void submitText(copy.demoPrompts[selectedExample]!,true);}}>{startCopy.run}</button>
          <button type="button" className="cf-utility" data-testid="cofounder-example-close" onClick={()=>{if(canStage())setInputText(composerDraft.text,{starter:composerDraft.starter,proposed:composerDraft.proposed,examplesOpen:true});}}>{startCopy.dismiss}</button></div>}</>}</section>}
      </section>;
  const feed = <div className="cf-feed" key="feed">
      {!turns.length&&(returnPlan?<><ReturningOwnerStart locale={language} plan={returnPlan} scope={returnScope}
        current={returnCurrent} onQuestion={()=>stageStarter(4)} onRecords={onOpenOwnerRecords??onOpenMyBusiness}/>
        <button type="button" className="cf-utility min-h-[48px]" data-testid="returning-owner-other" aria-expanded={moreFor===returnScope} disabled={busy||recording}
          onClick={()=>{if(!returnCurrent())return;setInputText(composerDraft.text,{starter:composerDraft.starter,proposed:composerDraft.proposed});setMoreFor(moreFor===returnScope?null:returnScope);}}>{otherOwnerTopics(language)}</button>
        {moreFor===returnScope&&startPanel}</>:startPanel)}
      {turns.length>1&&<details className="cf-fold" open={historyOpen} onToggle={e=>setHistoryOpen(e.currentTarget.open)}><summary>{copy.earlier}</summary>{historyOpen&&turns.slice(0,-1).map(turnView)}</details>}
      {latest&&turnView(latest)}
      {chipList.length>0&&<div className="cf-next"><h3>{referenceCaption(language)}</h3>{chipList.map((s,i)=><button type="button" key={i} data-testid={"next-suggestion-"+i}
        className="cf-utility" disabled={busy||hideAmounts||recording} onClick={()=>{if(latest)stageFollowup(topicForReturnedIntent(latest.turn.intent),{item:latest,reference:s});}}>{s}</button>)}</div>}
      {!hideAmounts&&trace.length>0&&<div className="cf-trace" aria-label={copy.trace}>{trace.map(label=><span key={label}><Check size={14} aria-hidden="true"/>{label}</span>)}</div>}
      <div ref={feedEndRef}/>
  </div>;
  const voiceComposer = <div key="voice" className="cf-voice-row">{speak(false)}<button type="button" className="cf-utility" disabled={busy||recording||!voiceAllowed||import.meta.env.VITE_RENDER_READ_ONLY_STAGING==="true"}
          data-testid="cofounder-upload-audio-btn" onClick={()=>audioAction("upload")}><Upload size={16} aria-hidden="true"/>{copy.upload}</button></div>;
  const typeComposer = <form key="type" onSubmit={e=>{e.preventDefault();void submitText(inputText);}} className="cf-type">
          <input ref={composerInput} type="text" data-testid="cofounder-text-input" value={inputText} placeholder={composerLabel} aria-label={composerLabel}
            maxLength={1000} autoComplete="off" onSelect={canReviewContext ? currentComposerMark : undefined}
            onChange={e=>{retireLocalReview();clearVoiceReview();setInputText(hideAmounts?e.target.value.replace(/[₹\p{Nd}]/gu,"•"):e.target.value);}}/>
          <button type="submit" disabled={busy||!inputText.trim()} className="cf-icon" aria-label={cf.sendBtn} data-testid="cofounder-send-btn"><Send size={20} aria-hidden="true"/></button>
          <button type="button" className="cf-icon" onClick={onOpenBillScanner} aria-label={cf.billQuickBtn} disabled={noAudioTest} data-testid="cofounder-bill-btn"><Camera size={19} aria-hidden="true"/></button>
        </form>;
  const composer = <section key="composer" className="cf-composer" data-voice-available={voiceAllowed&&import.meta.env.VITE_RENDER_READ_ONLY_STAGING!=="true"} data-empty={!turns.length} data-testid="cofounder-composer" aria-label={composerLabel}>
        {voiceAllowed&&import.meta.env.VITE_RENDER_READ_ONLY_STAGING!=="true" ? [voiceComposer, typeComposer] : [typeComposer, voiceComposer]}
        {(import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true"||noAudioTest) && <p className="cf-muted">{({en:"Voice and uploads are unavailable in this demo. Use the text box.",te:"ఈ నమూనాలో వాయిస్ లేదా ఫైళ్లు లేవు. టైప్ చేయండి.",hi:"इस नमूने में आवाज़ और फ़ाइलें बंद हैं। लिखकर पूछें।"} as const)[language==="te"||language==="hi"?language:"en"]}</p>}{uploadInput}{audioNotice}{statusBlock}{!hideAmounts&&composerDraft.follow&&<section data-testid="cofounder-followup-review" aria-live="polite"><p>{followUpCaption(language)}</p>{composerDraft.follow.reference&&<p><strong>{referenceCaption(language)}:</strong> <q>{composerDraft.follow.reference}</q></p>}{!composerDraft.proposed&&<p>{startCopy.kept}</p>}</section>}{!hideAmounts&&composerDraft.starter!==undefined&&<p role="status" data-testid="cofounder-starter-review">{composerDraft.proposed?startCopy.help:startCopy.kept+" "+startCopy.help}</p>}{personal.view}
        {canReviewContext&&FinalVoiceTextReview&&voiceReview&&currentVoiceReview(voiceReview)&&
          <Suspense fallback={null}><FinalVoiceTextReview candidate={voiceReview.candidate} current={()=>currentVoiceReview(voiceReview)}
            begin={()=>beginVoiceReview(voiceReview)} close={clearVoiceReview} registerRetire={registerVoiceReviewRetire}
            reviewedIntent={reviewedIntentEnabled&&authToken?{token:authToken,claimTurn:claimReviewedTurn,critiqueV2:reviewedCritiqueV2Enabled}:undefined}/></Suspense>}
        {canReviewContext && reviewLocale && LocalContextReview && !(voiceReviewActive&&currentVoiceReview(voiceReview)) && <Suspense fallback={null}><LocalContextReview locale={reviewLocale} raw={inputText}
          scope={localReviewScope} currentMark={currentComposerMark} interpretationToken={authToken || undefined}
          reviewedIntent={reviewedIntentEnabled && authToken ? {token: authToken, claimTurn: claimReviewedTurn, critiqueV2: reviewedCritiqueV2Enabled} : undefined}/></Suspense>}
        <label className="cf-auto"><input type="checkbox" checked={handsFree} disabled={recording||busy||noAudioTest||import.meta.env.VITE_RENDER_READ_ONLY_STAGING==="true"} onChange={e=>setHandsFree(e.target.checked)}/>{copy.handsFree}</label>
      </section>;
  return <div data-testid="cofounder-workspace" lang={language} className="cf-workspace">
    <section aria-label={copy.book} className="cf-main">
      <header className="cf-hero" data-testid="cofounder-context-strip">
        <div className="cf-eyebrow"><span className="cf-kicker"><BookOpen size={16} aria-hidden="true"/>{copy.book}</span>
          {!authenticated&&<button type="button" className="cf-signin" data-testid="home-signin-btn" onClick={onOpenAuth}><LogIn size={15} aria-hidden="true"/>{cf.signInLink}</button>}</div>
        <h1>{copy.heading}</h1><p>{copy.welcome}</p>
        {!desktop&&<button className="cf-summary" type="button" aria-haspopup="dialog" aria-expanded={cockpitOpen} ref={cockpitButton} onClick={()=>setCockpitOpen(true)}>
          <BookOpen size={18} aria-hidden="true"/>{copy.open}<ChevronRight size={16} aria-hidden="true"/></button>}
      </header>
      {turns.length ? [feed, composer] : [composer, feed]}
    </section>
    {desktop?<aside className="cf-panel" aria-labelledby="cf-notebook-title">{notebook}</aside>:<dialog ref={cockpitDialog} aria-labelledby="cf-notebook-title" className="cf-panel cf-sheet"
      onCancel={()=>setCockpitOpen(false)} onClose={closeNotebook}>{cockpitOpen&&notebook}</dialog>}
  </div>;
}
