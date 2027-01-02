import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const RAW_ENUM_RE =
  /\b(applicable|not_applicable|udhaar_sale|bank_bc|stale_or_paused|owner_draw|missing_facts)\b/;

// Minimal valid 1-sample silent RIFF/WAVE base64 for live server TTS mock
const SILENT_WAV_B64 = "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

async function mockCoFounderApi(
  page: Page,
  opts: {
    ttsFallback?: boolean;
    onApply?: (body: Record<string, unknown>) => void;
    language?: "te" | "hi" | "en";
    voiceConsent?: boolean;
    hasPin?: boolean;
    qaEnabled?: boolean;
  } = {},
) {
  const lang = opts.language ?? "en";
  const bcp47 = lang === "te" ? "te-IN" : lang === "hi" ? "hi-IN" : "en-IN";

  const token = "synthetic-owner-token-" + lang;
  const founder = "synthetic-owner-" + lang;
  let turnSequence = 0;
  const savedVentureId="a1000000-0000-4000-8000-000000000099";
  let savedVenture:Record<string,unknown>|null=null;
  await page.route("**/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;

    if (path === "/v1/config/bootstrap") {
      return route.fulfill({
        status: 200,
        json: {
          app_env: "development",
          qa_enabled: opts.qaEnabled === true,
          slices: {
            ENABLE_OFFLINE_SYNC: true,
            ENABLE_UDHAAR: true,
            ENABLE_STOREFRONT: true,
            ENABLE_TEACH_BACK: true,
            ENABLE_BETA_LANGUAGES: false,
          },
          domains_enabled: { food: true, tailoring: true, retail_vending: true },
          domain_packs: [],
          supported_languages: [
            { code: "te-IN", short: "te", label: "తెలుగు", english: "Telugu" },
            { code: "hi-IN", short: "hi", label: "हिन्दी", english: "Hindi" },
            { code: "en-IN", short: "en", label: "English", english: "English" },
          ],
          arena_catalog: { asr: [], llm: [], tts: [], vlm: [] },
          active_models: { asr: "mock", llm: "mock", tts: "mock", vlm: "mock" },
        },
      });
    }

    if (path === "/v1/auth/login" && req.method() === "POST") {
      expect(req.postDataJSON()).toEqual({phone:"9000000042", password:"SyntheticPass42!"});
      return route.fulfill({status:200,json:{access_token:token, token_type:"bearer",
        founder_id:founder, display_name:"Fixture Founder", preferred_language:bcp47,
        practice_mode_enabled:false}});
    }
    if (path === "/v1/auth/me") {
      expect(req.headers().authorization).toBe("Bearer " + token);
      return route.fulfill({status:200,json:{id:founder, display_name:"Fixture Founder",
        phone_e164:"+919000000042", preferred_language:bcp47, has_pin:opts.hasPin ?? false,
        pin_failed_attempts:0, inactivity_timeout_sec:300, practice_mode_enabled:false}});
    }
    if (path === "/v1/context/business-profile") {
      return route.fulfill({status:200,json:{business_category:"custom", economic_archetype:"make_to_order",
        unit_label:"item", offering_name:"Fixture repair", entry_mode:"start_new",
        offer_card_type:"catalogue", requires_fssai:false, daily_hours:"4",
        skills:[], equipment:[], status:"proposed", version:1}});
    }
    if (path === "/v1/context/capital-firewall") {
      return route.fulfill({status:200,json:{total_savings_inr:"10000.00",
        household_reserve_inr:"6000.00", business_limit_inr:"4000.00", reserve_protected:true,
        spent_so_far_inr:"0.00", remaining_limit_inr:"4000.00",
        exceeds_business_limit:false, over_limit_by_inr:"0.00"}});
    }
    if (path === "/v1/consents") {
      return route.fulfill({status:200,json:{dpdp_notice:"Synthetic fixture",consents:opts.voiceConsent ? [{
        id:"fixture-voice-consent",purpose:"voice_transcription",status:"granted",
        policy_version:"2025-11-13",created_at:"2026-01-01T00:00:00Z",
      }] : []}});
    }
    if (path === "/v1/auth/logout" && req.method() === "POST") {
      return route.fulfill({status:200,json:{logged_out:true}});
    }
    if (path === "/v1/compiler/tts") {
      return route.fulfill({
        status: 200,
        json: opts.ttsFallback
          ? {
              audio_base64: "",
              mime_type: "audio/wav",
              language_code: bcp47,
              char_count: 16,
              provider: "mock",
              slow_mode: false,
              fallback_to_browser: true,
            }
          : {
              audio_base64: SILENT_WAV_B64,
              mime_type: "audio/wav",
              language_code: bcp47,
              char_count: 16,
              provider: "gemini_tts:gemini-3.8-flash-lite-tts",
              slow_mode: false,
              fallback_to_browser: false,
            },
      });
    }

    if (path === "/v1/cofounder/stream") {
      const body = req.postDataJSON() as { message?: string; language_code?: string };
      const sendTurn = ({ json: turn }: { status: number; json: Record<string, unknown> }) => {
        const id = String(turn.turn_id) + "_" + (++turnSequence);
        const frame = (seq: number, type: string, payload: unknown) =>
          "event: " + type + "\nid: " + id + ":" + seq + "\ndata: " +
          JSON.stringify({ version: 1, turn_id: id, seq, type, payload }) + "\n\n";
        const normalized = { workflow_stage: "S1_IDEA_SETUP", completed_stages: [],
          resolved_area_type: "metro", ...turn, turn_id:id };
        return route.fulfill({ status: 200, contentType: "text/event-stream; charset=utf-8",
          body: frame(1, "stage_update", { stage: "received" }) +
            frame(2, "final_turn", { turn: normalized, proposals: turn.proposal ? [turn.proposal] : [],
              error: null, founder_case: null, research_resources: [] }) });
      };
      const msg = (body.message ?? "").toLowerCase();
      const respLang = body.language_code ?? lang;


      if (msg === "sample pitch" || msg === "sample document") {
        const pitch = msg === "sample pitch";
        const intent = pitch ? "business_playbook_guide" : "generate_document";
        const title = pitch ? "Starter playbook" : "Project note";
        const proposal = { proposal_id: "fixture_" + intent, intent, title, summary: "Draft for review",
          can_approve: false, business_options: [], money_drafts: [], schemes: [], clarify_options: [],
          ...(pitch ? { playbook_guide: { business_title: "Tiffin", fee_tiers: [],
            marketing_script: "Tiffin for ₹437", customer_acquisition_steps: [], compliance_notes: [] } }
          : { document_packet: { doc_type:"loan_project_note", business_title:"Tiffin",
              business_category:"food", title:"Tiffin project note", checklist_items:["Estimate: ₹437"],
              subtitle:"Preview only", pincode:"500020", area_type:"metro", state:"Telangana",
              startup_budget_inr:"437.00",safe_reserve_inr:"0.00",counter_script:"",
              nearest_office_summary:"",privacy_notice:"",scam_warning:"",official_portal_url:"",
              official_portal_label:"", monthly_profit_inr:null } }) };
        return sendTurn({status:200,json:{ turn_id:"turn_"+intent, language_code:bcp47, intent, transcript:msg,
          assistant_reply:"Draft only.",spoken_reply:"Draft only.",proposal,next_suggestions:[],provider:"mock"}});
      }
      if (
        msg.includes("मत लिखो") ||
        msg.includes("రాయి వద్దు") ||
        msg.includes("don't save") ||
        msg.includes("cancel")
      ) {
        return sendTurn({
          status: 200,
          json: {
            turn_id: "t_cancel",
            transcript: body.message ?? "",
            language_code: bcp47,
            intent: "cancel",
            assistant_reply: "Okay, cancelled. Nothing was saved.",
            spoken_reply: "Okay, cancelled. Nothing was saved.",
            proposal: null,
            next_suggestions: ["I want to start a mushroom business near me"],
            provider: "safety_guard",
          },
        });
      }

      if (msg.includes("15") && msg.includes("100") && msg.includes("60")) {
        return sendTurn({
          status: 200,
          json: {
            turn_id: "t_profit",
            transcript: body.message ?? "",
            language_code: bcp47,
            intent: "plan_profit",
            assistant_reply: "Your verified daily profit is ₹600 with ₹600 cash in hand.",
            spoken_reply: "Your verified daily profit is ₹600 with ₹600 cash in hand.",
            next_suggestions: ["Which government schemes do I need?"],
            provider: "mock",
            proposal: {
              proposal_id: "p_profit",
              intent: "plan_profit",
              title: "Verified Profit Check",
              summary: "Computed with exact Decimal math.",
              can_approve: true,
              business_options: [],
              money_drafts: [],
              schemes: [],
              clarify_options: [],
              profit_plan: {
                scenario_name: "Daily Profit Check",
                business_category: "food",
                economic_archetype: "make_to_order",
                unit_label: "pack",
                selling_price_per_unit_inr: "100.00",
                unit_cost_inr: "60.00",
                units_per_day: 15,
                founder_hours_per_day: "4.00",
                fixed_daily_overhead_inr: "0.00",
                wastage_percent: "0.00",
                revenue_inr: "1500.00",
                total_operating_cost_inr: "900.00",
                actual_profit_inr: "600.00",
                cash_on_hand_inr: "600.00",
                hourly_earnings_inr: "150.00",
                shocked_plus_20_profit_inr: "420.00",
                working_capital_needed_inr: "900.00",
                exceeds_business_limit: false,
                break_even_units: 1,
                explanation: "Your verified daily profit is ₹600.",
              },
            },
          },
        });
      }

      if (msg.includes("milk") || msg.includes("120")) {
        const isSale=/sold|बेच|అమ్మ/.test(msg);
        return sendTurn({
          status: 200,
          json: {
            turn_id: "t_money",
            transcript: body.message ?? "",
            language_code: bcp47,
            intent: "record_money",
            assistant_reply: (isSale ? "Sale draft: ₹120" : "Ready to record ₹120 expense for milk."),
            spoken_reply: (isSale ? "Sale draft: ₹120" : "Ready to record ₹120 expense for milk."),
            next_suggestions: ["Check profit"],
            provider: "mock",
            proposal: {
              proposal_id: "p_money",
              intent: "record_money",
              title: "Ready to Record",
              summary: "Nothing is saved until you tap Approve & Save.",
              can_approve: true,
              business_options: [],
              schemes: [],
              clarify_options: [],
              money_drafts: [
                {
                  action_id: "cf_exp_120",
                  action_type: isSale ? "sale" : "expense",
                  localized_action_label: isSale ? "Sale" : "Expense",
                  amount_inr: "120.00",
                  item: isSale ? "Mushrooms" : "milk",
                  note: isSale ? "" : "spent ₹120 on milk",
                  counterparty_label: "",
                  expected_record_version: 1,
                  capital_reserve_warning: false,
                  over_limit_by_inr: "0.00",
                },
              ],
            },
          },
        });
      }

      const replyText =
        respLang === "te"
          ? "తక్కువ పెట్టుబడితో ఆయిస్టర్ మష్రూమ్ సాగు మంచి అవకాశం. ఒక మార్గాన్ని ఎంచుకొని ఆమోదించండి."
          : respLang === "hi"
            ? "कम बजट में ऑयस्टर मशरूम का काम अच्छा विकल्प है। एक रास्ता चुनकर सेव करें।"
            : "Oyster mushroom cultivation works well in small home spaces. Pick one option and approve to save.";

      return sendTurn({
        status: 200,
        json: {
          turn_id: "t_mushroom",
          transcript: body.message ?? "",
          language_code: bcp47,
          intent: "explore_business",
          assistant_reply: replyText,
          spoken_reply: replyText,
          next_suggestions: ["15 packs at ₹100, cost ₹60 — profit?"],
          provider: "mock",
          proposal: {
            proposal_id: "p_mushroom",
            intent: "explore_business",
            title:
              respLang === "te"
                ? "మష్రూమ్ వ్యాపార మార్గాలు"
                : respLang === "hi"
                  ? "मशरूम बिज़नेस के विकल्प"
                  : "Mushroom Business Options",
            summary:
              respLang === "te"
                ? "ఒక మార్గాన్ని ఎంచుకొని సేవ్ చేయండి."
                : respLang === "hi"
                  ? "एक विकल्प चुनकर सेव करें।"
                  : "Pick one option and tap Approve & Save.",
            can_approve: true,
            money_drafts: [],
            schemes: [],
            clarify_options: [],
            business_options: [
              {
                option_id: "opt_m1",
                title:
                  respLang === "te"
                    ? "ఇంటి ఆయిస్టర్ మష్రూమ్ బ్యాగులు"
                    : respLang === "hi"
                      ? "घर पर ऑयस्टर मशरूम बैग"
                      : "Home Oyster Mushroom Grow Bags",
                business_category: "food",
                economic_archetype: "make_to_order",
                unit_label: "pack",
                why_it_fits:
                  respLang === "te"
                    ? "చిన్న గదిలో 25 బ్యాగులతో ప్రారంభించవచ్చు."
                    : respLang === "hi"
                      ? "छोटे कमरे में 25 बैग से शुरू कर सकते हैं।"
                      : "Start with 25 grow bags in a cool home space.",
                startup_cost_inr: "3500.00",
                recommended_total_savings_inr: "10000.00",
                recommended_home_reserve_inr: "6000.00",
                recommended_business_budget_inr: "4000.00",
                expected_daily_profit_min_inr: "270.00",
                expected_daily_profit_max_inr: "360.00",
                suggested_price_inr: "90.00",
                suggested_unit_cost_inr: "45.00",
                suggested_daily_units: 8,
                first_three_steps: [
                  respLang === "te"
                    ? "స్థానిక KVK నుండి స్పాన్ కొనండి."
                    : respLang === "hi"
                      ? "स्थानीय KVK से स्पॉन लें।"
                      : "Buy spawn from your local KVK.",
                  respLang === "te"
                    ? "20 బ్యాగులతో ట్రయల్ వేయండి."
                    : respLang === "hi"
                      ? "20 बैग का ट्रायल करें।"
                      : "Start a 20-bag trial batch.",
                  respLang === "te"
                    ? "పక్కింటి షాపులకు ప్రీ-బుకింగ్ తీసుకోండి."
                    : respLang === "hi"
                      ? "पास की दुकानों से प्री-बुकिंग लें।"
                      : "Pre-book packs with nearby shops.",
                ],
                schemes: [
                  {
                    rule_code: "FSSAI_REG_2026",
                    scheme_name: "FSSAI Basic Registration",
                    outcome: "applicable",
                    matched_tier: "Basic Registration (₹100/yr)",
                    summary:
                      respLang === "te"
                        ? "ఆహార అమ్మకాల ముందు ప్రాథమిక నమోదు అవసరం."
                        : respLang === "hi"
                          ? "खाने की बिक्री से पहले बुनियादी पंजीकरण ज़रूरी है।"
                          : "Basic Registration (₹100/yr) applies before paid food sales.",
                    next_step:
                      respLang === "te"
                        ? "foscos.fssai.gov.in లో నమోదు చేయండి."
                        : respLang === "hi"
                          ? "foscos.fssai.gov.in पर पंजीकरण करें।"
                          : "Register at foscos.fssai.gov.in.",
                    source_url: "https://foscos.fssai.gov.in",
                  },
                ],
              },
            ],
          },
        },
      });
    }

    if (path === "/v1/venture-cases" && req.method()==="GET") return route.fulfill({status:200,json:{cases:savedVenture?[savedVenture]:[]}});
    if (path === "/v1/venture-cases/"+savedVentureId+"/quotes") return route.fulfill({status:200,json:{quotes:[]}});
    if (path === "/v1/cofounder/apply") {
      const body = req.postDataJSON() as Record<string, unknown>;
      expect(req.headers().authorization).toBe("Bearer " + token);
      expect(body.practice_mode).toBe(false);
      opts.onApply?.(body);
      const setup = body.business_setup as
        | { total_savings_inr?: string; household_reserve_inr?: string; offering_name?: string; business_category?:string; venture_operation_id?:string }
        | undefined;
      const savings = Number(setup?.total_savings_inr ?? 10000);
      const reserve = Number(setup?.household_reserve_inr ?? 6000);
      if(body.apply_type==="business_setup"){
        expect(setup?.venture_operation_id).toMatch(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i);
        savedVenture={id:savedVentureId,venture_id:savedVentureId,label:setup?.offering_name,entry_mode:"challenge_idea",business_category:setup?.business_category,status:"active",case_revision:1,work_place:null,sell_place:null,channel:null,authored_text:null,confirmed_facts:{},withdrawn_dependencies:[],created_at:"2026-01-01T00:00:00Z",updated_at:"2026-01-01T00:00:00Z"};
      }
      return route.fulfill({
        status: 200,
        json: {
          applied: true,
          persisted_remotely: true,
          apply_type: body.apply_type,
          message: "Saved to My Business ✓",
          total_savings_inr: savings.toFixed(2),
          household_reserve_inr: reserve.toFixed(2),
          business_limit_inr: Math.max(0, savings - reserve).toFixed(2),
          actual_profit_inr: "600.00",
          ...(body.apply_type==="profit_plan"?{scenario_id:"fixture-reviewed-profit"}:{}),
          ...(body.apply_type==="business_setup"?{venture_id:savedVentureId,venture_case_revision:1}:{}),
          capital_reserve_warning: false,
          over_limit_by_inr: "0.00",
        },
      });
    }

    return route.fulfill({ status: 200, json: [] });
  });
}

// Navigate through the production entry point. No saved-token or QA shortcut.
async function signInOwner(page: Page, lang: "te" | "hi" | "en" = "en", keyboard = false) {
  await expect(page.getByTestId("language-start-screen")).toBeVisible();
  const choice = page.getByTestId("start-select-" + lang);
  if (keyboard) {
    await choice.focus();
    await page.keyboard.press("Enter");
  } else {
    await choice.click();
  }
  await page.getByTestId("audience-adult").click();
  await expect(page.getByTestId("local-founder-route")).toBeVisible();
  await expect(page.getByTestId("cofounder-workspace")).toHaveCount(0);
  await page.getByTestId("blueprint-owner-entry").click();
  await expect(page.getByTestId("auth-screen")).toBeVisible();
  await page.getByTestId("auth-phone-input").fill("9000000042");
  await page.getByTestId("auth-password-input").fill("SyntheticPass42!");
  await page.getByTestId("auth-submit-btn").click();
  await expect(page.getByTestId("cofounder-workspace")).toBeVisible();
  await expect(page.getByTestId("auth-screen")).toHaveCount(0);
}

async function confirmFounderContext(page: Page) {
  await page.getByTestId("personal-context-open").click();
  await page.getByTestId("personal-context-state").selectOption("Andhra Pradesh");
  await page.getByTestId("personal-context-hours").fill("3");
  await page.getByTestId("personal-context-confirm").click();
}
async function assertGate(page: Page, label: string) {
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, `${label}: horizontal overflow`).toBe(0);

  const bodyText = await page.locator("body").innerText();
  expect(bodyText.match(RAW_ENUM_RE), `${label}: raw enum leak`).toBeNull();

  const smallControls = await page.evaluate(() => {
    const selector =
      'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"]';
    return Array.from(document.querySelectorAll<HTMLElement>(selector))
      .filter((el) => {
        const s = getComputedStyle(el);
        if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) === 0) {
          return false;
        }
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        if (el.closest("[aria-hidden='true']")) return false;
        return r.width < 47.99 || r.height < 47.99;
      })
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        testId: el.getAttribute("data-testid") || "",
        w: Math.round(el.getBoundingClientRect().width * 10) / 10,
        h: Math.round(el.getBoundingClientRect().height * 10) / 10,
      }));
  });
  expect(smallControls, `${label}: controls < 48x48px`).toEqual([]);

  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  const severe = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(
    severe.map((v) => ({ id: v.id, impact: v.impact, help: v.help })),
    `${label}: serious/critical axe-core violations`,
  ).toEqual([]);
}

test("Co-Founder full loop: mushroom idea -> Proposal Card -> Edit Details -> Approve -> My Business + profit + negation safety + hideAmounts", async ({
  page,
}) => {
  const applies: Array<Record<string, unknown>> = [];
  await mockCoFounderApi(page, { language: "en", onApply: (b) => applies.push(b) });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await signInOwner(page, "en");

  await confirmFounderContext(page);
  // 1. Select a question, then deliberately send it; the mocked response has a mushroom proposal.
  await page.getByTestId("starter-prompt-1").click();
  await expect(page.getByTestId("proposal-card-explore_business")).toHaveCount(0);
  await expect(page.getByTestId("cofounder-text-input")).not.toHaveValue("");
  await page.getByTestId("cofounder-send-btn").click();
  await expect(page.getByTestId("proposal-card-explore_business")).toBeVisible();
  await expect(page.getByTestId("proposal-edit-panel")).toBeVisible();
  await expect(page.getByTestId("proposal-edit-savings")).toHaveValue("");
  await expect(page.getByTestId("proposal-edit-reserve")).toHaveValue("");
  await expect(page.getByTestId("proposal-approve-btn")).toBeDisabled();

  // Check axe-core, 48px touch targets, 0px overflow & zero raw enums on Proposal Card
  await assertGate(page, "360x800/en/proposal-mushroom");

  // Toggle hideAmounts -> Proposal amounts mask immediately
  await page.getByTestId("header-privacy-toggle").click();
  expect(await page.locator("body").innerText()).not.toMatch(/₹\s*(?:3,?500|6,?000|4,?000|10,?000)/);
  await page.getByTestId("header-privacy-toggle").click();

  await confirmFounderContext(page);
  // Explicitly enter actual savings and household reserve before Approve & Save
  await page.getByTestId("proposal-edit-savings").fill("10,000");
  await page.getByTestId("proposal-edit-reserve").fill("6000");
  await page.getByTestId("proposal-edit-biz-name").fill("My Oyster Mushroom Unit");
  await expect(page.getByTestId("proposal-approve-btn")).toContainText("Save as new business");
  await page.getByTestId("proposal-approve-btn").click();
  await expect(page.getByTestId("proposal-saved-badge")).toBeVisible();
  await expect(page.getByTestId("cofounder-workspace")).toBeVisible();
  await page.getByTestId("proposal-view-business-btn").click();

  // UI fixture: the returned immutable business ID selects the same record,
  // instead of showing a second browser-only approved worksheet.
  await expect(page.getByTestId("venture-case-selected")).toContainText("My Oyster Mushroom Unit");
  await expect(page.getByTestId("venture-case-item-a1000000-0000-4000-8000-000000000099")).toBeVisible();
  await expect(page.getByTestId("approved-business-plan-card")).toHaveCount(0);
  expect(applies.length).toBe(1);

  // Returned suggested economics do not count as a saved estimate.
  await page.getByTestId("nav-cofounder").click();
  await confirmFounderContext(page);
  await page.getByTestId("cofounder-text-input").fill("15 packs at ₹100, cost ₹60");
  await page.getByTestId("cofounder-send-btn").click();
  await expect(page.getByTestId("proposal-profit-input-review")).toBeVisible();
  await expect(page.getByTestId("proposal-profit-value")).toHaveCount(0);
  expect(applies).toHaveLength(1);
  for(const [field,value] of Object.entries({price:"100",cost:"60",units:"15",hours:"3",overhead:"0",waste:"0"}))await page.getByTestId("proposal-edit-"+field).fill(value);
  await page.getByTestId("proposal-review-profit").click();
  expect(applies).toHaveLength(1);
  await page.getByTestId("proposal-approve-btn").click();
  await expect(page.getByTestId("proposal-profit-value")).toContainText("₹600");
  expect(applies).toHaveLength(2);

  for (const neg of ["मत लिखो", "రాయి వద్దు", "don't save"]) {
    await page.getByTestId("cofounder-text-input").fill(neg);
    await page.getByTestId("cofounder-send-btn").click();
    await expect(page.getByTestId("cofounder-assistant-reply").last()).toContainText(
      /cancelled|nothing was saved/i,
    );
  }
  expect(applies.length).toBe(2); // The three cancellation turns did not write anything.
});

test("Telugu Read-Screen NEVER invokes English Windows browser voice; live server WAV plays cleanly", async ({
  page,
}) => {
  // Case A: Fallback + English-only Windows voices -> speechSynthesis.speak MUST be called 0 times
  await mockCoFounderApi(page, { language: "te", ttsFallback: true });
  await page.addInitScript(() => {
    (window as unknown as { __speakCalls: number }).__speakCalls = 0;
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        getVoices: () => [{ name: "Microsoft David - English (United States)", lang: "en-US" }],
        speak: () => {
          (window as unknown as { __speakCalls: number }).__speakCalls += 1;
        },
        cancel: () => {},
      },
    });
  });

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await signInOwner(page, "te");
  await confirmFounderContext(page);
  await page.getByTestId("starter-prompt-1").click();
  await expect(page.getByTestId("proposal-card-explore_business")).toHaveCount(0);
  await expect(page.getByTestId("cofounder-text-input")).not.toHaveValue("");
  await page.getByTestId("cofounder-send-btn").click();
  await expect(page.getByTestId("proposal-card-explore_business")).toBeVisible();
  await assertGate(page, "360x800/te/proposal-mushroom");

  await page.locator("article button[aria-pressed]").first().click();
  await expect(page.getByTestId("tts-fallback-notice")).toBeVisible();
  await expect(page.getByTestId("tts-fallback-notice")).toContainText("తెలుగు");
  const speakCalls = await page.evaluate(
    () => (window as unknown as { __speakCalls: number }).__speakCalls,
  );
  expect(speakCalls).toBe(0);

  // Case B: Live non-fallback Gemini WAV -> Audio.play() invoked and speechSynthesis NEVER called
  await page.unroute("**/v1/**");
  await mockCoFounderApi(page, { language: "te", ttsFallback: false });
  await page.addInitScript(() => {
    (window as unknown as { __audioPlays: number }).__audioPlays = 0;
    const origAudio = window.Audio;
    window.Audio = class MockAudio extends origAudio {
      override play() {
        (window as unknown as { __audioPlays: number }).__audioPlays += 1;
        setTimeout(() => this.dispatchEvent(new Event("ended")), 10);
        return Promise.resolve();
      }
    };
  });
  await page.goto("/");
  await signInOwner(page, "te");
  await confirmFounderContext(page);
  await page.getByTestId("starter-prompt-1").click();
  await expect(page.getByTestId("proposal-card-explore_business")).toHaveCount(0);
  await expect(page.getByTestId("cofounder-text-input")).not.toHaveValue("");
  await page.getByTestId("cofounder-send-btn").click();
  await expect(page.getByTestId("proposal-card-explore_business")).toBeVisible();
  await page.locator("article button[aria-pressed]").first().click();
  await expect.poll(() =>
    page.evaluate(() => (window as unknown as { __audioPlays: number }).__audioPlays),
  ).toBeGreaterThanOrEqual(1);
  await expect(page.getByTestId("tts-fallback-notice")).toHaveCount(0);
});

const FIELD_SCENARIOS = {
  te: {skill:"నాకు పుట్టగొడుగులు పెంచడం తెలుసు", sale:"నేను పుట్టగొడుగులు అమ్మి ₹120 తీసుకున్నాను"},
  hi: {skill:"मुझे मशरूम उगाना आता है", sale:"मैंने मशरूम बेचकर ₹120 लिए"},
  en: {skill:"I know how to grow mushrooms", sale:"I sold two packs of mushrooms for ₹120"},
} as const;

for (const lang of ["te","hi","en"] as const) {
  for (const viewport of [{width:360,height:800},{width:1440,height:900}]) {
    test(`v2 skill to first sale remains a draft: ${lang} ${viewport.width}x${viewport.height}`, async ({page}) => {
      const calls: string[] = [];
      const errors: string[] = [];
      page.on("request", r => { if (r.method() === "POST") calls.push(new URL(r.url()).pathname); });
      page.on("pageerror", e => errors.push(e.message));
      page.on("console", m => { if (m.type()==="error") errors.push(m.text()); });
      await mockCoFounderApi(page,{language:lang});
      await page.setViewportSize(viewport);
      await page.goto("/");
      await signInOwner(page, lang);
      await confirmFounderContext(page);
      const input=page.getByTestId("cofounder-text-input");
      await expect(page.locator("html")).toHaveAttribute("lang",lang);
      await input.fill(FIELD_SCENARIOS[lang].skill);
      await page.getByTestId("cofounder-send-btn").click();
      await expect(page.getByTestId("proposal-card-explore_business")).toBeVisible();
      await input.fill(FIELD_SCENARIOS[lang].sale);
      await page.getByTestId("cofounder-send-btn").click();
      await expect(page.getByTestId("proposal-card-record_money")).toBeVisible();
      await expect(page.getByTestId("proposal-card-record_money")).toContainText("120");
      expect(calls.filter(p=>p==="/v1/cofounder/stream")).toHaveLength(2);
      expect(calls.filter(p=>p.includes("/apply")||p.includes("/commit"))).toHaveLength(0);
      await assertGate(page,`${lang}/${viewport.width}/first-sale-preview`);
      await page.getByTestId("header-privacy-toggle").click();
      await expect(page.getByTestId("header-privacy-toggle")).toHaveAttribute("aria-pressed","true");
      expect(await page.locator("body").innerText()).not.toMatch(/₹\s*120\b/);
      expect(await page.locator("body").ariaSnapshot()).not.toMatch(/₹\s*120\b/);
      expect(calls.filter(p=>p.includes("/document-pdf"))).toHaveLength(0);
      expect(errors).toEqual([]);
    });
  }
}

test("v2 microphone denial preserves typed input and an operable upload",async ({page})=>{
  await mockCoFounderApi(page, {voiceConsent:true});
  await page.addInitScript(()=>{
    const state=window as unknown as {__denialCalls:number};
    state.__denialCalls=0;
    Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:()=>{state.__denialCalls++;return Promise.reject(new DOMException("Not allowed","NotAllowedError"));},configurable:true});
  });
  await page.goto("/");
  await signInOwner(page);
  await confirmFounderContext(page);
  // A signed-in consent grants voice access, but entering the workspace
  // must not open the native microphone.
  expect(await page.evaluate(()=>(window as unknown as {__denialCalls:number}).__denialCalls)).toBe(0);
  await page.getByTestId("cofounder-speak-btn").click();
  await expect.poll(()=>page.evaluate(()=>(window as unknown as {__denialCalls:number}).__denialCalls)).toBe(1);
  await expect(page.getByTestId("cofounder-text-input")).toBeEnabled();
  const upload=page.getByTestId("cofounder-upload-audio-btn");
  await expect(upload).toBeEnabled();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), upload.click()]);
  expect(await chooser.element().getAttribute("accept")).toContain("audio");
});

test("v3 locked device and direct QA URL never bypass adult owner sign-in",async ({page})=>{
  await mockCoFounderApi(page);
  const requests:string[]=[];
  page.on("request",req=>{if(new URL(req.url()).pathname.startsWith("/v1/")) requests.push(new URL(req.url()).pathname);});
  await page.goto("/qa");
  await expect(page.getByTestId("language-start-screen")).toBeVisible();
  expect(requests).toEqual([]);
  await signInOwner(page);
  await page.getByTestId("header-settings-btn").click();
  await page.getByTestId("privacy-toggle-lock").click();
  await expect(page.getByTestId("privacy-lock-banner")).toBeVisible();
  await expect(page.getByTestId("guest-unlock-btn")).toHaveCount(0);
  await expect(page.getByTestId("qa-inspector-view")).toHaveCount(0);
  await expect(page.getByTestId("cofounder-workspace")).toHaveCount(0);
  const before=requests.length;
  await page.goto("/qa");
  await expect(page.getByTestId("language-start-screen")).toBeVisible();
  await page.getByTestId("start-select-en").click();
  await page.getByTestId("audience-learning").click();
  await expect(page.getByTestId("offline-learning-practice")).toBeVisible();
  await expect(page.getByTestId("qa-inspector-view")).toHaveCount(0);
  expect(requests).toHaveLength(before);
});

for(const viewport of [{width:360,height:800},{width:1440,height:900}]){
 test(`daybook navigation with keyboard and responsive layouts (${viewport.width}px)`,async({page},testInfo)=>{
   await mockCoFounderApi(page,{language:"en"}); await page.setViewportSize(viewport); await page.goto("/");
   const welcome=page.getByTestId("language-start-screen");
   await expect(welcome.locator(".welcome-shell")).toBeVisible();
   for (const locale of ["te", "hi", "en"]) await expect(welcome.getByTestId(`start-select-${locale}`)).toBeVisible();
   await signInOwner(page, "en", true);
   const desktop=viewport.width>=1024;
   const businessNav=page.getByTestId(desktop?"desktop-nav-business":"nav-business");
   await businessNav.focus();await page.keyboard.press("Enter");
   const content=page.getByTestId("my-business-view").locator(".daybook-business-layout");
   await expect(content).toBeVisible();
   // Only synthetic test fixtures appear in this review artifact.
   await page.evaluate(() => document.fonts.ready);
   await page.screenshot({path:testInfo.outputPath("my-business.png"),animations:"disabled"});

   const tracks=(locator:typeof content)=>locator.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(/\s+/).filter(Boolean).length);
   expect(await tracks(content)).toBe(desktop?2:1);
   await page.getByTestId("biz-tab-ledger").focus();await page.keyboard.press("Enter");
   const open=page.getByTestId("open-money-safety");await open.focus();await page.keyboard.press("Enter");
   const modal=page.getByTestId("money-safety-modal");await expect(modal).toBeVisible();
   await expect(modal.locator(".daybook-entry-fields")).toBeVisible();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
   await page.keyboard.press("Tab");
   expect(await modal.evaluate(el=>el.contains(document.activeElement))).toBe(true);
   await page.keyboard.press("Escape");await expect(modal).toHaveCount(0);
   const prefs=page.getByTestId(desktop?"desktop-nav-preferences":"header-settings-btn");
   await prefs.focus();await page.keyboard.press("Enter");
   const settings=page.getByTestId("preferences-screen").locator(".daybook-settings-grid");
   await expect(settings).toBeVisible();expect(await tracks(settings)).toBe(desktop?2:1);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
 });
}

test("privacy removes pitch copying and cancels a pending PDF without delivering a file", async ({page})=>{
  await mockCoFounderApi(page,{language:"en"});
  await page.addInitScript(()=>{
    const state=window as unknown as {__fixtureCopies:string[]};
    state.__fixtureCopies=[];
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{
      writeText:(text:string)=>{state.__fixtureCopies.push(text);return Promise.resolve();}
    }});
  });
  const downloads:string[]=[]; page.on("download",d=>downloads.push(d.suggestedFilename()));
  let finish!:()=>void;
  const hold=new Promise<void>(resolve=>{finish=resolve;});
  let pdfRequests=0;
  await page.route("**/v1/cofounder/document-pdf",async route=>{
    pdfRequests++;
    await hold;
    await route.fulfill({status:200,contentType:"application/pdf",body:"%PDF-1.4 synthetic"}).catch(()=>{});
  });
  await page.goto("/");
  await signInOwner(page);
  await confirmFounderContext(page);
  const ask=async(text:string)=>{
    await page.getByTestId("cofounder-text-input").fill(text);
    await page.getByTestId("cofounder-send-btn").click();
  };
  await ask("sample pitch");
  const copy=page.getByRole("button",{name:"Copy WhatsApp pitch"});
  await copy.click();
  const copies=()=>page.evaluate(()=>(window as unknown as {__fixtureCopies:string[]}).__fixtureCopies);
  expect(await copies()).toEqual(["Tiffin for ₹437"]);
  await ask("sample document");
  const download=page.getByTestId("cofounder-download-pdf");
  await expect(download).toBeEnabled();
  try {
    await download.click(); await expect.poll(()=>pdfRequests).toBe(1);
    await page.getByTestId("header-privacy-toggle").click();
    await expect(download).toHaveCount(0);
    await expect(copy).toHaveCount(0);
    expect(await page.locator("body").innerText()).not.toContain("437");
    expect(await page.locator("body").ariaSnapshot()).not.toContain("437");
  } finally {finish();}
  await page.waitForLoadState("networkidle");
  expect(await copies()).toEqual(["Tiffin for ₹437"]);
  expect(pdfRequests).toBe(1);expect(downloads).toEqual([]);
});

test("v3 owner without voice consent makes no microphone request", async ({page}) => {
  await mockCoFounderApi(page,{voiceConsent:false});
  await page.addInitScript(()=>{
    const state=window as unknown as {__voiceAttempts:number};
    state.__voiceAttempts=0;
    Object.defineProperty(navigator.mediaDevices,"getUserMedia",{
      configurable:true, value:()=>{state.__voiceAttempts++;return Promise.reject(new DOMException("Fixture","NotAllowedError"));},
    });
  });
  await page.goto("/");
  await signInOwner(page);
  await confirmFounderContext(page);
  await page.getByTestId("cofounder-speak-btn").click();
  await expect(page.getByTestId("cofounder-text-input")).toBeEnabled();
  await expect(page.getByTestId("cofounder-upload-audio-btn")).toBeDisabled();
  expect(await page.evaluate(()=>(window as unknown as {__voiceAttempts:number}).__voiceAttempts)).toBe(0);
});

