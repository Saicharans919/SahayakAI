import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });
const local = (page: Page, part: string) => page.getByTestId("local-founder-" + part);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const width of [320, 375] as const) {
  test(`Discovery and no-spend demand check at ${width}px: private typed entry, no simulated paid orders`, async ({ page, context }) => {
    const errors: string[] = [], requests: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    // Static frontend only; a hidden backend call is a test failure, even if
    // the app handles the denial and otherwise renders correctly.
    await context.route("**/*", async route => {
      const r = route.request(), u = new URL(r.url());
      if (r.method() === "GET" && u.origin === "http://127.0.0.1:4173" &&
          (u.pathname === "/" || /^\/assets\/[^/]+$/.test(u.pathname) ||
            ["/icon.svg", "/favicon.ico", "/manifest.webmanifest", "/registerSW.js", "/sw.js"].includes(u.pathname))) return route.continue();
      requests.push(r.method() + " " + u.origin + u.pathname);
      return route.abort("blockedbyclient");
    });
    await context.addInitScript(() => {
      const audit: string[] = [];
      Reflect.set(window, "__discoveryWrites", audit);
      const write = Storage.prototype.setItem, open = IDBFactory.prototype.open;
      Storage.prototype.setItem = function(key, value) { audit.push("Storage:" + key); return write.call(this, key, value); };
      IDBFactory.prototype.open = function(...args: Parameters<typeof open>) { audit.push("IDB"); return open.apply(this, args); };
    });
    await page.setViewportSize({ width, height: 812 });
    await page.goto("/#/f01");
    await expect(page.getByTestId("language-start-screen")).toBeVisible();
    await expect(page.getByTestId("f01-flow")).toHaveCount(0);
    await page.getByTestId("start-select-te").click();
    await page.getByTestId("audience-adult").click();
    await expect(local(page, "mode-discover")).toBeVisible();
    await local(page, "mode-discover").click();
    await expect(local(page, "skill")).toHaveValue("");
    await expect(local(page, "offer")).toHaveValue("");
    await local(page, "step-next").click();
    await expect(local(page, "quantity")).toHaveValue("");
    await expect(local(page, "availableMinutes")).toHaveValue("");
    await local(page, "step-back").click();
    const skill = "Fictional bag strap repairing";
    await local(page, "skill").fill(skill);
    await local(page, "skill-observation-open").click();
    await expect(local(page, "skill-observation-words")).toHaveText(skill);
    await local(page, "discovery-open").click();
    await local(page, "discovery-time-yes").click();
    await local(page, "discovery-tools-yes").click();
    await local(page, "discovery-person-unsure").click();
    await local(page, "discovery-reviewCosts").click();
    await expect(local(page, "discovery-oneExample")).toHaveAttribute("data-cash", "noSpend");
    await expect(local(page, "discovery-oneExample")).toHaveAttribute("data-scope", "usingWhatYouHave");
    await local(page, "discovery-choose-oneExample").click();
    await expect(local(page, "discovery-preview")).toContainText(skill);
    await local(page, "discovery-use").click();
    expect(await local(page, "offer").inputValue()).toContain(skill);
    await local(page, "step-next").click();
    await expect(local(page, "quantity")).toHaveValue("");
    await local(page, "step-next").click();
    await local(page, "review-offer").click();
    await expect(local(page, "scenario-cash")).toHaveAttribute("data-cash-state", "noSpend");
    await expect(local(page, "decision-basis-evidence")).toHaveAttribute("data-grade", "noneAdmitted");
    expect(await overflow(page)).toBeLessThanOrEqual(1);

    // The old setup/compliance guest hashes may not open legacy flows.
    await page.evaluate(async () => { await new Promise<void>(resolve => { window.addEventListener("hashchange", () => resolve(), { once: true }); location.hash = "#/f02"; }); });
    await expect(local(page, "route")).toBeVisible();
    await expect(page.getByTestId("f01-flow")).toHaveCount(0);
    await expect(page.getByTestId("f02-flow")).toHaveCount(0);
    await local(page, "begin-practice").click();
    await local(page, "customer-open").click();
    await expect(local(page, "customer-panel")).toBeVisible();
    await expect(local(page, "handover-handedOver")).toHaveCount(0);
    await expect(local(page, "receipt")).toHaveCount(0);
    await local(page, "cycle-paper-pause").click();
    await expect(local(page, "cycle-paper-step")).toBeVisible();
    await expect(local(page, "next-receipt")).toHaveCount(0);

    for (const id of ["toggle-asr-outage", "save-pin-demo-btn", "sim-30-family-replies", "cofounder-workspace"])
      await expect(page.getByTestId(id)).toHaveCount(0);
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => Reflect.get(window, "__discoveryWrites"))).toEqual([]);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}
