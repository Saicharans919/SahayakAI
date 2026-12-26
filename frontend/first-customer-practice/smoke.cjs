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
const site = fs.realpathSync(process.argv[2] || path.join(root, 'frontend', 'first-customer-practice'));
assert(subpath(root, site), 'serve only from inside this repository');
const entry = fs.realpathSync(path.join(site, 'index.html'));
assert(subpath(site, entry), 'entry escaped the selected candidate');
const allowFiles = new Set(['index.html', 'test-plan.js', 'view.js', 'local-handover-numbers.js', 'app.js', 'style.css']);
for (const name of allowFiles) {
  const candidate = path.join(site, name);
  assert.equal(fs.realpathSync(candidate), candidate, 'linked candidate asset: ' + name);
}

const allowedNumericPath = path.join(path.dirname(site), 'locale-readiness', 'local-numbers.js');
const numericAsset = fs.realpathSync(allowedNumericPath);
assert.equal(numericAsset, allowedNumericPath, 'numeric helper asset escaped candidate siblings');
assert(subpath(root, numericAsset), 'numeric helper escaped the checkout');

function directory(parent, name) {
  const child = path.join(parent, name);
  fs.mkdirSync(child, { recursive: true });
  assert.equal(fs.realpathSync(child), child, 'unexpected linked scratch component: ' + name);
  return child;
}
const frontend = fs.realpathSync(path.join(root, 'frontend'));
assert.equal(frontend, path.join(root, 'frontend'), 'unexpected linked frontend');
const pool = directory(directory(frontend, 'test-results'), 'first-customer-smoke');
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
    Object.defineProperty(window, '__firstCustomerSmokeUses', { value: uses });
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
  assert.deepEqual(await page.evaluate(() => window.__firstCustomerSmokeUses), [], 'app attempted storage, network or sensor access');
  assert.deepEqual(requests, [], 'attempted network or non-candidate file access');
  assert.deepEqual(errors, [], 'browser runtime or asset errors');
}

const demo = {
  idea: 'Fictional travelling shadow theatre backdrop rentals',
  sellingLocality: 'Fictional community hall area',
  buyer: 'Fictional rehearsal club',
  buyerNeed: 'Space to collect one flat-packed backdrop before practice',
  usualWay: 'Use their own old theatre backdrop',
  offerUnit: 'One flat-packed rehearsal backdrop for one session',
  channel: 'Collect at fictional rehearsal desk', capacity: 'Can reseat one sample pack each practice',
  a: 'Side shelf at the fictional counter', b: 'Corner mat at the fictional counter',
};

async function journey(browser, language, viewport) {
  const run = await openFixture(browser, viewport);
  const { page, context } = run;
  const S = selector => page.locator(selector);
  const fill = (id, val) => S('#' + id).fill(val);
  const select = (id, value) => S('#' + id).selectOption(value);
  const key = async id => {
    const control = S('#' + id);
    await control.focus();
    await control.press('Enter');
  };
  const practice = action => S('#practice-view [data-practice-action="' + action + '"]');
  const choose = async action => {
    const control = practice(action);
    await control.focus();
    await control.press('Enter');
  };
  const show = selector => S(selector).waitFor({ state: 'visible' });
  const state = async value => {
    try {
      await show('#outcome[data-decision="' + value + '"]');
    } catch {
      const decision = await S('#outcome').getAttribute('data-decision');
      const active = await page.evaluate(() => document.activeElement?.tagName);
      throw new Error('expected outcome ' + value + ', got ' + decision + ' (focus ' + active + ')');
    }
  };
  const evidence = [];
  const remember = item => evidence.push(item);
  const assertStage = async () => {
    const view = S('#practice-view [data-first-customer-practice]');
    const text = await view.locator('p').first().innerText();
    if (language === 'en') assert.match(text, /Fictional practice only.*not proof of demand or a sale/i);
    if (language === 'te') assert.match(text, /[\u0c00-\u0c7f]/, 'fictional-practice disclaimer must be present in Telugu');
    assert(await view.locator('p').first().isVisible(), 'fictional-practice disclaimer must remain visible');
  };
  const start = async (changes = {}) => {
    const input = { ...demo, ...changes };
    await fill('idea', input.idea);
    await key('start-practice');
    for (const id of ['sellingLocality', 'buyer', 'buyerNeed', 'usualWay']) await fill(id, input[id]);
    await key('continue-context');
    await fill('offerUnit', input.offerUnit);
    const channelField = S('#channel');
    if ((await channelField.evaluate(e => e.tagName)) === 'SELECT') await channelField.selectOption('pickup');
    else await channelField.fill(input.channel);
    if (input.capacity !== null) await fill('capacity', input.capacity);
    await select('variable', input.axis || 'handover');
    await fill('option-a', input.a);
    await fill('option-b', input.b);
    if (input.fit !== false) {
      const fit = S('#a-buyer');
      if (!(await fit.isVisible())) {
        const disclosure = S('details').filter({ has: fit }).locator('summary').first();
        await disclosure.focus();
        await disclosure.press('Enter');
      }
      for (const [id, value] of [
        ['a-buyer', 'mismatch'], ['a-capacity', 'fits'],
        ['b-buyer', 'fits'], ['b-capacity', 'fits'],
      ]) await select(id, value);
    }
    if (input.repairable !== false && await S('#repairable').isVisible() &&
        (await S('#repairable').getAttribute('type')) === 'checkbox') {
      await S('#repairable').check();
    }
    return input;
  };
  const terms = key => S('#comparison [data-term="' + key + '"]');
  const compare = () => key('compare');
  const assertNoValidatedComparison = async () => {
    assert(!(await S('#comparison').isVisible()), 'inapplicable terms must not reach comparison');
    assert(!(await practice('a').isVisible()), 'invalid variant cannot get a mock choice');
  };
  const newPractice = async () => {
    if (await S('#stop').isVisible()) await key('stop');
    else await page.reload();
    await S('#language').selectOption(language);
    await show('#idea');
  };

  try {
    await S('#language').selectOption(language);
    await verifyLayout(page, language);
    assert(await S('#start-practice').isVisible(), 'the self-authored path must work without an example');
    assert.equal(await S('#idea').inputValue(), '', 'a sample must not be selected by default');
    assert(!await S('#idea').evaluate(e => e.tagName === 'SELECT'), 'no fixed list of supported business types');
    assert(await S('#start-practice').evaluate(e =>
      (e.compareDocumentPosition(document.querySelector('#load-example')) & 4) !== 0),
      'example cards must stay secondary to the founder’s input');

    const fixture = await start();
    assert.equal(await S('#variable').inputValue(), 'handover');
    await compare();
    await show('#comparison');
    for (const [id, phrase] of [['a', fixture.a], ['b', fixture.b], ['usual', fixture.usualWay]]) {
      assert((await terms(id).innerText()).includes(phrase), 'missing exact visible A/B/usual term: ' + id);
    }
    assert.notEqual(fixture.a, fixture.b);
    assert(![fixture.a, fixture.b].includes(fixture.usualWay));
    await assertStage();
    await verifyLayout(page, language);
    for (const action of ['a', 'b', 'usual', 'neither', 'not_sure']) await show('#practice-view [data-practice-action="' + action + '"]');
    await state('unknown');
    remember('unseen own idea; two editable variants differ by one handover term, distinct existing option, no auto-choice');

    await choose('a');
    await state('revise');
    const resultFocus = await page.evaluate(() => ({
      tag: document.activeElement?.tagName, inPractice: Boolean(document.activeElement?.closest('#practice-view')),
    }));
    assert(resultFocus.inPractice && /^H[23]$/.test(resultFocus.tag), 'keyboard choice should move focus to result heading');
    await assertStage();
    await choose('compare_again');
    await choose('b');
    await state('revise');
    await choose('missed_handover');
    await state('revise');
    await choose('roleplay');
    await state('practise');
    if (language === 'en') {
      assert.match(await S('#practice-view').innerText(), /This example fits.*dry run only/i);
    }
    await assertStage();
    remember('mismatch revises; compatible fictional response reaches dry run only after a safe exception and no-spend fallback');

    await choose('compare_again');
    await choose('not_sure');
    await state('unknown');
    await choose('compare_again');
    await choose('usual');
    await state('pause');
    await choose('compare_again');
    await choose('neither');
    await state('pause');
    await assertStage();
    remember('hesitation remains unknown and usual/neither pauses without treating any response as demand');

    await choose('clear');
    await show('#idea');
    for (const id of ['idea', 'sellingLocality', 'buyer', 'buyerNeed', 'usualWay', 'offerUnit', 'channel', 'capacity', 'option-a', 'option-b']) {
      assert.equal(await S('#' + id).inputValue(), '', 'clear from view must erase host field: ' + id);
    }
    assert(!(await practice('a').isVisible()), 'old choice survived clearing');
    assert(!(await page.locator('body').innerText()).includes(fixture.usualWay));
    await newPractice();

    await start({ b: demo.a });
    await compare();
    await assertNoValidatedComparison();
    await newPractice();
    await start({ usualWay: demo.a });
    await compare();
    await assertNoValidatedComparison();
    await newPractice();
    await start({ b: '' });
    await compare();
    await assertNoValidatedComparison();
    await newPractice();
    await start({ capacity: null });
    await compare();
    await assertNoValidatedComparison();
    remember('equal A/B, usual equal to variant, and missing term or capacity stay incomplete');

    await newPractice();
    await start({ fit: false });
    await compare();
    await choose('b');
    await state('unknown');
    await assertStage();
    await newPractice();
    await start({ axis: 'time', a: '17:00', b: '18:30' });
    await compare();
    await show('#comparison');
    await key('edit-comparison');
    await select('variable', 'quantity');
    assert.equal(await S('#option-a').inputValue(), '', 'new variable must clear prior A');
    assert.equal(await S('#option-b').inputValue(), '', 'new variable must clear prior B');
    await assertNoValidatedComparison();
    await select('variable', 'time');
    await fill('option-a', '17:00');
    await fill('option-b', '18:30');
    const typed = S('#option-a');
    if ((await typed.getAttribute('type')) === 'time') {
      assert.equal(await typed.inputValue(), '17:00');
    } else {
      await typed.fill('17:00 and a second pickup point');
      await compare();
      await assertNoValidatedComparison();
    }
    remember('unknown fit stays unknown; axis changes clear prior terms and time disallows compound values');

    const fields = await S('input, textarea').evaluateAll(items =>
      items.map(e => [e.id, e.name, e.type].join(' ')));
    assert(!fields.some(x => /(?:e-?mail|telephone|phone|password|address|aadhaar|payment)/i.test(x)));
    assert.equal(await S('a[href^="http"],a[href^="mailto:"],a[href^="tel:"]').count(), 0);
    await verifyIsolation(run);
    await newPractice();
    await key('load-example');
    await show('#sample-marker');
    assert.equal(await S('#option-a').inputValue(), '17:00');
    assert.equal(await S('#option-b').inputValue(), '18:30');
    assert(!(await S('#idea').inputValue()).includes(demo.idea), 'standalone sample must not ingest the user idea');
    await compare();
    await assertStage();
    await state('unknown');
    await choose('not_sure');
    await state('unknown');
    await verifyIsolation(run);
    await page.reload();
    await show('#idea');
    assert.equal(await S('#idea').inputValue(), '');
    assert(!(await practice('a').isVisible()));
    await verifyIsolation(run);
    remember('keyboard works, reset and reload clear host and view; no observed external access, identities or spending');
    return { language, ...viewport, checks: evidence };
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
