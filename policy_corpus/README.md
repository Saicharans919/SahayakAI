# SahayakAI Auditable Policy Corpus (`policy_corpus/`)

Every policy, licensing, tax-triage, credit-scheme, and privacy rule evaluated by SahayakAI is stored here with **mandatory provenance metadata** before being seeded into PostgreSQL (`scheme_rules` and `policy_chunks`).

## Mandatory Provenance Fields

Every entry in `rules_seed.json` MUST contain:
- `rule_code`: Stable unique identifier (e.g., `FSSAI_REG_2026`, `PMEGP_KVIC_STATUS`).
- `scheme_name`: Official scheme or statutory name.
- `authority`: Issuing government authority / ministry.
- `document_id`: Official circular, notification, or PDF document identifier.
- `clause`: Specific statutory section or eligibility clause.
- `source_url`: Primary official `.gov.in` / `.in` source URL.
- `jurisdiction`: `IN-NATIONAL` or specific state code (e.g., `IN-AP`, `IN-TG`).
- `effective_from`: ISO-8601 date (`YYYY-MM-DD`).
- `effective_to`: ISO-8601 date or `null` if ongoing.
- `retrieved_at`: ISO-8601 UTC timestamp when QA 2 retrieved/verified the primary source.
- `reviewed_at`: ISO-8601 UTC timestamp of human audit sign-off (`null` until signed off).
- `reviewer`: QA 2 reviewer name/handle.
- `status`: Strictly one of `active`, `paused`, `superseded`.
- `source_sha256`: SHA-256 checksum of the archived official PDF in `policy_corpus/archived_pdfs/` (populated by QA 2 upon PDF archival).

## Four-State Evaluation Guarantee (`A09`)

The deterministic policy engine (`backend/app/services/policy/evaluator.py`) ALWAYS runs **before** any `pgvector` RAG explanation and returns strictly one of:
1. `applicable`
2. `not_applicable`
3. `missing_facts`
4. `stale_or_paused`

**Rule:** Any rule with `status == "paused"` (such as `PMEGP_KVIC_STATUS`) or `status == "superseded"` MUST return `stale_or_paused` and route to verified active fallbacks (e.g., `PMMY_MUDRA`).

## QA 2 Archival Workflow

1. Save official primary-source PDFs under `policy_corpus/archived_pdfs/`.
2. Compute SHA-256 checksums:
   - Windows PowerShell: `Get-FileHash policy_corpus\archived_pdfs\<file>.pdf -Algorithm SHA256`
   - Linux/macOS: `sha256sum policy_corpus/archived_pdfs/<file>.pdf`
3. Update `source_sha256`, `retrieved_at`, `reviewed_at`, and `reviewer` in `rules_seed.json`.
4. Verify at least 1 real district contact per category (`mentor`, `shg`, `csc`, `dic`, `bank_bc`) in `district_contacts_template.json` with an independent `verified_at` timestamp (zero fabricated contacts allowed).
5. Run `uv run python scripts/seed_policy.py` inside `backend/` to upsert into PostgreSQL.
