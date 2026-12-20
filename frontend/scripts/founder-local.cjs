/* Guarded typed-practice launcher. Desktop is loopback; phone is explicit and owner-run. */
"use strict";
const assert = require("node:assert/strict");
const { createHash, randomBytes, timingSafeEqual } = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const { isIPv4 } = require("node:net");
const path = require("node:path");

const lifeMinutes = 20;
const phoneMinutes = 10;
const frontend = fs.realpathSync(path.join(__dirname, ".."));
const scratchBase = path.join(frontend, "test-results");
const prefix = "founder-local-";
const bootstrapPath = "/v1/config/bootstrap";
const bootstrap = JSON.stringify({ qa_enabled: false, slices: {}, domain_packs: [] });
const contentTypes = {
  ".js": "application/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".woff": "font/woff", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp",
};
// The lazy view has this DOM marker in every locale; copy can change independently.
const marker = "founder-canvas-view";

function isPrivateIPv4(value) {
  if (typeof value !== "string" || !isIPv4(value)) return false;
  const [a, b] = value.split(".").map(Number);
  return a === 10 || a === 192 && b === 168 || a === 172 && b >= 16 && b <= 31;
}
function options(args) {
  if (!args.length) return { host: "127.0.0.1", phone: false, testing: false };
  if (args.length === 1 && args[0] === "--self-test") return { host: "127.0.0.1", phone: false, testing: true };
  if (args.length === 1 && args[0] === "--phone-self-test") return { host: "127.0.0.1", phone: true, testing: true };
  if (args.length === 2 && args[0] === "--phone") {
    if (!isPrivateIPv4(args[1])) throw new Error("Phone mode requires the exact private Wi-Fi IPv4 address of this computer.");
    return { host: args[1], phone: true, testing: false };
  }
  throw new Error("Usage: node frontend/scripts/founder-local.cjs [--self-test | --phone PRIVATE_WIFI_IPV4 | --phone-self-test]");
}
function hasPhoneToken(url, token) {
  const candidate = /^\/pilot\/([A-Za-z0-9_-]{43})\//.exec(url)?.[1];
  return candidate !== undefined && timingSafeEqual(Buffer.from(candidate), Buffer.from(token));
}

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

async function typedOnlyBoot(env, doc, start, mount = "/") {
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
      try {
        const target = new URL(anchor.href);
        if (target.origin === env.location.origin && target.pathname.startsWith(mount)) return;
      }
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

function readBuiltPage(dist, assets, mount) {
  let html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
  // The desktop launcher is deliberately not installable. Only the temporary
  // HTTP shell is adjusted; all production-built React/CSS assets stay intact.
  html = html.replace(/<link\s+rel="manifest"\s+href="\/manifest\.webmanifest"\s*\/?>/g, "")
    .replace(/<script\s+id="vite-plugin-pwa:register-sw"\s+src="\/registerSW\.js"\s*><\/script>/g, "");
  const entries = [...html.matchAll(/<script\s+type="module"\s+crossorigin\s+src="([^"]+)"\s*><\/script>/g)];
  assert.equal(entries.length, 1, "Expected exactly one Vite entry script");
  assert.equal((html.match(/<script\b/gi) || []).length, 1, "Do not serve unexpected executable HTML");
  const [entryTag, entry] = entries[0];
  assert.ok(entry.startsWith(mount + "assets/") && entry.endsWith(".js") && assets.has(entry),
    "The genuine React entry must be available under the exact mount");
  for (const [, target] of html.matchAll(/<link\b[^>]*\bhref="([^"]+)"/g)) {
    assert.ok(assets.has(target), "Unexpected link asset in the local build");
  }
  const code = "(" + typedOnlyBoot.toString() + ")(globalThis, document, () => import(" +
    JSON.stringify(entry) + "), " + JSON.stringify(mount) + ");";
  const integrity = createHash("sha256").update(code).digest("base64");
  html = html.replace(entryTag, "<script type=\"module\">" + code + "</script>");
  return { html, entry, integrity };
}

async function build(ctx, scratch) {
  for (const name of Object.keys(process.env)) if (name.startsWith("VITE_")) delete process.env[name];
  for (const name of ["TEMP", "TMP", "TMPDIR"]) process.env[name] = scratch;
  process.env.NODE_ENV = "production";
  process.env.VITE_ENABLE_FOUNDER_CANVAS = "true";
  // On the phone, a relative API base stays on this exact token mount.
  // It also lets the guarded build finish before opening any LAN listener.
  process.env.VITE_API_BASE_URL = ctx.phone ? ctx.mount.slice(0, -1) : ctx.origin;
  process.chdir(frontend);
  const { build: viteBuild, loadConfigFromFile } = await import("vite");
  let config;
  if (ctx.phone) {
    // Same real React entry, but no PWA plugin or public-directory copy in this build.
    const { default: react } = await import("@vitejs/plugin-react");
    config = { plugins: [react()], publicDir: false };
  } else {
    const loaded = await loadConfigFromFile({ command: "build", mode: "production" },
      path.join(frontend, "vite.config.ts"), frontend, "silent", undefined, "runner");
    assert.ok(loaded);
    config = loaded.config;
  }
  const dist = path.join(scratch, "dist");
  await viteBuild({ ...config, root: frontend, base: ctx.mount, configFile: false, envDir: false, logLevel: "silent",
    cacheDir: path.join(scratch, "build-cache"),
    build: { ...config.build, outDir: dist, emptyOutDir: false, sourcemap: false } });
  const assets = new Map();
  const dir = path.join(dist, "assets");
  assert.equal(fs.realpathSync(dir), dir);
  for (const file of fs.readdirSync(dir, { withFileTypes: true })) {
    const extension = path.extname(file.name);
    if (!file.isFile() || !/^[A-Za-z0-9._-]+$/.test(file.name) || !Object.hasOwn(contentTypes, extension)) continue;
    const target = path.join(dir, file.name);
    assert.equal(fs.realpathSync(target), target);
    assets.set(ctx.mount + "assets/" + file.name, { body: fs.readFileSync(target), mime: contentTypes[extension] });
  }
  if (!ctx.phone) {
    const icon = path.join(dist, "icon.svg");
    assert.equal(fs.realpathSync(icon), icon);
    assets.set("/icon.svg", { body: fs.readFileSync(icon), mime: contentTypes[".svg"] });
  }
  const founders = [...assets].filter(([, item]) => item.mime === "application/javascript" && item.body.toString().includes(marker));
  assert.equal(founders.length, 1, "Explicit opt-in must provide exactly one founder view chunk");
  const [founder] = founders;
  const page = readBuiltPage(dist, assets, ctx.mount);
  return { ...page, assets, founder: founder[0] };
}

function pageCsp(ctx, integrity) {
  const sameAssets = ctx.phone ? ctx.origin + ctx.mount + "assets/" : "'self'";
  const sameBootstrap = ctx.phone ? ctx.origin + ctx.mount.slice(0, -1) + bootstrapPath : "'self'";
  return [
    "default-src 'none'", "script-src " + sameAssets + " 'sha256-" + integrity + "'",
    "style-src " + sameAssets + " 'unsafe-inline'", "font-src " + sameAssets, "img-src " + sameAssets + " data:",
    "connect-src " + sameBootstrap, "worker-src 'none'",
    "media-src 'none'", "manifest-src 'none'", "object-src 'none'", "base-uri 'none'",
    "form-action 'none'", "frame-ancestors 'none'",
  ].join("; ");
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
  if (ctx.phone) {
    if (["cookie", "forwarded", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto"].some(name => Object.hasOwn(req.headers, name)) ||
        !(isPrivateIPv4(req.socket.remoteAddress) || (ctx.testing && req.socket.remoteAddress === "127.0.0.1"))) return deny(403);
    if (!hasPhoneToken(req.url ?? "", ctx.token)) return deny(404);
  }
  if (req.method !== "GET" || req.headers["transfer-encoding"] ||
      (req.headers["content-length"] && req.headers["content-length"] !== "0")) return deny(405);
  if (!ctx.built?.csp) return deny(503);
  if (req.url === ctx.mount || req.url === ctx.mount + "index.html") {
    res.setHeader("Content-Security-Policy", ctx.built.csp);
    return send(res, 200, "text/html; charset=utf-8", ctx.built.html);
  }
  if (req.url === ctx.mount.slice(0, -1) + bootstrapPath) return send(res, 200, "application/json; charset=utf-8", bootstrap);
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

async function selfTestPhone(address, ctx) {
  assert.equal(address.address, "127.0.0.1", "Phone test must never bind a LAN interface");
  for (const sample of ["10.4.5.6", "172.16.2.3", "172.31.2.3", "192.168.2.3"]) {
    assert.equal(options(["--phone", sample]).host, sample);
  }
  for (const sample of ["0.0.0.0", "127.0.0.1", "::", "::ffff:192.168.1.2", "localhost", "192.168.01.2",
    "169.254.2.3", "100.64.2.3", "172.15.2.3", "172.32.2.3", "203.0.113.2", "192.168.1.2:8000"]) {
    assert.throws(() => options(["--phone", sample]), /private Wi-Fi IPv4/);
  }
  assert.throws(() => options(["--phone"]), /Usage/);
  assert.match(ctx.token, /^[A-Za-z0-9_-]{43}$/);
  const bad = (ctx.token.startsWith("a") ? "b" : "a") + ctx.token.slice(1);
  const scoped = path => ctx.mount + path.slice(1);
  const info = ctx.built;
  const html = await probe(address, ctx.mount);
  assert.equal(html.status, 200);
  assert.equal(html.headers["cache-control"], "no-store");
  assert.equal(html.headers["referrer-policy"], "no-referrer");
  assert.match(html.headers["permissions-policy"], /camera=\(\), microphone=\(\)/);
  assert.equal(html.headers["content-security-policy"], info.csp);
  assert.ok(info.csp.includes("connect-src " + ctx.origin + scoped(bootstrapPath)));
  assert.ok(info.csp.includes("script-src " + ctx.origin + ctx.mount + "assets/"));
  assert.match(info.csp, /worker-src 'none'.*manifest-src 'none'/);
  assert.equal(html.headers["access-control-allow-origin"], undefined);
  assert.equal(html.headers["set-cookie"], undefined);
  assert.doesNotMatch(html.body, /registerSW|manifest\.webmanifest/);
  assert.ok(html.body.includes(JSON.stringify(info.entry)));
  assert.ok([...info.assets.values()].some(x => x.mime === "application/javascript" &&
    x.body.toString().includes(JSON.stringify(ctx.mount.slice(0, -1)))), "The built app uses the relative token-scoped API base");
  assert.equal((await probe(address, info.founder)).status, 200);
  assert.ok((await probe(address, info.founder)).body.includes(marker));

  const api = await probe(address, scoped(bootstrapPath));
  assert.equal(api.status, 200);
  assert.deepEqual(JSON.parse(api.body), { qa_enabled: false, slices: {}, domain_packs: [] });
  for (const [name] of info.assets) {
    assert.ok(name.startsWith(ctx.mount + "assets/"));
    assert.equal((await probe(address, name)).status, 200);
    assert.equal((await probe(address, "/" + name.slice(ctx.mount.length))).status, 404);
  }
  for (const route of ["/", "/index.html", "/icon.svg", bootstrapPath, "/pilot/" + bad + "/",
    "/pilot/" + bad + info.entry.slice(ctx.mount.length - 1), ctx.mount.slice(0, -1), ctx.mount + "?x=1",
    scoped("/assets/../.env"), scoped("/%2e%2e/.env"), scoped("/index.html?x=1"),
    scoped("/v1/auth/me"), scoped("/v1/cofounder/stream"), scoped("/v1/compiler/tts"),
    scoped("/sw.js"), scoped("/registerSW.js"), scoped("/manifest.webmanifest")]) {
    const rejected = await probe(address, route);
    assert.equal(rejected.status, 404);
    assert.ok(!rejected.body.includes(ctx.token));
  }
  assert.equal((await probe(address, scoped(bootstrapPath), { method: "POST" })).status, 405);
  for (const headers of [{ Host: "rebind.invalid" }, { Origin: "http://other.invalid" },
    { "Sec-Fetch-Site": "cross-site" }, { Authorization: "test-only" }, { Forwarded: "for=10.0.0.1" },
    { "X-Forwarded-For": "10.0.0.1" }, { Cookie: "test-only=blocked" }]) {
    assert.equal((await probe(address, ctx.mount, { headers })).status, 403);
  }

  let launched = false;
  const handlers = {};
  const env = { location: { origin: ctx.origin }, speechSynthesis: {}, SpeechRecognition() {}, open() {} };
  const doc = { addEventListener: (name, fn) => { handlers[name] = fn; } };
  await typedOnlyBoot(env, doc, () => { launched = true; }, ctx.mount);
  assert.ok(launched);
  assert.equal(env.SpeechRecognition, undefined);
  assert.deepEqual(env.speechSynthesis.getVoices(), []);
  assert.equal(env.open(), null);
  for (const [target, blocked] of [[ctx.origin + ctx.mount + "#/founder-canvas", false],
    [ctx.origin + "/outside", true], ["http://outside.invalid/", true]]) {
    let prevented = false;
    handlers.click({ target: { closest: () => ({ href: target }) },
      preventDefault: () => { prevented = true; }, stopImmediatePropagation() {} });
    assert.equal(prevented, blocked);
  }
}

async function main() {
  const { host, phone, testing } = options(process.argv.slice(2));
  const token = phone ? randomBytes(32).toString("base64url") : null;
  const scratch = makeScratch();
  const ctx = { phone, token, testing, mount: phone ? "/pilot/" + token + "/" : "/" };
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
    if (phone) ctx.built = await build(ctx, scratch);
    if (shuttingDown) return;
    await new Promise((resolve, reject) => server.once("error", reject).listen({ host, port: 0, exclusive: true }, resolve));
    address = server.address();
    assert.equal(address.address, host, "Refusing to listen on an unexpected interface");
    ctx.host = address.address + ":" + address.port;
    ctx.origin = "http://" + ctx.host;
    if (!phone) ctx.built = await build(ctx, scratch);
    if (shuttingDown) return;
    ctx.built.csp = pageCsp(ctx, ctx.built.integrity);
    if (testing) {
      if (phone) await selfTestPhone(address, ctx);
      else await selfTest(address, ctx.built);
    } else {
      console.log(phone
        ? "\nAndroid Chrome Incognito on the same trusted private Wi-Fi (plain HTTP, fictional details only):"
        : "\nOpen this internal typed app in a new Chrome Guest window:");
      console.log(ctx.origin + ctx.mount + "#/founder-canvas");
      console.log(phone ? "\nKeep this temporary link private. Pick Telugu, type only, and do not sign in."
        : "\nSelect Telugu, Hindi, or English. Use fictional details only; do not sign in.");
      const minutes = phone ? phoneMinutes : lifeMinutes;
      console.log("Ctrl+C stops the server. It also stops after " + minutes + " minutes.\n");
      timer = setTimeout(requestStop, minutes * 60000);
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
    console.log(phone
      ? "PASS: token-scoped real build and synthetic bootstrap, private-address policy, isolated loopback HTTP checks, listener closed, and scratch removed. No LAN listener was opened."
      : "PASS: real opt-in build, typed-only guard, synthetic bootstrap, loopback allowlist, listener closed, and build scratch removed.");
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
