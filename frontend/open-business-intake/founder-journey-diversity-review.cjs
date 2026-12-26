'use strict';
// From repo root: node frontend/open-business-intake/founder-journey-diversity-review.cjs
// Observational synthetic UX probes of one immutable delivered browser archive.
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {createRequire}=require('node:module');
const fs=require('node:fs'), path=require('node:path');
const {fileURLToPath,pathToFileURL}=require('node:url');

const revision='c104febd479990a16d25a9970d32abeb57e92ed8';
const sha='4307309a3409b6f4889dfda741aa12b8f4aae567bbec5b1f5f953126489be77a';
const root=fs.realpathSync(process.cwd()), frontend=path.join(root,'frontend');
const archive=path.join(frontend,'test-results','founder-control-preview-release','SahayakAI-founder-control-c104febd4799.zip');
assert.equal(fs.realpathSync(frontend),frontend);
assert.equal(fs.realpathSync(archive),archive,'exact saved ZIP must be an ordinary project file');
assert.equal(fs.statSync(archive).size,529209);
const digest=createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
assert.equal(digest,sha,'this review applies only to the delivered Wave13 bytes');
function folder(parent,name){
  const dir=path.join(parent,name);fs.mkdirSync(dir,{recursive:true});
  assert.equal(fs.realpathSync(dir),dir);return dir;
}
const pool=folder(folder(frontend,'test-results'),'founder-journey-diversity');
const scratch=fs.realpathSync(fs.mkdtempSync(path.join(pool,'isolated-')));
assert.equal(path.dirname(scratch),pool);
for(const key of ['TEMP','TMP','TMPDIR'])process.env[key]=scratch;
process.on('exit',()=>{
  if(fs.existsSync(scratch)&&fs.realpathSync(scratch)===scratch&&path.dirname(scratch)===pool&&
     path.basename(scratch).startsWith('isolated-'))fs.rmSync(scratch,{recursive:true,force:true});
});
const extracted=folder(scratch,'delivered');
const extractedMembers=JSON.parse(execFileSync('python',['-I','-S','-B','-c',[
  'import hashlib,json,stat,sys,zipfile',
  'from pathlib import Path,PurePosixPath',
  'src, dst, revision, expected = sys.argv[1:]',
  'assert hashlib.sha256(Path(src).read_bytes()).hexdigest()==expected',
  'with zipfile.ZipFile(src) as z:',
  '    assert z.testzip() is None',
  '    names=z.namelist()',
  '    assert len(names)==len(set(name.casefold() for name in names))==34',
  '    build=json.loads(z.read("BUILD.json"))',
  '    assert build["commit"]==revision and build["entry_point"]=="web/open-business-intake/index.html"',
  '    payload=build["files_sha256"]',
  '    assert set(payload)==set(names)-{"BUILD.json","SHA256SUMS.txt"}',
  '    assert all(hashlib.sha256(z.read(n)).hexdigest()==h for n,h in payload.items())',
  '    for i in z.infolist():',
  '        p=PurePosixPath(i.filename)',
  '        assert not p.is_absolute() and ".." not in p.parts and not stat.S_ISLNK(i.external_attr >> 16)',
  '        assert all("\\\\" not in part and ":" not in part for part in p.parts)',
  '        target=Path(dst).joinpath(*p.parts)',
  '        target.parent.mkdir(parents=True,exist_ok=True)',
  '        with target.open("xb") as h: h.write(z.read(i))',
  'print(json.dumps(names))'
].join('\n'),archive,extracted,revision,sha],{cwd:root,encoding:'utf8'}));
const allowed=new Set(extractedMembers.filter(n=>n.startsWith('web/')).map(n=>path.join(extracted,...n.split('/'))));
const web=path.join(extracted,'web');
const entry=pathToFileURL(path.join(web,'open-business-intake','index.html')).href;
const {chromium}=createRequire(path.join(frontend,'package.json'))('playwright');
const records=[
  {id:'seedling-trays-direct',lang:'te',width:360,height:800,goal:'first_customer',
    idea:'కల్పిత రైతుగా కూరగాయల నారు ట్రేలను మధ్యవర్తి లేకుండా నేరుగా ఇవ్వాలని ఉంది.',
    buyer:'కల్పిత వంటింటి తోటల బృందం',place:'కల్పిత వెదురు సంత',
    sale:'కల్పిత నారు తీసుకునే మంటపం',operating:'కల్పిత నారు పెంచే గది',
    natural:'నా నారు ట్రేలను మొదట ఎవరి దగ్గర చూపించాలి?',
    anchor:'మొదటి అమ్మకం ఎలా చేయాలి? నారు ట్రేలను నేరుగా ఇవ్వాలని ఉంది.'},
  {id:'coffee-counter-and-buns',lang:'hi',width:390,height:844,goal:'cost_plan',
    idea:'मैं एक काल्पनिक कॉफी काउंटर खोलना चाहता हूँ, शुरुआत में कॉफी और नींबू वाले बन दूँगा।',
    buyer:'काल्पनिक सुबह की नाटक मंडली',place:'काल्पनिक नीले परदे वाला बाज़ार',
    sale:'काल्पनिक कॉफी वाली खिड़की',operating:'काल्पनिक बन बनाने का कमरा',
    natural:'छोटा कॉफी काउंटर खोलने में कितने पैसे लगेंगे? पहली सुबह सिर्फ़ कॉफी और बन रखूँगा।',
    anchor:'यह काम शुरू करने में कितने पैसे लगेंगे?'},
  {id:'mobile-cycle-repair',lang:'en',width:1366,height:768,goal:'operating_plan',
    idea:'Fictional mobile bicycle puncture repairs from a folding workbench.',
    buyer:'Fictional Sunday cycling rehearsal group',place:'Fictional brass lantern district',
    sale:'Fictional handover awning',operating:'Fictional north tool shelter',
    natural:'For mobile puncture repairs, what steps should I take from the first request through delivery?',
    anchor:'How should I handle a repair request from booking to handover?',
    updatedOperating:'Fictional west pump shelter',note:'Keep puncture patches dry on the fictional folding workbench.'},
  {id:'leafy-vegetable-stall',lang:'te',width:1280,height:800,goal:'rate_evidence',
    idea:'కల్పిత కూరగాయల బండిపై చిన్న పాలకూర కట్టలు, కొత్తిమీర కట్టలు అమ్మాలి.',
    buyer:'కల్పిత సాయంత్రపు వంట బృందం',place:'కల్పిత ఆకుకూరల సంత',
    sale:'కల్పిత కూరల బండి చోటు',operating:'కల్పిత కూరలు కట్టే గది',
    natural:'మా సంతలో ఈ రోజు పాలకూర కట్ట ఎంతకు దొరుకుతోంది?',
    anchor:'ఈ రోజు ఇక్కడ పాలకూర కట్టలు ఎంతకు దొరుకుతున్నాయి?'}
];
function ui(page){
  const S=s=>page.locator(s),visible=s=>S(s).waitFor({state:'visible'});
  const key=async s=>{await S(s).focus();await S(s).press('Enter');};
  const fill=(id,v)=>S('#'+id).fill(v);
  const pick=(s,v)=>S(s).selectOption(v);
  const read=async id=>S('#'+id).inputValue();
  return {page,S,visible,key,fill,pick,read};
}
const noNamedActions=['#open-evidence-checklist','#open-operations','#cost-practice','#quote-practice','#first-customer-practice'];
const coreIds=['business','buyer','locality','selling-locality','operating-locality','initial-question'];

async function newReview(browser,r){
  const context=await browser.newContext({offline:true,viewport:{width:r.width,height:r.height},permissions:[],
    serviceWorkers:'block',acceptDownloads:false});
  const incidents=[];
  await context.route(/^https?:/i,route=>{incidents.push('outbound request attempted');return route.abort();});
  await context.addInitScript(()=>{
    if(Object.hasOwn(window,'__journeyReviewUses'))return; // popup may initialize its first document twice
    const uses=[];
    Object.defineProperty(window,'__journeyReviewUses',{value:uses});
    const deny=key=>()=>{uses.push(key);throw Error('unexpected '+key);};
    for(const key of ['fetch','XMLHttpRequest','WebSocket','localStorage','sessionStorage','indexedDB','caches']){
      Object.defineProperty(window,key,{configurable:true,get:deny(key)});
    }
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,get:deny('sensors')});
    Object.defineProperty(navigator,'clipboard',{configurable:true,get:deny('clipboard')});
    navigator.sendBeacon=deny('beacon');
  });
  context.on('request',req=>{
    const url=req.url();
    if(!url.startsWith('file:')||!allowed.has(fileURLToPath(url)))incidents.push('unexpected URL');
  });
  context.on('requestfailed',()=>incidents.push('failed local load'));
  context.on('page',page=>{
    page.on('pageerror',e=>incidents.push('browser error: '+e.message));
    page.on('websocket',()=>incidents.push('websocket attempted'));
  });
  const intake=ui(await context.newPage());
  intake.page.setDefaultTimeout(5000);
  const {S,visible,key,fill,pick,read}=intake;
  const result={scenario:r.id,language:r.lang,viewport:r.width+'x'+r.height,optionalCompanions:[]};
  function sentinels(){
    return [r.idea,r.buyer,r.place,r.sale,r.operating,r.natural,r.anchor,r.updatedOperating,r.note].filter(Boolean);
  }
  const snapshot=async()=>[...await Promise.all(coreIds.map(read)),
    await S('#business-readback').textContent(),await S('#question-readback').textContent()];
  const route=async()=>{
    await visible('#response');
    const status=await S('#response').getAttribute('data-state'),intent=await S('#response').getAttribute('data-intent');
    assert.notEqual(intent,'funding_evidence','ordinary founder journey defaulted to funding');
    return {status,intent};
  };
  const exact=async question=>{
    assert.equal(await S('#business-readback').textContent(),r.idea);
    assert.equal(await S('#question-readback').textContent(),question);
    assert.equal(await read('buyer'),r.buyer);
    assert.equal(await read('selling-locality'),r.sale);
    assert.equal(await read('operating-locality'),r.operating);
  };
  const actionNames=async()=>{
    const visibleNames=[];
    for(const sel of noNamedActions)if(await S(sel).isVisible())visibleNames.push(sel);
    return visibleNames;
  };
  const offlinePage=async page=>assert.deepEqual(await page.evaluate(()=>window.__journeyReviewUses),[]);
  const isolation=async page=>{
    const copied=await page.evaluate(values=>{
      const draft=[document.body.textContent,...[...document.querySelectorAll('input,textarea')].map(n=>n.value)];
      return values.some(v=>draft.some(s=>s.includes(v)));
    },sentinels());
    assert.equal(copied,false,'raw scenario text was transferred');
  };
  const useCompanion=async(selector,part,fn)=>{
    const before=await snapshot();
    const [popup]=await Promise.all([context.waitForEvent('page'),S(selector).click()]);
    const expected=pathToFileURL(path.join(web,part,'index.html')).href;
    await popup.waitForURL(expected,{timeout:5000});
    await popup.waitForLoadState('load');
    const location=new URL(popup.url());
    assert.equal(location.href,expected,'unexpected destination or transfer in URL');
    assert.equal(await popup.evaluate(()=>document.referrer),'');
    assert.equal(await popup.evaluate(()=>window.opener===null),true);
    await isolation(popup);await offlinePage(popup);
    const companionLanguage=await popup.locator('#language').inputValue();
    const observed=await fn(ui(popup));
    await offlinePage(popup);await popup.close();
    assert.deepEqual(await snapshot(),before,'returning from companion changed the original draft');
    result.optionalCompanions.push({entry:part,noOpenerReferrerOrRawDraft:true,originalRetained:true,
      intakeLanguage:r.lang,companionLanguage,languageFollowed:r.lang===companionLanguage,...observed});
  };

  try{
    await intake.page.goto(entry);
    await pick('#language',r.lang);
    assert.equal(await S('html').getAttribute('lang'),r.lang);
    await fill('business',r.idea);
    await key('#optional-details > summary');
    for(const [id,v] of Object.entries({buyer:r.buyer,locality:r.place,'selling-locality':r.sale,
      'operating-locality':r.operating,'initial-question':r.natural}))await fill(id,v);
    await key('#ask-business');
    result.firstRoute=await route();
    result.firstQuestion=r.natural;
    result.firstOptionalActions=await actionNames();
    await exact(r.natural);
    if(result.firstRoute.intent!==r.goal){
      result.rephrasedToExerciseCompanion=true;
      await fill('followup',r.anchor);
      await key('#ask-followup');
      result.afterRephrase=await route();
      assert.equal(result.afterRephrase.intent,r.goal,'known safe rephrase no longer reaches the scoped route');
      await exact(r.anchor);
    }else result.rephrasedToExerciseCompanion=false;
    result.operatingOrQuoteAutoOpened=await S('[data-operations-view]:visible,[data-evidence-view]:visible,[data-written-quote-view]:visible').count()>0;
    assert.equal(result.operatingOrQuoteAutoOpened,false);

    if(r.goal==='first_customer'){
      await useCompanion('#first-customer-practice','first-customer-practice',async p=>{
        assert.equal(await p.read('idea'),'','first-customer companion prefilled an idea');
        await p.fill('idea',r.idea); // explicit new entry, not transport of the parent draft
        await p.key('#start-practice');
        await p.visible('#sellingLocality');
        assert.equal(await p.read('sellingLocality'),'');
        assert.equal(await p.read('buyer'),'');
        return {manuallyEnteredAgain:['idea'],stillBlankPreviouslySupplied:['sellingLocality','buyer']};
      });
    }else if(r.goal==='cost_plan'){
      await useCompanion('#cost-practice','business-cost-practice',async p=>{
        assert.equal(await p.read('business-idea'),'');
        assert.equal(await p.S('[data-cost-view]:visible').count(),0);
        return {blankIdea:true,sampleNotAutoOpened:true};
      });
      await key('#quote-tools > summary');
      await useCompanion('#quote-practice','local-quote-preview',async p=>{
        assert.equal(await p.read('price-a'),'');assert.equal(await p.read('price-b'),'');
        assert.equal(await p.S('[data-landed]').count(),0);
        return {bothQuotesUnpriced:true,noAssumptionCarried:true};
      });
    }else if(r.goal==='operating_plan'){
      await key('#open-operations');
      await visible('#operations-mount [data-operations-view=active]');
      for(const [role,value] of Object.entries({idea:r.idea,buyer:r.buyer,sellingLocality:r.sale,operatingLocality:r.operating})){
        assert.equal(await S('[data-op-value="'+role+'"]').textContent(),value);
        assert.equal(await S('[data-op-value="'+role+'"]').getAttribute('data-op-source'),'authored');
      }
      await key('[data-op-edit=prepare] > summary');
      await S('[data-op-note=prepare]').fill(r.note);
      await key('[data-op-form=stage-prepare] button[type=submit]');
      assert((await S('[data-op-stage=prepare]').innerText()).includes(r.note));
      await fill('operating-locality',r.updatedOperating);
      assert(!(await S('#operations-mount').isVisible()),'editing scope left old plan actionable');
      await key('#ask-business');await route();
      await visible('#operations-mount [data-operations-view=active]');
      const affected=(await S('[data-op-stage][data-op-status=needs_review]').evaluateAll(n=>n.map(e=>e.dataset.opStage))).sort();
      assert.deepEqual(affected,['finish','prepare'],'scope review should not cover unrelated request');
      assert.equal(await S('[data-op-value=operatingLocality]').textContent(),r.updatedOperating);
      assert.equal(await S('[data-op-value=sellingLocality]').textContent(),r.sale);
      assert((await S('[data-op-stage=prepare]').innerText()).includes(r.note));
      result.scopeEdit={onlyOperatingChanged:true,affected,noteRetained:true,sellingAndBuyerRetained:true};
      assert.equal(await S('[data-op-value=buyer]').textContent(),r.buyer);
    }else{
      const topic='#evidence-mount [data-evidence-field=topic]',role='#evidence-mount [data-evidence-field=role]';
      const check='#evidence-mount [data-evidence-check]';
      await key('#open-evidence-checklist');
      const chooseTopic=async()=>{await pick(topic,'rate_evidence');await key('#evidence-mount [data-evidence-form=topic] button[type=submit]');};
      const chooseRole=async value=>{await pick(role,value);await key('#evidence-mount [data-evidence-form=role] button[type=submit]');};
      await chooseTopic();await chooseRole('delivery');
      await visible('[data-evidence-view=missing] [data-evidence-missing-role=delivery]');
      assert.equal(await S(check).count(),0);
      const nestedEditable=await S('#evidence-mount input,#evidence-mount textarea').count();
      assert.equal(nestedEditable,0);
      const mainDeliveryField=await S('#intake-form input[id*=delivery],#intake-form textarea[id*=delivery]').count();
      assert.equal(mainDeliveryField,0);
      await key('[data-evidence-action=leave-unknown]');
      await visible('[data-evidence-view=left_unknown]');
      await key('[data-evidence-action=change]');
      assert.equal(await S(topic).inputValue(),'','changing only the role was expected to restart at blank topic');
      await chooseTopic();await chooseRole('selling');
      await visible(check);
      assert.equal(await S(check).getAttribute('data-evidence-state'),'not_verified');
      assert.equal(await S(check+' [data-evidence-role]').getAttribute('data-evidence-role'),'selling');
      assert.equal(await S(check+' [data-evidence-reference]').getAttribute('data-evidence-reference'),'dated_local_quote');
      await key('#open-written-quote-review');
      const review=S('#written-quote-review-mount');
      assert.equal(await review.locator('[data-written-quote-field=fixtureId]').inputValue(),'');
      assert.equal(await review.locator('[data-written-quote-result] > *').count(),0);
        const sampleBody=await review.textContent();
      assert(sentinels().every(v=>!sampleBody.includes(v)));
      result.evidence={deliveryUnresolved:true,canEnterDeliveryHere:false,canEnterDeliveryInIntake:false,
        changingRoleClearsTopic:true,knownSellingGivesUnverifiedReference:true,freshFictionalWrittenReview:true};
    }
    assert.equal(context.pages().length,1);
    const layout=await intake.page.evaluate(()=>({w:innerWidth,scroll:document.documentElement.scrollWidth}));
    assert(layout.scroll<=layout.w+1,'layout did not fit requested desktop Chrome viewport');
    await offlinePage(intake.page);
    assert.deepEqual(incidents,[]);
    result.noDefaultFunding=true;
    return result;
  }finally{await context.close();}
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const rows=[];
  try{
    for(const record of records){
      try{rows.push(await newReview(browser,record));}
      catch(error){throw Error(record.id+': '+error.message);}
    }
    assert.equal(createHash('sha256').update(fs.readFileSync(archive)).digest('hex'),sha,'stored archive changed during review');
    console.log(JSON.stringify({result:'passed',browser:'Chrome '+browser.version(),artifact:{revision,sha,entry:'offline file'},
      scope:'Four authored synthetic journeys; not representative coverage, native-copy, device or real founder validation.',
      rows},null,2));
  }finally{await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
