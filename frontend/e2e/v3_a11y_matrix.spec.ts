import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

// Genuine default production entry: do not bypass language or audience with test-only props.
// Network assertions apply to browser/page traffic, not to OS or browser-process activity.
test.use({ serviceWorkers: "block" });
const langs = ["te", "hi", "en"] as const;
const themes = ["light", "dark", "high-contrast"] as const;
const sizes = [{ width: 320, height: 640, font: 32 }, { width: 1440, height: 900, font: 16 }] as const;

async function watch(context: BrowserContext, page: Page) {
  const network: string[] = [], errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("websocket", s => network.push("websocket:" + new URL(s.url()).origin));
  await context.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    const asset = /^\/assets\/[\w.%-]+\.(js|css|woff2?|svg|png|webp|jpg|ico)$/i.test(url.pathname)
      || ["/", "/index.html", "/icon.svg", "/favicon.ico", "/manifest.webmanifest", "/registerSW.js", "/sw.js"].includes(url.pathname)
      || /^\/workbox-[\w-]+\.js$/.test(url.pathname);
    if (req.method() === "GET" && url.origin === "http://127.0.0.1:4173" && asset && !url.search) return route.continue();
    network.push(req.method() + " " + url.origin + url.pathname);
    return route.abort("blockedbyclient");
  });
  await context.addInitScript(() => {
    const attempts: string[] = [];
    Object.defineProperty(window, "__matrixPersistence", { value: attempts });
    // No business data is seeded. Record forbidden writes before denying them.
    for (const key of ["setItem", "removeItem", "clear"] as const)
      Object.defineProperty(Storage.prototype, key, { configurable: true, value: () => { attempts.push("storage." + key); } });
    Object.defineProperty(IDBFactory.prototype, "open", { configurable: true, value: () => {
      attempts.push("indexedDB.open"); throw new Error("No persistent database in practice.");
    } });
    Object.defineProperty(IDBFactory.prototype, "deleteDatabase", { configurable: true, value: () => {
      attempts.push("indexedDB.deleteDatabase"); throw new Error("No persistent database in practice.");
    } });
    // Exercise the real Listen Example gesture through its caption-only route.
    if (window.speechSynthesis) {
      Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => [] });
      Object.defineProperty(window.speechSynthesis, "speak", { value: () => attempts.push("unexpected speech") });
    }
    class ForbiddenRecognition {
      static available() { attempts.push("recognition availability"); return Promise.resolve("unavailable"); }
      constructor() { attempts.push("recognition start"); throw Error("No recognition in practice."); }
    }
    for (const name of ["SpeechRecognition","webkitSpeechRecognition"])
      Object.defineProperty(window, name, { configurable: true, value: ForbiddenRecognition });
    if (navigator.mediaDevices) Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true, value: () => { attempts.push("microphone"); throw Error("No mic in practice."); },
    });
  });
  return async () => {
    expect(network, "non-static browser requests").toEqual([]);
    expect(errors, "runtime errors").toEqual([]);
    expect(await page.evaluate(() => Reflect.get(window, "__matrixPersistence")), "private IO attempts").toEqual([]);
    expect(await page.evaluate(() => localStorage.length), "no direct property writes to localStorage").toBe(0);
  };
}

async function audit(page: Page, stage: string, rootFont: number) {
  await page.evaluate(async () => { await document.fonts.ready; });
  const violations = (await new AxeBuilder({ page }).analyze()).violations
    .filter(v => v.impact === "critical" || v.impact === "serious")
    .map(v => ({ rule: v.id, targets: v.nodes.map(n => n.target) }));
  expect(violations, stage + ": serious / critical accessibility violations").toEqual([]);
  const geometry = await page.evaluate(() => {
    const el = document.documentElement;
    const issues: string[] = [];
    const textSizes = [...document.querySelectorAll<HTMLElement>(
      "[data-testid=audience-adult],[data-testid=audience-learning],[data-testid=audience-language],[data-testid=offline-learning-two],[data-testid=offline-learning-three],[data-testid=offline-learning-exit]"
    )].map(button => [button.dataset.testid, parseFloat(getComputedStyle(button).fontSize)] as const);
    const controls = document.querySelectorAll<HTMLElement>("button, summary, textarea, select, input:not([type=hidden]), a[href]");
    for (const c of controls) {
      if (!c.checkVisibility() || !c.getClientRects().length) continue;
      const rect = c.getBoundingClientRect();
      if (rect.width < 48 || rect.height < 48 || rect.left < -1 || rect.right > el.clientWidth + 1)
        issues.push((c.dataset.testid || c.tagName) + ":" + [rect.left, rect.right, rect.width, rect.height].map(Math.round).join("/"));
    }
    return { font: parseFloat(getComputedStyle(el).fontSize), scroll: Math.max(el.scrollWidth, document.body.scrollWidth), width: el.clientWidth, textSizes, issues };
  });
  expect(geometry.font, stage + ": root scale").toBe(rootFont);
  expect(geometry.scroll, stage + ": page overflow").toBeLessThanOrEqual(geometry.width);
  expect(geometry.issues, stage + ": visible controls must fit and have 48px targets").toEqual([]);
  for (const [id, size] of geometry.textSizes) expect(size, stage + ": scalable control text on " + id).toBe(rootFont);
}

for (const lang of langs) for (const theme of themes) for (const size of sizes) {
  test(`V3 accessible private journey | ${lang} | ${theme} | ${size.width}x${size.height} font ${size.font}`, async ({context,page}) => {
    test.setTimeout(110_000);
    const checkPrivate = await watch(context, page);
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto("/");
    // The language picker has its own preview language. Set theme via the real
    // Display control, return to it, then tap caption preview in the current locale.
    await page.addStyleTag({ content: `html { font-size: ${size.font}px !important; }` });
    const by = (id: string) => page.getByTestId(id);
    await by("start-select-" + lang).click();
    await by("blueprint-display-toggle").click();
    await by("blueprint-theme-" + theme).click();
    await by("audience-language").click();
    await by("start-listen-" + lang).click();
    await expect(by("language-start-screen")).toHaveAttribute("lang",lang);
    await expect(by("language-start-caption")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
    await expect(by("language-start-beta-section")).toHaveCount(0);
    const check = async (label: string) => { await audit(page, label, size.font); await checkPrivate(); };
    await check("LanguageStart");
    await by("start-select-" + lang).click(); await expect(by("audience-gate")).toHaveAttribute("lang",lang);
    await check("AudienceGate");
    await by("audience-learning").click(); await expect(by("offline-learning-practice")).toHaveAttribute("lang",lang);
    await by("offline-learning-two").click(); await expect(by("offline-learning-practice").getByRole("status")).toBeVisible();
    await check("OfflineLearningPractice");
    // The final safety topic includes the longest localized choices. Check its
    // wrong and correct feedback as well as the completion/replay controls.
    await by("offline-learning-next").click();
    for (const correct of [1, 0, 1, 0, 1]) {
      await by(`offline-learning-choice-${correct}`).click();
      await by("offline-learning-next").click();
    }
    await expect(by("offline-learning-lesson")).toHaveAttribute("data-lesson", "scam");
    await by("offline-learning-choice-1").click(); await check("Learning safe messages: try again");
    await by("offline-learning-choice-0").click(); await check("Learning safe messages: correct response");
    await by("offline-learning-next").click(); await check("Learning course completion");
    await by("offline-learning-replay").click();
    await expect(by("offline-learning-lesson")).toHaveAttribute("data-lesson", "stock");
    await by("offline-learning-exit").click(); await by("audience-adult").click(); await expect(by("local-founder-route")).toHaveAttribute("lang",lang);
    await check("FounderLocalJourney: choose a path");
    await by("local-founder-mode-critique").click();
    await by("local-founder-offer").fill("Repair a demo bag 731");
    await by("local-founder-buyer-open").click();
    await expect(by("local-founder-offer")).toHaveValue("Repair a demo bag 731");
    await check("FounderLocalJourney: active idea and buyer check");
    // A named idea plus an explicit, fictional lot reaches the real review:
    // a populated first form by itself would not prove the decision screen.
    await by("local-founder-step-next").click();
    for (const [field, value] of [["unit","repair"],["quantity","2"],["minutesPerUnit","20"],["availableMinutes","60"]])
      await by("local-founder-" + field).fill(value);
    await by("local-founder-step-next").click();
    await by("local-founder-cash-noSpend").click();
    await by("local-founder-review-offer").click();
    const details = by("local-founder-review-details");
    await expect(details).toBeVisible();
    if (!(await details.evaluate(el => (el.parentElement as HTMLDetailsElement).open))) await details.click();
    await expect(by("local-founder-authored-offer")).toBeVisible();
    await expect(by("local-founder-authored-offer")).toHaveText("Repair a demo bag 731");
    await expect(by("local-founder-idea-difference-toggle")).toBeVisible();
    await by("local-founder-idea-difference-toggle").click();
    await expect(by("local-founder-idea-difference-toggle")).toHaveAttribute("aria-expanded","true");
    await check("FounderLocalJourney: reviewed decision and active idea check");
    await by("local-founder-amounts-visibility").click();
    await expect(by("local-founder-offer")).toHaveCount(0);
    expect(await by("local-founder-route").evaluate(e => e.outerHTML)).not.toContain("731");
    await check("FounderLocalJourney: hide amounts");
  });
}
