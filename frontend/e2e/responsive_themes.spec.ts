import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "320px", width: 320, height: 568 },
  { name: "375px", width: 375, height: 812 },
  { name: "1024px", width: 1024, height: 768 },
  { name: "1440px", width: 1440, height: 900 },
] as const;

const THEMES = ["light", "dark", "high-contrast"] as const;

const INDIC_LANGUAGES = [
  { code: "hi", expectedFont: "Anek Devanagari Variable" },
  { code: "te", expectedFont: "Anek Telugu Variable" },
] as const;

const FORBIDDEN_JARGON = [
  "Action Compiler",
  "Founder Context",
  "Deterministic Engine",
  "Evidence-to-Action",
  "Plan Repair",
  "Provenance",
  "Atomic Commit",
  "Feature Flags",
  "QA Inspector",
  "Live DB Session",
];

for (const vp of VIEWPORTS) {
  for (const theme of THEMES) {
    test(`responsive & theme check: ${vp.name} / ${theme}`, async ({ page }) => {
      const consoleErrors: string[] = [];
      page.on("pageerror", (err) => consoleErrors.push(err.message));

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/");
      await page.getByTestId("start-select-te").click();

      // Open Settings to toggle theme & practice mode (consolidated out of page bottoms)
      const isDesktop = vp.width >= 1024;
      if (isDesktop) {
        await expect(page.getByTestId("desktop-sidebar-nav")).toBeVisible();
        await page.getByTestId("desktop-nav-preferences").click();
      } else {
        await page.getByTestId("nav-more").click();
      }
      await page.getByTestId(`theme-${theme}`).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.getByTestId("practice-toggle").click();
      await expect(page.getByTestId("practice-banner")).toBeVisible();
      await page.getByTestId("back-home-btn").click();

      // Home cards, Money Summary, Next Step & responsive nav render cleanly
      await expect(page.getByTestId("home-money-summary")).toBeVisible();
      await expect(page.getByTestId("todays-next-steps")).toBeVisible();
      if (isDesktop) {
        await expect(page.getByTestId("desktop-sidebar-nav")).toBeVisible();
      } else {
        await expect(page.getByTestId("bottom-nav")).toBeVisible();
      }
      for (const id of ["f01", "f02", "f03", "f04", "f05", "bill", "connect"]) {
        await expect(page.getByTestId(`simple-card-${id}`)).toBeVisible();
      }

      // Zero QA chrome on founder Home
      await expect(page.getByTestId("open-qa-inspector")).toHaveCount(0);

      // Zero horizontal overflow across 320px / 375px / 1024px / 1440px
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);

      await page.getByTestId("open-money-safety").click();
      await expect(page.getByTestId("money-safety-amount")).toBeVisible();
      await page.keyboard.press("Escape");

      expect(consoleErrors).toEqual([]);
    });
  }
}

for (const lang of INDIC_LANGUAGES) {
  for (const width of [320, 375] as const) {
    test(`Indic typography, zero clipping, zero jargon & zero overflow: ${lang.code} @ ${width}px`, async ({
      page,
    }) => {
      const consoleErrors: string[] = [];
      page.on("pageerror", (err) => consoleErrors.push(err.message));

      await page.setViewportSize({ width, height: 812 });
      await page.goto("/");
      await page.getByTestId("start-select-te").click();

      // Switch language via the big-button Language Bottom Sheet
      await page.getByTestId("lang-pill").click();
      await expect(page.getByTestId("language-bottom-sheet")).toBeVisible();
      await page.getByTestId(`lang-option-${lang.code}`).click();
      await expect(page.locator("html")).toHaveAttribute("lang", lang.code);

      // Wait briefly for dynamic Anek variable font chunk to attach
      await page.evaluate(() => document.fonts.ready);

      // Assert Indic typography rules: Anek font family, 0px letter-spacing, >= 1.6 line-height, >= 16px body
      const typo = await page.evaluate(() => {
        const bodyStyle = getComputedStyle(document.body);
        const h2 = document.querySelector("[data-testid='simple-card-f01']");
        const h2Style = h2 ? getComputedStyle(h2) : null;
        const bodyFontSize = parseFloat(bodyStyle.fontSize);
        const bodyLineHeight = parseFloat(bodyStyle.lineHeight);
        const h2FontSize = h2Style ? parseFloat(h2Style.fontSize) : 0;
        const h2LineHeight = h2Style ? parseFloat(h2Style.lineHeight) : 0;
        return {
          bodyFontFamily: bodyStyle.fontFamily,
          bodyLetterSpacing: bodyStyle.letterSpacing,
          bodyFontSize,
          bodyLineHeightRatio: bodyFontSize > 0 ? bodyLineHeight / bodyFontSize : 0,
          h2FontFamily: h2Style?.fontFamily ?? "",
          h2LetterSpacing: h2Style?.letterSpacing ?? "",
          h2LineHeightRatio: h2FontSize > 0 ? h2LineHeight / h2FontSize : 0,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });

      expect(typo.bodyFontFamily).toContain(lang.expectedFont);
      expect(typo.h2FontFamily).toContain(lang.expectedFont);
      expect(["0px", "normal"]).toContain(typo.bodyLetterSpacing);
      expect(["0px", "normal"]).toContain(typo.h2LetterSpacing);
      expect(typo.bodyFontSize).toBeGreaterThanOrEqual(16);
      expect(typo.bodyLineHeightRatio).toBeGreaterThanOrEqual(1.7);
      expect(typo.h2LineHeightRatio).toBeGreaterThanOrEqual(1.6);
      expect(typo.overflow).toBeLessThanOrEqual(1);

      // Assert zero clipped text on all 6 action cards & primary buttons
      const clippedElements = await page.evaluate(() => {
        const targets = Array.from(
          document.querySelectorAll(
            "[data-testid^='simple-card-'], [data-testid='home-money-summary'] button, [data-testid='bottom-nav'] button",
          ),
        );
        return targets
          .filter((el) => {
            const style = getComputedStyle(el);
            const clippedY = el.scrollHeight > el.clientHeight + 3;
            const hasTruncate =
              style.textOverflow === "ellipsis" && style.overflow === "hidden";
            return clippedY || hasTruncate;
          })
          .map((el) => ({
            text: el.textContent?.trim(),
            scrollHeight: el.scrollHeight,
            clientHeight: el.clientHeight,
          }));
      });
      expect(clippedElements).toEqual([]);

      // Assert zero engineering jargon visible on Home screen
      const homeText = await page.locator("body").innerText();
      for (const jargon of FORBIDDEN_JARGON) {
        expect(homeText.toLowerCase()).not.toContain(jargon.toLowerCase());
      }

      expect(consoleErrors).toEqual([]);
    });
  }
}

test("English Home screen has zero engineering jargon and zero overflow at 320px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 812 });
  await page.goto("/");
  await page.getByTestId("start-select-en").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  const homeText = await page.locator("body").innerText();
  for (const jargon of FORBIDDEN_JARGON) {
    expect(homeText.toLowerCase()).not.toContain(jargon.toLowerCase());
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
