'use strict';

// Actual offline browser intake; optional separate in-project intake directory.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL,fileURLToPath}=require('node:url');
const {createRequire}=require('node:module');
const root=fs.realpathSync(process.cwd());
const contained=(p,target)=>{
  const r=path.relative(p,target);
  return !!r&&!path.isAbsolute(r)&&!r.split(path.sep).includes('..');
};
const area=fs.realpathSync(process.argv[2]||path.join(root,'frontend','open-business-intake'));
assert(contained(root,area),'source outside project refused');
const optional='typed-clear-intent.js';
const assets=['index.html','style.css','vernacular-clues.js','intake.js','operations.js','operations-view.js',
  'next-step.js','evidence-checklist.js','evidence-view.js','evidence-record.js','evidence-record-view.js',
  'first-order-close.js','first-order-close-view.js',optional,'app.js'];
for(const asset of assets){
  const file=path.join(area,asset);
  assert.equal(fs.realpathSync(file),file,'linked source asset');
}
const make=(parent,name)=>{
  const dir=path.join(parent,name);
  fs.mkdirSync(dir,{recursive:true});
  assert.equal(fs.realpathSync(dir),dir,'linked scratch component');
  return dir;
};
const frontend=path.join(root,'frontend');
assert.equal(fs.realpathSync(frontend),frontend);
const pool=make(make(frontend,'test-results'),'typed-clear-smoke');
const temp=fs.realpathSync(fs.mkdtempSync(path.join(pool,'isolated-')));
assert.equal(path.dirname(temp),pool);
for(const k of ['TMP','TEMP','TMPDIR'])process.env[k]=temp;
process.on('exit',()=>{
  if(fs.existsSync(temp)&&fs.realpathSync(temp)===temp&&path.dirname(temp)===pool&&path.basename(temp).startsWith('isolated-'))
    fs.rmSync(temp,{recursive:true,force:true});
});
const {chromium}=createRequire(path.join(frontend,'package.json'))('playwright');
const commands={en:'Please clear this practice.',te:'నేను రాసింది తీసేయండి.',hi:'मैंने जो लिखा है उसे मिटा दीजिए।'};
const client='Fictional travelling diagram rentals';
const question='How should I plan the operations?';
const buyer='Fictional touring rehearsal crews';

async function launch(browser,viewport,site=area,omit=false){
  const c=await browser.newContext({offline:true,viewport,permissions:[],serviceWorkers:'block',acceptDownloads:false});
  const expected=new Set(assets.map(n=>path.join(site,n))), requests=[], errors=[], failures=[];
  await c.route(/^https?:/i,r=>{requests.push('remote attempted');return r.abort();});
  await c.addInitScript(()=>{
    window.__clearSmoke=[];
    const deny=k=>()=>{window.__clearSmoke.push(k);throw Error(k);};
    for(const k of ['fetch','XMLHttpRequest','WebSocket','localStorage','sessionStorage','indexedDB','caches'])
      Object.defineProperty(window,k,{configurable:true,get:deny(k)});
    Object.defineProperty(navigator,'mediaDevices',{get:deny('sensors')});
    navigator.sendBeacon=deny('beacon');
  });
  const p=await c.newPage();
  p.setDefaultTimeout(5000);
  p.on('request',r=>{if(!r.url().startsWith('file:')||!expected.has(fileURLToPath(r.url())))requests.push('unexpected resource');});
  p.on('requestfailed',r=>{
    if(omit && r.url().startsWith('file:') && fileURLToPath(r.url())===path.join(site,optional)) failures.push(optional);
    else errors.push('unexpected failed resource');
  });
  p.on('pageerror',err=>errors.push(err.message));
  await p.goto(pathToFileURL(path.join(site,'index.html')).href);
  return {c,p,requests,errors,failures};
}
const quiet=async(run,missing=[])=>{
  assert.deepEqual(await run.p.evaluate(()=>window.__clearSmoke),[]);
  assert.deepEqual(run.requests,[]);
  assert.deepEqual(run.errors,[]);
  assert.deepEqual(run.failures,missing);
};
function ui(p){
  const q=s=>p.locator(s);
  const key=async(s,k='Enter')=>{await q(s).focus();await q(s).press(k);};
  const fill=(s,v)=>q(s).fill(v);
  const sel=(s,v)=>q(s).selectOption(v);
  const visible=s=>q(s).waitFor({state:'visible'});
  const hidden=async s=>assert.equal(await q(s).isVisible(),false,s);
  const op=s=>'[data-first-order-field="'+s+'"]';
  const button=s=>'[data-first-order-action="'+s+'"]';
  const field=s=>q(op(s));
  const focus=async id=>assert.equal(await p.evaluate(()=>document.activeElement?.id),id);
  const dial='#typed-clear-confirmation', keep='#keep-typed-clear', clear='#confirm-typed-clear';
  const pending=async()=>{await visible(dial+'[open]');await focus('keep-typed-clear');};
  const start=async (text=question)=>{
    await fill('#business',client);
    if((await q('#optional-details').getAttribute('open'))===null)await key('#optional-details > summary');
    await fill('#buyer',buyer);
    await fill('#selling-locality','Fictional west rehearsal hall');
    await fill('#operating-locality','Fictional east demonstration room');
    await fill('#initial-question',text);
    await key('#ask-business');
  };
  const beginOps=async()=>{
    await key('#open-operations');await key('#open-first-order-close');
    await sel(op('sample'),'sample_order');await key(button('use'));
    await sel(op('handover'),'fulfilled');await sel(op('split'),'split_valid');
    await sel(op('count'),'count_short');await key(button('review'));
    assert.equal(await q('[data-first-order-amount=difference]').textContent(),'−₹5');
  };
  const ask=async(text)=>{await fill('#followup',text);await key('#ask-followup');};
  const getReference=async()=>{
    await key('#open-evidence-checklist');
    for(const [field,value] of [['topic','rate_evidence'],['role','selling']]){
      await sel('[data-evidence-field="'+field+'"]',value);
      await key('[data-evidence-form="'+field+'"] button[type=submit]');
    }
    await key('#open-written-quote-review');
    await sel('[data-written-quote-field=fixtureId]','written_sample_b');
    await key('[data-written-quote-action=review]');
    await visible('[data-written-quote-result=not_verified]:not([hidden])');
  };
  const activeOrder=async()=>{
    await visible('#first-order-close-panel');
    assert.equal(await field('count').inputValue(),'count_short');
    assert.equal(await q('[data-first-order-amount=difference]').textContent(),'−₹5');
  };
  const activeQuote=async()=>{
    await visible('#written-quote-review-panel');
    assert.equal(await q('[data-written-quote-field=fixtureId]').inputValue(),'written_sample_b');
    assert.equal(await q('[data-written-quote-fee=transport]').getAttribute('data-fee-state'),'unknown');
  };
  return {p,q,key,fill,sel,visible,hidden,focus,dial,keep,clear,pending,start,beginOps,ask,getReference,activeOrder,activeQuote};
}

async function exercise(browser,lang,width,height){
  const run=await launch(browser,{width,height}), u=ui(run.p);
  const {p,q,key,fill,sel,visible,hidden,focus,dial,keep,clear,pending,start,beginOps,ask,getReference,activeOrder,activeQuote}=u;
  const checks=[], zoom=lang==='te'&&width===360?200:null;
  try{
    await sel('#language',lang);
    if(zoom)await p.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    await start();
    await visible('#response[data-state=ready]');
    const activeQuestion=await q('#question-readback').textContent();
    await beginOps();
    await fill('#initial-question','');
    await q('#initial-question').pressSequentially(commands[lang]);
    assert.equal(await q('#response').evaluate(e=>e.inert),true);
    await hidden('#response');await hidden('#operations-mount');await hidden(dial);
    assert.equal(await q('[data-first-order-amount=difference]').textContent(),'−₹5');
    await key('#ask-business');await pending();
    assert.equal(await q('#initial-question').inputValue(),question);
    assert.equal(await q('#question-readback').textContent(),activeQuestion);
    assert.ok(!(await q(dial).textContent()).includes(commands[lang]));
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await q(keep).press('Enter');await hidden(dial);await focus('initial-question');await activeOrder();
    assert.equal(await q('#business').inputValue(),client);
    assert.equal(await q('[data-op-value=buyer]').textContent(),buyer);
    checks.push('typing is not a clear action, draft shields existing answer, initial Keep restores exact answer and the active first-order sample');

    await fill('#followup','This draft is not submitted');
    await hidden('#first-order-close-panel');
    assert.equal(await q('#operations-mount').evaluate(e=>e.inert),true);
    await fill('#followup','');await activeOrder();
    await ask(commands[lang]);await pending();
    await p.keyboard.press('Escape');
    await hidden(dial);await focus('followup');await activeOrder();
    assert.equal(await q('#followup').inputValue(),'');
    await ask(commands[lang]);await pending();
    await p.evaluate(()=>history.pushState(null,'','#typed-clear-test'));
    await p.goBack();
    await hidden(dial);await focus('followup');await activeOrder();
    checks.push('follow-up draft suppresses actions without mutation; Escape and same-document Back retain the active order');

    await ask('What are current local prices?');
    const quoteQuestion=await q('#question-readback').textContent();
    await getReference();
    await ask(commands[lang]);await pending();
    await key(keep);await activeQuote();
    assert.equal(await q('#question-readback').textContent(),quoteQuestion);
    await ask(commands[lang]);await pending();
    await p.evaluate(()=>window.dispatchEvent(new PopStateEvent('popstate')));
    await hidden(dial);await activeQuote();
    assert.equal(await q('#question-readback').textContent(),quoteQuestion);
    checks.push('Keep or same-document Back does not replace the accepted quote answer, reference choice or fictional card');

    await ask(commands[lang]);await pending();
    await p.evaluate(chosen=>{
      const select=document.getElementById('language');
      select.value=chosen;
      select.dispatchEvent(new Event('change',{bubbles:true}));
    },lang==='hi'?'te':'hi');
    await hidden(dial);await activeQuote();
    await p.evaluate(()=>document.getElementById('confirm-typed-clear').click());
    assert.equal(await q('#business').inputValue(),client);
    await sel('#language',lang);
    await ask(commands[lang]);await pending();
    await p.evaluate(()=>{
      const el=document.getElementById('followup');
      el.value='yes';
      el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await hidden(dial);
    await key('#ask-followup');
    assert.equal(await q('#business').inputValue(),client);
    await ask('Can I put “clear this practice” on a sign?');
    await hidden(dial);
    assert.equal(await q('#business').inputValue(),client);
    checks.push('language, new edit and Back retire a pending choice; a typed affirmative or embedded request does not clear');

    if (lang==='en') {
      await p.evaluate(()=>{
        window.__typedShowModal=HTMLDialogElement.prototype.showModal;
        HTMLDialogElement.prototype.showModal=()=>{throw Error('synthetic dialog failure');};
      });
      const earlier=await q('#question-readback').textContent();
      await ask(commands[lang]);
      await hidden(dial);
      assert.equal(await q('#question-readback').textContent(),earlier);
      assert.equal(await q('#followup').inputValue(),'');
      assert.equal(await q('#business').inputValue(),client);
      await p.evaluate(()=>{HTMLDialogElement.prototype.showModal=window.__typedShowModal;delete window.__typedShowModal;});
    }
    await ask(commands[lang]);await pending();
    await p.evaluate(()=>{
      const prop=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value');
      window.__clearCalls=0;
      Object.defineProperty(HTMLTextAreaElement.prototype,'value',{...prop,set(v){
        if(this.id==='business'&&v==='')window.__clearCalls++;
        prop.set.call(this,v);
      }});
    });
    await key(clear);await hidden(dial);await focus('business');
    await hidden('#response');await hidden('#operations-mount');
    for(const id of ['business','initial-question','followup','buyer','selling-locality','operating-locality'])
      assert.equal(await q('#'+id).inputValue(),'',id);
    await p.evaluate(()=>document.getElementById('confirm-typed-clear').click());
    assert.equal(await p.evaluate(()=>window.__clearCalls),1);
    checks.push('explicit Clear invokes existing reset exactly once and drops all local panels');

    await fill('#business',commands[lang]);await key('#ask-business');await hidden(dial);
    await key('#reset');await focus('business');
    await fill('#business',client);await key('#ask-business');
    await visible('#response[data-state=clarify]');
    await fill('#followup',commands[lang]);await key('#answer-clarification');
    await hidden(dial);
    assert.equal(await q('#business').inputValue(),client);
    await quiet(run);
    checks.push('a business-field phrase or one submitted as clarification data is not a clear question; keyboard Start over and offline isolation remain');
    return {language:lang,width,height,narrowTextPercent:zoom,checks,integratedTypedClear:true};
  }finally{await run.c.close();}
}

async function withoutDetector(browser){
  const copy=make(temp,'without-detector');
  for(const filename of assets)if(filename!==optional)
    fs.copyFileSync(path.join(area,filename),path.join(copy,filename),fs.constants.COPYFILE_EXCL);
  const run=await launch(browser,{width:360,height:800},copy,true), u=ui(run.p);
  try{
    await u.sel('#language','en');
    await u.start();
    await u.ask(commands.en);
    await u.hidden(u.dial);
    assert.equal(await u.q('#business').inputValue(),client);
    await u.key('#reset');await u.focus('business');
    assert.equal(await u.q('#business').inputValue(),'');
    await quiet(run,[optional]);
    return optional;
  }finally{await run.c.close();}
}
(async()=>{
  const b=await chromium.launch({channel:'chrome',headless:true});
  try{
    const runs=[];
    for(const [lang,width,height] of [['te',360,800],['te',1366,768],['hi',390,844],['en',1280,800]]){
      try{runs.push(await exercise(b,lang,width,height));}
      catch(err){throw Error(lang+' '+width+'x'+height+': '+err.message);}
    }
    const failSoftTypedClearOmissions=[await withoutDetector(b)];
    console.log(JSON.stringify({result:'passed',browser:'Chrome '+b.version(),entry:'offline file',
      integratedTypedClear:runs.every(r=>r.integratedTypedClear),runs,failSoftTypedClearOmissions}));
  }finally{await b.close();}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
