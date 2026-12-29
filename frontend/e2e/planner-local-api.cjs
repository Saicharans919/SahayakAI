// Local-only actual C1 API browser proof with injected mock gateway and disposable
// test accounts. No provider keys, external requests, or production route.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium}=require("playwright"),{expect}=require("@playwright/test");
async function verifyPlannerMockNotice(q){
 const summary=q("planner-fixture-notice"),detail=summary.locator("..").locator("p");
 await expect(summary).toHaveText("Test · no live AI",{timeout:25000});
 await expect(detail).toHaveCount(1);
 await expect(detail).not.toBeVisible();
 await summary.click();
 await expect(detail).toBeVisible();
 await expect(detail).toHaveText("Local synthetic planner test. Responses are from an injected mock, not a live AI response. Use invented details only. Reviewed drafts can be saved in the test database; no purchase, payment or order is made.");
 await summary.click();
 await expect(detail).not.toBeVisible();
}
const fullApp=process.argv.includes("--app-entry"),approvedDairy=process.argv.includes("--approved-dairy-no-write"),ciProof=process.argv.includes("--ci-reviewed-save");assert(!approvedDairy||fullApp);assert(!ciProof||(fullApp&&!approvedDairy&&process.env.SAHAYAK_RUN_BROWSER_PROOF==="1"));
let ciStage="setup";
const ciEvidence={loginStatus:null,loginOwnerMatches:false,httpOnlySession:false,readableMatchingCsrf:false,bootstrapStatus:null,meStatus:null,businessProfileStatus:null,consentsStatus:null,countsStatus:null};
const cwd=process.cwd(),root=path.join(cwd,"node_modules",".planner-proof",ciProof?"planner-browser-ci-proof":"planner-local-api-fixture"),dist=path.join(root,"dist");
assert(fs.existsSync(path.join(cwd,"src/screens/CoFounderWorkspace.tsx")));
fs.mkdirSync(root,{recursive:true});
const rel=name=>path.relative(root,path.join(cwd,"src",name)).split(path.sep).join("/");
fs.writeFileSync(path.join(root,"index.html"),'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline canonical planner contract</title><div id="root"></div><script type="module" src="./fixture.tsx"></script>');
fs.writeFileSync(path.join(root,"fixture.tsx"),[
'import React,{useRef,useState} from "react";import {createRoot} from "react-dom/client";',
'import {CoFounderWorkspace} from '+JSON.stringify(rel("screens/CoFounderWorkspace.tsx"))+';',
'import {createLocalPlannerPort} from '+JSON.stringify(rel("features/cofounder_context/planner-local-api.ts"))+';',
'import {setClientAudienceMode,COOKIE_SESSION_SENTINEL} from '+JSON.stringify(rel("api/client.ts"))+';',
'import {getTranslations} from '+JSON.stringify(rel("i18n/index.ts"))+';',
'import {EMPTY_COFOUNDER_STATE} from '+JSON.stringify(rel("app/coFounderStore.ts"))+';',
'import '+JSON.stringify(rel("styles/tokens.css"))+';',
'setClientAudienceMode("adult");',
'function Fixture(){const [hidden,setHidden]=useState(false),[retired,setRetired]=useState(false),noop=()=>{};const active=useRef(true);const port=useRef(createLocalPlannerPort({ownerId:"a1000000-0000-4000-8000-000000000001",sessionGeneration:1,authToken:COOKIE_SESSION_SENTINEL,locale:"en",isCurrent:()=>active.current,onOwnerMismatch:()=>{active.current=false;setRetired(true)}}));return <><p>Controlled synthetic test with actual C1 HTTP routes and injected mock gateway.</p><button type="button" data-testid="fixture-hide" onClick={()=>setHidden(x=>!x)}>Hide / reset</button>{retired||!port.current?<p data-testid="fixture-retired">Test owner unavailable.</p>:<CoFounderWorkspace plannerLocalApi={port.current} t={getTranslations("en")} language="en" silentMode slowVoice={false} hideAmounts={hidden} authToken={COOKIE_SESSION_SENTINEL} practiceMode={false} authenticated businessCategory="custom" offeringName="" dailyHours={null} capitalFirewall={null} fallbackBusinessLimitInr={0} fallbackHouseholdReserveInr={0} savedState={EMPTY_COFOUNDER_STATE} turns={[]} onTurnsChange={noop} onBusinessApproved={noop} onProfitApproved={noop} onMoneyApproved={noop} onSchemesChecked={noop} onOpenAuth={noop} onOpenBillScanner={noop} onOpenMyBusiness={noop} onCaptionUpdate={noop}/>}</>}',
'createRoot(document.getElementById("root")!).render(<Fixture/>);'
].join("\n"));
const start=approvedDairy?"I already run a small dairy resale route in Warangal with Rs 600 opening cash and Rs 300 daily milk purchase due on days 1, 2, and 3. A conditional Rs 900 collection is expected on day 4.":"I want to open a small kirana shop in my own village. I have never run a shop before.";
const answer=approvedDairy?"I deliver to nearby households for 4 hours daily. Spoilage rate and exact ward jurisdiction are unknown. I do not want a loan.":"I have a spare room at home. I can spend time daily, but I have not decided a budget yet.";
const edit="I can use a spare room only after checking permission.";
const ownerA="a1000000-0000-4000-8000-000000000001",ownerB="b1000000-0000-4000-8000-000000000002";
function zero(counts,owner){assert.equal(counts.owner,owner);assert.equal(counts.venture_cases,0);assert.equal(counts.venture_case_revisions,0);assert.equal(counts.planner_review_save_audits,0);assert.equal(counts.gateway.real_calls,0);}
(async()=>{
 const {build}=await import("vite"),{default:react}=await import("@vitejs/plugin-react");
 if(ciProof&&process.argv.includes("--prebuilt")){assert(fs.existsSync(path.join(dist,"index.html")))}
 else if(fullApp){Object.assign(process.env,{VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API:"true",VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE:"false",VITE_USE_COOKIE_SESSION:"true",VITE_API_BASE_URL:"",VITE_RENDER_AUTH_TEST:"true",VITE_RENDER_READ_ONLY_STAGING:"false",VITE_ENABLE_LOCAL_OPENING_VOICE:"false",VITE_ENABLE_LOCAL_DECISION_READ_ALOUD:"false",VITE_ENABLE_QA_INSPECTOR:"false"});await build({root:cwd,configFile:path.join(cwd,"vite.config.ts"),build:{outDir:dist,emptyOutDir:true},logLevel:"warn"});}
 else await build({root,configFile:false,envDir:root,plugins:[react()],define:{"import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API":JSON.stringify("true"),"import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE":JSON.stringify("false"),"import.meta.env.VITE_USE_COOKIE_SESSION":JSON.stringify("true"),"import.meta.env.VITE_API_BASE_URL":JSON.stringify("")},build:{outDir:dist,emptyOutDir:true},logLevel:"warn"});
 if(process.argv.includes("--build-only")){console.log("Local mock-only canonical fixture built.");return}
 const file=process.env.SAHAYAK_C1_FIXTURE_HANDSHAKE;assert(file&&path.isAbsolute(file),"Private local fixture handshake is required");
 const h=JSON.parse(fs.readFileSync(file,"utf8"));assert.equal(h.mode,"mock_injected");assert.equal(h.owner_a,ownerA);assert.equal(h.owner_b,ownerB);assert(/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/u.test(h.origin));const origin=h.origin;
 const b=await chromium.launch({headless:true,...(process.platform==="win32"?{channel:"chrome"}:{}),...(ciProof?{args:["--disable-background-networking","--disable-component-update","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1","--proxy-server=http://127.0.0.1:1","--proxy-bypass-list=127.0.0.1"]}:{})});
 try{
  const a=await b.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
  const denied=[],pageErrors=[],requests=[],turnBodies=[];
  await a.route("**/*",route=>{const req=route.request(),u=new URL(req.url()),method=req.method();const allowed=u.origin===origin&&(method==="GET"&&(u.pathname==="/"||u.pathname.startsWith("/assets/")||fullApp&&!u.pathname.startsWith("/v1/")&&!u.pathname.startsWith("/private-fixture/")||fullApp&&["/v1/config/bootstrap","/v1/context/business-profile","/v1/context/capital-firewall","/v1/consents","/v1/auth/session","/v1/venture-cases"].includes(u.pathname)||fullApp&&/^\/v1\/venture-cases\/[A-Za-z0-9._:-]+\/quotes$/u.test(u.pathname)||/^\/v1\/venture-cases\/[0-9a-f-]{36}(?:\/reviewed-plan)?$/u.test(u.pathname)||u.pathname==="/v1/auth/me"||u.pathname==="/v1/cofounder/planner/status"||/^\/v1\/cofounder\/planner\/cases\/[A-Za-z0-9._:-]+$/u.test(u.pathname))||method==="POST"&&(fullApp&&u.pathname==="/v1/auth/login"||u.pathname==="/v1/finance/scenario-estimate"||u.pathname==="/v1/cofounder/planner/turn"||/^\/v1\/cofounder\/planner\/cases\/[A-Za-z0-9._:-]+\/(?:edit|review-save)$/u.test(u.pathname)));if(!allowed||approvedDairy&&method==="POST"&&u.pathname!=="/v1/auth/login"&&u.pathname!=="/v1/cofounder/planner/turn"){denied.push(method+" "+u.pathname);return route.abort()}if(u.pathname.startsWith("/v1/")){requests.push(method+" "+u.pathname);if(method==="POST"&&(u.pathname.startsWith("/v1/cofounder/planner/")||u.pathname==="/v1/finance/scenario-estimate")){const headers=req.headers();assert(headers["x-csrf-token"]);assert.equal(headers["x-sahayak-audience"],"adult");assert(!headers["x-sahayak-input-classification"]);assert(!headers.authorization&&!headers["x-llm-model"]);if(u.pathname.endsWith("/turn"))turnBodies.push(req.postDataJSON());}}return route.continue()});
  await a.addInitScript(fullApp=>{const ops=[];Object.defineProperty(window,"__plannerUnexpected",{value:ops});for(const k of ["getItem","setItem","removeItem","clear"]){const f=Storage.prototype[k];Storage.prototype[k]=function(...args){if(fullApp){if(k==="setItem"&&args.length>1)ops.push(String(args[0])+"="+String(args[1]));}else ops.push("storage."+k);return f.apply(this,args)}};const deny=(o,k)=>{if(o&&typeof o[k]==="function")o[k]=()=>{ops.push(k);throw Error("Fixture disallows "+k)}};if(!fullApp){deny(indexedDB,"open");deny(indexedDB,"deleteDatabase");}deny(navigator.mediaDevices,"getUserMedia");deny(window.speechSynthesis,"speak");},fullApp);
  if(!fullApp){const login=await a.request.post(origin+"/private-fixture/login",{data:{owner:"A",nonce:h.login_nonce_a}});assert.equal(login.status(),200);}
  const counts=async(ctx)=>{const r=await ctx.request.get(origin+"/private-fixture/counts",ciProof?{maxRedirects:0}:{});if(ciProof)ciEvidence.countsStatus=r.status();assert.equal(r.status(),200);return r.json()};
  if(!fullApp)zero(await counts(a),ownerA);
  const p=await a.newPage();p.on("pageerror",e=>pageErrors.push("page-error"));p.setDefaultTimeout(15000);
  // Closed diagnostic labels/statuses only; never record credentials, cookies,
  // arbitrary response bodies, URLs, or page errors in CI output.
  if(ciProof)p.on("response",r=>{
   const u=new URL(r.url());if(u.origin!==origin||r.request().method()!=="GET")return;
   const key={"/v1/config/bootstrap":"bootstrapStatus","/v1/auth/me":"meStatus","/v1/context/business-profile":"businessProfileStatus","/v1/consents":"consentsStatus"}[u.pathname];
   if(key)ciEvidence[key]=r.status();
  });
  ciStage="entry-page";
  await p.goto(origin+"/");const q=id=>p.getByTestId(id);
  if(fullApp){
   ciStage="language";
   await expect(q("language-start-screen")).toBeVisible();await q("start-select-en").click();
   ciStage="audience";
   await expect(q("audience-gate")).toBeVisible();await q("auth-test-sign-in").click();
   ciStage="login-form";
   await expect(q("auth-screen")).toBeVisible();
   const password=h.password_a;assert(typeof password==="string"&&password.length>=10);
   await q("auth-phone-input").selectOption("0000000001");await q("auth-password-input").fill(password);
   ciStage="login-http";
   if(ciProof){
    const [response]=await Promise.all([p.waitForResponse(r=>r.url()===origin+"/v1/auth/login"&&r.request().method()==="POST"),q("auth-submit-btn").click()]);
    ciEvidence.loginStatus=response.status();assert.equal(response.status(),200);
    const result=await response.json();ciEvidence.loginOwnerMatches=result.founder_id===ownerA;assert(ciEvidence.loginOwnerMatches);
    ciStage="login-cookie";
    const cookies=await a.cookies(origin),session=cookies.find(c=>c.name==="sahayak_session"),csrf=cookies.find(c=>c.name==="sahayak_csrf");
    ciEvidence.httpOnlySession=!!session?.value&&session.httpOnly&&session.domain==="127.0.0.1"&&session.path==="/"&&!session.secure;
    ciEvidence.readableMatchingCsrf=!!csrf?.value&&!csrf.httpOnly&&csrf.domain==="127.0.0.1"&&csrf.path==="/"&&!csrf.secure&&csrf.value===result.csrf_token;
    assert(ciEvidence.httpOnlySession&&ciEvidence.readableMatchingCsrf);
   }else await q("auth-submit-btn").click();
   ciStage="mock-notice";
   await verifyPlannerMockNotice(q);await expect(q("cofounder-text-input")).toBeVisible();
   ciStage="initial-counts";
   zero(await counts(a),ownerA);
  }else await verifyPlannerMockNotice(q);
  const turn=async(action)=>{const response=p.waitForResponse(r=>r.url()===origin+"/v1/cofounder/planner/turn"&&r.request().method()==="POST");await action();const r=await response;assert.equal(r.status(),200);return r.json()};
  const submit=async(text)=>{await q("cofounder-text-input").fill(text);await q("cofounder-send-btn").click()};
  ciStage="mock-question";
  const t1=await turn(()=>submit(start));await expect(q("planner-question")).toHaveText(t1.interaction.text);assert.equal(t1.interaction.kind,"question");await expect(q("planner-case-review")).toBeVisible();zero(await counts(a),ownerA);
  await p.screenshot({path:path.join(root,"01-mock-question.png"),fullPage:true});
  ciStage="mock-options";
  const t2=await turn(()=>submit(answer));await expect(q("planner-options")).toBeVisible();assert.equal(t2.interaction.kind,"options");assert.equal(t2.case_ref.case_id,t1.case_ref.case_id);assert(t2.case_ref.revision>t1.case_ref.revision);zero(await counts(a),ownerA);
  await p.screenshot({path:path.join(root,"02-mock-options.png"),fullPage:true});
  ciStage="mock-task";
  const t3=await turn(()=>q(approvedDairy?"planner-consider-opt-dairy-preorders":"planner-consider-opt-home-essentials").click());await expect(q("planner-next-task")).toBeVisible();await expect(q("planner-roadmap-details")).toBeVisible();assert.equal(t3.interaction.kind,"task");assert.equal(t3.case_ref.case_id,t1.case_ref.case_id);assert(t3.case_ref.revision>t2.case_ref.revision);zero(await counts(a),ownerA);
  assert.equal(turnBodies.length,3);assert.equal(turnBodies[0].case_ref,null);assert.deepEqual(turnBodies[1].case_ref,t1.case_ref);assert.deepEqual(turnBodies[2].case_ref,t2.case_ref);
  await q("planner-roadmap-details").click();assert.equal(await q("planner-phase-select").locator("option").count(),12);await expect(q("planner-current-phase")).toBeVisible();
  await p.screenshot({path:path.join(root,"03-mock-roadmap.png"),fullPage:true});
  if(ciProof){
   ciStage="review-current-plan";
   const casePath=origin+"/v1/cofounder/planner/cases/"+t3.case_ref.case_id;
   const currentRead=await a.request.get(casePath,{headers:{"X-Sahayak-Audience":"adult"},maxRedirects:0});assert.equal(currentRead.status(),200);
   const current=await currentRead.json();assert.equal(current.establishment_roadmap.stale,false);assert.equal(current.establishment_roadmap.phases.length,12);
   assert(current.proposed_fact_extractions.some(x=>x.field==="premises"&&x.status==="unconfirmed_model_suggestion"));
   assert(!current.founder_statements.some(x=>x.field==="premises"&&x.provenance==="founder_confirmed_edit"&&x.status==="current"));
   const before=await counts(a);zero(before,ownerA);assert.equal(before.planner_attempt_reservations,3);assert.equal(before.gateway.mock_calls,3);
   await q("planner-save-details").click();await expect(q("planner-save-unconfirmed")).toBeVisible();await expect(q("planner-save-confirmed")).toBeDisabled();
   await q("planner-save-label").fill("Test Kirana Planner Draft");await expect(q("planner-save-confirmed")).toBeDisabled();
   await q("planner-save-confirm").check();await expect(q("planner-save-confirmed")).toBeEnabled();
   // Closing the disclosure retires its confirmation; reopening needs a new click.
   await q("planner-save-details").click();await q("planner-save-details").click();await expect(q("planner-save-confirmed")).toBeDisabled();
   await q("planner-save-confirm").check();await expect(q("planner-save-confirmed")).toBeEnabled();
   ciStage="explicit-draft-save";
   const saveResponse=p.waitForResponse(r=>r.url()===casePath+"/review-save"&&r.request().method()==="POST");await q("planner-save-confirmed").click();
   const saved=await saveResponse;assert.equal(saved.status(),200);const proof=await saved.json();assert.equal(proof.saved,true);assert.equal(proof.downstream_handoff.committed_money_or_order,false);assert.equal(proof.downstream_handoff.requires_separate_approval,true);
   await expect(q("planner-save-result")).toContainText("No money or order was committed");
   const after=await counts(a);assert.equal(after.venture_cases,1);assert.equal(after.venture_case_revisions,1);assert.equal(after.planner_review_save_audits,1);assert.equal(after.planner_attempt_reservations,3);assert.equal(after.gateway.mock_calls,3);assert.equal(after.gateway.real_calls,0);
   for(const k of ["financial_scenarios","transactions","orders","venture_written_quotes"])assert.equal(after[k],0);
   ciStage="owned-my-business-readback";
   await q("planner-open-saved").click();await expect(q("my-business-view")).toBeVisible({timeout:15000});await expect(q("venture-case-selected")).toContainText("Test Kirana Planner Draft");await expect(q("venture-case-item-"+proof.venture_id)).toBeVisible();await expect(q("venture-case-create-form")).toHaveCount(0);
   const owned=await a.request.get(origin+"/v1/venture-cases/"+proof.venture_id,{headers:{"X-Sahayak-Audience":"adult"},maxRedirects:0});assert.equal(owned.status(),200);const ownedBody=await owned.json();assert.deepEqual(ownedBody.confirmed_facts,{});assert.equal(ownedBody.authored_text,null);
   const restoredPath=origin+"/v1/venture-cases/"+proof.venture_id+"/reviewed-plan",read=p.waitForResponse(r=>r.url()===restoredPath&&r.request().method()==="GET");
   await q("venture-reviewed-plan-open").click();const restored=await read;assert.equal(restored.status(),200);assert.match(restored.headers()["cache-control"],/no-store/i);const plan=await restored.json();assert.equal(plan.venture_id,proof.venture_id);assert.equal(plan.action_authorized,false);assert.equal(plan.status,"provisional");assert.deepEqual(plan.planner_ref,t3.case_ref);assert.equal(plan.phases.length,12);await expect(q("venture-reviewed-plan-next")).toContainText(plan.next_task.title);
   ciStage="other-owner-denial";
   const other=await b.newContext({serviceWorkers:"block"});try{const login=await other.request.post(origin+"/v1/auth/login",{data:{phone:"0000000002",password:h.password_b},maxRedirects:0});assert.equal(login.status(),200);const foreign=await other.request.get(casePath,{headers:{"X-Sahayak-Audience":"adult"},maxRedirects:0});assert([403,404].includes(foreign.status()));const foreignPlan=await other.request.get(restoredPath,{headers:{"X-Sahayak-Audience":"adult"},maxRedirects:0});assert.equal(foreignPlan.status(),404);assert(!(await foreignPlan.text()).includes(plan.next_task.title));const cc=await counts(other);zero(cc,ownerB);assert.equal(cc.planner_attempt_reservations,0)}finally{await other.close()}
   assert.equal(requests.filter(x=>x.endsWith("/review-save")).length,1);assert.equal(turnBodies.length,3);assert.deepEqual(denied,[]);assert.deepEqual(pageErrors,[]);
   const ops=await p.evaluate(()=>window.__plannerUnexpected);assert(!ops.some(v=>v==="getUserMedia"||v==="speak"||v.includes(t1.case_ref.case_id)||v.includes(start)||v.includes(answer)));
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   console.log(JSON.stringify({mode:"mock_injected",actualCanonicalHttp:true,fullAppEntry:true,turns:3,phaseCount:12,proposedFactNotSaved:true,durableAttemptReservations:3,savedDraft:1,reviewedPlanReadback:true,ownerIsolation:true,noFinancialOrOrderWrite:true,realModelCalls:0,noUnexpectedBrowserIO:true}));
   await a.close();return;
  }
  if(approvedDairy){
   assert.equal(turnBodies.length,3);assert.equal(turnBodies[0].action.text,start);assert.equal(turnBodies[1].action.text,answer);assert.equal(turnBodies[2].action.hypothesis_id,"opt-dairy-preorders");
   const current=await counts(a);zero(current,ownerA);assert.equal(current.planner_attempt_reservations,3);assert.equal(current.gateway.mock_calls,3);for(const k of ["financial_scenarios","transactions","orders"])assert.equal(current[k],0);
   const other=await b.newContext();try{const login=await other.request.post(origin+"/v1/auth/login",{data:{phone:"0000000002",password:h.password_b}});assert.equal(login.status(),200);const foreign=await other.request.get(origin+"/v1/cofounder/planner/cases/"+t3.case_ref.case_id,{headers:{"X-Sahayak-Audience":"adult"}});assert([403,404].includes(foreign.status()));const cc=await counts(other);zero(cc,ownerB);assert.equal(cc.planner_attempt_reservations,0)}finally{await other.close()}
   assert.deepEqual(denied,[]);assert.deepEqual(pageErrors,[]);const ops=await p.evaluate(()=>window.__plannerUnexpected);assert(!ops.some(v=>v==="getUserMedia"||v==="speak"||v.includes(t1.case_ref.case_id)||v.includes(start)||v.includes(answer)));assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert(!requests.some(x=>x.startsWith("POST")&&!x.endsWith("/turn")&&!x.endsWith("/login")));
   console.log(JSON.stringify({mode:"mock_injected",actualCanonicalHttp:true,approvedCorpusScenario:"dairy_en_operating",fullAppEntry:true,turns:3,durableAttemptReservations:3,phaseCount:12,ownerIsolation:true,noBusinessWrite:true,realModelCalls:0,noUnexpectedBrowserIO:true,screenshotDirectory:root},null,2));await a.close();return;
  }
  // Model extractions have no confirmed authority until the founder reviews one.
  const casePath=origin+"/v1/cofounder/planner/cases/"+t3.case_ref.case_id;
  const detailReq=await a.request.get(casePath,{headers:{"X-Sahayak-Audience":"adult"}});assert.equal(detailReq.status(),200);const beforeConfirm=await detailReq.json();
  const proposed=beforeConfirm.proposed_fact_extractions.find(x=>x.field==="premises"&&x.status==="unconfirmed_model_suggestion"&&x.action==="set");
  assert(proposed,"Mock fixture must propose an explicit premises fact");assert(!beforeConfirm.founder_statements.some(x=>x.field==="premises"&&x.status==="current"&&x.provenance==="founder_confirmed_edit"));
  assert(beforeConfirm.founder_statements.some(x=>x.field==="authored_utterance"&&x.provenance==="founder_verbatim"));zero(await counts(a),ownerA);
  await q("planner-proposal-details").click();if(await q("planner-proposal-select").count())await q("planner-proposal-select").selectOption(proposed.draft_id);
  await expect(q("planner-proposal-current")).toContainText(proposed.value);await expect(q("planner-proposal-confirm")).toBeEnabled();
  await p.screenshot({path:path.join(root,"03b-unconfirmed-proposal.png"),fullPage:true});
  const confirmedResponse=p.waitForResponse(r=>r.url()===casePath+"/edit"&&r.request().method()==="POST");
  await q("planner-proposal-confirm").click();const cr=await confirmedResponse;assert.equal(cr.status(),200);const checked=await cr.json();
  assert.equal(checked.proposed_fact_extractions.find(d=>d.draft_id===proposed.draft_id).status,"confirmed");assert(checked.founder_statements.some(x=>x.field==="premises"&&x.status==="current"&&x.provenance==="founder_confirmed_edit"&&x.value===proposed.value));
  assert(checked.case_ref.revision>t3.case_ref.revision);assert.equal(checked.latest_turn.interaction.task.status,"blocked");assert.equal(checked.establishment_roadmap.stale,true);zero(await counts(a),ownerA);
  await expect(q("planner-roadmap-stale")).toBeVisible();await expect(q("planner-save-details")).toHaveCount(0);
  // Separate deterministic cash check. No planner mutation, model call, or
  // DB business write; existing real route calculates the conservative gaps.
  const dayAt=n=>new Date(Date.parse(t3.case_ref.as_of+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
  const beforeCash=await counts(a);zero(beforeCash,ownerA);assert.equal(beforeCash.planner_attempt_reservations,3);for(const key of ["financial_scenarios","transactions","orders"])assert.equal(beforeCash[key],0);
  await q("planner-cash-details").click();await q("planner-cash-tool").evaluate(el=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await q("planner-cash-opening").fill("1100");await q("planner-cash-date-0").fill(dayAt(2));await q("planner-cash-amount-0").fill("900");await q("planner-cash-add").click();await q("planner-cash-date-1").fill(dayAt(5));await q("planner-cash-amount-1").fill("450");await q("planner-cash-add-expected").click();await q("planner-cash-expected-date-0").fill(dayAt(6));await q("planner-cash-expected-amount-0").fill("900");await q("planner-cash-review").click();await expect(q("planner-cash-expected-reviewed")).toContainText("₹900.00");await expect(q("planner-cash-check")).toBeDisabled();
  await q("planner-cash-confirm").check();const cashResponse=p.waitForResponse(r=>r.url()===origin+"/v1/finance/scenario-estimate"&&r.request().method()==="POST");await q("planner-cash-check").click();const cash=await cashResponse;assert.equal(cash.status(),200);assert(/no-store/i.test(cash.headers()["cache-control"]));const cashBody=await cash.json();assert.equal(cashBody.saved,false);assert.equal(cashBody.dated_cash.first_shortfall_day,5);assert.equal(cashBody.dated_cash.first_shortfall_paise,25000);assert.equal(cashBody.dated_cash.peak_shortfall_paise,25000);assert.equal(cashBody.dated_cash.ending_balance_paise,-25000);
  await expect(q("planner-cash-result")).toContainText("Not saved into your business plan");await expect(q("planner-cash-first-gap")).toHaveText("₹250.00");await expect(q("planner-cash-peak-gap")).toHaveText("₹250.00");const afterCash=await counts(a);zero(afterCash,ownerA);assert.equal(afterCash.planner_attempt_reservations,3);assert.equal(afterCash.gateway.mock_calls,3);for(const key of ["financial_scenarios","transactions","orders"])assert.equal(afterCash[key],0);
  await p.screenshot({path:path.join(root,"03a-dated-cash-preview.png"),fullPage:true});await p.screenshot({path:path.join(root,"03a-dated-cash-viewport.png")});
  // Second explicit confirmation attaches dates to the session ONLY.
  await expect(q("planner-cash-attach")).toBeDisabled();await q("planner-cash-attach-confirm").check();const attachResponse=p.waitForResponse(r=>r.url()===casePath+"/edit"&&r.request().method()==="POST");await q("planner-cash-attach").click();const ar=await attachResponse;assert.equal(ar.status(),200);const attached=await ar.json();
  const schedule=attached.confirmed_dated_cash_schedule;assert.equal(schedule.schedule_revision,1);assert.equal(schedule.confirmed_at_case_revision,attached.case_ref.revision);assert.equal(schedule.confirmed_as_of,checked.case_ref.as_of);assert.equal(schedule.start_date,checked.case_ref.as_of);assert.equal(schedule.opening_cash_paise,110000);
  assert.deepEqual(schedule.events,[{event_date:dayAt(2),label:"Payment 1",kind:"outflow",amount_paise:90000,sequence:0,inflow_authority:null},{event_date:dayAt(5),label:"Payment 2",kind:"outflow",amount_paise:45000,sequence:1,inflow_authority:null},{event_date:dayAt(6),label:"Expected receipt 1",kind:"inflow",amount_paise:90000,sequence:2,inflow_authority:"expected"}]);
  const summary=attached.checked_calculations.find(x=>x.engine_source==="dated_cash");assert.equal(summary.inflow_authority_policy,"confirmed_only_authoritative");assert.equal(summary.expected_inflows_excluded_count,1);assert.equal(summary.expected_inflows_excluded_paise,90000);assert.equal(summary.first_shortfall_paise,25000);assert.equal(summary.peak_shortfall_paise,25000);assert.equal(summary.ending_balance_paise,-25000);assert.equal(summary.daily_steps.length,2);assert.equal(summary.projected_with_expected_inflows.ending_balance_paise,65000);assert.equal(summary.projected_with_expected_inflows.first_shortfall_paise,25000);assert.equal(summary.projected_with_expected_inflows.daily_steps.at(-1).counted_in_confirmed_balance,false);
  await expect(q("planner-attached-cash")).toBeVisible();await expect(q("planner-attached-first-gap")).toHaveText("₹250.00");await expect(q("planner-memo-ending")).toHaveText("₹650.00");await expect(q("planner-memo-first-gap")).toHaveText("₹250.00");await expect(q("planner-save-details")).toHaveCount(0);await expect(q("planner-roadmap-stale")).toBeVisible();
  const afterAttach=await counts(a);zero(afterAttach,ownerA);assert.equal(afterAttach.planner_attempt_reservations,3);assert.equal(afterAttach.gateway.mock_calls,3);for(const key of ["financial_scenarios","transactions","orders"])assert.equal(afterAttach[key],0);
  await p.screenshot({path:path.join(root,"03d-attached-schedule.png"),fullPage:true});await q("planner-attached-cash").scrollIntoViewIfNeeded();await p.screenshot({path:path.join(root,"03d-attached-schedule-viewport.png")});

  const current=await turn(()=>q("planner-review-task").click());assert.equal(current.interaction.kind,"task");assert.deepEqual(turnBodies[3].case_ref,attached.case_ref);assert.equal(turnBodies[3].action.task_id,attached.latest_turn.interaction.task.id);await expect(q("planner-attached-first-gap")).toHaveText("₹250.00");
  await expect(q("planner-save-details")).toBeVisible();zero(await counts(a),ownerA);
  await p.screenshot({path:path.join(root,"03c-reviewed-plan.png"),fullPage:true});
  await q("planner-save-details").click();await expect(q("planner-save-cash-scope")).toBeVisible();await expect(q("planner-save-confirmed")).toBeDisabled();await q("planner-save-label").fill("Test Kirana Planner Draft");await expect(q("planner-save-confirmed")).toBeDisabled();await q("planner-save-confirm").check();await expect(q("planner-save-confirmed")).toBeEnabled();
  const savePath=origin+"/v1/cofounder/planner/cases/"+current.case_ref.case_id+"/review-save",savedResp=p.waitForResponse(r=>r.url()===savePath&&r.request().method()==="POST");
  await q("planner-save-confirmed").click();const sr=await savedResp;assert.equal(sr.status(),200);const proof=await sr.json();assert.equal(proof.saved,true);assert.equal(proof.downstream_handoff.committed_money_or_order,false);assert.equal(proof.downstream_handoff.requires_separate_approval,true);
  await expect(q("planner-save-result")).toContainText("No money or order was committed");const saved=await counts(a);assert.equal(saved.venture_cases,1);assert.equal(saved.venture_case_revisions,1);assert.equal(saved.planner_review_save_audits,1);assert.equal(saved.gateway.real_calls,0);
  await p.screenshot({path:path.join(root,"04-mock-saved-draft.png"),fullPage:true});
  await q("planner-edit-details").click();await q("planner-edit-field").selectOption("premises");await q("planner-edit-value").fill(edit);await expect(q("planner-edit-apply")).toBeDisabled();await q("planner-edit-confirm").check();
  const editPath=origin+"/v1/cofounder/planner/cases/"+t3.case_ref.case_id+"/edit",editedResp=p.waitForResponse(r=>r.url()===editPath&&r.request().method()==="POST");
  await q("planner-edit-apply").click();const er=await editedResp;assert.equal(er.status(),200);const edited=await er.json();assert(edited.case_ref.revision>current.case_ref.revision);assert.equal(edited.establishment_roadmap.stale,true);
  await expect(q("planner-roadmap-stale")).toBeVisible();await expect(q("planner-next-task")).toBeVisible();assert.equal(edited.latest_turn.interaction.task.status,"blocked");
  await q("planner-roadmap-details").click();await q("planner-phase-select").selectOption("premises");await expect(q("planner-current-phase")).toContainText("Some steps need a fresh check");await expect(q("planner-current-phase")).not.toContainText(edited.establishment_roadmap.phases.find(x=>x.phase_key==="premises").guidance);await expect(q("planner-save-result")).toContainText("Current changes are not assumed to be saved.");await q("planner-phase-select").selectOption("target_customers");assert.notEqual(edited.establishment_roadmap.phases.find(x=>x.phase_key==="target_customers").status,"stale");
  const after=await counts(a);assert.equal(after.venture_cases,1);assert.equal(after.venture_case_revisions,1);assert.equal(after.planner_review_save_audits,1);assert.equal(after.gateway.real_calls,0);assert.equal(after.gateway.mock_calls,4);assert.equal(after.planner_attempt_reservations,4);
  await p.screenshot({path:path.join(root,"05-mock-stale-edit.png"),fullPage:true});
  if(fullApp){await q("planner-open-saved").scrollIntoViewIfNeeded();await q("planner-open-saved").click();await expect(q("my-business-view")).toBeVisible();await expect(q("venture-case-selected")).toContainText("Test Kirana Planner Draft");await expect(q("venture-case-item-"+proof.venture_id)).toBeVisible();await expect(q("venture-case-create-form")).toHaveCount(0);await expect(q("venture-create-toggle")).toBeVisible();const selected=await q("venture-case-selected").boundingBox();assert(selected&&selected.y<650,"Exact saved case must appear first");await p.screenshot({path:path.join(root,"06-exact-saved-case.png"),fullPage:true});const reviewedPath=origin+"/v1/venture-cases/"+proof.venture_id+"/reviewed-plan",restored=p.waitForResponse(r=>r.url()===reviewedPath&&r.request().method()==="GET");await q("venture-reviewed-plan-open").click();const restoredResponse=await restored;assert.equal(restoredResponse.status(),200);const restoredPlan=await restoredResponse.json();assert.equal(restoredPlan.venture_id,proof.venture_id);assert.equal(restoredPlan.action_authorized,false);assert.equal(restoredPlan.status,"provisional");assert.deepEqual(restoredPlan.planner_ref,current.case_ref);assert.equal(restoredPlan.phases.length,12);await expect(q("venture-reviewed-plan-next")).toContainText(restoredPlan.next_task.title);await p.screenshot({path:path.join(root,"07-restored-provisional-plan.png"),fullPage:true});}
  else {await q("fixture-hide").click();await expect(q("planner-hidden")).toBeVisible();await expect(q("planner-case-review")).toHaveCount(0);await q("fixture-hide").click();await expect(q("cofounder-text-input")).toHaveValue("");}
  const other=await b.newContext();try{const lb=fullApp?await other.request.post(origin+"/v1/auth/login",{data:{phone:"0000000002",password:h.password_b}}):await other.request.post(origin+"/private-fixture/login",{data:{owner:"B",nonce:h.login_nonce_b}});assert.equal(lb.status(),200);const foreign=await other.request.get(origin+"/v1/cofounder/planner/cases/"+t3.case_ref.case_id,{headers:{"X-Sahayak-Audience":"adult"}});assert([403,404].includes(foreign.status()));const otherCounts=await counts(other);zero(otherCounts,ownerB);assert.equal(otherCounts.planner_attempt_reservations,0)}finally{await other.close()}
  assert.deepEqual(denied,[]);assert.deepEqual(pageErrors,[]);const browserStores=await p.evaluate(()=>window.__plannerUnexpected);
  if(fullApp){assert(!browserStores.some(v=>v.includes(t1.case_ref.case_id)||v.includes(start)||v.includes(answer)||v.includes(edit)),"Planner content must not be persisted by local browser");assert(!browserStores.includes("getUserMedia")&&!browserStores.includes("speak"),"No media or speech attempt");}
  else assert.deepEqual(browserStores,[]);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  console.log(JSON.stringify({mode:"mock_injected",actualCanonicalHttp:true,fullAppEntry:fullApp,turns:4,durableAttemptReservations:4,datedCashPreview:{actualDeterministicRoute:true,firstShortfallDay:5,firstGapPaise:25000,peakGapPaise:25000,unsaved:true,noPlannerMutation:true},attachedSessionSchedule:{revision:1,expectedExcludedPaise:90000,authoritativeGapPaise:25000,memoEndingPaise:65000,memoEarlierGapPaise:25000,noBusinessRecord:true},explicitProposalConfirmed:true,phaseCount:12,saveProof:{saved:true,oneOwnedVenture:true,noMoneyOrOrder:true},editStale:true,foreignCaseDenied:true,realModelCalls:0,noUnexpectedBrowserIO:true,screenshotDirectory:root},null,2));
  await a.close();
 }finally{await b.close()}
})().catch(e=>{console.error("Canonical local mock integration held:",ciProof?ciStage:e.message);if(ciProof)console.error("Closed login witness:",JSON.stringify(ciEvidence));process.exitCode=1});
