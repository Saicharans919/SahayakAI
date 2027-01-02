import {currentDeskDisplayDay,type DeskDisplayReceipt} from "./deskDisplayReceipt";
import type { components } from "./schema";
import { checkedCreditSummary } from "./creditReadBasis";

export type HealthResponse = components["schemas"]["HealthResponse"];
export type BootstrapConfigResponse = components["schemas"]["BootstrapConfigResponse"];
export type PolicyRuleSummary = components["schemas"]["PolicyRuleSummary"];
export type DeskCatalogueOptions = components["schemas"]["DeskCatalogueOptions"];
export type CatalogueDeskRequest = components["schemas"]["CatalogueDeskRequest"];
export type CatalogueDeskResponse = components["schemas"]["CatalogueDeskResponse"];
export type ReviewedDeskRequest = components["schemas"]["ReviewedDeskRequest"];
export type ReviewedDeskResponse = components["schemas"]["ReviewedDeskResponse"];
export type PolicyScreenAllRequest = components["schemas"]["PolicyScreenAllRequest"];
export type PolicyScreenAllResponse = components["schemas"]["PolicyScreenAllResponse"];
export type CapitalFirewallRequest = components["schemas"]["CapitalFirewallRequest"];
export type CapitalFirewallResponse = components["schemas"]["CapitalFirewallResponse"];
export type CapitalFirewallStatusResponse = components["schemas"]["CapitalFirewallStatusResponse"];
export type ReviewedBusinessProfileBasis = components["schemas"]["ReviewedBusinessProfileBasis"];
export type BusinessProfileReviewRequest = components["schemas"]["BusinessProfileReviewRequest"];
export type BusinessProfileReviewPreview = components["schemas"]["BusinessProfileReviewPreview"];
export type BusinessProfileUpsertRequest = components["schemas"]["BusinessProfileUpsertRequest"];
export type BusinessProfileResponse = components["schemas"]["BusinessProfileResponse"];
export type AuthRegisterRequest = components["schemas"]["AuthRegisterRequest"];
export type AuthLoginRequest = components["schemas"]["AuthLoginRequest"];
export type AuthTokenResponse = components["schemas"]["AuthTokenResponse"];
export type FounderProfileResponse = components["schemas"]["FounderProfileResponse"];
export type FounderPreferencesRequest = components["schemas"]["FounderPreferencesRequest"];
export type ConsentUpdateRequest = components["schemas"]["ConsentUpdateRequest"];
export type ConsentListResponse = components["schemas"]["ConsentListResponse"];
export type ConsentRecordResponse = components["schemas"]["ConsentRecordResponse"];
export type TranscribeRequest = components["schemas"]["TranscribeRequest"];
export type TranscribeResponse = components["schemas"]["TranscribeResponse"];
export type TTSSynthesizeRequest = components["schemas"]["TTSSynthesizeRequest"];
export type TTSSynthesizeResponse = components["schemas"]["TTSSynthesizeResponse"];
export type VoiceTurnResponse = components["schemas"]["VoiceTurnResponse"];
export type ActionDraftRequest = components["schemas"]["ActionDraftRequest"];
export type ActionDraftResponse = components["schemas"]["ActionDraftResponse"];
export type ActionPreviewRequest = components["schemas"]["ActionPreviewRequest"];
export type BoundPreviewResponse = components["schemas"]["BoundPreviewResponse"];
export type ActionCommitRequest = components["schemas"]["ActionCommitRequest"];
export type ActionCommitResponse = components["schemas"]["ActionCommitResponse"];
export type ActionRejectRequest = components["schemas"]["ActionRejectRequest"];
export type ActionRejectResponse = components["schemas"]["ActionRejectResponse"];
export type ActionReverseRequest = components["schemas"]["ActionReverseRequest"];
export type ActionReverseResponse = components["schemas"]["ActionReverseResponse"];
export type OperationStatusResponse = components["schemas"]["OperationStatusResponse"];
export type PinVerifyResponse = components["schemas"]["PinVerifyResponse"];
export type PinRecoverRequest = components["schemas"]["PinRecoverRequest"];
export type LogoutResponse = components["schemas"]["LogoutResponse"];
export type DocumentConfirmRequest = components["schemas"]["DocumentConfirmRequest"];
export type WhatIfRequest = components["schemas"]["WhatIfRequest"];
export type WhatIfResponse = components["schemas"]["WhatIfResponse"];
export type DecisionContextRequest = components["schemas"]["DecisionContextRequest"];
export type DecisionContextPreview = components["schemas"]["DecisionContextPreview"];
export type WhatIfPreviewResponse = components["schemas"]["WhatIfPreviewResponse"];
export type WhatIfQuantityPairRequest = components["schemas"]["WhatIfQuantityPairRequest"];
export type WhatIfQuantityPairResponse = components["schemas"]["WhatIfQuantityPairResponse"];
export type FinancialScenarioSummary = components["schemas"]["FinancialScenarioSummary"];
export type TeachBackRequest = components["schemas"]["TeachBackRequest"];
export type TeachBackResponse = components["schemas"]["TeachBackResponse"];
export type ComplianceCheckRequest = components["schemas"]["ComplianceCheckRequest"];
export type ComplianceCheckResponse = components["schemas"]["ComplianceCheckResponse"];
export type CompetitorObservationRequest = components["schemas"]["CompetitorObservationRequest"];
export type CompetitorObservationResponse = components["schemas"]["CompetitorObservationResponse"];
export type BottomUpDemandRangeResponse = components["schemas"]["BottomUpDemandRangeResponse"];
export type OpportunityOptionsRequest = components["schemas"]["OpportunityOptionsRequest"];
export type OpportunityOptionsResponse = components["schemas"]["OpportunityOptionsResponse"];
export type PilotExperimentCreateRequest = components["schemas"]["PilotExperimentCreateRequest"];
export type PilotExperimentResponse = components["schemas"]["PilotExperimentResponse"];
export type PilotEvidenceRequest = components["schemas"]["PilotEvidenceRequest"];
export type PilotEvidenceRecordResponse = components["schemas"]["PilotEvidenceRecordResponse"];
export type PilotEvidenceScoreResponse = components["schemas"]["PilotEvidenceScoreResponse"];
export type InventoryUpsertRequest = components["schemas"]["InventoryUpsertRequest"];
export type InventoryStockResponse = components["schemas"]["InventoryStockResponse"];
export type OrderCreateRequest = components["schemas"]["OrderCreateRequest"];
export type OrderResponse = components["schemas"]["OrderResponse"];
export type OrderCancelRequest = components["schemas"]["OrderCancelRequest"];
export type ShoppingListResponse = components["schemas"]["ShoppingListResponse"];
export type DailyActionItem = components["schemas"]["DailyActionItem"];
export type PlanRepairRequest = components["schemas"]["PlanRepairRequest"];
export type UdhaarRecordRequest = components["schemas"]["UdhaarRecordRequest"];
export type UdhaarSettleRequest = components["schemas"]["UdhaarSettleRequest"];
export type UdhaarEntryItem = components["schemas"]["UdhaarEntryItem"];
export type UdhaarSummaryResponse = components["schemas"]["UdhaarSummaryResponse"];
export type StorefrontPublishRequest = components["schemas"]["StorefrontPublishRequest"];
export type StorefrontPublicResponse = components["schemas"]["StorefrontPublicResponse"];
export type OfflineSyncBatchRequest = components["schemas"]["OfflineSyncBatchRequest"];
export type OfflineSyncBatchResponse = components["schemas"]["OfflineSyncBatchResponse"];
export type OfflineProofOperationItem = components["schemas"]["OfflineProofOperationItem"];
export type OfflineExpenseRecoveryStatusRequest = components["schemas"]["OfflineExpenseRecoveryStatusRequest"];
export type OfflineExpenseRecoveryStatusResponse = components["schemas"]["OfflineExpenseRecoveryStatusResponse"];
export type DocumentScanRequest = components["schemas"]["DocumentScanRequest"];
export type DocumentScanResponse = components["schemas"]["DocumentScanResponse"];
export type DocumentRecordResponse = components["schemas"]["DocumentRecordResponse"];
export type DocumentStatusEntry = components["schemas"]["DocumentStatusEntry"];
export type DocumentReviewResponse = DocumentRecordResponse | components["schemas"]["DocumentRejectAcknowledgement"];
export type BusinessPackResponse = components["schemas"]["BusinessPackResponse"];
export type SupportResourceResponse = components["schemas"]["SupportResourceResponse"];
export type ReferralCreateRequest = components["schemas"]["ReferralCreateRequest"];
export type ReferralResponse = components["schemas"]["ReferralResponse"];
export type ReferralTransitionRequest = components["schemas"]["ReferralTransitionRequest"];
export type TelemetrySummaryResponse = components["schemas"]["TelemetrySummaryResponse"];
export type QaPersonaResetRequest = components["schemas"]["QaPersonaResetRequest"];
export type QaPersonaResetResponse = components["schemas"]["QaPersonaResetResponse"];
export type QaPreflightCheckItem = components["schemas"]["QaPreflightCheckItem"];
export type QaPreflightResponse = components["schemas"]["QaPreflightResponse"];
// Co-Founder wire contract. Pydantic Decimal outputs are JSON strings.
export type AreaType = "metro" | "rural_aspirational";
export type AreaClassification = AreaType | "unknown";
export type CoFounderWorkflowStage = "S1_IDEA_SETUP" | "S2_PRICING_FEES" | "S3_GET_CUSTOMERS" | "S4_PAPERWORK_OFFICE" | "S5_DAILY_RUN";
export type CoFounderOfficeType = "dic" | "lead_bank" | "csc_meeseva" | "municipal" | "rseti" | "bank_mitra" | "block_office";
export type CoFounderContextInput = Omit<components["schemas"]["CoFounderContextInput"], "area_type" | "state"> & { state?: string; area_type?: AreaType | null };
export type CoFounderSchemeMatch = components["schemas"]["CoFounderSchemeMatch"];
export type CoFounderBusinessOption = components["schemas"]["CoFounderBusinessOption"];
export type CoFounderProfitProposal = components["schemas"]["CoFounderProfitProposal"];
export type CoFounderMoneyDraftProposal = components["schemas"]["CoFounderMoneyDraftProposal"];
export type CoFounderApplyRequest = components["schemas"]["CoFounderApplyRequest"];
export type CoFounderApplyResponse = components["schemas"]["CoFounderApplyResponse"];
export type CoFounderHistoryTurn = { role: "user" | "assistant"; text: string; intent?: string | null; stage?: CoFounderWorkflowStage | null };
type MoneyInput = string | number;
export interface CoFounderPricingSnapshot {
  selling_price_per_unit_inr?: MoneyInput | null; unit_cost_inr?: MoneyInput | null;
  units_per_day?: number | null; daily_profit_inr?: MoneyInput | null; monthly_profit_inr?: MoneyInput | null; unit_label?: string | null;
}
export interface CoFounderActiveBusinessInput {
  business_key?: string | null; title?: string | null; business_category?: DomainPackConfig["business_category"] | null;
  startup_budget_inr?: MoneyInput | null; safe_reserve_inr?: MoneyInput | null; total_savings_inr?: MoneyInput | null;
  pincode?: string | null; state?: string | null; area_type?: AreaType | null; current_stage?: CoFounderWorkflowStage;
  completed_stages?: CoFounderWorkflowStage[]; pricing_snapshot?: CoFounderPricingSnapshot | null;
}
export interface CoFounderPlaybookGuide {
  business_key: string; business_title: string;
  fee_tiers: {tier_name: string; price_range_inr: string; suggested_price_inr: string; suggested_unit_cost_inr: string; suggested_units: number; notes: string}[];
  verified_profit_plan?: CoFounderProfitProposal | null; estimated_monthly_profit_inr: string;
  customer_acquisition_steps: string[]; marketing_script: string; compliance_notes: string[]; quick_actions: string[];
}
export interface CoFounderOfficeLocatorProposal {
  pincode: string; locality: string; district: string; state: string;
  source: "curated_verified" | "india_post_api" | "postal_prefix_fallback"; gst_threshold_note: string; area_type: AreaClassification; area_guidance: string;
  area_classification?: AreaClassification; candidate_only?: boolean;
  catchment_disambiguation_required?: boolean;
  catchment_boundary_note?: string;
  jurisdiction_warning_code?: string | null;
  offices: {office_type: CoFounderOfficeType; role_label: string; name: string; address: string; phone: string; google_maps_url: string; portal_url?: string | null; purpose_match: string}[];
  documents_to_carry: string[]; counter_script: string; official_portals: {label: string; url: string}[];
}
type DocumentKind = "loan_project_note" | "registration_prep_kit";
export interface CoFounderDocumentPacketProposal {
  doc_type: DocumentKind; title: string; subtitle: string; business_title: string; business_category: DomainPackConfig["business_category"];
  pincode?: string | null; state: string; area_type: AreaType; startup_budget_inr: string; safe_reserve_inr: string; selling_price_inr?: string | null;
  unit_cost_inr?: string | null; units_per_day?: number | null; daily_profit_inr?: string | null; monthly_profit_inr?: string | null;
  safe_monthly_emi_inr?: string | null; nearest_office_summary: string; checklist_items: string[]; counter_script: string;
  official_portal_label: string; official_portal_url: string; scam_warning: string; privacy_notice: string;
}
export interface CoFounderDocumentPdfRequest {
  hide_amounts?: boolean;
  doc_type: DocumentKind; language_code?: components["schemas"]["CoFounderTurnRequest"]["language_code"];
  business_title: string; business_category?: DomainPackConfig["business_category"]; business_key?: string | null;
  founder_name?: string; pincode?: string | null; state?: string; area_type?: AreaType | null;
  startup_budget_inr?: MoneyInput; safe_reserve_inr?: MoneyInput; total_savings_inr?: MoneyInput | null;
  selling_price_per_unit_inr?: MoneyInput | null; unit_cost_inr?: MoneyInput | null; units_per_day?: number | null;
  unit_label?: string; scheme_focus?: string | null; counter_script?: string | null;
}
export type CoFounderIntent = "explore_business" | "plan_profit" | "record_money" | "check_schemes" | "scan_bill" | "business_playbook_guide" | "locate_office" | "generate_document" | "clarify" | "cancel";
export type CoFounderProposal = Omit<components["schemas"]["CoFounderProposal"], "intent" | "playbook_guide" | "office_locator" | "document_packet"> & {
  intent: CoFounderIntent; playbook_guide?: CoFounderPlaybookGuide | null; office_locator?: CoFounderOfficeLocatorProposal | null; document_packet?: CoFounderDocumentPacketProposal | null;
};
export type CoFounderTurnRequest = Omit<components["schemas"]["CoFounderTurnRequest"], "founder_context" | "history" | "active_business"> & {
  founder_context?: CoFounderContextInput | null; history?: CoFounderHistoryTurn[]; active_business?: CoFounderActiveBusinessInput | null;
};
export type CoFounderTurnResponse = Omit<components["schemas"]["CoFounderTurnResponse"], "intent" | "proposal" | "workflow_stage" | "completed_stages" | "resolved_pincode" | "resolved_state" | "resolved_area_type"> & {
  intent: CoFounderIntent; proposal?: CoFounderProposal | null; workflow_stage: CoFounderWorkflowStage; completed_stages: CoFounderWorkflowStage[];
  resolved_pincode?: string | null; resolved_state?: string | null; resolved_area_type: AreaClassification;
};

// Wire schemas stay generated. Keep optional input defaults ergonomic for callers.
export type CoFounderStreamRequest = CoFounderTurnRequest & { hide_amounts?: boolean };
export type CoFounderStreamEvent = components["schemas"]["CoFounderStreamEvent"];
export type CoFounderFinalTurnPayload = components["schemas"]["CoFounderFinalTurnPayload"];
export type CoFounderResearchResource = components["schemas"]["CoFounderResearchResource"];
export type FounderCaseV1 = components["schemas"]["FounderCaseV1"];
type WireRehearsalRequest = components["schemas"]["CoFounderRehearsalRequest"];
export type CoFounderRehearsalRequest = Pick<WireRehearsalRequest, "role" | "step"> &
  Pick<CoFounderTurnRequest, "founder_context" | "active_business"> & {
    language_code?: WireRehearsalRequest["language_code"]; utterance?: string | null; hide_amounts?: boolean;
  };
export type CoFounderRehearsalResponse = components["schemas"]["CoFounderRehearsalResponse"];
type WithOptional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
export type CatalogDraftRequest = WithOptional<components["schemas"]["CatalogDraftRequest"], "hide_amounts" | "language_code">;
export type CatalogDraftResult = components["schemas"]["CatalogDraftResult"];
export type ReceiptPreviewRequest = WithOptional<components["schemas"]["ReceiptPreviewRequest"], "hide_amounts" | "language_code">;
export type ReceiptPreviewResult = components["schemas"]["ReceiptPreviewResult"];
export type PortalPrepRequest = WithOptional<components["schemas"]["PortalPrepRequest"], "language_code">;
export type PortalPrepResult = components["schemas"]["PortalPrepResult"];
export type ArenaDiagnostics = components["schemas"]["ArenaDiagnostics"];

// Blueprint-v3 generated contract types (single source of truth: backend/openapi.json)
export type AuthSessionStatusResponse = components["schemas"]["AuthSessionStatusResponse"];
export type DecisionReceiptV1 = components["schemas"]["DecisionReceiptV1"];
export type DecisionFactItem = components["schemas"]["DecisionFactItem"];
export type DecisionMissingFact = components["schemas"]["DecisionMissingFact"];
export type DecisionCalculationLine = components["schemas"]["DecisionCalculationLine"];
export type DecisionEvidenceCitation = components["schemas"]["DecisionEvidenceCitation"];
export type DecisionDependencyPin = components["schemas"]["DecisionDependencyPin"];
export type DecisionReceiptBuildRequest = components["schemas"]["DecisionReceiptBuildRequest-Input"];
export type DecisionReceiptBuildResponse = components["schemas"]["DecisionReceiptBuildResponse"];
export type DecisionWithdrawalCheckRequest = components["schemas"]["DecisionWithdrawalCheckRequest"];
export type DecisionWithdrawalCheckResponse = components["schemas"]["DecisionWithdrawalCheckResponse"];
export type RehearsalBridgeRequest = components["schemas"]["RehearsalBridgeRequest"];
export type RehearsalBridgeResponse = components["schemas"]["RehearsalBridgeResponse"];
export type ScenarioEstimateRequest = components["schemas"]["ScenarioEstimateRequest-Input"];
export type ScenarioEstimateResponse = components["schemas"]["ScenarioEstimateResponse"];
export type VentureCaseCreateRequest = components["schemas"]["VentureCaseCreateRequest"];
export type VentureCaseUpdateRequest = components["schemas"]["VentureCaseUpdateRequest"];
export type VentureCaseRevokeScopeRequest = components["schemas"]["VentureCaseRevokeScopeRequest"];
export type VentureCaseResponse = components["schemas"]["VentureCaseResponse"];
export type VentureReviewedPlanResponse = components["schemas"]["VentureReviewedPlanResponse"];
export type VentureCaseListResponse = components["schemas"]["VentureCaseListResponse"];
export type VentureQuoteCreateRequest = components["schemas"]["VentureQuoteCreateRequest"];
export type VentureQuoteWithdrawRequest = components["schemas"]["VentureQuoteWithdrawRequest"];
export type VentureQuoteResponse = components["schemas"]["VentureQuoteResponse"];
export type VentureQuoteListResponse = components["schemas"]["VentureQuoteListResponse"];
export type VentureDecisionReceiptRequest = components["schemas"]["VentureDecisionReceiptRequest"];
export type AuthorityAdmissionRequest = components["schemas"]["AuthorityAdmissionRequest"];
export type AuthorityAdmissionResponse = components["schemas"]["AuthorityAdmissionResponse"];
export type ChannelClaimCheckRequest = components["schemas"]["ChannelClaimCheckRequest"];
export type ChannelClaimCheckResponse = components["schemas"]["ChannelClaimCheckResponse"];
export type OrderLedgerEventRequest = components["schemas"]["OrderLedgerEventRequest"];
export type OrderLedgerEventReceipt = components["schemas"]["OrderLedgerEventReceipt"];
export type OrderLedgerProjectionResponse = components["schemas"]["OrderLedgerProjectionResponse"];
export type OrderLedgerReconcileResponse = components["schemas"]["OrderLedgerReconcileResponse"];
export type DpdpExportResponse = components["schemas"]["DpdpExportResponse"];
export type DpdpEraseRequest = components["schemas"]["DpdpEraseRequest"];
export type DpdpEraseResponse = components["schemas"]["DpdpEraseResponse"];

export interface DomainPackConfig {
  business_category: "food" | "tailoring" | "retail_vending" | "care_repair" | "tuition" | "crafts" | "custom";
  economic_archetype: "make_to_order" | "buy_resell" | "service_time";
  unit_label: string;
  offer_card_type: "menu" | "rate_card" | "catalogue" | "batch_card";
  requires_fssai: boolean;
  compliance_rule_ids: string[];
  display_names: Record<string, string>;
  unit_labels: Record<string, string>;
  default_offering_name: Record<string, string>;
  input_cost_labels: Record<string, string>;
  skill_chips: Array<Record<string, string>>;
  equipment_chips: Array<Record<string, string>>;
  default_economics: {
    selling_price_per_unit_inr: string;
    direct_cost_per_unit_inr: string;
    daily_units: number;
    founder_hours_per_day: string;
    fixed_daily_overhead_inr: string;
    wastage_percent: string;
  };
  sample_voice_utterance: string;
}

export interface ArenaHeadersState {
  asrModel: string;
  llmModel: string;
  ttsModel: string;
  vlmModel: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  messageTe?: string;
  messageHi?: string;

  constructor(
    message: string,
    status: number,
    code = "API_ERROR",
    messageTe?: string,
    messageHi?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.messageTe = messageTe;
    this.messageHi = messageHi;
  }
}

export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "http://127.0.0.1:8000";

export const COOKIE_SESSION_SENTINEL = "__cookie_session__";

const ARENA_STORAGE_KEY = "sahayak_arena_models";
const MUTATING_HTTP_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// Strictly in-memory security context (never persisted to localStorage/sessionStorage).
let activeCsrfToken: string | null = null;
let activeAudienceMode: "adult" | null = null;
let cookieSessionModeOverride: boolean | null = null;

export function isCookieSessionMode(): boolean {
  return cookieSessionModeOverride ?? import.meta.env.VITE_USE_COOKIE_SESSION === "true";
}

export function setCookieSessionModeForTest(next: boolean | null): void {
  cookieSessionModeOverride = next;
}

function effectiveCredentials(defaultMode: RequestCredentials): RequestCredentials {
  return isCookieSessionMode() ? "include" : defaultMode;
}

function attachCookieSecurityHeaders(
  headers: Record<string, string>,
  token: string | undefined,
  method: string,
): Record<string, string> {
  const out: Record<string, string> = { ...headers };
  if (token && token !== COOKIE_SESSION_SENTINEL) {
    out.Authorization = `Bearer ${token}`;
  } else if (token === COOKIE_SESSION_SENTINEL) {
    delete out.Authorization;
  }
  if (isCookieSessionMode()) {
    if (
      activeAudienceMode === "adult" &&
      !hasHeaderCaseInsensitive(out, "X-Sahayak-Audience")
    ) {
      out["X-Sahayak-Audience"] = "adult";
    }
    if (
      MUTATING_HTTP_METHODS.has(method.toUpperCase()) &&
      !hasHeaderCaseInsensitive(out, "X-CSRF-Token")
    ) {
      const csrf = getActiveCsrfToken();
      if (csrf) out["X-CSRF-Token"] = csrf;
    }
  }
  return out;
}

export function setActiveCsrfToken(token: string | null): void {
  const clean = typeof token === "string" ? token.trim() : "";
  activeCsrfToken = clean ? clean : null;
}

export function clearActiveCsrfToken(): void {
  activeCsrfToken = null;
}

export function getActiveCsrfToken(): string | null {
  if (activeCsrfToken) return activeCsrfToken;
  if (typeof document === "undefined" || !document.cookie) return null;
  for (const part of document.cookie.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === "sahayak_csrf") {
      const value = rest.join("=").trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

export function setClientAudienceMode(mode: "adult" | null): void {
  activeAudienceMode = mode === "adult" ? "adult" : null;
}

export function getClientAudienceMode(): "adult" | null {
  return activeAudienceMode;
}

function hasHeaderCaseInsensitive(headers: Record<string, string>, target: string): boolean {
  const lower = target.toLowerCase();
  return Object.keys(headers).some((k) => k.toLowerCase() === lower);
}

export function getStoredArenaOverrides(): Partial<ArenaHeadersState> | null {
  try {
    const raw = window.localStorage.getItem(ARENA_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ArenaHeadersState>;
    const out: Partial<ArenaHeadersState> = {};
    if (parsed.asrModel && parsed.asrModel !== "default") out.asrModel = parsed.asrModel;
    if (parsed.llmModel && parsed.llmModel !== "default") out.llmModel = parsed.llmModel;
    if (parsed.ttsModel && parsed.ttsModel !== "default") out.ttsModel = parsed.ttsModel;
    if (parsed.vlmModel && parsed.vlmModel !== "default") out.vlmModel = parsed.vlmModel;
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

export function getActiveArenaHeaders(): ArenaHeadersState {
  const overrides = getStoredArenaOverrides();
  return {
    asrModel: overrides?.asrModel ?? "default",
    llmModel: overrides?.llmModel ?? "default",
    ttsModel: overrides?.ttsModel ?? "default",
    vlmModel: overrides?.vlmModel ?? "default",
  };
}

export function setActiveArenaHeaders(next: ArenaHeadersState): void {
  try {
    const cleaned: Partial<ArenaHeadersState> = {};
    if (next.asrModel && next.asrModel !== "default") cleaned.asrModel = next.asrModel;
    if (next.llmModel && next.llmModel !== "default") cleaned.llmModel = next.llmModel;
    if (next.ttsModel && next.ttsModel !== "default") cleaned.ttsModel = next.ttsModel;
    if (next.vlmModel && next.vlmModel !== "default") cleaned.vlmModel = next.vlmModel;
    if (Object.keys(cleaned).length === 0) {
      window.localStorage.removeItem(ARENA_STORAGE_KEY);
    } else {
      window.localStorage.setItem(ARENA_STORAGE_KEY, JSON.stringify(cleaned));
    }
  } catch {
    // Ignore storage issues
  }
}

export function clearActiveArenaHeaders(): void {
  try {
    window.localStorage.removeItem(ARENA_STORAGE_KEY);
  } catch {
    // Ignore storage issues
  }
}

const SHORT_TO_ACCEPT_LANG: Record<string, string> = {
  te: "te-IN",
  hi: "hi-IN",
  en: "en-IN",
  kn: "kn-IN",
  ta: "ta-IN",
  ml: "ml-IN",
};

function getActiveAcceptLanguage(): string {
  try {
    const raw =
      (typeof window !== "undefined" ? window.localStorage.getItem("sahayak_lang") : null) ||
      (typeof document !== "undefined" ? document.documentElement.lang : null) ||
      "te";
    const short = raw.split("-")[0]?.toLowerCase() || "te";
    return SHORT_TO_ACCEPT_LANG[short] ?? "te-IN";
  } catch {
    return "te-IN";
  }
}

function createRequestSignal(
  externalSignal: AbortSignal | undefined | null,
  timeoutMs: number,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    const err =
      typeof DOMException !== "undefined"
        ? new DOMException("Request timed out", "TimeoutError")
        : Object.assign(new Error("Request timed out"), { name: "TimeoutError" });
    controller.abort(err);
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    },
  };
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  token?: string,
  signal?: AbortSignal,
  timeoutMs = 15_000,
  onSuccessHeaders?: (h:Headers)=>void,
): Promise<T> {
  // M1: NEVER send default X-*-Model: mock headers on normal founder requests.
  // Only attach overrides explicitly saved from /qa Inspector.
  const arenaOverrides = getStoredArenaOverrides();
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const method = (init?.method ?? "GET").toUpperCase();
  const extraHeaders: Record<string, string> = {
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };
  if (
    activeAudienceMode === "adult" &&
    !hasHeaderCaseInsensitive(extraHeaders, "X-Sahayak-Audience")
  ) {
    extraHeaders["X-Sahayak-Audience"] = "adult";
  }
  if (
    MUTATING_HTTP_METHODS.has(method) &&
    !hasHeaderCaseInsensitive(extraHeaders, "X-CSRF-Token")
  ) {
    const csrf = getActiveCsrfToken();
    if (csrf) {
      extraHeaders["X-CSRF-Token"] = csrf;
    }
  }
  const headers: Record<string, string> = {
    "Accept-Language": getActiveAcceptLanguage(),
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(arenaOverrides?.asrModel ? { "X-ASR-Model": arenaOverrides.asrModel } : {}),
    ...(arenaOverrides?.llmModel ? { "X-LLM-Model": arenaOverrides.llmModel } : {}),
    ...(arenaOverrides?.ttsModel ? { "X-TTS-Model": arenaOverrides.ttsModel } : {}),
    ...(arenaOverrides?.vlmModel ? { "X-VLM-Model": arenaOverrides.vlmModel } : {}),
    ...extraHeaders,
  };
  if (token && token !== COOKIE_SESSION_SENTINEL) {
    headers.Authorization = `Bearer ${token}`;
  }

  const useCookieCreds =
    init?.credentials ?? (isCookieSessionMode() ? "include" : undefined);

  const combined = createRequestSignal(signal ?? init?.signal, timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      ...(useCookieCreds ? { credentials: useCookieCreds } : {}),
      cache: "no-store",
      signal: combined.signal,
      headers,
    });
  } finally {
    combined.cleanup();
  }

  if (!response.ok) {
    let code = "API_ERROR";
    let msg = "We couldn’t confirm the result. Check before trying again.";
    let msgTe: string | undefined;
    let msgHi: string | undefined;
    try {
      const errBody = (await response.json()) as {
        error?: { code?: string; message_en?: string; message_te?: string; message_hi?: string };
        detail?: string | Array<{ msg?: string }>;
      };
      if (errBody.error) {
        code = errBody.error.code ?? code;
        msg = errBody.error.message_en ?? msg;
        msgTe = errBody.error.message_te;
        msgHi = errBody.error.message_hi;
      } else if (typeof errBody.detail === "string") {
        msg = errBody.detail;
      } else if (Array.isArray(errBody.detail) && errBody.detail[0]?.msg) {
        msg = errBody.detail[0].msg;
      }
    } catch {
      // Non-JSON error body
    }
    throw new ApiError(msg, response.status, code, msgTe, msgHi);
  }
  onSuccessHeaders?.(response.headers);
  return (await response.json()) as T;
}

async function requestDeskReceipt<T>(path:string,init:RequestInit,token:string,signal?:AbortSignal):Promise<DeskDisplayReceipt<T>>{
 let displayDay:string|null=null;
 const data=await requestJson<T>(path,{...init,cache:"no-store",redirect:"error"},token,signal,15000,headers=>{displayDay=currentDeskDisplayDay(headers);});
 return {data,displayDay};
}
// Body-only legacy lists have no way to prove that multilingual headings are
// historical verification prompts, rather than today's profile mixed into yesterday's facts.
const recordedActionRows=new WeakSet<object>();
export const recordedActionHasBasis=(r:unknown):boolean=>!!r&&typeof r==="object"&&recordedActionRows.has(r);
export const nextFounderActionDay=(now=new Date())=>new Date(now.valueOf() + 19800000 + 86400000).toISOString().slice(0,10);
async function readRecordedDailyActions(token:string,day:string):Promise<DailyActionItem[]>{
 if(!/^\d{4}-\d{2}-\d{2}$/u.test(day)||!Number.isFinite(Date.parse(day+"T00:00:00Z"))||new Date(day+"T00:00:00Z").toISOString().slice(0,10)!==day)throw Error("Invalid action day");
 let admitted=false;
 const rows=await requestJson<DailyActionItem[]>("/v1/ops/daily-actions?"+new URLSearchParams({action_date:day}),{cache:"no-store",redirect:"error"},token,undefined,15000,h=>{
   const c=(h.get("Cache-Control")??"").toLowerCase().split(",").map(s=>s.trim());
   admitted=h.get("X-Sahayak-Daily-Action-Basis")==="recorded-trigger-rank-only-v1"&&c.includes("private")&&c.includes("no-store")&&!c.includes("public");
 });
 if(Array.isArray(rows)&&admitted)for(const row of rows){if(row&&typeof row==="object"){Object.freeze(row);recordedActionRows.add(row)}}
 return rows;
}

// The offline batch ACK can remove a pending write. Its raw JSON needs a single
// meaning, before the worker's closed decoded-envelope and row-identity checks.
// Other JSON endpoints retain their original requestJson behavior.
const OFFLINE_BATCH_JSON_LIMIT=64*1024;
const OFFLINE_BATCH_JSON_DEPTH=16;
const OFFLINE_BATCH_JSON_NODES=4096;
function badOfflineBatch():never{
  throw new ApiError("The sync response could not be verified.",502,"INVALID_OFFLINE_SYNC_RESPONSE");
}
function parseUniqueOfflineBatchJson(text:string):unknown{
  let pos=0,nodes=0;
  const space=(v:string|undefined)=>v===" "||v==="\t"||v==="\n"||v==="\r";
  function skip(){while(space(text[pos]))pos++;}
  function stringToken():string{
    if(text[pos]!=='"')return badOfflineBatch();
    const start=pos++;
    while(pos<text.length){
      const c=text[pos++];
      if(c==='"'){
        // Decode the whole token with the native JSON string grammar. In
        // particular a literal key and its Unicode-escaped spelling collide.
        try{return JSON.parse(text.slice(start,pos)) as string;}
        catch{return badOfflineBatch();}
      }
      if(c==="\\"){
        if(pos>=text.length)return badOfflineBatch();
        const escaped=text[pos++];
        if(escaped==="u"){
          if(!/^[0-9a-fA-F]{4}$/.test(text.slice(pos,pos+4)))return badOfflineBatch();
          pos+=4;
        }else if(!'"\\/bfnrt'.includes(escaped))return badOfflineBatch();
      }else if(c.charCodeAt(0)<32)return badOfflineBatch();
    }
    return badOfflineBatch();
  }
  function value(depth:number):void{
    if(depth>OFFLINE_BATCH_JSON_DEPTH || ++nodes>OFFLINE_BATCH_JSON_NODES)return badOfflineBatch();
    skip();
    const opening=text[pos];
    if(opening==="{" || opening==="["){
      const close=opening==="{"?"}":"]";
      const names=new Set<string>();
      pos++;skip();
      if(text[pos]===close){pos++;return;}
      for(;;){
        if(opening==="{"){
          if(++nodes>OFFLINE_BATCH_JSON_NODES)return badOfflineBatch();
          const name=stringToken();
          if(names.has(name))return badOfflineBatch();
          names.add(name);
          skip();
          if(text[pos++]!==":")return badOfflineBatch();
        }
        value(depth+1);skip();
        if(text[pos]===close){pos++;return;}
        if(text[pos++]!==",")return badOfflineBatch();
        skip();
      }
    }
    if(opening==='"'){stringToken();return;}
    // Delimit a primitive, then check its complete lexical grammar. Object and
    // array separators, nesting, string escapes and key roles are scanned above.
    const start=pos;
    while(pos<text.length && !space(text[pos]) && !",]}".includes(text[pos]))pos++;
    const primitive=text.slice(start,pos);
    if(primitive!=="true" && primitive!=="false" && primitive!=="null" &&
       !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/u.test(primitive))
      return badOfflineBatch();
  }
  value(0);skip();
  if(pos!==text.length)return badOfflineBatch();
  // No object has been constructed by the scanner. The native decoder can
  // now safely create the value; the worker still validates its exact shape.
  try{return JSON.parse(text) as unknown;}
  catch{return badOfflineBatch();}
}
async function readOfflineBatchJson(response:Response,signal:AbortSignal):Promise<unknown>{
  signal.throwIfAborted();
  if(!response.body)return badOfflineBatch();
  const reader=response.body.getReader();
  const decoder=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true});
  let total=0,text="",ended=false;
  const cancel=()=>{void reader.cancel().catch(()=>{});};
  signal.addEventListener("abort",cancel,{once:true});
  try{
    for(;;){
      signal.throwIfAborted();
      const {value,done}=await reader.read();
      signal.throwIfAborted();
      if(done){ended=true;text+=decoder.decode();break;}
      total+=value.byteLength;
      if(total>OFFLINE_BATCH_JSON_LIMIT)return badOfflineBatch();
      text+=decoder.decode(value,{stream:true});
    }
    signal.throwIfAborted();
    return parseUniqueOfflineBatchJson(text);
  }catch(error){
    if(signal.aborted)signal.throwIfAborted();
    if(error instanceof ApiError)throw error;
    return badOfflineBatch();
  }finally{
    signal.removeEventListener("abort",cancel);
    if(!ended)cancel();
    reader.releaseLock();
  }
}
async function requestOfflineSyncBatch(body:OfflineSyncBatchRequest,token:string,signal?:AbortSignal):Promise<OfflineSyncBatchResponse>{
  // Deliberately keep the existing request headers and non-OK error behavior;
  // only a successful offline batch response needs this exact raw decoder.
  const arena=getStoredArenaOverrides();
  const headers:Record<string,string>=attachCookieSecurityHeaders({
    "Accept-Language":getActiveAcceptLanguage(),"Content-Type":"application/json",
    ...(arena?.asrModel?{"X-ASR-Model":arena.asrModel}:{}),
    ...(arena?.llmModel?{"X-LLM-Model":arena.llmModel}:{}),
    ...(arena?.ttsModel?{"X-TTS-Model":arena.ttsModel}:{}),
    ...(arena?.vlmModel?{"X-VLM-Model":arena.vlmModel}:{}),
  }, token, "POST");
  const path="/v1/sync/batch";
  const combined=createRequestSignal(signal,15_000);
  try{
    combined.signal.throwIfAborted();
    const response=await fetch(API_BASE_URL+path,{method:"POST",body:JSON.stringify(body),headers,...(isCookieSessionMode()?{credentials:"include" as const}:{}),signal:combined.signal});
    combined.signal.throwIfAborted();
    if(!response.ok){
      let code="API_ERROR",msg="We couldn’t confirm the result. Check before trying again.";
      let msgTe:string|undefined,msgHi:string|undefined;
      try{
        const errBody=(await response.json()) as {
          error?:{code?:string;message_en?:string;message_te?:string;message_hi?:string};
          detail?:string|Array<{msg?:string}>;
        };
        if(errBody.error){
          code=errBody.error.code??code;msg=errBody.error.message_en??msg;
          msgTe=errBody.error.message_te;msgHi=errBody.error.message_hi;
        }else if(typeof errBody.detail==="string")msg=errBody.detail;
        else if(Array.isArray(errBody.detail)&&errBody.detail[0]?.msg)msg=errBody.detail[0].msg;
      }catch{/* Existing fallback for non-JSON errors. */}
      combined.signal.throwIfAborted();
      throw new ApiError(msg,response.status,code,msgTe,msgHi);
    }
    return await readOfflineBatchJson(response,combined.signal) as OfflineSyncBatchResponse;
  }finally{combined.cleanup();}
}

export type FounderTurnInterpretationInput=components["schemas"]["FTInput"];
async function requestFounderTurnInterpretation(token:string,body:FounderTurnInterpretationInput|undefined,signal?:AbortSignal):Promise<unknown>{
  const fail=()=>new ApiError("Selected words could not be checked",502,"FOUNDER_TURN_INTERPRETATION_UNAVAILABLE");
  if(!token)throw fail();
  const own=(v:unknown,keys:string[]):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&
    (Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)&&Reflect.ownKeys(v).length===keys.length&&
    keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&Object.hasOwn(d,"value");});
  if(body!==undefined&&(!own(body,["expected","consent","clause"])||body.consent!==true||typeof body.clause!=="string"||
      !body.clause||body.clause.length>80||body.clause.trim()!==body.clause||
      !own(body.expected,["provider","model","purpose","revision"])||body.expected.provider!=="gemini"||
      typeof body.expected.model!=="string"||body.expected.model.length>60||
      !/^gemini-[0-9]+(?:\.[0-9]+)?-(?:flash|pro)(?:-lite)?(?:-[0-9]{3})?$/.test(body.expected.model)||
      body.expected.purpose!=="founder_turn_interpretation_v1"||body.expected.revision!==1))throw fail();
  const combined=createRequestSignal(signal,6500);
  try{
    combined.signal.throwIfAborted();
    const reqMethod=body===undefined?"GET":"POST";
    const response=await fetch(API_BASE_URL+"/v1/cofounder/founder-turn/interpretation",{
      method:reqMethod,headers:attachCookieSecurityHeaders(body===undefined?{}:{"Content-Type":"application/json"},token,reqMethod),
      ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:combined.signal,redirect:"error",credentials:effectiveCredentials("omit"),cache:"no-store"
    });
    combined.signal.throwIfAborted();
    if(response.status!==200||!response.body)throw fail();
    const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true});
    let bytes=0,text="",ended=false;
    const cancel=()=>{void reader.cancel().catch(()=>{});};
    combined.signal.addEventListener("abort",cancel,{once:true});
    try{
      for(;;){
        combined.signal.throwIfAborted();
        const {done,value}=await reader.read();
        combined.signal.throwIfAborted();
        if(done){ended=true;text+=decoder.decode();break;}
        bytes+=value.byteLength;if(bytes>8192)throw fail();
        text+=decoder.decode(value,{stream:true});
      }
      return parseUniqueOfflineBatchJson(text);
    }finally{combined.signal.removeEventListener("abort",cancel);if(!ended)cancel();reader.releaseLock();}
  }catch(error){if(combined.signal.aborted)combined.signal.throwIfAborted();throw fail();}
  finally{combined.cleanup();}
}


// The selection receipt is a deliberately opened review visit. It does not
// confer ledger, spending, attribution or global-business authority.
export type VentureScope=components["schemas"]["VentureScope"];
export type VentureReceipt=components["schemas"]["VentureReceipt"];
type VentureHeld=components["schemas"]["VentureHeld"];
type VentureUnknown=components["schemas"]["VentureUnknown"];
type VentureCatalogueReply=components["schemas"]["VentureCatalogueReady"]|VentureHeld;
type VentureCommandReply=components["schemas"]["VentureRecorded"]|VentureHeld|VentureUnknown;
type VentureReadReply=components["schemas"]["VentureObserved"]|VentureHeld;
type VentureIssueInput=components["schemas"]["VentureIssueRequest"];
type VentureReadInput=components["schemas"]["VentureReadRequest"];
type VentureRevokeInput=components["schemas"]["VentureRevokeRequest"];
type VenturePath="/v1/ventures/catalogue"|"/v1/ventures/selection"|"/v1/ventures/selection/read"|"/v1/ventures/selection/revoke";
const ventureFailure=()=>new ApiError("Business review could not be verified",502,"VENTURE_CONTEXT_UNVERIFIED");
function ventureOwn(value:unknown,keys:string[]):value is Record<string,unknown>{
  return !!value&&typeof value==="object"&&!Array.isArray(value)&&
    (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null)&&
    Reflect.ownKeys(value).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(value,k);return !!d&&Object.hasOwn(d,"value");});
}
function ventureUuid(value:unknown):value is string{
  return typeof value==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)&&
    value!=="00000000-0000-0000-0000-000000000000";
}
function ventureScope(value:unknown):value is VentureScope{
  return ventureOwn(value,["venture_id","selection_id","version"])&&ventureUuid(value.venture_id)&&ventureUuid(value.selection_id)&&
    (value.version===1||value.version===2);
}
// Precisely compare the server's UTC timestamps without using the device
// clock to assert a current selection, or rounding sub-second values.
function ventureUtc(value:unknown):string|null{
  if(typeof value!=="string")return null;
  const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(?:Z|\+00:00)$/.exec(value);
  if(!m)return null;
  const y=Number(m[1]),mo=Number(m[2]),d=Number(m[3]),h=Number(m[4]),mi=Number(m[5]),s=Number(m[6]);
  const leap=y%4===0&&(y%100!==0||y%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  if(y===0||mo<1||mo>12||d<1||d>days[mo-1]||h>23||mi>59||s>59)return null;
  return value.slice(0,19)+"."+(m[7]??"").padEnd(6,"0");
}
function ventureReceipt(value:unknown):value is VentureReceipt{
  if(!ventureOwn(value,["scope","state","issued_at","expires_at"])||!ventureScope(value.scope))return false;
  if(value.state!==(value.scope.version===1?"active":"revoked"))return false;
  const start=ventureUtc(value.issued_at),end=ventureUtc(value.expires_at);
  return start!==null&&end!==null&&start<end;
}
function ventureSameScope(a:VentureScope,b:VentureScope){return a.venture_id===b.venture_id&&a.selection_id===b.selection_id&&a.version===b.version;}
function ventureStatus<S extends string>(value:unknown,status:S):value is {status:S}{
  return ventureOwn(value,["status"])&&value.status===status;
}
async function requestVentureContext(path:VenturePath,body:unknown,token:string,signal?:AbortSignal):Promise<unknown>{
  if(!token)throw ventureFailure();
  const valid=path==="/v1/ventures/catalogue"?body===undefined:
    path==="/v1/ventures/selection"?ventureOwn(body,["venture_id","confirmed"])&&ventureUuid(body.venture_id)&&body.confirmed===true:
    path==="/v1/ventures/selection/read"?ventureOwn(body,["scope"])&&ventureScope(body.scope)&&body.scope.version===1:
    ventureOwn(body,["scope","confirmed"])&&ventureScope(body.scope)&&body.scope.version===1&&body.confirmed===true;
  if(!valid)throw ventureFailure();
  const combined=createRequestSignal(signal,10000);
  try{
    combined.signal.throwIfAborted();
    const reqMethod=body===undefined?"GET":"POST";
    const response=await fetch(API_BASE_URL+path,{
      method:reqMethod,
      headers:attachCookieSecurityHeaders(body===undefined?{}:{"Content-Type":"application/json"},token,reqMethod),
      ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:combined.signal,redirect:"error",credentials:effectiveCredentials("omit"),cache:"no-store"
    });
    combined.signal.throwIfAborted();
    if(response.status!==200||!response.body||!/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type")??""))throw ventureFailure();
    const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true});
    let bytes=0,text="",ended=false;
    const cancel=()=>{void reader.cancel().catch(()=>{});};
    combined.signal.addEventListener("abort",cancel,{once:true});
    try{
      for(;;){
        combined.signal.throwIfAborted();
        const {done,value}=await reader.read();
        combined.signal.throwIfAborted();
        if(done){ended=true;text+=decoder.decode();break;}
        bytes+=value.byteLength;if(bytes>16384)throw ventureFailure();
        text+=decoder.decode(value,{stream:true});
      }
      return parseUniqueOfflineBatchJson(text);
    }finally{combined.signal.removeEventListener("abort",cancel);if(!ended)cancel();reader.releaseLock();}
  }catch(error){if(combined.signal.aborted)combined.signal.throwIfAborted();throw ventureFailure();}
  finally{combined.cleanup();}
}
async function getVentureCatalogue(token:string,signal?:AbortSignal):Promise<VentureCatalogueReply>{
  const v=await requestVentureContext("/v1/ventures/catalogue",undefined,token,signal);
  if(ventureStatus(v,"held"))return v;
  if(!ventureOwn(v,["status","venture_ids"])||v.status!=="ready"||!Array.isArray(v.venture_ids)||v.venture_ids.length>100||
    !v.venture_ids.every(ventureUuid)||!v.venture_ids.every((id,i,a)=>i===0||a[i-1]<id))throw ventureFailure();
  return {status:"ready",venture_ids:v.venture_ids};
}
async function issueVentureSelection(body:VentureIssueInput,token:string,signal?:AbortSignal):Promise<VentureCommandReply>{
  const v=await requestVentureContext("/v1/ventures/selection",body,token,signal);
  if(ventureStatus(v,"held")||ventureStatus(v,"unknown_completion"))return v;
  if(!ventureOwn(v,["status","receipt"])||v.status!=="recorded"||!ventureReceipt(v.receipt)||
    v.receipt.scope.version!==1||v.receipt.scope.venture_id!==body.venture_id)throw ventureFailure();
  return {status:"recorded",receipt:v.receipt};
}
async function readVentureSelection(body:VentureReadInput,token:string,signal?:AbortSignal):Promise<VentureReadReply>{
  const v=await requestVentureContext("/v1/ventures/selection/read",body,token,signal);
  if(ventureStatus(v,"held"))return v;
  if(!ventureOwn(v,["status","receipt"])||v.status!=="observed"||!ventureReceipt(v.receipt)||
    v.receipt.scope.version!==1||!ventureSameScope(v.receipt.scope,body.scope))throw ventureFailure();
  return {status:"observed",receipt:v.receipt};
}
async function revokeVentureSelection(body:VentureRevokeInput,token:string,signal?:AbortSignal):Promise<VentureCommandReply>{
  const v=await requestVentureContext("/v1/ventures/selection/revoke",body,token,signal);
  if(ventureStatus(v,"held")||ventureStatus(v,"unknown_completion"))return v;
  if(!ventureOwn(v,["status","receipt"])||v.status!=="recorded"||!ventureReceipt(v.receipt)||
    v.receipt.scope.version!==2||!ventureSameScope(v.receipt.scope,{...body.scope,version:2}))throw ventureFailure();
  return {status:"recorded",receipt:v.receipt};
}


// Founder-authored named identity creation, not a selection or finance grant.
export type VentureCreationPreview=components["schemas"]["VentureCreationPreview"];
export type VentureCreationReceipt=components["schemas"]["VentureCreationReceipt"];
export type VentureNamedEntry=components["schemas"]["VentureCatalogueNamedEntry"];
type VentureNamedReply=components["schemas"]["VentureCatalogueNamedReady"]|VentureHeld;
type VentureCreationPreviewReply=components["schemas"]["VentureCreationPreviewReady"]|VentureHeld;
type VentureCreationConfirmReply=components["schemas"]["VentureCreationRecorded"]|components["schemas"]["VentureCreationAlreadyRecorded"]|VentureHeld|VentureUnknown;
type VentureCreationStatusReply=components["schemas"]["VentureCreationObserved"]|VentureHeld;
type VentureCreationConfirmInput=components["schemas"]["VentureCreationConfirmRequest"];
export type VentureCreationProof=components["schemas"]["VentureCreationStatusRequest"]&{labelFingerprint:string};
type CreationPath="/v1/ventures/catalogue/v2"|"/v1/ventures/creation/preview"|"/v1/ventures/creation/confirm"|"/v1/ventures/creation/status";
const creationFailure=()=>new ApiError("Business creation could not be verified",502,"VENTURE_CREATION_UNVERIFIED");
const creationId=(v:unknown):v is string=>ventureUuid(v)&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);

// Keep the founder's literal value. Detection-only compatibility folding is
// never sent in place of the original. This is not a general PII detector.
export function validVentureCreationLabel(v:unknown):v is string{
  if(typeof v!=="string"||!v||v.length>80||v.trim()!==v||!/\p{L}/u.test(v))return false;
  const chars=Array.from(v);
  for(let i=0;i<chars.length;i++){
    const c=chars[i];
    if(c==="\u200c"||c==="\u200d"){
      if(i===0||i===chars.length-1||!/[\p{L}\p{M}]/u.test(chars[i-1])||!/[\p{L}\p{M}]/u.test(chars[i+1]))return false;
    }else if(/[\p{C}\p{Zl}\p{Zp}]/u.test(c))return false;
  }
  const check=v.normalize("NFKC").replace(/[\u200c\u200d]/gu,"");
  if(/[@<>]|https?\s*:|www\s*\.|mailto\s*:|tel\s*:/iu.test(check))return false;
  if((check.match(/\p{Nd}/gu)??[]).length>=6)return false;
  // Native decimal digits are not a bypass. The IFSC zero slot is held
  // conservatively for any decimal digit rather than guessed normalization.
  return !/(?:^|[^A-Za-z0-9])(?:[A-Za-z]{5}\p{Nd}{4}[A-Za-z]|[A-Za-z]{4}\p{Nd}[A-Za-z0-9\p{Nd}]{6})(?![A-Za-z0-9])/u.test(check);
}
const creationUtc=(v:unknown):v is string=>typeof v==="string"&&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{6})?Z$/.test(v)&&
  !v.endsWith(".000000Z")&&ventureUtc(v)!==null;
function creationEpochMicros(value:string):bigint|null{
  if(!creationUtc(value))return null;
  const ms=Date.parse(value.slice(0,19)+"Z");
  if(!Number.isFinite(ms))return null;
  return BigInt(ms)*1000n+BigInt(value.includes(".")?value.slice(20,26):"0");
}
function creationKey(v:unknown):bigint|null{
  if(typeof v!=="string")return null;
  const m=/^venture-create-v1\.([1-9][0-9]{0,17})\.[0-9a-f]{64}$/.exec(v);
  if(!m)return null;
  const n=BigInt(m[1]);return n<=253402300799999999n?n:null;
}
function creationPreview(v:unknown):v is VentureCreationPreview{
  if(!ventureOwn(v,["creation_id","venture_id","label","expires_at","review_key"])||
     !creationId(v.creation_id)||!creationId(v.venture_id)||v.creation_id===v.venture_id||
     !validVentureCreationLabel(v.label)||!creationUtc(v.expires_at))return false;
  const expiry=creationEpochMicros(v.expires_at),key=creationKey(v.review_key);
  return expiry!==null&&key!==null&&expiry===key;
}
function creationReceipt(v:unknown,proof:{creation_id:string;venture_id:string;review_key:string}):v is VentureCreationReceipt{
  if(!ventureOwn(v,["creation_id","venture_id","label","created_at"])||
    !creationId(v.creation_id)||!creationId(v.venture_id)||v.creation_id===v.venture_id||
    v.creation_id!==proof.creation_id||v.venture_id!==proof.venture_id||
    !validVentureCreationLabel(v.label)||!creationUtc(v.created_at))return false;
  const created=creationEpochMicros(v.created_at),expiry=creationKey(proof.review_key);
  return created!==null&&expiry!==null&&created>=expiry-300000000n&&created<expiry;
}
function creationStatusInput(v:unknown):v is components["schemas"]["VentureCreationStatusRequest"]{
  return ventureOwn(v,["creation_id","venture_id","review_key"])&&creationId(v.creation_id)&&creationId(v.venture_id)&&
    v.creation_id!==v.venture_id&&creationKey(v.review_key)!==null;
}
async function requestVentureCreation(path:CreationPath,body:unknown,token:string,signal?:AbortSignal):Promise<unknown>{
  if(!token)throw creationFailure();
  const valid=path==="/v1/ventures/catalogue/v2"?body===undefined:
    path==="/v1/ventures/creation/preview"?ventureOwn(body,["label"])&&validVentureCreationLabel(body.label):
    path==="/v1/ventures/creation/confirm"?ventureOwn(body,["preview","confirmed"])&&creationPreview(body.preview)&&body.confirmed===true:
    creationStatusInput(body);
  if(!valid)throw creationFailure();
  const combined=createRequestSignal(signal,10000);
  try{
    combined.signal.throwIfAborted();
    const reqMethod=body===undefined?"GET":"POST";
    const response=await fetch(API_BASE_URL+path,{
      method:reqMethod,
      headers:attachCookieSecurityHeaders(body===undefined?{}:{"Content-Type":"application/json"},token,reqMethod),
      ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:combined.signal,redirect:"error",credentials:effectiveCredentials("omit"),cache:"no-store"
    });
    combined.signal.throwIfAborted();
    if(response.status!==200||!response.body||!/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type")??"")||
       response.headers.get("cache-control")!=="no-store")throw creationFailure();
    const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true});
    let bytes=0,text="",ended=false;
    const cancel=()=>{void reader.cancel().catch(()=>{});};
    combined.signal.addEventListener("abort",cancel,{once:true});
    try{
      for(;;){
        combined.signal.throwIfAborted();
        const {done,value}=await reader.read();
        combined.signal.throwIfAborted();
        if(done){ended=true;text+=decoder.decode();break;}
        bytes+=value.byteLength;if(bytes>65536)throw creationFailure();
        text+=decoder.decode(value,{stream:true});
      }
      return parseUniqueOfflineBatchJson(text);
    }finally{combined.signal.removeEventListener("abort",cancel);if(!ended)cancel();reader.releaseLock();}
  }catch(error){if(combined.signal.aborted)combined.signal.throwIfAborted();throw creationFailure();}
  finally{combined.cleanup();}
}
async function getVentureNamedCatalogue(token:string,signal?:AbortSignal):Promise<VentureNamedReply>{
  const v=await requestVentureCreation("/v1/ventures/catalogue/v2",undefined,token,signal);
  if(ventureStatus(v,"held"))return v;
  if(!ventureOwn(v,["status","ventures"])||v.status!=="ready"||!Array.isArray(v.ventures)||v.ventures.length>100)throw creationFailure();
  const entries:VentureNamedEntry[]=[];
  for(const entry of v.ventures){
    if(!ventureOwn(entry,["venture_id","label","created_at"])||!ventureUuid(entry.venture_id)||
       (entry.label===null?entry.created_at!==null:!(validVentureCreationLabel(entry.label)&&creationUtc(entry.created_at)))||
       (entries.length>0&&entries[entries.length-1].venture_id>=entry.venture_id))throw creationFailure();
    entries.push({venture_id:entry.venture_id,label:entry.label as string|null,created_at:entry.created_at as string|null});
  }
  return {status:"ready",ventures:entries};
}
async function previewVentureCreation(body:components["schemas"]["VentureCreationPreviewRequest"],token:string,signal?:AbortSignal):Promise<VentureCreationPreviewReply>{
  const v=await requestVentureCreation("/v1/ventures/creation/preview",body,token,signal);
  if(ventureStatus(v,"held"))return v;
  if(!ventureOwn(v,["status","preview"])||v.status!=="preview"||!creationPreview(v.preview)||v.preview.label!==body.label)throw creationFailure();
  return {status:"preview",preview:v.preview};
}
async function confirmVentureCreation(body:VentureCreationConfirmInput,token:string,signal?:AbortSignal):Promise<VentureCreationConfirmReply>{
  const v=await requestVentureCreation("/v1/ventures/creation/confirm",body,token,signal);
  if(ventureStatus(v,"held")||ventureStatus(v,"unknown_completion"))return v;
  if(!ventureOwn(v,["status","receipt"])||(v.status!=="recorded"&&v.status!=="already_recorded")||
     !creationReceipt(v.receipt,body.preview)||v.receipt.label!==body.preview.label)throw creationFailure();
  return {status:v.status,receipt:v.receipt};
}
async function readVentureCreation(body:components["schemas"]["VentureCreationStatusRequest"],token:string,signal?:AbortSignal):Promise<VentureCreationStatusReply>{
  const v=await requestVentureCreation("/v1/ventures/creation/status",body,token,signal);
  if(ventureStatus(v,"held"))return v;
  if(!ventureOwn(v,["status","receipt"])||v.status!=="observed"||!creationReceipt(v.receipt,body))throw creationFailure();
  return {status:"observed",receipt:v.receipt};
}


// Explicit, selected-visit expense rail. It cannot infer a business from the
// legacy ledger or Task state. Only these three closed endpoints are accepted.
export type VentureExpenseScope=components["schemas"]["VentureExpenseScope"];
export type VentureExpenseDraft=components["schemas"]["VentureExpenseDraft"];
export type VentureExpensePreview=components["schemas"]["VentureExpensePreview"];
export type VentureExpenseReceipt=components["schemas"]["VentureExpenseReceipt"];
export type VentureExpenseOwnerBudget=components["schemas"]["VentureExpenseOwnerBudget"];
export type VentureExpenseRecoveryProof={
  scope:VentureExpenseScope;revision:number;operation_id:string;action_id:string;expires_at:string;tag:string;draftFingerprint:string;
};
type VentureExpensePreviewReply=components["schemas"]["VentureExpensePreviewReady"]|VentureHeld;
type VentureExpenseCommitReply=components["schemas"]["VentureExpenseRecorded"]|VentureHeld|VentureUnknown;
type VentureExpenseStatusReply=components["schemas"]["VentureExpenseObserved"]|VentureHeld;
type VentureExpenseCommitInput=components["schemas"]["VentureExpenseCommitRequest"];
type VentureExpenseStatusInput=components["schemas"]["VentureExpenseStatusRequest"];
type VentureExpensePath="/v1/ventures/expenses/preview"|"/v1/ventures/expenses/commit"|"/v1/ventures/expenses/status";
const selectedExpenseFailure=()=>new ApiError("Selected expense could not be verified",502,"VENTURE_EXPENSE_UNVERIFIED");
const expenseScope=(v:unknown):v is VentureExpenseScope=>ventureScope(v)&&v.version===1;
const fixedPaise=(v:unknown):v is string=>typeof v==="string"&&/^(?:0|[1-9][0-9]{0,9})\.[0-9]{2}$/.test(v)&&v!=="0.00";
export function canonicalVentureExpenseAmount(v:string):string|null{
  if(typeof v!=="string"||v.length>13)return null;
  // Explicit native-decimal input; never a float, rounding, grouping or scale.
  const ascii=Array.from(v,c=>{
    const n=c.codePointAt(0)!;
    return n>=0x966&&n<=0x96f?String(n-0x966):n>=0xc66&&n<=0xc6f?String(n-0xc66):c;
  }).join("");
  const m=/^(0|[1-9][0-9]{0,9})(?:\.([0-9]{1,2}))?$/.exec(ascii);
  if(!m)return null;
  const exact=m[1]+"."+(m[2]??"").padEnd(2,"0");
  return fixedPaise(exact)?exact:null;
}
export function validVentureExpenseWords(v:unknown,limit:number):v is string{
  return typeof v==="string"&&v.length>0&&v.trim()===v&&Array.from(v).length<=limit&&
    !/[\p{C}\p{Zl}\p{Zp}]/u.test(v);
}
export function validVentureExpenseDraft(v:unknown):v is VentureExpenseDraft{
  return ventureOwn(v,["scope","revision","amount","item","note","counterparty"])&&expenseScope(v.scope)&&
    typeof v.revision==="number"&&Number.isSafeInteger(v.revision)&&v.revision>=1&&fixedPaise(v.amount)&&
    validVentureExpenseWords(v.item,120)&&(v.note===null||validVentureExpenseWords(v.note,240))&&
    (v.counterparty===null||validVentureExpenseWords(v.counterparty,120));
}
function sameExpenseDraft(a:VentureExpenseDraft,b:VentureExpenseDraft):boolean{
  return ventureSameScope(a.scope,b.scope)&&a.revision===b.revision&&a.amount===b.amount&&
     a.item===b.item&&a.note===b.note&&a.counterparty===b.counterparty;
}
function expensePreview(v:unknown):v is VentureExpensePreview{
  return ventureOwn(v,["draft","operation_id","action_id","expires_at","tag"])&&validVentureExpenseDraft(v.draft)&&
    typeof v.operation_id==="string"&&/^vexp1_[0-9a-f]{32}$/.test(v.operation_id)&&
    typeof v.action_id==="string"&&/^vexpact1_[0-9a-f]{32}$/.test(v.action_id)&&creationUtc(v.expires_at)&&
    typeof v.tag==="string"&&/^[0-9a-f]{64}$/.test(v.tag);
}
export function ventureExpenseWithinVisit(preview:VentureExpensePreview,receipt:VentureReceipt):boolean{
  if(!expensePreview(preview)||!ventureReceipt(receipt)||receipt.state!=="active"||receipt.scope.version!==1||
     !ventureSameScope(preview.draft.scope,receipt.scope))return false;
  const until=ventureUtc(preview.expires_at),start=ventureUtc(receipt.issued_at),end=ventureUtc(receipt.expires_at);
  return until!==null&&start!==null&&end!==null&&start<until&&until<=end;
}
function expenseBudget(v:unknown):v is VentureExpenseOwnerBudget{
  if(!ventureOwn(v,["state","over_limit_by"]))return false;
  if(v.state==="review_needed"||v.state==="not_recomputed")return v.over_limit_by===null;
  if(v.state==="within_reviewed_cap")return v.over_limit_by==="0.00";
  return v.state==="over_reviewed_cap"&&typeof v.over_limit_by==="string"&&
    /^(?:0|[1-9][0-9]{0,17})\.[0-9]{2}$/.test(v.over_limit_by)&&v.over_limit_by!=="0.00";
}
function expenseReceipt(v:unknown,p:VentureExpensePreview,observed:boolean):v is VentureExpenseReceipt{
  return ventureOwn(v,["scope","operation_id","transaction_id","amount","deduplicated","owner_budget"])&&
    expenseScope(v.scope)&&ventureSameScope(v.scope,p.draft.scope)&&v.operation_id===p.operation_id&&
    ventureUuid(v.transaction_id)&&fixedPaise(v.amount)&&v.amount===p.draft.amount&&
    typeof v.deduplicated==="boolean"&&expenseBudget(v.owner_budget)&&
    ((v.owner_budget.state==="not_recomputed")===v.deduplicated)&&(!observed||v.deduplicated===true);
}
async function requestVentureExpense(path:VentureExpensePath,body:unknown,token:string,signal?:AbortSignal):Promise<unknown>{
  if(!token)throw selectedExpenseFailure();
  const valid=path==="/v1/ventures/expenses/preview"?validVentureExpenseDraft(body):
    path==="/v1/ventures/expenses/commit"?ventureOwn(body,["preview","confirmed"])&&expensePreview(body.preview)&&body.confirmed===true:
    ventureOwn(body,["preview"])&&expensePreview(body.preview);
  if(!valid)throw selectedExpenseFailure();
  const combined=createRequestSignal(signal,10000);
  try{
    combined.signal.throwIfAborted();
    const response=await fetch(API_BASE_URL+path,{
      method:"POST",headers:attachCookieSecurityHeaders({"Content-Type":"application/json"},token,"POST"),
      body:JSON.stringify(body),signal:combined.signal,redirect:"error",credentials:effectiveCredentials("omit"),cache:"no-store"
    });
    combined.signal.throwIfAborted();
    if(response.status!==200||!response.body||!/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type")??"")||
       response.headers.get("cache-control")!=="no-store")throw selectedExpenseFailure();
    const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true});
    let bytes=0,text="",ended=false;
    const cancel=()=>{void reader.cancel().catch(()=>{});};
    combined.signal.addEventListener("abort",cancel,{once:true});
    try{
      for(;;){
        combined.signal.throwIfAborted();
        const {done,value}=await reader.read();
        combined.signal.throwIfAborted();
        if(done){ended=true;text+=decoder.decode();break;}
        bytes+=value.byteLength;if(bytes>16384)throw selectedExpenseFailure();
        text+=decoder.decode(value,{stream:true});
      }
      return parseUniqueOfflineBatchJson(text);
    }finally{combined.signal.removeEventListener("abort",cancel);if(!ended)cancel();reader.releaseLock();}
  }catch(error){if(combined.signal.aborted)combined.signal.throwIfAborted();throw selectedExpenseFailure();}
  finally{combined.cleanup();}
}
async function previewVentureExpense(body:VentureExpenseDraft,token:string,signal?:AbortSignal):Promise<VentureExpensePreviewReply>{
  const v=await requestVentureExpense("/v1/ventures/expenses/preview",body,token,signal);
  if(ventureStatus(v,"held"))return v;
  if(!ventureOwn(v,["status","preview","owner_budget"])||v.status!=="ready"||!expensePreview(v.preview)||
    !sameExpenseDraft(v.preview.draft,body)||!expenseBudget(v.owner_budget)||v.owner_budget.state==="not_recomputed")throw selectedExpenseFailure();
  return {status:"ready",preview:v.preview,owner_budget:v.owner_budget};
}
async function commitVentureExpense(body:VentureExpenseCommitInput,token:string,signal?:AbortSignal):Promise<VentureExpenseCommitReply>{
  const v=await requestVentureExpense("/v1/ventures/expenses/commit",body,token,signal);
  if(ventureStatus(v,"held")||ventureStatus(v,"unknown_completion"))return v;
  if(!ventureOwn(v,["status","receipt"])||v.status!=="recorded"||!expenseReceipt(v.receipt,body.preview,false))throw selectedExpenseFailure();
  return {status:"recorded",receipt:v.receipt};
}
async function readVentureExpense(body:VentureExpenseStatusInput,token:string,signal?:AbortSignal):Promise<VentureExpenseStatusReply>{
  const v=await requestVentureExpense("/v1/ventures/expenses/status",body,token,signal);
  if(ventureStatus(v,"held"))return v;
  if(!ventureOwn(v,["status","receipt"])||v.status!=="observed"||!expenseReceipt(v.receipt,body.preview,true))throw selectedExpenseFailure();
  return {status:"observed",receipt:v.receipt};
}

async function requestOfflineExpenseStatus(body:OfflineExpenseRecoveryStatusRequest,token:string,signal?:AbortSignal):Promise<OfflineExpenseRecoveryStatusResponse>{
  if(!token||!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length!==3||
     !["operation_id","scheme","expected_proof"].every(k=>Object.hasOwn(body,k))||
     typeof body.operation_id!=="string"||!/^ose1_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(body.operation_id)||
     body.scheme!=="offline-expense-v1"||typeof body.expected_proof!=="string"||!(/^[0-9a-f]{64}$/).test(body.expected_proof))
    throw new ApiError("Expense status is not verified",422,"OFFLINE_EXPENSE_STATUS_UNVERIFIED");
  const request={operation_id:body.operation_id,scheme:body.scheme,expected_proof:body.expected_proof};
  const combined=createRequestSignal(signal,15_000);
  try{
    combined.signal.throwIfAborted();
    const response=await fetch(API_BASE_URL+"/v1/sync/operations/status-proof",{
      method:"POST",body:JSON.stringify(request),
      headers:attachCookieSecurityHeaders({"Accept-Language":getActiveAcceptLanguage(),"Content-Type":"application/json"},token,"POST"),
      ...(isCookieSessionMode()?{credentials:"include" as const}:{}),
      signal:combined.signal,
    });
    combined.signal.throwIfAborted();
    if(!response.ok)throw new ApiError("Expense status is not verified",response.status,"OFFLINE_EXPENSE_STATUS_UNVERIFIED");
    const value=await readOfflineBatchJson(response,combined.signal);
    const v=value as OfflineExpenseRecoveryStatusResponse|null;
    const uuid=(x:unknown)=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
    if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==4||
       !["operation_id","transaction_id","status","reversal_txn_id"].every(k=>Object.hasOwn(v,k))||
       v.operation_id!==request.operation_id||!uuid(v.transaction_id)||
       !(v.status==="committed"&&v.reversal_txn_id===null||
         v.status==="reversed"&&uuid(v.reversal_txn_id)&&v.reversal_txn_id!==v.transaction_id))
      throw new ApiError("Expense status is not verified",502,"OFFLINE_EXPENSE_STATUS_UNVERIFIED");
    return v;
  }finally{combined.cleanup();}
}

// Incremental POST-SSE reader: native EventSource cannot send our body or headers.
// Framing and DTO bounds are intentionally separate from JSON-only requestJson.
const STREAM_FRAME_LIMIT = 256 * 1024;
const STREAM_TOTAL_LIMIT = 2 * 1024 * 1024;
const STREAM_TOOLS = new Set(["location", "economics", "schemes", "playbook", "document"]);
const STREAM_STAGES = new Set(["received", "routing", "verifying", "ready"]);
const TOOL_STATUSES = new Set(["ok", "skipped", "unavailable"]);

function objectValue(x: unknown): x is Record<string, unknown> {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}
function badFrame(): never {
  // Do not echo a partial frame, HTTP error text, transcript or validation input.
  throw new ApiError("The response was interrupted. Please try again.", 502, "INVALID_COFOUNDER_STREAM");
}

function isGovernmentResource(value: unknown): boolean {
  if (!objectValue(value) || typeof value.record_id !== "string" || !/^[a-z][a-z0-9_]{0,47}$/.test(value.record_id) ||
      typeof value.revision !== "number" || !Number.isSafeInteger(value.revision) || value.revision < 1 ||
      typeof value.locale_fallback !== "boolean" || typeof value.locale !== "string" ||
      !/^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,2}$/.test(value.locale) ||
      typeof value.checked_on !== "string" || typeof value.review_by !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value.checked_on) || !/^\d{4}-\d{2}-\d{2}$/.test(value.review_by) ||
      value.checked_on >= value.review_by || typeof value.source_url !== "string" || value.source_url.length > 2048 ||
      !/^https:\/\/[^/?#]+\.(gov|nic)\.in(?:\/[^?#]*)?$/.test(value.source_url)) return false;
  try {
    const link = new URL(value.source_url);
    if (link.protocol !== "https:" || !/\.(gov|nic)\.in$/.test(link.hostname) ||
        link.username || link.password || link.port || link.search || link.hash) return false;
  } catch { return false; }
  return [value.title, value.guidance, value.source_label, value.jurisdiction]
    .every(x => typeof x === "string" && x.length > 0 && x.length <= 240);
}

function parseCoFounderFrame(json: string, event: string, id: string, seq: number, turnId: string | null): CoFounderStreamEvent {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return badFrame(); }
  if (!objectValue(raw) || raw.version !== 1 || raw.seq !== seq || raw.type !== event ||
      typeof raw.turn_id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(raw.turn_id) ||
      id !== raw.turn_id + ":" + seq || (turnId !== null && turnId !== raw.turn_id) ||
      !objectValue(raw.payload)) return badFrame();
  const v = raw.payload;
  switch (event) {
    case "stage_update":
      if (typeof v.stage !== "string" || !STREAM_STAGES.has(v.stage)) return badFrame();
      break;
    case "tool_start": case "tool_result":
      if (typeof v.tool !== "string" || !STREAM_TOOLS.has(v.tool) ||
          (event === "tool_result" && (typeof v.status !== "string" || !TOOL_STATUSES.has(v.status)))) return badFrame();
      break;
    case "assistant_delta":
      if (typeof v.text !== "string" || v.text.length === 0 || v.text.length > 8000) return badFrame();
      break;
    case "final_turn": {
      // Models omit defaults in some serializers. Normalize only truly optional fields.
      v.proposals ??= []; v.founder_case ??= null; v.turn ??= null; v.error ??= null;
      v.research_resources ??= [];
      if (!Array.isArray(v.research_resources) || v.research_resources.length > 3 ||
          !v.research_resources.every(isGovernmentResource)) return badFrame();
      if (!Array.isArray(v.proposals) || v.proposals.length > 8 ||
          v.proposals.some(p => !objectValue(p) || typeof p.proposal_id !== "string" || typeof p.intent !== "string") ||
          (v.founder_case !== null && !objectValue(v.founder_case)) ||
          ((v.turn === null) === (v.error === null))) return badFrame();
      if (v.error !== null) {
        if (!objectValue(v.error) || !["turn_failed","timed_out"].includes(String(v.error.code)) ||
            typeof v.error.retryable !== "boolean" || v.proposals.length !== 0 || v.founder_case !== null || v.research_resources.length !== 0) return badFrame();
      } else {
        const t = v.turn;
        if (!objectValue(t) || t.turn_id !== raw.turn_id || typeof t.transcript !== "string" ||
            typeof t.assistant_reply !== "string" || typeof t.spoken_reply !== "string" ||
            typeof t.intent !== "string" || typeof t.language_code !== "string" ||
            (t.intent === "cancel" && v.research_resources.length !== 0) ||
            (t.next_suggestions !== undefined && (!Array.isArray(t.next_suggestions) ||
            !t.next_suggestions.every((x: unknown) => typeof x === "string")))) return badFrame();
      }
      break;
    }
    default: return badFrame();
  }
  return raw as unknown as CoFounderStreamEvent;
}

export type ReviewedIntentRequest = components["schemas"]["CoFounderReviewedIntentRequest"];
type ReviewedIntentFinalEvent = components["schemas"]["CoFounderReviewedFinalEvent"];
export type ReviewedIntentResult = components["schemas"]["CoFounderReviewedFinalPayload"]["reviewed_intent_result"];
type ReviewedIntentChoice = ReviewedIntentRequest["reviewed_intent"];

function closedReviewedRecord(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Reflect.ownKeys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function expectedReviewedCheck(choice: ReviewedIntentChoice): ReviewedIntentResult["next_check"] | null {
  switch (choice.intent) {
    case "critique": return choice.basis === "unknown" ? "clarify_buyer_signal" :
      choice.basis === "buyer_signal_reported" ? "ask_buyer_alternative" : null;
    case "discover": return choice.basis === "unknown" ? "clarify_available_tools_time" :
      choice.basis === "available_tools_time_reported" ? "compare_no_spend_tasks" : null;
    case "operate": return choice.basis === "unknown" ? "clarify_operating_question" :
      choice.basis === "handover_question" ? "rehearse_handover" :
      choice.basis === "payment_status_question" ? "check_payment_record" : null;
    default: return null;
  }
}

function closedReviewedFrame(sse: string): {value: Record<string, unknown>; keyCount: number} {
  const frame = /^id: (turn_[0-9a-f]{32}):1\r?\nevent: final_turn\r?\ndata: ([^\r\n]+)\r?\n\r?\n(?![\s\S])/u.exec(sse);
  if (!frame) return badFrame();
  let raw: unknown;
  try { raw = JSON.parse(frame[2]); } catch { return badFrame(); }
  if (!closedReviewedRecord(raw, ["version", "turn_id", "seq", "type", "payload"]) ||
      raw.version !== 1 || raw.turn_id !== frame[1] || raw.seq !== 1 || raw.type !== "final_turn") return badFrame();
  const serializedKeys = [...frame[2].matchAll(/"(?:[^"\\]|\\.)*"/gu)]
    .filter(token => /^\s*:/u.test(frame[2].slice(token.index! + token[0].length)));
  return {value: raw, keyCount: serializedKeys.length};
}

function reviewedIntentFrame(sse: string, choice: ReviewedIntentChoice): ReviewedIntentFinalEvent {
  const {value: raw, keyCount} = closedReviewedFrame(sse);
  if (keyCount !== 12 || !closedReviewedRecord(raw.payload, ["reviewed_intent_result"])) return badFrame();
  const result = raw.payload.reviewed_intent_result;
  if (!closedReviewedRecord(result, ["version", "intent", "status", "next_check", "evidence", "action_authorized"]) ||
      result.version !== 1 || result.intent !== choice.intent || result.evidence !== "noneAdmitted" ||
      result.action_authorized !== false || result.next_check !== expectedReviewedCheck(choice) ||
      result.status !== (choice.basis === "unknown" ? "needs_clarification" : "one_check")) return badFrame();
  return raw as unknown as ReviewedIntentFinalEvent;
}

async function streamReviewedIntent(body: ReviewedIntentRequest, token: string, signal: AbortSignal):
  Promise<ReviewedIntentFinalEvent> {
  const invalidChoice = (): never => {
    throw new ApiError("A reviewed choice is required.", 422, "REVIEWED_INTENT_INVALID");
  };
  if (!token || !closedReviewedRecord(body, ["reviewed_intent", "language_code", "hide_amounts"])) return invalidChoice();
  const {reviewed_intent: selected, language_code: language, hide_amounts: hidden} = body;
  if (hidden !== false || (language !== "en" && language !== "te" && language !== "hi") ||
      !closedReviewedRecord(selected, ["version", "intent", "basis"])) return invalidChoice();
  const {version, intent, basis} = selected;
  const choice = {version, intent, basis} as ReviewedIntentChoice;
  if (version !== 1 || !expectedReviewedCheck(choice)) return invalidChoice();
  const payload: ReviewedIntentRequest = {reviewed_intent: choice, language_code: language, hide_amounts: false};
  return reviewedIntentFrame(await requestReviewedOnlyFrame(payload, language, token, signal), choice);
}

async function requestReviewedOnlyFrame(payload: ReviewedIntentRequest | ReviewedCritiqueRequest,
  language: ReviewedIntentRequest["language_code"], token: string, signal: AbortSignal): Promise<string> {
  const request = createRequestSignal(signal, 10_000);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let ended = false;
  const cancel = () => { void reader?.cancel().catch(() => {}); };
  try {
    request.signal.throwIfAborted();
    const response = await fetch(API_BASE_URL + "/v1/cofounder/stream", {
      method: "POST", signal: request.signal, cache: "no-store", credentials: effectiveCredentials("omit"),
      redirect: "error", referrerPolicy: "no-referrer",
      headers: attachCookieSecurityHeaders({ "Content-Type": "application/json", Accept: "text/event-stream",
        "Accept-Language": language }, token, "POST"),
      body: JSON.stringify(payload),
    });
    request.signal.throwIfAborted();
    if (response.status !== 200) throw new ApiError("This check is unavailable.", response.status, "REVIEWED_INTENT_UNAVAILABLE");
    if (!response.body || response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "text/event-stream") {
      return badFrame();
    }
    reader = response.body.getReader();
    request.signal.addEventListener("abort", cancel, {once: true});
    const decoder = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true});
    let total = 0, sse = "";
    for (;;) {
      const {value, done} = await reader.read();
      request.signal.throwIfAborted();
      if (done) { ended = true; sse += decoder.decode(); break; }
      total += value.byteLength;
      if (total > 2048) return badFrame();
      sse += decoder.decode(value, {stream: true});
    }
    return sse;
  } finally {
    request.signal.removeEventListener("abort", cancel);
    if (!ended) cancel();
    reader?.releaseLock();
    request.cleanup();
  }
}

export type ReviewedCritiqueRequest = components["schemas"]["ReviewedCritiqueRequestV2"];
type ReviewedCritiqueFrame = components["schemas"]["ReviewedCritiqueFinalEventV2"];
export type ReviewedCritiqueResult = components["schemas"]["ReviewedCritiquePayloadV2"]["reviewed_intent_result"];
type CritiqueBasis = ReviewedCritiqueRequest["reviewed_intent"];

const critiqueBuyer = {
  route:"ask_buyer_current_alternative", support:"conversation_reported_feasible",
  learns:"what_buyer_says_they_do_now", limitation:"answer_is_not_observed_behavior",
} as const;
const critiqueObservation = {
  route:"observe_current_process_without_contact", support:"observation_reported_feasible",
  learns:"where_the_current_process_has_friction", limitation:"observation_does_not_explain_buyer_preference",
} as const;
function isCritiqueOption(value: unknown, expected: typeof critiqueBuyer | typeof critiqueObservation): boolean {
  return closedReviewedRecord(value, Object.keys(expected)) && Object.entries(expected).every(([key, item]) => value[key] === item);
}
function critiqueClarifier(basis: CritiqueBasis): string | null {
  if (basis.friction === "unknown") return "is_friction_reported_or_assumed";
  if (basis.friction === "hypothesis") return "has_friction_been_observed";
  if (basis.buyer_conversation === "yes" || basis.observe_current_process === "yes") return null;
  if (basis.buyer_conversation === "unknown") return "is_buyer_conversation_feasible";
  if (basis.observe_current_process === "unknown") return "is_process_observation_feasible";
  return "is_either_no_spend_check_possible_later";
}
function parseReviewedCritique(sse: string, basis: CritiqueBasis): ReviewedCritiqueFrame {
  const {value, keyCount} = closedReviewedFrame(sse);
  if (!closedReviewedRecord(value.payload, ["reviewed_intent_result"])) return badFrame();
  const r = value.payload.reviewed_intent_result;
  if (!objectValue(r) || r.version !== 2 || r.intent !== "critique" ||
      r.evidence !== "noneAdmitted" || r.action_authorized !== false) return badFrame();
  const keys = ["version", "intent", "evidence", "action_authorized", "status", "question"];
  const clarify = critiqueClarifier(basis);
  const talk = basis.buyer_conversation === "yes", watch = basis.observe_current_process === "yes";
  if (r.status === "needs_clarification") {
    if (keyCount !== 12 || !closedReviewedRecord(r, keys) ||
        r.question !== (clarify ?? "recheck_reviewed_basis")) return badFrame();
  } else if (clarify !== null) return badFrame();
  else if (r.status === "compare_two" && talk && watch) {
    if (keyCount !== 21 || !closedReviewedRecord(r, [...keys, "options"]) ||
        r.question !== "which_uncertainty_matters_alternative_or_process" ||
        !Array.isArray(r.options) || r.options.length !== 2 ||
        !((isCritiqueOption(r.options[0], critiqueBuyer) && isCritiqueOption(r.options[1], critiqueObservation)) ||
          (isCritiqueOption(r.options[1], critiqueBuyer) && isCritiqueOption(r.options[0], critiqueObservation)))) return badFrame();
  } else if (r.status === "conversation_only" && talk && !watch) {
    if (keyCount !== 18 || !closedReviewedRecord(r, [...keys, "option", "held_prerequisite"]) ||
        r.question !== "what_does_buyer_do_instead" || !isCritiqueOption(r.option, critiqueBuyer) ||
        r.held_prerequisite !== (basis.observe_current_process === "no"
          ? "observation_reported_unavailable" : "observation_feasibility_unknown")) return badFrame();
  } else if (r.status === "observation_only" && watch && !talk) {
    if (keyCount !== 18 || !closedReviewedRecord(r, [...keys, "option", "held_prerequisite"]) ||
        r.question !== "where_does_current_process_become_difficult" || !isCritiqueOption(r.option, critiqueObservation) ||
        r.held_prerequisite !== (basis.buyer_conversation === "no"
          ? "conversation_reported_unavailable" : "conversation_feasibility_unknown")) return badFrame();
  } else return badFrame();
  return value as unknown as ReviewedCritiqueFrame;
}
async function streamReviewedCritique(body: ReviewedCritiqueRequest, token: string, signal: AbortSignal): Promise<ReviewedCritiqueFrame> {
  const invalid = (): never => { throw new ApiError("A reviewed critique is required.", 422, "REVIEWED_CRITIQUE_INVALID"); };
  if (!token || !closedReviewedRecord(body, ["reviewed_intent", "language_code", "hide_amounts"])) return invalid();
  const {reviewed_intent: selected, language_code: lang, hide_amounts: hidden} = body;
  if (hidden !== false || (lang !== "en" && lang !== "te" && lang !== "hi") ||
      !closedReviewedRecord(selected, ["version", "intent", "mode", "friction", "buyer_conversation", "observe_current_process"])) return invalid();
  const {version, intent, mode, friction, buyer_conversation, observe_current_process} = selected;
  const possible = (v: unknown) => v === "yes" || v === "no" || v === "unknown";
  if (version !== 2 || intent !== "critique" || mode !== "no_spend_only" ||
      (friction !== "founder_reported_current" && friction !== "hypothesis" && friction !== "unknown") ||
      !possible(buyer_conversation) || !possible(observe_current_process)) return invalid();
  const basis = {version, intent, mode, friction, buyer_conversation, observe_current_process};
  const payload: ReviewedCritiqueRequest = {reviewed_intent: basis, language_code: lang, hide_amounts: false};
  return parseReviewedCritique(await requestReviewedOnlyFrame(payload, lang, token, signal), basis);
}

async function streamCoFounder(body: CoFounderStreamRequest | FormData, onEvent: (frame: CoFounderStreamEvent) => void,
  token?: string, signal?: AbortSignal, voice = false): Promise<CoFounderFinalTurnPayload> {
  const request = createRequestSignal(signal, 60_000);
  const hideAmounts = voice ? /^(true|1|on|yes)$/i.test(String((body as FormData).get("hide_amounts"))) : Boolean((body as CoFounderStreamRequest).hide_amounts);
  const arena = getStoredArenaOverrides();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let ended = false;
  try {
    const response = await fetch(API_BASE_URL + (voice ? "/v1/cofounder/voice-stream" : "/v1/cofounder/stream"), {
      method: "POST", signal: request.signal, cache: "no-store",
      ...(isCookieSessionMode() ? { credentials: "include" as const } : {}),
      headers: attachCookieSecurityHeaders({ ...(voice ? {} : {"Content-Type": "application/json"}), Accept: "text/event-stream", "Accept-Language": getActiveAcceptLanguage(),
        ...(arena?.asrModel ? {"X-ASR-Model": arena.asrModel} : {}),
        ...(arena?.llmModel ? {"X-LLM-Model": arena.llmModel} : {}),
        ...(arena?.ttsModel ? {"X-TTS-Model": arena.ttsModel} : {}),
        ...(arena?.vlmModel ? {"X-VLM-Model": arena.vlmModel} : {}),
      }, token, "POST"), body: voice ? body as FormData : JSON.stringify(body),
    });
    if (!response.ok) throw new ApiError("Streaming is unavailable.", response.status, "STREAM_HTTP_ERROR");
    if (!response.body || response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "text/event-stream") return badFrame();
    reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8", {fatal: true});
    let total = 0, expectedSeq = 1, turnId: string | null = null, line = "", skipLF = false;
    let data: string[] = [], event = "", id = "", frameSize = 0;
    const terminal: { payload?: CoFounderFinalTurnPayload } = {};
    const completeLine = (s: string) => {
      if (request.signal.aborted) throw request.signal.reason ?? new DOMException("Aborted", "AbortError");
      if (s === "") {
        if (data.length > 0) {
          if (terminal.payload) return badFrame();
          const frame = parseCoFounderFrame(data.join("\n"), event, id, expectedSeq++, turnId);
          turnId = frame.turn_id;
          if (frame.type === "final_turn") {
            if (hideAmounts) frame.payload.research_resources = [];
            terminal.payload = frame.payload;
          }
          // Delay terminal delivery until EOF confirms there are no illegal trailing records.
          if (frame.type !== "final_turn") onEvent(frame);
          else pendingFinal = frame;
        }
        data = []; event = ""; id = ""; frameSize = 0; return;
      }
      if (s.startsWith(":")) return;
      frameSize += s.length + 1;
      if (frameSize > STREAM_FRAME_LIMIT) return badFrame();
      const colon = s.indexOf(":");
      const name = colon < 0 ? s : s.slice(0, colon);
      const value = colon < 0 ? "" : s.slice(colon + 1).replace(/^ /, "");
      if (name === "event") event = value;
      else if (name === "data") data.push(value);
      else if (name === "id") id = value;
    };
    let pendingFinal: CoFounderStreamEvent | undefined;
    const feed = (chunk: string) => {
      let start = 0;
      for (let i = 0; i < chunk.length; i++) {
        const ch = chunk.charCodeAt(i);
        if (skipLF) { skipLF = false; if (ch === 10) { start = i + 1; continue; } }
        if (ch === 13 || ch === 10) {
          line += chunk.slice(start, i); if (line.length > STREAM_FRAME_LIMIT) return badFrame();
          completeLine(line); line = ""; start = i + 1; skipLF = ch === 13;
        }
      }
      line += chunk.slice(start); if (line.length > STREAM_FRAME_LIMIT) return badFrame();
    };
    while (true) {
      const {value, done} = await reader.read();
      if (request.signal.aborted) throw request.signal.reason ?? new DOMException("Aborted", "AbortError");
      if (done) { feed(decoder.decode()); ended = true; break; }
      total += value.byteLength; if (total > STREAM_TOTAL_LIMIT) return badFrame();
      feed(decoder.decode(value, {stream:true}));
    }
    if (line || data.length || event || id || !terminal.payload || !pendingFinal) return badFrame();
    onEvent(pendingFinal);
    return terminal.payload;
  } finally {
    if (reader) {
      if (!ended) { try { await reader.cancel(); } catch { /* already aborted */ } }
      reader.releaseLock();
    }
    request.cleanup();
  }
}

const realApiClient = {
  getVentureCatalogue, issueVentureSelection, readVentureSelection, revokeVentureSelection,
  getVentureNamedCatalogue, previewVentureCreation, confirmVentureCreation, readVentureCreation,
  previewVentureExpense, commitVentureExpense, readVentureExpense,
  streamReviewedIntent,
  streamReviewedCritique,
  getFounderTurnInterpretation: (token:string,signal?:AbortSignal) => requestFounderTurnInterpretation(token,undefined,signal),
  interpretFounderTurn: (body:FounderTurnInterpretationInput,token:string,signal?:AbortSignal) => requestFounderTurnInterpretation(token,body,signal),
  getHealth: () => requestJson<HealthResponse>("/health"),
  getBootstrap: () => requestJson<BootstrapConfigResponse>("/v1/config/bootstrap"),

  // Auth & Profile
  register: (body: AuthRegisterRequest) =>
    requestJson<AuthTokenResponse>("/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  login: (body: AuthLoginRequest) =>
    requestJson<AuthTokenResponse>("/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getMe: (token: string, signal?: AbortSignal) =>
    requestJson<FounderProfileResponse>("/v1/auth/me", undefined, token, signal),
  updatePreferences: (body: FounderPreferencesRequest, token: string, signal?: AbortSignal) =>
    requestJson<FounderProfileResponse>(
      "/v1/auth/preferences",
      { method: "PATCH", body: JSON.stringify(body) },
      token,
      signal,
    ),
  setPin: (pin: string, token: string, signal?: AbortSignal) =>
    requestJson<PinVerifyResponse>(
      "/v1/auth/pin/set",
      { method: "POST", body: JSON.stringify({ pin }) },
      token,
      signal,
    ),
  verifyPin: (pin: string, token: string, signal?: AbortSignal) =>
    requestJson<PinVerifyResponse>(
      "/v1/auth/pin/verify",
      { method: "POST", body: JSON.stringify({ pin }) },
      token,
      signal,
    ),
  recoverPin: (body: PinRecoverRequest, token: string, signal?: AbortSignal) =>
    requestJson<PinVerifyResponse>(
      "/v1/auth/pin/recover",
      { method: "POST", body: JSON.stringify(body) },
      token,
      signal,
    ),
  getAuthSession: (token?: string, signal?: AbortSignal) =>
    requestJson<AuthSessionStatusResponse>(
      "/v1/auth/session",
      { credentials: "include" },
      token,
      signal,
    ),
  logout: (
    token: string,
    signal?: AbortSignal,
    revokeAll = false,
    csrfToken?: string | null,
  ) =>
    requestJson<LogoutResponse>(
      revokeAll ? "/v1/auth/logout?revoke_all=true" : "/v1/auth/logout",
      {
        method: "POST",
        ...(csrfToken ? { headers: { "X-CSRF-Token": csrfToken } } : {}),
      },
      token,
      signal,
    ),

  // Context, Business Profile & Capital Firewall (F01)
  getBusinessProfile: (token: string) =>
    requestJson<BusinessProfileResponse>("/v1/context/business-profile", undefined, token),
  saveBusinessProfile: (body: BusinessProfileUpsertRequest, token: string) =>
    requestJson<BusinessProfileResponse>(
      "/v1/context/business-profile",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  getReviewedProfileBasis: (token: string) =>
    requestJson<ReviewedBusinessProfileBasis>("/v1/context/business-profile/reviewed-basis", undefined, token),
  previewBusinessProfile: (body: BusinessProfileReviewRequest, token: string) =>
    requestJson<BusinessProfileReviewPreview>(
      "/v1/context/business-profile/preview", { method: "POST", body: JSON.stringify(body) }, token,
    ),
  saveReviewedBusinessProfile: (body: BusinessProfileReviewRequest, token: string, reviewKey: string) =>
    requestJson<BusinessProfileResponse>(
      "/v1/context/business-profile/checked-save",
      { method: "POST", headers: { "If-Match": '"' + reviewKey + '"' }, body: JSON.stringify(body) },
      token,
    ),
  previewCapitalFirewall: (body: CapitalFirewallRequest) =>
    requestJson<CapitalFirewallResponse>("/v1/context/capital-firewall/preview", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  saveCapitalFirewall: (body: CapitalFirewallRequest, token: string) =>
    requestJson<CapitalFirewallResponse>(
      "/v1/context/capital-firewall",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  getCapitalFirewall: (token: string) =>
    requestJson<CapitalFirewallStatusResponse | null>(
      import.meta.env.VITE_RENDER_AUTH_TEST === "true" ||
      import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true"
        ? "/v1/context/capital-firewall"
        : "/v1/context/capital-firewall?missing_as_null=true",
      undefined,
      token,
    ),
  listConsents: (token: string) =>
    requestJson<ConsentListResponse>("/v1/consents", undefined, token),
  updateConsent: (body: ConsentUpdateRequest, token: string) =>
    requestJson<ConsentRecordResponse>(
      "/v1/consents",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),

  // F02 Compliance, Competitors, Options & Pilot
  runComplianceCheck: (body: ComplianceCheckRequest, token: string) =>
    requestJson<ComplianceCheckResponse>(
      "/v1/pilot/compliance-check",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  listCompetitors: (token: string) =>
    requestJson<CompetitorObservationResponse[]>("/v1/pilot/competitors", undefined, token),
  createCompetitor: (body: CompetitorObservationRequest, token: string) =>
    requestJson<CompetitorObservationResponse>(
      "/v1/pilot/competitors",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  getDemandRange: (token: string) =>
    requestJson<BottomUpDemandRangeResponse>("/v1/pilot/demand-range", undefined, token),
  getOpportunityOptions: (body: OpportunityOptionsRequest, token: string) =>
    requestJson<OpportunityOptionsResponse>(
      "/v1/pilot/options",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  listPilotExperiments: (token: string) =>
    requestJson<PilotExperimentResponse[]>("/v1/pilot/experiments", undefined, token),
  createPilotExperiment: (body: PilotExperimentCreateRequest, token: string) =>
    requestJson<PilotExperimentResponse>(
      "/v1/pilot/experiments",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  recordPilotEvidence: (body: PilotEvidenceRequest, token: string) =>
    requestJson<PilotEvidenceRecordResponse>(
      "/v1/pilot/evidence",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  getPilotScore: (pilotId: string, token: string) =>
    requestJson<PilotEvidenceScoreResponse>(
      `/v1/pilot/experiments/${pilotId}/score`,
      undefined,
      token,
    ),

  // F03 Finance & Teach-Back
  previewDecisionContext: (body: DecisionContextRequest, token: string, signal?: AbortSignal) =>
    requestJson<DecisionContextPreview>("/v1/finance/decision-context/preview",
      { method: "POST", body: JSON.stringify(body) }, token, signal),
  compareWhatIfQuantities: (body: WhatIfQuantityPairRequest, token: string, signal?: AbortSignal) =>
    requestJson<WhatIfQuantityPairResponse>(
      "/v1/finance/what-if/compare-quantities",
      { method: "POST", body: JSON.stringify(body) }, token, signal,
    ),
  previewWhatIf: (body: WhatIfRequest, token: string, signal?: AbortSignal) =>
    requestJson<WhatIfPreviewResponse>(
      "/v1/finance/what-if/preview",
      { method: "POST", body: JSON.stringify(body) }, token, signal,
    ),
  runWhatIf: (body: WhatIfRequest, token: string, signal?: AbortSignal, reviewKey?: string) =>
    requestJson<WhatIfResponse>(
      "/v1/finance/what-if",
      { method: "POST", body: JSON.stringify(body),
        ...(reviewKey ? { headers: { "If-Match": `"${reviewKey}"` } } : {}),
      },
      token,
      signal,
    ),
  listFinancialScenarios: (token: string) =>
    requestJson<FinancialScenarioSummary[]>("/v1/finance/scenarios", undefined, token),
  submitTeachBack: (body: TeachBackRequest, token: string) =>
    requestJson<TeachBackResponse>(
      "/v1/finance/teach-back",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),

  // F04 Action Compiler, Ops, Udhaar, Storefront & Sync
  transcribeSpeech: (body: TranscribeRequest) =>
    requestJson<TranscribeResponse>("/v1/compiler/transcribe", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  transcribeAudioFile: (
    file: File | Blob,
    languageHint = "unknown",
    signal?: AbortSignal,
    token?: string,
  ) => {
    const form = new FormData();
    const fallbackName = (() => {
      const mime = (file.type || "").toLowerCase();
      if (mime.includes("mp4") || mime.includes("m4a") || mime.includes("aac")) return "recording.mp4";
      if (mime.includes("ogg")) return "recording.ogg";
      if (mime.includes("wav")) return "recording.wav";
      return "recording.webm";
    })();
    form.append("file", file, file instanceof File ? file.name : fallbackName);
    form.append("language_hint", languageHint);
    return requestJson<TranscribeResponse>(
      "/v1/compiler/transcribe-audio",
      {
        method: "POST",
        body: form,
      },
      token,
      signal,
      30_000,
    );
  },
  voiceTurn: (form: FormData, token?: string, signal?: AbortSignal) =>
    requestJson<VoiceTurnResponse>(
      "/v1/compiler/voice-turn",
      { method: "POST", body: form },
      token,
      signal,
      30_000,
    ),
  synthesizeTts: (body: TTSSynthesizeRequest, signal?: AbortSignal) =>
    requestJson<TTSSynthesizeResponse>(
      "/v1/compiler/tts",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      undefined,
      signal,
    ),
  draftAction: (body: ActionDraftRequest, token: string, signal?: AbortSignal) =>
    requestJson<ActionDraftResponse>(
      "/v1/compiler/draft",
      { method: "POST", body: JSON.stringify(body) },
      token,
      signal,
    ),
  previewAction: (body: ActionPreviewRequest, token: string, signal?: AbortSignal) =>
    requestJson<BoundPreviewResponse>(
      "/v1/compiler/preview",
      { method: "POST", body: JSON.stringify(body) },
      token,
      signal,
    ),
  commitAction: (body: ActionCommitRequest, token: string, signal?: AbortSignal) =>
    requestJson<ActionCommitResponse>(
      "/v1/compiler/commit",
      { method: "POST", body: JSON.stringify(body) },
      token,
      signal,
    ),
  checkExpenseRecovery: (body: components["schemas"]["ExpenseRecoveryStatusRequest"], token: string, signal?: AbortSignal) =>
    requestJson<components["schemas"]["ExpenseRecoveryStatusResponse"]>(
      "/v1/compiler/operations/status-proof", { method: "POST", body: JSON.stringify(body) }, token, signal,
    ),
  getOperationStatus: (operationId: string, token: string, signal?: AbortSignal) =>
    requestJson<OperationStatusResponse>(
      `/v1/compiler/operations/${encodeURIComponent(operationId)}`,
      undefined,
      token,
      signal,
    ),
  rejectAction: (body: ActionRejectRequest, token: string, signal?: AbortSignal) =>
    requestJson<ActionRejectResponse>(
      "/v1/compiler/reject",
      { method: "POST", body: JSON.stringify(body) },
      token,
      signal,
    ),
  reverseAction: (body: ActionReverseRequest, token: string, signal?: AbortSignal) =>
    requestJson<ActionReverseResponse>(
      "/v1/compiler/reverse",
      { method: "POST", body: JSON.stringify(body) },
      token,
      signal,
    ),
  listInventory: (token: string) =>
    requestJson<InventoryStockResponse[]>("/v1/ops/inventory", undefined, token),
  upsertInventory: (body: InventoryUpsertRequest, token: string) =>
    requestJson<InventoryStockResponse>(
      "/v1/ops/inventory",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  listOrders: (token: string) => requestJson<OrderResponse[]>("/v1/ops/orders", undefined, token),
  createOrder: (body: OrderCreateRequest, token: string) =>
    requestJson<OrderResponse>(
      "/v1/ops/orders",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  /** @deprecated Cancellation is not available. This method never sends a request. */
  cancelOrder: async (_orderId: string, _body: OrderCancelRequest, _token: string): Promise<never> => {
    throw new ApiError(
      "Cancellation is unavailable. Review the order; nothing was changed.",
      409,
      "ORDER_CANCEL_REVIEW_REQUIRED",
      "ఇక్కడ ఆర్డర్ రద్దు చేయలేరు. వివరాలు చూసుకోండి. ఏమీ మారలేదు.",
      "यहाँ ऑर्डर रद्द नहीं किया जा सकता। ऑर्डर की जानकारी देखें। कुछ भी नहीं बदला।",
    );
  },
  reviewOrderMaterial: async (token:string,body:import("../features/f04_operate/material-line-review").MaterialRequest,signal:AbortSignal):Promise<unknown>=>{
    if(!token || !body || body.basis!=="reviewed_material_v1" || body.recipe?.confirmed_same_output_material_and_site!==true)throw Error("Material check unavailable");
    // Send the closed reviewed fields only (never a larger spread from the local view).
    const q={basis:body.basis,order_id:body.order_id,order_version:body.order_version,line_index:body.line_index,stock_id:body.stock_id,stock_version:body.stock_version,work_day:body.work_day,
      recipe:{output_quantity:body.recipe.output_quantity,output_unit:body.recipe.output_unit,material_quantity:body.recipe.material_quantity,material_unit:body.recipe.material_unit,confirmed_same_output_material_and_site:true}};
    const a=createRequestSignal(signal,15000);try{const r=await fetch(API_BASE_URL+"/v1/ops/shopping-list",{method:"POST",body:JSON.stringify(q),cache:"no-store",redirect:"error",credentials:effectiveCredentials("omit"),referrerPolicy:"no-referrer",
      headers:attachCookieSecurityHeaders({"Content-Type":"application/json"},token,"POST"),signal:a.signal});
    const cache=(r.headers.get("Cache-Control")??"").toLowerCase().split(",").map(x=>x.trim());if(!r.ok||!/^application\/json(?:\s*;|$)/i.test(r.headers.get("Content-Type")??"")||!cache.includes("private")||!cache.includes("no-store")||cache.includes("public"))throw Error("Material check unavailable");
    return await r.json() as unknown;}finally{a.cleanup()}
  },
  getShoppingList: (token: string, overrideMeals?: number) =>
    requestJson<ShoppingListResponse>(
      `/v1/ops/shopping-list${overrideMeals !== undefined ? `?override_meals=${overrideMeals}` : ""}`,
      undefined,
      token,
    ),
  getUdhaarSummary: async (token: string): Promise<UdhaarSummaryResponse> => {
    let headers: Headers | undefined;
    // Keep existing cookie-session / audience / error handling. In particular,
    // a server's exact 409 balance-review code must remain an ApiError.
    const body = await requestJson<unknown>("/v1/ops/udhaar", { cache: "no-store", redirect: "error" },
      token, undefined, 15000, value => { headers = value; });
    if (!headers) throw new Error("The original credit entries need checking");
    return checkedCreditSummary(body, headers);
  },
  recordUdhaar: (body: UdhaarRecordRequest, token: string) =>
    requestJson<UdhaarEntryItem>(
      "/v1/ops/udhaar/record",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  settleUdhaar: (txnId: string, body: UdhaarSettleRequest, token: string) =>
    requestJson<UdhaarEntryItem>(
      `/v1/ops/udhaar/${txnId}/settle`,
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  getDailyActions: (token: string,day=nextFounderActionDay()) =>
    readRecordedDailyActions(token,day),
  triggerPlanRepair: (body: PlanRepairRequest, token: string) =>
    requestJson<DailyActionItem[]>(
      "/v1/ops/plan-repair",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  publishStorefront: (body: StorefrontPublishRequest, token: string) =>
    requestJson<StorefrontPublicResponse>(
      "/v1/ops/storefront/publish",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  getPublicStorefront: (slug: string) =>
    requestJson<StorefrontPublicResponse>(`/v1/ops/storefront/${slug}`),
  syncOfflineBatch: (body: OfflineSyncBatchRequest, token: string, signal?: AbortSignal) =>
    requestOfflineSyncBatch(body,token,signal),
  checkOfflineExpenseRecovery: (body:OfflineExpenseRecoveryStatusRequest,token:string,signal?:AbortSignal) =>
    requestOfflineExpenseStatus(body,token,signal),

  // F05 Documents, Policy, Business Pack & Connect
  getWorkCatalogue: (asOf: string, language: "en" | "te" | "hi", token: string, signal?: AbortSignal) =>
    requestDeskReceipt<DeskCatalogueOptions>("/v1/policy/work-area/catalogue?" + new URLSearchParams({ as_of: asOf, language }), {}, token, signal),
  previewCatalogueWorkDesk: (body: CatalogueDeskRequest, token: string, signal?: AbortSignal) =>
    requestDeskReceipt<CatalogueDeskResponse>("/v1/policy/work-area/catalogue/desk-preview", {method:"POST",body:JSON.stringify(body)}, token, signal),
  previewWorkAreaDesk: (body: ReviewedDeskRequest, token: string, signal?: AbortSignal) =>
    requestJson<ReviewedDeskResponse>("/v1/policy/work-area/desk-preview",
      { method: "POST", body: JSON.stringify(body) }, token, signal),
  listPolicyRules: (businessCategory?: string) =>
    requestJson<PolicyRuleSummary[]>(
      `/v1/policy/rules${businessCategory ? `?business_category=${encodeURIComponent(businessCategory)}` : ""}`,
    ),
  screenAllSchemes: (body: PolicyScreenAllRequest, signal?: AbortSignal) =>
    requestJson<PolicyScreenAllResponse>(
      "/v1/policy/screen-all",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      undefined,
      signal,
    ),
  scanDocument: (body: DocumentScanRequest, token: string, signal?: AbortSignal) =>
    requestJson<DocumentScanResponse>(
      "/v1/documents/scan",
      { method: "POST", body: JSON.stringify(body) },
      token,
      signal,
      30_000,
    ),
  uploadDocumentFile: (
    file: File,
    docType: string,
    businessCategory: string,
    token: string,
    languageCode?: string,
    signal?: AbortSignal,
  ) => {
    const form = new FormData();
    form.append("file", file);
    form.append("doc_type", docType);
    form.append("business_category", businessCategory);
    if (languageCode) {
      form.append("language_code", languageCode);
    }
    return requestJson<DocumentScanResponse>(
      "/v1/documents/upload",
      { method: "POST", body: form },
      token,
      signal,
      30_000,
    );
  },
  listDocumentStatuses: (token: string) =>
    requestJson<DocumentStatusEntry[]>("/v1/documents/status-history", undefined, token),
  listDocuments: (token: string) =>
    requestJson<DocumentRecordResponse[]>("/v1/documents", undefined, token),
  confirmDocument: (
    docId: string,
    confirmationStatus: DocumentConfirmRequest["confirmation_status"],
    token: string,
    signal?: AbortSignal,
  ) =>
    requestJson<DocumentReviewResponse>(
      `/v1/documents/${encodeURIComponent(docId)}/confirm`,
      { method: "POST", body: JSON.stringify({ confirmation_status: confirmationStatus }) },
      token,
      signal,
    ),
  generateBusinessPack: (token: string) =>
    requestJson<BusinessPackResponse>("/v1/documents/business-pack", { method: "POST" }, token),
  downloadBusinessPackPdf: async (token: string): Promise<Blob> => {
    const combined = createRequestSignal(undefined, 20_000);
    try {
      const resp = await fetch(`${API_BASE_URL}/v1/documents/business-pack/pdf`, {
        cache: "no-store",
        ...(isCookieSessionMode() ? { credentials: "include" as const } : {}),
        headers: attachCookieSecurityHeaders({
          "Accept-Language": getActiveAcceptLanguage(),
        }, token, "GET"),
        signal: combined.signal,
      });
      if (!resp.ok) {
        throw new ApiError(`PDF download failed (${resp.status})`, resp.status);
      }
      return await resp.blob();
    } finally {
      combined.cleanup();
    }
  },
  listSupportResources: () => requestJson<SupportResourceResponse[]>("/v1/connect/resources"),
  listReferrals: (token: string) =>
    requestJson<ReferralResponse[]>("/v1/connect/referrals", undefined, token),
  createReferral: (body: ReferralCreateRequest, token: string) =>
    requestJson<ReferralResponse>(
      "/v1/connect/referrals",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  transitionReferral: (id: string, body: ReferralTransitionRequest, token: string) =>
    requestJson<ReferralResponse>(
      `/v1/connect/referrals/${id}/transition`,
      { method: "PATCH", body: JSON.stringify(body) },
      token,
    ),
  getTelemetrySummary: () => requestJson<TelemetrySummaryResponse>("/v1/telemetry/summary"),

  // Gated /qa Inspector
  getQaStatus: () => requestJson<Record<string, unknown>>("/v1/qa/status"),
  getQaPreflight: () => requestJson<QaPreflightResponse>("/v1/qa/preflight"),
  resetQaPersona: (body: QaPersonaResetRequest) =>
    requestJson<QaPersonaResetResponse>("/v1/qa/reset-persona", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getQaTraces: (limit = 25) => requestJson<Array<Record<string, unknown>>>(`/v1/qa/traces?limit=${limit}`),
  clearQaTraces: () =>
    requestJson<{ cleared: boolean }>("/v1/qa/traces/clear", { method: "POST" }),

  // AI Co-Founder ("AI Proposes, Founder Approves")
  coFounderStream: (body: CoFounderStreamRequest, onEvent: (frame: CoFounderStreamEvent) => void, token?: string, signal?: AbortSignal) =>
    streamCoFounder(body, onEvent, token, signal),
  coFounderVoiceStream: (form: FormData, onEvent: (frame: CoFounderStreamEvent) => void, token?: string, signal?: AbortSignal) =>
    streamCoFounder(form, onEvent, token, signal, true),
  coFounderRehearse: (body: CoFounderRehearsalRequest, token?: string, signal?: AbortSignal) =>
    requestJson<CoFounderRehearsalResponse>("/v1/cofounder/rehearse", {method:"POST", body: JSON.stringify(body)}, token, signal),
  coFounderCatalogDraft: (body: CatalogDraftRequest, token?: string, signal?: AbortSignal) =>
    requestJson<CatalogDraftResult>("/v1/integrations/catalog-draft", {method:"POST", body:JSON.stringify(body)}, token, signal),
  coFounderReceiptPreview: (body: ReceiptPreviewRequest, token?: string, signal?: AbortSignal) =>
    requestJson<ReceiptPreviewResult>("/v1/integrations/receipt-preview", {method:"POST", body:JSON.stringify(body)}, token, signal),
  coFounderPortalPrep: (body: PortalPrepRequest, token?: string, signal?: AbortSignal) =>
    requestJson<PortalPrepResult>("/v1/integrations/portal-prep", {method:"POST", body:JSON.stringify(body)}, token, signal),
  getArenaDiagnostics: (token?: string, signal?: AbortSignal) => requestJson<ArenaDiagnostics>("/v1/qa/arena", {cache:"no-store"}, token, signal),

  coFounderTurn: (body: CoFounderTurnRequest, token?: string, signal?: AbortSignal) =>
    requestJson<CoFounderTurnResponse>(
      "/v1/cofounder/turn",
      { method: "POST", body: JSON.stringify(body) },
      token,
      signal,
      30_000,
    ),
  coFounderVoiceTurn: (form: FormData, token?: string, signal?: AbortSignal) =>
    requestJson<CoFounderTurnResponse>(
      "/v1/cofounder/voice-turn",
      { method: "POST", body: form },
      token,
      signal,
      30_000,
    ),
  coFounderDocumentPdf: async (body: CoFounderDocumentPdfRequest, token?: string, signal?: AbortSignal): Promise<Blob> => {
    if (body.hide_amounts) throw new ApiError("Download is off while amounts are hidden.", 409, "PDF_HIDDEN");
    const request = createRequestSignal(signal, 30_000);
    try {
      const response = await fetch(`${API_BASE_URL}/v1/cofounder/document-pdf`, {
        method: "POST", signal: request.signal, cache: "no-store",
        ...(isCookieSessionMode() ? { credentials: "include" as const } : {}),
        headers: attachCookieSecurityHeaders({
          "Content-Type": "application/json", Accept: "application/pdf", "Accept-Language": getActiveAcceptLanguage(),
        }, token, "POST"),
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new ApiError("PDF unavailable", response.status, "PDF_UNAVAILABLE");
      if (response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/pdf") {
        throw new ApiError("Unexpected document response", response.status, "INVALID_PDF");
      }
      const pdf = await response.blob();
      if (pdf.size < 5 || await pdf.slice(0, 5).text() !== "%PDF-") {
        throw new ApiError("Invalid PDF response", response.status, "INVALID_PDF");
      }
      return pdf;
    } finally { request.cleanup(); }
  },
  coFounderApply: (body: CoFounderApplyRequest, token?: string, signal?: AbortSignal) =>
    requestJson<CoFounderApplyResponse>(
      "/v1/cofounder/apply",
      { method: "POST", body: JSON.stringify(body) },
      token,
      signal,
      20_000,
    ),

  // Blueprint-v3 Deterministic Decision Engine & No-Write Bridge (REASON-04, OPS-01)
  buildDecisionReceipt: (body: DecisionReceiptBuildRequest, signal?: AbortSignal) =>
    requestJson<DecisionReceiptBuildResponse>(
      "/v1/decisions/receipt",
      {
        method: "POST",
        headers: { "X-Sahayak-Audience": "adult" },
        body: JSON.stringify(body),
      },
      undefined,
      signal,
    ),
  checkDecisionWithdrawal: (body: DecisionWithdrawalCheckRequest, signal?: AbortSignal) =>
    requestJson<DecisionWithdrawalCheckResponse>(
      "/v1/decisions/receipt/withdraw-check",
      {
        method: "POST",
        headers: { "X-Sahayak-Audience": "adult" },
        body: JSON.stringify(body),
      },
      undefined,
      signal,
    ),
  runRehearsalBridge: (body: RehearsalBridgeRequest, signal?: AbortSignal) =>
    requestJson<RehearsalBridgeResponse>(
      "/v1/decisions/rehearsal-bridge",
      {
        method: "POST",
        headers: { "X-Sahayak-Audience": "adult" },
        body: JSON.stringify(body),
      },
      undefined,
      signal,
    ),
  estimateScenario: (body: ScenarioEstimateRequest, signal?: AbortSignal) =>
    requestJson<ScenarioEstimateResponse>(
      "/v1/finance/scenario-estimate",
      {
        method: "POST",
        headers: { "X-Sahayak-Audience": "adult" },
        body: JSON.stringify(body),
      },
      undefined,
      signal,
    ),

  // Blueprint-v3 Policy Authority & Channel Gate (EVID-04, EVID-08)
  admitPolicyAuthority: (body: AuthorityAdmissionRequest, signal?: AbortSignal) =>
    requestJson<AuthorityAdmissionResponse>(
      "/v1/policy/authority-admit",
      { method: "POST", body: JSON.stringify(body) },
      undefined,
      signal,
    ),
  checkPolicyChannelClaims: (body: ChannelClaimCheckRequest, signal?: AbortSignal) =>
    requestJson<ChannelClaimCheckResponse>(
      "/v1/policy/channel-claims",
      { method: "POST", body: JSON.stringify(body) },
      undefined,
      signal,
    ),

  // Blueprint-v3 Multi-Venture Cases & Owner-Private Written Quotes (DATA-02, CASE-01..06, EVID-06)
  listVentureCases: (token: string, signal?: AbortSignal) =>
    requestJson<VentureCaseListResponse>(
      "/v1/venture-cases",
      { headers: { "X-Sahayak-Audience": "adult" } },
      token,
      signal,
    ),
  createVentureCase: (body: VentureCaseCreateRequest, token: string, signal?: AbortSignal) =>
    requestJson<VentureCaseResponse>(
      "/v1/venture-cases",
      {
        method: "POST",
        headers: { "X-Sahayak-Audience": "adult" },
        body: JSON.stringify(body),
      },
      token,
      signal,
    ),
  getVentureCase: (ventureId: string, token: string, signal?: AbortSignal) =>
    requestJson<VentureCaseResponse>(
      `/v1/venture-cases/${encodeURIComponent(ventureId)}`,
      { headers: { "X-Sahayak-Audience": "adult" } },
      token,
      signal,
    ),
  getVentureOrderWorkspace: (ventureId: string, token: string, signal?: AbortSignal) =>
    requestJson<components["schemas"]["VentureOrderWorkspaceResponse"]>(
      `/v1/venture-cases/${encodeURIComponent(ventureId)}/order-workspace`,
      { headers: { "X-Sahayak-Audience": "adult" }, cache: "no-store", redirect: "error" },
      token, signal, 15_000,
      headers => { if (!/\bno-store\b/iu.test(headers.get("cache-control") || "")) throw new ApiError("Private response not confirmed", 409); },
    ),
  getVentureLinkedOrderDetail: (ventureId: string, orderId: string, token: string, signal?: AbortSignal) =>
    requestJson<components["schemas"]["VentureLinkedOrderDetail"]>(
      `/v1/venture-cases/${encodeURIComponent(ventureId)}/order-workspace/${encodeURIComponent(orderId)}`,
      { headers: { "X-Sahayak-Audience": "adult" }, cache: "no-store", redirect: "error" },
      token, signal, 15_000,
      headers => { if (!/\bno-store\b/iu.test(headers.get("cache-control") || "")) throw new ApiError("Private response not confirmed", 409); },
    ),
  createLinkedVentureOrder: (ventureId: string, body: components["schemas"]["VentureOrderCreateRequest"], token: string, signal?: AbortSignal) => {
    if (import.meta.env.VITE_RENDER_AUTH_TEST === "true" || import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" || token !== COOKIE_SESSION_SENTINEL)
      throw new ApiError("Saved-business order creation is unavailable in this profile", 403);
    return requestJson<components["schemas"]["VentureOrderCreateResponse"]>(
      `/v1/venture-cases/${encodeURIComponent(ventureId)}/orders`,
      { method: "POST", headers: { "X-Sahayak-Audience": "adult" }, cache: "no-store", redirect: "error", body: JSON.stringify(body) },
      token, signal, 15_000,
      headers => { if (!/\bno-store\b/iu.test(headers.get("cache-control") || "")) throw new ApiError("Private response not confirmed", 409); },
    );
  },
  linkExistingVentureOrder: (ventureId: string, body: components["schemas"]["VentureOrderLinkRequest"], token: string, signal?: AbortSignal) =>
    requestJson<components["schemas"]["VentureOrderLinkResponse"]>(
      `/v1/venture-cases/${encodeURIComponent(ventureId)}/order-links`,
      { method: "POST", headers: { "X-Sahayak-Audience": "adult" }, cache: "no-store", redirect: "error", body: JSON.stringify(body) },
      token, signal, 15_000,
      headers => { if (!/\bno-store\b/iu.test(headers.get("cache-control") || "")) throw new ApiError("Private response not confirmed", 409); },
    ),
  getReviewedVenturePlan: (ventureId: string, token: string, signal?: AbortSignal) =>
    requestJson<VentureReviewedPlanResponse>(
      `/v1/venture-cases/${encodeURIComponent(ventureId)}/reviewed-plan`,
      { headers: { "X-Sahayak-Audience": "adult" }, redirect: "error" },
      token, signal, 15_000,
      headers => { if (!/\bno-store\b/iu.test(headers.get("cache-control") || "")) throw new ApiError("Private response not confirmed", 409); },
    ),
  updateVentureCase: (
    ventureId: string,
    body: VentureCaseUpdateRequest,
    token: string,
    signal?: AbortSignal,
  ) =>
    requestJson<VentureCaseResponse>(
      `/v1/venture-cases/${encodeURIComponent(ventureId)}`,
      {
        method: "PATCH",
        headers: { "X-Sahayak-Audience": "adult" },
        body: JSON.stringify(body),
      },
      token,
      signal,
    ),
  revokeVentureCaseScope: (
    ventureId: string,
    body: VentureCaseRevokeScopeRequest,
    token: string,
    signal?: AbortSignal,
  ) =>
    requestJson<VentureCaseResponse>(
      `/v1/venture-cases/${encodeURIComponent(ventureId)}/revoke-scope`,
      {
        method: "POST",
        headers: { "X-Sahayak-Audience": "adult" },
        body: JSON.stringify(body),
      },
      token,
      signal,
    ),
  listVentureQuotes: (ventureId: string, token: string, signal?: AbortSignal) =>
    requestJson<VentureQuoteListResponse>(
      `/v1/venture-cases/${encodeURIComponent(ventureId)}/quotes`,
      { headers: { "X-Sahayak-Audience": "adult" } },
      token,
      signal,
    ),
  createVentureQuote: (
    ventureId: string,
    body: VentureQuoteCreateRequest,
    token: string,
    signal?: AbortSignal,
  ) =>
    requestJson<VentureQuoteResponse>(
      `/v1/venture-cases/${encodeURIComponent(ventureId)}/quotes`,
      {
        method: "POST",
        headers: { "X-Sahayak-Audience": "adult" },
        body: JSON.stringify(body),
      },
      token,
      signal,
    ),
  withdrawVentureQuote: (
    ventureId: string,
    quoteId: string,
    body: VentureQuoteWithdrawRequest,
    token: string,
    signal?: AbortSignal,
  ) =>
    requestJson<VentureQuoteResponse>(
      `/v1/venture-cases/${encodeURIComponent(ventureId)}/quotes/${encodeURIComponent(quoteId)}/withdraw`,
      {
        method: "POST",
        headers: { "X-Sahayak-Audience": "adult" },
        body: JSON.stringify(body),
      },
      token,
      signal,
    ),
  buildVentureDecisionReceipt: (
    ventureId: string,
    body: VentureDecisionReceiptRequest,
    token: string,
    signal?: AbortSignal,
  ) =>
    requestJson<DecisionReceiptBuildResponse>(
      `/v1/venture-cases/${encodeURIComponent(ventureId)}/decision-receipt`,
      {
        method: "POST",
        headers: { "X-Sahayak-Audience": "adult" },
        body: JSON.stringify(body),
      },
      token,
      signal,
    ),

  // Blueprint-v3 DPDP Export & Account Erasure (DATA-07)
  exportFounderData: (token: string, signal?: AbortSignal) =>
    requestJson<DpdpExportResponse>(
      "/v1/consents/export",
      { headers: { "X-Sahayak-Audience": "adult" } },
      token,
      signal,
      30_000,
    ),
  eraseFounderAccount: (body: DpdpEraseRequest, token: string, signal?: AbortSignal) =>
    requestJson<DpdpEraseResponse>(
      "/v1/consents/erase",
      {
        method: "POST",
        headers: { "X-Sahayak-Audience": "adult" },
        body: JSON.stringify(body),
      },
      token,
      signal,
      30_000,
    ),

  // Blueprint-v3 Append-Only Order Ledger (typed client bindings only; real writes stay gated)
  recordOrderLedgerEvent: (
    orderId: string,
    body: OrderLedgerEventRequest,
    token: string,
    signal?: AbortSignal,
  ) =>
    requestJson<OrderLedgerEventReceipt>(
      `/v1/ops/orders/${encodeURIComponent(orderId)}/events`,
      {
        method: "POST",
        headers: { "X-Sahayak-Audience": "adult" },
        body: JSON.stringify(body),
      },
      token,
      signal,
    ),
  getOrderLedgerProjection: (orderId: string, token: string, signal?: AbortSignal) =>
    requestJson<OrderLedgerProjectionResponse>(
      `/v1/ops/orders/${encodeURIComponent(orderId)}/projection`,
      { headers: { "X-Sahayak-Audience": "adult" } },
      token,
      signal,
    ),
  reconcileOrderLedger: (
    orderId: string,
    operationId: string,
    token: string,
    signal?: AbortSignal,
  ) =>
    requestJson<OrderLedgerReconcileResponse>(
      `/v1/ops/orders/${encodeURIComponent(orderId)}/events/${encodeURIComponent(operationId)}`,
      { headers: { "X-Sahayak-Audience": "adult" } },
      token,
      signal,
    ),
};

import { makeDemoApi } from "../demo/api";
export const apiClient: typeof realApiClient = import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" ? makeDemoApi<typeof realApiClient>() : realApiClient;
