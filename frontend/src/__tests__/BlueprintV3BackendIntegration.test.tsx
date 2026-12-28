import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  apiClient,
  COOKIE_SESSION_SENTINEL,
  clearActiveCsrfToken,
  setActiveCsrfToken,
  setClientAudienceMode,
  setCookieSessionModeForTest,
} from "../api/client";
import { SessionProvider, useSession } from "../app/SessionProvider";
import { formatApiError } from "../api/requestPolicy";
import { CoFounderProposalCard } from "../components/CoFounderProposalCard";
import OwnerVentureCasesPanel, {
  parseRupeesToPaise,
} from "../features/venture_cases/OwnerVentureCasesPanel";
import { PreferencesScreen } from "../screens/PreferencesScreen";
import { getTranslations } from "../i18n";

const RAW_ENUM_RE =
  /\b(needs_more_facts|do_not_spend|unverified_lead|challenge_idea|discover_skill|existing_operator|AUDIENCE_RESTRICTED|CATCHMENT_DISAMBIGUATION)\b/;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  cleanup();
  clearActiveCsrfToken();
  setClientAudienceMode(null);
  setCookieSessionModeForTest(null);
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("Blueprint-v3 API client security headers & exact math", () => {
  it("attaches X-Sahayak-Audience: adult, cache: no-store, and X-CSRF-Token on V3 mutations", async () => {
    setActiveCsrfToken("csrf-test-token-123");
    setClientAudienceMode("adult");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(jsonResponse({ saved: false, receipt: { verdict: "needs_more_facts" } }));

    await apiClient.buildDecisionReceipt({
      language_code: "en",
      entry_mode: "challenge_idea",
      business_category: "custom",
      case_revision: 1,
      confirmed_facts: [],
      policy_facts: {},
      policy_rule_codes: [],
      include_category_rules: false,
      written_quotes: [],
    });

    expect(fetchSpy).toHaveBeenCalledOnce();
    const init = fetchSpy.mock.calls[0]?.[1];
    expect(init?.cache).toBe("no-store");
    const headers = init?.headers as Record<string, string>;
    expect(headers["X-Sahayak-Audience"]).toBe("adult");
    expect(headers["X-CSRF-Token"]).toBe("csrf-test-token-123");

    clearActiveCsrfToken();
    fetchSpy.mockResolvedValueOnce(jsonResponse({ cases: [] }));
    await apiClient.listVentureCases("tok-1");
    const getHeaders = fetchSpy.mock.calls[1]?.[1]?.headers as Record<string, string>;
    expect(getHeaders["X-CSRF-Token"]).toBeUndefined();
    expect(getHeaders["X-Sahayak-Audience"]).toBe("adult");
  });

  it("uses exact string/integer paise conversion without floating-point drift", () => {
    expect(parseRupeesToPaise("19.99")).toBe(1999);
    expect(parseRupeesToPaise("2,520")).toBe(252000);
    expect(parseRupeesToPaise("0.5")).toBe(50);
    expect(parseRupeesToPaise("0")).toBe(0);
    expect(parseRupeesToPaise("-10")).toBeNull();
    expect(parseRupeesToPaise("12.345")).toBeNull();
    expect(parseRupeesToPaise("abc")).toBeNull();
  });

  it("formats 503 operational stop without leaking internal codes", () => {
    const msg = formatApiError(
      Object.assign(new Error("paused"), {
        name: "ApiError",
        status: 503,
        code: "EMERGENCY_STOP_ACTIVE",
      }),
      "en",
    );
    expect(msg.length).toBeGreaterThan(0);
    expect(msg).not.toContain("EMERGENCY_STOP_ACTIVE");
  });
});

describe("5-catchment PIN disambiguation UI notice", () => {
  const baseProps = {
    t: getTranslations("en"),
    language: "en" as const,
    status: "pending" as const,
    onApproveBusiness: vi.fn(),
    onApproveProfit: vi.fn(),
    onApproveMoney: vi.fn(),
    onCancel: vi.fn(),
    onOpenBillScanner: vi.fn(),
    onOpenMyBusiness: vi.fn(),
    onQuickReply: vi.fn(),
  };

  it("renders catchment disambiguation warning without raw warning code", () => {
    render(
      <CoFounderProposalCard
        {...baseProps}
        hideAmounts={false}
        proposal={{
          proposal_id: "prop-office-1",
          intent: "locate_office",
          title: "Nearby offices",
          summary: "Nearby offices",
          can_approve: false,
          office_locator: {
            pincode: "518001",
            locality: "Kurnool",
            district: "Kurnool",
            state: "Andhra Pradesh",
            source: "curated_verified",
            gst_threshold_note: "",
            area_type: "metro",
            area_guidance: "Verify municipal ward separately.",
            catchment_disambiguation_required: true,
            catchment_boundary_note:
              "Kurnool city ward, urban/rural mandal, and source market must be checked separately.",
            jurisdiction_warning_code: "CATCHMENT_DISAMBIGUATION_REQUIRED",
            offices: [],
            documents_to_carry: [],
            counter_script: "",
            official_portals: [],
          },
        }}
      />,
    );

    const notice = screen.getByTestId("catchment-disambiguation-notice");
    expect(notice).toBeVisible();
    expect(notice).toHaveTextContent("Kurnool city ward");
    expect(notice).not.toHaveTextContent("CATCHMENT_DISAMBIGUATION_REQUIRED");
    for (const pin of ["500020", "506001", "520001", "523316", "518001"]) {
      expect(screen.getByRole("button", { name: pin })).toBeVisible();
    }
  });

  it("masks catchment boundary note when hideAmounts is enabled", () => {
    render(
      <CoFounderProposalCard
        {...baseProps}
        hideAmounts={true}
        proposal={{
          proposal_id: "prop-office-1",
          intent: "locate_office",
          title: "Nearby offices",
          summary: "Nearby offices",
          can_approve: false,
          office_locator: {
            pincode: "506001",
            locality: "Warangal",
            district: "Warangal",
            state: "Telangana",
            source: "curated_verified",
            gst_threshold_note: "",
            area_type: "metro",
            area_guidance: "Secret guidance",
            catchment_disambiguation_required: true,
            catchment_boundary_note: "Warangal vs Hanumakonda revenue district differs.",
            jurisdiction_warning_code: "CATCHMENT_DISAMBIGUATION_REQUIRED",
            offices: [],
            documents_to_carry: [],
            counter_script: "",
            official_portals: [],
          },
        }}
      />,
    );

    expect(screen.queryByTestId("catchment-disambiguation-notice")).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("Warangal vs Hanumakonda");
    expect(screen.getByTestId("proposal-card-locate_office")).toHaveClass("cf-private-card");
  });
});

describe("CSRF token preservation during logout", () => {
  it("passes explicit X-CSRF-Token header when provided to apiClient.logout", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(jsonResponse({ logged_out: true }));

    await apiClient.logout("tok-owner", undefined, false, "csrf-logout-token");
    expect(fetchSpy).toHaveBeenCalledOnce();
    const headers = fetchSpy.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(headers["X-CSRF-Token"]).toBe("csrf-logout-token");
  });
});

function SessionProbe() {
  const s = useSession();
  return (
    <div data-testid="session-probe">
      <span data-testid="probe-phase">{s.phase}</span>
      <span data-testid="probe-founder">{s.founderId ?? "none"}</span>
      <span data-testid="probe-token">{s.authToken ?? "none"}</span>
    </div>
  );
}

describe("Cookie-only auth cutover (DATA-04)", () => {
  it("sends credentials: include + X-CSRF-Token + X-Sahayak-Audience and omits Authorization sentinel", async () => {
    setCookieSessionModeForTest(true);
    setActiveCsrfToken("csrf-cookie-mode-1");
    setClientAudienceMode("adult");

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ venture_id: "v-1" }))
      .mockResolvedValueOnce(
        new Response("%PDF-1.4", { status: 200, headers: { "Content-Type": "application/pdf" } }),
      );

    await apiClient.createVentureCase(
      { label: "Cookie venture", entry_mode: "challenge_idea", business_category: "custom" },
      COOKIE_SESSION_SENTINEL,
    );
    const init1 = fetchSpy.mock.calls[0]?.[1];
    expect(init1?.credentials).toBe("include");
    const h1 = init1?.headers as Record<string, string>;
    expect(h1.Authorization).toBeUndefined();
    expect(h1["X-CSRF-Token"]).toBe("csrf-cookie-mode-1");
    expect(h1["X-Sahayak-Audience"]).toBe("adult");

    await apiClient.downloadBusinessPackPdf(COOKIE_SESSION_SENTINEL);
    const init2 = fetchSpy.mock.calls[1]?.[1];
    expect(init2?.credentials).toBe("include");
    const h2 = init2?.headers as Record<string, string>;
    expect(h2.Authorization).toBeUndefined();
    expect(h2["X-Sahayak-Audience"]).toBe("adult");
  });

  it("hydrates from GET /v1/auth/session without writing localStorage token, and skips probe on requireFreshAuth", async () => {
    setCookieSessionModeForTest(true);
    const sessionSpy = vi.spyOn(apiClient, "getAuthSession").mockResolvedValue({
      authenticated: true,
      founder_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      auth_mode: "cookie",
      permission_epoch: 1,
      csrf_token: "csrf-from-session",
    });
    vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("offline"));
    vi.spyOn(apiClient, "getMe").mockRejectedValue(new Error("skip"));

    const { unmount } = render(
      <SessionProvider initialLanguage="en" requireFreshAuth={false}>
        <SessionProbe />
      </SessionProvider>,
    );
    await waitFor(() => expect(sessionSpy).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(screen.getByTestId("probe-phase")).toHaveTextContent("authenticated"),
    );
    expect(screen.getByTestId("probe-founder")).toHaveTextContent(
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    expect(screen.getByTestId("probe-token")).toHaveTextContent(COOKIE_SESSION_SENTINEL);
    expect(window.localStorage.getItem("sahayak_auth_token")).toBeNull();
    unmount();

    sessionSpy.mockClear();
    render(
      <SessionProvider initialLanguage="en" requireFreshAuth={true}>
        <SessionProbe />
      </SessionProvider>,
    );
    await Promise.resolve();
    expect(sessionSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("probe-phase")).toHaveTextContent("guest");
  });
});

describe("OwnerVentureCasesPanel (live contract wiring)", () => {
  it("creates case with Romanized input, adds & withdraws quote, builds DecisionReceiptV1 with zero raw enums", async () => {
    const ventureId = "11111111-1111-4111-8111-111111111111";
    const quoteId = "22222222-2222-4222-8222-222222222222";
    const caseObj = {
      id: "33333333-3333-4333-8333-333333333333",
      venture_id: ventureId,
      label: "Bag repair",
      entry_mode: "challenge_idea" as const,
      business_category: "custom",
      status: "active" as const,
      case_revision: 1,
      work_place: "Kurnool",
      sell_place: "Vijayawada",
      channel: "market",
      authored_text: "nenu Kurnool lo bag repair chestanu, Vijayawada lo ammutanu",
      confirmed_facts: {
        founder_skill: "Leather stitching",
        buyer_observation: "3 shops asked last week",
      },
      withdrawn_dependencies: [],
      created_at: "2026-12-27T00:00:00Z",
      updated_at: "2026-12-27T00:00:00Z",
    };
    const quoteObj = {
      id: quoteId,
      venture_id: ventureId,
      quote_code: "q-test1",
      label: "Zippers pack",
      amount_paise: 252000,
      required: true,
      status: "active" as const,
      effective_status: "active" as const,
      issued_on: "2026-12-27",
      created_at: "2026-12-27T00:00:00Z",
    };

    const listSpy = vi.spyOn(apiClient, "listVentureCases").mockResolvedValue({ cases: [] });
    const createSpy = vi.spyOn(apiClient, "createVentureCase").mockResolvedValue(caseObj);
    vi.spyOn(apiClient, "listVentureQuotes").mockResolvedValue({ quotes: [] });
    const addQuoteSpy = vi.spyOn(apiClient, "createVentureQuote").mockResolvedValue(quoteObj);
    const withdrawSpy = vi
      .spyOn(apiClient, "withdrawVentureQuote")
      .mockResolvedValue({ ...quoteObj, status: "withdrawn", effective_status: "withdrawn" });
    vi.spyOn(apiClient, "getVentureCase").mockResolvedValue({ ...caseObj, case_revision: 2 });
    vi.spyOn(apiClient, "buildVentureDecisionReceipt").mockResolvedValue({
      saved: false,
      dependency_pin: {
        case_revision: 1,
        active_quote_ids: ["q-test1"],
        withdrawn_or_expired_quote_ids: [],
        evaluated_rule_codes: [],
        as_of: "2026-12-27",
      },
      quote_line_keys: {},
      receipt: {
        schema_version: "decision_receipt.v1",
        verdict: "needs_more_facts",
        summary: "Confirm current buyer willingness before spending.",
        confirmed_facts: [
          { key: "skill", label: "Skill", value: "Leather stitching", source: "founder_stated" },
        ],
        missing_facts: [
          { key: "price", label: undefined as never, question: "What price will buyers pay?", why_it_matters: "Sets margin" } as never,
        ],
        assumptions_labeled_as_examples: [],
        calculations: [
          { label: "Zippers pack quote", amount_paise: 252000, display_value: "₹2,520", engine_source: "blueprint_cash" },
        ],
        risks_and_constraints: ["No verified local market price yet."],
        evidence_citations: [
          {
            rule_or_source_code: "LOCAL_LEAD",
            title: "Local market directory lead",
            source_url: "https://example.org",
            provenance_verified: false,
            status: "unverified_lead",
          },
        ],
        cheapest_safe_next_step: "Ask 3 nearby shops before buying stock.",
        approval_required: true,
        language_code: "en",
      },
    });

    const { rerender } = render(
      <OwnerVentureCasesPanel locale="en" token="tok-owner" hideAmounts={false} />,
    );
    await waitFor(() => expect(listSpy).toHaveBeenCalledOnce());

    fireEvent.change(screen.getByTestId("venture-case-label-input"), {
      target: { value: "Bag repair" },
    });
    fireEvent.change(screen.getByTestId("venture-case-work-place-input"), {
      target: { value: "Kurnool" },
    });
    fireEvent.change(screen.getByTestId("venture-case-sell-place-input"), {
      target: { value: "Vijayawada" },
    });
    fireEvent.change(screen.getByTestId("venture-case-authored-input"), {
      target: { value: "nenu Kurnool lo bag repair chestanu, Vijayawada lo ammutanu" },
    });
    fireEvent.change(screen.getByTestId("venture-case-skill-input"), {
      target: { value: "Leather stitching" },
    });
    fireEvent.change(screen.getByTestId("venture-case-buyer-input"), {
      target: { value: "3 shops asked last week" },
    });
    fireEvent.click(screen.getByTestId("venture-case-create-btn"));

    await waitFor(() => expect(createSpy).toHaveBeenCalledOnce());
    expect(screen.getByTestId("venture-case-authored-text")).toHaveTextContent(
      "nenu Kurnool lo bag repair chestanu, Vijayawada lo ammutanu",
    );
    expect(screen.getByTestId("venture-preserved-facts")).toHaveTextContent("Leather stitching");

    // Add quote (exact paise)
    fireEvent.change(screen.getByTestId("venture-quote-label-input"), {
      target: { value: "Zippers pack" },
    });
    fireEvent.change(screen.getByTestId("venture-quote-amount-input"), {
      target: { value: "2520" },
    });
    fireEvent.click(screen.getByTestId("venture-quote-add-btn"));
    await waitFor(() => expect(addQuoteSpy).toHaveBeenCalledOnce());
    expect(addQuoteSpy.mock.calls[0]?.[1].amount_paise).toBe(252000);

    // Build DecisionReceiptV1
    fireEvent.click(screen.getByTestId("venture-build-receipt-btn"));
    const receiptEl = await screen.findByTestId("venture-decision-receipt");
    expect(receiptEl).toHaveAttribute("data-verdict", "needs_more_facts");
    expect(receiptEl).toHaveTextContent("More facts needed");
    expect(receiptEl).toHaveTextContent("Not verified. Check with the official office or website before spending.");
    expect(receiptEl.textContent).not.toMatch(RAW_ENUM_RE);

    // Withdraw quote -> marks receipt stale while keeping preserved facts
    fireEvent.click(screen.getByTestId("venture-quote-withdraw-q-test1"));
    await waitFor(() => expect(withdrawSpy).toHaveBeenCalledOnce());
    expect(screen.getByTestId("venture-receipt-stale")).toBeVisible();
    expect(screen.getByTestId("venture-preserved-facts")).toHaveTextContent("Leather stitching");

    // Hide amounts clears panel immediately
    rerender(<OwnerVentureCasesPanel locale="en" token="tok-owner" hideAmounts={true} />);
    expect(screen.getByTestId("venture-cases-panel-hidden")).toBeVisible();
    expect(screen.queryByTestId("venture-decision-receipt")).not.toBeInTheDocument();
  });
});

describe("PreferencesScreen DPDP export & erasure", () => {
  const basePrefs = {
    t: getTranslations("en"),
    language: "en" as const,
    authToken: "tok-owner",
    hasPin: false,
    locked: false,
    theme: "light" as const,
    silentMode: false,
    slowVoice: false,
    inactivityTimeoutSec: 300,
    practiceMode: false,
    pendingSyncCount: 0,
    consents: [],
    onSetTheme: vi.fn(),
    onToggleSilentMode: vi.fn(),
    onSetSlowVoice: vi.fn(),
    onToggleHideAmounts: vi.fn(),
    onToggleLock: vi.fn(),
    onTogglePracticeMode: vi.fn(),
    onPinUpdated: vi.fn(),
    onTimeoutUpdated: vi.fn(),
    onRefreshConsents: vi.fn(),
    onOpenAuth: vi.fn(),
    onBack: vi.fn(),
  };

  it("blocks DPDP export while hideAmounts is true", () => {
    render(<PreferencesScreen {...basePrefs} hideAmounts={true} onLogoutPurged={vi.fn()} />);
    expect(screen.getByTestId("dpdp-export-btn")).toBeDisabled();
    expect(screen.getByTestId("dpdp-export-hidden-notice")).toBeVisible();
  });

  it("requires password + explicit confirmation checkbox and calls onLogoutPurged after erasure", async () => {
    const onLogoutPurged = vi.fn().mockResolvedValue(undefined);
    const eraseSpy = vi.spyOn(apiClient, "eraseFounderAccount").mockResolvedValue({
      erased: true,
      erased_at: "2026-12-27T00:00:00Z",
      founder_id: "11111111-1111-4111-8111-111111111111",
      anonymized_orders_count: 0,
      anonymized_ventures_count: 1,
      append_only_ledger_retained: true,
      sessions_revoked: 1,
    });

    render(<PreferencesScreen {...basePrefs} hideAmounts={false} onLogoutPurged={onLogoutPurged} />);
    fireEvent.click(screen.getByTestId("dpdp-erase-toggle"));
    const submitBtn = screen.getByTestId("dpdp-erase-submit");
    expect(submitBtn).toBeDisabled();

    fireEvent.change(screen.getByTestId("dpdp-erase-password"), {
      target: { value: "MySecretPass123!" },
    });
    expect(submitBtn).toBeDisabled();

    fireEvent.click(screen.getByTestId("dpdp-erase-confirm"));
    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);

    await waitFor(() => expect(eraseSpy).toHaveBeenCalledOnce());
    expect(eraseSpy.mock.calls[0]?.[0]).toEqual({
      password: "MySecretPass123!",
      confirm_erasure: true,
    });
    await waitFor(() => expect(onLogoutPurged).toHaveBeenCalledOnce());
  });
});
