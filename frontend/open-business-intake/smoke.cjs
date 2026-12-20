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
const site = fs.realpathSync(process.argv[2] || path.join(root, 'frontend', 'open-business-intake'));
assert(subpath(root, site), 'serve only from inside this repository');
const entry = fs.realpathSync(path.join(site, 'index.html'));
assert(subpath(site, entry), 'entry escaped the selected candidate');
const allowFiles = new Set(['index.html', 'intake.js', 'app.js', 'style.css']);
for (const name of allowFiles) {
  const candidate = path.join(site, name);
  assert.equal(fs.realpathSync(candidate), candidate, 'linked candidate asset: ' + name);
}

const quoteSite = fs.realpathSync(path.join(path.dirname(site), 'local-quote-preview'));
assert.equal(quoteSite, path.join(path.dirname(site), 'local-quote-preview'), 'sibling asset path escaped');
assert(subpath(root, quoteSite), 'sibling fixture escaped checkout');
const quoteFiles = new Set(['index.html', 'quote.js', 'app.js', 'style.css']);
for (const name of quoteFiles) {
  const candidate = path.join(quoteSite, name);
  assert.equal(fs.realpathSync(candidate), candidate, 'linked quote asset: ' + name);
}

function directory(parent, name) {
  const child = path.join(parent, name);
  fs.mkdirSync(child, { recursive: true });
  assert.equal(fs.realpathSync(child), child, 'unexpected linked scratch component: ' + name);
  return child;
}
const frontend = fs.realpathSync(path.join(root, 'frontend'));
assert.equal(frontend, path.join(root, 'frontend'), 'unexpected linked frontend');
const pool = directory(directory(frontend, 'test-results'), 'business-intake-smoke');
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
      const folder = path.dirname(p), name = path.basename(p);
      const allowed = (folder === site && allowFiles.has(name)) || (folder === quoteSite && quoteFiles.has(name));
      if (!allowed) requests.push('unexpected file asset');
    }
  });
  await context.addInitScript(() => {
    const uses = [];
    Object.defineProperty(window, '__intakeSmokeUses', { value: uses });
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
  assert.deepEqual(await page.evaluate(() => window.__intakeSmokeUses), [], 'app attempted storage, network or sensor access');
  assert.deepEqual(requests, [], 'attempted network or non-candidate file access');
  assert.deepEqual(errors, [], 'browser runtime or asset errors');
}

const CASES = [
  ['Neighbourhood café serving leftover bakery items', 'Fictional early-shift workers'],
  ['Tea stall near a bus terminus', 'Fictional morning bus riders'],
  ['Vegetable seller using returnable crates', 'Fictional home cooks'],
  ['Farmer selling produce directly to nearby households', 'Fictional households'],
  ['Portable blackout curtains rented to travelling theatre groups', 'Fictional theatre crews'],
];
const buyerQuestion = 'How can I get my first customer?';
const unfamiliar = 'Could light-sensitivity affect curtain return patterns after matinees?';

async function journey(browser, language, viewport) {
  const run = await openFixture(browser, viewport);
  const { page, context } = run;
  const S = selector => page.locator(selector);
  const click = id => S('#' + id).click();
  const fill = (id, value) => S('#' + id).fill(value);
  const useLanguage = () => S('#language').selectOption(language);
  const reply = S('#response');
  const checks = [];
  const state = async (...values) => {
    const current = await reply.getAttribute('data-state');
    assert(values.includes(current), 'response state ' + current + ', expected ' + values.join(' or '));
    assert(await reply.isVisible(), 'response should be visible');
  };
  const exact = async (selector, value) => assert.equal(await S(selector).textContent(), value);
  const start = async (idea, { buyer, locality } = {}) => {
    await fill('business', idea);
    if (buyer || locality) {
      const details = S('#optional-details');
      if ((await details.getAttribute('open')) === null) await details.locator('summary').click();
      if (buyer) await fill('buyer', buyer);
      if (locality) await fill('locality', locality);
    }
    await click('ask-business');
    await reply.waitFor({ state: 'visible' });
    await exact('#business-readback', idea);
  };
  const ask = async (question, idea) => {
    await fill('followup', question);
    await click('ask-followup');
    await exact('#question-readback', question);
    await exact('#business-readback', idea);
  };
  const reset = async () => {
    await click('reset');
    await reply.waitFor({ state: 'hidden' });
    for (const id of ['business', 'buyer', 'locality', 'initial-question', 'followup']) {
      assert.equal(await S('#' + id).inputValue(), '', 'reset left a field populated: ' + id);
    }
  };
  const single = async () => {
    assert(await S('#clarification-question').isVisible(), 'missing fact must be asked once and visibly');
    assert(await S('#answer-clarification').isVisible(), 'answer route missing');
    assert.equal(await S('#response #clarification-question:visible').count(), 1);
    assert.equal(await S('#followup:visible').count(), 1, 'only one clarification input should be shown');
  };
  const noFacts = async () => {
    const text = await S('#response-explanation, #next-action-text, #response-notes').allInnerTexts();
    assert(await S('#response-explanation').isVisible(), 'offline evidence limit must be explicit');
    if (language === 'en') assert.match(await S('#response-explanation').innerText(), /cannot check current/i);
    assert.doesNotMatch(text.join('\n'), /[\u20b9]|\b(?:INR|Rs\.?)\s*\d|\b\d{6}\b/, 'unsupported local/rule/funding evidence must not invent figures or precise details');
    assert.equal(await reply.locator('a[href]').count(), 0,
      'unsupported evidence must not send founders to a quote sample or an external link');
  };
  const costLink = async (idea, question) => {
    const link = S('#quote-practice[href="../local-quote-preview/index.html"]');
    await link.waitFor({ state: 'visible' });
    const expected = pathToFileURL(path.join(quoteSite, 'index.html')).href;
    const current = page.url(), pending = context.waitForEvent('page');
    const buyer = await S('#buyer').inputValue(), locality = await S('#locality').inputValue();
    await link.click();
    const popup = await pending;
    try {
      await popup.waitForLoadState('load');
      await popup.waitForURL(expected);
      // File URLs can navigate without an HTTP referrer, but the new context
      // must not get either founder text or a script handle to the intake.
      const linkState = await popup.evaluate(() => ({
        search: location.search, hash: location.hash,
        referrer: document.referrer, opener: window.opener === null,
      }));
      assert.deepEqual(linkState, { search: '', hash: '', referrer: '', opener: true });
      const newPage = await popup.locator('body').innerText();
      for (const value of [idea, question, buyer, locality]) {
        if (value) assert(!newPage.includes(value), 'quote popup received intake text');
      }
      assert.equal(await S('#buyer').inputValue(), buyer);
      assert.equal(await S('#locality').inputValue(), locality);
      assert.deepEqual(await popup.evaluate(() => window.__intakeSmokeUses), []);
      assert.equal(page.url(), current);
      await exact('#business-readback', idea);
      await exact('#question-readback', question);
    } finally {
      await popup.close();
    }
  };

  try {
    await useLanguage();
    await verifyLayout(page, language);
    assert.equal(await S('#examples').getAttribute('open'), null, 'suggestions should be folded by default');
    assert(await S('#ask-business').isVisible(), 'free-text ask must not depend on choosing an example');
    assert.deepEqual(await S('#intake-form [required]').evaluateAll(nodes => nodes.map(e => e.id)), ['business'],
      'no hidden category, cash, asset or demographic prerequisite');
    assert(await S('#ask-business').evaluate(e => (e.compareDocumentPosition(document.querySelector('#examples')) & 4) !== 0),
      'examples are secondary to the free-text action');

    for (const [idea, buyer] of CASES) {
      await start(idea, { buyer, locality: 'Fictional market district' });
      await state('ready');
      await ask(buyerQuestion, idea);
      await state('ready');
      assert.equal(await reply.getAttribute('data-intent'), 'first_customer');
      assert(await S('#next-action').isVisible(), 'missing useful customer rehearsal next step');
      assert.equal(await S('#buyer').inputValue(), buyer);
      assert.equal(await S('#locality').inputValue(), 'Fictional market district');
      assert.equal(await S('#answer-clarification:visible').count(), 0);
      await reset();
    }
    checks.push('typed café, tea stall, seller, farmer and unseen theatre idea survive first-customer follow-up; no category or cash prerequisite');

    const [novel, audience] = CASES[4];
    await start(novel, { buyer: audience, locality: 'Fictional market district' });
    await ask(unfamiliar, novel);
    await state('clarify');
    assert.equal(await reply.getAttribute('data-intent'), 'open_question');
    await single();
    await exact('#question-readback', unfamiliar);
    assert.doesNotMatch(await S('#response').innerText(), /[\u20b9]|\b(?:INR|Rs\.?)\s*\d/);
    checks.push('unseen question stays verbatim and asks a missing decision once instead of giving a fabricated answer');

    const costQuestion = 'What are the setup costs?';
    await ask(costQuestion, novel);
    await state('ready');
    assert.equal(await reply.getAttribute('data-intent'), 'cost_plan');
    await costLink(novel, costQuestion);
    checks.push('optional quote practice opens exact sibling file without opener, referrer, query, hash or carried intake; original response remains');
    await reset();

    const idea = 'A tea kiosk using second-hand cups';
    await start(idea, { buyer: 'Fictional morning commuters' });
    const rates = 'What are the wholesale prices?';
    await ask(rates, idea);
    await state('evidence_needed', 'evidence');
    assert.equal(await reply.getAttribute('data-intent'), 'rate_evidence');
    await single();
    await fill('followup', 'Fictional operating area');
    await click('answer-clarification');
    await state('evidence_needed', 'evidence');
    await exact('#question-readback', rates);
    await exact('#business-readback', idea);
    assert.equal(await S('#clarification-question:visible').count(), 0, 'locality clarification repeated after answer');
    await noFacts();
    for (const [question, intent] of [
      ['Which loan can I apply for?', 'funding_evidence'],
      ['What licence do I need?', 'policy_evidence'],
      ['Where is the nearest office?', 'location_evidence'],
      ['Can I offer prescription advice?', 'regulated_evidence'],
    ]) {
      await ask(question, idea);
      await state('evidence_needed', 'evidence');
      assert.equal(await reply.getAttribute('data-intent'), intent);
      assert.equal(await S('#clarification-question:visible').count(), 0);
      await noFacts();
    }
    await verifyLayout(page, language);
    checks.push('dated local prices, finance, permits, offices and regulated questions abstain; one locality answer does not fabricate evidence');

    if (language === 'te') {
      await reset();
      const te = 'పొద్దున్న చాయ్ అమ్మే చిన్న బండి';
      await start(te, { buyer: 'పనికి వెళ్లేవాళ్లు' });
      await ask('మొదటి కస్టమర్ ఎలా దొరుకుతారు', te);
      await state('ready');
      assert.match(await S('#response-title').innerText(), /[\u0c00-\u0c7f]/);
      checks.push('Telugu idea and literal follow-up display intact');
    }

    const actions = await S('a, button').evaluateAll(items => items.map(e => [e.id, e.getAttribute('name'), e.getAttribute('href')].join(' ')));
    const identity = await S('main input, main textarea').evaluateAll(items =>
      items.map(e => [e.id, e.name, e.type, e.autocomplete].join(' ')));
    assert(!actions.some(x => /(?:apply-loan|pay-now|payment|cash-amount)/i.test(x)));
    assert(!identity.some(x => /(?:e-?mail|telephone|phone|password|address|aadhaar|(?:^|\W)cash(?:$|\W))/i.test(x)));
    await verifyIsolation(run);
    await page.reload();
    assert.equal(await S('#business').inputValue(), '');
    assert.equal(await S('#followup').inputValue(), '');
    assert(!(await reply.isVisible()), 'reload should clear the entire rehearsal');
    await verifyIsolation(run);
    checks.push('no payment, identifying fields, observed network/storage or sensor use; reload clears all intake');

    return { language, ...viewport, checks, integratedQuoteLink: true };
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
      result: 'passed', browser: 'Chrome ' + browser.version(), entry: 'offline file',
      integratedQuoteLink: results.every(run => run.integratedQuoteLink), runs: results,
    }));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
