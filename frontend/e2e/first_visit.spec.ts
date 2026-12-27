import { expect, test, type Page } from "@playwright/test";

async function noHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
}

async function languageChoiceIsPrivate(page: Page) {
  expect(await page.evaluate(() => window.localStorage.getItem("sahayak_lang"))).toBeNull();
  expect(await page.evaluate(() => window.sessionStorage.getItem("sahayak_lang"))).toBeNull();
}

test.describe("Blueprint first visit (Telugu, Hindi, English)", () => {
  test("local example needs no mic, language can change, and reload asks again rather than persisting an audience", async ({ page, context }) => {
    const apiRequests: string[] = [];
    await context.route("**/v1/**", route => {
      apiRequests.push(route.request().method() + " " + new URL(route.request().url()).pathname);
      return route.abort("blockedbyclient");
    });
    await context.addInitScript(() => {
      Reflect.set(window, "__pickerMicAttempts", 0);
      if (navigator.mediaDevices?.getUserMedia) {
        navigator.mediaDevices.getUserMedia = async () => {
          Reflect.set(window, "__pickerMicAttempts", Number(Reflect.get(window, "__pickerMicAttempts")) + 1);
          throw new DOMException("QA denies media access", "NotAllowedError");
        };
      }
      if (window.speechSynthesis) window.speechSynthesis.speak = () => {};
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await expect(page.getByTestId("language-start-screen")).toBeVisible();
    for (const locale of ["te", "hi", "en"]) {
      await expect(page.getByTestId("start-select-" + locale)).toBeVisible();
    }
    for (const draft of ["kn", "ta", "ml"]) {
      await expect(page.getByTestId("start-select-" + draft)).toHaveCount(0);
    }
    await languageChoiceIsPrivate(page);

    // Previewing is not a choice of language or audience and never opens a provider.
    await page.getByTestId("start-listen-en").click();
    await expect(page.getByTestId("language-start-caption")).toBeVisible();
    await expect(page.getByTestId("audience-gate")).toHaveCount(0);
    await languageChoiceIsPrivate(page);
    expect(await page.evaluate(() => Reflect.get(window, "__pickerMicAttempts"))).toBe(0);

    await page.getByTestId("start-select-hi").click();
    await expect(page.getByTestId("audience-gate")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "hi");
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain("Anek Devanagari Variable");
    await noHorizontalOverflow(page);
    await expect(page.getByTestId("local-founder-route")).toHaveCount(0);
    await expect(page.getByTestId("cofounder-workspace")).toHaveCount(0);

    // A deliberate adult selection leads to a typed no-write journey, not a ledger.
    await page.getByTestId("audience-adult").click();
    await expect(page.getByTestId("local-founder-route")).toHaveAttribute("lang", "hi");
    await expect(page.getByTestId("local-founder-mode-critique")).toBeVisible();
    await page.getByTestId("local-founder-opening-line").fill("Fictional unsaved offer");
    await expect(page.getByTestId("my-business-view")).toHaveCount(0);
    await languageChoiceIsPrivate(page);

    // Switch language at the neutral gate, then explicitly choose learning.
    await page.getByTestId("local-founder-exit").click();
    await expect(page.getByTestId("audience-gate")).toBeVisible();
    await page.getByTestId("audience-language").click();
    await page.getByTestId("start-select-te").click();
    await expect(page.getByTestId("audience-gate")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "te");
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain("Anek Telugu Variable");
    await page.getByTestId("audience-learning").click();
    await expect(page.getByTestId("offline-learning-practice")).toBeVisible();
    await expect(page.getByTestId("local-founder-route")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("Fictional unsaved offer");
    await page.getByTestId("offline-learning-two").click();
    await expect(page.getByTestId("offline-learning-practice").getByRole("status")).toContainText(/5\s+[-−]\s+3\s*=\s*2/);
    await languageChoiceIsPrivate(page);
    expect(await page.evaluate(() => Reflect.get(window, "__pickerMicAttempts"))).toBe(0);

    await page.reload();
    await expect(page.getByTestId("language-start-screen")).toBeVisible();
    await expect(page.getByTestId("audience-gate")).toHaveCount(0);
    await expect(page.getByTestId("offline-learning-practice")).toHaveCount(0);
    await expect(page.getByTestId("local-founder-route")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("Fictional unsaved offer");
    await languageChoiceIsPrivate(page);
    expect(apiRequests).toEqual([]);
  });

  test("first visit renders at 320px with complete readable touch targets and no horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/");
    const start = page.getByTestId("language-start-screen");
    await expect(start).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await noHorizontalOverflow(page);
    for (const action of await start.getByRole("button").all()) {
      const bounds = await action.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.width).toBeGreaterThanOrEqual(48);
      expect(bounds!.height).toBeGreaterThanOrEqual(48);
      expect(await action.evaluate(el => el.scrollHeight <= el.clientHeight + 3 && el.scrollWidth <= el.clientWidth + 3)).toBe(true);
    }
    await expect(page.getByTestId("audience-gate")).toHaveCount(0);
    await expect(page.getByTestId("local-founder-route")).toHaveCount(0);
  });
});
