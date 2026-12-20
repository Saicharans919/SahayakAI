/* Run from frontend: node e2e/founder-canvas-pwa-offline.cjs
 * Uses the real production PWA bundle and an isolated installed-Chrome profile.
 * No backend, dotenv, account, sensors or installed-app emulation.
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
assert.equal(fs.realpathSync(outBase), outBase, "Do not follow a scratch junction");
const scratch = fs.mkdtempSync(path.join(outBase, "founder-pwa-"));
assert.equal(fs.realpathSync(scratch), scratch);
const profile = fs.mkdtempSync(path.join(scratch, "chrome-"));
assert.equal(fs.realpathSync(profile), profile);
const dist = path.join(scratch, "dist");

for (const key of ["TEMP", "TMP", "TMPDIR"]) process.env[key] = scratch;
for (const key of Object.keys(process.env)) if (key.startsWith("VITE_")) delete process.env[key];
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
assert.ok(fs.statSync(chrome).isFile(), "Installed Chrome required");
const { chromium } = require("playwright");
const { expect } = require("@playwright/test");

const warmIdea = "Moon Paper Folding (warm draft only)";
const warmTrial = "Draw the practice clasp at Moon Paper";
const freshIdea = "Adjustable fictional notebook pockets";
const forbidden = [];
const audit = [];
const browserBootstrap = { served: 0, aborted: 0 };
const serverCounts = { static: 0, api: 0 };
const belongs = (file, base) => file.startsWith(base + path.sep);
const mime = {
  ".html": "text/html", ".js": "application/javascript", ".css": "text/css",
  ".woff": "font/woff", ".woff2": "font/woff2", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".ico": "image/x-icon",
};

function fileFor(url) {
  const pathname = new URL(url, "http://127.0.0.1").pathname;
  const file = path.resolve(dist, "." + (pathname === "/" ? "/index.html" : pathname));
  if (!belongs(file, dist) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return null;
  const resolved = fs.realpathSync(file);
  return belongs(resolved, dist) ? resolved : null;
}
async function startStatic() {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url || "/", "http://127.0.0.1").pathname;
    if (pathname.startsWith("/v1/")) {
      serverCounts.api++;
      res.writeHead(403).end();
      return;
    }
    const asset = req.method === "GET" && fileFor(req.url || "/");
    if (!asset) { res.writeHead(404).end(); return; }
    serverCounts.static++;
    res.writeHead(200, { "Content-Type": mime[path.extname(asset)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(fs.readFileSync(asset));
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  return { server, origin: "http://127.0.0.1:" + server.address().port };
}

async function buildRealApp(origin) {
  process.env.VITE_ENABLE_FOUNDER_CANVAS = "true";
  process.env.VITE_API_BASE_URL = origin;
  const { loadConfigFromFile, build } = await import("vite");
  const loaded = await loadConfigFromFile({ command: "build", mode: "production" },
    path.join(frontend, "vite.config.ts"), frontend, "silent", undefined, "runner");
  assert.ok(loaded, "Use the checked-out production Vite/PWA configuration");
  await build({ ...loaded.config, root: frontend, configFile: false, envDir: false, logLevel: "silent",
    cacheDir: path.join(scratch, "build-cache"),
    build: { ...loaded.config.build, outDir: dist, emptyOutDir: false } });
  const assets = path.join(dist, "assets");
  const canvasChunks = fs.readdirSync(assets).filter(name => name.endsWith(".js"))
    .filter(name => fs.readFileSync(path.join(assets, name), "utf8").includes("founder-canvas-view"));
  assert.equal(canvasChunks.length, 1, "Opt-in must ship exactly one founder view chunk");
  const [canvasChunk] = canvasChunks;
  return { canvasChunk, worker: "/sw.js" };
}

async function launch(origin, offline) {
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: chrome, headless: true, viewport: { width: 390, height: 844 },
    serviceWorkers: "allow", args: ["--disable-background-networking", "--disable-component-update",
      "--disable-sync", "--no-pings", "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });
  try {
    context.setDefaultTimeout(12000);
    await context.exposeBinding("sahayakPWATestAudit", (_source, entry) => { audit.push(entry); });
    await context.addInitScript(() => {
      const note = entry => { void window.sahayakPWATestAudit(entry); };
      if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => {
        note(["mic"]); return Promise.reject(new Error("Test forbids capture"));
      };
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        note(["storage", key, value]); return write.call(this, key, value);
      };
      for (const method of ["put", "add"]) {
        const original = IDBObjectStore.prototype[method];
        IDBObjectStore.prototype[method] = function (...args) {
          note(["idb", this.name, args[0]]); return original.apply(this, args);
        };
      }
    });
    await context.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === origin && url.pathname === "/v1/config/bootstrap" && request.method() === "GET") {
        if (!offline && browserBootstrap.served === 0) {
          browserBootstrap.served++;
          return route.fulfill({ contentType: "application/json", headers: { "Cache-Control": "no-store" },
            body: JSON.stringify({ qa_enabled: false, slices: {}, domain_packs: [] }) });
        }
        browserBootstrap.aborted++;
        return route.abort("internetdisconnected");
      }
      if (url.origin === origin && request.method() === "GET" && fileFor(url.href)) return route.continue();
      forbidden.push(request.method() + " " + url.origin + url.pathname);
      return route.abort("blockedbyclient");
    });
    if (offline) await context.setOffline(true);
    return context;
  } catch (error) {
    await context.close();
    throw error;
  }
}

const get = (page, name) => page.getByTestId("founder-canvas-" + name);
async function press(control, key = "Enter") { await control.focus(); await control.press(key); }
async function startPractice(page) {
  await expect(get(page, "adult")).not.toBeChecked();
  await expect(get(page, "idea")).toHaveCount(0);
  await press(get(page, "adult"), "Space");
  await press(get(page, "begin"));
  await expect(get(page, "idea")).toHaveValue("");
}
async function workerEvidence(page, built) {
  await page.waitForFunction(worker => navigator.serviceWorker.controller?.scriptURL === location.origin + worker &&
    navigator.serviceWorker.controller.state === "activated", built.worker, { timeout: 18000 });
  return page.evaluate(async expected => {
    const registration = await navigator.serviceWorker.getRegistration(location.pathname);
    const controller = navigator.serviceWorker.controller;
    const manifests = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      const paths = (await cache.keys()).map(key => new URL(key.url).pathname);
      if (paths.includes("/index.html") && paths.includes("/assets/" + expected.canvasChunk)) {
        manifests.push({ name, members: paths.length });
      }
    }
    return {
      controller: controller?.scriptURL, workerState: registration?.active?.state,
      preCache: manifests, online: navigator.onLine,
    };
  }, built);
}
function assertOwnedCache(evidence, built, origin) {
  assert.equal(evidence.controller, origin + built.worker);
  assert.equal(evidence.workerState, "activated");
  assert.equal(evidence.preCache.length, 1);
  assert.ok(evidence.preCache[0].name.startsWith("workbox-precache"));
  assert.ok(evidence.preCache[0].members > 2);
}
function assertCacheNavigation(response, kind) {
  assert.ok(response?.ok(), kind + " must return an actual navigation response");
  assert.equal(response.fromServiceWorker(), true, kind + " must be served by the PWA worker");
}

async function main() {
  const { server, origin } = await startStatic();
  const stop = async () => {
    if (server.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  };
  let context;
  let phase = "build";
  try {
    const built = await buildRealApp(origin);
    phase = "online warm-up";
    context = await launch(origin, false);
    const page = context.pages()[0] || await context.newPage();
    assert.ok((await page.goto(origin + "/"))?.ok());
    await press(page.getByTestId("start-select-en"));
    const warm = await workerEvidence(page, built);
    assertOwnedCache(warm, built, origin);
    assert.equal(warm.online, true);
    assert.equal(browserBootstrap.served, 1);
    await press(page.getByTestId("open-founder-canvas"));
    await startPractice(page);
    await get(page, "idea").fill(warmIdea);
    await press(get(page, "next-trial"));
    await get(page, "trial").fill(warmTrial);
    await get(page, "unit").fill("folds");
    await get(page, "qty").fill("2");
    await press(get(page, "next-cost"));
    await get(page, "setup").fill("9.99");

    phase = "offline reload after stopping the static server";
    await context.setOffline(true);
    await stop();
    assert.equal(server.listening, false);
    const serverAtStop = { ...serverCounts };
    assertCacheNavigation(await page.reload({ waitUntil: "domcontentloaded" }), "Offline reload");
    const afterReload = await workerEvidence(page, built);
    assertOwnedCache(afterReload, built, origin);
    assert.equal(afterReload.online, false);
    await expect(page.getByTestId("founder-canvas-view")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(warmIdea);
    await startPractice(page);
    await context.close();
    context = undefined;

    phase = "offline reopen in restarted Chrome with the same warmed profile";
    context = await launch(origin, true);
    const reopened = context.pages()[0] || await context.newPage();
    assertCacheNavigation(await reopened.goto(origin + "/#/founder-canvas", { waitUntil: "domcontentloaded" }), "Offline reopen");
    const afterReopen = await workerEvidence(reopened, built);
    assertOwnedCache(afterReopen, built, origin);
    assert.equal(afterReopen.online, false);
    await expect(reopened.getByTestId("founder-canvas-view")).toHaveAttribute("lang", "en");
    await startPractice(reopened);
    await get(reopened, "idea").fill(freshIdea);
    await press(get(reopened, "next-trial"));
    await expect(get(reopened, "trial")).toHaveValue("");
    await get(reopened, "trial").fill("Show a folded spare example");
    await get(reopened, "unit").fill("pockets");
    await get(reopened, "qty").fill("2");
    await press(get(reopened, "next-cost"));
    await expect(get(reopened, "setup")).toHaveValue("");
    await get(reopened, "setup").fill("0");
    await get(reopened, "perUnit").fill("4.51");
    await press(get(reopened, "calculate"));
    await expect(get(reopened, "total")).toHaveAttribute("data-paise", "902");
    await expect(reopened.locator("body")).not.toContainText(warmTrial);

    phase = "offline existing lock gate";
    await reopened.evaluate(() => sessionStorage.setItem("sahayak_session_locked", "1"));
    assertCacheNavigation(await reopened.reload({ waitUntil: "domcontentloaded" }), "Locked offline reload");
    await expect(reopened.getByTestId("privacy-lock-banner")).toBeVisible();
    await expect(reopened.getByTestId("founder-canvas-view")).toHaveCount(0);
    await expect(reopened.getByTestId("open-founder-canvas")).toHaveCount(0);
    await expect(reopened.locator("body")).not.toContainText(freshIdea);

    assert.deepEqual(serverCounts, serverAtStop);
    assert.equal(serverCounts.api, 0);
    assert.equal(browserBootstrap.served, 1);
    assert.deepEqual(forbidden, [], "No unrelated network requests");
    assert.equal(audit.some(entry => entry[0] === "mic" || entry[0] === "idb"), false);
    assert.equal(audit.some(entry => /Moon Paper|Adjustable fictional notebook|9\.99/.test(JSON.stringify(entry))), false);
    assert.ok(audit.filter(entry => entry[0] === "storage")
      .every(entry => ["sahayak_lang", "sahayak_session_locked"].includes(entry[1])));
    console.log(JSON.stringify({ result: "passed", build: "real opt-in React PWA", chrome: true, phase: "previously loaded only",
      canvasChunk: built.canvasChunk, worker: built.worker, preCacheMembers: warm.preCache[0].members,
      workerServedOfflineReload: true, workerServedRestartedOfflineReopen: true, localServerStopped: true,
      offlineEstimatePaise: 902, transientFieldsCleared: true, lockedOfflineDenied: true,
      syntheticBootstrapResponses: browserBootstrap.served, otherBootstrapAborted: browserBootstrap.aborted,
      notVerified: ["fresh offline install", "Android", "real account hydration"] }));
  } catch (error) {
    console.error("PWA gate failed in:", phase);
    throw error;
  } finally {
    if (context) await context.close();
    await stop();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
