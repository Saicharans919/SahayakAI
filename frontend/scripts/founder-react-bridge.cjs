/* Private typed operator window. Every HTTP API request travels over this
 * child's pipe to the existing Python ASGI Proof; no listener or fixtures. */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline");
const { chromium, expect } = require("@playwright/test");
const origin = "http://127.0.0.1:48123";
const mode = process.argv[2];
const check = mode === "check";
const root = process.cwd();
const keys = ["origin","cookie","x-csrf-token","x-sahayak-audience","x-sahayak-synthetic-session-id",
  "content-type","sec-fetch-site","authorization","x-sahayak-input-classification","accept-language",
  "x-sahayak-cash-case-id","x-sahayak-cash-snapshot-id","x-sahayak-cash-revision",
  "x-sahayak-cash-as-of","x-sahayak-cash-turn-id","x-sahayak-cash-confirmed"];
const mime = {
  ".html":"text/html; charset=utf-8",".js":"application/javascript",".css":"text/css",
  ".svg":"image/svg+xml",".woff":"font/woff",".woff2":"font/woff2",
  ".png":"image/png",".webp":"image/webp",".ico":"image/x-icon",".jpg":"image/jpeg"
};
const csp = [
  "default-src 'none'","script-src 'self'","style-src 'self' 'unsafe-inline'","font-src 'self'",
  "img-src 'self' data:","connect-src 'self'","base-uri 'none'","form-action 'self'",
  "frame-src 'none'","worker-src 'none'","media-src 'none'"
].join("; ");
const input = readline.createInterface({input:process.stdin,crlfDelay:Infinity});
const iter = input[Symbol.asyncIterator]();
let id = 0, tail = Promise.resolve(), stage = "init";
async function read() {
  const line = await iter.next();
  assert(!line.done && line.value.length <= 800000);
  return JSON.parse(line.value);
}
function write(row) { process.stdout.write(JSON.stringify(row)+"\n"); }
function exchange(row, probe) {
  const next = tail.then(async () => {
    const n = ++id;
    write({id:n,...row});
    let r = await read();
    if (r.probe === true) {
      assert(r.id === n && typeof probe === "function");
      let ready = false;
      try { ready = await probe(); } catch { /* closed browser fails closed */ }
      write({id:n,ready:ready === true});
      r = await read();
    }
    assert.equal(r.id,n);
    return row.kind === "done" ? assert.equal(r.ok,true) : r.reply;
  });
  tail = next.catch(() => {});
  return next;
}
async function build(dist) {
  for (const k of Object.keys(process.env)) if (k.startsWith("VITE_")) delete process.env[k];
  Object.assign(process.env,{
    VITE_RENDER_AUTH_TEST:"true",VITE_RENDER_READ_ONLY_STAGING:"false",
    VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION:"true",VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE:"false",
    VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE:"false",VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API:"false",
    VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE:"false",VITE_USE_COOKIE_SESSION:"true",VITE_API_BASE_URL:"",
    VITE_ENABLE_LOCAL_OPENING_VOICE:"false",VITE_ENABLE_LOCAL_DECISION_READ_ALOUD:"false",
    VITE_ENABLE_QA_INSPECTOR:"false",VITE_ENABLE_FOUNDER_CANVAS:"false",
    VITE_ENABLE_FOUNDER_LOCAL_JOURNEY:"false"
  });
  const {build}=await import("vite");
  // Never load the checkout .env (Vite config defaults to its parent).
  await build({root,mode:"private-planner-session-proof",configFile:path.join(root,"vite.config.ts"),
    envDir:false,publicDir:false,cacheDir:path.join(dist,"cache"),
    build:{outDir:dist,emptyOutDir:true,sourcemap:false},logLevel:"silent"});
}
function assets(dist) {
  const known = new Map();
  function walk(dir) {
    for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
      const p=path.join(dir,entry.name);
      if (entry.isDirectory()) { if(entry.name!=="cache")walk(p);continue; }
      assert(entry.isFile()&&!entry.isSymbolicLink());
      const type=mime[path.extname(p)];
      if (!type) continue;
      const rel=path.relative(dist,p).split(path.sep).join("/");
      assert(!rel.includes("..")&&!rel.startsWith("."));
      known.set("/"+rel,{type,body:fs.readFileSync(p)});
    }
  }
  walk(dist);
  assert(known.has("/index.html") && [...known].some(([k])=>k.endsWith(".js")));
  return known;
}
async function run() {
  assert(mode==="check"||mode==="actual");
  const init=await read();
  assert(typeof init.password==="string" && /^[A-Za-z0-9_-]{20,80}$/.test(init.password));
  assert(init.record===null||path.isAbsolute(init.record));
  assert(check?init.record===null:typeof init.record==="string");
  assert(path.isAbsolute(init.dist)&&fs.statSync(init.dist).isDirectory()&&fs.readdirSync(init.dist).length===0);
  const dist=init.dist;
  let browser;
  const stop=async()=>{try{if(browser)await browser.close()}finally{process.exit(1)}};
  process.once("SIGTERM",stop);process.once("SIGINT",stop);
  try {
    stage = "build";
    await build(dist);
    const known=assets(dist);
    stage = "launch";
    const linuxChrome=process.platform==="linux"&&!fs.existsSync(chromium.executablePath())&&fs.existsSync("/usr/lib/chromium/chromium")?"/usr/lib/chromium/chromium":null;
    browser=await chromium.launch({headless:check,...(linuxChrome?{executablePath:linuxChrome}:process.platform==="linux"?{}:{channel:"chrome"}),
      args:["--disable-background-networking","--disable-component-update","--disable-sync","--no-first-run","--dns-prefetch-disable","--host-resolver-rules=MAP * ~NOTFOUND"]});
    const context=await browser.newContext({viewport:{width:430,height:900},serviceWorkers:"block",permissions:[],acceptDownloads:false});
    await context.addInitScript(()=>{
      for(const k of ["getUserMedia","getDisplayMedia"]){
        if(navigator.mediaDevices?.[k])navigator.mediaDevices[k]=()=>Promise.reject(new Error("Typed proof only"));
      }
      if(window.speechSynthesis)window.speechSynthesis.speak=()=>{throw Error("Typed proof only")};
      navigator.sendBeacon=()=>false;
      window.open=()=>null;
    });
    if (context.routeWebSocket) await context.routeWebSocket("**/*",socket=>socket.close());
    const page=await context.newPage(),q=name=>page.getByTestId(name);
    const failed=new WeakSet(),errors=[];
    let turns=0, witness=0, loggedOut=false, fatal=false;
    page.on("requestfailed",req=>failed.add(req));
    page.on("pageerror",()=>errors.push("pageerror"));
    page.setDefaultTimeout(25000);
    await context.route("**/*", async route=>{
      const req=route.request();
      try {
        const u=new URL(req.url());
        if(u.origin!==origin || u.username || u.password || u.hash)throw Error("wrong-origin");
        const target=u.pathname==="/"?"/index.html":u.pathname;
        if(!u.search&&req.method()==="GET"&&known.has(target)){
          const asset=known.get(target);
          await route.fulfill({status:200,headers:{"content-type":asset.type,"cache-control":"no-store",
            "content-security-policy":csp,"x-content-type-options":"nosniff","referrer-policy":"no-referrer"},body:asset.body});
          return;
        }
        if(!u.search&&req.method()==="GET"&&u.pathname==="/favicon.ico"){await route.fulfill({status:404,body:""});return}
        if(!u.pathname.startsWith("/v1/"))throw Error("path-denied");
        const all=await req.allHeaders(),headers={};
        for(const k of Object.keys(all))if(/^x-(sahayak|csrf|llm|asr|tts|vlm|model|arena)/.test(k)&&!keys.includes(k))throw Error("header-denied");
        for(const k of keys)if(Object.hasOwn(all,k))headers[k]=all[k];
        const reply=await exchange({kind:"request",request:{method:req.method(),url:req.url(),headers,body:req.postData()||""}},
          async()=>!fatal&&!page.isClosed()&&!failed.has(req)&&await page.evaluate(()=>
            document.visibilityState==="visible"&&Boolean(document.querySelector('[data-testid="private-planner-entry"]'))
              &&(!!document.querySelector('[data-testid="planner-waiting"]')
                ||!!document.querySelector('[data-testid="planner-cash-stop"]'))
              &&!document.querySelector('[data-testid="private-session-held"]')));
        assert(reply&&typeof reply.body==="string"&&Number.isInteger(reply.status));
        if(reply.cookies.length)await context.addCookies(reply.cookies);
        if(reply.clearCookies)await context.clearCookies();
        await route.fulfill({status:reply.status,headers:reply.headers,body:reply.body});
        if(u.pathname.endsWith("/turn")&&req.method()==="POST"&&reply.status===200)turns++;
        if(u.pathname==="/v1/auth/logout"&&reply.status===200)loggedOut=true;
      }catch{
        fatal=true;
        try{await route.abort()}catch{/* already canceled */}
      }
    });
    stage = "app-entry";
    await page.goto(origin+"/");
    await expect(q("language-start-screen")).toBeVisible();
    await q("start-select-hi").click();
    stage = "login-view";
    await q("auth-test-sign-in").click();
    await expect(q("auth-screen")).toBeVisible();
    await q("auth-phone-input").selectOption("0000000001");
    await q("auth-password-input").fill(init.password);
    init.password=null;
    stage = "auth-hydration";
    await q("auth-submit-btn").click();
    await expect(q("private-session-open")).toBeVisible();
    await expect(q("private-session-proof")).toHaveCount(0);
    if(check){
      stage = "offline-live-gate";
      await q("private-session-open").click();
      await expect(q("private-session-held")).toBeVisible();
      assert.equal(turns,0);
      await exchange({kind:"witness",turns:0,held:true,screen:null});
      stage = "logout";
      await q("private-planner-exit").click();
      await expect.poll(()=>loggedOut).toBe(true);
    } else {
      const start=Date.now();
      while(!loggedOut){
        assert(!fatal&&!page.isClosed()&&Date.now()-start<900000);
        if(turns>witness){
          await expect(q("private-session-proof")).toContainText("("+turns+")");
          const filename="react-turn-"+turns+".png";
          await page.screenshot({path:path.join(init.record,filename),fullPage:true});
          await exchange({kind:"witness",turns,held:false,screen:filename});
          witness=turns;
        }
        await new Promise(r=>setTimeout(r,150));
      }
      assert.equal(witness,3);
    }
    assert(!fatal&&errors.length===0);
    await exchange({kind:"done"});
  }finally{
    if(browser)await browser.close();
    process.removeListener("SIGTERM",stop);process.removeListener("SIGINT",stop);
    input.close();
  }
}
async function buildCheck(){
  input.close();
  const dist=fs.mkdtempSync(path.join(os.tmpdir(),"sahayak-react-build-check-"));
  try{await build(dist);assets(dist);console.error("PASS private real React build (no browser or provider)")}finally{fs.rmSync(dist,{recursive:true,force:true})}
}
(mode==="build-check"?buildCheck():run()).catch(()=>{if(check||mode==="build-check")console.error("HELD private React stage: "+stage);process.exitCode=1;input.close()});
