import {
  ClipboardCopy,
  ListChecks,
  Mic,
  ShoppingBasket,
  Store,
  Wallet,
  WifiOff,
  XCircle,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  apiClient,
  type DailyActionItem,
  type DomainPackConfig,
  type OrderResponse,
  type ShoppingListResponse,
  type UdhaarEntryItem,
} from "../../api/client";
import { formatApiError } from "../../api/requestPolicy";
import { useSession } from "../../app/SessionProvider";
import { useTask } from "../../app/TaskProvider";
import type { EntryKind, QueuedEntryDraft } from "../../app/taskReducer";
import { ListenPill } from "../../components/ListenPill";
import { toBcp47Language, type Language, type TranslationBundle } from "../../i18n";
import { formatInr, humanizeOrderStatus } from "../../i18n/humanize";
import { interpolate, pickLocalized } from "../../i18n/localize";
import {
  enqueueOfflineOperation,
  flushPendingOperations,
  getPendingOperationCount,
} from "../../offline/syncWorker";
import { parseSpokenAmount } from "../../voice/amounts";
import { validateServerDraftAgainstUtterance } from "../../voice/interpret";
import { useRegisterVoiceFields, VoiceFieldBadge } from "../../voice/VoiceFieldContext";
import { parsePositiveAmountInr } from "../entries/draft";
import { PublicStorefrontShell } from "../storefront";

// Only the internal build switch can construct the lazy preview.
const CustomerOfferPreview = import.meta.env.VITE_ENABLE_CUSTOMER_OFFER_PREVIEW === "true"
  ? lazy(() => import("./customer-offer"))
  : null;

const RepeatCustomerReviewPreview = import.meta.env.VITE_ENABLE_REPEAT_CUSTOMER_REVIEW_PREVIEW === "true"
  ? lazy(() => import("../repeat_customer_review"))
  : null;

interface F04OperateProps {
  t: TranslationBundle;
  language: Language;
  silentMode?: boolean;
  hideAmounts?: boolean;
  privateCustomerOfferSlot?: boolean;
  privateRepeatCustomerReviewSlot?: boolean;
  authToken: string | null;
  founderName?: string;
  domainPack: DomainPackConfig;
  sliceFlags: Record<string, boolean>;
  onPendingSyncChange: (count: number) => void;
  onOpenEntryModal?: () => void;
  onCaptionUpdate?: (caption: string) => void;
}

interface StockRow {
  name: string;
  unit: string;
  perUnit: number;
  stockOnHand: number;
  unitCost: number;
}

type F04VoiceField = "order_customer" | "order_total" | "udhaar_customer" | "udhaar_amount" | "stock_name";

function pluralizeUnit(unit: string, count: number, lang: Language): string {
  if (lang === "te") return count === 1 ? unit : `${unit}లు`;
  if (lang === "hi") return unit;
  return count === 1 ? unit : unit.endsWith("s") ? unit : `${unit}s`;
}

function normalizeDraftList(
  drafts: Array<Record<string, unknown>>,
  fallbackNote: string,
): QueuedEntryDraft[] {
  const allowed: EntryKind[] = ["expense", "sale", "advance", "owner_draw", "udhaar_sale"];
  const out: QueuedEntryDraft[] = [];
  for (const d of drafts) {
    const kind: EntryKind = allowed.includes(String(d.action_type) as EntryKind)
      ? (String(d.action_type) as EntryKind)
      : "expense";
    const items = Array.isArray(d.items) ? d.items : [];
    const item =
      typeof (items[0] as Record<string, unknown> | undefined)?.item === "string"
        ? String((items[0] as Record<string, unknown>).item)
        : "";
    out.push({
      kind,
      item,
      amountInr: String(d.amount_inr ?? "").replace(/\.00$/, ""),
      note: String(d.note ?? fallbackNote),
      counterpartyLabel: typeof d.counterparty_label === "string" ? d.counterparty_label : "",
    });
  }
  return out;
}

export function F04OperateShell({
  t,
  language,
  silentMode = false,
  hideAmounts = false,
  privateCustomerOfferSlot = false,
  privateRepeatCustomerReviewSlot = false,
  authToken,
  founderName = "",
  domainPack,
  sliceFlags,
  onPendingSyncChange,
  onOpenEntryModal,
  onCaptionUpdate,
}: F04OperateProps) {
  const session = useSession();
  const task = useTask();
  const isFood = domainPack.business_category === "food";
  const unitLabel = domainPack.unit_labels[language] ?? domainPack.unit_label;

  const udhaarEnabled = sliceFlags.ENABLE_UDHAAR !== false;
  const storefrontEnabled = sliceFlags.ENABLE_STOREFRONT !== false;
  const offlineSyncEnabled = sliceFlags.ENABLE_OFFLINE_SYNC !== false;

  const [compilerStage, setCompilerStage] = useState<"idle" | "clarify" | "rejected">("idle");
  const [voiceInput, setVoiceInput] = useState("");
  const confirmedUnitsRef = useRef(domainPack.default_economics.daily_units || 10);
  const [clarificationText, setClarificationText] = useState("");
  const [audioUploadStatus, setAudioUploadStatus] = useState("");

  const [confirmedUnits, setConfirmedUnits] = useState(domainPack.default_economics.daily_units || 10);
  const [cancelledPostShop, setCancelledPostShop] = useState(false);
  const [showStorefront, setShowStorefront] = useState(false);
  const [offlineSavedId, setOfflineSavedId] = useState<string | null>(null);
  const [syncFlushStatus, setSyncFlushStatus] = useState("");
  const [opsError, setOpsError] = useState<string | null>(null);

  // Udhaar state
  const [udhaarEntries, setUdhaarEntries] = useState<UdhaarEntryItem[]>([]);
  const [udhaarTotal, setUdhaarTotal] = useState("0.00");
  const [udhaarCustomer, setUdhaarCustomer] = useState("");
  const [udhaarAmount, setUdhaarAmount] = useState("300");
  const [settleInputs, setSettleInputs] = useState<Record<string, string>>({});
  const [udhaarError, setUdhaarError] = useState<string | null>(null);
  const [copiedReminderId, setCopiedReminderId] = useState<string | null>(null);

  // Live Orders state
  const [orders, setOrders] = useState<OrderResponse[]>([]);
  const [orderCustomer, setOrderCustomer] = useState("");
  const [orderQty, setOrderQty] = useState("1");
  const [orderTotal, setOrderTotal] = useState(
    String(Number(domainPack.default_economics.selling_price_per_unit_inr || 100)),
  );
  const [orderAdvance, setOrderAdvance] = useState("0");

  // Live Inventory & Shopping List state
  const [stock, setStock] = useState<StockRow[]>(() =>
    authToken
      ? []
      : isFood
        ? [
            { name: t.flows.f04.foodStockRice, unit: "kg", perUnit: 0.25, stockOnHand: 1.0, unitCost: 60 },
            { name: t.flows.f04.foodStockVeg, unit: "kg", perUnit: 0.2, stockOnHand: 0.5, unitCost: 80 },
            { name: t.flows.f04.foodStockDal, unit: "kg", perUnit: 0.1, stockOnHand: 0.4, unitCost: 140 },
          ]
        : [
            {
              name:
                domainPack.input_cost_labels[language] ??
                domainPack.input_cost_labels.en ??
                t.flows.f04.stockHeading,
              unit: "unit",
              perUnit: 1.0,
              stockOnHand: 2.0,
              unitCost: Number(domainPack.default_economics.direct_cost_per_unit_inr || 50),
            },
          ],
  );
  const [serverShoppingList, setServerShoppingList] = useState<ShoppingListResponse | null>(null);
  const [stockNameInput, setStockNameInput] = useState("");
  const [stockQtyInput, setStockQtyInput] = useState("");
  const [stockPerUnitInput, setStockPerUnitInput] = useState("");
  const [stockCostInput, setStockCostInput] = useState("");

  // Revision guard for voice-to-field updates on F04
  const fieldRevsRef = useRef<Record<F04VoiceField, number>>({
    order_customer: 0,
    order_total: 0,
    udhaar_customer: 0,
    udhaar_amount: 0,
    stock_name: 0,
  });
  const [voiceFilled, setVoiceFilled] = useState<
    Partial<Record<F04VoiceField, { previousValue: string }>>
  >({});

  // Live Daily Actions state
  const [dailyActions, setDailyActions] = useState<DailyActionItem[]>([]);

  useEffect(() => {
    setVoiceInput("");
  }, [domainPack]);

  useEffect(() => {
    confirmedUnitsRef.current = confirmedUnits;
  }, [confirmedUnits]);

  useRegisterVoiceFields("f04_operate", {
    screenId: "f04_operate",
    priority: 10,
    fields: [
      { name: "order_customer", label: t.flows.f04.orderCustomerPlaceholder, type: "text" },
      { name: "order_total", label: t.flows.f04.orderTotalPlaceholder, type: "number" },
      { name: "udhaar_customer", label: t.flows.f04.customerNamePlaceholder, type: "text" },
      { name: "udhaar_amount", label: t.entries.amountLabel, type: "number" },
      { name: "stock_name", label: t.flows.f04.stockNamePlaceholder, type: "text" },
    ],
    getFieldRevisions: () => ({ ...fieldRevsRef.current }),
    applyVoiceUpdates: (updates, baseRevs) => {
      const applied: string[] = [];
      const skipped: string[] = [];
      const applyStr = (
        field: F04VoiceField,
        raw: unknown,
        currentVal: string,
        setter: (v: string) => void,
      ) => {
        if (raw === undefined || raw === null) return;
        if (fieldRevsRef.current[field] > (baseRevs[field] ?? 0)) {
          skipped.push(field);
          return;
        }
        setter(String(raw));
        setVoiceFilled((prev) => ({ ...prev, [field]: { previousValue: currentVal } }));
        applied.push(field);
      };
      applyStr("order_customer", updates.order_customer, orderCustomer, setOrderCustomer);
      applyStr("order_total", updates.order_total, orderTotal, setOrderTotal);
      applyStr("udhaar_customer", updates.udhaar_customer, udhaarCustomer, setUdhaarCustomer);
      applyStr("udhaar_amount", updates.udhaar_amount, udhaarAmount, setUdhaarAmount);
      applyStr("stock_name", updates.stock_name, stockNameInput, setStockNameInput);
      return { applied, skipped };
    },
  });

  function manualSet(field: F04VoiceField, value: string, setter: (v: string) => void) {
    fieldRevsRef.current[field] += 1;
    setVoiceFilled((prev) => {
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setter(value);
  }

  function undoField(field: F04VoiceField, setter: (v: string) => void) {
    const prevVal = voiceFilled[field]?.previousValue;
    if (prevVal === undefined) return;
    fieldRevsRef.current[field] += 1;
    setter(prevVal);
    setVoiceFilled((prev) => {
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  const refreshUdhaar = useCallback(async () => {
    if (!authToken || !udhaarEnabled) return;
    try {
      const res = await apiClient.getUdhaarSummary(authToken);
      if (res && typeof res === "object") {
        setUdhaarEntries(Array.isArray(res.entries) ? res.entries : []);
        const rawTotal = (res as { total_owed_to_me_inr?: string }).total_owed_to_me_inr;
        setUdhaarTotal(typeof rawTotal === "string" || typeof rawTotal === "number" ? String(rawTotal) : "0.00");
      }
    } catch {
      // Leave current state untouched if offline
    }
  }, [authToken, udhaarEnabled]);

  const refreshOrders = useCallback(async () => {
    if (!authToken) return;
    try {
      const rows = await apiClient.listOrders(authToken);
      setOrders(Array.isArray(rows) ? rows : []);
    } catch {
      // Non-blocking
    }
  }, [authToken]);

  const refreshInventoryAndShopping = useCallback(
    async (overrideMeals?: number) => {
      if (!authToken) return;
      try {
        const [invRows, shopRes] = await Promise.all([
          apiClient.listInventory(authToken),
          apiClient.getShoppingList(authToken, overrideMeals ?? confirmedUnitsRef.current),
        ]);
        setStock(
          Array.isArray(invRows)
            ? invRows.map((r) => ({
                name: r.ingredient_name,
                unit: r.unit,
                perUnit: Number(r.per_meal_qty),
                stockOnHand: Number(r.stock_on_hand),
                unitCost: Number(r.unit_cost_inr),
              }))
            : [],
        );
        if (shopRes && Array.isArray(shopRes.items)) {
          setServerShoppingList(shopRes);
        } else {
          setServerShoppingList(null);
        }
      } catch {
        // Non-blocking
      }
    },
    [authToken],
  );

  const refreshDailyActions = useCallback(async () => {
    if (!authToken) return;
    try {
      const items = await apiClient.getDailyActions(authToken);
      setDailyActions(items);
    } catch {
      // Non-blocking
    }
  }, [authToken]);

  useEffect(() => {
    if (!authToken) return;
    void refreshInventoryAndShopping();
    void refreshOrders();
    void refreshDailyActions();
    if (udhaarEnabled) {
      void refreshUdhaar();
    }
  }, [
    authToken,
    udhaarEnabled,
    refreshInventoryAndShopping,
    refreshOrders,
    refreshDailyActions,
    refreshUdhaar,
  ]);

  const guestShoppingList = useMemo(
    () =>
      stock.map((row) => {
        const required = Number((confirmedUnits * row.perUnit).toFixed(2));
        const toBuy = Number(Math.max(0, required - row.stockOnHand).toFixed(2));
        const cost = Math.round(toBuy * row.unitCost);
        return { ...row, required, toBuy, cost };
      }),
    [confirmedUnits, stock],
  );

  const guestTomorrowActions = cancelledPostShop
    ? [
        interpolate(t.flows.f04.repairPostStep1, { unit: unitLabel }),
        interpolate(t.flows.f04.repairPostStep2, { unit: unitLabel }),
        t.flows.f04.repairPostStep3,
      ]
    : [
        interpolate(t.flows.f04.repairNormalStep1, { units: confirmedUnits, unit: unitLabel }),
        t.flows.f04.repairNormalStep2,
        t.flows.f04.repairNormalStep3,
      ];

  function openSingleEntrySheet(drafts: QueuedEntryDraft[]) {
    if (drafts.length > 0) {
      task.startDraftQueue(drafts, true);
    }
    setCompilerStage("idle");
    onOpenEntryModal?.();
  }

  async function handleParseVoice() {
    setAudioUploadStatus("");
    if (!authToken) {
      setClarificationText("");
      setCompilerStage("clarify");
      return;
    }
    try {
      const draftRes = await apiClient.draftAction(
        {
          transcript: voiceInput,
          language_code: toBcp47Language(language),
          business_category: domainPack.business_category,
          practice_mode: false,
        },
        authToken,
      );
      if (draftRes.status === "needs_clarification") {
        setClarificationText(
          pickLocalized(language, {
            te: draftRes.clarification_question_te,
            hi: draftRes.clarification_question_hi,
            en: draftRes.clarification_question_en ?? "",
          }),
        );
        setCompilerStage("clarify");
      } else {
        const rawDrafts = draftRes.drafts ?? [];
        const check = validateServerDraftAgainstUtterance(rawDrafts, voiceInput, language);
        if (!check.valid || rawDrafts.length === 0) {
          setAudioUploadStatus(t.voice.fallbackRejectedNotice);
          openSingleEntrySheet([
            {
              kind: "expense",
              item: "",
              amountInr: "",
              note: voiceInput,
              counterpartyLabel: "",
            },
          ]);
          return;
        }
        openSingleEntrySheet(normalizeDraftList(rawDrafts, voiceInput));
      }
    } catch {
      setClarificationText("");
      setCompilerStage("clarify");
    }
  }

  async function handleClarifyChoice(
    choice: "paid_cash" | "udhaar" | "planned",
  ) {
    const answers =
      choice === "paid_cash"
        ? { payment_status: "paid", purchase_status: "bought" }
        : choice === "udhaar"
          ? { payment_status: "credit", purchase_status: "delivered" }
          : { payment_status: "unpaid", purchase_status: "planned" };
    const fallbackKind: EntryKind =
      choice === "paid_cash" ? "expense" : choice === "udhaar" ? "udhaar_sale" : "advance";

    if (!authToken) {
      const parsed = parseSpokenAmount(voiceInput, language);
      openSingleEntrySheet([
        {
          kind: fallbackKind,
          item: "",
          amountInr: parsed !== null ? String(parsed) : "",
          note: voiceInput,
          counterpartyLabel: "",
        },
      ]);
      return;
    }

    try {
      const draftRes = await apiClient.draftAction(
        {
          transcript: voiceInput,
          language_code: toBcp47Language(language),
          business_category: domainPack.business_category,
          practice_mode: false,
          clarification_answers: answers,
        },
        authToken,
      );
      const rawDrafts = draftRes.drafts ?? [];
      const check = validateServerDraftAgainstUtterance(rawDrafts, voiceInput, language);
      if (check.valid && rawDrafts.length > 0) {
        openSingleEntrySheet(normalizeDraftList(rawDrafts, voiceInput));
        return;
      }
    } catch {
      // Fall through to local draft with user's selected clarification choice
    }
    const parsed = parseSpokenAmount(voiceInput, language);
    openSingleEntrySheet([
      {
        kind: fallbackKind,
        item: "",
        amountInr: parsed !== null ? String(parsed) : "",
        note: voiceInput,
        counterpartyLabel: "",
      },
    ]);
  }

  async function handleSaveOfflineDraft() {
    const activeDraft = task.state.draft;
    const rawAmount = activeDraft?.amountInr || parseSpokenAmount(voiceInput, language) || "";
    const normalizedAmount = parsePositiveAmountInr(rawAmount);
    if (!normalizedAmount) {
      setAudioUploadStatus(t.entries.emptyAmountError);
      return;
    }
    const rec = await enqueueOfflineOperation({
      owner_id: session.founderId ?? undefined,
      action_id:
        task.state.review?.preview.action_id ??
        (activeDraft ? `act_${activeDraft.draftId}_r${activeDraft.revision}` : undefined),
      action_type: activeDraft?.kind ?? "expense",
      expected_record_version:
        task.state.review?.preview.expected_record_version ?? activeDraft?.revision ?? 1,
      preview_hash: task.state.review?.preview.preview_hash ?? "0".repeat(64),
      expires_at: task.state.review?.preview.expires_at ?? null,
      payload: {
        amount_inr: normalizedAmount,
        item: activeDraft?.item ?? "",
        note: activeDraft?.note || voiceInput,
        expires_at: task.state.review?.preview.expires_at ?? undefined,
      },
    });
    setOfflineSavedId(rec.operation_id);
    const count = await getPendingOperationCount(session.founderId ?? undefined);
    onPendingSyncChange(count);
  }

  async function handleFlushOfflineSync() {
    if (!authToken || !session.founderId) {
      setSyncFlushStatus(t.entries.signInToSave);
      return;
    }
    try {
      const res = await flushPendingOperations(authToken, session.founderId);
      onPendingSyncChange(res.remainingCount);
      if (res.syncedCount > 0) {
        void session.refreshCapitalFirewall();
      }
      setSyncFlushStatus(
        interpolate(t.sync.syncedSummary, {
          synced: res.syncedCount,
          remaining: res.remainingCount,
        }),
      );
    } catch (err) {
      setSyncFlushStatus(formatApiError(err, language));
    }
  }

  async function handleAddUdhaar() {
    if (!authToken || !udhaarCustomer.trim()) return;
    setUdhaarError(null);
    try {
      await apiClient.recordUdhaar(
        {
          operation_id: `op_udh_ui_${Date.now()}`,
          customer_label: udhaarCustomer.trim(),
          amount_inr: udhaarAmount || "100",
        },
        authToken,
      );
      setUdhaarCustomer("");
      await refreshUdhaar();
    } catch {
      setUdhaarError(t.flows.f04.actionError);
    }
  }

  async function handleSettleUdhaar(entry: UdhaarEntryItem) {
    if (!authToken) return;
    setUdhaarError(null);
    const maxAmt = Number(entry.outstanding_inr);
    const raw = settleInputs[entry.txn_id] ?? entry.outstanding_inr;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > maxAmt) {
      setUdhaarError(interpolate(t.flows.f04.invalidSettleAmount, { max: entry.outstanding_inr }));
      return;
    }
    try {
      await apiClient.settleUdhaar(
        entry.txn_id,
        {
          operation_id: `op_settle_${Date.now()}`,
          amount_inr: parsed.toFixed(2),
        },
        authToken,
      );
      setSettleInputs((prev) => {
        const next = { ...prev };
        delete next[entry.txn_id];
        return next;
      });
      await refreshUdhaar();
    } catch {
      setUdhaarError(t.flows.f04.actionError);
    }
  }

  async function handleCreateOrder() {
    if (!authToken || !orderCustomer.trim()) return;
    setOpsError(null);
    try {
      const qtyNum = Math.max(1, Number(orderQty) || 1);
      await apiClient.createOrder(
        {
          customer_label: orderCustomer.trim(),
          items: [
            {
              name: domainPack.default_offering_name[language] ?? domainPack.unit_label,
              qty: qtyNum,
            },
          ],
          total_amount_inr: String(Math.max(0, Number(orderTotal) || 0)),
          advance_paid_inr: String(Math.max(0, Number(orderAdvance) || 0)),
          amount_paid_inr: String(Math.max(0, Number(orderAdvance) || 0)),
          udhaar_due_inr: "0",
          business_category: domainPack.business_category,
          unit_label: domainPack.unit_label,
          status: "confirmed",
        },
        authToken,
      );
      setOrderCustomer("");
      await Promise.all([refreshOrders(), refreshInventoryAndShopping(), refreshUdhaar()]);
    } catch {
      setOpsError(t.flows.f04.actionError);
    }
  }

  async function handleCancelOrder(order: OrderResponse) {
    if (!authToken) return;
    setOpsError(null);
    try {
      const res = await apiClient.cancelOrder(
        order.id,
        {
          expected_record_version: order.record_version,
          total_planned_meals: Math.max(1, confirmedUnits),
          cancelled_meals: 1,
          selling_price_per_meal_inr: domainPack.default_economics.selling_price_per_unit_inr,
          ingredient_cost_per_meal_inr: domainPack.default_economics.direct_cost_per_unit_inr,
          ingredients_already_purchased: true,
          refund_advance: false,
        },
        authToken,
      );
      setDailyActions(res.plan_repair_actions);
      await Promise.all([refreshOrders(), refreshInventoryAndShopping()]);
    } catch {
      setOpsError(t.flows.f04.actionError);
    }
  }

  async function handleSaveStock() {
    if (!authToken || !stockNameInput.trim()) return;
    setOpsError(null);
    try {
      await apiClient.upsertInventory(
        {
          ingredient_name: stockNameInput.trim(),
          unit: "kg",
          stock_on_hand: String(Math.max(0, Number(stockQtyInput) || 0)),
          per_meal_qty: String(Math.max(0, Number(stockPerUnitInput) || 0.25)),
          unit_cost_inr: String(Math.max(0, Number(stockCostInput) || 50)),
        },
        authToken,
      );
      setStockNameInput("");
      setStockQtyInput("");
      setStockPerUnitInput("");
      setStockCostInput("");
      await refreshInventoryAndShopping();
    } catch {
      setOpsError(t.flows.f04.actionError);
    }
  }

  async function handleTriggerPlanRepair() {
    const next = !cancelledPostShop;
    const nextUnits = next ? 6 : 10;
    setCancelledPostShop(next);
    setConfirmedUnits(nextUnits);

    if (!authToken) {
      setStock((prev) =>
        prev.map((row) => ({
          ...row,
          stockOnHand: Number((row.stockOnHand + (next ? 0.5 : -0.5)).toFixed(2)),
        })),
      );
      return;
    }

    setOpsError(null);
    try {
      const updated = await apiClient.triggerPlanRepair(
        {
          trigger_event: next ? "order_cancellation_post_shop" : "order_cancellation_pre_shop",
          context: {
            cancelled_orders: 4,
            loss_inr: "100.00",
            business_category: domainPack.business_category,
          },
        },
        authToken,
      );
      setDailyActions(updated);
      await refreshInventoryAndShopping(nextUnits);
    } catch {
      setOpsError(t.flows.f04.actionError);
    }
  }

  const displayName = founderName || t.appTitle;
  const activeCount =
    authToken && serverShoppingList ? serverShoppingList.confirmed_meals : confirmedUnits;

  return (
    <div className="space-y-4" data-testid="f04-flow">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="min-w-0">
          <h1 className="text-lg font-extrabold text-ink">{t.cards.f04.title}</h1>
          <p className="text-sm text-inkMuted">{t.cards.f04.desc}</p>
        </div>
        {storefrontEnabled && (
          <button
            type="button"
            data-testid="toggle-storefront-preview"
            onClick={() => setShowStorefront((prev) => !prev)}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-primary bg-primarySoft px-3.5 py-2 text-sm font-bold text-primary"
          >
            <Store className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {showStorefront ? t.flows.f04.hideOfferCard : t.flows.f04.showOfferCard}
            </span>
          </button>
        )}
      </div>

      {opsError && (
        <div
          role="alert"
          className="rounded-xl border-2 border-danger bg-dangerSoft px-3.5 py-2.5 text-sm font-bold text-dangerInk"
        >
          {opsError}
        </div>
      )}

      {storefrontEnabled && showStorefront && (
        <PublicStorefrontShell
          t={t}
          language={language}
          authToken={authToken}
          domainPack={domainPack}
          founderName={displayName}
        />
      )}

      {/* 1. Record Sale or Expense (single shared EntryEditor modal — zero duplicate mount) */}
      <section className="space-y-3 rounded-2xl border-2 border-primary bg-surfaceRaised p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
              <Mic className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <h2 className="text-base font-bold text-ink" data-testid="f04-compiler-heading">
              {t.flows.f04.compilerHeading}
            </h2>
          </div>
          <ListenPill
            variant="icon"
            text={t.flows.f04.compilerHeading}
            ariaLabel={`${t.repeatAudio}: ${t.flows.f04.compilerHeading}`}
            language={language}
            silentMode={silentMode}
            hideAmounts={hideAmounts}
            onSpoken={onCaptionUpdate}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="f04-mic-record-btn"
            onClick={() => onOpenEntryModal?.()}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-voiceAccent px-3.5 py-2.5 text-sm font-bold text-voiceAccentInk hover:bg-voiceAccentHover"
          >
            <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.flows.f04.recordMicBtn} / {t.voice.uploadClipBtn}</span>
          </button>

        </div>

        <label className="block space-y-1 text-sm font-bold text-ink">
          <span>{t.flows.f04.compilerHeading}</span>
          <input
            type="text"
            data-testid="f04-voice-input"
            value={voiceInput}
            onChange={(e) => setVoiceInput(e.target.value)}
            placeholder={pickLocalized(language, {
              te: "ఉదా: పాలు ₹120 / 5 టిఫిన్లు",
              hi: "उदा: दूध ₹120 / 5 टिफिन",
              en: "e.g. Milk ₹120 / 5 meals",
            })}
            className="min-h-[52px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-4 py-3 text-base font-medium text-ink"
          />
        </label>

        {audioUploadStatus && (
          <div className="text-sm font-semibold text-primary">{audioUploadStatus}</div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="compiler-parse-voice"
            onClick={() => void handleParseVoice()}
            className="min-h-[52px] flex-1 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk hover:bg-primaryHover"
          >
            {t.flows.f04.parseBtn}
          </button>
          {offlineSyncEnabled && (
            <>
              <button
                type="button"
                data-testid="compiler-save-offline"
                onClick={() => void handleSaveOfflineDraft()}
                className="inline-flex min-h-[52px] items-center gap-1.5 rounded-2xl border border-borderStrong bg-surfaceSubtle px-4 py-3 text-sm font-bold text-ink"
              >
                <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.entries.saveOfflineBtn}</span>
              </button>
              <button
                type="button"
                data-testid="compiler-flush-sync"
                onClick={() => void handleFlushOfflineSync()}
                className="min-h-[52px] rounded-2xl border border-primary bg-primarySoft px-4 py-3 text-sm font-bold text-primary"
              >
                {t.flushSyncBtn}
              </button>
            </>
          )}
        </div>

        {syncFlushStatus && (
          <div role="status" className="text-sm font-semibold text-primary">
            {syncFlushStatus}
          </div>
        )}

        {offlineSavedId && (
          <div
            role="status"
            data-testid="offline-draft-saved-banner"
            className="rounded-xl border border-accent bg-practiceBg p-3.5 text-sm font-bold text-practiceInk"
          >
            {t.entries.queuedOfflineNotice}
          </div>
        )}

        {compilerStage === "clarify" && (
          <div
            data-testid="compiler-ambiguity-box"
            className="space-y-3 rounded-xl border-2 border-accent bg-practiceBg p-4 text-sm font-semibold text-practiceInk"
          >
            <p>
              {clarificationText ||
                interpolate(t.flows.f04.clarifyQuestion, { unit: unitLabel })}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="compiler-clarify-confirm"
                onClick={() => void handleClarifyChoice("paid_cash")}
                className="min-h-[48px] flex-1 rounded-xl bg-primary px-3.5 py-2 text-sm font-bold text-primaryInk"
              >
                {t.voice.clarifyPaidCash}
              </button>
              <button
                type="button"
                data-testid="compiler-clarify-udhaar"
                onClick={() => void handleClarifyChoice("udhaar")}
                className="min-h-[48px] flex-1 rounded-xl border border-borderStrong bg-surfaceRaised px-3.5 py-2 text-sm font-bold text-ink"
              >
                {t.voice.clarifyCredit}
              </button>
              <button
                type="button"
                data-testid="compiler-clarify-planned"
                onClick={() => void handleClarifyChoice("planned")}
                className="min-h-[48px] flex-1 rounded-xl border border-borderStrong bg-surfaceRaised px-3.5 py-2 text-sm font-bold text-ink"
              >
                {t.voice.clarifyPlanned}
              </button>
              <button
                type="button"
                data-testid="compiler-reject-draft"
                onClick={() => {
                  task.dispatch({ type: "INVALIDATE_PREVIEW" });
                  setCompilerStage("rejected");
                }}
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-danger bg-surfaceRaised px-4 py-2 text-sm font-bold text-dangerInk"
              >
                <XCircle className="h-4 w-4" aria-hidden="true" />
                <span>{t.entries.discardBtn}</span>
              </button>
            </div>
          </div>
        )}

        {compilerStage === "rejected" && (
          <div
            role="status"
            data-testid="compiler-rejected-notice"
            className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm font-bold text-inkMuted"
          >
            {t.voice.cancelledNotice}
          </div>
        )}
      </section>

      {/* 2. Customer Orders + Cancel (with visible <label>s on every input) */}
      {authToken && (
        <section
          data-testid="f04-orders-card"
          className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
        >
          <h2 className="text-base font-bold text-ink">{t.flows.f04.ordersHeading}</h2>
          {CustomerOfferPreview !== null && privateCustomerOfferSlot &&
            session.phase === "authenticated" && session.founderId && authToken === session.authToken &&
            !session.practiceMode && !session.hydrating && !session.hideAmounts && !hideAmounts &&
            (language === "te" || language === "hi" || language === "en") && (
            <Suspense fallback={null}>
              <CustomerOfferPreview key={session.generation} locale={language} hideAmounts={hideAmounts} />
            </Suspense>
          )}
          {RepeatCustomerReviewPreview !== null && privateRepeatCustomerReviewSlot &&
            session.phase === "authenticated" && session.founderId && authToken === session.authToken &&
            !session.practiceMode && !session.hydrating && !session.hideAmounts && !hideAmounts &&
            session.effectiveLanguage === language && (language === "te" || language === "hi" || language === "en") && (
            <Suspense fallback={null}>
              <RepeatCustomerReviewPreview key={session.generation} locale={language} hideAmounts={hideAmounts} />
            </Suspense>
          )}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <label htmlFor="f04-order-customer" className="text-sm font-bold text-ink">
                  {t.flows.f04.orderCustomerPlaceholder}
                </label>
                {voiceFilled.order_customer && (
                  <VoiceFieldBadge
                    fieldName="order_customer"
                    label={t.voice.voiceFilledBadge}
                    undoLabel={t.voice.undoFieldBtn}
                    onUndo={() => undoField("order_customer", setOrderCustomer)}
                  />
                )}
              </div>
              <input
                id="f04-order-customer"
                type="text"
                data-testid="f04-order-customer-input"
                value={orderCustomer}
                onChange={(e) => manualSet("order_customer", e.target.value, setOrderCustomer)}
                className={`min-h-[48px] w-full rounded-xl border px-3.5 py-2 text-base text-ink ${
                  voiceFilled.order_customer
                    ? "border-2 border-primary bg-primarySoft"
                    : "border-borderStrong bg-surfaceSubtle"
                }`}
              />
            </div>

            <label className="space-y-1 text-sm font-bold text-ink">
              <span>{t.flows.f04.orderQtyPlaceholder}</span>
              <input
                type="number"
                min="1"
                value={orderQty}
                onChange={(e) => setOrderQty(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base tabular-nums text-ink"
              />
            </label>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <label htmlFor="f04-order-total" className="text-sm font-bold text-ink">
                  {t.flows.f04.orderTotalPlaceholder}
                </label>
                {voiceFilled.order_total && (
                  <VoiceFieldBadge
                    fieldName="order_total"
                    label={t.voice.voiceFilledBadge}
                    undoLabel={t.voice.undoFieldBtn}
                    onUndo={() => undoField("order_total", setOrderTotal)}
                  />
                )}
              </div>
              <input
                id="f04-order-total"
                type="number"
                min="0"
                value={orderTotal}
                onChange={(e) => manualSet("order_total", e.target.value, setOrderTotal)}
                className={`min-h-[48px] w-full rounded-xl border px-3 py-2 text-base tabular-nums text-ink ${
                  voiceFilled.order_total
                    ? "border-2 border-primary bg-primarySoft"
                    : "border-borderStrong bg-surfaceSubtle"
                }`}
              />
            </div>

            <label className="space-y-1 text-sm font-bold text-ink">
              <span>{t.flows.f04.orderAdvancePlaceholder}</span>
              <input
                type="number"
                min="0"
                value={orderAdvance}
                onChange={(e) => setOrderAdvance(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base tabular-nums text-ink"
              />
            </label>

            <div className="flex items-end">
              <button
                type="button"
                data-testid="f04-create-order-btn"
                onClick={() => void handleCreateOrder()}
                className="min-h-[48px] w-full rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
              >
                {t.flows.f04.addOrderBtn}
              </button>
            </div>
          </div>

          {orders.length === 0 ? (
            <p className="text-sm text-inkMuted">{t.flows.f04.noOrdersYet}</p>
          ) : (
            <div className="space-y-2">
              {orders.map((order) => (
                <div
                  key={order.id}
                  data-testid="f04-order-row"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3 text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-bold tabular-nums text-ink">
                      {order.customer_label} — {formatInr(order.total_amount_inr, { hideAmounts })}
                    </div>
                    <div className="text-sm text-inkMuted">
                      {interpolate(t.flows.f04.orderStatusLabel, {
                        status: humanizeOrderStatus(order.status, language),
                      })}
                      {!hideAmounts && Number(order.advance_paid_inr) > 0
                        ? ` · ${interpolate(t.flows.f04.orderAdvanceLabel, {
                            amount: order.advance_paid_inr,
                          })}`
                        : ""}
                    </div>
                  </div>
                  {(order.status === "confirmed" || order.status === "draft") && (
                    <button
                      type="button"
                      data-testid={`f04-cancel-order-${order.id}`}
                      onClick={() => void handleCancelOrder(order)}
                      className="min-h-[48px] rounded-xl border border-danger bg-dangerSoft px-3.5 py-2 text-sm font-bold text-dangerInk"
                    >
                      {t.flows.f04.cancelOrderBtn}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. Who Owes Me (Udhaar) — full hideAmounts masking & visible <label>s */}
      {udhaarEnabled && (
        <section
          data-testid="udhaar-tracker-card"
          className="space-y-3 rounded-2xl border border-accent bg-surfaceRaised p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2.5 text-base font-bold text-ink">
              <span
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{ backgroundColor: "var(--tint-marigold-bg)", color: "var(--tint-marigold-fg)" }}
              >
                <Wallet className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
              </span>
              <span>{t.flows.f04.udhaarHeading}</span>
            </h2>
            <span
              data-testid="udhaar-total-due"
              data-amount="true"
              className="rounded-full border border-accent bg-practiceBg px-3.5 py-1 text-sm font-extrabold tabular-nums text-practiceInk"
            >
              {formatInr(udhaarTotal, { hideAmounts })} {t.flows.f04.dueBadge}
            </span>
          </div>

          {udhaarError && (
            <p role="alert" className="text-sm font-bold text-danger">
              {udhaarError}
            </p>
          )}

          {authToken && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <label htmlFor="udhaar-cust-field" className="text-sm font-bold text-ink">
                    {t.flows.f04.customerNamePlaceholder}
                  </label>
                  {voiceFilled.udhaar_customer && (
                    <VoiceFieldBadge
                      fieldName="udhaar_customer"
                      label={t.voice.voiceFilledBadge}
                      undoLabel={t.voice.undoFieldBtn}
                      onUndo={() => undoField("udhaar_customer", setUdhaarCustomer)}
                    />
                  )}
                </div>
                <input
                  id="udhaar-cust-field"
                  type="text"
                  data-testid="udhaar-customer-input"
                  value={udhaarCustomer}
                  onChange={(e) => manualSet("udhaar_customer", e.target.value, setUdhaarCustomer)}
                  className={`min-h-[48px] w-full rounded-xl border px-3.5 py-2 text-base text-ink ${
                    voiceFilled.udhaar_customer
                      ? "border-2 border-primary bg-primarySoft"
                      : "border-borderStrong bg-surfaceSubtle"
                  }`}
                />
              </div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <label htmlFor="udhaar-amt-field" className="text-sm font-bold text-ink">
                    {t.entries.amountLabel}
                  </label>
                  {voiceFilled.udhaar_amount && (
                    <VoiceFieldBadge
                      fieldName="udhaar_amount"
                      label={t.voice.voiceFilledBadge}
                      undoLabel={t.voice.undoFieldBtn}
                      onUndo={() => undoField("udhaar_amount", setUdhaarAmount)}
                    />
                  )}
                </div>
                <input
                  id="udhaar-amt-field"
                  type="number"
                  data-testid="udhaar-amount-input"
                  value={udhaarAmount}
                  onChange={(e) => manualSet("udhaar_amount", e.target.value, setUdhaarAmount)}
                  className={`min-h-[48px] w-full rounded-xl border px-3.5 py-2 text-base tabular-nums text-ink ${
                    voiceFilled.udhaar_amount
                      ? "border-2 border-primary bg-primarySoft"
                      : "border-borderStrong bg-surfaceSubtle"
                  }`}
                />
              </div>

              <button
                type="button"
                data-testid="udhaar-record-btn"
                onClick={() => void handleAddUdhaar()}
                className="min-h-[48px] rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primaryInk sm:col-span-2"
              >
                {t.flows.f04.addDueBtn}
              </button>
            </div>
          )}

          {udhaarEntries.length > 0 ? (
            <div className="space-y-2.5">
              {udhaarEntries.map((entry) => (
                <div
                  key={entry.txn_id}
                  data-testid="udhaar-entry-row"
                  className="space-y-2.5 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3.5 text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-bold tabular-nums text-ink">
                      {entry.customer_label} — {formatInr(entry.outstanding_inr, { hideAmounts })}
                    </div>
                    <div className="text-sm tabular-nums text-inkMuted">
                      {t.flows.f04.udhaarTotalLabel} {formatInr(entry.original_amount_inr, { hideAmounts })} ·{" "}
                      {t.flows.f04.udhaarPaidLabel} {formatInr(entry.settled_amount_inr, { hideAmounts })}
                    </div>
                  </div>

                  {!hideAmounts && (
                    <div
                      data-testid={`udhaar-reminder-preview-${entry.txn_id}`}
                      className="rounded-xl border border-borderSubtle bg-surfaceRaised p-3 text-sm text-inkMuted"
                    >
                      <p className="font-bold text-ink">{t.flows.f04.copyOnlyReminderNote}</p>
                      <p className="mt-1">{entry.whatsapp_reminder_text}</p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (navigator.clipboard) {
                          void navigator.clipboard.writeText(entry.whatsapp_reminder_text);
                        }
                        setCopiedReminderId(entry.txn_id);
                      }}
                      className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-borderStrong bg-surfaceRaised px-3.5 py-2 text-sm font-bold text-ink"
                    >
                      <ClipboardCopy className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {copiedReminderId === entry.txn_id
                          ? t.flows.f04.copiedBtn
                          : t.flows.f04.whatsappReminderBtn}
                      </span>
                    </button>

                    {Number(entry.outstanding_inr) > 0 && (
                      <>
                        <label className="space-y-1 text-sm font-bold text-ink">
                          <span>{t.flows.f04.settleAmountLabel}</span>
                          <input
                            type="number"
                            min="1"
                            max={entry.outstanding_inr}
                            data-testid={`udhaar-settle-amount-${entry.txn_id}`}
                            value={settleInputs[entry.txn_id] ?? entry.outstanding_inr}
                            onChange={(e) =>
                              setSettleInputs((prev) => ({
                                ...prev,
                                [entry.txn_id]: e.target.value,
                              }))
                            }
                            className="min-h-[48px] w-28 rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-base tabular-nums text-ink"
                          />
                        </label>
                        <button
                          type="button"
                          data-testid={`udhaar-settle-${entry.txn_id}`}
                          onClick={() => void handleSettleUdhaar(entry)}
                          className="min-h-[48px] rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
                        >
                          {t.flows.f04.markPaidBtn}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-inkMuted">{t.flows.f04.noUdhaarPending}</p>
          )}
        </section>
      )}

      {/* 4. What to Buy Today (clean 2-column grid — fixes "Have qty" clipping at 360px!) */}
      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
            <ShoppingBasket className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <h2 className="text-base font-bold text-ink">
            {t.flows.f04.shoppingHeading} ({activeCount}{" "}
            {pluralizeUnit(unitLabel, activeCount, language)})
          </h2>
        </div>

        {authToken && (
          <div data-testid="f04-inventory-form" className="grid grid-cols-2 gap-2.5 text-sm">
            <div className="col-span-2 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <label htmlFor="stock-name-field" className="text-sm font-bold text-ink">
                  {t.flows.f04.stockNamePlaceholder}
                </label>
                {voiceFilled.stock_name && (
                  <VoiceFieldBadge
                    fieldName="stock_name"
                    label={t.voice.voiceFilledBadge}
                    undoLabel={t.voice.undoFieldBtn}
                    onUndo={() => undoField("stock_name", setStockNameInput)}
                  />
                )}
              </div>
              <input
                id="stock-name-field"
                type="text"
                value={stockNameInput}
                onChange={(e) => manualSet("stock_name", e.target.value, setStockNameInput)}
                className={`min-h-[48px] w-full rounded-xl border px-3.5 py-2 text-base text-ink ${
                  voiceFilled.stock_name
                    ? "border-2 border-primary bg-primarySoft"
                    : "border-borderStrong bg-surfaceSubtle"
                }`}
              />
            </div>

            <label className="space-y-1 text-sm font-bold text-ink">
              <span>{t.flows.f04.stockQtyPlaceholder}</span>
              <input
                type="number"
                min="0"
                value={stockQtyInput}
                onChange={(e) => setStockQtyInput(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base tabular-nums text-ink"
              />
            </label>

            <label className="space-y-1 text-sm font-bold text-ink">
              <span>{t.flows.f04.stockPerUnitPlaceholder}</span>
              <input
                type="number"
                min="0"
                step="0.1"
                value={stockPerUnitInput}
                onChange={(e) => setStockPerUnitInput(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base tabular-nums text-ink"
              />
            </label>

            <label className="space-y-1 text-sm font-bold text-ink">
              <span>{t.flows.f04.stockCostPlaceholder}</span>
              <input
                type="number"
                min="0"
                value={stockCostInput}
                onChange={(e) => setStockCostInput(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base tabular-nums text-ink"
              />
            </label>

            <div className="flex items-end">
              <button
                type="button"
                data-testid="f04-save-stock-btn"
                onClick={() => void handleSaveStock()}
                className="min-h-[48px] w-full rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primaryInk"
              >
                {t.flows.f04.saveStockBtn}
              </button>
            </div>
          </div>
        )}

        {authToken ? (
          serverShoppingList && Array.isArray(serverShoppingList.items) && serverShoppingList.items.length > 0 ? (
            <div className="space-y-2.5">
              {serverShoppingList.items.map((item) => (
                <div
                  key={item.ingredient_name}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-ink">{item.ingredient_name}</div>
                    <div className="tabular-nums text-inkMuted">
                      {t.flows.f04.needLabel} {item.required_qty} {item.unit} −{" "}
                      {t.flows.f04.haveLabel} {item.stock_on_hand} {item.unit}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-extrabold text-primary">
                      {t.flows.f04.buyLabel} {item.to_buy_qty} {item.unit}
                    </div>
                    <div className="text-inkMuted">
                      ~{formatInr(item.estimated_cost_inr, { hideAmounts })}
                    </div>
                  </div>
                </div>
              ))}
              <div className="text-right text-sm font-bold tabular-nums text-primary">
                {t.flows.f04.shoppingTotalLabel}:{" "}
                {formatInr(serverShoppingList.total_estimated_cost_inr, { hideAmounts })}
              </div>
            </div>
          ) : (
            <p className="text-sm text-inkMuted">{t.flows.f04.shoppingEmpty}</p>
          )
        ) : (
          <div className="space-y-2.5">
            {guestShoppingList.map((item) => (
              <div
                key={item.name}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="font-bold text-ink">{item.name}</div>
                  <div className="tabular-nums text-inkMuted">
                    {t.flows.f04.needLabel} {item.required} {item.unit} −{" "}
                    {t.flows.f04.haveLabel} {item.stockOnHand} {item.unit}
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-extrabold text-primary">
                    {t.flows.f04.buyLabel} {item.toBuy} {item.unit}
                  </div>
                  <div className="text-inkMuted">~{formatInr(item.cost, { hideAmounts })}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. Tomorrow's 3 Steps (Plan Repair) */}
      <section
        data-testid="plan-repair-card"
        className="space-y-3 rounded-2xl border border-accent bg-surfaceRaised p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2.5 text-base font-bold text-ink">
            <span
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: "var(--tint-ochre-bg)", color: "var(--tint-ochre-fg)" }}
            >
              <ListChecks className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <span>{t.flows.f04.planRepairHeading}</span>
          </h2>

          <button
            type="button"
            data-testid="trigger-cancel-plan-repair"
            onClick={() => void handleTriggerPlanRepair()}
            className="min-h-[48px] rounded-xl border border-accent bg-practiceBg px-4 py-2.5 text-sm font-bold text-practiceInk"
          >
            {cancelledPostShop ? t.flows.f04.normalPlanBtn : t.flows.f04.cancelPlanBtn}
          </button>
        </div>

        {authToken ? (
          dailyActions.length > 0 ? (
            <ul className="space-y-2.5 text-sm">
              {dailyActions.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-3 font-semibold text-ink"
                >
                  <div className="text-sm font-bold text-inkMuted">{item.action_date}</div>
                  <div>
                    {item.rank}.{" "}
                    {pickLocalized(language, {
                      te: item.title_te,
                      hi: item.title_hi,
                      en: item.title_en,
                    })}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-inkMuted">{t.flows.f04.noDailyActions}</p>
          )
        ) : (
          <ul className="space-y-2.5 text-sm">
            {guestTomorrowActions.map((line) => (
              <li
                key={line}
                className="rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-3 font-semibold text-ink"
              >
                {line}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
