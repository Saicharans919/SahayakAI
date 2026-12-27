# Track 3 Handoff — Blueprint-v3 Evidence Provenance, 5 Catchments, Kurnool/Roman Oracles & Honest Evals

- **Branch:** `track3/policy-corpus-evals-qa` (currently clean at `5090e2e`, 0 commits — nothing to revert)
- **Owner:** Contributor 3
- **Paid API Keys Required:** **None**
- **Authoritative Bible:** `docs/blueprint-v3/SahayakAI_Blueprint_Revision_Decision_and_Operations.md` & `docs/blueprint-v3/SahayakAI_Architecture_Decision_Register.md`

> **Important Reset Notice:** Discard the earlier V2 Track 3 handoff. Do **NOT** generate static sine-wave `.wav` files under `frontend/public/audio/` and do **NOT** treat mock Model Arena dry runs as cloud benchmarks. Focus strictly on the Blueprint-v3 evidence, domain-pack, oracle, and honesty deliverables below.

---

## 1. 5-Minute Zero-Key Setup

```powershell
git clone https://github.com/Saicharans919/SahayakAI.git
Set-Location SahayakAI
git checkout track3/policy-corpus-evals-qa
Copy-Item .env.example .env
Set-Location backend
uv sync --all-extras
.\.venv\Scripts\python.exe -m pytest -q tests/unit/test_policy_seed_and_evaluator.py tests/adversarial/test_domain_and_flags.py
```

---

## 2. Strict File Ownership & Guardrails

### Allowed Paths (Edit Freely)
- `policy_corpus/**`
- `domain_packs/**`
- `evals/**`
- `contracts/blueprint-v3/**`
- `tools/**`
- `docs/blueprint-v3/regional-evidence-register.v1.json`
- `ARCHITECTURE.md`
- `README.md`

### Do-Not-Touch Paths (Owned by Other Tracks)
- `backend/app/**`, `backend/alembic/**`, `backend/openapi.json`, `features.yaml` *(Track 1)*
- `frontend/src/**`, `frontend/e2e/**` *(Track 2)*
- `.env` *(gitignored, never commit)*

### Hard Integrity Rules
- **Never fabricate verification results:** Never invent SHA-256 hashes, phone numbers, fees, intake windows, or live latency/WER scores. If a rule circular or district contact cannot be independently verified in this pass, leave it explicitly tagged `PENDING_VERIFICATION` / `PENDING_FIELD_CHECK` — Track 1's fail-closed evaluator will withhold it truthfully.
- **Keep rule IDs and structured `conditions` intact** in `policy_corpus/rules_seed.json` (`FSSAI_REG_2026`, `GST_TRIAGE_CGST`, `PMEGP_KVIC_STATUS`, `PMMY_MUDRA`, `PM_SVANIDHI_2020`, `PM_VISHWAKARMA_2023`, etc.).
- **No private personal data:** Only archive official public government circulars/URLs and publicly listed official helpline/DIC/CSC/mentor desk records.

---

## 3. Ordered Blueprint-v3 Task Checklist

### Task 3A — Official Policy Provenance & Domain Pack Parity (`EVID-07`, `EVID-10`, `MONEY-06`, `A21`)
- [ ] Create `policy_corpus/archived_pdfs/` and archive official public circulars (or official snapshot URL + fetch date + archive note where redistribution is impractical) for the **11 rules** in `policy_corpus/rules_seed.json`.
- [ ] For every rule you independently verify, compute the real SHA-256 (`Get-FileHash -Algorithm SHA256 <file>` / `sha256sum <file>`) and populate `source_sha256`, `reviewed_at` (ISO-8601), `reviewer`, plus steward/backup/review_by metadata in `policy_corpus/rules_seed.json` and `policy_corpus/README.md`. Leave unverified rules explicitly pending.
- [ ] Enrich all **7 files** in `domain_packs/` (`care_repair`, `crafts`, `custom`, `food`, `retail_vending`, `tailoring`, `tuition`):
  - Add plain-language native Hindi `compliance_note_hi` to all **21/21** starter options.
  - Fix stale PM SVANidhi tiers in `domain_packs/retail_vending.json:88-89` (`₹10k/₹20k/₹50k` → `₹15,000 / ₹25,000 / ₹50,000` + `₹30,000` UPI RuPay card).
  - Add Hindi food/tiffin terms (`"टिफिन"`, `"भोजन"`, `"खाना"`) to `forbidden_terms` in all 6 non-food packs (Track 1 enforces `forbidden_terms` at runtime).

### Task 3B — Five-Catchment Reviewed Evidence Register & Withdrawal Fixture (`EVID-01`, `EVID-04`, `EVID-05`, `EVID-10`)
- [ ] Expand `policy_corpus/district_contacts_template.json` and `docs/blueprint-v3/regional-evidence-register.v1.json` across the **5 blueprint catchments**, keeping administrative/municipal/source/sell/delivery roles strictly separate:
  1. **Hyderabad** (Hyderabad revenue district vs. GHMC metro)
  2. **Warangal** (Warangal vs. Hanumakonda revenue jurisdiction)
  3. **Vijayawada** (VMC ward vs. NTR revenue district)
  4. **Markapuram** (current Markapuram district — zero inheritance of historical Prakasam rows)
  5. **Kurnool** (Kurnool city ward vs. urban/rural mandal)
- [ ] Every record must declare `checked_on`, `review_by`, `steward`, `backup`, `reviewer`, `jurisdiction_role`, and `reuse_rights` (tag unverified phone/counter fields `PENDING_FIELD_CHECK`).
- [ ] Create `contracts/blueprint-v3/fixtures/withdrawal_and_supersession.v1.json`: synthetic test fixture for expiry, source withdrawal, and competing same-authority conflict drills consumed by Track 1 & Track 2 tests.

### Task 3C — Kurnool Four Proof Cards & Roman Mixed-Script Golden Oracles (`A02` §§3 & 5, `EVID-02`, `LANG-01`)
- [ ] Create `contracts/blueprint-v3/fixtures/kurnool_four_proof_cards.v1.json` with exact expected integer-paise & state outputs for:
  1. **Tailor:** owned tools vs. borrowed-tool loss mid-research (preserves independent skills, revokes resource assumption, offers smaller observation/pause).
  2. **Tile shop:** 22 m² at 2 m²/box = 11 boxes → 12-box MOQ × ₹200 + ₹120 delivery = ₹2,520 → ₹520 gap against ₹2,000 business-only cash; removing freight or expiring quote invalidates only the affected line and gap.
  3. **Kirana:** ₹2,000 opening − ₹1,800 − ₹700 = first ₹500 gap before later-due ₹900; plus full 5-step journal conservation oracle (`₹650 cash + ₹200 digital + ₹100 unpaid = ₹950 net sales`, ₹60 overcollection rejected).
  4. **Dairy:** ₹600 opening − ₹300/day = day-3 ₹300 gap before conditional day-4 receipt; sourcing vs. processing vs. reselling applicability check.
- [ ] Create `contracts/blueprint-v3/fixtures/roman_mixed_scope_oracles.v1.json` with 30+ Roman/mixed-script Telugu & Hindi utterances (unfamiliar services, cross-district work vs. sell places, negation `"not a loan; ask about my existing buyer"`, corrections `"paalu 150 kaadu 120 rayi"`, `"mat likho 500 kharch"`) with expected per-field scope/abstention ground truth.

### Task 3D — Honest Eval Reports & Blueprint-v3 Root Docs (`RELEASE-02`, `LANG-03`)
- [ ] Delete fabricated `0.05ms` cloud claims from `evals/arena_report.md` and regenerate honestly labeled `mock_dry_run` output via `evals/run_model_arena.py --table`.
- [ ] Populate `evals/telugu_benchmark_template.json` to 40–60 speaker-reviewable synthetic scripts (including `V01`–`V12` from `docs/blueprint-v3/VOICE_GATE.md`), explicitly tagged `"status": "pending_audio_capture"` with `null` WER/latency.
- [ ] Update `evals/qa2_readiness_report.md`, `ARCHITECTURE.md`, and `README.md` to reflect the **Blueprint-v3 Bible** honestly (typed no-write bridge first, truthful `docs/blueprint-v3/coverage/report.py` tiers, removing false claims about bundled `/audio/*.wav`, 6-language parity, or live Arena readiness).

---

## Live Track 1 Ingestion & Oracle Endpoints on `main`

`origin/main` is at `a5cb36d` (Alembic head `0006_written_quotes_and_barriers`), with Sprint 5 adding 5-catchment PIN disambiguation and reproducible release drills:

- **Authority & Channel Admission Endpoints (`EVID-04`, `EVID-08`):**
  - `POST /v1/policy/authority-admit` — accepts `AuthorityAdmissionRequest` (`as_of`, `claims[]` with `authority`, `revision_family`, `rank: "governing" | "advisory"`, `effective_from`/`effective_to`, `supersedes_revision_id`, `provenance_verified`, `withdrawn`, `summary`). Returns `status: "admitted" | "hold_conflict" | "no_admitted_claim"`; competing equal-authority unsuperseded governing claims HOLD as conflict, and advisory claims never override governing claims.
  - `POST /v1/policy/channel-claims` — evaluates `buyer_delivery` vs. `merchant_onboarding` strictly independently (`merchant_recommendation_allowed` never flips on `buyer_delivery` alone).
- **Exact Fail-Closed Provenance Contract (`backend/app/services/policy/loader.py` & `evaluator.py`):**
  - Every rule in `policy_corpus/rules_seed.json` is validated against `AuditableRuleSeed`.
  - `is_rule_provenance_verified(rule)` returns `True` **only** when:
    1. `source_sha256` is an exact 64-character hex string and does **not** start with `PENDING_`
    2. `reviewed_at` is a non-null ISO-8601 datetime
    3. `conditions` does not carry `synthetic_unverified_conditions: true` (for FSSAI/GST rule checks)
  - Any rule missing verified provenance automatically fails closed to `outcome: "unverified_lead"` and `provenance_verified: false` (never fabricate a SHA-256 hash or review timestamp).
- **Sprint 6 Fixture Wiring (Executed by Track 1 After Track 3 Merges):**
  - Once your PR merges to `main`, Track 1 will add `backend/tests/unit/test_v3_track3_oracles.py` consuming:
    1. `contracts/blueprint-v3/fixtures/kurnool_four_proof_cards.v1.json`
    2. `contracts/blueprint-v3/fixtures/roman_mixed_scope_oracles.v1.json`
    3. `contracts/blueprint-v3/fixtures/withdrawal_and_supersession.v1.json`
  - Track 1 will then run `backend/scripts/seed_policy.py` and verify only SHA-256-verified rules activate while pending rules remain withheld as `unverified_lead`.

---

## 4. Required PR Verification Gate

```powershell
Set-Location backend
.\.venv\Scripts\pytest.exe -q tests/unit/test_policy_seed_and_evaluator.py tests/adversarial/test_domain_and_flags.py
.\.venv\Scripts\python.exe -B ../docs/blueprint-v3/coverage/report.py
.\.venv\Scripts\python.exe ../evals/run_model_arena.py --table
```

Git hygiene:
```powershell
git status --short
# NEVER run git add -A or git add .
git add policy_corpus/ domain_packs/ evals/ contracts/blueprint-v3/ docs/blueprint-v3/regional-evidence-register.v1.json ARCHITECTURE.md README.md
git commit -m "chore(data): Blueprint-v3 policy provenance, 5-catchment register, Kurnool/Roman oracles, and honest docs"
git push -u origin track3/policy-corpus-evals-qa
```
