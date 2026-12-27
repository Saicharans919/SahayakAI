import { expect, test } from "@playwright/test";

test.describe("Shared-Phone Privacy & ₹100 Practice Mode", () => {
  test("isolates guest practice, masks the authenticated balance, verifies PIN, and clears the owner’s local records", async ({page}) => {
    const owner = "synthetic-privacy-owner";
    const token = "synthetic-privacy-token";
    const requests: { path: string; method: string }[] = [];
    page.on("request", req => {
      const path = new URL(req.url()).pathname;
      if (path.startsWith("/v1/")) requests.push({path, method:req.method()});
    });
    await page.route("**/v1/**", async route => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path === "/v1/config/bootstrap") return route.fulfill({status:200,json:{
        app_env:"test",qa_enabled:false,slices:{ENABLE_OFFLINE_SYNC:true,ENABLE_BETA_LANGUAGES:false},domains_enabled:{},domain_packs:[],
        supported_languages:[],arena_catalog:{asr:[],llm:[],tts:[],vlm:[]},active_models:{},
      }});
      if (path === "/v1/auth/login") {
        expect(req.postDataJSON()).toEqual({phone:"9000000043",password:"SyntheticPass43!"});
        return route.fulfill({status:200,json:{access_token:token,token_type:"bearer",
          founder_id:owner,display_name:"Privacy Fixture",preferred_language:"en-IN",practice_mode_enabled:false}});
      }
      if (path === "/v1/auth/me") return route.fulfill({status:200,json:{id:owner,display_name:"Privacy Fixture",
        preferred_language:"en-IN",phone_e164:"+919000000043",has_pin:true,pin_failed_attempts:0,
        inactivity_timeout_sec:300,practice_mode_enabled:false}});
      if (path === "/v1/context/business-profile") return route.fulfill({status:200,json:{
        business_category:"custom",entry_mode:"already_running",unit_label:"item",offering_name:"Fixture repairs",
        daily_hours:"2",skills:[],equipment:[],economic_archetype:"make_to_order",
        offer_card_type:"catalogue",requires_fssai:false,status:"confirmed",version:1,
      }});
      if (path === "/v1/context/capital-firewall") return route.fulfill({status:200,json:{
        total_savings_inr:"10000.00",household_reserve_inr:"6000.00",business_limit_inr:"4000.00",
        reserve_protected:true,spent_so_far_inr:"0.00",remaining_limit_inr:"4000.00",
        exceeds_business_limit:false,over_limit_by_inr:"0.00",
      }});
      if (path === "/v1/consents") return route.fulfill({status:200,json:{dpdp_notice:"Synthetic fixture",consents:[]}});
      if (path === "/v1/auth/pin/verify") {
        expect(req.postDataJSON()).toEqual({pin:"2754"});
        expect(req.headers().authorization).toBe("Bearer "+token);
        return route.fulfill({status:200,json:{verified:true,remaining_attempts:3}});
      }
      if (path === "/v1/auth/logout") return route.fulfill({status:200,json:{logged_out:true}});
      return route.fulfill({status:200,json:[]});
    });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    // Old guest state is deliberately a canary, not the budget source.
    await page.evaluate(()=>localStorage.setItem("sahayak_cofounder_state", JSON.stringify({
      approvedPlan:{businessCategory:"food",offeringName:"PRIVATE OLD GUEST CANARY",unitLabel:"meal",startupCostInr:2000,
      totalSavingsInr:10500,householdReserveInr:6500,businessLimitInr:9999,expectedDailyProfitMinInr:15,
      expectedDailyProfitMaxInr:25,firstThreeSteps:[],schemes:[],approvedAt:"2026-01-01T00:00:00Z"}
    })));
    await page.getByTestId("start-select-en").click();
    await page.getByTestId("audience-adult").click();
    await expect(page.getByTestId("local-founder-route")).toBeVisible();
    for(const path of ["#/business","#/f04","#/auth"]) {
      await page.evaluate(hash=>{window.location.hash=hash;},path);
      await expect(page.getByTestId("local-founder-route")).toBeVisible();
      await expect(page.getByTestId("my-business-view")).toHaveCount(0);
      await expect(page.getByTestId("auth-screen")).toHaveCount(0);
    }
    expect(requests).toEqual([]);
    await expect(page.locator("body")).not.toContainText("PRIVATE OLD GUEST CANARY");

    // Deliberately authenticate; the figures are from this mock owner, not the guest draft.
    await page.getByTestId("blueprint-owner-entry").click();
    await expect(page.getByTestId("auth-screen")).toBeVisible();
    await page.getByTestId("auth-phone-input").fill("9000000043");
    await page.getByTestId("auth-password-input").fill("SyntheticPass43!");
    await page.getByTestId("auth-submit-btn").click();
    await expect(page.getByTestId("cofounder-workspace")).toBeVisible();
    await page.getByTestId("nav-business").click();
    const budget=page.getByTestId("home-business-budget");
    await expect(budget).toContainText("₹4,000");
    await expect(page.locator("body")).not.toContainText("PRIVATE OLD GUEST CANARY");
    await page.getByTestId("header-privacy-toggle").click();
    await expect(budget).toContainText("••••");
    expect(await budget.ariaSnapshot()).not.toMatch(/4,000|4000/);
    expect(await page.getByTestId("home-savings-shield").ariaSnapshot()).not.toMatch(/6,000|6000/);
    await page.getByTestId("header-settings-btn").click();
    const countAtPractice=requests.length;
    await page.getByTestId("practice-toggle").click();
    await expect(page.getByTestId("practice-banner")).toBeVisible();
    // Re-enter settings if practice mounted a fresh task screen.
    if (!(await page.getByTestId("preferences-screen").isVisible())) {
      await page.getByTestId("header-settings-btn").click();
    }
    await page.getByTestId("practice-toggle").click();
    await expect(page.getByTestId("practice-banner")).toHaveCount(0);
    expect(requests.slice(countAtPractice).filter(r=>r.method==="POST" &&
      /\/apply$|\/commit$|\/batch$|\/business-profile$/.test(r.path))).toEqual([]);

    await page.getByTestId("header-settings-btn").click();
    await page.getByTestId("privacy-toggle-lock").click();
    await expect(page.getByTestId("privacy-lock-banner")).toBeVisible();
    await expect(page.getByTestId("home-money-summary")).toHaveCount(0);
    await expect(page.getByTestId("bottom-nav")).toHaveCount(0);
    await expect(page.getByTestId("guest-unlock-btn")).toHaveCount(0);
    await page.getByTestId("pin-unlock-input").fill("2754");
    await page.getByTestId("pin-unlock-submit").click();
    await expect(page.getByTestId("privacy-lock-banner")).toHaveCount(0);
    expect(requests.filter(r=>r.path==="/v1/auth/pin/verify")).toHaveLength(1);

    // Simulate a synthetic previously cached owner state so the purge is observable.
    await page.evaluate(ownerId=>{
      localStorage.setItem("sahayak_cofounder_state:"+encodeURIComponent(ownerId),"fixture-owner-private");
      sessionStorage.setItem("synthetic-private-tab-data","fixture-value");
    },owner);
    if (!(await page.getByTestId("preferences-screen").isVisible())) await page.getByTestId("header-settings-btn").click();
    await page.getByTestId("privacy-logout-purge").click();
    await expect(page.getByTestId("privacy-lock-banner")).toBeVisible();
    await expect.poll(()=>page.evaluate(ownerId=>({
      token:localStorage.getItem("sahayak_auth_token"),
      owner:localStorage.getItem("sahayak_cofounder_state:"+encodeURIComponent(ownerId)),
      tab:sessionStorage.getItem("synthetic-private-tab-data"),
    }),owner)).toEqual({token:null,owner:null,tab:null});
    await expect(page.getByTestId("cofounder-workspace")).toHaveCount(0);
    await expect(page.getByTestId("home-money-summary")).toHaveCount(0);
  });
});
