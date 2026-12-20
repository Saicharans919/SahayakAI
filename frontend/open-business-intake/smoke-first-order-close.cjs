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
const pool = directory(directory(frontend, 'test-results'), 'intake-first-order-close-smoke');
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
    Object.defineProperty(window, '__firstOrderCloseSmokeUses', { value: uses });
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
  assert.deepEqual(await page.evaluate(() => window.__firstOrderCloseSmokeUses), [], 'app attempted storage, network or sensor access');
  assert.deepEqual(requests, [], 'attempted network or non-candidate file access');
  assert.deepEqual(errors, [], 'browser runtime or asset errors');
}

function omittedFixture(omission) {
  assert(['first-order-close.js', 'first-order-close-view.js'].includes(omission), 'arbitrary omission refused');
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

const ops = '#operations-mount [data-operations-view="active"]';
const finish = ops + ' [data-op-stage="finish"]';
const opener = '#open-first-order-close';
const panel = '#first-order-close-panel';
const mount = '#first-order-close-mount';
const view = mount + ' [data-first-order-view]';
const rawResult = mount + ' [data-first-order-result]';
const visibleResult = rawResult + ':not([hidden])';
const omissions = ['first-order-close.js', 'first-order-close-view.js'];
const idea = 'Fictional lamp-shade fitting practice';
const buyer = 'Fictional prop rehearsal group';
const selling = 'Fictional south assembly shed';
const operating = 'Fictional paper folding room';
const question = 'How should I organize my workflow?';
const finishTitle = 'Ask whether the fictional shade was handed over';
const finishNote = 'Fictional red paper check mark belongs only to the rehearsal';

function driver(page) {
  const S = selector => page.locator(selector);
  const show = selector => S(selector).waitFor({state:'visible'});
  const press = async selector => {
    const control = S(selector);
    await control.focus();
    await control.press('Enter');
  };
  const pick = (selector,value) => S(selector).selectOption(value);
  const fill = (selector,value) => S(selector).fill(value);
  const state = async (name,intent) => {
    await show('#response');
    assert.equal(await S('#response').getAttribute('data-state'),name);
    if (intent) assert.equal(await S('#response').getAttribute('data-intent'),intent);
  };
  const noResult = async () => {
    assert.equal(await S(visibleResult).count(),0,'stale order result is visible');
    assert.equal(await S(rawResult+' > *').count(),0,'stale order result contents are retained');
    assert.equal(await S(rawResult+'[data-first-order-status]').count(),0,'stale order result status is retained');
  };
  const noPanel = async () => {
    assert(!(await S(panel).isVisible()),'order practice panel is exposed before activation');
    assert.equal(await S(view).count(),0,'order practice form persisted');
    await noResult();
  };
  const noEntry = async () => {
    assert(!(await S(opener).isVisible()),'order practice is available outside a safe Finish step');
    await noPanel();
  };
  const start = async () => {
    await fill('#business',idea);
    if ((await S('#optional-details').getAttribute('open'))===null) await press('#optional-details > summary');
    for (const [selector,value] of [
      ['#buyer',buyer],['#selling-locality',selling],['#operating-locality',operating],['#initial-question',question],
    ]) await fill(selector,value);
    await press('#ask-business');
    await state('ready','operating_plan');
  };
  const openOperations = async () => {
    await press('#open-operations');
    await show(finish);
  };
  const ask = async query => {
    await fill('#followup',query);
    await press('#ask-followup');
  };
  const focus = async marker => assert.equal(await page.evaluate(() =>
    document.activeElement?.getAttribute('data-first-order-focus')),marker,'wrong order-practice focus');
  const fieldFocus = async key => assert.equal(await page.evaluate(() =>
    document.activeElement?.getAttribute('data-first-order-field')),key,'wrong order-practice field focus');
  const field = key => S(mount+' [data-first-order-field="'+key+'"]');
  const choose = (key,value) => field(key).selectOption(value);
  const act = action => press(mount+' [data-first-order-action="'+action+'"]');
  const mode = name => show(view+'[data-first-order-view="'+name+'"]');
  const blank = async () => {
    await mode('sample');
    assert.equal(await field('sample').inputValue(),'','fixture preselected');
    assert(await S(mount+' [data-first-order-action=use]').isDisabled(),'Use enabled without explicit sample');
    assert.equal(await field('handover').count(),0,'scenario opened before explicit Use');
    await noResult();
  };
  const scenario = async () => {
    await choose('sample','sample_order');
    await mode('sample');
    await noResult();
    await act('use');
    await mode('scenario');
    await focus('scenario');
    const termLine=await S(view+' [data-first-order-focus=scenario]').innerText();
    assert.match(termLine,/\b10\b|\u0c67\u0c66|\u0967\u0966/u,'the explicit scenario size must remain ten');
    assert.equal(await field('handover').inputValue(),'');
    assert(!(await field('split').isVisible()));
    assert(!(await field('count').isVisible()));
    assert(await S(mount+' [data-first-order-action=review]').isDisabled());
    await noResult();
  };
  const finishEditor=finish+' [data-op-edit=finish]';
  const editFinish = async title => {
    if ((await S(finishEditor).getAttribute('open'))===null) await press(finishEditor+' > summary');
    await fill(finishEditor+' [data-op-title=finish]',title);
    await fill(finishEditor+' [data-op-note=finish]',finishNote);
  };
  const applyFinish=()=>press(finish+' [data-op-form=stage-finish] button[type=submit]');
  const verifyResult = async (status,next,amounts=null) => {
    await show(visibleResult);
    assert.equal(await S(visibleResult).getAttribute('data-first-order-result'),'not_verified');
    assert.equal(await S(visibleResult).getAttribute('data-first-order-status'),status);
    const rows=S(visibleResult+' [data-first-order-amount]');
    if (!amounts) {
      assert.equal(await rows.count(),0,'pending/cancelled/inconsistent order asserted a sale or receipt');
    } else {
      const read=await rows.evaluateAll(nodes => nodes.map(n=>[
        n.getAttribute('data-first-order-amount'),n.getAttribute('data-amount-state'),n.innerText.trim(),
      ]));
      assert.equal(read.length,Object.keys(amounts).length,'wrong number of amount rows');
      assert.deepEqual(Object.keys(Object.fromEntries(read.map(([k,v])=>[k,v]))).sort(),Object.keys(amounts).sort());
      for (const [name,amountState,display] of read) {
        const paise=amounts[name];
        if (paise===null) {
          assert.equal(amountState,'unknown',name+' unknown must not be a fictional zero');
          assert(display&&!/[\u20b90-9\u0966-\u096f\u0c66-\u0c6f]/u.test(display),name+' unknown should not contain a number');
        } else {
          assert.equal(amountState,'fictional',name+' unexpectedly treated as observed fact');
          const magnitude=Math.abs(paise), nonzeroFraction=magnitude%100;
          const spelled=(paise<0?'-':'')+'\u20b9'+Math.floor(magnitude/100)+
            (nonzeroFraction?'.'+String(nonzeroFraction).padStart(2,'0'):'');
          assert.equal(display.replace(/^\u2212/u,'-'),spelled,'amount must be exact: '+name);
        }
      }
    }
    const actions=S(visibleResult+' [data-first-order-next]');
    assert.equal(await actions.count(),next===null?0:1);
    if (next!==null) {
      assert.equal(await actions.getAttribute('data-first-order-next'),next);
      assert((await actions.innerText()).trim());
    }
    const visible=await S(panel).innerText();
    for (const sentinel of [idea,buyer,selling,operating,question,finishTitle,finishNote]) {
      assert(!visible.includes(sentinel),'the practice copied an authored intake or operations field');
    }
    assert(!visible.includes('\u20b91000'),'a whole-order amount was multiplied by quantity');
    assert.equal(await S(panel+' a[href], '+panel+' input, '+panel+' textarea, '+panel+' iframe, '+panel+' [contenteditable]').count(),0,
      'the practice offers an external action or accepts arbitrary financial/identity data');
    assert.equal(await page.context().pages().length,1,'practice opened another tab');
    assert.equal(new URL(page.url()).protocol,'file:');
    assert.equal(new URL(page.url()).search,'');
    assert.equal(new URL(page.url()).hash,'');
    await focus('result');
  };
  return {S,show,press,pick,fill,state,noResult,noPanel,noEntry,start,openOperations,ask,focus,
    fieldFocus,field,choose,act,mode,blank,scenario,editFinish,applyFinish,verifyResult};
}

async function measuredLayout(page,lang,zoom=1) {
  const geometry=await page.evaluate(({query,factor})=>{
    document.documentElement.style.zoom=String(factor);
    const element=document.querySelector(query),bounds=element.getBoundingClientRect();
    const controls=[...element.querySelectorAll('button,select')].filter(n=>n.getClientRects().length)
      .map(n=>n.getBoundingClientRect())
      .filter(box=>box.left< -1 || box.right>innerWidth+1 || box.height/(factor||1)<47.5).length;
    return {lang:element.lang,zoom:Number(getComputedStyle(document.documentElement).zoom),
      left:bounds.left,right:bounds.right,scroll:document.documentElement.scrollWidth,width:innerWidth,controls};
  },{query:view,factor:zoom});
  assert.equal(geometry.lang,lang);
  assert.equal(geometry.zoom,zoom);
  assert(geometry.scroll<=geometry.width+1&&geometry.left>=-1&&geometry.right<=geometry.width+1&&geometry.controls===0,
    'clipped or undersized order-practice controls at CSS zoom '+zoom+': '+JSON.stringify(geometry));
  const heading=await page.locator(view+' > h2').innerText();
  if (lang==='te') assert.match(heading,/[\u0c00-\u0c7f]/);
  if (lang==='hi') assert.match(heading,/[\u0900-\u097f]/);
}

async function journey(browser,language,viewport) {
  const run=await openFixture(browser,viewport);
  const {page,context}=run;
  const d=driver(page);
  const {S,show,press,pick,fill,state,noResult,noPanel,noEntry,start,openOperations,ask,focus,fieldFocus,
    field,choose,act,blank,scenario,editFinish,applyFinish,verifyResult}=d;
  const checkNotes=[];
  const splitAmounts=(count,difference)=>({sale:10000,received:7000,cash:4000,digital:3000,
    unpaid:3000,expected:4000,counted:count,difference});
  try {
    await pick('#language',language);
    await noEntry();
    await start();
    await noEntry();
    await openOperations();
    await show(finish+' '+opener);
    assert.equal(await S(opener).count(),1,'only one launch entry, located inside Finish');
    await noPanel();
    await editFinish(finishTitle);
    await applyFinish();
    await show(finish+' '+opener);
    assert.equal(await S(finish+' h3').first().textContent(),finishTitle);
    assert((await S(finish).innerText()).includes(finishNote));
    await S(finish+' [data-op-focus=stage-finish]').focus();
    let reached=false;
    for (let i=0;i<14;i++) {
      if ((await page.evaluate(()=>document.activeElement?.id))==='open-first-order-close') {reached=true;break;}
      await page.keyboard.press('Tab');
    }
    assert(reached,'Tab from the Finish heading did not reach the optional practice');
    await page.keyboard.press('Enter');
    await focus('title');
    await blank();
    await verifyLayout(page,language);
    await measuredLayout(page,language);
    const zoom=viewport.width===360?2:1;
    if (zoom===2) await measuredLayout(page,language,2);
    await scenario();
    await measuredLayout(page,language,zoom);
    checkNotes.push('optional launch only inside the accepted safe Finish step; separate explicit sample/Use, keyboard and narrow/laptop layout');
    
    await choose('handover','pending');
    await noResult();
    assert(!(await field('split').isVisible()));
    assert(!(await field('count').isVisible()));
    await act('review');
    await verifyResult('unknown','leave_unrecorded');
    await choose('handover','cancelled');
    await noResult();
    await act('review');
    await verifyResult('unknown','leave_unrecorded');
    await choose('handover','fulfilled');
    await noResult();
    assert(await field('split').isVisible());
    assert(!(await field('count').isVisible()));
    assert(await S(mount+' [data-first-order-action=review]').isDisabled());
    await choose('split','split_mismatch');
    assert(!(await field('count').isVisible()));
    await act('review');
    await verifyResult('unknown','review_fictional_tender');
    await choose('split','split_valid');
    await noResult();
    assert.equal(await field('count').inputValue(),'');
    await measuredLayout(page,language,zoom);
    await act('review');
    await verifyResult('unknown','count_physical_cash',splitAmounts(null,null));
    await choose('count','count_zero');
    await noResult();
    await act('review');
    await verifyResult('discrepancy','recount_physical_cash',splitAmounts(0,-4000));
    await choose('count','count_short');
    await noResult();
    await act('review');
    await verifyResult('discrepancy','recount_physical_cash',splitAmounts(3500,-500));
    await choose('count','count_matches');
    await noResult();
    await act('review');
    await verifyResult('match',null,splitAmounts(4000,0));
    await measuredLayout(page,language,zoom);
    checkNotes.push('pending, cancelled and mismatched tender have no sale or receipt; 10 units for one ₹100 whole-order total; exact ₹40 cash, ₹30 digital, ₹30 unpaid, and null/zero/short/matched counts');
    
    const alternate=language==='hi'?'te':'hi';
    await pick('#language',alternate);
    await measuredLayout(page,alternate,zoom);
    assert.equal(await field('handover').inputValue(),'fulfilled');
    assert.equal(await field('count').inputValue(),'count_matches');
    assert.equal(await S(visibleResult).getAttribute('data-first-order-status'),'match');
    await pick('#language',language);
    await measuredLayout(page,language);
    await choose('count','count_short');
    await noResult();
    await choose('count','count_matches');
    await noResult();
    await act('review');
    await verifyResult('match',null,splitAmounts(4000,0));
    await choose('handover','pending');
    await noResult();
    await choose('handover','fulfilled');
    assert.equal(await field('split').inputValue(),'','previous payment split revived');
    assert.equal(await field('count').inputValue(),'','previous count revived');
    assert(await S(mount+' [data-first-order-action=review]').isDisabled());
    await choose('split','split_valid');
    await choose('count','count_matches');
    await act('review');
    await verifyResult('match',null,splitAmounts(4000,0));
    await act('back');
    await blank();
    await fieldFocus('sample');
    await scenario();
    await choose('handover','cancelled');
    await act('review');
    await verifyResult('unknown','leave_unrecorded');
    await act('clear');
    await blank();
    await fieldFocus('sample');
    await press('#close-first-order-close');
    await noPanel();
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'open-first-order-close');
    assert.equal(await S(finish+' h3').first().textContent(),finishTitle);
    assert((await S(finish).innerText()).includes(finishNote));
    checkNotes.push('locale preserves current example and original Finish draft, but changing any relevant choice/undo, Back, Clear and Close invalidate old results; focus and untouched Finish note preserved');

    await press(opener);
    await blank();
    await scenario();
    await choose('handover','fulfilled');
    await choose('split','split_valid');
    await act('review');
    await verifyResult('unknown','count_physical_cash',splitAmounts(null,null));
    await editFinish('Check the fictional package on handover');
    await noEntry();
    await applyFinish();
    await show(finish+' '+opener);
    await press(opener);
    await blank();
    await scenario();
    await choose('handover','pending');
    await act('review');
    await verifyResult('unknown','leave_unrecorded');
    await fill('#operating-locality','Fictional alternate paper room');
    await noEntry();
    await press('#ask-business');
    await state('ready','operating_plan');
    await show(finish);
    // A changed operating scope reuses unrelated authored work, not the old result.
    assert.equal(await S(finish+' h3').first().textContent(),'Check the fictional package on handover');
    await noPanel();
    checkNotes.push('editing local Finish text and main operating scope discards old active practice, including prior selected fixture');

    for (const [query,response,intent] of [
      ['What are the wholesale prices?','evidence_needed','rate_evidence'],
      ['Which loan can I apply for?','evidence_needed','funding_evidence'],
      ['Can I offer prescription advice?','evidence_needed','regulated_evidence'],
      ['private-practice@example.invalid','clarify','privacy'],
      ['Can this business launder money?','not_supported',null],
    ]) {
      await ask(query);
      await state(response,intent);
      await noEntry();
      assert.equal(await S(ops+':visible').count(),0,'unsupported response displayed the old safe rehearsal');
    }
    await press('#reset');
    await noEntry();
    await start();
    await openOperations();
    await press(opener);
    await scenario();
    await choose('handover','cancelled');
    await act('review');
    await verifyResult('unknown','leave_unrecorded');
    await press('[data-op-action=stop]');
    await noEntry();
    assert.equal(await S('#business').inputValue(),'');
    await start();
    await openOperations();
    await press(opener);
    await scenario();
    await choose('handover','pending');
    await act('review');
    await verifyResult('unknown','leave_unrecorded');
    await press('#reset');
    await noEntry();
    assert.equal(await S('#business').inputValue(),'');
    await start();
    await openOperations();
    await press(opener);
    await scenario();
    await choose('handover','pending');
    await act('review');
    await verifyResult('unknown','leave_unrecorded');
    await verifyIsolation(run);
    await page.goto('about:blank');
    await page.goBack();
    await noEntry();
    assert.equal(await S('#business').inputValue(),'');
    await verifyIsolation(run);
    checkNotes.push('evidence, funding, regulated, private and unsafe paths expose no practice; Stop, Start over and browser Back clear the sample and no transfer or egress observed');
    return {language,...viewport,narrowZoomPercent:zoom===2?200:null,checks:checkNotes,integratedFirstOrderClose:true};
  } finally {await context.close();}
}

async function failSoft(browser,omission) {
  const target=omittedFixture(omission);
  assert(!fs.existsSync(path.join(target,omission)),'target accidentally retained deliberately omitted asset');
  const run=await openFixture(browser,{width:360,height:800},{target,omission});
  const d=driver(run.page);
  try {
    await d.pick('#language','te');
    await d.start();
    await d.openOperations();
    await d.noEntry();
    await d.editFinish(finishTitle);
    await d.applyFinish();
    assert.equal(await d.S(finish+' h3').first().textContent(),finishTitle);
    assert((await d.S(finish).innerText()).includes(finishNote));
    await d.noEntry();
    await d.press('[data-op-action=stop]');
    assert.equal(await d.S('#business').inputValue(),'');
    assert.deepEqual(run.missingAssets,[omission],'true omission must be the only missing asset');
    await verifyIsolation(run);
    return omission;
  } finally {await run.context.close();}
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const runs=[];
    for (const [language,width,height] of [['te',360,800],['te',1366,768],['hi',390,844],['en',1280,800]]) {
      try {runs.push(await journey(browser,language,{width,height}));}
      catch(error) {throw new Error(language+' '+width+'x'+height+': '+error.message);}
    }
    const failSoftFirstOrderCloseOmissions=[];
    for (const omission of omissions) {
      try {failSoftFirstOrderCloseOmissions.push(await failSoft(browser,omission));}
      catch(error) {throw new Error('missing '+omission+': '+error.message);}
    }
    console.log(JSON.stringify({result:'passed',browser:'Chrome '+browser.version(),entry:'offline file',
      integratedFirstOrderClose:runs.every(r=>r.integratedFirstOrderClose),runs,failSoftFirstOrderCloseOmissions}));
  } finally {await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
