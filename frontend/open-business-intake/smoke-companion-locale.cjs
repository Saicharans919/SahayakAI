'use strict';
// Optional second path points at a fresh in-project intake extraction.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL,fileURLToPath}=require('node:url');
const {createRequire}=require('node:module');
const root=fs.realpathSync(process.cwd());
const contained=(parent,target)=>{
  const rel=path.relative(parent,target);
  return Boolean(rel)&&!path.isAbsolute(rel)&&!rel.split(path.sep).includes('..');
};
const intake=fs.realpathSync(process.argv[2]||path.join(root,'frontend','open-business-intake'));
assert(contained(root,intake),'project-local source or extraction required');
const web=path.dirname(intake);
const folders={
  [path.basename(intake)]:['index.html','style.css','vernacular-clues.js','intake.js','operations.js',
    'operations-view.js','next-step.js','evidence-checklist.js','evidence-view.js','evidence-record.js',
    'evidence-record-view.js','first-order-close.js','first-order-close-view.js','typed-clear-intent.js','app.js'],
  'business-cost-practice':['index.html','style.css','app.js','cost-handoff.js','cost-view.js'],
  'local-quote-preview':['index.html','style.css','app.js','quote.js'],
  'first-customer-practice':['index.html','style.css','app.js','view.js','test-plan.js','local-handover-numbers.js'],
  'locale-readiness':['local-numbers.js'],
};
const files=new Set(Object.entries(folders).flatMap(([name,list])=>list.map(file=>path.join(web,name,file))));
for(const file of files)assert.equal(fs.realpathSync(file),file,'linked source asset');
const mkdir=(dir,part)=>{
  const made=path.join(dir,part);
  fs.mkdirSync(made,{recursive:true});
  assert.equal(fs.realpathSync(made),made,'linked test-results folder');
  return made;
};
const frontend=path.join(root,'frontend');
assert.equal(fs.realpathSync(frontend),frontend);
const pool=mkdir(mkdir(frontend,'test-results'),'companion-ui-language-smoke');
const scratch=fs.realpathSync(fs.mkdtempSync(path.join(pool,'isolated-')));
assert.equal(path.dirname(scratch),pool);
for(const name of ['TMP','TEMP','TMPDIR'])process.env[name]=scratch;
process.on('exit',()=>{
  if(fs.existsSync(scratch)&&fs.realpathSync(scratch)===scratch&&path.dirname(scratch)===pool&&path.basename(scratch).startsWith('isolated-'))
    fs.rmSync(scratch,{recursive:true,force:true});
});
const {chromium}=createRequire(path.join(frontend,'package.json'))('playwright');
const ENTRY=pathToFileURL(path.join(intake,'index.html')).href;
const base=sibling=>pathToFileURL(path.join(web,sibling,'index.html')).href;
const companions=[
  ['cost-practice','business-cost-practice'],
  ['quote-practice','local-quote-preview'],
  ['first-customer-practice','first-customer-practice'],
];
const cases={
  te:{idea:'ఊహా చిన్న కేఫ్',cost:'ప్రారంభ ఖర్చు ఎంత?',first:'మొదటి కస్టమర్ ఎలా వస్తారు?'},
  hi:{idea:'काल्पनिक छोटा कैफ़े',cost:'शुरुआती खर्च कितना है?',first:'पहला ग्राहक कैसे मिलेगा?'},
  en:{idea:'Fictional café with quiet sketch tables',cost:'What are the setup costs?',first:'How can I get my first customer?'},
};
const coded='Synthetic boundary market plum';
const markers={buyer:'Fictional sketch groups ivy',locality:coded,'selling-locality':'Fictional selling lane anise','operating-locality':'Fictional operating hall cedar'};

async function context(browser,viewport){
  const c=await browser.newContext({offline:true,viewport,permissions:[],serviceWorkers:'block',acceptDownloads:false});
  const violations=[], errors=[];
  await c.route(/^https?:/i,r=>{violations.push('web request');return r.abort();});
  c.on('request',r=>{
    const url=r.url();
    if(!url.startsWith('file:')||!files.has(fileURLToPath(url)))violations.push('unexpected request');
  });
  c.on('requestfailed',()=>errors.push('asset request failed'));
  c.on('page',p=>{
    p.setDefaultTimeout(7000);
    p.on('pageerror',err=>errors.push(err.message));
  });
  await c.addInitScript(()=>{
    if (Object.hasOwn(window, '__localeSmoke')) return;
    const calls=[];
    Object.defineProperty(window,'__localeSmoke',{value:{calls,length:history.length}});
    const trap=k=>()=>{calls.push(k);throw Error(k);};
    for(const k of ['fetch','XMLHttpRequest','WebSocket','localStorage','sessionStorage','indexedDB','caches'])
      Object.defineProperty(window,k,{get:trap(k),configurable:true});
    Object.defineProperty(navigator,'mediaDevices',{get:trap('sensors'),configurable:true});
    navigator.sendBeacon=trap('beacon');
  });
  return {c,violations,errors};
}
async function verify(p,sibling,lang,rawURL=base(sibling)){
  await p.waitForLoadState('load');
  await p.waitForURL(rawURL);
  const state=await p.evaluate(()=>({
    lang:document.documentElement.lang, picker:document.getElementById('language').value,
    search:location.search, hash:location.hash, referrer:document.referrer, noOpener:window.opener===null,
    noState:history.state===null, priorLength:window.__localeSmoke.length, length:history.length,
    calls:window.__localeSmoke.calls,
  }));
  assert.equal(state.lang,lang);
  assert.equal(state.picker,lang);
  if(rawURL===base(sibling)){
    assert.equal(state.search,'');
    assert.equal(state.hash,'');
  }
  assert.equal(state.referrer,'');
  assert.equal(state.noOpener,true);
  assert.equal(state.noState,true);
  assert.equal(state.priorLength,state.length,'language launch added a history entry');
  assert.deepEqual(state.calls,[]);
  if(lang==='hi')assert.match(await p.locator('h1').innerText(),/\p{Script=Devanagari}/u);
  if(lang==='te')assert.match(await p.locator('h1').innerText(),/\p{Script=Telugu}/u);
  if(sibling==='business-cost-practice'){
    assert.equal(await p.locator('#business-idea').inputValue(),'');
    assert.equal(await p.locator('[data-cost-view=active]').count(),0);
  }else if(sibling==='first-customer-practice'){
    assert.equal(await p.locator('#idea').inputValue(),'');
    assert.equal(await p.locator('#sellingLocality').inputValue(),'');
    assert.equal(await p.locator('#outcome').isVisible(),false);
  }else{
    assert.equal(await p.locator('#price-a').inputValue(),'');
    assert.equal(await p.locator('#price-b').inputValue(),'');
  }
}
async function launches(browser,lang,width,height){
  const {c,violations,errors}=await context(browser,{width,height});
  try{
    const p=await c.newPage();
    await p.goto(ENTRY);
    const q=s=>p.locator(s);
    const key=async s=>{await q(s).focus();await q(s).press('Enter');};
    await q('#language').selectOption(lang);
    await q('#business').fill(cases[lang].idea);
    await key('#optional-details > summary');
    for(const [id,txt] of Object.entries(markers))await q('#'+id).fill(txt);
    await q('#initial-question').fill(cases[lang].cost);
    await key('#ask-business');
    const current=p.url();
    for(const [id,sibling] of companions){
      if(id==='quote-practice')await key('#quote-tools > summary');
      if(id==='first-customer-practice'){
        await q('#followup').fill(cases[lang].first);
        await key('#ask-followup');
      }
      const link=q('#'+id);
      await link.waitFor({state:'visible'});
      assert.equal(await link.getAttribute('href'),'../'+sibling+'/index.html#ui='+lang);
      assert.equal(await link.getAttribute('target'),'_blank');
      assert.deepEqual((await link.getAttribute('rel')).split(/\s+/u).sort(),['noopener','noreferrer']);
      const question=await q('#question-readback').textContent();
      const next=c.waitForEvent('page');
      await key('#'+id);
      const tab=await next;
      try{
        await verify(tab,sibling,lang);
        const authored=[cases[lang].idea,cases[lang].cost,cases[lang].first,question,...Object.values(markers)];
        const combined=await tab.evaluate(()=>[document.body.textContent,...[...document.querySelectorAll('input, textarea')].map(e=>e.value)].join('\n'));
        for(const text of authored)assert.ok(text&&!combined.includes(text),'founder data crossed the link');
        assert.equal(p.url(),current);
        assert.equal(await q('#question-readback').textContent(),question);
        assert.equal(await q('#business-readback').textContent(),cases[lang].idea);
        for(const [field,value] of Object.entries(markers))assert.equal(await q('#'+field).inputValue(),value);
        // A local change to the new tab cannot update the parent.
        await tab.locator('#language').selectOption(lang==='en'?'hi':'en');
        assert.equal(await q('#language').inputValue(),lang);
      }finally{await tab.close();}
    }
    assert.deepEqual(violations,[]);
    assert.deepEqual(errors,[]);
    return {language:lang,width,height,companionUiLanguage:true,
      checks:['keyboard launches all 3 exact siblings in the selected HTML language; no opener, referrer, query, history round trip or carried intake']};
  }finally{await c.close();}
}
async function directLoads(browser){
  const {c,violations,errors}=await context(browser,{width:390,height:844});
  const fixtureMarker='fictional-only-marker';
  const cases=[
    ['', 'te'],['#ui=te','te'],['#ui=hi','hi'],['#ui=en','en'],
    ['#ui=gu','te'],['#ui=%68i','te'],['#ui=HI','te'],['#ui=hi&ui=en','te'],
    ['#ui=hi&locality='+fixtureMarker,'te'],['?ui=hi','te'],['?locality='+fixtureMarker+'#ui=hi','te'],
    ['?#ui=en','te'],['#','te'],
  ];
  let tested=0;
  try{
    for(const [,sibling] of companions){
      for(const [suffix,lang] of cases){
        const p=await c.newPage();
        await p.goto(base(sibling)+suffix);
        await verify(p,sibling,lang);
        assert.ok(!(await p.locator('body').textContent()).includes(fixtureMarker));
        if(suffix==='#ui=hi'){
          await p.reload();
          await verify(p,sibling,'te');
        }
        await p.close();
        tested++;
      }
      const denied=await c.newPage();
      await denied.addInitScript(()=>{
        window.__replaceAttempts=0;
        history.replaceState=()=>{window.__replaceAttempts++;throw new Error('mock read-only history');};
      });
      const unclean=base(sibling)+'#ui=hi';
      await denied.goto(unclean);
      await verify(denied,sibling,'te',unclean);
      assert.equal(await denied.evaluate(()=>window.__replaceAttempts),1,'attempted a history retry or reload');
      await denied.close();

      const before=companions.find(([,other])=>other!==sibling)[1];
      const back=await c.newPage();
      await back.goto(base(before));
      await verify(back,before,'te');
      await back.goto(base(sibling)+'#ui=hi');
      await verify(back,sibling,'hi');
      await back.goBack();
      await verify(back,before,'te');
      await back.close();
    }
    assert.deepEqual(violations,[]);
    assert.deepEqual(errors,[]);
    return {directLoads:tested,reloadDefaults:3,forcedHistoryRefusals:3,normalBackReturns:3};
  }finally{await c.close();}
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const runs=[];
    for(const [lang,width,height] of [['te',360,800],['te',1366,768],['hi',390,844],['en',1280,800]]){
      try{runs.push(await launches(browser,lang,width,height));}
      catch(e){throw Error(lang+' '+width+'x'+height+': '+e.message);}
    }
    console.log(JSON.stringify({result:'passed',browser:'Chrome '+browser.version(),entry:'offline file',
      companionUiLanguage:runs.every(r=>r.companionUiLanguage),runs,...await directLoads(browser)}));
  }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});