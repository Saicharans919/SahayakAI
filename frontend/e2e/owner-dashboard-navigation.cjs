// Real Chromium, actual BlueprintApp authentication & owner shell, isolated
// HTTP replay only. No hosted credentials, provider, business writes or claims
// about real backend data. Reuses the isolated g2 guest artifact/server.
const assert=require("node:assert/strict");
const {expect}=require("@playwright/test");
const B="a1000000-0000-4000-8000-000000000002",caseId="b2000000-0000-4000-8000-000000000002";
const saved={id:caseId,venture_id:caseId,label:"Test Bag Repair",authored_text:"Test Repair bags",entry_mode:"challenge_idea",
  business_category:"custom",work_place:"Test Kurnool",sell_place:"Test Kurnool",channel:"Test Direct",confirmed_facts:{founder_skill:"Test Sewing"},
  status:"active",case_revision:1,created_at:"2030-01-01T00:00:00Z",updated_at:"2030-01-01T00:00:00Z",withdrawn_dependencies:[]};
const response=(body,status=200,headers={})=>({status,headers:{"content-type":"application/json","cache-control":"private, no-store",...headers},body:JSON.stringify(body)});

async function checkOwnerDashboard(browser,origin,staticAsset) {
  for(const lang of ["en","te","hi"]) {
    const context=await browser.newContext({serviceWorkers:"block",viewport:{width:320,height:800}});
    const denied=[],errors=[],requests=[];
    let authenticated=false;
    try {
      await context.route("**/*",async route=>{
        const req=route.request(),u=new URL(req.url()),method=req.method(),p=u.pathname;
        try {
          if(u.origin!==origin)throw Error("external origin");
          if(method==="GET"&&staticAsset(p)&&!u.search)return route.continue();
          if(!p.startsWith("/v1/"))throw Error("non-static");
          requests.push(method+" "+p);
          const me={id:B,display_name:"Test B",has_pin:false,inactivity_timeout_sec:300,preferred_language:lang,pin_failed_attempts:0,pin_locked_until:null,practice_mode_enabled:false};
          if(p==="/v1/config/bootstrap"&&method==="GET")return route.fulfill(response({app_env:"test",active_models:{},arena_catalog:{},domain_packs:[],domains_enabled:{},qa_enabled:false,slices:{ENABLE_ORDER_LEDGER_UI:true},supported_languages:[]}));
          if(p==="/v1/auth/login"&&method==="POST") {
            const body=req.postDataJSON();
            assert.deepEqual(body,{phone:"0000000002",password:"offline-fixture-only"});
            assert(!authenticated);authenticated=true;
            return route.fulfill(response({access_token:"offline-not-credential",csrf_token:"offline-csrf",founder_id:B,display_name:"Test B",permission_epoch:1,practice_mode_enabled:false,preferred_language:lang,token_type:"bearer"}));
          }
          if(p==="/v1/auth/session"&&method==="GET")return route.fulfill(authenticated?response({authenticated:true,auth_mode:"cookie",csrf_token:"offline-csrf",founder_id:B,permission_epoch:1}):response({error:{code:"SESSION_REQUIRED"}},401));
          assert(authenticated,"private request before login");
          if(method==="POST"&&p==="/v1/auth/logout"){
            authenticated=false;return route.fulfill(response({logged_out:true,purge_local_cache_required:true}));
          }
          if(method!=="GET")throw Error("unexpected non-read route");
          if(p==="/v1/auth/me")return route.fulfill(response(me));
          if(p==="/v1/context/business-profile")return route.fulfill(response({business_category:"custom",entry_mode:"start_new",offering_name:"",unit_label:"",daily_hours:"0",skills:[],equipment:[],status:"proposed",economic_archetype:"buy_resell",offer_card_type:"catalogue",requires_fssai:false,version:1}));
          if(p==="/v1/context/capital-firewall")return route.fulfill(response({error:{code:"NO_CAPITAL_REVIEW"}},404));
          if(p==="/v1/consents")return route.fulfill(response({consents:[],dpdp_notice:"Offline synthetic replay"}));
          if(p==="/v1/venture-cases")return route.fulfill(response({cases:[saved]}));
          if(p==="/v1/venture-cases/"+caseId)return route.fulfill(response(saved));
          if(p==="/v1/venture-cases/"+caseId+"/reviewed-plan")return route.fulfill(response({error:{code:"NO_REVIEWED_PLAN"}},404));
          if(p==="/v1/venture-cases/"+caseId+"/quotes")return route.fulfill(response({quotes:[]}));
          if(p==="/v1/ops/daily-actions")return route.fulfill(response([],200,{"x-sahayak-daily-action-basis":"recorded-trigger-rank-only-v1"}));
          if(["/v1/ops/orders","/v1/ops/inventory","/v1/connect/resources","/v1/connect/referrals"].includes(p))return route.fulfill(response([]));
          throw Error("unexpected read route");
        } catch {
          denied.push(method+" "+p);await route.abort();
        }
      });
      await context.addInitScript(()=>{
        const probes=[];Object.defineProperty(window,"__ownerDashboardProbes",{value:probes});
        const deny=(obj,key)=>{if(obj&&typeof obj[key]==="function")obj[key]=()=>{probes.push(key);throw Error("No media or speech in owner navigation test")}};
        deny(navigator.mediaDevices,"getUserMedia");deny(window.speechSynthesis,"speak");
      });
      const page=await context.newPage(),q=id=>page.getByTestId(id);
      page.setDefaultTimeout(20000);page.on("pageerror",()=>errors.push("page-error"));page.on("websocket",()=>denied.push("websocket"));
      await page.goto(origin+"/");await q("start-select-"+lang).click();await q("auth-test-sign-in").click();
      await expect(q("auth-screen")).toBeVisible();await q("auth-phone-input").selectOption("0000000002");await q("auth-password-input").fill("offline-fixture-only");
      await q("auth-submit-btn").click();
      await expect(q("venture-case-selected")).toBeVisible();await expect(q("venture-case-authored-text")).toHaveText(saved.authored_text);
      await expect(q("auth-test-task-menu")).toHaveCount(0);
      assert(requests.includes("GET /v1/venture-cases"),"Real saved case read before any unrelated task");
      assert(!requests.some(r=>/ops\/(orders|inventory)|connect\//.test(r)),"New owner entry must not read unrelated account records");
      await q("auth-task-back").click();await expect(q("auth-owner-primary-actions")).toBeVisible();
      const primary=q("auth-owner-primary-actions").locator("button");
      assert.deepEqual(await primary.evaluateAll(buttons=>buttons.map(b=>b.dataset.testid)),["auth-task-plan","auth-task-orders","auth-task-schemes"]);
      for(const id of ["auth-task-cash","auth-task-stock","auth-task-profit"])await expect(q(id)).toHaveCount(0);
      assert(!requests.some(r=>/ops\/(orders|inventory)|connect\//.test(r)),"Task menu made an unrequested account record read");
      for(const width of [320,1348]){
        await page.setViewportSize({width,height:926});
        assert(await page.evaluate(()=>{
          const buttons=[...document.querySelectorAll("[data-testid=auth-owner-primary-actions] button,[data-testid=auth-owner-more-work]")];
          return buttons.length===4&&buttons.every(button=>{const r=button.getBoundingClientRect();return r.width>=48&&r.height>=48&&r.left>=-1&&r.right<=innerWidth+1})&&document.documentElement.scrollWidth<=innerWidth+1;
        }),lang+" auth home must fit phone and desktop");
      }
      await page.setViewportSize({width:320,height:800});
      await q("auth-task-plan").click();await expect(q("venture-case-selected")).toBeVisible();await expect(q("venture-case-authored-text")).toHaveText(saved.authored_text);
      await q("auth-task-back").click();await q("auth-task-orders").click();await expect(q("order-ledger-panel")).toBeVisible();
      await expect.poll(()=>requests.includes("GET /v1/ops/orders")).toBe(true);
      await q("auth-task-back").click();await q("auth-owner-more-work").focus();await page.keyboard.press("Enter");
      await expect(q("auth-owner-more-work")).toHaveAttribute("aria-expanded","true");
      await expect(q("auth-task-cash")).toBeVisible();await expect(q("auth-task-stock")).toBeVisible();await expect(q("auth-task-profit")).toBeVisible();
      await q("header-privacy-toggle").click();await expect(q("auth-owner-more-work")).toHaveAttribute("aria-expanded","false");await expect(q("auth-task-stock")).toHaveCount(0);
      await q("header-privacy-toggle").click();await q("auth-owner-more-work").click();await q("auth-task-stock").click();await expect(q("f04-stock-check")).toBeVisible();
      await q("auth-task-back").click();await q("auth-task-schemes").click();await expect(page.locator("#business-panel-schemes")).toBeVisible();
      await q("auth-task-back").click();await expect(q("auth-owner-primary-actions")).toBeVisible();
      // This is fixture sign-out only, through the existing privacy control.
      await q("header-settings-btn").click();await q("privacy-logout-purge").click();await expect(q("auth-test-task-menu")).toHaveCount(0);
      await expect.poll(()=>requests.includes("POST /v1/auth/logout")).toBe(true);
      assert.deepEqual(denied,[]);assert.deepEqual(errors,[]);
      assert.deepEqual(await page.evaluate(()=>window.__ownerDashboardProbes),[]);
      console.log(lang+": actual g2 initial saved plan and task navigation, no unrelated record read, isolated HTTP fixture pass");
    } finally {await context.close();}
  }
}
module.exports={checkOwnerDashboard};
