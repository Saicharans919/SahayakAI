/* Desktop-only local launcher. No browser is launched by this script. */
"use strict";
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const lifeMinutes = 20;
const frontend = fs.realpathSync(path.join(__dirname, ".."));
const scratchBase = path.join(frontend, "test-results");
const prefix = "founder-local-";
const bootstrapPath = "/v1/config/bootstrap";
const bootstrap = JSON.stringify({ qa_enabled: false, slices: {}, domain_packs: [] });
const contentTypes = {
  ".js": "application/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".woff": "font/woff", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp",
};
const marker = "First trial, including setup";

function inside(candidate, folder) { return candidate.startsWith(folder + path.sep); }
function makeScratch() {
  fs.mkdirSync(scratchBase, { recursive: true });
  assert.equal(fs.realpathSync(scratchBase), scratchBase, "No linked project scratch directory");
  const scratch = fs.mkdtempSync(path.join(scratchBase, prefix));
  assert.equal(fs.realpathSync(scratch), scratch);
  return scratch;
}
function clearScratch(scratch) {
  if (!fs.existsSync(scratch)) return;
  const resolved = fs.realpathSync(scratch);
  assert.equal(resolved, scratch, "Refusing to remove a linked directory");
  assert.equal(path.dirname(resolved), scratchBase);
  assert.ok(path.basename(resolved).startsWith(prefix));
  function checkChildren(folder) {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const child = path.join(folder, entry.name);
      assert.equal(fs.realpathSync(child), child, "Refusing to clean up a linked asset");
      assert.ok(inside(child, resolved));
      if (entry.isDirectory()) checkChildren(child);
    }
  }
  checkChildren(resolved);
  fs.rmSync(resolved, { recursive: true });
}

async function typedOnlyBoot(env, doc, start) {
  try {
    const noop = () => {};
    // Replacing the Window property does not request OS voices. Some
    // browsers' real speechSynthesis voices may otherwise use a network.
    const quiet = Object.freeze({ getVoices: () => [], speak: noop, cancel: noop,
      pause: noop, resume: noop, addEventListener: noop, removeEventListener: noop });
    for (const [name, value] of [["speechSynthesis", quiet], ["SpeechRecognition", undefined],
      ["webkitSpeechRecognition", undefined], ["open", () => null]]) {
      if (name in env) Object.defineProperty(env, name, { value, writable: false, configurable: false });
    }
    const blockExternal = event => {
      const anchor = event.target?.closest?.("a[href]");
      if (!anchor) return;
      try { if (new URL(anchor.href).origin === env.location.origin) return; }
      catch { /* disallow unrecognized targets */ }
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    doc.addEventListener("click", blockExternal, true);
    doc.addEventListener("auxclick", blockExternal, true);
    await start();
  } catch {
    // An unguarded import is never attempted if the launcher guard cannot run.
    const root = doc.getElementById("root");
    if (root) root.textContent = "Could not start the typed-only local app. Close this tab.";
  }
}

function readBuiltPage(dist, assets) {
  let html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
  // The desktop launcher is deliberately not installable. Only the temporary
  // HTTP shell is adjusted; all production-built React/CSS assets stay intact.
  html = html.replace(/<link\s+rel="manifest"\s+href="\/manifest\.webmanifest"\s*\/?>/g, "")
    .replace(/<script\s+id="vite-plugin-pwa:register-sw"\s+src="\/registerSW\.js"\s*><\/script>/g, "");
  const entries = [...html.matchAll(/<script\s+type="module"\s+crossorigin\s+src="(\/assets\/[A-Za-z0-9._-]+\.js)"\s*><\/script>/g)];
  assert.equal(entries.length, 1, "Expected exactly one Vite entry script");
  assert.equal((html.match(/<script\b/gi) || []).length, 1, "Do not serve unexpected executable HTML");
  const [entryTag, entry] = entries[0];
  assert.ok(assets.has(entry), "The genuine React entry must be available");
  const code = "(" + typedOnlyBoot.toString() + ")(globalThis, document, () => import(" + JSON.stringify(entry) + "));";
  const integrity = createHash("sha256").update(code).digest("base64");
  html = html.replace(entryTag, "<script type=\"module\">" + code + "</script>");
  return { html, entry, integrity };
}

async function build(origin, scratch) {
  for (const name of Object.keys(process.env)) if (name.startsWith("VITE_")) delete process.env[name];
  for (const name of ["TEMP", "TMP", "TMPDIR"]) process.env[name] = scratch;
  process.env.NODE_ENV = "production";
  process.env.VITE_ENABLE_FOUNDER_CANVAS = "true";
  process.env.VITE_API_BASE_URL = origin;
  process.chdir(frontend);
  const { build: viteBuild, loadConfigFromFile } = await import("vite");
  const loaded = await loadConfigFromFile({ command: "build", mode: "production" },
    path.join(frontend, "vite.config.ts"), frontend, "silent", undefined, "runner");
  assert.ok(loaded);
  const dist = path.join(scratch, "dist");
  await viteBuild({ ...loaded.config, root: frontend, configFile: false, envDir: false, logLevel: "silent",
    cacheDir: path.join(scratch, "build-cache"),
    build: { ...loaded.config.build, outDir: dist, emptyOutDir: false, sourcemap: false } });
  const assets = new Map();
  const dir = path.join(dist, "assets");
  assert.equal(fs.realpathSync(dir), dir);
  for (const file of fs.readdirSync(dir, { withFileTypes: true })) {
    const extension = path.extname(file.name);
    if (!file.isFile() || !/^[A-Za-z0-9._-]+$/.test(file.name) || !Object.hasOwn(contentTypes, extension)) continue;
    const target = path.join(dir, file.name);
    assert.equal(fs.realpathSync(target), target);
    assets.set("/assets/" + file.name, { body: fs.readFileSync(target), mime: contentTypes[extension] });
  }
  const icon = path.join(dist, "icon.svg");
  assert.equal(fs.realpathSync(icon), icon);
  assets.set("/icon.svg", { body: fs.readFileSync(icon), mime: contentTypes[".svg"] });
  const founder = [...assets].find(([, item]) => item.mime === "application/javascript" && item.body.toString().includes(marker));
  assert.ok(founder, "Explicit opt-in must provide the actual founder chunk");
  const page = readBuiltPage(dist, assets);
  const csp = [
    "default-src 'none'", "script-src 'self' 'sha256-" + page.integrity + "'", "style-src 'self' 'unsafe-inline'",
    "font-src 'self'", "img-src 'self' data:", "connect-src 'self'", "worker-src 'none'",
    "media-src 'none'", "manifest-src 'none'", "object-src 'none'", "base-uri 'none'",
    "form-action 'none'", "frame-ancestors 'none'",
  ].join("; ");
  return { ...page, csp, assets, founder: founder[0] };
}

function send(res, status, mime, body) {
  res.writeHead(status, { "Content-Type": mime, "Cache-Control": "no-store" });
  res.end(body);
}
function handler(ctx, req, res) {
  const deny = status => send(res, status, "text/plain; charset=utf-8", "Unavailable in this local typed preview.");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  const fetchSite = req.headers["sec-fetch-site"];
  if (req.headers.host !== ctx.host || (fetchSite && fetchSite !== "none" && fetchSite !== "same-origin") ||
      (req.headers.origin && req.headers.origin !== ctx.origin) || Object.hasOwn(req.headers, "authorization") ||
      Object.hasOwn(req.headers, "proxy-authorization")) return deny(403);
  if (req.method !== "GET" || req.headers["transfer-encoding"] ||
      (req.headers["content-length"] && req.headers["content-length"] !== "0")) return deny(405);
  if (!ctx.built) return deny(503);
  if (req.url === "/" || req.url === "/index.html") {
    res.setHeader("Content-Security-Policy", ctx.built.csp);
    return send(res, 200, "text/html; charset=utf-8", ctx.built.html);
  }
  if (req.url === bootstrapPath) return send(res, 200, "application/json; charset=utf-8", bootstrap);
  const asset = ctx.built.assets.get(req.url);
  return asset ? send(res, 200, asset.mime, asset.body) : deny(404);
}

function probe(address, requestPath, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port: address.port, path: requestPath, ...options }, res => {
      let response = "";
      res.setEncoding("utf8");
      res.on("data", chunk => { response += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: response }));
    });
    req.setTimeout(2500, () => req.destroy(new Error("Loopback probe timed out")));
    req.on("error", reject);
    req.end();
  });
}

async function selfTest(address, info) {
  const html = await probe(address, "/");
  assert.equal(html.status, 200);
  assert.equal(html.headers["cache-control"], "no-store");
  assert.equal(html.headers["content-security-policy"], info.csp);
  assert.match(html.headers["permissions-policy"], /microphone=\(\)/);
  assert.doesNotMatch(html.body, /registerSW|manifest\.webmanifest/);
  assert.ok(html.body.includes(JSON.stringify(info.entry)));
  assert.equal((await probe(address, info.entry)).status, 200);
  const founder = await probe(address, info.founder);
  assert.equal(founder.status, 200);
  assert.ok(founder.body.includes(marker));
  assert.deepEqual(JSON.parse((await probe(address, bootstrapPath)).body),
    { qa_enabled: false, slices: {}, domain_packs: [] });
  for (const blocked of ["/qa", "/v1/auth/me", "/v1/cofounder/stream", "/v1/compiler/tts",
    "/sw.js", "/registerSW.js", "/manifest.webmanifest", "/%2e%2e/.env", "/assets/../.env", "/?x=1"]) {
    assert.equal((await probe(address, blocked)).status, 404, blocked);
  }
  assert.equal((await probe(address, bootstrapPath, { method: "POST" })).status, 405);
  assert.equal((await probe(address, "/", { headers: { Host: "rebind.invalid" } })).status, 403);
  assert.equal((await probe(address, "/", { headers: { "Sec-Fetch-Site": "cross-site" } })).status, 403);
  assert.equal((await probe(address, "/", { headers: { Authorization: "synthetic-blocked" } })).status, 403);
  assert.equal((await probe(address, "/", { headers: { Origin: "http://unrelated.invalid" } })).status, 403);
  let launched = 0;
  const root = { textContent: "" };
  const doc = { addEventListener() {}, getElementById: () => root };
  const env = { speechSynthesis: { speak() { throw Error("unwanted speech"); } },
    SpeechRecognition() { throw Error("unwanted speech"); }, open() { throw Error("unwanted popup"); } };
  await typedOnlyBoot(env, doc, () => { launched++; });
  assert.equal(launched, 1);
  assert.equal(env.SpeechRecognition, undefined);
  assert.deepEqual(env.speechSynthesis.getVoices(), []);
  env.speechSynthesis.speak();
  assert.equal(env.open(), null);
  const protectedSpeech = Object.defineProperty({}, "speechSynthesis", { value: {}, configurable: false });
  await typedOnlyBoot(protectedSpeech, doc, () => { launched++; });
  assert.equal(launched, 1, "Unprotected browser must not import React");
  assert.match(root.textContent, /Could not start/);
}

async function main() {
  const args = process.argv.slice(2);
  const testing = args.length === 1 && args[0] === "--self-test";
  if (args.length && !testing) throw new Error("Usage: node frontend/scripts/founder-local.cjs [--self-test]");
  const scratch = makeScratch();
  const ctx = {};
  const server = http.createServer((req, res) => handler(ctx, req, res));
  server.requestTimeout = 5000;
  server.headersTimeout = 5000;
  let address, timer, shuttingDown = false;
  let resolveStop;
  const stopping = new Promise(resolve => { resolveStop = resolve; });
  function requestStop() {
    shuttingDown = true;
    resolveStop();
  }
  process.once("SIGINT", requestStop);
  process.once("SIGTERM", requestStop);
  try {
    await new Promise((resolve, reject) => server.once("error", reject).listen({ host: "127.0.0.1", port: 0, exclusive: true }, resolve));
    address = server.address();
    assert.equal(address.address, "127.0.0.1");
    ctx.host = address.address + ":" + address.port;
    ctx.origin = "http://" + ctx.host;
    ctx.built = await build(ctx.origin, scratch);
    if (shuttingDown) return;
    if (testing) await selfTest(address, ctx.built);
    else {
      console.log("\nOpen this internal typed app in a new Chrome Guest window:");
      console.log(ctx.origin + "/#/founder-canvas");
      console.log("\nSelect Telugu, Hindi, or English. Use fictional details only; do not sign in.");
      console.log("Ctrl+C stops the server. It also stops after " + lifeMinutes + " minutes.\n");
      timer = setTimeout(requestStop, lifeMinutes * 60000);
      await stopping;
    }
  } finally {
    if (timer) clearTimeout(timer);
    if (server.listening) await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
    process.removeListener("SIGINT", requestStop);
    process.removeListener("SIGTERM", requestStop);
    clearScratch(scratch);
  }
  if (testing) {
    assert.equal(fs.existsSync(scratch), false);
    await assert.rejects(probe(address, "/"), { code: "ECONNREFUSED" });
    console.log("PASS: real opt-in build, typed-only guard, synthetic bootstrap, loopback allowlist, listener closed, and build scratch removed.");
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
