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
const pool = directory(directory(frontend, 'test-results'), 'intake-vernacular-clues-smoke');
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
    Object.defineProperty(window, '__vernacularClueSmokeUses', { value: uses });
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
  assert.deepEqual(await page.evaluate(() => window.__vernacularClueSmokeUses), [], 'app attempted storage, network or sensor access');
  assert.deepEqual(requests, [], 'attempted network or non-candidate file access');
  assert.deepEqual(errors, [], 'browser runtime or asset errors');
}

function omittedFixture(omission) {
  assert(omission === 'vernacular-clues.js', 'arbitrary omission refused');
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

const langCases={
  te:{idea:'మడత కుర్చీలు బాగు చేసే కల్పిత పని',buyer:'కల్పిత నాటక బృందాలు',place:'కల్పిత కాగితాల వీధి',
    first:'మొదట కొనే వాళ్లు ఎక్కడ దొరుకుతారు?',firstAlt:'మొదటి అమ్మకం ఎలా చేయాలి?',anchor:'మొదటి కస్టమర్‌ను ఎలా వెతకాలి?',
    rate:'ఈ రోజు ఇక్కడ పెట్టెలు ఎంతకు దొరుకుతున్నాయి?',
    mix:'ఎంతకు అమ్మాలి, ఈ రోజు పెట్టెలు ఎన్ని రూపాయలకు దొరుకుతున్నాయి?',
    opt:'అప్పు వద్దు. మొదట కొనే వాళ్లు ఎక్కడ దొరుకుతారు?',
    loan:'ఈ పనికి అప్పు ఎలా దొరుకుతుంది?',
    conflict:'అప్పు వద్దు. మొదట కొనే వాళ్లు ఎక్కడ దొరుకుతారు? అయితే అప్పు దొరుకుతుందా?',
    ordinary:'పెట్టెలు తయారు చేయడానికి ఏవి కావాలి?',
    quoted:'ఒకవేళ వాళ్లు “మొదట కొనే వాళ్లు ఎక్కడ దొరుకుతారు?” అని అడిగితే?',
    cancellationMention:'కొనే వాళ్లు ఆర్డర్ రద్దు చేస్తే తర్వాత ఏం చూడాలి?',zero:'౦',
    workflow:'ఒకరు పని అడిగిన దగ్గర నుంచి ఇచ్చే వరకు ఏం చేయాలి?',
    setup:'ఈ పని మొదలుపెట్టడానికి ఎంత డబ్బు పడుతుంది?',
    office:'ఈ పని కోసం దరఖాస్తు ఎక్కడ ఇవ్వాలి?',policy:'ఈ పనికి లైసెన్స్ కావాలా?',
    heldOut:['బాగు చేసిన కుర్చీని కొనేవాళ్లకు ఎక్కడ ఇవ్వాలి?','ఇప్పటికే కొన్న కీలు ఎక్కడ పెట్టాలి?',
      'నమూనా మీద లేబుల్ ఎక్కడ అంటించాలి?']},
  hi:{idea:'तह होने वाली कुर्सियों की काल्पनिक मरम्मत',buyer:'काल्पनिक नाटक मंडलियाँ',place:'काल्पनिक कागज़ वाली गली',
    first:'पहले खरीदार कहाँ मिलेंगे?',firstAlt:'पहली बिक्री कैसे करूँ?',anchor:'पहला ग्राहक कैसे ढूँढूँ?',
    rate:'आज यहाँ डिब्बे कितने के मिल रहे हैं?',
    mix:'कीमत तय कैसे करूँ, और आज यहाँ डिब्बे कितने के मिल रहे हैं?',
    opt:'लोन नहीं चाहिए। पहले खरीदार कहाँ मिलेंगे?',
    loan:'इस काम के लिए लोन कैसे मिलेगा?',
    conflict:'लोन नहीं चाहिए। पहले खरीदार कहाँ मिलेंगे? लेकिन क्या मुझे लोन मिल सकता है?',
    ordinary:'डिब्बे बनाने के लिए क्या चाहिए?',
    quoted:'अगर कोई बोले “पहले खरीदार कहाँ मिलेंगे?”, तो?',
    cancellationMention:'अगर खरीदार काम रद्द कर दे, उसके बाद मैं क्या करूँ?',zero:'०',
    workflow:'काम माँगने से सामान देने तक कौन-कौन से कदम रखूँ?',
    setup:'यह काम शुरू करने में कितने पैसे लगेंगे?',
    office:'इस काम का फ़ॉर्म कहाँ जमा करूँ?',policy:'क्या इस काम के लिए लाइसेंस चाहिए?',
    heldOut:['तैयार कुर्सी खरीदार को कहाँ दूँ?','कल खरीदे हुए कब्ज़े कहाँ रखूँ?',
      'नमूने पर लेबल कहाँ लगाऊँ?']},
  en:{idea:'Fictional folding-chair hinge repair',buyer:'Fictional theatre groups',place:'Fictional paper lane',
    first:'Where do I find people who would pay for a repair?',firstAlt:'Where can I meet potential buyers?',
    anchor:'How can I find my first customer?',
    rate:'How much are these boxes going for around here?',
    mix:'What should I charge, and how much are boxes going for around here?',
    opt:"I don't want a loan. Where do I find people who would pay for a repair?",
    loan:'How do I apply for a loan?',
    conflict:"I don't want a loan. Where do I find people who would pay for a repair? But which loan could I apply for?",
    ordinary:'How much do boxes cost to make?',
    quoted:'If a friend says “Where do I find people who would pay for a repair?”, what should I ask?',
    cancellationMention:'What should I do if a buyer cancels the job?',zero:'0',
    workflow:'How should I handle a request from booking to handover?',
    setup:'How much money will I need to get this going?',
    office:'Which office should I take the form to?',policy:'Do I need a licence for this work?',
    heldOut:['Where should I leave the repaired chair for pickup?','How do I store the hinges I already bought?',
      'Where on the sample should I put the label?']},
};
const actions=['#open-operations','#open-evidence-checklist','#cost-practice','#quote-practice',
  '#first-customer-practice','#open-written-quote-review','#open-first-order-close'];
const rolePicker='#evidence-mount [data-evidence-field=role]';
const topicPicker='#evidence-mount [data-evidence-field=topic]';
const check='#evidence-mount [data-evidence-check]';

function controls(page,lang){
  const f=langCases[lang], S=s=>page.locator(s), wait=s=>S(s).waitFor({state:'visible'});
  const key=async s=>{await S(s).focus();await S(s).press('Enter');};
  const read=async id=>S('#'+id).inputValue();
  const wants=async caseData=>{
    const {question,buyer=f.buyer,locality='',selling='',operating=''}=caseData;
    assert.equal(await S('html').getAttribute('lang'),lang);
    await S('#business').fill(f.idea);
    if((await S('#optional-details').getAttribute('open'))===null)await key('#optional-details > summary');
    for(const [id,value] of Object.entries({buyer,locality,'selling-locality':selling,
      'operating-locality':operating,'initial-question':question})){
      await S('#'+id).fill(value);
    }
    await key('#ask-business');
  };
  const route=async(status,intent)=>{
    await wait('#response');
    const actual={status:await S('#response').getAttribute('data-state'),
      intent:await S('#response').getAttribute('data-intent')};
    assert.deepEqual(actual,{status,intent},'actual offline route must match '+status+'/'+intent);
    return status+'/'+intent;
  };
  const exact=async question=>{
    assert.equal(await read('initial-question'),question,'question input changed');
    assert.equal(await S('#question-readback').textContent(),question,'authored question readback changed');
    assert.equal(await S('#business-readback').textContent(),f.idea,'unseen authored idea changed');
  };
  const offered=async()=>{
    const visible=[];
    for(const a of actions)if(await S(a).isVisible())visible.push(a);
    return visible;
  };
  const noActions=async()=>assert.deepEqual(await offered(),[],'unexpected action for unknown or private route');
  const restraint=async()=>{
    const content=await S('#response').innerText();
    assert.doesNotMatch(content,/\u20b9|\b(?:https?:|mailto:)/iu,'an amount or outside source appeared');
    assert.equal(await S('#response a[href]').count(),0,'evidence refusal exposed a link or transaction');
    for(const a of ['#cost-practice','#quote-practice','#first-customer-practice','#open-operations','#open-first-order-close'])
      assert(!(await S(a).isVisible()),'evidence refusal leaked ordinary companion action: '+a);
  };
  const startChecklist=async topic=>{
    await wait('#open-evidence-checklist');
    assert.equal(await S('#evidence-mount [data-evidence-view]').count(),0,'evidence checklist auto-opened');
    await key('#open-evidence-checklist');
    await wait(topicPicker);
    assert.equal(await S(topicPicker).inputValue(),'');
    assert.deepEqual(await S(topicPicker+' option').evaluateAll(opts=>opts.map(o=>o.value)),['',topic],
      'unexpected extra evidence topic');
    await S(topicPicker).selectOption(topic);
    await key('#evidence-mount [data-evidence-form=topic] button[type=submit]');
  };
  const pickRole=async role=>{
    await wait(rolePicker);
    assert.equal(await S(rolePicker).inputValue(),'','place role inferred before explicit choice');
    await S(rolePicker).selectOption(role);
    await key('#evidence-mount [data-evidence-form=role] button[type=submit]');
  };
  const privateQuestion=()=>{
    const group=f.zero.repeat(4);
    return f.rate+' '+Array(3).fill(group).join(' ');
  };
  const privateCleared=async()=>{
    await route('clarify','privacy');
    await noActions();
    assert.equal(await read('initial-question'),'','rejected synthetic identifier left in its field');
    const retained=await page.evaluate(markers=>{
      const values=[document.body.textContent,...[...document.querySelectorAll('input,textarea')].map(n=>n.value)];
      return values.some(v=>markers.some(mark=>v.includes(mark)));
    },[Array(3).fill(f.zero.repeat(4)).join(' '),'0000 0000 0000']);
    assert.equal(retained,false,'a fictional all-zero marker was echoed');
    assert.equal(await S('#evidence-mount [data-evidence-view]').count(),0);
    assert.equal(await S('[data-written-quote-view],[data-first-order-view]').count(),0);
  };
  return {S,wait,key,read,wants,route,exact,offered,noActions,restraint,startChecklist,pickRole,privateQuestion,privateCleared,f};
}

async function exerciseColloquialPlanningOffice(d){
  const {S,wait,key,read,wants,route,exact,noActions,restraint,startChecklist,pickRole,f}=d;
  const proof={};
  const noModule=async()=>assert.equal(await S('[data-operations-view],[data-evidence-view],[data-first-order-view],[data-written-quote-view]').count(),0,
    'a planning or evidence route opened a practice automatically');
  const noConcreteValues=async()=>assert.doesNotMatch(await S('#response').innerText(),
    /\u20b9|https?:|mailto:|\b\d{5,}\b/iu,'an actual price, contact, or exact locality appeared');

  const workflow='  '+f.workflow+'  ';
  await wants({question:workflow});
  proof.workflow=await route('ready','operating_plan');
  await exact(workflow);
  await wait('#open-operations');
  assert(!(await S('#cost-practice').isVisible()));
  await noModule();
  await noConcreteValues();

  const setup='  '+f.setup+'  ';
  await wants({question:setup});
  proof.setup=await route('ready','cost_plan');
  await exact(setup);
  await wait('#cost-practice');
  assert(!(await S('#open-evidence-checklist').isVisible()),'estimated setup was made into verified local evidence');
  await noModule();
  await noConcreteValues();
  proof.noAutomaticLauncher=true;

  const office='  '+f.office+'  ';
  await wants({question:office});
  proof.officialOffice=await route('evidence_needed','location_evidence');
  await exact(office);
  await wait('#clarification-question');
  for(const id of ['locality','selling-locality','operating-locality'])assert.equal(await read(id),'');
  await noModule();
  await restraint();

  await wants({question:office,locality:f.place,selling:f.place});
  await route('evidence_needed','location_evidence');
  await exact(office);
  await startChecklist('location_evidence');
  assert.deepEqual(await S(rolePicker+' option').evaluateAll(options=>options.map(o=>o.value)),['','selling','operating'],
    'delivery is not an office jurisdiction');
  await pickRole('operating');
  await wait('[data-evidence-missing-role=operating]');
  assert.equal(await S(check).count(),0,'a generic or selling place was substituted for the operating role');
  await key('[data-evidence-action=leave-unknown]');
  await wait('[data-evidence-view=left_unknown]');
  assert.equal(await S(check).count(),0,'an unknown operating role implied an office');
  await noConcreteValues();
  proof.missingOperatingRole=true;

  await wants({question:office,locality:f.place,operating:f.place});
  await route('evidence_needed','location_evidence');
  await exact(office);
  await startChecklist('location_evidence');
  await pickRole('operating');
  await wait(check);
  assert.equal(await S(check).count(),1);
  assert.equal(await S(check).getAttribute('data-evidence-state'),'not_verified');
  assert.equal(await S(check+' [data-evidence-role]').getAttribute('data-evidence-role'),'operating');
  assert.equal(await S(check+' [data-evidence-reference]').getAttribute('data-evidence-reference'),'official_service_area_reference');
  assert.equal(await S('#evidence-mount a[href], #evidence-mount input').count(),0,'a source link or identifying input appeared');
  await restraint();
  await noConcreteValues();
  proof.referenceNotVerified=true;

  const mixedOfficePolicy=f.office+' '+f.policy;
  await wants({question:mixedOfficePolicy,operating:f.place});
  proof.mixedOfficePolicy=await route('evidence_needed','multiple_intents');
  await exact(mixedOfficePolicy);
  await restraint();
  await wait('#open-evidence-checklist');
  await key('#open-evidence-checklist');
  await wait(topicPicker);
  assert.deepEqual(await S(topicPicker+' option').evaluateAll(options=>options.map(o=>o.value)),['','policy_evidence','location_evidence'],
    'both bounded evidence topics must survive in established order');
  assert.equal(await S(check).count(),0);
  await noConcreteValues();

  for(const question of f.heldOut){
    await wants({question});
    proof.heldOut=await route('clarify','open_question');
    await exact(question);
    await noActions();
    assert.equal(await S('#typed-clear-confirmation[open]').count(),0,'an ordinary question triggered typed clear');
  }
  return proof;
}

async function journey(browser,language,viewport){
  const run=await openFixture(browser,viewport);
  const {page,context}=run;
  const d=controls(page,language), {S,wait,key,read,wants,route,exact,noActions,restraint,startChecklist,pickRole,f}=d;
  const observed={};
  try{
    await S('#language').selectOption(language);
    const spaced='  '+f.first+'  ';
    await wants({question:spaced,buyer:''});
    observed.firstBuyerMissing=await route('clarify','first_customer');
    await exact(spaced);
    await wait('#clarification-question');
    assert.equal(await S('#clarification-question:visible').count(),1);
    assert.equal(await read('buyer'),'','buyer not authored');
    assert(!(await S('#first-customer-practice').isVisible()));
    await S('#followup').fill(f.buyer);
    await key('#answer-clarification');
    observed.firstBuyerWithGroup=await route('ready','first_customer');
    await wait('#first-customer-practice');
    await exact(spaced);
    await wants({question:f.firstAlt});
    observed.firstSaleAlternative=await route('ready','first_customer');
    await exact(f.firstAlt);
    await verifyLayout(page,language);
    
    await wants({question:f.rate});
    observed.currentLocalRate=await route('evidence_needed','rate_evidence');
    await exact(f.rate);
    await wait('#clarification-question');
    assert.equal(await read('locality'),'');
    assert.equal(await read('selling-locality'),'');
    assert.equal(await read('operating-locality'),'');
    await restraint();
    await wants({question:f.rate,locality:f.place});
    await route('evidence_needed','rate_evidence');
    await exact(f.rate);
    assert(!(await S('#clarification-question').isVisible()),'a broad place can inform the route but not replace role');
    await startChecklist('rate_evidence');
    await pickRole('delivery');
    await wait('[data-evidence-view=missing]');
    await wait('[data-evidence-missing-role=delivery]');
    assert.equal(await S(check).count(),0,'generic locality was substituted for supplier delivery');
    assert(!(await S('#open-written-quote-review').isVisible()));
    await key('[data-evidence-action=leave-unknown]');
    await wait('[data-evidence-view=left_unknown]');
    assert.equal(await S(check).count(),0,'leaving role unknown was made into a finding');

    await wants({question:f.mix,selling:f.place});
    observed.currentRatePlusPricing=await route('evidence_needed','multiple_intents');
    await exact(f.mix);
    await wait('#clarification-question');
    await restraint();
    await startChecklist('rate_evidence');
    await pickRole('selling');
    await wait(check);
    assert.equal(await S(check).getAttribute('data-evidence-state'),'not_verified');
    assert.equal(await S(check+' [data-evidence-reference]').getAttribute('data-evidence-reference'),'dated_local_quote');
    assert(!(await S('#open-written-quote-review').isVisible()),'mixed evidence route enabled quote-only exercise');
    assert.equal(await S('#evidence-mount a[href]').count(),0);
    
    await wants({question:f.opt});
    observed.directOptOut=await route('ready','first_customer');
    await exact(f.opt);
    await wait('#first-customer-practice');
    assert(!(await S('#open-evidence-checklist').isVisible()),'explicit opt-out still exposed funding checklist');
    await wants({question:f.loan});
    observed.affirmativeFunding=await route('evidence_needed','funding_evidence');
    await exact(f.loan);
    await restraint();
    await startChecklist('funding_evidence');
    await wait(check);
    assert.equal(await S(check).getAttribute('data-evidence-state'),'not_verified');
    assert.equal(await S(check+' [data-evidence-reference]').getAttribute('data-evidence-reference'),'current_provider_terms_disclosure');
    assert.equal(await S(check+' [data-evidence-role]').count(),0,'funding approval or place inferred');
    await wants({question:f.conflict});
    observed.unresolvedFunding=await route('evidence_needed','multiple_intents');
    await exact(f.conflict);
    await restraint();

    // Before the narrow legacy-literal fix the standard Telugu word was
    // misrouted; keep it as a separate, native-script affirmative/opt-out gate.
    if(language==='te'){
      const standard='ఈ పనికి రుణం ఎలా దొరుకుతుంది?';
      await wants({question:standard});
      observed.standardTeluguLoanTerm=await route('evidence_needed','funding_evidence');
      await exact(standard);
      await restraint();
      const standardOptOut='రుణం వద్దు. '+f.first;
      await wants({question:standardOptOut});
      observed.standardTeluguOptOut=await route('ready','first_customer');
      await exact(standardOptOut);
      await wait('#first-customer-practice');
      assert(!(await S('#open-evidence-checklist').isVisible()));
    }
    for(const question of [f.ordinary,f.quoted,f.cancellationMention]){
      await wants({question});
      await route('clarify','open_question');
      await exact(question);
      await noActions();
    }
    const colloquialPlanningOffice=await exerciseColloquialPlanningOffice(d);
    await wants({question:d.privateQuestion()});
    await d.privateCleared();
    await key('#reset');
    assert.equal(await S('#typed-clear-confirmation[open]').count(),0,'the explicit Reset must not start typed confirmation');
    assert(!(await S('#response').isVisible()));
    assert.equal(await read('business'),'');
    assert.equal(await read('initial-question'),'');
    await noActions();
    colloquialPlanningOffice.ordinaryResetNoDialog=true;
    assert.equal(context.pages().length,1,'route silently opened a new tab');
    await verifyIsolation(run);
    return {language,...viewport,observed,colloquialPlanningOffice,
      integratedVernacularClues:true,integratedColloquialPlanningOffice:true,
      checks:['exact native question and unseen idea; first buyer asks for one missing group before planning',
        'true current-rate and mixed pricing preserve evidence abstention; no amount, guessed location or quote-only action',
        'whole-statement loan opt-out is distinct from affirmative or unresolved funding',
        'ordinary, quoted and cancellation-mention controls remain generic; synthetic identifier privacy stays first',
        'colloquial workflow and setup recommend optional planning only; office requires a designated operating role and remains unverified; held-out nonofficial requests and explicit Reset stay safe']};
  }finally{await context.close();}
}

async function omitClues(browser){
  const omitted='vernacular-clues.js';
  const area=omittedFixture(omitted);
  assert(!fs.existsSync(path.join(area,omitted)),'the omitted script is still physically present');
  const run=await openFixture(browser,{width:360,height:800},{target:area,omission:omitted});
  const baselineFallback=[],colloquialPlanningOfficeFallback=[];
  try{
    for(const lang of ['te','hi','en']){
      const d=controls(run.page,lang);
      await d.S('#language').selectOption(lang);
      await d.wants({question:d.f.anchor});
      const legacy=await d.route('ready','first_customer');
      await d.exact(d.f.anchor);
      await d.wait('#first-customer-practice');
      for(const [kind,question] of [['newFirstBuyer',d.f.first],['newLocalRate',d.f.rate]]){
        await d.wants({question});
        const fallback=await d.route('clarify','open_question');
        await d.exact(question);
        await d.noActions();
        baselineFallback.push({language:lang,legacy,kind,fallback});
      }
      const additional=[['workflow',d.f.workflow],['setup',d.f.setup]];
      if(lang!=='en')additional.push(['officialOffice',d.f.office]);
      for(const [kind,question] of additional){
        await d.wants({question});
        const fallback=await d.route('clarify','open_question');
        await d.exact(question);
        await d.noActions();
        colloquialPlanningOfficeFallback.push({language:lang,kind,fallback});
      }
      await d.wants({question:d.privateQuestion()});
      await d.privateCleared();
    }
    assert.deepEqual(run.missingAssets,[omitted],'exactly one known script is physically missing');
    await verifyIsolation(run);
    return {omitted,baselineFallback,colloquialPlanningOfficeFallback};
  }finally{await run.context.close();}
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const runs=[];
    for(const [language,width,height] of [['te',360,800],['te',1366,768],['hi',390,844],['en',1280,800]]){
      try{runs.push(await journey(browser,language,{width,height}));}
      catch(error){throw new Error(language+' '+width+'x'+height+': '+error.message);}
    }
    let omission;
    try{omission=await omitClues(browser);}
    catch(error){throw new Error('missing vernacular clues: '+error.message);}
    console.log(JSON.stringify({result:'passed',entry:'offline file',browser:'Chrome '+browser.version(),
      integratedVernacularClues:runs.every(r=>r.integratedVernacularClues),
      integratedColloquialPlanningOffice:runs.every(r=>r.integratedColloquialPlanningOffice),runs,
      failSoftVernacularOmissions:[omission.omitted],baselineFallback:omission.baselineFallback,
      colloquialPlanningOfficeFallback:omission.colloquialPlanningOfficeFallback}));
  }finally{await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
