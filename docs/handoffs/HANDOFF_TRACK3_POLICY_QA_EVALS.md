# Track 3 Handoff — Policy Corpus Provenance, Domain Packs, Field QA, Model Arena & Offline Audio

- **Branch:** `track3/policy-corpus-evals-qa`
- **Owner:** Contributor #2
- **Paid API Keys Required:** **None** for corpus/packs/contacts/mock Arena/audio (optional keys only if running live Model Arena comparisons)
- **Prerequisite Baseline:** `main` is already 100% green (`2,640/2,640` pytest, `11` rules & `11` 768-dim `policy_chunks` seeded cleanly in `mock` mode).

---

## 1. 5-Minute Zero-Key Setup

### Windows PowerShell
```powershell
git clone https://github.com/Saicharans919/SahayakAI.git
Set-Location SahayakAI
git checkout track3/policy-corpus-evals-qa
Copy-Item .env.example .env
docker compose up -d postgres
Set-Location backend
uv sync --all-extras
.\.venv\Scripts\python.exe -m pytest -q tests/unit/test_policy_seed_and_evaluator.py tests/adversarial/test_domain_and_flags.py
```

### macOS / Linux
```bash
git clone https://github.com/Saicharans919/SahayakAI.git
cd SahayakAI
git checkout track3/policy-corpus-evals-qa
cp .env.example .env
docker compose up -d postgres
cd backend
uv sync --all-extras
.venv/bin/python -m pytest -q tests/unit/test_policy_seed_and_evaluator.py tests/adversarial/test_domain_and_flags.py
```

> **Note:** Repo-root `.env.example` already defaults all 5 model slots to `mock` and omits paid API keys, so `seed_policy.py` and `run_model_arena.py` work completely free out of the box.

---

## 2. Strict File Ownership & Guardrails

### Allowed Paths (Edit Freely)
- `policy_corpus/**`
- `domain_packs/**`
- `evals/**`
- `frontend/public/audio/**`
- `ARCHITECTURE.md`
- `README.md`

### Do-Not-Touch Paths (Owned by Other Tracks)
- `backend/app/**`, `backend/alembic/**`, `backend/openapi.json` *(Track 1)*
- `frontend/src/**`, `frontend/e2e/**` *(Track 2)*
- `.env` *(gitignored, never commit)*

### Important Data Contracts
- **Keep rule IDs and structured `conditions` intact** in `policy_corpus/rules_seed.json` (`FSSAI_REG_2026`, `GST_TRIAGE_CGST`, `PMEGP_KVIC_STATUS`, `PMMY_MUDRA`, `PM_SVANIDHI_2026`, `PM_VISHWAKARMA_2023`, etc.) — `backend/app/services/policy/evaluator.py` gates live FSSAI/GST triage on those exact fields.
- **Do NOT commit copyrighted books or personal phone numbers of private citizens.** Only archive official public government circulars/PDFs and publicly listed official helpline/DIC/CSC/mentor desk contacts.
- **Never fabricate verification results.** If a field contact or PDF cannot be verified in this pass, leave it explicitly tagged as pending rather than inventing numbers or hashes.

---

## 3. Ordered Task Checklist (Exact `file:line` Targets)

### Task 3A — Official Policy PDF Archive & Real SHA-256 Provenance (`P1 #13`)
- [ ] Create `policy_corpus/archived_pdfs/` and archive official public circulars/PDFs (or official snapshot URLs + fetch date + archive note if PDF redistribution is impractical) for all **11 rules** in `policy_corpus/rules_seed.json`.
- [ ] Compute real SHA-256 digests (`Get-FileHash -Algorithm SHA256 <file>` / `sha256sum <file>`) and replace `source_sha256: "PENDING_QA2_PDF_HASH"`, `reviewer: "QA2_PENDING_PDF_ARCHIVE"`, and `reviewed_at: null` for every rule you actually verify.
- [ ] Update `policy_corpus/README.md` with the source verification table and re-check `policy_corpus/knowledge/guidance_v1.json` for date/threshold accuracy (confirm PMEGP paused alert remains accurate as of effective date).

### Task 3B — Domain Packs Enrichment (`P1 #12` Data Side)
- [ ] Add `compliance_note_hi` (native Hindi, plain language, zero jargon) to all **7 files** in `domain_packs/`:
  - `care_repair.json`
  - `crafts.json`
  - `custom.json`
  - `food.json`
  - `retail_vending.json`
  - `tailoring.json`
  - `tuition.json`
- [ ] **`domain_packs/retail_vending.json:88-89`:** Update stale PM SVANidhi tiers (`₹10k / ₹20k / ₹50k`) to match the current `rules_seed.json` figures.
- [ ] Verify every non-food pack (`tailoring`, `retail_vending`, `care_repair`, `tuition`, `crafts`, `custom`) lists zero FSSAI/tiffin assumptions and includes accurate `forbidden_terms` (Track 1 enforces `forbidden_terms` at runtime).

### Task 3C — Verified Field QA District Contacts (`P1 #13`)
- [ ] Expand `policy_corpus/district_contacts_template.json` beyond Hyderabad (currently 5 Hyderabad-only entries all marked `"PENDING_LOCAL_FIELD_CHECK"`).
- [ ] Add verified official DIC / CSC / WE-Hub / Bank BC / RSETI contacts for Telugu- and Hindi-speaking districts (e.g., Warangal, Vijayawada/Guntur, Karimnagar, Visakhapatnam, plus 2+ Hindi-belt districts).
- [ ] Update `evals/qa2_readiness_report.md` checklist to reflect real verified vs pending items honestly.

### Task 3D — Model Arena & Trilingual Benchmark (`P1 #13`)
- [ ] Populate `evals/telugu_benchmark_template.json` with realistic benchmark cases (keep any unrecorded audio clearly marked `"pending_audio_capture"` — never fake latency or WER numbers).
- [ ] Upgrade `evals/run_model_arena.py`:
  - Clearly label every row's `execution_mode` (`mock_dry_run` vs `live_api`) in CLI output and generated markdown.
  - Add optional evaluation hooks for ASR/TTS latency & word-error-rate alongside existing LLM text cases (`tier1_codemixed_safety_dataset.json`, `trilingual_arena_dataset.json`).
  - Regenerate `evals/arena_report.md` honestly (removing misleading `0.05ms` dry-run labels that looked like live Sarvam/Gemini results).

### Task 3E — Offline Static Audio Cues (`P1 #10`)
- [ ] Check expected static cue paths referenced by `frontend/src/voice/audioController.ts` (read-only) and `ARCHITECTURE.md:30` / `README.md:70`.
- [ ] Either generate/bundle clean, short `.wav` UI cues under `frontend/public/audio/{en,hi,te}/` (welcome, language preview, listen prompt, saved confirmation) **or** update `ARCHITECTURE.md` and `README.md` to accurately describe server-cached TTS + browser fallback if static `.wav` bundling is deferred.

---

## 4. Required PR Verification Gate

```powershell
# From backend/
.\.venv\Scripts\pytest.exe -q tests/unit/test_policy_seed_and_evaluator.py tests/adversarial/test_domain_and_flags.py
$env:EMBEDDING_MODEL="mock"; .\.venv\Scripts\python.exe scripts/seed_policy.py --reset
.\.venv\Scripts\python.exe ../evals/run_model_arena.py --table
```

Also verify git hygiene before committing:
```powershell
git status --short
# NEVER run `git add -A` or `git add .`
git add policy_corpus/ domain_packs/ evals/ frontend/public/audio/ ARCHITECTURE.md README.md
git commit -m "chore(data): policy provenance, domain pack Hindi notes, district QA, and honest arena report"
git push -u origin track3/policy-corpus-evals-qa
```

---

## 5. Copy-Paste Starter Prompt (If Using an AI Coding Agent)

> Read `AGENTS.md` and `docs/handoffs/HANDOFF_TRACK3_POLICY_QA_EVALS.md`, confirm you are on branch `track3/policy-corpus-evals-qa`, and complete **Tasks 3A, 3B, 3C, 3D, and 3E** strictly within `policy_corpus/**`, `domain_packs/**`, `evals/**`, `frontend/public/audio/**`, `ARCHITECTURE.md`, and `README.md`. Never fabricate PDF hashes, phone numbers, or live latency numbers, and never edit `.env`, `backend/app/**`, or `frontend/src/**`. Run `test_policy_seed_and_evaluator.py`, `test_domain_and_flags.py`, `seed_policy.py --reset` (with `EMBEDDING_MODEL=mock`), and `run_model_arena.py --table` to verify cleanly before reporting back.
