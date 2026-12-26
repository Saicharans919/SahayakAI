import { expect, test } from "@playwright/test";

for (const width of [320, 375] as const) {
  test(`F03, F04 (offline + Plan Repair), and F05 (sandbox + Connect) at ${width}px with zero overflow`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width, height: 812 });
    await page.goto("/");
    await page.getByTestId("start-select-te").click();

    // --- F03 Protect Money ---
    await page.getByTestId("nav-business").click();
    await page.getByTestId("biz-tab-profit").click();
    await expect(page.getByTestId("f03-flow")).toBeVisible();
    await page.getByTestId("btn-cancel-4-postshop").click();
    await expect(page.getByTestId("f03-actual-profit")).toContainText("-₹100");
    await page.getByTestId("tb-answer-wrong-profit").click();
    await expect(page.getByTestId("teach-back-feedback")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(1);

    // --- F04 Operate & Repair (unified EntryEditor path) ---
    await page.getByTestId("biz-tab-ledger").click();
    await expect(page.getByTestId("f04-flow")).toBeVisible();
    await page.getByTestId("open-money-safety").click();
    await expect(page.getByTestId("entry-editor")).toBeVisible();
    await page.getByTestId("entry-item-input").fill("Vegetables");
    await page.getByTestId("entry-amount-input").fill("600");
    await page.getByTestId("entry-save-offline-btn").click();
    await expect(page.getByTestId("entry-status-notice")).toBeVisible();
    await page.getByTestId("entry-cancel-btn").click();
    await page.getByTestId("toggle-storefront-preview").click();
    await expect(page.getByTestId("public-storefront-card")).toBeVisible();
    await expect(page.getByTestId("storefront-draft-review")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(1);

    // --- Read a Bill (3-step progressive view, guest practice flow) ---
    await page.getByTestId("nav-bill").click();
    await expect(page.getByTestId("read-bill-view")).toBeVisible();
    await page.getByTestId("bill-practice-open").click();
    await expect(page.getByTestId("bill-practice-card")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(1);

    // --- F05 Schemes & Local Help ---
    await page.getByTestId("nav-business").click();
    await page.getByTestId("biz-tab-schemes").click();
    await expect(page.getByTestId("f05-flow")).toBeVisible();
    await expect(page.getByTestId("scan-injection-test-btn")).not.toBeVisible();
    await expect(page.getByTestId("f05-scheme-not-checked")).toBeVisible();
    await page.getByTestId("f05-tab-connect").click();
    await expect(page.getByTestId("connect-referral-card")).toBeVisible();
    await expect(page.getByTestId("f05-connect-pause")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(1);

    expect(errors).toEqual([]);
  });
}
