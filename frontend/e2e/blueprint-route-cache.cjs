// Run from frontend after 'vite build --manifest --outDir node_modules/.cache/<candidate>'.
// Local static assets only. No API, credentials, device speech, or microphone.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),zlib=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const baseDir=path.resolve('node_modules/.cache'), dist=path.resolve(process.argv[2]||'');
assert(dist.startsWith(baseDir+path.sep),'use a generated candidate inside frontend/node_modules/.cache');
const manifest=JSON.parse(fs.readFileSync(path.join(dist,'.vite','manifest.json'),'utf8'));
const entries=Object.entries(manifest), by=(name)=>{const matches=entries.filter(([k,v])=>k===name||v.name===name);assert.equal(matches.length,1,name);return matches[0][0]};
const closure=(...roots)=>{const seen=new Set();function visit(k){if(seen.has(k))return;seen.add(k);for(const d of manifest[k].imports||[])visit(d)};roots.forEach(visit);return [...seen].map(k=>manifest[k].file).filter(s=>s.endsWith('.js'))};
const bytes=files=>{let raw=0,gzip=0;for(const f of files){const b=fs.readFileSync(path.join(dist,f));raw+=b.length;gzip+=zlib.gzipSync(b).length}return {raw,gzip,files}};
const startup=closure(by('index.html'),by('BlueprintApp'),by('ErrorBoundary'));
const optional=by('src/features/founder_local_journey/reviewed-purchase-line.tsx');
// Rollup can label a dynamic entry as a shared chunk when its model helpers
// are also used by a deferred child. Resolve by exact graph edge, not a hash/name.
const adultCandidates=(manifest[by('BlueprintApp')].dynamicImports||[]).filter(k=>manifest[k].dynamicImports?.includes(optional));
assert.equal(adultCandidates.length,1,'unique founder entry -> deferred purchase edge');
const routes={child:by('src/features/child_learning/OfflineLearningPractice.tsx'),adult:adultCandidates[0],cofounder:by('src/screens/CoFounderWorkspace.tsx'),business:by('src/screens/MyBusinessView.tsx'),bill:by('src/features/f05_bill/ReadBillView.tsx')};
for(const key of Object.values(routes))assert(!startup.includes(manifest[key].file),'eager route: '+key);
const adultInitial=closure(routes.adult);
const optionalClosure=closure(optional);
const optionalAdded=optionalClosure.filter(f=>!adultInitial.includes(f));
assert(manifest[routes.adult].dynamicImports?.includes(optional),'missing explicit deferred purchase import');
assert(!adultInitial.includes(manifest[optional].file),'purchase tool on founder critical path');
assert(optionalAdded.length>0,'expected separately requested optional module');
const assetHash=crypto.createHash('sha256').update(fs.readFileSync(path.join(dist,'index.html'))).digest('hex');
const graphProof={assetHash,entry:bytes(closure(by('index.html'))),selector:bytes(startup),
  adultInitial:bytes([...new Set([...startup,...adultInitial])]),deferredPurchaseAdded:bytes(optionalAdded)};
if(process.argv.includes('--manifest-only')){
  // Useful when a browser is unavailable. This checks build graph and installed
  // Workbox manifest only, NOT browser fetch, execution, cache or timings.
  const sw=fs.readFileSync(path.join(dist,'sw.js'),'utf8');
  const precache=[...sw.matchAll(/url:"([^" ]+)"/g)].map(m=>m[1]);
  assert(precache.length>0,'no generated precache entries');
  for(const f of optionalClosure)assert(precache.includes(f),'missing deferred tool/import precache: '+f);
  const selectorText=startup.map(f=>fs.readFileSync(path.join(dist,f),'utf8')).join('\n');
  assert(!selectorText.includes(path.basename(manifest[optional].file)),'optional chunk in selector preload');
  console.log(JSON.stringify({...graphProof,precacheEntries:precache.length,mode:'manifest_only_no_browser'},null,2));
  process.exit(0);
}
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.woff':'font/woff'};
const prohibited=[];let origin;
const server=http.createServer((req,res)=>{try{const u=new URL(req.url,origin),p=path.resolve(dist,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
if(!p.startsWith(dist+path.sep)||req.method!=='GET'||/^\/(?:v1|api)\//.test(u.pathname)){prohibited.push(req.method+' '+u.pathname);res.writeHead(403).end();return}
if(!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404).end();return}
res.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream','cache-control':'no-cache'});fs.createReadStream(p).pipe(res);
}catch{res.writeHead(400).end()}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({headless:true});const evidence=[];
for(const mode of ['child','adult']){
const ctx=await browser.newContext({serviceWorkers:'allow',locale:'en-IN',permissions:[],viewport:{width:320,height:700}});try{
ctx.on('request',req=>{const u=new URL(req.url());if((u.protocol==='https:'||u.protocol==='http:')&&(u.origin!==origin||/^\/(?:v1|api)\//.test(u.pathname)))prohibited.push(req.method()+' '+u.origin+u.pathname)});
await ctx.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===origin&&!/^\/(?:v1|api)\//.test(u.pathname)?route.continue():route.abort()});
await ctx.addInitScript(()=>{window.__probes={mic:0,recognition:0,writes:0};if(navigator.mediaDevices)Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:()=>{window.__probes.mic++;return Promise.reject(Error('no device'))}});
for(const k of ['SpeechRecognition','webkitSpeechRecognition'])Object.defineProperty(window,k,{configurable:true,value:class{constructor(){window.__probes.recognition++;throw Error('no recognition')}}});
const original=Storage.prototype.setItem;Storage.prototype.setItem=function(...a){window.__probes.writes++;return original.apply(this,a)}});
const page=await ctx.newPage();page.setDefaultTimeout(16000);await page.goto(origin);await page.getByTestId('language-start-screen').waitFor();
await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.active,{},{timeout:24000});
if(!(await page.evaluate(()=>!!navigator.serviceWorker.controller))){await page.reload();await page.getByTestId('language-start-screen').waitFor()}
await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
const cached=await page.evaluate(async()=>{const result=[];for(const k of await caches.keys()) for(const req of await (await caches.open(k)).keys()) result.push(new URL(req.url).pathname.slice(1));return [...new Set(result)]});
for(const k of Object.values(routes))assert(cached.includes(manifest[k].file),'missing precache: '+k);
for(const f of optionalClosure)assert(cached.includes(f),'missing deferred tool/import precache: '+f);
const menuResourceFiles=await page.evaluate(()=>performance.getEntriesByType('resource').map(x=>new URL(x.name).pathname.slice(1)));
for(const k of Object.values(routes))assert(!menuResourceFiles.includes(manifest[k].file),'route module requested by selector: '+k);
assert(!menuResourceFiles.includes(manifest[optional].file),'purchase tool requested by selector');
await ctx.setOffline(true);await page.reload();await page.getByTestId('start-select-en').click();
await page.getByTestId(mode==='child'?'audience-learning':'audience-adult').click();
await page.getByTestId(mode==='child'?'offline-learning-practice':'local-founder-route').waitFor();
const routeFile=manifest[routes[mode]].file;assert(await page.evaluate(f=>performance.getEntriesByType('resource').some(x=>new URL(x.name).pathname==='/' + f),routeFile),'route not loaded after selection');
let deferredReached=false;
if(mode==='adult'){
  const g=n=>page.getByTestId('local-founder-'+n);
  const loaded=()=>page.evaluate(f=>performance.getEntriesByType('resource').some(x=>new URL(x.name).pathname==='/' + f),manifest[optional].file);
  assert(!await loaded(),'optional purchase tool fetched with first founder screen');
  await g('mode-critique').click();await g('offer').fill('Fictional bag repair');
  await g('step-next').click();await g('unit').fill('bag');await g('quantity').fill('2');
  await g('step-next').click();await g('cash-noSpend').click();
  assert(!await loaded(),'cost tool fetched before reviewed plan');
  await g('review-offer').click();await g('accepted').waitFor({state:'attached'});
  await g('purchase-toggle').waitFor({state:'attached'});
  assert(await loaded(),'deferred purchase tool not loaded on offline review');
  // This is an optional reviewed-cost disclosure, not permission to spend.
  const toggle=g('purchase-toggle');
  if(!await toggle.isVisible())await g('review-details').click();
  await toggle.click();await g('purchase-evidence').waitFor();
  assert.equal(await g('purchase-evidence').getAttribute('data-status'),'unknown');
  assert.equal(await g('purchase-verified-total').getAttribute('data-status'),'unknown');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'320px optional tool overflow');
  deferredReached=true;
}
const probes=await page.evaluate(()=>window.__probes);assert.deepEqual(probes,{mic:0,recognition:0,writes:0});
evidence.push({mode,offline:true,routeFile,precachedFiles:cached.length,deferredReached,probes});
}finally{await ctx.close()}}
assert.deepEqual(prohibited,[]);console.log(JSON.stringify({assetHash,entry:bytes(closure(by('index.html'))),selector:bytes(startup),signedInCofounder:bytes([...new Set([...startup,...closure(routes.cofounder)])]),adultInitial:bytes([...new Set([...startup,...adultInitial])]),deferredPurchaseAdded:bytes(optionalAdded),evidence,prohibited},null,2));
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}})().catch(e=>{console.error(e);process.exitCode=1});
