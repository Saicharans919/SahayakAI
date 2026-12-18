# SahayakAI — Core Architecture Pivot & Upgrade Specification

**Purpose:** Upgrade the existing SahayakAI repository (FastAPI + PostgreSQL 16/pgvector + RLS + React/Vite PWA) from a single-vertical cooking prototype into a **robust, feature-flagged, multi-domain, 5-language Modular Monolith** that is easy to co-build, peer-review, prune, and transfer to any teammate or judge machine.

---

## 1. Architectural Pattern: Feature-Flagged Modular Monolith

Keep everything in one deployable monorepo (`backend/`, `frontend/`, `domain_packs/`, `policy_corpus/`, `prompts/`, `evals/`) organized into four strict concentric rings with one-way dependencies (`Router -> Service -> Repository -> PostgreSQL`):

1. **Ring 1 — Frozen Core Kernel (High-Scrutiny, Peer-Reviewed Only):**
   - Managed Auth, JWT, rate-limited PIN lock, and PostgreSQL 16 Row-Level Security (`sahayak_app` with `NOSUPERUSER NOBYPASSRLS` + `FORCE ROW LEVEL SECURITY`).
   - **3 Universal Pure-Python `Decimal` Engines** (zero LLM imports, enforced by AST CI test):
     - `make_to_order`: Unit price minus raw-material BOM, prep-hour capacity cap, stock-minus-needed shopping list, committed vs. recoverable cancellation loss.
     - `buy_resell`: Selling price minus wholesale purchase cost, unsold/spoilage wastage, working-capital turnover, supplier credit.
     - `service_time`: Per-slot/per-job/monthly-batch fee minus light consumables, strictly capped by daily hours, hourly pay front and centre.
   - **Action Compiler Contract:** `Input -> Transcript -> Typed Draft (action_id, expected_record_version, expires_at) -> Ambiguity Check -> Deterministic Preview + SHA-256 Preview Hash -> Spoken/Visual Readback + Keypad Edit -> Atomic Commit -> Append-Only Linked Reversals -> Event-Driven Plan Repair`.
   - **Deterministic Policy Evaluator:** Effective-dated rules run strictly *before* `pgvector` RAG explanations (`applicable`, `not_applicable`, `missing_facts`, `stale_or_paused`).
   - **Untrusted Document Sandbox:** Zero tool-calling privileges, regex PII/bank-ID redaction, strict JSON output.

2. **Ring 2 — Declarative Expansion Packs (Scale Without Touching Core Code):**
   - `domain_packs/*.json`: Validated `DomainPack` configs loaded at startup via `services/domain_registry/`.
     - 6 built-in packs: `food.json`, `tailoring.json`, `retail_vending.json`, `care_repair.json`, `tuition.json`, `crafts.json`, plus `custom.json` (open "tell us your own idea" fallback).
     - Each pack declares: `business_category`, `economic_archetype` (`make_to_order` | `buy_resell` | `service_time`), `unit_label`, `input_cost_labels`, `offer_card_type` (menu / rate card / catalogue / batch card), `compliance_rule_ids`, and localized prompt hints.
   - `policy_corpus/rules_seed.json`: Auditable rules with authority, source URL, document ID, effective date, retrieval date, and status—covering **FSSAI** (food only), **PM Vishwakarma** (eligible artisan/tailor/repair/care trades), **PM SVANidhi** (street/mobile vending), **Shop & Establishment Triage** (physical retail), **Udyam**, **GST Triage**, **PMMY**, **PMEGP (`stale_or_paused`)**, and **DPDP-aligned controls**.
   - `prompts/*.yaml`: Versioned prompt templates (zero hardcoded prompt strings in Python).
   - `features.yaml`: Runtime feature flags (`ENABLE_UDHAAR`, `ENABLE_STOREFRONT`, `ENABLE_DOC_OCR`, `ENABLE_TEACH_BACK`, `ENABLE_OFFLINE_SYNC`, and per-domain toggles) so any slice can be cleanly disabled or pruned after Week 1 testing.

3. **Ring 3 — Thin Flow Layer, Product Forks & Swappable Model Arena:**
   - **Entry Fork:** `"Start New"` (Idea Discovery -> Pre-Activity Compliance -> 7-Day Validation Pilot) vs. `"Already Running"` (skips pilot -> lands directly in Cash-Leak & Hourly-Pay Check, Daily Voice Ops, Udhaar, and Formalisation).
   - **Udhaar (Customer Credit) Tracker:** Built on existing cash-vs-profit `transactions` semantics; surfaces *"Money Owed to Me"* with one-tap polite WhatsApp payment reminders in the founder's language.
   - **5 Primary Indian Languages + Trilingual Code-Mix (`hi-IN`, `te-IN`, `kn-IN`, `ta-IN`, `ml-IN`, `en-IN`):**
     - Decouple **Input Language** (always accept mixed Telugu + Hindi + English via `language_code="unknown"` auto-detect or direct audio-to-LLM) from **Output Language** (reply cleanly in the founder's chosen language).
     - Lazy-load Noto Sans script fonts per active language; pre-cache static 6-card audio clips under `frontend/public/audio/{lang}/`.
   - **Swappable Model Arena (`services/gateways/providers.py`):**
     - Runtime-swappable via `.env` or staging headers (`X-ASR-Model`, `X-LLM-Model`, `X-TTS-Model`, `X-VLM-Model`) without changing business logic.
     - Candidate slots:
       - *ASR / Voice:* Mock (CI), Sarvam `saaras:v4` (`codemix` & `translate` modes), Direct Audio Gemini (`gemini-3.8-flash`), `whisper-large-v3-turbo`, BHASHINI / `IndicConformer`.
       - *LLM:* Mock (CI), Local Ollama (dev), `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `sarvam-105b`.
       - *TTS:* Mock (CI), Sarvam `bulbul:v4-flash` (`hi`/`te`/`kn`/`ta`/`en`) + `bulbul:v3` (`ml`), `gemini-3.8-flash-lite-tts`, BHASHINI.
       - *Vision:* Mock (CI), `gemini-3.8-flash`, `Sarvam Vision 2.1`.
       - *Embeddings (768-dim):* Ollama `nomic-embed-text` or Gemini 768-dim embeddings (matches `VECTOR(768)`).

4. **Ring 4 — QA Inspector, Model Arena & Transferability Harness:**
   - **`/qa` Inspector UI** (gated to `APP_ENV != prod`): 1-click demo persona reset (Lakshmi — Food / Anitha — Tailoring / Ramesh — Retail), runtime Model Arena dropdowns, raw pipeline trace viewer (ASR transcript, LLM draft JSON, `Decimal` output, matched policy rule, latency/cost), and 1-click "Copy Bug Report JSON".
   - **`evals/run_model_arena.py`:** CLI shootout script running recorded trilingual audio clips across candidate models and scoring Number/Unit Exact Match %, Valid JSON Rate %, p50/p95 latency, and cost per session.
   - **Zero-Friction Transferability:** Any teammate or judge can clone, copy `.env.example`, run `docker compose up -d` + `backend/scripts/seed_demo.py`, and have a working full-stack app with zero paid API keys required (`APP_ENV=test` / `mock` or `APP_ENV=dev` / `ollama`). All scripts must work on both Windows PowerShell and Linux/macOS.

---

## 2. Non-Negotiable Invariants & Acceptance Gates (`A01`–`A21`)

- Preserve all 45+ existing backend tests, PostgreSQL RLS enforcement, append-only `transactions`/`audit_events`, and `A01`–`A20`.
- Add **`A21` (Domain-Aware Routing):** Verify that a founder choosing Tailoring or Tuition receives domain-appropriate `unit_label` math and PM Vishwakarma/Udyam/GST guidance—and **never** receives irrelevant FSSAI food prompts or tiffin terminology.
- Add **`A22` (Feature Flag Isolation):** Disabling a slice in `features.yaml` cleanly hides its UI card and returns a structured `feature_disabled` envelope without breaking core flows.
- Freeze `openapi.json` and regenerate TypeScript client types (`frontend/src/api/schema.d.ts`) after every backend route change.