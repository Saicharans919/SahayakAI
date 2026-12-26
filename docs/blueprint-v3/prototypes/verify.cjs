// Real Chromium against local files, fresh context per condition; no application services.
const {chromium}=require('../../../frontend/node_modules/playwright');
const {pathToFileURL}=require('node:url'), path=require('node:path'), assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});let runs=0,states=0;
try{
for(const lang of ['te','hi','en'])for(const v of ['a','b','c'])for(const [w,h,scale] of [[360,800,1],[1440,900,1],[320,800,2]]){
 const ctx=await browser.newContext({viewport:{width:w,height:h},reducedMotion:'reduce'}),p=await ctx.newPage(),errors=[],requests=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/i.test(r.url()))requests.push(r.url())});
 await p.goto(pathToFileURL(path.join(__dirname,'index.html')).href+'?v='+v+'&lang='+lang);
 if(scale!==1)await p.evaluate(s=>{document.documentElement.style.fontSize=(s*100)+'%'},scale);
 const b=k=>p.locator('[data-act="'+k+'"]').first(), click=k=>b(k).click(), bodyText=()=>p.locator('body').innerText();
 async function layout(){const err=await p.evaluate(()=>{const issues=[], root=document.documentElement;
  if(root.scrollWidth>root.clientWidth+1)issues.push('overflow:'+root.scrollWidth+'/'+root.clientWidth);
  for(const b of document.querySelectorAll('button,select,input,.button')){const r=b.getBoundingClientRect();if(r.width<47.9||r.height<47.9)issues.push('small:'+b.outerHTML.slice(0,75));if(r.right>root.clientWidth+1||r.left<-.5)issues.push('out:'+b.outerHTML.slice(0,75));}
  return issues;});assert.deepEqual(err,[],[lang,v,w,JSON.stringify(err)].join('/'));states++;}
 assert.equal(await p.locator('html').getAttribute('lang'),lang);assert.equal(await p.locator('h1').count(),1);await layout();
 if(v==='c'){assert(!(await bodyText()).includes('₹'));await click('privacy');}
 await click('plan');await layout();await p.locator('#homeMoney').fill('3000');await p.locator('button[type=submit]').click();assert((await bodyText()).includes('₹3,000'));await click('cancel');assert((await bodyText()).includes('₹4,000'));
 await click('plan');await p.locator('button[type=submit]').click();await click('keepPlan');
 await click('price');await click('up');assert((await bodyText()).includes('₹9'));await click('down');await click('home');
 await click('office');await layout();await click('unknown');assert.equal(await p.locator('a[href*="maps/search"]').count(),0);await click('clearArea');await click('local');assert.equal(await p.locator('a[href*="maps/search"]').count(),1);assert.equal(await p.locator('a[href*="foscos"]').count(),1);
 await click('bill');await layout();assert((await bodyText()).includes('₹5,067'));await click('editBill');await p.locator('#billAmount').fill('150');await p.locator('button[type=submit]').click();assert((await bodyText()).includes('₹3,850'));await click('cancel');assert.equal(await b('undo').count(),0);
 await click('bill');await click('paid');await click('billSave');assert.equal(await b('undo').count(),0);await click('billSave');assert.equal(await b('undo').count(),1);await click('undo');assert.equal(await b('undo').count(),0);
 await click('voice');await click('deny');await layout();await click('home');
 await click('voice');await click('fail');await click('voice');await click('stop');await click('voice');await click('receive');await click('whole');await click('voiceEdit');await p.locator('#heard').fill('150');await p.locator('button[type=submit]').click();assert((await bodyText()).includes('₹150'));await click('cancel');
 await click('quiet');assert.equal(await b('voice').count(),0);await click('bill');await click('privacy');assert(!(await bodyText()).includes('₹'));assert.equal(await p.locator('input').count(),0);await layout();assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 runs++;await ctx.close();
}
console.log(JSON.stringify({runs,states,checks:'home/reserve/price/locality/bill-edit/cancel/paid-review/undo/denial/interruption/number-repair/quiet/privacy/target-size/reflow/no-network'}));
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
