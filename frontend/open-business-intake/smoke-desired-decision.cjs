'use strict';
// Optional in-project directory of a fresh copy of the intake entry.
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
const intake=fs.realpathSync(process.argv[2]||path.join(root,'frontend','open-business-intake'));
assert(inside(root,intake),'project-local candidate required');
const web=path.dirname(intake);
const allowed=new Set([
  ...['index.html','style.css','vernacular-clues.js','intake.js','operations.js','operations-view.js',
    'next-step.js','evidence-checklist.js','evidence-view.js','evidence-record.js','evidence-record-view.js',
    'first-order-close.js','first-order-close-view.js','typed-clear-intent.js','app.js'].map(x=>path.join(intake,x)),
  ...['index.html','style.css','app.js','view.js','test-plan.js','local-handover-numbers.js']
    .map(x=>path.join(web,'first-customer-practice',x)),
  path.join(web,'locale-readiness','local-numbers.js'),
]);
for(const file of allowed)assert.equal(fs.realpathSync(file),file,'linked asset refused');
const folder=(parent,name)=>{
  const dir=path.join(parent,name);
  fs.mkdirSync(dir,{recursive:true});
  assert.equal(fs.realpathSync(dir),dir);
  return dir;
};
const frontend=path.join(root,'frontend');
assert.equal(fs.realpathSync(frontend),frontend);
const pool=folder(folder(frontend,'test-results'),'desired-decision-smoke');
const scratch=fs.realpathSync(fs.mkdtempSync(path.join(pool,'isolated-')));
assert.equal(path.dirname(scratch),pool);
for(const k of ['TMP','TEMP','TMPDIR'])process.env[k]=scratch;
process.on('exit',()=>{
  if(fs.existsSync(scratch)&&fs.realpathSync(scratch)===scratch&&path.dirname(scratch)===pool&&path.basename(scratch).startsWith('isolated-'))
    fs.rmSync(scratch,{recursive:true,force:true});
});
const {chromium}=createRequire(path.join(frontend,'package.json'))('playwright');
const probes={
  te:{buyer:'నా నారు ట్రేలను మొదట ఎవరి దగ్గర చూపించాలి?',
    rate:'మా సంతలో ఈ రోజు పాలకూర కట్ట ఎంతకు దొరుకుతోంది?',area:'ఊహా చెరువు మార్కెట్'},
  hi:{buyer:'मैं अपना नमूना पहले किसे दिखाऊँ?',
    rate:'आज हमारे हाट में इस गट्ठर का क्या चल रहा है?',area:'काल्पनिक बरगद मंडी'},
  en:{buyer:'Who should I show the repair sample to first?',
    rate:'What’s one sample box fetching at the market today?',area:'Fictional Bay Market'},
};
const idea='Fictional portable display tray repair';
const values={buyer:'Fictional theatre crews',locality:'Fictional general sourcing market',
  'selling-locality':'Fictional West Handover','operating-locality':'Fictional East Workshop'};
const dest=pathToFileURL(path.join(web,'first-customer-practice','index.html')).href;
const source=pathToFileURL(path.join(intake,'index.html')).href;
async function exercise(browser,language,width,height){
  const c=await browser.newContext({offline:true,viewport:{width,height},permissions:[],acceptDownloads:false,serviceWorkers:'block'});
  const requests=[],errors=[];
  await c.route(/^https?:/i,r=>{requests.push('remote attempted');return r.abort();});
  c.on('request',r=>{if(!r.url().startsWith('file:')||!allowed.has(fileURLToPath(r.url())))requests.push('unexpected file');});
  c.on('requestfailed',()=>errors.push('candidate asset failure'));
  c.on('page',p=>{p.setDefaultTimeout(7000);p.on('pageerror',e=>errors.push(e.message));});
  await c.addInitScript(()=>{
    if(Object.hasOwn(window,'__clarificationSmoke'))return;
    window.__clarificationSmoke=[];
    const trap=name=>()=>{window.__clarificationSmoke.push(name);throw Error(name);};
    for(const name of ['localStorage','sessionStorage','indexedDB','caches','fetch','XMLHttpRequest','WebSocket'])
      Object.defineProperty(window,name,{configurable:true,get:trap(name)});
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,get:trap('sensor')});
    navigator.sendBeacon=trap('beacon');
  });
  const p=await c.newPage();
  const q=s=>p.locator(s);
  const key=async s=>{await q(s).focus();await q(s).press('Enter');};
  const fill=(s,v)=>q(s).fill(v);
  const sel=(s,v)=>q(s).selectOption(v);
  const visible=s=>q(s).waitFor({state:'visible'});
  const no=s=>q(s).count().then(x=>assert.equal(x,0,s));
  const hidden=async s=>assert.equal(await q(s).isVisible(),false,s);
  const role=async name=>{
    await sel('[data-evidence-field=role]',name);
    await key('[data-evidence-form=role] button[type=submit]');
  };
  const panel='#clarification-practice';
  const rate='#choose-clarification-rate';
  const buyer='#choose-clarification-buyer';
  const openBuyer='#open-clarification-buyer-practice';
  const sample='#open-written-quote-review';
  const check='[data-evidence-check]';
  const delivery='[data-evidence-field=delivery-area]';
  const {buyer:buyerQuestion,rate:rateQuestion,area}=probes[language];
  const checks=[];
  async function ask(text,useIdea=true){
    await key('#reset');await fill('#business',useIdea?idea:'');
    if((await q('#optional-details').getAttribute('open'))===null)await key('#optional-details > summary');
    for(const [id,value] of Object.entries(values))await fill('#'+id,value);
    await fill('#initial-question',text);
    await key('#ask-business');
  }
  async function unresolved(text){
    await visible('#response[data-state=clarify][data-intent=open_question]');
    assert.equal(await q('#question-readback').textContent(),text);
    await visible('#clarification-question');
    await visible('#followup');
    await visible('#skip-clarification');
  }
  try{
    await p.goto(source);await sel('#language',language);
    if(language==='te'&&width===360)await p.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    await ask(buyerQuestion);await unresolved(buyerQuestion);
    await visible(panel);await no(openBuyer);await no(check);
    await key(buyer);
    await visible(openBuyer);await unresolved(buyerQuestion);
    assert.equal(await q(buyer).getAttribute('aria-pressed'),'true');
    assert.equal(await q(openBuyer).getAttribute('href'),'../first-customer-practice/index.html#ui='+language);
    const opened=c.waitForEvent('page');
    await key(openBuyer);
    const tab=await opened;
    try{
      await tab.waitForURL(dest);
      const proof=await tab.evaluate(()=>({locale:document.documentElement.lang,opener:window.opener===null,
        referrer:document.referrer,query:location.search,fragment:location.hash,calls:window.__clarificationSmoke}));
      assert.deepEqual(proof,{locale:language,opener:true,referrer:'',query:'',fragment:'',calls:[]});
      assert.equal(await tab.locator('#idea').inputValue(),'');
      assert.equal(await tab.locator('#buyer').inputValue(),'');
      const text=await tab.locator('body').textContent();
      for(const prior of [idea,buyerQuestion,...Object.values(values)])assert.ok(!text.includes(prior));
    }finally{await tab.close();}
    checks.push('founder-selected buyer opens only the isolated, localized blank companion; question and clarification are unchanged');

    await ask(rateQuestion);await unresolved(rateQuestion);
    await visible(panel);await hidden('#evidence-handoff');
    await key(rate);
    await visible('[data-evidence-view=role]');
    await unresolved(rateQuestion);
    await role('delivery');
    await visible('[data-evidence-missing-role=delivery]');
    await no(check);
    await hidden(sample);
    await fill(delivery,area);await key(delivery);
    await visible(check+'[data-evidence-topic=rate_evidence][data-evidence-state=not_verified]');
    assert.equal(await q(check+' [data-evidence-role]').getAttribute('data-evidence-role'),'delivery');
    await hidden(sample);
    assert.ok(!(await q('#evidence-mount').textContent()).includes(area));
    await unresolved(rateQuestion);
    assert.equal(await q('#selling-locality').inputValue(),values['selling-locality']);
    assert.equal(await q('#operating-locality').inputValue(),values['operating-locality']);
    if(width===360)assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
    checks.push('founder-selected rate opens only an unverified reference; no derived price, written quote or borrowed delivery role');

    // A real edit invalidates selection and leaves no automatic resurrection.
    await fill('#followup','Fictional revision only');
    await hidden(panel);await no(check);
    await fill('#followup','');
    await hidden(panel);await no(check);
    await unresolved(rateQuestion);
    await key('#ask-business');await visible(panel);await no(check);
    await p.evaluate(()=>{document.getElementById('buyer').value='Script-only changed fictional buyer';});
    await q(rate).evaluate(button=>button.click());
    await no(check);assert.equal(await q(rate).getAttribute('aria-pressed'),'false');
    await ask(rateQuestion);await visible(panel);await key(rate);
    await visible('[data-evidence-view=role]');
    await key('#skip-clarification');await hidden(panel);await no(check);
    assert.equal(await q('#question-readback').textContent(),rateQuestion);
    const newText='What should I decide before I draw a paper sketch?';
    await fill('#followup',newText);await key('#ask-followup');
    await unresolved(newText);
    checks.push('edit/undo, changed form, resubmit and Skip revoke the prior choice while free text remains usable');

    for(const [text,match] of [
      ['What are the local prices and what should I charge?','multiple_intents'],
      ['What loan can I apply for?','funding_evidence'],
      ['Do I need a permit?','policy_evidence'],
      ['Is a medical diagnosis allowed?','regulated_evidence'],
      ['Can I make explosives?','safety'],
      ['My dummy contact is example@clarification.invalid','privacy'],
      ['How can I find my first customer?','first_customer'],
      ["I don't want a loan. How can I find my first customer?",'first_customer'],
      ['Who won the match?','open_question'],
    ]){
      await ask(text);
      assert.equal(await q('#response').getAttribute('data-intent'),match,text);
      await hidden(panel);
      await no(openBuyer);
      if(match==='privacy')assert.ok(!(await q('#response').textContent()).includes('example@clarification.invalid'));
    }
    await ask(buyerQuestion,false);await unresolved(buyerQuestion);await hidden(panel);
    await key('#reset');await hidden(panel);await no(check);
    assert.equal(c.pages().length,1);
    assert.deepEqual(await p.evaluate(()=>window.__clarificationSmoke),[]);
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
    checks.push('existing recognized, mixed, private, regulated, funding, unrelated and unsafe routes never get the optional chooser; no observed egress or storage');
    return {language,width,height,narrowTextPercent:language==='te'&&width===360?200:null,
      integratedClarificationChoices:true,checks};
  }finally{await c.close();}
}
(async()=>{
  const b=await chromium.launch({channel:'chrome',headless:true});
  try{
    const runs=[];
    for(const [lang,width,height] of [['te',360,800],['te',1366,768],['hi',390,844],['en',1280,800]]){
      try{runs.push(await exercise(b,lang,width,height));}
      catch(err){throw Error(lang+' '+width+'x'+height+': '+err.message);}
    }
    console.log(JSON.stringify({result:'passed',browser:'Chrome '+b.version(),entry:'offline file',
      integratedClarificationChoices:runs.every(r=>r.integratedClarificationChoices),runs}));
  }finally{await b.close();}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
