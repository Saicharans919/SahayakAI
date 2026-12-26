/* Run from frontend: node e2e/founder-canvas-offline.cjs
 * Builds the actual main entry twice with no dotenv, then tests a fresh Chrome
 * profile against a disposable loopback static server (no backend starts).
 */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const frontend = fs.realpathSync(path.join(__dirname, ".."));
assert.equal(fs.realpathSync(process.cwd()), frontend, "Run from frontend");
const outBase = path.join(frontend, "test-results");
fs.mkdirSync(outBase, { recursive: true });
assert.equal(fs.realpathSync(outBase), outBase, "Expected unlinked project scratch");
const run = fs.mkdtempSync(path.join(outBase, "founder-canvas-"));
assert.equal(fs.realpathSync(run), run);
for (const key of ["TEMP", "TMP", "TMPDIR"]) process.env[key] = run;
for (const key of Object.keys(process.env)) if (key.startsWith("VITE_")) delete process.env[key];
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
assert.ok(fs.statSync(chrome).isFile(), "Installed Chrome required");
const { chromium } = require("playwright");
const { expect } = require("@playwright/test");

const mime = { ".html": "text/html", ".css": "text/css", ".js": "application/javascript", ".woff2": "font/woff2",
  ".woff": "font/woff", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
async function useServer(base, body) {
  const server = http.createServer((req, res) => {
    const fileName = new URL(req.url, "http://127.0.0.1").pathname;
    const file = path.resolve(base, "." + (fileName === "/" ? "/index.html" : fileName));
    if (!file.startsWith(base + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404).end(); return;
    }
    res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  try { await body("http://127.0.0.1:" + server.address().port); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

const get = (page, suffix) => page.getByTestId("founder-canvas-" + suffix);
const idea = "Moon Basket: mend odd handles\nTry an invented service";
const trial = "Show one reversible joint\nAsk how it feels";
const roles = { buyer: "Moon Grove learners", sell: "Paper Kite Market", work: "Cardboard Square", delivery: "Practice Bell Lane" };
async function keyboard(control, key = "Enter") { await control.focus(); await control.press(key); }
async function typeLines(page, control, value) {
  const [line, next] = value.split("\n");
  await control.fill(line);
  await keyboard(control);
  await page.keyboard.insertText(next);
  await expect(control).toHaveValue(value);
}
async function expectPreservedLines(node, value) {
  await expect(node).toHaveJSProperty("textContent", value);
  await expect(node).toHaveCSS("white-space", "pre-wrap");
}

async function withPage(origin, scenario, fn) {
  const context = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(run, "chrome-")), {
    executablePath: chrome, headless: true, viewport: scenario.viewport,
    serviceWorkers: "block", args: ["--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-pings",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });
  const outbound = [];
  const audit = [];
  let bootstrapCount = 0;
  try {
    await context.exposeBinding("writeCanvasTestAudit", (_source, entry) => { audit.push(entry); });
    await context.addInitScript(locked => {
      if (locked) sessionStorage.setItem("sahayak_session_locked", "1");
      const record = entry => { void window.writeCanvasTestAudit(entry); };
      if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = (..._args) => {
        record("microphone"); return Promise.reject(new Error("Test blocks sensor"));
      };
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        record(["storage", key, value]); return write.call(this, key, value);
      };
      for (const method of ["put", "add"]) {
        const old = IDBObjectStore.prototype[method];
        IDBObjectStore.prototype[method] = function (...args) {
          record(["idb", this.name, args[0]]); return old.apply(this, args);
        };
      }
    }, Boolean(scenario.locked));
    await context.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin === origin && route.request().method() === "GET") return route.continue();
      if (url.origin === "https://founder-canvas.invalid" && url.pathname === "/v1/config/bootstrap") {
        bootstrapCount += 1;
        if (scenario.offline) return route.abort("internetdisconnected");
        return route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" },
          body: JSON.stringify({ qa_enabled: false, slices: { ENABLE_FOUNDER_CANVAS: true }, domain_packs: [] }) });
      }
      outbound.push(route.request().method() + " " + url.origin + url.pathname);
      return route.abort("blockedbyclient");
    });
    const page = context.pages()[0] || await context.newPage();
    await fn(page);
    assert.ok(bootstrapCount > 0, "Observe existing shell bootstrap separately");
    assert.deepEqual(outbound, [], "Unexpected non-static traffic");
    assert.equal(audit.includes("microphone"), false);
    assert.equal(audit.some(entry => entry[0] === "idb"), false);
    assert.equal(audit.some(entry => /Moon Basket|reversible joint|Cardboard Square|Practice Bell Lane|River Circle readers|sliding tab|Moon Carton|Extra ribbon|Fictional liner|Paper Market|Fictional hinge question|spare paper latch|Card Market/.test(JSON.stringify(entry))), false);
    assert.ok(audit.filter(entry => entry[0] === "storage").every(entry => ["sahayak_lang", "sahayak_session_locked"].includes(entry[1])),
      "Only known shell language / lock keys may appear");
  } finally { await context.close(); }
}

async function practiceCustomer(page, scenario) {
  const f = suffix => get(page, "customer-" + suffix);
  const newGroup = "River Circle readers";
  const observed = "Someone pauses at the sliding tab";
  const signal = "One visitor can show where it folds";
  await expect(f("view")).toHaveCount(0);
  // No price, unit, or valid quantity is a prerequisite for this branch.
  await get(page, "qty").fill("invalid");
  await keyboard(get(page, "next-customer"));
  await expect(f("show")).toHaveValue(trial);
  await expect(f("buyer")).toHaveValue(scenario.locale === "te" ? roles.buyer : "");
  if (scenario.locale !== "te") {
    await keyboard(f("review"));
    await expect(f("buyer")).toBeFocused();
    await f("buyer").fill(newGroup);
  } else {
    await f("watch").fill("sample@example.invalid");
    await keyboard(f("review"));
    await expect(f("watch")).toHaveValue("");
    await expect(f("watch")).toBeFocused();
  }
  await f("watch").fill(observed);
  await f("signal").fill(signal);
  await keyboard(f("review"));
  await expect(f("result").locator("h2")).toBeFocused();
  await expectPreservedLines(f("result-show"), trial);
  await expect(f("result-watch")).toHaveText(observed);
  await expect(f("result-signal")).toHaveText(signal);
  await expect(f("no-spend")).toBeVisible();
  await expect(f("result").locator("a")).toHaveCount(0);
  await expect(f("result")).not.toContainText("₹");
  if (scenario.locale === "te") {
    await page.getByTestId("founder-canvas-view").evaluate(el => { el.style.zoom = "2"; });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1));
    await page.getByTestId("founder-canvas-view").evaluate(el => { el.style.zoom = ""; });
  }
  await keyboard(f("edit"));
  await expect(f("show")).toBeFocused();
  await f("signal").fill("One visitor points to the removable part");
  await expect(f("result")).toHaveCount(0);
  await keyboard(f("review"));
  await expect(f("result-signal")).toHaveText("One visitor points to the removable part");
  await keyboard(f("back"));
  await expect(get(page, "trial")).toHaveValue(trial);
  if (scenario.locale === "te") {
    await keyboard(get(page, "edit-idea"));
    await get(page, "buyer").fill(newGroup);
    await keyboard(get(page, "next-trial"));
    await keyboard(get(page, "next-customer"));
    await expect(f("result")).toHaveCount(0);
    await expect(f("review-again")).toBeVisible();
    await expect(f("buyer")).toHaveValue(newGroup);
    await expect(f("signal")).toHaveValue("One visitor points to the removable part");
    await expect(f("show")).toHaveValue(trial);
    await keyboard(f("back"));
  }
}

async function practiceAddedCosts(page, scenario) {
  const add = get(page, "add-cost");
  const row = (key, field) => get(page, "cost-line-" + key + "-" + field);
  const calc = get(page, "calculate");
  const total = get(page, "total");
  const result = get(page, "estimate-result");
  const extras = {
    te: { fixed: "౨.౦౦", penny: "౦.౦౫" },
    hi: { fixed: "२.००", penny: "०.०५" },
    en: { fixed: "2.00", penny: "0.05" },
  }[scenario.locale];
  await expect(row(1, "row")).toHaveCount(0);
  await keyboard(add);
  await expect(row(1, "item")).toBeFocused();
  await expect(result).toHaveCount(0);
  await row(1, "item").fill("Moon Carton");
  await row(1, "unit").fill("one delivery bag");
  await row(1, "amount").fill(extras.fixed);
  await keyboard(calc);
  await expect(total).toHaveAttribute("data-paise", "30215");

  await keyboard(add);
  await row(2, "item").fill("Extra ribbon");
  await row(2, "phase").selectOption("perTrialUnit");
  await expect(row(2, "unit")).toHaveValue("repair visits");
  await row(2, "unit").fill("per hour");
  await row(2, "amount").fill(extras.penny);
  await keyboard(calc);
  await expect(row(2, "result")).toHaveAttribute("data-reason", "unitMismatch");
  await expect(get(page, "trialSum")).toHaveAttribute("data-partial", "true");
  await expect(get(page, "trialSum")).toHaveAttribute("data-paise", "30015");
  await expect(total).not.toHaveAttribute("data-paise");
  await row(2, "unit").fill("repair visits");
  await expect(result).toHaveCount(0);
  await keyboard(calc);
  await expect(row(2, "result")).toHaveAttribute("data-paise", "15");
  await expect(row(2, "result")).toContainText(scenario.quantity);
  await expect(total).toHaveAttribute("data-paise", "30230");

  await keyboard(add);
  await expect(add).toBeDisabled();
  await row(3, "item").fill("Existing tray");
  await keyboard(calc);
  await expect(row(3, "result")).toHaveAttribute("data-reason", "amountMissing");
  await expect(get(page, "setupSum")).toHaveAttribute("data-partial", "true");
  await expect(get(page, "setupSum")).toHaveAttribute("data-paise", "200");
  await expect(total).not.toHaveAttribute("data-paise");
  await row(3, "amount").fill(scenario.zero);
  await keyboard(calc);
  await expect(row(3, "result")).toHaveAttribute("data-paise", "0");
  await expect(total).toHaveAttribute("data-paise", "30230");
  await keyboard(row(3, "remove"));
  await expect(add).toBeFocused();
  await expect(row(3, "row")).toHaveCount(0);
  await expect(result).toHaveCount(0);
  await keyboard(calc);
  await expect(total).toHaveAttribute("data-paise", "30230");
  if (scenario.locale === "hi") {
    await keyboard(page.getByTestId("header-privacy-toggle"));
    await expect(row(1, "row")).toHaveCount(0);
    await expect(result).toHaveCount(0);
    await expect(get(page, "trial")).toHaveValue(trial);
    await keyboard(page.getByTestId("header-privacy-toggle"));
    await keyboard(get(page, "next-cost"));
    await expect(row(1, "row")).toHaveCount(0);
    await expect(get(page, "setup")).toHaveValue("");
    await expect(get(page, "perUnit")).toHaveValue("");
  }
}

async function practiceWrittenQuote(page, scenario) {
  const q = suffix => get(page, "written-quote-" + suffix);
  const manualTotal = get(page, "total");
  const manualValue = await manualTotal.count() ? await manualTotal.getAttribute("data-paise") : null;
  const scope = { item: "Fictional liner", spec: "Green 20 cm", unit: "pack", quantity: scenario.quantity, delivery: "Paper Market" };
  const freight = { te: "౧౦.౦౧", hi: "१०.०१", en: "10.01" }[scenario.locale];
  await expect(q("form")).toHaveCount(0);
  await keyboard(q("open"));
  await expect(q("form")).toHaveAttribute("data-stage", "request");
  await expect(q("request-quantity")).toHaveValue("");
  if (scenario.locale === "te") {
    for (const [field, value] of Object.entries(scope)) await q("request-" + field).fill(value);
    await q("request-delivery").fill("12 Example Road");
    await keyboard(q("continue"));
    await expect(q("next-check")).toHaveAttribute("data-reason", "private");
    await expect(q("request-delivery")).toHaveValue("");
  }
  for (const [field, value] of Object.entries(scope)) await q("request-" + field).fill(value);
  await keyboard(q("continue"));
  await expect(q("form")).toHaveAttribute("data-stage", "offer");
  await expect(q("offer-delivery")).toHaveValue("");
  for (const [field, value] of Object.entries(scope)) await q("offer-" + field).fill(value);
  await q("offer-delivery").fill("Ink Market");
  await keyboard(q("continue"));
  await expect(q("next-check")).toHaveAttribute("data-field", "delivery");
  await expect(q("next-check")).toHaveAttribute("data-reason", "mismatch");
  await expect(q("total")).toHaveCount(0);
  await q("offer-delivery").fill(scope.delivery);
  await keyboard(q("continue"));
  await expect(q("form")).toHaveAttribute("data-stage", "terms");
  await q("terms-asOf").fill("2026-06-20");
  await q("terms-issued").fill("2026-06-18");
  await q("terms-validThrough").fill("2026-06-19");
  await keyboard(q("continue"));
  await expect(q("next-check")).toHaveAttribute("data-reason", "expired");
  await expect(q("total")).toHaveCount(0);
  await q("terms-validThrough").fill("2026-06-20");
  await q("terms-basis").selectOption("perUnit");
  await q("terms-price").fill(scenario.rate);
  await keyboard(q("continue"));
  await expect(q("next-check")).toHaveAttribute("data-field", "tax");
  await expect(q("total")).toHaveCount(0);
  await q("terms-tax").selectOption("included");
  await q("terms-freight").selectOption("additional");
  await keyboard(q("continue"));
  await expect(q("next-check")).toHaveAttribute("data-field", "freightAmount");
  await expect(q("next-check")).toHaveAttribute("data-reason", "amountNeeded");
  await q("terms-freightAmount").fill(scenario.zero);
  await keyboard(q("continue"));
  await expect(q("total")).toHaveAttribute("data-paise", "30015");
  await q("terms-freightAmount").fill(freight);
  await expect(q("total")).toHaveCount(0);
  await keyboard(q("continue"));
  await expect(q("total")).toHaveAttribute("data-paise", "31016");
  await q("terms-basis").selectOption("wholeLot");
  await expect(q("terms-price")).toHaveValue("");
  await q("terms-price").fill(scenario.rate);
  await keyboard(q("continue"));
  await expect(q("total")).toHaveAttribute("data-paise", "11006");
  if (manualValue !== null) await expect(manualTotal).toHaveAttribute("data-paise", manualValue);
  if (scenario.locale === "hi") {
    await keyboard(page.getByTestId("header-privacy-toggle"));
    await expect(q("panel")).toHaveCount(0);
    await keyboard(page.getByTestId("header-privacy-toggle"));
    await keyboard(get(page, "next-cost"));
    await expect(q("form")).toHaveCount(0);
  } else {
    await keyboard(q("open"));
    await expect(q("form")).toHaveCount(0);
  }
  await keyboard(q("open"));
  await expect(q("request-item")).toHaveValue("");
  await expect(q("total")).toHaveCount(0);
  await keyboard(q("open"));
}

const plan = (page, name) => get(page, "plan-review-" + name);
async function practiceOperatingPlan(page, scenario) {
  const op = name => get(page, "operating-" + name);
  await expect(op("view")).toHaveCount(0);
  await keyboard(get(page, "next-operating"));
  await expectPreservedLines(op("trial"), trial);
  await expect(op("result")).toHaveCount(0);
  await keyboard(op("review"));
  await expect(op("issue")).toHaveAttribute("data-reason", "missing_step");
  await expect(op("prepare")).toBeFocused();
  if (scenario.locale === "te") {
    await op("prepare").fill("test@\nexample.invalid");
    await expect(op("issue")).toHaveAttribute("data-reason", "private");
    await expect(op("prepare")).toHaveValue("");
  }
  const prepared = "Set out a spare paper latch";
  await op("prepare").fill(prepared);
  await op("do").fill("Try the clasp without buying anything");
  await op("handover").fill("Show the loose sample without sending it");
  await keyboard(op("details"));
  await expect(op("workArea")).toHaveValue("");
  await expect(op("handoverArea")).toHaveValue("");
  if (scenario.locale === "te") {
    await op("workArea").fill("12 Example Road");
    await expect(op("issue")).toHaveAttribute("data-reason", "private");
    await expect(op("workArea")).toHaveValue("");
  }
  await op("workArea").fill("Paper District");
  await op("handoverArea").fill("Card Market");
  await op("response").fill("Leave the sample aside");
  await keyboard(op("review"));
  await expect(op("issue")).toHaveAttribute("data-reason", "interruption_needed");
  await expect(op("interruption")).toBeFocused();
  await op("interruption").fill("The latch does not fit");
  await keyboard(op("review"));
  await expect(op("result")).toHaveAttribute("data-status", "self_reviewed");
  await expect(op("result").locator("h2")).toBeFocused();
  await expect(op("result-workArea")).toHaveText("Paper District");
  await expect(op("result-handoverArea")).toHaveText("Card Market");
  await expect(op("result-response")).toHaveText("Leave the sample aside");
  await expect(op("result").locator("a")).toHaveCount(0);
  await expect(op("result").locator("[data-paise]")).toHaveCount(0);

  await keyboard(op("edit"));
  await expect(op("prepare")).toBeFocused();
  await op("prepare").fill("Try another made-up latch");
  await op("prepare").fill(prepared);
  await expect(op("result")).toHaveCount(0);
  await keyboard(op("review"));
  await expect(op("result")).toBeVisible();
  await keyboard(op("back"));
  await keyboard(get(page, "next-review"));
  await expect(plan(page, "operating-status")).toHaveAttribute("data-status", "self_reviewed");
  await expect(plan(page, "view")).not.toContainText("Paper District");
  await keyboard(plan(page, "operating"));
  await expect(op("result-handover")).toHaveText("Show the loose sample without sending it");

  if (scenario.locale === "te") {
    await page.getByTestId("founder-canvas-view").evaluate(el => { el.style.zoom = "2"; });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1));
    await page.getByTestId("founder-canvas-view").evaluate(el => { el.style.zoom = ""; });
    await keyboard(op("back"));
    await get(page, "trial").fill("Try a different invented sample");
    await get(page, "trial").fill(trial);
    await keyboard(get(page, "next-operating"));
    await expect(op("prepare")).toHaveValue("");
    await expect(op("result")).toHaveCount(0);
    await op("prepare").fill(prepared);
    await keyboard(op("review"));
    await expect(op("result")).toHaveCount(1);
    await keyboard(page.getByTestId("header-privacy-toggle"));
    await expect(op("view")).toHaveCount(0);
    await expect(get(page, "next-operating")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(prepared);
    await keyboard(page.getByTestId("header-privacy-toggle"));
    await keyboard(get(page, "next-operating"));
    await expect(op("prepare")).toHaveValue("");
    await expect(op("result")).toHaveCount(0);
  }
  await keyboard(op("skip"));
  await keyboard(get(page, "next-review"));
  await expect(plan(page, "operating-status")).toHaveAttribute("data-status", "skipped");
  await keyboard(plan(page, "edit-trial"));
}
async function reviewPlan(page, costState, signalState) {
  await expect(plan(page, "view")).toHaveCount(0);
  await keyboard(get(page, "next-review"));
  await expect(plan(page, "view")).toBeVisible();
  await expectPreservedLines(plan(page, "idea"), idea);
  await expectPreservedLines(plan(page, "trial"), trial);
  await expect(plan(page, "cost-status")).toHaveAttribute("data-status", costState);
  await expect(plan(page, "signal")).toHaveAttribute("data-status", signalState);
  await expect(plan(page, "view").locator("[data-paise]")).toHaveCount(0);
}
async function checkQuestionPrerequisite(page, scenario) {
  const q = field => get(page, "question-" + field);
  const eligible = {
    te: "నా మొదటి కస్టమర్ ఎలా దొరుకుతారు?",
    hi: "शुरू करने में कितना खर्च लगेगा?",
    en: "What are the local prices for an invented pack?",
  }[scenario.locale];
  const ideaField = get(page, "idea");
  await expect(ideaField).toHaveValue("");
  await keyboard(q("open"));
  await q("input").fill(eligible);
  await keyboard(q("check"));
  await expect(q("result")).toHaveAttribute("data-kind", scenario.locale === "en" ? "localPriceUnavailable" : "addIdea");
  if (scenario.locale === "en") {
    await expect(q("prerequisite")).toBeHidden();
    await expect(q("add-idea")).toHaveCount(0);
    await expect(q("price-buy")).not.toBeChecked();
    await keyboard(q("price-buy"), "Space");
    await expect(q("price-buy")).toBeChecked();
  }
  await expect(q("prerequisite")).toBeVisible();
  await expectPreservedLines(q("accepted"), eligible);
  await expect(q("follow")).toHaveCount(0);
  await expect(q("add-idea")).toBeVisible();
  await keyboard(q("add-idea"));
  await expect(ideaField).toBeFocused();
  await expect(ideaField).not.toHaveAttribute("aria-invalid");
  await expect(ideaField).toHaveAttribute("aria-describedby", "founder-canvas-question-prerequisite");
  await expect(get(page, "trial")).toHaveCount(0);
  await ideaField.fill("Invented paper clamps");
  await expect(q("input")).toHaveValue(eligible);
  await expect(q("result")).toHaveCount(0);
  await expect(get(page, "trial")).toHaveCount(0);
  await keyboard(q("check"));
  if (scenario.locale === "en") {
    await expect(q("follow")).toHaveCount(0);
    await expect(q("price-buy")).not.toBeChecked();
    await keyboard(q("price-buy"), "Space");
  }
  await expect(q("follow")).toBeVisible();
  await expect(q("add-idea")).toHaveCount(0);
  await ideaField.fill("");
  await expect(q("result")).toHaveCount(0);
  await keyboard(q("clear"));
  await keyboard(q("open"));
}

async function practiceBusinessQuestion(page, scenario) {
  const q = field => get(page, "question-" + field);
  const oldClue = {
    te: { question: "నా మొదటి కస్టమర్ ఎలా దొరుకుతారు?", route: "firstCustomer", kind: "practice" },
    hi: { question: "शुरू करने में कितना खर्च लगेगा?", route: "assumptionEstimate", kind: "practice" },
    en: { question: "What are the local prices for an invented pack?", route: "writtenQuoteTerms", kind: "localPriceUnavailable" },
  }[scenario.locale];

  await keyboard(q("open"));
  await expect(q("input")).toHaveValue("");
  await keyboard(q("check"));
  await expect(q("result")).toHaveAttribute("data-kind", "empty");
  await expect(q("follow")).toHaveCount(0);
  const unknown = "Fictional hinge question: should the tab face inward?\nI'm still thinking.";
  await typeLines(page, q("input"), unknown);
  await keyboard(q("check"));
  await expect(q("result")).toHaveAttribute("data-kind", "cannotAnswerOffline");
  await expect(q("result")).toHaveAttribute("data-reason", "unrecognized");
  await expectPreservedLines(q("accepted"), unknown);
  await expect(q("follow")).toHaveCount(0);
  await expect(get(page, "trial")).toHaveCount(0);

  if (scenario.locale === "te") {
    await typeLines(page, q("input"), "demo@\nexample.invalid");
    await keyboard(q("check"));
    await expect(q("input")).toBeFocused();
    await expect(q("input")).toHaveValue("");
    await expect(q("error")).toHaveAttribute("data-issue", "private");
    await expect(q("accepted")).toHaveCount(0);
  }
  await q("input").fill("How do I find my first customer and what loan do I qualify for?");
  await keyboard(q("check"));
  await expect(q("result")).toHaveAttribute("data-reason", "mixed");
  await expect(q("follow")).toHaveCount(0);

  if (scenario.locale === "te") {
    for (const question of [
      "మా సంతలో మొక్కజొన్న కంకికి ఇప్పుడు ఎంత ఇస్తున్నారు?",
      "ఈ సంతలో ఇవాళ ఒక మల్లె పూల కట్టకి ఎంత చెల్లిస్తున్నారు?",
    ]) {
      await q("input").fill(question);
      await keyboard(q("check"));
      await expect(q("result")).toHaveAttribute("data-kind", "localPriceUnavailable");
      await expect(q("price-unavailable")).toContainText("ఇప్పటి ధర ఎంతనేది నేను నిర్ధారించలేను");
      await expect(q("result")).not.toContainText("₹");
      await expectPreservedLines(q("accepted"), question);
      await expect(q("follow")).toHaveCount(0);
      for (const role of ["buy", "sell", "unsure"]) await expect(q("price-" + role)).not.toBeChecked();
      await keyboard(q("price-sell"), "Space");
      await expect(q("price-sell")).toBeChecked();
      await expect(q("price-sell-checklist").getByRole("listitem")).toHaveCount(3);
      await expect(q("price-sell-checklist")).toContainText("పచ్చి మొక్కజొన్న కంకులు, ఎండిన గింజలు వేరు");
      await expect(q("price-sell-checklist")).not.toContainText(/[₹0-9०-९౦-౯]/u);
      await expect(q("result").locator("a, [data-paise]")).toHaveCount(0);
      await expect(q("follow")).toHaveCount(0);
      await keyboard(q("price-buy"), "Space");
      await expect(q("follow")).toHaveAttribute("data-practice", "writtenQuoteTerms");
      await expect(get(page, "written-quote-panel")).toHaveCount(0);
      await expect(get(page, "trial")).toHaveCount(0);
    }
    for (const question of [
      "మా సంతలో ఒక్కో రైతుకి ఇప్పుడు ఎంత ధాన్యం ఇస్తున్నారు?",
      "మా సంతలో చిన్న వ్యాపారులకి ఇప్పుడు ఎంత ఇస్తున్నారు?",
      "మా సంతలో ఇప్పుడు కొత్త సభ్యులకి ఎంత ఇస్తున్నారు?",
      "మా సంతలో మన సంఘానికి ఇప్పుడు ఎన్ని రూపాయలు ఇస్తున్నారు?",
      "ఈ సంతలో ఇవాళ యువ సహాయకులకి ఎన్ని రూపాయలు చెల్లిస్తున్నారు?",
    ]) {
      await q("input").fill(question);
      await keyboard(q("check"));
      await expect(q("result")).toHaveAttribute("data-reason", "unrecognized");
      await expect(q("follow")).toHaveCount(0);
    }
  }

  await q("input").fill(oldClue.question);
  await keyboard(q("check"));
  await expect(q("result")).toBeFocused();
  await expect(q("result")).toHaveAttribute("data-kind", oldClue.kind);
  if (oldClue.kind === "localPriceUnavailable") {
    await expect(q("follow")).toHaveCount(0);
    await keyboard(q("price-buy"), "Space");
  }
  await expect(q("follow")).toHaveAttribute("data-practice", oldClue.route);
  await expect(get(page, "trial")).toHaveCount(0);
  // Both direct question edits and upstream idea corrections revoke the prior read.
  await q("input").fill(oldClue.question + " ");
  await expect(q("result")).toHaveCount(0);
  await q("input").fill(oldClue.question);
  await keyboard(q("check"));
  if (oldClue.kind === "localPriceUnavailable") {
    await expect(q("price-buy")).not.toBeChecked();
    await keyboard(q("price-buy"), "Space");
    await expect(q("follow")).toBeVisible();
  }
  await get(page, "idea").fill(idea + " ");
  await expect(q("follow")).toHaveCount(0);
  await get(page, "idea").fill(idea);
  await expect(q("result")).toHaveCount(0);
  await keyboard(q("check"));
  await expectPreservedLines(q("accepted"), oldClue.question);
  if (oldClue.kind === "localPriceUnavailable") {
    await expect(q("price-buy")).not.toBeChecked();
    await expect(q("follow")).toHaveCount(0);
    await keyboard(q("price-buy"), "Space");
  }
  await keyboard(q("follow"));
  await expect(q("trial-cue")).toHaveAttribute("data-practice", oldClue.route);
  await expect(get(page, "trial")).toHaveValue("");
  await expect(get(page, "customer-view")).toHaveCount(0);
  await expect(get(page, "written-quote-panel")).toHaveCount(0);
  await expect(get(page, "setup")).toHaveCount(0);
}

async function flow(page, origin, scenario) {
  const direct = scenario.direct ? "/#/founder-canvas" : "/";
  await page.goto(origin + direct);
  await keyboard(page.getByTestId("start-select-" + scenario.locale));
  if (!scenario.direct) await keyboard(page.getByTestId("open-founder-canvas"));
  await expect(page.getByTestId("founder-canvas-view")).toHaveAttribute("lang", scenario.locale);
  await expect(page).toHaveURL(origin + "/#/founder-canvas");
  await expect(get(page, "begin")).toBeDisabled();
  await expect(get(page, "idea")).toHaveCount(0);
  await keyboard(get(page, "adult"), "Space");
  await keyboard(get(page, "begin"));
  await checkQuestionPrerequisite(page, scenario);
  if (scenario.locale === "te") {
    await typeLines(page, get(page, "idea"), "demo@\nexample.invalid");
    await keyboard(get(page, "next-trial"));
    await expect(get(page, "idea")).toHaveValue("");
    await expect(get(page, "idea")).toBeFocused();
    await expect(get(page, "idea")).toHaveAttribute("aria-invalid", "true");
  }
  await typeLines(page, get(page, "idea"), idea);
  if (scenario.locale === "te") {
    await keyboard(get(page, "idea-context").locator("summary"));
    for (const [field, value] of Object.entries(roles)) await get(page, field).fill(value);
    await get(page, "delivery").fill("12 Example Road");
    await keyboard(get(page, "next-trial"));
    await expect(get(page, "delivery")).toBeFocused();
    await expect(get(page, "delivery")).toHaveValue("");
    await expect(get(page, "work")).toHaveValue(roles.work);
    await get(page, "delivery").fill(roles.delivery);
  }
  await practiceBusinessQuestion(page, scenario);
  await expectPreservedLines(get(page, "idea-summary"), idea);
  await typeLines(page, get(page, "trial"), trial);
  await reviewPlan(page, "notStarted", "not-reviewed");
  await keyboard(plan(page, "skip"));
  await expect(plan(page, "cost-status")).toHaveAttribute("data-status", "skipped");
  await expect(plan(page, "cost-status")).toBeFocused();
  await keyboard(plan(page, "edit-trial"));
  await reviewPlan(page, "skipped", "not-reviewed");
  await keyboard(plan(page, "edit-trial"));
  await practiceCustomer(page, scenario);
  await practiceOperatingPlan(page, scenario);
  await get(page, "unit").fill("repair visits");
  await get(page, "qty").fill(scenario.quantity);
  await keyboard(get(page, "next-cost"));
  await expectPreservedLines(get(page, "trial-summary"), trial);
  await get(page, "perUnit").fill(scenario.rate);
  await keyboard(get(page, "calculate"));
  await expect(get(page, "estimate-result")).toHaveAttribute("data-status", "unknown");
  await expect(get(page, "trialSum")).toHaveAttribute("data-paise", "30015");
  await expect(get(page, "total")).not.toHaveAttribute("data-paise");
  if (scenario.locale === "te") {
    await keyboard(get(page, "edit-trial"));
    await reviewPlan(page, "incomplete", "not-reviewed");
    await expect(plan(page, "next")).toHaveAttribute("data-next", "pickSignal");
    await keyboard(plan(page, "estimate"));
    await expect(get(page, "perUnit")).toHaveValue("");
    await get(page, "perUnit").fill(scenario.rate);
  }
  await get(page, "setup").fill(scenario.bad);
  await keyboard(get(page, "calculate"));
  await expect(get(page, "setup")).toBeFocused();
  await expect(get(page, "setup")).toHaveAttribute("aria-invalid", "true");
  await expect(get(page, "estimate-result")).toHaveCount(0);
  if (scenario.locale === "hi") {
    await keyboard(page.getByTestId("lang-pill"));
    await keyboard(page.getByTestId("lang-option-en"));
    await expect(get(page, "setup")).toHaveValue(scenario.bad);
    await keyboard(get(page, "calculate"));
    await expect(get(page, "setup")).toHaveAttribute("aria-invalid", "true");
    await keyboard(page.getByTestId("lang-pill"));
    await keyboard(page.getByTestId("lang-option-hi"));
  }
  await get(page, "setup").fill(scenario.zero);
  await keyboard(get(page, "calculate"));
  await expect(get(page, "setupSum")).toHaveAttribute("data-paise", "0");
  await expect(get(page, "total")).toHaveText(scenario.output);
  await expect(get(page, "total")).toHaveAttribute("data-paise", "30015");
  await practiceAddedCosts(page, scenario);
  await practiceWrittenQuote(page, scenario);
  await keyboard(get(page, "edit-trial"));
  const signalState = scenario.locale === "te" ? "not-reviewed" : "reviewed";
  await reviewPlan(page, "entered", signalState);
  if (signalState === "reviewed") {
    await expect(plan(page, "signal-text")).toHaveText("One visitor points to the removable part");
    await expect(plan(page, "next")).toHaveAttribute("data-next", "watchSignal");
    await keyboard(page.getByTestId("header-privacy-toggle"));
    await expect(plan(page, "hidden")).toBeVisible();
    await expect(plan(page, "idea")).toHaveCount(0);
    await expect(plan(page, "trial")).toHaveCount(0);
    await expect(plan(page, "signal-text")).toHaveCount(0);
    await expect(plan(page, "estimate")).toHaveCount(0);
    await expect(plan(page, "cost-status")).toHaveAttribute("data-status", "entered");
    await keyboard(page.getByTestId("header-privacy-toggle"));
  }
  if (scenario.locale === "en") {
    await keyboard(plan(page, "customer"));
    await expect(get(page, "customer-result")).toBeVisible();
    await keyboard(get(page, "customer-back"));
    await reviewPlan(page, "entered", signalState);
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1));
  if (scenario.locale === "te") {
    await page.getByTestId("founder-canvas-view").evaluate(el => { el.style.zoom = "2"; });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1));
    await keyboard(plan(page, "edit-trial"));
    await get(page, "unit").fill("repaired handles");
    await reviewPlan(page, "notStarted", "not-reviewed");
    await keyboard(plan(page, "estimate"));
    await expect(get(page, "setup")).toHaveValue("");
    await expect(get(page, "perUnit")).toHaveValue("");
    await expect(get(page, "estimate-result")).toHaveCount(0);
  }
  await keyboard(get(page, "reset"));
  await expect(get(page, "adult")).not.toBeChecked();
  await keyboard(get(page, "adult"), "Space");
  await keyboard(get(page, "begin"));
  await expect(get(page, "idea")).toHaveValue("");
  await keyboard(get(page, "question-open"));
  await expect(get(page, "question-input")).toHaveValue("");
  await expect(get(page, "question-result")).toHaveCount(0);
  await keyboard(get(page, "exit"));
  await expect(page.getByTestId("open-founder-canvas")).toBeFocused();
  await expect(page).toHaveURL(origin + "/");
  await page.goto(origin + "/#/founder-canvas");
  await page.reload();
  await expect(get(page, "adult")).not.toBeChecked();
}

// Reproduces the keyboard sequence where the fixed mobile dock concealed
// focused Canvas controls even though Enter still activated them.
async function enlargedKeyboardFlow(page, origin, locale) {
  const fixture = {
    te: { idea: "ఊహలో పుస్తకాల సంచికి మడత అమర్చడం", question: "నా మొదటి కస్టమర్ ఎలా దొరుకుతారు?", trial: "ఒక మడత నమూనా చూపించడం" },
    hi: { idea: "काल्पनिक कपड़े की थैली में एक मोड़ लगाना", question: "पहला ग्राहक कैसे मिलेगा?", trial: "एक मोड़ का नमूना दिखाना" },
    en: { idea: "Make reversible folds for fictional book bags", question: "How can I find my first customer?", trial: "Show one fold in a scrap of cloth" },
  }[locale];
  const marketQuestion = {
    te: "మా సంతలో మొక్కజొన్న కంకికి ఇప్పుడు ఎంత ఇస్తున్నారు?",
    hi: "आज का भाव क्या है?",
    en: "What are the local prices for an invented pack?",
  }[locale];
  await page.goto(origin + "/#/founder-canvas");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });

  async function tabTo(testId) {
    const target = page.getByTestId(testId);
    await expect(target).toBeVisible();
    for (let n = 0; n < 48; n++) {
      if (await page.evaluate(() => document.activeElement?.getAttribute("data-testid")) === testId) return target;
      await page.keyboard.press("Tab");
    }
    throw new Error(locale + ": could not reach " + testId + " with Tab");
  }
  async function activate(testId, key = "Enter") {
    await tabTo(testId);
    await page.keyboard.press(key);
  }
  async function type(testId, value) {
    await tabTo(testId);
    await page.keyboard.insertText(value);
  }
  async function assertUncovered(testId, key = "Enter") {
    const action = await tabTo(testId);
    await expect(action).toBeFocused();
    // Wait for the browser to scroll its newly focused control into view.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const geometry = await action.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const top = Math.max(0, rect.top), bottom = Math.min(innerHeight, rect.bottom);
      const left = Math.max(0, rect.left), right = Math.min(innerWidth, rect.right);
      const blockers = [0.2, 0.5, 0.8].map(part => {
        const hit = bottom > top && right > left
          ? document.elementFromPoint((left + right) / 2, top + (bottom - top) * part) : null;
        return hit && (hit === el || el.contains(hit)) ? null : hit?.closest("[data-testid]")?.getAttribute("data-testid") || hit?.tagName || "outside viewport";
      }).filter(Boolean);
      return { blockers, rootSize: getComputedStyle(document.documentElement).fontSize, width: innerWidth,
        height: innerHeight, overflow: document.documentElement.scrollWidth - innerWidth };
    });
    assert.equal(geometry.rootSize, "32px");
    assert.equal(geometry.width, 360);
    assert.equal(geometry.height, 800);
    assert.ok(geometry.overflow <= 1, locale + ": horizontal overflow at 200% text");
    assert.deepEqual(geometry.blockers, [], locale + ": focused action covered at 200% text: " + testId);
    if (key) await page.keyboard.press(key);
  }

  const testId = name => "founder-canvas-" + name;
  const dock = page.getByTestId("bottom-nav");
  const navIds = ["nav-cofounder", "nav-business", "nav-bill"];
  const readNav = () => dock.getByRole("button").evaluateAll(nodes => nodes.map(el => el.getAttribute("data-testid")));
  await activate("start-select-" + locale);
  await expect(dock).toHaveCSS("position", "static");
  assert.deepEqual(await readNav(), navIds);
  await activate(testId("adult"), "Space");
  await activate(testId("begin"));
  await type(testId("idea"), fixture.idea);
  await activate(testId("question-open"));
  await type(testId("question-input"), marketQuestion);
  await activate(testId("question-check"));
  await expect(get(page, "question-result")).toHaveAttribute("data-kind", "localPriceUnavailable");
  const radio = role => get(page, "question-price-" + role);
  for (const role of ["buy", "sell", "unsure"]) await expect(radio(role)).not.toBeChecked();
  await expect(get(page, "question-follow")).toHaveCount(0);
  await assertUncovered(testId("question-price-buy"), "Space");
  await expect(radio("buy")).toBeChecked();
  await expect(get(page, "question-follow")).toBeVisible();
  await expect(get(page, "trial")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(radio("sell")).toBeFocused();
  await expect(radio("sell")).toBeChecked();
  await assertUncovered(testId("question-price-sell"), null);
  await expect(get(page, "question-price-sell-checklist").getByRole("listitem")).toHaveCount(3);
  await expect(get(page, "question-price-sell-checklist")).not.toContainText(/[₹0-9०-९౦-౯]/u);
  await expect(get(page, "question-follow")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(radio("unsure")).toBeFocused();
  await expect(radio("unsure")).toBeChecked();
  await assertUncovered(testId("question-price-unsure"), null);
  await expect(get(page, "question-price-unsure-note")).toBeVisible();
  await expect(get(page, "question-follow")).toHaveCount(0);
  await expect(get(page, "trial")).toHaveCount(0);
  await expect(get(page, "written-quote-panel")).toHaveCount(0);
  await activate(testId("question-clear"));
  await type(testId("question-input"), fixture.question);
  await activate(testId("question-check"));
  await expect(get(page, "question-result")).toHaveAttribute("data-kind", "practice");
  await assertUncovered(testId("question-follow"));
  await expect(get(page, "question-trial-cue")).toBeVisible();
  await type(testId("trial"), fixture.trial);
  await assertUncovered(testId("next-review"));
  await expect(get(page, "plan-review-view")).toBeVisible();
  await assertUncovered(testId("plan-review-edit-trial"));
  await assertUncovered(testId("reset"));
  await expect(get(page, "adult")).not.toBeChecked();
  await activate(testId("exit"));
  await expect(dock).toHaveCSS("position", "fixed");
  assert.deepEqual(await readNav(), navIds);
  return { locale, width: 360, height: 800, rootTextPx: 32,
    exposed: ["question-price-buy", "question-price-sell", "question-price-unsure",
      "question-follow", "next-review", "plan-review-edit-trial", "reset"] };
}

async function main() {
  const { build, loadConfigFromFile } = await import("vite");
  const loaded = await loadConfigFromFile({ command: "build", mode: "production" },
    path.join(frontend, "vite.config.ts"), frontend, "silent", undefined, "runner");
  assert.ok(loaded);
  const results = {};
  for (const [kind, optIn] of [["default", undefined], ["internal", "true"]]) {
    if (optIn === undefined) delete process.env.VITE_ENABLE_FOUNDER_CANVAS;
    else process.env.VITE_ENABLE_FOUNDER_CANVAS = optIn;
    process.env.VITE_API_BASE_URL = "https://founder-canvas.invalid";
    const dir = path.join(run, kind);
    await build({ ...loaded.config, root: frontend, configFile: false, envDir: false, logLevel: "silent",
      cacheDir: path.join(run, "cache-" + kind),
      build: { ...loaded.config.build, outDir: dir, emptyOutDir: false } });
    const js = fs.readdirSync(path.join(dir, "assets")).filter(name => name.endsWith(".js"));
    const chunks = js.filter(name => fs.readFileSync(path.join(dir, "assets", name), "utf8").includes("founder-canvas-view"));
    const [chunk] = chunks;
    const cache = fs.readFileSync(path.join(dir, "sw.js"), "utf8");
    if (kind === "default") {
      assert.equal(chunks.length, 0, "Default build must not ship the founder view chunk");
      assert.equal(cache.includes("founder-canvas-view"), false);
    } else {
      assert.equal(chunks.length, 1, "Opt-in must ship exactly one founder view chunk");
      assert.ok(cache.includes("assets/" + chunk), "Inspect actual enabled Workbox precache entry");
      const cacheOff = fs.readFileSync(path.join(run, "default", "sw.js"), "utf8");
      assert.equal(cacheOff.includes("assets/" + chunk), false);
    }
    results[kind] = { founderChunk: chunk || null };
  }
  await useServer(path.join(run, "default"), origin => withPage(origin, { viewport: { width: 1280, height: 800 } }, async page => {
    await page.goto(origin + "/#/founder-canvas");
    await keyboard(page.getByTestId("start-select-en"));
    await expect(page.getByTestId("cofounder-workspace")).toBeVisible();
    await expect(page).toHaveURL(origin + "/");
    await expect(page.getByTestId("open-founder-canvas")).toHaveCount(0);
    await expect(page.getByTestId("founder-canvas-view")).toHaveCount(0);
  }));

  const matrix = [
    { locale: "te", viewport: { width: 360, height: 800 }, quantity: "౩", rate: "౧౦౦.౦౫", bad: "౦0", zero: "౦", output: "₹౩౦౦.౧౫" },
    { locale: "hi", viewport: { width: 390, height: 844 }, quantity: "३", rate: "१००.०५", bad: "०0", zero: "०", output: "₹३००.१५", direct: true },
    { locale: "en", viewport: { width: 1280, height: 800 }, quantity: "3", rate: "100.05", bad: "0,0", zero: "0", output: "₹300.15", offline: true },
  ];
  const enlargedKeyboard = [];
  await useServer(path.join(run, "internal"), async origin => {
    for (const scenario of matrix) {
      await withPage(origin, scenario, page => flow(page, origin, scenario));
      console.log("PASS", scenario.locale, scenario.viewport, scenario.direct ? "direct" : "Home");
    }
    for (const locale of ["te", "hi", "en"]) {
      await withPage(origin, { viewport: { width: 360, height: 800 } }, async page => {
        enlargedKeyboard.push(await enlargedKeyboardFlow(page, origin, locale));
      });
    }
    await withPage(origin, { locked: true, viewport: { width: 390, height: 844 } }, async page => {
      await page.goto(origin + "/#/founder-canvas");
      await expect(page.getByTestId("privacy-lock-banner")).toBeVisible();
      await expect(page.getByTestId("founder-canvas-view")).toHaveCount(0);
      await expect(page.getByTestId("open-founder-canvas")).toHaveCount(0);
    });
  });
  console.log(JSON.stringify({ result: "passed", main: "real React production entry", chrome: true, results, rows: matrix,
    lockedDirectDenied: true, remoteFlagCannotEnable: true, optionalFirstCustomer: true, optionalAddedCosts: true, optionalWrittenQuote: true, optionalPlanReview: true, optionalBusinessQuestion: true, explicitQuestionIdeaPrerequisite: true, optionalOperatingPlan: true,
    teluguCurrentMarketOffer: true, explicitPriceRole: true, enlargedKeyboard, browserServiceWorkers: "blocked; emitted cache inspected" }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
