// Offline file-entry fixture checks. No app or existing browser profile.
"use strict";
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const { pathToFileURL, fileURLToPath } = require("node:url");

const fixture = fs.realpathSync(__dirname);
const root = fs.realpathSync(path.resolve(fixture, "..", "..", "..", ".."));
const frontend = path.join(root, "frontend");
const draftDir = path.join(frontend, "locale-readiness");
assert.equal(fixture, path.join(draftDir, "fixtures", "tamil-late-review"));
for (const dir of [frontend, draftDir, path.dirname(fixture), fixture]) {
  assert.equal(fs.realpathSync(dir), dir);
  assert.ok(fs.lstatSync(dir).isDirectory());
}
const git = path.join(root, ".git"), objects = path.join(git, "objects");
for (const dir of [git, objects]) assert.equal(fs.realpathSync(dir), dir);
assert.equal(fs.existsSync(path.join(git, "commondir")), false);
assert.equal(fs.existsSync(path.join(objects, "info", "alternates")), false);
const gitEnv = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(git, "copy-review-no-global-config"),
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
};
const pinnedSources = [
  ["466932fef46c5feade211be308ecf361e7d855ee","frontend/locale-readiness/drafts/ta-written-quote.js"],
  ["60f0106859a24c56a2ff239130a372ac2fb53a18","frontend/locale-readiness/drafts/ta-first-order-close.js"],
  ["077766df1c3c1f0a5176a54be2184acbf68a7f63","frontend/locale-readiness/drafts/ta-late-preview.js"],
  ["68fcabb72cbfb26ded3a01990109492d746d1ddc","frontend/locale-readiness/local-numbers.js"],
  ["68fcabb72cbfb26ded3a01990109492d746d1ddc","frontend/first-customer-practice/local-handover-numbers.js"],
];
const allow = new Set(["index.html", "style.css", "review.js"].map(file => path.join(fixture,file)));
for (const [pin, file] of pinnedSources) {
  const local = path.join(root, file);
  assert.equal(fs.realpathSync(local), local);
  const original = execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", pin + ":" + file], {
    cwd: root, env:gitEnv, encoding:"utf8", maxBuffer:200000,
  });
  const lf = text => text.replace(/\r\n/g, "\n");
  assert.equal(lf(fs.readFileSync(local,"utf8")), lf(original), "Fixture source drift: " + file);
  allow.add(local);
}

const scratch = fs.mkdtempSync(path.join(fixture, ".isolated-chrome-"));
assert.equal(fs.realpathSync(scratch), scratch);
assert.equal(path.dirname(scratch), fixture);
function cleanup() {
  if (fs.existsSync(scratch) && fs.realpathSync(scratch) === scratch &&
      path.dirname(scratch) === fixture && path.basename(scratch).startsWith(".isolated-chrome-")) {
    fs.rmSync(scratch, { recursive:true, force:true });
  }
}
process.on("exit", cleanup);
for (const key of ["TEMP","TMP","TMPDIR"]) process.env[key] = scratch;
process.env.PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
const { chromium } = createRequire(path.join(frontend, "package.json"))("playwright");
const entry = pathToFileURL(path.join(fixture, "index.html")).href;

async function review(browser, width, height, scale) {
  const context = await browser.newContext({
    viewport:{ width, height }, offline:true, serviceWorkers:"block", permissions:[], acceptDownloads:false,
  });
  const unexpected = [], errors = [], resources = new Set(), checks = [];
  await context.route(/^https?:/iu, route => route.abort());
  context.on("request", req => {
    const url = req.url();
    if (!url.startsWith("file:")) { unexpected.push("non-file request"); return; }
    const file = fileURLToPath(url);
    if (!allow.has(file)) unexpected.push("unlisted file request");
    else resources.add(file);
  });
  await context.addInitScript(() => {
    const touched = [];
    Object.defineProperty(window, "__fixtureTouch", { value:touched });
    const watch = (owner, key) => {
      const prior = owner?.[key];
      if (typeof prior === "function") owner[key] = function(...args) {
        touched.push(key);
        return prior.apply(this, args);
      };
    };
    for (const key of ["localStorage","sessionStorage","indexedDB","caches"]) {
      const descriptor = Object.getOwnPropertyDescriptor(window,key);
      if (descriptor?.configurable && descriptor.get) Object.defineProperty(window,key,{
        ...descriptor, get() { touched.push(key); return descriptor.get.call(this); },
      });
    }
    watch(window,"fetch");
    watch(XMLHttpRequest.prototype,"open");
    watch(navigator,"sendBeacon");
    for (const [owner,key] of [[Navigator.prototype,"mediaDevices"],[Navigator.prototype,"clipboard"],
      [Navigator.prototype,"geolocation"],[window,"speechSynthesis"],[window,"SpeechRecognition"],[window,"webkitSpeechRecognition"]]) {
      const descriptor = Object.getOwnPropertyDescriptor(owner,key);
      if (descriptor?.configurable) Object.defineProperty(owner,key,{
        configurable:true, get() { touched.push(key); return undefined; },
      });
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(4500);
  page.on("pageerror", err => errors.push(err.message));
  page.on("websocket", () => unexpected.push("websocket"));
  page.on("requestfailed", req => { if (req.url().startsWith("file:")) errors.push("failed local resource"); });
  const n = id => page.locator("#" + id);
  const press = id => n(id).press("Enter");
  const choice = (id, value) => n(id).selectOption(value);
  const focus = async sel => assert.equal(await page.evaluate(sel => document.activeElement?.matches(sel), sel), true, sel);
  const vis = async (id, expected = true) => assert.equal(await n(id).isVisible(), expected, id);
  const state = async (id, expected) => assert.equal(await n(id).getAttribute("data-state"), expected, id);
  const exact = async (id, key) => assert.equal(await n(id).getAttribute("data-copy"), key, id);
  const amount = (key, stateName) => page.locator('#order-amounts [data-amount="' + key + '"][data-state="' + stateName + '"] dd');
  async function layout() {
    const size = await page.evaluate(() => ({
      rootPx: parseFloat(getComputedStyle(document.documentElement).fontSize),
      documentFits: document.documentElement.scrollWidth <= innerWidth,
      controlsFit: [...document.querySelectorAll("a,button,select,input,summary")].filter(node=>node.getClientRects().length)
        .every(node => node.getBoundingClientRect().left >= -1 && node.getBoundingClientRect().right <= innerWidth + 1),
    }));
    assert.equal(size.rootPx, scale === 200 ? 32 : 16);
    assert.ok(size.documentFits && size.controlsFit, "Horizontal overflow at " + width + " / " + scale);
    return size;
  }

  try {
    await page.goto(entry);
    await vis("fixture");
    await vis("load-error", false);
    assert.equal(await page.locator("html").getAttribute("lang"), "ta");
    await page.evaluate(value => { document.documentElement.style.fontSize = value + "%"; }, scale);

    await n("quote-open").focus();
    await page.keyboard.press("Enter");
    await focus("#quote-case");
    await page.keyboard.press("Tab");
    await focus("#quote-role");
    await page.keyboard.press("Tab");
    await focus("#quote-date");
    await page.keyboard.press("Tab");
    await focus("#quote-review");
    await page.keyboard.press("Enter");
    await focus("#quote-result-title");
    await state("quote-panel","not-verified");
    await exact("quote-tax","written-view.included");
    await exact("quote-fee","written-view.quoted_zero");
    await layout();
    await choice("quote-case","unknown");
    await vis("quote-result",false);
    await press("quote-review");
    await exact("quote-fee","written-view.feeUnknown");
    await exact("quote-next","written-view.nextFee");
    await choice("quote-role","operating");
    await choice("quote-date","expired");
    await press("quote-review");
    await exact("quote-role-result","written-view.roleWrong");
    await exact("quote-date-result","written-view.dateExpired");
    await exact("quote-next","written-view.nextRole");
    await press("quote-close");
    await focus("#quote-open");
    await vis("quote-panel",false);
    checks.push("written quote: keyboard flow, written zero/unknown, distinct role/date, stale result and return");

    for (const [handover, key] of [["pending","pending_note"],["cancelled","cancelled_note"]]) {
      await choice("order-state",handover);
      await vis("order-count-row",false);
      await press("order-review");
      await focus("#order-result-title");
      await state("order-result",handover);
      await exact("order-note","order-view." + key);
      assert.equal(await page.locator("#order-amounts dd").count(),0);
    }
    await choice("order-state","fulfilled");
    await choice("order-split","wrong");
    await press("order-review");
    await state("order-result","split-mismatch");
    await exact("order-next","order-view.nextSplit");
    await choice("order-split","valid");
    await choice("order-count","blank");
    await press("order-review");
    await state("order-result","unknown");
    assert.equal(await amount("counted","unknown").getAttribute("data-copy"),"order-view.unknown");
    assert.equal(await amount("digital","fictional").textContent(),"₹30");
    assert.equal(await amount("unpaid","fictional").textContent(),"₹30");
    assert.equal(await amount("expected","fictional").textContent(),"₹40");
    await exact("order-next","order-view.nextCount");
    for (const [option,difference,next] of [["zero","−₹40","nextRecount"],["short","−₹5","nextRecount"],["match","₹0","noNext"]]) {
      await choice("order-count",option);
      await vis("order-result",false);
      await press("order-review");
      assert.equal(await amount("difference","fictional").textContent(),difference);
      await exact("order-next","order-view." + next);
      await layout();
    }
    await press("order-clear");
    await vis("order-result",false);
    await focus("#order-state");
    checks.push("fictional order: pending/cancelled/split mismatch, not counted vs explicit zero, short/matched cash");

    for (const [option, canonical] of [["time-ascii","17:00"],["time-tamil","17:00"],["quantity-tamil","3"]]) {
      await choice("number-case",option);
      await press("number-check");
      await state("number-result","ok");
      assert.match(await n("number-result").textContent(),new RegExp(canonical + "$"));
    }
    await choice("number-case","time-mixed");
    await press("number-check");
    await state("number-result","invalid");
    await exact("number-error","numbers.mixedDigits");
    await focus("#number-raw");
    await press("number-flip");
    assert.equal(await n("number-mode").getAttribute("data-locale"),"en");
    await choice("number-case","time-tamil");
    await press("number-check");
    await state("number-result","invalid");
    await press("number-flip");
    await state("number-result","held");
    await exact("number-error","numbers.editNumber");
    await layout();
    assert.equal(await n("number-raw").inputValue(),"௧௭:௦௦");
    await press("number-check");
    await state("number-result","held");
    await press("number-reapply");
    await focus("#number-check");
    await press("number-check");
    await state("number-result","ok");
    checks.push("exact Wave 12 parser: Tamil/ASCII presets, mixed digits, rejected raw held until preset is reapplied");

    await press("clear-open");
    await vis("clear-dialog");
    await focus("#clear-keep");
    await layout();
    await page.keyboard.press("Escape");
    await focus("#clear-open");
    await state("clear-marker","kept");
    await press("clear-open");
    await press("clear-keep");
    await state("clear-marker","kept");
    await focus("#clear-open");
    await press("clear-open");
    await page.keyboard.press("Tab");
    await focus("#clear-confirm");
    await page.keyboard.press("Enter");
    await vis("clear-dialog",false);
    await vis("clear-marker",false);
    await state("clear-marker","cleared");
    await focus("#clear-open");
    await state("number-result","ok");
    checks.push("confirmation: Keep is default, keyboard Escape/Keep preserve, explicit Clear affects only the mock note");

    await choice("delivery-case","invalid");
    await press("delivery-apply");
    await exact("delivery-error","delivery-view.deliveryInvalid");
    await vis("delivery-error");
    await focus("#delivery-case");
    await press("delivery-unknown");
    await state("delivery-panel","unknown");
    await focus("#delivery-add");
    await press("delivery-add");
    await focus("#delivery-case");
    await choice("delivery-case","broad");
    await press("delivery-apply");
    await state("delivery-panel","unverified");
    await exact("delivery-state","delivery-view.deliverySupplied");
    await layout();
    await focus("#delivery-edit");
    await press("delivery-edit");
    await focus("#delivery-case");
    assert.equal(await n("delivery-case").inputValue(),"blank");
    await press("delivery-role");
    await state("delivery-panel","different-role");
    await focus("#delivery-add");
    checks.push("synthetic delivery: invalid, leave unknown, unverified broad choice, edit/role change discard the choice");

    await n("inventory").locator("summary").press("Enter");
    const inventory = await page.evaluate(() => {
      const quote = globalThis.OpenBusinessTamilWrittenQuoteDraft;
      const order = globalThis.OpenBusinessTamilFirstOrderCloseDraft;
      const late = globalThis.OpenBusinessTamilLatePreviewDraft;
      const sources = {
        "written-host":quote.hostCopy,"written-view":quote.viewCopy,"order-host":order.hostCopy,"order-view":order.viewCopy,
        numbers:late.copies["first-customer-numbers"],"clear-host":late.copies["intake-typed-clear"],"delivery-view":late.copies["evidence-delivery"],
      };
      const rows = [...document.querySelectorAll("[data-copy-key]")];
      const matching = rows.every(row => {
        const key = row.dataset.copyKey, cursor = key.indexOf(".");
        return row.querySelector("dd").textContent === sources[key.slice(0,cursor)][key.slice(cursor+1)];
      });
      return { count:rows.length, distinct:new Set(rows.map(row=>row.dataset.copyKey)).size, matching };
    });
    assert.deepEqual(inventory,{ count:143, distinct:143, matching:true });
    const fit = await layout();
    assert.equal(await page.locator("input:not([readonly]),textarea,[contenteditable]").count(),0);
    assert.deepEqual(await page.evaluate(() => window.__fixtureTouch),[]);
    assert.deepEqual(errors,[]);
    assert.deepEqual(unexpected,[]);
    assert.equal(resources.size, allow.size);
    checks.push("all 143 inventory strings exact, widths fit, only allowlisted files, no observed browser page network/storage/voice");
    return { width,height,rootTextPercent:scale,layout:fit,checks };
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    channel:"chrome", headless:true,
    args:["--disable-background-networking","--disable-component-update","--disable-sync","--no-first-run","--no-default-browser-check"],
  });
  try {
    const results = [];
    for (const [width,height,scale] of [[360,800,200],[1280,800,100]]) results.push(await review(browser,width,height,scale));
    console.log(JSON.stringify({ result:"passed", entry:"offline file", chrome:browser.version(), exactCopyKeys:143, results }));
  } finally {
    await browser.close();
    cleanup();
  }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
