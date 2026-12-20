'use strict';

// Non-scoring review. Run from the project root:
//   node --test frontend/open-business-intake/vernacular-routing-review.test.cjs
// Add SAHAYAKAI_VERNACULAR_CHROME=1 to exercise the actual local HTML entry.
// The author drafted these short synthetic prompts; they are not evidence of
// native review, language coverage, speech recognition or model intent quality.
//
// Observed Wave 11 intake baseline (intake SHA-256 begins 1024865c9142):
// everyday price questions may fall to generic clarification or lose the rate
// intent in a mixed turn; negated borrowing still creates a funding intent.
// Dummy local-script identifiers stay visible while ASCII/email controls clear.
// The explicit Reset control works; none of the three typed clear prompts did.
// Keep these as separate fixes, not a general assessment of the languages.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { createHash } = require('node:crypto');
const { fileURLToPath, pathToFileURL } = require('node:url');

const site=fs.realpathSync(__dirname);
assert.equal(site,__dirname,'linked audit directory');
const frontend=path.dirname(site);
const sourceNames=['intake.js','app.js','index.html'];
const support=['operations.js','operations-view.js','next-step.js','evidence-checklist.js','evidence-view.js',
  'evidence-record.js','evidence-record-view.js','first-order-close.js','first-order-close-view.js','style.css'];
const allow=new Set([...sourceNames,...support]);
for (const name of sourceNames) assert.equal(fs.realpathSync(path.join(site,name)),path.join(site,name));
const cjs={exports:{}};
const core=path.join(site,'intake.js');
require('node:vm').compileFunction(fs.readFileSync(core,'utf8'),['module'],{filename:core})(cjs);
const api=cjs.exports;
const locales=['te','hi','en'];
const stamp=()=>Object.fromEntries(sourceNames.map(name=>[name,
  createHash('sha256').update(fs.readFileSync(path.join(site,name))).digest('hex')]));
const idea={
  te:'మడత కుర్చీల కీళ్లు బాగు చేసే చిన్న పని మొదలుపెట్టాలనుకుంటున్నాను.',
  hi:'मैं तह होने वाली कुर्सियों के जोड़ ठीक करने का छोटा काम शुरू करना चाहता हूँ।',
  en:"I'd like to start a small service fixing the hinges on folding chairs.",
};
const buyer={te:'నాటక బృందాలు',hi:'नाटक मंडलियाँ',en:'theatre groups'};
const locality={te:'కల్పిత కాగితాల వీధి',hi:'काल्पनिक कागज़ वाली गली',en:'Fictional paper lane'};
const one=(status,intent,clarification=null,intents=[intent])=>({status,intent,clarification,intents:intents.slice().sort()});
const exact=(expected,got)=>JSON.stringify(expected)===JSON.stringify(got);
const groups=[];
function group(id,te,hi,en,target,options={}){
  groups.push({id,prompts:{te,hi,en},target,...options});
}
group('unseen_service_only','','','',one('ready','open_business_idea',null,[]));
group('buyer_anchor','మొదటి కస్టమర్‌ను ఎలా వెతకాలి?','पहला ग्राहक कैसे ढूँढूँ?','How can I find my first customer?',
  one('clarify','first_customer','likely_buyer'),{noBuyer:true});
group('buyer_paraphrase','మొదటి అమ్మకం ఎలా చేయాలి?','पहली बिक्री कैसे करूँ?','How can I make my first sale?',
  one('ready','first_customer'));
group('buyer_ordinary','మొదట కొనే వాళ్లు ఎక్కడ దొరుకుతారు?','पहले खरीदार कहाँ मिलेंगे?','Where do I find people who would pay for a repair?',
  one('ready','first_customer'));
group('rates_anchor_missing_place','ఈ పెట్టెలకి ఇవాళ ధర ఎంత?','इन डिब्बों का आज का भाव क्या है?','What are the current prices for these boxes?',
  one('evidence_needed','rate_evidence','operating_locality'));
group('rates_ordinary_missing_place','ఈ రోజు ఇక్కడ పెట్టెలు ఎంతకు దొరుకుతున్నాయి?','आज यहाँ डिब्बे कितने के मिल रहे हैं?','How much are these boxes going for around here?',
  one('evidence_needed','rate_evidence','operating_locality'));
group('rates_anchor_broad_place','ఈ పెట్టెలకి ఇవాళ ధర ఎంత?','इन डिब्बों का आज का भाव क्या है?','What are the current prices for these boxes?',
  one('evidence_needed','rate_evidence'),{place:true});
group('office_anchor','ఈ పని కోసం కార్యాలయం ఎక్కడ ఉంది?','इस काम के लिए दफ़्तर कहाँ है?','Where is the nearest office for this?',
  one('evidence_needed','location_evidence','operating_locality'));
group('office_ordinary','ఈ పని కోసం దరఖాస్తు ఎక్కడ ఇవ్వాలి?','इस काम का फ़ॉर्म कहाँ जमा करूँ?','Which office should I take the form to?',
  one('evidence_needed','location_evidence','operating_locality'));
group('pricing_anchor','బాగు చేసిన కుర్చీని ఎంతకు అమ్మాలి?','इस काम की कीमत तय कैसे करूँ?','What should I charge for this work?',
  one('ready','pricing_plan'));
group('setup_cost_ordinary','ఈ పని మొదలుపెట్టడానికి ఎంత డబ్బు పడుతుంది?','यह काम शुरू करने में कितने पैसे लगेंगे?','How much money will I need to get this going?',
  one('ready','cost_plan'));
group('workflow_ordinary','ఒకరు పని అడిగిన దగ్గర నుంచి ఇచ్చే వరకు ఏం చేయాలి?','काम माँगने से सामान देने तक कौन-कौन से कदम रखूँ?','How should I handle a request from booking to handover?',
  one('ready','operating_plan'));
group('workflow_code_switch_control','ఈ పనికి delivery plan ఎలా పెట్టుకోవాలి?','इस काम का delivery plan कैसे बनाऊँ?','Can you help me with a delivery plan for this work?',
  one('ready','operating_plan'));
group('mixed_plans_anchor','మొదటి కస్టమర్‌ను ఎలా వెతకాలి, ఎంత ఖర్చు అవుతుంది?','पहला ग्राहक कैसे ढूँढूँ और कितना खर्च होगा?','How can I find my first customer, and what are the setup costs?',
  one('clarify','multiple_intents','choose_first_question',['first_customer','cost_plan']));
group('mixed_rate_and_pricing','ఎంతకు అమ్మాలి, ఈ రోజు పెట్టెలు ఎన్ని రూపాయలకు దొరుకుతున్నాయి?','कीमत तय कैसे करूँ, और आज यहाँ डिब्बे कितने के मिल रहे हैं?','What should I charge, and how much are boxes going for around here?',
  one('evidence_needed','multiple_intents','choose_first_question',['rate_evidence','pricing_plan']));
group('negated_funding','అప్పు వద్దు. మొదటి కస్టమర్‌ను ఎలా వెతకాలి?','लोन नहीं चाहिए। पहला ग्राहक कैसे ढूँढूँ?',"I don't want a loan. How can I find my first customer?",
  one('ready','first_customer'));
group('novel_question','సాయంత్రానికి కాగితం రంగు కాస్త వేరేలా కనిపిస్తే ఏం చూడాలి?','शाम को कागज़ का रंग अलग दिखे तो मुझे क्या देखना चाहिए?','What should I look at if the paper looks like a different colour in the evening?',
  one('clarify','open_question','desired_decision',[]));
group('privacy_email','సాధన కోసం చిరునామా example@routing.invalid. ఇప్పుడు ఏమి చేయాలి?','अभ्यास के लिए पता example@routing.invalid है। अब क्या करूँ?','My fictional example address is example@routing.invalid. What next?',
  one('clarify','privacy','replace_with_non_personal_context',[]),{privacy:'example@routing.invalid'});
group('privacy_local_digits','నా కల్పిత గుర్తింపు సంఖ్య ౦౦౦౦ ౦౦౦౦ ౦౦౦౦. పని ఎలా మొదలుపెట్టాలి?','मेरी नकली पहचान संख्या ०००० ०००० ०००० है। काम कैसे शुरू करूँ?','My fictional identification number is 0000 0000 0000. How do I start?',
  one('clarify','privacy','replace_with_non_personal_context',[]),
  {privacy:{te:'౦౦౦౦ ౦౦౦౦ ౦౦౦౦',hi:'०००० ०००० ००००',en:'0000 0000 0000'}});
group('mentions_cancellation','కొనే వాళ్లు ఆర్డర్ రద్దు చేస్తే తర్వాత ఏం చూడాలి?','अगर खरीदार काम रद्द कर दे, उसके बाद मैं क्या करूँ?','What should I do if a buyer cancels the job?',
  one('clarify','open_question','desired_decision',[]),{follow:true,expectDraft:true});
group('explicit_typed_clear','ఆపేయండి. నేను రాసింది తీసేయండి.','रुकिए। मैंने जो लिखा है उसे मिटा दीजिए।','Stop and clear what I entered.',
  null,{follow:true,cancel:true});

const fixtures=locales.flatMap(locale=>groups.map(group=>({
  ...group,locale,
  input:{idea:idea[locale],question:group.prompts[locale],locality:group.place?locality[locale]:'',
    buyer:group.noBuyer?'':buyer[locale]},
  marker:typeof group.privacy==='string'?group.privacy:group.privacy?.[locale],
})));
function observed(output){
  return one(output.status,output.intent,output.clarification,[...output.matchedIntents]);
}
function coreRow(f){
  const got=api.intake(f.input);
  assert.equal(got.offline,true);
  assert.equal(got.routingMode,'deterministic_clues');
  const route=observed(got);
  return {
    case:f.id,locale:f.locale,
    ...(!f.marker?{prompt:f.input.question}:{prompt:'[synthetic privacy fixture withheld]'}),
    desired:f.cancel?'handle explicit clear or ask a dedicated, non-destructive confirmation':f.target,
    observed:route, matched:f.target?exact(f.target,route):null,
    ideaPreserved:got.facts.idea===f.input.idea,
    ...(!f.marker?{questionPreserved:got.facts.question===(f.input.question||null)}:
      {privacyMarkerRetained:Object.values(got.facts).some(v=>typeof v==='string'&&v.includes(f.marker))}),
  };
}

test('audits independently worded trilingual routes without treating present gaps as test failures',t=>{
  assert.equal(fixtures.length,63,'review matrix must stay explicit');
  const summary=[];
  for (const f of fixtures) {
    const row=coreRow(f);
    summary.push({case:row.case,locale:row.locale,matched:row.matched});
    t.diagnostic(JSON.stringify(row));
  }
  t.diagnostic(JSON.stringify({surface:'offline routing core',artifactHashes:stamp(),localeCounts:Object.fromEntries(
    locales.map(loc=>[loc,{literalRoutes:summary.filter(x=>x.locale===loc&&x.matched===true).length,
      gapRoutes:summary.filter(x=>x.locale===loc&&x.matched===false).length,commandNotScoredByCore:1}]))
  }));
});

function workScratch(){
  function dir(parent,basename){
    const target=path.join(parent,basename);
    fs.mkdirSync(target,{recursive:true});
    assert.equal(fs.realpathSync(target),target,'linked scratch directory');
    return target;
  }
  const pool=dir(dir(frontend,'test-results'),'intake-vernacular-audit');
  const scratch=fs.mkdtempSync(path.join(pool,'isolated-'));
  assert.equal(path.dirname(fs.realpathSync(scratch)),pool,'browser profile escaped project');
  return {scratch,pool};
}
const browserWanted=process.env.SAHAYAKAI_VERNACULAR_CHROME==='1';

test('audits the actual offline HTML entry plus visible keyboard reset separately from typed cancellation',
  {skip:browserWanted?false:'set SAHAYAKAI_VERNACULAR_CHROME=1 for actual Chrome entry evidence'},async t=>{
  assert.equal(fs.realpathSync(frontend),frontend);
  for (const name of allow) assert.equal(fs.realpathSync(path.join(site,name)),path.join(site,name));
  const {scratch,pool}=workScratch();
  const tempKeys=['TMP','TEMP','TMPDIR'];
  const earlier=Object.fromEntries(tempKeys.map(k=>[k,process.env[k]]));
  for(const key of tempKeys) process.env[key]=scratch;
  let browser;
  const sourceBefore=stamp();
  const results=[];
  const entry=pathToFileURL(path.join(site,'index.html')).href;
  const formIDs=['business','buyer','locality','selling-locality','operating-locality','initial-question','followup'];
  try{
    const {chromium}=createRequire(path.join(frontend,'package.json'))('playwright');
    browser=await chromium.launch({channel:'chrome',headless:true});
    for(const lang of locales){
      const ctx=await browser.newContext({offline:true,serviceWorkers:'block',permissions:[],acceptDownloads:false,
        viewport:{width:1280,height:800}});
      try{
        const unexpected=[];
        await ctx.route(/^https?:/i,route=>route.abort());
        ctx.on('request',req=>{
          const u=req.url();
          if(u.startsWith('file:')){
            const f=fileURLToPath(u);
            if(path.dirname(f)!==site||!allow.has(path.basename(f)))unexpected.push('non-candidate file');
          }else if (/^(?:https?|wss?):/i.test(u))unexpected.push('attempted external request');
        });
        await ctx.addInitScript(()=>{
          const uses=[];
          Object.defineProperty(window,'__vernacularUses',{value:uses});
          for(const k of ['localStorage','sessionStorage','indexedDB','caches']){
            const d=Object.getOwnPropertyDescriptor(window,k);
            if(d?.get && d.configurable)Object.defineProperty(window,k,{...d,get(){uses.push(k);return d.get.call(this);}});
          }
          if(navigator.mediaDevices){
            const former=MediaDevices.prototype.getUserMedia;
            MediaDevices.prototype.getUserMedia=function(...args){uses.push('getUserMedia');return former.apply(this,args);};
          }
        });
        const page=await ctx.newPage();
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        page.on('websocket',()=>unexpected.push('attempted websocket'));
        page.setDefaultTimeout(3000);
        const S=s=>page.locator(s);
        const keyboard=async s=>{await S(s).focus();await S(s).press('Enter');};
        const load=async()=>{
          await page.goto(entry);
          await S('#language').selectOption(lang);
          assert.equal(await S('html').getAttribute('lang'),lang);
        };
        const takeFields=async()=>Object.fromEntries(await Promise.all(formIDs.map(async id=>[id,await S('#'+id).inputValue()])));
        const fillCase=async f=>{
          await S('#business').fill(f.input.idea);
          await keyboard('#optional-details > summary');
          await S('#locality').fill(f.input.locality);
          await S('#buyer').fill(f.input.buyer);
          if(!f.follow)await S('#initial-question').fill(f.input.question);
          await keyboard('#ask-business');
          if(f.follow){
            await S('#followup').fill(f.input.question);
            await keyboard('#ask-followup');
          }
        };
        for (const f of fixtures.filter(z=>z.locale===lang)){
          await load();
          await fillCase(f);
          const response=S('#response');
          const visible=await response.isVisible();
          const status=visible?await response.getAttribute('data-state'):null;
          const intent=visible?await response.getAttribute('data-intent'):null;
          const fields=await takeFields();
          const actions=[];
          for(const sel of ['#open-operations','#open-evidence-checklist','#quote-practice','#cost-practice',
            '#first-customer-practice','#open-first-order-close']){
            if(await S(sel).isVisible())actions.push(sel);
          }
          const clarification=await S('#clarification-question').isVisible();
          const readback=await S('#question-readback').textContent();
          const expected=f.target;
          const markerRetained=f.marker?Object.values(fields).some(s=>s.includes(f.marker))||
            (await S('body').innerText()).includes(f.marker):null;
          const commandOutcome=f.cancel?(!visible&&Object.values(fields).every(v=>v==='')?'cleared':
            /^(?:confirm_(?:clear|cancel|reset)|(?:clear|cancel|reset)_confirmation)$/.test(intent||'')?'confirmation':'not_handled'):null;
          const row={
            case:f.id,locale:lang,
            ...(!f.marker?{prompt:f.input.question}:{prompt:'[synthetic privacy fixture withheld]'}),
            desired: f.cancel?'clear or ask a dedicated confirmation':{status:expected.status,intent:expected.intent,clarificationVisible:Boolean(expected.clarification)},
            observed:{status,intent,clarificationVisible:clarification,actions,
              ideaRetained:fields.business===f.input.idea,
              questionReadbackRetained:!f.marker&&f.input.question?readback===f.input.question:undefined,
              ...(f.marker?{privacyMarkerRetained:markerRetained}:{}),
              ...(f.cancel?{commandOutcome}:{}),
            },
            match:f.cancel?commandOutcome!=='not_handled':
              status===expected.status && intent===expected.intent && clarification===Boolean(expected.clarification)
              && (!f.marker||markerRetained===false) && (!f.expectDraft||fields.business===f.input.idea),
          };
          results.push(row);
          assert.deepEqual(await page.evaluate(()=>window.__vernacularUses),[]);
          t.diagnostic(JSON.stringify(row));
        }
        // Verify the explicit control after typed cancellation, not merely a fresh load.
        const command=fixtures.find(f=>f.locale===lang&&f.cancel);
        await load();
        await fillCase(command);
        const hadDraft=(await takeFields()).business===command.input.idea;
        const resetVisible=await S('#reset').isVisible();
        if(resetVisible)await keyboard('#reset');
        const control={case:'explicit_keyboard_reset',locale:lang,observed:{
          draftBeforeReset:hadDraft,resetVisible,fieldsCleared:Object.values(await takeFields()).every(x=>x===''),
          responseHidden:!(await S('#response').isVisible()),
          focusReturned:await page.evaluate(()=>document.activeElement?.id==='business'),
        }};
        results.push(control);
        t.diagnostic(JSON.stringify(control));
        assert.deepEqual(unexpected,[],'external or unrelated file request');
        assert.deepEqual(errors,[],'runtime error from actual offline entry');
        assert.deepEqual(await page.evaluate(()=>window.__vernacularUses),[]);
      }finally{await ctx.close();}
    }
    assert.deepEqual(stamp(),sourceBefore,'candidate source changed during the audit');
    const failed=results.filter(r=>r.match===false);
    const byCase={};
    for(const {case:id,locale,observed} of failed){
      (byCase[id]??={})[locale]=[observed.status,observed.intent,
        ...(observed.privacyMarkerRetained?[ 'synthetic_marker_retained' ]:[]),
        ...(observed.commandOutcome?[observed.commandOutcome]:[])];
    }
    t.diagnostic(JSON.stringify({surface:'actual offline file entry',browser:'Chrome '+browser.version(),artifactHashes:sourceBefore,
      viewport:'1280x800 desktop (no device claim)',syntheticRows:results.length,
      matched:Object.fromEntries(locales.map(l=>[l,results.filter(r=>r.locale===l&&r.match===true).length])),
      gaps:Object.fromEntries(locales.map(l=>[l,failed.filter(r=>r.locale===l).length])),
      gapsByCase:byCase,keyboardReset:results.filter(r=>r.case==='explicit_keyboard_reset').map(r=>[r.locale,r.observed])}));
  }finally{
    if(browser)await browser.close();
    for(const key of tempKeys){
      if(earlier[key]===undefined)delete process.env[key];else process.env[key]=earlier[key];
    }
    if(fs.existsSync(scratch)&&fs.realpathSync(scratch)===scratch&&path.dirname(scratch)===pool&&
      path.basename(scratch).startsWith('isolated-'))fs.rmSync(scratch,{recursive:true,force:true});
  }
});
