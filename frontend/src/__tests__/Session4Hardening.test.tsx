import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiClient, type BootstrapConfigResponse } from "../api/client";
import { App } from "../App";
import { scrubTracePayload } from "../features/qa_inspector";
import { SessionProvider } from "../app/SessionProvider";
import { PublicStorefrontShell } from "../features/storefront";
import { getTranslations } from "../i18n";
import { FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";

function makeBootstrap(overrides?: Partial<BootstrapConfigResponse>): BootstrapConfigResponse {
  return {
    app_env: "development",
    qa_enabled: false,
    slices: {
      ENABLE_UDHAAR: true,
      ENABLE_STOREFRONT: true,
      ENABLE_DOC_OCR: true,
      ENABLE_TEACH_BACK: true,
      ENABLE_OFFLINE_SYNC: true,
    },
    domains_enabled: {
      food: true,
      tailoring: true,
      retail_vending: true,
      care_repair: true,
      tuition: true,
      crafts: true,
      custom: true,
    },
    domain_packs: FALLBACK_DOMAIN_PACKS as unknown as Array<Record<string, unknown>>,
    supported_languages: [],
    arena_catalog: { asr: [], llm: [], tts: [], vlm: [] },
    active_models: {},
    ...overrides,
  };
}

function mockAuthHydration(lang: string = "hi-IN", consents: Array<Record<string, unknown>> = []) {
  window.localStorage.setItem("sahayak_auth_token", "tok_s4_test");
  vi.spyOn(apiClient, "getBootstrap").mockResolvedValue(makeBootstrap());
  vi.spyOn(apiClient, "getMe").mockResolvedValue({
    id: "founder_s4",
    display_name: "Ramesh",
    preferred_language: lang as "hi-IN",
    has_pin: false,
    pin_failed_attempts: 0,
    inactivity_timeout_sec: 300,
    practice_mode_enabled: false,
  });
  vi.spyOn(apiClient, "getBusinessProfile").mockResolvedValue({
    business_category: "food",
    economic_archetype: "make_to_order",
    unit_label: "meal",
    offering_name: "Tiffin",
    entry_mode: "start_new",
    offer_card_type: "menu",
    requires_fssai: true,
    daily_hours: "4",
    skills: ["tiffins"],
    equipment: ["gas_stove"],
    status: "confirmed",
    version: 1,
  });
  vi.spyOn(apiClient, "getCapitalFirewall").mockResolvedValue({
    total_savings_inr: "10000.00",
    household_reserve_inr: "6000.00",
    business_limit_inr: "4000.00",
    reserve_protected: true,
    spent_so_far_inr: "0.00",
    remaining_limit_inr: "4000.00",
    exceeds_business_limit: false,
    over_limit_by_inr: "0.00",
  });
  vi.spyOn(apiClient, "listConsents").mockResolvedValue({
    dpdp_notice: "DPDP notice",
    consents: consents as never[],
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("Session 4 Hardening (M7-M11)", () => {
  it("M7 F01: handles checked-save preview/recovery and A20 409 CONFIRMED_FACT_PROTECTED", async () => {
    mockAuthHydration("te-IN");
    const reviewedBody = {
      business_category: "food" as const,
      entry_mode: "start_new" as const,
      unit_label: "meal",
      offering_name: "Tiffin",
      daily_hours: "4.00",
      skills: [],
      equipment: [],
    };
    vi.spyOn(apiClient, "previewBusinessProfile").mockResolvedValue({
      saved: false,
      review_key: "rev_key_m7",
      expires_at_epoch_s: Math.floor(Date.now() / 1000) + 300,
      reviewed: reviewedBody,
    });
    const saveProfileSpy = vi
      .spyOn(apiClient, "saveReviewedBusinessProfile")
      .mockRejectedValueOnce(new Error("Network down"))
      .mockRejectedValueOnce(new ApiError("Protected", 409, "CONFIRMED_FACT_PROTECTED"));

    render(<App initialLanguage="te" />);
    // The authenticated owner has its own UI tree; do not navigate the provisional guest tree.
    await waitFor(() => expect(screen.queryByTestId("home-signin-btn")).not.toBeInTheDocument());
    fireEvent.click(await screen.findByTestId("nav-business"));
    fireEvent.click(await screen.findByTestId("biz-manual-edit-plan"));
    expect(await screen.findByTestId("f01-profile-review-card")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("f01-profile-stage"), { target: { value: "start_new" } });
    fireEvent.change(screen.getByTestId("f01-profile-category"), { target: { value: "food" } });
    fireEvent.change(screen.getByTestId("f01-profile-offer"), { target: { value: "Tiffin" } });
    fireEvent.change(screen.getByTestId("f01-profile-unit"), { target: { value: "meal" } });
    fireEvent.change(screen.getByTestId("f01-profile-hours"), { target: { value: "4" } });
    fireEvent.click(screen.getByTestId("f01-profile-review"));
    expect(await screen.findByTestId("f01-profile-readback")).toBeInTheDocument();

    // First save fails -> unconfirmed notice, draft cleared cleanly
    fireEvent.click(screen.getByTestId("f01-profile-save"));
    expect(await screen.findByTestId("f01-profile-clarify")).toHaveAttribute("data-reason", "unconfirmed");
    expect(saveProfileSpy).toHaveBeenCalledTimes(1);

    // Second preview + save returns 409 CONFIRMED_FACT_PROTECTED -> A20 protected alert
    fireEvent.click(screen.getByTestId("f01-profile-review"));
    expect(await screen.findByTestId("f01-profile-readback")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("f01-profile-save"));
    expect(await screen.findByTestId("f01-a20-protected-alert")).toBeInTheDocument();
  });

  it("M8 F02: does not start paid orders even with a permissive fixture & shows zero fabricated competitors", async () => {
    mockAuthHydration("hi-IN");
    vi.spyOn(apiClient, "listCompetitors").mockResolvedValue([]);
    vi.spyOn(apiClient, "getDemandRange").mockResolvedValue({
      observation_count: 0,
      conservative_weekly_orders: 0,
      realistic_weekly_orders: 0,
      daily_capacity_cap: 0,
      note_en: "None",
      note_te: "None",
      note_hi: "None",
    });
    vi.spyOn(apiClient, "getOpportunityOptions").mockResolvedValue({
      business_category: "food",
      unit_label: "meal",
      business_limit_inr: "4000.00",
      daily_hours_available: "4.00",
      options: [],
    });
    vi.spyOn(apiClient, "listPilotExperiments").mockResolvedValue([]);
    const screenPolicy = vi.spyOn(apiClient, "runComplianceCheck").mockResolvedValue({
      business_category: "food",
      requires_fssai: true,
      gst: { outcome: "applicable" } as never,
      domain_evaluations: [],
      can_proceed_to_paid_sales: true,
      acknowledged: true,
      alert_en: "Synthetic", alert_te: "Synthetic", alert_hi: "Synthetic",
    });
    const pilot = vi.spyOn(apiClient, "createPilotExperiment").mockRejectedValue(new Error("No pilot writes"));
    const evidence = vi.spyOn(apiClient, "recordPilotEvidence").mockRejectedValue(new Error("No pilot writes"));

    render(<App initialLanguage="hi" />);
    // The authenticated owner has its own UI tree; do not navigate the provisional guest tree.
    await waitFor(() => expect(screen.queryByTestId("home-signin-btn")).not.toBeInTheDocument());
    fireEvent.click(await screen.findByTestId("nav-business"));
    fireEvent.click(await screen.findByTestId("biz-manual-edit-plan"));
    expect(await screen.findByTestId("f02-flow")).toBeInTheDocument();
    expect(screen.getByTestId("f02-paper-not-checked")).toBeInTheDocument();
    expect(screen.queryByTestId("comp-empty-state")).not.toBeInTheDocument();

    expect(screen.queryByTestId("acknowledge-compliance-btn")).not.toBeInTheDocument();
    expect(screen.queryByTestId("launch-pilot-btn")).not.toBeInTheDocument();
    expect(screen.queryByTestId("add-paid-neighbour-order")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("f02-paper-choose"));
    expect(screen.getByTestId("f02-paper-question")).toBeInTheDocument();
    expect(screenPolicy).not.toHaveBeenCalled();
    expect(pilot).not.toHaveBeenCalled();
    expect(evidence).not.toHaveBeenCalled();
  });

  it("M9 F03: renders Hindi server Decimal math & shows error (zero JS float fallback) on failure", async () => {
    mockAuthHydration("hi-IN");
    vi.spyOn(apiClient, "listFinancialScenarios").mockResolvedValue([]);
    const personalPreview=vi.spyOn(apiClient, "previewWhatIf").mockRejectedValueOnce(new Error("Server down"));
    vi.spyOn(apiClient,"getReviewedProfileBasis").mockResolvedValue({profile_basis:{profile_id:"00000000-0000-4000-8000-000000000004",version:1},business_category:"food",economic_archetype:"make_to_order",unit_label:"meal"});

    render(<App initialLanguage="hi" />);
    // The authenticated owner has its own UI tree; do not navigate the provisional guest tree.
    await waitFor(() => expect(screen.queryByTestId("home-signin-btn")).not.toBeInTheDocument());
    fireEvent.click(await screen.findByTestId("nav-business"));
    fireEvent.click(await screen.findByTestId("biz-tab-profit"));
    expect(personalPreview).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId("f03-use-recorded-unit"));
    await screen.findByTestId("f03-recorded-unit-entry");
    for(const [key,value] of Object.entries({price:"100",cost:"70",units:"10",hours:"4",time:"0.20",waste:"0",overhead:"0"}))
      fireEvent.change(screen.getByTestId("f03-unit-"+key),{target:{value}});
    fireEvent.click(screen.getByTestId("f03-unit-assumptions"));
    expect(personalPreview).not.toHaveBeenCalled();fireEvent.click(screen.getByTestId("f03-preview-current"));
    expect(await screen.findByTestId("f03-error")).toBeInTheDocument();
    expect(screen.queryByTestId("f03-actual-profit")).not.toBeInTheDocument();

    personalPreview.mockResolvedValueOnce({
      saved: false,
      review_key: "synthetic-hindi-server-review",
      business_category: "food",
      economic_archetype: "make_to_order",
      unit_label: "meal",
      fulfilled_meals: 10,
      fulfilled_units: 10,
      effective_unit_ingredient_cost_inr: "70.00",
      unit_contribution_margin_inr: "30.00",
      revenue_inr: "1000.00",
      ingredient_cost_inr: "700.00",
      wastage_cost_inr: "0.00",
      committed_cancellation_loss_inr: "0.00",
      total_operating_cost_inr: "700.00",
      actual_profit_inr: "312.50",
      cash_on_hand_inr: "362.50",
      customer_advances_liability_inr: "200.00",
      credit_receivables_inr: "0.00",
      supplier_credit_payable_inr: "0.00",
      owner_draw_inr: "150.00",
      working_capital_needed_inr: "700.00",
      exceeds_business_limit: false,
      break_even_achievable: true,
      hourly_earnings_inr: "78.13",
      zero_hour_guard_triggered: false,
      capacity_cap_exceeded: false,
      imputed_founder_labour_cost_inr: "0.00",
      profit_after_founder_labour_inr: "312.50",
      shocked_plus_20_unit_cost_inr: "84.00",
      shocked_plus_20_profit_inr: "172.50",
      high_debt_risk: false,
      proposed_monthly_emi_inr: "0.00",
      estimated_monthly_profit_inr: "7812.50",
      cancellation_mode: "none",
      llm_math_replaced: false,
      explanation_te: "తెలుగు వివరణ",
      explanation_en: "English explanation",
      explanation_hi: "सर्वर से सत्यापित मुनाफा ₹312.50 है।",
    });

    fireEvent.click(screen.getByTestId("f03-retry-btn"));
    expect(await screen.findByTestId("f03-actual-profit")).toHaveTextContent("₹312.50");
    // The decimal projection comes from the server; unverified narrative is not a fact about cash.
    expect(screen.getByTestId("f03-server-explanation")).toHaveTextContent("ऊपर दिए आँकड़ों का अनुमान है। यह असली बिक्री, मुनाफ़ा या पास में मौजूद पैसा नहीं।");
    expect(screen.queryByText("सर्वर से सत्यापित मुनाफा ₹312.50 है।")).toBeNull();
    expect(personalPreview).toHaveBeenCalledTimes(2);
  });

  it("M10 F05: enforces document_processing consent gate and renders Hindi summary + confirm/reject", async () => {
    mockAuthHydration("hi-IN", [
      {
        id: "c1",
        purpose: "document_processing",
        policy_version: "2025-11-13",
        status: "withdrawn",
        granted_at: "2026-01-01T00:00:00Z",
      },
    ]);
    vi.spyOn(apiClient, "screenAllSchemes").mockResolvedValue({
      business_category: "food",
      evaluated_as_of: "2026-04-01",
      pmegp_paused_alert: true,
      items: [],
    });
    vi.spyOn(apiClient, "listSupportResources").mockResolvedValue([]);
    vi.spyOn(apiClient, "listDocuments").mockResolvedValue([]);
    vi.spyOn(apiClient, "listReferrals").mockResolvedValue([]);

    render(<App initialLanguage="hi" />);
    // The authenticated owner has its own UI tree; do not navigate the provisional guest tree.
    await waitFor(() => expect(screen.queryByTestId("home-signin-btn")).not.toBeInTheDocument());
    fireEvent.click(await screen.findByTestId("nav-bill"));
    expect(await screen.findByTestId("read-bill-view")).toBeInTheDocument();
    const consentBox = screen.getByTestId("grant-doc-consent-btn");
    expect(consentBox).toHaveAttribute("aria-checked", "false");

    vi.spyOn(apiClient, "updateConsent").mockResolvedValue({
      id: "c2",
      purpose: "document_processing",
      policy_version: "2025-11-13",
      status: "granted",
      granted_at: "2026-01-02T00:00:00Z",
    });
    vi.spyOn(apiClient, "listConsents").mockResolvedValue({
      dpdp_notice: "DPDP",
      consents: [
        {
          id: "c2",
          purpose: "document_processing",
          policy_version: "2025-11-13",
          status: "granted",
          granted_at: "2026-01-02T00:00:00Z",
        },
      ],
    });
    fireEvent.click(consentBox);
    await waitFor(() => expect(screen.getByTestId("doc-file-upload")).toBeEnabled());

    vi.spyOn(apiClient, "uploadDocumentFile").mockResolvedValue({
      document_id: "doc-123",
      doc_type: "supplier_bill",
      redacted_text_preview: "Bill ₹600",
      redaction_counts: { phone: 1 },
      injection_directives_ignored: 0,
      tool_calls_attempted: 0,
      plain_telugu_summary: "తెలుగు సారాంశం",
      plain_english_summary: "English summary",
      plain_hindi_summary: "सप्लायर बिल ₹600 पढ़ा गया।",
      is_legible: true,
      confirmation_status: "unconfirmed",
    });
    vi.spyOn(apiClient, "confirmDocument").mockResolvedValue({
      id: "doc-123",
      doc_type: "supplier_bill",
      redacted_storage_key: "redacted/x",
      extracted_json: {},
      redaction_summary: { phone: 1 },
      confirmation_status: "confirmed",
      created_at: "2026-01-02T00:00:00Z",
    });

    fireEvent.change(screen.getByTestId("doc-file-upload"), {
      target: { files: [new File(["Bill ₹600"], "bill.txt", { type: "text/plain" })] },
    });
    expect(await screen.findByTestId("doc-sandbox-result")).toHaveTextContent(
      "सप्लायर बिल ₹600 पढ़ा गया।",
    );
    fireEvent.click(screen.getByTestId("bill-next-step-btn"));
    fireEvent.click(screen.getByTestId("doc-confirm-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("doc-confirmation-status")).toHaveTextContent("पुष्टि"),
    );
  });

  it("M11 Storefront: renders private draft card inside SessionProvider without auto-publishing", async () => {
    const pubSpy = vi.spyOn(apiClient, "publishStorefront");
    const getSpy = vi.spyOn(apiClient, "getPublicStorefront");

    render(
      <SessionProvider initialLanguage="en">
        <PublicStorefrontShell
          t={getTranslations("en")}
          language="en"
          authToken={null}
          domainPack={FALLBACK_DOMAIN_PACKS[0]!}
          founderName="Lakshmi"
        />
      </SessionProvider>,
    );

    expect(screen.getByTestId("public-storefront-card")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("storefront-draft-offer"), { target: { value: "Tiffin" } });
    fireEvent.change(screen.getByTestId("storefront-draft-unit"), { target: { value: "meal" } });
    fireEvent.change(screen.getByTestId("storefront-draft-price"), { target: { value: "100" } });
    fireEvent.click(screen.getByTestId("storefront-draft-review"));
    expect(screen.getByTestId("storefront-draft-result")).toHaveTextContent("Tiffin");
    expect(screen.getByTestId("storefront-draft-price-readback")).toHaveTextContent("₹100");
    expect(pubSpy).not.toHaveBeenCalled();
    expect(getSpy).not.toHaveBeenCalled();
  });

  it("M11 /qa trace scrubber redacts private fields recursively", () => {
    const scrubbed = scrubTracePayload({
      trace_id: "tr_1",
      stage: "compiler.draft",
      payload: {
        transcript: "milk 150",
        phone: "+919000000001",
        household_reserve_inr: "6000.00",
        nested: [{ note: "secret note", latency_ms: 120 }],
      },
    }) as Record<string, unknown>;
    const payload = scrubbed.payload as Record<string, unknown>;
    expect(payload.transcript).toBe("[REDACTED]");
    expect(payload.phone).toBe("[REDACTED]");
    expect(payload.household_reserve_inr).toBe("[REDACTED]");
    const nested = (payload.nested as Array<Record<string, unknown>>)[0]!;
    expect(nested.note).toBe("[REDACTED]");
    expect(nested.latency_ms).toBe(120);
  });
});
