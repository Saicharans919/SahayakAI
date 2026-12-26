// Release-only smoke test; runs a fresh offline browser and never touches a personal profile.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createRequire } = require('node:module');
const appRequire = createRequire(path.resolve(__dirname, '../../frontend/package.json'));
const { chromium } = appRequire('playwright');
const webRoot = path.resolve(process.argv[2]);
const file = pathToFileURL(path.join(webRoot, 'index.html')).href;
const runs = [
  {language:'te', width:1366, height:768},
  {language:'te', width:360, height:800},
  {language:'hi', width:390, height:844},
  {language:'en', width:1280, height:800},
];
async function run(browser, run) {
  const context = await browser.newContext({offline:true, viewport:{width:run.width,height:run.height},
    serviceWorkers:'block', permissions:[], acceptDownloads:true});
  try {
    // Deterministically test the no-installed-local-voice branch; not microphone capture.
    await context.addInitScript(()=>Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices:()=>[],cancel(){}}}));
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const errors=[], external=[], failed=[];
    context.on('request',r=>{if(/^https?:|^wss?:/i.test(r.url())) external.push('network');});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('requestfailed',r=>{if(r.url().startsWith('file:')) failed.push(r.url().split('/').pop());});
    await context.route(/^https?:/i,route=>route.abort());
    const control = key => page.locator('[data-do="'+key+'"]:visible').first();
    const click = key => control(key).click();
    const text = () => page.locator('main').innerText();
    const noOverflow = async () => assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1), 'horizontal overflow');
    async function navigate(id) {
      const mobile = page.locator('#mobilePage');
      if(await mobile.isVisible()) await mobile.selectOption(id); else await click('page:'+id);
    }
    async function options(){
      if(!await page.locator('#options').evaluate(e=>e.open)) await page.locator('#options > summary').click();
    }
    await page.goto(file); await page.locator('#lang').selectOption(run.language);
    const hasAdult=()=>page.evaluate(()=>performance.getEntriesByType('resource').some(e=>/\/(adult-data|adult|words)\.js(?:$|[?#])/.test(e.name)));
    assert.equal(await hasAdult(),false);
    await click('child'); await page.waitForURL(/lesson\.html/); assert.equal(await hasAdult(),false);
    await click('exit'); await page.waitForURL(/index\.html/); assert.equal(await hasAdult(),false); assert.equal(await page.locator('#lang').inputValue(),run.language);
    await page.locator('#lang').selectOption(run.language);
    await noOverflow(); await click('start'); await control('correct').waitFor(); assert.match(await text(),/₹4,000/);
    // Test an alternate synthetic balance in browser memory only; canonical disk fixture unchanged.
    const pro=await page.evaluate(()=>{const m=F.money,old=[m.total_paise,m.reserve_paise];try{m.total_paise=630000;m.reserve_paise=210000;render();return document.querySelector('article .row.em strong').textContent;}finally{[m.total_paise,m.reserve_paise]=old;render();}});
    assert.match(pro,/4,200/); await options(); await click('listen'); assert(await page.locator('article .notice').isVisible()); assert.equal(await page.locator('article .notice').innerText(),await page.evaluate(()=>local('audioUnavailable')));
    await click('correct'); assert.match(await text(),/₹3,000/); await click('baseline');
    await navigate('bill'); assert.match(await text(),/₹5,067/); await click('misread');
    assert.match(await text(),/₹10,417/); await page.locator('#pack').fill('150'); await click('recalc');
    assert.match(await text(),/₹9,067/); assert.match(await text(),/₹5,067/); await noOverflow();
    await click('cancel'); assert(await control('retry').isVisible()); assert(!await page.locator('#pack').count());
    await navigate('selling_location'); await click('samplePin'); await click('confirmPlace');
    assert.match(await text(),/500032/); await navigate('rehearsal');
    await page.locator('main details').filter({has:page.locator('time')}).first().locator(':scope > summary').click();
    assert.match(await text(),/2026-11-01/);
    await navigate('plan'); await options(); await click('privacy');
    assert.doesNotMatch(await text(),/₹\s*\d/);
    const wait = page.waitForEvent('download'); await click('download'); const download = await wait;
    const stream = await download.createReadStream(); const chunks=[]; for await(const b of stream) chunks.push(b);
    const exported=Buffer.concat(chunks).toString('utf8');
    assert(exported.length>90); assert.match(exported,/[A-Za-z]{3}/);
    assert.match(exported,run.language==='hi'?/[\u0900-\u097f]/:/[\u0c00-\u0c7f]/);
    assert.doesNotMatch(exported,/₹\s*\d/);
    await navigate('mixed'); await click('sport'); await options(); await click('remember');
    await page.reload(); await control('start').waitFor(); assert.equal(await hasAdult(),false);
    await click('resume'); await control('sport').waitFor();
    assert.equal(await page.locator('#lang').inputValue(),run.language);
    assert.doesNotMatch(await page.locator('aside .slip').innerText(),/\u20b9\s*\d/);
    await options(); await click('reset');
    await control('start').waitFor(); assert.equal(await hasAdult(),false); await click('resume'); assert(await control('start').isVisible()); assert.equal(await hasAdult(),false);
    await click('start'); await control('correct').waitFor(); await options(); await click('remember'); await click('child'); await page.waitForURL(/lesson\.html/);
    assert.equal(await hasAdult(),false); assert(!await page.locator('script[src*="adult"]').count());
    await click('choice:4500'); assert(await page.locator('main .callout').isVisible()); await noOverflow();
    await click('again'); assert(!await page.locator('main .callout').count());
    await click('exit'); await page.waitForURL(/index\.html/); await control('start').waitFor(); await click('resume'); assert.equal(await hasAdult(),false); assert(await control('start').isVisible());
    assert.deepEqual(errors,[]); assert.deepEqual(external,[]); assert.deepEqual(failed,[]);
  } finally { await context.close(); }
}
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});
  try {for(const r of runs){try{await run(browser,r);}catch(e){throw Error(r.language+' '+r.width+'x'+r.height+': '+e.message);}}
    console.log(JSON.stringify({result:'passed',browser:'Chrome '+browser.version(),runs,
      covered:['fresh offline file entry','sample reserve correction and explicit reset','quote mismatch, correction and cancellation',
        'postcode candidate and dated cached evidence','private bilingual text export','unrelated example and guest reset',
        'neutral entry without adult resources','opt-in reload and masked resume','adult-to-lesson memory clearance and locale-preserving exit','alternate balance calculation in browser memory','unavailable local speech fallback with stub','separate child entry and replay','no observed external request or page error']}));}
  finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
