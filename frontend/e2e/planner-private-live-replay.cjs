// Actual App full-entry test with ALL HTTP API responses intercepted locally.
// This verifies the private admission boundary, not real model execution.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium}=require("playwright"),{expect}=require("@playwright/test");
const designIntegration=process.argv.includes("--design-integration");
const cwd=process.cwd(),output=path.join(cwd,"node_modules",".planner-proof",designIntegration?"private-live-ui-design-replay":"private-live-ui-replay"),dist=path.join(output,"dist");
fs.mkdirSync(output,{recursive:true});
const A="a1000000-0000-4000-8000-000000000001",B="b1000000-0000-4000-8000-000000000002",csrf="offline-private-csrf",opening="mujhe chhota kirana shop kholna hai, rented space abhi confirm nahi hai. Opening cash Rs 2000 hai.",model="gemini-3.5-flash-lite",day=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const turn={version:"founder-planner-ui-v1",turn_id:"turn1",case_ref:{case_id:"plan1",snapshot_id:"snap1",revision:1,as_of:day},locale:"hi",stage:"discover",reply:"यह एक काल्पनिक जाँच का जवाब है। अभी जगह और ग्राहकों की जानकारी चाहिए।",evidence:[{id:"f-utterance",status:"founder_reported",label:opening,source_ref:null,checked_on:null}],unknowns:["ग्राहक कितने हैं, पता नहीं।","किराया और सप्लायर के दाम अभी पता नहीं हैं।"],interaction:{kind:"question",id:"q1",text:"दुकान कहाँ खोलने की सोच रहे हैं?"}};
const pre={auth_mode:"cookie",permission_epoch:1,pinned_model:model,active_model_route:"live_gemini_synthetic_only",live_model_enabled:true,real_founder_data_allowed:false,synthetic_only_enforced:true,adult_audience_verified:true,egress_consent_granted:true,approved_synthetic_scenario_ids:["tailor_te_roman","kirana_hi_hinglish","dairy_en_operating","zero_capital_hi"],case_bound:false,case_ref:null,synthetic_approved:null,synthetic_scenario_id:null,turns_recorded:0,live_gemini_turns:0,mock_injected_turns:0,actual_live_gemini_verified:false,total_input_tokens:0,total_output_tokens:0,total_thoughts_tokens:0,total_tokens:0,last_turn:null};
const telemetry={turn_id:turn.turn_id,requested_model_id:model,actual_model_id:model,execution_mode:"live_gemini",finish_reason:"STOP",attempts:1,input_tokens:2063,output_tokens:354,latency_ms:8164,validation_passed:true,repair_attempted:false};
const {repair_attempted:_,...baseUsage}=telemetry,usage={...baseUsage,thoughts_tokens:99,total_tokens:2516,final_text_thought_signature_present:true};
const bound={...pre,case_bound:true,case_ref:turn.case_ref,synthetic_approved:true,synthetic_scenario_id:"kirana_hi_hinglish",turns_recorded:1,live_gemini_turns:1,actual_live_gemini_verified:true,total_input_tokens:2063,total_output_tokens:354,total_thoughts_tokens:99,total_tokens:2516,last_turn:usage};
const draft={draft_id:"draft1",field:"cash_pool",action:"mark_unknown",value:"unknown",is_unknown:true,paise_value:null,dated_cash_opening_paise:null,dated_cash_events:[],status:"unconfirmed_model_suggestion",proposed_at_revision:1,source_turn_id:turn.turn_id};
const detail={case_ref:turn.case_ref,entry_mode:"discover_skill",business_category:"custom",suggested_entry_mode:"challenge_idea",suggested_category:"retail_vending",locale:"hi",stage:"discover",status:"active",persisted_venture_id:null,founder_statements:[{fact_id:"utt1",field:"authored_utterance",value:opening,status:"current",provenance:"founder_verbatim",is_unknown:false,reported_at_revision:1,paise_value:null}],proposed_fact_extractions:[draft],model_hypotheses:[],verified_evidence:[],confirmed_dated_cash_schedule:null,checked_calculations:[],establishment_roadmap:null,decision_receipt:{approval_required:true,language_code:"hi",verdict:"needs_more_facts",confirmed_facts:[],calculations:[]},latest_turn:turn,telemetry:[telemetry]};
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".woff":"font/woff",".woff2":"font/woff2",".json":"application/json",".png":"image/png",".webmanifest":"application/manifest+json"};
let origin;const staticFailures=[];
const server=http.createServer((req,res)=>{try{const u=new URL(req.url,origin),file=path.resolve(dist,"."+decodeURIComponent(u.pathname==="/"?"/index.html":u.pathname));if(req.method!=="GET"||!file.startsWith(dist+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){staticFailures.push(req.method+" "+u.pathname);res.writeHead(403).end();return}res.writeHead(200,{"content-type":types[path.extname(file)]||"application/octet-stream","cache-control":"no-store"});fs.createReadStream(file).pipe(res)}catch{res.writeHead(403).end()}});
function replay(which){
 const resultTurn=which==="options-readonly"?{...turn,stage:"compare",reply:"दो काल्पनिक विकल्प",interaction:{kind:"options",options:[{id:"home",title:"घर से बिक्री",reason:"जगह की जाँच करें।",evidence_refs:["f-utterance"],unknowns:[turn.unknowns[0]]},{id:"pickup",title:"ऑर्डर के बाद सामान",reason:"ग्राहकों से पूछें।",evidence_refs:["f-utterance"],unknowns:[turn.unknowns[1]]}]}}:which==="task-readonly"?{...turn,stage:"establish",reply:"एक जाँच का जवाब",interaction:{kind:"task",task:{id:"check",title:"पहले जगह जाँचें",reason:"खर्च अभी तय नहीं है।",status:"blocked",evidence_refs:["f-utterance"],unknowns:turn.unknowns}}}:turn;
 const resultDetail={...detail,stage:resultTurn.stage,latest_turn:resultTurn};
 let logged=false,turns=0,preReads=0,boundReads=0,detailReads=0,resolveTurn;
 const pending=new Promise(r=>resolveTurn=r);
 const reply=(body,status=200,noStore=true)=>({status,headers:{"content-type":"application/json",...(noStore?{"cache-control":"private, no-store"}:{})},body:JSON.stringify(body)});
 return {get counts(){return {turns,preReads,boundReads,detailReads}},release:()=>resolveTurn(),async handle(method,u,body,headers){
  const p=u.pathname,owner=which==="owner-switch"&&turns>0?B:A;
  if(p==="/v1/config/bootstrap"&&method==="GET")return reply({app_env:"test",active_models:{},arena_catalog:{},domain_packs:[],domains_enabled:{},qa_enabled:false,slices:{},supported_languages:[]});
  if(p==="/v1/auth/login"&&method==="POST"){assert.equal(body.phone,"0000000001");assert.equal(body.password,"offline-synthetic-only");logged=true;return reply({access_token:"offline-not-credential",csrf_token:csrf,founder_id:A,display_name:"Test A",permission_epoch:1,practice_mode_enabled:false,preferred_language:"hi",token_type:"bearer"})}
  if(p==="/v1/auth/session"&&method==="GET")return logged?reply({authenticated:true,auth_mode:"cookie",csrf_token:csrf,founder_id:owner,permission_epoch:1}):reply({error:{code:"SESSION_REQUIRED"}},401);
  assert(logged,"private read before login");
  if(p==="/v1/auth/me"&&method==="GET")return reply({id:owner,display_name:"Test A",has_pin:false,inactivity_timeout_sec:300,pin_failed_attempts:0,pin_locked_until:null,practice_mode_enabled:false,preferred_language:"hi"});
  if(p==="/v1/context/business-profile"&&method==="GET")return reply({business_category:"custom",daily_hours:"0",economic_archetype:"buy_resell",entry_mode:"start_new",equipment:[],offer_card_type:"catalogue",offering_name:"",requires_fssai:false,skills:[],status:"proposed",unit_label:"",version:1});
  if(p==="/v1/context/capital-firewall"&&method==="GET")return reply({error:{code:"NO_CAPITAL_REVIEW"}},404);
  if(p==="/v1/consents"&&method==="GET")return reply({consents:[],dpdp_notice:"Offline synthetic replay"});
  if(p==="/v1/auth/preferences"&&method==="PATCH"){assert.deepEqual(body,{preferred_language:"hi"});return reply({id:A,display_name:"Test A",has_pin:false,inactivity_timeout_sec:300,pin_failed_attempts:0,pin_locked_until:null,practice_mode_enabled:false,preferred_language:"hi"})}
  if(p==="/v1/cofounder/planner/synthetic-session-status"&&method==="GET"){
   if(!u.search){preReads++;return reply(which==="denied"?{...pre,egress_consent_granted:false}:pre)}
   assert.equal(u.search,"?case_id=plan1");assert.equal(turns,1);boundReads++;return reply(which==="mock-proof"?{...bound,mock_injected_turns:1}:bound,200,which!=="cache-proof")
  }
  if(p==="/v1/cofounder/planner/turn"&&method==="POST"){
   assert.equal(turns++,0);assert.equal(headers["x-csrf-token"],csrf);assert.equal(headers["x-sahayak-audience"],"adult");assert(!headers.authorization&&!headers["x-sahayak-input-classification"]);assert.deepEqual(body,{version:"founder-planner-ui-v1",locale:"hi",case_ref:null,action:{kind:"start",text:opening}});
   if(which==="hide")await pending;
   if(which==="hold")return reply({error_code:"PLANNER_PROVIDER_UNAVAILABLE",status:"hold",retryable:true,state_mutated:false},503);
   return reply(resultTurn)
  }
  if(p==="/v1/cofounder/planner/cases/plan1"&&method==="GET"){assert.equal(turns,1);detailReads++;return reply(which==="draft-proof"?{...detail,proposed_fact_extractions:[{...draft,field:"available_capital",action:"set",value:"business_only",is_unknown:false,paise_value:200000}]}:which==="calculation-proof"?{...detail,checked_calculations:[{engine_source:"blueprint_cash"}]}:which==="nonfinite-draft"?{...detail,proposed_fact_extractions:[{...draft,field:"available_capital",value:"inf",action:"set",is_unknown:false}]}:which==="receipt-proof"?{...detail,decision_receipt:{...detail.decision_receipt,verdict:"go",calculations:[{}]}}:resultDetail)}
  throw Error("unexpected route "+method+" "+p)
 }}
}
(async()=>{
 const {build}=await import("vite");
 Object.assign(process.env,{VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE:"true",VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API:"false",VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE:"false",VITE_USE_COOKIE_SESSION:"true",VITE_API_BASE_URL:"",VITE_RENDER_AUTH_TEST:"true",VITE_RENDER_READ_ONLY_STAGING:"false",VITE_ENABLE_LOCAL_OPENING_VOICE:"false",VITE_ENABLE_LOCAL_DECISION_READ_ALOUD:"false",VITE_ENABLE_QA_INSPECTOR:"false"});
 await build({root:cwd,mode:"private-planner-proof",configFile:path.join(cwd,"vite.config.ts"),build:{outDir:dist,emptyOutDir:true},logLevel:"warn"});
 if(process.argv.includes("--build-only")){console.log("Private test build only; no provider or network request.");return}
 await new Promise(r=>server.listen(0,"127.0.0.1",r));origin="http://127.0.0.1:"+server.address().port;
 const browser=await chromium.launch({channel:"chrome",headless:true}),proof=[];
 try{for(const which of ["ok","denied","mock-proof","cache-proof","draft-proof","calculation-proof","nonfinite-draft","receipt-proof","hold","owner-switch","hide",...(designIntegration?["options-readonly","task-readonly"]:[])]){
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"}),fixture=replay(which),denied=[],errors=[];
  try{
   await context.route("**/*",async route=>{const req=route.request(),u=new URL(req.url());try{if(u.origin!==origin)throw Error("External origin");if(u.pathname.startsWith("/v1/"))return route.fulfill(await fixture.handle(req.method(),u,req.postDataJSON(),req.headers()));if(req.method()==="GET")return route.continue();throw Error("Unexpected non-read")}catch(e){if(which==="hide"&&u.pathname.endsWith("/turn"))return;denied.push(e.message);await route.abort()}});
   await context.addInitScript(()=>{const ops=[];Object.defineProperty(window,"__privateProofOps",{value:ops});for(const k of ["getUserMedia","getDisplayMedia"])if(navigator.mediaDevices?.[k])navigator.mediaDevices[k]=()=>{ops.push(k);throw Error("No media")};if(window.speechSynthesis)window.speechSynthesis.speak=()=>{ops.push("speak");throw Error("No speech")};const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){ops.push(String(k)+"="+String(v));return set.call(this,k,v)};});
   const p=await context.newPage(),q=id=>p.getByTestId(id);p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(15000);
   await p.goto(origin+"/");await expect(q("language-start-screen")).toBeVisible();await q("start-select-hi").click();await expect(q("audience-gate")).toBeVisible();if(designIntegration){await expect(q("auth-test-sign-in")).toContainText("निजी AI जाँच");await expect(q("auth-test-sign-in")).not.toContainText("नमूना जवाब");}await q("auth-test-sign-in").click();await expect(q("auth-screen")).toBeVisible();await q("auth-phone-input").selectOption("0000000001");await q("auth-password-input").fill("offline-synthetic-only");await q("auth-submit-btn").click();await expect(q("private-live-send")).toBeVisible();assert.equal(fixture.counts.turns,0);assert.equal(fixture.counts.preReads,0);
   await expect(q("private-live-proof")).toHaveCount(0);
   for(const id of ["cofounder-text-input","cofounder-speak-btn","planner-save-details","planner-edit-details","nav-business","nav-bill","bottom-nav","auth-test-task-menu"])await expect(q(id)).toHaveCount(0);
   const box=await q("private-live-send").boundingBox();assert(box.height>=48&&box.y+box.height<=844);
   await p.evaluate(()=>{const n=document.createElement("p");n.textContent="OFFLINE HTTP FIXTURE — NO PROVIDER CALL";n.style.cssText="position:sticky;top:0;z-index:99;background:#fff3cd;color:#3a2d00;padding:8px;text-align:center;font-weight:bold";document.body.prepend(n)});
   if(which==="ok")await p.screenshot({path:path.join(output,"offline-01-confirm.png")});
   await q("private-live-send").click();
   if(which==="hide"){await expect.poll(()=>fixture.counts.turns).toBe(1);await q("private-planner-hide").click();fixture.release();await expect(q("private-planner-unavailable")).toBeVisible()}
   else if(which==="ok"){await expect(q("private-live-proof")).toBeVisible();await expect(q("planner-question")).toHaveText(turn.interaction.text);await q("private-live-proof").locator("summary").click();await expect(q("private-live-proof")).toContainText("2516 tokens");await q("private-live-proof").locator("summary").click();await expect(q("planner-later-checks")).toBeVisible();await q("planner-later-checks").click();await expect(q("planner-unknowns")).toContainText(turn.unknowns[0]);await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:path.join(output,"offline-02-admitted.png")});await q("private-planner-hide").click();await expect(q("private-live-proof")).toHaveCount(0)}
   else if(which==="options-readonly"||which==="task-readonly"){
    await expect(q("private-live-proof")).toBeVisible();
    if(which==="options-readonly")await expect(q("planner-hypothesis")).toHaveCount(2);
    else await expect(q("planner-next-task")).toBeVisible();
    await expect(p.getByTestId(/^planner-consider-/)).toHaveCount(0);
    await expect(q("planner-review-task")).toHaveCount(0);
    await expect(q("cofounder-text-input")).toHaveCount(0);
    await expect(q("planner-save-details")).toHaveCount(0);
    await expect(q("planner-edit-details")).toHaveCount(0);
   }
   else if(which==="owner-switch"){await expect(q("audience-gate").or(q("private-planner-unavailable"))).toBeVisible()}
   else{await expect(p.getByRole("alert")).toBeVisible();await expect(q("private-live-proof")).toHaveCount(0);await expect(q("planner-current-turn")).toHaveCount(0)}
   await expect(q("private-live-send")).toHaveCount(0);await expect(q("planner-retry")).toHaveCount(0);await expect(q("planner-reload-case")).toHaveCount(0);
   assert.equal(fixture.counts.turns,which==="denied"?0:1);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.deepEqual(denied,[]);assert.deepEqual(errors,[]);const ops=await p.evaluate(()=>window.__privateProofOps);assert(!ops.some(x=>["getUserMedia","getDisplayMedia","speak"].includes(x)||x.includes(opening)||x.includes(turn.interaction.text)));
   proof.push({which,...fixture.counts,offlineOnly:true});
  }finally{fixture.release();await context.close()}
 }}finally{await browser.close();await new Promise(r=>server.close(r))}
 assert.deepEqual(staticFailures,[]);console.log(JSON.stringify({mode:"offline_http_fixture_no_actual_provider",proof,screenshots:output},null,2));
})().catch(e=>{console.error("Private offline UI proof held:",e.message);process.exitCode=1});