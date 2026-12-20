/* Invoked explicitly by the local CLI's --browser-test; no regular profile. */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { expect } = require("@playwright/test");

const prefix = "founder-canvas-plan-review-";
const cases = [
  ["notStarted", "notStarted", "not-reviewed", "pickBuyer"],
  ["incomplete", "unchecked", "not-reviewed", "pickSignal"],
  ["entered", "self_reviewed", "reviewed", "watchSignal"],
  ["skipped", "skipped", "not-reviewed", "pickSignal"],
  ["masked", "self_reviewed", "reviewed", "watchSignal"],
];
function study(page, part) { return page.getByTestId(prefix + part); }

module.exports = async function browserTest(port, assets, scratch, hasFont) {
  const executablePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  assert.ok(fs.existsSync(executablePath), "This optional Windows test requires already installed Chrome");
  const origin = "http://127.0.0.1:" + port;
  const context = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(scratch, "chrome-")), {
    executablePath, headless: true, viewport: { width: 320, height: 800 }, serviceWorkers: "block",
    args: ["--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-pings",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });
  const requests = new Set(), forbidden = [], faults = [];
  try {
    await context.route("**/*", route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === origin && req.method() === "GET" && !url.search &&
          (url.pathname === "/" || assets.has(url.pathname))) {
        requests.add(url.pathname);
        return route.continue();
      }
      forbidden.push(req.method() + " " + url.origin + url.pathname);
      return route.abort("blockedbyclient");
    });
    await context.exposeBinding("recordReviewAttempt", (_source, name) => { faults.push(name); });
    await context.addInitScript(() => {
      const trap = name => () => { void window.recordReviewAttempt(name); throw Error(name); };
      for (const key of ["setItem", "removeItem", "clear"]) Storage.prototype[key] = trap("storage." + key);
      indexedDB.open = trap("idb.open");
      caches.open = trap("cache.open");
      navigator.serviceWorker.register = trap("sw.register");
      if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = trap("media microphone");
      if (window.speechSynthesis) window.speechSynthesis.speak = trap("speech synthesis");
    });
    const page = context.pages()[0] || await context.newPage();
    page.on("pageerror", error => { faults.push(error.message); });
    await page.goto(origin + "/");
    await expect(page.locator("html")).toHaveAttribute("lang", "mr-IN");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/\p{Script=Devanagari}/u);
    await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
    assert.equal(await page.locator("html").evaluate(el => getComputedStyle(el).fontSize), "32px");
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    if (hasFont) {
      const devtools = await context.newCDPSession(page);
      await devtools.send("DOM.enable");
      await devtools.send("CSS.enable");
      const { root } = await devtools.send("DOM.getDocument");
      const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#mr-review-title" });
      const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
      assert.ok(fonts.some(font => font.familyName.includes("Anek Devanagari") && font.isCustomFont && font.glyphCount > 0),
        "The actual Marathi heading should render in the local Devanagari font");
    }

    const select = page.locator("#mr-review-scenario");
    await expect(select).toHaveValue("incomplete");
    // Keyboard controls throughout, rather than setting React state directly.
    await select.focus();
    await select.press("Home");
    for (const [name, operating, signal, next] of cases) {
      await expect(select).toHaveValue(name);
      const cost = name === "masked" ? "entered" : name;
      await expect(study(page, "cost-status")).toHaveAttribute("data-status", cost);
      await expect(study(page, "operating-status")).toHaveAttribute("data-status", operating);
      await expect(study(page, "signal")).toHaveAttribute("data-status", signal);
      await expect(study(page, "next")).toHaveAttribute("data-next", next);
      await expect(study(page, "hidden")).toHaveCount(name === "masked" ? 1 : 0);
      await expect(study(page, "idea")).toHaveCount(name === "masked" ? 0 : 1);
      await expect(study(page, "signal-text")).toHaveCount(signal === "reviewed" && name !== "masked" ? 1 : 0);
      await expect(study(page, "estimate")).toHaveCount(name === "masked" ? 0 : 1);
      assert.ok(await page.evaluate(() => Math.max(document.body.scrollWidth, document.documentElement.scrollWidth) <= window.innerWidth),
        "No page overflow at 320px and 200% text");
      if (name !== "masked") await select.press("ArrowDown");
    }
    await select.press("Home");
    await select.press("ArrowDown");
    await study(page, "edit-trial").focus();
    await study(page, "edit-trial").press("Enter");
    await expect(page.locator("#mr-review-action-note")).toContainText(await study(page, "edit-trial").textContent());
    await expect(page).toHaveURL(origin + "/");
    await study(page, "skip").focus();
    await study(page, "skip").press("Space");
    await expect(study(page, "cost-status")).toHaveAttribute("data-status", "skipped");
    await expect(study(page, "cost-status")).toBeFocused();
    await expect(study(page, "next")).toHaveAttribute("data-next", "pickSignal");
    await page.reload();
    await expect(select).toHaveValue("incomplete");
    await expect(study(page, "cost-status")).toHaveAttribute("data-status", "incomplete");
    assert.equal(context.pages().length, 1);
    assert.deepEqual(forbidden, []);
    assert.deepEqual(faults, []);
    assert.ok(requests.has("/") && [...requests].some(name => name.endsWith(".js")));
    assert.equal([...requests].some(name => name.endsWith(".woff2")), hasFont);
    return { version: context.browser()?.version() || "Windows Chrome", viewport: "320x800",
      rootText: "200%", statusCases: cases.length, keyboard: true, noExternalRequestsOrStorage: true };
  } finally {
    await context.close();
  }
};
