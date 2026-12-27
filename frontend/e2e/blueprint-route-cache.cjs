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
const routes={child:by('src/features/child_learning/OfflineLearningPractice.tsx'),adult:by('src/features/founder_local_journey/index.tsx'),cofounder:by('src/screens/CoFounderWorkspace.tsx'),business:by('src/screens/MyBusinessView.tsx'),bill:by('src/features/f05_bill/ReadBillView.tsx')};
for(const key of Object.values(routes))assert(!startup.includes(manifest[key].file),'eager route: '+key);
const assetHash=crypto.createHash('sha256').update(fs.readFileSync(path.join(dist,'index.html'))).digest('hex');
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
const ctx=await browser.newContext({serviceWorkers:'allow',locale:'en-IN',permissions:[]});try{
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
const menuResourceFiles=await page.evaluate(()=>performance.getEntriesByType('resource').map(x=>new URL(x.name).pathname.slice(1)));
for(const k of Object.values(routes))assert(!menuResourceFiles.includes(manifest[k].file),'route module requested by selector: '+k);
await ctx.setOffline(true);await page.reload();await page.getByTestId('start-select-en').click();
await page.getByTestId(mode==='child'?'audience-learning':'audience-adult').click();
await page.getByTestId(mode==='child'?'offline-learning-practice':'local-founder-route').waitFor();
const routeFile=manifest[routes[mode]].file;assert(await page.evaluate(f=>performance.getEntriesByType('resource').some(x=>new URL(x.name).pathname==='/' + f),routeFile),'route not loaded after selection');
const probes=await page.evaluate(()=>window.__probes);assert.deepEqual(probes,{mic:0,recognition:0,writes:0});
evidence.push({mode,offline:true,routeFile,precachedFiles:cached.length,probes});
}finally{await ctx.close()}}
assert.deepEqual(prohibited,[]);console.log(JSON.stringify({assetHash,entry:bytes(closure(by('index.html'))),selector:bytes(startup),signedInCofounder:bytes([...new Set([...startup,...closure(routes.cofounder)])]),evidence,prohibited},null,2));
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}})().catch(e=>{console.error(e);process.exitCode=1});
