import {
  Camera,
  Check,
  CheckCircle2,
  Pencil,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useState } from "react";

import type {
  CoFounderBusinessOption,
  CoFounderMoneyDraftProposal,
  CoFounderProfitProposal,
  CoFounderProposal,
  CoFounderSchemeMatch,
} from "../api/client";
import type { Language, TranslationBundle } from "../i18n";
import { formatInr, humanizeActionType, humanizePolicyOutcome } from "../i18n/humanize";

export interface EditedBusinessApproval {
  option: CoFounderBusinessOption;
  offeringName: string;
  totalSavingsInr: number;
  householdReserveInr: number;
}

export interface EditedProfitApproval {
  plan: CoFounderProfitProposal;
  sellingPriceInr: number;
  unitCostInr: number;
  unitsPerDay: number;
}

export interface EditedMoneyApproval {
  draft: CoFounderMoneyDraftProposal;
  item: string;
  amountInr: number;
  actionType: CoFounderMoneyDraftProposal["action_type"];
  edited: boolean;
}

interface CoFounderProposalCardProps {
  proposal: CoFounderProposal;
  t: TranslationBundle;
  language: Language;
  hideAmounts: boolean;
  status: "pending" | "saving" | "approved" | "cancelled";
  savedMessage?: string;
  onApproveBusiness: (data: EditedBusinessApproval) => Promise<void>;
  onApproveProfit: (data: EditedProfitApproval) => Promise<void>;
  onApproveMoney: (data: EditedMoneyApproval) => Promise<void>;
  onCancel: () => void;
  onOpenBillScanner: () => void;
  onOpenMyBusiness: () => void;
  onQuickReply: (text: string) => void;
}

export function CoFounderProposalCard({
  proposal,
  t,
  language,
  hideAmounts,
  status,
  savedMessage,
  onApproveBusiness,
  onApproveProfit,
  onApproveMoney,
  onCancel,
  onOpenBillScanner,
  onOpenMyBusiness,
  onQuickReply,
}: CoFounderProposalCardProps) {
  const cf = t.cofounder;
  const businessOptions = proposal.business_options ?? [];
  const moneyDrafts = proposal.money_drafts ?? [];
  const schemes = proposal.schemes ?? [];
  const clarifyOptions = proposal.clarify_options ?? [];

  const [selectedOptIdx, setSelectedOptIdx] = useState(0);
  const [editOpen, setEditOpen] = useState(false);

  const activeOpt = businessOptions[selectedOptIdx] ?? businessOptions[0] ?? null;
  const firstDraft = moneyDrafts[0] ?? null;

  // Optional edit buffers (only shown when founder taps Edit Details)
  const [editBizName, setEditBizName] = useState(activeOpt?.title ?? "");
  const [editSavings, setEditSavings] = useState(
    String(Math.round(Number(activeOpt?.recommended_total_savings_inr ?? 10000))),
  );
  const [editReserve, setEditReserve] = useState(
    String(Math.round(Number(activeOpt?.recommended_home_reserve_inr ?? 6000))),
  );

  const [editPrice, setEditPrice] = useState(
    String(Math.round(Number(proposal.profit_plan?.selling_price_per_unit_inr ?? 100))),
  );
  const [editCost, setEditCost] = useState(
    String(Math.round(Number(proposal.profit_plan?.unit_cost_inr ?? 60))),
  );
  const [editUnits, setEditUnits] = useState(
    String(proposal.profit_plan?.units_per_day ?? 15),
  );

  const [editItem, setEditItem] = useState(firstDraft?.item ?? "");
  const [editAmount, setEditAmount] = useState(
    String(Math.round(Number(firstDraft?.amount_inr ?? 0))),
  );
  const [editKind, setEditKind] = useState<CoFounderMoneyDraftProposal["action_type"]>(
    firstDraft?.action_type ?? "expense",
  );

  const fmt = (val: string | number | null | undefined) => {
    const n = Number(val ?? 0);
    return formatInr(Number.isFinite(n) ? n : 0, {
      hideAmounts,
      showDecimals: false,
    });
  };

  function handleSelectOption(idx: number) {
    setSelectedOptIdx(idx);
    const opt = businessOptions[idx];
    if (opt) {
      setEditBizName(opt.title);
      setEditSavings(String(Math.round(Number(opt.recommended_total_savings_inr))));
      setEditReserve(String(Math.round(Number(opt.recommended_home_reserve_inr))));
    }
  }

  async function handleApproveClick() {
    if (proposal.intent === "explore_business" && activeOpt) {
      const savings = Math.max(0, Number(editSavings) || Number(activeOpt.recommended_total_savings_inr));
      const reserve = Math.max(0, Math.min(savings, Number(editReserve) || Number(activeOpt.recommended_home_reserve_inr)));
      await onApproveBusiness({
        option: activeOpt,
        offeringName: editBizName.trim() || activeOpt.title,
        totalSavingsInr: savings,
        householdReserveInr: reserve,
      });
      return;
    }
    if (proposal.intent === "plan_profit" && proposal.profit_plan) {
      await onApproveProfit({
        plan: proposal.profit_plan,
        sellingPriceInr: Math.max(1, Number(editPrice) || Number(proposal.profit_plan.selling_price_per_unit_inr)),
        unitCostInr: Math.max(0, Number(editCost) || Number(proposal.profit_plan.unit_cost_inr)),
        unitsPerDay: Math.max(1, Math.round(Number(editUnits) || proposal.profit_plan.units_per_day)),
      });
      return;
    }
    if (proposal.intent === "record_money" && firstDraft) {
      const nextAmt = Math.max(1, Number(editAmount) || Number(firstDraft.amount_inr));
      const nextItem = editItem.trim() || firstDraft.item;
      const edited =
        Math.round(nextAmt * 100) !== Math.round(Number(firstDraft.amount_inr) * 100) ||
        editKind !== firstDraft.action_type ||
        nextItem !== firstDraft.item;
      await onApproveMoney({
        draft: firstDraft,
        item: nextItem,
        amountInr: nextAmt,
        actionType: editKind,
        edited,
      });
    }
  }

  if (status === "cancelled") {
    return (
      <div
        data-testid="proposal-cancelled-card"
        className="rounded-2xl border border-borderStrong bg-surfaceSubtle px-4 py-3 text-sm font-semibold text-inkMuted"
      >
        {cf.cancelledToast}
      </div>
    );
  }

  const renderSchemeBadge = (s: CoFounderSchemeMatch) => (
    <div
      key={s.rule_code}
      className="rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="font-bold text-ink">{s.scheme_name}</span>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
            s.outcome === "applicable"
              ? "bg-primarySoft text-primary"
              : s.outcome === "stale_or_paused"
                ? "bg-dangerSoft text-dangerInk"
                : "bg-surfaceRaised text-inkMuted border border-borderStrong"
          }`}
        >
          {humanizePolicyOutcome(s.outcome, language)}
        </span>
      </div>
      <p className="mt-1 text-inkMuted">{s.summary}</p>
      {s.next_step && <p className="mt-1 font-semibold text-primary">{s.next_step}</p>}
    </div>
  );

  return (
    <section
      data-testid={`proposal-card-${proposal.intent}`}
      className="space-y-3 rounded-2xl border-2 border-borderStrong bg-surfaceRaised p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-bold text-primary">
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{proposal.title}</span>
          </div>
          <p className="mt-0.5 text-sm text-inkMuted">{proposal.summary}</p>
        </div>
      </div>

      {/* 1. EXPLORE BUSINESS OPTIONS */}
      {proposal.intent === "explore_business" && businessOptions.length > 0 && (
        <div className="space-y-2.5">
          {businessOptions.map((opt, idx) => {
            const selected = idx === selectedOptIdx;
            return (
              <div
                key={opt.option_id}
                data-testid={`proposal-option-${idx}`}
                className={`rounded-2xl border-2 p-3.5 transition-colors ${
                  selected ? "border-primary bg-primarySoft/35" : "border-borderSubtle bg-canvas"
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectOption(idx)}
                  aria-pressed={selected}
                  className="flex min-h-[48px] w-full items-start justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <p className="text-base font-extrabold text-ink">{opt.title}</p>
                    <p className="mt-0.5 text-sm text-inkMuted">{opt.why_it_fits}</p>
                  </div>
                  <span
                    className={`mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${
                      selected
                        ? "border-primary bg-primary text-primaryInk"
                        : "border-borderStrong bg-surfaceRaised"
                    }`}
                  >
                    {selected && <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />}
                  </span>
                </button>

                <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                  <div className="rounded-xl border border-borderSubtle bg-surfaceRaised px-3 py-2">
                    <p className="text-xs font-semibold text-inkMuted">{cf.startupCost}</p>
                    <p className="font-extrabold tabular-nums text-ink" data-amount="true">
                      {fmt(opt.startup_cost_inr)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-borderSubtle bg-surfaceRaised px-3 py-2">
                    <p className="text-xs font-semibold text-inkMuted">{cf.dailyProfitRange}</p>
                    <p className="font-extrabold tabular-nums text-primary" data-amount="true">
                      {hideAmounts
                        ? "₹ ••••"
                        : `${fmt(opt.expected_daily_profit_min_inr)}–${fmt(opt.expected_daily_profit_max_inr)}`}
                    </p>
                  </div>
                  <div className="col-span-2 rounded-xl border border-borderSubtle bg-surfaceRaised px-3 py-2 sm:col-span-1">
                    <p className="flex items-center gap-1 text-xs font-semibold text-inkMuted">
                      <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      <span>{cf.safeSplitLabel}</span>
                    </p>
                    <p className="font-bold tabular-nums text-ink" data-amount="true">
                      {hideAmounts
                        ? "₹ •••• / ₹ ••••"
                        : `${fmt(opt.recommended_home_reserve_inr)} / ${fmt(opt.recommended_business_budget_inr)}`}
                    </p>
                  </div>
                </div>

                {selected && (
                  <div className="mt-3 space-y-2.5 border-t border-borderSubtle pt-3">
                    <div>
                      <p className="text-xs font-bold text-inkMuted">{cf.firstStepsTitle}</p>
                      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink">
                        {(opt.first_three_steps ?? []).map((step, sIdx) => (
                          <li key={sIdx}>{step}</li>
                        ))}
                      </ul>
                    </div>

                    {(opt.schemes ?? []).length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-bold text-inkMuted">{cf.verifiedSchemesTitle}</p>
                        {(opt.schemes ?? []).map(renderSchemeBadge)}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 2. VERIFIED PROFIT PLAN */}
      {proposal.intent === "plan_profit" && proposal.profit_plan && (
        <div className="grid grid-cols-2 gap-2.5 text-sm">
          <div className="rounded-xl border border-primary bg-primarySoft/40 p-3">
            <p className="text-xs font-semibold text-inkMuted">{cf.profitLabel}</p>
            <p
              data-testid="proposal-profit-value"
              data-amount="true"
              className="mt-0.5 text-2xl font-extrabold tabular-nums text-primary"
            >
              {fmt(proposal.profit_plan.actual_profit_inr)}
            </p>
          </div>
          <div className="rounded-xl border border-borderSubtle bg-canvas p-3">
            <p className="text-xs font-semibold text-inkMuted">{cf.cashInHandLabel}</p>
            <p data-amount="true" className="mt-0.5 text-2xl font-extrabold tabular-nums text-ink">
              {fmt(proposal.profit_plan.cash_on_hand_inr)}
            </p>
          </div>
          <div className="rounded-xl border border-borderSubtle bg-canvas p-3">
            <p className="text-xs font-semibold text-inkMuted">{cf.hourlyPayLabel}</p>
            <p data-amount="true" className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">
              {fmt(proposal.profit_plan.hourly_earnings_inr)}
            </p>
          </div>
          <div className="rounded-xl border border-borderSubtle bg-canvas p-3">
            <p className="text-xs font-semibold text-inkMuted">{cf.shockLabel}</p>
            <p data-amount="true" className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">
              {fmt(proposal.profit_plan.shocked_plus_20_profit_inr)}
            </p>
          </div>
        </div>
      )}

      {/* 3. RECORD MONEY DRAFT */}
      {proposal.intent === "record_money" && firstDraft && (
        <div className="rounded-xl border border-borderSubtle bg-canvas p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="inline-flex rounded-full bg-primarySoft px-2.5 py-0.5 text-xs font-bold text-primary">
                {firstDraft.localized_action_label}
              </span>
              <p className="mt-1 text-base font-extrabold text-ink">
                {firstDraft.item || firstDraft.note}
              </p>
            </div>
            <p
              data-testid="proposal-money-amount"
              data-amount="true"
              className="text-3xl font-extrabold tabular-nums text-ink"
            >
              {fmt(firstDraft.amount_inr)}
            </p>
          </div>
          {firstDraft.capital_reserve_warning && firstDraft.warning_text && (
            <p className="mt-2 rounded-xl border border-danger bg-dangerSoft px-3 py-2 text-sm font-semibold text-dangerInk">
              {firstDraft.warning_text}
            </p>
          )}
        </div>
      )}

      {/* 4. SCHEMES LIST */}
      {proposal.intent === "check_schemes" && schemes.length > 0 && (
        <div className="space-y-2">{schemes.map(renderSchemeBadge)}</div>
      )}

      {/* 5. SCAN BILL ACTION */}
      {proposal.intent === "scan_bill" && (
        <button
          type="button"
          data-testid="proposal-open-bill-btn"
          onClick={onOpenBillScanner}
          className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk transition-colors hover:bg-primaryHover"
        >
          <Camera className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{cf.openBillScannerBtn}</span>
        </button>
      )}

      {/* 6. CLARIFY QUICK CHIPS */}
      {proposal.intent === "clarify" && clarifyOptions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {clarifyOptions.map((opt, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onQuickReply(opt.reply_text)}
              className="inline-flex min-h-[48px] items-center rounded-xl border border-borderStrong bg-surfaceSubtle px-3.5 py-2 text-left text-sm font-bold text-ink transition-colors hover:border-primary"
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {/* OPTIONAL COLLAPSED EDIT DETAILS */}
      {proposal.can_approve && status !== "approved" && editOpen && (
        <div
          data-testid="proposal-edit-panel"
          className="space-y-3 rounded-xl border border-borderStrong bg-canvas p-3.5"
        >
          {proposal.intent === "explore_business" && activeOpt && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="space-y-1 text-sm font-bold text-ink sm:col-span-3">
                <span>{cf.editBusinessName}</span>
                <input
                  type="text"
                  data-testid="proposal-edit-biz-name"
                  value={editBizName}
                  onChange={(e) => setEditBizName(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold text-ink"
                />
              </label>
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>{cf.editSavings}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  data-testid="proposal-edit-savings"
                  value={editSavings}
                  onChange={(e) => setEditSavings(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold tabular-nums text-ink"
                />
              </label>
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>{cf.editReserve}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  data-testid="proposal-edit-reserve"
                  value={editReserve}
                  onChange={(e) => setEditReserve(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold tabular-nums text-ink"
                />
              </label>
            </div>
          )}

          {proposal.intent === "plan_profit" && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>{cf.editPrice}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  data-testid="proposal-edit-price"
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold tabular-nums text-ink"
                />
              </label>
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>{cf.editCost}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  data-testid="proposal-edit-cost"
                  value={editCost}
                  onChange={(e) => setEditCost(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold tabular-nums text-ink"
                />
              </label>
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>{cf.editUnits}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  data-testid="proposal-edit-units"
                  value={editUnits}
                  onChange={(e) => setEditUnits(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold tabular-nums text-ink"
                />
              </label>
            </div>
          )}

          {proposal.intent === "record_money" && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>{cf.editKind}</span>
                <select
                  data-testid="proposal-edit-kind"
                  value={editKind}
                  onChange={(e) =>
                    setEditKind(e.target.value as CoFounderMoneyDraftProposal["action_type"])
                  }
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold text-ink"
                >
                  {(["expense", "sale", "advance", "udhaar_sale", "owner_draw"] as const).map(
                    (kind) => (
                      <option key={kind} value={kind}>
                        {humanizeActionType(kind, language)}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>{cf.editItem}</span>
                <input
                  type="text"
                  data-testid="proposal-edit-item"
                  value={editItem}
                  onChange={(e) => setEditItem(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold text-ink"
                />
              </label>
              <label className="space-y-1 text-sm font-bold text-ink">
                <span>{cf.editAmount}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  data-testid="proposal-edit-amount"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base font-semibold tabular-nums text-ink"
                />
              </label>
            </div>
          )}
        </div>
      )}

      {/* APPROVAL ACTION BAR */}
      {proposal.can_approve && status !== "approved" && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            data-testid="proposal-approve-btn"
            disabled={status === "saving"}
            onClick={() => void handleApproveClick()}
            className="inline-flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk transition-colors hover:bg-primaryHover disabled:opacity-60"
          >
            <Check className="h-5 w-5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
            <span>{cf.approveAndSave}</span>
          </button>
          <button
            type="button"
            data-testid="proposal-edit-toggle"
            aria-expanded={editOpen}
            onClick={() => setEditOpen((v) => !v)}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink hover:border-primary"
          >
            <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{editOpen ? cf.hideDetails : cf.editDetails}</span>
          </button>
          <button
            type="button"
            data-testid="proposal-cancel-btn"
            onClick={onCancel}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border border-borderStrong bg-surfaceSubtle px-4 py-2.5 text-sm font-bold text-ink hover:border-danger"
          >
            <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{cf.cancelBtn}</span>
          </button>
        </div>
      )}

      {/* APPROVED STATE */}
      {status === "approved" && (
        <div
          data-testid="proposal-saved-badge"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary bg-primarySoft px-4 py-3"
        >
          <div className="flex min-w-0 items-center gap-2 text-sm font-bold text-primary">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="break-words">{savedMessage || cf.savedToBusiness}</span>
          </div>
          <button
            type="button"
            data-testid="proposal-view-business-btn"
            onClick={onOpenMyBusiness}
            className="inline-flex min-h-[48px] shrink-0 items-center rounded-xl bg-primary px-3.5 py-2 text-sm font-bold text-primaryInk hover:bg-primaryHover"
          >
            {cf.viewInBusiness}
          </button>
        </div>
      )}
    </section>
  );
}
