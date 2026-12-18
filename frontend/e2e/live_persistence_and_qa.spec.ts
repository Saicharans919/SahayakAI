import { expect, test } from "@playwright/test";

test.describe("Live Persistence, /qa Inspector, 5-Language Switcher & A21 Domain Routing", () => {
  test("strictly blocks /qa when bootstrap.qa_enabled is false", async ({ page }) => {
    await page.route("**/v1/config/bootstrap", async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          app_env: "production",
          qa_enabled: false,
          slices: {},
          domains_enabled: {},
          domain_packs: [],
          supported_languages: [],
          arena_catalog: { asr: [], llm: [], tts: [], vlm: [] },
          active_models: {},
        },
      });
    });

    await page.goto("/qa");
    await expect(page.getByTestId("qa-inspector-view")).toHaveCount(0);
  });

  test("1-click /qa persona reset, Model Arena headers, page.reload() persistence, and zero FSSAI for Anitha", async ({
    page,
    request,
  }) => {
    test.skip(
      process.env.RUN_MUTATING_QA_E2E !== "1",
      "Set RUN_MUTATING_QA_E2E=1 to run mutating persona-reset E2E.",
    );
    const apiBase = process.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";
    let backendReachable = false;
    try {
      const h = await request.get(`${apiBase}/health`);
      backendReachable = h.ok();
    } catch {
      backendReachable = false;
    }
    test.skip(!backendReachable, "Live backend + Postgres required for persistence E2E.");

    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/qa");
    await expect(page.getByTestId("qa-inspector-view")).toBeVisible();

    // 1. Switch Model Arena ASR dropdown and 1-click reset Anitha (Home Tailoring, kn-IN)
    await page.getByTestId("qa-select-asrModel").selectOption("sarvam:saaras-v4-codemix");
    await page.getByTestId("qa-reset-anitha").click();
    await expect(page.getByTestId("qa-status-banner")).toContainText("Anitha");

    // 2. Return to app, verify Anitha's persisted domain & language survive page.reload()
    await page.getByRole("button", { name: "Back to App" }).click();
    await expect(page.getByTestId("active-session-badge")).toContainText("tailoring");

    await page.reload();
    await expect(page.getByTestId("active-session-badge")).toContainText("tailoring");

    // 3. Open F01, adjust Capital Firewall & save, then reload and verify persistence
    await page.getByTestId("simple-card-f01").locator("button").first().click();
    await expect(page.getByTestId("fw-business-limit")).toContainText("₹6,000");
    await page.getByTestId("confirm-onboarding-btn").click();
    await expect(page.getByTestId("f01-sync-notice")).toBeVisible();

    await page.reload();
    await page.getByTestId("simple-card-f01").locator("button").first().click();
    await expect(page.getByTestId("fw-business-limit")).toContainText("₹6,000");
    await page.getByTestId("back-home-btn").click();

    // 4. A21: Verify Anitha (Tailoring) never gets FSSAI in F05
    await page.getByTestId("simple-card-f05").locator("button").first().click();
    await expect(page.getByTestId("scheme-PM_VISHWAKARMA_2023")).toBeVisible();
    await expect(page.getByTestId("scheme-FSSAI_REG_2026")).toHaveCount(0);
    await page.getByTestId("back-home-btn").click();

    // 5. Verify F04 Udhaar tracker loads live seeded balance for Anitha (₹700)
    await page.getByTestId("simple-card-f04").locator("button").first().click();
    await expect(page.getByTestId("udhaar-total-due")).toContainText("₹700");

    // 6. Check 5-language selector & zero horizontal overflow
    await page.getByTestId("lang-select").selectOption("hi");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
});
