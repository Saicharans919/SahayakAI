const {chromium}=require("playwright");
const {expect}=require("@playwright/test");
const assert=require("node:assert/strict");
const origin="http://127.0.0.1:"+Number(process.env.RENDER_SMOKE_PORT||18430);
const ascii=s=>s.replace(/[\u0966-\u096f\u0c66-\u0c6f]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=0x0c66?0x0c66:0x0966))).replace(/,/g,"");
async function session(browser,run){
 const context=await browser.newContext({serviceWorkers:"allow",viewport:{width:390,height:844}});
 try {
  const violations=[],errors=[];
  context.on("request",req=>{const u=new URL(req.url());if(u.origin!==origin||u.pathname.startsWith("/v1/")||req.method()!=="GET")violations.push(req.method()+" "+u.pathname)});
  await context.route("**/*",r=>{const q=r.request(),u=new URL(q.url());return u.origin===origin&&q.method()==="GET"&&!u.pathname.startsWith("/v1/")?r.continue():r.abort()});
  await context.addInitScript(()=>{
   const a=[];window.__nativeJoined=a;
   for(const k of ["getItem","setItem","removeItem","clear"]){const original=Storage.prototype[k];Storage.prototype[k]=function(...args){a.push("native storage "+k);return original.call(this,...args)}}
   const db=window.indexedDB,op=db.open;db.open=function(...args){a.push("native idb");return op.call(this,...args)};
   if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{a.push("media");throw Error("No media")};
   if(window.speechSynthesis)window.speechSynthesis.speak=()=>{a.push("speech");throw Error("No speech")};
  });
  const p=await context.newPage();p.setDefaultTimeout(16000);p.on("pageerror",e=>errors.push(e.message));
  await run(p);
  assert.deepEqual(await p.evaluate(()=>window.__nativeJoined),[]);
  assert.deepEqual(violations,[]);assert.deepEqual(errors,[]);
 }finally{await context.close()}
}
async function enter(p,l,mode){const g=x=>p.getByTestId(x);await p.goto(origin+"/#/business");await expect(g("language-start-screen")).toBeVisible();await g("start-select-"+l).click();await g("audience-adult").click();await expect(g("demo-adult-choice")).toBeVisible();await g(mode).click();}
const gOf=p=>id=>p.getByTestId(id);
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.RENDER_SMOKE_BROWSER?{channel:process.env.RENDER_SMOKE_BROWSER}:{})});
 try {
  for(const l of ["en","te","hi"]){await session(browser,async p=>{
   const g=gOf(p);const click=id=>g(id).click();const fill=(id,v)=>g(id).fill(v);const amount=async(id,v)=>{await expect(g(id)).toBeVisible();assert.ok(ascii(await g(id).innerText()).includes(v),id+" expected "+v)};
   await enter(p,l,"demo-open-workspace");await click("nav-business");await click("biz-tab-profit");await expect(g("f03-demo-scope")).toBeVisible();
   await click("f03-use-recorded-unit");await expect(g("f03-recorded-unit-entry")).toBeVisible();
   for(const [field,v] of [["price","120"],["cost","80"],["units","10"],["hours","0.50"],["time","0.2"],["waste","0"],["overhead","50"]])await fill("f03-unit-"+field,v);
   await g("f03-unit-assumptions").check();await click("f03-preview-current");await amount("f03-actual-profit","350");await amount("f03-hourly-pay","700");
   await click("f03-lot-use-estimate");await expect(g("f03-lot-hypothetical")).toBeVisible();await click("f03-lot-review");await amount("f03-lot-check","850");await click("f03-lot-run");await expect(g("f03-lot-result")).toBeVisible();await click("f03-lot-close");
   await click("f03-lot-open");await fill("f03-lot-input","11000.00");if(await g("f03-lot-actual-attest").isVisible())await g("f03-lot-actual-attest").check();await click("f03-lot-review");await click("f03-lot-run");await amount("f03-lot-result","1000.00");await click("f03-lot-close");
   await click("f03-open-pair");await g("f03-pair-anchor").check();await fill("f03-pair-b","6");await click("f03-pair-run");await amount("f03-pair-result","530.00");await amount("f03-pair-result","190.00");await amount("f03-pair-result","-320.00");await amount("f03-pair-result","-160.00");
   await click("f03-pair-choose-1");await expect(g("f03-unit-units")).toHaveValue("6");await expect(g("f03-unit-assumptions")).not.toBeChecked();await expect(g("f03-actual-profit")).toHaveCount(0);
   await g("f03-unit-assumptions").check();await click("f03-preview-current");await amount("f03-actual-profit","190");await click("f03-save-scenario-btn");await expect(g("f03-demo-teach-note")).toBeVisible();await click("tb-answer-wrong-profit");await expect(g("teach-back-feedback")).toBeVisible();const wrong=await g("teach-back-feedback").innerText();await click("tb-answer-liability");await expect(g("teach-back-feedback")).not.toHaveText(wrong);await expect(g("teach-back-feedback")).toBeVisible();
   await fill("f03-unit-waste","5");await expect(g("f03-demo-teach-note")).toHaveCount(0);await expect(g("teach-back-feedback")).toHaveCount(0);await g("f03-unit-assumptions").check();await click("f03-preview-current");await expect(g("f03-error")).toBeVisible();await expect(g("f03-actual-profit")).toHaveCount(0);
   await click("header-privacy-toggle");await expect(g("f03-demo-scope")).toHaveCount(0);await expect(g("teach-back-feedback")).toHaveCount(0);
   console.log("Actual profile-scoped fictional ceiling, pair, fresh review, teach-back, unsupported terms and hide passed:",l);
  })}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
