'use strict';
// Optional argument is the freshly extracted intake directory, inside this repo.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL,fileURLToPath}=require('node:url');
const {createRequire}=require('node:module');
const root=fs.realpathSync(process.cwd());
const inside=(parent,target)=>{
  const rel=path.relative(parent,target);
  return Boolean(rel)&&!path.isAbsolute(rel)&&!rel.split(path.sep).includes('..');
};
const site=fs.realpathSync(process.argv[2]||path.join(root,'frontend','open-business-intake'));
assert(inside(root,site),'project-local source or extraction required');
const names=['index.html','style.css','vernacular-clues.js','intake.js','operations.js','operations-view.js',
  'next-step.js','evidence-checklist.js','evidence-view.js','evidence-record.js','evidence-record-view.js',
  'first-order-close.js','first-order-close-view.js','typed-clear-intent.js','app.js'];
const accepted=new Set(names.map(name=>path.join(site,name)));
for(const target of accepted)assert.equal(fs.realpathSync(target),target,'linked file asset refused');
const folder=(parent,name)=>{
  const directory=path.join(parent,name);
  fs.mkdirSync(directory,{recursive:true});
  assert.equal(fs.realpathSync(directory),directory,'linked scratch refused');
  return directory;
};
const frontend=path.join(root,'frontend');
assert.equal(fs.realpathSync(frontend),frontend);
const pool=folder(folder(frontend,'test-results'),'delivery-evidence-smoke');
const temp=fs.realpathSync(fs.mkdtempSync(path.join(pool,'isolated-')));
assert.equal(path.dirname(temp),pool);
for(const key of ['TMP','TEMP','TMPDIR'])process.env[key]=temp;
process.on('exit',()=>{
  if(fs.existsSync(temp)&&fs.realpathSync(temp)===temp&&path.dirname(temp)===pool&&path.basename(temp).startsWith('isolated-'))
    fs.rmSync(temp,{recursive:true,force:true});
});
const {chromium}=createRequire(path.join(frontend,'package.json'))('playwright');
const fixtures={
  te:{chosen:'నమూనా వేప మార్కెట్',other:'ఊహా చెరువు బజారు'},
  hi:{chosen:'काल्पनिक बरगद मंडी',other:'नमूना तालाब बाज़ार'},
  en:{chosen:'Fictional Banyan Market',other:'Fictional Lake Market'},
};
const entry=pathToFileURL(path.join(site,'index.html')).href;
async function run(browser,language,width,height){
  const mobile=language==='te'&&width===360;
  const context=await browser.newContext({
    offline:true,viewport:{width,height},permissions:[],serviceWorkers:'block',acceptDownloads:false,
    isMobile:mobile,hasTouch:mobile,
  });
  const requests=[],errors=[];
  await context.route(/^https?:/i,route=>{requests.push('web request');return route.abort();});
  await context.addInitScript(()=>{
    window.__deliverySmoke=[];
    const trap=key=>()=>{window.__deliverySmoke.push(key);throw Error(key);};
    for(const key of ['localStorage','sessionStorage','indexedDB','caches','fetch','XMLHttpRequest','WebSocket'])
      Object.defineProperty(window,key,{configurable:true,get:trap(key)});
    Object.defineProperty(navigator,'mediaDevices',{get:trap('sensor'),configurable:true});
    navigator.sendBeacon=trap('beacon');
  });
  const p=await context.newPage();
  p.setDefaultTimeout(5000);
  p.on('request',r=>{if(!r.url().startsWith('file:')||!accepted.has(fileURLToPath(r.url())))requests.push('file outside allowlist');});
  p.on('requestfailed',()=>errors.push('failed file'));
  p.on('pageerror',err=>errors.push(err.message));
  const q=s=>p.locator(s);
  const visible=s=>q(s).waitFor({state:'visible'});
  const no=s=>q(s).count().then(count=>assert.equal(count,0,s));
  const fill=(s,v)=>q(s).fill(v);
  const sel=(s,v)=>q(s).selectOption(v);
  const key=async s=>{await q(s).focus();await q(s).press('Enter');};
  const role=(name)=>sel('[data-evidence-field=role]',name).then(()=>key('[data-evidence-form=role] button[type=submit]'));
  const topic=(name)=>sel('[data-evidence-field=topic]',name).then(()=>key('[data-evidence-form=topic] button[type=submit]'));
  const action=name=>key('[data-evidence-action="'+name+'"]');
  const input='[data-evidence-field=delivery-area]';
  const check='[data-evidence-check]';
  const choice='[data-evidence-missing-role=delivery]';
  const ready=async expected=>{
    await visible(check+'[data-evidence-topic=rate_evidence][data-evidence-state=not_verified]');
    assert.equal(await q(check+' [data-evidence-reference]').getAttribute('data-evidence-reference'),'dated_local_quote');
    assert.equal(await q(check+' [data-evidence-role]').getAttribute('data-evidence-role'),expected);
    await no(input);
  };
  const notRetained=async (value,outer=false)=>{
    const remains=await p.evaluate(({value,outer})=>{
      const node=outer?document.body:document.getElementById('evidence-mount');
      return node.textContent.includes(value)||[...node.querySelectorAll('input,textarea')].some(e=>e.value.includes(value));
    },{value,outer});
    assert.equal(remains,false,'submitted text retained or echoed');
  };
  const start=async text=>{
    await fill('#business','Fictional map display sets');
    if((await q('#optional-details').getAttribute('open'))===null)await key('#optional-details > summary');
    await fill('#buyer','Fictional display crews');
    await fill('#locality','Fictional broader sourcing district');
    await fill('#selling-locality','Fictional West Market');
    await fill('#operating-locality','Fictional East Workshop');
    await fill('#initial-question',text);
    await key('#ask-business');
    await key('#open-evidence-checklist');
  };
  const fontCheck=async()=>{
    const shape=await p.evaluate(()=>({viewport:document.documentElement.clientWidth,width:document.documentElement.scrollWidth,
      tiny:[...document.querySelectorAll('#evidence-mount input,#evidence-mount select,#evidence-mount button')]
        .filter(e=>e.getClientRects().length&&e.getBoundingClientRect().height<47.5).length}));
    assert(shape.width<=shape.viewport+1,'horizontal overflow at delivery field');
    assert.equal(shape.tiny,0);
  };
  const {chosen,other}=fixtures[language], checks=[];
  try{
    await p.goto(entry);
    await sel('#language',language);
    if(mobile)await p.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    await start('What are current local prices?');
    const prior=await q('#question-readback').textContent();
    await no(input);
    await topic('rate_evidence');await no(input);
    await role('delivery');await visible(choice);await visible(input);await no(check);
    assert.equal(await q(input).inputValue(),'');
    assert.equal(await q(input).getAttribute('inputmode'),'text');
    assert.equal(await q(input).getAttribute('enterkeyhint'),'done');
    assert.match(await q(input).getAttribute('aria-describedby'),/evidence-delivery-help/);
    await fontCheck();
    checks.push('delivery stays distinct from entered selling, operating and sourcing areas; appears only after an explicit rate and Delivery choice');

    for(const bad of ['Fictional Orchard Apartments','0000 0000 0000','person@example.invalid']){
      await fill(input,bad);
      await key(input);
      await visible('#evidence-delivery-error');
      assert.equal(await q(input).inputValue(),'');
      assert.equal(await q(input).getAttribute('aria-invalid'),'true');
      assert.equal(await p.evaluate(()=>document.activeElement.dataset.evidenceField),'delivery-area');
      await no(check);
      await notRetained(bad,true);
    }
    await fill(input,chosen);await key(input);await ready('delivery');
    await notRetained(chosen,true);
    assert.equal(await q('#question-readback').textContent(),prior);
    assert.equal(await q('#selling-locality').inputValue(),'Fictional West Market');
    assert.equal(await q('#operating-locality').inputValue(),'Fictional East Workshop');
    assert.equal(await q('#locality').inputValue(),'Fictional broader sourcing district');
    if(language==='en')assert.match(await q(check).innerText(),/supplied a delivery area.*not been verified/);
    checks.push('obvious addresses/identifier/email are rejected without echo; accepted fictional broad locality is acknowledged, not echoed or verified');

    await key('#open-written-quote-review');
    assert.equal(await q('[data-written-quote-field=fixtureId]').inputValue(),'');
    assert.equal(await q('[data-written-quote-field=destinationId]').inputValue(),'sample_delivery');
    assert.equal(await q('[data-written-quote-field=destinationRole]').inputValue(),'delivery');
    await sel('[data-written-quote-field=fixtureId]','written_sample_a');
    await key('[data-written-quote-action=review]');
    await visible('[data-written-quote-completeness=complete]');
    await notRetained(chosen,true);
    await action('edit-delivery');await visible(choice);
    assert.equal(await q(input).inputValue(),'');
    await no(check);await no('[data-written-quote-view]');
    assert.equal(await q('#open-written-quote-review').isVisible(),false);
    await fill(input,other);
    await key(input);await ready('delivery');
    await notRetained(other,true);
    checks.push('independent quote fixture never receives area; Edit revokes its predecessor and its open written review before re-entry');

    await action('change-role');
    await visible('[data-evidence-view=role]');await no(input);await no(check);
    await role('operating');await ready('operating');
    await action('change-role');await role('delivery');await visible(input);
    assert.equal(await q(input).inputValue(),'','old delivery scope must not reappear');
    await action('leave-unknown');await visible('[data-evidence-view=left_unknown]');await no(check);await no(input);
    await action('add-delivery');await visible(input);
    assert.equal(await q(input).inputValue(),'');
    checks.push('changing role retains the selected rate topic; leaving unknown or returning to Delivery never revives an old area');

    await key('#reset');
    await start('Do I need a permit?');await topic('policy_evidence');
    const roles=await q('[data-evidence-field=role] option').evaluateAll(options=>options.map(o=>o.value));
    assert.deepEqual(roles,['','selling','operating']);
    await role('selling');await no(input);
    await key('#reset');await no(input);await no('[data-evidence-view]');
    assert.equal(context.pages().length,1);
    await fontCheck();
    assert.deepEqual(await p.evaluate(()=>window.__deliverySmoke),[]);
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
    checks.push('policy/clear do not offer this entry; narrow keyboard and no observed external requests, storage, sensors or companion data transfer');
    return {language,width,height,mobileKeyboardHint:mobile,narrowTextPercent:mobile?200:null,checks,integratedDeliveryArea:true};
  }finally{await context.close();}
}
(async()=>{
  const b=await chromium.launch({channel:'chrome',headless:true});
  try{
    const runs=[];
    for(const [lang,width,height] of [['te',360,800],['te',1366,768],['hi',390,844],['en',1280,800]]){
      try{runs.push(await run(b,lang,width,height));}
      catch(e){throw Error(lang+' '+width+'x'+height+': '+e.message);}
    }
    console.log(JSON.stringify({result:'passed',browser:'Chrome '+b.version(),entry:'offline file',
      integratedDeliveryArea:runs.every(r=>r.integratedDeliveryArea),runs}));
  }finally{await b.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
