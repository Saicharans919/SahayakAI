import { expect, test } from "@playwright/test";

for (const width of [320, 375] as const) {
  test(`F01 onboarding & F02 compliance/evidence flows at ${width}px with zero overflow`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width, height: 812 });
    await page.goto("/");
    await page.getByTestId("start-select-te").click();

    // Open F01 Understand Me (typing-free onboarding)
    await page.getByTestId("simple-card-f01").locator("button").first().click();
    await expect(page.getByTestId("f01-flow")).toBeVisible();
    await expect(page.getByTestId("fw-business-limit")).toContainText("₹4,000");

    // Zero overflow in F01
    const f01Overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(f01Overflow).toBeLessThanOrEqual(1);

    // QA buttons & hardcoded PIN button are removed from citizen F01
    await expect(page.getByTestId("toggle-asr-outage")).not.toBeVisible();
    await expect(page.getByTestId("save-pin-demo-btn")).not.toBeVisible();

    // Navigate back and open F02 Start Safely
    await page.getByTestId("back-home-btn").click();
    await page.getByTestId("simple-card-f02").locator("button").first().click();
    await expect(page.getByTestId("f02-flow")).toBeVisible();

    // A05 compliance block -> acknowledge -> pilot active
    await page.getByTestId("launch-pilot-btn").click();
    await expect(page.getByTestId("a05-compliance-block-alert")).toBeVisible();
    await page.getByTestId("acknowledge-compliance-btn").click();
    await page.getByTestId("launch-pilot-btn").click();
    await expect(page.getByTestId("a05-compliance-block-alert")).not.toBeVisible();

    // QA simulation buttons removed from citizen F02; real paid order remains
    await expect(page.getByTestId("sim-30-family-replies")).not.toBeVisible();
    await page.getByTestId("add-paid-neighbour-order").click();
    await expect(page.getByTestId("ev-paid-count")).toContainText("1");

    // Zero horizontal overflow in F02 at 320px / 375px
    const f02Overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(f02Overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}
