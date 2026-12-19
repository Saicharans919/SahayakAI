import { expect, test } from "@playwright/test";

test.describe("First Visit LanguageStart (te/hi/en + Beta)", () => {
  test("clean browser shows LanguageStart without saving implicit lang, listens without mic, picks te/hi/en, and persists reload", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");

    // No implicit language saved before explicit selection
    await expect(page.getByTestId("language-start-screen")).toBeVisible();
    const initialStored = await page.evaluate(() => window.localStorage.getItem("sahayak_lang"));
    expect(initialStored).toBeNull();

    // Listen Example works without requesting microphone permission
    await page.getByTestId("start-listen-en").click();
    await expect(page.getByTestId("language-start-caption")).toBeVisible();
    const stillUnset = await page.evaluate(() => window.localStorage.getItem("sahayak_lang"));
    expect(stillUnset).toBeNull();

    // Pick Hindi and verify Anek Devanagari font & reload persistence
    await page.getByTestId("start-select-hi").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "hi");
    await page.evaluate(() => document.fonts.ready);
    const hiFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(hiFont).toContain("Anek Devanagari Variable");

    const overflowHi = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflowHi).toBeLessThanOrEqual(1);

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "hi");
    await expect(page.getByTestId("cofounder-workspace")).toBeVisible();

    // Switch to Telugu via LanguageSheet and verify Anek Telugu
    await page.getByTestId("lang-pill").click();
    await page.getByTestId("lang-option-te").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "te");
    await page.evaluate(() => document.fonts.ready);
    const teFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(teFont).toContain("Anek Telugu Variable");
  });

  test("first visit renders cleanly at 320px with zero horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/");
    await expect(page.getByTestId("language-start-screen")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
