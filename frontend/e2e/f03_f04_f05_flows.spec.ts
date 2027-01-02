import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });
const local = (page: Page, part: string) => page.getByTestId("local-founder-" + part);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const westernDigits = (value: string) => value.replace(/[\u0966-\u096f]/g, digit => String(digit.charCodeAt(0) - 0x0966))
  .replace(/[\u0c66-\u0c6f]/g, digit => String(digit.charCodeAt(0) - 0x0c66));

for (const width of [320, 375] as const) {
  test(`Private finance and cancellation practice at ${width}px; legacy money, bill and scheme routes denied`, async ({ page, context }) => {
    const errors: string[] = [], requests: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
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
      Reflect.set(window, "__operatingWrites", audit);
      const write = Storage.prototype.setItem, open = IDBFactory.prototype.open;
      Storage.prototype.setItem = function(key, value) { audit.push("Storage:" + key); return write.call(this, key, value); };
      IDBFactory.prototype.open = function(...args: Parameters<typeof open>) { audit.push("IDB"); return open.apply(this, args); };
    });
    await page.setViewportSize({ width, height: 812 });
    await page.goto("/");
    await page.getByTestId("start-select-te").click();
    await page.getByTestId("audience-adult").click();
    await local(page, "mode-operate").click();
    const offer = "Fictional basket handle repair";
    await local(page, "offer").fill(offer);
    await local(page, "step-next").click();
    await local(page, "unit").fill("repair");
    await local(page, "quantity").fill("2");
    await local(page, "availableMinutes").fill("60");
    await local(page, "minutesPerUnit").fill("20");
    await local(page, "step-next").click();
    await local(page, "scope").locator("summary").click();
    await local(page, "work").fill("Fictional work area");
    await local(page, "sell").fill("Fictional sale area");
    await local(page, "asOf").fill("2031-05-04");
    await local(page, "cash-estimate").click();
    await local(page, "unitCost").fill("51.33");
    await local(page, "terms-noOther").click();
    await local(page, "businessCash").fill("140");
    await local(page, "review-offer").click();
    const details = local(page, "review-details");
    await expect(details).toBeVisible();
    if (!(await details.evaluate(el => (el.parentElement as HTMLDetailsElement).open))) await details.click();
    await expect(local(page, "cycle-toggle")).toBeVisible();
    await expect(local(page, "decision-basis-evidence")).toHaveAttribute("data-grade", "noneAdmitted");
    await expect(local(page, "accepted-capacity")).toHaveAttribute("data-capacity", "3");

    // Explicit itemized founder assumption, not a default profit, real cash,
    // or an estimate taken from a revoked/unavailable quote.
    await local(page, "cycle-toggle").click();
    await local(page, "cycle-namedPurchase-basis").selectOption("notApplicable");
    for (const row of ["otherInputs", "buyerSide", "otherUpfront"])
      await local(page, "cycle-" + row + "-basis").selectOption("notApplicable");
    await local(page, "cycle-paidWork-basis").selectOption("wholeCycle");
    await local(page, "cycle-paidWork-amount").fill("102.66");
    await local(page, "cycle-cap").fill("120");
    await local(page, "cycle-cash").fill("102.65");
    await local(page, "cycle-coverage").check();
    await local(page, "cycle-review").click();
    await expect(local(page, "cycle-authority")).toHaveAttribute("data-status", "overCash");
    expect(westernDigits(await local(page, "cycle-cash-gap").innerText())).toContain("0.01");
    await expect(local(page, "begin-practice")).toHaveCount(0);
    expect(await overflow(page)).toBeLessThanOrEqual(1);

    await local(page, "cycle-cash").fill("102.66");
    await expect(local(page, "cycle-total")).toHaveCount(0);
    await local(page, "cycle-review").click();
    await expect(local(page, "cycle-authority")).toHaveAttribute("data-status", "fitsThisCycle");
    await local(page, "begin-practice").click();
    await local(page, "handover-buyerCancelled").click();
    await expect(local(page, "payment-cash")).toHaveCount(0);
    await expect(local(page, "payment-unpaid")).toHaveCount(0);
    await local(page, "next-receipt").click();
    await expect(local(page, "receipt")).toHaveAttribute("data-reason", "buyerCancelled");
    await expect(local(page, "decision-basis-outcome")).toHaveAttribute("data-grade", "cancelled");
    await expect(local(page, "decision-basis-cost")).toHaveAttribute("data-grade", "notApplied");
    await expect(local(page, "choose-keepRunning")).toHaveCount(0);
    await local(page, "choose-pause").click();
    await expect(local(page, "receipt")).toHaveAttribute("data-chosen", "pause");

    // A guest cannot use a direct hash to open a real ledger, bill upload,
    // storefront, application or scheme lookup and bypass the owner gate.
    for (const hash of ["f03", "f04", "f05", "bill", "business", "auth"]) {
      await page.evaluate(async h => { await new Promise<void>(resolve => { window.addEventListener("hashchange", () => resolve(), { once: true }); location.hash = "#/" + h; }); }, hash);
      await expect(local(page, "receipt")).toHaveAttribute("data-reason", "buyerCancelled");
      for (const id of ["f03-flow", "f04-flow", "f05-flow", "read-bill-view", "my-business-view", "auth-screen",
        "entry-save-offline-btn", "public-storefront-card", "connect-referral-card", "scan-injection-test-btn"])
        await expect(page.getByTestId(id)).toHaveCount(0);
    }
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => Reflect.get(window, "__operatingWrites"))).toEqual([]);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}
