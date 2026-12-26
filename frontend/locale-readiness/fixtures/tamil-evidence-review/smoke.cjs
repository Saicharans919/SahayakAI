// Actual review-fixture entry test only. Run via Node from the checkout root.
"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const { pathToFileURL, fileURLToPath } = require("node:url");

const root = fs.realpathSync(process.cwd());
const frontend = path.join(root, "frontend");
const readiness = path.join(frontend, "locale-readiness");
const fixture = path.join(readiness, "fixtures", "tamil-evidence-review");
assert.equal(fs.realpathSync(fixture), fixture);
assert.equal(fs.realpathSync(__dirname), fixture);
const pinned = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
const copies = [
  ["82988dba9aecfbe64341baa82756c07ed360a9c4", "drafts/ta-evidence.js"],
  ["cb3eea98f3496d57001ddcbfe7ebc101ea5e68d3", "drafts/quote-number-deltas.js"],
  [pinned, "local-numbers.js"],
];
const normalize = text => text.replace(/\r\n/g, "\n");
const gitDir = path.join(root, ".git");
const objects = path.join(gitDir, "objects");
for (const folder of [gitDir, objects]) {
  assert.equal(fs.realpathSync(folder), folder);
  assert.ok(fs.lstatSync(folder).isDirectory());
}
assert.equal(fs.existsSync(path.join(objects, "info", "alternates")), false);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
Object.assign(env, { GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1", GIT_NO_LAZY_FETCH: "1", GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" });
const allowed = new Set(["index.html", "review.js", "style.css"].map(file => path.join(fixture, file)));
for (const [revision, name] of copies) {
  const file = path.join(readiness, name);
  const posix = "frontend/locale-readiness/" + name;
  assert.equal(fs.realpathSync(file), file);
  const committed = execFileSync("git", ["--no-pager", "--no-replace-objects", "--git-dir=" + gitDir,
    "cat-file", "blob", revision + ":" + posix], { cwd: root, env, encoding: "utf8", maxBuffer: 100_000 });
  assert.equal(normalize(fs.readFileSync(file, "utf8")), normalize(committed), "review source drift: " + name);
  allowed.add(file);
}
for (const file of allowed) {
  assert.equal(fs.realpathSync(file), file);
  assert.ok(fs.lstatSync(file).isFile());
}

const tests = path.join(frontend, "test-results");
assert.equal(fs.realpathSync(tests), tests);
const pool = path.join(tests, "tamil-evidence-review");
try { fs.mkdirSync(pool, { recursive: false, mode: 0o700 }); }
catch (issue) { if (issue.code !== "EEXIST") throw issue; }
assert.equal(fs.realpathSync(pool), pool);
assert.ok(fs.lstatSync(pool).isDirectory());
const scratch = fs.mkdtempSync(path.join(pool, "isolated-"));
assert.equal(fs.realpathSync(scratch), scratch);
assert.equal(path.dirname(scratch), pool);
for (const key of ["TMP", "TEMP", "TMPDIR"]) process.env[key] = scratch;
process.env.PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
const cleanup = () => {
  if (fs.existsSync(scratch) && fs.realpathSync(scratch) === scratch &&
      path.dirname(scratch) === pool && path.basename(scratch).startsWith("isolated-")) {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
};
process.on("exit", cleanup);
const { chromium } = createRequire(path.join(frontend, "package.json"))("playwright");
const entry = pathToFileURL(path.join(fixture, "index.html")).href;

async function run(browser, viewport, scale) {
  const tested = [];
  const context = await browser.newContext({
    offline: true, viewport, permissions: [], serviceWorkers: "block", acceptDownloads: false,
  });
  const external = [];
  const errors = [];
  await context.route(/^https?:/i, route => route.abort());
  context.on("request", request => {
    const url = request.url();
    if (!url.startsWith("file:") || !allowed.has(fileURLToPath(url))) external.push("unexpected request");
  });
  await context.addInitScript(() => {
    const touched = [];
    Object.defineProperty(window, "__reviewTouched", { value: touched });
    const watch = (owner, key) => {
      if (typeof owner?.[key] !== "function") return;
      const original = owner[key];
      owner[key] = function(...args) { touched.push(key); return original.apply(this, args); };
    };
    for (const key of ["localStorage", "sessionStorage", "indexedDB", "caches"]) {
      const prop = Object.getOwnPropertyDescriptor(window, key);
      if (prop?.configurable && prop.get) Object.defineProperty(window, key,
        { ...prop, get() { touched.push(key); return prop.get.call(this); } });
    }
    watch(window, "fetch");
    watch(XMLHttpRequest.prototype, "open");
    watch(navigator, "sendBeacon");
    for (const [owner, key] of [[Navigator.prototype, "mediaDevices"], [Navigator.prototype, "geolocation"],
      [Navigator.prototype, "clipboard"], [window, "speechSynthesis"], [window, "SpeechRecognition"],
      [window, "webkitSpeechRecognition"]]) {
      const prop = Object.getOwnPropertyDescriptor(owner, key);
      if (prop?.configurable) Object.defineProperty(owner, key,
        { configurable: true, get() { touched.push(key); return undefined; } });
    }
  });

  const page = await context.newPage();
  const loc = id => page.locator("#" + id);
  page.setDefaultTimeout(4_000);
  page.on("pageerror", issue => errors.push(issue.message));
  page.on("websocket", () => external.push("WebSocket attempted"));
  page.on("requestfailed", request => {
    if (request.url().startsWith("file:")) errors.push("failed local resource");
  });
  const stage = n => loc("checklist").getAttribute("data-stage").then(value => assert.equal(value, n));
  const numberStage = n => loc("number-result").getAttribute("data-stage").then(value => assert.equal(value, n));
  const choose = (group, value) => loc(group).locator('input[value="' + value + '"]').check();
  const focus = selector => page.evaluate(sel => document.activeElement?.matches(sel), selector).then(assert.ok);
  const word = async (node, script) => assert.ok((await node.innerText()).includes(script));
  try {
    await page.goto(entry);
    assert.equal(await page.locator("html").getAttribute("lang"), "ta");
    assert.equal(await loc("fixture").isVisible(), true);
    assert.equal(await loc("load-error").isVisible(), false);
    await page.evaluate(scale => { document.documentElement.style.fontSize = scale + "%"; }, scale);
    await loc("scenario").focus();
    await page.keyboard.press("Tab");
    await focus("#open-checklist");
    await page.keyboard.press("Enter");
    await stage("topic");
    await focus("#checklist h3");
    await page.keyboard.press("Tab");
    await focus('#topic input[value="rate_evidence"]');
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    await focus("#topic-apply");
    await page.keyboard.press("Enter");
    await stage("role");
    await focus("#checklist h3");
    await page.keyboard.press("Tab");
    await focus('#place-role input[value="selling"]');
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await focus('#place-role input[value="delivery"]');
    await page.keyboard.press("Tab");
    await focus("#place-role-apply");
    await page.keyboard.press("Enter");
    await stage("missing-delivery");
    await focus("#checklist h3");
    await loc("leave-unknown").press("Enter");
    await stage("unknown");
    await word(loc("checklist"), "பகுதி இன்னும் தெரியவில்லை");
    await loc("clear-checklist").press("Enter");
    await stage("closed");
    await focus("#open-checklist");
    assert.equal(await loc("announcement").innerText(),
      await page.evaluate(() => OpenBusinessTamilEvidenceDraft.hostCopy.evidenceCleared));
    tested.push("keyboard, heading focus, only delivery missing, leave unknown, clear and host announcement");

    await loc("open-checklist").click();
    await choose("topic", "rate_evidence");
    await loc("topic-apply").click();
    await choose("place-role", "selling");
    await loc("place-role-apply").click();
    await stage("not-verified");
    await word(loc("checklist"), "தேதி உள்ள உள்ளூர் விலை விவரம்");
    await word(loc("checklist"), "உறுதி செய்யப்படவில்லை");
    assert.equal(await loc("checklist").locator("a[href], input[type=text]").count(), 0);
    for (const [scenario, topic, role] of [
      ["policy", "policy_evidence", "operating"], ["location", "location_evidence", "selling"],
      ["funding", "funding_evidence", null], ["multiple", "funding_evidence", null],
    ]) {
      await loc("scenario").selectOption(scenario);
      await stage("closed");
      await loc("open-checklist").click();
      await choose("topic", topic);
      await loc("topic-apply").click();
      if (role) {
        await stage("role");
        assert.equal(await loc("place-role").locator('input[value="delivery"]').count(), 0);
        await choose("place-role", role);
        await loc("place-role-apply").click();
      }
      await stage("not-verified");
      assert.equal(await loc("checklist").locator("a[href], input[type=text]").count(), 0);
      if (!role) await word(loc("checklist"), "எந்தப் பகுதியும் தேர்ந்தெடுக்கப்படவில்லை");
    }
    for (const scenario of ["ordinary", "sensitive", "regulated", "missing-core", "missing-view"]) {
      await loc("scenario").selectOption(scenario);
      const original = await loc("original-answer").innerText();
      assert.ok(original);
      if (scenario.startsWith("missing-")) {
        await loc("open-checklist").press("Enter");
        assert.equal(await loc("announcement").innerText(),
          await page.evaluate(() => OpenBusinessTamilEvidenceDraft.hostCopy.evidenceUnavailable));
      } else assert.equal(await loc("open-checklist").isVisible(), false);
      assert.equal(await loc("original-answer").innerText(), original);
      assert.equal(await loc("reset-evidence").isVisible(), true);
      await stage("closed");
    }
    await loc("reset-evidence").press("Enter");
    await focus("#scenario");
    assert.equal(await loc("scenario").inputValue(), "rate");
    tested.push("scripted role separation, scope/change reset, generic funding, blocked and two omission simulations");

    for (const option of ["ascii", "tamil"]) {
      await loc("number-case").selectOption(option);
      await loc("check-numbers").press("Enter");
      await numberStage("complete");
      await word(loc("number-result"), "2500");
      assert.equal(await loc("quantity").inputValue(), option === "tamil" ? "௨" : "2");
      assert.equal(await loc("amount").inputValue(), option === "tamil" ? "௧௨.௫௦" : "12.50");
    }
    for (const missing of ["tax-unknown", "freight-unknown"]) {
      await loc("number-case").selectOption(missing);
      await numberStage("idle");
      await loc("check-numbers").press("Enter");
      await numberStage("unknown");
      assert.doesNotMatch(await loc("number-result").innerText(), /2500/u);
    }
    for (const [option, field, err] of [
      ["mixed-quantity", "quantity", "quantity-error"],
      ["mixed-money", "amount", "amount-error"],
      ["foreign", "amount", "amount-error"],
    ]) {
      await loc("number-case").selectOption(option);
      await loc("check-numbers").press("Enter");
      await numberStage("invalid");
      assert.equal(await loc(err).isVisible(), true);
      assert.equal(await loc(field).getAttribute("aria-invalid"), "true");
      assert.ok((await loc(field).getAttribute("aria-describedby")).includes(err));
    }

    await loc("switch-parser").press("Enter");
    await focus("#switch-parser");
    assert.equal(await loc("parser-language").getAttribute("data-locale"), "en");
    await loc("number-case").selectOption("tamil");
    await loc("check-numbers").press("Enter");
    await numberStage("invalid");
    await loc("switch-parser").press("Enter");
    await numberStage("held");
    assert.equal(await loc("amount").inputValue(), "௧௨.௫௦");
    assert.equal(await loc("quantity").inputValue(), "௨");
    assert.equal(await loc("number-hold").isVisible(), true);
    await loc("check-numbers").press("Enter");
    await numberStage("held");
    await loc("reload-sample").press("Enter");
    await loc("check-numbers").press("Enter");
    await numberStage("complete");
    await word(loc("number-result"), "2500");
    tested.push("real parser: ASCII/Tamil exact paise, unknown versus zero, invalid raw retained across parser locale change");

    await loc("inventory").locator("summary").press("Enter");
    const inventory = await page.evaluate(() => {
      const groups = {
        host: OpenBusinessTamilEvidenceDraft.hostCopy,
        view: OpenBusinessTamilEvidenceDraft.viewCopy,
        number: QuoteNumberDeltaDrafts.copies.ta,
      };
      const rows = [...document.querySelectorAll("[data-copy-key]")];
      const matching = rows.every(row => {
        const [group, key] = row.dataset.copyKey.split(":");
        return row.querySelector("dd").textContent === groups[group][key];
      });
      return { count: rows.length, unique: new Set(rows.map(row => row.dataset.copyKey)).size, matching };
    });
    assert.deepEqual(inventory, { count: 52, unique: 52, matching: true });
    const layout = await page.evaluate(() => ({
      rootPx: parseFloat(getComputedStyle(document.documentElement).fontSize),
      documentFits: document.documentElement.scrollWidth <= window.innerWidth,
      visibleFields: Array.from(document.querySelectorAll("input,button,select,summary"))
        .filter(node => node.getClientRects().length)
        .every(node => node.getBoundingClientRect().right <= window.innerWidth + 1),
    }));
    assert.equal(layout.rootPx, scale === 200 ? 32 : 16);
    assert.ok(layout.documentFits && layout.visibleFields, "horizontal overflow at viewport/text scale");
    assert.deepEqual(await page.evaluate(() => window.__reviewTouched), []);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    tested.push("exact loaded 52-key read-through, no horizontal overflow or observed page network/storage/sensor calls");
    return { ...viewport, textScale: scale, layout, tested };
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const results = [];
    for (const [width, height, scale] of [[360, 800, 200], [1280, 800, 100]])
      results.push(await run(browser, { width, height }, scale));
    console.log(JSON.stringify({ result: "passed", entry: "offline file", browser: "Chrome " + browser.version(),
      exactCopyKeys: 52, wave9Source: pinned, results }));
  } finally {
    await browser.close();
  }
})().catch(issue => {
  console.error(issue.message);
  process.exitCode = 1;
});
