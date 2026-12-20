'use strict';

// Run from the repository root. The optional argument is an in-repo,
// independently extracted first-customer-practice directory.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { createRequire } = require('node:module');
const root = fs.realpathSync(process.cwd());
const child = (parent, target) => {
  const rel = path.relative(parent, target);
  return !!rel && !path.isAbsolute(rel) && !rel.split(path.sep).includes('..');
};
const site = fs.realpathSync(process.argv[2] || path.join(root,'frontend','first-customer-practice'));
assert(child(root,site),'test only inside the project');
const pageAssets = ['index.html','style.css','test-plan.js','view.js','local-handover-numbers.js','app.js'];
const shared = 'local-numbers.js';
const names = {adapter:'local-handover-numbers.js',shared};
const at = (area, name) => name === shared
  ? path.join(area,'..','locale-readiness',name) : path.join(area,name);
const allFiles = [...pageAssets,shared];
for (const name of allFiles) {
  const asset = at(site,name);
  assert(child(root,asset) && fs.realpathSync(asset) === asset,'asset escaped candidate: ' + name);
}
function folder(parent, name) {
  const p = path.join(parent,name);
  fs.mkdirSync(p,{recursive:true});
  assert.equal(fs.realpathSync(p),p,'linked scratch component: ' + name);
  return p;
}
const frontend = path.join(root,'frontend');
assert.equal(fs.realpathSync(frontend),frontend);
const pool = folder(folder(frontend,'test-results'),'handover-numbers-smoke');
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(pool,'isolated-')));
assert.equal(path.dirname(scratch),pool);
for (const key of ['TMP','TEMP','TMPDIR']) process.env[key]=scratch;
process.on('exit',()=>{
  if (fs.existsSync(scratch) && fs.realpathSync(scratch)===scratch &&
      path.dirname(scratch)===pool && path.basename(scratch).startsWith('isolated-'))
    fs.rmSync(scratch,{recursive:true,force:true});
});
const { chromium } = createRequire(path.join(frontend,'package.json'))('playwright');
const narrow = {width:360,height:800};
const scripts = {te:'telugu',hi:'devanagari',en:'latin'};
const digits = {te:'౦౧౨౩౪౫౬౭౮౯',hi:'०१२३४५६७८९',en:'0123456789'};
const spell = (value,lang) => value.replace(/[0-9]/g,d=>digits[lang][Number(d)]);

async function open(browser,viewport,area=site,omitted=null) {
  const c = await browser.newContext({offline:true,viewport,permissions:[],serviceWorkers:'block',acceptDownloads:false});
  const outbound=[], crashes=[], missing=[];
  const expected = new Set(allFiles.map(name=>at(area,name)));
  await c.route(/^https?:/i, req=>{outbound.push('web request');return req.abort();});
  await c.addInitScript(()=>{
    const calls = [];
    Object.defineProperty(window,'__numberSmokeCalls',{value:calls});
    const trap = key => () => {calls.push(key);throw Error('unexpected ' + key);};
    for (const key of ['localStorage','sessionStorage','indexedDB','caches','fetch','XMLHttpRequest','WebSocket'])
      Object.defineProperty(window,key,{configurable:true,get:trap(key)});
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,get:trap('sensor')});
    navigator.sendBeacon=trap('beacon');
  });
  const p=await c.newPage();
  p.setDefaultTimeout(5000);
  p.on('request',req=>{
    const url=req.url();
    if (!url.startsWith('file:') || !expected.has(fileURLToPath(url))) outbound.push('non-candidate request');
  });
  p.on('requestfailed',req=>{
    if (req.url().startsWith('file:') && omitted && fileURLToPath(req.url())===at(area,omitted)) missing.push(omitted);
    else crashes.push('unexpected failed request');
  });
  p.on('pageerror',err=>crashes.push(err.message));
  await p.goto(pathToFileURL(at(area,'index.html')).href);
  return {p,c,outbound,crashes,missing};
}
const noLeaks = async run => {
  assert.deepEqual(await run.p.evaluate(()=>window.__numberSmokeCalls),[]);
  assert.deepEqual(run.outbound,[]);
  assert.deepEqual(run.crashes,[]);
};
function ui(p) {
  const q=s=>p.locator(s);
  const key=async (s,k='Enter')=>{await q(s).focus();await q(s).press(k);};
  const select=(s,v)=>q(s).selectOption(v);
  const fill=(s,v)=>q(s).fill(v);
  const compare=()=>key('#compare');
  const example=()=>key('#load-example');
  const edit=()=>key('#edit-comparison');
  const terms=slot=>q('[data-term="'+slot+'"]');
  const visible=s=>q(s).waitFor({state:'visible'});
  const hidden=async s=>assert.equal(await q(s).isVisible(),false);
  const values=async (a,b)=>{
    assert.equal(await q('#option-a').inputValue(),a);
    assert.equal(await q('#option-b').inputValue(),b);
  };
  const canonical=async (a,b,usual)=>{
    await visible('#comparison');
    assert.equal(await terms('a').textContent(),a);
    assert.equal(await terms('b').textContent(),b);
    assert.equal(await terms('usual').textContent(),usual);
  };
  const invalid=async (slot,otherOkay=true)=>{
    await visible('#option-'+slot+'-error');
    await hidden('#outcome');
    const field=q('#option-'+slot);
    assert.equal(await field.getAttribute('aria-invalid'),'true');
    assert.match(await field.getAttribute('aria-describedby'),new RegExp('\\boption-'+slot+'-error\\b'));
    if(otherOkay) assert.equal(await q('#option-'+(slot==='a'?'b':'a')).getAttribute('aria-invalid'),null);
    assert.equal(await p.evaluate(()=>document.activeElement.id),'option-'+slot);
  };
  return {q,key,select,fill,compare,example,edit,visible,hidden,values,canonical,invalid};
}
async function journey(browser,language,viewport) {
  const run=await open(browser,viewport), {p,c}=run, u=ui(p), checks=[];
  const {q,key,select,fill,compare,example,edit,visible,hidden,values,canonical,invalid}=u;
  try {
    await select('#language',language);
    await example();
    await visible('#option-format[data-numeric-mode=local]');
    const usual=await q('#usualWay').inputValue();
    const a=spell('17:00',language), b=spell('18:30',language);
    await fill('#option-a',a);
    await fill('#option-b',b);
    await compare();
    await canonical('17:00','18:30',usual);
    const other=language==='hi'?'te':'hi';
    await select('#language',other);
    await canonical('17:00','18:30',usual);
    await edit();await values(a,b);await compare();await canonical('17:00','18:30',usual);
    await select('#language',language);
    await edit();
    checks.push('typed locale digits reach canonical time, and locale switches keep committed canonical values and the exact raw input');

    const mixed=language==='en'?'18:౩0':('18:'+spell('30',language));
    await fill('#option-b',mixed);
    await compare();await invalid('b');await values(a,mixed);
    if(language!=='en') assert.notEqual(await q('#option-b-error').textContent(),await q('#option-format').textContent());
    const foreign=spell('18:45',other);
    await fill('#option-b',foreign);await compare();await invalid('b');
    await select('#language',other);
    await compare();await invalid('b');await values(a,foreign);
    await q('#option-b').dispatchEvent('input');
    await compare();await invalid('b');await values(a,foreign);
    await fill('#option-b',spell('18:46',other));
    await compare();await canonical('17:00','18:46',usual);
    checks.push('mixed or unselected digits rejected with field focus; language flip into that script and empty input events do not release a hold');

    await select('#language',language);
    await edit();await select('#variable','quantity');await values('','');
    await fill('#option-a',spell('003',language));
    await fill('#option-b','');
    await compare();await visible('#outcome[data-decision=unknown]');await hidden('#comparison');
    assert.equal(await q('#option-b').getAttribute('aria-invalid'),null);
    await edit();
    await fill('#option-b',spell('0',language));
    await compare();await invalid('b');
    await fill('#option-b',spell('1000',language));
    await compare();await invalid('b');
    await fill('#option-b',spell('999',language));
    await compare();await canonical('3','999',usual);
    checks.push('quantity one to 999, native leading zeros canonicalized, blank is unknown and explicit zero/over-limit are invalid');

    await edit();await key('#back-to-context');
    await fill('#usualWay','Their usual place ३');
    await key('#continue-context');
    await select('#variable','handover');await hidden('#option-format');
    await fill('#option-a','Fictional shelf ౧');
    await fill('#option-b','Fictional mat २');
    if ((await q('#fit-details').getAttribute('open'))===null) await key('#fit-details > summary');
    await select('#a-buyer','mismatch');await select('#a-capacity','fits');
    await select('#b-buyer','fits');await select('#b-capacity','fits');
    await q('#repairable').check();
    await compare();await canonical('Fictional shelf ౧','Fictional mat २','Their usual place ३');
    await key('[data-practice-action=b]');await visible('#outcome[data-decision=revise]');
    await key('[data-practice-action=missed_handover]');await visible('#outcome[data-decision=revise]');
    await key('[data-practice-action=roleplay]');await visible('#outcome[data-decision=practise]');
    await key('[data-practice-action=compare_again]');
    await key('[data-practice-action=usual]');await visible('#outcome[data-decision=pause]');
    assert.equal(await q('a[href]').count(),0);
    checks.push('preserves authored handover and baseline text without conversion, fit and follow-up constraints, no-spend fallback, and usual-choice pause');

    const zoom=language==='te' && viewport.width===360?200:null;
    if(zoom) await p.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    const size=await p.evaluate(()=>({max:innerWidth,width:document.documentElement.scrollWidth,
      tiny:[...document.querySelectorAll('button,input,select,textarea')].filter(n=>n.getClientRects().length&&n.getBoundingClientRect().height<47.5).length}));
    assert.ok(size.width<=size.max+1,'horizontal overflow');
    assert.equal(size.tiny,0,'short interactive control');
    await key('#stop');await visible('#idea');await values('','');
    await p.reload();assert.equal(await q('#idea').inputValue(),'');
    await noLeaks(run);
    assert.deepEqual(run.missing,[]);
    checks.push('narrow layout, keyboard, clear/reload and no observed egress, storage or sensor call');
    return {language,...viewport,narrowTextPercent:zoom,testedDigitScript:scripts[language],checks,integratedHandoverLocalNumbers:true};
  } finally {await c.close();}
}
async function fallback(browser,omitted) {
  const dest=folder(scratch,'without-'+omitted);
  const area=folder(dest,'first-customer-practice');
  folder(dest,'locale-readiness');
  for(const name of allFiles) if(name!==omitted) fs.copyFileSync(at(site,name),at(area,name),fs.constants.COPYFILE_EXCL);
  const run=await open(browser,narrow,area,omitted), {c,p}=run, u=ui(p);
  const {q,key,fill,compare,example,edit,visible,canonical,invalid}=u;
  try{
    await example();await visible('#option-format[data-numeric-mode=ascii]');
    assert.match(await q('#option-format').textContent(),/0–9/);
    const usual=await q('#usualWay').inputValue();
    await compare();await canonical('17:00','18:30',usual);
    await edit();await fill('#option-a','౧౭:౦౦');await compare();await invalid('a');
    await key('#stop');await visible('#idea');
    await noLeaks(run);
    assert.deepEqual(run.missing,[omitted],'must actually omit exactly the requested optional script');
    return omitted;
  }finally{await c.close();}
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const runs=[];
    for(const [lang,width,height] of [['te',360,800],['te',1366,768],['hi',390,844],['en',1280,800]]){
      try{runs.push(await journey(browser,lang,{width,height}));}
      catch(err){throw Error(lang+' '+width+'x'+height+': '+err.message);}
    }
    const failSoftHandoverNumberOmissions=[];
    for(const omitted of Object.values(names)) failSoftHandoverNumberOmissions.push(await fallback(browser,omitted));
    console.log(JSON.stringify({result:'passed',browser:'Chrome '+browser.version(),entry:'offline file',
      integratedHandoverLocalNumbers:runs.every(r=>r.integratedHandoverLocalNumbers),runs,failSoftHandoverNumberOmissions}));
  }finally{await browser.close();}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
