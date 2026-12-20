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
const pool = directory(directory(frontend, 'test-results'), 'intake-evidence-record-smoke');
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
    Object.defineProperty(window, '__writtenQuoteSmokeUses', { value: uses });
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
    watch(navigator.permissions, 'query');
    watch(navigator.geolocation, 'getCurrentPosition');
    watch(navigator.geolocation, 'watchPosition');
    if (navigator.mediaDevices) {
      watch(MediaDevices.prototype, 'getUserMedia');
      watch(MediaDevices.prototype, 'getDisplayMedia');
      watch(MediaDevices.prototype, 'enumerateDevices');
    }
    watch(window.speechSynthesis, 'speak');
    watch(HTMLMediaElement.prototype, 'play');
    const clipboard = typeof Clipboard !== 'undefined' ? Clipboard.prototype : null;
    watch(clipboard, 'read');
    watch(clipboard, 'readText');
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
  assert.deepEqual(await page.evaluate(() => window.__writtenQuoteSmokeUses), [], 'app attempted storage, network or sensor access');
  assert.deepEqual(requests, [], 'attempted network or non-candidate file access');
  assert.deepEqual(errors, [], 'browser runtime or asset errors');
}

function omittedFixture(omission) {
  assert(['evidence-record.js', 'evidence-record-view.js'].includes(omission), 'arbitrary omission refused');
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

const cta = '#open-evidence-checklist';
const original = '#evidence-mount [data-evidence-check]';
const openQuote = '#open-written-quote-review';
const panel = '#written-quote-review-panel';
const mount = '#written-quote-review-mount';
const reviewView = mount + ' [data-written-quote-view]';
const rawResult = mount + ' [data-written-quote-result]';
const resultCard = rawResult + ':not([hidden])';
const omissions = ['evidence-record.js', 'evidence-record-view.js'];
const business = 'Fictional spiral-card archive workshop';
const selling = 'Fictional south ticket hall';
const operating = 'Fictional upper paper studio';
const generic = 'Fictional practice district';
const buyer = 'Fictional school play group';
const rate = 'What are the wholesale prices?';
const fixtureA = 'written_sample_a';
const fixtureB = 'written_sample_b';

function driver(page) {
  const S = selector => page.locator(selector);
  const visible = selector => S(selector).waitFor({state:'visible'});
  const text = selector => S(selector).textContent();
  const press = async selector => {
    const button = S(selector);
    await button.focus();
    await button.press('Enter');
  };
  const language = lang => S('#language').selectOption(lang);
  const fill = (id, value) => S('#' + id).fill(value);
  const intakeStart = async () => {
    await fill('business', business);
    if ((await S('#optional-details').getAttribute('open')) === null) await press('#optional-details > summary');
    for (const [id, value] of [['locality',generic],['buyer',buyer],['selling-locality',selling],['operating-locality',operating]]) {
      await fill(id,value);
    }
    await press('#ask-business');
  };
  const ask = async question => {
    await fill('followup',question);
    await press('#ask-followup');
  };
  const intakeState = async (state,intent) => {
    await visible('#response');
    assert.equal(await S('#response').getAttribute('data-state'),state);
    if (intent) assert.equal(await S('#response').getAttribute('data-intent'), intent);
  };
  const stage = next => visible('[data-evidence-view="' + next + '"]');
  const checklist = async topic => {
    await press(cta);
    await stage('topic');
    assert.equal(await S('[data-evidence-field=topic]').inputValue(),'');
    await S('[data-evidence-field=topic]').selectOption(topic);
    await press('[data-evidence-form=topic] button[type=submit]');
  };
  const role = async roleValue => {
    await stage('role');
    assert.equal(await S('[data-evidence-field=role]').inputValue(),'');
    await S('[data-evidence-field=role]').selectOption(roleValue);
    await press('[data-evidence-form=role] button[type=submit]');
  };
  const ref = async (topic,type,place) => {
    await stage('check');
    assert.equal(await S(original).count(),1);
    assert.equal(await S(original).getAttribute('data-evidence-topic'),topic);
    assert.equal(await S(original).getAttribute('data-evidence-state'),'not_verified');
    assert.equal(await S(original + ' [data-evidence-reference]').getAttribute('data-evidence-reference'),type);
    if (place) assert.equal(await S(original + ' [data-evidence-role]').getAttribute('data-evidence-role'),place);
    assert.equal(await S('#evidence-mount a[href]').count(),0);
  };
  const noRecord = async () => {
    assert.equal(await S(resultCard).count(),0,'old result remains visible');
    assert.equal(await S(rawResult + ' > *').count(),0,'old result terms remain in the DOM');
  };
  const noEntry = async () => {
    assert(!(await S(openQuote).isVisible()),'ineligible request exposed a written quote launcher');
    assert(!(await S(panel).isVisible()),'ineligible request exposed a written quote panel');
    assert.equal(await S(reviewView).count(),0,'written quote form retained after leaving its path');
    await noRecord();
  };
  const written = field => S(mount + ' [data-written-quote-field="' + field + '"]');
  const act = action => press(mount + ' [data-written-quote-action="' + action + '"]');
  const focus = async marker => assert.equal(await page.evaluate(() =>
    document.activeElement?.getAttribute('data-written-quote-focus')),marker,'written quote focus');
  const fieldFocus = async key => assert.equal(await page.evaluate(() =>
    document.activeElement?.getAttribute('data-written-quote-field')),key,'written quote field focus');
  const assertOpenFocus = async () => assert.equal(await page.evaluate(() => document.activeElement?.id),'open-written-quote-review');
  const freshForm = async () => {
    await visible(reviewView);
    assert.equal(await written('fixtureId').inputValue(),'','sample cannot be chosen automatically');
    assert(await S(mount + ' [data-written-quote-action=review]').isDisabled());
    const defaults={itemRef:'sample_item_a',specRef:'sample_spec_a',unit:'pack',quantity:'3',
      destinationRole:'delivery',destinationId:'sample_delivery',asOf:'2026-01-15'};
    for (const [key,value] of Object.entries(defaults)) assert.equal(await written(key).inputValue(),value);
    await noRecord();
  };
  const details = async () => {
    const extra = S(mount + ' details');
    if (await extra.getAttribute('open') === null) await press(mount + ' details > summary');
  };
  const choose = async (key,value) => {
    const field = written(key);
    if (!(await field.isVisible())) await details();
    await field.selectOption(value);
  };
  const validate = async ({completeness='complete',dates='current_in_rehearsal',
      tax='included',transport='quoted_zero',role='match',area='match',next=null,termStates={}}={}) => {
    await visible(resultCard);
    assert.equal(await S(resultCard).getAttribute('data-written-quote-result'),'not_verified');
    assert.equal(await S(resultCard).getAttribute('data-written-quote-completeness'),completeness);
    assert.equal(await S(resultCard + ' [data-written-quote-dates]').getAttribute('data-written-quote-dates'),dates);
    const locality=S(resultCard + ' [data-written-quote-role][data-written-quote-area]');
    assert.equal(await locality.getAttribute('data-written-quote-role'),role);
    assert.equal(await locality.getAttribute('data-written-quote-area'),area);
    const expected={item:'match',specification:'match',unit:'match',quantity:'match',
      deliveryRole:role,deliveryLocality:area,dates,...termStates};
    const terms=await S(resultCard + ' [data-written-quote-requested] [data-written-quote-check]').evaluateAll(nodes =>
      nodes.map(node=>[node.getAttribute('data-written-quote-check'),node.getAttribute('data-check-state'),node.innerText.trim()]));
    assert.equal(terms.length,Object.keys(expected).length);
    assert(terms.every(([, , display])=>display),'scope terms must have visible copy');
    assert.deepEqual(Object.fromEntries(terms.map(([key,value])=>[key,value])),expected);
    for (const [key,value] of Object.entries({tax,transport})) {
      const row=S(resultCard + ' [data-written-quote-fee="' + key + '"]');
      assert.equal(await row.getAttribute('data-fee-state'),value);
      assert((await row.innerText()).trim(),'fee meaning must have visible copy');
    }
    const nextItem=S(resultCard + ' [data-written-quote-next]');
    assert.equal(await nextItem.count(),next===null?0:1,'exactly one next check when incomplete');
    if (next!==null) assert.equal(await nextItem.getAttribute('data-written-quote-next'),next);
    await focus('result');
    const content=await S(panel).innerText();
    for (const sentinel of [business,selling,operating,generic,buyer,rate]) {
      assert(!content.includes(sentinel),'an authored value transferred into fictional quote review');
    }
    assert.doesNotMatch(content,/\u20b9\s*[1-9\u0967-\u096f\u0c67-\u0c6f]|\b(?:https?:|mailto:)/iu);
    assert.equal(await S(panel+' a[href], '+panel+' input, '+panel+' textarea, '+panel+' iframe, '+panel+' [contenteditable]').count(),0);
    assert.equal(await page.context().pages().length,1,'opening wrote to another tab');
  };
  return {S,visible,text,press,language,fill,intakeStart,ask,intakeState,stage,checklist,role,ref,noRecord,noEntry,
    written,act,focus,fieldFocus,assertOpenFocus,freshForm,details,choose,validate};
}

async function verifyQuoteLayout(page, language, zoom=1) {
  const measured = await page.evaluate(({selector,level}) => {
    document.documentElement.style.zoom=String(level);
    const element=document.querySelector(selector), rect=element.getBoundingClientRect();
    const problematic=[...element.querySelectorAll('select,button,summary')]
      .filter(node=>node.getClientRects().length)
      .map(node=>node.getBoundingClientRect())
      .filter(box=>box.left< -1 || box.right>innerWidth+1).length;
    return { lang:element.lang, width:innerWidth, docWidth:document.documentElement.scrollWidth,
      right:rect.right, left:rect.left, zoom:getComputedStyle(document.documentElement).zoom, problematic };
  },{selector:reviewView,level:zoom});
  assert.equal(measured.lang,language);
  assert.equal(Number(measured.zoom),zoom);
  assert(measured.docWidth<=measured.width+1,'horizontal overflow at zoom ' + zoom + ': ' + JSON.stringify(measured));
  assert(measured.left>=-1&&measured.right<=measured.width+1&&measured.problematic===0,'clipped quote controls');
  const heading=await page.locator(reviewView+' h2').innerText();
  if (language==='te') assert.match(heading,/[\u0c00-\u0c7f]/);
  if (language==='hi') assert.match(heading,/[\u0900-\u097f]/);
}

async function journey(browser,language,viewport) {
  const run=await openFixture(browser,viewport);
  const { page,context }=run;
  const d=driver(page);
  const {S,visible,text,press,intakeStart,ask,intakeState,stage,checklist,role,ref,noRecord,noEntry,
    written,act,focus,fieldFocus,assertOpenFocus,freshForm,choose,validate}=d;
  const checks=[];
  try {
    await d.language(language);
    await intakeStart();
    await intakeState('ready');
    await noEntry();
    await ask(rate);
    await intakeState('evidence_needed','rate_evidence');
    const prior={};
    for (const id of ['business-readback','question-readback','response-explanation','response-notes']) prior[id]=await text('#'+id);
    await noEntry();
    await checklist('rate_evidence');
    await stage('role');
    await noEntry();
    await role('delivery');
    await stage('missing');
    assert.equal(await S('[data-evidence-missing-role=delivery]').count(),1);
    await noEntry();
    await press('[data-evidence-action=leave-unknown]');
    await stage('left_unknown');
    await noEntry();
    await press('[data-evidence-action=change]');
    await stage('topic');
    await S('[data-evidence-field=topic]').selectOption('rate_evidence');
    await press('[data-evidence-form=topic] button[type=submit]');
    await role('selling');
    await ref('rate_evidence','dated_local_quote','selling');
    await visible(openQuote);
    assert.equal(await S(reviewView).count(),0,'a reference opened the sample without consent');
    // Walk the focus order to the launcher using only Tab from the reference.
    let reached=false;
    for (let i=0;i<8;i++) {
      if ((await page.evaluate(()=>document.activeElement?.id))==='open-written-quote-review') { reached=true; break; }
      await page.keyboard.press('Tab');
    }
    assert(reached,'Tab from reference did not reach written-quote launcher');
    await page.keyboard.press('Enter');
    await focus('title');
    await freshForm();
    await verifyQuoteLayout(page,language);
    let narrowZoomPercent=null;
    if (viewport.width===360) {
      await verifyQuoteLayout(page,language,2);
      await d.details();
      await verifyQuoteLayout(page,language,2);
      narrowZoomPercent=200;
    }
    await choose('fixtureId',fixtureA);
    await noRecord();
    await act('review');
    await validate();
    await ref('rate_evidence','dated_local_quote','selling');
    for (const [id,value] of Object.entries(prior)) assert.equal(await text('#'+id),value,'intake answer changed: '+id);
    if (narrowZoomPercent) await verifyQuoteLayout(page,language,2);
    checks.push('quote-only reference, unresolved delivery stays unknown, no automatic practice selection, keyboard open and explicit review, original evidence stays unverified, synthetic fixture only');

    const other=language==='hi'?'te':'hi';
    await d.language(other);
    assert.equal(await written('fixtureId').inputValue(),fixtureA);
    assert.equal(await written('asOf').inputValue(),'2026-01-15');
    assert.equal(await S(resultCard).getAttribute('data-written-quote-completeness'),'complete');
    await verifyQuoteLayout(page,other,narrowZoomPercent?2:1);
    await d.language(language);
    await ref('rate_evidence','dated_local_quote','selling');
    for (const [id,value] of Object.entries(prior)) assert.equal(await text('#'+id),value);
    await verifyQuoteLayout(page,language);
    for (const [key,bad,good,result] of [
      ['itemRef','sample_item_b','sample_item_a',{next:'item',termStates:{item:'mismatch'}}],
      ['specRef','sample_spec_b','sample_spec_a',{next:'specification',termStates:{specification:'mismatch'}}],
      ['unit','kg','pack',{next:'unit',termStates:{unit:'mismatch'}}],
      ['quantity','4','3',{next:'quantity',termStates:{quantity:'mismatch'}}],
      ['destinationRole','operating','delivery',{next:'role',role:'mismatch',area:'not_checked'}],
      ['destinationId','sample_dispatch','sample_delivery',{next:'area',area:'mismatch'}],
      ['asOf','2026-01-09','2026-01-15',{next:'date',dates:'not_yet_valid'}],
      ['asOf','2026-02-01','2026-01-15',{next:'date',dates:'expired'}],
      ['asOf','','2026-01-15',{next:'date',dates:'unknown'}],
    ]) {
      await choose(key,bad);
      await noRecord();
      await act('review');
      await validate({completeness:'incomplete',...result});
      await choose(key,good);
      await noRecord();
      await act('review');
      await validate();
    }
    for (const day of ['2026-01-10','2026-01-31']) {
      await choose('asOf',day);
      await noRecord();
      await act('review');
      await validate();
    }
    await choose('quantity','');
    await noRecord();
    await act('review');
    await validate({completeness:'incomplete',next:'quantity',termStates:{quantity:'unknown'}});
    await choose('quantity','3');
    await choose('asOf','2026-01-15');
    await noRecord();
    await act('review');
    await validate();
    await choose('unit','item');
    await noRecord();
    await choose('unit','pack');
    await noRecord();
    await act('review');
    await validate();
    checks.push('exact item/spec/unit/quantity and delivery role/locality checks, inclusive fictional dates, absent terms remain unknown, edited/undone results do not revive');

    await choose('fixtureId',fixtureB);
    await noRecord();
    await act('review');
    await validate({completeness:'incomplete',tax:'quoted_nonzero',transport:'unknown',next:'delivery-fee'});
    await act('back');
    await noRecord();
    await fieldFocus('fixtureId');
    await act('review');
    await validate({completeness:'incomplete',tax:'quoted_nonzero',transport:'unknown',next:'delivery-fee'});
    await act('clear');
    await freshForm();
    await fieldFocus('fixtureId');
    await choose('fixtureId',fixtureA);
    await act('review');
    await validate();
    await press('#close-written-quote-review');
    assert(!(await S(panel).isVisible()));
    assert.equal(await S(reviewView).count(),0);
    await noRecord();
    await assertOpenFocus();
    await ref('rate_evidence','dated_local_quote','selling');
    await press(openQuote);
    await freshForm();
    await choose('fixtureId',fixtureA);
    await act('review');
    await validate();
    await press('[data-evidence-action=change]');
    await stage('topic');
    await noEntry();
    checks.push('included, explicit zero and unknown independently rendered; Back/Clear/Close and changing topic drop current record, with keyboard focus restored');

    for (const [question,topic,type,scope] of [
      ['What licence do I need?','policy_evidence','current_competent_authority_publication','operating'],
      ['Where is the nearest office?','location_evidence','official_service_area_reference','operating'],
      ['Which loan can I apply for?','funding_evidence','current_provider_terms_disclosure',null],
    ]) {
      await ask(question);
      await intakeState('evidence_needed',topic);
      await checklist(topic);
      if (scope) await role(scope);
      await ref(topic,type,scope);
      await noEntry();
    }
    await ask('What are the wholesale prices, and how can I find a first buyer?');
    await intakeState('evidence_needed','multiple_intents');
    await visible(cta);
    await checklist('rate_evidence');
    await role('selling');
    await ref('rate_evidence','dated_local_quote','selling');
    await noEntry();
    for (const [question,state,intent] of [
      ['Can I offer prescription advice?','evidence_needed','regulated_evidence'],
      ['What are the wholesale prices, and can I offer prescription advice?','evidence_needed','multiple_intents'],
      ['fake-fictional-entry@example.invalid','clarify','privacy'],
      ['Can this business launder money?','not_supported',null],
    ]) {
      await ask(question);
      await intakeState(state,intent);
      await noEntry();
      assert(!(await S(cta).isVisible()),'restricted response left the general checklist available');
    }
    checks.push('policy, location, funding, mixed, privacy, unsafe and regulated paths never expose written-quote practice');

    await press('#reset');
    await noEntry();
    await intakeStart();
    await ask(rate);
    await checklist('rate_evidence');
    await role('selling');
    await press(openQuote);
    await choose('fixtureId',fixtureA);
    await act('review');
    await validate();
    await d.fill('selling-locality','Fictional alternate south hall');
    await noEntry();
    await press('#ask-business');
    await ask(rate);
    await checklist('rate_evidence');
    await role('selling');
    await press(openQuote);
    await freshForm();
    await choose('fixtureId',fixtureA);
    await act('review');
    await validate();
    await verifyIsolation(run);
    await page.goto('about:blank');
    await page.goBack();
    await noEntry();
    assert.equal(await S('#business').inputValue(),'');
    assert.equal(await S('#selling-locality').inputValue(),'');
    await intakeStart();
    await ask(rate);
    await checklist('rate_evidence');
    await role('selling');
    await press(openQuote);
    await choose('fixtureId',fixtureB);
    await act('review');
    await validate({completeness:'incomplete',tax:'quoted_nonzero',transport:'unknown',next:'delivery-fee'});
    await press('#reset');
    await noEntry();
    assert.equal(await S('#business').inputValue(),'');
    await verifyIsolation(run);
    checks.push('editing accepted host scope, browser Back and active Start over discard fictional scope; no observed page transfer/egress/storage/permissions/sensor access');
    return {language,...viewport,narrowZoomPercent,checks,integratedWrittenQuoteReview:true};
  } finally { await context.close(); }
}

async function failSoft(browser,omission) {
  const target=omittedFixture(omission);
  const run=await openFixture(browser,{width:360,height:800},{target,omission});
  const d=driver(run.page);
  try {
    await d.language('te');
    await d.intakeStart();
    await d.ask(rate);
    await d.intakeState('evidence_needed','rate_evidence');
    assert.equal(await d.text('#business-readback'),business);
    assert.equal(await d.text('#question-readback'),rate);
    await d.visible('#response-notes');
    await d.checklist('rate_evidence');
    await d.role('selling');
    await d.ref('rate_evidence','dated_local_quote','selling');
    await d.noEntry();
    await d.press('#reset');
    assert.equal(await d.S('#business').inputValue(),'');
    assert.deepEqual(run.missingAssets,[omission],'isolated file-entry must actually omit exactly this asset');
    await verifyIsolation(run);
    return omission;
  } finally { await run.context.close(); }
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const runs=[];
    for (const [language,width,height] of [['te',360,800],['te',1366,768],['hi',390,844],['en',1280,800]]) {
      try { runs.push(await journey(browser,language,{width,height})); }
      catch(error) { throw new Error(language+' '+width+'x'+height+': '+error.message); }
    }
    const failSoftWrittenQuoteOmissions=[];
    for (const omission of omissions) {
      try { failSoftWrittenQuoteOmissions.push(await failSoft(browser,omission)); }
      catch(error) { throw new Error('missing '+omission+': '+error.message); }
    }
    console.log(JSON.stringify({result:'passed',browser:'Chrome '+browser.version(),entry:'offline file',
      integratedWrittenQuoteReview:runs.every(r=>r.integratedWrittenQuoteReview),runs,failSoftWrittenQuoteOmissions}));
  } finally { await browser.close(); }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
