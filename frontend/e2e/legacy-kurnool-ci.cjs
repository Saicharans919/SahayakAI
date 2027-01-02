// Actual default app + real backend SSE + disposable PG. No mocked responses.
"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict");
const {chromium,expect}=require("@playwright/test");
let stage="start";
(async()=>{
 assert.equal(process.env.SAHAYAK_RUN_LEGACY_KURNOOL_CI,"1");
 const h=JSON.parse(fs.readFileSync(process.env.SAHAYAK_LEGACY_HANDSHAKE,"utf8"));
 assert.match(h.origin,/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/);
 assert(["baseline","fixed"].includes(h.expected));
 const baseline=h.expected==="baseline";
 const browser=await chromium.launch({headless:true,args:["--disable-background-networking","--disable-component-update","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1","--proxy-server=http://127.0.0.1:1","--proxy-bypass-list=127.0.0.1"]});
 try{
 const context=await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844},permissions:[],acceptDownloads:false});
 const page=await context.newPage(),q=id=>page.getByTestId(id),streamPath=h.origin+"/v1/cofounder/stream",applyPath=h.origin+"/v1/cofounder/apply";
 let external=0,streamCalls=0,applyCalls=0,errors=[];
 page.on("pageerror",()=>errors.push("pageerror"));
 page.on("request",r=>{if(r.url()===streamPath&&r.method()==="POST")streamCalls++;if(r.url()===applyPath&&r.method()==="POST")applyCalls++});
 page.on("response",r=>{
   if(r.status()>=400&&r.url().startsWith(h.origin+"/v1/")){
     const u=new URL(r.url()),last=u.pathname.split("/").at(-1);
     if(["capital-firewall","business-profile","session","turn","stream","apply","preview","preferences","me","orders","inventory","udhaar","scenarios"].includes(last))console.error("Legacy closed HTTP "+last+" "+r.status());
   }
 });
 await context.route("**/*",route=>{
   const u=new URL(route.request().url());
   if(u.origin!==h.origin){external++;return route.abort();}
   return route.continue();
 });
 await context.addInitScript(()=>{
   if(navigator.mediaDevices?.getUserMedia)navigator.mediaDevices.getUserMedia=()=>Promise.reject(Error("typed only"));
   if(window.speechSynthesis)window.speechSynthesis.speak=()=>{};
   navigator.sendBeacon=()=>false;
 });
 if(context.routeWebSocket)await context.routeWebSocket("**/*",s=>s.close());
 async function signIn(){
   stage="ordinary owner login";
   await page.goto(h.origin+"/");
   const login=q("auth-screen"),choose=q("start-select-te"),adult=q("audience-adult"),entry=q("blueprint-owner-entry"),newOwner=q("auth-test-sign-in");
   if(h.master){
     await expect(choose.or(newOwner).first()).toBeVisible();
     if(await choose.isVisible())await choose.click();
     await expect(newOwner).toBeVisible();await newOwner.click();
     await expect(login).toBeVisible();
     // Direct new-founder entry opens registration; this synthetic seeded
     // account deliberately chooses Login, then must land in actual composer.
     await expect(q("auth-tab-register")).toHaveAttribute("aria-selected","true");
     await q("auth-tab-login").click();
   }else{
     await expect(login.or(choose).or(adult).or(entry).first()).toBeVisible();
     if(await choose.isVisible())await choose.click();
     await expect(login.or(adult).or(entry).first()).toBeVisible();
     if(await adult.isVisible())await adult.click();
     await expect(login.or(entry).first()).toBeVisible();
     if(await entry.isVisible())await entry.click();
     await expect(login).toBeVisible();
   }
   await q("auth-phone-input").fill(h.phone);await q("auth-password-input").fill(h.password);
   const p=page.waitForResponse(r=>r.url()===h.origin+"/v1/auth/login"&&r.request().method()==="POST");
   await q("auth-submit-btn").click();
   const r=await p;assert.equal(r.status(),200);assert.equal((await r.json()).founder_id,h.owner);
   const cookies=await context.cookies(h.origin);
   assert(cookies.some(c=>c.name==="sahayak_session"&&c.httpOnly));assert(cookies.some(c=>c.name==="sahayak_csrf"&&!c.httpOnly));
 }
 async function mountLegacy(){
   await expect(q("nav-cofounder")).toBeVisible();
   await q("nav-cofounder").click();
   await expect(q("cofounder-text-input")).toBeVisible();
   await expect(q("cofounder-send-btn")).toBeVisible();
   await page.waitForLoadState("networkidle",{timeout:10000});
   await expect(q("planner-owner-live")).toHaveCount(0);await expect(q("planner-owner-contract-test")).toHaveCount(0);
   await expect(q("personal-context")).toBeVisible();
 }
 async function reviewContext(draft){
   if(!await q("personal-context-confirmed").isVisible()){
     const n=streamCalls;
     if(draft){
       await q("cofounder-text-input").fill(draft);
       try{await expect(q("cofounder-text-input")).toHaveValue(draft);await expect(q("cofounder-send-btn")).toBeEnabled();}
       catch(e){console.error("Legacy composer closed diagnostic "+JSON.stringify({inputRetained:await q("cofounder-text-input").inputValue().catch(()=>null)===draft,sendVisible:await q("cofounder-send-btn").isVisible().catch(()=>false),sendEnabled:await q("cofounder-send-btn").isEnabled().catch(()=>false)}));throw e;}
       await q("cofounder-send-btn").click();
       await expect(q("personal-context-state")).toBeVisible();
       assert.equal(streamCalls,n,"Unreviewed draft must not dispatch");
     }else if(!await q("personal-context-state").isVisible())await q("personal-context-open").click();
     await q("personal-context-state").selectOption("Andhra Pradesh");
     await expect(q("personal-context-state")).toHaveValue("Andhra Pradesh");
     await q("personal-context-hours").fill(String(h.hours??4));
     try{
       await expect(q("personal-context-state")).toHaveValue("Andhra Pradesh");
       await expect(q("personal-context-hours")).toHaveValue(String(h.hours??4));
       await expect(q("personal-context-confirm")).toBeEnabled();
     }catch(e){
       console.error("Legacy review closed diagnostic "+JSON.stringify({stateCorrect:await q("personal-context-state").inputValue().catch(()=>null)==="Andhra Pradesh",hoursCorrect:await q("personal-context-hours").inputValue().catch(()=>null)===String(h.hours??4),confirmEnabled:await q("personal-context-confirm").isEnabled().catch(()=>false),streamCalls}));throw e;
     }
     await q("personal-context-confirm").click();
     await expect(q("personal-context-confirmed")).toBeVisible();
     assert.equal(streamCalls,n,"Review alone must not dispatch");
   }
 }
 function finalEvent(s){
   const frames=s.split(/\r?\n/).filter(l=>l.startsWith("data: ")).map(l=>JSON.parse(l.slice(6)));
   assert(frames.length>0);assert.equal(frames.filter(x=>x.type==="final_turn").length,1);
   const last=frames.at(-1);assert.equal(last.type,"final_turn");assert(last.payload.turn&&!last.payload.error);
   return last.payload;
 }
 async function send(message){
   const before=streamCalls,priorReplies=await q("cofounder-assistant-reply").count();
   await q("cofounder-text-input").fill(message);
   await expect(q("cofounder-text-input")).toHaveValue(message);
   await expect(q("cofounder-send-btn")).toBeEnabled();
   const p=page.waitForResponse(r=>r.url()===streamPath&&r.request().method()==="POST");
   await q("cofounder-send-btn").click();
   const r=await p;assert.equal(r.status(),200);assert.match(r.headers()["content-type"],/text\/event-stream/);
   assert.match(r.headers()["cache-control"],/no-store/i);
   const req=r.request().postDataJSON();
   assert.equal(r.request().headers()["x-sahayak-audience"],"adult");
   assert.equal(req.message,message);assert.equal(req.language_code,"te");
   assert.equal(req.founder_context.state,"Andhra Pradesh");assert.equal(Number(req.founder_context.daily_hours),h.hours??4);
   const payload=finalEvent(await r.text());
   assert.equal(streamCalls,before+1);
   await expect(page.locator("article.cf-turn").last().locator(".cf-utterance")).toContainText(message);
   await expect(q("cofounder-assistant-reply").last()).toBeVisible();await expect(q("cofounder-send-btn")).toBeDisabled();
   return {req,payload};
 }
 if(h.phaseA){
   stage="exact PhaseA guest practice entry";
   await page.goto(h.origin+"/");await q("start-select-te").click();await q("audience-adult").click();
   const g=id=>q("local-founder-"+id);
   await expect(g("route")).toBeVisible();
   await g("mode-critique").click();await g("offer").fill("కర్నూలు టీ స్టాల్");
   await g("step-next").click();await g("unit").fill("కప్పు");await g("quantity").fill("50");
   await expect(g("availableMinutes")).toHaveValue("");await g("available-hours-4").click();
   await expect(g("availableMinutes")).toHaveValue("240");await expect(g("available-hours-4")).toHaveAttribute("aria-pressed","true");
   await g("minutesPerUnit").fill("2");await g("step-next").click();
   await expect(g("scope")).not.toHaveAttribute("open","");
   await g("cash-estimate").click();await g("unitCost").fill("4");await g("fixedCost").fill("1500");await g("businessCash").fill("5000");
   await g("terms-complete").click();await g("review-offer").click();
   await expect(g("guided-decision")).toContainText(/120|౧౨౦/);
   await expect(g("guided-decision")).toContainText(/50|౫౦/);
   await expect(g("guided-decision")).not.toContainText(/₹\s*1,?700(?:\.00)?/);
   await expect(g("review-costs")).toBeVisible();
   assert.equal(await g("review-details").evaluate(e=>e.closest("details").open),false);
   stage="PhaseA work/sell change retires prior cost terms";
   await g("review-costs").click();await expect(g("scope")).toHaveAttribute("open","");
   await expect(g("unitCost")).toHaveValue("4");await expect(g("fixedCost")).toHaveValue("1500");await expect(g("businessCash")).toHaveValue("5000");
   await g("work").fill("Kurnool");await g("sell").fill("Kurnool");
   await expect(g("terms-partial")).toHaveAttribute("aria-pressed","true");await expect(g("cost-terms-review")).toBeVisible();
   await g("review-offer").click();await expect(g("guided-decision")).not.toContainText(/₹\s*1,?700(?:\.00)?/);
   await g("review-costs").click();await expect(g("terms-partial")).toHaveAttribute("aria-pressed","true");
   await g("terms-complete").click();await g("review-offer").click();
   await expect(g("guided-decision")).toContainText(/₹\s*1,?700(?:\.00)?/);
   await expect(g("guided-decision")).toContainText(/₹\s*5,?000(?:\.00)?/);
   await expect(g("guided-decision")).toContainText(/120|౧౨౦/);
   assert.equal(await g("review-details").evaluate(e=>e.closest("details").open),false);
   await g("review-details").click();await expect(g("scenario-cash")).toHaveAttribute("data-cash-state","assumption");
   await expect(g("scenario-cash")).toContainText(/₹\s*1,?700(?:\.00)?/);
   assert.equal(streamCalls,0);assert.equal(applyCalls,0);
   stage="leave guest practice and explicit separate signed new journey";
   await g("exit").click();
   const choose=q("start-select-te"),newOwner=q("auth-test-sign-in");
   await expect(choose.or(newOwner).first()).toBeVisible();
   if(await choose.isVisible())await choose.click();
   await expect(newOwner).toBeVisible();await newOwner.click();await expect(q("auth-screen")).toBeVisible();
   await expect(q("auth-tab-register")).toHaveAttribute("aria-selected","true");await q("auth-tab-login").click();
   await q("auth-phone-input").fill(h.phone);await q("auth-password-input").fill(h.password);
   const lp=page.waitForResponse(r=>r.url()===h.origin+"/v1/auth/login"&&r.request().method()==="POST");await q("auth-submit-btn").click();
   const lr=await lp;assert.equal(lr.status(),200);assert.equal((await lr.json()).founder_id,h.owner);
   await expect(q("cofounder-send-btn")).toBeVisible({timeout:15000});
   await expect(q("cofounder-text-input")).toHaveValue("");await expect(q("cofounder-assistant-reply")).toHaveCount(0);
   assert.equal(streamCalls,0);assert.equal(applyCalls,0);assert.equal(external,0);assert.deepEqual(errors,[]);
   console.log(JSON.stringify({fixture:"exact-PhaseA-guest-synthetic",capacity:120,target:50,knownCost:1700,cash:5000,placesInitiallyCollapsed:true,placeChangeRetiredCost:true,privatePracticeNotSaved:true,separateSignedComposer:true,realModelCalls:0}));
   return;
 }
 await signIn();
 if(h.master)await expect(q("cofounder-send-btn")).toBeVisible({timeout:15000});
 await mountLegacy();
 stage="Turn1 review then exact legacy SSE";
 await reviewContext(h.start);
 const first=await send(h.start);
 assert.equal(first.payload.turn.intent,"explore_business");
 assert.equal(first.payload.turn.provider,"fixture-structured-kurnool-v1");
 assert(first.payload.turn.assistant_reply.includes(h.practical),"Actual canonical SSE must contain useful sentence");
 const firstReply=q("cofounder-assistant-reply").last();
 const firstOption=q("proposal-option-0").first();
 await expect(firstOption).toBeVisible();
 const rawOptions=first.payload.turn.proposal.business_options;
 assert(rawOptions.length>0);assert(rawOptions[0].title.includes("టీ"));
 const beforeContext=await q("personal-context-confirmed").isVisible();
 const usefulVisible=(await firstReply.innerText()).includes(h.practical);
 let savingsBlank=false,examplePrefilled=false,approveEnabled=false;
 const firstCard=q("proposal-card-explore_business").first();
 if(baseline){
   await firstCard.getByTestId("proposal-edit-toggle").click();
   const amount=await firstCard.getByTestId("proposal-edit-savings").inputValue();
   examplePrefilled=Number(amount)===10000;
   approveEnabled=await firstCard.getByTestId("proposal-approve-btn").isEnabled();
   // Observe the old unsafe affordance; never click Save on it.
   console.log(JSON.stringify({fixture:"legacy-kurnool-synthetic-baseline",rawUseful:true,visibleUseful:usefulVisible,
      contextStillReviewed:beforeContext,examplePrefilled,approximateSavedCandidate:examplePrefilled?10000:null,approvalEnabled:approveEnabled,
      rawOptionHasLegacyPolicy:rawOptions.some(o=>o.schemes?.length)}));
   assert.equal(applyCalls,0);
   if(!beforeContext)await reviewContext(h.follow);
 }else{
   assert(beforeContext,"Context must survive first actual turn");
   await expect(firstReply).toContainText(h.practical);
   await expect(q("cofounder-policy-warning").last()).toBeVisible();
   await expect(firstCard.getByTestId("proposal-edit-savings")).toBeVisible();
   savingsBlank=(await firstCard.getByTestId("proposal-edit-savings").inputValue())==="";
   assert(savingsBlank);
   for(const opt of rawOptions){assert(opt.recommended_total_savings_inr==null||Number(opt.recommended_total_savings_inr)===5000,"No illustrative cash substituted for founder-reported ₹5000");}
   assert.equal(await firstCard.getByTestId("proposal-edit-reserve").inputValue(),"");
   await expect(firstCard.getByTestId("proposal-approve-btn")).toBeDisabled();
   await expect(firstOption).toContainText(rawOptions[0].title);
 }
 if(h.master){
   assert(!baseline,"Exact master is a fixed-mode replay");
   stage="master Turn1 approve actual total and own explicit reserve";
   for(const opt of rawOptions)assert(opt.recommended_total_savings_inr==null||Number(opt.recommended_total_savings_inr)===5000);
   await expect(firstCard.getByTestId("proposal-edit-savings")).toBeVisible();
   assert.equal(await firstCard.getByTestId("proposal-edit-savings").inputValue(),"");
   assert.equal(await firstCard.getByTestId("proposal-edit-reserve").inputValue(),"");
   await expect(firstCard.getByTestId("proposal-approve-btn")).toBeDisabled();
   await firstCard.getByTestId("proposal-edit-biz-name").fill(h.label);
   await firstCard.getByTestId("proposal-edit-savings").fill("౫,౦౦౦");
   await firstCard.getByTestId("proposal-edit-reserve").fill("౨,౦౦౦");
   const saveResponse=page.waitForResponse(r=>r.url()===applyPath&&r.request().method()==="POST");
   await firstCard.getByTestId("proposal-approve-btn").click();
   const sr=await saveResponse;assert.equal(sr.status(),200);
   const request=sr.request().postDataJSON();const setup=request.business_setup,receipt=await sr.json();
   assert.equal(setup.total_savings_inr,"5000");assert.equal(setup.household_reserve_inr,"2000");
   assert.equal(setup.daily_hours,"6");assert.equal(setup.offering_name,h.label);
   assert.match(setup.venture_operation_id,/^[a-f0-9-]{36}$/);
   assert.equal(receipt.persisted_remotely,true);assert.equal(Number(receipt.total_savings_inr),5000);
   assert.equal(Number(receipt.household_reserve_inr),2000);assert.equal(Number(receipt.business_limit_inr),3000);
   assert.match(receipt.venture_id,/^[a-f0-9-]{36}$/);assert.equal(receipt.venture_case_revision,1);
   const venture=receipt.venture_id;
   // Updated durable approval deliberately STAYS in this active composer.
   await expect(firstCard.getByTestId("proposal-saved-badge")).toBeVisible();
   await expect(firstCard.getByTestId("proposal-view-business-btn")).toBeVisible();
   assert.equal(applyCalls,1);
   stage="master postapproval context retained";
   await expect(q("cofounder-send-btn")).toBeVisible();
   await expect(q("personal-context-confirmed")).toBeVisible();
   await expect(q("personal-context-confirmed")).toContainText("ఆంధ్రప్రదేశ్");
   await expect(q("personal-context-confirmed")).toContainText("6");
   stage="master exact Turn2 deterministic conditional contribution";
   const profit=await send(h.follow);
   assert.equal(profit.req.founder_context.state,"Andhra Pradesh");assert.equal(Number(profit.req.founder_context.daily_hours),6);
   assert.equal(profit.payload.turn.intent,"plan_profit");
   const plan=profit.payload.turn.proposal.profit_plan;assert(plan);
   assert.equal(Number(plan.selling_price_per_unit_inr),10);
   assert.equal(Number(plan.unit_cost_inr),4);
   assert.equal(plan.units_per_day,80);
   assert.equal(Number(plan.founder_hours_per_day),6);
   assert.equal((Number(plan.selling_price_per_unit_inr)-Number(plan.unit_cost_inr))*plan.units_per_day,480);
   const profitCard=page.locator("article.cf-turn").last().getByTestId("proposal-card-plan_profit");
   await expect(profitCard).toBeVisible();
   // Require conditional advice, never a premature confirmed/saved profit.
   const grossPreview=profitCard.getByTestId("proposal-profit-gross-preview");
   await expect(grossPreview).toBeVisible();await expect(grossPreview).toContainText(/480(?:\.00)?/);
   await expect(grossPreview).toContainText("ఇది తుది లాభం కాదు");
   await expect(grossPreview).toContainText("రోజువారీ ఇతర ఖర్చులు, వృథా ఇంకా తీసేయలేదు");
   const grossVisible=true;
   console.log(JSON.stringify({fixture:"exact-master-profit",price:10,cost:4,units:80,reviewedHours:6,grossBeforeUnknown:480,grossVisible,
     rawContains480:/480(?:\.00)?/.test(profit.payload.turn.assistant_reply),applyCalls}));
   assert(grossVisible,"Founder must see conditional gross contribution ₹480 before unknown costs");
   await expect(profitCard.getByTestId("proposal-profit-input-review")).toBeVisible();
   assert.equal(await profitCard.getByTestId("proposal-edit-hours").inputValue(),"");
   assert.equal(Number(await profitCard.getByTestId("proposal-edit-price").inputValue()),10);
   assert.equal(Number(await profitCard.getByTestId("proposal-edit-cost").inputValue()),4);
   assert.equal(Number(await profitCard.getByTestId("proposal-edit-units").inputValue()),80);
   assert.equal(await profitCard.getByTestId("proposal-edit-overhead").inputValue(),"");
   assert.equal(await profitCard.getByTestId("proposal-edit-waste").inputValue(),"");
   await expect(profitCard.getByTestId("proposal-review-profit")).toBeDisabled();
   await expect(profitCard.getByTestId("proposal-approve-btn")).toHaveCount(0);
   assert.equal(applyCalls,1,"Unconfirmed profit has no save");
   stage="master combined government/FSSAI and office";
   const combined=await send(h.office);
   const all=[combined.payload.turn.proposal,...(combined.payload.proposals??[])].filter(Boolean);
   assert(all.some(p=>p.intent==="check_schemes"),"Combined ask retains scheme-check proposal");
   assert(all.some(p=>p.intent==="locate_office"),"Combined ask retains office referral");
   const combinedTurn=page.locator("article.cf-turn").last();
   for(const id of ["proposal-card-check_schemes","proposal-card-locate_office"]){
     const card=combinedTurn.getByTestId(id);if(!await card.isVisible())await card.locator("xpath=..").locator("summary").first().click();
     await expect(card).toBeVisible();
   }
   assert.equal(applyCalls,1);
   stage="master direct Kurnool PIN office";
   const direct=await send(h.directOffice);
   assert.equal(direct.payload.turn.intent,"locate_office");
   const locator=direct.payload.turn.proposal.office_locator;assert.equal(locator.pincode,"518001");
   assert.equal(locator.candidate_only,true);assert.equal(locator.area_classification,"unknown");
   assert(locator.offices.every(x=>!x.phone));
   const location=page.locator("article.cf-turn").last().getByTestId("proposal-card-locate_office");
   await expect(location).toBeVisible();
   await expect(location.getByTestId("locator-area-badge")).toContainText("పని చేసే ప్రాంతం నిర్ధారించలేదు");
   await expect(location.locator('a[href="https://kurnool.ap.gov.in/industries/"]')).toBeVisible();
   await expect(location.locator('a[href="https://kurnool.cdma.ap.gov.in/ulbprofile/kurnool/services/"]')).toBeVisible();
   await expect(q("personal-context-confirmed")).toBeVisible();await expect(q("personal-context-confirmed")).toContainText("6");
   stage="master exact sale receipt";
   const sale=await send(h.sale);assert.equal(sale.payload.turn.intent,"record_money");
   assert.equal(sale.payload.turn.proposal.money_drafts.length,1);
   assert.equal(Number(sale.payload.turn.proposal.money_drafts[0].amount_inr),700);
   await approveMoney(page.locator("article.cf-turn").last().getByTestId("proposal-card-record_money"),"sale",700);
   stage="master one aggregate named expense receipt";
   const cost=await send(h.expense);assert.equal(cost.payload.turn.intent,"record_money");
   const d=cost.payload.turn.proposal.money_drafts;assert.equal(d.length,1);
   assert.equal(Number(d[0].amount_inr),300);
   for(const item of ["పాలు","టీ పొడి","చక్కెర"])assert((d[0].item+" "+d[0].note).includes(item));
   assert.equal(applyCalls,2);
   await approveMoney(page.locator("article.cf-turn").last().getByTestId("proposal-card-record_money"),"expense",300);
   assert.equal(applyCalls,3);
   stage="master same owner saved business and ledger";
   if(!await firstCard.isVisible())await page.getByText("ఇంతకుముందు మాట్లాడినవి",{exact:true}).click();
   await expect(firstCard.getByTestId("proposal-view-business-btn")).toBeVisible();
   await firstCard.getByTestId("proposal-view-business-btn").click();
   await expect(q("my-business-view")).toBeVisible();
   await expect(q("venture-case-item-"+venture)).toBeVisible({timeout:15000});
   if(!await q("venture-case-selected").isVisible())await q("venture-case-item-"+venture).click();
   await expect(q("venture-case-selected")).toContainText(h.label);
   await q("biz-tab-ledger").click();await expect(q("approved-ledger-entry")).toHaveCount(2);
   await page.reload({waitUntil:"domcontentloaded"});
   const returning=q("legacy-owner-saved"),nav=q("nav-business"),start=q("start-select-te"),auth=q("auth-screen");
   await expect(returning.or(nav).or(start).or(auth).first()).toBeVisible({timeout:15000});
   console.log(JSON.stringify({fixture:"exact-master-reload",returning:await returning.isVisible(),nav:await nav.isVisible(),languageStart:await start.isVisible(),auth:await auth.isVisible(),ownerCookie:(await context.cookies(h.origin)).some(x=>x.name==="sahayak_session")}));
   if(!await nav.isVisible()){
     assert(!await start.isVisible(),"Retain explicit Telugu language preference");
     await expect(returning).toBeVisible();await returning.click();
     await expect(q("my-business-view").or(auth).first()).toBeVisible({timeout:15000});
     if(await auth.isVisible()){
       await q("auth-phone-input").fill(h.phone);await q("auth-password-input").fill(h.password);
       const lp=page.waitForResponse(r=>r.url()===h.origin+"/v1/auth/login"&&r.request().method()==="POST");
       await q("auth-submit-btn").click();const lr=await lp;assert.equal(lr.status(),200);assert.equal((await lr.json()).founder_id,h.owner);
     }
   }else if(!await q("my-business-view").isVisible())await nav.click();
   await expect(q("lang-pill")).toContainText("తెలుగు");
   await expect(q("my-business-view")).toBeVisible();await expect(q("venture-case-item-"+venture)).toBeVisible();
   await q("venture-case-item-"+venture).click();await expect(q("venture-case-selected")).toContainText(h.label);
   await q("biz-tab-ledger").click();await expect(q("approved-ledger-entry")).toHaveCount(2);
   assert.equal(streamCalls,6);assert.equal(applyCalls,3);assert.equal(external,0);assert.deepEqual(errors,[]);
   console.log(JSON.stringify({fixture:"exact-Antigravity-transcript-synthetic-replay",realModelCalls:0,actualSseTurns:6,confirmedTotal:5000,explicitTestReserve:2000,reviewedHours:6,conditionalGross:480,profitSaved:false,sale:700,oneAggregateExpense:300,reload:true}));
   return;
 }
 stage="Turn2 persistent reviewed context/history";
 const second=await send(h.follow);
 const historical=second.req.history.filter(x=>x.role==="assistant");
 const historyUseful=historical.some(x=>x.text.includes(h.practical));
 if(baseline){
   console.log(JSON.stringify({fixture:"legacy-kurnool-synthetic-baseline",turn2HistoryUseful:historyUseful,secondContext:second.req.founder_context.state}));
   assert.equal(applyCalls,0);assert.equal(streamCalls,2);assert(!usefulVisible||!historyUseful||examplePrefilled||!beforeContext,"Expected baseline defect not reproduced");
   return;
 }
 assert(historyUseful,"Useful prior assistant guidance must remain in safe history");
 await expect(q("personal-context-confirmed")).toBeVisible();
 const secondReply=await q("cofounder-assistant-reply").last().innerText();
 const practicalAlternatives=["దగ్గరలోని దుకాణాల వారిని","మీ దగ్గర ఒకరు ఈ ధరకు కొంటారో అడిగి చూడండి","స్థానిక సరుకు ధరలు ముందుగా తెలుసుకోండి","ఉదయం టీ కొనేవాళ్లు ఎక్కడ ఉంటారో ముందుగా చూడండి"];
 console.log(JSON.stringify({fixture:"legacy-turn2-observation",intent:second.payload.turn.intent,rawPractical:practicalAlternatives.map(s=>second.payload.turn.assistant_reply.includes(s)),visiblePractical:practicalAlternatives.map(s=>secondReply.includes(s)),historyUseful,contextReviewed:await q("personal-context-confirmed").isVisible()}));
 assert.equal(second.payload.turn.intent,"business_playbook_guide");
 assert.equal(second.payload.turn.proposal.can_approve,false);
 assert.equal(second.payload.turn.proposal.money_drafts?.length??0,0);
 assert.equal(applyCalls,0,"Planning question cannot record money");
 assert(practicalAlternatives.some(s=>second.payload.turn.assistant_reply.includes(s)&&secondReply.includes(s)),"Actual canonical practical followup must be visible");
 const costTerms=["పాలు","టీ పొడి","చక్కెర","ఇంధనం","కప్పుల"];
 console.log(JSON.stringify({fixture:"legacy-turn2-cost-observation",rawCost:costTerms.map(s=>second.payload.turn.assistant_reply.includes(s)),visibleCost:costTerms.map(s=>secondReply.includes(s))}));
 for(const item of costTerms){assert(second.payload.turn.assistant_reply.includes(item)&&secondReply.includes(item),"Actual concrete no-spend input-cost guidance visible: "+item);}
 const secondPolicy=second.payload.turn.proposal?.intent==="business_playbook_guide"&&(second.payload.turn.proposal.playbook_guide?.compliance_notes?.length??0)>0;
 if(secondPolicy)await expect(q("cofounder-policy-warning").last()).toBeVisible();
 stage="Kurnool PIN official referral";
 const office=await send(h.office);
 assert.equal(office.payload.turn.intent,"locate_office");
 const location=q("proposal-card-locate_office").last();await expect(location).toBeVisible();
 const locator=office.payload.turn.proposal.office_locator;
 assert.equal(locator.pincode,"518001");
 // Candidate-only navigation, not verified address or eligibility.
 await expect(location.locator('a[href="https://kurnool.ap.gov.in/industries/"]')).toBeVisible();
 await expect(location.locator('a[href="https://kurnool.cdma.ap.gov.in/ulbprofile/kurnool/services/"]')).toBeVisible();
 assert.equal(locator.candidate_only,true);assert.equal(locator.area_classification,"unknown");
 await expect(location.getByTestId("locator-area-badge")).toContainText("పని చేసే ప్రాంతం నిర్ధారించలేదు");
 assert(locator.offices.every(x=>!x.phone),"No unverified phone for candidate office referral");
 stage="explicit actual funds review and persisted setup";
 if(!await firstCard.isVisible())await page.getByText("ఇంతకుముందు మాట్లాడినవి",{exact:true}).click();
 await expect(firstCard).toBeVisible();
 const saveExpect=page.waitForResponse(r=>r.url()===applyPath&&r.request().method()==="POST");
 await firstCard.getByTestId("proposal-edit-biz-name").fill(h.label);
 await firstCard.getByTestId("proposal-edit-savings").fill("౫,౦౦౦");
 await firstCard.getByTestId("proposal-edit-reserve").fill("౨,౦౦౦");
 await expect(firstCard.getByTestId("proposal-approve-btn")).toBeEnabled();
 await firstCard.getByTestId("proposal-approve-btn").click();
 const sr=await saveExpect;assert.equal(sr.status(),200);
 const setup=sr.request().postDataJSON().business_setup,receipt=await sr.json();
 assert.equal(setup.total_savings_inr,"5000");assert.equal(setup.household_reserve_inr,"2000");
 assert.equal(setup.offering_name,h.label);assert.equal(receipt.persisted_remotely,true);
 assert.equal(Number(receipt.business_limit_inr),3000);
 await expect(firstCard.getByTestId("proposal-saved-badge")).toBeVisible();
 assert.equal(applyCalls,1);
 await reviewContext(h.sale);
 stage="explicit sale preview and commit";
 const sale=await send(h.sale);
 assert.equal(sale.payload.turn.intent,"record_money");
 assert.equal(sale.payload.turn.proposal.money_drafts.length,1);
 assert.equal(Number(sale.payload.turn.proposal.money_drafts[0].amount_inr),700);
 async function approveMoney(card,kind,amount,item){
   const before=applyCalls;
   const p=page.waitForResponse(r=>r.url()===applyPath&&r.request().method()==="POST");
   await card.getByTestId("proposal-approve-btn").click();
   const r=await p;assert.equal(r.status(),200);
   const b=r.request().postDataJSON().money_entry,received=await r.json();
   assert.equal(b.action_type,kind);assert.equal(Number(b.amount_inr),amount);
   if(item)assert.equal(b.item,item);
   assert.equal(received.persisted_remotely,true);assert.equal(Number(received.money_receipt.amount_inr),amount);
   await expect(card.getByTestId("proposal-saved-badge")).toBeVisible();
   assert.equal(applyCalls,before+1);
 }
 await approveMoney(q("proposal-card-record_money").last(),"sale",700);
 stage="separate comma expenses";
 const exp=await send(h.expense);
 assert.equal(exp.payload.turn.intent,"record_money");
 const drafts=exp.payload.turn.proposal.money_drafts;
 assert.equal(drafts.length,2);assert.deepEqual(drafts.map(d=>[d.item,Number(d.amount_inr)]),[["పాలు",300],["టీ పొడి",150]]);
 assert.equal(applyCalls,2,"Model output cannot auto-write expense");
 const cards=page.locator("article.cf-turn").last().getByTestId("proposal-card-record_money");
 await expect(cards).toHaveCount(2);
 await approveMoney(cards.nth(0),"expense",300,"పాలు");
 await approveMoney(cards.nth(1),"expense",150,"టీ పొడి");
 stage="My Business persisted reload";
 await q("nav-business").click();await expect(q("my-business-view")).toBeVisible();
 await q("biz-tab-plan").click();await expect(q("approved-business-plan-card")).toContainText(h.label);
 await q("biz-tab-ledger").click();await expect(q("approved-ledger-entry")).toHaveCount(3);
 await page.reload({waitUntil:"domcontentloaded"});
 const nav=q("nav-business"),savedChoice=q("legacy-owner-saved"),startChoice=q("language-start-screen").or(q("start-select-te")).first(),adultChoice=q("audience-adult"),
       loginAfter=q("auth-screen"),primaryChoice=q("auth-test-sign-in");
 await expect(nav.or(savedChoice).or(startChoice).or(adultChoice).or(loginAfter).or(primaryChoice).first()).toBeVisible({timeout:15000});
 const reloadState={nav:await nav.isVisible(),savedChoice:await savedChoice.isVisible(),languageStart:await startChoice.isVisible(),
   adultChoice:await adultChoice.isVisible(),authScreen:await loginAfter.isVisible(),primaryChoice:await primaryChoice.isVisible(),
   htmlLang:await page.evaluate(()=>document.documentElement.lang),storedOwnerCookie:(await context.cookies(h.origin)).some(x=>x.name==="sahayak_session"),
   routeHash:await page.evaluate(()=>["","#/business","#/home"].includes(location.hash)?location.hash:"other")};
 console.log(JSON.stringify({fixture:"legacy-reload-observation",...reloadState}));
 if(!reloadState.nav){
   assert(!reloadState.languageStart,"Explicit Telugu choice must persist through reload; do not silently reselect to hide reset");
   await expect(savedChoice).toBeVisible({timeout:15000});
   // Fresh explicit adult returning-owner choice; never bypass audience gate.
   await savedChoice.click();
   await expect(q("my-business-view").or(loginAfter).first()).toBeVisible({timeout:15000});
   if(await loginAfter.isVisible()){
     await q("auth-phone-input").fill(h.phone);await q("auth-password-input").fill(h.password);
     const login=page.waitForResponse(r=>r.url()===h.origin+"/v1/auth/login"&&r.request().method()==="POST");
     await q("auth-submit-btn").click();const lr=await login;
     assert.equal(lr.status(),200);assert.equal((await lr.json()).founder_id,h.owner);
   }
 }else{
   if(!await q("my-business-view").isVisible())await nav.click();
 }
 await expect(q("lang-pill")).toContainText("తెలుగు");
 await expect(q("my-business-view")).toBeVisible();await q("biz-tab-plan").click();
 await expect(q("approved-business-plan-card")).toContainText(h.label);
 await q("biz-tab-ledger").click();await expect(q("approved-ledger-entry")).toHaveCount(3);
 await expect(q("approved-ledger-entry").filter({hasText:"పాలు"})).toHaveCount(1);
 await expect(q("approved-ledger-entry").filter({hasText:"టీ పొడి"})).toHaveCount(1);
 assert.equal(applyCalls,4);assert.equal(streamCalls,5);assert.equal(external,0);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({fixture:"legacy-kurnool-synthetic-regression",realModelCalls:0,actualSseTurns:5,
   contextContinuity:true,policyWarningSeparate:true,confirmedCash:5000,protectedHome:2000,actualSale:700,separateExpenses:[300,150],reload:true}));
 }finally{await browser.close()}
})().catch(e=>{const lines=String(e?.stack||"").match(/legacy-kurnool-ci\.cjs:\d+:\d+/g)||[];console.error("Legacy browser HOLD stage="+stage+" safe frames="+lines.slice(0,5).join(","));process.exitCode=1});
