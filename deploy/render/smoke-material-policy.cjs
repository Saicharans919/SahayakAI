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
const stockIds=["11111111-1111-4111-8111-000000000003","11111111-1111-4111-8111-000000000004","11111111-1111-4111-8111-000000000005"];
const lineId="11111111-1111-4111-8111-000000000002:0";
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.RENDER_SMOKE_BROWSER?{channel:process.env.RENDER_SMOKE_BROWSER}:{})});
 try{for(const l of ["en","te","hi"]){await session(browser,async p=>{
  const g=gOf(p),click=id=>g(id).click(),fill=(id,v)=>g(id).fill(v),select=(id,v)=>g(id).selectOption(v);const value=async(id,v)=>{await expect(g(id)).toBeVisible();assert.ok(ascii(await g(id).innerText()).includes(v),id+" expected "+v)};
  await enter(p,l,"demo-open-workspace");await click("nav-business");await click("biz-tab-ledger");await expect(g("material-demo-scope")).toBeVisible();const seedDay=(await g("material-demo-scope").innerText()).match(/\d{4}-\d{2}-\d{2}/)?.[0];assert.ok(seedDay);
  await click("material-order-open");await fill("material-order-day",seedDay);await select("material-order-line",lineId);await select("material-order-stock",stockIds[0]);
  const recipe=async(out="1",material="3")=>{await fill("material-order-output-basis",out);await fill("material-order-material-basis",material);await g("material-order-attest").check();await click("material-order-review")};
  await recipe();await value("material-order-required","30");await value("material-order-gap","6");await expect(g("material-usable-unknown")).toBeVisible();
  const count=async(total,reserved,unusable,piles="separate")=>{await fill("material-usable-total",total);await fill("material-usable-reserved",reserved);await fill("material-usable-unusable",unusable);await g("material-usable-same").check();await select("material-usable-piles",piles);await click("material-usable-review")};
  await count("20","4","2");await value("material-usable-available","14");await value("material-usable-gap","16");await fill("material-usable-total","");await expect(g("material-usable-gap")).toHaveCount(0);await expect(g("material-usable-unknown")).toBeVisible();
  await count("0","0","0");await value("material-usable-available","0");await value("material-usable-gap","30");await count("20","4","2","overlap");await expect(g("material-usable-unknown")).toBeVisible();await expect(g("material-usable-gap")).toHaveCount(0);
  await select("material-order-stock",stockIds[1]);await expect(g("material-order-result")).toHaveCount(0);await recipe();await value("material-order-gap","30");
  await select("material-order-stock",stockIds[2]);await recipe();await value("material-order-required","30");await expect(g("material-order-gap")).toHaveCount(0);await expect(g("material-usable-unknown")).toBeVisible();
  await select("material-order-stock",stockIds[0]);await recipe("3","1");await expect(g("material-order-result")).toHaveCount(0);await expect(g("material-order-hold")).toBeVisible();
  await recipe();await value("material-order-gap","6");const future=new Date(Date.parse(seedDay+"T00:00:00Z")+86400000).toISOString().slice(0,10);await fill("material-order-day",future);await expect(g("material-order-result")).toHaveCount(0);await expect(g("material-order-line")).toHaveCount(0);
  await click("material-order-close");await click("biz-tab-schemes");await expect(g("f05-demo-no-live-policy")).toBeVisible();await expect(g("desk-demo-scope")).toBeVisible();await click("desk-open");await click("desk-names");
  const checkDesk=async(area,act,date=seedDay)=>{await fill("desk-day",date);await click("desk-load");await select("desk-area",area);await select("desk-act",act);await click("desk-review");await expect(g("desk-notice")).toBeVisible();await click("desk-check");await expect(g("desk-result")).toBeVisible()};
  await checkDesk("0","0");await expect(g("desk-label")).toBeVisible();await value("desk-result","fixture-north-retail-v1");await value("desk-result",seedDay);await expect(g("desk-demo-hold-reason")).toHaveCount(0);
  const reasons=[];for(const [area,act,date] of [["1","0",seedDay],["0","1",seedDay],["1","1",seedDay],["0","0",future]]){await click("desk-edit");await checkDesk(area,act,date);await expect(g("desk-label")).toHaveCount(0);await expect(g("desk-demo-hold-reason")).toBeVisible();reasons.push(await g("desk-demo-hold-reason").innerText())}assert.equal(new Set(reasons).size,4,"scope/date holds must differ, not a generic answer");
  await click("header-privacy-toggle");await expect(g("desk-result")).toHaveCount(0);await expect(g("f05-demo-no-live-policy")).toHaveCount(0);await click("header-privacy-toggle");await click("f05-tab-connect");await expect(g("f05-demo-no-live-policy")).toBeVisible();await expect(g("f05-connect-directory-status")).toBeVisible();
  console.log("Actual material, current usable count, known zero/unknown, exact dated evidence plus four distinct holds, hide and no real I/O passed:",l);
 })}}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
