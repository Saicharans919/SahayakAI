# SahayakAI — Blueprint-v3 Bible 3-Track Parallel Execution Plan

**Authoritative Bible:**
1. [SahayakAI_Blueprint_Revision_Decision_and_Operations.md](../blueprint-v3/SahayakAI_Blueprint_Revision_Decision_and_Operations.md) (SHA-256 `3701e180...`)
2. [SahayakAI_Architecture_Decision_Register.md](../blueprint-v3/SahayakAI_Architecture_Decision_Register.md) (60 architectural decisions)
3. [SahayakAI_Blueprint.md](../blueprint-v3/reference/SahayakAI_Blueprint.md) (SHA-256 `454ff41a...` — preserved safety, equality, child-protection, and verification commitments)

> **Supersedes prior V2 handoffs:** Earlier Track 1–3 handoffs were written against the V2 Pivot Spec (`sahayakai_core_architecture_pivot_spec.md` / `WORK_PLAN.md`), which conflicted with Blueprint v3 (`OPS-01`, `CASE-05`, `DATA-03`, `DATA-08`, `EVID-09`, `RELEASE-07`). All three tracks now execute strictly against the **Blueprint-v3 Bible** with zero overlapping files.

---

## Strict Zero-Conflict Track Ownership Matrix

| Track | Owner | Active Branch | Strictly Owned Paths | Paid API Keys? | Blueprint-v3 Bible Focus |
|---|---|---|---|---|---|
| **Track 1** | Local Agent (Antigravity) | `v3/track1-backend-core-and-safety` | `backend/app/**`, `backend/alembic/**`, `backend/docker/**`, `backend/scripts/**`, `backend/tests/**`, `backend/openapi.json`, `frontend/src/api/schema.d.ts` *(sole contract owner)*, `features.yaml`, `.github/workflows/ci.yml`, `docs/handoffs/**`, `AGENTS.md`, `WORK_PLAN.md` | Local Postgres 16 (zero paid keys required) | P0 security/privacy/auth containment (`OPS-03/04/07`, `DATA-08`, `RELEASE-04`), exact dated-cash & scaled unit/MOQ engine (`MONEY-01..06`), Decision Receipt v1 schema (`REASON-04`), fail-closed policy provenance (`EVID-07`), honest catchment PIN routing (`CASE-03`), DB append-only triggers + bounded uploads. |
| **Track 2** | Contributor 2 | `track2/frontend-ux-i18n-jargon` *(clean from `fa2c578`)* | `frontend/src/**` *(except `src/api/schema.d.ts`)*, `frontend/e2e/**` | **None** (`mock` + Vitest + Playwright) | Fix `fa2c578` regressions (`React.lazy` Vitest timeouts, base `:lang` `!important`, Beta font preload, `tabular-nums`, residual jargon), fix P0 frontend privacy/guest-outbox/lock bugs (`DATA-03`, `DATA-05`), build neutral Audience Gate + offline child learning (`CASE-05`), promote `FounderLocalJourney` to default typed no-write Decision Receipt bridge (`OPS-01`), Gate 2 Playwright E2E. |
| **Track 3** | Contributor 3 | `track3/policy-corpus-evals-qa` *(clean at `5090e2e`)* | `policy_corpus/**`, `domain_packs/**`, `evals/**`, `contracts/blueprint-v3/**`, `tools/**`, `docs/blueprint-v3/regional-evidence-register.v1.json`, `README.md`, `ARCHITECTURE.md` | **None** | Official policy PDF archive + real SHA-256 hashes & steward metadata (`EVID-07/10`), all 7 `domain_packs/*.json` Hindi compliance notes + Hindi `forbidden_terms` + SVANidhi `₹15k/₹25k/₹50k` fix, 5-catchment evidence register (Hyderabad, Warangal, Vijayawada, Markapuram, Kurnool), Kurnool 4-card & Roman mixed-script golden oracles, honest eval/doc alignment (`RELEASE-02`). |

---

## Handoff Guides

- [HANDOFF_TRACK2_FRONTEND_UX_I18N.md](./HANDOFF_TRACK2_FRONTEND_UX_I18N.md) — Contributor 2 (exact keep/remove list from `fa2c578` + Blueprint-v3 Gate 1 & Gate 2 frontend tasks)
- [HANDOFF_TRACK3_POLICY_QA_EVALS.md](./HANDOFF_TRACK3_POLICY_QA_EVALS.md) — Contributor 3 (Blueprint-v3 corpus provenance, 5 catchments, Kurnool/Roman oracles, honest evals & docs)

---

## Branch Hygiene & Integration Order

1. **Do NOT merge legacy `track1/backend-hardening-and-arena` (`14d09e2`) or raw `track2/frontend-ux-i18n-jargon` (`fa2c578`) as-is.** Track 1 cherry-picks only the safe security items onto `v3/track1-backend-core-and-safety`; Track 2 applies the cleanup + Blueprint-v3 bridge tasks on `track2/frontend-ux-i18n-jargon`.
2. **Merge order into `main`:** `Track 3` → `Track 2` → `Track 1` (Track 1 owns final `export_openapi.py --check` + `npm run generate:api` + full Gate 1–3 verification).
3. **Never commit `.env` or API keys.** Always copy `.env.example` → `.env` locally.
4. **Never run `git add -A` or `git add .`.** Always use explicit path-scoped `git add`.
5. **Never reformat or reorder imports in the 3 SHA-256 source-pinned backend files:**
   - `backend/app/services/knowledge/reviewed_market_observation.py`
   - `backend/app/services/blueprint/venture_expense_authority_stage.py`
   - `backend/app/services/blueprint/venture_definer_boundary_stage.py`
6. **Keep Alembic active head pinned at `0003_archetypes_and_udhaar`** until Sprint 2 promotes `backend/alembic/staged_ventures/0004..0010` together alongside cookie/CSRF auth (`DATA-04`) and real DPDP erasure (`DATA-07`). DB append-only triggers are applied via `backend/scripts/apply_hardening_sql.py` in CI and local setup.
