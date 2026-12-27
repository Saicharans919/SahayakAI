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
 try{
  for(const l of ["en","te","hi"]){
   for(const i of [0,1,2]){
    await session(browser,async p=>{
     const g=gOf(p);await enter(p,l,"demo-open-workspace");
     await g("cofounder-examples-open").click(); await g("cofounder-example-"+i).click();await g("cofounder-example-run").click();
     await expect(g("cofounder-assistant-reply")).toBeVisible();
     const reply=ascii(await g("cofounder-assistant-reply").innerText());
     if(i<2){assert.match(reply,/[₹]\s*900/);assert.match(reply,i===0?/[₹]\s*1000/:/[₹]\s*400/);assert.ok(reply.includes(i===0?"12":"6"));}
     else {assert.doesNotMatch(reply,/[₹]\s*900/);assert.ok(reply.includes("10"))}
     console.log("Joined deterministic decision visible:",l,i);
    });
   }
   await session(browser,async p=>{
    const g=gOf(p),j=x=>g("local-founder-"+x);await enter(p,l,"demo-start-guided");
    await j("mode-critique").click(); await j("offer").fill("Fictional pouch repair");await j("step-next").click();
    await j("unit").fill("repair");await j("quantity").fill("1");await j("availableMinutes").fill("60");await j("minutesPerUnit").fill("20");await j("step-next").click();
    await j("cash-noSpend").click();await j("review-offer").click();await j("begin-practice").click();await j("handover-handedOver").click();await j("payment-unpaid").click();await j("next-receipt").click();
    await expect(j("demo-transfer-case")).toHaveCount(0);await j("choose-notYet").click();
    await expect(j("demo-handoff-review")).toBeVisible();await j("demo-transfer-case").click();
    await expect(g("fictional-demo-owner")).toBeVisible();await expect(g("demo-joined-case")).toBeVisible();
    if(!await g("my-business-view").isVisible())await g("nav-business").click();
    await g("biz-tab-plan").click();
    if(!await g("venture-cases-panel").isVisible())await g("biz-venture-cases-toggle").click();
    await expect(g("venture-case-selected")).toBeVisible();await expect(g("venture-case-selected")).toContainText("Fictional pouch repair");
    await expect(g("venture-case-authored-text")).toBeVisible();
    await g("venture-build-receipt-btn").click();await expect(g("venture-decision-receipt")).toHaveAttribute("data-verdict","needs_more_facts");
    await g("biz-tab-ledger").click();await g("biz-order-ledger-toggle").click();await expect(g("order-ledger-projection")).toBeVisible();
    await expect(g("ledger-credit")).toContainText("0");
    await g("order-ledger-amount").fill("200");await g("order-ledger-review-btn").click();await g("order-ledger-confirm-btn").click();await expect(g("ledger-receipt-advance")).toBeVisible();
    await g("order-ledger-event-type").selectOption("handover_settlement");
    await g("ledger-alloc-advance").fill("200");await g("ledger-alloc-cash").fill("0");await g("ledger-alloc-digital").fill("0");await g("ledger-alloc-credit").fill("1000");
    await g("order-ledger-review-btn").click();await g("order-ledger-confirm-btn").click();
    await expect(g("ledger-receipt-handover_settlement")).toBeVisible();
    await expect(g("f04-due-records")).toBeVisible();
    assert.match(ascii(await g("f04-due-records").innerText()),/1000/);
    await g("order-ledger-event-type").selectOption("credit_collection");await g("order-ledger-amount").fill("250.5");await g("order-ledger-review-btn").click();await g("order-ledger-confirm-btn").click();await expect(g("ledger-receipt-credit_collection")).toBeVisible();
    await expect.poll(async()=>ascii(await g("f04-due-records").innerText())).toContain("749.50");
    await g("order-ledger-event-type").selectOption("collection_reversal");await g("order-ledger-linked-event").selectOption({index:1});await g("order-ledger-amount").fill("250.5");await g("order-ledger-review-btn").click();await g("order-ledger-confirm-btn").click();await expect(g("ledger-receipt-collection_reversal")).toBeVisible();
    await expect.poll(async()=>ascii(await g("f04-due-records").innerText())).toContain("1000");
    await g("exit-fictional-demo").click();await expect(g("language-start-screen")).toBeVisible();
    console.log("Deliberate same-case import and visible credit refresh/reversal:",l);
   });
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
