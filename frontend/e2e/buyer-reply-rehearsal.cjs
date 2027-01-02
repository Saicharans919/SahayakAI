// Run from frontend, separate from the normal guided-browser matrix.
// Build an explicitly synthetic g2 guest artifact; no backend or provider.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), http = require("node:http");
const { chromium } = require("playwright"), { expect } = require("@playwright/test");

const cwd = process.cwd();
assert(fs.existsSync(path.join(cwd, "src/BlueprintApp.tsx")), "Run from frontend");
assert(process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === "--build-only"), "Expected optional --build-only");
const cache = path.join(cwd, "node_modules/.cache");
fs.mkdirSync(cache, { recursive: true });
const scratch = fs.mkdtempSync(path.join(cache, "buyer-reply-g2-")), dist = path.join(scratch, "dist");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".woff": "font/woff", ".woff2": "font/woff2" };
const staticAsset = p => /^\/assets\/[\w.%-]+\.(js|css|woff2?|svg|png|webp|jpg|ico)$/i.test(p)
  || ["/", "/index.html", "/icon.svg", "/favicon.ico", "/manifest.webmanifest", "/registerSW.js", "/sw.js"].includes(p)
  || /^\/workbox-[\w-]+\.js$/.test(p);
const blocked = [];
let origin, server, browser;

async function run() {
  // A dedicated process + empty env directory prevents repository .env
  // values or the surrounding ordinary CI profile enabling a model path.
  for (const key of Object.keys(process.env)) if (key.startsWith("VITE_")) delete process.env[key];
  Object.assign(process.env, {
    VITE_RENDER_AUTH_TEST: "true", VITE_RENDER_READ_ONLY_STAGING: "false",
    VITE_USE_COOKIE_SESSION: "true", VITE_API_BASE_URL: "", VITE_ENABLE_ORDER_LEDGER_UI: "true",
    VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API: "false", VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE: "false",
    VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE: "false", VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION: "false",
    VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE: "false", VITE_ENABLE_LOCAL_OPENING_VOICE: "false",
    VITE_ENABLE_LOCAL_DECISION_READ_ALOUD: "false", VITE_ENABLE_QA_INSPECTOR: "false",
  });
  const { build } = await import("vite");
  await build({ root: cwd, configFile: path.join(cwd, "vite.config.ts"), envDir: scratch, mode: "production",
    build: { outDir: dist, emptyOutDir: true }, logLevel: "warn" });
  assert(fs.existsSync(path.join(dist, "index.html")));
  if (process.argv[2] === "--build-only") {
    console.log("Isolated g2 guest build passed; no browser checks run.");
    return;
  }

  server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url, origin), file = path.resolve(dist, "." + (url.pathname === "/" ? "/index.html" : url.pathname));
      if (req.method !== "GET" || url.search || !staticAsset(url.pathname) || !file.startsWith(dist + path.sep)) {
        blocked.push(req.method + " " + url.pathname); res.writeHead(403).end(); return;
      }
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
      res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
      fs.createReadStream(file).pipe(res);
    } catch { res.writeHead(400).end(); }
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  origin = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch({ headless: true, args: [
    "--disable-background-networking", "--disable-component-update",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    "--proxy-server=http://127.0.0.1:1", "--proxy-bypass-list=127.0.0.1",
  ] });

  let passed = 0;
  for (const lang of ["te", "hi", "en"]) {
    const context = await browser.newContext({ serviceWorkers: "block", viewport: { width: 320, height: 720 } });
    try {
      await context.route("**/*", route => {
        const req = route.request(), url = new URL(req.url());
        if (url.origin === origin && req.method() === "GET" && staticAsset(url.pathname) && !url.search) return route.continue();
        blocked.push("non-static-request"); return route.abort();
      });
      await context.addInitScript(() => {
        const probes = [];
        Object.defineProperty(window, "__replyPracticeProbes", { value: probes });
        const deny = (obj, key) => {
          if (obj && typeof obj[key] === "function") obj[key] = () => { probes.push(key); throw Error("No private practice IO"); };
        };
        for (const key of ["setItem", "removeItem", "clear"]) deny(Storage.prototype, key);
        deny(indexedDB, "open"); deny(indexedDB, "deleteDatabase"); deny(navigator.mediaDevices, "getUserMedia");
        deny(window.speechSynthesis, "speak");
      });
      const page = await context.newPage(), errors = [];
      page.setDefaultTimeout(12000);
      page.on("pageerror", () => errors.push("page-error"));
      page.on("websocket", () => blocked.push("websocket"));
      await page.goto(origin + "/");
      await page.getByTestId("start-select-" + lang).click();
      await expect(page.getByTestId("authenticated-test-notice")).toBeVisible();
      await page.getByTestId("audience-adult").click();
      const g = s => page.getByTestId("local-founder-" + s);
      // The first guided task is not a cost worksheet. Until deliberately
      // requested, no progress rail or numeric input exists; the one panel
      // must occupy the full form at 320px and desktop.
      async function checkDiscoveryLayout(stage, width) {
        await page.setViewportSize({ width, height: 926 });
        await page.evaluate(async () => { await document.fonts.ready; });
        const geometry = await page.evaluate(() => {
          const form = document.querySelector(".trial-intake").getBoundingClientRect();
          const panel = document.querySelector(".trial-step").getBoundingClientRect();
          const rail = document.querySelector(".trial-progress")?.getBoundingClientRect();
          const buttons = [...document.querySelectorAll("button[data-testid^=local-founder-skill-]")]
            .filter(e=>/^local-founder-skill-(?:cook|sew|repair|teach|sell|other|idea-[01])$/.test(e.dataset.testid)&&!e.closest("details:not([open])")&&e.getClientRects().length&&e.getBoundingClientRect().width>0);
          const tiles = buttons.map(e => e.getBoundingClientRect());
          return { formWidth: form.width, panelWidth: panel.width, hasRail: !!rail,
            minTileWidth: Math.min(...tiles.map(t => t.width)),
            visibleTiles: buttons.filter(b=>!b.dataset.testid.includes("skill-idea-")).length,
            visibleIdeas: buttons.filter(b=>b.dataset.testid.includes("skill-idea-")).length,
            safeTiles: tiles.every(t => t.width >= 48 && t.height >= 48 && t.left >= -1 && t.right <= innerWidth + 1),
            noOverflow: document.documentElement.scrollWidth <= innerWidth + 1 };
        });
        const label = lang + " " + stage + " " + width + "px";
        assert(geometry.safeTiles && geometry.noOverflow, label + ": reachable tiles without horizontal overflow");
        assert.equal(geometry.hasRail, false, label + ": progress rail is absent");
        assert(geometry.panelWidth >= geometry.formWidth - 1, label + ": sole panel spans full form");
        if (stage === "initial") {
          assert.equal(geometry.visibleTiles, 6, label + ": only the skill choices are displayed");
          assert.equal(geometry.visibleIdeas, 0);
          if (width >= 850) assert(geometry.minTileWidth >= 200, label + ": desktop skill tiles have usable width");
          await expect(g("offer")).not.toBeVisible();
          await expect(g("buyer-open")).toHaveCount(0);
        } else if (stage === "skill") {
          assert.equal(geometry.visibleTiles, 0, label + ": skill choices collapse after selecting");
          assert.equal(geometry.visibleIdeas, 2, label + ": two ideas remain visible");
        } else {
          assert.equal(geometry.visibleTiles, 0);
          assert.equal(geometry.visibleIdeas, 0, label + ": later help is no longer buried below the choices");
          await expect(g("buyer-open")).toBeVisible();
          await expect(g("offer")).toBeVisible();
        }
        for(const id of ["quantity","resource-available","unitCost"])await expect(g(id)).toHaveCount(0);
      }
      for (const stage of ["initial", "skill", "offer"]) {
        if (stage === "initial") await g("mode-discover").click();
        if (stage === "skill") await g("skill-cook").click();
        if (stage === "offer") await g("skill-idea-0").click();
        for (const width of [320, 1348]) await checkDiscoveryLayout(stage, width);
        if (stage === "initial") {
          // At the actual focused discovery entry, compare an item and a service
          // before any offer is selected. A known limit must outrank an unknown.
          await page.setViewportSize({ width: 320, height: 720 });
          const f = s => g("families-" + s);
          await expect(f("open")).toBeVisible();
          await f("open").click();
          await f("goods-route").selectOption("make_to_order");
          await f("goods-name").fill("Cloth bag");
          await expect(f("check-goods")).toHaveAttribute("data-check-fact", "can_make");
          await expect(f("check-goods")).toHaveAttribute("data-check-status", "unknown");
          await f("goods-assets").selectOption("no");
          await expect(f("check-goods")).toHaveAttribute("data-check-fact", "make_materials");
          await expect(f("check-goods")).toHaveAttribute("data-check-status", "blocked");
          await expect(f("choose-goods")).toHaveCount(0);
          await f("service-route").selectOption("deliver_task");
          await f("service-name").fill("Bag repair");
          await f("service-ready").selectOption("yes");
          await f("service-assets").selectOption("yes");
          await f("service-time").selectOption("yes");
          await f("service-reach").selectOption("requested_help");
          await expect(f("choose-service")).toBeVisible();
          await expect(f("check-goods")).toBeVisible();
          await expect(f("choose-goods")).toHaveCount(0);
          await page.evaluate(async () => { await document.fonts.ready; });
          assert.equal(await page.evaluate(() => {
            const card = document.querySelector('[data-testid="local-founder-families-check-goods"]');
            const box = card?.getBoundingClientRect();
            return !!box && box.left >= -1 && box.right <= innerWidth + 1 &&
              card?.querySelectorAll("button, a, input, select").length === 0 &&
              document.documentElement.scrollWidth <= innerWidth + 1;
          }), true, lang + ": one blocked next check fits 320px and is not selectable");
          await f("close").click();
          await expect(f("check-goods")).toHaveCount(0);
          await expect(f("open")).toBeVisible();
          console.log(lang + ": adult no-spend next-check guidance passed");
        }
      }
      await page.setViewportSize({ width: 320, height: 720 });
      console.log(lang + ": discovery layout passed 3 stages x 2 viewports");
      await g("buyer-open").click(); await g("buyer-hypothesis").click(); await g("buyer-review").click();
      const toggle = g("reply-practice-toggle"), first = g("reply-practice-praise");
      await expect(toggle).toHaveAttribute("aria-expanded", "false"); await expect(first).toHaveCount(0);
      await toggle.focus(); await page.keyboard.press("Enter"); await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Tab"); await expect(first).toBeFocused(); await page.keyboard.press("Space");
      await expect(g("reply-practice-result")).toBeVisible(); await expect(first).toHaveAttribute("aria-pressed", "true");
      const before = await g("reply-practice-result").innerText(); await page.keyboard.press("Tab");
      await expect(g("reply-practice-difficulty")).toBeFocused(); await page.keyboard.press("Enter");
      await expect(g("reply-practice-result")).not.toHaveText(before);
      await expect(g("buyer-result")).toHaveAttribute("data-source-status", "notDemandEvidence");
      await page.evaluate(async () => { await document.fonts.ready; });
      assert.equal(await page.evaluate(() => {
        const buttons = [...document.querySelectorAll("button[data-testid^=local-founder-reply-practice]")].map(e => e.getBoundingClientRect());
        return buttons.length === 4 && buttons.every(b => b.width >= 48 && b.height >= 48 && b.left >= -1 && b.right <= innerWidth + 1)
          && document.documentElement.scrollWidth <= innerWidth + 1;
      }), true, lang + ": keyboard controls fit 320px and meet touch targets");
      // Hide retires the rendered actions and the hypothetical reply practice,
      // not the unchanged offer's founder-stated buyer note. On reveal the
      // note (never demand evidence) may be displayed with a fresh paper CTA.
      const reviewedNote = await g("buyer-result").innerText();
      await g("amounts-visibility").click();
      for(const id of ["reply-practice-result","reply-practice-toggle","buyer-result","no-spend-next"])await expect(g(id)).toHaveCount(0);
      await g("amounts-visibility").click();
      await expect(g("buyer-result")).toHaveText(reviewedNote,{useInnerText:true});
      await expect(g("buyer-result")).toHaveAttribute("data-source-status","notDemandEvidence");
      await expect(g("no-spend-next")).toBeVisible();
      await expect(toggle).toHaveAttribute("aria-expanded","false");
      await expect(g("reply-practice-result")).toHaveCount(0);
      // A changed offer is a different buyer question: it must retire both
      // the previous note and the current no-spend CTA until newly reviewed.
      await g("offer").fill("A different fictional repair service");
      await expect(g("buyer-result")).toHaveCount(0);
      await expect(g("no-spend-next")).toHaveCount(0);
      await g("buyer-review").click();
      await expect(g("buyer-result")).toHaveAttribute("data-source-status","notDemandEvidence");
      await expect(g("no-spend-next")).toBeVisible();
      await g("no-spend-next").click();
      await expect(g("route")).toHaveAttribute("data-stage","review");
      await expect(g("guided-continuation")).toBeVisible();
      await expect(g("quantity")).toHaveCount(0);
      await g("setup-toggle").click();
      await expect(g("setup-question")).toBeVisible();
      await g("daily-open").click(); await g("daily-confirm").click();
      await g("private-one-order").click();
      await expect(g("offer")).toHaveValue("");
      await g("offer").fill("Fictional bag repair order");
      await g("no-spend-next").click();
      await expect(g("route")).toHaveAttribute("data-stage","review");
      await g("begin-practice").click();
      await g("handover-handedOver").click(); await g("payment-unpaid").click(); await g("next-receipt").click();
      await expect(g("receipt")).toHaveAttribute("data-reason","collectionOpen");
      await g("exit").click();
      await expect(g("route")).toHaveCount(0);
      assert.deepEqual(errors, []);
      assert.deepEqual(await page.evaluate(() => window.__replyPracticeProbes), []);
      assert.deepEqual(blocked, []);
      passed++;
      console.log(lang + ": isolated g2 guest buyer reply keyboard/touch/privacy pass");
    } finally { await context.close(); }
  }
  assert.equal(passed, 3);
  console.log("Isolated g2 buyer rehearsal: 3/3 real browser checks passed.");
  await require("./owner-dashboard-navigation.cjs").checkOwnerDashboard(browser, origin, staticAsset);
}

(async () => {
  try { await run(); }
  finally {
    try { if (browser) await browser.close(); }
    finally {
      try { if (server?.listening) await new Promise(resolve => server.close(resolve)); }
      finally { fs.rmSync(scratch, { recursive: true, force: true }); }
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
