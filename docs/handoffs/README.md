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
| **Track 1** | Local Agent (Antigravity) | `main` *(at `a5cb36d` + Sprint 5 `v3/track1-sprint5-catchments-drills-handoffs`)* | `backend/app/**`, `backend/alembic/**`, `backend/docker/**`, `backend/scripts/**`, `backend/tests/**`, `backend/openapi.json`, `frontend/src/api/schema.d.ts` *(sole contract owner)*, `features.yaml`, `.github/workflows/ci.yml`, `docs/handoffs/**`, `AGENTS.md`, `WORK_PLAN.md` | Local Postgres 16 (zero paid keys required) | P0 security/privacy/auth containment (`OPS-03/04/07`, `DATA-04/07/08`, `RELEASE-04/06`), cookie/CSRF sessions, multi-venture RLS + written quotes, exact dated-cash & scaled unit/MOQ engine (`MONEY-01..06`), Decision Receipt v1 + no-write bridge (`REASON-04`, `OPS-01`), fail-closed policy provenance (`EVID-04/07/08`), 5-catchment PIN disambiguation (`CASE-03`, `LOC-01/02`), DB append-only triggers + reproducible release drills. |
| **Track 2** | Contributor 2 | `track2/frontend-ux-i18n-jargon` *(clean from `fa2c578`)* | `frontend/src/**` *(except `src/api/schema.d.ts`)*, `frontend/e2e/**` | **None** (`mock` + Vitest + Playwright) | Fix `fa2c578` regressions (`React.lazy` Vitest timeouts, base `:lang` `!important`, Beta font preload, `tabular-nums`, residual jargon), fix P0 frontend privacy/guest-outbox/lock bugs (`DATA-03`, `DATA-05`), build neutral Audience Gate + offline child learning (`CASE-05`), promote `FounderLocalJourney` to default typed no-write Decision Receipt bridge (`OPS-01`), Gate 2 Playwright E2E. |
| **Track 3** | Contributor 3 | `track3/policy-corpus-evals-qa` *(clean at `5090e2e`)* | `policy_corpus/**`, `domain_packs/**`, `evals/**`, `contracts/blueprint-v3/**`, `tools/**`, `docs/blueprint-v3/regional-evidence-register.v1.json`, `README.md`, `ARCHITECTURE.md` | **None** | Official policy PDF archive + real SHA-256 hashes & steward metadata (`EVID-07/10`), all 7 `domain_packs/*.json` Hindi compliance notes + Hindi `forbidden_terms` + SVANidhi `₹15k/₹25k/₹50k` fix, 5-catchment evidence register (Hyderabad, Warangal, Vijayawada, Markapuram, Kurnool), Kurnool 4-card & Roman mixed-script golden oracles, honest eval/doc alignment (`RELEASE-02`). |

---

## Handoff Guides

- [HANDOFF_TRACK2_FRONTEND_UX_I18N.md](./HANDOFF_TRACK2_FRONTEND_UX_I18N.md) — Contributor 2 (exact keep/remove list from `fa2c578` + Blueprint-v3 Gate 1 & Gate 2 frontend tasks)
- [HANDOFF_TRACK3_POLICY_QA_EVALS.md](./HANDOFF_TRACK3_POLICY_QA_EVALS.md) — Contributor 3 (Blueprint-v3 corpus provenance, 5 catchments, Kurnool/Roman oracles, honest evals & docs)
- [HANDOFF_ANDROID_DEVICE_TESTING.md](./HANDOFF_ANDROID_DEVICE_TESTING.md) — Physical Android device verification runbook (Lane A Web/PWA gate, Lane B Telugu/Hindi Voice Gate `V01`–`V12`, Lane C optional `android/` practice APK)

---

## Live Blueprint-v3 Backend Headers & Endpoints on `main`

Active Alembic head is **`0006_written_quotes_and_barriers`** (tables include `auth_sessions`, `venture_cases`, `venture_case_revisions`, `venture_case_links`, `venture_written_quotes`, and `order_ledger_events` with `FORCE ROW LEVEL SECURITY` and append-only triggers).

| Surface | Header / Cookie / Env Switch | Live Endpoints / Behavior |
|---|---|---|
| **Cookie + CSRF Auth (`DATA-04`)** | Cookies: `sahayak_session` (`HttpOnly`, `SameSite=Lax`), `sahayak_csrf`; Header: `X-CSRF-Token`; Env: `REQUIRE_COOKIE_SESSION_AUTH` | `POST /v1/auth/register`, `POST /v1/auth/login`, `GET /v1/auth/session`, `POST /v1/auth/logout` (`?revoke_all=true`) |
| **Audience Gate (`CASE-05`)** | Header: `X-Sahayak-Audience` (`adult` \| `unknown` \| `child`); Env: `REQUIRE_EXPLICIT_AUDIENCE_GATE` | Explicit `child`/`unknown`/invalid values fail closed with `403 AUDIENCE_RESTRICTED` across `/v1/decisions/*`, `/v1/finance/scenario-estimate`, `/v1/venture-cases/*`, `/v1/ops/orders*`, `/v1/consents/export\|erase`, `/v1/cofounder/turn` |
| **Purpose Grant (`DATA-08`)** | Header: `X-Sahayak-Purpose-Grant` (`denied`/`revoked`/`none`/`false`/`0`) | Fails closed with `403 PURPOSE_GRANT_DENIED` on gated egress routes |
| **Emergency Stops (`RELEASE-06`)** | Env: `EMERGENCY_STOP_WRITES`, `EMERGENCY_STOP_EGRESS` | Fails closed with `503 EMERGENCY_STOP_ACTIVE` (reads remain available on write stop) |
| **Decisions & Bridge (`OPS-01`, `REASON-04`)** | `Cache-Control: no-store` | `POST /v1/decisions/receipt`, `POST /v1/decisions/receipt/withdraw-check`, `POST /v1/decisions/rehearsal-bridge`, `POST /v1/finance/scenario-estimate` |
| **Multi-Venture & Quotes (`DATA-02`, `EVID-06`)** | RLS owner + optional venture isolation | `/v1/venture-cases`, `/v1/venture-cases/{venture_id}`, `/revoke-scope`, `/quotes`, `/quotes/{quote_id}/withdraw`, `/decision-receipt` |
| **Kirana Order Ledger (`OPS-04..08`)** | Append-only + `FORCE RLS` | `POST /v1/ops/orders/{order_id}/events`, `GET /v1/ops/orders/{order_id}/projection`, `GET /v1/ops/orders/{order_id}/reconcile` |
| **DPDP Export / Erasure (`DATA-07`)** | Out-of-DB barrier: `REVOCATION_BARRIER_PATH`, `REVOCATION_BARRIER_REQUIRED` | `GET /v1/consents/export`, `POST /v1/consents/erase` (durable tombstone survives backup restore) |
| **Policy Authority & Channel Gate (`EVID-04/08`)** | Pure deterministic fail-closed checks | `POST /v1/policy/authority-admit`, `POST /v1/policy/channel-claims` |

---

## Branch Hygiene & Integration Order

1. **Do NOT merge legacy `track1/backend-hardening-and-arena` (`14d09e2`) or raw `track2/frontend-ux-i18n-jargon` (`fa2c578`) as-is.** Track 1 work lands cleanly on `main` (Sprints 1–4 at `a5cb36d`, Sprint 5 on `v3/track1-sprint5-catchments-drills-handoffs`); Track 2 applies the cleanup + Blueprint-v3 bridge tasks on `track2/frontend-ux-i18n-jargon`.
2. **Merge order into `main`:** `Track 3` → `Track 2` → `Track 1` (Track 1 owns final `export_openapi.py --check` + `npm run generate:api` + full Gate 1–3 verification).
3. **Never commit `.env` or API keys.** Always copy `.env.example` → `.env` locally.
4. **Never run `git add -A` or `git add .`.** Always use explicit path-scoped `git add`.
5. **Never reformat or reorder imports in the 6 SHA-256 source-pinned backend files:**
   - `backend/app/services/knowledge/reviewed_market_observation.py`
   - `backend/app/services/blueprint/venture_expense_authority_stage.py`
   - `backend/app/services/blueprint/venture_definer_boundary_stage.py`
   - `backend/app/services/blueprint/venture_definer_boundary.py`
   - `backend/alembic/versions/0001_initial_schema_and_rls.py`
   - `backend/alembic/versions/0002_public_storefront_fn.py`
6. **Active Alembic head is `0006_written_quotes_and_barriers`** (includes `auth_sessions`, `venture_cases`, `venture_case_revisions`, `venture_case_links`, `venture_written_quotes`, `order_ledger_events`, `FORCE ROW LEVEL SECURITY`, and append-only triggers). Verify triggers, RLS isolation, backup-restore erasure survival, and pinned SHA-256 integrity via `backend/scripts/verify_release_drills.py --json` (also executed in CI after live-DB `pytest`).
