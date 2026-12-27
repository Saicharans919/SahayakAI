import { expect, test } from "@playwright/test";

// Live integrated E2E against real FastAPI (127.0.0.1:8000) + PostgreSQL 16.
// Gated behind RUN_LIVE_INTEGRATED_E2E=1 so standard offline/mock CI stays 100% isolated.
declare const process: { env: Record<string, string | undefined> };

const LIVE_ENABLED = process.env.RUN_LIVE_INTEGRATED_E2E === "1";
const API_BASE = process.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

test.use({ serviceWorkers: "block" });

test.describe("Blueprint-v3 live integrated E2E (Frontend + FastAPI + Postgres 16)", () => {
  test.skip(!LIVE_ENABLED, "Set RUN_LIVE_INTEGRATED_E2E=1 to execute against live backend + Postgres.");

  test("server audience gate fails closed for child/unknown and guest bridge stays offline", async ({
    page,
    request,
  }) => {
    // 1. Direct server fail-closed checks
    for (const audience of ["child", "unknown"]) {
      const respReceipt = await request.post(`${API_BASE}/v1/decisions/receipt`, {
        headers: { "X-Sahayak-Audience": audience },
        data: { language_code: "en", entry_mode: "challenge_idea" },
      });
      expect(respReceipt.status()).toBe(403);
      expect((await respReceipt.json()).error?.code).toBe("AUDIENCE_RESTRICTED");

      const respBridge = await request.post(`${API_BASE}/v1/decisions/rehearsal-bridge`, {
        headers: { "X-Sahayak-Audience": audience },
        data: { language_code: "en", entry_mode: "existing_operator", audience_mode: audience },
      });
      expect(respBridge.status()).toBe(403);

      const respEstimate = await request.post(`${API_BASE}/v1/finance/scenario-estimate`, {
        headers: { "X-Sahayak-Audience": audience },
        data: {},
      });
      expect(respEstimate.status()).toBe(403);

      const respCases = await request.get(`${API_BASE}/v1/venture-cases`, {
        headers: { "X-Sahayak-Audience": audience },
      });
      // Auth dependency executes before handler-level audience gate (fail-closed 401/403).
      expect(respCases.status()).toBe(401);
    }

    // 2. Guest LanguageStart shows only TE/HI/EN (beta inactive) & opens offline bridge
    await page.goto("/");
    await expect(page.getByTestId("start-select-te")).toBeVisible();
    await expect(page.getByTestId("start-select-hi")).toBeVisible();
    await expect(page.getByTestId("start-select-en")).toBeVisible();
    await expect(page.getByTestId("start-select-kn")).toHaveCount(0);
    await expect(page.getByTestId("start-select-ta")).toHaveCount(0);
    await expect(page.getByTestId("start-select-ml")).toHaveCount(0);

    await page.getByTestId("start-select-en").click();
    await page.getByTestId("audience-adult").click();
    await expect(page.getByTestId("local-founder-route")).toBeVisible();
  });

  test("disposable owner completes all 3 journeys, quote withdrawal, MOQ/dated-cash math, 5-catchment PIN & DPDP erase", async ({
    page,
    request,
  }) => {
    const uniqueDigits = String(Date.now()).slice(-8);
    const phone = `98${uniqueDigits}`;
    const password = `TestPass!${uniqueDigits}`;

    // Verify Kurnool tile MOQ (12 boxes) & Dairy day-3 cash shortfall directly via live backend
    const scenarioResp = await request.post(`${API_BASE}/v1/finance/scenario-estimate`, {
      headers: { "X-Sahayak-Audience": "adult" },
      data: {
        moq_purchase: {
          required_quantity: "22",
          required_unit: "m2",
          coverage_per_pack: "2",
          pack_unit: "m2",
          price_per_pack_paise: 20000,
          moq_packs: 12,
          pack_increment: 1,
          available_cash_paise: 200000,
        },
        dated_cash: {
          opening_cash_paise: 60000,
          events: [
            { day_index: 1, label: "Feed", kind: "outflow", amount_paise: 30000, sequence: 0 },
            { day_index: 2, label: "Feed", kind: "outflow", amount_paise: 30000, sequence: 0 },
            { day_index: 3, label: "Feed", kind: "outflow", amount_paise: 30000, sequence: 0 },
            { day_index: 4, label: "Buyer", kind: "inflow", amount_paise: 100000, sequence: 0 },
          ],
          outflows_before_inflows: true,
        },
      },
    });
    expect(scenarioResp.status()).toBe(200);
    const scenarioBody = await scenarioResp.json();
    expect(scenarioBody.saved).toBe(false);
    expect(scenarioBody.moq_purchase.packs_to_order).toBe(12);
    expect(scenarioBody.moq_purchase.total_cost_paise).toBe(240000);
    expect(scenarioBody.dated_cash.first_shortfall_day).toBe(3);
    expect(scenarioBody.dated_cash.first_shortfall_paise).toBe(30000);

    // Verify returning operator no-write rehearsal bridge returns keep_running
    const bridgeResp = await request.post(`${API_BASE}/v1/decisions/rehearsal-bridge`, {
      headers: { "X-Sahayak-Audience": "adult" },
      data: {
        language_code: "en",
        entry_mode: "existing_operator",
        audience_mode: "adult",
        offer_label: "Existing kirana route",
        handover_status: "handed_over",
        payment_status: "paid",
        founder_choice: "keep_running",
      },
    });
    expect(bridgeResp.status()).toBe(200);
    const bridgeBody = await bridgeResp.json();
    expect(bridgeBody.saved).toBe(false);
    expect(bridgeBody.is_journal_record).toBe(false);
    expect(bridgeBody.outcome).toBe("keep_running");

    // Verify 5-catchment PIN disambiguation from live backend
    const pinResp = await request.post(`${API_BASE}/v1/cofounder/turn`, {
      headers: { "X-Sahayak-Audience": "adult" },
      data: {
        message: "Find nearest office for PIN 518001",
        language_code: "en-IN",
      },
    });
    expect(pinResp.status()).toBe(200);
    const pinBody = await pinResp.json();
    expect(pinBody.proposal?.office_locator?.catchment_disambiguation_required).toBe(true);

    // UI E2E: Register fresh disposable founder -> Venture Cases -> Quote -> Withdraw -> Decision Receipt -> DPDP Erase
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await page.getByTestId("start-select-en").click();
    await page.getByTestId("audience-adult").click();
    await page.getByTestId("blueprint-owner-entry").click();
    await expect(page.getByTestId("auth-screen")).toBeVisible();

    await page.getByTestId("auth-tab-register").click();
    await page.getByTestId("auth-name-input").fill("Live QA Founder");
    await page.getByTestId("auth-phone-input").fill(phone);
    await page.getByTestId("auth-password-input").fill(password);
    await page.getByTestId("auth-submit-btn").click();
    await expect(page.getByTestId("cofounder-workspace")).toBeVisible();

    // Navigate to My Business -> Plan -> Venture cases panel
    await page.getByTestId("nav-business").click();
    await page.getByTestId("biz-venture-cases-toggle").click();
    await expect(page.getByTestId("venture-cases-panel")).toBeVisible();

    // Journey 1: Challenge idea with Romanized mixed-script & separate work/sell districts
    await page.getByTestId("venture-mode-challenge_idea").click();
    await page.getByTestId("venture-case-label-input").fill("Kurnool bag repair");
    await page.getByTestId("venture-case-work-place-input").fill("Kurnool");
    await page.getByTestId("venture-case-sell-place-input").fill("Vijayawada");
    await page
      .getByTestId("venture-case-authored-input")
      .fill("nenu Kurnool lo bag repair chestanu, Vijayawada lo ammutanu");
    await page.getByTestId("venture-case-skill-input").fill("Heavy stitching");
    await page.getByTestId("venture-case-buyer-input").fill("2 shops inquired");
    await page.getByTestId("venture-case-create-btn").click();
    await expect(page.getByTestId("venture-case-authored-text")).toContainText("Kurnool lo bag repair");

    // Add quote (₹2,520) -> build receipt -> withdraw quote -> verify preserved skill/note
    await page.getByTestId("venture-quote-label-input").fill("Synthetic zip pack");
    await page.getByTestId("venture-quote-amount-input").fill("2520");
    await page.getByTestId("venture-quote-add-btn").click();
    await expect(page.locator("[data-testid^='venture-quote-row-']")).toHaveCount(1);

    await page.getByTestId("venture-build-receipt-btn").click();
    await expect(page.getByTestId("venture-decision-receipt")).toBeVisible();

    await page.locator("[data-testid^='venture-quote-withdraw-']").first().click();
    await expect(page.getByTestId("venture-receipt-stale")).toBeVisible();
    await expect(page.getByTestId("venture-preserved-facts")).toContainText("Heavy stitching");

    // Journey 2: Discover using a skill
    await page.getByTestId("venture-mode-discover_skill").click();
    await page.getByTestId("venture-case-label-input").fill("Tailoring discovery");
    await page.getByTestId("venture-case-skill-input").fill("Alterations");
    await page.getByTestId("venture-case-create-btn").click();
    await page.getByTestId("venture-build-receipt-btn").click();
    await expect(page.getByTestId("venture-decision-receipt")).toBeVisible();

    // Journey 3: Returning operator
    await page.getByTestId("venture-mode-existing_operator").click();
    await page.getByTestId("venture-case-label-input").fill("Dairy daily check");
    await page.getByTestId("venture-case-create-btn").click();
    await page.getByTestId("venture-build-receipt-btn").click();
    await expect(page.getByTestId("venture-decision-receipt")).toBeVisible();

    // DPDP Erase disposable account so zero test residue remains in Postgres
    await page.getByTestId("header-settings-btn").click();
    await expect(page.getByTestId("dpdp-data-section")).toBeVisible();
    await page.getByTestId("dpdp-erase-toggle").click();
    await page.getByTestId("dpdp-erase-password").fill(password);
    await page.getByTestId("dpdp-erase-confirm").click();
    await page.getByTestId("dpdp-erase-submit").click();

    // Verify erased account cannot log back in
    await expect
      .poll(async () => {
        const loginCheck = await request.post(`${API_BASE}/v1/auth/login`, {
          data: { phone, password },
        });
        return loginCheck.status();
      })
      .toBe(401);
  });
});
