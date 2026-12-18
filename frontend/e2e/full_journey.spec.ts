import { expect, test } from "@playwright/test";

const JOURNEY_LANGS = [
  {
    code: "te",
    bcp47: "te-IN",
    expectedFont: "Anek Telugu Variable",
    item: "పాలు",
    displayName: "Lakshmi",
    demoTestId: "demo-signin-lakshmi",
  },
  {
    code: "hi",
    bcp47: "hi-IN",
    expectedFont: "Anek Devanagari Variable",
    item: "दूध",
    displayName: "Ramesh",
    demoTestId: "demo-signin-ramesh",
  },
  {
    code: "en",
    bcp47: "en-IN",
    expectedFont: "Anek Latin Variable",
    item: "Milk",
    displayName: "Lakshmi",
    demoTestId: "demo-signin-lakshmi",
  },
] as const;

// Minimal valid 1-sample silent RIFF/WAVE base64 for TTS mock
const SILENT_WAV_B64 = "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

for (const lang of JOURNEY_LANGS) {
  test(`Full Core Usability Journey (${lang.code}): LanguageStart -> audio preview (no mic) -> sign in -> ₹150 -> ₹120 -> single receipt -> reverse`, async ({
    page,
  }) => {
    let spentInr = 0;
    let commitCount = 0;
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.addInitScript(() => {
      (window as unknown as { __micPromptCount: number }).__micPromptCount = 0;
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = (constraints) => {
          (window as unknown as { __micPromptCount: number }).__micPromptCount += 1;
          return orig(constraints);
        };
      }
    });

    await page.route("**/v1/**", async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      const method = route.request().method();

      if (path === "/v1/config/bootstrap") {
        return route.fulfill({
          status: 200,
          json: { app_env: "test", qa_enabled: false, slices: {}, domains_enabled: {} },
        });
      }
      if (path === "/v1/compiler/tts" && method === "POST") {
        return route.fulfill({
          status: 200,
          json: {
            audio_base64: SILENT_WAV_B64,
            mime_type: "audio/wav",
            language_code: lang.bcp47,
            char_count: 20,
            provider: "mock",
            slow_mode: false,
          },
        });
      }
      if (path === "/v1/auth/login" && method === "POST") {
        return route.fulfill({
          status: 200,
          json: {
            access_token: `tok_journey_${lang.code}`,
            token_type: "bearer",
            founder_id: `founder_${lang.code}`,
            display_name: lang.displayName,
            preferred_language: lang.bcp47,
            practice_mode_enabled: false,
          },
        });
      }
      if (path === "/v1/auth/me") {
        return route.fulfill({
          status: 200,
          json: {
            id: `founder_${lang.code}`,
            display_name: lang.displayName,
            preferred_language: lang.bcp47,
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
          },
        });
      }
      if (path === "/v1/context/capital-firewall") {
        const remaining = 4000 - spentInr;
        return route.fulfill({
          status: 200,
          json: {
            total_savings_inr: "10000.00",
            household_reserve_inr: "6000.00",
            business_limit_inr: "4000.00",
            reserve_protected: true,
            spent_so_far_inr: spentInr.toFixed(2),
            remaining_limit_inr: remaining.toFixed(2),
            exceeds_business_limit: remaining < 0,
            over_limit_by_inr: remaining < 0 ? Math.abs(remaining).toFixed(2) : "0.00",
          },
        });
      }
      if (path === "/v1/consents") {
        return route.fulfill({ status: 200, json: { dpdp_notice: "DPDP", consents: [] } });
      }
      if (path === "/v1/compiler/preview" && method === "POST") {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        const amt = String(body.amount_inr);
        return route.fulfill({
          status: 200,
          json: {
            action_id: body.action_id,
            action_type: body.action_type,
            amount_inr: amt,
            expected_record_version: body.expected_record_version,
            items: body.items ?? [],
            preview_hash: "b".repeat(64),
            expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
            practice_mode: false,
            capital_reserve_warning: false,
            over_limit_by_inr: "0.00",
            blocks_recording: false,
            readback_te: `₹${amt}`,
            readback_hi: `₹${amt}`,
            readback_en: `Expense ₹${amt}`,
          },
        });
      }
      if (path === "/v1/compiler/commit" && method === "POST") {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        commitCount += 1;
        spentInr += Number(body.amount_inr);
        return route.fulfill({
          status: 200,
          json: {
            committed: true,
            deduplicated: false,
            practice_mode: false,
            transaction_id: `txn-j-${lang.code}-${commitCount}`,
            operation_id: body.operation_id,
            amount_inr: String(body.amount_inr),
            capital_reserve_warning: false,
            over_limit_by_inr: "0.00",
            blocks_recording: false,
            receipt_te: "సేవ్ అయింది",
            receipt_hi: "सेव हुआ",
            receipt_en: `Saved ₹${body.amount_inr}`,
          },
        });
      }
      if (path === "/v1/compiler/reverse" && method === "POST") {
        spentInr = 0;
        return route.fulfill({
          status: 200,
          json: {
            reversal_txn_id: `txn-rev-${lang.code}-1`,
            reverses_txn_id: `txn-j-${lang.code}-1`,
            amount_inr: "120.00",
            receipt_te: "రివర్స్ అయింది",
            receipt_hi: "रिवर्सल दर्ज हुआ",
            receipt_en: "Linked reversal recorded for ₹120.00.",
          },
        });
      }
      return route.fulfill({ status: 200, json: {} });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");

    // 1. Fresh visit -> LanguageStart audio preview without microphone prompt
    await expect(page.getByTestId("language-start-screen")).toBeVisible();
    await page.getByTestId(`start-listen-${lang.code}`).click();
    await expect(page.getByTestId("language-start-caption")).toBeVisible();
    const micCount = await page.evaluate(
      () => (window as unknown as { __micPromptCount: number }).__micPromptCount,
    );
    expect(micCount).toBe(0);

    // 2. Select language & verify Anek font
    await page.getByTestId(`start-select-${lang.code}`).click();
    await expect(page.locator("html")).toHaveAttribute("lang", lang.code);
    await page.evaluate(() => document.fonts.ready);
    const activeFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(activeFont).toContain(lang.expectedFont);

    // 3. Sign in via AuthScreen
    await page.getByTestId("home-signin-btn").click();
    await page.getByTestId(lang.demoTestId).click();
    await expect(page.getByTestId("home-business-budget")).toContainText("₹4,000");

    // Save Home screenshot
    await page.screenshot({ path: `test-results/full-journey-${lang.code}-home.png` });

    // 4. Record ₹150 milk expense -> correct to ₹120 -> confirm once
    await page.getByTestId("open-money-safety").click();
    await expect(page.getByTestId("entry-editor")).toBeVisible();
    await page.getByTestId("entry-item-input").fill(lang.item);
    await page.getByTestId("entry-amount-input").fill("150");
    await expect(page.getByTestId("money-safety-amount")).toContainText("₹150");
    await page.getByTestId("entry-amount-input").fill("120");
    await expect(page.getByTestId("money-safety-amount")).toContainText("₹120");
    await expect(page.getByTestId("entry-confirm-btn")).toBeEnabled();
    await page.getByTestId("entry-confirm-btn").click();

    // 5. Verify single verified ₹120 receipt & capital reserve update (₹3,880)
    await expect(page.getByTestId("entry-receipt")).toBeVisible();
    await expect(page.getByTestId("entry-receipt-amount")).toContainText("₹120");
    await expect(page.getByTestId("entry-receipt-txnid")).toContainText(`txn-j-${lang.code}-1`);
    expect(commitCount).toBe(1);
    await expect(page.getByTestId("home-business-budget")).toContainText("₹3,880");

    // Save Receipt screenshot
    await page.screenshot({ path: `test-results/full-journey-${lang.code}-receipt.png` });

    // 6. Reverse entry -> B2 restores ₹4,000
    await page.getByTestId("entry-receipt-reverse-btn").click();
    await expect(page.getByTestId("entry-receipt-reversed-badge")).toBeVisible();
    await expect(page.getByTestId("home-business-budget")).toContainText("₹4,000");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}
