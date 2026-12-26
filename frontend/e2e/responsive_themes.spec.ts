import { expect, test, type Page } from "@playwright/test";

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
type Locale = "te" | "hi" | "en";

const FORBIDDEN_JARGON = [
  "Action Compiler", "Founder Context", "Deterministic Engine",
  "Evidence-to-Action", "Plan Repair", "Provenance", "Atomic Commit",
  "Feature Flags", "QA Inspector", "Live DB Session",
];

const local = (page: Page, id: string) => page.getByTestId("local-founder-" + id);
async function chooseLanguage(page: Page, lang: Locale) {
  await expect(page.getByTestId("language-start-screen")).toBeVisible();
  await page.getByTestId("start-select-" + lang).click();
  await expect(page.getByTestId("audience-gate")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", lang);
}
async function enterAdult(page: Page, lang: Locale) {
  await page.getByTestId("audience-adult").click();
  await expect(local(page, "route")).toBeVisible();
  await expect(local(page, "route")).toHaveAttribute("lang", lang);
  for (const mode of ["critique", "discover", "operate"]) {
    await expect(local(page, "mode-" + mode)).toBeVisible();
  }
  // The new adult practice surface is not authenticated legacy navigation.
  for (const id of ["cofounder-workspace", "desktop-sidebar-nav", "bottom-nav", "open-qa-inspector", "my-business-view", "money-safety-modal"]) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
}

async function geometry(page: Page, stage: string) {
  await page.evaluate(() => document.fonts.ready);
  const result = await page.evaluate(() => {
    const selectors = "[data-testid=blueprint-entry] button, [data-testid=local-founder-route] textarea, [data-testid=local-founder-route] summary, [data-testid=local-founder-route] input:not([type=checkbox])";
    const targets = Array.from(document.querySelectorAll<HTMLElement>(selectors))
      .filter(el => el.getClientRects().length && getComputedStyle(el).visibility === "visible")
      .map(el => {
        const r = el.getBoundingClientRect();
        return {
          id: el.dataset.testid || el.textContent?.trim().slice(0, 60) || el.tagName,
          width: r.width,
          height: r.height,
          left: r.left,
          right: r.right,
          hClip: el.scrollWidth > el.clientWidth + 3,
          vClip: el.scrollHeight > el.clientHeight + 3,
        };
      });
    return { overflow: document.documentElement.scrollWidth - window.innerWidth,
      viewport: window.innerWidth, targets };
  });
  expect(result.targets.length, stage + " has actual reachable controls").toBeGreaterThan(0);
  expect(result.overflow, stage + " page overflow").toBeLessThanOrEqual(1);
  const inaccessible = result.targets.filter(t =>
    t.width < 48 || t.height < 48 || t.left < -1 || t.right > result.viewport + 1 || t.hClip || t.vClip);
  expect(inaccessible, stage + " has clipped/out-of-bounds/undersized controls").toEqual([]);
}

async function noJargon(page: Page) {
  const visible = (await page.locator("body").innerText()).toLowerCase();
  for (const jargon of FORBIDDEN_JARGON) expect(visible).not.toContain(jargon.toLowerCase());
}

for (const vp of VIEWPORTS) {
  for (const theme of THEMES) {
    test(`responsive & theme check: ${vp.name} / ${theme}`, async ({ page, context }) => {
      const consoleErrors: string[] = [];
      const apiRequests: string[] = [];
      page.on("pageerror", err => consoleErrors.push(err.message));
      await context.route("**/v1/**", route => {
        apiRequests.push(new URL(route.request().url()).pathname);
        return route.abort("blockedbyclient");
      });

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/");
      await chooseLanguage(page, "te");
      await page.getByTestId("blueprint-display-toggle").click();
      await page.getByTestId("blueprint-theme-" + theme).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.getByTestId("blueprint-display-toggle").click();
      await expect(page.getByTestId("blueprint-theme-" + theme)).toHaveAttribute("aria-pressed", "true");
      await page.getByTestId("blueprint-display-toggle").click();
      await geometry(page, "audience");

      await enterAdult(page, "te");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await geometry(page, "adult choices");
      await local(page, "mode-critique").click();
      const offer = local(page, "offer");
      await expect(offer).toBeVisible();
      await offer.fill("Fictional private tailoring trial");
      await local(page,"step-next").click();
      await local(page, "quantity").fill("7");
      // Real typed offer controls replace the old default ledger modal.
      await geometry(page, "offer");
      await local(page, "amounts-visibility").click();
      await expect(offer).toHaveCount(0);
      await expect(local(page, "quantity")).toHaveCount(0);
      await expect(local(page, "route")).not.toContainText("Fictional private tailoring trial");
      await expect(page.getByTestId("blueprint-owner-entry")).toHaveCount(0);
      const masked = await local(page, "route").evaluate(el => el.outerHTML);
      expect(masked).not.toContain("Fictional private tailoring trial");
      await geometry(page, "hidden private practice");
      expect(await page.evaluate(() => [localStorage.getItem("sahayak_lang"), localStorage.getItem("sahayak_theme")])).toEqual([null, null]);
      expect(apiRequests).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  }
}

for (const lang of INDIC_LANGUAGES) {
  for (const width of [320, 375] as const) {
    test(`Indic typography, zero clipping, zero jargon & zero overflow: ${lang.code} @ ${width}px`, async ({ page }) => {
      const consoleErrors: string[] = [];
      page.on("pageerror", err => consoleErrors.push(err.message));
      await page.setViewportSize({ width, height: 812 });
      await page.goto("/");
      await chooseLanguage(page, lang.code);
      await enterAdult(page, lang.code);
      await page.evaluate(() => document.fonts.ready);
      const button = local(page, "mode-critique");
      const typo = await button.evaluate(el => {
        const body = getComputedStyle(document.body);
        const style = getComputedStyle(el);
        return {
          bodyFont: body.fontFamily,
          buttonFont: style.fontFamily,
          bodySpace: body.letterSpacing,
          buttonSpace: style.letterSpacing,
          bodySize: parseFloat(body.fontSize),
          bodyLeading: parseFloat(body.lineHeight) / parseFloat(body.fontSize),
          buttonLeading: parseFloat(style.lineHeight) / parseFloat(style.fontSize),
        };
      });
      expect(typo.bodyFont).toContain(lang.expectedFont);
      expect(typo.buttonFont).toContain(lang.expectedFont);
      expect(["0px", "normal"]).toContain(typo.bodySpace);
      expect(["0px", "normal"]).toContain(typo.buttonSpace);
      expect(typo.bodySize).toBeGreaterThanOrEqual(16);
      expect(typo.bodyLeading).toBeGreaterThanOrEqual(1.74);
      expect(typo.buttonLeading).toBeGreaterThanOrEqual(1.74);
      await geometry(page, "Indic choices");
      await noJargon(page);
      // Stress genuinely enlarged rem sizes, in addition to the standard
      // mobile geometry. The visible route must still wrap fully.
      await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
      await geometry(page, "Indic choices at 200%");
      expect(consoleErrors).toEqual([]);
    });
  }
}

test("English typed founder journey has no engineering jargon or overflow at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 });
  await page.goto("/");
  await chooseLanguage(page, "en");
  await enterAdult(page, "en");
  await noJargon(page);
  await geometry(page, "English choices");
});

for (const lang of ["te", "hi", "en"] as const) {
  test(`mobile language and mode controls wrap complete ${lang} labels without clipping`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/");
    await chooseLanguage(page, lang);
    await enterAdult(page, lang);
    await page.evaluate(() => document.fonts.ready);
    await local(page,"language-menu").locator("summary").click();
    const controls = local(page, "route").locator("button[data-testid^=local-founder-language-], button[data-testid^=local-founder-mode-]");
    const labels = await controls.evaluateAll(buttons => buttons.map(button => {
      const style = getComputedStyle(button);
      const bounds = button.getBoundingClientRect();
      return {
        wraps: style.whiteSpace === "normal" && style.textOverflow !== "ellipsis",
        complete: button.scrollHeight <= button.clientHeight + 3 && button.scrollWidth <= button.clientWidth + 3,
        leading: parseFloat(style.lineHeight) / parseFloat(style.fontSize),
        width: bounds.width, height: bounds.height,
        indic: button.matches(":lang(te), :lang(hi)"),
      };
    }));
    expect(labels).toHaveLength(6);
    for (const label of labels) {
      expect(label.wraps).toBe(true);
      expect(label.complete).toBe(true);
      expect(label.leading).toBeGreaterThanOrEqual(label.indic ? 1.74 : 1.15);
      expect(label.width).toBeGreaterThanOrEqual(48);
      expect(label.height).toBeGreaterThanOrEqual(48);
    }
  });
}

for (const beta of ["kn", "ta", "ml"] as const) {
  test(`stored inactive ${beta} selection never activates a draft language or downloads its fonts`, async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const betaFonts: string[] = [];
    context.on("request", req => {
      if (/anek-(kannada|tamil|malayalam)/i.test(req.url())) betaFonts.push(req.url());
    });
    // A stale selection from an earlier build is not present-day audience consent.
    await context.addInitScript(code => localStorage.setItem("sahayak_lang", code), beta);
    await page.goto("/");
    await expect(page.getByTestId("language-start-screen")).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute("lang", beta);
    await expect(page.getByTestId("start-select-" + beta)).toHaveCount(0);
    await expect(local(page, "route")).toHaveCount(0);
    await chooseLanguage(page, "en");
    await enterAdult(page, "en");
    await expect(local(page, "language-" + beta)).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(betaFonts).toEqual([]);
  });
}
