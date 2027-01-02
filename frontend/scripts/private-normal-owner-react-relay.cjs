/* Narrow private ordinary-owner React child transport candidate.
 * No listener, key access, provider calls, arbitrary navigation or API fetches.
 * No executable live entry: a separately reviewed parent must import/run this.
 */
"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path"), readline=require("node:readline");
const { chromium,expect }=require("@playwright/test");
const ORIGIN="http://127.0.0.1:48123";
const headersAllowed=["origin","cookie","x-csrf-token","x-sahayak-audience","content-type","sec-fetch-site",
  "accept-language","authorization","x-sahayak-input-classification"];
const mime={".html":"text/html; charset=utf-8",".js":"application/javascript",".css":"text/css",
  ".svg":"image/svg+xml",".woff":"font/woff",".woff2":"font/woff2",".png":"image/png",".webp":"image/webp",".ico":"image/x-icon",".jpg":"image/jpeg"};
const csp=["default-src 'none'","script-src 'self'","style-src 'self' 'unsafe-inline'","font-src 'self'",
  "img-src 'self' data:","connect-src 'self'","base-uri 'none'","form-action 'self'","frame-src 'none'",
  "worker-src 'none'","media-src 'none'"].join("; ");

async function build(root,dist,mode){
  assert(path.isAbsolute(root)&&path.isAbsolute(dist)&&fs.statSync(dist).isDirectory()&&!fs.readdirSync(dist).length);
  assert(["actual","mock","provider-off"].includes(mode));
  for(const k of Object.keys(process.env))if(k.startsWith("VITE_"))delete process.env[k];
  const live=mode!=="mock";
  Object.assign(process.env,{
    VITE_USE_COOKIE_SESSION:"true",VITE_API_BASE_URL:"",
    VITE_ENABLE_FOUNDER_PLANNER_AUTHENTICATED_LIVE:live?"true":"false",
    VITE_ENABLE_FOUNDER_PLANNER_OWNER_CONTRACT_TEST:live?"false":"true",
    VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API:"false",VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE:"false",
    VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE:"false",VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION:"false",
    VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE:"false",VITE_RENDER_AUTH_TEST:"false",
    VITE_RENDER_READ_ONLY_STAGING:"false",VITE_ENABLE_QA_INSPECTOR:"false",
    VITE_ENABLE_LOCAL_OPENING_VOICE:"false",VITE_ENABLE_LOCAL_DECISION_READ_ALOUD:"false",
    VITE_ENABLE_ORDER_LEDGER_UI:"true"
  });
  const {build: viteBuild}=await import("vite");
  await viteBuild({root,mode:live?"authenticated-owner-planner":"owner-planner-contract-test",
    configFile:path.join(root,"vite.config.ts"),envDir:false,cacheDir:path.join(dist,"cache"),
    build:{outDir:dist,emptyOutDir:true,sourcemap:false},logLevel:"silent"});
}
function assets(dist){
  const known=new Map();
  function walk(dir){
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      const p=path.join(dir,entry.name);assert(!entry.isSymbolicLink());
      if(entry.isDirectory()){if(entry.name!=="cache")walk(p);continue;}
      assert(entry.isFile());
      const type=mime[path.extname(p)];if(!type)continue;
      const relative=path.relative(dist,p).split(path.sep).join("/");
      assert(!relative.includes("..")&&!relative.startsWith("."));
      known.set("/"+relative,{type,body:fs.readFileSync(p)});
    }
  }
  walk(dist);assert(known.has("/index.html")&&[...known.keys()].some(k=>k.endsWith(".js")));
  return known;
}
function makePipe(){
  const input=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
  const iter=input[Symbol.asyncIterator]();
  let id=0,tail=Promise.resolve(),closed=false;
  input.on("close",()=>{closed=true});
  async function read(){
    const r=await iter.next();assert(!r.done&&r.value.length<=800000);return JSON.parse(r.value);
  }
  const write=obj=>process.stdout.write(JSON.stringify(obj)+"\n");
  function exchange(row,probe){
    const next=tail.then(async()=>{
      const n=++id;write({id:n,...row});
      let result=await read();
      if(result.probe){
        assert.equal(result.id,n);assert.match(result.nonce,/^[a-f0-9]{32}$/);
        let ready=false;
        try{ready=Boolean(await probe())}catch{/* HOLD */}
        write({id:n,nonce:result.nonce,ready});
        result=await read();
      }
      assert.equal(result.id,n);
      return result;
    });
    tail=next.catch(()=>{});return next;
  }
  return {read,write,exchange,close:()=>input.close(),isClosed:()=>closed};
}
async function runPrivateOwnerBrowser({root,dist,record,mode,password,pipe}){
  assert(["mock","provider-off","actual"].includes(mode)&&path.isAbsolute(record)&&fs.statSync(record).isDirectory());
  assert.match(password,/^[A-Za-z0-9_-]{20,80}$/);
  assert(pipe&&typeof pipe.exchange==="function");
  await build(root,dist,mode);
  const known=assets(dist);
  const browser=await chromium.launch({headless:mode!=="actual",...(process.platform==="win32"?{channel:"chrome"}:{}),args:[
    "--disable-background-networking","--disable-component-update","--disable-sync","--no-first-run",
    "--dns-prefetch-disable","--host-resolver-rules=MAP * ~NOTFOUND","--proxy-server=http://127.0.0.1:1"]});
  let fatal=false, received=0, witnessed=0, pendingWitness=null, saved=0, reloginNeeded=false, transitioned=false, loggedOut=false, management=null, savedVenture=null, lastActionSerial=0;
  try{
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block",permissions:[],acceptDownloads:false});
    await context.addInitScript(()=>{
      for(const k of ["getUserMedia","getDisplayMedia"]){
        if(navigator.mediaDevices?.[k])navigator.mediaDevices[k]=()=>Promise.reject(Error("Typed proof only"));
      }
      if(window.speechSynthesis)window.speechSynthesis.speak=()=>{throw Error("Typed proof only")};
      navigator.sendBeacon=()=>false;window.open=()=>null;
      // Capture the actual trusted DOM input event BEFORE React deliberately
      // removes its review form while a request is pending. No values leave
      // this browser except via the exact already-gated canonical request.
      let action=null,serial=0;
      const el=id=>document.querySelector('[data-testid="'+id+'"]');
      const text=id=>el(id)?.value??null;
      const checked=id=>el(id)?.checked===true;
      document.addEventListener("click",event=>{
        const button=event.target instanceof Element?event.target.closest("[data-testid]"):null;
        const id=button?.getAttribute("data-testid")||"";
        if(!event.isTrusted||!["cofounder-send-btn","planner-review-task","planner-owner-cash-apply","planner-save-confirmed","owner-planner-resume","owner-planner-transition-send","planner-consent-grant"].includes(id)&&!id.startsWith("planner-consider-"))return;
        action={id,serial:++serial,at:performance.now(),
          input:id==="cofounder-send-btn"?text("cofounder-text-input"):null,
          pool:id==="planner-owner-cash-apply"?text("planner-owner-cash-pool"):null,
          total:id==="planner-owner-cash-apply"?text("planner-owner-cash-total"):null,
          reserve:id==="planner-owner-cash-apply"?text("planner-owner-cash-reserve"):null,
          label:id==="planner-save-confirmed"?text("planner-save-label"):null,
          confirmed:id==="planner-owner-cash-apply"?checked("planner-owner-cash-confirm"):
             id==="planner-save-confirmed"?checked("planner-save-confirm"):
             id==="owner-planner-transition-send"?checked("owner-planner-transition-confirm"):false};
      },true);
      Object.defineProperty(window,"__ownerPipeTrustedAction",{value:()=>action?{...action,age:performance.now()-action.at}:null,writable:false,configurable:false});
    });
    if(context.routeWebSocket)await context.routeWebSocket("**/*",s=>s.close());
    else throw Error("No websocket isolation");
    const page=await context.newPage(),q=id=>page.getByTestId(id),failed=new WeakSet();
    page.on("requestfailed",r=>failed.add(r));page.on("pageerror",()=>fatal=true);
    const visible=async()=>!fatal&&!page.isClosed()&&await page.evaluate(()=>document.visibilityState==="visible");
    async function proveDOM(turn){
      await expect(q("planner-current-turn")).toBeVisible();
      const k=turn.interaction.kind;
      const id={question:"planner-question",options:"planner-options",task:"planner-next-task"}[k];
      assert(id);
      await expect(q(id)).toBeVisible();
      if(k==="question")await expect(q(id)).toContainText(turn.interaction.text);
      if(k==="task"){await expect(q(id)).toContainText(turn.interaction.task.title);await expect(q(id)).toContainText(turn.interaction.task.reason);for(const u of turn.interaction.task.unknowns)await expect(q(id)).toContainText(u);}
      if(k==="options"){
        await expect(q("planner-hypothesis")).toHaveCount(turn.interaction.options.length);
        for(const o of turn.interaction.options){const tile=q("planner-hypothesis").filter({hasText:o.title});await expect(tile).toHaveCount(1);await expect(tile).toContainText(o.reason);for(const u of o.unknowns)await expect(tile).toContainText(u);}
      }
      if(k!=="question"||turn.interaction.text!==turn.reply)await expect(q("planner-reply")).toContainText(turn.reply);
      await expect(q(mode==="mock"?"planner-owner-contract-test":"planner-owner-live")).toBeVisible();
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      return await visible();
    }
    await context.route("**/*",async route=>{
      const request=route.request();
      try{
        const u=new URL(request.url());assert(u.origin===ORIGIN&&!u.username&&!u.password&&!u.hash);
        const target=u.pathname==="/"?"/index.html":u.pathname;
        if(!u.search&&request.method()==="GET"&&known.has(target)){
          const a=known.get(target);await route.fulfill({status:200,headers:{"content-type":a.type,"cache-control":"no-store",
            "content-security-policy":csp,"x-content-type-options":"nosniff","referrer-policy":"no-referrer"},body:a.body});return;
        }
        if(u.pathname==="/favicon.ico"&&!u.search&&request.method()==="GET"){await route.fulfill({status:404,body:""});return;}
        assert(u.pathname.startsWith("/v1/")&&!u.search);
        const all=await request.allHeaders(),headers={};
        for(const k of Object.keys(all))if(/^x-(sahayak|csrf|llm|asr|tts|vlm|model|arena)/.test(k)&&!headersAllowed.includes(k))throw Error("Denied header");
        for(const k of headersAllowed)if(Object.hasOwn(all,k))headers[k]=all[k];
        const result=await pipe.exchange({kind:"request",request:{method:request.method(),url:request.url(),headers,body:request.postData()||""}},
          async()=>{
            if(!await visible()||failed.has(request))return false;
            const path=u.pathname;
            const a=await page.evaluate(()=>window.__ownerPipeTrustedAction?.());
            if(!a||!Number.isInteger(a.serial)||a.serial<=lastActionSerial||a.age>35000)return false;
            const body=request.postDataJSON();
            let valid=false;
            if(path.endsWith("/turn")){
              const expected=body.action.kind==="consider"?"planner-consider-"+body.action.hypothesis_id:
                body.action.kind==="review_task"?"planner-review-task":"cofounder-send-btn";
              valid=a.id===expected&&(typeof body.action.text!=="string"||a.input===body.action.text)&&await q("planner-waiting").isVisible();
            }else if(path.endsWith("/edit")){
              valid=a.id==="planner-owner-cash-apply"&&a.confirmed&&a.pool==="includes_household"&&a.total==="5000"&&a.reserve==="3000"&&await q("planner-waiting").isVisible();
            }else if(path.endsWith("/review-save")){
              valid=a.id==="planner-save-confirmed"&&a.confirmed&&a.label==="Markapur home lunch kitchen"&&await q("planner-waiting").isVisible();
            }else if(path.endsWith("/resume")){
              valid=a.id==="owner-planner-resume"&&await q("owner-planner-saved-case").isVisible();
            }else if(path.endsWith("/transition-to-management")){
              valid=a.id==="owner-planner-transition-send"&&a.confirmed&&await q("owner-planner-saved-case").isVisible();
            }else if(path==="/v1/consents"){
              valid=a.id==="planner-consent-grant"&&await q("planner-owner-live").isVisible();
            }
            if(valid)lastActionSerial=a.serial;
            return valid;

          });
        const reply=result.reply;assert(reply&&Number.isInteger(reply.status)&&typeof reply.body==="string");
        if(reply.cookies?.length)await context.addCookies(reply.cookies);
        if(reply.clearCookies){await context.clearCookies(); if(transitioned)loggedOut=true;else if(saved===1)reloginNeeded=true;}
        await route.fulfill({status:reply.status,headers:reply.headers,body:reply.body});
        if(u.pathname.endsWith("/review-save")&&request.method()==="POST"&&reply.status===200){saved++;savedVenture=JSON.parse(reply.body).venture_id;}
        if(u.pathname.endsWith("/transition-to-management")&&request.method()==="POST"&&reply.status===200){transitioned=true;management=JSON.parse(reply.body);}
        if(u.pathname.endsWith("/turn")&&request.method()==="POST"&&reply.status===200){
          assert(!pendingWitness&&result.witness_nonce);received++;
          pendingWitness={nonce:result.witness_nonce,turn:JSON.parse(reply.body)};
        }
      }catch{fatal=true;try{await route.abort()}catch{/* canceled */}}
    });
    const signIn=async()=>{
    await page.goto(ORIGIN+"/");
    const login=q("auth-screen"),choose=q("start-select-en"),adult=q("audience-adult"),entry=q("blueprint-owner-entry");
    await expect(login.or(choose).or(adult).or(entry).first()).toBeVisible();
    if(await choose.isVisible())await choose.click();
    if(await adult.isVisible())await adult.click();
    if(await entry.isVisible())await entry.click();
    await expect(login).toBeVisible();
    await q("auth-phone-input").fill("9800000001");await q("auth-password-input").fill(password);
    await q("auth-submit-btn").click();
    };
    await signIn();
    if(mode==="provider-off"){
      await expect(q("nav-cofounder").or(q("planner-owner-live")).first()).toBeVisible();
      if(!await q("planner-owner-live").isVisible())await q("nav-cofounder").click();
      await expect(q("planner-owner-live")).toBeVisible();
      await q("cofounder-text-input").fill("I want to open a cloud kitchen at home in Markapur and sell lunch boxes on Zomato. I have Rs 5000, keep Rs 3000 for my home, use at most Rs 2000 for business. I do not want a loan.");
      await q("cofounder-send-btn").click();
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(q("planner-owner-live-reply")).toHaveCount(0);
      assert.equal(received,0);
      const done=await pipe.exchange({kind:"offline-held"},async()=>false);assert.equal(done.ok,true);
      return {received:0,witnessed:0,mode};
    }
    async function witnessPending(){
      if(!pendingWitness)return;
      const {turn,nonce}=pendingWitness;
      assert(await proveDOM(turn));
      const screen=turn.interaction.kind;
      const reply=await pipe.exchange({kind:"witness",nonce,turn_id:turn.turn_id,screen},async()=>proveDOM(turn));
      assert.equal(reply.ok,true);
      if(mode==="actual"){assert(await proveDOM(turn));await page.screenshot({path:path.join(record,"owner-turn-"+received+".png"),fullPage:false});}
      witnessed++;pendingWitness=null;
    }
    if(mode==="mock"){
      const wait=async fn=>expect.poll(fn,{timeout:15000}).toBe(true);
      async function ownerMount(){
        await expect(q("nav-cofounder").or(q("planner-owner-contract-test")).first()).toBeVisible();
        if(!await q("planner-owner-contract-test").isVisible())await q("nav-cofounder").click();
        await expect(q("planner-owner-contract-test")).toBeVisible();
      }
      async function modelAction(action){
        const n=received;
        await action();
        await wait(()=>!fatal&&received===n+1&&pendingWitness!==null);
        await witnessPending();
        assert.equal(received,witnessed);
      }
      async function submit(text){await q("cofounder-text-input").fill(text);await q("cofounder-send-btn").click();}
      async function lang(locale){await q("lang-pill").click();await q("lang-option-"+locale).click();await expect(q("cofounder-workspace")).toHaveAttribute("lang",locale);}
      async function savePlan(rev){
        await q("planner-save-details").click();
        await q("planner-save-label").fill("Markapur home lunch kitchen");
        await expect(q("planner-save-confirmed")).toBeDisabled();
        await q("planner-save-confirm").check();
        await q("planner-save-confirmed").click();
        await wait(()=>!fatal&&saved===rev);
        await expect(q("planner-save-result")).toBeVisible();
      }
      async function business(afterOpen=false){
        const exactItem=q("venture-case-item-"+savedVenture),toggle=q("biz-venture-cases-toggle");
        if(afterOpen){
          // Open-saved already mounts and selects the canonical business. Do
          // not click the nav or toggle while its lazy owner list hydrates.
          await expect(q("venture-case-selected")).toContainText("Markapur home lunch kitchen",{timeout:15000});
          await expect(exactItem).toBeVisible({timeout:15000});
          return;
        }
        await expect(q("nav-business")).toBeVisible();
        if(!await exactItem.isVisible()){
          await q("nav-business").click();
          await expect(exactItem.or(toggle).first()).toBeVisible({timeout:15000});
          if(!await exactItem.isVisible()){
            await expect(toggle).toBeVisible();
            if((await toggle.getAttribute("aria-expanded"))!=="true")await toggle.click();
          }
        }
        await expect(exactItem).toBeVisible({timeout:15000});
        if(!await q("venture-case-selected").isVisible())await exactItem.click();
        await expect(q("venture-case-selected")).toContainText("Markapur home lunch kitchen");
      }
      await ownerMount();
      await modelAction(()=>submit("I want to open a cloud kitchen at home in Markapur and sell lunch boxes on Zomato. I have Rs 5000, keep Rs 3000 for my home, use at most Rs 2000 for business. I do not want a loan."));
      await modelAction(()=>submit("I have a stove and pots at home. I can cook for three hours a day. I have not checked Zomato pickup or food permissions yet."));
      await modelAction(()=>submit("I cannot rent a kitchen or borrow money. Can I first ask nearby shop workers what lunch they buy?"));
      await modelAction(()=>q("planner-consider-opt-home-revised").click());
      await lang("te");
      await modelAction(()=>submit("నేను అప్పు తీసుకోను. ముందుగా ఐదుగురిని భోజనం గురించి అడుగుతాను. డబ్బు ఖర్చు చేయను."));
      await lang("hi");await lang("en");
      await q("planner-owner-cash-details").click();
      await q("planner-owner-cash-pool").selectOption("includes_household");
      await q("planner-owner-cash-total").fill("5000");await q("planner-owner-cash-reserve").fill("3000");
      await expect(q("planner-owner-cash-preview")).toContainText(/2,?000(?:\.00)?/);
      await expect(q("planner-owner-cash-apply")).toBeDisabled();
      await q("planner-owner-cash-confirm").check();await q("planner-owner-cash-apply").click();
      await expect(q("planner-owner-cash-result")).toContainText(/2,?000(?:\.00)?/);
      await expect(q("planner-roadmap-stale")).toBeVisible();
      await modelAction(()=>q("planner-review-task").click());
      await savePlan(1);
      await q("planner-open-saved").click();await business(true);
      // A real logout/relogin will be driven through reviewed DOM below.
      await q("header-settings-btn").click();await expect(q("preferences-screen")).toBeVisible();await q("privacy-logout-purge").click();
      await wait(()=>reloginNeeded&&!fatal);reloginNeeded=false;lastActionSerial=0;await signIn();await business();
      await q("owner-planner-resume").click();
      await expect(q("planner-owner-resumed")).toBeVisible();
      await expect(q("planner-owner-cash-result")).toContainText(/2,?000(?:\.00)?/);
      await modelAction(()=>submit("I asked five people, two liked the idea but nobody has ordered. Keep my Rs 2000 limit and do not borrow. What should I do next?"));
      await expect(q("planner-next-task")).toContainText("Ask what the two interested buyers would need");
      await savePlan(2);
      await q("planner-open-saved").click();await business(true);
      await q("owner-planner-transition-open").click();await q("owner-planner-transition-confirm").check();await q("owner-planner-transition-send").click();
      await wait(()=>management!==null&&!fatal);
      console.error("Private mock stage: management receipt returned");
    }
    // Parent-owned human navigation/consent/actions only. No auto-send or retry.
    // The child sees only ephemeral synthetic login, never a provider key.
    const start=Date.now();
    while(!page.isClosed()&&!fatal&&!loggedOut&&!pipe.isClosed()&&Date.now()-start<900000){
      if(reloginNeeded){reloginNeeded=false;lastActionSerial=0;await signIn();}
      if(pendingWitness){
        await witnessPending();
      }
      if(management){
        await expect(q("owner-planner-management-receipt")).toBeVisible();
        if(mode==="mock")console.error("Private mock stage: management receipt visible");
        const review=await pipe.exchange({kind:"management-witness",venture_id:management.venture_id,revision:management.venture_case_revision},async()=>await visible()&&await q("owner-planner-management-receipt").isVisible());
        assert.equal(review.ok,true);assert.equal(review.clearCookies,true);
        if(mode==="actual"){assert(await visible()&&await q("owner-planner-management-receipt").isVisible());await page.screenshot({path:path.join(record,"owner-management.png"),fullPage:false});}
        await context.clearCookies();loggedOut=true;management=null;
      }
      await new Promise(r=>setTimeout(r,150));
    }
    assert(!fatal&&loggedOut&&transitioned&&saved===2&&received===7&&witnessed===7);
    const done=await pipe.exchange({kind:"done"},async()=>false);assert.equal(done.ok,true);
    return {received,witnessed,mode};
  }finally{await browser.close();}
}
module.exports={build,assets,makePipe,runPrivateOwnerBrowser};
