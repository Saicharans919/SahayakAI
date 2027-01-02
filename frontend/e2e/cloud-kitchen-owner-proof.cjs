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

async function runCloudKitchenOwnerProof({ page, origin, openOwner, readCounts, openSavedBusiness, mockNoticeId, resumeId, transitionId, transitionConfirmId, transitionSubmitId }) {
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
    if(method!=="GET" && method!=="HEAD" && (/^\/v1\/(ops|finance|transactions|orders|billing)(?:\/|$)/u.test(url.pathname)) && !permittedOperatingWrite) financial.push(url.pathname);
    return route.continue();
  });
  const counts = async expected => {
    const n=await readCounts();
    assert.equal(n.gateway.real_calls,0);
    for(const key of ["financial_scenarios","transactions","orders","venture_written_quotes"]) assert.equal(n[key],0,key);
    if(expected!==undefined) {assert.equal(n.venture_cases,1); assert.equal(n.venture_case_revisions,expected);}
    return n;
  };
  const http = async (suffix, perform, method="POST") => {
    const response=page.waitForResponse(r=>r.url()===origin+suffix && r.request().method()===method);
    await perform();
    const r=await response; assert.equal(r.status(),200);
    assert.match(r.headers()["cache-control"]??"", /no-store/i);
    const body=await r.json();
    return { body, request:method==="POST"?r.request().postDataJSON():null };
  };
  const submit=async text=>{ await expect(q("cofounder-text-input")).toBeVisible(); await q("cofounder-text-input").fill(text); await expect(q("cofounder-send-btn")).toBeEnabled(); await q("cofounder-send-btn").click(); };
  const screen = async (turn) => {
    await expect(q("planner-current-turn")).toBeVisible();
    const id={question:"planner-question",options:"planner-options",task:"planner-next-task"}[turn.interaction.kind];
    assert(id,"Reviewed fixture must yield question, options or task");
    await expect(q(id)).toBeVisible();
    await expect(q("cofounder-text-input")).toBeVisible();
    await expect(q("cofounder-send-btn")).toBeVisible();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const btn=await q("cofounder-send-btn").boundingBox(); assert(btn && btn.width>=48 && btn.height>=48);
  };
  let prior=null; let permittedOperatingWrite=false;
  const turn=async (perform,kind,locale) => {
    const result=await http("/v1/cofounder/planner/turn",perform);
    const next=result.body; assert.equal(next.version,"founder-planner-ui-v1");
    assert.equal(result.request.action.kind,kind); assert.equal(result.request.locale,locale);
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
  const first=await turn(()=>submit(OPENING),"start","en");
  assert.equal(first.interaction.kind,"question");
  const options=await turn(()=>submit(ANSWER),"answer","en");
  assert.equal(options.interaction.kind,"options");
  const follow=await turn(()=>submit(OPTION_FOLLOWUP),"message","en");
  assert.equal(follow.interaction.kind,"options");
  const selected=follow.interaction.options.find(o=>/home|pre.order|ask/i.test(o.title));
  assert(selected,"Mock oracle must produce a contextual home/no-spend choice");
  await turn(()=>q("planner-consider-"+selected.id).click(),"consider","en");
  assert.equal(prior.interaction.kind,"task");
  // Language switch is an actual app action: no remount or new turn before founder sends.
  const beforeLocale=prior.case_ref;
  await q("lang-pill").click(); await q("lang-option-te").click();
  await expect(q("cofounder-workspace")).toHaveAttribute("lang","te");
  await expect(q("planner-next-task")).toBeVisible(); assert.deepEqual(prior.case_ref,beforeLocale);
  await turn(()=>submit(TASK_FOLLOWUP),"message","te");
  assert.equal(prior.interaction.kind,"task");
  await q("lang-pill").click(); await q("lang-option-hi").click();
  await expect(q("cofounder-workspace")).toHaveAttribute("lang","hi");
  await expect(q("planner-next-task")).toBeVisible();
  await q("lang-pill").click(); await q("lang-option-en").click();
  await expect(q("cofounder-workspace")).toHaveAttribute("lang","en");
  const caseId=prior.case_ref.case_id, path="/v1/cofounder/planner/cases/"+caseId;
  async function save(expectedVenture, expectedRev) {
    await q("planner-save-details").click(); await expect(q("planner-save-label")).toBeVisible();
    await q("planner-save-label").fill(CASE_LABEL);
    await expect(q("planner-save-confirmed")).toBeDisabled();
    await q("planner-save-confirm").check(); await expect(q("planner-save-confirmed")).toBeEnabled();
    const {body,request}=await http(path+"/review-save",()=>q("planner-save-confirmed").click());
    assert.equal(body.saved,true); assert.equal(request.plan_label,CASE_LABEL);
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
  await counts(1); proof.ownerPlanVersions=1;
  await q("planner-open-saved").click();
  await expect(q("venture-case-selected")).toContainText(CASE_LABEL);
  await expect(q("venture-case-item-"+venture)).toBeVisible();
  // Fresh document load must read the durable selected business, not local wizard memory.
  await page.reload(); await openSavedBusiness(page,venture);
  await expect(q("venture-case-item-"+venture)).toBeVisible();
  const resumed=await http("/v1/cofounder/planner/ventures/"+venture+"/resume",()=>q(resumeId(venture)).click());
  assert.equal(resumed.request.expected_venture_case_revision,1);
  const detail=resumed.body.case_detail;
  assert.equal(detail.persisted_venture_id,venture);
  assert.equal(detail.case_ref.case_id,caseId);
  assert.equal(detail.telemetry.length,0);
  assert(detail.latest_turn);
  // Canonical resumption may mint a new planner revision; use the authoritative readback.
  prior={...detail.latest_turn,case_ref:detail.case_ref};
  await expect(q("planner-owner-resumed")).toBeVisible();
  await screen(prior);
  await turn(()=>submit(RESUMED_FOLLOWUP),"message","en");
  assert.equal(prior.interaction.kind,"task");
  const updated=await save(venture,1); assert.notEqual(updated.submittedOperationId,saved.submittedOperationId);
  await counts(2); proof.ownerPlanVersions=2;
  await q("planner-open-saved").click();
  await expect(q("venture-case-selected")).toContainText(CASE_LABEL);
  await expect(q("venture-case-item-"+venture)).toBeVisible();
  await q(transitionId(venture)).click();
  await expect(q(transitionSubmitId(venture))).toBeDisabled();
  await q(transitionConfirmId(venture)).check();
  const transition=await http("/v1/cofounder/planner/ventures/"+venture+"/transition-to-management",()=>q(transitionSubmitId(venture)).click());
  assert.deepEqual(Object.keys(transition.request).sort(),["expected_venture_case_revision","founder_confirmed","locale","operation_id"].sort());
  assert.equal(transition.request.expected_venture_case_revision,2);
  assert.equal(transition.request.founder_confirmed,true);
  assert.equal(transition.body.financial_records_created,0);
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
  const order=await page.request.post(origin+"/v1/ops/orders",{headers,data:{
    customer_label:"Synthetic office buyer",items:[{name:"Lunch box",qty:5,unit:"pack"}],
    total_amount_inr:"425.00",status:"confirmed",business_category:"food",
    unit_label:"pack",operation_id:"synthetic-cloud-kitchen-"+Date.now()
  }});
  assert.equal(order.status(),201);
  const orderBody=await order.json(),orderId=orderBody.id;
  assert(orderId);
  await q("venture-order-links-open").click();
  await q("venture-order-link-select").selectOption(orderId);
  await q("venture-order-link-review-button").click();
  await expect(q("venture-order-link-submit")).toBeDisabled();
  await q("venture-order-link-confirm").check();
  await q("venture-order-link-submit").click();
  await expect(q("venture-linked-order-"+orderId)).toBeVisible();
  await q("venture-linked-order-check-"+orderId).click();
  await expect(q("venture-order-received")).toContainText("₹0.00");
  await q("venture-order-material-line-0").click();
  await expect(q("material-linked-line-readback")).toContainText("Lunch box");
  await q("venture-operating-return").click();
  await expect(q("venture-case-selected")).toContainText(CASE_LABEL);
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
