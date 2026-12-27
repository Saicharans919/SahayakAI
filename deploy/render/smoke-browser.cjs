// Run with a local installed Playwright Chromium against the isolated container.
// No real data, credentials or provider calls. Example: node deploy/render/smoke-browser.cjs
const { chromium } = require("playwright");
const { expect } = require("@playwright/test");
const assert = require("node:assert/strict");
const http = require("node:http");
const port = Number(process.env.RENDER_SMOKE_PORT || 18430);
assert(Number.isInteger(port) && port >= 1024 && port <= 65535, "A nonreserved loopback port is required");
const origin = "http://127.0.0.1:" + port;
const browserChannel = process.env.RENDER_SMOKE_BROWSER;
assert(!browserChannel || ["chrome", "msedge"].includes(browserChannel), "Use local Playwright Chromium, Chrome or Edge");
async function denyRaw(path, method = "GET") {
  const status = await new Promise((resolve, reject) => {
    const req = http.request(origin, { path, method }, res => {res.resume();resolve(res.statusCode);});
    req.on("error", reject);req.end();
  });
  assert([403,404].includes(status), method+" "+path+" "+status);
}
(async () => {
  for(const path of ["/v1%2fauth/register","/v1/auth/login/","/v1%252fauth/login","/%76%31/config/bootstrap","/health%2f","//v1/auth/me","/v1/config/bootstrap?private=synthetic","/v1/auth/me","/docs","/openapi.json","/qa"])await denyRaw(path);
  for(const path of ["/v1/auth/register","/v1/auth/login","/v1/config/bootstrap","/ready","/v1/ops/transactions","/v1/compiler/tts"])await denyRaw(path,"POST");
  const browser=await chromium.launch({headless:true, ...(browserChannel ? {channel:browserChannel} : {})});const cases=[];
  try {
    for(const [locale,audience] of [["te","adult"],["hi","learning"],["en","adult"]]){
      const context=await browser.newContext({serviceWorkers:"allow",viewport:{width:360,height:800},locale:"en-IN"});
      try{
        const requests=[],errors=[];
        context.on("request",req=>{const url=new URL(req.url());if(url.origin!==origin||url.pathname.startsWith("/v1/")||req.method()!=="GET")requests.push(req.method()+" "+req.url());});
        await context.route("**/*",route=>{const req=route.request(),u=new URL(req.url());return u.origin===origin&&req.method()==="GET"&&!u.pathname.startsWith("/v1/")?route.continue():route.abort();});
        await context.addInitScript(()=>{
          const calls=[];window.__isolatedProof=calls;
          for(const k of ["getItem","setItem","removeItem","clear"]){const original=Storage.prototype[k];Storage.prototype[k]=function(...a){calls.push("storage."+k);return original.apply(this,a);};}
          if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{calls.push("microphone");throw Error("device denied");};
          for(const k of ["SpeechRecognition","webkitSpeechRecognition"])Object.defineProperty(window,k,{configurable:true,value:class{constructor(){calls.push("recognition");throw Error("device denied");}}});
          const open=indexedDB.open;indexedDB.open=function(...a){calls.push("indexedDB.open");return open.apply(this,a);};
        });
        const p=await context.newPage();p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(16000);
        const g=id=>p.getByTestId("local-founder-"+id),click=id=>g(id).click(),fill=(id,v)=>g(id).fill(v);
        await p.goto(origin+"/#/business");await expect(p.getByTestId("fictional-stage-notice")).toBeVisible();
        await expect(p.getByTestId("language-start-screen")).toBeVisible();
        await p.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.active,{},{timeout:25000});
        if(!(await p.evaluate(()=>!!navigator.serviceWorker.controller))){await p.reload();await expect(p.getByTestId("language-start-screen")).toBeVisible();}
        await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
        await context.setOffline(true);await p.reload();await expect(p.getByTestId("language-start-screen")).toBeVisible();
        await p.getByTestId("start-select-"+locale).click();await p.getByTestId("audience-"+audience).click();if(audience==="adult")await p.getByTestId("demo-start-guided").click();
        await expect(p.getByTestId("fictional-stage-notice")).toBeVisible();
        if(audience==="learning"){await expect(p.getByTestId("offline-learning-practice")).toBeVisible();await p.getByTestId("offline-learning-two").click();}
        else {
          await expect(g("route")).toBeVisible();await expect(p.getByTestId("blueprint-owner-entry")).toBeVisible();
          await click("mode-critique");await fill("offer","Fictional bag repair");await click("step-next");await fill("unit","repair");await fill("quantity","1");await fill("availableMinutes","60");await fill("minutesPerUnit","20");await click("step-next");await click("cash-noSpend");await click("review-offer");
          await expect(g("authored-offer")).toHaveText("Fictional bag repair");await click("begin-practice");await click("handover-handedOver");await click("payment-unpaid");await click("next-receipt");
          await expect(g("receipt")).toHaveAttribute("data-reason","collectionOpen");
          await expect(g("open-records")).toBeVisible();await click("amounts-visibility");await expect(p.getByText("Fictional bag repair",{exact:true})).toHaveCount(0);
        }
        await expect(p.getByTestId("auth-screen")).toHaveCount(0);
        assert.deepEqual(await p.evaluate(()=>window.__isolatedProof),[]);assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
        cases.push({locale,audience,offline:true,requests,errors});
      }finally{await context.close();}
    }
    console.log(JSON.stringify({passed:cases.length,cases,rawIngress:"17 paths denied"},null,2));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
