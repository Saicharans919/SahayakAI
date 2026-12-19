# SahayakAI — End-to-End Architectural, UX, Voice & Codebase Audit Report

**Audit Date:** 2026-12-19  
**Audit Mode:** Strict Read-Only Inspection (codebase + live app at `http://127.0.0.1:5173/` tested at Desktop `1440×900` and Mobile `360×800`)  
**Target User Lens:** Marginalized and underserved Indian micro-entrepreneurs — low digital literacy, regional/code-mixed speech (`te`, `hi`, `en`), budget Android phones (`360×800`), noisy home/market environments, shared household phones, and unstable 3G internet.

---

## 1. Executive Health Scorecard

| Dimension | Score | Blunt Assessment |
|---|---:|---|
| **Architecture & Code Cleanliness** | **4.5 / 10** | Core money invariants (PostgreSQL RLS, append-only ledger, pure-Python `Decimal` math) are strong, but the codebase carries 74 routes with unauthenticated paid AI proxies, dead/duplicated modules, shadowed `*_PROVIDER`/`*_MODEL` env vars, QA test harnesses embedded in production UI, and a broken unhandled-exception/CORS boundary that produced four live `500` failures during testing. |
| **Dual-Profile UX (Voice-Only + Type-Anywhere)** | **3.0 / 10** | Manual typing works locally, but Voice is siloed to one modal (`EntryEditor`), has zero field routing on all 5 core flows, silently drops 2nd+ drafts and clarifications, clobbers manually typed items on voice corrections, and contains a catastrophic regex ordering bug where saying *"मत लिखो"* or *"don't save"* **commits** the entry. |
| **Language Lock, Speech & Grounding Accuracy** | **2.5 / 10** | Language lock breaks at 11 distinct hops across frontend and backend (Gemini TTS drops `language_code` entirely on normal playback; `POST /v1/compiler/draft` ignores `language_code`; Telugu templates inject raw English strings; Hindi is missing across policy/pilot/repair/PDF). Policy RAG is a 1-chunk no-op with stale/wrong Indian rules (Telangana GST ₹40L vs ₹20L; outdated PM SVANidhi tranches), and OCR silently drops images on `sarvam_vision`/`openai`. |
| **Latency & Network / Rate-Limit Resilience** | **3.0 / 10** | Live voice turns require 4–6 sequential HTTP round-trips with zero streaming, per-call TLS handshakes, zero TTS caching, keystroke POST storms (14 POSTs to type 1 entry), 5–9 serial embedding calls per policy screen/reset, and a 30-serial-POST button in F02. Zero `429` retry/backoff, zero global frontend timeout, zero React `ErrorBoundary`, and empty-candidate `IndexError` crashes return unhandled `500`s. |
| **Visual Design, Cognitive Load & Accessibility** | **3.5 / 10** | The light theme avoids dark-neon/purple glassmorphism, but retains an AI-sparkles logo (`<Sparkles />`), traps desktop users in a `440px` strip, stacks 39–58 controls per screen with redundant Privacy/Language/Display chrome on every view, leaks raw snake_case enums (`applicable`, `stale_or_paused`, `bank_bc`), crushes mobile `360px` headers into 7 single-word lines, has 45+ sub-`48×48px` targets, and ships a `1.00:1` invisible button in High-Contrast mode. |

**Overall Production / Field Readiness Verdict:** **3.3 / 10 — Not ready for low-literacy field users or live hackathon judging without Milestones 1–3.**

---

## 2. Top 10 Root-Cause Gaps (Ranked by User Impact)

### #1 `[P0 Blocker]` Voice Negation Commits Financial Entries + Silent ₹100.00 Fabrication
- **User Impact:** A low-literacy user trying to abort a wrong expense by saying *"मत लिखो"* ("don't write it"), *"రాయి వద్దు"*, or *"no, don't save"* **commits money to the append-only ledger**. Conversely, if Gemini fails or returns unparseable JSON on an unmatched utterance like *"పాలు 120"* ("milk 120"), the backend silently fabricates a `₹100.00` expense.
- **Exact Evidence:**
  - `frontend/src/voice/interpret.ts:27-30,116-129`: `CONFIRM_RE` (`लिखो`, `రాయి`, `save\b`, `confirm\b`) is evaluated at `:116` **before** `STOP_CANCEL_RE` (`मत लिखो`, `వద్దు`, `cancel\b`, `stop\b`) at `:127`. Any negative confirmation without a number returns `{ type: "confirm" }` and triggers `task.invokeConfirmHandler()` (`frontend/src/voice/VoiceProvider.tsx:205-217`).
  - `backend/app/services/compiler/pipeline.py:296-307`: Inside `extract_spoken_drafts`, when narrow regexes miss the utterance, `if not drafts:` unconditionally appends `CompiledDraftItem(action_type="expense", amount_inr=Decimal("100.00"), ...)`.

### #2 `[P0 Blocker]` Multi-Hop Language Lock Failure Causing Random English ↔ Telugu/Hindi Flips
- **User Impact:** Users in Telugu or Hindi repeatedly hear English TTS mid-sentence, see untranslated English/snake_case labels, get Telugu sample text injected into English/Hindi work forms, or have their language silently reverted after reload.
- **Exact Evidence (11 Broken Hops):**
  1. **Gemini TTS omits `language_code`:** `backend/app/services/gateways/providers.py:401-420` sets `spoken_prompt = text` when `slow_mode=False` and hardcodes `"voiceName": "Kore"` with no `languageCode`; Gemini guesses language from raw text, flipping to English on acronyms (`FSSAI`, `GST`, `UPI`) or digits.
  2. **`POST /v1/compiler/draft` drops `language_code`:** `backend/app/api/v1/compiler.py:302-364` accepts `payload.language_code` (`backend/app/schemas/domain.py:527`) but never passes it to the prompt or LLM; `backend/app/prompts/action_compiler.yaml:3-8` has zero script-lock instruction.
  3. **English injected into Telugu/Hindi backend templates:** `backend/app/services/compiler/pipeline.py:172,179,352` passes `pack.input_cost_labels.get("en", "materials")` into `clarification_te`; `backend/app/api/v1/compiler.py:447-455` injects raw English `payload.action_type` (`"expense"`, `"udhaar_sale"`) into `readback_te` and `readback_hi`; `backend/app/prompts/policy_explainer.yaml:7` appends raw English `{guardrail}` to `cited_te`.
  4. **Unconstrained STT auto-detect & forced `"te-IN"`:** `backend/app/api/v1/compiler.py:190` defaults `language_hint="unknown"`; Gemini ASR (`providers.py:279-298`) has no native-script lock and forces `"unknown" -> "te-IN"`; Whisper (`providers.py:307`) drops `language_hint` entirely; Sarvam (`providers.py:257`) runs unconstrained auto-detect.
  5. **63 of 69 frontend API calls omit language & zero `Accept-Language` header:** `frontend/src/api/client.ts:187-213`; backend ignores `Founder.preferred_language` on every route except `auth.py` and 3 Udhaar routes (`backend/app/api/v1/ops.py:431,521,550,647`).
  6. **Reload overwrites user's language lock:** Selecting a new language on `LanguageStart` (`frontend/src/App.tsx:207`) and signing in (`frontend/src/app/SessionProvider.tsx:391-399`) never syncs `PATCH /v1/auth/preferences`; on reload, `explicitSessionLangRef` resets to `false` (`:156`) and `hydrateAccount` (`:266-274`) overwrites `localStorage["sahayak_lang"]` back to the old server preference.
  7. **Voice language switch speaks in the stale language:** `frontend/src/voice/VoiceProvider.tsx:144-153` calls `speakReply(msg, false)` with the stale `language` closure before React re-renders.
  8. **Single-language `sample_voice_utterance` pre-filled into Work input:** `domain_packs/food.json:116` is Telugu-only while the other 6 packs are English-only; `frontend/src/features/f04_operate/index.tsx:86,148` pre-fills it verbatim (reproduced live: Telugu `"పది ₹100 టిఫిన్లు, ₹600 కూరగాయలు"` stayed stuck in English and Hindi modes).
  9. **Tier-1 Hindi (`hi`) systematically missing across backend & frontend:** Missing in `SahayakError` (`backend/app/core/exceptions.py:16-17`), `policy/evaluator.py:29-30`, `policy_explainer.yaml`, `pilot_kit.yaml`, `plan_repair.yaml`, `business_pack.yaml`, `pilot/scoring.py:113-125` (actively drops `title_hi` from JSON!), `connect.py:160-172` (hardcoded Telugu questions), and `pickLocalized` calls in `f02_start/index.tsx:258,462`, `f04_operate/index.tsx:1207`, `f05_support/index.tsx:561`, `storefront/index.tsx:66,242`.

### #3 `[P0 Blocker]` Live `500` + CORS Cascade on Stale/Orphaned Sessions (Reproduced Live)
- **User Impact:** Clicking `Work`, `Money`, `If 4 Orders Cancel`, or switching languages fails silently or shows a red `"Could not load verified server calculation. Please retry."` box, blocking profit calculation, Udhaar tracking, plan repair, and language persistence.
- **Exact Evidence (Reproduced live at `http://127.0.0.1:5173/`):**
  - `GET /v1/auth/me` returned `404 Not Found` (`"Founder account not found."`, `backend/app/api/v1/auth.py:177-183`).
  - `frontend/src/app/SessionProvider.tsx:303` only clears `authToken` on `err.status === 401`, **ignoring `404`**, leaving the app stuck in `phase = "authenticated"` with an orphaned `founder_id` JWT.
  - Downstream routes then crash with unhandled SQLAlchemy exceptions: `GET /v1/ops/udhaar` (`backend/app/api/v1/ops.py:428-430`) and `PATCH /v1/auth/preferences` (`backend/app/api/v1/auth.py:206-208`) call `.scalar_one()` (`NoResultFound`), while `POST /v1/finance/what-if` (`backend/app/api/v1/finance.py:147-148`) and `POST /v1/ops/plan-repair` (`backend/app/api/v1/ops.py:791-797`) violate the `founders.id` foreign key (`IntegrityError`).
  - `backend/app/core/exceptions.py:29-42` only registers an exception handler for `SahayakError` (no global `Exception` handler). Starlette's `ServerErrorMiddleware` sits **outside** `CORSMiddleware` (`backend/app/main.py:52-60`), so every unhandled `500` strips `Access-Control-Allow-Origin` and triggers browser CORS blocks on all 4 endpoints.

### #4 `[P0 Blocker]` Broken Dual-Profile Interaction: Voice Siloed, Overwrites Manual Input, Drops Multi-Drafts & Breaks Replay
- **User Impact:** Users cannot fill any onboarding, pricing, order, Udhaar, or scheme form by voice; speaking a correction like *"make it 120"* wipes out their manually typed item (`"Milk"` -> `"make it"`); combined sale+expense speech silently loses the expense; clarifications show as errors; and tapping *"Slow Voice"* replays the wrong audio or nothing at all.
- **Exact Evidence:**
  - **Voice siloed to 1 modal:** `frontend/src/voice/VoiceProvider.tsx:137-285` only mutates `TaskProvider.state.draft`; F04's mic button (`frontend/src/features/f04_operate/index.tsx:665-673`) opens `MoneySafetyModal` instead of filling F04's input, and mounts **two competing `EntryEditor` instances** simultaneously (`f04_operate/index.tsx:781-797` + `App.tsx:773-783`).
  - **Manual edit clobbering:** `frontend/src/voice/interpret.ts:58-69` (`inferItemLabel`) omits `"make"`, `"it"`, `"change"`, `"మార్చు"`, `"बदलो"`, so `VoiceProvider.tsx:187-190` overwrites manually typed `draft.item`. Async ASR arrival (`VoiceProvider.tsx:220,267,329-362`) unconditionally calls `task.startDraft`, nuking edits typed while ASR was in flight.
  - **Dropped multi-drafts & clarifications:** `VoiceProvider.tsx:247-253` and `f04_operate/index.tsx:291,339` take only `drafts[0]!` (dropping `drafts[1..N]`), and `VoiceProvider.tsx:249` treats `status === "needs_clarification"` (`drafts: []`) as an error.
  - **Broken replay & dual overlapping TTS:** `frontend/src/i18n/audioHelper.ts:18,112-165` and `frontend/src/voice/playback.ts:5-161` maintain isolated `activeAudio` handles and `playback.ts` never updates `audioHelper.ts`'s `lastSpokenText`. Clicking `caption-slow-replay` (`App.tsx:323`) after any voice reply replays stale/empty audio, and server slow-mode + `audio.playbackRate = 0.75` (`audioHelper.ts:135`, `playback.ts:111`) **double-slows** audio to `0.5625×`.

### #5 `[P0 Blocker]` Shared-Phone Privacy & DPDP Breaches (PIN Bypass, Audio Money Leaks, Unredacted Cloud PII)
- **User Impact:** On a shared family phone, anyone can bypass the PIN lock simply by refreshing the page; hidden money amounts are still read aloud over speakerphone and displayed in Daily Work; tapping "Set PIN" in F01 silently hardcodes `"2468"`; and raw bill/bank-letter photos containing Aadhaar/PAN/account numbers are transmitted unredacted to Gemini and persisted without field-level redaction.
- **Exact Evidence:**
  - **PIN lock bypass on refresh:** `frontend/src/app/SessionProvider.tsx:140-143,366-369` stores `phase === "locked"` only in React memory while keeping `sahayak_auth_token` in `localStorage`. Refreshing immediately authenticates without PIN. While locked, `App.tsx:238-299,573-666,773-783` leaves header, sync badge, Display card, bottom nav, and open `MoneySafetyModal` visible.
  - **Hardcoded PIN `"2468"`:** `frontend/src/features/f01_understand/index.tsx:299` submits `pin: "2468"` directly to `setPin` with no user input!
  - **Hidden money leaked visually & aloud:** `f01_understand/index.tsx:316-320,414,527`, `f03_money/index.tsx:362-380`, and `f05_support/index.tsx:274-278,882` speak raw amounts without checking `hideAmounts`; `f04_operate/index.tsx:876-1162` never masks amounts at all.
  - **Unredacted PII in OCR & missing DPDP consent checks:** `backend/app/api/v1/documents.py:283-300` redacts only a synthetic filename caption before sending raw `image_bytes` to Gemini (`providers.py:687-695`); `documents.py:138-173` redacts only summary strings, storing raw `vendor_name`, `line_items`, and `key_issues` to Postgres; `backend/app/services/docs/redactor.py:6-11` misses formatted Indian phone numbers (`+91-98765-43210`). Backend never enforces `document_processing` on `/documents/*`, `voice_transcription` on `/compiler/transcribe*`, or `referral_sharing` on `/business-pack*`; frontend `VoiceProvider.tsx:60,301-327` ignores withdrawn `voice_transcription` consent.

### #6 `[P0 Blocker]` Heavy Latency Waterfall, API Storms & Zero `429`/3G Resilience
- **User Impact:** Every tap and voice turn feels sluggish or freezes on slow 3G; typing a single entry triggers 14+ POSTs; clicking `Check Demand` family replies fires 30 sequential POSTs; switching personas or screening schemes burns 5–9 serial Gemini embedding calls; and a single Gemini Free Tier `429 RESOURCE_EXHAUSTED` or stalled 3G packet hangs UI indefinitely or returns unplayable 12-byte WAV stubs / HTTP `500`s.
- **Exact Evidence:**
  - **Voice waterfall:** 4–6 sequential HTTP round-trips (`transcribe-audio` -> `draft` -> `preview` -> `tts` -> `commit` -> `tts`) with fresh `httpx.AsyncClient` DNS+TCP+TLS setup per external AI call (`backend/app/services/gateways/providers.py:136`), zero streaming, and zero TTS cache (`backend/app/api/v1/compiler.py:245-294`).
  - **Backend N+1 & uncached cold reads:** `POST /v1/policy/screen-all` (`backend/app/api/v1/policy.py:106-137`) runs 5–6 **serial** external embedding calls + new DB sessions per rule; `POST /v1/qa/reset-persona` (`backend/app/api/v1/qa.py:69` -> `demo_seed.py:194-198,623`) runs 9 serial embedding calls; `load_policy_corpus()` (`backend/app/services/policy/loader.py:51-60`) has no `@lru_cache` and re-reads/validates disk JSON synchronously on every call.
  - **Frontend request storms:** Zero-debounce POST on every keystroke in `EntryEditor.tsx:106-187` and `f05_support/index.tsx:195-233` (no `AbortController`); 30 serial `await` POSTs in `f02_start/index.tsx:650-666`; 5-endpoint mount storm + double refetch in `f04_operate/index.tsx:172-226,563-597`; uncompressed 4–12MB camera uploads in `f05_support/index.tsx:344-391`.
  - **Zero resilience:** `backend/app/services/gateways/providers.py:119-142` has zero `429`/`503` retry/backoff or model fallback; empty `candidates: []` throws uncaught `IndexError` (`providers.py:422-425,582,609,717,731`); dev TTS fallback returns a corrupt 12-byte WAV header (`backend/app/services/gateways/mock_adapters.py:74`); `frontend/src/api/client.ts:209-213` has zero fetch timeout on 68 of 69 endpoints; zero React `ErrorBoundary` anywhere in `frontend/src/`.

### #7 `[P1 High]` Broken VLM OCR, No-Op 1-Chunk RAG & Factually Wrong Indian Policy Rules
- **User Impact:** Switching OCR away from Gemini silently sends text-only requests with **zero image bytes**; blurry/dark/regional bills have no legibility check; Hyderabad/Telangana vendors are given illegal GST advice (told ₹40L threshold when Telangana's statutory threshold is ₹20L); street vendors are quoted outdated PM SVANidhi tranches; and F02 fabricates fake turnover/age facts so eligibility checks never ask the user.
- **Exact Evidence:**
  - **Broken OCR providers:** `backend/app/services/gateways/providers.py:706-732` drops `image_bytes` completely for `sarvam_vision` and `openai`; `arena.py:151` (`"sarvam:sarvam-vision-2.1"`) mismatches `providers.py:706` (`"sarvam_vision"`), raising `ValueError`. `documents.py:103` regex misses `Rs.`/`INR`/`రూ.`/`रु.` (`detected_amt = "0"`).
  - **No-op RAG:** `backend/app/services/demo_seed.py:255-269` inserts only **1 English chunk per rule (9 rows total, `content_te=None`)**; `retrieve_grounded_chunks` (`backend/app/services/policy/rag_explainer.py:26-46`) filters `WHERE rule_code = X` over a 1-row set with no similarity threshold, no hybrid search, and swallows all exceptions (`policy.py:124-126`). `PostRulePolicyRAGExplainer` never calls an LLM (`policy_explainer.yaml:3-6` is dead).
  - **Policy errors & fabricated facts:** `backend/app/services/policy/evaluator.py:293-344` ignores state GST opt-outs (Telangana CBIC Notification 10/2019 = ₹20L goods, not ₹40L) and misapplies Sec 9(5) to retail goods; `policy_corpus/rules_seed.json:98-124` cites legacy PM SVANidhi ₹10k/₹20k/₹50k instead of restructured 2025 ₹15k/₹25k/₹50k + ₹30k RuPay card; `rules_seed.json:72-87` lists only 13 of 18 PM Vishwakarma trades and `care_repair.json:48-51` maps ineligible trades (`beauty_parlour`, `appliance_repair`, `elder_child_care`); `DPDP_ACT_RULES_2025` is orphaned from all domain packs; all 9 rules have `source_sha256: "PENDING_QA2_PDF_HASH"`; `frontend/src/features/f02_start/index.tsx:438-455` fabricates `annual_turnover_inr: "360000"`, `applicant_age_years: 30`, `trade_category: "darzi"`.

### #8 `[P1 High]` Overcrowded UX, Broken 360px Layouts, Sub-48px Touch Targets & WCAG Failures
- **User Impact:** Low-literacy users face 39–58 interactive controls per screen, duplicate Privacy/Language/Display blocks repeated on every view, raw developer enums (`applicable`, `stale_or_paused`, `bank_bc`, `Sec 9(5)`), placeholder-only numeric boxes with no labels, an uneditable Money calculator, crushed vertical text at `360px`, tiny `13×13px` checkboxes and `40×40px` audio icons, and an **invisible `1.00:1` button** in Sunlight/High-Contrast mode.
- **Exact Evidence (Verified in code & live `360×800` screenshot `final_step_90.png`):**
  - **Cramped `360px` layouts:** `f03_money/index.tsx:394-427` squeezes `"Real profit, cash in hand, hourly pay"` into 7 single-word vertical lines next to `Save` + `Listen`; `MoneySafetyModal.tsx:62` (`max-h-[calc(100dvh-410px)]`) shrinks modal content to `230px` on `360×640` when VoiceDock is open; `App.tsx:236` pins desktop (`1440×900`) into a `440px` mobile column; `LanguageSheet` clips `"മലയാളം"` in the 3-column Beta grid; `f04_operate` clips `"Have qty"` to `"Have q"`.
  - **45+ touch targets `<48×48px`:** `ListenPill.tsx:47,59` (`40×40px` / `44px` on every screen), `f01_understand` (12 controls `<48px` including `56×32px` switches), `f04_operate` (6–9 controls at `44px`), `f05_support` (`13×13px` checkboxes + `56×32px` switch + `44px` buttons), `f03_money` (`Save`/`Listen`/`Retry` all `44px`), `EntryEditor.tsx:590,609,637` (`40px`).
  - **18+ placeholder-only inputs:** `f04_operate/index.tsx:687-1102` (12 inputs), `PreferencesScreen.tsx:177-225` (3), `f02_start/index.tsx:922-940` (2), `f05_support/index.tsx:801-809` (1).
  - **WCAG AA contrast failures (mathematically verified):** High-Contrast `PracticeBanner.tsx:29` (`#000000` on `#000000` = **`1.00:1`**), High-Contrast `SyncStatus.tsx:216` (`#FFFFFF` on `#FFD60A` = **`1.41:1`**), Dark/HC `f05_support/index.tsx:854` (`#FFFFFF` on `#F87171`/`#FF6B6B` = **`2.77:1`/`2.78:1`**), Light `--caution` on `--surface-subtle` (`#B45309` on `#F3EFE8` = **`4.38:1`**).

### #9 `[P1 High]` Invalid Eval Harness & Critical Blind Spots
- **User Impact:** CI reports "100% match / 100% valid JSON / 0.05ms p95" while giving zero real signal on code-mixed Indian speech, Telugu/Hindi language lock, poor-lighting OCR, or mobile accessibility.
- **Exact Evidence:**
  - `evals/run_model_arena.py:48-64,88` passes UTF-8 text stubs as `audio_bytes`, sends dummy `system_prompt="arena_eval"`, scores any `dict` as valid JSON (`_parse_json_dict` always returns a `dict`!), **discards `llm_res.structured_payload`**, and scores deterministic regex `extract_spoken_drafts()`. All 3 entries in `evals/arena_report.md:5-7` were dry-run mocks (`0.05–0.15ms`).
  - `evals/trilingual_arena_dataset.json` has 43/50 English sentences, 0 Romanized Tenglish/Hinglish, 0 real `.wav` clips. `evals/telugu_benchmark_template.json` has only 5 unexecuted food-only rows (`null` metrics).
  - Zero real-image OCR tests, zero `429`/timeout tests, zero `360×800` Playwright viewport checks, zero `@axe-core/playwright` / touch-target assertions.

### #10 `[P2 Medium]` Architectural Drift, Unauthenticated AI Proxies & Dead/Duplicated Modules
- **User Impact:** Unauthenticated callers can drain Gemini Free Tier quota; selecting Sarvam VLM via Model Arena crashes with `ValueError`; static offline card audio plays 0.14s sine-wave beeps instead of spoken instructions; and duplicate DB seeds show two conflicting mentor entries.
- **Exact Evidence:**
  - **Unauthenticated AI/Telemetry proxies:** `POST /v1/compiler/transcribe`, `/transcribe-audio`, `/tts` (`backend/app/api/v1/compiler.py:120,187,250`), `POST /v1/policy/screen-all` (`policy.py:90`), `/v1/telemetry/*` (`telemetry.py:30,66`), and staging `/v1/qa/*` (`qa.py:29-103`) require zero authentication.
  - **Shadowed config vars & broken Arena mapping:** `core/config.py:46-58` defaults `*_model="mock"`, shadowing `*_provider`; `arena.py:151` (`"sarvam:sarvam-vision-2.1"`) breaks `providers.py:706` (`"sarvam_vision"`).
  - **Fake static audio & 404s:** `frontend/scripts/generate_static_audio.py:21-38` generates 0.14s pure sine-wave beeps precached by the PWA (`vite.config.ts:29`), while `SimpleModeGrid.tsx:14,83,110` fetches `/audio/{bcp}/connect.wav` which **404s** in all 6 locales.
  - **Duplicate seed rows:** `backend/scripts/seed_support_resources.py:60` vs `backend/app/services/demo_seed.py:179` diverge on mentor desk title (while `policy_corpus/district_contacts_template.json` is never loaded), creating 6 rows with a duplicate food mentor (`evals/qa2_readiness_report.md:27-28`).

---

## 3. Phase 1: System Map, Codebase Hygiene & Dead Code Deletion Manifest

### 3.1 Actual End-to-End Request & Data Flows

| Major Feature | Actual End-to-End Execution Flow (Verified in Code) | Critical Architectural Gaps |
|---|---|---|
| **Chat / Q&A** | **Does not exist.** No conversational Q&A endpoint or chat history exists anywhere in `backend/app/api/v1/`. Closest flows are single-shot structured extraction (`POST /v1/compiler/draft`), deterministic finance (`POST /v1/finance/what-if`), and deterministic policy triage (`POST /v1/policy/screen-all`). | Users expecting a helpful voice assistant get `"I didn't understand"` (`VoiceProvider.tsx:282-284`) on any free-form business question. |
| **Voice Input & Turn** | `VoiceDock` (`capture.ts:41-95` MediaRecorder WebM/Opus, no VAD/bitrate cap) → `POST /v1/compiler/transcribe-audio` (unauth, full `file.read()` → base64 → Gemini Audio) → `interpretUtterance()` (`interpret.ts:84-175`) → either direct `TaskProvider.startDraft/editDraft` OR (for multi-part) `POST /v1/compiler/draft` (Gemini LLM JSON / regex fallback) → `EntryEditor` fires `POST /v1/compiler/preview` (SHA-256 hash + reserve check) → `POST /v1/compiler/tts` (Gemini TTS → PCM-to-WAV → base64) → `POST /v1/compiler/commit` (idempotent append-only `transactions` + `audit_events`). | 4–6 serial HTTP hops; zero streaming; zero field routing outside `EntryEditor`; `drafts[1..N]` & clarifications dropped; negation regex bug commits money. |
| **Form Filling / Guided Flows** | Manual forms across `AuthScreen`, `PreferencesScreen`, `F01`–`F05` write directly to REST endpoints (`POST /v1/context/business-profile`, `/capital-firewall`, `/pilot/competitors`, `/ops/orders`, `/ops/udhaar/record`, `/ops/inventory`, `/policy/screen-all`). | Zero voice-to-field integration on F01–F05; `F03` Money has no editable price/cost/unit inputs; `F01` hardcodes PIN `"2468"`; `F02` fabricates compliance facts. |
| **Bill / Letter OCR** | `F05SupportShell` `<input type="file" capture="environment">` (no resize/compression) → `POST /v1/documents/upload` (`documents.py:247-311`) → redacts filename string only → wraps untrusted prompt (`tool_calling_enabled=False`) → `ConfiguredVisionAdapter` (Gemini attaches `inlineData`; `sarvam_vision`/`openai` **drop image**) → redacts summary strings only → INSERT `documents` (`unconfirmed`) → user taps Confirm (`POST /v1/documents/{id}/confirm`). | Raw PII images sent to cloud VLM; `vendor_name`/`line_items`/`key_issues` persisted unredacted; no `document_processing` consent check on backend; no legibility/retry prompt. |
| **RAG / Policy Lookup** | `F05SupportShell` keystroke `useEffect` → `POST /v1/policy/screen-all` (`policy.py:85-158`) → reads `rules_seed.json` uncached from disk → deterministic `evaluate_policy_rule()` → loops 5–6 rules **serially**, calling external `embedder.embed(f"{category} {scheme_name}")` + `pgvector` cosine query over 1 English chunk/rule → formats static `policy_explainer.yaml` template (no LLM). | Vector search is a 1-row no-op; 5–6 serial external embedding calls per keystroke; English-only chunks/guardrails; state GST & PM SVANidhi errors. |
| **TTS Playback** | Two disconnected engines: (1) `VoiceProvider` → `playback.ts` → `POST /v1/compiler/tts` (Gemini TTS `Kore`, omits `language_code` when `slow_mode=False`, doubles slowness with `playbackRate=0.75`) → browser fallback `speechSynthesis`; (2) `ListenPill` → `audioHelper.ts` → tries static 0.14s beep `.wav` (or 404 `/connect.wav`) → `/v1/compiler/tts` → `speechSynthesis`. | Engines don't cancel each other (overlapping audio); `playback.ts` doesn't update `lastSpokenText` (breaks global Slow Replay); zero server TTS cache; corrupt 12-byte mock WAV. |

### 3.2 Dead Code, Redundancy & Drift Deletion Manifest

| Action Tag | File Path & Lines | Symbol / Artifact | Evidence & Cleanup Rationale |
|---|---|---|---|
| `SAFE DELETE` | `frontend/debug.log:1-59` | Stray Chromium log file | Windows DNS log accidentally left in `frontend/`. |
| `SAFE DELETE` | `frontend/package.json:24` | `@radix-ui/react-tabs` | Zero imports anywhere in `frontend/src/` or tests. |
| `SAFE DELETE` | `backend/pyproject.toml:19` | `uharfbuzz>=0.43.0,<1.0.0` | Unused by `business_pack.py` (Latin-1 Helvetica only); either delete or wire TTF Indic PDF shaping in Milestone 2. |
| `SAFE DELETE` | `frontend/src/components/TaskTile.tsx:1-55` | `TaskTile` | Orphaned component; zero imports (`SimpleModeGrid.tsx:68-114` duplicates it). |
| `SAFE DELETE` | `frontend/src/voice/wav.ts:1-88` | `encodePcm16Wav` & helpers | Unused in production bundle (`capture.ts` uses `MediaRecorder`); test-only. |
| `SAFE DELETE` | `frontend/public/audio/**` & `frontend/scripts/generate_static_audio.py` | 36 fake 0.14s beep `.wav` files + `manifest.json` | Pure sine-wave chimes (2284 bytes), NOT spoken words; bloated PWA precache (`vite.config.ts:29`); `/connect.wav` 404s. Replace with real pre-cached spoken Tier-1 prompts. |
| `SAFE DELETE` | `frontend/src/styles/tokens.css:50-62,103-114,155-166` | 12 `--color-*` aliases × 3 themes | Zero references anywhere in CSS, TS, or Tailwind config. |
| `SAFE DELETE` | `frontend/tailwind.config.ts:23,25` | `accentSoft`, `cautionInk` | Zero class usages across `frontend/src/`. |
| `SAFE DELETE` | `frontend/src/i18n/{en,te,hi,kn,ta,ml}.json` | 10 unused leaf keys × 6 locales (60 entries) | `moneySafetyEditNotice`, `flows.f01.previewChecking`, `flows.f04.orderUdhaarLabel`, `home.guestBudgetLabel`, `home.hydratingLabel`, `home.demoBarTitle`, `home.maskedAmount`, `privacy.lockOverlaySubtitle`, `voice.assistantLabel`, `voice.repeatedNotice`. |
| `SAFE DELETE` | `frontend/src/features/f04_operate/index.tsx:49,70` | `_onOpenMoneySafety` prop | Constructed in `App.tsx:490-499`, completely ignored in `F04OperateShell`. |
| `SAFE DELETE` | `backend/app/schemas/common.py:9-11,33-42` | `BilingualMessage`, `PhaseStubResponse` | Unused Phase 0 leftovers. |
| `SAFE DELETE` | `backend/app/core/database.py:57-60` | `get_db_session()` | Zero callers anywhere. |
| `SAFE DELETE` | `backend/app/core/rls.py:23-30` | `get_founder_rls()` | Zero callers anywhere. |
| `SAFE DELETE` | `backend/app/prompts/loader.py:24-26` | `get_prompt_version()` | Zero callers anywhere. |
| `SAFE DELETE` | `backend/app/services/gateways/providers.py:821-827` | `_BUILDERS` dict | Never referenced. |
| `SAFE DELETE` | `backend/app/services/docs/business_pack.py:4,255-256` | `_unused_decimal_import_guard()` | Dead stub + unused `Decimal` import. |
| `SAFE DELETE` | `backend/app/services/compiler/plan_repair.py:17,203-204` | `zero_decimal()` | Dead stub + unused `ZERO` import. |
| `SAFE DELETE` | `backend/app/services/pilot/scoring.py:129-141` | `generate_home_food_options()` | Legacy food-only wrapper; zero callers. |
| `SAFE DELETE` | `backend/app/services/demo_seed.py:21,472` | Unused `build_bilingual_finance_explanation(fin_out)` | Return value discarded. |
| `SAFE DELETE` | `backend/app/prompts/finance_narrator.yaml:3-8`, `policy_explainer.yaml:3-6`, `document_sandbox.yaml:15` | `llm_system_prompt`, `teach_back_question_*`, `system_explain`, `mock_summary_hi` | Never loaded at runtime (`guard.py:153-207` duplicates teach-back strings). |
| `SAFE DELETE` | `backend/app/main.py:69-71`, `mock_adapters.py:55` | Tautological expressions | `flags.as_flat_dict() if current_flags is flags else ...`; `bool(numbers) or True`. |
| `SAFE DELETE` | `frontend/src/features/f01_understand/index.tsx:265-279,662-673,774-780`, `f02_start/index.tsx:628-672,1076-1137`, `f05_support/index.tsx:293-342,683-692` | Production-embedded QA test harnesses | `toggle-asr-outage`, `test-a02-reserve-warning`, `sim-30-family-replies`, `add-refunded-order`, `add-duplicate-order`, `scan-injection-test-btn` belong exclusively in `/qa` or E2E fixtures, NEVER in citizen screens. |
| `MERGE/CONSOLIDATE` | `frontend/src/i18n/audioHelper.ts` + `frontend/src/voice/playback.ts` | Dual TTS controllers | Merge into one singleton `AudioOrchestrator` with shared `activeAudio`, `lastSpokenText`, barge-in `stop()`, and single `playbackRate`. |
| `MERGE/CONSOLIDATE` | `backend/app/services/demo_seed.py:140-186` + `backend/scripts/seed_support_resources.py:21-67` + `policy_corpus/district_contacts_template.json` | 3 copies of Hyderabad support resources | Load solely from `policy_corpus/district_contacts_template.json` (eliminates duplicate mentor DB row). |
| `MERGE/CONSOLIDATE` | `backend/app/core/config.py:46-58`, `.env.example:33-46`, `docker-compose.yml:35-43` | Dual `*_PROVIDER` vs `*_MODEL` env vars | Single canonical `provider:model` slot spec (`ASR_MODEL`, `LLM_MODEL`, `TTS_MODEL`, `VLM_MODEL`, `EMBEDDING_MODEL`); remove dead `tts_provider="cloud"` & `vlm_provider="ollama"`; wire `OLLAMA_LIVE` & `LOG_LEVEL` through `Settings`. |
| `MERGE/CONSOLIDATE` | `frontend/src/App.tsx:267-296,550-666`, `HomeScreen.tsx:139-152`, `PrivacyLock.tsx`, `PreferencesScreen.tsx`, `f01_understand/index.tsx:77-82,801-841` | 3 language switchers, 3 Hide Money toggles, 4 Practice toggles, 2 Consent/PIN UIs | Keep 1 header language pill, 1 header privacy eye, move Theme/Practice/PIN/Consents solely to Settings/Preferences. |
| `MERGE/CONSOLIDATE` | `backend/app/services/gateways/providers.py:40-51` + `mock_adapters.py:19,42-49`; `telemetry.py:17-21` + `export_qa2_readiness_report.py:21-25` + `run_model_arena.py:30-34`; `services/finance/engine.py:245-556`; repeated `FounderContext` queries across 4 routers | Duplicated helpers & SQL queries | Extract shared `extract_numbers()`, `percentile()`, `get_latest_context_fact()`, and common finance archetype kernel. |
| `MERGE/CONSOLIDATE` | `frontend/src/i18n/domainPacksFallback.ts` + `f05_support/index.tsx:44-108` vs `domain_packs/*.json` + `policy_corpus/rules_seed.json` | Drifted frontend fallbacks | Generate frontend fallback JSON directly from `domain_packs/` & `policy_corpus/` during build (stops chip/URL drift). |
| `REFACTOR` | `backend/app/services/gateways/arena.py:151` vs `providers.py:706`; unverified `3.5`/`3.8` Gemini IDs | Model catalog drift & VLM prefix crash | Align `"sarvam_vision"` prefix; verify all Gemini model IDs against active Google AI Studio catalog `[NEEDS RUNTIME CHECK]`. |
| `REFACTOR` | `backend/app/api/v1/ops.py:702` (`/messages`), `policy.py:63`, `context.py:270,306`, `telemetry.py:24`, `client.ts:242,439,518,558,584,587` | Orphaned/unused API routes & client wrappers | Wire `rejectAction` + `generateBusinessPack` or remove dead endpoints; wire backend telemetry persistence. |
| `REFACTOR` | `frontend/src/offline/db.ts:73-79,199-212` (`drafts` store); `frontend/src/app/actions.ts:11-12,119-131` (`isActionEnabled`) | Unused offline draft persistence & feature-flag guard | Wire `drafts` IDB store to survive refresh/phone calls; enforce `flagKey` on voice navigation aliases. |
| `REFACTOR` | `backend/app/core/features.py` enforcement across `compiler.py`, `ops.py`, `documents.py`, `finance.py`, `policy.py`; `domain_packs/*.json` `forbidden_terms` | Partial feature-flag & domain-leak enforcement | Enforce `ENABLE_UDHAAR` on `udhaar_sale` commits, `ENABLE_DOC_OCR` on all doc endpoints, `require_domain_enabled` uniformly, and `forbidden_terms` (extended to `hi`) in output guardrails. |

---

## 4. Phase 2: Dual-Profile Interaction Audit (Voice-Only vs. Type-Anywhere)

### 4.1 Voice-to-Field Routing Gaps & Collision Matrix

| Screen / Form | Profile 1 (Voice-Only) Status | Profile 2 (Type-Anywhere) Status | Collisions & Failure Modes |
|---|---|---|---|
| **Entry Modal (`EntryEditor.tsx`)** | Partial (`kind`, `item`, `amountInr`, `note` only; **no `counterpartyLabel`** for `udhaar_sale`). | Works freely without voice auto-starting. | (1) `"मत लिखो"` / `"don't save"` matches `CONFIRM_RE` (`interpret.ts:28,116`) and **commits**. (2) `"make it 120"` sets `item = "make it"`, clobbering manual item (`interpret.ts:58-69`, `VoiceProvider.tsx:187-190`). (3) Async ASR arrival nukes manual edits via `task.startDraft` (`VoiceProvider.tsx:220,267`). (4) Confirm TTS runs *before* `invokeConfirmHandler()` (`VoiceProvider.tsx:211-212`), racing with manual edits. (5) Zero visual highlight of voice-filled fields; zero field-level Undo/Re-speak. |
| **Daily Work (`F04OperateShell`)** | **Broken.** Tapping `f04-mic-record-btn` (`f04_operate/index.tsx:665-673`) opens `MoneySafetyModal` instead of populating F04's input; Orders, Udhaar, Settle, Stock, and Storefront have zero voice routing. | Typing works, but 12 inputs lack visible `<label>`s and the main textbox starts pre-filled with hardcoded Telugu even in English/Hindi. | Mounting `MoneySafetyModal` while F04's inline `EntryEditor` is open (`f04_operate/index.tsx:781-797` + `App.tsx:773-783`) creates two competing `EntryEditor` instances firing duplicate `/preview` POSTs and clobbering `confirmHandlerRef`. Multi-draft speech (`drafts[1..N]`) is silently dropped (`f04_operate/index.tsx:291,339`). Clarification offers only 1 hardcoded button (`{ payment_status: "paid", purchase_status: "bought" }`, `:334`) — user cannot pick `udhaar` or `planned`. |
| **Start (`F01UnderstandShell`)** | **None.** Zero voice routing for business type, skills, daily hours, savings, or reserve. | Works via chips/steppers (no numeric input box for exact savings — requires tapping `+₹1,000` repeatedly). | Hardcoded PIN `"2468"` (`f01_understand/index.tsx:299`); duplicate consents state out of sync with `SessionProvider`. |
| **Check Demand (`F02StartShell`)** | **None.** | Placeholder-only competitor inputs; compliance check ignores user input and sends hardcoded facts (`f02_start/index.tsx:438-455`). | 30 serial POSTs on QA family replies button freezes UI. |
| **My Money (`F03MoneyShell`)** | **None.** | **Read-only.** User cannot type selling price, unit cost, or daily units — only tap 5 preset shock/cancel buttons. | Every tap clears `liveResult` to `null` (`f03_money/index.tsx:553-655`), flashing the entire screen blank. |
| **Bills & Local Help (`F05SupportShell`)** | **None.** | Turnover input has no `<label>` and fires un-debounced `POST /v1/policy/screen-all` on every keystroke (`f05_support/index.tsx:195-233`). | Out-of-order responses overwrite latest turnover calculation. |

### 4.2 Microphone, Audio Ergonomics, Barge-In & Visual States
- **Noise & Capture Quality (`frontend/src/voice/capture.ts:46-61`):** Calls `getUserMedia({ audio: true })` with **no** `{ echoCancellation: true, noiseSuppression: true, autoGainControl: true }`, no `audioBitsPerSecond` cap (uploads ~128 kbps instead of 16–24 kbps speech Opus), and appends `"recording.webm"` (`client.ts:389`) even when iOS/Safari records `audio/mp4`.
- **Silence Cutoffs & Unlimited Recording:** Zero Web Audio `AnalyserNode` volume meter, zero VAD/silence detection, and zero max-duration timer. Low-literacy users in noisy markets get no visual proof that the mic hears them, and forgetting to tap `"Stop & Check"` records indefinitely (or loses the recording silently if a phone call triggers `visibilitychange`, `VoiceProvider.tsx:89-94`).
- **Permission Denial UX (`VoiceDock.tsx:85-117,140-148`):** Pre-permission consent dialog is well-intended, and denial offers Keypad + Upload Audio fallbacks, but provides no plain-language browser unblocking instructions (critical on Android Chrome where a single accidental "Block" permanently disables the mic).
- **Barge-In (Stop AI Speech) & Replay Audio:**
  - **No Stop/Silence Speech button:** Neither the top caption bar (`App.tsx:310-331`) nor `VoiceDock` (`VoiceDock.tsx:151-174`) lets the user stop AI speech without opening the mic.
  - **Broken Global Slow Replay (`App.tsx:320-329`):** `playback.ts` never updates `audioHelper.ts`'s `lastSpokenText`, so clicking `"Slow Voice"` after a voice reply replays stale text or nothing.
  - **Double-Slowing & Forced 0.75×:** `VoiceProvider.tsx:119` hardcodes `slowMode: true` (no normal 1.0× speed option), and both `audioHelper.ts:135` and `playback.ts:111` apply `audio.playbackRate = 0.75` **on top of** server-slowed audio (`pace: 0.75` / `"Speak slowly"`), slowing voices to `0.5625×` robotic drawl!
  - **Inconsistent Silent Toggle:** Tapping `"Voice On"` in Display & Practice switches label to `"Sound Off"` (different noun), and `visibilitychange` fails to pause ongoing TTS playback (`VoiceProvider.tsx:89-94`).
- **Visual State Machine (`VoiceDock.tsx:21-38,50-70`):** States (`Listening` / `Understanding` / `Speaking`) are rendered as tiny `text-xs` static strings without `aria-live`, without an animated waveform/pulse for `Listening`, and without a clear progress spinner for `Understanding`.

---

## 5. Phase 3: Language Lock, Speech Accuracy & Grounding Audit

### 5.1 End-to-End Language Hop Trace

| Hop | File:Line | Current Behavior | Verified Leak / Failure |
|---|---|---|---|
| **1. Initial Load & Storage** | `index.html:2`, `SessionProvider.tsx:156,171,266-274,391-399`, `LanguageStart.tsx:25` | `index.html` starts `lang="te"`, `SessionProvider` flips to `"en"` when null; `LanguageStart` defaults preview to `"en"`; sign-in doesn't PATCH server preference. | First-visit English flash; reload overwrites newly selected language back to server `me.preferred_language`. |
| **2. Frontend UI Chrome & Copy** | `i18n/{te,hi,kn,ta,ml}.json`, `f02_start:722,787`, `f04_operate:86,148`, `f05_support:777-956`, `PrivacyLock.tsx:69`, `EntryEditor.tsx:457,646` | Raw backend enums (`applicable`, `stale_or_paused`, `prepared (1/7)`, `bank_bc`, `PM_VISHWAKARMA_2023`, `udhaar_sale`) rendered directly; `sample_voice_utterance` injected single-language; Beta locales 52.2% English. | Observed live in Telugu & Hindi: English scheme names/statuses concatenated (`"FSSAI Basic Registrationapplicable"`), Telugu sample stuck in English/Hindi Work input. |
| **3. API Request Layer** | `frontend/src/api/client.ts:187-213` | Zero `Accept-Language` header; only 6 of 69 client methods send `language_code` / `preferred_language`. | 63 endpoints have zero request-level language signal; `scenario_name`, `offeringName`, `unit: "kg"` hardcoded English. |
| **4. STT (Transcription)** | `backend/app/api/v1/compiler.py:120,187-190`, `providers.py:257-313`, `mock_adapters.py:40-41` | Unauth endpoint defaults `language_hint="unknown"`; Gemini prompt has no script lock and maps `"unknown" -> "te-IN"`; Whisper drops `language_hint`; Sarvam runs unconstrained auto-detect. | Short/numeric utterances flip language or output Romanized text (`"padi tiffinlu"`), breaking downstream Unicode script regexes (`amounts.ts:409-418`). |
| **5. LLM Extraction & Templates** | `compiler.py:302-364,447-455`, `action_compiler.yaml:3-14`, `pipeline.py:172,228-291,352` | `/draft` ignores `payload.language_code`; prompt has no native-script lock; `clarification_te` injects English `input_cost_labels["en"]`; `readback_te/hi` injects raw English `action_type` (`"expense"`, `"udhaar_sale"`). | Mixed-script Telugu/Hindi responses (`"₹600.00 (udhaar_sale) दर्ज करने की पुष्टि करें।"`) that then poison TTS pronunciation. |
| **6. Policy RAG & OCR** | `policy.py:122`, `rag_explainer.py:38,59-66`, `policy_explainer.yaml:7`, `providers.py:669-681`, `demo_seed.py:265` | RAG embeds English-only string against English-only chunks (`content_te=None`), concatenates English `{guardrail}` onto `cited_te`; OCR prompt has no script lock or simplicity rule; Hindi absent from policy/pilot/repair/PDF. | Telugu users get English citations & guardrails; Hindi users fall back to English on policies, options, daily actions, and Business Pack. |
| **7. TTS Synthesis** | `providers.py:384,399-444`, `VoiceProvider.tsx:144-153` | Gemini TTS drops `language_code` when `slow_mode=False`, hardcodes voice `"Kore"`; Sarvam gets unnormalized short codes; `VoiceProvider` speaks language-switch notice with stale language closure. | Gemini TTS guesses language from text, flipping to English whenever digits, acronyms (`FSSAI`/`GST`), or leaked English words appear. |

### 5.2 RAG, Domain Packs, Policy Accuracy & OCR Grounding Findings
1. **RAG Architecture Reality:** `domain_packs/` are never indexed. `policy_corpus/rules_seed.json` creates **9 total rows (1 `PolicyChunk` per rule, `chunk_index=0`, English-only, `content_te=None`)** (`demo_seed.py:255-269`). Filtering `WHERE rule_code == X` (`rag_explainer.py:40`) makes `pgvector` HNSW cosine search a strict 1-row no-op. No similarity cutoff, no hybrid/BM25 fallback, and vector-space mismatch between `MockEmbeddingAdapter` (SHA-256 token hash), `nomic-embed-text`, and `gemini-embedding-001` (`providers.py:67-72,98-116`) goes undetected.
2. **Cross-Lingual Retrieval Failure:** No free-form Q&A retrieval exists. If Indic/Tenglish/Hinglish text were passed to `retrieve_grounded_chunks`, `MockEmbeddingAdapter` has 0% cross-lingual match and `nomic-embed-text` degrades sharply; even `gemini-embedding-001` returns only `PolicyChunk.content_en` (`rag_explainer.py:38`).
3. **Indian Policy Accuracy Audit (`policy_corpus/rules_seed.json` & `backend/app/services/policy/evaluator.py`):**
   - **Wrong (`GST_TRIAGE_CGST`, `evaluator.py:293-344`):** Unconditionally applies ₹40L goods threshold with no `state` parameter. **Telangana** (the app's own Hyderabad pilot state) opted out under CBIC Notification 10/2019-Central Tax and uses **₹20L** for goods (4 NE states use ₹10L). Also misapplies CGST Sec 9(5) 5% aggregator rule to retail goods marketplaces.
   - **Stale (`PM_SVANIDHI_2020`, `rules_seed.json:98-124`, `evaluator.py:217-226`):** Quotes old ₹10k/₹20k/₹50k tranches & ULB-only scope instead of restructured 2025 tranches (**₹15k / ₹25k / ₹50k** + **₹30k UPI-linked RuPay credit card** + peri-urban/census towns).
   - **Incomplete (`PM_VISHWAKARMA_2023`, `rules_seed.json:72-87`, `care_repair.json:48-51`):** Lists 13 of 18 eligible trades (omitting Boat Maker, Armourer, Hammer & Tool Kit Maker, Mason/Rajmistri, Fishing Net Maker) and maps ineligible `care_repair` chips (`beauty_parlour`, `appliance_repair`, `elder_child_care`).
   - **Orphaned & Unverified:** `DPDP_ACT_RULES_2025` is in zero domain packs and has no evaluator branch (`evaluator.py:388-393`); all 9 rules have `source_sha256: "PENDING_QA2_PDF_HASH"` and missing `policy_corpus/archived_pdfs/`.
   - **Accurate 2025–2026 rules verified:** `FSSAI_REG_2026` (₹1.5 Cr Basic Registration effective Apr 2026; minor label fix: >₹50 Cr is Central Licence), `UDYAM_MICRO_2025` (₹2.5 Cr inv / ₹10 Cr turnover), `PMMY_MUDRA` (Tarun+ ₹20L).
4. **Structured JSON & OCR Parsing Fragility:**
   - Neither LLM nor VLM uses Gemini `responseSchema` strict mode (`providers.py:553,702` only set `responseMimeType: "application/json"`).
   - `_parse_json_dict` (`providers.py:54-64`) swallows all JSON parse errors and returns `{"raw_text": ..., "note": ...}`; for VLM (`providers.py:736-742`), this populates a generic Telugu string that masks English/Hindi failures (`documents.py:134-141`) while merging raw text into `extracted_fields`.
   - `pipeline.py:312,389` coerces unknown LLM action types (including valid `"owner_draw"`!) to `"expense"`.
   - OCR prompt (`providers.py:669-681`) has zero check for blurry/dark/cropped/handwritten/regional-script photos and no confidence/retry instruction; `documents.py:103` regex misses `Rs.`/`INR`/`రూ.`/`रु.`.

### 5.3 Eval Suite Audit (`evals/`, `backend/tests/`, `frontend/`)
- **What IS tested well:** Backend pure-Python `Decimal` math, RLS tenant isolation (`test_security_privacy.py`), preview-hash replay/expiry binding (`test_money_safety.py`), OpenAPI schema equality (`test_openapi_contract.py`), and i18n key parity (`LocaleParity.test.ts`).
- **Critical Blind Spots:**
  1. **Zero real speech/audio evals:** No `.wav`/`.webm` clips, no kitchen/street noise, no Romanized Tenglish/Hinglish (`"aaj char sau sabji"`, `"padi tiffinlu"`), no lakhs/colloquial compounds (`"మూడున్నర వందలు"`, `"पौने दो सौ"`).
  2. **Zero live language-lock & script-purity tests:** `LocaleParity.test.ts` checks key existence, NOT whether `te`/`hi` responses leak English tokens or switch scripts across multi-turn interactions.
  3. **Zero real-image OCR tests:** All backend doc tests POST clean English `ocr_text` strings (`test_security_privacy.py:42-46`) or 12-byte fake JPEGs (`test_live_provider_adapters.py:177`); zero blurry/dark/Telugu/Hindi bill photos.
  4. **Zero policy accuracy / cross-lingual RAG tests:** No Telangana ₹20L GST test, no updated PM SVANidhi test, no Telugu/Hindi RAG query test, no test catching F02's fabricated facts.
  5. **Zero dual-profile collision tests:** Never tests `"मत लिखो"`/`"don't save"` negation commit, manual item edit + voice numeric correction, multi-draft preservation, or clarification flows in `VoiceProvider`.
  6. **Zero latency, `429`, offline-SW, `360×800`, or accessibility tests:** Zero `@axe-core/playwright`, zero `<48px` target assertions, zero contrast checks, zero `429`/3G timeout simulations, and `offline_recovery.spec.ts` aborts one route rather than testing true `setOffline(true)` PWA reload.

---

## 6. Phase 4: Latency Waterfall & Reliability Audit

### 6.1 End-to-End Latency Waterfalls

#### A. Voice Turn Waterfall (Speak → Confirm → Receipt)
| Step | Endpoint / Code | Measured / Estimated Latency | Bottleneck Root Cause |
|---|---|---:|---|
| 1. Record & Stop | `capture.ts:50-61` | User-paced (unbounded) | No VAD auto-stop; ~128kbps uncompressed Opus; no max duration cap. |
| 2. Upload + STT | `POST /v1/compiler/transcribe-audio` (`compiler.py:179`) | `[INFERRED: 1.5s–3.5s on 3G + live Gemini]` | Full `file.read()` → base64 (+33%) → fresh `httpx.AsyncClient` TLS handshake (`providers.py:136`). |
| 3. LLM Draft | `POST /v1/compiler/draft` (`compiler.py:297`) | **301 ms** (measured live locally; `[INFERRED: 2.0s–4.5s live Gemini]`) | Separate round-trip from STT (never combined into single multimodal audio→JSON call); fresh TLS handshake; unstreamed. |
| 4. Preview Hash | `POST /v1/compiler/preview` (`compiler.py:413`) | `[INFERRED: 80–250ms]` | Fired on every single keystroke with zero debounce (`EntryEditor.tsx:106-187`); runs 2 DB queries. |
| 5. Readback TTS | `POST /v1/compiler/tts` (`compiler.py:245`) | `[INFERRED: 2.0s–3.5s live Gemini]` | Fresh TLS handshake; uncached; base64 decode PCM → sync `wave.open` → re-base64 JSON instead of streaming binary audio. |
| 6. Commit + Receipt TTS | `POST /v1/compiler/commit` + `/tts` | `[INFERRED: 2.2s–4.0s]` | Second uncached TTS call; confirm TTS runs *before* commit call (`VoiceProvider.tsx:211-212`). |
| **Total Turn** | **6 serial round-trips** | **`[INFERRED: ~8s–15s on live Gemini + 3G]`** | Collapsible to **~2.0–3.5s** via single audio→JSON call + pooled `httpx.AsyncClient` + cached/streamed TTS + debounced preview. |

#### B. Bill / Letter OCR Turn Waterfall
| Step | Endpoint / Code | Bottleneck Root Cause |
|---|---|---|
| 1. Capture / Upload | `f05_support/index.tsx:344-391,631` | Zero client-side canvas resize/JPEG compression — uploads raw 4–12 MB camera photos (`[INFERRED: 10s–40s on 3G]`). |
| 2. Server Read & Base64 | `documents.py:264`, `providers.py:692` | Full RAM `await file.read()` with no size cap; sync base64 encoding on event loop. |
| 3. Vision Extraction | `providers.py:669-705` | Requests full summaries in **all 3 languages (`te`, `hi`, `en`)** on every scan (~3× output decode time) instead of active language only; fresh TLS client; unstreamed. |

#### C. Unnecessary Blocking API Calls on Simple UI Clicks
| User Action | Current Network Trigger (Observed Live + Code) | Issue |
|---|---|---|
| Initial Page Load | 5 GETs fired **twice** in dev (`StrictMode`): `/config/bootstrap`, `/auth/me` (404), `/business-profile`, `/capital-firewall` (404), `/consents` | `404` on `/auth/me` leaves dead JWT active, breaking downstream tabs. |
| Tap `Work` tab | 5 GETs fired immediately (×2 in dev): `/inventory`, `/shopping-list`, `/orders`, `/daily-actions`, `/udhaar` (**500 + CORS**) | Uncached on every tab switch; `handleTriggerPlanRepair` triggers a **double refetch** of all 5 (`f04_operate/index.tsx:198,222,593`). |
| Tap `Money` tab | `POST /v1/finance/what-if` (**500 + CORS**) + `GET /v1/finance/scenarios` | Clicking any shock pill clears KPIs to `null` and re-POSTs un-debounced. |
| Type 1 digit in Turnover (`Help`) | `POST /v1/policy/screen-all` on **every keystroke** (`f05_support/index.tsx:195-233`) → **5–6 serial Gemini embedding calls + 5–6 DB sessions** per keystroke! | Typing `"500000"` (6 digits) triggers **30–36 external Gemini embedding API calls**! |
| Tap `+/- ₹1,000` (`Start`) | `POST /v1/context/capital-firewall/preview` per tap (`f01_understand/index.tsx:139-157`) | Pure `max(0, total - reserve)` subtraction making a network round-trip on every tap. |
| Tap `30 Family Replies` (`Check Demand`) | **30 sequential `POST /v1/pilot/evidence`** + `GET /score` (`f02_start/index.tsx:650-666`) | 31 serial round-trips from 1 button click. |
| Tap `Reset Persona` (`/qa`) | `POST /v1/qa/reset-persona` (`qa.py:69` -> `demo_seed.py:623`) | Runs **9 serial external Gemini embedding calls** on every persona reset. |
| Download PDF (`Help`) | `GET /v1/documents/business-pack/pdf` (`documents.py:499-508`) | Renders the full FPDF document **twice** synchronously on the event loop. |

### 6.2 Failure, Rate-Limit (`429`) & Slow-3G Resilience Gaps
- **Zero `429 RESOURCE_EXHAUSTED` retry/backoff or fallback chain** in `backend/app/services/gateways/providers.py:119-142` (flat 30s timeout, zero `Retry-After`, zero Flash → Flash-Lite → local/browser fallback).
- **Empty Gemini candidates crash with `IndexError` -> HTTP 500** (`providers.py:422-425,327,460,582,609,717,731`), bypassing `except (httpx.HTTPError, RuntimeError)`.
- **Unplayable TTS fallback in dev:** `mock_adapters.py:74` returns a 12-byte truncated WAV header (`RIFF$...WAVEfmt `) with no `data` chunk, failing browser audio decoding.
- **Indefinite frontend hangs:** `frontend/src/api/client.ts:209-213` sets no `AbortSignal.timeout` on 68 of 69 endpoints; `EntryEditor.tsx:388-398` (`handleReverseReceipt`) has no `try/catch`; zero `ErrorBoundary` in `frontend/src/`.
- **Raw English errors leak to users:** Backend `422`/`500`/`HTTPException` (`security.py:80-94`, `auth.py:51,117`) are English-only; `SahayakError` lacks `message_hi`; `f04_operate/index.tsx:431` renders raw `err.message`; `requestPolicy.ts:157` only detects Chrome's `"fetch"` message (missing Safari `"Load failed"` / Firefox `"NetworkError"`).
- **Broken offline queue hash:** `EntryEditor.tsx:331` and `f04_operate/index.tsx:399` enqueue offline records with `preview_hash: "0".repeat(64)`, guaranteeing server rejection upon reconnect.

---

## 7. Phase 5: UX, Cognitive Load & Anti-"AI-Slop" Visual Design Audit

### 7.1 Live Screen-by-Screen Cognitive Load & Mobile (`360×800`) Audit
*(Verified live at `http://127.0.0.1:5173/` at `1440×900` and `360×800`, cross-checked against JSX/CSS and `final_step_90.png`)*

| Screen | Controls (360px) | `<48px` Targets (360px) | Inputs Missing `<label>` | Clutter, Formatting, Language & Accessibility Defects |
|---|---:|---:|---:|---|
| **Home** (`HomeScreen.tsx` + `App.tsx`) | **40** | **8** (`8×` `40×40` Listen icons) | 0 | 1,609px scroll stack; **3 duplicate Hide Money toggles** + **3 duplicate Language switchers**; generic AI `<Sparkles />` logo (`App.tsx:249`); fabricated guest `₹4,000`/`₹6,000` defaults; shared Privacy + Display cards bloat bottom of every screen. |
| **Start** (`f01_understand`) | **58** | **12** (`40×40` Listen, `44px` steppers/buttons, `56×32` switches) | 0 (no numeric input for savings) | Massive 58-control wall mixing business setup, capital firewall, QA outage/A02 test buttons, duplicated consents, and a dangerous **hardcoded `"2468"` PIN button**. |
| **Check Demand** (`f02_start`) | **34** | **2** (`40×40` Listen, `44px` Add btn) | **2** (competitor name/price) | Leaks raw rule IDs (`PM_VISHWAKARMA_2023`), legal jargon (`Sec 9(5)`), raw statuses (`applicable`, `weak`, `0 (0 ext)`), and 4 QA simulation buttons (`30 Family Replies`). |
| **My Money** (`f03_money`) | **32** | **3** (`Save`, `Listen`, `Retry` all `44px`) | N/A (read-only!) | **Severe `360px` header crush** (`final_step_90.png`): subtitle wraps into 7 single-word vertical lines (`Real / profit, / cash / in / hand, / hourly / pay`). Live `500`/CORS shows red error box. User cannot edit price/cost/units. |
| **Daily Work** (`f04_operate`) | **42** | **6–9** (`40×40` Listen, `44px` inputs & `Save Stock`) | **12** (compiler, orders, udhaar, settle, stock) | Prefilled Telugu sample stuck in English/Hindi; `"Have qty"` clips to `"Have q"`; singular grammar `"10 meal"` / `"10 భోజనం"`; tab switch doesn't scroll to top; zero `hideAmounts` masking; leaks `order.status`. |
| **Bills & Local Help** (`f05_support`) | **35** | **8** (`13×13` checkboxes, `56×32` switch, `40×40` Listen, `44px` inputs/btns) | **1** (`Yearly turnover ₹`) | 4 unrelated heavy tasks jammed into 1 page (OCR, Schemes, Business Pack, 7-step Referrals); leaks raw strings (`"FSSAI Basic Registrationapplicable"`, `"stale_or_paused"`, `"prepared (1/7)"`, `"bank_bc"`, `"csc"`, `"dic"`, `"mentor"`, `"0 tool calls"`). `"Read a Bill"` tile opens the same cluttered page. |
| **Voice & Keypad Modals** | **46 / 67** | **1** inside modal (`40×40` Listen) | 0 (`EntryEditor` labeled) | When both VoiceDock & MoneySafetyModal open on `360×640`, modal height collapses to `230px` (`MoneySafetyModal.tsx:62`); missing `counterpartyLabel` for `udhaar_sale`; hardcoded English keypad `aria-label`s; no Stop-Speech button. |
| **Privacy & PIN** (`PreferencesScreen`) | **29** | **0** | **3** (PIN/password fields) | Cleanest target sizing, but persists stale `Slow Voice` banner from prior screen and bottom shared chrome duplicates Practice Mode toggle. |
| **Language Sheet** (`LanguageSheet.tsx`) | **41** | **0** (own controls) | 0 | 3-column Beta grid clips `"മലയാളം"` at right edge at `360px`. |

### 7.2 Civic-Grade Benchmark (UX4G 3.0 · GOV.UK · Google Next Billion Users)

| Standard | Core Benchmark Requirement | Current SahayakAI Violation |
|---|---|---|
| **India UX4G 3.0 / GIGW 3.0** (`ux4g.gov.in`) | WCAG 2.1/2.2 AA (`>=4.5:1` text, `>=3:1` UI borders/focus rings), RPwD Act 2016 compliance, visible form labels, no color-only status cues, built-in DPDP 2023 plain-language consent patterns, clean mobile card patterns. | 4 contrast failures down to `1.00:1`; 45+ targets `<48px`; 18 placeholder-only inputs; raw enums without plain-language status badges; DPDP consents ignored on OCR/Voice/Business Pack. |
| **GOV.UK Design System** | **"One thing per page"** progressive disclosure; clear Back link; forgiving inline + top-summary error recovery that preserves typed data; avoid dense multi-question walls. | 39–58 controls jammed onto single screens (`Start`, `Daily Work`, `Local Help`); `Money` blanks entire KPIs on every tap; raw English/generic error messages without recovery guidance. |
| **Google Next Billion Users (NBU — Bharat)** | Colloquial regional wording (not literal/transliterated translation); single pure script; standard numerals (`0–9`) with Indian lakh/crore grouping (`₹1,50,000`, never `₹1.5k`/`₹40L`); icon + short text label pairs; equal weight for voice & touch; permanent anchored primary CTA zones; extra line-height (`>=1.65`) for Indic matras. | Transliterated bureaucracy (`"ట్రయేజ్"`, `"టర్నోవర్"`, `"లింక్డ్ రివర్సల్"`); mixed scripts; inconsistent `₹10k`/`₹40L`/`₹7812.50`; primary `Save`/`Back` stuck at top out of thumb reach; Voice siloed away from forms. |

### 7.3 Explicit Visual Bans (Enforced in Milestone 3)
- **BANNED:** Dark neon / cyberpunk gradients, purple/indigo SaaS cards, glassmorphism (`backdrop-blur`), AI sparkle/robot icons (`<Sparkles />`), floating decorative pills/badges, dense multi-column admin dashboards, robotic chat-bubble dumps, raw database/enum tokens, and persistent settings drawers bolted onto every content screen.

### 7.4 Proposed Visual Design System & Two Anti-Slop Palette Options

#### Option A — *"Seva Paper & Deep Teal"* (Civic Trust, High-Legibility Warm Ledger)
Inspired by official Indian passbooks, postal savings cards, and UX4G civic clarity — warm handmade-paper surface with calm deep teal primary actions and warm terracotta reserved strictly for the Voice/Mic trigger so the voice button is unmistakable from every screen.

| Token | Hex | Role | Verified WCAG Contrast |
|---|---|---|---|
| `--canvas` | `#FAF8F3` | Warm paper page background | — |
| `--surface` | `#FFFFFF` | Primary task cards | — |
| `--surface-subtle` | `#F0ECE3` | Secondary panels, input fills | — |
| `--ink` | `#171C1B` | Primary body & heading text | **`16.24:1`** on `#FAF8F3` / **`17.24:1`** on `#FFFFFF` |
| `--ink-muted` | `#4A5552` | Helper captions & subtitles | **`7.29:1`** on `#FAF8F3` / **`6.57:1`** on `#F0ECE3` |
| `--primary` | `#0E5E56` | Primary CTAs, active nav, confirm | **`7.62:1`** (`#FFFFFF` on `#0E5E56`) / **`7.18:1`** on `#FAF8F3` |
| `--primary-soft` | `#E4F2F0` | Selected chips, soft callouts | **`6.63:1`** (`#0E5E56` on `#E4F2F0`) |
| `--voice-accent` | `#A83B19` | Dedicated Voice/Mic CTA (Terracotta) | **`6.35:1`** (`#FFFFFF` on `#A83B19`) |
| `--caution-soft` / `--caution-ink` | `#FDF1D6` / `#6E3B00` | Practice mode, warnings, pending sync | **`8.18:1`** |
| `--danger` | `#A91D22` | Errors, stop recording, reserve breach | **`7.28:1`** (`#FFFFFF` on `#A91D22`) |
| `--border-strong` | `#737D7A` | Input borders, checkbox/switch edges | **`4.00:1`** on `#FAF8F3` (exceeds WCAG 3:1 UI) |

#### Option B — *"Khadar Cotton & Banyan Green"* (Familiar Cooperative / SHG Trust)
Refines SahayakAI's existing earthy green identity into a crisper, higher-contrast cooperative ledger aesthetic — unbleached khadar cotton surface, deeper banyan green primary actions, and warm roasted ochre for voice/highlights.

| Token | Hex | Role | Verified WCAG Contrast |
|---|---|---|---|
| `--canvas` | `#FBF9F4` | Khadar cotton page background | — |
| `--surface` | `#FFFFFF` | Primary task cards | — |
| `--surface-subtle` | `#F2EDE4` | Secondary panels, input fills | — |
| `--ink` | `#1C1917` | Primary body & heading text | **`16.62:1`** on `#FBF9F4` / **`17.49:1`** on `#FFFFFF` |
| `--ink-muted` | `#524B44` | Helper captions & subtitles | **`8.15:1`** on `#FBF9F4` / **`7.35:1`** on `#F2EDE4` |
| `--primary` | `#145A36` | Primary CTAs, active nav, confirm | **`8.25:1`** (`#FFFFFF` on `#145A36`) / **`7.84:1`** on `#FBF9F4` |
| `--primary-soft` | `#E6F3EC` | Selected chips, soft callouts | **`7.23:1`** (`#145A36` on `#E6F3EC`) |
| `--voice-accent` | `#9A4809` | Dedicated Voice/Mic CTA (Roasted Ochre) | **`6.35:1`** (`#FFFFFF` on `#9A4809`) |
| `--caution-soft` / `--caution-ink` | `#FEF0CC` / `#6B3404` | Practice mode, warnings, pending sync | **`8.76:1`** |
| `--danger` | `#A81C1C` | Errors, stop recording, reserve breach | **`7.37:1`** (`#FFFFFF` on `#A81C1C`) |
| `--border-strong` | `#7A7167` | Input borders, checkbox/switch edges | **`4.55:1`** on `#FBF9F4` (exceeds WCAG 3:1 UI) |

*(Both options pair with a fixed Dark theme and audited Sunlight High-Contrast theme where every button/badge pair is tested in CI for `>=7:1` contrast — eliminating the current `1.00:1` and `1.41:1` failures.)*

#### Typography, Spacing & Mobile-to-Desktop Layout Standards
- **Typography:** Self-hosted **`Noto Sans` + `Noto Sans Telugu` + `Noto Sans Devanagari`** (or retain self-hosted Ek Type `Anek` variable fonts if user prefers — see Decision #2 below). Enforced Indic rules: base body `16px`, minimum caption `14px` (no `12px` `text-xs` body copy), `line-height: 1.65` (`1.75` for Telugu/Devanagari matras), `letter-spacing: 0`, `font-variant-numeric: tabular-nums`, standard `0–9` numerals with `Intl.NumberFormat("en-IN")` (`₹1,50,000`, never `₹1.5k` or `₹40L`).
- **Spacing & Touch Targets:** 8px base grid (`16px` card padding, `16px` section gap, `12px` control gap). **Hard floor: `min-height: 48px; min-width: 48px`** on EVERY button, link, icon button, audio pill, checkbox wrapper, and toggle switch (primary voice/save CTAs at `56px`).
- **Layout Zones:**
  - **Mobile (`360px–639px`):** Single column; clean 56px top bar (Brand monogram — NO sparkles — + 1 Language Pill + 1 Eye/Privacy Toggle); thumb-friendly sticky bottom action bar (4 destinations + 1 unmistakable elevated **Speak** button); settings/theme/PIN moved strictly inside the Profile/Settings drawer (removed from page bottoms!).
  - **Desktop (`>=1024px`):** Responsive 2-region civic workspace (`max-w-[1040px]`): clean left sidebar nav (`240px`) + centered single-task content rail (`max-w-[680px]`), eliminating the awkward `440px` vertical strip on `1440px` monitors while keeping mobile simplicity.

### 7.5 Before → After Wireframes for Core Pages (360px Mobile)

#### 1. Home Screen
```text
BEFORE (40 controls, 1609px scroll, 3x duplicates)      AFTER (10 primary controls, ~1.1 viewports)
+------------------------------------------+            +------------------------------------------+
| [Sparkle] SahayakAI  [English v]  [Eye]  |            | [S] Sahayak        [తెలుగు v]   [Hide ₹] |
+------------------------------------------+            +------------------------------------------+
| Business Budget Left: ₹4,000   [••••]    |            | TODAY'S SAFE BUDGET           [🔊 Listen]|
| Home Savings: ₹6,000 Safe                |            | ₹4,000 left   (Home Savings ₹6,000 Safe) |
| [Record Amount]        [Privacy & PIN]   |            | [  + Record Sale / Expense  (56px)     ] |
+------------------------------------------+            +------------------------------------------+
| [Start][🔊]       [Check Demand][🔊]     |            | WHAT DO YOU WANT TO DO?                  |
| [My Money][🔊]    [Daily Work][🔊]       |            | +------------------+ +------------------+ |
| [Read a Bill][🔊] [Local Help][🔊]       |            | | [₹] Record Entry | | [📷] Read a Bill | |
+------------------------------------------+            | +------------------+ +------------------+ |
| Today's Next Steps (3 checkboxes + More) |            | | [📊] Profit Check| | [🏛️] Govt Schemes| |
| Shared Phone Privacy (3 buttons — AGAIN) |            | +------------------+ +------------------+ |
| Display & Practice (9 controls — AGAIN!) |            | [ 📋 Today's 1 Next Step (Tap to open) ] |
+------------------------------------------+            +------------------------------------------+
| Home | Work | [SPEAK] | Money | Help     |            | Home | Work | (( 🎤 SPEAK )) | Money | More |
+------------------------------------------+            +------------------------------------------+
```

#### 2. Dual-Profile Voice + Type-Anywhere Entry / Form Screen
```text
BEFORE (Siloed modal, 230px crush, no Undo)             AFTER (Unified Sheet — Voice & Typing Equal)
+------------------------------------------+            +------------------------------------------+
| [X] Check & Save Amount            [🔊]  |            | ← Back    Record Entry   [🔊 Read Aloud] |
| [Expense][Sale][Udhaar][Advance][Draw]   |            +------------------------------------------+
| ₹120 | Item | Amount | Note              |            | Type: [Expense*] [Sale] [Credit/Udhaar]  |
| [1][2][3][4][5][6][7][8][9] (crushed)    |            |                                          |
| ---- VoiceDock overlays bottom 410px --- |            | Amount (₹)  [Voice Filled ✓] [↺ Undo]    |
| Listening... [Stop & Check]              |            | [ ₹  120                           ]     |
+------------------------------------------+            |                                          |
                                                        | What was it for?                         |
                                                        | [ Milk / పాలు                      ]     |
                                                        |                                          |
                                                        | [🎤 Tap & Speak to fill any box]         |
                                                        |  State: ● Listening... [⏹ Stop Audio]    |
                                                        +------------------------------------------+
                                                        | [ Cancel ]      [ ✓ Confirm & Save (56px)]|
                                                        +------------------------------------------+
```

#### 3. My Money (Profit & Costs) — Fixing the `360px` Crushed Header & Read-Only Trap
```text
BEFORE (final_step_90.png — crushed + broken)           AFTER ("One thing per screen", editable)
+------------------------------------------+            +------------------------------------------+
| [← Back]                                 |            | ← Back         My Money      [🔊 Listen] |
| [🧮] My      [Save] [Listen]             |            +------------------------------------------+
|      Money                               |            | TODAY'S REAL PROFIT (Verified)           |
|      Real                                |            |   ₹450 Profit   |   ₹320 Cash in Hand    |
|      profit,                             |            |   ₹90 / hour    |   Safe within ₹4,000   |
|      cash                                |            +------------------------------------------+
|      in... (7 vertical lines!)           |            | CHANGE YOUR NUMBERS (Type or Speak)      |
| [RED BOX: Could not load server calc]    |            | Price per plate (₹)   [ 100            ] |
| [Material Cost +20%] [4 Cancelled...]    |            | Cost per plate (₹)    [ 55             ] |
+------------------------------------------+            | Plates today          [ 10             ] |
                                                        | Test a risk: [Costs +20%] [4 Cancelled]  |
                                                        +------------------------------------------+
                                                        | [🎤 Speak numbers]  [ Save Snapshot ]    |
                                                        +------------------------------------------+
```

#### 4. Read a Bill (Split Out From Cluttered "Local Help")
```text
BEFORE (Jammed into 4-section F05 page)                 AFTER (Dedicated 3-Step Progressive Flow)
+------------------------------------------+            +------------------------------------------+
| Doc Consent + Photo + Injection Test Btn |            | ← Back      Read a Bill       Step 1 of 3|
| + 5 Schemes + Turnover + Checkboxes      |            +------------------------------------------+
| + Business Summary + PDF + 7-Step Help   |            | PRIVACY PROMISE (Plain Language)         |
| + Privacy Lock + Display Settings        |            | We read this bill to explain it to you.  |
+------------------------------------------+            | Hide personal Aadhaar/bank numbers first.|
                                                        | [✓] I agree to scan this bill now        |
                                                        |                                          |
                                                        | [ 📷 Take Photo ]   [ 🖼️ Choose File ]   |
                                                        | (Client resizes to <300KB before upload) |
                                                        +------------------------------------------+
                                                        | Step 2: Plain-language summary + [🔊][⏹] |
                                                        | Step 3: [✓ Confirm & Save] / [✕ Delete]  |
                                                        +------------------------------------------+
```

---

## 8. Phase 6: Blind Spots & Unspoken Risks

1. **DPDP Act 2023 Consent & Deletion Reality for Vulnerable Users:**
   - Currently, uploading a bank rejection letter or bill sends **raw unredacted images** (often containing Aadhaar, PAN, phone, account number) to external Google Gemini APIs without disclosing cloud transmission, without enforcing `document_processing` consent on the backend (`documents.py:247-311`), and without offering a user-facing **"Delete this document / Delete my server data"** flow (`consents.py:71-84` only logs `deletion_requested`, and `Clear & Exit` only wipes local browser storage).
   - **Required safeguard:** Plain-language 2-line consent card before first bill scan or voice recording ("Sent securely to read text; photo is not stored on our server"), mandatory backend consent check, field-level PII redaction before DB insert, and a working server-side document delete + account erasure job.
2. **Visual + Audio Confirmation Loop Before Financial Commit:**
   - Low-literacy users need to **see** what changed (highlighted field + large `₹` readout) AND **hear** a concise localized readback (e.g., *"₹120 పాలు ఖర్చు — సేవ్ చేయాలా?"*) BEFORE saying *"Yes"* or tapping Confirm. Today, `EntryEditor` never auto-reads the bound preview, `VoiceProvider` doesn't require readback before `"confirm"`, and there is no 1-tap **Undo / Re-speak** on voice-filled fields.
3. **State Persistence Across Accidental Refresh or Incoming Phone Call:**
   - On budget Android phones (2–3 GB RAM), answering a 30-second phone call routinely causes Android Chrome to kill background tabs. Today, **active route, unsaved draft, onboarding edits, F01–F05 form inputs, and lock state are all lost** (`offline/db.ts`'s `drafts` store is dead code!), and `visibilitychange` silently cancels active recordings without pausing TTS.
   - **Required safeguard:** Persist active view in URL hash/path, auto-save unsaved drafts & form progress to IndexedDB (`drafts` store) every 500ms, persist `locked` flag in `sessionStorage`/`localStorage` (and ideally clear/encrypt token on lock so refresh NEVER bypasses PIN), pause TTS on `visibilitychange`, and auto-finalize short recordings instead of discarding them.
4. **Live Hackathon Demo Resilience Playbook (When Gemini Free Tier Spikes to `429`):**
   - Right now, a `429` burst during live judging will: (a) make TTS return unplayable 12-byte WAV stubs (dev) or `500` (staging/prod), (b) make Voice Draft silently fabricate `₹100.00`, (c) stall OCR for 30s then return `₹0`, and (d) burn 5–9 quota calls on a single Schemes screen or Persona Reset.
   - **Required safeguard:**
     1. **Pre-cached real spoken audio (MP3/Opus)** for all static UI greetings, card descriptions, confirmations, and error prompts in `te`, `hi`, `en` (plus browser `speechSynthesis` fallback when server TTS returns `429` — NEVER a 12-byte corrupt WAV).
     2. **Automatic backend model fallback chain** on `429`/`503`/timeout: Primary Gemini Flash → Gemini Flash-Lite → deterministic/local fallback with explicit localized user notice (never silent `₹100` fabrication!).
     3. **In-memory LRU cache** for TTS phrases, `load_policy_corpus()`, and static policy chunk retrieval (cuts `/policy/screen-all` & `/qa/reset-persona` embedding API calls from 5–9 down to **0**).
     4. **One-click Demo Health Preflight** inside `/qa` verifying DB seed integrity, zero orphaned tokens, and live provider quota status before stepping on stage.

---

## 9. Phased Rebuild Plan (4 Strictly Scoped Milestones)

### Milestone 1: Codebase Cleanup, Dead-Code Removal & Boundary Hygiene
- **Goal:** Shrink surface area, remove all dead/duplicate code & production QA harnesses, fix live `500`/CORS & stale-session bugs, and lock down unauthenticated proxies.
- **Concrete Scope:**
  1. Delete all `SAFE DELETE` files/symbols from §3.2 (`frontend/debug.log`, `TaskTile.tsx`, `wav.ts`, unused `@radix-ui/react-tabs`, 36 fake beep `.wav`s, dead `--color-*` tokens, 60 dead i18n keys, dead backend helpers & YAML blocks).
  2. Move all embedded QA harness buttons out of `F01`, `F02`, `F05` into `/qa` or test fixtures; remove hardcoded `"2468"` PIN button (`f01_understand/index.tsx:299`) and `isDevDemoAllowed` offline default (`App.tsx:229-231`).
  3. Fix live `500` + CORS cascade: clear token on `404 FOUNDER_NOT_FOUND` in `SessionProvider.tsx:303`; guard `.scalar_one()` in `auth.py:208` & `ops.py:430` with 401/404 `SahayakError`; add global unhandled-exception handler inside `core/exceptions.py` so CORS headers are preserved on all errors; add React `ErrorBoundary`.
  4. Consolidate `*_PROVIDER`/`*_MODEL` env vars, fix `"sarvam_vision"` Arena prefix (`arena.py:151`), load support resources solely from `policy_corpus/district_contacts_template.json` (deduplicating mentor rows), and require auth/rate-limiting on `/compiler/transcribe*`, `/compiler/tts`, `/policy/screen-all`, `/telemetry/*`, and `/qa/*`.
- **Exit Gate:** `pytest`, `vitest`, `export_openapi.py --check`, `npm run generate:api` zero drift, zero CORS/500 console errors on live `http://127.0.0.1:5173/`.

### Milestone 2: Language Lock, Latency Optimization & Accuracy/Grounding Hardening
- **Goal:** 100% pure Tier-1 language lock (`te`, `hi`, `en`), sub-3.5s voice turn latency, accurate Indian policy rules, working multi-provider OCR, and `429`/3G resilience.
- **Concrete Scope:**
  1. **End-to-End Language Lock:** Pass `Accept-Language` + explicit `language_code` across all endpoints; sync `PATCH /v1/auth/preferences` on login/selection; fix `VoiceProvider` stale closure; pass explicit `languageCode` + script-lock directives to Gemini TTS/ASR/LLM/VLM; fix `input_cost_labels["te"]` in `pipeline.py:172,352`, localized action-type labels in `compiler.py:447-455`, localized guardrails in `policy_explainer.yaml`, and full Hindi (`hi`) parity across `SahayakError`, policy, pilot, plan repair, referrals, and `pickLocalized`.
  2. **Latency & Resilience:** Shared app-lifespan `httpx.AsyncClient` pool; add single combined `POST /v1/compiler/voice-turn` (multimodal audio → structured JSON) + binary streaming TTS with server LRU cache; add `@lru_cache` to `load_policy_corpus()`; eliminate N+1 embedding calls in `/policy/screen-all` & `/qa/reset-persona`; debounce frontend previews/turnover (400ms) with `AbortController`; add client-side canvas image resize/compression (`<=300KB` JPEG) for OCR; add global 15s fetch timeout, `429`/`503` exponential backoff + model fallback chain, safe `candidates` parsing (no `IndexError`), and delete the silent `₹100.00` fallback (`pipeline.py:296-307`).
  3. **OCR, Policy & Privacy Hardening:** Attach `image_bytes` for `sarvam_vision`/`openai` (`providers.py:706-732`); use Gemini `responseSchema` strict mode; add photo legibility/retry check & `Rs.`/`INR`/`రూ.`/`रु.` parsing; redact all DB-persisted OCR fields + formatted phone numbers; enforce DPDP consents server-side; fix Telangana ₹20L GST state threshold, 2025 PM SVANidhi tranches, PM Vishwakarma 18 trades, and `DPDP_ACT_RULES_2025` rule wiring; remove F02 fabricated compliance facts (`f02_start/index.tsx:438-455`).
- **Exit Gate:** Live tests in `te`, `hi`, `en` show 0 mixed-language strings, 0 English TTS flips, `429` mock triggers clean localized fallback without hanging, and `/policy/screen-all` executes in `<150ms` with accurate Telangana GST output.

### Milestone 3: Dual-Profile (Voice-Only + Type-Anywhere) Engine & Anti-Slop Civic UI Rebuild
- **Goal:** First-class non-colliding Voice + Manual interaction across all core screens, paired with a clean, low-cognitive-load civic UI following UX4G 3.0, GOV.UK, and Google NBU principles.
- **Concrete Scope:**
  1. **Dual-Profile Voice Engine:** Fix `STOP_CANCEL_RE` precedence BEFORE `CONFIRM_RE` (`interpret.ts:116-129`); fix `inferItemLabel` so numeric corrections never overwrite manual items; introduce revision-guarded voice-to-field updates (`baseRevision` check so in-flight ASR never clobbers manual keystrokes); route voice cleanly to active screen/form fields (Entry, Money inputs, Work orders/Udhaar, Schemes turnover); preserve multi-draft queues (`drafts[0..N]`) and interactive clarification chips; highlight voice-updated fields with 1-tap **Undo / Re-speak** and mandatory visual+audio confirmation before commit.
  2. **Unified Audio & Mic Ergonomics:** Merge `audioHelper.ts` + `playback.ts` into one `AudioOrchestrator`; add `echoCancellation`/`noiseSuppression`/`autoGainControl` + Web Audio volume meter + configurable silence auto-stop + max-duration guard; add dedicated **Stop Speech (barge-in)** button and working **Replay / Slow Replay** button (remove double-slowing `0.75 × 0.75`).
  3. **Anti-Slop Civic UI Rebuild:** Apply the chosen color theme (Option A or B) with verified WCAG AA/AAA tokens across Light/Dark/High-Contrast; replace `<Sparkles />` logo; enforce `>=48×48px` touch targets and visible `<label>`s everywhere; strip persistent Privacy/Display bloat from page bottoms into Settings; split `Read a Bill` into its own 3-step progressive flow; make `My Money` inputs directly editable and fix `360px` header wrapping; localize every enum (`applicable`, `bank_bc`, `udhaar_sale`, etc.) and standardize `en-IN` currency formatting; implement responsive desktop workspace (`max-w-[1040px]`); fix shared-phone PIN lock persistence across page refresh + `hideAmounts` across all views/TTS + IDB draft auto-save across phone calls.
- **Exit Gate:** Manual + automated walkthrough confirms Voice-Only and Type-Anywhere never fight, zero `<48px` controls, zero contrast failures, zero raw enums, and refresh preserves PIN lock & unsaved drafts.

### Milestone 4: Playwright Mobile (`360×800`) + Desktop Verification & Real Eval Suite
- **Goal:** Replace fake mock benchmarks with real end-to-end verification across devices, languages, accessibility, and failure modes.
- **Concrete Scope:**
  1. Add Playwright specs at **`360×800` Android** and **`1440×900` Desktop** across `te`, `hi`, `en` asserting: zero horizontal overflow, zero `<48×48px` visible interactive targets, zero `@axe-core/playwright` WCAG AA violations (all 3 themes), and real `context.setOffline(true)` PWA reload + sync recovery.
  2. Rebuild `evals/run_model_arena.py` to actually evaluate LLM structured JSON output (never discarding `structured_payload`), add a real **code-mixed Tenglish/Hinglish/Telugu/Hindi evaluation dataset** (including negation safety `"मत लिखो"`/`"don't save"`, multi-drafts, spoken numerals, script-purity assertions), and add a **bill/letter OCR image test fixture set** (blurry, low-light, Telugu/Hindi mixed, PII redaction verification).
  3. Add backend `429`/timeout resilience unit tests, Telangana ₹20L GST + 2025 PM SVANidhi policy tests, and live pre-demo health check in `/qa`.
- **Exit Gate:** 100% green CI across `pytest`, `vitest`, Playwright `360×800` + `1440×900` + `axe-core`, and real non-dry-run eval scorecard.

---

## 10. Five Sharp Product Decisions Needed Before Milestone 1

1. **Visual Theme Choice (Option A vs. Option B):** Do you want **Option A — *Seva Paper & Deep Teal*** (warm paper `#FAF8F3`, deep civic teal `#0E5E56`, terracotta voice trigger `#A83B19`) or **Option B — *Khadar Cotton & Banyan Green*** (cotton `#FBF9F4`, deeper banyan green `#145A36`, roasted ochre voice trigger `#9A4809`)?
2. **Indic Typography Stack:** Should we switch Tier-1 fonts to **`Noto Sans` + `Noto Sans Telugu` + `Noto Sans Devanagari`** (widest civic familiarity & UX4G alignment) or keep self-hosted **Ek Type `Anek` Variable** fonts (already bundled in `frontend/package.json` and referenced in `AGENTS.md`)?
3. **Chat / Free-Form Q&A Scope:** Currently the backend has **zero** general conversational Q&A endpoint (voice only compiles ledger entries or navigates views). Should Milestone 2–3 add a grounded free-form **Voice Q&A assistant** backed by `policy_corpus/` + `domain_packs/` (with strict refusal when outside corpus), OR stay strictly a task-oriented voice-guided business/ledger tool?
4. **Auth & Guest Mode Policy for Voice/TTS/Schemes:** Endpoints `/v1/compiler/transcribe*`, `/v1/compiler/tts`, and `/v1/policy/screen-all` are currently public (unauthenticated) so Guest Mode works before sign-in, which exposes Gemini Free Tier quota to abuse. Should we keep Guest Mode working via **per-IP rate limits + browser/static audio fallback**, or require sign-in before live Gemini calls?
5. **Non-Tier-1 Beta Languages (`kn`, `ta`, `ml`):** Since `kn.json`, `ta.json`, and `ml.json` are currently **52.2% untranslated English** and `"മലയാളം"` clips at `360px`, should we keep them behind *"More languages (Beta)"* with an explicit "Partial translation" note (per `AGENTS.md`), or hide them from the UI until Tier-1 (`te`, `hi`, `en`) reaches 100% parity?
