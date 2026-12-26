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
const site = fs.realpathSync(process.argv[2] || path.join(root, 'frontend', 'business-cost-practice'));
assert(subpath(root, site), 'serve only from inside this repository');
const entry = fs.realpathSync(path.join(site, 'index.html'));
assert(subpath(site, entry), 'entry escaped the selected candidate');
const allowFiles = new Set(['index.html', 'cost-handoff.js', 'cost-view.js', 'app.js', 'style.css']);
for (const name of allowFiles) {
  const candidate = path.join(site, name);
  assert.equal(fs.realpathSync(candidate), candidate, 'linked candidate asset: ' + name);
}

const quoteDirectory = fs.realpathSync(path.join(path.dirname(site), 'local-quote-preview'));
assert.equal(quoteDirectory, path.join(path.dirname(site), 'local-quote-preview'), 'checker asset escaped candidate siblings');
assert(subpath(root, quoteDirectory));
const quoteAsset = path.join(quoteDirectory, 'quote.js');
assert.equal(fs.realpathSync(quoteAsset), quoteAsset, 'checker asset must not be linked');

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
const pool = directory(directory(frontend, 'test-results'), 'business-cost-smoke');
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
      if (p !== quoteAsset && p !== numericAsset && (path.dirname(p) !== site || !allowFiles.has(path.basename(p)))) requests.push('unexpected file asset');
    }
  });
  await context.addInitScript(() => {
    const uses = [];
    Object.defineProperty(window, '__businessCostSmokeUses', { value: uses });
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
  assert.deepEqual(await page.evaluate(() => window.__businessCostSmokeUses), [], 'app attempted storage, network or sensor access');
  assert.deepEqual(requests, [], 'attempted network or non-candidate file access');
  assert.deepEqual(errors, [], 'browser runtime or asset errors');
}
const acceptedTotal = 370;
const rawIdea = 'Fictional portable shadow theatre backdrop setup service';

async function journey(browser, language, viewport) {
  const run = await openFixture(browser, viewport);
  const { page, context } = run;
  const S = locator => page.locator(locator);
  const action = name => S('[data-cost-action="' + name + '"]');
  const row = id => S('[data-cost-row="' + id + '"]');
  const form = name => S('[data-cost-form="' + name + '"]');
  const show = locator => locator.waitFor({ state: 'visible' });
  const checks = [];
  const click = async locator => {
    await locator.focus();
    await locator.press('Enter');
  };
  const showForm = async name => {
    const f = form(name);
    await f.waitFor({ state: 'attached' });
    if (!(await f.isVisible())) {
      const disclosures = f.locator('xpath=ancestor::details').locator('summary');
      if (await disclosures.count()) await click(disclosures.last());
    }
    await show(f);
    return f;
  };
  const field = async (name, attr, key) => (await showForm(name)).locator('[' + attr + '="' + key + '"]');
  const setValue = async (el, value) => {
    const info = await el.evaluate(node => ({ tag: node.tagName, type: node.type }));
    if (info.tag === 'SELECT') await el.selectOption(value);
    else if (info.type === 'checkbox') {
      if (value) await el.check();
      else await el.uncheck();
    } else await el.fill(String(value));
  };
  const getValue = async el => {
    if ((await el.getAttribute('type')) === 'checkbox') return el.isChecked();
    return el.inputValue();
  };
  const options = el => el.locator('option').evaluateAll(items => items.map(x => x.value));
  const quoteField = async (id, key) => field('quote-' + id, 'data-quote-input', key);
  const lineField = async (id, key) => field('edit-' + id, 'data-row-input', key);
  const scopeField = async key => field('scope', 'data-cost-context', key);
  const apply = async name => click((await showForm(name)).locator('button[type="submit"]'));
  const exactRupees = async (locator, amount) => {
    await show(locator);
    const values = [...(await locator.innerText()).matchAll(/\u20b9\s*([\d,]+(?:\.\d{1,2})?)/g)]
      .map(match => Number(match[1].replaceAll(',', '')));
    assert(values.includes(amount), 'expected visible INR ' + amount + ', got ' + values.join(','));
  };
  const incomplete = async () => {
    await show(S('[data-cost-total="incomplete"]'));
    assert.equal(await S('[data-cost-first-cycle]:visible').count(), 0);
    assert.equal(await action('open-funds').count(), 0);
    assert.equal(await S('[data-cost-gap]:visible').count(), 0);
  };
  const chooseQuote = async id => {
    await apply('quote-' + id);
    try {
      await show(action('select-' + id));
    } catch {
      const input = await form('quote-' + id).locator('[data-quote-input]').evaluateAll(nodes =>
        Object.fromEntries(nodes.map(n => [n.getAttribute('data-quote-input'), n.value])));
      throw new Error('quote ' + id + ' not selectable after ' + checks.length + ' completed groups: ' + JSON.stringify(input));
    }
    await click(action('select-' + id));
  };
  const blocked = async id => {
    await apply('quote-' + id);
    assert.equal(await action('select-' + id).count(), 0, id + ' terms must not be eligible');
    await incomplete();
    await exactRupees(S('[data-cost-subtotal="startup"]'), 300);
  };
  const funds = async (mode, raw = '100') => {
    const opener = action('open-funds');
    if (await opener.isVisible()) await click(opener);
    await click(action('cash-' + mode));
    if (mode === 'positive') {
      await S('[data-cost-cash]').fill(raw);
    }
    const submit = form('cash').locator('button[type="submit"]');
    if (await submit.isVisible()) await click(submit);
  };


  const digitScript = ({te:'telugu', hi:'devanagari', en:'latin'})[language];
  const digits = { te:'\u0c66\u0c67\u0c68\u0c69\u0c6a\u0c6b\u0c6c\u0c6d\u0c6e\u0c6f',
    hi:'\u0966\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f', en:'0123456789' };
  const typed = (text, locale = language) => text.replace(/[0-9]/g, digit => digits[locale][Number(digit)]);
  const hintsFor = async (locator, mode) => {
    assert.equal(await locator.getAttribute('data-cost-number'), mode);
    const hint = locator.locator('xpath=ancestor::label[1]').locator('[data-cost-number-hint]');
    await show(hint);
    const copy = await hint.innerText();
    if (language === 'te') assert.match(copy, /[\u0c66-\u0c6f]/, 'Telugu hint should demonstrate native digits');
    if (language === 'hi') assert.match(copy, /[\u0966-\u096f]/, 'Hindi hint should demonstrate Devanagari digits');
    if (mode === 'rupees') assert(copy.includes('12.50'), 'rupee hint should show the ungrouped decimal format');
    else assert.match(copy, /500/, 'quantity hint should advertise the current 500 bound');
    const id = await hint.getAttribute('id');
    assert((await locator.getAttribute('aria-describedby')).split(/\s+/).includes(id),
      'localized numeric hint must be associated with input');
  };
  const numberError = async (locator, verbatim) => {
    assert.equal(await locator.inputValue(), verbatim, 'bad token was normalized or erased without correction');
    assert.equal(await locator.getAttribute('aria-invalid'), 'true');
    const localized = locator.locator('xpath=ancestor::label[1]').locator('[data-cost-number-error]');
    await show(localized);
    assert((await localized.innerText()).trim().length > 0, 'number error was not explained');
  };
  const numericDrill = async (lane) => {
    assert(digitScript);
    const picker = S('#language');
    const other = language === 'hi' ? 'te' : 'hi';
    await funds('positive', typed('100.05'));
    const cash = S('[data-cost-cash]');
    await hintsFor(cash, 'rupees');
    await exactRupees(S('[data-cost-gap]'), 269.95);
    assert.equal(await cash.inputValue(), '100.05', 'accepted amount should retain exact paise');
    await picker.selectOption(other);
    await exactRupees(S('[data-cost-first-cycle]'), acceptedTotal);
    await exactRupees(S('[data-cost-gap]'), 269.95);
    assert.equal(await cash.inputValue(), '100.05', 'locale switch changed accepted fictional cash');
    await picker.selectOption(language);
    await exactRupees(S('[data-cost-gap]'), 269.95);
    const mixed = (language === 'en' ? digits.te : digits[language])[1] + '00.05';
    for (const raw of [mixed, ' 100.05', '100.055']) {
      await cash.fill(raw);
      await apply('cash');
      await numberError(cash, raw);
      assert.equal(await S('[data-cost-gap]:visible').count(), 0, 'invalid cash must not show a computed gap');
      await exactRupees(S('[data-cost-first-cycle]'), acceptedTotal);
    }
    await cash.fill('');
    await apply('cash');
    await numberError(cash, '');
    assert.equal(await S('[data-cost-gap]:visible').count(), 0, 'blank positive cash cannot be confused with explicit zero');
    await funds('zero');
    await exactRupees(S('[data-cost-gap]'), acceptedTotal);
    await funds('unknown');
    assert.equal(await S('[data-cost-gap]:visible').count(), 0, 'unknown cannot inherit the zero calculation');

    const selectedBefore = await row(lane).getAttribute('data-cost-row-status');
    const rawForeign = typed('3', other);
    let qty = await lineField(lane, 'quantity');
    await hintsFor(qty, 'quantity');
    await qty.fill(rawForeign);
    await apply('edit-' + lane);
    await numberError(qty, rawForeign);
    assert.equal(await row(lane).getAttribute('data-cost-row-status'), selectedBefore);
    await incomplete();
    // This token is native in the destination locale but must remain held
    // until the user edits it rather than silently becoming newly valid.
    await picker.selectOption(other);
    qty = await lineField(lane, 'quantity');
    await numberError(qty, rawForeign);
    await apply('edit-' + lane);
    await numberError(qty, rawForeign);
    await incomplete();
    assert.equal(await row(lane).getAttribute('data-cost-row-status'), selectedBefore);
    await qty.fill('3');
    await apply('edit-' + lane);
    await exactRupees(S('[data-cost-first-cycle]'), acceptedTotal);
    assert.equal(await row(lane).getAttribute('data-cost-row-status'), selectedBefore);
    assert.equal(await S('[data-cost-gap]:visible').count(), 0);
    await picker.selectOption(language);
    await exactRupees(S('[data-cost-first-cycle]'), acceptedTotal);
    checks.push('local/ASCII exact paise; mixed scripts, whitespace and extra precision give visible errors; blank differs from zero; locale preserves prior accepted values and holds foreign drafts until retyped');
  };

  try {
    await S('#language').selectOption(language);
    await verifyLayout(page, language);
    assert(await S('#start-cost-practice').isVisible());
    assert.equal(await S('#business-idea').inputValue(), '');
    assert(await S('#start-cost-practice').evaluate(e =>
      (e.compareDocumentPosition(document.querySelector('#cost-example')) & 4) !== 0),
      'the custom idea route must come before the sample shortcut');
    await click(S('#cost-example'));
    await show(S('[data-cost-view="active"]'));
    if (language === 'en') {
      const notice = await S('[data-cost-view]').innerText();
      assert.match(notice, /Fictional practice only/i);
      assert.match(notice, /not an actual expense or proof of demand/i);
    }
    await show(row('r1'));
    await show(row('r2'));
    await incomplete();
    assert.equal(await action('select-r1').count(), 0, 'prefilled sample was examined without request');
    assert.equal(await S('[data-cost-first-cycle]:visible').count(), 0, 'prefilled sample was auto selected');

    await setValue(await lineField('r1', 'hypothetical'), '999');
    await apply('edit-r1');
    await exactRupees(S('[data-cost-hypothetical="r1"]'), 999);
    await incomplete();
    await apply('quote-r1');
    await show(action('select-r1'));
    await incomplete();
    assert.notEqual(await row('r1').getAttribute('data-cost-row-status'), 'selected',
      'Check quote should not select it');
    await click(action('select-r1'));
    await exactRupees(S('[data-cost-subtotal="startup"]'), 300);
    await exactRupees(S('[data-cost-hypothetical="r1"]'), 999);
    await incomplete();
    checks.push('prefilled compatible quote remains unselected; separate assumption does not count; explicit setup selection yields only ₹300');

    const lane = 'r2';
    for (const [key, build] of [
      ['quantity', () => '99'],
      ['unit', async el => {
        const initial = await getValue(el);
        return (await options(el)).find(v => v !== '' && v !== initial);
      }],
      ['destinationId', async el => (await getValue(el)) === 'workshop-b' ? 'market-a' : 'workshop-b'],
      ['validThrough', () => '2000-01-01'],
      ['observedOn', () => '2090-01-01'],
      ['tax', () => 'unknown'],
      ['transport', () => 'unknown'],
      ['unitPrice', () => ''],
      ['specMatch', () => 'different'],
    ]) {
      const input = await quoteField(lane, key), initial = await getValue(input);
      const badValue = await build(input);
      assert.notEqual(badValue, undefined, 'expected alternate: ' + key);
      assert.notEqual(badValue, initial, 'invalid test did not change ' + key);
      await setValue(input, badValue);
      await blocked(lane);
      await setValue(await quoteField(lane, key), initial);
    }
    const mode = await quoteField(lane, 'transport');
    const previousTransport = await getValue(mode);
    await setValue(mode, 'extra');
    const emptyCharge = await quoteField(lane, 'transportExtra');
    const previousCharge = await getValue(emptyCharge);
    await setValue(emptyCharge, '');
    await blocked(lane);
    await setValue(await quoteField(lane, 'transport'), 'extra');
    await setValue(await quoteField(lane, 'transportExtra'), previousCharge);
    await setValue(await quoteField(lane, 'transport'), previousTransport);
    checks.push('wrong specification/unit/quantity/destination, stale/future/missing price, and unknown/blank charges block selection and full totals');

    const nativeQuantity = await quoteField(lane, 'quantity');
    const nativePrice = await quoteField(lane, 'unitPrice');
    await hintsFor(nativeQuantity, 'quantity');
    await hintsFor(nativePrice, 'rupees');
    await setValue(nativeQuantity, typed('3'));
    await setValue(nativePrice, typed('20.00'));
    await setValue(await quoteField(lane, 'tax'), 'extra');
    await setValue(await quoteField(lane, 'taxExtra'), typed('0'));
    await chooseQuote(lane);
    assert.equal(await getValue(await quoteField(lane, 'quantity')), '3');
    assert.equal(Number(await getValue(await quoteField(lane, 'unitPrice'))), 20);
    await show(S('[data-cost-total="complete"]'));
    await exactRupees(S('[data-cost-subtotal="recurring"]'), 70);
    await exactRupees(S('[data-cost-first-cycle]'), acceptedTotal);
    await verifyLayout(page, language);
    assert.equal(await S('[data-cost-gap]:visible').count(), 0, 'cash comparison must be optional');
    await funds('unknown');
    assert.equal(await S('[data-cost-gap]:visible').count(), 0, 'unknown must not become zero');
    await funds('zero');
    await exactRupees(S('[data-cost-gap]'), acceptedTotal);
    await funds('positive');
    await exactRupees(S('[data-cost-gap]'), acceptedTotal - 100);
    checks.push('both selected rows sum to ₹370; optional business-only unknown has no gap, explicit ₹0 gap ₹370, ₹100 gap ₹270');
    await numericDrill(lane);

    await setValue(await lineField(lane, 'quantity'), '4');
    await apply('edit-' + lane);
    await incomplete();
    await exactRupees(S('[data-cost-subtotal="startup"]'), 300);
    await blocked(lane);
    assert.equal(await getValue(await quoteField(lane, 'unitPrice')), '', 'changing quantity must discard the old quote terms');
    const now = await getValue(await scopeField('asOf'));
    const area = await getValue(await scopeField('destinationId'));
    const unit = await getValue(await lineField(lane, 'unit'));
    const channel = await getValue(await lineField(lane, 'channel'));
    // A fresh fictional quote is supplied from scratch at the new quantity.
    for (const [key, value] of [
      ['originId', 'workshop-b'], ['destinationId', area], ['specMatch', 'same'],
      ['unit', unit], ['quantity', '4'], ['channel', channel], ['observedOn', now],
      ['validThrough', now], ['unitPrice', '20'], ['tax', 'included'],
      ['transport', 'extra'], ['transportExtra', '10'],
    ]) await setValue(await quoteField(lane, key), value);
    await chooseQuote(lane);
    await exactRupees(S('[data-cost-first-cycle]'), 390);
    assert.equal(await S('[data-cost-gap]:visible').count(), 0, 'old cash reappeared after repricing');
    await funds('positive');
    await exactRupees(S('[data-cost-gap]'), 290);
    const destination = await scopeField('destinationId');
    const originalArea = await getValue(destination);
    await setValue(destination, originalArea === 'workshop-b' ? 'market-a' : 'workshop-b');
    await apply('scope');
    await incomplete();
    assert.equal(await action('cash-positive').count(), 0, 'changing scope retained old cash input');
    await apply('quote-r1');
    assert.equal(await action('select-r1').count(), 0, 'an old destination quote was offered for the new area');
    await setValue(await scopeField('destinationId'), originalArea);
    await apply('scope');
    await incomplete();
    assert.equal(await S('[data-cost-gap]:visible').count(), 0);
    checks.push('quantity edit unsets only its quote, invalidates old cash; destination edit withdraws quoted scope and restored old area does not auto-select');

    await click(action('clear'));
    await show(S('#business-idea'));
    assert.equal(await S('#business-idea').inputValue(), '', 'view clear must clear host idea');
    assert.equal(await S('[data-cost-first-cycle]:visible').count(), 0);
    assert.equal(await S('[data-cost-gap]:visible').count(), 0);
    await S('#business-idea').fill(rawIdea);
    await click(S('#start-cost-practice'));
    await show(S('[data-cost-view="active"]'));
    assert.equal(await (await scopeField('idea')).inputValue(), rawIdea, 'own idea must remain exact and editable');
    await incomplete();
    const initialCount = await S('[data-cost-row]').count();
    const customTitle = 'Fictional pack-away rehearsal setup';
    const customSpec = 'One setup and one pack-away of a half-width backdrop';
    for (const [key, value] of [
      ['label', customTitle], ['specification', customSpec], ['quantity', '1'],
      ['phase', 'startup'], ['unit', 'item'], ['channel', 'direct'],
    ]) await setValue(await field('add', 'data-row-input', key), value);
    await apply('add');
    const custom = S('[data-cost-row]').last();
    await custom.waitFor({ state: 'visible' });
    assert.equal(await S('[data-cost-row]').count(), initialCount + 1, 'add arbitrary cost row failed');
    assert((await custom.innerText()).includes(customTitle));
    assert((await custom.innerText()).includes(customSpec));
    await incomplete();
    const identity = await S('main input, main textarea').evaluateAll(items => items.map(e =>
      [e.id, e.type, e.name, e.getAttribute('data-row-input'), e.getAttribute('data-quote-input')].join(' ')));
    assert(!identity.some(x => /(?:e-?mail|telephone|phone|password|address|aadhaar|household)/i.test(x)));
    assert.equal(await S('a[href^="http"], a[href^="tel:"], a[href^="mailto:"]').count(), 0);
    await verifyIsolation(run);
    await page.reload();
    await show(S('#business-idea'));
    assert.equal(await S('#business-idea').inputValue(), '');
    assert.equal(await S('[data-cost-view="active"]').count(), 0);
    await verifyIsolation(run);
    checks.push('clear/reload remove rehearsal; freely typed unseen service and own cost row require no catalogue, identity, household amount, external calls or spend');

    return { language, ...viewport, checks, testedDigitScript: digitScript, integratedLocalNumbers: true };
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
    console.log(JSON.stringify({ result: 'passed', browser: 'Chrome ' + browser.version(), entry: 'offline file', integratedLocalNumbers: runs.every(run => run.integratedLocalNumbers), runs }));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
