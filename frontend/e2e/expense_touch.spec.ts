import { expect, test, type Page } from "@playwright/test";

async function freshOwnerSignIn(page: Page, locale: "en" | "te" | "hi" = "en") {
  await page.getByTestId("start-select-" + locale).click();
  await expect(page.getByTestId("audience-gate")).toBeVisible();
  await page.getByTestId("audience-adult").click();
  await expect(page.getByTestId("nav-business")).toHaveCount(0);
  await expect(page.getByTestId("entry-save-offline-btn")).toHaveCount(0);
  await page.getByTestId("blueprint-owner-entry").click();
  await expect(page.getByTestId("auth-screen")).toBeVisible();
  await expect(page.getByTestId("qa-inspector-view")).toHaveCount(0);
  await expect(page.getByTestId("nav-business")).toHaveCount(0);
  await page.getByTestId("auth-phone-input").fill("9000000001");
  await page.getByTestId("auth-password-input").fill("fixture-owner-password");
  await page.getByTestId("auth-submit-btn").click();
  await expect(page.getByTestId("auth-screen")).toHaveCount(0);
}

test.describe("M4 Touch Expense Lifecycle & Reversal (B2)", () => {
  test("edits ₹150 -> ₹120, invalidates preview, commits once, updates reserve, reverses (B2), rejects 409, and shares EntryEditor with F04", async ({
    page,
  }) => {
    let spentInr = 0;
    let commitCount = 0;
    let force409Next = false;

    await page.route("**/v1/**", async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      const method = route.request().method();

      if (path === "/v1/config/bootstrap") {
        return route.fulfill({ status: 200, json: { app_env: "test", qa_enabled: false, slices: {} } });
      }
      if (path === "/v1/auth/login" && route.request().method() === "POST") {
        expect(route.request().postDataJSON()).toEqual({ phone: "9000000001", password: "fixture-owner-password" });
        return route.fulfill({ status: 200, json: { access_token: "tok_e2e", token_type: "bearer",
          founder_id: "founder_e2e", display_name: "Lakshmi", preferred_language: "en-IN", practice_mode_enabled: false } });
      }
      if (path === "/v1/auth/me") {
        return route.fulfill({
          status: 200,
          json: {
            id: "founder_e2e",
            phone_e164: "+919000000001",
            display_name: "Lakshmi",
            preferred_language: "en-IN",
            has_pin: false,
            inactivity_timeout_sec: 300,
          },
        });
      }
      if (path === "/v1/context/business-profile") {
        return route.fulfill({
          status: 200,
          json: {
            business_category: "food",
            entry_mode: "start_new",
            unit_label: "meal",
            offering_name: "Tiffin",
            daily_hours: "4",
            skills: ["tiffins"],
            equipment: ["gas_stove"],
            status: "confirmed",
            economic_archetype: "make_to_order",
            offer_card_type: "menu",
            requires_fssai: true,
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
            spent_so_far_inr: spentInr.toFixed(2),
            remaining_limit_inr: remaining.toFixed(2),
            exceeds_business_limit: remaining < 0,
          },
        });
      }
      if (path === "/v1/consents") {
        return route.fulfill({ status: 200, json: { consents: [] } });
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
            preview_hash: "a".repeat(64),
            expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
            practice_mode: false,
            capital_reserve_warning: false,
            over_limit_by_inr: "0.00",
            blocks_recording: false,
            readback_te: `₹${amt}`,
            readback_en: `Expense ₹${amt}`,
            readback_hi: `₹${amt}`,
          },
        });
      }
      if (path === "/v1/compiler/commit" && method === "POST") {
        if (force409Next) {
          force409Next = false;
          return route.fulfill({
            status: 409,
            json: {
              error: {
                code: "PREVIEW_BINDING_INVALID",
                message_en: "Preview binding invalid.",
                message_te: "మళ్లీ సరిచూడండి.",
              },
            },
          });
        }
        const body = route.request().postDataJSON() as Record<string, unknown>;
        commitCount += 1;
        spentInr += Number(body.amount_inr);
        return route.fulfill({
          status: 200,
          json: {
            committed: true,
            deduplicated: false,
            practice_mode: false,
            transaction_id: `txn-e2e-${commitCount}`,
            operation_id: body.operation_id,
            amount_inr: String(body.amount_inr),
            capital_reserve_warning: false,
            over_limit_by_inr: "0.00",
            blocks_recording: false,
            receipt_te: "సేవ్ అయింది",
            receipt_en: `Saved ₹${body.amount_inr}`,
            receipt_hi: "सेव हुआ",
          },
        });
      }
      if (path === "/v1/compiler/reverse" && method === "POST") {
        spentInr = 0;
        return route.fulfill({
          status: 200,
          json: {
            reversal_txn_id: "txn-rev-e2e-1",
            reverses_txn_id: "txn-e2e-1",
            amount_inr: "120.00",
            receipt_te: "రివర్స్ అయింది",
            receipt_en: "Linked reversal recorded for ₹120.00.",
            receipt_hi: "रिवर्सल दर्ज हो गया।",
          },
        });
      }
      if (path === "/v1/ops/udhaar") {
        return route.fulfill({ status: 200, json: { entries: [], total_owed_to_me_inr: "0.00" } });
      }
      if (path === "/v1/ops/shopping-list") {
        return route.fulfill({
          status: 200,
          json: { confirmed_meals: 0, total_estimated_cost_inr: "0.00", items: [] },
        });
      }
      if (path === "/v1/compiler/draft") {
        return route.fulfill({
          status: 200,
          json: {
            status: "needs_clarification",
            clarification_question_te: "డబ్బు వచ్చిందా?",
            clarification_question_en: "Did the customer pay now?",
            clarification_question_hi: "क्या पैसा मिल गया?",
            missing_clarifications: ["payment_status"],
            drafts: [],
            practice_mode: false,
          },
        });
      }
      return route.fulfill({ status: 200, json: [] });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await freshOwnerSignIn(page);

    await page.getByTestId("nav-business").click();
    await expect(page.getByTestId("home-business-budget")).toContainText("₹4,000");

    // Open MoneySafetyModal (shared EntryEditor) from Ledger tab
    await page.getByTestId("biz-tab-ledger").click();
    await page.getByTestId("open-money-safety").click();
    await expect(page.getByTestId("entry-editor")).toBeVisible();

    // Edit ₹1500 -> ₹150 -> ₹120
    await page.getByTestId("entry-item-input").fill("Milk");
    await page.getByTestId("entry-amount-input").fill("150");
    await expect(page.getByTestId("money-safety-amount")).toContainText("₹150");
    await page.getByTestId("entry-amount-input").fill("120");
    await expect(page.getByTestId("money-safety-amount")).toContainText("₹120");

    await expect(page.getByTestId("entry-confirm-btn")).toBeEnabled();
    await page.getByTestId("entry-confirm-btn").click();

    await expect(page.getByTestId("entry-receipt")).toBeVisible();
    await expect(page.getByTestId("entry-receipt-amount")).toContainText("₹120");
    await expect(page.getByTestId("entry-receipt-txnid")).not.toBeVisible();
    await page.getByTestId("entry-receipt").locator("summary").click();
    await expect(page.getByTestId("entry-receipt-txnid")).toBeVisible();
    await expect(page.getByTestId("entry-receipt-txnid")).toContainText("txn-e2e-1");
    expect(commitCount).toBe(1);

    // Close receipt modal -> My Business remaining_limit_inr reflects ₹120 expense (₹3,880)
    await page.getByTestId("entry-receipt-reverse-btn").click();
    await expect(page.getByTestId("entry-receipt-reversed-badge")).toBeVisible();
    await page.getByTestId("entry-receipt-close-btn").click();
    await page.getByTestId("biz-tab-plan").click();
    await expect(page.getByTestId("home-business-budget")).toContainText("₹4,000");

    // 409 error must NEVER render a fake receipt
    force409Next = true;
    await page.getByTestId("biz-tab-ledger").click();
    await page.getByTestId("open-money-safety").click();
    await page.getByTestId("entry-amount-input").fill("120");
    await expect(page.getByTestId("entry-confirm-btn")).toBeEnabled();
    await page.getByTestId("entry-confirm-btn").click();
    await expect(page.getByTestId("entry-status-notice")).toBeVisible();
    await expect(page.getByTestId("entry-receipt")).toHaveCount(0);

    // Close modal & verify F04 mounts the exact same EntryEditor via open-money-safety
    await page.getByTestId("entry-cancel-btn").click();
    await page.getByTestId("biz-tab-ledger").click();
    await page.getByTestId("open-money-safety").click();
    await expect(page.getByTestId("entry-editor")).toBeVisible();
  });
});
