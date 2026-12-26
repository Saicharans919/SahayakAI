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

    // Open My Business -> Edit manually -> F01 Understand Me
    await page.getByTestId("nav-business").click();
    await page.getByTestId("biz-manual-edit-plan").click();
    await expect(page.getByTestId("f01-flow")).toBeVisible();
    await page.getByTestId("hours-3").click();
    await page.getByTestId("confirm-onboarding-btn").click();

    // Zero overflow in F01
    const f01Overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(f01Overflow).toBeLessThanOrEqual(1);

    // QA buttons & hardcoded PIN button are removed from citizen F01
    await expect(page.getByTestId("toggle-asr-outage")).not.toBeVisible();
    await expect(page.getByTestId("save-pin-demo-btn")).not.toBeVisible();

    // F02 Start Safely sits right below F01 inside manual edit (paper trial mode for guest)
    await expect(page.getByTestId("f02-flow")).toBeVisible();
    await page.getByTestId("f02-paper-choose").click();
    await expect(page.getByTestId("f02-paper-question")).toBeVisible();
    await page.getByTestId("f02-paper-pause").click();
    await expect(page.getByTestId("f02-paper-paused")).toBeVisible();

    // QA simulation buttons remain removed from citizen F02
    await expect(page.getByTestId("sim-30-family-replies")).not.toBeVisible();

    // Zero horizontal overflow in F02 at 320px / 375px
    const f02Overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(f02Overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}
