'use strict';

// Run from the repository root. The packaged copy may be tested with an
// explicit, fresh extraction directory inside this repo.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createRequire } = require('node:module');

const root = fs.realpathSync(process.cwd());
const source = path.join(root, 'frontend', 'founder-mock');
const site = fs.realpathSync(process.argv[2] || source);
const index = fs.realpathSync(path.join(site, 'index.html'));
const inside = (parent, candidate) => {
  const rel = path.relative(parent, candidate);
  return Boolean(rel) && !path.isAbsolute(rel) && !rel.split(path.sep).includes('..');
};
assert(inside(root, site) && inside(site, index), 'run from the repo; test entry must stay inside the supplied directory');
const scratchParent = path.join(root, 'frontend', 'test-results');
assert(inside(root, fs.realpathSync(path.dirname(scratchParent))), 'test output parent escaped repo');
fs.mkdirSync(scratchParent, { recursive: true });
assert(inside(root, fs.realpathSync(scratchParent)), 'test output escaped repo');
const scratchBase = path.join(scratchParent, 'founder-mock-smoke');
fs.mkdirSync(scratchBase, { recursive: true });
assert(inside(scratchParent, fs.realpathSync(scratchBase)), 'scratch base escaped test output');
const scratch = fs.mkdtempSync(path.join(scratchBase, 'isolated-'));
const owned = fs.realpathSync(scratch);
assert.equal(path.dirname(owned), fs.realpathSync(scratchBase), 'profile directory escaped scratch base');
function cleanup() {
  if (fs.existsSync(owned) && fs.realpathSync(owned) === owned &&
      path.dirname(owned) === fs.realpathSync(scratchBase) &&
      path.basename(owned).startsWith('isolated-')) {
    fs.rmSync(owned, { recursive: true, force: true });
  }
}
process.on('exit', cleanup);
for (const k of ['TMP', 'TEMP', 'TMPDIR']) {
  process.env[k] = owned;
}

const appRequire = createRequire(path.join(root, 'frontend', 'package.json'));
const { chromium } = appRequire('playwright');

async function createRun(browser, { language, width, height }) {
  const context = await browser.newContext({
    offline: true, viewport: { width, height }, permissions: [],
    serviceWorkers: 'block', acceptDownloads: false,
  });
  const external = [];
  await context.route(/^https?:/i, route => route.abort());
  context.on('request', request => {
    if (/^(?:https?|wss?):/i.test(request.url())) external.push('network request');
  });
  await context.addInitScript(() => {
    const record = [];
    Object.defineProperty(window, '__founderSmokeAccess', { value: record });
    // Monitor app attempts only. Unlike reading Storage in the test, this
    // cannot accidentally create any app records or touch an existing profile.
    for (const key of ['indexedDB', 'localStorage', 'sessionStorage', 'caches']) {
      const original = Object.getOwnPropertyDescriptor(window, key);
      if (original?.get && original.configurable) {
        Object.defineProperty(window, key, { ...original, get() {
          record.push(key);
          return original.get.call(this);
        } });
      }
    }
    const wrap = (obj, key) => {
      const original = obj?.[key];
      if (typeof original !== 'function') return;
      obj[key] = function(...args) {
        record.push(key);
        return original.apply(this, args);
      };
    };
    wrap(Storage.prototype, 'setItem');
    wrap(Storage.prototype, 'removeItem');
    wrap(IDBFactory.prototype, 'open');
    if (navigator.serviceWorker) wrap(ServiceWorkerContainer.prototype, 'register');
    wrap(navigator, 'sendBeacon');
    wrap(window, 'fetch');
    wrap(XMLHttpRequest.prototype, 'open');
    if (navigator.mediaDevices) wrap(MediaDevices.prototype, 'getUserMedia');
    const cookies = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
    if (cookies?.set && cookies.configurable) {
      Object.defineProperty(Document.prototype, 'cookie', {
        ...cookies,
        set(value) { record.push('cookie write'); return cookies.set.call(this, value); },
      });
    }
  });
  const page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(3300);
  page.on('pageerror', error => errors.push(error.message));
  page.on('websocket', () => external.push('websocket'));
  page.on('requestfailed', request => {
    if (request.isNavigationRequest() || request.url().startsWith('file:')) {
      errors.push('local resource failed: ' + path.basename(request.url()));
    }
  });

  const S = selector => page.locator(selector);
  const act = (name, scope = page) => scope.locator('[data-action="' + name + '"]').click();
  const field = (id, value) => S('#' + id).fill(value);
  const select = (id, value) => S('#' + id).selectOption(value);
  const timepoint = async () => {
    const data = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      viewport: innerWidth,
      language: document.documentElement.lang,
      matches: document.querySelectorAll('main h1').length,
      tiny: [...document.querySelectorAll('button,input,select,textarea')]
        .filter(el => el.getClientRects().length && el.getBoundingClientRect().height < 47.5)
        .map(el => el.id || el.getAttribute('data-action') || el.tagName),
    }));
    assert(data.width <= data.viewport + 1, 'horizontal overflow ' + JSON.stringify(data));
    assert.equal(data.language, language, 'document language must match the selected locale');
    assert.deepEqual(data.tiny, [], 'touch targets shorter than 48 CSS pixels');
  };
  const stable = async () => {
    assert.deepEqual(await page.evaluate(() => window.__founderSmokeAccess), [],
      'app attempted storage, network, microphone or background registration');
    assert.deepEqual(external, [], 'external browser request attempted');
    assert.deepEqual(errors, [], 'page reported runtime/resource errors');
  };
  await page.goto(pathToFileURL(index).href);
  await select('language', language);
  return { page, context, S, act, field, select, timepoint, stable };
}

// All names below are conspicuously synthetic and anonymous.
async function journey(browser, setting) {
  const { language } = setting;
  const { page, context, S, act, field, select, timepoint, stable } =
    await createRun(browser, setting);
  const evidence = [];
  const seen = name => evidence.push(name);
  const assertNoCashAsk = async (label) => {
    assert.equal(await S('#cashAmount, [data-action^="cash-"]').count(), 0,
      label + ': no cash amount request before the estimate');
  };
  const selectForm = selector => S(selector).waitFor({ state: 'visible' });
  const next = selector => act('next', S(selector));
  const known = phase => S('[data-known="' + phase + '"]');
  const record = async (selector, attr) => S(selector).getAttribute(attr);

  try {
    await selectForm('#discovery');
    await assertNoCashAsk('intake');
    await timepoint();
    const intakeTitle = await S('#step-title').innerText();
    if (language === 'te') assert.match(intakeTitle, /[\u0c00-\u0c7f]/);
    if (language === 'hi') assert.match(intakeTitle, /[\u0900-\u097f]/);
    await select('locality', 'gachibowli');
    await field('buyer', 'Fictional early-shift workers');
    await field('need', 'Fictional quick breakfast pickup');
    await select('channel', 'pickup');
    await next('#discovery');

    await selectForm('#ideaForm');
    await assertNoCashAsk('idea');
    await select('idea', 'idli');
    await next('#ideaForm');
    await S('[data-action="costs"]').waitFor();
    await assertNoCashAsk('operations');
    await timepoint();
    seen('place, buyer and operating flow before any funding control');

    await field('units', '3');
    await act('costs');
    await S('[data-row]').first().waitFor();
    await assertNoCashAsk('unknown estimate');
    assert.equal(await record('[data-estimate-status]', 'data-estimate-status'), 'unknown');
    assert.equal(await S('[data-estimate-status="complete"]').count(), 0, 'unknown cannot display a complete total');
    await act('sample');
    await timepoint();
    const quoteRows = S('[data-evidence-kind="fictional"]');
    const upfront = quoteRows.first();
    const disclosure = upfront.locator('details');
    const summary = disclosure.locator('summary');
    const localized = {
      te: ['ఉదాహరణ కోసం పెట్టిన స్థానిక దుకాణం ధర', 'గచ్చిబౌలి, హైదరాబాద్', 'ఒక్కసారి మొత్తం', 'ఒక్క యూనిట్‌కు'],
      hi: ['उदाहरण के लिए रखा गया स्थानीय दुकान का दाम', 'गच्चीबौली, हैदराबाद', 'एक बार का कुल', 'प्रति इकाई'],
      en: ['Fictional local shop quote', 'Gachibowli, Hyderabad', 'Flat amount', 'Per unit'],
    }[language];
    const [label, place, fixed, perUnit] = localized;
    assert(await upfront.isVisible(), 'source evidence must appear on the sample estimate itself');
    assert.equal(await upfront.locator(':scope > strong').innerText(), label,
      'quote must be clearly identified as a fictional local example');
    assert.equal(await upfront.getAttribute('data-evidence-place'), 'gachibowli');
    const quoteDate = await upfront.getAttribute('data-evidence-as-of');
    assert.match(quoteDate, /^\d{4}-\d{2}-\d{2}$/);
    const detailsBefore = await upfront.innerText();
    for (const token of [place, quoteDate, fixed, '\u20b9680']) {
      assert(detailsBefore.includes(token), 'visible quote is missing locality, date or amount basis: ' + token);
    }
    const unitDetails = await quoteRows.nth(1).innerText();
    assert(unitDetails.includes(perUnit) && unitDetails.includes('\u20b917'),
      'per-unit basis and price must be visible before funding');
    const ref = await upfront.getAttribute('data-evidence-ref');
    assert.match(ref, /^fixture-gachibowli-idli-/);
    assert(!detailsBefore.includes(ref), 'raw reference should not clutter the founder-facing quote');
    assert.equal(await disclosure.getAttribute('open'), null, 'reference defaults closed');
    await summary.focus();
    await summary.press('Enter');
    assert.notEqual(await disclosure.getAttribute('open'), null, 'reference opens from keyboard');
    assert(await disclosure.locator('span').isVisible());
    assert.equal(await disclosure.locator('span').innerText(), ref, 'disclosure retains the exact bound quote reference');
    await summary.click();
    assert.equal(await disclosure.getAttribute('open'), null, 'reference can be dismissed by click');
    await assertNoCashAsk('sample estimate');
    const subtotal = await known('startup').innerText();
    assert.match(subtotal, /\d/, 'verified fixture contribution actually shown');
    const full = S('[data-estimate-status="complete"]');
    const completeTotal = 76600;
    const moneyIn = (body, num) => {
      const token = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(num);
      return new RegExp('\\u20b9\\s*' + token + '(?:[.,]00)?(?![\\d.,])').test(body);
    };
    const checkRupees = async (locator, num) => {
      await locator.waitFor({ state: 'visible' });
      const visible = await locator.innerText();
      assert(moneyIn(visible, num), 'expected visible INR ' + num + ': ' + visible);
    };
    await checkRupees(known('startup'), 680);
    await checkRupees(known('recurring'), 86);
    await checkRupees(full, 680 + 17 * 3 + 35);
    seen('visible fictional source, exact locality and date precede funding; 680 + 17x3 + 35 = 766');
    const amount = S('[data-manual]').first();
    await amount.fill('999');
    await act('apply');
    assert.equal(await record('[data-estimate-status]', 'data-estimate-status'), 'partial');
    assert.equal(await full.count(), 0, 'missing or unverified line removes full total');
    await checkRupees(known('recurring'), 86);
    assert(!moneyIn(await known('startup').innerText(), 0), 'unknown startup cannot be silently zero');
    await assertNoCashAsk('partial estimate');
    seen('unverified price leaves a partial subtotal, never a complete total');

    await act('funding');
    await act('cash-zero');
    await act('compare');
    assert.equal(await S('[data-gap]').count(), 0, 'incomplete costs cannot generate a full funding gap');
    await act('back');
    await amount.fill('');
    await act('apply');
    await checkRupees(full, 766);
    await act('funding');
    await timepoint();
    assert.equal(await S('[data-gap]').count(), 0, 'before opt-in compare, no funding gap');
    await act('cash-unknown');
    assert.equal(await record('[data-funding-state]', 'data-funding-state'), 'unknown');
    assert.equal(await S('[data-gap]').count(), 0, 'unknown contribution is not zero');
    await act('cash-zero');
    await act('compare');
    assert.equal(await record('[data-funding-state]', 'data-funding-state'), 'zero');
    await checkRupees(S('[data-gap]'), completeTotal / 100);
    await act('cash-positive');
    assert.equal(await S('#cashForm input').count(), 1, 'only one business-only contribution input');
    await field('cashAmount', '10000');
    await act('compare');
    assert.equal(await record('[data-funding-state]', 'data-funding-state'), 'positive');
    await checkRupees(S('[data-gap]'), 0);
    if (language === 'en') assert.doesNotMatch(await S('main').innerText(),
      /(?:household|home)\s+(?:reserve|savings)|deduct\s+(?:household|home)/i,
      'no household reserve or deduction in this rehearsal');
    seen('business-only funding: unknown is unresolved, zero and 10000 differ');

    await act('place');
    await selectForm('#discovery');
    await select('opArea', 'markapur');
    assert.equal(await S('#locality').inputValue(), 'gachibowli', 'selling and operating areas are independent');
    await next('#discovery');
    await selectForm('#ideaForm');
    await select('idea', 'idli');
    await next('#ideaForm');
    await field('units', '3');
    await act('costs');
    await S('[data-row]').first().waitFor();
    assert.equal(await S('[data-evidence-place="gachibowli"],[data-estimate-status="complete"],[data-gap]').count(), 0,
      'an old price, total or gap may not survive a locality switch');
    await act('sample');
    await checkRupees(known('startup'), 500);
    await checkRupees(known('recurring'), 64);
    await checkRupees(full, 564);
    assert.equal(await S('[data-evidence-place="gachibowli"]').count(), 0);
    assert(await S('[data-evidence-place="markapur"]').first().isVisible());
    await timepoint();
    seen('changing operating area independent of selling area invalidates old quote and gap; Markapur totals 564');
    await stable();

    await page.reload();
    await selectForm('#discovery');
    assert.equal(await S('#buyer').inputValue(), '', 'buyer details must not survive reload');
    assert.equal(await S('#need').inputValue(), '', 'customer needs must not survive reload');
    await stable();
    seen('reload resets intake; no monitored storage, provider or external request');
    if (language === 'en') {
      await select('language', language);
      const buyer = 'Fictional morning shift';
      const need = 'Fictional hot snack before work';
      await select('locality', 'another');
      await field('otherPlace', 'Fictional test town');
      await field('buyer', buyer);
      await field('need', need);
      await select('channel', 'pickup');
      await next('#discovery');
      await selectForm('#ideaForm');
      await select('idea', 'help');
      assert.equal(await S('#ability').inputValue(), 'skip', 'ability is optional');
      await assertNoCashAsk('undecided idea');
      assert(await S('[data-action="choose-idli"]').isVisible(),
        'an undecided founder must have a tap alternative');
      assert(await S('[data-action="choose-alteration"]').isVisible());
      assert(await S('[data-action="choose-errands"]').isVisible());
      await act('choose-idli');
      if (await S('#ideaForm').isVisible()) await next('#ideaForm');
      await S('#operations').waitFor();
      const action = await S('[data-first-customer]').innerText();
      assert(action.includes(buyer) && action.includes(need) && /suggest one pickup point and time/i.test(action),
        'the proposed action itself must use buyer, need and channel');
      await assertNoCashAsk('new locality and idea');
      await act('costs');
      assert.equal(await S('[data-action="sample"],[data-evidence-kind="fictional"]').count(), 0,
        'a typed locality cannot borrow a predefined locality’s sample or price');
      assert.equal(await record('[data-estimate-status]', 'data-estimate-status'), 'unknown');
      await timepoint();
      await stable();
      seen('undecided route works without skills; next action uses buyer, need and channel; typed locality stays unpriced');
    }

    return { ...setting, checks: evidence, completeTotalPaise: completeTotal };
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ channel:'chrome', headless: true });
  try {
    const runs = [];
    for (const setting of [
      { language: 'te', width: 360, height: 800 },
      { language: 'te', width: 1366, height: 768 },
      { language: 'hi', width: 390, height: 844 },
      { language: 'en', width: 1280, height: 800 },
    ]) {
      try {
        runs.push(await journey(browser, setting));
      } catch (error) {
        throw new Error(setting.language + ' ' + setting.width + 'x' + setting.height + ': ' + error.message);
      }
    }
    console.log(JSON.stringify({ result: 'passed', browser: 'Chrome ' + browser.version(),
      entry: 'offline file', runs }));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
