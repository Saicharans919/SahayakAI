'use strict';

// Run from the repository root; an optional argument names a distinct
// in-project extraction containing index.html. No authenticated profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { createRequire } = require('node:module');

const root = fs.realpathSync(process.cwd());
const subpath = (parent, target) => {
  const rel = path.relative(parent, target);
  return Boolean(rel) && !path.isAbsolute(rel) && !rel.split(path.sep).includes('..');
};
const site = fs.realpathSync(process.argv[2] || path.join(root, 'frontend', 'local-quote-preview'));
assert(subpath(root, site), 'serve only from inside this repository');
const entry = fs.realpathSync(path.join(site, 'index.html'));
assert(subpath(site, entry), 'entry escaped the selected candidate');
const allowFiles = new Set(['index.html', 'quote.js', 'app.js', 'style.css']);
for (const name of allowFiles) {
  const candidate = path.join(site, name);
  assert.equal(fs.realpathSync(candidate), candidate, 'linked candidate asset: ' + name);
}

function directory(parent, name) {
  const child = path.join(parent, name);
  fs.mkdirSync(child, { recursive: true });
  assert.equal(fs.realpathSync(child), child, 'unexpected linked scratch component: ' + name);
  return child;
}
const frontend = fs.realpathSync(path.join(root, 'frontend'));
assert.equal(frontend, path.join(root, 'frontend'), 'unexpected linked frontend');
const pool = directory(directory(frontend, 'test-results'), 'local-quote-smoke');
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(pool, 'isolated-')));
assert.equal(path.dirname(scratch), pool, 'Chrome profile escape');
for (const key of ['TMP', 'TEMP', 'TMPDIR']) process.env[key] = scratch;
process.on('exit', () => {
  if (fs.existsSync(scratch) && fs.realpathSync(scratch) === scratch &&
      path.dirname(scratch) === pool && path.basename(scratch).startsWith('isolated-')) {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});
const { chromium } = createRequire(path.join(frontend, 'package.json'))('playwright');

async function openFixture(browser, viewport) {
  const context = await browser.newContext({
    offline: true, viewport, permissions: [], serviceWorkers: 'block', acceptDownloads: false,
  });
  const requests = [], errors = [];
  await context.route(/^https?:/i, route => route.abort());
  context.on('request', request => {
    const url = request.url();
    if (/^(?:https?|wss?):/i.test(url)) requests.push('external request attempted');
    if (url.startsWith('file:')) {
      const p = fileURLToPath(url);
      if (path.dirname(p) !== site || !allowFiles.has(path.basename(p))) requests.push('unexpected file asset');
    }
  });
  await context.addInitScript(() => {
    const uses = [];
    Object.defineProperty(window, '__quoteSmokeUses', { value: uses });
    for (const key of ['indexedDB', 'localStorage', 'sessionStorage', 'caches']) {
      const d = Object.getOwnPropertyDescriptor(window, key);
      if (d?.get && d.configurable) Object.defineProperty(window, key, { ...d, get() {
        uses.push(key);
        return d.get.call(this);
      } });
    }
    const watch = (owner, key) => {
      const original = owner?.[key];
      if (typeof original === 'function') owner[key] = function(...args) {
        uses.push(key);
        return original.apply(this, args);
      };
    };
    watch(window, 'fetch');
    watch(XMLHttpRequest.prototype, 'open');
    watch(Storage.prototype, 'setItem');
    watch(Storage.prototype, 'removeItem');
    watch(IDBFactory.prototype, 'open');
    watch(navigator, 'sendBeacon');
    if (navigator.mediaDevices) watch(MediaDevices.prototype, 'getUserMedia');
    if (navigator.serviceWorker) watch(ServiceWorkerContainer.prototype, 'register');
    const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
    if (cookie?.set && cookie.configurable) Object.defineProperty(Document.prototype, 'cookie', {
      ...cookie, set(x) { uses.push('cookie'); cookie.set.call(this, x); },
    });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('websocket', () => requests.push('websocket attempted'));
  page.on('requestfailed', r => {
    if (r.url().startsWith('file:')) errors.push('failed local asset');
  });
  await page.goto(pathToFileURL(entry).href);
  return { page, context, requests, errors };
}

async function verifyLayout(page, language) {
  const geometry = await page.evaluate(() => ({
    viewport: innerWidth, scroll: document.documentElement.scrollWidth,
    lang: document.documentElement.lang,
    tiny: [...document.querySelectorAll('button,input,select,textarea')]
      .filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 47.5)
      .map(e => e.id || e.outerHTML.slice(0, 80)),
  }));
  assert.equal(geometry.lang, language, 'selected locale not exposed as document language');
  assert(geometry.scroll <= geometry.viewport + 1, 'unexpected horizontal overflow');
  assert.deepEqual(geometry.tiny, [], 'visible control below 48 CSS px');
  const heading = await page.locator('h1').innerText();
  if (language === 'te') assert.match(heading, /[\u0c00-\u0c7f]/);
  if (language === 'hi') assert.match(heading, /[\u0900-\u097f]/);
}

async function verifyIsolation({ page, requests, errors }) {
  assert.deepEqual(await page.evaluate(() => window.__quoteSmokeUses), [], 'app attempted storage, network or sensor access');
  assert.deepEqual(requests, [], 'attempted network or non-candidate file access');
  assert.deepEqual(errors, [], 'browser runtime or asset errors');
}

async function journey(browser, language, viewport) {
  const run = await openFixture(browser, viewport);
  const { page, context } = run;
  const S = sel => page.locator(sel);
  const field = (id, value) => S('#' + id).fill(value);
  const select = (id, value) => S('#' + id).selectOption(value);
  const act = name => S('[data-action="' + name + '"]').click();
  const outcome = S('[data-comparison]');
  const amount = quote => S('[data-landed="' + quote + '"]');
  const checks = [];
  const status = async value => {
    await S('[data-comparison="' + value + '"]').waitFor({ state: 'visible' });
  };
  const checkAmount = async (quote, total) => {
    await amount(quote).waitFor({ state: 'visible' });
    assert.match(await amount(quote).innerText(), new RegExp('\\u20b9\\s*' + total + '(?:\\.00)?(?![\\d.,])'),
      'landed amount must match the visible total for ' + quote);
  };
  const missingAmount = async quote => {
    assert.equal(await S('[data-landed="' + quote + '"]:visible').count(), 0,
      'an inapplicable quote must not display its landed amount: ' + quote);
  };
  const finding = async key => {
    const reason = outcome.locator('[data-finding="' + key + '"]').first();
    await reason.waitFor({ state: 'visible' });
    assert((await reason.innerText()).trim().length > 0, 'blocking reason should contain visible explanation');
  };
  const match = async () => {
    await act('compare');
    await status('matched');
    await checkAmount('a', 80);
    await checkAmount('b', 90);
  };
  const seed = async () => {
    await act('reset');
    await select('language', language);
    await act('sample');
    await match();
  };
  const block = async (change, reasons, passing) => {
    await seed();
    await change();
    await status('empty');
    await act('compare');
    await status('blocked');
    for (const why of reasons) await finding(why);
    await missingAmount('a');
    await missingAmount('b');
    if (passing) assert.equal(await S('#price-' + passing).inputValue(), passing === 'a' ? '8' : '7');
  };

  try {
    await select('language', language);
    await status('empty');
    await verifyLayout(page, language);
    await act('sample');
    await match();
    await verifyLayout(page, language);
    const panel = outcome.locator('button, a[href], input');
    assert.equal(await panel.count(), 0, 'a comparison must not contain recommendations or calls to action');
    if (language === 'en') {
      const text = await outcome.innerText();
      assert.doesNotMatch(text, /(?:recommended supplier|we recommend|best supplier|funding gap|apply for (?:a )?loan)/i);
    }
    checks.push('same spec, unit, quantity and destination: 8×10=80, 7×10+20=90; no ranking or funding CTA');

    await block(() => select('unit-b', 'pack'), ['unit'], 'a');
    await block(() => select('spec-b', 'container500'), ['spec'], 'a');
    checks.push('a 25-piece pack or 500-ml item cannot borrow the per-item 250-ml total');

    await block(() => select('tax-b', 'unknown'), ['tax'], 'a');
    await block(() => select('transport-b', 'unknown'), ['transport'], 'a');
    await block(async () => {
      await select('tax-b', 'extra');
      await field('tax-extra-b', '');
    }, ['tax'], 'a');
    await block(async () => {
      await select('transport-b', 'extra');
      await field('transport-extra-b', '');
    }, ['transport'], 'a');
    await seed();
    await select('tax-b', 'extra');
    await field('tax-extra-b', '0');
    await match();
    checks.push('unknown or blank tax/transport is not free; an explicit fixture zero is distinct from missing charges');

    await block(() => select('destination-b', 'markapur'), ['destination'], 'a');
    await block(() => select('destination', 'markapur'), ['destination']);
    checks.push('a quote delivered in another locality cannot fill the requested delivery area in either direction');

    await block(() => field('asOf', '2026-12-24'), ['expired']);
    await block(() => field('valid-b', ''), ['date'], 'a');
    await block(() => field('price-b', ''), ['price'], 'a');
    checks.push('expired, undated validity or missing source price keeps comparison incomplete');

    await verifyLayout(page, language);
    const fields = await S('input,textarea').evaluateAll(inputs => inputs.map(e => [
      e.id, e.type, e.getAttribute('name'), e.getAttribute('autocomplete'),
    ].join(' ')));
    assert(!fields.some(item => /(?:e-?mail|telephone|phone|password|address|aadhaar)/i.test(item)),
      'quote practice must not request identifying data');
    await verifyIsolation(run);
    await page.reload();
    await status('empty');
    assert.equal(await S('[data-landed]:visible').count(), 0);
    await verifyIsolation(run);
    checks.push('reset on reload; no identifying inputs, storage, sensors or external requests observed');

    return { language, ...viewport, checks };
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const results = [];
    for (const [language, width, height] of [['te', 360, 800], ['te', 1366, 768], ['en', 1280, 800]]) {
      try {
        results.push(await journey(browser, language, { width, height }));
      } catch (e) {
        throw new Error(language + ' ' + width + 'x' + height + ': ' + e.message);
      }
    }
    console.log(JSON.stringify({
      result: 'passed', browser: 'Chrome ' + browser.version(), entry: 'offline file', runs: results,
    }));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
