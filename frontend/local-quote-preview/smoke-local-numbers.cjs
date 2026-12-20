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


const numeric = path.join(path.dirname(site), 'locale-readiness', 'local-numbers.js');
const numericAsset = fs.realpathSync(numeric);
assert.equal(numericAsset, numeric, 'numeric asset must not be linked or outside candidate');
assert(subpath(root, numericAsset));

function directory(parent, name) {
  const child = path.join(parent, name);
  fs.mkdirSync(child, { recursive: true });
  assert.equal(fs.realpathSync(child), child, 'unexpected linked scratch component: ' + name);
  return child;
}
const frontend = fs.realpathSync(path.join(root, 'frontend'));
assert.equal(frontend, path.join(root, 'frontend'), 'unexpected linked frontend');
const pool = directory(directory(frontend, 'test-results'), 'local-quote-numeric-smoke');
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
      if (p !== numericAsset && (path.dirname(p) !== site || !allowFiles.has(path.basename(p)))) requests.push('unexpected file asset');
    }
  });
  await context.addInitScript(() => {
    const uses = [];
    Object.defineProperty(window, '__quoteNumericSmokeUses', { value: uses });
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
    const clipboard = typeof Clipboard !== 'undefined' ? Clipboard.prototype : null;
    watch(clipboard, 'writeText');
    watch(clipboard, 'write');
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
  assert.deepEqual(await page.evaluate(() => window.__quoteNumericSmokeUses), [], 'app attempted storage, network or sensor access');
  assert.deepEqual(requests, [], 'attempted network or non-candidate file access');
  assert.deepEqual(errors, [], 'browser runtime or asset errors');
}

const digits = {
  te: '\u0c66\u0c67\u0c68\u0c69\u0c6a\u0c6b\u0c6c\u0c6d\u0c6e\u0c6f',
  hi: '\u0966\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f',
  en: '0123456789',
};
const dateFields = ['asOf', 'observed-a', 'observed-b', 'valid-a', 'valid-b'];
const scriptName = { te: 'telugu', hi: 'devanagari', en: 'latin' };

async function journey(browser, language, viewport) {
  const run = await openFixture(browser, viewport);
  const { page, context } = run;
  const S = selector => page.locator(selector);
  const F = key => S('#' + key);
  const value = key => F(key).inputValue();
  const fill = (key, v) => F(key).fill(v);
  const select = (key, v) => F(key).selectOption(v);
  const act = key => S('[data-action="' + key + '"]').click();
  const typed = (token, locale = language) => token.replace(/[0-9]/g, d => digits[locale][Number(d)]);
  const checks = [];
  const onlyDate = async () => {
    const values = {};
    for (const id of dateFields) {
      assert.equal(await F(id).getAttribute('type'), 'date', 'calendar inputs keep date semantics');
      assert.equal(await F(id).getAttribute('data-quote-number'), null, 'calendar input accidentally uses price tokenizer');
      values[id] = await value(id);
      assert.match(values[id], /^\d{4}-\d{2}-\d{2}$/);
    }
    return values;
  };
  const empty = () => S('[data-comparison="empty"]').waitFor({ state: 'visible' });
  const nothing = async () => {
    assert.equal(await S('[data-comparison="matched"]:visible').count(), 0, 'stale matched comparison was shown');
    assert.equal(await S('[data-landed]:visible').count(), 0, 'unusable quote unexpectedly showed a price');
  };
  const totals = async (a, b) => {
    await S('[data-comparison="matched"]').waitFor({ state: 'visible' });
    for (const [id, expected] of [['a', a], ['b', b]]) {
      const r = await S('[data-landed="' + id + '"]').innerText();
      const formatted = r.match(/\u20b9\s*([\d,]+(?:\.\d\d?)?)/u)?.[1];
      assert.equal(Number(formatted?.replaceAll(',', '')), expected, 'exact delivered amount ' + id + ': ' + r);
    }
  };
  const issue = async key => {
    const reason = S('[data-finding="' + key + '"]').first();
    await reason.waitFor({ state: 'visible' });
    assert((await reason.innerText()).trim().length > 0, 'visible reason missing: ' + key);
    await nothing();
  };
  const numberHint = async (id, field) => {
    const input = F(id);
    assert.equal(await input.getAttribute('type'), 'text', 'native numeric scripts require text controls');
    assert.equal(await input.getAttribute('data-quote-number'), field);
    const ids = (await input.getAttribute('aria-describedby')).split(/\s+/);
    const hint = S('[data-quote-number-hint]').filter({ visible: true }).and(
      S(ids.map(x => '[id="' + x + '"]').join(',')),
    );
    await hint.waitFor({ state: 'visible' });
    assert(await hint.count() >= 1);
    const copy = (await hint.allInnerTexts()).join(' ');
    if (language === 'te') assert.match(copy, /[\u0c66-\u0c6f]/);
    if (language === 'hi') assert.match(copy, /[\u0966-\u096f]/);
    if (field === 'rupees') assert.match(copy, /12\.50/, 'price hint should show one ungrouped example and decimal dot');
    else assert.match(copy, /500/, 'quantity hint should name its upper bound');
  };
  const rawError = async (id, raw) => {
    const input = F(id);
    assert.equal(await value(id), raw, 'raw invalid input was silently altered: ' + id);
    assert.equal(await input.getAttribute('aria-invalid'), 'true', 'number error not exposed: ' + id);
    const ids = (await input.getAttribute('aria-describedby')).split(/\s+/);
    const error = S('[data-quote-number-error]').filter({ visible: true }).and(
      S(ids.map(x => '[id="' + x + '"]').join(',')),
    );
    await error.waitFor({ state: 'visible' });
    assert((await error.innerText()).trim().length > 0, 'no localized reason for invalid input');
    await nothing();
  };

  try {
    await select('language', language);
    await verifyLayout(page, language);
    await empty();
    await act('sample');
    await act('compare');
    await totals(80, 90);
    const dates = await onlyDate();
    await numberHint('quantity', 'quantity');
    await numberHint('price-a', 'rupees');

    for (const id of ['quantity', 'quantity-a', 'quantity-b']) await fill(id, typed('10'));
    await fill('price-a', typed('8.05'));
    await fill('price-b', typed('7.03'));
    await select('tax-a', 'extra');
    await fill('tax-extra-a', typed('0.01'));
    await select('transport-b', 'extra');
    await fill('transport-extra-b', typed('20'));
    await act('compare');
    await totals(80.51, 90.30);
    assert.equal(await value('quantity'), '10');
    assert.equal(await value('quantity-a'), '10');
    assert.equal(await value('price-a'), '8.05');
    assert.equal(await value('tax-extra-a'), '0.01');
    assert.deepEqual(await onlyDate(), dates);
    checks.push('native/ASCII units and two-decimal price are exact; one tax and freight add-on per full quantity: ₹80.51 / ₹90.30');

    const other = language === 'hi' ? 'te' : 'hi';
    await select('language', other);
    await totals(80.51, 90.30);
    assert.equal(await value('price-b'), '7.03');
    assert.equal(await value('quantity'), '10');
    assert.deepEqual(await onlyDate(), dates);
    for (const id of ['quantity', 'quantity-a', 'quantity-b']) await fill(id, '11');
    await fill('price-a', '8.07');
    await nothing();
    await select('language', language);
    for (const id of ['quantity', 'quantity-a', 'quantity-b']) assert.equal(await value(id), '11');
    assert.equal(await value('price-a'), '8.07');
    assert.deepEqual(await onlyDate(), dates);
    await nothing();
    await act('compare');
    await totals(88.78, 97.33);
    checks.push('locale switch keeps exact committed terms and pending ASCII edits; dates unchanged; dirty comparisons never stay visible');

    for (const raw of [
      ' 8.07', '8.070', '\u20b98.07', '+8.07', '8,07',
      typed('8', language === 'en' ? 'te' : language) + '.07',
    ]) {
      await fill('price-a', raw);
      await nothing();
      await act('compare');
      await rawError('price-a', raw);
    }
    await fill('price-a', '8.07');
    await act('compare');
    await totals(88.78, 97.33);
    const foreign = typed('11', other);
    await fill('quantity', foreign);
    await act('compare');
    await rawError('quantity', foreign);
    await select('language', other);
    await rawError('quantity', foreign);
    await act('compare');
    await rawError('quantity', foreign);
    await fill('quantity', '11');
    await act('compare');
    await totals(88.78, 97.33);
    await select('language', language);
    assert.deepEqual(await onlyDate(), dates);
    checks.push('space/sign/currency/grouping/mixed letters/extra precision invalid; formerly foreign digits not reinterpreted by switching locale until explicit edit');

    await select('tax-b', 'extra');
    await fill('tax-extra-b', '');
    await act('compare');
    await issue('tax');
    await fill('tax-extra-b', typed('0'));
    await act('compare');
    await totals(88.78, 97.33);
    await select('tax-a', 'included');
    await fill('price-a', '');
    await act('compare');
    await issue('price');
    await fill('price-a', typed('0'));
    await act('compare');
    await totals(0, 97.33);
    await fill('price-a', typed('8.07'));
    await select('tax-a', 'extra');
    await fill('tax-extra-a', typed('0.01'));
    await act('compare');
    await totals(88.78, 97.33);
    checks.push('blank price or extra fee stays unknown; explicit zero is accepted without hiding status or altering the other quote');

    await select('spec-b', 'container500');
    await act('compare');
    await issue('spec');
    await select('spec-b', 'container250');
    await select('unit-b', 'pack');
    await act('compare');
    await issue('unit');
    await select('unit-b', 'item');
    await fill('quantity-b', typed('9'));
    await act('compare');
    await issue('quantity');
    await fill('quantity-b', typed('11'));
    await select('destination-b', 'markapur');
    await act('compare');
    await issue('destination');
    await select('destination-b', 'gachibowli');
    await fill('asOf', '2026-12-24');
    await act('compare');
    await issue('expired');
    await fill('asOf', dates.asOf);
    await act('compare');
    await totals(88.78, 97.33);
    assert.deepEqual(await onlyDate(), dates);
    await verifyLayout(page, language);
    checks.push('unit/spec/quantity/destination mismatch and expiry still block comparison; restored same terms retain exact dates and prices');

    const fields = await S('input,textarea').evaluateAll(items => items.map(e =>
      [e.id, e.type, e.name, e.getAttribute('autocomplete')].join(' ')));
    assert(!fields.some(x => /(?:e-?mail|phone|telephone|password|address|aadhaar|cash)/i.test(x)));
    assert.equal(await S('a[href^="http"],a[href^="mailto:"],a[href^="tel:"]').count(), 0);
    await verifyIsolation(run);
    await act('reset');
    await empty();
    await nothing();
    await page.reload();
    await empty();
    await nothing();
    await verifyIsolation(run);
    checks.push('reset/reload clear; no identity or cash fields, observed application storage, network, clipboard or sensor calls');
    return { language, ...viewport, checks, testedDigitScript: scriptName[language], integratedQuoteLocalNumbers: true };
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const runs = [];
    for (const [language, width, height] of [['te', 360, 800], ['te', 1366, 768], ['hi', 390, 844], ['en', 1280, 800]]) {
      try { runs.push(await journey(browser, language, { width, height })); }
      catch (error) { throw new Error(language + ' ' + width + 'x' + height + ': ' + error.message); }
    }
    console.log(JSON.stringify({
      result:'passed', browser:'Chrome ' + browser.version(), entry:'offline file',
      integratedQuoteLocalNumbers:runs.every(run => run.integratedQuoteLocalNumbers), runs,
    }));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
