# SahayakAI — System Architecture

> **Architecture:** Feature-Flagged Modular Monolith (`FastAPI` + `PostgreSQL 16 / pgvector RLS` + `React / Vite PWA`)  
> **Domains:** Multi-Domain Declarative Packs (`food`, `tailoring`, `retail_vending`, `care_repair`, `tuition`, `crafts`, `custom`)  
> **Languages:** Telugu (`te-IN`), Hindi (`hi-IN`), Kannada (`kn-IN`), Tamil (`ta-IN`), Malayalam (`ml-IN`), English (`en-IN`) + Trilingual Code-Mix

---

## 1. Four Concentric Architectural Rings (`Router → Service → Repository → PostgreSQL`)

1. **Ring 1 — Frozen Core Kernel:**
   - Managed Auth, JWT, rate-limited PIN lock, and PostgreSQL 16 Row-Level Security (`sahayak_app` with `NOSUPERUSER NOBYPASSRLS` + `FORCE ROW LEVEL SECURITY`).
   - **3 Universal Pure-Python `Decimal` Engines** (`app/services/finance/engine.py`, zero LLM/network/YAML imports enforced by AST CI check `test_architecture_boundaries.py`):
     - `make_to_order` (`food`, `tailoring`, `crafts`, `custom`) — Unit price minus BOM, prep-hour capacity, stock-adjusted shopping list, committed vs. recoverable cancellation loss.
     - `buy_resell` (`retail_vending`) — Wholesale cost, spoilage/wastage, working-capital turnover, supplier credit, Udhaar receivables.
     - `service_time` (`tuition`, `care_repair`, `custom`) — Daily hour capacity cap (`hours // hours_per_unit`), hourly pay, light consumables.
   - **Business Action Compiler:** `Audio/Text Input → Ambiguity Check → Typed Draft → Deterministic SHA-256 Bound Preview → Visual/Spoken Readback + Keypad Edit → Atomic Commit → Append-Only Linked Reversals → Event-Driven Plan Repair`.
   - **Deterministic Policy Evaluator + Post-Rule `pgvector` RAG:** Evaluates 9 effective-dated rules strictly **before** querying `policy_chunks` via `VECTOR(768)` cosine distance (`applicable`, `not_applicable`, `missing_facts`, `stale_or_paused`).
   - **Untrusted Document Sandbox (`A08`):** Regex PII/bank-ID redaction + zero tool-calling privileges on VLM adapters.

2. **Ring 2 — Declarative Expansion Packs (Scale Without Touching Core Code):**
   - [`domain_packs/*.json`](file:///d:/Projects/SahayakAI/domain_packs/food.json): 7 startup-validated packs declaring `economic_archetype`, `unit_label`, `offer_card_type`, `requires_fssai`, `compliance_rule_ids`, localized labels, and `forbidden_terms`.
   - [`policy_corpus/rules_seed.json`](file:///d:/Projects/SahayakAI/policy_corpus/rules_seed.json): 9 auditable rules (**FSSAI_REG_2026** food-only, **PM_VISHWAKARMA_2023**, **PM_SVANIDHI_2020**, **SHOP_ESTABLISHMENT_TRIAGE**, **UDYAM_MICRO_2025**, **GST_TRIAGE_CGST**, **PMMY_MUDRA**, paused **PMEGP_KVIC_STATUS**, and **DPDP_ACT_RULES_2025**).
   - `backend/app/prompts/*.yaml`: Versioned prompt templates (zero hardcoded prompt strings in Python).
   - [`features.yaml`](file:///d:/Projects/SahayakAI/features.yaml): Runtime toggles (`ENABLE_UDHAAR`, `ENABLE_STOREFRONT`, `ENABLE_DOC_OCR`, `ENABLE_TEACH_BACK`, `ENABLE_OFFLINE_SYNC`, and per-domain toggles; `A22`).

3. **Ring 3 — Entry Fork, Udhaar Ledger, 6 Languages & Swappable Model Arena:**
   - **Entry Fork (`start_new` | `already_running`):** New founders start in discovery, pre-activity compliance (`A05`/`A21`), & 7-day validation pilot (`F02`); running founders jump straight to money protection (`F03`), daily ops/Udhaar (`F04`), and formalisation (`F05`).
   - **Udhaar Customer Credit Ledger:** Built on append-only `transactions` (`txn_type="udhaar_sale"` & `"udhaar_settlement"`, `reverses_txn_id` / `udhaar_settled_for_txn_id`) with one-tap polite reminders.
   - **6-Language PWA & Static Audio Cues:** Lazy-loaded `@fontsource/noto-sans-*` script fonts, static `.wav` card audio prompts cached via Vite PWA (`frontend/public/audio/{lang}/{card}.wav`), live `POST /v1/compiler/tts`, and browser `MediaRecorder` upload.
   - **Swappable Model Arena (`services/gateways/`):** Live `httpx` adapters for Sarvam (`saaras:v4`, `bulbul:v4-flash`/`v3`, `sarvam-105b`, `sarvam-vision`), Gemini, Whisper/OpenAI, BHASHINI, Ollama, and 768-dim Embeddings, swappable via `X-ASR-Model`, `X-LLM-Model`, `X-TTS-Model`, `X-VLM-Model` headers in non-production.

4. **Ring 4 — `/qa` Inspector, Arena Harness & Transferability:**
   - **`/qa` Inspector** (`APP_ENV != production`): 1-click persona resets (**Lakshmi**, **Anitha**, **Ramesh**), Model Arena slot selectors, PII-scrubbed ring-buffer trace viewer, and 1-click *"Copy Bug Report JSON"*.
   - **`evals/run_model_arena.py`**: 30-utterance trilingual benchmark across all 7 domains (`--table` + JSON output).

---

## 2. Database Schema & Acceptance Gates (`A01–A22`)

- Preserves the **17 normalized domain tables + 1 `telemetry_events` table** under `sahayak_app` (`NOSUPERUSER NOBYPASSRLS`) with `FORCE ROW LEVEL SECURITY` and append-only triggers/grants on `transactions`, `audit_events`, and `telemetry_events` (extended cleanly in Alembic `0003_archetypes_and_udhaar`).
- Verification enforces all `A01`–`A20` gates plus **`A21` (Domain-Aware Routing: Tailoring/Tuition/Retail never receive FSSAI or tiffin prompts)** and **`A22` (Feature Flag Isolation)**.
- API contract synced cleanly via `backend/openapi.json` → `frontend/src/api/schema.d.ts`.
