import { expect, test, type Page } from "@playwright/test";

// This spec is executed by Playwright's Node runner; the frontend has no direct @types/node dependency.
declare const process: { env: Record<string, string | undefined> };

test.use({ serviceWorkers: "block" });

async function openOwner(page: Page) {
  await expect(page.getByTestId("language-start-screen")).toBeVisible();
  await page.getByTestId("start-select-en").click();
  await page.getByTestId("audience-adult").click();
  await expect(page.getByTestId("local-founder-mode-critique")).toBeVisible();
  await page.getByTestId("blueprint-owner-entry").click();
  await expect(page.getByTestId("auth-screen")).toBeVisible();
}

async function signIn(page: Page, phone: string, password: string) {
  await page.getByTestId("auth-phone-input").fill(phone);
  await page.getByTestId("auth-password-input").fill(password);
  await page.getByTestId("auth-submit-btn").click();
  await expect(page.getByTestId("cofounder-workspace")).toBeVisible();
}

test.describe("QA isolation and owner record access", () => {
  test("direct /qa cannot hydrate any account, even after navigating through audience; disabled QA stays hidden for a synthetic owner", async ({ page, context }) => {
    const paths: string[] = [], errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const owner = "fixture-tailoring-owner", token = "fixture-owner-token";
    await context.route("**/v1/**", async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      paths.push(req.method() + " " + path);
      if (path === "/v1/config/bootstrap") return route.fulfill({ status: 200, json: {
        app_env: "production", qa_enabled: false, slices: { ENABLE_BETA_LANGUAGES: false },
        domains_enabled: { tailoring: true }, domain_packs: [], supported_languages: [],
        arena_catalog: { asr: [], llm: [], tts: [], vlm: [] }, active_models: {},
      } });
      if (path === "/v1/auth/login" && req.method() === "POST") return route.fulfill({ status: 200, json: {
        access_token: token, token_type: "bearer", founder_id: owner, display_name: "Fictional tailoring owner",
        preferred_language: "en-IN", practice_mode_enabled: false,
      } });
      if (path === "/v1/auth/me") return route.fulfill({ status: 200, json: {
        id: owner, phone_e164: "+919000000002", display_name: "Fictional tailoring owner", preferred_language: "en-IN",
        has_pin: false, pin_failed_attempts: 0, inactivity_timeout_sec: 300, practice_mode_enabled: false,
      } });
      if (path === "/v1/context/business-profile") return route.fulfill({ status: 200, json: {
        business_category: "tailoring", economic_archetype: "make_to_order", unit_label: "repair",
        offering_name: "Fictional tailoring service", entry_mode: "already_running", offer_card_type: "rate",
        requires_fssai: false, daily_hours: "3", skills: [], equipment: [], status: "confirmed", version: 1,
      } });
      if (path === "/v1/context/capital-firewall") return route.fulfill({ status: 200, json: {
        total_savings_inr: "100.00", household_reserve_inr: "50.00", business_limit_inr: "50.00",
        reserve_protected: true, spent_so_far_inr: "0.00", remaining_limit_inr: "50.00",
        exceeds_business_limit: false, over_limit_by_inr: "0.00",
      } });
      if (path === "/v1/consents") return route.fulfill({ status: 200, json: { dpdp_notice: "Fixture only", consents: [] } });
      // Never forwards an unrecognized path to a real backend.
      return route.fulfill({ status: 404, json: { error: { code: "FIXTURE_UNAVAILABLE", message_en: "Not available in this fixture" } } });
    });
    await context.addInitScript(() => {
      if (!localStorage.getItem("sahayak_auth_token"))
        localStorage.setItem("sahayak_auth_token", "untrusted-earlier-owner-token");
    });
    await page.goto("/qa");
    await expect(page.getByTestId("language-start-screen")).toBeVisible();
    await expect(page.getByTestId("qa-inspector-view")).toHaveCount(0);
    expect(paths).toEqual([]);
    await openOwner(page);
    await expect(page.getByTestId("demo-signin-bar")).toHaveCount(0);
    await expect(page.getByTestId("qa-inspector-view")).toHaveCount(0);
    expect(paths.some(path => path.includes("/v1/auth/me"))).toBe(false);
    await signIn(page, "9000000002", "FixtureOnlyPassword123!");
    expect(paths).toContain("POST /v1/auth/login");
    expect(paths).toContain("GET /v1/config/bootstrap");
    await expect(page.getByTestId("qa-inspector-view")).toHaveCount(0);
    await expect(page.getByTestId("qa-reset-anitha")).toHaveCount(0);
    expect(paths.some(path => path.includes("/v1/qa/"))).toBe(false);

    const requestCount = paths.length;
    await page.reload();
    await expect(page.getByTestId("language-start-screen")).toBeVisible();
    await expect(page.getByTestId("cofounder-workspace")).toHaveCount(0);
    await expect(page.getByTestId("qa-inspector-view")).toHaveCount(0);
    expect(paths).toHaveLength(requestCount);
    expect(errors).toEqual([]);
  });

  // The old unauthenticated persona-reset flow and token restoration are no
  // longer product behavior. Keep genuine backend/DB readback coverage behind
  // an explicit new opt-in and a DISPOSABLE tailoring fixture account. This
  // test does not reset personas, save a profile, or post an operational write.
  test("live disposable tailoring fixture: explicit reauthentication on reload preserves server-owned records", async ({ page, request }) => {
    const phone = process.env.QA_E2E_TAILORING_PHONE;
    const password = process.env.QA_E2E_TAILORING_PASSWORD;
    test.skip(process.env.RUN_LIVE_OWNER_READ_E2E !== "1" || !phone || !password,
      "Explicit disposable backend/DB owner-read E2E opt-in and fixture credentials required.");
    const apiBase = process.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";
    let reachable = false;
    try { reachable = (await request.get(apiBase + "/health")).ok(); } catch { /* backend is optional */ }
    test.skip(!reachable, "Live disposable backend and Postgres required.");
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await openOwner(page);
    const profile = page.waitForResponse(response => response.url().endsWith("/v1/context/business-profile") && response.ok());
    await signIn(page, phone!, password!);
    expect((await (await profile).json()).business_category).toBe("tailoring");
    await page.getByTestId("nav-business").click();
    await page.getByTestId("biz-tab-ledger").click();
    const due = page.getByTestId("udhaar-total-due");
    await expect(due).toBeVisible();
    const amountBefore = await due.innerText();
    await page.reload();
    await openOwner(page);
    await signIn(page, phone!, password!);
    await page.getByTestId("nav-business").click();
    await page.getByTestId("biz-tab-ledger").click();
    await expect(due).toHaveText(amountBefore);
    await page.getByTestId("biz-tab-schemes").click();
    await expect(page.getByTestId("f05-scheme-not-checked")).toBeVisible();
    await expect(page.getByTestId("scheme-FSSAI_REG_2026")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  });
});
