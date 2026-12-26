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

      const isDesktop = vp.width >= 1024;
      if (isDesktop) {
        await expect(page.getByTestId("desktop-sidebar-nav")).toBeVisible();
        await page.getByTestId("desktop-nav-preferences").click();
      } else {
        await page.getByTestId("header-settings-btn").click();
      }
      await page.getByTestId(`theme-${theme}`).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.getByTestId("practice-toggle").click();
      await expect(page.getByTestId("practice-banner")).toBeVisible();
      await page.getByTestId("back-home-btn").click();

      // Co-Founder default workspace, 4 starter prompts, sticky composer & responsive nav
      await expect(page.getByTestId("cofounder-workspace")).toBeVisible();
      await expect(page.getByTestId("cofounder-composer")).toBeVisible();
      await expect(page.getByTestId("starter-prompt-0")).toBeVisible();
      await expect(page.getByTestId("starter-prompt-3")).toBeVisible();
      if (isDesktop) {
        await expect(page.getByTestId("desktop-sidebar-nav")).toBeVisible();
      } else {
        await expect(page.getByTestId("bottom-nav")).toBeVisible();
        await expect(page.getByTestId("nav-cofounder")).toBeVisible();
        await expect(page.getByTestId("nav-business")).toBeVisible();
        await expect(page.getByTestId("nav-bill")).toBeVisible();
      }

      // Zero QA chrome on founder Home
      await expect(page.getByTestId("open-qa-inspector")).toHaveCount(0);

      // Zero horizontal overflow across 320px / 375px / 1024px / 1440px
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);

      // Open My Business -> Ledger -> Record Amount modal
      if (isDesktop) {
        await page.getByTestId("desktop-nav-business").click();
      } else {
        await page.getByTestId("nav-business").click();
      }
      await expect(page.getByTestId("home-money-summary")).toBeVisible();
      await page.getByTestId("biz-tab-ledger").click();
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

      await page.getByTestId("lang-pill").click();
      await expect(page.getByTestId("language-bottom-sheet")).toBeVisible();
      await page.getByTestId(`lang-option-${lang.code}`).click();
      await expect(page.locator("html")).toHaveAttribute("lang", lang.code);

      await page.evaluate(() => document.fonts.ready);

      const typo = await page.evaluate(() => {
        const bodyStyle = getComputedStyle(document.body);
        const promptEl = document.querySelector("[data-testid='starter-prompt-0']");
        const promptStyle = promptEl ? getComputedStyle(promptEl) : null;
        const bodyFontSize = parseFloat(bodyStyle.fontSize);
        const bodyLineHeight = parseFloat(bodyStyle.lineHeight);
        const promptFontSize = promptStyle ? parseFloat(promptStyle.fontSize) : 0;
        const promptLineHeight = promptStyle ? parseFloat(promptStyle.lineHeight) : 0;
        return {
          bodyFontFamily: bodyStyle.fontFamily,
          bodyLetterSpacing: bodyStyle.letterSpacing,
          bodyFontSize,
          bodyLineHeightRatio: bodyFontSize > 0 ? bodyLineHeight / bodyFontSize : 0,
          promptFontFamily: promptStyle?.fontFamily ?? "",
          promptLetterSpacing: promptStyle?.letterSpacing ?? "",
          promptLineHeightRatio: promptFontSize > 0 ? promptLineHeight / promptFontSize : 0,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });

      expect(typo.bodyFontFamily).toContain(lang.expectedFont);
      expect(typo.promptFontFamily).toContain(lang.expectedFont);
      expect(["0px", "normal"]).toContain(typo.bodyLetterSpacing);
      expect(["0px", "normal"]).toContain(typo.promptLetterSpacing);
      expect(typo.bodyFontSize).toBeGreaterThanOrEqual(16);
      expect(typo.bodyLineHeightRatio).toBeGreaterThanOrEqual(1.7);
      expect(typo.promptLineHeightRatio).toBeGreaterThanOrEqual(1.5);
      expect(typo.overflow).toBeLessThanOrEqual(1);

      // Assert zero vertically clipped starter prompts or bottom-nav buttons
      const clippedElements = await page.evaluate(() => {
        const targets = Array.from(
          document.querySelectorAll(
            "[data-testid^='starter-prompt-'], [data-testid='cofounder-composer'] button",
          ),
        );
        return targets
          .filter((el) => el.scrollHeight > el.clientHeight + 3)
          .map((el) => ({
            text: el.textContent?.trim(),
            scrollHeight: el.scrollHeight,
            clientHeight: el.clientHeight,
          }));
      });
      expect(clippedElements).toEqual([]);

      const homeText = await page.locator("body").innerText();
      for (const jargon of FORBIDDEN_JARGON) {
        expect(homeText.toLowerCase()).not.toContain(jargon.toLowerCase());
      }

      expect(consoleErrors).toEqual([]);
    });
  }
}

test("English Co-Founder workspace has zero engineering jargon and zero overflow at 320px", async ({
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

for (const lang of ["te", "hi", "kn", "ta", "ml"] as const) {
  test(`mobile dock wraps complete ${lang} labels without clipping`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    // A returning founder, including Beta locales, without a live account.
    await page.route("**/v1/**", route => route.abort());
    await page.addInitScript(code => localStorage.setItem("sahayak_lang", code), lang);
    await page.goto("/");
    const dock = page.getByTestId("bottom-nav");
    await expect(dock).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await page.evaluate(() => document.fonts.ready);
    const labels = await dock.locator("button").evaluateAll(buttons => buttons.map(button => {
      const label = button.querySelector("span")!;
      const style = getComputedStyle(label);
      const bounds = button.getBoundingClientRect();
      return {
        wraps: style.whiteSpace === "normal" && style.textOverflow !== "ellipsis",
        complete: label.scrollHeight <= label.clientHeight + 1 && label.scrollWidth <= label.clientWidth + 1,
        leading: parseFloat(style.lineHeight) / parseFloat(style.fontSize),
        width: bounds.width, height: bounds.height,
      };
    }));
    expect(labels).toHaveLength(3);
    for (const label of labels) {
      expect(label.wraps).toBe(true);
      expect(label.complete).toBe(true);
      expect(label.leading).toBeGreaterThanOrEqual(1.74);
      expect(label.width).toBeGreaterThanOrEqual(48);
      expect(label.height).toBeGreaterThanOrEqual(48);
    }
  });
}
