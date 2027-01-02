import { uploadFixtureClip } from "./entry_audio";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function freshOwnerSignIn(page: Page, locale: "en" | "te" | "hi" = "en", returning=false) {
  if(returning){
    await expect(page.getByTestId("audience-gate")).toHaveAttribute("lang",locale);
    await expect(page.getByTestId("owner-route-hint")).toBeVisible();
    await expect(page.getByTestId("nav-business")).toHaveCount(0);
    await expect(page.getByTestId("entry-save-offline-btn")).toHaveCount(0);
    await page.getByTestId("legacy-owner-saved").click();
  }else{
    await page.getByTestId("start-select-" + locale).click();
    await expect(page.getByTestId("audience-gate")).toBeVisible();
    await page.getByTestId("audience-adult").click();
    await expect(page.getByTestId("nav-business")).toHaveCount(0);
    await expect(page.getByTestId("entry-save-offline-btn")).toHaveCount(0);
    await page.getByTestId("blueprint-owner-entry").click();
  }
  await expect(page.getByTestId("auth-screen")).toBeVisible();
  await expect(page.getByTestId("qa-inspector-view")).toHaveCount(0);
  await expect(page.getByTestId("nav-business")).toHaveCount(0);
  await page.getByTestId("auth-phone-input").fill("9000000001");
  await page.getByTestId("auth-password-input").fill("fixture-owner-password");
  await page.getByTestId("auth-submit-btn").click();
  await expect(page.getByTestId("auth-screen")).toHaveCount(0);
}

const RAW_ENUM_RE =
  /\b(applicable|not_applicable|udhaar_sale|bank_bc|stale_or_paused|owner_draw|missing_facts)\b/;

interface MockApiOptions {
  language?: "te" | "hi" | "en";
  hasPin?: boolean;
  qaEnabled?: boolean;
  isOffline?: () => boolean;
  onCommit?: (body: Record<string, unknown>) => void;
  onPreview?: (body: Record<string, unknown>) => void;
  onSyncBatch?: (body: Record<string, unknown>) => void;
  voiceTurnHandler?: (route: import("@playwright/test").Route) => Promise<void>;
}

async function setupMockApi(page: Page, opts: MockApiOptions = {}) {
  const lang = opts.language ?? "en";
  const bcp47 = lang === "te" ? "te-IN" : lang === "hi" ? "hi-IN" : "en-IN";
  let previewSeq = 0;

  await page.route("**/v1/**", async (route) => {
    if (opts.isOffline?.()) {
      return route.abort("internetdisconnected");
    }
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;

    if (path === "/v1/config/bootstrap") {
      return route.fulfill({
        status: 200,
        json: {
          app_env: "development",
          qa_enabled: Boolean(opts.qaEnabled),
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
          arena_catalog: {
            asr: [{ id: "mock", label: "Mock ASR" }],
            llm: [{ id: "mock", label: "Mock LLM" }],
            tts: [{ id: "mock", label: "Mock TTS" }],
            vlm: [{ id: "mock", label: "Mock VLM" }],
          },
          active_models: { asr: "mock", llm: "mock", tts: "mock", vlm: "mock" },
        },
      });
    }

    if (path === "/v1/auth/login" && req.method() === "POST") {
      expect(req.postDataJSON()).toEqual({ phone: "9000000001", password: "fixture-owner-password" });
      return route.fulfill({ status: 200, json: { access_token: "tok_m4", token_type: "bearer",
        founder_id: "founder_m4", display_name: "Lakshmi", preferred_language: bcp47, practice_mode_enabled: false } });
    }
    if (path === "/v1/auth/me") {
      return route.fulfill({
        status: 200,
        json: {
          id: "founder_m4",
          phone_e164: "+919000000001",
          display_name: "Lakshmi",
          preferred_language: bcp47,
          has_pin: opts.hasPin ?? true,
          inactivity_timeout_sec: 300,
        },
      });
    }

    if (path === "/v1/auth/pin/verify" || path === "/v1/auth/unlock-pin") {
      const body = req.postDataJSON() as { pin?: string };
      if (body.pin === "2468") {
        return route.fulfill({
          status: 200,
          json: {
            verified: true,
            unlocked: true,
            attempts_remaining: 5,
            locked_out: false,
            locked_until: null,
          },
        });
      }
      return route.fulfill({
        status: 403,
        json: {
          error: {
            code: "INVALID_PIN",
            message_en: "Wrong PIN",
            message_te: "తప్పు PIN",
            message_hi: "गलत पिन",
          },
        },
      });
    }

    if (path === "/v1/auth/preferences") {
      return route.fulfill({ status: 200, json: { updated: true } });
    }

    if (path === "/v1/context/business-profile") {
      return route.fulfill({
        status: 200,
        json: {
          business_category: "food",
          entry_mode: "already_running",
          unit_label: "meal",
          offering_name: "Tiffin",
          daily_hours: "4",
          skills: ["tiffins"],
          equipment: ["gas_stove"],
          status: "confirmed",
          economic_archetype: "make_to_order",
          offer_card_type: "menu",
          requires_fssai: true,
          version: 1,
        },
      });
    }

    if (path === "/v1/context/capital-firewall") {
      return route.fulfill({
        status: 200,
        json: {
          total_savings_inr: "10000.00",
          household_reserve_inr: "6000.00",
          business_limit_inr: "4000.00",
          spent_so_far_inr: "0.00",
          remaining_limit_inr: "4000.00",
          exceeds_business_limit: false,
        },
      });
    }

    if (path === "/v1/consents") {
      if (req.method() === "POST") {
        return route.fulfill({
          status: 200,
          json: {
            id: "consent_1",
            purpose: "document_processing",
            status: "granted",
            policy_version: "2025-11-13",
            created_at: new Date().toISOString(),
          },
        });
      }
      return route.fulfill({
        status: 200,
        json: {
          consents: [
            {
              id: "c_doc",
              purpose: "document_processing",
              status: "granted",
              policy_version: "2025-11-13",
              created_at: new Date().toISOString(),
            },
            {
              id: "c_voice",
              purpose: "voice_transcription",
              status: "granted",
              policy_version: "2025-11-13",
              created_at: new Date().toISOString(),
            },
          ],
        },
      });
    }

    if(path==="/v1/context/business-profile/reviewed-basis")return route.fulfill({status:200,json:{profile_basis:{profile_id:"00000000-0000-0000-0000-000000000091",version:3},unit_label:"meal",business_category:"food",economic_archetype:"make_to_order"}});
    if (path === "/v1/finance/what-if") {
      return route.fulfill({
        status: 200,
        json: {
          scenario_id: "scen_1",
          revenue_inr: "1000.00",
          total_operating_cost_inr: "700.00",
          effective_unit_ingredient_cost_inr: "70.00",
          actual_profit_inr: "300.00",
          cash_on_hand_inr: "350.00",
          hourly_earnings_inr: "75.00",
          shocked_plus_20_profit_inr: "160.00",
          zero_hour_guard_triggered: false,
          working_capital_needed_inr: "700.00",
          working_capital_turnover: null,
          explanation_te: "ఈరోజు నికర లాభం ₹300.",
          explanation_hi: "आज का शुद्ध लाभ ₹300 है।",
          explanation_en: "Today's real profit is ₹300.",
          teach_back_prompt_te: "అడ్వాన్స్ లాభమా?",
          teach_back_prompt_hi: "क्या एडवांस मुनाफा है?",
          teach_back_prompt_en: "Is customer advance profit?",
        },
      });
    }

    if (path === "/v1/finance/scenarios") {
      return route.fulfill({ status: 200, json: [] });
    }

    if (path === "/v1/ops/udhaar") {
      return route.fulfill({
        status: 200,
        json: {
          total_outstanding_inr: "300.00",
          entries: [
            {
              transaction_id: "ud_1",
              counterparty_label: "Raju Garu",
              amount_inr: "300.00",
              settled_inr: "0.00",
              remaining_inr: "300.00",
              created_at: new Date().toISOString(),
            },
          ],
        },
      });
    }

    if (path === "/v1/ops/orders" || path === "/v1/ops/inventory" || path === "/v1/ops/daily-actions") {
      return route.fulfill({ status: 200, json: [] });
    }

    if (path === "/v1/policy/screen-all") {
      return route.fulfill({
        status: 200,
        json: {
          business_category: "food",
          evaluated_as_of: "2026-06-01",
          pmegp_paused_alert: true,
          items: [
            {
              evaluation: {
                rule_code: "FSSAI_REG_2026",
                scheme_name: "FSSAI Basic Registration",
                outcome: "applicable",
                matched_tier: "Basic Registration",
                reason_te: "చిన్న ఆహార వ్యాపారానికి ప్రాథమిక నమోదు అవసరం.",
                reason_hi: "छोटे खाने के काम के लिए बुनियादी रजिस्ट्रेशन ज़रूरी है।",
                reason_en: "Basic registration applies to small home food businesses.",
                missing_facts: [],
                citations: ["FSSAI 2026"],
              },
              cited_explanation_te: "చిన్న ఆహార వ్యాపారానికి ప్రాథమిక నమోదు అవసరం.",
              cited_explanation_hi: "छोटे खाने के काम के लिए बुनियादी रजिस्ट्रेशन ज़रूरी है।",
              cited_explanation_en: "Basic registration applies to small home food businesses.",
              citations: ["FSSAI 2026"],
            },
          ],
        },
      });
    }

    if (path === "/v1/connect/resources") {
      return route.fulfill({
        status: 200,
        json: [
          {
            id: "res_1",
            category: "bank_bc",
            name: "Hyderabad Bank Mitra Desk",
            district: "Hyderabad",
            state: "Telangana",
            contact_channel: "Visit local CSC",
            address_or_portal: "https://example.org",
            verified_at: new Date().toISOString(),
            verified_by: "QA2",
            is_active: true,
          },
        ],
      });
    }

    if (path === "/v1/connect/referrals" || path === "/v1/documents") {
      return route.fulfill({ status: 200, json: [] });
    }

    if (path === "/v1/compiler/voice-turn" && opts.voiceTurnHandler) {
      return opts.voiceTurnHandler(route);
    }

    if (path === "/v1/compiler/tts") {
      return route.fulfill({
        status: 200,
        json: {
          audio_base64: "",
          mime_type: "audio/wav",
          language_code: bcp47,
          char_count: 10,
          provider: "mock",
          slow_mode: false,
          fallback_to_browser: true,
        },
      });
    }

    if (path === "/v1/compiler/preview") {
      previewSeq += 1;
      const body = req.postDataJSON() as Record<string, unknown>;
      opts.onPreview?.(body);
      const hashChar = String(previewSeq % 9 || 1);
      return route.fulfill({
        status: 200,
        json: {
          action_id: body.action_id,
          action_type: body.action_type,
          amount_inr: String(body.amount_inr),
          expected_record_version: body.expected_record_version,
          items: body.items ?? [],
          preview_hash: hashChar.repeat(64),
          expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
          practice_mode: false,
          capital_reserve_warning: false,
          over_limit_by_inr: "0.00",
          blocks_recording: false,
          readback_te: `₹${body.amount_inr}`,
          readback_en: `₹${body.amount_inr}`,
          readback_hi: `₹${body.amount_inr}`,
        },
      });
    }

    if (path === "/v1/compiler/commit") {
      const body = req.postDataJSON() as Record<string, unknown>;
      opts.onCommit?.(body);
      return route.fulfill({
        status: 200,
        json: {
          committed: true,
          deduplicated: false,
          practice_mode: false,
          transaction_id: "txn-m4-commit",
          operation_id: body.operation_id,
          amount_inr: String(body.amount_inr),
          capital_reserve_warning: false,
          over_limit_by_inr: "0.00",
          blocks_recording: false,
          receipt_te: "సేవ్ అయింది",
          receipt_hi: "सेव हुआ",
          receipt_en: "Saved",
        },
      });
    }

    if (path === "/v1/sync/batch") {
      const body = req.postDataJSON() as {
        operations: Array<{ operation_id: string; preview_hash: string; payload: { amount_inr?: string } }>;
      };
      opts.onSyncBatch?.(body as unknown as Record<string, unknown>);
      return route.fulfill({
        status: 200,
        json: {
          batch_rolled_back: false,
          results: body.operations.map((op) => ({
            operation_id: op.operation_id,
            status: op.preview_hash === "0".repeat(64) ? "rejected" : "committed",
            reason: op.preview_hash === "0".repeat(64) ? "invalid_preview_hash" : null,
          })),
        },
      });
    }

    if (path.startsWith("/v1/compiler/operations/")) {
      const opId = decodeURIComponent(path.split("/").pop() ?? "");
      return route.fulfill({
        status: 200,
        json: {
          operation_id: opId,
          transaction_id: "txn-offline-250",
          action_type: "expense",
          amount_inr: "250.00",
          note: "Vegetables",
          status: "committed",
          reversal_txn_id: null,
        },
      });
    }

    if (path === "/v1/qa/preflight") {
      return route.fulfill({
        status: 200,
        json: {
          checked_at: new Date().toISOString(),
          app_env: "development",
          overall_ok: true,
          checks: [
            { key: "database", label: "Database & Seeded Personas", ok: true, detail: "3/3 personas", meta: {} },
            { key: "gemini_models", label: "Gemini v1beta Model Slots", ok: true, detail: "Key present", meta: { gemini_key_present: true } },
            { key: "policy_corpus", label: "Policy Corpus & Rules Sanity", ok: true, detail: "GST ₹20L OK", meta: {} },
            { key: "tts_cache", label: "TTS Cache & Browser Fallback", ok: true, detail: "TTS_MODEL=gemini:gemini-2.5-flash-preview-tts (LIVE GEMINI) · LRU ready", meta: { tts_mode: "live_gemini", tts_model: "gemini:gemini-2.5-flash-preview-tts" } },
          ],
        },
      });
    }

    if (path === "/v1/qa/traces") {
      return route.fulfill({ status: 200, json: [] });
    }

    if (path === "/v1/qa/reset-persona") {
      return route.fulfill({
        status: 200,
        json: {
          persona: "lakshmi",
          founder_id: "founder_m4",
          display_name: "Lakshmi (Home Food)",
          phone: "9000000001",
          business_category: "food",
          economic_archetype: "make_to_order",
          entry_mode: "start_new",
          preferred_language: "te-IN",
          access_token: "tok_reset_lakshmi",
        },
      });
    }

    return route.fulfill({ status: 200, json: [] });
  });
}

async function assertCivicAccessibilityGate(page: Page, contextLabel: string) {
  await page.evaluate(() => document.fonts.ready);

  // 1. Zero horizontal overflow
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, `${contextLabel}: horizontal overflow`).toBeLessThanOrEqual(1);

  // 2. Zero raw English enum strings leaked to DOM
  const bodyText = await page.locator("body").innerText();
  const enumMatch = bodyText.match(RAW_ENUM_RE);
  expect(enumMatch, `${contextLabel}: leaked raw enum token`).toBeNull();

  // 3. Every visible interactive control >= 48×48px (0.5px subpixel tolerance)
  const smallControls = await page.evaluate(() => {
    const selector =
      'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="switch"], [role="checkbox"], [role="tab"]';
    const els = Array.from(document.querySelectorAll<HTMLElement>(selector));
    const offenders: Array<{ tag: string; text: string; testId: string; w: number; h: number }> = [];
    for (const el of els) {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (el.closest("[aria-hidden='true']")) continue;
      if (rect.width < 47.5 || rect.height < 47.5) {
        offenders.push({
          tag: el.tagName.toLowerCase(),
          text: (el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 40),
          testId: el.getAttribute("data-testid") || "",
          w: Math.round(rect.width * 10) / 10,
          h: Math.round(rect.height * 10) / 10,
        });
      }
    }
    return offenders;
  });
  expect(smallControls, `${contextLabel}: controls smaller than 48x48px`).toEqual([]);

  // 4. @axe-core/playwright WCAG 2.0/2.1 AA — 0 serious or critical violations
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  const severe = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(
    severe.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
    })),
    `${contextLabel}: serious/critical axe-core violations`,
  ).toEqual([]);
}

const MATRIX = [
  { width: 360, height: 800, label: "360x800", theme: "light", lang: "te" },
  { width: 360, height: 800, label: "360x800", theme: "dark", lang: "hi" },
  { width: 360, height: 800, label: "360x800", theme: "high-contrast", lang: "en" },
  { width: 1440, height: 900, label: "1440x900", theme: "light", lang: "en" },
  { width: 1440, height: 900, label: "1440x900", theme: "dark", lang: "te" },
  { width: 1440, height: 900, label: "1440x900", theme: "high-contrast", lang: "hi" },
] as const;

for (const cfg of MATRIX) {
  test(`Civic A11y & Layout Gate: ${cfg.label} / ${cfg.theme} / ${cfg.lang}`, async ({ page }) => {
    await setupMockApi(page, { language: cfg.lang });
    await page.setViewportSize({ width: cfg.width, height: cfg.height });
    await page.goto("/");
    await freshOwnerSignIn(page, cfg.lang);
    await expect(page.getByTestId("cofounder-workspace")).toBeVisible();
    const isDesktop = cfg.width >= 1024;
    await page.getByTestId(isDesktop ? "desktop-nav-preferences" : "header-settings-btn").click();
    await page.getByTestId("theme-" + cfg.theme).click();
    await page.getByTestId(isDesktop ? "desktop-nav-home" : "nav-cofounder").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", cfg.theme);
    await expect(page.locator("html")).toHaveAttribute("lang", cfg.lang);

    // 1. Co-Founder Home
    await assertCivicAccessibilityGate(page, `${cfg.label}/${cfg.theme}/${cfg.lang}/home`);

    // 2. My Business (Plan + Ledger + Profit + Schemes)
    if (isDesktop) {
      await page.getByTestId("desktop-nav-business").click();
    } else {
      await page.getByTestId("nav-business").click();
    }
    await expect(page.getByTestId("my-business-view")).toBeVisible();
    await assertCivicAccessibilityGate(page, `${cfg.label}/${cfg.theme}/${cfg.lang}/business-plan`);

    await page.getByTestId("biz-tab-ledger").click();
    await expect(page.getByTestId("f04-flow")).toBeVisible();
    await assertCivicAccessibilityGate(page, `${cfg.label}/${cfg.theme}/${cfg.lang}/f04`);

    await page.getByTestId("biz-tab-profit").click();
    await expect(page.getByTestId("f03-flow")).toBeVisible();
    await assertCivicAccessibilityGate(page, `${cfg.label}/${cfg.theme}/${cfg.lang}/f03`);

    await page.getByTestId("biz-tab-schemes").click();
    await expect(page.getByTestId("f05-flow")).toBeVisible();
    await assertCivicAccessibilityGate(page, `${cfg.label}/${cfg.theme}/${cfg.lang}/f05`);

    // 3. Read a Bill
    if (isDesktop) {
      await page.getByTestId("desktop-nav-bill").click();
    } else {
      await page.getByTestId("nav-bill").click();
    }
    await expect(page.getByTestId("read-bill-view")).toBeVisible();
    await assertCivicAccessibilityGate(page, `${cfg.label}/${cfg.theme}/${cfg.lang}/bill`);

    // 4. Settings (preferences)
    if (isDesktop) {
      await page.getByTestId("desktop-nav-preferences").click();
    } else {
      await page.getByTestId("header-settings-btn").click();
    }
    await expect(page.getByTestId("preferences-screen")).toBeVisible();
    await assertCivicAccessibilityGate(page, `${cfg.label}/${cfg.theme}/${cfg.lang}/preferences`);
  });
}

test("Optional Rules and help checkboxes have real 48px targets, labeled keyboard consent and reversible links", async ({ page }) => {
  test.setTimeout(60_000);
  await setupMockApi(page, { language: "en" });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await freshOwnerSignIn(page);
  const q = (id: string) => page.getByTestId(id);
  await q("nav-business").click();
  await q("biz-tab-schemes").click();
  await expect(q("f05-flow")).toBeVisible();
  const check = async (id: string, link: string) => {
    const control = q(id);
    await expect(control).toBeVisible();
    await expect(control).toHaveRole("checkbox");
    await expect(control).toHaveAccessibleName(/\S/u);
    await expect(control).not.toBeChecked();
    await expect(q(link)).toHaveCount(0);
    const box = await control.boundingBox();
    expect(box, id).not.toBeNull();
    expect(box!.width, id + " width").toBeGreaterThanOrEqual(47.5);
    expect(box!.height, id + " height").toBeGreaterThanOrEqual(47.5);
    await control.focus();
    await expect(control).toBeFocused();
    await control.press("Space");
    await expect(control).toBeChecked();
    await expect(q(link)).toBeVisible();
    await control.press("Space");
    await expect(control).not.toBeChecked();
    await expect(q(link)).toHaveCount(0);
  };
  await check("regional-food-choice", "regional-food-link");
  await q("official-source-topic-street").click();
  await check("official-source-street-borrowing", "official-source-link-svanidhi");
  await q("regional-public-area").selectOption("hyd");
  await q("regional-public-confirm").click();
  await check("regional-hyd-inquiry-choice", "regional-hyd-inquiry-link");
  await q("regional-public-area").selectOption("knl-city");
  await q("regional-public-confirm").click();
  await check("regional-kurnool-choice", "regional-kurnool-link");
  await q("regional-public-area").selectOption("mkp");
  await q("regional-public-confirm").click();
  await check("regional-mepma-choice", "regional-mepma-link");
  await expect(q("regional-food-choice")).not.toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("Dual-profile voice-to-field, 1-tap Undo, negation safety, and non-overlapping 360px dock", async ({
  page,
}) => {
  let commitCount = 0;
  let voiceCalls = 0;
  const voiceQueue = [
    {
      transcript: "amount 150",
      intent: "edit_fields",
      status: "ready",
      drafts: [],
      field_updates: { amount_inr: "150" },
      clarification_text: null,
      spoken_confirmation: "Updated price to ₹150",
      language_code: "en-IN",
      provider: "mock-e2e",
    },
    {
      transcript: "मत लिखो",
      intent: "cancel",
      status: "cancel",
      drafts: [],
      field_updates: {},
      clarification_text: null,
      spoken_confirmation: "रद्द कर दिया गया। कुछ भी सेव नहीं हुआ।",
      language_code: "hi-IN",
      provider: "mock-e2e",
    },
    {
      transcript: "రాయి వద్దు",
      intent: "cancel",
      status: "cancel",
      drafts: [],
      field_updates: {},
      clarification_text: null,
      spoken_confirmation: "రద్దు చేయబడింది. ఏదీ సేవ్ కాలేదు.",
      language_code: "te-IN",
      provider: "mock-e2e",
    },
    {
      transcript: "don't save",
      intent: "cancel",
      status: "cancel",
      drafts: [],
      field_updates: {},
      clarification_text: null,
      spoken_confirmation: "Cancelled. Nothing was saved.",
      language_code: "en-IN",
      provider: "mock-e2e",
    },
  ];

  await setupMockApi(page, {
    language: "en",
    onCommit: () => {
      commitCount += 1;
    },
    voiceTurnHandler: async (route) => {
      voiceCalls++;
      const next = voiceQueue.shift() ?? voiceQueue[voiceQueue.length - 1];
      return route.fulfill({ status: 200, json: next });
    },
  });

  await page.addInitScript(() => {
    const qa=window as unknown as {__entryMicCalls:number};
    qa.__entryMicCalls=0;
    Object.defineProperty(navigator.mediaDevices,"getUserMedia",{
      configurable:true,value:()=>{ qa.__entryMicCalls++; return Promise.reject(new DOMException("Denied","NotAllowedError")); }
    });
  });

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await freshOwnerSignIn(page);

  // Business Speak must remain Co-Founder; entry dictation is deliberately scoped to the Entry Sheet.
  await page.getByTestId("nav-business").click();
  await page.getByTestId("biz-tab-profit").click();
  await expect(page.getByTestId("f03-flow")).toBeVisible();
  await expect(page.getByTestId("f03-open-example")).toBeVisible();
  await page.getByTestId("f03-use-recorded-unit").click();
  await page.getByTestId("f03-unit-price").fill("120");
  await page.getByTestId("f03-unit-units").fill("12");
  await expect(page.getByTestId("f03-unit-price")).toHaveValue("120");
  await expect(page.getByTestId("f03-actual-profit")).toHaveCount(0);
  await expect(page.getByTestId("f03-save-scenario-btn")).toHaveCount(0);
  await page.getByTestId("personal-context-open").click();
  await page.getByTestId("personal-context-state").selectOption("Andhra Pradesh");
  await page.getByTestId("personal-context-hours").fill("3");
  await page.getByTestId("personal-context-confirm").click();
  await page.getByTestId("nav-speak").click();
  await expect(page.getByTestId("voice-dock")).toHaveCount(0);
  // That explicit Co-Founder Speak gesture legitimately reaches the OS. Establish its
  // result before opening Ledger; no part of the entire clip-only Entry flow may ask again.
  const micCalls=()=>page.evaluate(()=>(window as unknown as {__entryMicCalls:number}).__entryMicCalls);
  await expect.poll(micCalls).toBe(1);
  const beforeEntry=await micCalls();
  await page.getByTestId("biz-tab-ledger").click();
  await page.getByTestId("open-money-safety").click();
  await page.getByTestId("entry-item-input").fill("Milk");
  await page.getByTestId("entry-amount-input").fill("180");
  const openVoice=page.getByTestId("entry-voice-open");
  await openVoice.click();
  await expect(page.getByTestId("voice-permission-explainer")).toBeVisible();
  await page.getByTestId("voice-permission-cancel").click();
  await expect(page.getByTestId("voice-dock")).toHaveCount(0);
  expect(voiceCalls).toBe(0);
  await openVoice.click();
  const [chooser]=await Promise.all([
    page.waitForEvent("filechooser"),page.getByTestId("voice-consent-upload").click(),
  ]);
  expect(voiceCalls).toBe(0);
  await chooser.setFiles({name:"amount.wav",mimeType:"audio/wav",buffer:Buffer.from("RIFF0000WAVE")});
  await expect(page.getByTestId("entry-amount-input")).toHaveValue("150");
  await page.getByTestId("undo-voice-field-amountInr").click();
  await expect(page.getByTestId("entry-amount-input")).toHaveValue("180");
  const modalBox = await page.getByTestId("money-safety-modal").boundingBox();
  const dockBox = await page.getByTestId("voice-dock").boundingBox();
  expect(modalBox).not.toBeNull();
  expect(dockBox).not.toBeNull();
  expect(modalBox!.y + modalBox!.height).toBeLessThanOrEqual(dockBox!.y + 2);

  for (const label of ["hi_cancel", "te_cancel", "en_cancel"]) {
    await uploadFixtureClip(page,`${label}.wav`);
    await expect.poll(()=>voiceCalls).toBe(1+["hi_cancel","te_cancel","en_cancel"].indexOf(label)+1);
    await expect(page.getByTestId("entry-receipt")).toHaveCount(0);
  }
  expect(await micCalls()).toBe(beforeEntry);
  expect(commitCount).toBe(0);
});

test("Shared-phone PIN lock and fresh owner authentication on reload, hideAmounts, and exact offline preview recovery", async ({
  page,
  context,
}) => {
  const previewCalls: Array<Record<string, unknown>> = [];
  const syncBatches: Array<{ operations: Array<{ preview_hash: string }> }> = [];
  let simulatedOffline = false;

  await setupMockApi(page, {
    language: "en",
    hasPin: true,
    isOffline: () => simulatedOffline,
    onPreview: (b) => previewCalls.push(b),
    onSyncBatch: (b) =>
      syncBatches.push(b as unknown as { operations: Array<{ preview_hash: string }> }),
  });

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await freshOwnerSignIn(page);
  await expect(page.getByTestId("cofounder-workspace")).toBeVisible();

  // 1. Lock the authenticated session. Only its PIN gate can unlock this visit.
  await page.getByTestId("header-settings-btn").click();
  await page.getByTestId("privacy-toggle-lock").click();
  await expect(page.getByTestId("privacy-lock-banner")).toBeVisible();
  await expect(page.getByTestId("lang-pill")).toHaveCount(0);
  await expect(page.getByTestId("header-privacy-toggle")).toHaveCount(0);
  await expect(page.getByTestId("bottom-nav")).toHaveCount(0);
  await expect(page.getByTestId("money-safety-modal")).toHaveCount(0);

  // Unlock the same visit with the owner PIN, then lock again and reload.
  await page.getByTestId("pin-unlock-input").fill("2468");
  await page.getByTestId("pin-unlock-submit").click();
  await expect(page.getByTestId("preferences-screen")).toBeVisible();
  await page.getByTestId("privacy-toggle-lock").click();
  await expect(page.getByTestId("privacy-lock-banner")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("language-start-screen")).toBeVisible();
  await expect(page.getByTestId("nav-business")).toHaveCount(0);
  await expect(page.getByTestId("entry-save-offline-btn")).toHaveCount(0);
  await expect(page.getByTestId("money-safety-modal")).toHaveCount(0);
  // A prior owner token/lock cannot activate adult/account views in a fresh visit.
  await freshOwnerSignIn(page);
  await page.getByTestId("nav-business").click();
  await expect(page.getByTestId("home-money-summary")).toBeVisible();

  // The private summary masks amounts; detailed money panels are removed, not merely styled away.
  await page.getByTestId("header-privacy-toggle").click();
  await expect(page.getByTestId("home-business-budget")).toContainText("••••");
  for (const [tab,flow] of [["profit","f03-flow"],["ledger","f04-flow"]]) {
    await page.getByTestId("biz-tab-"+tab).click();
    await expect(page.getByTestId(flow)).toHaveCount(0);
    expect(await page.getByRole("tabpanel").ariaSnapshot()).not.toContain("₹300");
  }
  // Disable hideAmounts for offline recovery test
  await page.getByTestId("header-privacy-toggle").click();

  // 3. Real offline toggle -> queue entry -> reload -> go online -> sync refreshes placeholder hash
  const previewCountBeforeOffline = previewCalls.length;
  simulatedOffline = true;
  await context.setOffline(true);
  await page.getByTestId("open-money-safety").click();
  await page.getByTestId("entry-item-input").fill("Vegetables");
  await page.getByTestId("entry-amount-input").fill("250");
  await page.getByTestId("entry-save-offline-btn").click();
  await page.getByTestId("entry-cancel-btn").click();
  await expect(page.getByTestId("sync-pending-section")).toBeVisible();

  simulatedOffline = false;
  await context.setOffline(false);
  // Browser `online` event auto-flushes pending queue & refreshes placeholder preview hash
  // Hardened containment removes the pending row after exact ACK without forging a synthetic receipt.
  await expect(page.getByTestId("sync-pending-section")).toHaveCount(0);
  await expect.poll(() => previewCalls.length).toBeGreaterThan(previewCountBeforeOffline);
  await expect.poll(() => syncBatches.length).toBeGreaterThanOrEqual(1);
  expect(syncBatches[0]!.operations[0]!.preview_hash).not.toBe("0".repeat(64));
  expect(syncBatches[0]!.operations[0]!.preview_hash).toHaveLength(64);
  // Reload requires audience selection and explicit sign-in, then recheck the same owner queue.
  await page.reload();
  await expect(page.getByTestId("audience-gate")).toHaveAttribute("lang","en");
  await expect(page.getByTestId("language-start-screen")).toHaveCount(0);
  await expect(page.getByTestId("auth-screen")).toHaveCount(0);
  await expect(page.getByTestId("nav-business")).toHaveCount(0);
  await expect(page.getByTestId("sync-pending-section")).toHaveCount(0);
  await freshOwnerSignIn(page,"en",true);
  await page.getByTestId("nav-business").click();
  await page.getByTestId("biz-tab-ledger").click();
  await expect(page.getByTestId("f04-flow")).toBeVisible();
  await expect(page.getByTestId("sync-pending-section")).toHaveCount(0);
  await expect(page.getByTestId("sync-last-receipt")).toHaveCount(0);
});

test("/qa Demo Health Preflight card renders checks and resets demo state", async ({ page }) => {
  await setupMockApi(page, { qaEnabled: true, language: "en" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/qa");
  await expect(page.getByTestId("language-start-screen")).toBeVisible();
  await expect(page.getByTestId("qa-inspector-view")).toHaveCount(0);
  await freshOwnerSignIn(page);

  await expect(page.getByTestId("qa-preflight-card")).toBeVisible();
  await expect(page.getByTestId("qa-preflight-overall")).toContainText("READY");
  for (const key of ["database", "gemini_models", "policy_corpus", "tts_cache"]) {
    await expect(page.getByTestId(`qa-preflight-item-${key}`)).toBeVisible();
  }
  await expect(page.getByTestId("qa-tts-mode-badge")).toContainText("LIVE GEMINI TTS");

  await page.getByTestId("qa-run-preflight-btn").click();
  await expect(page.getByTestId("qa-preflight-overall")).toContainText("READY");

  await page.getByTestId("qa-reset-demo-state-btn").click();
  await expect(page.getByTestId("qa-status-banner")).toContainText(/Demo state reset/i);
});
