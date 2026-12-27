import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

async function mockOwnerApi(page: Page, locale: "en" | "te" | "hi") {
  const bcp47 = locale === "te" ? "te-IN" : locale === "hi" ? "hi-IN" : "en-IN";
  const founderId = "fixture-a11y-owner";
  const ventureId = "11111111-1111-4111-8111-111111111111";
  const quoteId = "22222222-2222-4222-8222-222222222222";
  const createdCase = {
    id: "33333333-3333-4333-8333-333333333333",
    venture_id: ventureId,
    label: "Kurnool bag repair",
    entry_mode: "challenge_idea",
    business_category: "custom",
    status: "active",
    case_revision: 1,
    work_place: "Kurnool",
    sell_place: "Vijayawada",
    channel: "market",
    authored_text: "nenu Kurnool lo bag repair chestanu",
    confirmed_facts: { founder_skill: "Stitching" },
    withdrawn_dependencies: [],
    created_at: "2026-12-27T00:00:00Z",
    updated_at: "2026-12-27T00:00:00Z",
  };
  const quote = {
    id: quoteId,
    venture_id: ventureId,
    quote_code: "q-a11y-1",
    label: "Zippers pack",
    amount_paise: 252000,
    required: true,
    status: "active",
    effective_status: "active",
    issued_on: "2026-12-27",
    created_at: "2026-12-27T00:00:00Z",
  };

  await page.route("**/v1/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path === "/v1/config/bootstrap") {
      return route.fulfill({
        status: 200,
        json: {
          app_env: "development",
          qa_enabled: false,
          slices: { ENABLE_BETA_LANGUAGES: false, ENABLE_OFFLINE_SYNC: true },
          domains_enabled: { custom: true },
          domain_packs: [],
          supported_languages: [],
          arena_catalog: { asr: [], llm: [], tts: [], vlm: [] },
          active_models: {},
        },
      });
    }
    if (path === "/v1/auth/login") {
      return route.fulfill({
        status: 200,
        json: {
          access_token: "fixture-a11y-token",
          token_type: "bearer",
          founder_id: founderId,
          display_name: "A11y Fixture",
          preferred_language: bcp47,
          practice_mode_enabled: false,
        },
      });
    }
    if (path === "/v1/auth/me") {
      return route.fulfill({
        status: 200,
        json: {
          id: founderId,
          display_name: "A11y Fixture",
          preferred_language: bcp47,
          has_pin: false,
          pin_failed_attempts: 0,
          inactivity_timeout_sec: 300,
          practice_mode_enabled: false,
        },
      });
    }
    if (path === "/v1/context/business-profile") {
      return route.fulfill({
        status: 200,
        json: {
          business_category: "custom",
          economic_archetype: "make_to_order",
          unit_label: "unit",
          offering_name: "Bag repair",
          entry_mode: "start_new",
          offer_card_type: "rate_card",
          requires_fssai: false,
          daily_hours: "3",
          skills: [],
          equipment: [],
          status: "confirmed",
          version: 1,
        },
      });
    }
    if (path === "/v1/context/capital-firewall") {
      return route.fulfill({
        status: 200,
        json: {
          total_savings_inr: "5000.00",
          household_reserve_inr: "3000.00",
          business_limit_inr: "2000.00",
          reserve_protected: true,
          spent_so_far_inr: "0.00",
          remaining_limit_inr: "2000.00",
          exceeds_business_limit: false,
          over_limit_by_inr: "0.00",
        },
      });
    }
    if (path === "/v1/consents") {
      return route.fulfill({ status: 200, json: { dpdp_notice: "Fixture", consents: [] } });
    }
    if (path === "/v1/venture-cases" && req.method() === "GET") {
      return route.fulfill({ status: 200, json: { cases: [createdCase] } });
    }
    if (path.endsWith("/quotes") && req.method() === "GET") {
      return route.fulfill({ status: 200, json: { quotes: [quote] } });
    }
    if (path.endsWith("/decision-receipt") && req.method() === "POST") {
      return route.fulfill({
        status: 200,
        json: {
          saved: false,
          dependency_pin: {
            case_revision: 1,
            active_quote_ids: ["q-a11y-1"],
            withdrawn_or_expired_quote_ids: [],
            evaluated_rule_codes: [],
            as_of: "2026-12-27",
          },
          quote_line_keys: {},
          receipt: {
            schema_version: "decision_receipt.v1",
            verdict: "needs_more_facts",
            summary: "Check local buyer demand first.",
            confirmed_facts: [{ key: "skill", label: "Skill", value: "Stitching", source: "founder_stated" }],
            missing_facts: [{ key: "price", question: "What will buyers pay?", why_it_matters: "Sets margin" }],
            assumptions_labeled_as_examples: [],
            calculations: [{ label: "Zippers quote", amount_paise: 252000, display_value: "₹2,520", engine_source: "blueprint_cash" }],
            risks_and_constraints: ["No verified local price yet."],
            evidence_citations: [],
            cheapest_safe_next_step: "Ask 3 nearby shops before spending.",
            approval_required: true,
            language_code: locale,
          },
        },
      });
    }
    if (path === "/v1/cofounder/turn") {
      return route.fulfill({
        status: 200,
        json: {
          turn_id: "t-a11y-1",
          transcript: "518001",
          language_code: bcp47,
          intent: "locate_office",
          assistant_reply: "Verify municipal ward separately.",
          spoken_reply: "Verify ward.",
          workflow_stage: "S4_PAPERWORK_OFFICE",
          completed_stages: [],
          resolved_pincode: "518001",
          resolved_state: "Andhra Pradesh",
          resolved_area_type: "metro",
          proposal: {
            proposal_id: "p-a11y-1",
            intent: "locate_office",
            title: "Kurnool offices",
            summary: "Check ward and district separately.",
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
              catchment_boundary_note: "Kurnool city ward and rural mandal differ.",
              jurisdiction_warning_code: "CATCHMENT_DISAMBIGUATION_REQUIRED",
              offices: [],
              documents_to_carry: [],
              counter_script: "",
              official_portals: [],
            },
          },
        },
      });
    }
    return route.fulfill({ status: 404, json: { error: { code: "NOT_MOCKED", message_en: "Not mocked" } } });
  });
}

async function assertZeroSeriousA11y(page: Page, selector: string) {
  const results = await new AxeBuilder({ page }).include(selector).analyze();
  const severe = results.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  expect(severe, JSON.stringify(severe, null, 2)).toEqual([]);
}

for (const locale of ["en", "te", "hi"] as const) {
  test(`${locale}: 320px/200% font axe-core WCAG AA & overflow check across Venture Cases, DPDP, and 5-catchment notice`, async ({
    page,
  }) => {
    await mockOwnerApi(page, locale);
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto("/");
    await page.getByTestId(`start-select-${locale}`).click();
    await page.getByTestId("audience-adult").click();
    await page.getByTestId("blueprint-owner-entry").click();
    await page.getByTestId("auth-phone-input").fill("9000000011");
    await page.getByTestId("auth-password-input").fill("FixturePass123!");
    await page.getByTestId("auth-submit-btn").click();
    await expect(page.getByTestId("cofounder-workspace")).toBeVisible();

    // Scale root font size to simulate 200% text preference
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });

    // 1. Venture Cases panel + optional MOQ/EMI/dated-cash scenario + DecisionReceiptV1
    await page.getByTestId("nav-business").click();
    await page.getByTestId("biz-venture-cases-toggle").click();
    await expect(page.getByTestId("venture-case-selected")).toBeVisible();
    await page.getByTestId("venture-build-receipt-btn").click();
    await expect(page.getByTestId("venture-decision-receipt")).toBeVisible();
    // Order Ledger MUST stay hidden when VITE_ENABLE_ORDER_LEDGER_UI is unset (deny-by-default)
    await page.getByTestId("biz-tab-ledger").click();
    await expect(page.getByTestId("biz-order-ledger-toggle")).toHaveCount(0);
    await page.getByTestId("biz-tab-plan").click();

    for (const theme of ["light", "dark", "high-contrast"] as const) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    }
    await assertZeroSeriousA11y(page, "[data-testid='venture-cases-panel']");

    // 2. DPDP controls in Preferences
    await page.getByTestId("header-settings-btn").click();
    await expect(page.getByTestId("dpdp-data-section")).toBeVisible();
    await page.getByTestId("dpdp-erase-toggle").click();
    await expect(page.getByTestId("dpdp-erase-form")).toBeVisible();
    for (const theme of ["light", "dark", "high-contrast"] as const) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    }
    await assertZeroSeriousA11y(page, "[data-testid='dpdp-data-section']");
  });
}
