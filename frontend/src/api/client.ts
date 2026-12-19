import type { components } from "./schema";

export type HealthResponse = components["schemas"]["HealthResponse"];
export type BootstrapConfigResponse = components["schemas"]["BootstrapConfigResponse"];
export type PolicyRuleSummary = components["schemas"]["PolicyRuleSummary"];
export type PolicyScreenAllRequest = components["schemas"]["PolicyScreenAllRequest"];
export type PolicyScreenAllResponse = components["schemas"]["PolicyScreenAllResponse"];
export type CapitalFirewallRequest = components["schemas"]["CapitalFirewallRequest"];
export type CapitalFirewallResponse = components["schemas"]["CapitalFirewallResponse"];
export type CapitalFirewallStatusResponse = components["schemas"]["CapitalFirewallStatusResponse"];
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
export type OrderCancelResponse = components["schemas"]["OrderCancelResponse"];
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
export type DocumentScanRequest = components["schemas"]["DocumentScanRequest"];
export type DocumentScanResponse = components["schemas"]["DocumentScanResponse"];
export type DocumentRecordResponse = components["schemas"]["DocumentRecordResponse"];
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
  source: "curated_verified" | "india_post_api" | "postal_prefix_fallback"; gst_threshold_note: string; area_type: AreaType; area_guidance: string;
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
  resolved_pincode?: string | null; resolved_state?: string | null; resolved_area_type: AreaType;
};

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

const ARENA_STORAGE_KEY = "sahayak_arena_models";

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
): Promise<T> {
  // M1: NEVER send default X-*-Model: mock headers on normal founder requests.
  // Only attach overrides explicitly saved from /qa Inspector.
  const arenaOverrides = getStoredArenaOverrides();
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const headers: Record<string, string> = {
    "Accept-Language": getActiveAcceptLanguage(),
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(arenaOverrides?.asrModel ? { "X-ASR-Model": arenaOverrides.asrModel } : {}),
    ...(arenaOverrides?.llmModel ? { "X-LLM-Model": arenaOverrides.llmModel } : {}),
    ...(arenaOverrides?.ttsModel ? { "X-TTS-Model": arenaOverrides.ttsModel } : {}),
    ...(arenaOverrides?.vlmModel ? { "X-VLM-Model": arenaOverrides.vlmModel } : {}),
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const combined = createRequestSignal(signal ?? init?.signal, timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      signal: combined.signal,
      headers,
    });
  } finally {
    combined.cleanup();
  }

  if (!response.ok) {
    let code = "API_ERROR";
    let msg = `API ${path} failed with HTTP ${response.status}`;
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
  return (await response.json()) as T;
}

export const apiClient = {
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
  logout: (token: string, signal?: AbortSignal) =>
    requestJson<LogoutResponse>("/v1/auth/logout", { method: "POST" }, token, signal),

  // Context, Business Profile & Capital Firewall (F01)
  getBusinessProfile: (token: string) =>
    requestJson<BusinessProfileResponse>("/v1/context/business-profile", undefined, token),
  saveBusinessProfile: (body: BusinessProfileUpsertRequest, token: string) =>
    requestJson<BusinessProfileResponse>(
      "/v1/context/business-profile",
      { method: "POST", body: JSON.stringify(body) },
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
    requestJson<CapitalFirewallStatusResponse>("/v1/context/capital-firewall", undefined, token),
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
  runWhatIf: (body: WhatIfRequest, token: string, signal?: AbortSignal) =>
    requestJson<WhatIfResponse>(
      "/v1/finance/what-if",
      { method: "POST", body: JSON.stringify(body) },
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
  cancelOrder: (orderId: string, body: OrderCancelRequest, token: string) =>
    requestJson<OrderCancelResponse>(
      `/v1/ops/orders/${orderId}/cancel`,
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  getShoppingList: (token: string, overrideMeals?: number) =>
    requestJson<ShoppingListResponse>(
      `/v1/ops/shopping-list${overrideMeals !== undefined ? `?override_meals=${overrideMeals}` : ""}`,
      undefined,
      token,
    ),
  getUdhaarSummary: (token: string) =>
    requestJson<UdhaarSummaryResponse>("/v1/ops/udhaar", undefined, token),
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
  getDailyActions: (token: string) =>
    requestJson<DailyActionItem[]>("/v1/ops/daily-actions", undefined, token),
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
  syncOfflineBatch: (body: OfflineSyncBatchRequest, token: string) =>
    requestJson<OfflineSyncBatchResponse>(
      "/v1/sync/batch",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),

  // F05 Documents, Policy, Business Pack & Connect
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
  listDocuments: (token: string) =>
    requestJson<DocumentRecordResponse[]>("/v1/documents", undefined, token),
  confirmDocument: (
    docId: string,
    confirmationStatus: DocumentConfirmRequest["confirmation_status"],
    token: string,
    signal?: AbortSignal,
  ) =>
    requestJson<DocumentRecordResponse>(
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
        headers: {
          Authorization: `Bearer ${token}`,
          "Accept-Language": getActiveAcceptLanguage(),
        },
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
    const request = createRequestSignal(signal, 30_000);
    try {
      const response = await fetch(`${API_BASE_URL}/v1/cofounder/document-pdf`, {
        method: "POST", signal: request.signal, cache: "no-store",
        headers: {
          "Content-Type": "application/json", Accept: "application/pdf", "Accept-Language": getActiveAcceptLanguage(),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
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
};
