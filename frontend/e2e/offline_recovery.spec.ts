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

test.describe("M6 Durable Offline Sync v2, B4 Expired Preview & B1 Lost-Reply Reconciliation", () => {
  test("recovers lost reply via B1, handles B4 preview_expired as Needs Review, and re-opens into EntryEditor", async ({
    page,
  }) => {
    let commitMode: "timeout" | "ok" = "timeout";
    let statusOutcome: "committed" | "not_found" = "committed";

    await page.route("**/v1/**", async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;

      if (path === "/v1/config/bootstrap") {
        return route.fulfill({ status: 200, json: { app_env: "test", qa_enabled: false, slices: {} } });
      }
      if (path === "/v1/auth/login" && route.request().method() === "POST") {
        expect(route.request().postDataJSON()).toEqual({ phone: "9000000001", password: "fixture-owner-password" });
        return route.fulfill({ status: 200, json: { access_token: "tok_sync", token_type: "bearer",
          founder_id: "00000000-0000-0000-0000-000000000065", display_name: "Lakshmi", preferred_language: "en-IN", practice_mode_enabled: false } });
      }
      if (path === "/v1/auth/me") {
        return route.fulfill({
          status: 200,
          json: {
            id: "00000000-0000-0000-0000-000000000065",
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
            equipment: [],
            status: "confirmed",
            economic_archetype: "make_to_order",
            offer_card_type: "menu",
            requires_fssai: true,
            version: 1,
          },
        });
      }
      if (path === "/v1/context/capital-firewall") {
        return route.fulfill({
          status: 200,
          json: {
            total_savings_inr: "10000.00",
            household_reserve_inr: "6000.00",
            business_limit_inr: "4000.00",
            spent_so_far_inr: "0.00",
            remaining_limit_inr: "4000.00",
            exceeds_business_limit: false,
          },
        });
      }
      if (path === "/v1/consents") {
        return route.fulfill({ status: 200, json: { consents: [] } });
      }
      if (path === "/v1/compiler/preview") {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        return route.fulfill({
          status: 200,
          json: {
            action_id: body.action_id,
            action_type: body.action_type,
            amount_inr: String(body.amount_inr),
            expected_record_version: body.expected_record_version,
            items: body.items ?? [],
            preview_hash: "c".repeat(64),
            expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
            practice_mode: false,
            capital_reserve_warning: false,
            over_limit_by_inr: "0.00",
            blocks_recording: false,
            readback_te: `₹${body.amount_inr}`,
            readback_en: `₹${body.amount_inr}`,
            readback_hi: `₹${body.amount_inr}`,
          },
        });
      }
      if (path === "/v1/compiler/commit") {
        if (commitMode === "timeout") {
          return route.abort("failed");
        }
        const body = route.request().postDataJSON() as Record<string, unknown>;
        return route.fulfill({
          status: 200,
          json: {
            committed: true,
            deduplicated: false,
            practice_mode: false,
            transaction_id: "txn-sync-ok",
            operation_id: body.operation_id,
            amount_inr: String(body.amount_inr),
            capital_reserve_warning: false,
            over_limit_by_inr: "0.00",
            blocks_recording: false,
            receipt_te: "ok",
            receipt_en: "ok",
            receipt_hi: "ok",
          },
        });
      }
      if (path === "/v1/compiler/operations/status-proof") {
        const body = route.request().postDataJSON() as { operation_id: string };
        if (statusOutcome === "not_found") {
          return route.fulfill({
            status: 404,
            json: {
              error: {
                code: "OPERATION_NOT_FOUND",
                message_en: "Operation not found.",
                message_te: "దొరకలేదు.",
              },
            },
          });
        }
        return route.fulfill({
          status: 200,
          json: {
            operation_id: body.operation_id,
            transaction_id: "705c745a-4ba9-49fc-997a-29d65ee5f21a",
            status: "committed",
            reversal_txn_id: null,
          },
        });
      }
      if (path.startsWith("/v1/compiler/operations/")) {
        const opId = decodeURIComponent(path.split("/").pop() ?? "");
        if (statusOutcome === "not_found") {
          return route.fulfill({
            status: 404,
            json: {
              error: {
                code: "OPERATION_NOT_FOUND",
                message_en: "Operation not found.",
                message_te: "దొరకలేదు.",
              },
            },
          });
        }
        return route.fulfill({
          status: 200,
          json: {
            operation_id: opId,
            transaction_id: "705c745a-4ba9-49fc-997a-29d65ee5f21a",
            action_type: "expense",
            amount_inr: "120.00",
            note: "Milk",
            status: "committed",
            reversal_txn_id: null,
          },
        });
      }
      if (path === "/v1/sync/batch") {
        const body = route.request().postDataJSON() as {
          operations: Array<{ operation_id: string }>;
        };
        return route.fulfill({
          status: 200,
          json: {
            batch_rolled_back: false,
            results: body.operations.map((op) => ({
              operation_id: op.operation_id,
              status: "rejected",
              reason: "preview_expired",
            })),
          },
        });
      }
      return route.fulfill({ status: 200, json: [] });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await freshOwnerSignIn(page);

    // 1. Lost reply during commit -> marks Unknown (NO fake receipt!)
    await page.getByTestId("nav-business").click();
    await page.getByTestId("biz-tab-ledger").click();
    await page.getByTestId("open-money-safety").click();
    await page.getByTestId("entry-item-input").fill("Milk");
    await page.getByTestId("entry-amount-input").fill("120");
    await expect(page.getByTestId("entry-confirm-btn")).toBeEnabled();
    await page.getByTestId("entry-confirm-btn").click();
    await expect(page.getByTestId("entry-check-status-btn")).toBeVisible();
    await expect(page.getByTestId("entry-receipt")).toHaveCount(0);

    // 2. Reconcile via B1 -> verified ₹120 receipt appears
    statusOutcome = "committed";
    await page.getByTestId("entry-check-status-btn").click();
    await expect(page.getByTestId("entry-receipt")).toBeVisible();
    await expect(page.getByTestId("entry-receipt-txnid")).not.toBeVisible();
    await page.getByTestId("entry-receipt").locator("summary").click();
    await expect(page.getByTestId("entry-receipt-txnid")).toBeVisible();
    await expect(page.getByTestId("entry-receipt-txnid")).toContainText("705c745a-4ba9-49fc-997a-29d65ee5f21a");
    await page.getByTestId("entry-receipt-close-btn").click();

    // SyncStatus shows last verified receipt
    await expect(page.getByTestId("sync-last-receipt")).toContainText("₹120");

    // 3. Queue an offline entry -> Sync batch returns B4 preview_expired -> Needs Review -> Re-open
    await page.getByTestId("open-money-safety").click();
    await page.getByTestId("entry-item-input").fill("Curd");
    await page.getByTestId("entry-amount-input").fill("90");
    await expect(page.getByTestId("entry-confirm-btn")).toBeEnabled();
    await page.getByTestId("entry-save-offline-btn").click();
    await page.getByTestId("entry-cancel-btn").click();

    await expect(page.getByTestId("sync-pending-section")).toBeVisible();
    await page.getByTestId("sync-flush-btn").click();
    await expect(page.getByTestId("sync-needs-review-section")).toBeVisible();

    // Re-open moves item into shared EntryEditor with ₹90 & Curd intact
    const reopenBtn = page.getByTestId("sync-needs-review-section").locator("[data-testid^='sync-reopen-']").first();
    await reopenBtn.click();
    await expect(page.getByTestId("entry-editor")).toBeVisible();
    await expect(page.getByTestId("entry-amount-input")).toHaveValue("90");
    await expect(page.getByTestId("entry-item-input")).toHaveValue("Curd");

    // 4. Verify 404 lost-reply moves cleanly to Needs Review
    commitMode = "timeout";
    statusOutcome = "not_found";
    await expect(page.getByTestId("entry-confirm-btn")).toBeEnabled();
    await page.getByTestId("entry-confirm-btn").click();
    await expect(page.getByTestId("entry-check-status-btn")).toBeVisible();
    await page.getByTestId("entry-check-status-btn").click();
    await expect(page.getByTestId("entry-status-notice")).toBeVisible();
    await expect(page.getByTestId("entry-receipt")).toHaveCount(0);
  });
});
