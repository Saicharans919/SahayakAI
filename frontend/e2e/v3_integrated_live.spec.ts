import { expect, request as playwrightRequest, test } from "@playwright/test";

// Live integrated E2E against real FastAPI (127.0.0.1:8000) + PostgreSQL 16.
// Gated behind RUN_LIVE_INTEGRATED_E2E=1 so standard offline/mock CI stays 100% isolated.
declare const process: { env: Record<string, string | undefined> };

const LIVE_ENABLED = process.env.RUN_LIVE_INTEGRATED_E2E === "1";
const COOKIE_STRICT_ENABLED = process.env.RUN_LIVE_COOKIE_STRICT_E2E === "1";
const API_BASE = process.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

test.use({ serviceWorkers: "block" });

test.describe("Blueprint-v3 live integrated E2E (Frontend + FastAPI + Postgres 16)", () => {
  test.skip(!LIVE_ENABLED, "Set RUN_LIVE_INTEGRATED_E2E=1 to execute against live backend + Postgres.");

  test("server audience gate fails closed for child/unknown and guest bridge stays offline", async ({
    page,
    request,
  }) => {
    // 1. Direct server fail-closed checks
    for (const audience of ["child", "unknown"]) {
      const respReceipt = await request.post(`${API_BASE}/v1/decisions/receipt`, {
        headers: { "X-Sahayak-Audience": audience },
        data: { language_code: "en", entry_mode: "challenge_idea" },
      });
      expect(respReceipt.status()).toBe(403);
      expect((await respReceipt.json()).error?.code).toBe("AUDIENCE_RESTRICTED");

      const respBridge = await request.post(`${API_BASE}/v1/decisions/rehearsal-bridge`, {
        headers: { "X-Sahayak-Audience": audience },
        data: { language_code: "en", entry_mode: "existing_operator", audience_mode: audience },
      });
      expect(respBridge.status()).toBe(403);

      const respEstimate = await request.post(`${API_BASE}/v1/finance/scenario-estimate`, {
        headers: { "X-Sahayak-Audience": audience },
        data: {},
      });
      expect(respEstimate.status()).toBe(403);

      const respCases = await request.get(`${API_BASE}/v1/venture-cases`, {
        headers: { "X-Sahayak-Audience": audience },
      });
      // Auth dependency executes before handler-level audience gate (fail-closed 401/403).
      expect(respCases.status()).toBe(401);
    }

    // 2. Guest LanguageStart shows only TE/HI/EN (beta inactive) & opens offline bridge
    await page.goto("/");
    await expect(page.getByTestId("start-select-te")).toBeVisible();
    await expect(page.getByTestId("start-select-hi")).toBeVisible();
    await expect(page.getByTestId("start-select-en")).toBeVisible();
    await expect(page.getByTestId("start-select-kn")).toHaveCount(0);
    await expect(page.getByTestId("start-select-ta")).toHaveCount(0);
    await expect(page.getByTestId("start-select-ml")).toHaveCount(0);

    await page.getByTestId("start-select-en").click();
    await page.getByTestId("audience-adult").click();
    await expect(page.getByTestId("local-founder-route")).toBeVisible();
  });

  test("disposable owner completes all 3 journeys, quote withdrawal, MOQ/dated-cash math, 5-catchment PIN & DPDP erase", async ({
    page,
    request,
  }) => {
    const uniqueDigits = String(Date.now()).slice(-8);
    const phone = `98${uniqueDigits}`;
    const password = `TestPass!${uniqueDigits}`;

    // Verify Kurnool tile MOQ (12 boxes) & Dairy day-3 cash shortfall directly via live backend
    const scenarioResp = await request.post(`${API_BASE}/v1/finance/scenario-estimate`, {
      headers: { "X-Sahayak-Audience": "adult" },
      data: {
        moq_purchase: {
          required_quantity: "22",
          required_unit: "m2",
          coverage_per_pack: "2",
          pack_unit: "m2",
          price_per_pack_paise: 20000,
          moq_packs: 12,
          pack_increment: 1,
          available_cash_paise: 200000,
        },
        dated_cash: {
          opening_cash_paise: 60000,
          events: [
            { day_index: 1, label: "Feed", kind: "outflow", amount_paise: 30000, sequence: 0 },
            { day_index: 2, label: "Feed", kind: "outflow", amount_paise: 30000, sequence: 0 },
            { day_index: 3, label: "Feed", kind: "outflow", amount_paise: 30000, sequence: 0 },
            { day_index: 4, label: "Buyer", kind: "inflow", amount_paise: 100000, sequence: 0 },
          ],
          outflows_before_inflows: true,
        },
      },
    });
    expect(scenarioResp.status()).toBe(200);
    const scenarioBody = await scenarioResp.json();
    expect(scenarioBody.saved).toBe(false);
    expect(scenarioBody.moq_purchase.packs_to_order).toBe(12);
    expect(scenarioBody.moq_purchase.total_cost_paise).toBe(240000);
    expect(scenarioBody.dated_cash.first_shortfall_day).toBe(3);
    expect(scenarioBody.dated_cash.first_shortfall_paise).toBe(30000);

    // Verify returning operator no-write rehearsal bridge returns keep_running
    const bridgeResp = await request.post(`${API_BASE}/v1/decisions/rehearsal-bridge`, {
      headers: { "X-Sahayak-Audience": "adult" },
      data: {
        language_code: "en",
        entry_mode: "existing_operator",
        audience_mode: "adult",
        offer_label: "Existing kirana route",
        handover_status: "handed_over",
        payment_status: "paid",
        founder_choice: "keep_running",
      },
    });
    expect(bridgeResp.status()).toBe(200);
    const bridgeBody = await bridgeResp.json();
    expect(bridgeBody.saved).toBe(false);
    expect(bridgeBody.is_journal_record).toBe(false);
    expect(bridgeBody.outcome).toBe("keep_running");

    // Verify 5-catchment PIN disambiguation from live backend
    const pinResp = await request.post(`${API_BASE}/v1/cofounder/turn`, {
      headers: { "X-Sahayak-Audience": "adult" },
      data: {
        message: "Find nearest office for PIN 518001",
        language_code: "en-IN",
      },
    });
    expect(pinResp.status()).toBe(200);
    const pinBody = await pinResp.json();
    expect(pinBody.proposal?.office_locator?.catchment_disambiguation_required).toBe(true);

    // UI E2E: Register fresh disposable founder -> Venture Cases -> Quote -> Withdraw -> Decision Receipt -> DPDP Erase
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await page.getByTestId("start-select-en").click();
    await page.getByTestId("audience-adult").click();
    await page.getByTestId("blueprint-owner-entry").click();
    await expect(page.getByTestId("auth-screen")).toBeVisible();

    await page.getByTestId("auth-tab-register").click();
    await page.getByTestId("auth-name-input").fill("Live QA Founder");
    await page.getByTestId("auth-phone-input").fill(phone);
    await page.getByTestId("auth-password-input").fill(password);
    await page.getByTestId("auth-submit-btn").click();
    await expect(page.getByTestId("cofounder-workspace")).toBeVisible();

    // Navigate to My Business -> Plan -> Venture cases panel
    await page.getByTestId("nav-business").click();
    await page.getByTestId("biz-venture-cases-toggle").click();
    await expect(page.getByTestId("venture-cases-panel")).toBeVisible();

    // Journey 1: Challenge idea with Romanized mixed-script & separate work/sell districts
    await page.getByTestId("venture-mode-challenge_idea").click();
    await page.getByTestId("venture-case-label-input").fill("Kurnool bag repair");
    await page.getByTestId("venture-case-work-place-input").fill("Kurnool");
    await page.getByTestId("venture-case-sell-place-input").fill("Vijayawada");
    await page
      .getByTestId("venture-case-authored-input")
      .fill("nenu Kurnool lo bag repair chestanu, Vijayawada lo ammutanu");
    await page.getByTestId("venture-case-skill-input").fill("Heavy stitching");
    await page.getByTestId("venture-case-buyer-input").fill("2 shops inquired");
    await page.getByTestId("venture-case-create-btn").click();
    await expect(page.getByTestId("venture-case-authored-text")).toContainText("Kurnool lo bag repair");

    // Add quote (₹2,520) -> build receipt -> withdraw quote -> verify preserved skill/note
    await page.getByTestId("venture-quote-label-input").fill("Synthetic zip pack");
    await page.getByTestId("venture-quote-amount-input").fill("2520");
    await page.getByTestId("venture-quote-add-btn").click();
    await expect(page.locator("[data-testid^='venture-quote-row-']")).toHaveCount(1);

    await page.getByTestId("venture-build-receipt-btn").click();
    await expect(page.getByTestId("venture-decision-receipt")).toBeVisible();

    await page.locator("[data-testid^='venture-quote-withdraw-']").first().click();
    await expect(page.getByTestId("venture-receipt-stale")).toBeVisible();
    await expect(page.getByTestId("venture-preserved-facts")).toContainText("Heavy stitching");

    // Journey 2: Discover using a skill
    await page.getByTestId("venture-mode-discover_skill").click();
    await page.getByTestId("venture-case-label-input").fill("Tailoring discovery");
    await page.getByTestId("venture-case-skill-input").fill("Alterations");
    await page.getByTestId("venture-case-create-btn").click();
    await page.getByTestId("venture-build-receipt-btn").click();
    await expect(page.getByTestId("venture-decision-receipt")).toBeVisible();

    // Journey 3: Returning operator
    await page.getByTestId("venture-mode-existing_operator").click();
    await page.getByTestId("venture-case-label-input").fill("Dairy daily check");
    await page.getByTestId("venture-case-create-btn").click();
    await page.getByTestId("venture-build-receipt-btn").click();
    await expect(page.getByTestId("venture-decision-receipt")).toBeVisible();

    // 320px responsive & theme overflow check on Venture Cases panel
    await page.setViewportSize({ width: 320, height: 700 });
    for (const theme of ["light", "dark", "high-contrast"] as const) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    }

    // Verify full Kurnool Kirana Conservation Oracle on live Postgres 16 (OPS-04..08)
    const loginForOracle = await request.post(`${API_BASE}/v1/auth/login`, {
      data: { phone, password },
    });
    expect(loginForOracle.status()).toBe(200);
    const oracleToken = (await loginForOracle.json()).access_token as string;
    const authHeaders = {
      Authorization: `Bearer ${oracleToken}`,
      "X-Sahayak-Audience": "adult",
    };

    const orderResp = await request.post(`${API_BASE}/v1/ops/orders`, {
      headers: authHeaders,
      data: {
        customer_label: "Kurnool oracle buyer",
        business_category: "retail_vending",
        items: [{ name: "Kirana bundle", qty: 1, unit_price_inr: 1200 }],
        total_amount_inr: "1200.00",
        advance_paid_inr: 0,
        amount_paid_inr: 0,
        udhaar_due_inr: 0,
      },
    });
    expect(orderResp.status()).toBe(201);
    const orderId = (await orderResp.json()).id as string;

    // 1. Advance ₹200 cash
    const advResp = await request.post(`${API_BASE}/v1/ops/orders/${orderId}/events`, {
      headers: authHeaders,
      data: { operation_id: `live-adv-${uniqueDigits}`, event_type: "advance", amount_paise: 20000, payment_channel: "cash" },
    });
    expect(advResp.status()).toBe(201);

    // 2. Handover settlement: ₹200 adv + ₹300 cash + ₹200 digital + ₹500 credit = ₹1,200
    const hoResp = await request.post(`${API_BASE}/v1/ops/orders/${orderId}/events`, {
      headers: authHeaders,
      data: {
        operation_id: `live-ho-${uniqueDigits}`,
        event_type: "handover_settlement",
        amount_paise: 120000,
        payment_channel: "mixed",
        allocation: { advance_applied_paise: 20000, cash_paise: 30000, digital_paise: 20000, credit_paise: 50000 },
      },
    });
    expect(hoResp.status()).toBe(201);

    // 3. ₹250 return against credit
    const retResp = await request.post(`${API_BASE}/v1/ops/orders/${orderId}/events`, {
      headers: authHeaders,
      data: { operation_id: `live-ret-${uniqueDigits}`, event_type: "credit_return", amount_paise: 25000, payment_channel: "credit_reduction" },
    });
    expect(retResp.status()).toBe(201);

    // 4. ₹200 cash collection + idempotent retry deduplicated:true
    const colOpId = `live-col-${uniqueDigits}`;
    const colPayload = { operation_id: colOpId, event_type: "credit_collection", amount_paise: 20000, payment_channel: "cash" };
    const colResp = await request.post(`${API_BASE}/v1/ops/orders/${orderId}/events`, { headers: authHeaders, data: colPayload });
    expect(colResp.status()).toBe(201);
    const colEventId = (await colResp.json()).event_id as string;

    const dupResp = await request.post(`${API_BASE}/v1/ops/orders/${orderId}/events`, { headers: authHeaders, data: colPayload });
    expect(dupResp.status()).toBe(200);
    expect((await dupResp.json()).deduplicated).toBe(true);

    // 5. ₹60 overcollection against ₹50 remaining credit -> 422 CREDIT_OVERCOLLECTION
    const overResp = await request.post(`${API_BASE}/v1/ops/orders/${orderId}/events`, {
      headers: authHeaders,
      data: { operation_id: `live-over-${uniqueDigits}`, event_type: "credit_collection", amount_paise: 6000, payment_channel: "cash" },
    });
    expect(overResp.status()).toBe(422);
    expect((await overResp.json()).error?.code).toBe("CREDIT_OVERCOLLECTION");

    // 6. Reconcile committed & unknown
    const recOk = await request.get(`${API_BASE}/v1/ops/orders/${orderId}/events/${colOpId}`, { headers: authHeaders });
    expect((await recOk.json()).reconciliation_status).toBe("committed");
    const recUnk = await request.get(`${API_BASE}/v1/ops/orders/${orderId}/events/missing-${uniqueDigits}`, { headers: authHeaders });
    expect((await recUnk.json()).reconciliation_status).toBe("status_unknown");

    // 7. Linked reversal ₹200 + replacement ₹150 -> exact conservation ₹650 + ₹200 + ₹100 = ₹950
    const revResp = await request.post(`${API_BASE}/v1/ops/orders/${orderId}/events`, {
      headers: authHeaders,
      data: { operation_id: `live-rev-${uniqueDigits}`, event_type: "collection_reversal", amount_paise: 20000, payment_channel: "cash", linked_event_id: colEventId },
    });
    expect(revResp.status()).toBe(201);
    const revEventId = (await revResp.json()).event_id as string;

    const repResp = await request.post(`${API_BASE}/v1/ops/orders/${orderId}/events`, {
      headers: authHeaders,
      data: { operation_id: `live-rep-${uniqueDigits}`, event_type: "collection_replacement", amount_paise: 15000, payment_channel: "cash", linked_event_id: revEventId },
    });
    expect(repResp.status()).toBe(201);

    const finalProj = await (await request.get(`${API_BASE}/v1/ops/orders/${orderId}/projection`, { headers: authHeaders })).json();
    expect(finalProj.physical_cash_received_paise).toBe(65000);
    expect(finalProj.digital_received_paise).toBe(20000);
    expect(finalProj.outstanding_credit_paise).toBe(10000);
    expect(finalProj.recognized_sales_paise).toBe(95000);
    expect(finalProj.conservation_balanced).toBe(true);

    // DPDP Erase disposable account so zero test residue remains in Postgres
    await page.getByTestId("header-settings-btn").click();
    await expect(page.getByTestId("dpdp-data-section")).toBeVisible();
    for (const theme of ["light", "dark", "high-contrast"] as const) {
      await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    }
    await page.getByTestId("dpdp-erase-toggle").click();
    await page.getByTestId("dpdp-erase-password").fill(password);
    await page.getByTestId("dpdp-erase-confirm").click();
    await page.getByTestId("dpdp-erase-submit").click();

    // Verify erased account cannot log back in
    await expect
      .poll(async () => {
        const loginCheck = await request.post(`${API_BASE}/v1/auth/login`, {
          data: { phone, password },
        });
        return loginCheck.status();
      })
      .toBe(401);
  });
});

test.describe("Blueprint-v3 strict cookie-only & explicit audience gate E2E", () => {
  test.skip(
    !COOKIE_STRICT_ENABLED,
    "Set RUN_LIVE_COOKIE_STRICT_E2E=1 against server with REQUIRE_COOKIE_SESSION_AUTH=true & REQUIRE_EXPLICIT_AUDIENCE_GATE=true.",
  );

  test("rejects missing audience & Bearer-only auth, operates via HttpOnly cookie + CSRF with zero localStorage token, and erases cleanly", async ({
    page,
    request,
  }) => {
    const uniqueDigits = String(Date.now()).slice(-8);
    const phone = `97${uniqueDigits}`;
    const password = `StrictPass!${uniqueDigits}`;

    // 1. Omitted X-Sahayak-Audience must fail closed with 403 AUDIENCE_RESTRICTED
    const noAudResp = await request.post(`${API_BASE}/v1/decisions/receipt`, {
      data: { language_code: "en", entry_mode: "challenge_idea" },
    });
    expect(noAudResp.status()).toBe(403);
    expect((await noAudResp.json()).error?.code).toBe("AUDIENCE_RESTRICTED");

    // 2. Register disposable founder via API to obtain a real Bearer JWT and prove Bearer-only is rejected
    const regResp = await request.post(`${API_BASE}/v1/auth/register`, {
      data: {
        display_name: "Cookie Strict QA",
        phone,
        password,
        preferred_language: "en-IN",
      },
    });
    expect(regResp.status()).toBe(201);
    const regBody = await regResp.json();
    const bearerCtx = await playwrightRequest.newContext();
    try {
      const bearerResp = await bearerCtx.get(`${API_BASE}/v1/venture-cases`, {
        headers: {
          Authorization: `Bearer ${regBody.access_token}`,
          "X-Sahayak-Audience": "adult",
        },
      });
      expect(bearerResp.status()).toBe(401);
      expect((await bearerResp.json()).error?.code).toBe("COOKIE_SESSION_REQUIRED");
    } finally {
      await bearerCtx.dispose();
    }

    // 3. Browser UI login uses HttpOnly cookie + CSRF with ZERO localStorage token
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await page.getByTestId("start-select-en").click();
    await page.getByTestId("audience-adult").click();
    await page.getByTestId("blueprint-owner-entry").click();
    await expect(page.getByTestId("auth-screen")).toBeVisible();

    await page.getByTestId("auth-phone-input").fill(phone);
    await page.getByTestId("auth-password-input").fill(password);
    await page.getByTestId("auth-submit-btn").click();
    await expect(page.getByTestId("cofounder-workspace")).toBeVisible();

    const storedToken = await page.evaluate(() => window.localStorage.getItem("sahayak_auth_token"));
    expect(storedToken).toBeNull();

    // Confirm browser session mode is cookie via /v1/auth/session
    const sessionCheck = await page.evaluate(async (base) => {
      const r = await fetch(`${base}/v1/auth/session`, { credentials: "include" });
      return { status: r.status, body: await r.json() };
    }, API_BASE);
    expect(sessionCheck.status).toBe(200);
    expect(sessionCheck.body.authenticated).toBe(true);
    expect(sessionCheck.body.auth_mode).toBe("cookie");

    // Create venture case & build DecisionReceiptV1 purely over cookie + CSRF
    await page.getByTestId("nav-business").click();
    await page.getByTestId("biz-venture-cases-toggle").click();
    await page.getByTestId("venture-case-label-input").fill("Cookie mode repair");
    await page.getByTestId("venture-case-create-btn").click();
    await expect(page.getByTestId("venture-case-selected")).toBeVisible();
    await page.getByTestId("venture-build-receipt-btn").click();
    await expect(page.getByTestId("venture-decision-receipt")).toBeVisible();

    // Erase disposable account over cookie + CSRF so zero residue stays in Postgres
    await page.getByTestId("header-settings-btn").click();
    await page.getByTestId("dpdp-erase-toggle").click();
    await page.getByTestId("dpdp-erase-password").fill(password);
    await page.getByTestId("dpdp-erase-confirm").click();
    await page.getByTestId("dpdp-erase-submit").click();

    await expect
      .poll(async () => {
        const check = await request.post(`${API_BASE}/v1/auth/login`, {
          data: { phone, password },
        });
        return check.status();
      })
      .toBe(401);
  });

  test("saved business workspace preserves one identity across linked order, payments, material check, updated plan and return", async ({page, request})=>{
    test.setTimeout(120_000);
    if(!/^http:\/\/127\.0\.0\.1:\d+$/u.test(API_BASE))throw Error("Disposable loopback only");
    const base=API_BASE, origin="http://127.0.0.1:4173", tag=String(Date.now()).slice(-7);
    const phone="971"+tag, otherPhone="972"+tag, password="CaseScope!"+tag;
    const a=await request.post(base+"/v1/auth/register",{data:{display_name:"Case Workspace A",phone,password,preferred_language:"en-IN"}});
    expect(a.status()).toBe(201);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/");
    const q=(id:string)=>page.getByTestId(id);
    await q("start-select-en").click();await q("audience-adult").click();await q("blueprint-owner-entry").click();
    await q("auth-phone-input").fill(phone);await q("auth-password-input").fill(password);await q("auth-submit-btn").click();
    await expect(q("cofounder-workspace")).toBeVisible();
    await q("nav-business").click();await q("biz-venture-cases-toggle").click();
    await q("venture-case-label-input").fill("Test lunch plan");
    await q("venture-case-authored-input").fill("Test lunch boxes for nearby offices");
    await q("venture-case-work-place-input").fill("Test home kitchen");
    await q("venture-case-sell-place-input").fill("Test office pickup");
    await q("venture-case-channel-input").fill("Test direct pickup");
    await q("venture-case-create-btn").click();
    await expect(q("venture-case-selected")).toContainText("Test lunch plan");
    await expect(q("venture-case-create-form")).toHaveCount(0);
    await expect(q("venture-current-next-check")).toBeVisible();
    const csrf=(await page.context().cookies()).find(c=>c.name==="sahayak_csrf")?.value;
    expect(csrf).toBeTruthy();
    const headers={"X-Sahayak-Audience":"adult","X-CSRF-Token":csrf!,"Origin":origin};
    const cases=await page.request.get(base+"/v1/venture-cases",{headers});
    expect(cases.status()).toBe(200);
    const rows=(await cases.json()).cases;
    expect(rows).toHaveLength(1);
    const id=rows[0].venture_id, path=base+"/v1/venture-cases/"+id;
    expect(rows[0].case_revision).toBe(1);
    // Synthetic existing recorded order created through the real local API.
    // The association below is exercised in the actual browser UI.
    const order=await page.request.post(base+"/v1/ops/orders",{headers,data:{
      customer_label:"Test Customer Workspace",items:[{name:"Test lunch box",qty:2,unit:"pack"}],
      total_amount_inr:"300.00",status:"confirmed",business_category:"retail_vending",unit_label:"pack",
      operation_id:"op-workspace-"+tag,
    }});
    expect(order.status()).toBe(201);
    const orderBody=await order.json(), orderId=orderBody.id;
    await q("venture-operating-open").click();
    await expect(q("venture-operating-origin")).toContainText("Test lunch plan");
    await expect(q("venture-operating-scope")).toContainText("account-wide");
    await q("venture-operating-return").click();
    await expect(q("venture-case-selected")).toContainText("Test lunch plan");
    await expect(q("venture-case-item-"+id)).toBeVisible();
    await q("venture-order-links-open").click();
    await q("venture-order-link-select").selectOption(orderId);
    await q("venture-order-link-review-button").click();
    await expect(q("venture-order-link-submit")).toBeDisabled();
    const before=await page.request.get(path+"/order-workspace",{headers});
    expect((await before.json()).linked_orders).toHaveLength(0);
    await q("venture-order-link-confirm").check();await q("venture-order-link-submit").click();
    await expect(q("venture-order-link-status")).toContainText("Order link recorded.");
    await expect(q("venture-linked-order-"+orderId)).toBeVisible();
    await q("venture-linked-order-check-"+orderId).click();
    await expect(q("venture-order-received")).toContainText("₹0.00");
    await expect(q("venture-order-owed-unestablished")).toBeVisible();
    await q("venture-order-material-line-0").click();
    await expect(q("material-linked-line-readback")).toContainText("Test lunch box");
    await expect(q("material-order-day")).toHaveCount(0);
    await expect(q("material-order-line")).toHaveCount(0);
    await q("venture-operating-return").click();
    await expect(q("venture-case-selected")).toContainText("Test lunch plan");
    await q("venture-order-links-open").click();
    await q("venture-linked-order-"+orderId).click();
    await expect(q("venture-operating-origin")).toContainText("Test lunch plan");
    await expect(q("order-ledger-order-id")).toHaveValue(orderId);
    await expect(q("order-ledger-projection")).toBeVisible();
    await q("order-ledger-amount").fill("50");await q("order-ledger-review-btn").click();
    await q("order-ledger-confirm-btn").click();
    await expect(q("ledger-cash")).toContainText("₹50");
    await q("venture-operating-return").click();
    await expect(q("venture-case-selected")).toContainText("Test lunch plan");
    await q("venture-order-links-open").click();
    await q("venture-linked-order-check-"+orderId).click();
    await expect(q("venture-order-received")).toContainText("₹50.00");
    await expect(q("venture-order-owed-unestablished")).toBeVisible();
    await q("venture-workspace-edit").click();await q("venture-workspace-edit-field").selectOption("sell_place");
    await q("venture-workspace-edit-value").fill("Test new office counter");await q("venture-workspace-edit-review").click();
    await expect(q("venture-workspace-edit-submit")).toBeDisabled();
    await q("venture-workspace-edit-confirm").check();await q("venture-workspace-edit-submit").click();
    await expect(q("venture-case-selected")).toContainText("Test new office counter");
    await expect(q("venture-case-selected")).toContainText("Version 2");
    await q("venture-workspace-task-stock").click();
    await expect(q("venture-operating-origin")).toContainText("Test lunch plan");
    await expect(q("f04-stock-check")).toBeVisible();await q("venture-operating-return").click();
    await expect(q("venture-case-selected")).toContainText("Test new office counter");
    // A new visit reloads the same durable plan, not a second wizard.
    await q("nav-cofounder").click();await q("nav-business").click();await q("biz-venture-cases-toggle").click();
    await expect(q("venture-case-selected")).toContainText("Test new office counter");
    await expect(q("venture-case-item-"+id)).toBeVisible();
    await expect(q("venture-case-create-form")).toHaveCount(0);
    await q("venture-order-links-open").click();await expect(q("venture-linked-order-"+orderId)).toBeVisible();
    await q("venture-linked-order-"+orderId).click();await expect(q("ledger-cash")).toContainText("₹50");
    const after=await page.request.get(path+"/order-workspace",{headers});
    expect(after.status()).toBe(200);const stored=await after.json();
    expect(stored.case_revision).toBe(2);expect(stored.linked_orders.map((o:{order_id:string})=>o.order_id)).toEqual([orderId]);
    expect(stored.linked_orders[0].linked_case_revision).toBe(1);
    const all=await page.request.get(base+"/v1/venture-cases",{headers});
    expect((await all.json()).cases).toHaveLength(1);
    // New actual business-context order: review in this same saved case,
    // then atomic create+link, with no account-wide manual reconciliation.
    await q("venture-operating-return").click();
    await expect(q("venture-case-selected")).toContainText("Test lunch plan");
    await q("venture-add-order-open").click();
    await expect(q("venture-add-order-case")).toContainText("Test lunch plan");
    await q("venture-add-order-buyer").fill("Test Customer Direct");
    await q("venture-add-order-item").fill("Test office lunch");
    await q("venture-add-order-quantity").fill("3");
    await q("venture-add-order-unit").fill("pack");
    await q("venture-add-order-total").fill("450");
    await q("venture-add-order-day").fill("2027-01-03");
    await q("venture-add-order-review").click();
    await expect(q("venture-add-order-save")).toBeDisabled();
    expect((await (await page.request.get(base+"/v1/ops/orders",{headers})).json())).toHaveLength(1);
    await q("venture-add-order-confirm").check();
    await q("venture-add-order-save").click();
    await expect(q("venture-order-link-status")).toContainText("Order saved for this business.");
    await expect(q("venture-case-selected")).toContainText("Version 2");
    const directOrders=await (await page.request.get(base+"/v1/ops/orders",{headers})).json();
    expect(directOrders).toHaveLength(2);
    const direct=directOrders.find((o:{customer_label:string})=>o.customer_label==="Test Customer Direct");
    expect(direct).toBeTruthy();
    const directWorkspace=await (await page.request.get(path+"/order-workspace",{headers})).json();
    expect(directWorkspace.linked_orders.map((o:{order_id:string})=>o.order_id).sort()).toEqual([direct.id,orderId].sort());
    expect(directWorkspace.available_orders).toEqual([]);
    await expect(q("venture-linked-order-detail-"+direct.id)).toBeVisible();
    await expect(q("venture-order-total")).toContainText("₹450.00");
    await expect(q("venture-order-received")).toContainText("₹0.00");
    await q("venture-linked-order-"+direct.id).click();
    await expect(q("order-ledger-order-id")).toHaveValue(direct.id);
    await expect(q("ledger-cash")).toContainText("₹0");
    await q("venture-operating-return").click();
    await expect(q("venture-case-selected")).toContainText("Version 2");
    const other=await playwrightRequest.newContext();
    try{
      const reg=await other.post(base+"/v1/auth/register",{data:{display_name:"Case Workspace B",phone:otherPhone,password,preferred_language:"en-IN"}});
      expect(reg.status()).toBe(201);
      const h={"X-Sahayak-Audience":"adult","X-CSRF-Token":(await reg.json()).csrf_token,"Origin":origin};
      expect((await other.get(path+"/order-workspace",{headers:h})).status()).toBe(404);
      expect((await other.get(path+"/order-workspace/"+orderId,{headers:h})).status()).toBe(404);
      expect((await other.get(path+"/order-workspace/"+direct.id,{headers:h})).status()).toBe(404);
      expect((await other.post(path+"/order-links",{headers:h,data:{order_id:orderId,expected_case_revision:2,expected_order_version:orderBody.record_version,founder_confirmed:true}})).status()).toBe(404);
    }finally{await other.dispose();}
  });
  test("default legacy reviewed setup opens one durable business and links an order after a fresh owner login",async({page,browser,request})=>{
    test.setTimeout(180_000);
    if(!/^http:\/\/127\.0\.0\.1:\d+$/u.test(API_BASE))throw Error("Disposable loopback only");
    const origin="http://127.0.0.1:4173",tag=String(Date.now()).slice(-7);
    const phone="974"+tag,password="LegacyCase!"+tag,label="Test Tea Stall "+tag;
    const q=(id:string)=>page.getByTestId(id);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/");
    await q("start-select-en").click();await q("auth-test-sign-in").click();
    await expect(q("auth-name-input")).toBeVisible();
    await q("auth-name-input").fill("Legacy Case Founder");await q("auth-phone-input").fill(phone);await q("auth-password-input").fill(password);
    const [registration]=await Promise.all([page.waitForResponse(r=>r.url()===API_BASE+"/v1/auth/register"&&r.request().method()==="POST"),q("auth-submit-btn").click()]);
    expect(registration.status()).toBe(201);
    await expect(q("cofounder-workspace")).toBeVisible();
    if(!await q("personal-context-state").isVisible())await q("personal-context-open").click();
    await q("personal-context-state").selectOption("Andhra Pradesh");
    await q("personal-context-hours").fill("6");
    await q("personal-context-confirm").click();
    await q("cofounder-text-input").fill("I want to start a tea stall in Kurnool. I have Rs 10000 saved and can keep Rs 6000 for home.");
    await q("cofounder-send-btn").click();
    await expect(q("proposal-card-explore_business")).toBeVisible({timeout:25000});
    await q("proposal-edit-biz-name").fill(label);await q("proposal-edit-savings").fill("10000");await q("proposal-edit-reserve").fill("6000");
    await expect(q("proposal-approve-btn")).toContainText("Save as new business");
    const [approval]=await Promise.all([page.waitForResponse(r=>r.url()===API_BASE+"/v1/cofounder/apply"&&r.request().method()==="POST"),q("proposal-approve-btn").click()]);
    expect(approval.status()).toBe(200);
    const payload=approval.request().postDataJSON(),receipt=await approval.json();
    expect(payload.business_setup.venture_operation_id).toMatch(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i);
    expect(receipt).toMatchObject({applied:true,persisted_remotely:true,venture_case_revision:1});
    const venture=receipt.venture_id;expect(venture).toMatch(/^[a-f0-9-]{36}$/i);
    await expect(q("proposal-saved-badge")).toBeVisible();
    await expect(q("cofounder-workspace")).toBeVisible();
    expect(await page.locator("[data-testid='my-business-view']").count()).toBe(0);
    const csrf=(await page.context().cookies()).find(c=>c.name==="sahayak_csrf")?.value;expect(csrf).toBeTruthy();
    const headers={"X-Sahayak-Audience":"adult","X-CSRF-Token":csrf!,"Origin":origin};
    const replay=await page.request.post(API_BASE+"/v1/cofounder/apply",{headers,data:payload});
    expect(replay.status()).toBe(200);expect((await replay.json()).venture_id).toBe(venture);
    const list=await page.request.get(API_BASE+"/v1/venture-cases",{headers});expect(list.status()).toBe(200);
    const rows=(await list.json()).cases;expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({venture_id:venture,case_revision:1,label,work_place:null,sell_place:null,channel:null});
    expect(await (await page.request.get(API_BASE+"/v1/ops/orders",{headers})).json()).toEqual([]);
    expect(await (await page.request.get(API_BASE+"/v1/finance/scenarios",{headers})).json()).toEqual([]);
    await q("proposal-view-business-btn").click();
    await expect(q("venture-case-selected")).toContainText(label);
    await expect(q("venture-case-item-"+venture)).toBeVisible();
    await expect(q("approved-business-plan-card")).toHaveCount(0);
    await expect(page).toHaveURL(/#\/business$/);
    // Ordinary navigation to My Business later is NOT an explicit saved-list
    // request, even with a cached linked ID. Manual tools remain available.
    await q("nav-cofounder").click();await expect(q("cofounder-workspace")).toBeVisible();
    let genericListReads=0;
    const watchList=(r:import("@playwright/test").Request)=>{if(r.method()==="GET"&&r.url()===API_BASE+"/v1/venture-cases")genericListReads++;};
    page.on("request",watchList);
    await q("nav-business").click();
    await expect(q("biz-manual-edit-plan")).toBeVisible();
    await expect(q("biz-venture-cases-toggle")).toHaveAttribute("aria-expanded","false");
    await expect(q("venture-cases-panel")).toHaveCount(0);
    expect(genericListReads).toBe(0);
    await q("biz-venture-cases-toggle").click();
    await expect(q("venture-case-item-"+venture)).toBeVisible();
    expect(genericListReads).toBeGreaterThan(0);
    page.off("request",watchList);
    // The same tab remembers only the explicit language; the existing cookie
    // must not silently reopen an owner workspace.
    await page.reload();
    await expect(q("audience-gate")).toHaveAttribute("lang","en");
    await expect(q("owner-route-hint")).toBeVisible();
    await expect(q("language-start-screen")).toHaveCount(0);
    await expect(q("my-business-view")).toHaveCount(0);
    await expect(q("cofounder-workspace")).toHaveCount(0);
    await q("legacy-owner-saved").click();
    await expect(q("auth-screen")).toBeVisible();
    await q("auth-phone-input").fill(phone);await q("auth-password-input").fill(password);await q("auth-submit-btn").click();
    await expect(q("venture-case-item-"+venture)).toBeVisible({timeout:20000});
    await expect(q("venture-case-selected")).toContainText(label);

    // Separate browser context has no browser-only plan or authentication cache.
    const fresh=await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
    try{
      const p=await fresh.newPage(),f=(id:string)=>p.getByTestId(id);
      await p.goto(origin+"/#/business");await expect(f("start-select-en")).toBeVisible();
      await expect(f("my-business-view")).toHaveCount(0);await f("start-select-en").click();
      await expect(f("owner-route-hint")).toBeVisible();await f("legacy-owner-saved").click();
      await expect(f("auth-name-input")).toHaveCount(0);
      await f("auth-phone-input").fill(phone);await f("auth-password-input").fill(password);await f("auth-submit-btn").click();
      await expect(f("venture-case-item-"+venture)).toBeVisible({timeout:20000});
      await expect(f("venture-case-selected")).toContainText(label);await expect(p).toHaveURL(/#\/business$/);
      const c=(await fresh.cookies()).find(x=>x.name==="sahayak_csrf")?.value;expect(c).toBeTruthy();
      const h={"X-Sahayak-Audience":"adult","X-CSRF-Token":c!,"Origin":origin};
      await f("venture-add-order-open").click();
      await expect(f("venture-add-order-case")).toContainText(label);
      await f("venture-add-order-buyer").fill("Test Tea Buyer");await f("venture-add-order-item").fill("Test tea");
      await f("venture-add-order-quantity").fill("2");await f("venture-add-order-unit").fill("cup");
      await f("venture-add-order-total").fill("40");await f("venture-add-order-day").fill("2027-01-03");
      await f("venture-add-order-review").click();
      await expect(f("venture-add-order-save")).toBeDisabled();
      expect(await (await p.request.get(API_BASE+"/v1/ops/orders",{headers:h})).json()).toEqual([]);
      await f("venture-add-order-confirm").check();await f("venture-add-order-save").click();
      await expect(f("venture-order-link-status")).toContainText("Order saved for this business.");
      const stored=await (await p.request.get(API_BASE+"/v1/venture-cases/"+venture+"/order-workspace",{headers:h})).json();
      expect(stored.case_revision).toBe(1);expect(stored.linked_orders).toHaveLength(1);
      const orderId=stored.linked_orders[0].order_id;await expect(f("venture-linked-order-"+orderId)).toBeVisible();
      expect((await (await p.request.get(API_BASE+"/v1/venture-cases",{headers:h})).json()).cases).toHaveLength(1);
      // Explicit DPDP cleanup of disposable founder and its new business record.
      await f("header-settings-btn").click();await f("dpdp-erase-toggle").click();
      await f("dpdp-erase-password").fill(password);await f("dpdp-erase-confirm").click();await f("dpdp-erase-submit").click();
      await expect.poll(async()=> (await request.post(API_BASE+"/v1/auth/login",{data:{phone,password}})).status()).toBe(401);
    }finally{await fresh.close();}
  });

});
