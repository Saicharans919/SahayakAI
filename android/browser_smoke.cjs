// Real desktop Chromium at phone-sized viewports; not Android WebView, TalkBack or device evidence.
const { createRequire }=require("node:module");
const path=require("node:path"), fs=require("node:fs"), assert=require("node:assert/strict");
const dep=createRequire(path.resolve(__dirname,"../frontend/package.json"));
const {chromium}=dep("playwright");
const base=path.join(__dirname,"src/main/web");
const {messages}=require(path.join(base,"journey.js"));
const origin="https://appassets.androidplatform.net";
const map={
  "/index.html":[path.join(base,"index.html"),"text/html"],
  "/journey.css":[path.join(base,"journey.css"),"text/css"],
  "/journey.js":[path.join(base,"journey.js"),"text/javascript"],
  "/home_idli.v1.json":[path.join(__dirname,"../contracts/blueprint-v3/fixtures/home_idli.v1.json"),"application/json"]
};
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{
    for(const [idx,lang] of ["te","hi","en"].entries()){
      const ctx=await browser.newContext({viewport:{width:320,height:640},serviceWorkers:"block"});
      try{
        const external=[],errors=[];const page=await ctx.newPage();
        page.on("pageerror",e=>errors.push(e.message));
        await ctx.route("**/*",route=>{
          const r=route.request(),u=new URL(r.url()),entry=map[u.pathname];
          if(r.method()!=="GET"||u.origin!==origin||u.search||!entry){external.push(r.method()+" "+u.origin+u.pathname);return route.abort();}
          return route.fulfill({status:200,contentType:entry[1]+"; charset=utf-8",body:fs.readFileSync(entry[0])});
        });
        await page.goto(origin+"/index.html#"+lang);
        const btn=k=>page.getByRole("button",{name:messages[k][idx],exact:true});
        await btn("region").waitFor();
        await page.evaluate(()=>{document.documentElement.style.fontSize="200%";});
        const layout=async()=>{
          const metrics=await page.evaluate(()=>({
            overflow:document.documentElement.scrollWidth>window.innerWidth,
            small:[...document.querySelectorAll("button")].filter(x=>{const r=x.getBoundingClientRect();return r.height<48||r.width<48;}).map(x=>x.textContent)
          }));assert.equal(metrics.overflow,false,"horizontal overflow");assert.deepEqual(metrics.small,[],"small controls");
        };
        await layout();await btn("region").click();await layout();await btn("unknown").click();await layout();
        const details=page.locator("summary");await details.click();await page.getByText(/2026-11-01/).waitFor();
        await btn("showbill").click();await layout();assert.ok((await page.locator("main").innerText()).includes("₹5,067"));
        await btn("checkRead").click();await btn("repair").click();await btn("hide").click();assert.ok(!(await page.locator("main").innerText()).includes("₹"));
        await btn("cancel").click();await btn("practicePlan").click();await layout();
        assert.equal(await page.locator("section[lang]").count(),2);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
        console.log(lang+": 320px, 200% type, 48px targets, synthetic office, correction, private bill, cancel + bilingual plan passed.");
      }finally{await ctx.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
