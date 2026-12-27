const {chromium}=require("playwright");
const {expect}=require("@playwright/test");
const assert=require("node:assert/strict");
const origin="http://127.0.0.1:"+Number(process.env.RENDER_SMOKE_PORT||18430);
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.RENDER_SMOKE_BROWSER?{channel:process.env.RENDER_SMOKE_BROWSER}:{})});
 try {
  for(const locale of ["en","te","hi"]){
   const context=await browser.newContext({serviceWorkers:"allow",viewport:{width:390,height:844}});
   try{
    const violations=[],errors=[];
    context.on("request",req=>{const u=new URL(req.url());if(u.origin!==origin||u.pathname.startsWith("/v1/")||req.method()!=="GET")violations.push(req.method()+" "+u.pathname)});
    await context.route("**/*",r=>{const q=r.request(),u=new URL(q.url());return u.origin===origin&&q.method()==="GET"&&!u.pathname.startsWith("/v1/")?r.continue():r.abort()});
    await context.addInitScript(()=>{
     const a=[];window.__proofNative=a;
     for(const k of ["getItem","setItem","removeItem","clear"]){const original=Storage.prototype[k];Storage.prototype[k]=function(...args){a.push("native storage "+k);return original.call(this,...args)}}
     const native=window.indexedDB;const op=native.open;native.open=function(...args){a.push("native idb");return op.call(this,...args)};
     if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{a.push("media");throw Error("No media")};
     if(window.speechSynthesis)window.speechSynthesis.speak=()=>{a.push("speech");throw Error("No speech")};
    });
    const p=await context.newPage(),g=id=>p.getByTestId(id),click=id=>g(id).click(),fill=(id,v)=>g(id).fill(v);
    p.on("pageerror",e=>errors.push(e.message));
    p.setDefaultTimeout(15000);
    await p.goto(origin+"/#/business");await expect(g("language-start-screen")).toBeVisible();
    await click("start-select-"+locale);await click("audience-adult");
    await expect(g("demo-adult-choice")).toBeVisible();await click("demo-open-workspace");
    await expect(g("fictional-demo-owner")).toBeVisible();await expect(g("cofounder-workspace")).toBeVisible();
    await expect(g("auth-screen")).toHaveCount(0);
    if(locale==="en"){
     await click("cofounder-examples-open");await click("cofounder-example-0");await click("cofounder-example-run");
     await expect(g("cofounder-assistant-reply")).toContainText("fits these time and cash assumptions");
    }
    await click("nav-business");await expect(g("my-business-view")).toBeVisible();
    await click("biz-tab-plan");await click("biz-venture-cases-toggle");
    await expect(g("venture-cases-panel")).toBeVisible();
    await fill("venture-case-label-input","Fictional bag trial");
    await fill("venture-case-work-place-input","Example town");
    await fill("venture-case-skill-input","Example stitching");
    await click("venture-case-create-btn");await expect(g("venture-case-selected")).toBeVisible();
    await fill("venture-quote-label-input","Fictional zip pack");
    await fill("venture-quote-amount-input","2520");
    await click("venture-quote-add-btn");await expect(p.locator("[data-testid^='venture-quote-row-']")).toHaveCount(1);
    await click("venture-build-receipt-btn");await expect(g("venture-decision-receipt")).toBeVisible();
    await p.locator("[data-testid^='venture-quote-withdraw-']").first().click();await expect(g("venture-receipt-stale")).toBeVisible();
    await click("biz-tab-ledger");await click("biz-order-ledger-toggle");await expect(g("order-ledger-projection")).toBeVisible();
    await fill("order-ledger-amount","200");await click("order-ledger-review-btn");await click("order-ledger-confirm-btn");
    await expect(g("ledger-receipt-advance")).toBeVisible();
    await click("header-privacy-toggle");await expect(g("order-ledger-panel")).toHaveCount(0);await click("header-privacy-toggle");
    await click("biz-tab-profit");await expect(g("my-business-view")).toBeVisible();
    await click("f03-use-recorded-unit");await expect(g("f03-recorded-unit-entry")).toBeVisible();
    for(const [field,value] of [["price","120"],["cost","80"],["units","10"],["hours","4"],["time","0.2"],["waste","0"],["overhead","100"]])await fill("f03-unit-"+field,value);
    await g("f03-unit-assumptions").check();
    await click("f03-preview-current");
    await expect(g("f03-actual-profit")).toBeVisible();
    if(locale==="en")await expect(g("f03-actual-profit")).toContainText("300");
    await click("f03-save-scenario-btn");
    await click("biz-tab-ledger");await click("open-money-safety");
    await fill("entry-item-input","Fictional pack");
    await fill("entry-amount-input","100");
    await click("entry-confirm-btn");await expect(g("entry-receipt")).toBeVisible();
    await click("entry-receipt-reverse-btn");await expect(g("entry-receipt-reversed-badge")).toBeVisible();
    await click("entry-receipt-close-btn");
    await click("nav-bill");await expect(g("read-bill-view")).toBeVisible();await click("bill-practice-open");
    await click("nav-business");await expect(g("my-business-view")).toBeVisible();
    await click("biz-tab-schemes");await expect(g("my-business-view")).toBeVisible();
    await click("header-settings-btn");await expect(g("preferences-screen")).toBeVisible();await expect(g("fictional-account-settings")).toBeVisible();
    await expect(g("prefs-pin-input")).toHaveCount(0);
    if(locale==="en"&&process.env.RENDER_DEMO_SCREENSHOT)await p.screenshot({path:process.env.RENDER_DEMO_SCREENSHOT,fullPage:true});
    assert.deepEqual(await p.evaluate(()=>window.__proofNative),[]);assert.deepEqual(violations,[]);assert.deepEqual(errors,[]);
    await click("exit-fictional-demo");await expect(g("language-start-screen")).toBeVisible();await click("start-select-"+locale);await click("audience-learning");
    await expect(g("offline-learning-practice")).toBeVisible();await expect(g("fictional-demo-owner")).toHaveCount(0);
    console.log("Actual fictional workspace, venture/quote/withdrawal, Kirana ledger/review, settings, exit/learning passed: "+locale);
   }finally{await context.close()}
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
