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
  type CoFounderContextInput,
  type CoFounderSchemeMatch,
  type CoFounderTurnResponse,
} from "../api/client";
import type {
  ApprovedBusinessPlan,
  ApprovedLedgerEntry,
  ApprovedProfitCheck,
  CoFounderSavedState,
} from "../app/coFounderStore";
import type { CapitalFirewallViewState } from "../app/SessionProvider";
import {
  CoFounderProposalCard,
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
  status: "pending" | "saving" | "approved" | "cancelled";
  savedMessage?: string;
}

interface CoFounderWorkspaceProps {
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

export function CoFounderWorkspace({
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

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      try {
        recorderRef.current?.stop();
      } catch {
        // ignore
      }
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  useEffect(() => {
    if (turns.length > 0 && typeof feedEndRef.current?.scrollIntoView === "function") {
      try {
        feedEndRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
      } catch {
        // ignore jsdom
      }
    }
  }, [turns.length]);

  const activeBudgetInr = savedState.approvedPlan
    ? savedState.approvedPlan.businessLimitInr
    : capitalFirewall?.hydrated
      ? capitalFirewall.remainingLimitInr
      : fallbackBusinessLimitInr;
  const activeReserveInr = savedState.approvedPlan
    ? savedState.approvedPlan.householdReserveInr
    : capitalFirewall?.hydrated
      ? capitalFirewall.householdReserveInr
      : fallbackHouseholdReserveInr;
  const hasApprovedBusiness = Boolean(savedState.approvedPlan || capitalFirewall?.hydrated);
  const displayName = savedState.approvedPlan?.offeringName || offeringName;
  const stageNumber = savedState.entries.length > 0 ? 4 : savedState.profitChecks.length > 0 ? 3 : hasApprovedBusiness ? 2 : 1;

  const contextPayload: CoFounderContextInput = {
    business_category: (savedState.approvedPlan?.businessCategory ?? businessCategory) as CoFounderContextInput["business_category"],
    offering_name: displayName,
    business_limit_inr: String(Math.max(0, activeBudgetInr)),
    household_reserve_inr: String(Math.max(0, activeReserveInr)),
    daily_hours: String(dailyHours || 4),
    state: "Telangana",
    stage_step: stageNumber,
  };

  function handleTurnSuccess(res: CoFounderTurnResponse, userText: string) {
    onTurnsChange((prev) => [
      ...prev,
      {
        turn: res,
        userText,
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
  }

  async function submitText(rawText: string) {
    const clean = rawText.trim();
    if (!clean || busy) return;
    setErrorMsg(null);
    setBusy(true);
    setInputText("");
    try {
      const res = await apiClient.coFounderTurn(
        {
          message: clean,
          language_code: language,
          founder_context: contextPayload,
        },
        practiceMode ? undefined : authToken ?? undefined,
      );
      handleTurnSuccess(res, clean);
    } catch {
      setErrorMsg(cf.voiceError);
    } finally {
      setBusy(false);
    }
  }

  async function submitAudioBlob(blob: Blob) {
    setErrorMsg(null);
    setBusy(true);
    try {
      const form = new FormData();
      const filename = getAudioFilenameForMime(blob.type || "audio/webm");
      form.append("file", blob, filename);
      form.append("language_code", language);
      form.append("founder_context_json", JSON.stringify(contextPayload));
      const res = await apiClient.coFounderVoiceTurn(
        form,
        practiceMode ? undefined : authToken ?? undefined,
      );
      handleTurnSuccess(res, res.transcript || cf.speakBtn);
    } catch {
      setErrorMsg(cf.voiceError);
    } finally {
      setBusy(false);
    }
  }

  async function toggleSpeak() {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    audioController.stop();
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setErrorMsg(cf.voiceError);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickSupportedMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
        const outBlob = new Blob(chunksRef.current, { type: mimeType || "audio/webm" });
        chunksRef.current = [];
        if (outBlob.size > 0) {
          void submitAudioBlob(outBlob);
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setErrorMsg(null);
      setRecording(true);
    } catch {
      setErrorMsg(cf.voiceError);
      setRecording(false);
    }
  }

  function updateTurnStatus(
    turnId: string,
    status: CoFounderTurnEntry["status"],
    savedMessage?: string,
  ) {
    onTurnsChange((prev) =>
      prev.map((item) =>
        item.turn.turn_id === turnId ? { ...item, status, savedMessage } : item,
      ),
    );
  }

  async function handleApproveBusiness(turnId: string, data: EditedBusinessApproval) {
    updateTurnStatus(turnId, "saving");
    const limitInr = Math.max(0, data.totalSavingsInr - data.householdReserveInr);
    try {
      const res = await apiClient.coFounderApply(
        {
          apply_type: "business_setup",
          language_code: language,
          practice_mode: practiceMode,
          business_setup: {
            business_category: data.option.business_category,
            offering_name: data.offeringName,
            unit_label: data.option.unit_label,
            entry_mode: "start_new",
            daily_hours: String(dailyHours || 4),
            total_savings_inr: String(data.totalSavingsInr),
            household_reserve_inr: String(data.householdReserveInr),
            skills: [],
            equipment: [],
          },
        },
        practiceMode ? undefined : authToken ?? undefined,
      );
      onBusinessApproved({
        businessCategory: data.option.business_category,
        offeringName: data.offeringName,
        unitLabel: data.option.unit_label,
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
      // Save gracefully on-device if offline in Guest/demo mode
      onBusinessApproved({
        businessCategory: data.option.business_category,
        offeringName: data.offeringName,
        unitLabel: data.option.unit_label,
        startupCostInr: Number(data.option.startup_cost_inr),
        totalSavingsInr: data.totalSavingsInr,
        householdReserveInr: data.householdReserveInr,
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
    const localProfit = (data.sellingPriceInr - data.unitCostInr) * data.unitsPerDay;
    try {
      const res = await apiClient.coFounderApply(
        {
          apply_type: "profit_plan",
          language_code: language,
          practice_mode: practiceMode,
          profit_plan: {
            scenario_name: data.plan.scenario_name,
            business_category: data.plan.business_category,
            economic_archetype: data.plan.economic_archetype,
            unit_label: data.plan.unit_label,
            selling_price_per_unit_inr: String(data.sellingPriceInr),
            unit_cost_inr: String(data.unitCostInr),
            units_per_day: data.unitsPerDay,
            founder_hours_per_day: String(data.plan.founder_hours_per_day ?? dailyHours ?? 4),
            fixed_daily_overhead_inr: String(data.plan.fixed_daily_overhead_inr ?? 0),
            wastage_percent: String(data.plan.wastage_percent ?? 0),
          },
        },
        practiceMode ? undefined : authToken ?? undefined,
      );
      onProfitApproved({
        id: res.scenario_id ?? makeOpId(),
        scenarioName: data.plan.scenario_name,
        sellingPriceInr: data.sellingPriceInr,
        unitCostInr: data.unitCostInr,
        unitsPerDay: data.unitsPerDay,
        actualProfitInr: Number(res.actual_profit_inr ?? localProfit),
        cashOnHandInr: Number(data.plan.cash_on_hand_inr),
        hourlyEarningsInr:
          data.plan.hourly_earnings_inr !== null && data.plan.hourly_earnings_inr !== undefined
            ? Number(data.plan.hourly_earnings_inr)
            : null,
        shockedPlus20ProfitInr: Number(data.plan.shocked_plus_20_profit_inr),
        explanation: data.plan.explanation,
        approvedAt: new Date().toISOString(),
      });
      updateTurnStatus(turnId, "approved", res.message || cf.savedToBusiness);
    } catch {
      onProfitApproved({
        id: makeOpId(),
        scenarioName: data.plan.scenario_name,
        sellingPriceInr: data.sellingPriceInr,
        unitCostInr: data.unitCostInr,
        unitsPerDay: data.unitsPerDay,
        actualProfitInr: localProfit,
        cashOnHandInr: Number(data.plan.cash_on_hand_inr),
        hourlyEarningsInr: null,
        shockedPlus20ProfitInr: Number(data.plan.shocked_plus_20_profit_inr),
        explanation: data.plan.explanation,
        approvedAt: new Date().toISOString(),
      });
      updateTurnStatus(turnId, "approved", cf.savedToBusiness);
    }
  }

  async function handleApproveMoney(turnId: string, data: EditedMoneyApproval) {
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
            amount_inr: String(data.amountInr),
            expected_record_version: data.draft.expected_record_version ?? 1,
            items: data.item ? [{ item: data.item }] : [],
            practice_mode: practiceMode,
            note: data.item || data.draft.note,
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
            operation_id: makeOpId(),
            action_id: data.draft.action_id,
            action_type: data.actionType,
            amount_inr: String(data.amountInr),
            item: data.item,
            note: data.draft.note || data.item,
            counterparty_label: data.draft.counterparty_label || undefined,
            expected_record_version: data.draft.expected_record_version ?? 1,
            expires_at: expiresAt,
            preview_hash: previewHash,
          },
        },
        token ?? undefined,
      );
      onMoneyApproved({
        id: res.transaction_id ?? makeOpId(),
        actionType: data.actionType,
        localizedActionLabel: humanizeActionType(data.actionType, language),
        amountInr: data.amountInr,
        item: data.item,
        note: data.draft.note || data.item,
        persistedRemotely: res.persisted_remotely,
        approvedAt: new Date().toISOString(),
      });
      updateTurnStatus(turnId, "approved", res.message || cf.savedToBusiness);
    } catch {
      updateTurnStatus(turnId, "pending");
      setErrorMsg(t.entries.invalidPreviewError);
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
        budget: formatInr(activeBudgetInr, { hideAmounts, showDecimals: false }),
        stage: String(stageNumber),
      })
    : cf.welcomeFresh;

  const lastTurn = turns[turns.length - 1];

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
          const replyVoiceText = hideAmounts
            ? t.home.summaryVoiceMasked
            : item.turn.spoken_reply || item.turn.assistant_reply;
          return (
            <article key={item.turn.turn_id} className="space-y-2.5">
              {/* Compact Founder Prompt Echo */}
              <div className="flex justify-end">
                <p className="max-w-[88%] rounded-2xl rounded-br-sm border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-semibold text-ink">
                  {item.userText}
                </p>
              </div>

              {/* Co-Founder Guidance + Listen Pill */}
              <div className="flex items-start justify-between gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised px-4 py-3">
                <p
                  data-testid="cofounder-assistant-reply"
                  className="min-w-0 flex-1 break-words text-base font-semibold leading-relaxed text-ink"
                >
                  {item.turn.assistant_reply}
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
                  savedMessage={item.savedMessage}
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
