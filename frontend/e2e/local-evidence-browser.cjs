// Isolated browser QA build, not a production application route.
// The fixture cannot be reached from the real app or admitted as live evidence.
// Usage: cd frontend; node e2e/local-evidence-browser.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');const {expect}=require('@playwright/test');
const cwd=process.cwd();assert(fs.existsSync(path.join(cwd,'src/features/founder_local_journey/procurement-quote-port.ts')));
fs.mkdirSync(path.join(cwd,'test-results'),{recursive:true});const scratch=fs.mkdtempSync(path.join(cwd,'test-results','evidence-browser-'));const dist=path.join(scratch,'dist');
const relative=name=>path.relative(scratch,path.join(cwd,'src',name)).split(path.sep).join('/');
fs.writeFileSync(path.join(scratch,'index.html'),'<meta charset="utf-8"><title>Synthetic source QA only</title><div id="root"></div><script type="module" src="./fixture.tsx"></script>');
fs.writeFileSync(path.join(scratch,'fixture.tsx'),[
'import React from "react";import {createRoot} from "react-dom/client";',
'import Journey from '+JSON.stringify(relative('features/founder_local_journey/index.tsx'))+';',
'import {createFixtureQuotePort} from '+JSON.stringify(relative('features/founder_local_journey/procurement-quote-port.ts'))+';',
'import '+JSON.stringify(relative('styles/tokens.css'))+';',
'const day="2031-05-04", scope={item:"Fictional wrapping",spec:"Test grade C",unit:"carton",delivery:"Synthetic delivery area"}, amt=(text:string)=>({text,locale:"en" as const});',
'const port=createFixtureQuotePort([{state:"reviewed",permission:"approvedForReuse",role:"purchaseDelivery",sourceRef:"fixture-paper",releaseRef:"fixture-release",recordRevision:4,asOf:day,reviewedOn:"2031-05-03",reviewBy:"2031-05-12",quoteScope:{...scope,quantity:amt("3")},terms:{issued:"2031-05-01",validThrough:"2031-05-10",basis:"perUnit",price:amt("80"),tax:{mode:"additional",amount:amt("12")},freight:{mode:"additional",amount:amt("8")}}}],day);',
'const requested=new URLSearchParams(location.search).get("locale");const locale=requested==="te"||requested==="hi"?requested:"en";',
'createRoot(document.getElementById("root")!).render(<React.StrictMode><aside aria-label="Fictional evidence steward test controls"><button data-testid="lab-withdraw" onClick={()=>port.withdraw("fixture-paper")}>Withdraw fictional source</button><button data-testid="lab-expire" onClick={()=>port.advanceObservedDay("2031-05-11")}>Expire fictional source</button><button data-testid="lab-rewind" onClick={()=>port.advanceObservedDay(day)}>Attempt to rewind fictional day</button></aside><Journey initialLocale={locale} presentation="guided" adultConfirmed fixtureQuotes={port} onExit={()=>{}}/></React.StrictMode>);'
].join('\n'));
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff':'font/woff','.woff2':'font/woff2'};
let origin;const violations=[];const server=http.createServer((req,res)=>{try{const u=new URL(req.url,origin);const p=path.resolve(dist,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));if(!p.startsWith(dist+path.sep)||req.method!=='GET'||!fs.existsSync(p)||!fs.statSync(p).isFile()){violations.push(req.method+' '+u.pathname);res.writeHead(403).end();return;}res.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream','cache-control':'no-store'});fs.createReadStream(p).pipe(res)}catch{res.writeHead(403).end()}});
(async()=>{const {build}=await import('vite'),{default:react}=await import('@vitejs/plugin-react');await build({root:scratch,configFile:false,envDir:scratch,plugins:[react()],define:{'import.meta.env.VITE_ENABLE_LOCAL_OPENING_VOICE':'"false"','import.meta.env.VITE_ENABLE_LOCAL_DECISION_READ_ALOUD':'"false"','import.meta.env.VITE_API_BASE_URL':'"http://127.0.0.1:1"'},build:{outDir:dist,emptyOutDir:false},logLevel:'warn'});
await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({headless:true});let proof=[];
for(const [locale,operation,receipt,offer] of [
 ['en','withdraw',false,'Fictional bag repair'],['te','expire',false,'sanchi మరమ్మతు'],['hi','withdraw',true,'bag मरम्मत'],['en','expire',true,'Fictional bag repair']
]){
const ctx=await browser.newContext({serviceWorkers:'block'});try{const requests=[];ctx.on('request',r=>{const u=new URL(r.url());if(u.origin!==origin||!(u.pathname==='/'||u.pathname.startsWith('/assets/'))||r.method()!=='GET')requests.push(r.method()+' '+r.url())});
await ctx.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===origin&&(u.pathname==='/'||u.pathname.startsWith('/assets/'))&&route.request().method()==='GET'?route.continue():route.abort()});
await ctx.addInitScript(()=>{const ops=[];Object.defineProperty(window,'__qaObserved',{value:ops});
for(const k of ['getItem','setItem','removeItem','clear']){const original=Storage.prototype[k];Storage.prototype[k]=function(...args){ops.push('storage.'+k);return original.apply(this,args)}}
const deny=(obj,name)=>{if(obj&&typeof obj[name]==='function'){obj[name]=()=>{ops.push(name);throw Error('synthetic lab disallows '+name)}}};deny(window,'fetch');deny(indexedDB,'open');deny(indexedDB,'deleteDatabase');deny(navigator.mediaDevices,'getUserMedia');deny(window.speechSynthesis,'speak');if(window.XMLHttpRequest)deny(XMLHttpRequest.prototype,'open');
});
const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(12000);await p.goto(origin+'/?locale='+locale);
const g=id=>p.getByTestId('local-founder-'+id),click=id=>g(id).click(),fill=(id,val)=>g(id).fill(val),select=(id,val)=>g(id).selectOption(val),absent=id=>expect(g(id)).toHaveCount(0);
await click('mode-operate');await fill('offer',offer);await click('step-next');await fill('unit','repair');await fill('quantity','2');await fill('availableMinutes','60');await fill('minutesPerUnit','20');
await click('step-next');await g('scope').locator('summary').click();await fill('work','Fictional workshop');await fill('sell','Different market');await fill('asOf','2031-05-04');await click('cash-estimate');await fill('unitCost','95');await fill('fixedCost','25');await fill('businessCash','400');await click('terms-complete');await click('review-offer');await expect(g('authored-offer')).toHaveText(offer);await click('purchase-toggle');
for(const [field,value] of Object.entries({item:'Fictional wrapping',spec:'Test grade C',unit:'carton',delivery:'Synthetic delivery area',quantity:'3'}))await fill('purchase-'+field,value);
await click('purchase-review');await expect(g('purchase-line')).toBeVisible();await click('purchase-use');await click('cycle-toggle');await click('cycle-replace-quote');
for(const f of ['otherInputs','paidWork','buyerSide','otherUpfront'])await select('cycle-'+f+'-basis','notApplicable');
await select('cycle-paidWork-basis','wholeCycle');await select('cycle-paidWork-charge','paidHelp');await fill('cycle-paidWork-amount','25');await fill('cycle-cap',receipt?'300':'280');await fill('cycle-cash','400');await click('cycle-coverage');await click('cycle-review');
await expect(g('cycle-total')).toBeVisible();await expect(g('decision-basis-source-status')).toHaveAttribute('data-status','fixtureCurrent');await expect(g('decision-basis-evidence')).toHaveAttribute('data-grade','noneAdmitted');await expect(g('cycle-authority')).toHaveAttribute('data-status',receipt?'fitsThisCycle':'overCap');
if(receipt){await click('begin-practice');await click('handover-handedOver');await click('payment-unpaid');await click('next-receipt');await expect(g('receipt')).toHaveAttribute('data-reason','collectionOpen');}
else{await click('customer-open');await click('customer-hypothesis-repeatNeed');await fill('customer-price','90');await click('customer-review-question');await click('customer-finding-observedNotAtPrice');await click('customer-review-finding');await expect(g('customer-result')).toHaveAttribute('data-evidence','noneAdmitted');}
await p.getByTestId('lab-'+operation).click();await expect(g('decision-basis-source-status')).toHaveAttribute('data-status','fixtureRetired');await expect(g('authored-offer')).toHaveText(offer);
await absent('purchase-line');await absent('cycle-total');await absent('begin-practice');
if(receipt){await expect(g('receipt')).toHaveAttribute('data-suggested','revise');await expect(g('decision-basis-outcome')).toHaveAttribute('data-grade','unsettled');await absent('choose-keepRunning');await absent('dated-cycle-toggle');}
else{await expect(g('cycle-paidWork-amount')).toHaveValue('25');await expect(g('cycle-namedPurchase-basis')).toHaveValue('unknown');await expect(g('source-retired-buyer-note')).toBeVisible();await expect(g('cycle-authority')).toHaveAttribute('data-status','reviewRequired');await click('purchase-review');await absent('purchase-line');}
await p.getByTestId('lab-rewind').click();await expect(g('decision-basis-source-status')).toHaveAttribute('data-status','fixtureRetired');await absent('cycle-total');
await click('edit');await click('jump-0');await expect(g('offer')).toHaveValue(offer);await fill('offer',offer+' B');await fill('offer',offer);await click('jump-2');await g('scope').locator('summary').click();await expect(g('work')).toHaveValue('Fictional workshop');await expect(g('sell')).toHaveValue('Different market');await click('review-offer');await absent('cycle-total');await absent('receipt');await click('purchase-toggle');for(const [field,value] of Object.entries({item:'Fictional wrapping',spec:'Test grade C',unit:'carton',delivery:'Synthetic delivery area',quantity:'3'}))await fill('purchase-'+field,value);await click('purchase-review');await absent('purchase-line');await click('amounts-visibility');await expect(p.getByText(offer,{exact:true})).toHaveCount(0);await absent('cycle-total');
assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);assert.deepEqual(await p.evaluate(()=>window.__qaObserved),[]);proof.push({locale,operation,receipt,allChecks:true,synthetic:true});
}finally{await ctx.close()}}
assert.deepEqual(violations,[]);console.log(JSON.stringify({proof,violations,dist},null,2));}finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}})().catch(e=>{console.error(e);process.exitCode=1});
