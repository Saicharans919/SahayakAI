import {
  Camera,
  LogIn,
  Mic,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  apiClient,
  type CoFounderActiveBusinessInput,
  type CoFounderHistoryTurn,
  type CoFounderContextInput,
  type CoFounderSchemeMatch,
  type CoFounderTurnResponse,
} from "../api/client";
import { COFOUNDER_STAGES, validPin } from "../app/coFounderStore";
import type {
  ApprovedBusinessPlan,
  ApprovedLedgerEntry,
  ApprovedProfitCheck,
  CoFounderSavedState,
} from "../app/coFounderStore";
import type { CapitalFirewallViewState } from "../app/SessionProvider";
import {
  CoFounderProposalCard,
  profitInputsChanged,
  type VerifiedProfitView,
  type EditedBusinessApproval,
  type EditedMoneyApproval,
  type EditedProfitApproval,
} from "../components/CoFounderProposalCard";
import { ListenPill } from "../components/ListenPill";
import type { Language, TranslationBundle } from "../i18n";
import { formatInr, humanizeActionType } from "../i18n/humanize";
import { interpolate } from "../i18n/localize";
import { audioController } from "../voice/audioController";
import { getAudioFilenameForMime, pickSupportedMime } from "../voice/capture";

export interface CoFounderTurnEntry {
  turn: CoFounderTurnResponse;
  userText: string;
  requestBusiness?: CoFounderActiveBusinessInput;
  status: "pending" | "saving" | "approved" | "cancelled";
  savedMessage?: string;
  verifiedProfit?: VerifiedProfitView;
}

interface CoFounderWorkspaceProps {
  compactVoiceOnly?: boolean;
  voiceAllowed?: boolean;
  onAnswerReady?: () => void;
  onResolvedContext?: (res: CoFounderTurnResponse) => void;
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  slowVoice: boolean;
  hideAmounts: boolean;
  authToken: string | null;
  practiceMode: boolean;
  authenticated: boolean;
  businessCategory: string;
  offeringName: string;
  dailyHours: number;
  capitalFirewall: CapitalFirewallViewState | null;
  fallbackBusinessLimitInr: number;
  fallbackTotalSavingsInr?: number;
  fallbackHouseholdReserveInr: number;
  savedState: CoFounderSavedState;
  turns: CoFounderTurnEntry[];
  onTurnsChange: React.Dispatch<React.SetStateAction<CoFounderTurnEntry[]>>;
  onBusinessApproved: (plan: ApprovedBusinessPlan) => void;
  onProfitApproved: (check: ApprovedProfitCheck) => void;
  onMoneyApproved: (entry: ApprovedLedgerEntry) => void;
  onSchemesChecked: (schemes: CoFounderSchemeMatch[]) => void;
  onOpenAuth: () => void;
  onOpenBillScanner: () => void;
  onOpenMyBusiness: () => void;
  onCaptionUpdate: (caption: string) => void;
}

function makeOpId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `cf_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  }
  return `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// Never forward government identifiers into prompt history, local previews or a PDF.
export function redactFounderText(value: string): string {
  return value.replace(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/gi, "••••")
    .replace(/\b[0-9]{4}[ -]?[0-9]{4}[ -]?[0-9]{4}\b/g, "••••");
}
export function coFounderHistory(turns: CoFounderTurnEntry[]): CoFounderHistoryTurn[] {
  return turns.slice(-3).flatMap(({turn, userText, savedMessage, verifiedProfit}): CoFounderHistoryTurn[] => [
    { role: "user", text: redactFounderText(userText).slice(0, 1000) },
    { role: "assistant", text: redactFounderText(verifiedProfit?.originalDetailsMatch === false && savedMessage ? savedMessage : turn.assistant_reply).slice(0, 1000), intent: turn.intent, stage: turn.workflow_stage },
  ]).slice(-6);
}
export function CoFounderWorkspace({
  compactVoiceOnly = false, voiceAllowed = true, onAnswerReady, onResolvedContext,
  t,
  language,
  silentMode,
  slowVoice,
  hideAmounts,
  authToken,
  practiceMode,
  authenticated,
  businessCategory,
  offeringName,
  dailyHours,
  capitalFirewall,
  fallbackBusinessLimitInr,
  fallbackTotalSavingsInr,
  fallbackHouseholdReserveInr,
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
  onCaptionUpdate,
}: CoFounderWorkspaceProps) {
  const cf = t.cofounder;
  const [inputText, setInputText] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const requestingMicRef = useRef(false);
  const requestRef = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const voicePermitted = useRef(voiceAllowed);
  voicePermitted.current = voiceAllowed;
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      requestRef.current?.abort();
      // Discard an unfinished recording on navigation, privacy lock or logout.
      if (recorderRef.current) { recorderRef.current.onstop = null; recorderRef.current.ondataavailable = null; }
      try {
        recorderRef.current?.stop();
      } catch {
        // ignore
      }
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  useEffect(() => {
    if (!voiceAllowed) {
      if (recorderRef.current) {
        recorderRef.current.onstop = null; recorderRef.current.ondataavailable = null;
        try { recorderRef.current.stop(); } catch { /* already stopped */ }
        recorderRef.current = null;
      }
      streamRef.current?.getTracks().forEach((track) => track.stop()); streamRef.current = null;
      setRecording(false);
      requestRef.current?.abort();
    }
  }, [voiceAllowed]);

  useEffect(() => {
    if (turns.length > 0 && typeof feedEndRef.current?.scrollIntoView === "function") {
      try {
        feedEndRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
      } catch {
        // ignore jsdom
      }
    }
  }, [turns.length]);

  // Send the approved cap, not the remaining amount. The backend ledger
  // accounts for committed spending independently.
  const activeBudgetInr = savedState.approvedPlan?.businessLimitInr ?? fallbackBusinessLimitInr;
  const availableBudgetInr = capitalFirewall?.hydrated ? capitalFirewall.remainingLimitInr : activeBudgetInr;
  const activeReserveInr = savedState.approvedPlan
    ? savedState.approvedPlan.householdReserveInr
    : capitalFirewall?.hydrated
      ? capitalFirewall.householdReserveInr
      : fallbackHouseholdReserveInr;
  const hasApprovedBusiness = Boolean(savedState.approvedPlan || capitalFirewall?.hydrated);
  const displayName = savedState.approvedPlan?.offeringName || offeringName;
  const stageNumber = Math.max(1, COFOUNDER_STAGES.indexOf(savedState.currentStage) + 1);
  const lastGuide = turns.slice().reverse().map((entry) => entry.turn.proposal?.playbook_guide).find(Boolean);
  const useGuide = lastGuide && (!savedState.approvedPlan || lastGuide.business_title === displayName);
  const guide = useGuide ? lastGuide : undefined;
  const latestProfit = savedState.profitChecks.find((check) => check.businessTitle
    ? check.businessTitle === displayName
    : Boolean(savedState.approvedPlan && check.approvedAt >= savedState.approvedPlan.approvedAt));
  const guideProfit = guide?.verified_profit_plan;
  const history = coFounderHistory(turns);
  const activeBusiness: CoFounderActiveBusinessInput = {
    business_key: guide?.business_key ?? null,
    title: redactFounderText(guide?.business_title || displayName || "").slice(0, 160) || null,
    business_category: (savedState.approvedPlan?.businessCategory ?? guideProfit?.business_category ?? businessCategory) as CoFounderActiveBusinessInput["business_category"],
    startup_budget_inr: String(Math.max(0, activeBudgetInr)), safe_reserve_inr: String(Math.max(0, activeReserveInr)),
    total_savings_inr: savedState.approvedPlan?.totalSavingsInr ?? fallbackTotalSavingsInr ?? null,
    pincode: validPin(savedState.pincode) ? savedState.pincode : null, state: savedState.state, area_type: savedState.areaType,
    current_stage: savedState.currentStage, completed_stages: savedState.completedStages,
    pricing_snapshot: latestProfit ? {
      selling_price_per_unit_inr: latestProfit.sellingPriceInr, unit_cost_inr: latestProfit.unitCostInr,
      units_per_day: latestProfit.unitsPerDay, daily_profit_inr: latestProfit.actualProfitInr,
      unit_label: savedState.approvedPlan?.unitLabel,
    } : guideProfit ? {
      selling_price_per_unit_inr: guideProfit.selling_price_per_unit_inr, unit_cost_inr: guideProfit.unit_cost_inr,
      units_per_day: guideProfit.units_per_day, daily_profit_inr: guideProfit.actual_profit_inr,
      monthly_profit_inr: guide?.estimated_monthly_profit_inr, unit_label: guideProfit.unit_label,
    } : null,
  };

  const contextPayload: CoFounderContextInput = {
    business_category: (savedState.approvedPlan?.businessCategory ?? businessCategory) as CoFounderContextInput["business_category"],
    offering_name: activeBusiness.title || undefined,
    business_limit_inr: String(Math.max(0, activeBudgetInr)),
    household_reserve_inr: String(Math.max(0, activeReserveInr)),
    total_savings_inr: activeBusiness.total_savings_inr != null ? String(activeBusiness.total_savings_inr) : undefined,
    daily_hours: String(dailyHours || 4),
    ...(savedState.state ? {state: savedState.state} : {}),
    area_type: savedState.areaType,
    pincode: activeBusiness.pincode,
    stage_step: stageNumber,
  };

  function handleTurnSuccess(res: CoFounderTurnResponse, userText: string) {
    if (!mounted.current) return;
    onResolvedContext?.(res);
    onTurnsChange((prev) => prev.some((entry) => entry.turn.turn_id === res.turn_id) ? prev : [
      ...prev.map((entry): CoFounderTurnEntry =>
        res.intent === "cancel" && entry.status === "pending" && entry.turn.proposal?.intent === "record_money"
          ? {...entry, status: "cancelled"} : entry),
      {
        turn: res,
        userText: redactFounderText(userText),
        requestBusiness: activeBusiness,
        status: res.intent === "cancel" ? "cancelled" : "pending",
      },
    ]);
    if (res.proposal?.intent === "check_schemes" && (res.proposal.schemes ?? []).length > 0) {
      onSchemesChecked(res.proposal.schemes ?? []);
    }
    if (!hideAmounts) {
      onCaptionUpdate(res.spoken_reply || res.assistant_reply);
    } else {
      onCaptionUpdate(t.home.summaryVoiceMasked);
    }
    onAnswerReady?.();
  }

  function beginRequest() {
    if (submittingRef.current || !mounted.current) return null;
    submittingRef.current = true;
    const controller = new AbortController();
    requestRef.current = controller;
    setErrorMsg(null); setBusy(true);
    return controller;
  }

  function finishRequest(controller: AbortController) {
    if (requestRef.current !== controller) return;
    requestRef.current = null;
    submittingRef.current = false;
    if (mounted.current) setBusy(false);
  }

  async function submitText(rawText: string) {
    const clean = redactFounderText(rawText.trim()).slice(0, 1000);
    if (!clean || recording || requestingMicRef.current) return;
    const controller = beginRequest();
    if (!controller) return;
    setInputText("");
    try {
      const res = await apiClient.coFounderTurn(
        {message: clean, language_code: language, founder_context: contextPayload, history, active_business: activeBusiness},
        practiceMode ? undefined : authToken ?? undefined, controller.signal,
      );
      if (!controller.signal.aborted) handleTurnSuccess(res, clean);
    } catch {
      if (mounted.current && !controller.signal.aborted) { setErrorMsg(cf.voiceError); setInputText(clean); }
    } finally { finishRequest(controller); }
  }

  async function submitAudioBlob(blob: Blob) {
    if (!voicePermitted.current) { setErrorMsg(cf.voiceError); return; }
    if (!blob.size) { setErrorMsg(cf.voiceError); return; }
    const controller = beginRequest();
    if (!controller) return;
    try {
      const form = new FormData();
      form.append("file", blob, getAudioFilenameForMime(blob.type || "audio/webm"));
      form.append("language_code", language);
      form.append("founder_context_json", JSON.stringify(contextPayload));
      form.append("history_json", JSON.stringify(history));
      form.append("active_business_json", JSON.stringify(activeBusiness));
      const res = await apiClient.coFounderVoiceTurn(form, practiceMode ? undefined : authToken ?? undefined, controller.signal);
      if (!controller.signal.aborted) handleTurnSuccess(res, res.transcript || cf.speakBtn);
    } catch {
      if (mounted.current && !controller.signal.aborted) setErrorMsg(cf.voiceError);
    } finally { finishRequest(controller); }
  }

  async function toggleSpeak() {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
      return;
    }
    if (busy || submittingRef.current || requestingMicRef.current || recording) return;
    audioController.stop();
    if (!voiceAllowed || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setErrorMsg(cf.voiceError); return;
    }
    requestingMicRef.current = true;
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio: true});
      if (!mounted.current || !voicePermitted.current) { stream.getTracks().forEach((tr) => tr.stop()); return; }
      streamRef.current = stream;
      const mime = pickSupportedMime();
      const rec = mime ? new MediaRecorder(stream, {mimeType: mime}) : new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => { if (ev.data.size > 0) chunks.push(ev.data); };
      rec.onerror = () => {
        rec.onstop = null; stream?.getTracks().forEach((tr) => tr.stop());
        recorderRef.current = null; streamRef.current = null;
        if (mounted.current) { setRecording(false); setErrorMsg(cf.voiceError); }
      };
      rec.onstop = () => {
        stream?.getTracks().forEach((tr) => tr.stop()); streamRef.current = null; recorderRef.current = null;
        if (!mounted.current) return;
        setRecording(false);
        void submitAudioBlob(new Blob(chunks, {type: rec.mimeType || chunks[0]?.type || "audio/webm"}));
      };
      recorderRef.current = rec; rec.start(); setErrorMsg(null); setRecording(true);
    } catch {
      stream?.getTracks().forEach((tr) => tr.stop()); streamRef.current = null; recorderRef.current = null;
      if (mounted.current) { setErrorMsg(cf.voiceError); setRecording(false); }
    } finally { requestingMicRef.current = false; }
  }

  function updateTurnStatus(
    turnId: string,
    status: CoFounderTurnEntry["status"],
    savedMessage?: string,
    verifiedProfit?: VerifiedProfitView,
  ) {
    onTurnsChange((prev) =>
      prev.map((item) =>
        item.turn.turn_id === turnId ? { ...item, status, savedMessage, verifiedProfit } : item,
      ),
    );
  }

  async function handleApproveBusiness(turnId: string, data: EditedBusinessApproval) {
    updateTurnStatus(turnId, "saving");
    const limitInr = Math.max(0, Number(data.totalSavingsInr) - Number(data.householdReserveInr));
    try {
      const res = await apiClient.coFounderApply(
        {
          apply_type: "business_setup",
          language_code: language,
          practice_mode: practiceMode,
          business_setup: {
            business_category: data.option.business_category,
            offering_name: redactFounderText(data.offeringName),
            unit_label: redactFounderText(data.option.unit_label),
            entry_mode: "start_new",
            daily_hours: String(dailyHours || 4),
            total_savings_inr: data.totalSavingsInr,
            household_reserve_inr: data.householdReserveInr,
            skills: [],
            equipment: [],
          },
        },
        practiceMode ? undefined : authToken ?? undefined,
      );
      onBusinessApproved({
        businessCategory: data.option.business_category,
        offeringName: redactFounderText(data.offeringName),
        unitLabel: redactFounderText(data.option.unit_label),
        startupCostInr: Number(data.option.startup_cost_inr),
        totalSavingsInr: Number(res.total_savings_inr ?? data.totalSavingsInr),
        householdReserveInr: Number(res.household_reserve_inr ?? data.householdReserveInr),
        businessLimitInr: Number(res.business_limit_inr ?? limitInr),
        expectedDailyProfitMinInr: Number(data.option.expected_daily_profit_min_inr),
        expectedDailyProfitMaxInr: Number(data.option.expected_daily_profit_max_inr),
        firstThreeSteps: data.option.first_three_steps ?? [],
        schemes: data.option.schemes ?? [],
        approvedAt: new Date().toISOString(),
      });
      updateTurnStatus(turnId, "approved", res.message || cf.savedToBusiness);
    } catch {
      if (authenticated && !practiceMode) { updateTurnStatus(turnId, "pending"); setErrorMsg(cf.voiceError); return; }
      // Save gracefully on-device if offline in Guest/demo mode
      onBusinessApproved({
        businessCategory: data.option.business_category,
        offeringName: redactFounderText(data.offeringName),
        unitLabel: redactFounderText(data.option.unit_label),
        startupCostInr: Number(data.option.startup_cost_inr),
        totalSavingsInr: Number(data.totalSavingsInr),
        householdReserveInr: Number(data.householdReserveInr),
        businessLimitInr: limitInr,
        expectedDailyProfitMinInr: Number(data.option.expected_daily_profit_min_inr),
        expectedDailyProfitMaxInr: Number(data.option.expected_daily_profit_max_inr),
        firstThreeSteps: data.option.first_three_steps ?? [],
        schemes: data.option.schemes ?? [],
        approvedAt: new Date().toISOString(),
      });
      updateTurnStatus(turnId, "approved", cf.savedToBusiness);
    }
  }

  async function handleApproveProfit(turnId: string, data: EditedProfitApproval) {
    updateTurnStatus(turnId, "saving");
    setErrorMsg(null);
    try {
      const res = await apiClient.coFounderApply(
        {
          apply_type: "profit_plan",
          language_code: language,
          practice_mode: practiceMode,
          profit_plan: {
            scenario_name: redactFounderText(data.plan.scenario_name),
            business_category: data.plan.business_category,
            economic_archetype: data.plan.economic_archetype,
            unit_label: data.plan.unit_label,
            selling_price_per_unit_inr: data.sellingPriceInr,
            unit_cost_inr: data.unitCostInr,
            units_per_day: data.unitsPerDay,
            founder_hours_per_day: String(data.plan.founder_hours_per_day ?? dailyHours ?? 4),
            fixed_daily_overhead_inr: String(data.plan.fixed_daily_overhead_inr ?? 0),
            wastage_percent: String(data.plan.wastage_percent ?? 0),
          },
        },
        practiceMode ? undefined : authToken ?? undefined,
      );
      const rawProfit = res.actual_profit_inr;
      const actualProfitInr = typeof rawProfit === "number" ? rawProfit
        : typeof rawProfit === "string" && rawProfit.trim() ? Number(rawProfit) : NaN;
      if (!res.applied || res.apply_type !== "profit_plan" || !Number.isFinite(actualProfitInr)) {
        throw new Error("Verified daily profit was not returned");
      }
      const originalDetailsMatch = !profitInputsChanged(data.plan, data.sellingPriceInr, data.unitCostInr, data.unitsPerDay)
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
          cashOnHandInr: Number(data.plan.cash_on_hand_inr),
          hourlyEarningsInr: data.plan.hourly_earnings_inr == null ? null : Number(data.plan.hourly_earnings_inr),
          shockedPlus20ProfitInr: Number(data.plan.shocked_plus_20_profit_inr),
          explanation: redactFounderText(data.plan.explanation),
        } : {}),
        approvedAt: new Date().toISOString(),
      });
      updateTurnStatus(turnId, "approved", res.message || cf.savedToBusiness, {dailyProfitInr: actualProfitInr, originalDetailsMatch});
    } catch {
      // Do not substitute gross margin or mark this saved on an API failure.
      updateTurnStatus(turnId, "pending");
      setErrorMsg(language === "te"
        ? "రోజువారీ లాభాన్ని నిర్ధారించలేకపోయాం. ఇక్కడ సేవ్ కాలేదు. మళ్లీ ప్రయత్నించండి."
        : language === "hi" ? "रोज़ का मुनाफ़ा सत्यापित नहीं हुआ। यहाँ सेव नहीं हुआ। फिर कोशिश करें।"
        : "Daily profit could not be verified. Nothing was saved here. Try again.");
    }
  }

  const approvingMoney = useRef(new Set<string>());
  async function handleApproveMoney(turnId: string, data: EditedMoneyApproval) {
    if (approvingMoney.current.has(turnId) || !turns.some((entry) => entry.turn.turn_id === turnId && entry.status === "pending")) return;
    approvingMoney.current.add(turnId);
    updateTurnStatus(turnId, "saving");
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
          token,
        );
        previewHash = preview.preview_hash;
        expiresAt = preview.expires_at;
      }

      const res = await apiClient.coFounderApply(
        {
          apply_type: "money_entry",
          language_code: language,
          practice_mode: practiceMode,
          money_entry: {
            operation_id: `cofounder-${turnId}`,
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
        token ?? undefined,
      );
      onMoneyApproved({
        id: res.transaction_id ?? `cofounder-${turnId}`,
        actionType: data.actionType,
        localizedActionLabel: humanizeActionType(data.actionType, language),
        amountInr: Number(data.amountInr),
        item: redactFounderText(data.item),
        note: redactFounderText(data.draft.note || data.item),
        persistedRemotely: res.persisted_remotely,
        approvedAt: new Date().toISOString(),
      });
      updateTurnStatus(turnId, "approved", res.message || cf.savedToBusiness);
    } catch {
      updateTurnStatus(turnId, "pending");
      setErrorMsg(t.entries.invalidPreviewError);
    } finally {
      approvingMoney.current.delete(turnId);
    }
  }

  const starterPrompts = [
    cf.starterPrompts.p1,
    cf.starterPrompts.p2,
    cf.starterPrompts.p3,
    cf.starterPrompts.p4,
  ];

  const contextStripText = hasApprovedBusiness
    ? interpolate(cf.contextStripTemplate, {
        name: displayName,
        budget: formatInr(availableBudgetInr, { hideAmounts, showDecimals: false }),
        stage: String(stageNumber),
      })
    : cf.welcomeFresh;

  const lastTurn = turns[turns.length - 1];

  if (compactVoiceOnly) return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
      <button type="button" data-testid="nav-speak" disabled={busy} aria-pressed={recording}
        aria-label={recording ? cf.stopRecordingBtn : t.navSpeak} onClick={() => void toggleSpeak()}
        className="inline-flex min-h-[52px] min-w-[52px] items-center gap-2 rounded-2xl bg-voiceAccent px-4 text-sm font-bold text-voiceAccentInk disabled:opacity-60">
        {recording ? <Square aria-hidden="true" size={20}/> : <Mic aria-hidden="true" size={20}/>}
        {recording ? cf.stopRecordingBtn : t.navSpeak}
      </button>
      {busy && <span role="status">{cf.thinking}</span>}
      {errorMsg && <span role="alert" className="text-dangerInk">{errorMsg}</span>}
    </div>
  );
  return (
    <div data-testid="cofounder-workspace" className="flex flex-col gap-4 pb-28 lg:pb-6">
      {/* 1. Calm Co-Founder Context Strip */}
      <section
        data-testid="cofounder-context-strip"
        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-borderStrong bg-surfaceRaised px-4 py-3"
      >
        <div className="flex min-w-0 items-center gap-2">
          <ShieldCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <p className="min-w-0 break-words text-sm font-bold text-ink">{contextStripText}</p>
        </div>
        {!authenticated && (
          <button
            type="button"
            data-testid="home-signin-btn"
            onClick={onOpenAuth}
            className="inline-flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2 text-sm font-bold text-ink hover:border-primary"
          >
            <LogIn className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>{cf.signInLink}</span>
          </button>
        )}
      </section>

      {/* 2. Empty State with 4 Tappable Starter Prompts */}
      {turns.length === 0 && (
        <section data-testid="cofounder-empty-state" className="space-y-3 py-2">
          <div className="flex items-center gap-2 text-ink">
            <Sparkles className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <h1 className="text-xl font-extrabold">{cf.emptyStateHeading}</h1>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {starterPrompts.map((prompt, idx) => (
              <button
                key={idx}
                type="button"
                data-testid={`starter-prompt-${idx}`}
                disabled={busy}
                onClick={() => void submitText(prompt)}
                className="flex min-h-[64px] w-full items-center justify-between gap-3 rounded-2xl border border-borderStrong bg-surfaceRaised px-4 py-3 text-left text-base font-bold text-ink transition-colors hover:border-primary disabled:opacity-60"
              >
                <span className="break-words">{prompt}</span>
                <Send className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 3. Fluid Proposal Feed */}
      <div className="space-y-4">
        {turns.map((item) => {
          const superseded = item.verifiedProfit?.originalDetailsMatch === false;
          const displayReply = superseded ? item.savedMessage || cf.savedToBusiness : item.turn.assistant_reply;
          const replyVoiceText = hideAmounts
            ? t.home.summaryVoiceMasked
            : superseded ? displayReply : item.turn.spoken_reply || displayReply;
          return (
            <article key={item.turn.turn_id} className="space-y-2.5">
              {/* Compact Founder Prompt Echo */}
              <div className="flex justify-end">
                <p className="max-w-[88%] rounded-2xl rounded-br-sm border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-semibold text-ink">
                  {hideAmounts ? t.home.summaryVoiceMasked : item.userText}
                </p>
              </div>

              {/* Co-Founder Guidance + Listen Pill */}
              <div className="flex items-start justify-between gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised px-4 py-3">
                <p
                  data-testid="cofounder-assistant-reply"
                  className="min-w-0 flex-1 break-words text-base font-semibold leading-relaxed text-ink"
                >
                  {hideAmounts ? t.home.summaryVoiceMasked : displayReply}
                </p>
                <ListenPill
                  variant="icon"
                  text={replyVoiceText}
                  ariaLabel={t.repeatAudio}
                  stopLabel={t.stopAudioBtn}
                  language={language}
                  silentMode={silentMode}
                  hideAmounts={hideAmounts}
                  slowMode={slowVoice}
                  onSpoken={onCaptionUpdate}
                />
              </div>

              {/* Structured Proposal / Approval Card */}
              {item.turn.proposal && (
                <CoFounderProposalCard
                  proposal={item.turn.proposal}
                  t={t}
                  language={language}
                  hideAmounts={hideAmounts}
                  status={item.status}
                  authToken={practiceMode ? undefined : authToken ?? undefined}
                  requestBusiness={item.requestBusiness}
                  savedMessage={item.savedMessage}
                  verifiedProfit={item.verifiedProfit}
                  onApproveBusiness={(data) => handleApproveBusiness(item.turn.turn_id, data)}
                  onApproveProfit={(data) => handleApproveProfit(item.turn.turn_id, data)}
                  onApproveMoney={(data) => handleApproveMoney(item.turn.turn_id, data)}
                  onCancel={() => updateTurnStatus(item.turn.turn_id, "cancelled")}
                  onOpenBillScanner={onOpenBillScanner}
                  onOpenMyBusiness={onOpenMyBusiness}
                  onQuickReply={(text) => void submitText(text)}
                />
              )}
            </article>
          );
        })}

        {/* Contextual Next Suggestions after latest turn */}
        {lastTurn && (lastTurn.turn.next_suggestions ?? []).length > 0 && (
          <div className="space-y-1.5 pt-1">
            <p className="text-xs font-bold text-inkMuted">{cf.nextStepsLabel}</p>
            <div className="flex flex-wrap gap-2">
              {(lastTurn.turn.next_suggestions ?? []).map((sug, idx) => (
                <button
                  key={idx}
                  type="button"
                  data-testid={`next-suggestion-${idx}`}
                  disabled={busy}
                  onClick={() => void submitText(sug)}
                  className="inline-flex min-h-[48px] items-center rounded-full border border-borderStrong bg-surfaceRaised px-4 py-2 text-sm font-bold text-primary transition-colors hover:border-primary hover:bg-primarySoft disabled:opacity-60"
                >
                  {sug}
                </button>
              ))}
            </div>
          </div>
        )}

        {busy && (
          <div
            role="status"
            data-testid="cofounder-thinking"
            className="rounded-2xl border border-primary bg-primarySoft px-4 py-3 text-sm font-bold text-primary"
          >
            {cf.thinking}
          </div>
        )}

        {recording && (
          <div
            role="status"
            data-testid="cofounder-listening"
            className="rounded-2xl border border-voiceAccent bg-surfaceRaised px-4 py-3 text-sm font-bold text-voiceAccent"
          >
            {cf.listeningStatus}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-2xl border border-danger bg-dangerSoft px-4 py-3 text-sm font-semibold text-dangerInk"
          >
            {errorMsg}
          </div>
        )}

        <div ref={feedEndRef} />
      </div>

      {/* 4. Sticky Unified Voice + Text Composer */}
      <div
        data-testid="cofounder-composer"
        className="sticky bottom-[76px] z-20 -mx-1 rounded-2xl border-2 border-borderStrong bg-surfaceRaised p-2 shadow-sm lg:bottom-4 lg:mx-0"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          data-testid="cofounder-audio-upload"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void submitAudioBlob(file);
          }}
        />
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submitText(inputText);
          }}
        >
          <button
            type="button"
            data-testid="cofounder-speak-btn"
            aria-label={recording ? cf.stopRecordingBtn : cf.speakBtn}
            aria-pressed={recording}
            onClick={() => void toggleSpeak()}
            className={`inline-flex min-h-[56px] min-w-[56px] shrink-0 items-center justify-center rounded-2xl bg-voiceAccent text-voiceAccentInk transition-colors hover:bg-voiceAccentHover ${
              recording ? "ring-4 ring-voiceAccent/30" : ""
            }`}
          >
            {recording ? (
              <Square className="h-6 w-6 shrink-0" strokeWidth={2.5} aria-hidden="true" />
            ) : (
              <Mic className="h-6 w-6 shrink-0" strokeWidth={2.5} aria-hidden="true" />
            )}
          </button>

          <input
            type="text"
            data-testid="cofounder-text-input"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={cf.composerPlaceholder}
            aria-label={cf.composerPlaceholder}
            className="min-h-[52px] min-w-0 flex-1 rounded-xl border border-borderStrong bg-canvas px-3.5 text-base font-medium text-ink placeholder:text-inkMuted"
          />

          <button
            type="button"
            data-testid="cofounder-bill-btn"
            aria-label={cf.billQuickBtn}
            onClick={onOpenBillScanner}
            className="inline-flex min-h-[52px] min-w-[52px] shrink-0 items-center justify-center rounded-xl border border-borderStrong bg-surfaceSubtle text-primary hover:border-primary"
          >
            <Camera className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
          </button>

          <button
            type="submit"
            data-testid="cofounder-send-btn"
            aria-label={cf.sendBtn}
            disabled={busy || !inputText.trim()}
            className="inline-flex min-h-[52px] min-w-[52px] shrink-0 items-center justify-center rounded-xl bg-primary text-primaryInk transition-colors hover:bg-primaryHover disabled:opacity-50"
          >
            <Send className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}

