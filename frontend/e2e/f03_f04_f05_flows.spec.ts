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
    await page.getByTestId("simple-card-f03").click();
    await expect(page.getByTestId("f03-flow")).toBeVisible();
    await page.getByTestId("btn-cancel-4-postshop").click();
    await expect(page.getByTestId("f03-actual-profit")).toContainText("-₹100");
    await page.getByTestId("tb-answer-wrong-profit").click();
    await expect(page.getByTestId("teach-back-feedback")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(1);

    // --- F04 Operate & Repair (unified EntryEditor path) ---
    await page.getByTestId("back-home-btn").click();
    await page.getByTestId("simple-card-f04").click();
    await expect(page.getByTestId("f04-flow")).toBeVisible();
    await page.getByTestId("f04-voice-input").fill("10 ₹100 tiffins, ₹600 vegetables");
    await page.getByTestId("compiler-parse-voice").click();
    await expect(page.getByTestId("compiler-ambiguity-box")).toBeVisible();
    await page.getByTestId("compiler-clarify-confirm").click();
    await expect(page.getByTestId("entry-editor")).toBeVisible();
    await page.getByTestId("entry-save-offline-btn").click();
    await expect(page.getByTestId("entry-status-notice")).toBeVisible();
    await page.getByTestId("entry-cancel-btn").click();
    await page.getByTestId("toggle-storefront-preview").click();
    await expect(page.getByTestId("public-storefront-card")).toBeVisible();
    await expect(page.getByTestId("storefront-owner-confirm")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(1);

    // --- Read a Bill (3-step progressive view) ---
    await page.getByTestId("back-home-btn").click();
    await page.getByTestId("simple-card-bill").click();
    await expect(page.getByTestId("read-bill-view")).toBeVisible();
    await page.getByTestId("scan-bill-btn").click();
    await expect(page.getByTestId("doc-sandbox-result")).toBeVisible();

    // --- F05 Schemes & Local Help ---
    await page.getByTestId("back-home-btn").click();
    await page.getByTestId("simple-card-f05").click();
    await expect(page.getByTestId("f05-flow")).toBeVisible();
    await expect(page.getByTestId("scan-injection-test-btn")).not.toBeVisible();
    await expect(page.getByTestId("scheme-PMEGP_KVIC_STATUS")).toContainText("నిలిపివేయబడింది");
    await page.getByTestId("f05-tab-connect").click();
    await page.getByTestId("connect-consent-switch").click();
    await page.getByTestId("advance-referral-btn").click();
    await expect(page.getByTestId("a11-consent-blocked-banner")).toBeVisible();
    await page.getByTestId("mark-referral-unresolved-btn").click();
    await expect(page.getByTestId("a12-fallback-contact-card")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(1);

    expect(errors).toEqual([]);
  });
}
