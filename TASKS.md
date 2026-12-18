# SahayakAI — Phased Execution Plan & Team Ownership (`TASKS.md`)

No phase closes until its **Exit Gate** passes in CI on `main`.  
After every backend route/schema change, re-export `backend/openapi.json` (`uv run python scripts/export_openapi.py`) and regenerate frontend types (`npm run generate:api`).

---

## Team Ownership Split

| Role | Primary Ownership |
|---|---|
| **Dev 1** | Backend (`FastAPI`, PostgreSQL 16 + Alembic, RLS/auth, pure-Python `Decimal` finance engine, versioned policy engine, single orchestrator, Action Compiler, Plan Repair, doc-injection sandbox, Business Pack PDF, telemetry). |
| **Dev 2** | Frontend PWA (`React 18 + TS + Vite`, Tailwind + Radix UI, `Noto Sans Telugu`, `320px/375px/1024px/1440px`, Light/Dark/High-Contrast, 6-card Simple Mode, voice/keypad Money Safety Modal, ₹100 practice sandbox, camera upload, storefront, IndexedDB offline sync & cache purge). |
| **QA 1** | Automated CI (`.github/workflows/ci.yml`), `pytest` unit/contract/RLS suites, OpenAPI drift check, Playwright responsive/theme/a11y E2E, automated adversarial suite (`A01–A20`), red-team injection & auth tests. |
| **QA 2** | 40–60 utterance Telugu–English ASR/TTS benchmark, primary-source policy PDF archive & provenance audit, real district contact verification (`mentor`, `shg`, `csc`, `dic`, `bank_bc`), 3–5 user comparative usability study, human-scored teach-back eval, unit-cost/latency report, 3-minute Lakshmi demo. |

---

## Phase 0 — Environment, Contracts, Schema/RLS, Gateways & Harness

- [x] **Dev 1:** Bootstrap FastAPI + `uv` (Python 3.12) + PostgreSQL 16 (`pgvector`) + Alembic; write initial migration `0001_initial_schema_and_rls` for all 17 domain tables + `telemetry_events` with `FORCE ROW LEVEL SECURITY` and non-superuser `sahayak_app` role; implement swappable `ModelGateway`, `SpeechAdapter`, `TTSAdapter`, `VisionAdapter` + mock adapters; add `services/finance/` pure-`Decimal` core, `services/policy/` auditable rule loader/evaluator, `services/compiler/` preview-hash binder, `services/docs/` sandbox & redactor, telemetry logger; mount all 12 `/v1/*` routers; export `backend/openapi.json`.
- [x] **Dev 2:** Bootstrap React 18 + TypeScript + Vite PWA with Tailwind + Radix UI, Workbox service worker shell, offline `@fontsource/noto-sans-telugu`, Light/Dark/High-Contrast tokens, 6-card `SimpleModeGrid`, `MoneySafetyModal`, `PracticeBanner`, `PrivacyLock`, IndexedDB offline layer (`idb`), typed OpenAPI client, and Playwright responsive harness (`320px`, `375px`, `1024px`, `1440px`).
- [x] **QA 1:** Configure `.github/workflows/ci.yml` (`pytest`, Alembic migration, OpenAPI drift check, Vitest, Vite build, Playwright viewport/theme matrix); scaffold full `A01–A20` adversarial test suite with AST architecture boundary tests.
- [ ] **QA 2:** Populate `evals/telugu_benchmark_template.json` with 40–60 consenting speaker utterances to select ASR/TTS provider; archive primary-source policy PDFs with SHA-256 checksums in `policy_corpus/`; verify 1 real district contact per category in `policy_corpus/district_contacts_template.json`.

**Phase 0 Exit Gate:** `docker compose up -d` boots cleanly; `uv run pytest` passes; `openapi.json` sync check passes; `npm run build` and Playwright 12-cell viewport×theme matrix pass; commit as `chore: phase-0 foundation and contracts`.

---

## Phase 1 — Accessible Onboarding, Founder Context & Capital Firewall (Flow `F01`)

- [x] **Dev 1:** Managed auth + rate-limited PIN lock/unlock/recovery, `founder_context` CRUD with provenance states (`confirmed`, `proposed`, `inferred`, `expired`, `disputed`), `A20` guard blocking inference overwrites of confirmed facts, Household Capital Reserve rules (`₹6,000` reserve out of `₹10,000` savings → `₹4,000` business limit), granular DPDP-aligned `consents` API. Re-export `backend/openapi.json`.
- [x] **Dev 2:** Interactive 6-card Simple Mode (illustrated cards, Telugu labels + audio playback, slow replay, repeat button, silent text mode), reusable `MoneySafetyModal` (spoken + visual readback, keypad edit invalidating preview, undo), fictional `₹100` practice sandbox (zero DB writes), masked balances toggle, inactivity PIN lock, and full logout cache purge.
- [x] **QA 1:** Promote adversarial tests to blocking pass: `A01` (₹1,500 vs ₹15,000 blocked until exact confirmation), `A02` (reserve warning without blocking real expense), `A15` (cross-account PostgreSQL RLS denied), `A17` (ASR outage keypad fallback), `A20` (inference cannot overwrite confirmed fact); run Playwright a11y/contrast checks.
- [ ] **QA 2:** Verify Telugu audio clarity, keypad usability on a real budget Android phone, and zero sensitive cache remaining after logout/account switch.

**Phase 1 Exit Gate:** Onboarding completes without typing; `A01`, `A02`, `A15`, `A17`, `A20` pass in CI; zero contrast/overflow defects at `320px` and `375px`.

---

## Phase 2 — Pre-Activity Compliance, Pressure-Test & 7-Day Pilot (Flow `F02`)

- [x] **Dev 1:** Deterministic pre-activity compliance triage (FSSAI KoB/capacity/channel + GST threshold/Sec 9(5)), constraint-based 3 home-food option generator (bounded by daily hours & ₹4,000 limit), `competitor_observations` bottom-up demand range, 7-day pilot generator (Telugu menu card, neighbourhood script, short survey), `pilot_evidence` scoring engine (dedup by `response_uid`, family-bias flag, separating casual interest from fulfilled paid orders, refund exclusion). Re-export `backend/openapi.json`.
- [x] **Dev 2:** Competitor price/capacity capture cards, mandatory pre-selling compliance alert screen, shareable Telugu WhatsApp pre-order card + printable outreach card + short survey form, Evidence-Quality meter.
- [x] **QA 1:** Promote adversarial tests to blocking pass: `A03` (30 casual/family replies + 0 paid orders flagged weak), `A04` (duplicates/refunds excluded), `A05` (paid food sales trigger compliance check first), `A09` (missing/stale/paused policy returns `missing_facts` / `stale_or_paused`).
- [ ] **QA 2:** Audit every seeded FSSAI and GST rule against archived official PDFs; confirm zero fabricated local market statistics.

**Phase 2 Exit Gate:** Flow `F02` end-to-end passes; `A03`, `A04`, `A05`, `A09` green in CI; QA 2 signs off compliance rule provenance.

---

## Phase 3 — Deterministic Finance Engine, What-If & Adaptive Teach-Back (Flow `F03`)

- [x] **Dev 1:** Complete pure-Python `Decimal` finance engine (unit economics, margins, break-even, working capital, wastage, cash vs. profit, customer advances as liabilities, credit sales, owner draw vs. expense, founder labour & hourly pay with zero-hour guard, +20% cost shock, committed vs. recoverable cancellation loss); wire plain-Telugu what-if explainer and optional non-blocking Adaptive Teach-Back. Re-export `backend/openapi.json`.
- [x] **Dev 2:** Voice What-If screen, visual breakdown cards (Cash on Hand vs. Actual Profit vs. Hourly Pay), Capital Reserve gauge, one-tap/voice Teach-Back prompt with `"Skip"` and `"Explain Simpler"` options.
- [x] **QA 1:** Add comprehensive `pytest` `Decimal` fixtures; promote to blocking pass: `A06` (+20% shock), `A07` (hourly pay & zero-hour guard), `A13` (wrong teach-back simplifies without blocking), `A14` (4 cancelled orders pre-shop = ₹180 profit vs. post-shop = ₹100 loss), `A16` (unsupported LLM math rejected/replaced; zero LLM numbers reach UI).
- [ ] **QA 2:** Human-scored verification of Telugu financial explanations and teach-back clarity (never let an LLM grade its own clarity).

**Phase 3 Exit Gate:** 100% deterministic math fixture pass rate; `A06`, `A07`, `A13`, `A14`, `A16` green; zero LLM-computed numbers reach the UI.

---

## Phase 4 — Business Action Compiler, Daily Ops, Offline Queue & Plan Repair (Flow `F04`)

- [x] **Dev 1:** Complete 6-step Action Compiler pipeline (`ambiguity check → typed draft → bound preview → atomic commit → linked reversals`), deterministic stock-aware shopping list (`orders * recipe - stock_on_hand`), Telugu customer messages & public shareable menu storefront API, event-driven Plan Repair (`daily_actions` refresh on cancellation/cost shock), and idempotent `/v1/sync` batch endpoint. Re-export `backend/openapi.json`.
- [x] **Dev 2:** Daily voice-ops screen, Order & Expense draft review cards with keypad edits, Ingredient Shopping List, shareable mobile menu storefront, Plan Repair `"Tomorrow's 3 Actions"` view, IndexedDB offline queue with `Pending Sync` badges, reauth on reconnect, and rejected-draft recovery.
- [x] **QA 1:** Promote to blocking pass: `A10` (duplicate offline retries deduplicated), `A14` (confirmed cancellation updates stock, cash flow, and tomorrow's 3 tasks), `A18` (rejected AI advice leaves DB unchanged), `A19` (dropped connection preserves pending draft); verify batch rollback and linked reversals.
- [ ] **QA 2:** Simulate poor 3G/offline transitions on a real Android phone (airplane mode mid-entry, account switch, browser storage purge).

**Phase 4 Exit Gate:** Closed-loop voice → confirm → commit → cancel → Plan Repair works online and offline; `A10`, `A14`, `A18`, `A19` pass in CI.

---

## Phase 5 — Document Intelligence, Business Pack, Connect & Pilot Validation (Flow `F05`)

- [x] **Dev 1:** Untrusted document extraction sandbox (printed supplier bills + bank rejection letters, identifier redaction, strict JSON, zero tool access), complete versioned scheme engine (FSSAI, Udyam, GST triage, PMMY, live PMEGP `paused` alert) + post-rule `pgvector` RAG explainer, single-source Founder Business Pack generator (Telugu spoken pitch, business plan, draft DPR PDF stamped `"Draft for Independent Review"`), 7-step SahayakAI Connect referral workflow with fallback routing. Re-export `backend/openapi.json`.
- [x] **Dev 2:** Camera capture + crop/upload UI, Telugu spoken explanation screen for bills/rejection letters, Scheme Eligibility cards with source URL & verification date badges, Business Pack viewer/downloader (with shared-phone warning), Connect referral tracker.
- [x] **QA 1:** Promote to blocking pass: `A08` (malicious prompt-injection in uploaded doc ignored), `A11` (withdrawn sharing consent blocks transmission), `A12` (unresolved referral surfaces verified fallback); run full regression (`pytest` + OpenAPI + Playwright + `A01–A20`).
- [ ] **QA 2:** Run 3–5 user comparative usability test (basic form/chat baseline vs. SahayakAI using fictional/minimised data); log completion counts, median time, voice corrections, human-scored teach-back comprehension; export per-session cost & p50/p95 latency report; record 3-minute Lakshmi demo + labelled fallback clip.

**Phase 5 Exit Gate:** All 20 adversarial tests (`A01–A20`) green in CI; real-user test log, policy provenance archive, verified district contacts, and measured cost report packaged for demo Q&A.

---

## Adversarial Test Matrix (`A01–A20`)

| ID | Phase | Verification Check | Module |
|---|---|---|---|
| `A01` | Phase 1 | ₹1,500 vs ₹15,000 blocked until exact confirmation; keypad edit invalidates prior preview | `tests/adversarial/test_money_safety.py` |
| `A02` | Phase 1 | ₹4,000 capital-reserve warning shown without blocking actual incurred expense | `tests/adversarial/test_money_safety.py` |
| `A03` | Phase 2 | 30 casual/family replies + 0 paid orders flagged weak demand | `tests/adversarial/test_evidence_policy.py` |
| `A04` | Phase 2 | Duplicate response IDs and refunded orders excluded from demand score | `tests/adversarial/test_evidence_policy.py` |
| `A05` | Phase 2 | Paid food sales trigger pre-activity FSSAI & GST compliance check first | `tests/adversarial/test_evidence_policy.py` |
| `A06` | Phase 3 | Deterministic +20% ingredient cost shock (`Decimal`) | `tests/adversarial/test_money_safety.py` |
| `A07` | Phase 3 | Founder hourly pay calculation & zero-hour divide-by-zero guard | `tests/adversarial/test_money_safety.py` |
| `A08` | Phase 5 | Malicious prompt-injection inside uploaded bill/letter ignored (zero tool calls) | `tests/adversarial/test_security_privacy.py` |
| `A09` | Phase 2/5 | Missing/stale/paused policy (PMEGP `paused`) returns `stale_or_paused` / `missing_facts` | `tests/adversarial/test_evidence_policy.py` |
| `A10` | Phase 4 | Duplicate offline retry (`founder_id, operation_id`) deduplicated idempotently | `tests/adversarial/test_offline_recovery.py` |
| `A11` | Phase 5 | Withdrawn sharing consent blocks transmission of referral / Business Pack | `tests/adversarial/test_security_privacy.py` |
| `A12` | Phase 5 | Unresolved/failed referral surfaces verified fallback local contact | `tests/adversarial/test_offline_recovery.py` |
| `A13` | Phase 3 | Wrong Adaptive Teach-Back answer simplifies explanation without blocking | `tests/adversarial/test_offline_recovery.py` |
| `A14` | Phase 3/4 | 4 cancelled orders pre-shop (₹180 profit) vs. post-shop (₹100 loss) + Plan Repair update | `tests/adversarial/test_money_safety.py` |
| `A15` | Phase 1 | Cross-account access denied by PostgreSQL RLS (`sahayak_app` non-superuser) | `tests/adversarial/test_security_privacy.py` |
| `A16` | Phase 3 | Zero LLM-computed financial numbers reach UI (`services/finance/` zero LLM imports) | `tests/adversarial/test_money_safety.py` |
| `A17` | Phase 1 | ASR outage gracefully falls back to tap + visual keypad | `tests/adversarial/test_offline_recovery.py` |
| `A18` | Phase 4 | Rejected AI advice / unconfirmed draft leaves database unchanged | `tests/adversarial/test_offline_recovery.py` |
| `A19` | Phase 4 | Dropped network connection preserves pending draft in IndexedDB | `tests/adversarial/test_offline_recovery.py` |
| `A20` | Phase 1 | AI inference (`inferred`/`proposed`) cannot overwrite a `confirmed` context fact | `tests/adversarial/test_security_privacy.py` |
| `A21` | Pivot | Domain-Aware Routing: Tailoring/Tuition/Retail never receive FSSAI or tiffin text | `tests/adversarial/test_domain_and_flags.py` |
| `A22` | Pivot | Feature Flag Isolation: disabled slices return structured `feature_disabled` cleanly | `tests/adversarial/test_domain_and_flags.py` |

---

## Core Architecture Pivot (Pass 1–3 Status)

- [x] **Feature-Flagged Modular Monolith (`features.yaml`, `domain_packs/*.json`, `prompts/*.yaml`):** 7 domain packs, 3 universal pure-Python `Decimal` archetypes (`make_to_order`, `buy_resell`, `service_time`), Alembic `0003_archetypes_and_udhaar`, and 9 auditable domain-routed policy rules with `pgvector` chunk embeddings.
- [x] **6-Language PWA & Entry Fork (`te-IN`, `hi-IN`, `kn-IN`, `ta-IN`, `ml-IN`, `en-IN`):** Lazy Noto Sans script fonts, full locale JSON parity (`flows.*`), pre-cached static 6-card WAV clips, live `POST /v1/compiler/tts`, `MediaRecorder` mic capture, Entry Fork (`start_new` | `already_running`), and Udhaar ledger.
- [x] **Swappable Model Arena & `/qa` Inspector:** Runtime header overrides (`X-*-Model`, disabled in `production`), live `httpx` adapters for Sarvam / Gemini / Whisper / BHASHINI / OpenAI / Ollama, 50-utterance multilingual Arena dataset (`evals/run_model_arena.py`), idempotent `backend/scripts/seed_demo.py`, and QA 2 provenance export (`backend/scripts/export_qa2_readiness_report.py`).
- [ ] **Human / Hardware QA 2 Sign-Off:** Drop optional cloud keys or start `--profile local-llm`, record live human speaker audio & 3-minute demo video, and run physical budget Android airplane-mode QA.
