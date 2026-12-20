// On-host checks for the packaged Android *web surface* (not a device test).
// Run after the repo's ordinary frontend dev dependencies are present.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const local = createRequire(path.resolve(__dirname, "../frontend/package.json"));
const { JSDOM } = local("jsdom");
const base = path.join(__dirname, "src/main/web");
const script = fs.readFileSync(path.join(base, "journey.js"), "utf8");
const html = fs.readFileSync(path.join(base, "index.html"), "utf8");
const { facts, messages } = require(path.join(base, "journey.js"));
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, "../contracts/blueprint-v3/fixtures/home_idli.v1.json"), "utf8").replace(/^\uFEFF/,""));
const locales = ["te", "hi", "en"];
function copy(){return JSON.parse(JSON.stringify(fixture));}

test("shared integers, corrected reserve, discrepancy and invalid input", () => {
  assert.equal(facts(fixture).sum,906700);assert.equal(facts(fixture).gap,506700);
  assert.equal(facts(fixture,true).available,300000);assert.equal(facts(fixture,true).gap,606700);
  for(const edit of [f=>f.bill.rows[0].line_paise++, f=>f.bill.rows[0].quantity=0.01,
      f=>f.money.available_paise+=100, f=>f.location.confirmation_required=false]){
    const wrong=copy();edit(wrong);assert.throws(()=>facts(wrong));
  }
});
async function open(locale,data){
  const dom=new JSDOM(html,{url:"https://appassets.androidplatform.net/index.html#"+locale,runScripts:"outside-only"});
  const requests=[];
  dom.window.fetch=async(url,options)=>{requests.push([url,options]);return {ok:true,json:async()=>data};};
  dom.window.eval(script);
  await new Promise(resolve=>setImmediate(resolve));
  return { dom, requests, doc:dom.window.document, text:()=>dom.window.document.body.textContent,
    click:key=>{const b=[...dom.window.document.querySelectorAll("button")].find(x=>x.textContent===messages[key][locales.indexOf(locale)]);assert.ok(b,key);b.click();}};
}
for(const locale of locales){
  test(locale+": both budget paths, private amounts, offline office, cancel, repeat with zero writes",async()=>{
    const e=await open(locale,fixture);
    try{
      assert.equal(e.doc.documentElement.lang,locale);assert.ok(e.text().includes("₹4,000"));
      e.click("change");assert.ok(e.text().includes("₹3,000"));e.click("region");e.click("unknown");
      assert.ok(e.text().includes(fixture.office.script[locale]));e.click("showbill");
      assert.ok(e.text().includes("₹9,067"));assert.ok(e.text().includes("₹6,067"));
      e.click("checkRead");assert.ok(e.text().includes("₹1,500"));e.click("repair");
      e.click("hide");assert.ok(!e.text().includes("₹"));e.click("cancel");assert.ok(e.text().includes(messages.nothing[locales.indexOf(locale)]));
      e.click("practicePlan");assert.equal(e.doc.querySelectorAll("section").length,2);assert.ok(!e.text().includes("₹"));e.click("back");
      e.click("retry");assert.ok(!e.text().includes("₹"));e.click("show");e.click("region");e.click("confirmed");e.click("showbill");
      assert.ok(e.text().includes("₹5,067"));assert.equal(e.requests.length,1);assert.equal(e.requests[0][0],"home_idli.v1.json");
      assert.equal(e.requests[0][1].credentials,"omit");assert.equal(e.dom.window.localStorage.length,0);
    }finally{e.dom.window.close();}
  });
}
test("malformed fixture fails closed, without amounts or actions",async()=>{
  const f=copy(); f.bill.total_paise=1;
  const e=await open("en",f);
  try{assert.equal(e.doc.querySelectorAll("button").length,0);assert.ok(!e.text().includes("₹"));assert.ok(e.text().includes(messages.unavail[2]));}
  finally{e.dom.window.close();}
});
test("no Android capabilities; learner does not load the adult view or adult data",()=>{
  const manifest=fs.readFileSync(path.join(__dirname,"src/main/AndroidManifest.xml"),"utf8");
  const java=fs.readFileSync(path.join(__dirname,"src/main/java/in/sahayakai/localfixture/FixtureActivity.java"),"utf8");
  assert.doesNotMatch(manifest,/<uses-permission\b|<provider\b|<service\b|<receiver\b|<data\b/);
  assert.match(manifest,/android:allowBackup="false"/);assert.match(manifest,/android:usesCleartextTraffic="false"/);
  assert.doesNotMatch(java,/addJavascriptInterface|startActivity\(|getSharedPreferences\(/);
  assert.match(java,/getAssets\(\)\.open\("lesson\.v1\.json"\)/);
  assert.match(java,/if \(protectedMode\) \{ lesson\(false\); return; \}/);
  assert.match(java,/s\.setBlockNetworkLoads\(true\)/);assert.match(java,/s\.setAllowFileAccess\(false\)/);
});
