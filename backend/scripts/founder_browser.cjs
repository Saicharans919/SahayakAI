// Private pipe between Playwright and the operator proof. No HTTP server or browser API credentials.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const assert = require("node:assert/strict");
const { chromium, expect } = require(require.resolve("@playwright/test", { paths: [process.cwd()] }));
const mode = process.argv[2];
const manual = mode === "manual";
const recording = mode === "record";

// One operator decision per admitted screen. No scripted answers or default
// option selection. Click the same controls as the visible browser.
async function record(page, row, replies, number) {
  assert(row.offline === false && path.isAbsolute(process.argv[3]));
  const find = id => page.locator("#" + id);
  await expect(find("step")).toBeVisible();
  if (row.turn) {
    assert.equal(row.turn.mode, "live_gemini");
    await expect(find("mode")).toHaveText("Gemini · Synthetic only");
  }
  if (row.actions.includes("confirm") && !row.draft) await find("input").fill(row.opening);
  if (row.turn?.roadmap && !row.cash) await page.locator("details summary").click();
  const file = path.join(process.argv[3], "step-" + String(number).padStart(2,"0") + ".png");
  fs.writeFileSync(file, await page.screenshot({fullPage:true}), {flag:"wx",mode:0o600});
  process.stdout.write(row.nonce + " review\n");
  const answer = await replies.next();
  assert(!answer.done);
  const action = row.actions.find(id => row.nonce + " " + id === answer.value);
  assert(action);
  if (action === "confirm" && row.draft) await find("copy").click();
  if (action === "preview") await find("review").check();
  await find(action).click();
  if (action.startsWith("choose")) await find("advance").click();
}

async function check(page, row) {
  assert.equal(row.offline, true);
  const find = id => page.locator("#" + id);
  const click = id => find(id).click();
  await expect(find("mode")).toHaveText("Offline · Mock responses");
  await expect(find("step")).toBeVisible();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (row.cash) {
    await expect(find("shortfall")).toContainText("₹500");
    await expect(find("ending")).toContainText("−₹500");
    await expect(find("preview")).toHaveCount(0);
    return click("end");
  }
  if (!row.turn) {
    if (row.reviewed) return click("send");
    await expect(find("send")).toHaveCount(0);
    if (mode === "voice" && !row.draft) return click("transcribe");
    if (mode === "voice") await expect(find("input")).toHaveValue(row.opening);
    await find("input").fill("Unapproved test text");
    await expect(find("confirm")).toBeDisabled();
    await find("input").fill(row.opening);
    return click("confirm");
  }
  assert.equal(row.turn.mode, "mock_injected");
  if (row.turn.turn === 1) {
    await expect(find("question")).toBeVisible();
    if (mode === "voice" && !row.audio) return click("listen");
    if (mode === "voice") {
      await expect(find("listen")).toHaveCount(0);
      await click("play");
      await expect(find("play")).toHaveAttribute("data-started","true");
      await expect(find("stop")).toBeVisible();
      await click("stop");
    } else {
      await expect(find("listen")).toHaveCount(0);
    }
    await page.getByRole("button", {name: /दो अलग कारोबार/}).click();
    return click("advance");
  }
  if (row.turn.turn === 2) {
    await expect(page.locator(".option")).toHaveCount(2);
    await expect(find("advance")).toBeDisabled();
    await click("choose0");
    return click("advance");
  }
  await expect(find("task")).toBeVisible();
  await expect(page.locator("#phases li")).toHaveCount(12);
  await expect(find("preview")).toBeDisabled();
  await find("review").check();
  return click("preview");
}

async function main() {
  assert(["typed", "voice", "manual", "record"].includes(mode));
  let lines;
  const browser = await chromium.launch({
    channel: "chrome", headless: !manual, args: ["--disable-background-networking", "--disable-sync"]
  }).catch(() => { process.stdout.write("unavailable\n"); throw Error(); });
  try {
    const context = await browser.newContext({
      viewport: manual ? null : {width: mode === "voice" ? 375 : 1024, height: 850},
      serviceWorkers: "block", acceptDownloads: false, permissions: [],
    });
    await context.setOffline(true);
    const issues = [];
    await context.route("**/*", route => { issues.push("network"); return route.abort(); });
    const page = await context.newPage();
    page.on("pageerror", () => issues.push("page"));
    page.on("close", () => lines?.close());
    page.setDefaultTimeout(6000);
    await page.setContent(fs.readFileSync(path.join(__dirname, "founder_browser.html"), "utf8"));
    // Register the iterator immediately. Otherwise readline can consume the
    // opening while Chrome is launching, before anyone is awaiting a line.
    lines = readline.createInterface({input: process.stdin, crlfDelay: Infinity});
    process.stdin.on("end", () => void browser.close());
    const replies = lines[Symbol.asyncIterator]();
    let number = 0;
    for await (const line of replies) {
      const row = JSON.parse(line);
      assert(manual || (recording ? row.offline === false : row.offline === true));
      const {nonce, ...view} = row;
      assert.match(nonce, /^[a-f0-9]{32}$/);
      // Playwright returns exactly one button ID from the current page.
      const choice = page.evaluate(data => window.present(data), view);
      const [action] = await Promise.all([choice, recording ? record(page, row, replies, ++number)
                                                          : manual ? null : check(page, row)]);
      assert(!issues.length && row.actions.includes(action));
      process.stdout.write(nonce + " " + action + "\n");
      if (action === "end") break;
    }
  } finally {
    lines?.close();
    await browser.close();
  }
}
main().catch(() => { process.exitCode = 1; });
