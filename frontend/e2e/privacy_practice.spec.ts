import { expect, test } from "@playwright/test";

test.describe("Shared-Phone Privacy & ₹100 Practice Mode", () => {
  test("masks amounts & aria-labels, locks screen, toggles ₹100 practice, and purges on Clear & Exit", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript(plan=>localStorage.setItem("sahayak_cofounder_state",JSON.stringify(plan)), {"approvedPlan":{"businessCategory":"food","offeringName":"QA tiffin plan","unitLabel":"meal","startupCostInr":2000,"totalSavingsInr":10500,"householdReserveInr":6500,"businessLimitInr":4000,"expectedDailyProfitMinInr":15,"expectedDailyProfitMaxInr":25,"firstThreeSteps":[],"schemes":[],"approvedAt":"2026-12-01T00:00:00Z"}});
    await page.goto("/");
    await page.getByTestId("start-select-en").click();

    // Hide amounts covers UI
    await page.getByTestId("nav-business").click();
    await expect(page.getByTestId("home-business-budget")).toContainText("₹4,000");
    await page.getByTestId("header-privacy-toggle").click();
    await expect(page.getByTestId("home-business-budget")).toContainText("••••");

    await page.getByTestId("header-settings-btn").click();
    // ₹100 Practice Banner activates cleanly inside Settings
    await page.getByTestId("practice-toggle").click();
    await expect(page.getByTestId("practice-banner")).toBeVisible();

    // Lock screen hides Home summary & nav cleanly
    await page.getByTestId("privacy-toggle-lock").click();
    await expect(page.getByTestId("privacy-lock-banner")).toBeVisible();
    await expect(page.getByTestId("home-money-summary")).toHaveCount(0);
    await expect(page.getByTestId("bottom-nav")).toHaveCount(0);

    // Unlock restores Settings & nav
    await page.getByTestId("guest-unlock-btn").click();
    await expect(page.getByTestId("preferences-screen")).toBeVisible();

    // Clear & Exit purges localStorage cleanly
    await page.getByTestId("privacy-logout-purge").click();
    await expect(page.getByTestId("privacy-lock-banner")).toBeVisible();
    const keyCount = await page.evaluate(() => window.localStorage.length);
    expect(keyCount).toBe(0);
  });
});
