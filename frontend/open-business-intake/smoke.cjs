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
const allowFiles = new Set(['index.html', 'vernacular-clues.js', 'intake.js', 'operations.js', 'operations-view.js', 'next-step.js', 'evidence-checklist.js', 'evidence-view.js', 'evidence-record.js', 'evidence-record-view.js', 'first-order-close.js', 'first-order-close-view.js', 'typed-clear-intent.js', 'app.js', 'style.css']);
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

const firstCustomer = fs.realpathSync(path.join(path.dirname(site), 'first-customer-practice'));
assert.equal(firstCustomer, path.join(path.dirname(site), 'first-customer-practice'), 'first-customer sibling path escaped');
assert(subpath(root, firstCustomer), 'first-customer fixture escaped checkout');
const firstCustomerFiles = new Set(['index.html', 'test-plan.js', 'view.js', 'local-handover-numbers.js', 'app.js', 'style.css']);
for (const name of firstCustomerFiles) {
  const candidate = path.join(firstCustomer, name);
  assert.equal(fs.realpathSync(candidate), candidate, 'linked first-customer asset: ' + name);
}

const businessCost = fs.realpathSync(path.join(path.dirname(site), 'business-cost-practice'));
assert.equal(businessCost, path.join(path.dirname(site), 'business-cost-practice'), 'business-cost sibling path escaped');
assert(subpath(root, businessCost));
const businessCostFiles = new Set(['index.html', 'cost-handoff.js', 'cost-view.js', 'app.js', 'style.css']);
for (const name of businessCostFiles) {
  const candidate = path.join(businessCost, name);
  assert.equal(fs.realpathSync(candidate), candidate, 'linked business-cost asset: ' + name);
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
      const allowed = p === numericAsset || (folder === site && allowFiles.has(name)) || (folder === quoteSite && quoteFiles.has(name)) || (folder === firstCustomer && firstCustomerFiles.has(name)) || (folder === businessCost && businessCostFiles.has(name));
      if (!allowed) requests.push('unexpected file asset');
    }
  });
  await context.addInitScript(() => {
    if (Object.hasOwn(window, '__intakeSmokeUses')) return;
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


  const cue = S('#rehearsal-cue');
  const cueText = S('#rehearsal-cue-text');
  const review = S('#review-rehearsal-scope');
  const actionCue = async name => {
    await S('#next-action #rehearsal-cue[data-rehearsal-action="' + name + '"]').waitFor({ state: 'visible' });
    assert.equal(await S('#rehearsal-cue:visible').count(), 1, 'one inline cue, not an extra card');
    assert.equal(await S('#next-action:visible').count(), 1);
    assert((await cueText.innerText()).trim().length > 0);
    assert.equal(await cueText.getAttribute('role'), 'status', 'cue needs an accessible status');
    assert.equal(await review.isVisible(), name === 'review_changed_plan');
  };
  const cueCleared = async () => {
    assert(!(await cue.isVisible()), 'a hidden/unsupported turn must not display a cue');
    assert.equal(await cue.getAttribute('data-rehearsal-action'), null, 'stale cue action attribute');
    assert.equal(await cueText.textContent(), '', 'stale cue contents');
    assert(!(await review.isVisible()), 'a hidden cue cannot offer review');
  };
  const verifyMissingCost = async () => {
    await actionCue('rehearse_small_no_spend');
    const text = await cueText.innerText();
    if (language === 'en') assert.match(text, /Check one cost.*No quote has been verified here/i);
    assert.doesNotMatch(text, /[\u20b9]|\b\d{4,}\b/, 'no quote value or identifier in the next cue');
    return text;
  };

  const noIntegratedActions = async () => {
    await cueCleared();
    assert.equal(await reply.locator('a[href]').count(), 0,
      'unsupported evidence must not show quote/customer links');
    assert.equal(await S('#open-operations:visible').count(), 0, 'unsupported intent exposed operations');
    assert.equal(await S('#operations-mount [data-operations-view]:visible').count(), 0,
      'prior operating rehearsal remained visible for an unsupported intent');
  };
  const openOperations = async () => {
    const nav = S('#open-operations');
    await nav.focus();
    await nav.press('Enter');
    await S('#operations-mount [data-operations-view="active"]').waitFor({ state: 'visible' });
  };
  const fieldSource = key => S('[data-op-value="' + key + '"]').getAttribute('data-op-source');
  const opStage = key => S('[data-op-stage="' + key + '"]');
  const stageSource = key => opStage(key).getAttribute('data-op-step-source');
  const editing = key => S('[data-op-edit="' + key + '"]');
  const edit = async (key, values) => {
    const expando = editing(key);
    const summary = expando.locator('summary');
    if ((await expando.getAttribute('open')) === null) {
      await summary.focus();
      await summary.press('Enter');
    }
    for (const [attr, val] of Object.entries(values)) await expando.locator('[' + attr + ']').fill(val);
  };
  const submitOp = async form => {
    const apply = S('[data-op-form="' + form + '"] button[type="submit"]');
    await apply.focus();
    await apply.press('Enter');
  };
  const opUnknown = key => S('[data-op-unknown="' + key + '"]');
  const reviewSet = async () => (await S('[data-op-stage][data-op-status="needs_review"]')
    .evaluateAll(items => items.map(el => el.getAttribute('data-op-stage')))).sort();
  const acknowledge = async () => {
    const set = await reviewSet();
    for (const key of set) await S('[data-op-action="review-' + key + '"]').click();
    assert.deepEqual(await reviewSet(), [], 'review acknowledgment must clear the corresponding pending label');
  };
  const drillOperations = async (idea, buyer) => {
    await start(idea, { buyer, locality: 'Fictional district, role not specified' });
    await state('ready');
    assert.equal(await S('[data-operations-view]:visible').count(), 0, 'rehearsal must not auto-open');
    await openOperations();
    await exact('[data-op-value=idea]', idea);
    await exact('[data-op-value=buyer]', buyer);
    for (const key of ['idea', 'buyer']) assert.equal(await fieldSource(key), 'authored');
    for (const role of ['sellingLocality', 'operatingLocality']) {
      assert.equal(await fieldSource(role), 'unknown', 'generic locality cannot fill a role');
      assert(await opUnknown(role).isVisible());
    }
    for (const key of ['request', 'prepare', 'finish']) assert.equal(await stageSource(key), 'proposal');

    const sale = 'Fictional west side selling desk';
    const workshop = 'Fictional east side rehearsal room';
    await edit('context', { 'data-op-field=sellingLocality': sale, 'data-op-field=operatingLocality': workshop });
    await submitOp('context');
    await exact('[data-op-value=sellingLocality]', sale);
    await exact('[data-op-value=operatingLocality]', workshop);
    assert.deepEqual(await reviewSet(), ['finish', 'prepare', 'request'], 'newly confirmed roles affect only dependent steps in aggregate');
    await acknowledge();

    const authored = 'Fold the fictional tea-service table cover';
    const detail = 'Place the paper label on the folded sample only';
    await edit('prepare', { 'data-op-title=prepare': authored, 'data-op-note=prepare': detail });
    await submitOp('stage-prepare');
    assert.equal(await stageSource('prepare'), 'authored');
    assert.equal(await stageSource('request'), 'proposal');
    await exact('[data-op-stage=prepare] h3', authored);
    assert((await opStage('prepare').innerText()).includes(detail));

    const unsaved = 'Unsaved fictional pencil note for this practice';
    await edit('request', { 'data-op-note=request': unsaved });
    const languageControl = S('#language');
    const other = language === 'en' ? 'te' : 'en';
    await languageControl.selectOption(other);
    assert.equal(await S('[data-operations-view]').getAttribute('lang'), other);
    assert.notEqual(await editing('request').getAttribute('open'), null, 'locale change closed an in-progress editor');
    assert.equal(await editing('request').locator('[data-op-note=request]').inputValue(), unsaved,
      'unsaved input must survive locale switch');
    await exact('[data-op-stage=prepare] h3', authored);
    await exact('[data-op-value=idea]', idea);
    await languageControl.selectOption(language);
    assert.equal(await editing('request').locator('[data-op-note=request]').inputValue(), unsaved);
    await exact('[data-op-stage=prepare] h3', authored);
    await verifyLayout(page, language);

    const buyer2 = 'Fictional afternoon table volunteers';
    await edit('context', { 'data-op-field=buyer': buyer2 });
    await submitOp('context');
    assert.deepEqual(await reviewSet(), ['finish', 'request'], 'buyer change must not invalidate preparation');
    await exact('[data-op-value=buyer]', buyer2);
    await exact('[data-op-stage=prepare] h3', authored);
    await acknowledge();

    const workshop2 = 'Fictional central workshop';
    await edit('context', { 'data-op-field=operatingLocality': workshop2 });
    await submitOp('context');
    assert.deepEqual(await reviewSet(), ['finish', 'prepare'], 'operating area change must not invalidate request');
    await exact('[data-op-value=operatingLocality]', workshop2);
    await exact('[data-op-value=sellingLocality]', sale);
    await exact('[data-op-stage=prepare] h3', authored);
    await acknowledge();
    await edit('context', { 'data-op-field=sellingLocality': '' });
    await submitOp('context');
    assert.equal(await fieldSource('sellingLocality'), 'unknown');
    assert(await opUnknown('sellingLocality').isVisible());
    assert.deepEqual(await reviewSet(), ['finish', 'request']);
    await edit('context', { 'data-op-field=sellingLocality': sale });
    await submitOp('context');
    await acknowledge();

    for (const kind of ['payment', 'delivery']) {
      await S('[data-op-exception-choice]').selectOption(kind);
      await submitOp('exception');
      const preview = S('[data-op-exception="' + kind + '"]');
      assert(await preview.isVisible());
      assert.equal(await preview.getAttribute('data-op-exception-status'), 'rehearse_only');
      if (language === 'en') {
        assert.match(await preview.innerText(), new RegExp('Leave ' + (kind === 'delivery' ? 'handover' : kind) + ' .*unconfirmed', 'i'));
      }
      assert.equal(await preview.locator('a[href], [data-pay], [data-order]').count(), 0,
        'fictional exception should not contain a booking/payment action');
    }

    await fill('selling-locality', 'Fictional corrected selling kiosk');
    await fill('buyer', 'Fictional new buyer group from the main form');
    assert.equal(await S('[data-operations-view]:visible').count(), 0,
      'main-form edits must hide the stale operating rehearsal before resubmit');
    await click('ask-business');
    await S('#operations-mount [data-operations-view="active"]').waitFor({ state: 'visible' });
    assert.deepEqual(await reviewSet(), ['finish', 'request'], 'host corrections must not recreate or over-invalidate the draft');
    await exact('[data-op-value=sellingLocality]', 'Fictional corrected selling kiosk');
    await exact('[data-op-value=operatingLocality]', workshop2);
    await exact('[data-op-stage=prepare] h3', authored);
    assert((await opStage('prepare').innerText()).includes(detail));
    await S('[data-op-action="stop"]').focus();
    await S('[data-op-action="stop"]').press('Enter');
    assert.equal(await S('[data-operations-view]').count(), 0, 'stop left stale draft DOM');
    assert.equal(await S('#business').inputValue(), '', 'stop must erase intake text as well');
    assert.equal(await S('#buyer').inputValue(), '', 'stop must erase buyer context');
    assert(!(await page.locator('main').innerText()).includes(authored), 'stopped operation retained a draft label');
    await reply.waitFor({ state: 'hidden' });
  };

  const start = async (idea, { buyer, locality, sellingLocality, operatingLocality } = {}) => {
    await fill('business', idea);
    if (buyer || locality || sellingLocality || operatingLocality) {
      const details = S('#optional-details');
      if ((await details.getAttribute('open')) === null) await details.locator('summary').click();
      if (buyer) await fill('buyer', buyer);
      if (locality) await fill('locality', locality);
      if (sellingLocality) await fill('selling-locality', sellingLocality);
      if (operatingLocality) await fill('operating-locality', operatingLocality);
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
    for (const id of ['business', 'buyer', 'locality', 'selling-locality', 'operating-locality', 'initial-question', 'followup']) {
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
    await noIntegratedActions();
  };
  const isolatedLink = async ({ selector, sibling, idea, question, rehearseCost = false }) => {
    const link = S(selector);
    await link.waitFor({ state: 'visible' });
    const expected = pathToFileURL(path.join(sibling, 'index.html')).href;
    const uiLocale = await S('#language').inputValue();
    assert(['te','hi','en'].includes(uiLocale), 'unexpected intake locale');
    assert.equal(await link.getAttribute('href'), '../' + path.basename(sibling) + '/index.html#ui=' + uiLocale,
      'only the exact allowlisted UI preference may be on the link');
    assert.equal(await link.getAttribute('target'), '_blank');
    assert.deepEqual((await link.getAttribute('rel')).split(/\s+/u).sort(), ['noopener','noreferrer']);
    const current = page.url(), pending = context.waitForEvent('page');
    const locked = Object.fromEntries(await Promise.all(
      ['buyer', 'locality', 'selling-locality', 'operating-locality'].map(async id => [id, await S('#' + id).inputValue()]),
    ));
    const inputTexts = [idea, question, ...Object.values(locked)];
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
        language: document.documentElement.lang,
      }));
      assert.deepEqual(linkState, { search: '', hash: '', referrer: '', opener: true, language: uiLocale });
      assert.equal(await popup.locator('#language').inputValue(), uiLocale, 'companion language picker did not match');
      const newPage = await popup.locator('body').innerText();
      const fields = await popup.locator('input, textarea').evaluateAll(nodes => nodes.map(e => e.value));
      for (const field of fields) for (const value of inputTexts) {
        if (value) assert(!field.includes(value), 'a sibling input acquired intake text');
      }
      for (const value of inputTexts) {
        if (value) assert(!newPage.includes(value), 'quote popup received intake text');
      }
      for (const [id, value] of Object.entries(locked)) assert.equal(await S('#' + id).inputValue(), value);
      if (sibling === businessCost) {
        assert.equal(await popup.locator('#business-idea').inputValue(), '', 'cost sibling must start with a blank idea');
        assert.equal(await popup.locator('[data-cost-view="active"]').count(), 0, 'cost sibling must not run without an explicit start');
        if (rehearseCost) {
          await popup.locator('#cost-example').click();
          for (const id of ['r1', 'r2']) {
            await popup.locator('[data-cost-form="quote-' + id + '"] button[type="submit"]').click();
            await popup.locator('[data-cost-action="select-' + id + '"]').click();
          }
          assert.match(await popup.locator('[data-cost-first-cycle]').innerText(), /\u20b9\s*370(?:\.00)?\b/);
        }
      }
      assert.deepEqual(await popup.evaluate(() => window.__intakeSmokeUses), []);
      assert.equal(page.url(), current);
      await exact('#business-readback', idea);
      await exact('#question-readback', question);
    } finally {
      await popup.close();
    }
  };


  const drillDecision = async () => {
    const own = 'Fictional courtyard songbook lending for rehearsal groups';
    await start(own);
    await state('clarify');
    await single();
    await cueCleared(); // The existing missing-buyer prompt must not be duplicated.
    await ask('What are the setup costs?', own);
    await state('ready');
    await actionCue('clarify_buyer');
    if (language === 'en') assert.match(await cueText.innerText(), /Name one group that might buy/i);
    assert.equal(await S('#clarification-question:visible').count(), 0,
      'the inline buyer request should not duplicate a visible clarification');

    const buyer = 'Fictional rehearsal group';
    const selling = 'Fictional handover stage';
    const operating = 'Fictional rehearsal closet';
    const detail = S('#optional-details');
    if ((await detail.getAttribute('open')) === null) {
      await detail.locator('summary').focus();
      await detail.locator('summary').press('Enter');
    }
    await fill('buyer', buyer);
    await fill('selling-locality', selling);
    await fill('operating-locality', operating);
    await cueCleared();
    await click('ask-business');
    await state('ready');
    await actionCue('review_changed_plan');
    const using = language === 'en' ? 'te' : 'en';
    const prior = await cueText.textContent();
    await S('#language').selectOption(using);
    await actionCue('review_changed_plan');
    assert.notEqual(await cueText.textContent(), prior, 'localized cue copy should update while review stays pending');
    await exact('#business-readback', own);
    assert.equal(await S('#buyer').inputValue(), buyer);
    assert.equal(await S('#selling-locality').inputValue(), selling);
    assert.equal(await S('#operating-locality').inputValue(), operating);
    if (using === 'en') {
      const text = await cueText.innerText();
      for (const word of ['likely buyers', 'selling or handover locality', 'operating locality']) assert(text.includes(word));
    }
    await S('#language').selectOption(language);
    await actionCue('review_changed_plan');
    assert.equal(await cueText.textContent(), prior);
    // A same-draft rerender must not acknowledge the correction.
    await click('ask-business');
    await actionCue('review_changed_plan');
    await review.focus();
    await review.press('Enter');
    await actionCue('rehearse_small_no_spend');
    assert(await cueText.evaluate(e => e.ownerDocument.activeElement === e), 'keyboard acknowledgment must focus the new cue');
    if (language === 'en') assert.match(await cueText.innerText(), /one paper rehearsal.*Don['’]t spend/i);
    await exact('#business-readback', own);

    await fill('operating-locality', 'Fictional second rehearsal room');
    await cueCleared();
    await click('ask-business');
    await actionCue('review_changed_plan');
    if (language === 'en') {
      const text = await cueText.innerText();
      assert.match(text, /operating locality/i);
      assert.doesNotMatch(text, /likely buyers|selling or handover locality/i,
        'acknowledged unrelated scopes must not be re-added');
    }
    await reset();
    await cueCleared();
    await start('Fictional paper stand repair', { buyer: 'Fictional community performers' });
    await actionCue('rehearse_small_no_spend');
    await reset();
  };

  try {
    await useLanguage();
    await verifyLayout(page, language);
    assert.equal(await S('#examples').getAttribute('open'), null, 'suggestions should be folded by default');
    assert(await S('#ask-business').isVisible(), 'free-text ask must not depend on choosing an example');
    assert.deepEqual(await S('#intake-form [required]').evaluateAll(nodes => nodes.map(e => e.id)), ['business'],
      'no hidden category, cash, asset or demographic prerequisite');
    await cueCleared();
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
    await start(novel, { buyer: audience, locality: 'Fictional market district',
      sellingLocality: 'Fictional dedicated selling lane', operatingLocality: 'Fictional dedicated workshop' });
    assert.equal(await reply.locator('#cost-practice').count(), 0, 'ordinary intake must not promote cost practice');
    await ask(unfamiliar, novel);
    await state('clarify');
    assert.equal(await reply.getAttribute('data-intent'), 'open_question');
    await single();
    await exact('#question-readback', unfamiliar);
    assert.equal(await reply.locator('#cost-practice').count(), 0, 'an unresolved question must not open a practice link');
    assert.doesNotMatch(await S('#response').innerText(), /[\u20b9]|\b(?:INR|Rs\.?)\s*\d/);
    checks.push('unseen question stays verbatim and asks a missing decision once instead of giving a fabricated answer');

    const costQuestion = 'What are the setup costs?';
    await ask(costQuestion, novel);
    await state('ready');
    assert.equal(await reply.getAttribute('data-intent'), 'cost_plan');
    const cueBefore = await verifyMissingCost();
    await isolatedLink({ selector: '#cost-practice',
      sibling: businessCost, idea: novel, question: costQuestion, rehearseCost: true });
    assert.equal(await verifyMissingCost(), cueBefore, 'completed companion estimate invented a checked quote in intake');
    checks.push('completed fictional sibling estimate returns no checked quote or amount to the unchanged intake cue');
    const quoteTools = S('#quote-tools');
    assert.equal(await quoteTools.getAttribute('open'), null, 'quote check must remain a secondary disclosure');
    const quoteSummary = quoteTools.locator('summary');
    await quoteSummary.focus();
    await quoteSummary.press('Enter');
    await isolatedLink({ selector: '#quote-practice',
      sibling: quoteSite, idea: novel, question: costQuestion });
    checks.push('optional quote practice opens exact sibling with a one-time UI language; no retained fragment, opener, referrer, query or carried intake');
    const priceQuestion = 'What should I charge?';
    await ask(priceQuestion, novel);
    await state('ready');
    assert.equal(await reply.getAttribute('data-intent'), 'pricing_plan');
    await isolatedLink({ selector: '#cost-practice',
      sibling: businessCost, idea: novel, question: priceQuestion });
    assert.equal(await reply.locator('#quote-practice').count(), 0, 'pricing must not present a specific quote checker');
    checks.push('cost and pricing open a blank isolated cost sibling only by explicit link, without founder text or context');
    await ask(buyerQuestion, novel);
    await state('ready');
    assert.equal(await reply.locator('#cost-practice').count(), 0, 'buyer rehearsal is not a cost/pricing request');
    await isolatedLink({ selector: '#first-customer-practice',
      sibling: firstCustomer, idea: novel, question: buyerQuestion });
    checks.push('optional first-customer practice opens the exact sibling in the selected language and carries no founder text; original remains');
    await reset();

    await drillDecision();
    checks.push('missing buyer gives one request; scope changes wait for keyboard review through locale switch, then clear cleanly');
    await drillOperations(novel, audience);
    checks.push('optional inline operating draft keeps authored terms and pending edits, tracks separate place roles, selectively reviews steps, and only rehearses unconfirmed events');

    const idea = 'A tea kiosk using second-hand cups';
    await start(idea, { buyer: 'Fictional morning commuters' });
    await openOperations();
    const rates = 'What are the wholesale prices?';
    await ask(rates, idea);
    await state('evidence_needed', 'evidence');
    assert.equal(await reply.getAttribute('data-intent'), 'rate_evidence');
    await noIntegratedActions();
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

    // Reserved, fictitious contact-shaped test input must not be echoed.
    const privateLooking = 'person@example.invalid';
    await fill('followup', privateLooking);
    await click('ask-followup');
    await state('clarify');
    assert.equal(await reply.getAttribute('data-intent'), 'privacy');
    assert(!(await S('#response').innerText()).includes(privateLooking));
    await noIntegratedActions();
    const prohibited = 'Can this business launder money?';
    await fill('followup', prohibited);
    await click('ask-followup');
    await state('not_supported');
    await noIntegratedActions();
    checks.push('privacy and unsafe requests expose no linked or inline practice controls');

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
    await cueCleared();
    await verifyIsolation(run);
    checks.push('no payment, identifying fields, observed network/storage or sensor use; reload clears all intake');

    return { language, ...viewport, checks, integratedQuoteLink: true, integratedFirstCustomerLink: true, integratedOperations: true, integratedCostLink: true, integratedNextStep: true };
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
      integratedQuoteLink: results.every(run => run.integratedQuoteLink),
      integratedFirstCustomerLink: results.every(run => run.integratedFirstCustomerLink),
      integratedOperations: results.every(run => run.integratedOperations),
      integratedCostLink: results.every(run => run.integratedCostLink),
      integratedNextStep: results.every(run => run.integratedNextStep), runs: results,
    }));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
