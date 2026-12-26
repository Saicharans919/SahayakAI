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
const allowFiles = new Set(['index.html', 'intake.js', 'operations.js', 'operations-view.js', 'next-step.js', 'evidence-checklist.js', 'evidence-view.js', 'evidence-record.js', 'evidence-record-view.js', 'first-order-close.js', 'first-order-close-view.js', 'typed-clear-intent.js', 'app.js', 'style.css']);
// `vernacular-clues.js` is the only optional new dependency across the two
// independently verified privacy candidates. A referenced missing file still
// fails the request guard; other files are never admitted.
if (fs.existsSync(path.join(site,'vernacular-clues.js'))) allowFiles.add('vernacular-clues.js');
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
const pool = directory(directory(frontend, 'test-results'), 'intake-localized-privacy-smoke');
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
    Object.defineProperty(window, '__localizedPrivacySmokeUses', { value: uses });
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
  assert.deepEqual(await page.evaluate(() => window.__localizedPrivacySmokeUses), [], 'app attempted storage, network or sensor access');
  assert.deepEqual(requests, [], 'attempted network or non-candidate file access');
  assert.deepEqual(errors, [], 'browser runtime or asset errors');
}

const cases={
  te:{digitScript:'telugu',zero:'\u0c66',idea:'మడత కుర్చీలు బాగుచేసే కల్పిత పని',buyer:'కల్పిత నాటక బృందం',
    locality:'కల్పిత కాగితాల వీధి',sell:'కల్పిత అమ్మే చోటు',work:'కల్పిత పని గది',
    safe:'ఆర్డర్లు ఎలా చూసుకోవాలి? ఈ సాధనలో ౩ కుర్చీలు ౧౭:౩౦కి ఇస్తాం.',
    note:'కల్పితంగా ౩ కుర్చీలు ౧౭:౩౦కి ఇస్తాం.',rate:'ఈ పెట్టెలకి ఇవాళ ధర ఎంత?',
    dummyLabel:'కల్పిత గుర్తింపు సంఖ్య: '},
  hi:{digitScript:'devanagari',zero:'\u0966',idea:'तह होने वाली कुर्सियों की काल्पनिक मरम्मत',buyer:'काल्पनिक नाटक मंडली',
    locality:'काल्पनिक कागज़ वाली गली',sell:'काल्पनिक बिक्री का ठिकाना',work:'काल्पनिक काम की जगह',
    safe:'ऑर्डर कैसे सँभालूँ? इस अभ्यास में ३ कुर्सियाँ १७:३० पर दूँगा।',
    note:'इस काल्पनिक अभ्यास में ३ कुर्सियाँ १७:३० पर दूँगा।',rate:'इन डिब्बों का आज का भाव क्या है?',
    dummyLabel:'काल्पनिक पहचान संख्या: '},
  en:{digitScript:'latin',zero:'0',idea:'Fictional folding-chair hinge repairs',buyer:'Fictional theatre group',
    locality:'Fictional paper lane',sell:'Fictional assembly hall',work:'Fictional repair room',
    safe:'How should I track orders? In practice I would hand over 3 chairs at 17:30.',
    note:'Hand over 3 fictional chairs at 17:30.',rate:'What are the current prices for these boxes?',
    dummyLabel:'Fictional identifier: '},
};
const ids=['business','initial-question','buyer','locality','selling-locality','operating-locality','followup'];
const op='#operations-mount [data-operations-view=active]';
const stage=op+' [data-op-stage=finish]';
const finish=stage+' [data-op-edit=finish]';
const orderMount='#first-order-close-mount';
const orderResult=orderMount+' [data-first-order-result]:not([hidden])';
const ref='#evidence-mount [data-evidence-check]';
const quote='#written-quote-review-mount [data-written-quote-result]:not([hidden])';
const detached=['[data-first-order-view]','[data-first-order-result]','[data-evidence-view]',
  '[data-evidence-check]','[data-written-quote-view]','[data-written-quote-result]'];
const noOffer=['#open-first-order-close','#open-evidence-checklist','#open-written-quote-review','#open-operations',
  '#quote-practice','#cost-practice','#first-customer-practice'];

async function journey(browser, language, viewport){
  const fixture=cases[language];
  // All zeroes: deliberately not a real phone number, contact, or identifier.
  const chunk=fixture.zero.repeat(4), marker=[chunk,chunk,chunk].join(' ');
  const prompt=fixture.dummyLabel+marker;
  const run=await openFixture(browser,viewport);
  const {page,context}=run;
  const S=selector=>page.locator(selector);
  const show=selector=>S(selector).waitFor({state:'visible'});
  const enter=async selector=>{await S(selector).focus();await S(selector).press('Enter');};
  const fill=(id,value)=>S('#'+id).fill(value);
  const state=async(status,intent)=>{
    await show('#response');
    assert.equal(await S('#response').getAttribute('data-state'),status);
    assert.equal(await S('#response').getAttribute('data-intent'),intent);
  };
  const markerGone=async()=>{
    const retained=await page.evaluate(allowedDigits=>{
      const data=[document.body.innerText,document.body.textContent,...[...document.querySelectorAll('input,textarea')].map(f=>f.value)];
      // Check the original marker and its possible all-ASCII inspection copy.
      return data.some(s=>typeof s==='string'&&allowedDigits.some(m=>s.includes(m)));
    },[marker,'0000 0000 0000']);
    assert.equal(retained,false,'a synthetic identifier is still in inputs or page text');
  };
  const closed=async()=>{
    for(const sel of detached)assert.equal(await S(sel).count(),0,'stale practice data after rejection: '+sel);
  };
  const restricted=async field=>{
    await state('clarify','privacy');
    assert.equal(await S('#'+field).inputValue(),'','privacy field was not cleared');
    assert.equal(await S('#business').inputValue(),fixture.idea,'permitted idea should remain exact');
    assert.equal(await S('#buyer').inputValue(),fixture.buyer,'permitted buyer should remain exact');
    for(const sel of noOffer)assert(!(await S(sel).isVisible()),'privacy response exposed '+sel);
    assert(!(await S('#skip-clarification').isVisible()),'privacy should not offer Skip');
    assert(!(await S('#answer-clarification').isVisible()),'privacy should not reuse a rejected field');
    await closed();
    await markerGone();
  };
  const start=async question=>{
    if((await S('#optional-details').getAttribute('open'))===null)await enter('#optional-details > summary');
    for(const [key,value] of [
      ['business',fixture.idea],['buyer',fixture.buyer],['locality',fixture.locality],
      ['selling-locality',fixture.sell],['operating-locality',fixture.work],['initial-question',question],
    ])await fill(key,value);
    await enter('#ask-business');
  };
  const startReady=async()=>{
    await start(fixture.safe);
    await state('ready','operating_plan');
    assert.equal(await S('#initial-question').inputValue(),fixture.safe);
    assert.equal(await S('#question-readback').textContent(),fixture.safe,'short native quantity/time changed in readback');
    await enter('#open-operations');
    await show(stage);
    if((await S(finish).getAttribute('open'))===null)await enter(finish+' > summary');
    await S(finish+' [data-op-note=finish]').fill(fixture.note);
    await enter(stage+' [data-op-form=stage-finish] button[type=submit]');
    assert((await S(stage).innerText()).includes(fixture.note),'short native quantity/time changed in accepted Finish note');
  };
  const order=async()=>{
    await enter(stage+' #open-first-order-close');
    await show(orderMount+' [data-first-order-view=sample]');
    assert.equal(await S(orderMount+' [data-first-order-field=sample]').inputValue(),'','old sample choice carried over');
    await S(orderMount+' [data-first-order-field=sample]').selectOption('sample_order');
    await enter(orderMount+' [data-first-order-action=use]');
    await S(orderMount+' [data-first-order-field=handover]').selectOption('fulfilled');
    await S(orderMount+' [data-first-order-field=split]').selectOption('split_valid');
    await S(orderMount+' [data-first-order-field=count]').selectOption('count_matches');
    await enter(orderMount+' [data-first-order-action=review]');
    await show(orderResult+'[data-first-order-status=match]');
    assert.equal(await S(orderResult).getAttribute('data-first-order-result'),'not_verified');
  };
  const applyFollow=async()=>{
    await fill('followup',prompt);
    await closed();
    await enter('#ask-followup');
    await restricted('followup');
  };
  // Rejection must clear only the forbidden follow-up, without reconstructing
  // or discarding the safe text the founder already typed in the earlier field.
  const originalQuestionOutcome=async expected=>{
    assert.equal(await S('#initial-question').inputValue(),expected,'earlier safe question not retained exactly');
    return 'retained_exact';
  };
  try{
    await S('#language').selectOption(language);
    await start(prompt);
    await restricted('initial-question');
    await startReady();
    await verifyLayout(page,language);
    await order();
    await applyFollow();
    const afterOrder=await originalQuestionOutcome(fixture.safe);

    // Begin cleanly after the refusal, prove it did not carry a sample selection.
    await startReady();
    await order();
    if((await S(finish).getAttribute('open'))===null)await enter(finish+' > summary');
    await S(finish+' [data-op-note=finish]').fill(prompt);
    await closed();
    await enter(stage+' [data-op-form=stage-finish] button[type=submit]');
    await markerGone();
    await closed();
    assert(!(await S(stage+' #open-first-order-close').isVisible()),'rejected Finish edit re-enabled first-order practice');

    await enter('#reset');
    await start(fixture.rate);
    await state('evidence_needed','rate_evidence');
    await enter('#open-evidence-checklist');
    await S('[data-evidence-field=topic]').selectOption('rate_evidence');
    await enter('[data-evidence-form=topic] button[type=submit]');
    await S('[data-evidence-field=role]').selectOption('selling');
    await enter('[data-evidence-form=role] button[type=submit]');
    await show(ref);
    assert.equal(await S(ref).getAttribute('data-evidence-state'),'not_verified');
    await enter('#open-written-quote-review');
    await S('#written-quote-review-mount [data-written-quote-field=fixtureId]').selectOption('written_sample_a');
    await enter('#written-quote-review-mount [data-written-quote-action=review]');
    await show(quote);
    assert.equal(await S(quote).getAttribute('data-written-quote-result'),'not_verified');
    await applyFollow();
    const afterEvidence=await originalQuestionOutcome(fixture.rate);
    await enter('#reset');
    for(const id of ids)assert.equal(await S('#'+id).inputValue(),'');
    await closed();
    await markerGone();
    await verifyIsolation(run);
    assert.equal(context.pages().length,1,'privacy exercise opened another page');
    return {language,...viewport,testedDigitScript:fixture.digitScript,integratedLocalizedPrivacy:true,
      priorSafeQuestionAfterRejectedFollowup:{afterOrder,afterEvidence},
      checks:['synthetic all-zero initial marker scrubbed; permitted short quantity and time preserved exactly',
        'follow-up removes active first-order output; rejected nested Finish edit remains unexposed',
        'follow-up removes active evidence and written-quote outputs; no marker, page transfer, requests or observed storage/sensors']};
  }finally{await context.close();}
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const runs=[];
    for(const [language,width,height] of [['te',360,800],['te',1366,768],['hi',390,844],['en',1280,800]]){
      try{runs.push(await journey(browser,language,{width,height}));}
      catch(error){throw new Error(language+' '+width+'x'+height+': '+error.message);}
    }
    console.log(JSON.stringify({result:'passed',entry:'offline file',browser:'Chrome '+browser.version(),
      integratedLocalizedPrivacy:runs.every(r=>r.integratedLocalizedPrivacy),runs}));
  }finally{await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
