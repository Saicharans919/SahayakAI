// Dedicated normal-owner test harness. Actual canonical HTTP only; no response fulfillment.
const fs=require("node:fs"),assert=require("node:assert/strict"),path=require("node:path");
const {chromium}=require("playwright"),{expect}=require("@playwright/test");
const {runCloudKitchenOwnerProof}=require("./cloud-kitchen-owner-proof.cjs");
let stage="setup";
(async()=>{
 assert.equal(process.env.SAHAYAK_RUN_NORMAL_OWNER_CONTRACT,"1");
 const file=process.env.SAHAYAK_C1_FIXTURE_HANDSHAKE;assert(file&&path.isAbsolute(file));
 const h=JSON.parse(fs.readFileSync(file,"utf8")),origin=h.origin;
 assert.equal(h.mode,"mock_injected");assert.match(origin,/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/);
 assert.notEqual(h.owner_a,h.owner_b);assert.match(h.owner_a,/^[a-f0-9-]{36}$/);
 const browser=await chromium.launch({headless:true,args:["--disable-background-networking","--disable-component-update","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1","--proxy-server=http://127.0.0.1:1","--proxy-bypass-list=127.0.0.1"]});
 try{
  const context=await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
  const page=await context.newPage(),q=id=>page.getByTestId(id),headers={"X-Sahayak-Audience":"adult"};
  const capitalReads=[];
  page.on("response",r=>{const u=new URL(r.url());if(u.origin===origin&&u.pathname==="/v1/context/capital-firewall"&&u.search==="?missing_as_null=true")capitalReads.push(r);});
  page.on("response",r=>{const url=new URL(r.url()); if(url.origin!==origin||r.status()<400)return;const path=url.pathname;const kind=path.endsWith("/turn")?"turn":path.endsWith("/edit")?"edit":path.endsWith("/review-save")?"review-save":path.endsWith("/resume")?"resume":path.endsWith("/transition-to-management")?"transition":path.endsWith("/orders")?"order":path.endsWith("/preferences")?"locale":path.endsWith("/me")?"auth-me":["/v1/context/business-profile","/v1/context/capital-firewall","/v1/context/business-profile/reviewed-basis","/v1/auth/session","/v1/venture-cases","/v1/cofounder/planner/saved-cases","/v1/ops/orders","/v1/ops/inventory","/v1/ops/daily-actions","/favicon.ico"].includes(path)?path:"other";console.error("HTTP hold "+kind+" status="+r.status());});
  const counts=async ctx=>{const r=await ctx.request.get(origin+"/private-fixture/counts",{headers,maxRedirects:0});assert.equal(r.status(),200);return r.json()};
  await context.addInitScript(()=>{const unexpected=[];Object.defineProperty(window,"__ownerMockUnexpected",{value:unexpected});for(const [obj,key] of [[navigator.mediaDevices,"getUserMedia"],[window.speechSynthesis,"speak"]])if(obj&&typeof obj[key]==="function")obj[key]=()=>{unexpected.push(key);throw Error("Speech disabled in proof")};});
  const signIn=async({saved=false}={})=>{
   stage=saved?"reload saved route intent":"login navigation";
   if(saved){assert.equal(new URL(page.url()).hash,"#/business");}else{await page.goto(origin+"/");}
   let login=q("auth-screen");
   const choose=q("start-select-en"),adult=q("audience-adult"),entry=q("blueprint-owner-entry"),managed=q("auth-test-sign-in");
   if(saved){
    await expect(choose).toBeVisible();
    await expect(q("my-business-view")).toHaveCount(0);
    await expect(q("planner-owner-contract-test")).toHaveCount(0);
    stage="reload language and saved intent";
    await choose.click();
    await expect(q("owner-route-hint")).toBeVisible();
    await expect(managed).toBeVisible();
    await managed.click();
   }else{
    await expect(login.or(choose).or(adult).or(entry).first()).toBeVisible();
    stage="language selection";if(await choose.isVisible())await choose.click();
    await expect(login.or(adult).or(entry).first()).toBeVisible();
    stage="adult entry";if(await adult.isVisible())await adult.click();
    await expect(login.or(entry).first()).toBeVisible();
    stage="normal owner entry";if(await entry.isVisible())await entry.click();
   }
   stage="login form";await expect(login).toBeVisible();
   await q("auth-phone-input").fill("9800000001");await q("auth-password-input").fill(h.password_a);
   stage="login HTTP";const [r]=await Promise.all([page.waitForResponse(x=>x.url()===origin+"/v1/auth/login"&&x.request().method()==="POST"),q("auth-submit-btn").click()]);
   if(r.status()!==200)console.error("Login status="+r.status());assert.equal(r.status(),200);assert.equal((await r.json()).founder_id,h.owner_a);
   stage="cookie authority";const cookies=await context.cookies(origin),session=cookies.find(x=>x.name==="sahayak_session"),csrf=cookies.find(x=>x.name==="sahayak_csrf");
   assert(session?.httpOnly&&session.value);assert(csrf?.value&&!csrf.httpOnly);
   return session.value;
  };
  const captureDir=path.join(process.cwd(),"node_modules",".planner-proof","normal-owner-planner-contract","captures");
  fs.mkdirSync(captureDir,{recursive:true,mode:0o700});
  const captured=new Set();
  const captureStage=async(p,tag)=>{
   assert(["question","options","reviewed-plan","resumed-plan","management","linked-material"].includes(tag));
   assert(!captured.has(tag));assert(!await q("auth-screen").isVisible());
   stage="capture "+tag;captured.add(tag);await p.screenshot({path:path.join(captureDir,tag+".png"),fullPage:false});
  };
  stage="normal owner browser";
  const result=await runCloudKitchenOwnerProof({page,origin,captureStage,manualCash:true,
   openOwner:async()=>{await signIn();stage="mock owner mount";await expect(q("nav-cofounder").or(q("planner-owner-contract-test")).first()).toBeVisible();if(!await q("planner-owner-contract-test").isVisible())await q("nav-cofounder").click();await expect(q("planner-owner-contract-test")).toBeVisible();stage="first-owner absent capital review";await expect.poll(()=>capitalReads.length).toBeGreaterThan(0);for(const r of capitalReads){assert.equal(r.status(),200);assert.equal(await r.json(),null);}const old=await context.request.get(origin+"/v1/context/capital-firewall",{headers,maxRedirects:0});assert.equal(old.status(),404);assert.equal((await old.json()).error.code,"CAPITAL_FIREWALL_NOT_SET");},
   readCounts:async()=>{const c=await counts(context);assert.equal(c.owner,h.owner_a);return c;},
   openSavedBusiness:async (p,venture,opts={})=>{
    if(opts.relogin){
     const cookies=await context.cookies(origin),csrf=cookies.find(x=>x.name==="sahayak_csrf")?.value,oldSession=cookies.find(x=>x.name==="sahayak_session")?.value;
     assert(csrf&&oldSession);
     const logout=await context.request.post(origin+"/v1/auth/logout",{headers:{...headers,"X-CSRF-Token":csrf,"Origin":origin},maxRedirects:0});
     assert([200,204].includes(logout.status()));
     const check=await context.request.get(origin+"/v1/auth/me",{headers,maxRedirects:0});assert.equal(check.status(),401);
     const currentSession=await signIn({saved:true});assert.notEqual(currentSession,oldSession);
     stage="direct saved record discovery after fresh login";
     await expect(q("my-business-view")).toBeVisible();
     await expect(q("canonical-owner-open-planning")).toBeVisible();
     await expect(q("planner-owner-contract-test")).toHaveCount(0);
     await expect(q("venture-case-item-"+venture)).toBeVisible({timeout:15000});
     assert.equal(new URL(page.url()).hash,"#/business");
    }
    await expect(q("nav-business")).toBeVisible();
    if(!await q("venture-case-item-"+venture).isVisible()){
     await q("nav-business").click();
     const exactItem=q("venture-case-item-"+venture),toggle=q("biz-venture-cases-toggle");
      await expect(exactItem.or(toggle).first()).toBeVisible({timeout:15000});
      if(!await exactItem.isVisible()){
       await expect(toggle).toBeVisible();
       if((await toggle.getAttribute("aria-expanded"))!=="true")await toggle.click();
      }
    }
    await expect(q("venture-case-item-"+venture)).toBeVisible({timeout:15000});
    if(!await q("venture-case-selected").isVisible())await q("venture-case-item-"+venture).click();
   },
   mockNoticeId:"planner-owner-contract-test",resumeId:()=>"owner-planner-resume",transitionId:()=>"owner-planner-transition-open",transitionConfirmId:()=>"owner-planner-transition-confirm",transitionSubmitId:()=>"owner-planner-transition-send"
  });
  stage="other-owner denial";
  const other=await browser.newContext({serviceWorkers:"block"});
  try{
   const r=await other.request.post(origin+"/v1/auth/login",{data:{phone:"9800000002",password:h.password_b},maxRedirects:0});
   assert.equal(r.status(),200);assert.equal((await r.json()).founder_id,h.owner_b);
   const csrf=(await other.cookies(origin)).find(x=>x.name==="sahayak_csrf")?.value;assert(csrf);
   const foreign=await other.request.post(origin+"/v1/cofounder/planner/ventures/"+result.venture+"/resume",{headers:{...headers,"X-CSRF-Token":csrf,"Origin":origin},data:{locale:"en",expected_venture_case_revision:2},maxRedirects:0});assert([403,404].includes(foreign.status()));
   const plan=await other.request.get(origin+"/v1/venture-cases/"+result.venture+"/reviewed-plan",{headers,maxRedirects:0});assert.equal(plan.status(),404);
   const otherCounts=await counts(other);assert.equal(otherCounts.owner,h.owner_b);assert.equal(otherCounts.venture_cases,0);assert.equal(otherCounts.orders,0);assert.equal(otherCounts.planner_attempt_reservations,0);
  }finally{await other.close()}
  const witness=await counts(context);
  assert.equal(witness.gateway.real_calls,0);assert.equal(witness.gateway.mock_calls,7);assert.equal(witness.planner_review_save_audits,1);assert.equal(witness.planner_review_update_audits,1);assert.equal(witness.planner_management_transition_audits,1);assert.equal(witness.orders,1);
  assert.deepEqual(await page.evaluate(()=>window.__ownerMockUnexpected),[]);
  assert(captured.has("resumed-plan")&&captured.has("management")&&captured.has("linked-material"));
  console.log(JSON.stringify({...result.proof,ownerIsolation:true,conditionalEgressBlocked:true,captureStages:[...captured]}));
 }finally{await browser.close()}
})().catch(error=>{const trace=String(error?.stack||"");const frames=[...trace.matchAll(/(normal-owner-planner-contract|cloud-kitchen-owner-proof)\.cjs:(\d+):\d+/g)].slice(0,5).map(m=>m[1]+":"+m[2]);console.error("Normal owner contract held at "+stage+"; safe frames="+frames.join(",")+"; no passing evidence");process.exitCode=1;});
