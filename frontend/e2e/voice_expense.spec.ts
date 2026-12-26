import { uploadFixtureClip } from "./entry_audio";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });
const FIXTURE_LOGIN = { phone: "0000000000", password: "SyntheticQAOnly123!" };

test.describe("M5 Unified Voice Dock (Telugu & Hindi, ₹150 -> ₹120 & Privacy Masking)", () => {
  test("explains mic permission before getUserMedia, completes Telugu & Hindi voice flows, and suppresses masked TTS", async ({
    page,
  }) => {
    const asrQueue = [
      "పాలు నూట యాభై",
      "కాదు, నూట ఇరవై",
      "అవును, రాయి",
      "दूध डेढ़ सौ",
      "नहीं, एक सौ बीस",
      "हाँ, लिखो",
    ];
    const ttsTexts: string[] = [];
    let commitCount = 0;
    let loginCount = 0;
    let ownerRequested = false;
    const prematureRequests: string[] = [];
    const unexpectedRequests: string[] = [];

    // Retain mock-only transport and never run a real provider or service.
    await page.route("**/*", async route => {
      if (new URL(route.request().url()).origin === "http://127.0.0.1:4173") return route.continue();
      unexpectedRequests.push(route.request().url());
      return route.abort("blockedbyclient");
    });
    await page.route("**/v1/**", async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      if (!ownerRequested || (!loginCount && path !== "/v1/config/bootstrap" && path !== "/v1/auth/login")) {
        prematureRequests.push(path);
      }

      if (path === "/v1/config/bootstrap") {
        return route.fulfill({ status: 200, json: { app_env: "test", qa_enabled: false, slices: {} } });
      }
      if (path === "/v1/auth/login" && route.request().method() === "POST") {
        expect(route.request().postDataJSON()).toEqual(FIXTURE_LOGIN);
        loginCount += 1;
        return route.fulfill({ status: 200, json: {
          access_token: "tok_voice", token_type: "bearer",
          founder_id: "founder_voice", display_name: "Lakshmi",
          preferred_language: "te-IN", practice_mode_enabled: false,
        } });
      }
      if (path === "/v1/auth/me") {
        return route.fulfill({
          status: 200,
          json: {
            id: "founder_voice",
            phone_e164: "+919000000001",
            display_name: "Lakshmi",
            preferred_language: "te-IN",
            has_pin: false,
            inactivity_timeout_sec: 300,
          },
        });
      }
      if (path === "/v1/context/business-profile") {
        return route.fulfill({
          status: 200,
          json: {
            business_category: "food",
            entry_mode: "start_new",
            unit_label: "meal",
            offering_name: "Tiffin",
            daily_hours: "4",
            skills: ["tiffins"],
            equipment: [],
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
        return route.fulfill({ status: 200, json: { consents: [{purpose:"voice_transcription",status:"granted",policy_version:"test"}] } });
      }
      if (path === "/v1/compiler/voice-turn") {
        return route.fulfill({ status: 501, json: { error: { code: "NOT_MOCKED" } } });
      }
      if (path === "/v1/compiler/transcribe-audio") {
        const expectedLanguage = asrQueue.length > 3 ? "te-IN" : "hi-IN";
        expect(route.request().postDataBuffer()?.toString("utf8")).toContain(`name="language_hint"\r\n\r\n${expectedLanguage}`);
        const transcript = asrQueue.shift() ?? "stop";
        return route.fulfill({
          status: 200,
          json: {
            transcript,
            confidence: 0.96,
            language_code: expectedLanguage,
            detected_numbers: [],
            requires_readback_confirmation: false,
            fallback_required: false,
            fallback_mode: "none",
            provider: "gemini-mock-e2e",
            message_te: "ok",
            message_en: "ok",
            message_hi: "ok",
          },
        });
      }
      if (path === "/v1/compiler/tts") {
        const body = route.request().postDataJSON() as { text?: string; language_code?: string };
        ttsTexts.push(body.text ?? "");
        return route.fulfill({
          status: 200,
          json: {
            audio_base64: "",
            mime_type: "audio/wav",
            language_code: body.language_code,
            char_count: (body.text ?? "").length,
            provider: "gemini-mock-e2e",
            slow_mode: true,
          },
        });
      }
      if (path === "/v1/compiler/preview") {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        return route.fulfill({
          status: 200,
          json: {
            action_id: body.action_id,
            action_type: body.action_type,
            amount_inr: String(body.amount_inr),
            expected_record_version: body.expected_record_version,
            items: body.items ?? [],
            preview_hash: "b".repeat(64),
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
        commitCount += 1;
        const body = route.request().postDataJSON() as Record<string, unknown>;
        return route.fulfill({
          status: 200,
          json: {
            committed: true,
            deduplicated: false,
            practice_mode: false,
            transaction_id: `txn-voice-${commitCount}`,
            operation_id: body.operation_id,
            amount_inr: String(body.amount_inr),
            capital_reserve_warning: false,
            over_limit_by_inr: "0.00",
            blocks_recording: false,
            receipt_te: "సేవ్ అయింది",
            receipt_en: "Saved",
            receipt_hi: "सेव हुआ",
          },
        });
      }
      return route.fulfill({ status: 200, json: [] });
    });

    // Stub getUserMedia + MediaRecorder deterministically and record whether permission was requested
    await page.addInitScript(() => {
      (window as unknown as Record<string, unknown>).__micCalls = 0;
      Object.defineProperty(window, "speechSynthesis", {
        configurable: true,
        value: { getVoices: () => [], cancel: () => {}, speak: () => { throw new Error("No real voice in this test"); } },
      });

      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
          getUserMedia: async () => {
            (window as unknown as Record<string, number>).__micCalls =
              ((window as unknown as Record<string, number>).__micCalls || 0) + 1;
            return {
              getTracks: () => [{ stop: () => {} }],
            };
          },
        },
      });

      class FakeRecorder {
        state = "inactive";
        mimeType = "audio/webm";
        ondataavailable: ((ev: { data: Blob }) => void) | null = null;
        onstop: (() => void) | null = null;
        start() {
          this.state = "recording";
        }
        stop() {
          this.state = "inactive";
          this.ondataavailable?.({ data: new Blob(["fake-audio"], { type: "audio/webm" }) });
          this.onstop?.();
        }
      }
      (window as unknown as Record<string, unknown>).MediaRecorder = FakeRecorder;
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");

    await expect(page.getByTestId("language-start-screen")).toBeVisible();
    await page.getByTestId("start-select-te").click();
    await page.getByTestId("audience-adult").click();
    await expect(page.getByTestId("blueprint-owner-entry")).toBeVisible();
    expect(prematureRequests).toEqual([]);
    expect(ttsTexts).toEqual([]);
    ownerRequested = true;
    await page.getByTestId("blueprint-owner-entry").click();
    await expect(page.getByTestId("auth-screen")).toBeVisible();
    await expect(page.getByTestId(/^demo-signin-/)).toHaveCount(0);
    await expect(page.getByTestId("nav-business")).toHaveCount(0);
    await page.getByTestId("auth-phone-input").fill(FIXTURE_LOGIN.phone);
    await page.getByTestId("auth-password-input").fill(FIXTURE_LOGIN.password);
    await page.getByTestId("auth-submit-btn").click();

    // Open My Business -> Voice Dock -> MUST show permission explainer BEFORE calling getUserMedia!
    await page.getByTestId("nav-business").click();
    expect(loginCount).toBe(1);
    expect(prematureRequests).toEqual([]);
    await page.getByTestId("biz-tab-ledger").click();
    await page.getByTestId("open-money-safety").click();
    await page.getByTestId("entry-voice-open").click();
    await expect(page.getByTestId("voice-permission-explainer")).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as Record<string, number>).__micCalls)).toBe(0);

    // Allow & speak turn 1: "పాలు నూట యాభై" -> ₹150
    await page.getByTestId("voice-permission-allow").click();
    await expect(page.getByTestId("voice-stop-btn")).toBeVisible();
    await page.getByTestId("voice-stop-btn").click();
    await expect(page.getByTestId("money-safety-amount")).toContainText("₹150");

    // Turn 2: "కాదు, నూట ఇరవై" -> ₹120
    await page.getByTestId("voice-listen-btn").click();
    await page.getByTestId("voice-stop-btn").click();
    await expect(page.getByTestId("money-safety-amount")).toContainText("₹120");
    await expect(page.getByTestId("entry-confirm-btn")).toBeEnabled();

    // Turn 3: "అవును, రాయి" -> manual review -> separate Confirm -> verified ₹120 receipt
    await page.getByTestId("voice-listen-btn").click();
    await page.getByTestId("voice-stop-btn").click();
    await expect.poll(()=>asrQueue.length).toBe(3);
    await expect(page.getByTestId("voice-reply-box")).toContainText("ఈ మాటతో ఏమీ సేవ్ కాలేదు.");
    await expect(page.getByTestId("entry-receipt")).toHaveCount(0);
    expect(commitCount).toBe(0);
    await page.getByTestId("entry-confirm-btn").click();
    await expect(page.getByTestId("entry-receipt")).toBeVisible();
    await expect(page.getByTestId("entry-receipt-amount")).toContainText("₹120");
    expect(commitCount).toBe(1);

    // Switch to Hindi. Explicit voice entry remains in the sheet; hidden mode is checked below.
    await page.getByTestId("entry-receipt-close-btn").click();
    await page.getByTestId("lang-pill").click();
    await page.getByTestId("lang-option-hi").click();
    await page.getByTestId("biz-tab-ledger").click();
    await page.getByTestId("open-money-safety").click();
    // Deliberately enter a current baseline for the second draft. Never rely
    // on an old or default amount being carried to a newly opened sheet.
    // A reply arriving during a new review is intentionally discarded.
    await page.getByTestId("entry-amount-input").fill("120");
    await expect(page.getByTestId("entry-confirm-btn")).toBeEnabled();
    await page.getByTestId("entry-voice-open").click();

    // Upload Hindi audio turns ("दूध डेढ़ सौ" -> "नहीं, एक सौ बीस" -> "हाँ, लिखो")
    await uploadFixtureClip(page,"hi1.wav");
    await expect.poll(()=>asrQueue.length).toBe(2);
    await expect(page.getByTestId("voice-transcript-box")).toContainText("दूध डेढ़ सौ");

    await uploadFixtureClip(page,"hi2.wav");
    await expect.poll(()=>asrQueue.length).toBe(1);
    await expect(page.getByTestId("voice-transcript-box")).toContainText("नहीं, एक सौ बीस");
    await expect(page.getByTestId("entry-confirm-btn")).toBeEnabled();

    await uploadFixtureClip(page,"hi3.wav");
    await expect.poll(()=>asrQueue.length).toBe(0);
    await expect(page.getByTestId("voice-reply-box")).toContainText("इस आवाज़ के आदेश से कुछ भी सेव नहीं हुआ।");
    await expect(page.getByTestId("entry-receipt")).toHaveCount(0);
    expect(commitCount).toBe(1);
    await page.getByTestId("entry-confirm-btn").click();
    await expect(page.getByTestId("entry-receipt")).toBeVisible();
    expect(commitCount).toBe(2);

    // Masking disables new entry dictation, hides private transcripts and does not trigger spoken amounts.
    await page.getByTestId("entry-receipt-close-btn").click();
    const ttsCountBeforeMasked = ttsTexts.length;
    await page.getByTestId("header-privacy-toggle").click();
    await page.getByTestId("biz-tab-ledger").click();
    await page.getByTestId("open-money-safety").click();
    await expect(page.getByTestId("entry-voice-open")).toHaveCount(0);
    await expect(page.getByTestId("voice-transcript-box")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("एक सौ बीस");
    const leaked = ttsTexts.slice(ttsCountBeforeMasked).some((txt) => /150|120|₹/.test(txt));
    expect(leaked).toBe(false);
    expect(unexpectedRequests).toEqual([]);
    expect(prematureRequests).toEqual([]);
    expect(loginCount).toBe(1);
  });
});
