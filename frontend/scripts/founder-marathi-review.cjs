/* An explicit, local-only build of the actual Plan Review panel with synthetic data. */
"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const frontend = path.resolve(__dirname, "..");
const review = path.join(__dirname, "founder-marathi-review");
const scratchBase = path.join(frontend, "test-results");
const prefix = "founder-marathi-review-";
const source = path.join(frontend, "src");
const canvas = path.join(source, "features", "founder_canvas");
const lifeMinutes = 20;
const types = { ".js": "application/javascript", ".css": "text/css", ".woff2": "font/woff2" };
const csp = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'",
  "img-src data:", "connect-src 'none'", "worker-src 'none'", "manifest-src 'none'",
  "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join("; ");

function unlinked(file) {
  assert.equal(fs.realpathSync(file), file, "Expected an unlinked project path");
  return file;
}
function createScratch() {
  unlinked(frontend);
  unlinked(review);
  fs.mkdirSync(scratchBase, { recursive: true });
  return unlinked(fs.mkdtempSync(path.join(unlinked(scratchBase), prefix)));
}
function disposeScratch(scratch) {
  assert.equal(path.dirname(scratch), scratchBase);
  assert.ok(path.basename(scratch).startsWith(prefix));
  function inspect(folder) {
    for (const entry of fs.readdirSync(unlinked(folder), { withFileTypes: true })) {
      const child = unlinked(path.join(folder, entry.name));
      if (entry.isDirectory()) inspect(child);
    }
  }
  inspect(scratch);
  fs.rmSync(scratch, { recursive: true });
}

async function loadReview(scratch) {
  // Type-check complete inferred map keys against the actual presentation API.
  const tsc = unlinked(path.join(frontend, "node_modules", "typescript", "bin", "tsc"));
  execFileSync(process.execPath, [tsc, "--project", unlinked(path.join(review, "tsconfig.json"))], { stdio: "inherit" });
  const marathiFile = unlinked(path.join(canvas, "locale-review", "mr.mjs"));
  const { marathiFounderCanvasDraft: draft } = await import(pathToFileURL(marathiFile).href);
  assert.equal(draft?.locale, "mr", "Only the Marathi copy draft belongs in this review");
  assert.equal(draft.status, "unreviewed_copy_draft");
  const { planReview, operatingPlan } = draft.copies;
  for (const labels of [planReview, operatingPlan]) {
    const strings = Object.values(labels);
    assert.ok(strings.length && strings.every(label => typeof label === "string" && label.trim()),
      "Every review label must be nonempty. No language fallback is available.");
  }

  const installedFont = path.join(frontend, "node_modules", "@fontsource-variable", "anek-devanagari", "index.css");
  const hasFont = fs.existsSync(installedFont);
  const { build } = await import("vite");
  const bundle = await build({
    root: review, configFile: false, envDir: false, publicDir: false, logLevel: "warn",
    cacheDir: path.join(scratch, "build-cache"),
    esbuild: { jsx: "automatic" },
    resolve: { alias: { "@review-anek-devanagari": unlinked(hasFont ? installedFont : path.join(review, "review.css")) } },
    define: { __MARATHI_REVIEW_LABELS__: JSON.stringify({ planReview, operatingPlan }) },
    build: {
      outDir: path.join(scratch, "dist"), write: false, emptyOutDir: false, assetsInlineLimit: 0,
      sourcemap: false, modulePreload: false,
      rollupOptions: { input: unlinked(path.join(review, "index.html")) },
    },
  });
  assert.ok(bundle && Array.isArray(bundle.output), "Expected one static build output");
  const assets = new Map();
  const runtimeSource = new Set();
  let html;
  for (const item of bundle.output) {
    if (item.fileName === "index.html" && item.type === "asset") {
      html = String(item.source);
      continue;
    }
    const ext = path.extname(item.fileName);
    assert.ok(/^assets\/[A-Za-z0-9._-]+$/.test(item.fileName) && Object.hasOwn(types, ext),
      "Unexpected review asset: " + item.fileName);
    if (item.type === "chunk") {
      for (const [name, detail] of Object.entries(item.modules)) {
        const file = path.normalize(name);
        if (detail.renderedLength > 0 && file.startsWith(source + path.sep)) runtimeSource.add(file);
      }
    }
    assets.set("/" + item.fileName, { type: types[ext], content: item.type === "chunk" ? item.code : item.source });
  }
  assert.ok(html && /<html lang="mr-IN">/.test(html), "Missing Marathi review HTML");
  assert.doesNotMatch(html, /manifest|registerSW|serviceWorker/i);
  const panel = path.join(canvas, "plan-review.tsx");
  assert.ok(runtimeSource.has(panel), "The real Plan Review panel was not bundled");
  assert.ok([...runtimeSource].every(file => file === panel || file === path.join(source, "styles", "tokens.css")),
    "Unrelated application code reached the review bundle");
  const scripts = [...assets.values()].filter(asset => asset.type === types[".js"]).map(asset => asset.content).join("\n");
  assert.ok(scripts.includes(planReview.title) && scripts.includes(operatingPlan.self_reviewed), "Missing Marathi review labels");
  assert.doesNotMatch(scripts, /\/v1\/config\/bootstrap|serviceWorker\.register|Your plan at a glance/);
  const fonts = [...assets.keys()].filter(name => name.endsWith(".woff2"));
  assert.ok(hasFont ? fonts.length && fonts.every(name => name.includes("anek-devanagari")) : !fonts.length,
    "Only existing local Anek Devanagari font assets may be served");
  return { html, assets, hasFont };
}

function send(res, status, type, body) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(body);
}
function listen(view) {
  const server = http.createServer({ requestTimeout: 5000, headersTimeout: 5000 }, (req, res) => {
    res.setHeader("Content-Security-Policy", csp);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
    const deny = status => send(res, status, "text/plain; charset=utf-8", "Unavailable in local copy review.");
    const host = "127.0.0.1:" + server.address().port;
    const site = req.headers["sec-fetch-site"];
    if (req.headers.host !== host || (site && site !== "same-origin" && site !== "none") ||
        (req.headers.origin && req.headers.origin !== "http://" + host) ||
        ["cookie", "authorization", "proxy-authorization"].some(key => Object.hasOwn(req.headers, key))) return deny(403);
    if (req.method !== "GET" || req.headers["transfer-encoding"] ||
        (req.headers["content-length"] && req.headers["content-length"] !== "0")) return deny(405);
    if (req.url === "/") return send(res, 200, "text/html; charset=utf-8", view.html);
    const asset = view.assets.get(req.url);
    return asset ? send(res, 200, asset.type, asset.content) : deny(404);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject).listen(0, "127.0.0.1", () => resolve(server));
  });
}
function probe(port, target, options) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path: target, timeout: 2500, ...options }, res => {
      let bytes = 0;
      res.on("data", chunk => { bytes += chunk.length; });
      res.on("end", () => resolve({ code: res.statusCode, headers: res.headers, bytes }));
    });
    req.on("timeout", () => req.destroy(new Error("Local probe timed out")));
    req.on("error", reject);
    req.end();
  });
}
async function selfTest(port, view) {
  const page = await probe(port, "/");
  assert.equal(page.code, 200);
  assert.equal(page.headers["cache-control"], "no-store");
  assert.equal(page.headers["content-security-policy"], csp);
  assert.match(page.headers["permissions-policy"], /microphone=\(\)/);
  assert.ok(!page.headers["set-cookie"]);
  for (const [name, asset] of view.assets) {
    const reply = await probe(port, name);
    assert.equal(reply.code, 200);
    assert.equal(reply.headers["content-type"], asset.type);
    assert.equal(reply.bytes, Buffer.byteLength(asset.content));
  }
  for (const route of ["/?sample=other", "/index.html", "/v1/config/bootstrap", "/sw.js", "/manifest.webmanifest",
    "/.env", "/assets/%2e%2e/.env", "/src/App.tsx", "/mr.mjs"]) {
    assert.equal((await probe(port, route)).code, 404, route);
  }
  assert.equal((await probe(port, "/", { method: "POST" })).code, 405);
  for (const headers of [{ Host: "unrelated.invalid" }, { Origin: "http://unrelated.invalid" },
    { "Sec-Fetch-Site": "cross-site" }, { Authorization: "synthetic-blocked" }, { Cookie: "synthetic=blocked" }]) {
    assert.equal((await probe(port, "/", { headers })).code, 403);
  }
}

async function main() {
  const args = process.argv.slice(2);
  assert.ok(!args.length || (args.length === 1 && ["--self-test", "--browser-test"].includes(args[0])),
    "Usage: node frontend/scripts/founder-marathi-review.cjs [--self-test|--browser-test]");
  const scratch = createScratch();
  const stop = new AbortController();
  const end = () => stop.abort();
  process.once("SIGINT", end);
  process.once("SIGTERM", end);
  let server, timer;
  let result;
  try {
    for (const name of ["TEMP", "TMP", "TMPDIR"]) process.env[name] = scratch;
    for (const name of Object.keys(process.env)) if (name.startsWith("VITE_")) delete process.env[name];
    process.env.NODE_ENV = "production";
    // Run shared PostCSS/Tailwind from its established project directory;
    // do not load the application's Vite config, entry, PWA or public assets.
    process.chdir(frontend);
    const view = await loadReview(scratch);
    if (stop.signal.aborted) return;
    server = await listen(view);
    const { port } = server.address();
    if (args.length) {
      await selfTest(port, view);
      const chrome = args[0] === "--browser-test"
        ? await require("./founder-marathi-review/browser-test.cjs")(port, view.assets, scratch, view.hasFont) : null;
      result = { result: "passed", htmlLang: "mr-IN", assets: view.assets.size,
        font: view.hasFont ? "local Anek Devanagari" : "system font", routes: "loopback static only", ...(chrome && { chrome }) };
    } else {
      console.log("Marathi Plan Review copy draft: http://127.0.0.1:" + port + "/");
      console.log("Open in a fresh Guest tab if you choose. Ctrl+C stops it; it also stops after " + lifeMinutes + " minutes.");
      timer = setTimeout(end, lifeMinutes * 60_000);
      if (!stop.signal.aborted) await new Promise(resolve => stop.signal.addEventListener("abort", resolve, { once: true }));
    }
  } finally {
    clearTimeout(timer);
    try {
      if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    } finally {
      disposeScratch(scratch);
      process.off("SIGINT", end);
      process.off("SIGTERM", end);
    }
  }
  if (result) console.log(JSON.stringify({ ...result, scratchRemoved: !fs.existsSync(scratch) }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
