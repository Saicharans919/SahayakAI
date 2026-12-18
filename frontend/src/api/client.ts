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

  constructor(message: string, status: number, code = "API_ERROR", messageTe?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.messageTe = messageTe;
  }
}

export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "http://127.0.0.1:8000";

const ARENA_STORAGE_KEY = "sahayak_arena_models";

export function getActiveArenaHeaders(): ArenaHeadersState {
  try {
    const raw = window.localStorage.getItem(ARENA_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ArenaHeadersState>;
      return {
        asrModel: parsed.asrModel || "mock",
        llmModel: parsed.llmModel || "mock",
        ttsModel: parsed.ttsModel || "mock",
        vlmModel: parsed.vlmModel || "mock",
      };
    }
  } catch {
    // Ignore storage issues in restricted browsers/jsdom
  }
  return { asrModel: "mock", llmModel: "mock", ttsModel: "mock", vlmModel: "mock" };
}

export function setActiveArenaHeaders(next: ArenaHeadersState): void {
  try {
    window.localStorage.setItem(ARENA_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage issues
  }
}

async function requestJson<T>(path: string, init?: RequestInit, token?: string): Promise<T> {
  const arena = getActiveArenaHeaders();
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    "X-ASR-Model": arena.asrModel,
    "X-LLM-Model": arena.llmModel,
    "X-TTS-Model": arena.ttsModel,
    "X-VLM-Model": arena.vlmModel,
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  if (!response.ok) {
    let code = "API_ERROR";
    let msg = `API ${path} failed with HTTP ${response.status}`;
    let msgTe: string | undefined;
    try {
      const errBody = (await response.json()) as {
        error?: { code?: string; message_en?: string; message_te?: string };
        detail?: string;
      };
      if (errBody.error) {
        code = errBody.error.code ?? code;
        msg = errBody.error.message_en ?? msg;
        msgTe = errBody.error.message_te;
      } else if (errBody.detail) {
        msg = errBody.detail;
      }
    } catch {
      // Non-JSON error body
    }
    throw new ApiError(msg, response.status, code, msgTe);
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
  getMe: (token: string) => requestJson<FounderProfileResponse>("/v1/auth/me", undefined, token),
  updatePreferences: (body: FounderPreferencesRequest, token: string) =>
    requestJson<FounderProfileResponse>(
      "/v1/auth/preferences",
      { method: "PATCH", body: JSON.stringify(body) },
      token,
    ),
  setPin: (pin: string, token: string) =>
    requestJson<{ verified: boolean }>(
      "/v1/auth/pin/set",
      { method: "POST", body: JSON.stringify({ pin }) },
      token,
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
  runWhatIf: (body: WhatIfRequest, token: string) =>
    requestJson<WhatIfResponse>(
      "/v1/finance/what-if",
      { method: "POST", body: JSON.stringify(body) },
      token,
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
  transcribeAudioFile: (file: File | Blob, languageHint = "unknown") => {
    const form = new FormData();
    form.append("file", file, file instanceof File ? file.name : "recording.webm");
    form.append("language_hint", languageHint);
    return requestJson<TranscribeResponse>("/v1/compiler/transcribe-audio", {
      method: "POST",
      body: form,
    });
  },
  synthesizeTts: (body: TTSSynthesizeRequest) =>
    requestJson<TTSSynthesizeResponse>("/v1/compiler/tts", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  draftAction: (body: ActionDraftRequest, token: string) =>
    requestJson<ActionDraftResponse>(
      "/v1/compiler/draft",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  previewAction: (body: ActionPreviewRequest, token: string) =>
    requestJson<BoundPreviewResponse>(
      "/v1/compiler/preview",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  commitAction: (body: ActionCommitRequest, token: string) =>
    requestJson<ActionCommitResponse>(
      "/v1/compiler/commit",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  rejectAction: (body: ActionRejectRequest, token: string) =>
    requestJson<ActionRejectResponse>(
      "/v1/compiler/reject",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  reverseAction: (body: ActionReverseRequest, token: string) =>
    requestJson<ActionReverseResponse>(
      "/v1/compiler/reverse",
      { method: "POST", body: JSON.stringify(body) },
      token,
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
  screenAllSchemes: (body: PolicyScreenAllRequest) =>
    requestJson<PolicyScreenAllResponse>("/v1/policy/screen-all", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  scanDocument: (body: DocumentScanRequest, token: string) =>
    requestJson<DocumentScanResponse>(
      "/v1/documents/scan",
      { method: "POST", body: JSON.stringify(body) },
      token,
    ),
  uploadDocumentFile: (file: File, docType: string, businessCategory: string, token: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("doc_type", docType);
    form.append("business_category", businessCategory);
    return requestJson<DocumentScanResponse>(
      "/v1/documents/upload",
      { method: "POST", body: form },
      token,
    );
  },
  listDocuments: (token: string) =>
    requestJson<DocumentRecordResponse[]>("/v1/documents", undefined, token),
  generateBusinessPack: (token: string) =>
    requestJson<BusinessPackResponse>("/v1/documents/business-pack", { method: "POST" }, token),
  downloadBusinessPackPdf: async (token: string): Promise<Blob> => {
    const resp = await fetch(`${API_BASE_URL}/v1/documents/business-pack/pdf`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) {
      throw new ApiError(`PDF download failed (${resp.status})`, resp.status);
    }
    return await resp.blob();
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
  resetQaPersona: (body: QaPersonaResetRequest) =>
    requestJson<QaPersonaResetResponse>("/v1/qa/reset-persona", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getQaTraces: (limit = 25) => requestJson<Array<Record<string, unknown>>>(`/v1/qa/traces?limit=${limit}`),
  clearQaTraces: () =>
    requestJson<{ cleared: boolean }>("/v1/qa/traces/clear", { method: "POST" }),
};
