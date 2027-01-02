// Actual owner browser + disposable PostgreSQL acceptance helper.
// Imported ONLY by dedicated mock-gateway CI harness. Never use with live provider,
// hosted account, or public endpoint. No planner/DB route fulfillment or bypass here.
const assert = require("node:assert/strict");
const { expect } = require("@playwright/test");
const CASE_LABEL = "Markapur home lunch kitchen";
const OPENING = "I want to open a cloud kitchen at home in Markapur and sell lunch boxes on Zomato. I have Rs 5000, keep Rs 3000 for my home, use at most Rs 2000 for business. I do not want a loan.";
const ANSWER = "I have a stove and pots at home. I can cook for three hours a day. I have not checked Zomato pickup or food permissions yet.";
const OPTION_FOLLOWUP = "I cannot rent a kitchen or borrow money. Can I first ask nearby shop workers what lunch they buy?";
const TASK_FOLLOWUP = "నేను అప్పు తీసుకోను. ముందుగా ఐదుగురిని భోజనం గురించి అడుగుతాను. డబ్బు ఖర్చు చేయను.";
const RESUMED_FOLLOWUP = "I asked five people, two liked the idea but nobody has ordered. Keep my Rs 2000 limit and do not borrow. What should I do next?";

async function runCloudKitchenOwnerProof({ page, origin, openOwner, readCounts, openSavedBusiness, mockNoticeId, captureStage=async()=>{}, captureMoment=async()=>{}, manualCash=false, resumeId, transitionId, transitionConfirmId, transitionSubmitId }) {
  assert(/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/u.test(origin), "Only disposable loopback");
  assert.equal(typeof openOwner, "function");
  assert.equal(typeof readCounts, "function");
  assert.equal(typeof mockNoticeId,"string");
  // Transitional UI integration IDs supplied by the exact reviewed mount, not guessed routes.
  for (const selector of [resumeId, transitionId, transitionConfirmId, transitionSubmitId])
    assert.equal(typeof selector, "function");
  const q = id => page.getByTestId(id);
  const denied = [], financial = [], sent = [], failures = [];
  const proof = { mode:"mock_injected", actualCanonicalHttp:true, actualOwnerApp:true, sameCase:false,
    realModelCalls:0, browserRounds:0, ownerPlanVersions:0, financialRecordsCreatedByTransition:null };
  page.on("pageerror", () => failures.push("page-error"));
  await page.route("**/*", route => {
    const req=route.request(), url=new URL(req.url()), method=req.method();
    if(url.origin !== origin) { denied.push("external"); return route.abort(); }
    if(!url.pathname.startsWith("/v1/")) return route.continue();
    if(url.pathname.startsWith("/v1/cofounder/planner/") && method==="POST") {
      const headers=req.headers();
      assert.equal(headers["x-sahayak-audience"], "adult");
      assert(headers["x-csrf-token"]);
      assert(!headers.authorization && !headers["x-llm-model"]);
    }
    if(method!=="GET" && method!=="HEAD" && (/^\/v1\/(ops|finance|transactions|orders|billing)(?:\/|$)/u.test(url.pathname)||/^\/v1\/venture-cases\/[^/]+\/orders$/u.test(url.pathname)) && !permittedOperatingWrite) financial.push(url.pathname);
    return route.continue();
  });
  const counts = async expected => {
    const n=await readCounts();
    assert.equal(n.gateway.real_calls,0);
    for(const key of ["financial_scenarios","transactions","orders","venture_written_quotes"]) assert.equal(n[key],0,key);
    if(expected!==undefined) {assert.equal(n.venture_cases,1); assert.equal(n.venture_case_revisions,expected);}
    return n;
  };
  const http = async (suffix, perform, method="POST", expectedStatus=200) => {
    const response=page.waitForResponse(r=>r.url()===origin+suffix && r.request().method()===method);
    await perform();
    const r=await response; assert.equal(r.status(),expectedStatus);
    assert.match(r.headers()["cache-control"]??"", /no-store/i);
    const body=await r.json();
    return { body, request:method==="POST"?r.request().postDataJSON():null };
  };
  const submit=async text=>{ await expect(q("cofounder-text-input")).toBeVisible(); await q("cofounder-text-input").fill(text); await captureMoment("Founder explains the situation","cofounder-text-input",1400); await expect(q("cofounder-send-btn")).toBeEnabled(); await q("cofounder-send-btn").click(); };
  const screen = async (turn) => {
    await expect(q("planner-current-turn")).toBeVisible();
    const id={question:"planner-question",options:"planner-options",task:"planner-next-task"}[turn.interaction.kind];
    assert(id,"Reviewed fixture must yield question, options or task");
    await expect(q(id)).toBeVisible();
    if(turn.interaction.kind==="question")await expect(q(id)).toContainText(turn.interaction.text);
    if(turn.interaction.kind==="task")await expect(q(id)).toContainText(turn.interaction.task.title);
    if(turn.interaction.kind==="options"){
      await expect(q("planner-hypothesis")).toHaveCount(turn.interaction.options.length);
      for(const option of turn.interaction.options)await expect(q("planner-hypothesis").filter({hasText:option.title})).toHaveCount(1);
    }
    await expect(q("cofounder-text-input")).toBeVisible();
    await expect(q("cofounder-send-btn")).toBeVisible();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const btn=await q("cofounder-send-btn").boundingBox(); assert(btn && btn.width>=48 && btn.height>=48);
  };
  let prior=null; let permittedOperatingWrite=false;
  const turn=async (perform,kind,locale,expectedText) => {
    const result=await http("/v1/cofounder/planner/turn",perform);
    const next=result.body; assert.equal(next.version,"founder-planner-ui-v1");
    assert.equal(result.request.action.kind,kind); assert.equal(result.request.locale,locale);
    if(expectedText!==undefined)assert.equal(result.request.action.text,expectedText);
    if(kind==="answer")assert.equal(result.request.action.question_id,prior.interaction.id);
    assert.equal(next.locale,locale);
    if(prior){assert.deepEqual(result.request.case_ref,prior.case_ref); assert.equal(next.case_ref.case_id,prior.case_ref.case_id); assert(next.case_ref.revision>prior.case_ref.revision);}
    else assert.equal(result.request.case_ref,null);
    prior=next; sent.push(kind); proof.browserRounds++;
    await screen(next); await counts(); return next;
  };
  await page.setViewportSize({width:390,height:844});
  await openOwner(page); // Harness must login via real owner auth or create approved disposable owner.
  await expect(q(mockNoticeId)).toBeVisible();
  await expect(q(mockNoticeId)).toContainText(/mock|fixture|no live AI/i);
  const first=await turn(()=>submit(OPENING),"start","en",OPENING);
  assert.equal(first.interaction.kind,"question"); await captureStage(page,"question");
  const options=await turn(()=>submit(ANSWER),"answer","en",ANSWER);
  assert.equal(options.interaction.kind,"options"); await captureStage(page,"options");
  const follow=await turn(()=>submit(OPTION_FOLLOWUP),"message","en",OPTION_FOLLOWUP);
  await captureMoment("Check market assumptions before spending","planner-options",1800);
  assert.equal(follow.interaction.kind,"options");
  assert(follow.interaction.options.every(o=>o.unknowns.some(u=>/permissions.*platform.*fees.*payout terms/i.test(u))),"Missing explicit unverified platform-service/fee/settlement constraints");
  const selected=follow.interaction.options.find(o=>/home|pre.order|ask/i.test(o.title));
  assert(selected,"Mock oracle must produce a contextual home/no-spend choice");
  await turn(()=>q("planner-consider-"+selected.id).click(),"consider","en");
  assert.equal(prior.interaction.kind,"task");
  await captureMoment("Choose a practical next step","planner-next-task",1900);
  // Language switch is an actual app action: no remount or new turn before founder sends.
  const beforeLocale=prior.case_ref;
  await q("lang-pill").click(); await q("lang-option-te").click();
  await expect(q("cofounder-workspace")).toHaveAttribute("lang","te");
  await expect(q("planner-next-task")).toBeVisible(); assert.deepEqual(prior.case_ref,beforeLocale);
  await captureMoment("Continue the same conversation in Telugu","planner-next-task",1900);
  await turn(()=>submit(TASK_FOLLOWUP),"message","te",TASK_FOLLOWUP);
  assert.equal(prior.interaction.kind,"task");
  await q("lang-pill").click(); await q("lang-option-hi").click();
  await expect(q("cofounder-workspace")).toHaveAttribute("lang","hi");
  await expect(q("planner-next-task")).toBeVisible();
  await q("lang-pill").click(); await q("lang-option-en").click();
  await expect(q("cofounder-workspace")).toHaveAttribute("lang","en");
  let caseId=prior.case_ref.case_id, path="/v1/cofounder/planner/cases/"+caseId;
  const initialCaseId=caseId;
  const readDetail=async()=>{const r=await page.request.get(origin+path,{headers:{"X-Sahayak-Audience":"adult"}});assert.equal(r.status(),200);return r.json()};
  const fact= (detail,field)=>detail.founder_statements.find(x=>x.field===field&&x.status==="current"&&x.provenance==="founder_confirmed_edit"&&!x.is_unknown);
  const budgetValue=detail=>fact(detail,"available_capital")?.paise_value;
  const cashFields=new Set(["available_capital","cash_pool","household_reserve"]);
  const assertBudget=detail=>{
    if(!manualCash){assert.equal(budgetValue(detail),200000);return;}
    assert.equal(fact(detail,"available_capital")?.paise_value,500000);
    assert.equal(fact(detail,"household_reserve")?.paise_value,300000);
    assert.equal(fact(detail,"cash_pool")?.value,"includes_household");
    const calculations=detail.checked_calculations.filter(x=>x.engine_source==="blueprint_cash");
    assert.equal(calculations.length,1);
    assert.equal(calculations[0].available_business_cash_paise,200000);
    assert(calculations[0].missing_facts.includes("remaining_commitments"),"Upper bound only, not available-to-spend consent");
  };
  let current=await readDetail();
  assert.equal(budgetValue(current),undefined);
  let checked;
  if(manualCash){
    const pendingIds=current.proposed_fact_extractions.filter(p=>p.status==="unconfirmed_model_suggestion"&&cashFields.has(p.field)).map(p=>p.draft_id);
    await q("planner-owner-cash-details").click();
    await expect(q("planner-owner-cash-pool")).toBeVisible();
    await q("planner-owner-cash-pool").selectOption("includes_household");
    await q("planner-owner-cash-total").fill("5000");
    await captureMoment("Total cash is ₹5,000","planner-owner-cash-total",2200);
    await q("planner-owner-cash-reserve").fill("3000");
    await captureMoment("Keep ₹3,000 for household needs","planner-owner-cash-reserve",2200);
    await expect(q("planner-owner-cash-preview")).toBeVisible();
    await expect(q("planner-owner-cash-preview")).toContainText(/2,?000(?:\.00)?/);
    await expect(q("planner-owner-cash-apply")).toBeDisabled();
    await captureMoment("Review the ₹2,000 upper bound before confirming","planner-owner-cash-preview",2600);
    await q("planner-owner-cash-confirm").check();
    await expect(q("planner-owner-cash-apply")).toBeEnabled();
    checked=await http(path+"/edit",()=>q("planner-owner-cash-apply").click());
    assert.deepEqual(checked.request,{
      expected_revision:prior.case_ref.revision,expected_snapshot_id:prior.case_ref.snapshot_id,
      expected_as_of:prior.case_ref.as_of,locale:prior.locale,
      updates:[{field:"available_capital",action:"set",value:"Rs 5000.00",paise_value:500000},
               {field:"cash_pool",action:"set",value:"includes_household",paise_value:null},
               {field:"household_reserve",action:"set",value:"Rs 3000.00",paise_value:300000}],
      reject_draft_ids:pendingIds,withdraw_chosen_plan:false,clear_dated_cash:false
    });
    await expect(q("planner-owner-cash-result")).toBeVisible();
    await expect(q("planner-owner-cash-result")).toContainText(/2,?000(?:\.00)?/);
    await captureMoment("Confirmed cash review, commitments still unresolved","planner-owner-cash-result",2600);
    for(const id of pendingIds)assert.equal(checked.body.proposed_fact_extractions.find(p=>p.draft_id===id)?.status,"rejected");
  }else{
    const capProposal=current.proposed_fact_extractions.find(x=>x.field==="available_capital"&&x.status==="unconfirmed_model_suggestion"&&x.paise_value===200000);
    assert(capProposal,"Fixture must propose founder-authored business budget");
    await q("planner-proposal-details").click();
    if(await q("planner-proposal-select").count())await q("planner-proposal-select").selectOption(capProposal.draft_id);
    await expect(q("planner-proposal-current")).toBeVisible();
    await captureMoment("Review the suggested budget before confirming","planner-proposal-current",2000);
    checked=await http(path+"/edit",()=>q("planner-proposal-confirm").click());
    assert.deepEqual(checked.request.confirm_draft_ids,[capProposal.draft_id]);
  }
  assert.equal(checked.body.case_ref.case_id,caseId);
  assert(checked.body.case_ref.revision>prior.case_ref.revision);
  assertBudget(checked.body);
  prior={...checked.body.latest_turn,case_ref:checked.body.case_ref};
  await expect(q("planner-roadmap-stale")).toBeVisible();
  await turn(()=>q("planner-review-task").click(),"review_task","en");
  assert.equal(prior.interaction.kind,"task");
  current=await readDetail();assertBudget(current);assert.equal(current.establishment_roadmap.stale,false);
  async function save(expectedVenture, expectedRev) {
    await q("planner-save-details").click(); await expect(q("planner-save-label")).toBeVisible();
    await q("planner-save-label").fill(CASE_LABEL);
    await captureMoment("Review and name the saved business plan","planner-save-label",1600);
    await expect(q("planner-save-confirmed")).toBeDisabled();
    await q("planner-save-confirm").check(); await expect(q("planner-save-confirmed")).toBeEnabled();
    const {body,request}=await http(path+"/review-save",()=>q("planner-save-confirmed").click());
    assert.equal(body.saved,true); assert.equal(request.plan_label,CASE_LABEL);assert.equal(body.case_ref.case_id,caseId);assert.equal(body.venture_case_revision,expectedRev===null?1:expectedRev+1);
    assert.equal(request.founder_confirmed,true);
    assert.equal(body.downstream_handoff.committed_money_or_order,false);
    assert.equal(body.downstream_handoff.requires_separate_approval,true);
    if(expectedVenture){assert.equal(body.venture_id,expectedVenture); assert.equal(request.link_existing_venture_id,expectedVenture); assert.equal(request.expected_venture_case_revision,expectedRev);}
    await expect(q("planner-save-result")).toBeVisible();
    assert(typeof request.operation_id==="string" && request.operation_id.length>0);
    return {...body,submittedOperationId:request.operation_id};
  }
  const before=await counts(); assert.equal(before.venture_cases,0);
  const saved=await save(null,null); const venture=saved.venture_id; assert(venture);
  await counts(1); proof.ownerPlanVersions=1; await captureStage(page,"reviewed-plan");
  await q("planner-open-saved").click();
  await expect(q("venture-case-selected")).toContainText(CASE_LABEL);
  await expect(q("venture-case-item-"+venture)).toBeVisible();
  // Fresh document load must read the durable selected business, not local wizard memory.
  await page.reload(); await openSavedBusiness(page,venture,{relogin:true});
  await expect(q("venture-case-item-"+venture)).toBeVisible();
  const resumed=await http("/v1/cofounder/planner/ventures/"+venture+"/resume",()=>q(resumeId(venture)).click());
  assert.deepEqual(resumed.request,{locale:"en",expected_venture_case_revision:1});
  assert.equal(resumed.body.venture_id,venture);assert.equal(resumed.body.venture_case_revision,1);assert.equal(resumed.body.saved_plan_revision,1);assert.equal(resumed.body.resumed,true);
  assert.equal(resumed.body.committed_money_or_order,false);assert.equal(resumed.body.financial_records_created,0);
  const detail=resumed.body.case_detail;
  assert.equal(detail.persisted_venture_id,venture);
  assert.notEqual(detail.case_ref.case_id,initialCaseId);assert.match(detail.case_ref.case_id,/^plan-resumed-/);
  assert(detail.case_ref.revision>saved.case_ref.revision);
  assert.equal(detail.telemetry.length,0);assertBudget(detail);
  caseId=detail.case_ref.case_id;path="/v1/cofounder/planner/cases/"+caseId;
  assert(detail.latest_turn);
  // Canonical resumption may mint a new planner revision; use the authoritative readback.
  prior={...detail.latest_turn,case_ref:detail.case_ref};
  await expect(q("planner-owner-resumed")).toBeVisible();
  await screen(prior); if(manualCash){await expect(q("planner-owner-cash-result")).toBeVisible();await expect(q("planner-owner-cash-result")).toContainText(/2,?000(?:\.00)?/);} await captureStage(page,"resumed-plan");
  await turn(()=>submit(RESUMED_FOLLOWUP),"message","en",RESUMED_FOLLOWUP);
  assert.equal(prior.interaction.kind,"task");
  assert.equal(prior.interaction.task.title,"Ask what the two interested buyers would need");
  assert.equal(prior.interaction.task.reason,"Interest is not a confirmed paid order.");
  assert.equal(prior.reply,"Check interest before spending.");
  await expect(q("planner-next-task")).toContainText("Ask what the two interested buyers would need");
  await expect(q("planner-reply")).toContainText("Check interest before spending.");
  assert.equal((await counts()).orders,0);
  if(manualCash){assertBudget(await readDetail());proof.manualSharedCashReview=true;proof.upperBoundPaise=200000;proof.commitmentsUnresolved=true;}
  const updated=await save(venture,1); assert.notEqual(updated.submittedOperationId,saved.submittedOperationId);
  await counts(2); proof.ownerPlanVersions=2;
  await q("planner-open-saved").click();
  await expect(q("venture-case-selected")).toContainText(CASE_LABEL);
  await expect(q("venture-case-item-"+venture)).toBeVisible();
  await q(transitionId(venture)).click();
  await expect(q(transitionSubmitId(venture))).toBeDisabled();
  await q(transitionConfirmId(venture)).check();
  await captureMoment("Confirm moving this same plan into management",transitionSubmitId(venture),1700);
  const transition=await http("/v1/cofounder/planner/ventures/"+venture+"/transition-to-management",()=>q(transitionSubmitId(venture)).click());
  assert.deepEqual(Object.keys(transition.request).sort(),["expected_venture_case_revision","founder_confirmed","locale","operation_id"].sort());
  assert.equal(transition.request.expected_venture_case_revision,2);
  assert.equal(transition.request.founder_confirmed,true);
  assert.equal(transition.body.financial_records_created,0);assert.equal(transition.body.venture_id,venture);assert.equal(transition.body.saved_plan_revision,2);assert.equal(transition.body.venture_case_revision,2);assert.equal(transition.body.transitioned,true);assert.equal(transition.body.committed_money_or_order,false);assert.equal(transition.body.requires_separate_approval,true);
  await expect(q("owner-planner-management-receipt")).toBeVisible(); await captureStage(page,"management");
  proof.financialRecordsCreatedByTransition=0;
  await counts(); assert.deepEqual(financial,[]); assert.deepEqual(denied,[]); assert.deepEqual(failures,[]);
  proof.sameCase=true;
  // Management transition is not an order. Only now explicitly seed one disposable
  // order, then exercise the real owner UI's separate linking/material/payment checks.
  permittedOperatingWrite=true;
  await openSavedBusiness(page,venture);
  await expect(q("venture-case-selected")).toContainText(CASE_LABEL);
  const csrf=(await page.context().cookies()).find(c=>c.name==="sahayak_csrf")?.value;
  assert(csrf); const headers={"X-Sahayak-Audience":"adult","X-CSRF-Token":csrf,"Origin":origin};
  const base=origin+"/v1/venture-cases/"+venture;
  // Distinguish this next simulated confirmed buyer from the earlier interest-only replies.
  await q("venture-add-order-open").click();
  await expect(q("venture-add-order-case")).toContainText(CASE_LABEL);
  await captureMoment("Add an order inside this saved business","venture-add-order-case",1800);
  const day=new Date(Date.now()+2*86400000).toISOString().slice(0,10);
  for(const [field,value] of Object.entries({buyer:"Synthetic confirmed office buyer",item:"Lunch box",quantity:"5",unit:"pack",total:"425",day}))
    await q("venture-add-order-"+field).fill(value);
  await captureMoment("Record the confirmed synthetic buyer order","venture-add-order-total",1600);
  await q("venture-add-order-review").click();
  await expect(q("venture-add-order-review-panel")).toContainText("Lunch box");
  await expect(q("venture-add-order-save")).toBeDisabled();
  await captureMoment("Review order details before saving","venture-add-order-review-panel",2200);
  assert.equal((await readCounts()).orders,0);
  await q("venture-add-order-confirm").check();
  const order=await http("/v1/venture-cases/"+venture+"/orders",()=>q("venture-add-order-save").click(),"POST",201);
  assert.equal(order.request.founder_confirmed,true);assert.equal(order.request.expected_case_revision,2);
  assert.equal(order.request.total_paise,42500);assert.equal(order.request.quantity,5);
  assert.equal(order.body.venture_id,venture);assert.equal(order.body.linked_case_revision,2);
  const orderId=order.body.order.id;assert(orderId);
  await expect(q("venture-linked-order-"+orderId)).toBeVisible();
  await captureMoment("Order recorded and linked to the same business","venture-linked-order-"+orderId,2000);
  await q("venture-linked-order-check-"+orderId).click();
  await expect(q("venture-order-received")).toContainText("₹0.00");
  await captureMoment("No payment received: do not count it as cash","venture-order-received",2000);
  await q("venture-order-material-line-0").click();
  await expect(q("material-linked-line-readback")).toContainText("Lunch box"); await captureStage(page,"linked-material");
  await q("venture-operating-return").click();
  await expect(q("venture-case-selected")).toContainText(CASE_LABEL);
  await captureMoment("Return to the same saved business","venture-case-selected",2200);
  const linked=await page.request.get(base+"/order-workspace",{headers});
  assert.equal(linked.status(),200);
  const linkedBody=await linked.json();
  assert.deepEqual(linkedBody.linked_orders.map(row=>row.order_id),[orderId]);
  const all=await page.request.get(origin+"/v1/venture-cases",{headers});
  assert.equal(all.status(),200);
  assert.deepEqual((await all.json()).cases.map(row=>row.venture_id),[venture]);
  assert.deepEqual(denied,[]);assert.deepEqual(failures,[]);
  const after=await readCounts();
  assert.equal(after.gateway.real_calls,0);assert.equal(after.orders,1);
  proof.explicitSyntheticOrderLinked=true; proof.sameCaseOperations=true;
  return {proof,venture,caseId};
}
module.exports={runCloudKitchenOwnerProof,OPENING,ANSWER,OPTION_FOLLOWUP,TASK_FOLLOWUP,RESUMED_FOLLOWUP,CASE_LABEL};
