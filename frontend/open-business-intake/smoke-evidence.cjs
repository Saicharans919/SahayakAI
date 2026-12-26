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

function directory(parent, name) {
  const child = path.join(parent, name);
  fs.mkdirSync(child, { recursive: true });
  assert.equal(fs.realpathSync(child), child, 'unexpected linked scratch component: ' + name);
  return child;
}
const frontend = fs.realpathSync(path.join(root, 'frontend'));
assert.equal(frontend, path.join(root, 'frontend'), 'unexpected linked frontend');
const pool = directory(directory(frontend, 'test-results'), 'intake-evidence-smoke');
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

async function openFixture(browser, viewport, { target = site, omission = null } = {}) {
  const context = await browser.newContext({
    offline: true, viewport, permissions: [], serviceWorkers: 'block', acceptDownloads: false,
  });
  const requests = [], errors = [], missingAssets = [];
  await context.route(/^https?:/i, route => route.abort());
  context.on('request', request => {
    const url = request.url();
    if (/^(?:https?|wss?):/i.test(url)) requests.push('external request attempted');
    if (url.startsWith('file:')) {
      const p = fileURLToPath(url);
      if (path.dirname(p) !== target || !allowFiles.has(path.basename(p))) requests.push('unexpected file asset');
    }
  });
  await context.addInitScript(() => {
    const uses = [];
    Object.defineProperty(window, '__evidenceSmokeUses', { value: uses });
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
    if (r.url().startsWith('file:')) {
      const url=fileURLToPath(r.url());
      if (omission && path.dirname(url)===target && path.basename(url)===omission) missingAssets.push(omission);
      else errors.push('failed required local asset');
    }
  });
  await page.goto(pathToFileURL(path.join(target, 'index.html')).href);
  return { page, context, requests, errors, missingAssets };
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
  assert.deepEqual(await page.evaluate(() => window.__evidenceSmokeUses), [], 'app attempted storage, network or sensor access');
  assert.deepEqual(requests, [], 'attempted network or non-candidate file access');
  assert.deepEqual(errors, [], 'browser runtime or asset errors');
}

function omittedFixture(omission) {
  assert(['evidence-checklist.js', 'evidence-view.js'].includes(omission), 'arbitrary omission refused');
  const target = path.join(scratch, 'without-' + omission);
  assert(subpath(scratch, target));
  fs.mkdirSync(target);
  assert.equal(fs.realpathSync(target), target);
  for (const name of allowFiles) {
    if (name === omission) continue;
    fs.copyFileSync(path.join(site, name), path.join(target, name), fs.constants.COPYFILE_EXCL);
  }
  return target;
}

const business = 'Fictional courtyard stage-map rentals';
const buyer = 'Fictional rehearsal club';
const generic = 'Fictional broad market district';
const selling = 'Fictional north performance gate';
const operating = 'Fictional rehearsal workshop';
const rate = 'What are the wholesale prices?';
const permit = 'What licence do I need?';
const office = 'Where is the nearest office?';
const funding = 'Which loan can I apply for?';
const selectors = {
  cta: '#open-evidence-checklist', mount: '#evidence-mount',
  topic: '[data-evidence-field="topic"]', role: '[data-evidence-field="role"]',
  check: '[data-evidence-check]',
};

function controls(page) {
  const S = selector => page.locator(selector);
  const text = selector => S(selector).textContent();
  const press = async selector => {
    const button = S(selector);
    await button.focus();
    await button.press('Enter');
  };
  const selectLanguage = language => S('#language').selectOption(language);
  const fill = (id, val) => S('#' + id).fill(val);
  const visible = selector => S(selector).waitFor({ state: 'visible' });
  const stage = name => visible('[data-evidence-view="' + name + '"]');
  const accept = form => press('[data-evidence-form="' + form + '"] button[type="submit"]');
  const action = key => press('[data-evidence-action="' + key + '"]');
  const start = async ({ sell = '', work = '' } = {}) => {
    await fill('business', business);
    if ((await S('#optional-details').getAttribute('open')) === null) {
      await press('#optional-details > summary');
    }
    await fill('locality', generic);
    await fill('buyer', buyer);
    await fill('selling-locality', sell);
    await fill('operating-locality', work);
    await press('#ask-business');
  };
  const ask = async question => {
    await fill('followup', question);
    await press('#ask-followup');
  };
  const result = async (state, intent) => {
    const response=S('#response');
    await response.waitFor({state:'visible'});
    assert.equal(await response.getAttribute('data-state'), state);
    if (intent) assert.equal(await response.getAttribute('data-intent'), intent);
  };
  const noCheck = () => assertCountZero(S(selectors.mount).locator(selectors.check), 'unexpected reference checklist');
  const hidden = async () => {
    assert(!(await S(selectors.cta).isVisible()), 'unsupported route exposed evidence entry');
    assert(!(await S(selectors.mount).isVisible()), 'unsupported route left the prior evidence panel visible');
    await assertCountZero(S(selectors.mount + ' [data-evidence-view]'), 'stale evidence view persisted');
  };
  const opts = selector => S(selector).locator('option').evaluateAll(nodes => nodes.map(x => x.value));
  const chooseTopic = async topic => {
    await S(selectors.topic).selectOption(topic);
    await noCheck();
    await accept('topic');
  };
  const chooseRole = async role => {
    await S(selectors.role).selectOption(role);
    await noCheck();
    await accept('role');
  };
  const activeAt = async marker => assert.equal(await page.evaluate(() =>
    document.activeElement?.getAttribute('data-evidence-focus')), marker);
  const open = async () => {
    await visible(selectors.cta);
    await assertCountZero(S(selectors.mount + ' [data-evidence-view]'), 'CTA mounted content before activation');
    await press(selectors.cta);
    await stage('topic');
    await noCheck();
    assert.equal(await S(selectors.topic).inputValue(), '', 'topic must not be selected by default');
  };
  const expectCheck = async (topic, reference, role) => {
    await stage('check');
    const check=S(selectors.check);
    assert.equal(await check.count(), 1, 'needs one bounded check, not a list of claims');
    assert.equal(await check.getAttribute('data-evidence-state'), 'not_verified');
    assert.equal(await check.getAttribute('data-evidence-topic'), topic);
    assert.equal(await check.locator('[data-evidence-reference]').getAttribute('data-evidence-reference'), reference);
    const locality=check.locator('[data-evidence-role]');
    if (role) assert.equal(await locality.getAttribute('data-evidence-role'), role);
    else assert.equal(await locality.count(), 0, 'untagged checklist inferred a locality');
    const body=await S(selectors.mount).innerText();
    for (const sentinel of [business, buyer, generic, selling, operating]) {
      assert(!body.includes(sentinel), 'raw founder context was echoed by the checklist');
    }
    assert.doesNotMatch(body, /\u20b9\s*\d|\b\d{6}\b/, 'checklist must not assert a price or precise office details');
    assert.equal(await S(selectors.mount + ' a[href], ' + selectors.mount + ' input').count(), 0);
    await activeAt('check');
  };
  return { S, text, press, selectLanguage, fill, visible, stage, accept, action, start, ask, result, noCheck,
    hidden, opts, chooseTopic, chooseRole, activeAt, open, expectCheck };
}

async function assertCountZero(locator, error) { assert.equal(await locator.count(), 0, error); }

async function journey(browser, language, viewport) {
  const run = await openFixture(browser, viewport);
  const { page, context } = run;
  const c = controls(page);
  const {
    S,text,press,selectLanguage,fill,visible,stage,action,start,ask,result,noCheck,hidden,opts,
    chooseTopic,chooseRole,activeAt,open,expectCheck,
  }=c;
  const checks=[];
  try {
    await selectLanguage(language);
    await hidden();
    await start({sell:selling});
    await result('ready');
    await hidden();
    await ask(rate);
    await result('evidence_needed','rate_evidence');
    const note = await text('#response-explanation');
    await visible(selectors.cta);
    await assertCountZero(S(selectors.mount + ' [data-evidence-view]'), 'no auto-open');
    await open();
    assert.deepEqual(await opts(selectors.topic), ['', 'rate_evidence']);
    assert.equal(await text('#business-readback'), business);
    assert.equal(await text('#question-readback'), rate);
    assert.equal(await text('#response-explanation'), note);
    await verifyLayout(page, language);
    await S(selectors.topic).selectOption('rate_evidence');
    await stage('topic');
    await noCheck();
    const changedLanguage=language === 'en' ? 'hi' : 'en';
    await selectLanguage(changedLanguage);
    assert.equal(await S('[data-evidence-view]').getAttribute('lang'), changedLanguage);
    assert.equal(await S(selectors.topic).inputValue(), 'rate_evidence', 'locale change lost the pending topic');
    await noCheck();
    await selectLanguage(language);
    await chooseTopic('rate_evidence');
    await stage('role');
    await activeAt('role');
    assert.deepEqual(await opts(selectors.role), ['', 'selling', 'operating', 'delivery']);
    assert.equal(await S(selectors.role).inputValue(), '');
    for (const role of ['operating','delivery']) {
      await chooseRole(role);
      await stage('missing');
      await activeAt('missing');
      assert.equal(await S('[data-evidence-missing-role="' + role + '"]').count(), 1);
      await noCheck();
      await action('leave-unknown');
      await stage('left_unknown');
      await activeAt('left_unknown');
      await noCheck();
      await action('change');
      await stage('topic');
      assert.equal(await S(selectors.topic).inputValue(), '', 'back retained selected topic/role');
      await chooseTopic('rate_evidence');
      await stage('role');
      assert.equal(await S(selectors.role).inputValue(), '', 'back retained the previous role');
    }
    await chooseRole('selling');
    await expectCheck('rate_evidence','dated_local_quote','selling');
    if (language === 'en') assert.match(await S(selectors.mount).innerText(), /blank charge is not zero/i);
    await selectLanguage(changedLanguage);
    await stage('check');
    assert.equal(await S(selectors.check).locator('[data-evidence-role]').getAttribute('data-evidence-role'), 'selling');
    assert.equal(await S(selectors.check).getAttribute('data-evidence-state'), 'not_verified');
    await selectLanguage(language);
    await verifyLayout(page, language);
    checks.push('rate CTA optional, no mount/check before explicit topic and role; locale preserves selection; operating/delivery remain unknown despite generic and known selling context');
    await action('clear');
    assert(!(await S(selectors.mount).isVisible()), 'clear left the evidence panel visible');
    await assertCountZero(S(selectors.mount + ' [data-evidence-view]'), 'clear left an evidence receipt in the DOM');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'open-evidence-checklist');
    await open();
    await chooseTopic('rate_evidence');
    await chooseRole('selling');
    await expectCheck('rate_evidence','dated_local_quote','selling');
    await fill('selling-locality','');
    await hidden();
    await press('#ask-business');
    await result('ready');
    await hidden();
    await ask(rate);
    await result('evidence_needed','rate_evidence');
    await open();
    await chooseTopic('rate_evidence');
    await chooseRole('selling');
    await stage('missing');
    assert.equal(await S('[data-evidence-missing-role=selling]').count(), 1);
    await noCheck();
    checks.push('clear returns keyboard focus to CTA; correcting main facts invalidates scope and a new request starts with no reused selection');

    await fill('operating-locality',operating);
    await hidden();
    await press('#ask-business');
    await result('ready');
    for (const [question, topic, reference] of [
      [permit,'policy_evidence','current_competent_authority_publication'],
      [office,'location_evidence','official_service_area_reference'],
    ]) {
      await ask(question);
      await result('evidence_needed',topic);
      await open();
      await chooseTopic(topic);
      await stage('role');
      assert.deepEqual(await opts(selectors.role), ['', 'selling', 'operating'], 'official source should not accept supplier delivery as office jurisdiction');
      await chooseRole('operating');
      await expectCheck(topic,reference,'operating');
    }
    await ask(funding);
    await result('evidence_needed','funding_evidence');
    await open();
    await chooseTopic('funding_evidence');
    await expectCheck('funding_evidence','current_provider_terms_disclosure',null);
    checks.push('permit, office and funding terms are generic reference-type prompts only; declared place roles stay distinct; never eligible/verified/no monetary values');

    await ask('Can I offer prescription advice?');
    await result('evidence_needed','regulated_evidence');
    await hidden();
    await ask('What are the wholesale prices, and can I offer prescription advice?');
    await result('evidence_needed','multiple_intents');
    await hidden();
    await ask('private-placeholder@example.invalid');
    await result('clarify','privacy');
    assert(!(await S('#response').innerText()).includes('private-placeholder@example.invalid'));
    await hidden();
    await ask('Can this business launder money?');
    await result('not_supported');
    await hidden();
    checks.push('normal, sensitive, unsafe and regulated prompts cannot expose evidence CTA or a retained checklist');

    await press('#reset');
    await hidden();
    await start({sell:selling});
    await ask(rate);
    await result('evidence_needed','rate_evidence');
    await open();
    await chooseTopic('rate_evidence');
    await chooseRole('selling');
    await expectCheck('rate_evidence','dated_local_quote','selling');
    await verifyIsolation(run);
    await page.goto('about:blank');
    await page.goBack();
    await hidden();
    assert.equal(await S('#business').inputValue(),'');
    assert.equal(await S('#selling-locality').inputValue(),'');
    await verifyIsolation(run);
    checks.push('local back navigation resets intake/scope, keyboard focus and narrow/wide layout checked, no observed app egress/storage/sensors/clipboard');
    return { language, ...viewport, checks, integratedEvidenceChecklist:true };
  } finally {
    await context.close();
  }
}

async function failSoft(browser, omission) {
  const target = omittedFixture(omission);
  const run = await openFixture(browser,{width:360,height:800},{target,omission});
  const c = controls(run.page);
  try {
    await c.selectLanguage('te');
    await c.start({sell:selling});
    await c.result('ready');
    await c.ask(rate);
    await c.result('evidence_needed','rate_evidence');
    await c.hidden();
    await c.visible('#response-notes');
    assert((await c.S('#response-notes').innerText()).trim().length > 0, 'original fallback notes gone');
    assert.equal(await c.text('#business-readback'),business);
    assert.equal(await c.text('#question-readback'),rate);
    await c.press('#reset');
    assert.equal(await c.S('#business').inputValue(),'');
    assert.deepEqual(run.missingAssets,[omission], 'test must actually omit the expected local file only');
    await verifyIsolation(run);
    return omission;
  } finally {
    await run.context.close();
  }
}

(async () => {
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const runs=[];
    for (const [language,width,height] of [['te',360,800],['te',1366,768],['hi',390,844],['en',1280,800]]) {
      try { runs.push(await journey(browser,language,{width,height})); }
      catch (error) { throw new Error(language + ' ' + width + 'x' + height + ': ' + error.message); }
    }
    const failSoftOmissions=[];
    for (const omission of ['evidence-checklist.js','evidence-view.js']) {
      try { failSoftOmissions.push(await failSoft(browser,omission)); }
      catch (error) { throw new Error('missing ' + omission + ': ' + error.message); }
    }
    console.log(JSON.stringify({result:'passed',browser:'Chrome ' + browser.version(),entry:'offline file',
      integratedEvidenceChecklist:runs.every(r=>r.integratedEvidenceChecklist),runs,failSoftOmissions}));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error.message);process.exitCode=1; });

