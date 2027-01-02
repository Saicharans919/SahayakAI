import { expect, test, type BrowserContext, type Page } from "@playwright/test";

// V3 production-entry acceptance, deliberately separate from the legacy signed-in
// fixture suite. Static assets are permitted; every application/network request
// is denied AND recorded. This suite does not use a real account or provider.
test.use({ serviceWorkers: "block" });

const locales = ["en", "te", "hi"] as const;
type Locale = (typeof locales)[number];
const protectedHashes = ["f01", "f02", "f03", "f04", "f05", "bill", "business", "auth", "qa"] as const;
const sentinel = "SYNTHETIC-ADULT-RECORD-593128";
const local = (page: Page, name: string) => page.getByTestId("local-founder-" + name);
async function directHash(page: Page, destination: string) {
  await page.evaluate(async hash => {
    const next = "#/" + hash;
    if (location.hash !== next) {
      await new Promise<void>(resolve => {
        window.addEventListener("hashchange", () => resolve(), { once: true });
        location.hash = next;
      });
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
  }, destination);
}
const absentAdult = async (page: Page) => {
  for (const id of ["local-founder-route", "cofounder-workspace", "home-money-summary", "read-bill-view", "desktop-sidebar-nav", "bottom-nav", "open-qa-inspector", "auth-screen", "my-business-view", "blueprint-owner-entry"]) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
  await expect(page.locator("[data-testid^=f01-], [data-testid^=f02-], [data-testid^=f03-], [data-testid^=f04-], [data-testid^=f05-]")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(sentinel);
};

async function boundary(context: BrowserContext, page: Page, seedAdult = false, strictGated = false) {
  const unexpectedRequests: string[] = [];
  const assetPaths: string[] = [];
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await context.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    const staticFile = url.pathname === "/" || url.pathname === "/index.html" ||
      /^\/assets\/[\w.%-]+\.(js|css|woff2?|svg|png|webp|jpg|ico)$/i.test(url.pathname) ||
      ["/icon.svg", "/favicon.ico", "/manifest.webmanifest", "/registerSW.js", "/sw.js"].includes(url.pathname) ||
      /^\/workbox-[\w-]+\.js$/.test(url.pathname);
    if (req.method() === "GET" && url.origin === "http://127.0.0.1:4173" && staticFile && !url.search) {
      assetPaths.push(url.pathname);
      await route.continue();
    } else {
      unexpectedRequests.push(req.method() + " " + url.origin + url.pathname);
      await route.abort("blockedbyclient");
    }
  });
  await context.addInitScript(({ seed, marker, gated }) => {
    // Setup synthetic prior-adult records before instrumentation to distinguish
    // setup from app writes. These are never real tokens/customer records.
    const storageWrite = Storage.prototype.setItem;
    if (seed) {
      storageWrite.call(localStorage, "sahayak_auth_token", marker + "-fake-token");
      storageWrite.call(localStorage, "sahayak_cofounder_state", JSON.stringify({ offeringName: marker }));
      storageWrite.call(sessionStorage, "sahayak_session_locked", marker);
    }

    const audit: string[] = [];
    Object.defineProperty(window, "__v3BoundaryAudit", { value: audit });
    const record = (kind: string) => audit.push(kind);
    // Detect even a transient adult mount rather than only checking the
    // settled screen after hash navigation.
    if (gated) {
      let reported = false;
      const watch = new MutationObserver(() => {
        if (!reported && (document.querySelector("[data-testid=local-founder-route],[data-testid=cofounder-workspace],[data-testid=home-money-summary],[data-testid=blueprint-owner-entry],[data-testid=read-bill-view],[data-testid=auth-screen],[data-testid=my-business-view],[data-testid^=f01-],[data-testid^=f02-],[data-testid^=f03-],[data-testid^=f04-],[data-testid^=f05-]") ||
          document.body?.innerText.includes(marker))) {
          reported = true;
          record("adult DOM mounted before explicit adult choice");
        }
      });
      watch.observe(document, { childList: true, subtree: true, characterData: true });
    }
    Storage.prototype.setItem = function (key, value) {
      record("storage.setItem:" + key);
      return storageWrite.call(this, key, value);
    };
    const getItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      if (!["sahayak_lang", "sahayak_theme"].includes(key)) record("storage.getItem:" + key);
      return getItem.call(this, key);
    };
    // Removing old records is a privacy action, not a business-data write.
    // Any IDB open is still forbidden before explicit owner opt-in.
    const openDB = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args: Parameters<typeof openDB>) {
      record("indexedDB.open");
      return openDB.apply(this, args);
    };
    const tx = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args: Parameters<typeof tx>) {
      if (args[1] === "readwrite") record("indexedDB.readwrite");
      return tx.apply(this, args);
    };
    const nativeFetch = window.fetch;
    window.fetch = (...args) => {
      record("fetch");
      return nativeFetch(...args);
    };
    const nativeXhr = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (...args: Parameters<typeof nativeXhr>) {
      record("xhr.send");
      return nativeXhr.apply(this, args);
    };
    const sendBeacon = navigator.sendBeacon;
    if (sendBeacon) {
      navigator.sendBeacon = function (...args: Parameters<typeof sendBeacon>) {
        record("sendBeacon");
        return sendBeacon.apply(this, args);
      };
    }
    if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices.getUserMedia = async () => {
        record("media.getUserMedia");
        throw new DOMException("QA denies microphone and camera", "NotAllowedError");
      };
    }
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition = () => { record("geolocation.getCurrentPosition"); };
      navigator.geolocation.watchPosition = () => { record("geolocation.watchPosition"); return 1; };
    }
    if (typeof WebSocket !== "undefined") {
      window.WebSocket = new Proxy(WebSocket, { construct() { record("websocket"); throw new Error("QA denies WebSocket"); } });
    }
    if ("EventSource" in window) {
      window.EventSource = new Proxy(EventSource, { construct() { record("eventsource"); throw new Error("QA denies EventSource"); } });
    }
    // Local voice captions may be previewed. Do not emit sound from the test.
    if (window.speechSynthesis) window.speechSynthesis.speak = () => {};
  }, { seed: seedAdult, marker: sentinel, gated: strictGated });
  return async () => {
    const events = await page.evaluate(() =>
      Reflect.get(window, "__v3BoundaryAudit") as string[]
    );
    expect(unexpectedRequests, "all non-static request attempts").toEqual([]);
    expect(events, "private route attempted non-static IO or a storage write/read of adult data").toEqual([]);
    expect(pageErrors, "browser errors").toEqual([]);
    expect(assetPaths.filter(p => /anek-(kannada|tamil|malayalam)/i.test(p)), "disabled beta fonts must not be fetched").toEqual([]);
  };
}

async function selectLanguage(page: Page, locale: Locale) {
  const start = page.getByTestId("language-start-screen");
  await expect(start).toBeVisible();
  for (const beta of ["kn", "ta", "ml"]) {
    await expect(page.getByTestId("start-select-" + beta)).toHaveCount(0);
  }
  await page.getByTestId("start-select-" + locale).click();
  await expect(page.getByTestId("audience-gate")).toBeVisible();
}

async function adult(page: Page, locale: Locale) {
  await selectLanguage(page, locale);
  await page.getByTestId("audience-adult").click();
  await expect(local(page, "route")).toBeVisible();
  await expect(local(page, "route")).toHaveAttribute("lang", locale);
  await expect(local(page, "mode-critique")).toBeVisible();
  await expect(local(page, "mode-operate")).toBeVisible();
  await expect(page.getByTestId("cofounder-workspace")).toHaveCount(0);
  await expect(page.getByTestId("desktop-sidebar-nav")).toHaveCount(0);
}

for (const locale of locales) {
  test(`${locale}: direct unknown and learning routes cannot hydrate or display an earlier adult account`, async ({ context, page }) => {
    test.setTimeout(60_000);
    const verify = await boundary(context, page, true, true);
    await page.goto("/#/f04");
    await absentAdult(page);
    await selectLanguage(page, locale);
    for (const destination of protectedHashes) {
      await directHash(page, destination);
      await expect(page.getByTestId("audience-gate")).toBeVisible();
      await absentAdult(page);
    }
    await page.getByTestId("audience-learning").click();
    await expect(page.getByTestId("offline-learning-practice")).toBeVisible();
    await expect(page.getByTestId("offline-learning-practice").locator("input[type=file]")).toHaveCount(0);
    await expect(page.getByTestId("offline-learning-practice").locator("button[data-testid*=mic], button[data-testid*=camera]")).toHaveCount(0);
    for (const destination of protectedHashes) {
      await directHash(page, destination);
      await expect(page.getByTestId("offline-learning-practice")).toBeVisible();
      await absentAdult(page);
    }
    await page.getByTestId("offline-learning-three").click();
    const retry = await page.getByTestId("offline-learning-practice").getByRole("status").innerText();
    await page.getByTestId("offline-learning-two").click();
    const answer = page.getByTestId("offline-learning-practice").getByRole("status");
    await expect(answer).toContainText(/5\s+[-−]\s+3\s*=\s*2/);
    await expect(answer).toContainText("45");
    await expect(answer).not.toHaveText(retry);
    // Traverse the whole local course on the real language/audience route; wrong
    // choices cannot advance, and returning to a prior topic clears its answer.
    await page.getByTestId("offline-learning-next").click();
    await expect(page.getByTestId("offline-learning-lesson")).toHaveAttribute("data-lesson", "idea");
    for (const [lesson, correct] of [["idea", 1], ["price", 0], ["change", 1], ["saving", 0], ["payment", 1], ["scam", 0]] as const) {
      await expect(page.getByTestId("offline-learning-lesson")).toHaveAttribute("data-lesson", lesson);
      await expect(page.getByTestId("offline-learning-next")).toHaveCount(0);
      await page.getByTestId(`offline-learning-choice-${correct === 0 ? 1 : 0}`).click();
      await expect(answer).toBeVisible();
      await expect(page.getByTestId("offline-learning-next")).toHaveCount(0);
      await page.getByTestId("offline-learning-retry").click();
      await expect(answer).toHaveCount(0);
      await page.getByTestId(`offline-learning-choice-${correct}`).click();
      await expect(answer).toBeVisible();
      await expect(page.getByTestId("offline-learning-practice").locator("input,textarea,a[href],form,audio,video,iframe")).toHaveCount(0);
      await absentAdult(page);
      await page.getByTestId("offline-learning-next").click();
    }
    await expect(page.getByTestId("offline-learning-done")).toBeVisible();
    await page.getByTestId("offline-learning-previous").click();
    await expect(page.getByTestId("offline-learning-lesson")).toHaveAttribute("data-lesson", "scam");
    await expect(answer).toHaveCount(0);
    await page.getByTestId("offline-learning-choice-0").click();
    await page.getByTestId("offline-learning-next").click();
    await page.getByTestId("offline-learning-replay").click();
    await expect(page.getByTestId("offline-learning-lesson")).toHaveAttribute("data-lesson", "stock");
    await expect(answer).toHaveCount(0);
    await page.getByTestId("offline-learning-two").click();
    await page.getByTestId("offline-learning-next").click();
    await page.getByTestId("offline-learning-restart").click();
    await expect(page.getByTestId("offline-learning-lesson")).toHaveAttribute("data-lesson", "stock");
    await expect(answer).toHaveCount(0);
    await page.getByTestId("offline-learning-exit").click();
    await page.getByTestId("audience-learning").click();
    await expect(page.getByTestId("offline-learning-lesson")).toHaveAttribute("data-lesson", "stock");
    await expect(answer).toHaveCount(0);
    await page.getByTestId("offline-learning-exit").click();
    await expect(page.getByTestId("audience-gate")).toBeVisible();
    await absentAdult(page);
    await verify();
    // Returning directly through a full navigation remains unknown; the
    // audience must not be resurrected from a previous account or local state.
    await directHash(page, "business");
    await page.reload();
    await expect(page.getByTestId("language-start-screen")).toBeVisible();
    await absentAdult(page);
    await verify();
  });
}

test("language example is caption/local only, before any audience or consent", async ({ page, context }) => {
  const verify = await boundary(context, page);
  await page.goto("/");
  await page.getByTestId("start-listen-te").click();
  await expect(page.getByTestId("language-start-caption")).toBeVisible();
  await page.getByTestId("start-listen-hi").click();
  await expect(page.getByTestId("language-start-caption")).toBeVisible();
  await absentAdult(page);
  await verify();
});

const authoredOffer: Record<Locale, string> = {
  en: "Fictional umbrella-rib repair with a 731-mark test",
  te: "Godugu repair నైపుణ్యం marker 731",
  hi: "Chhatri repair सिलाई marker 731",
};
const work = "Kurnool";
const sell = "Markapur";
const clickLocal = (page: Page, key: string) => local(page, key).click();
const fillLocal = (page: Page, key: string, value: string) => local(page, key).fill(value);
const grade = (page: Page, key: string, value: string) =>
  expect(local(page, "decision-basis-" + key)).toHaveAttribute("data-grade", value);

async function enterTypedService(page: Page, locale: Locale) {
  // Do not assert automatic NLU: the founder explicitly confirms the literal
  // they typed, and separately states the work and selling areas.
  const literal = authoredOffer[locale];
  await fillLocal(page, "opening-line", literal);
  await clickLocal(page, "mode-critique");
  await clickLocal(page, "opening-reuse-offer");
  await expect(local(page, "opening-reuse-literal")).toHaveText(literal);
  await clickLocal(page, "opening-reuse-confirm");
  await expect(local(page, "offer")).toHaveValue(literal);
  await clickLocal(page, "step-next");
  await fillLocal(page, "unit", "repair");
  await fillLocal(page, "quantity", "3");
  await fillLocal(page, "availableMinutes", "70");
  await fillLocal(page, "minutesPerUnit", "20");
  await clickLocal(page, "step-next");
  await local(page, "scope").locator("summary").click();
  await fillLocal(page, "work", work);
  await fillLocal(page, "sell", sell);
  await clickLocal(page, "source-not-applicable");
  await fillLocal(page, "asOf", "2032-02-29");
}

for (const locale of locales) {
  test(`${locale}: typed service, manually scoped review, two paper payment outcomes, masking, reconnect and fresh reload`, async ({ page, context }) => {
    const verify = await boundary(context, page);
    await page.goto("/");
    await adult(page, locale);
    await enterTypedService(page, locale);

    // First hold missing costs. Then a deliberately entered assumption, not
    // evidence, gives exactly three repairs * 37.21 = 111.63 of upfront cost.
    await clickLocal(page, "review-offer");
    await grade(page, "evidence", "noneAdmitted");
    await grade(page, "cost", "unknown");
    await expect(local(page, "begin-practice")).toHaveCount(0);
    await clickLocal(page, "edit");
    await clickLocal(page, "jump-2");
    await clickLocal(page, "cash-estimate");
    await fillLocal(page, "unitCost", "37.21");
    await clickLocal(page, "terms-noOther");
    await fillLocal(page, "businessCash", "309.23");
    await clickLocal(page, "review-offer");
    const details = local(page, "review-details");
    await expect(details).toBeVisible();
    if (!(await details.evaluate(el => (el.parentElement as HTMLDetailsElement).open))) await details.click();
    await expect(local(page, "authored-offer")).toBeVisible();
    await expect(local(page, "authored-offer")).toHaveText(authoredOffer[locale]);
    await expect(local(page, "accepted-capacity")).toHaveAttribute("data-capacity", "3");
    await grade(page, "quantity", "founderReviewed");
    const cash = (await local(page, "scenario-cash").innerText()).replace(/[०-९]/g, n => String(n.charCodeAt(0) - 0x0966))
      .replace(/[౦-౯]/g, n => String(n.charCodeAt(0) - 0x0c66));
    expect(cash).toContain("111.63");
    await grade(page, "cost", "assumption");
    await grade(page, "evidence", "noneAdmitted");
    await expect(local(page, "reviewed-scope").locator("summary")).toBeVisible();
    await local(page, "reviewed-scope").locator("summary").click();
    await expect(local(page, "reviewed-work")).toContainText(work);
    await expect(local(page, "reviewed-sell")).toContainText(sell);

    await clickLocal(page, "begin-practice");
    await clickLocal(page, "handover-handedOver");
    await clickLocal(page, "payment-unpaid");
    await clickLocal(page, "next-receipt");
    await expect(local(page, "receipt")).toHaveAttribute("data-reason", "collectionOpen");
    await grade(page, "outcome", "unsettled");
    const firstRevision = await local(page, "receipt").getAttribute("data-case-revision");

    await clickLocal(page, "edit");
    await expect(local(page, "offer")).toHaveValue(authoredOffer[locale]);
    // Edit/undo still requires a fresh reviewed case: the former receipt must
    // never become current just because the founder restores the same words.
    await clickLocal(page,"jump-2");
    const scope = local(page, "scope");
    if (!(await scope.evaluate(el => (el as HTMLDetailsElement).open))) await scope.locator("summary").click();
    await fillLocal(page, "sell", "Vijayawada");
    await fillLocal(page, "sell", sell);
    await expect(local(page, "receipt")).toHaveCount(0);
    await clickLocal(page, "review-offer");
    await grade(page, "cost", "unknown");
    await expect(local(page, "begin-practice")).toHaveCount(0);
    await clickLocal(page, "edit");
    await clickLocal(page, "jump-2");
    await clickLocal(page, "terms-noOther");
    await clickLocal(page, "review-offer");
    await grade(page, "cost", "assumption");
    await grade(page, "evidence", "noneAdmitted");
    await clickLocal(page, "begin-practice");
    await clickLocal(page, "handover-handedOver");
    await clickLocal(page, "payment-cash");
    await clickLocal(page, "next-receipt");
    await grade(page, "outcome", "paidInPractice");
    expect(await local(page, "receipt").getAttribute("data-case-revision")).not.toBe(firstRevision);

    await clickLocal(page, "amounts-visibility");
    await expect(local(page, "receipt")).toHaveCount(0);
    await expect(local(page, "decision-basis-section")).toHaveCount(0);
    await expect(local(page, "masked-outcome")).toBeVisible();
    const maskedMarkup = await local(page, "route").evaluate(el => el.outerHTML);
    for (const secret of [authoredOffer[locale], "731", "37.21", "309.23", "111.63", work, sell, "₹"]) {
      expect(maskedMarkup).not.toContain(secret);
    }
    await context.setOffline(true);
    await clickLocal(page, "amounts-visibility");
    await grade(page, "outcome", "paidInPractice");
    await context.setOffline(false);
    await grade(page, "evidence", "noneAdmitted");
    await verify();
    // Service workers are deliberately blocked in this gate; this is a
    // reconnect/reload test, not a claim of offline cold-start availability.
    await page.reload();
    await expect(page.getByTestId("language-start-screen")).toBeVisible();
    await absentAdult(page);
    await adult(page, locale);
    await expect(local(page, "opening-line")).toHaveValue("");
    await expect(local(page, "receipt")).toHaveCount(0);
    await verify();
  });

  test(`${locale}: returning operator chooses quick path but never hydrates live records`, async ({ page, context }) => {
    const verify = await boundary(context, page, true);
    await page.goto("/");
    await adult(page, locale);
    await clickLocal(page, "mode-operate");
    await expect(local(page, "skill")).toHaveCount(0);
    await expect(local(page, "offer")).toHaveValue("");
    await fillLocal(page, "offer", "Fictional returning repair service");
    await clickLocal(page,"step-next");
    await fillLocal(page, "unit", "repair");
    await fillLocal(page, "quantity", "2");
    await fillLocal(page, "minutesPerUnit", "20");
    await fillLocal(page, "availableMinutes", "60");
    await clickLocal(page,"step-next");
    await clickLocal(page, "cash-noSpend");
    await clickLocal(page, "review-offer");
    await grade(page, "cost", "noSpend");
    await clickLocal(page, "begin-practice");
    await clickLocal(page, "handover-handedOver");
    await clickLocal(page, "payment-cash");
    await clickLocal(page, "next-receipt");
    await grade(page, "outcome", "paidInPractice");
    await clickLocal(page, "choose-keepRunning");
    await expect(local(page, "receipt")).toHaveAttribute("data-chosen", "keepRunning");
    await expect(page.locator("body")).not.toContainText(sentinel);
    await verify();
  });
}

async function verifyGeometry(page: Page, regionTestId: string) {
  const audit = await page.getByTestId(regionTestId).evaluate(root => {
    const viewport = document.documentElement.clientWidth;
    const controls = Array.from(root.querySelectorAll("button, summary, input:not([type=hidden]), textarea, select"))
      .filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden");
    const defects: string[] = [];
    for (const element of controls) {
      const r = element.getBoundingClientRect();
      const name = element.getAttribute("data-testid") || element.tagName;
      const style = getComputedStyle(element);
      if (r.width < 47.75 || r.height < 47.75) defects.push(name + " target:" + r.width + "x" + r.height);
      if (r.left < -0.75 || r.right > viewport + 0.75) defects.push(name + " horizontal viewport clipping");
      // Text inputs may intentionally scroll their entered text. The control
      // itself must fit, and button & disclosure labels must never clip.
      if (element.tagName === "BUTTON" || element.tagName === "SUMMARY") {
        if (style.textOverflow === "ellipsis" || element.scrollWidth > element.clientWidth + 1 ||
            element.scrollHeight > element.clientHeight + 1) defects.push(name + " clipped label");
      }
    }
    return { defects, viewport, rootScrollWidth: root.scrollWidth, pageScrollWidth: document.documentElement.scrollWidth };
  });
  expect(audit.defects, regionTestId + " responsive controls").toEqual([]);
  expect(audit.rootScrollWidth).toBeLessThanOrEqual(audit.viewport + 1);
  expect(audit.pageScrollWidth).toBeLessThanOrEqual(audit.viewport + 1);
}

for (const locale of locales) {
  for (const theme of ["light", "dark", "high-contrast"] as const) {
    test(`${locale}: ${theme} 320px doubled text and 1440px keyboard journey`, async ({ page, context }) => {
      const verify = await boundary(context, page);
      await page.setViewportSize({ width: 320, height: 720 });
      await page.goto("/");
      // Browser-level CSS text scaling stress fixture (not mobile OS settings).
      await page.addStyleTag({ content: "html, body { font-size: 32px !important; }" });
      expect(await page.locator("html").evaluate(el => getComputedStyle(el).fontSize)).toBe("32px");
      await page.evaluate(() => document.fonts.ready);
      await verifyGeometry(page, "language-start-screen");
      await selectLanguage(page, locale);
      await page.getByTestId("blueprint-display-toggle").click();
      await page.getByTestId("blueprint-theme-" + theme).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await verifyGeometry(page, "blueprint-entry");
      await page.getByTestId("audience-learning").click();
      await verifyGeometry(page, "blueprint-entry");
      await page.getByTestId("offline-learning-exit").click();
      await page.getByTestId("audience-adult").click();
      await verifyGeometry(page, "blueprint-entry");
      await clickLocal(page, "mode-critique");
      await clickLocal(page,"jump-2");
      await local(page, "scope").locator("summary").click();
      await clickLocal(page, "cash-estimate");
      await verifyGeometry(page, "blueprint-entry");

      await page.setViewportSize({ width: 1440, height: 900 });
      // Restore default text size for desktop keyboard walkthrough.
      await page.evaluate(() => {
        for (const sheet of document.querySelectorAll("style"))
          if (sheet.textContent === "html, body { font-size: 32px !important; }") sheet.remove();
      });
      await verifyGeometry(page, "blueprint-entry");
      // A real keyboard action from the preceding heading must eventually reach
      // the offer field and the explicit Review button without pointer clicks.
      await local(page,"jump-0").focus();
      await page.keyboard.press("Enter");
      await local(page, "route").locator("h1").focus();
      const focusHistory: string[] = [];
      for (let n = 0; n < 90; n++) {
        await page.keyboard.press("Tab");
        const current = await page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? "");
        focusHistory.push(current);
        if(current==="local-founder-step-next")await page.keyboard.press("Enter");
        if (current === "local-founder-review-offer") break;
      }
      expect(focusHistory).toContain("local-founder-offer");
      expect(focusHistory).toContain("local-founder-review-offer");
      await verify();
    });
  }
}
