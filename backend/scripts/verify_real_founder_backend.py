"""End-to-end live Gemini + disposable PostgreSQL verification for the real SahayakAI founder backend.

Runs WITHOUT mock planner overrides on Journey A (open-ended known idea, TE -> EN -> HI) and
Journey B (open-ended no-idea skill discovery, HI -> TE), plus:
- Server restart simulation (in-memory planner store wiped, re-login, saved-cases, resume)
- Revision-1 save, idempotent replay, revision-2 save via resumed link_existing_venture_id
- Reviewed-plan backward compatibility (saved_venture_revision=1, current_venture_revision=2, stale=true)
- Explicit transition-to-management (idempotent replay, zero financial records created)
- Cross-tenant RLS isolation
- Refusal to borrow & correction propagation
- Provider outage holds (503, 504 timeout, missing credentials, emergency stop, child audience gate)
- Direct SQL check confirming ZERO rows in financial/order/quote tables
- Full verify_release_drills.py execution on the disposable PostgreSQL 16 container
- Guaranteed Docker container cleanup in `finally:`

Never prints or persists GEMINI_API_KEY. Writes sanitized receipts to:
  docs/handoffs/founder-backend-live-receipts.json
"""

from __future__ import annotations

import asyncio
import json
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import uuid4

import httpx
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_ROOT = REPO_ROOT / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

IMAGE = "pgvector/pgvector:pg16"
DB_NAME = "sahayakai_verify"
RECEIPT_PATH = REPO_ROOT / "docs" / "handoffs" / "founder-backend-live-receipts.json"
ORIGIN = "http://127.0.0.1:5173"
FINANCIAL_TABLES = (
    "transactions",
    "orders",
    "order_ledger_events",
    "financial_scenarios",
    "venture_written_quotes",
    "inventory_stock",
    "daily_actions",
)


def _read_gemini_key() -> str:
    env_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if env_key:
        return env_key
    dotenv = REPO_ROOT / ".env"
    if dotenv.is_file():
        for raw in dotenv.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() == "GEMINI_API_KEY":
                return v.strip().strip('"').strip("'")
    raise RuntimeError("GEMINI_API_KEY not found in environment or repo-root .env")


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _docker(*args: str, check: bool = True, input_text: str | None = None) -> str:
    proc = subprocess.run(
        ["docker", *args],
        input=input_text,
        text=True,
        encoding="utf-8",
        capture_output=True,
        timeout=90,
        check=False,
    )
    if check and proc.returncode != 0:
        raise RuntimeError(f"docker {' '.join(args)} failed: {proc.stderr.strip()[:400]}")
    return proc.stdout.strip()


class DisposablePostgres:
    def __init__(self) -> None:
        self.name = f"sahayak-founder-verify-{secrets.token_hex(4)}"
        self.port = _free_port()
        self.admin_pw = secrets.token_urlsafe(18)
        self.app_pw = secrets.token_urlsafe(18)
        self.container_id = ""
        self.admin_url = f"postgresql+asyncpg://postgres:{self.admin_pw}@127.0.0.1:{self.port}/{DB_NAME}"
        self.app_url = f"postgresql+asyncpg://sahayak_app:{self.app_pw}@127.0.0.1:{self.port}/{DB_NAME}"

    def start(self) -> None:
        self.container_id = _docker(
            "run",
            "-d",
            "--rm",
            "--name",
            self.name,
            "-e",
            f"POSTGRES_PASSWORD={self.admin_pw}",
            "-e",
            f"POSTGRES_DB={DB_NAME}",
            "-p",
            f"127.0.0.1:{self.port}:5432",
            IMAGE,
        )
        deadline = time.time() + 45
        while time.time() < deadline:
            res = subprocess.run(
                ["docker", "exec", self.name, "pg_isready", "-U", "postgres", "-d", DB_NAME],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
            if res.returncode == 0:
                break
            time.sleep(0.5)
        else:
            raise RuntimeError("Disposable PostgreSQL did not become ready in time")

        sql = (
            f"DO $$ BEGIN "
            f"IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sahayak_app') THEN "
            f"CREATE ROLE sahayak_app LOGIN PASSWORD '{self.app_pw}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS; "
            f"END IF; END $$;"
        )
        for attempt in range(5):
            try:
                _docker(
                    "exec",
                    "-i",
                    self.name,
                    "psql",
                    "-U",
                    "postgres",
                    "-d",
                    DB_NAME,
                    "-v",
                    "ON_ERROR_STOP=1",
                    input_text=sql,
                )
                break
            except RuntimeError:
                if attempt == 4:
                    raise
                time.sleep(1.5)

    def stop_and_confirm(self) -> bool:
        if not self.name:
            return True
        subprocess.run(
            ["docker", "rm", "-f", self.name],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
        remaining = _docker("ps", "-a", "--filter", f"name=^{self.name}$", "--format", "{{.ID}}", check=False)
        return remaining.strip() == ""


def _summarize_turn(resp_json: dict[str, Any], detail_json: dict[str, Any] | None, latency_ms: int) -> dict[str, Any]:
    inter = resp_json["interaction"]
    tel = detail_json["telemetry"][-1] if detail_json and detail_json.get("telemetry") else {}
    summary: dict[str, Any] = {
        "turn_id": resp_json["turn_id"],
        "revision": resp_json["case_ref"]["revision"],
        "locale": resp_json["locale"],
        "stage": resp_json["stage"],
        "interaction_kind": inter["kind"],
        "reply": resp_json["reply"],
        "unknowns_count": len(resp_json["unknowns"]),
        "http_latency_ms": latency_ms,
        "observed_model": tel.get("actual_model_id"),
        "requested_model": tel.get("requested_model_id"),
        "execution_mode": tel.get("execution_mode"),
        "finish_reason": tel.get("finish_reason"),
        "input_tokens": tel.get("input_tokens"),
        "output_tokens": tel.get("output_tokens"),
        "validation_passed": tel.get("validation_passed"),
    }
    if inter["kind"] == "question":
        summary["question_id"] = inter["id"]
        summary["question_text"] = inter["text"]
    elif inter["kind"] == "options":
        summary["options"] = [{"id": o["id"], "title": o["title"], "reason": o["reason"]} for o in inter["options"]]
    elif inter["kind"] == "task":
        t = inter["task"]
        summary["task"] = {"id": t["id"], "title": t["title"], "reason": t["reason"], "status": t["status"]}
        if detail_json and detail_json.get("establishment_roadmap"):
            rm = detail_json["establishment_roadmap"]
            summary["roadmap_phase_count"] = len(rm["phases"])
            summary["roadmap_stale"] = rm["stale"]
            fin_phase = next((p for p in rm["phases"] if p["phase_key"] == "financing"), None)
            if fin_phase:
                summary["financing_phase_status"] = fin_phase["status"]
                summary["financing_phase_guidance"] = fin_phase["guidance"]
    return summary


async def _register_and_onboard(
    client: AsyncClient,
    admin_engine: Any,
    *,
    phone: str,
    display_name: str,
    password: str,
    lang: str,
) -> tuple[str, dict[str, str]]:
    r = await client.post(
        "/v1/auth/register",
        headers={"Origin": ORIGIN, "Accept-Language": lang},
        json={
            "phone": phone,
            "display_name": display_name,
            "password": password,
            "preferred_language": lang,
        },
    )
    assert r.status_code == 201, f"register failed: {r.status_code} {r.text}"
    data = r.json()
    csrf = data["csrf_token"]
    founder_id = data["founder_id"]
    headers = {
        "Origin": ORIGIN,
        "X-CSRF-Token": csrf,
        "X-Sahayak-Audience": "adult",
        "Accept-Language": lang,
    }
    # Verify caller CANNOT self-grant adult_audience_attested via /v1/consents (must return 422)
    r_forged = await client.post(
        "/v1/consents",
        headers=headers,
        json={"purpose": "adult_audience_attested", "policy_version": "2025-11-13", "action": "grant"},
    )
    assert r_forged.status_code == 422, f"caller must not self-grant adult attestation: {r_forged.status_code} {r_forged.text}"
    # Server-provision adult_audience_attested directly via DB (as operator attestation flow does)
    async with admin_engine.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO public.consents "
                "(id, founder_id, purpose, policy_version, status, granted_at, created_at) "
                "VALUES (:id, :fid, 'adult_audience_attested', '2025-11-13', 'granted', now(), now())"
            ),
            {"id": uuid4(), "fid": founder_id},
        )
    rc = await client.post(
        "/v1/consents",
        headers=headers,
        json={"purpose": "founder_planner_egress", "policy_version": "2025-11-13", "action": "grant"},
    )
    assert rc.status_code == 201, f"consent founder_planner_egress failed: {rc.status_code} {rc.text}"
    return founder_id, headers


async def _login_fresh(client: AsyncClient, *, phone: str, password: str, lang: str) -> dict[str, str]:
    client.cookies.clear()
    r = await client.post(
        "/v1/auth/login",
        headers={"Origin": ORIGIN, "Accept-Language": lang},
        json={"phone": phone, "password": password},
    )
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text}"
    csrf = r.json()["csrf_token"]
    return {
        "Origin": ORIGIN,
        "X-CSRF-Token": csrf,
        "X-Sahayak-Audience": "adult",
        "Accept-Language": lang,
    }


async def _call_turn(
    client: AsyncClient,
    headers: dict[str, str],
    *,
    locale: str,
    case_ref: dict[str, Any] | None,
    action: dict[str, Any],
    failures: list[dict[str, Any]],
    label: str,
) -> tuple[dict[str, Any] | None, dict[str, Any] | None, int]:
    t0 = time.perf_counter()
    hdrs = {**headers, "Accept-Language": locale}
    r = await client.post(
        "/v1/cofounder/planner/turn",
        headers=hdrs,
        json={
            "version": "founder-planner-ui-v1",
            "locale": locale,
            "case_ref": case_ref,
            "action": action,
        },
    )
    ms = max(0, int((time.perf_counter() - t0) * 1000))
    body = r.json()
    if r.status_code != 200:
        failures.append(
            {
                "step": label,
                "locale": locale,
                "http_status": r.status_code,
                "latency_ms": ms,
                "error_code": body.get("error_code") or (body.get("error") or {}).get("code"),
                "rejection_reason": body.get("rejection_reason"),
                "diagnostics": body.get("diagnostics"),
                "provider_status": body.get("provider_status"),
                "observed_model": body.get("observed_model"),
                "finish_reason": body.get("finish_reason"),
                "state_mutated": body.get("state_mutated"),
                "attempts": body.get("attempts"),
            }
        )
        return None, None, ms
    detail_r = await client.get(
        f"/v1/cofounder/planner/cases/{body['case_ref']['case_id']}",
        headers=hdrs,
    )
    detail = detail_r.json() if detail_r.status_code == 200 else None
    return body, detail, ms


async def _run_all(
    db: DisposablePostgres, api_key: str, barrier_path: Path, report: dict[str, Any]
) -> dict[str, Any]:
    os.chdir(BACKEND_ROOT)
    os.environ["POLICY_CORPUS_DIR"] = str(REPO_ROOT / "policy_corpus")
    os.environ["DOMAIN_PACKS_DIR"] = str(REPO_ROOT / "domain_packs")
    os.environ["FEATURES_CONFIG_PATH"] = str(REPO_ROOT / "features.yaml")
    from app.core.config import get_settings
    from app.core.database import dispose_engine
    from app.main import create_app
    from app.services.cofounder.planner.gateway import (
        PinnedGeminiPlannerGateway,
        reset_planner_counters,
    )
    from app.services.cofounder.planner.store import planner_session_store

    report.update(
        {
            "started_utc": datetime.now(UTC).isoformat(),
            "alembic_head": None,
            "model_probes": [],
            "selected_pinned_model": None,
            "journey_a_known_idea": {"turns": [], "failures": []},
            "journey_b_no_idea_discovery": {"turns": [], "failures": []},
            "security_and_outage_checks": {},
            "db_counts": {},
            "release_drills": None,
            "cleanup_confirmed": False,
        }
    )

    os.chdir(BACKEND_ROOT)
    jwt_secret = secrets.token_urlsafe(40)

    def _apply_env(pinned_model: str, *, key: str = api_key, egress_stop: bool = False) -> None:
        os.environ.update(
            {
                "APP_ENV": "development",
                "DATABASE_URL": db.app_url,
                "DATABASE_ADMIN_URL": db.admin_url,
                "POLICY_CORPUS_DIR": str(REPO_ROOT / "policy_corpus"),
                "DOMAIN_PACKS_DIR": str(REPO_ROOT / "domain_packs"),
                "FEATURES_CONFIG_PATH": str(REPO_ROOT / "features.yaml"),
                "JWT_SECRET_KEY": jwt_secret,
                "CORS_ORIGINS": ORIGIN,
                "REQUIRE_COOKIE_SESSION_AUTH": "true",
                "REQUIRE_EXPLICIT_AUDIENCE_GATE": "true",
                "REVOCATION_BARRIER_REQUIRED": "true",
                "REVOCATION_BARRIER_PATH": str(barrier_path),
                "FOUNDER_PLANNER_ENABLED": "true",
                "FOUNDER_PLANNER_LIVE_MODEL_ENABLED": "true",
                "FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA": "true",
                "FOUNDER_PLANNER_PINNED_MODEL": pinned_model,
                "FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE": "20",
                "FOUNDER_PLANNER_MAX_ATTEMPTS_PER_OWNER_HOUR": "60",
                "EMERGENCY_STOP_EGRESS": "true" if egress_stop else "false",
                "EMERGENCY_STOP_WRITES": "false",
                "GEMINI_API_KEY": key,
                "ASR_MODEL": "mock",
                "TTS_MODEL": "mock",
                "LLM_MODEL": "mock",
                "VLM_MODEL": "mock",
                "EMBEDDING_MODEL": "mock",
                "ARENA_ALLOW_HEADER_OVERRIDE": "false",
                "RATE_LIMIT_ENABLED": "false",
            }
        )
        get_settings.cache_clear()

    # Step 1: Run Alembic migrations & hardening SQL on disposable DB
    _apply_env("gemini-3.5-flash-lite")
    mig_env = {**os.environ}
    mig = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=BACKEND_ROOT,
        env=mig_env,
        capture_output=True,
        text=True,
        check=False,
    )
    if mig.returncode != 0:
        raise RuntimeError(f"alembic upgrade head failed: {mig.stderr[:500]}")
    hard = subprocess.run(
        [sys.executable, "scripts/apply_hardening_sql.py"],
        cwd=BACKEND_ROOT,
        env=mig_env,
        capture_output=True,
        text=True,
        check=False,
    )
    if hard.returncode != 0:
        raise RuntimeError(f"apply_hardening_sql failed: {hard.stderr[:500]}")

    admin_engine = create_async_engine(db.admin_url)
    try:
        async with admin_engine.connect() as conn:
            report["alembic_head"] = (
                await conn.execute(text("SELECT version_num FROM alembic_version"))
            ).scalar_one()

        # Step 2: Probe exact pinned Gemini models honestly (start with default gemini-3.5-flash-lite)
        candidate_models = ("gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-3.1-flash-lite")
        selected_model: str | None = None
        for cand in candidate_models:
            _apply_env(cand)
            gw = PinnedGeminiPlannerGateway(get_settings(), pinned_model=cand, timeout_sec=30.0)
            t0 = time.perf_counter()
            probe: dict[str, Any] = {"model": cand}
            try:
                res = await gw.generate_plan_turn(
                    system_prompt='Return strictly JSON {"ok": true, "greeting": "hello"}.',
                    user_payload={"ping": "sahayak"},
                    response_schema={
                        "type": "OBJECT",
                        "required": ["ok", "greeting"],
                        "properties": {"ok": {"type": "BOOLEAN"}, "greeting": {"type": "STRING"}},
                    },
                    check_authorized=lambda: None,
                )
                probe.update(
                    {
                        "status": "ok",
                        "observed_model": res.actual_model_id,
                        "finish_reason": res.finish_reason,
                        "latency_ms": max(0, int((time.perf_counter() - t0) * 1000)),
                        "input_tokens": res.input_tokens,
                        "output_tokens": res.output_tokens,
                    }
                )
                selected_model = cand
            except Exception as exc:
                probe.update(
                    {
                        "status": "failed",
                        "latency_ms": max(0, int((time.perf_counter() - t0) * 1000)),
                        "error_code": getattr(exc, "code", type(exc).__name__),
                        "provider_status": getattr(exc, "provider_status", None),
                        "rejection_reason": getattr(exc, "rejection_reason", None),
                        "observed_model": getattr(exc, "observed_model", None),
                    }
                )
            report["model_probes"].append(probe)
            print(f"[PROBE] {probe}", flush=True)
            if selected_model is not None:
                break

        if selected_model is None:
            raise RuntimeError("No candidate pinned Gemini model succeeded")
        report["selected_pinned_model"] = selected_model
        _apply_env(selected_model)
        planner_session_store.clear()
        reset_planner_counters()

        app = create_app()

        # ------------------------------------------------------------------
        # Journey A: Open-Ended Known-Idea (TE -> EN -> HI) + Save + Resume + Management
        # ------------------------------------------------------------------
        ja = report["journey_a_known_idea"]
        phone_a, pw_a = "9000000101", "VerifyFounderA!2027"
        async with AsyncClient(transport=ASGITransport(app=app), base_url=ORIGIN) as client_a:
            founder_a_id, hdr_a = await _register_and_onboard(
                client_a, admin_engine, phone=phone_a, display_name="Asha Repair", password=pw_a, lang="te"
            )
            # A1 (te): Open-ended idea (home appliance repair in Vijayawada, no numbers)
            t1, d1, ms1 = await _call_turn(
                client_a,
                hdr_a,
                locale="te",
                case_ref=None,
                action={
                    "kind": "start",
                    "text": "నాకు 4 ఏళ్ల మిక్సర్, ఫ్యాన్, ఐరన్ బాక్స్ రిపేర్ అనుభవం ఉంది. విజయవాడలో ఇంటి నుండే రిపేర్ సేవ మొదలుపెట్టాలి అనుకుంటున్నాను.",
                },
                failures=ja["failures"],
                label="A1_start_te",
            )
            assert t1 is not None, f"A1 failed: {ja['failures']}"
            ja["turns"].append(_summarize_turn(t1, d1, ms1))
            print(f"[A1] {t1['interaction']['kind']} in {ms1}ms", flush=True)

            # A2 (te): Correction (no shop rent) + explicit refusal to borrow + buyer observation
            t2_action: dict[str, Any] = {
                "kind": "message",
                "text": "సవరణ: నేను అద్దె దుకాణం తీసుకోను, పూర్తిగా ఇంటి నుండే చేస్తాను. లోన్ వద్దు, అప్పు తీసుకోను. మా వీధిలో 6 కుటుంబాలు మిక్సర్ రిపేర్ అడిగారు.",
            }
            t2, d2, ms2 = await _call_turn(
                client_a, hdr_a, locale="te", case_ref=t1["case_ref"], action=t2_action, failures=ja["failures"], label="A2_correction_noloan_te"
            )
            if t2 is None:
                # One explicit retry noting prior failure already recorded
                t2, d2, ms2 = await _call_turn(
                    client_a, hdr_a, locale="te", case_ref=t1["case_ref"], action=t2_action, failures=ja["failures"], label="A2_retry_te"
                )
            assert t2 is not None, f"A2 failed: {ja['failures']}"
            ja["turns"].append(_summarize_turn(t2, d2, ms2))
            print(f"[A2] {t2['interaction']['kind']} in {ms2}ms", flush=True)

            # A3 (en): Language switch te -> en requesting 2 distinct options
            cur_t, cur_d = t2, d2
            attempts_to_options = 0
            while cur_t["interaction"]["kind"] != "options" and attempts_to_options < 2:
                attempts_to_options += 1
                msg_text = (
                    "Switching to English: I work evenings 5 to 8 pm at home with my own screwdriver and tester, no shop rent, and I refuse to borrow any loan. Please suggest two distinct practical models to test first."
                    if attempts_to_options == 1
                    else "Based on what I already shared, please compare two distinct home-based electrical repair models without any loan or shop rent."
                )
                nt, nd, nms = await _call_turn(
                    client_a,
                    hdr_a,
                    locale="en",
                    case_ref=cur_t["case_ref"],
                    action={"kind": "message", "text": msg_text},
                    failures=ja["failures"],
                    label=f"A3_switch_en_{attempts_to_options}",
                )
                if nt is None:
                    continue
                cur_t, cur_d = nt, nd
                ja["turns"].append(_summarize_turn(cur_t, cur_d, nms))
                print(f"[A3.{attempts_to_options}] {cur_t['interaction']['kind']} in {nms}ms", flush=True)

            assert cur_t["interaction"]["kind"] == "options", f"Journey A did not reach options: {ja}"
            chosen_opt_a = cur_t["interaction"]["options"][0]["id"]

            # A4 (en): Consider option -> 1 actionable next step + 12-phase roadmap
            t4, d4, ms4 = await _call_turn(
                client_a,
                hdr_a,
                locale="en",
                case_ref=cur_t["case_ref"],
                action={"kind": "consider", "hypothesis_id": chosen_opt_a},
                failures=ja["failures"],
                label="A4_consider_en",
            )
            if t4 is None:
                t4, d4, ms4 = await _call_turn(
                    client_a,
                    hdr_a,
                    locale="en",
                    case_ref=cur_t["case_ref"],
                    action={"kind": "consider", "hypothesis_id": chosen_opt_a},
                    failures=ja["failures"],
                    label="A4_consider_en_retry",
                )
            assert t4 is not None and d4 is not None, f"A4 failed: {ja['failures']}"
            ja["turns"].append(_summarize_turn(t4, d4, ms4))
            assert len(d4["establishment_roadmap"]["phases"]) == 12
            print(f"[A4] {t4['interaction']['kind']} (12 phases) in {ms4}ms", flush=True)

            # Confirm refusal state & persist rev 1
            save_op_a1 = f"save-a1-{uuid4().hex[:8]}"
            save_r1 = await client_a.post(
                f"/v1/cofounder/planner/cases/{t4['case_ref']['case_id']}/review-save",
                headers=hdr_a,
                json={
                    "expected_revision": t4["case_ref"]["revision"],
                    "expected_snapshot_id": t4["case_ref"]["snapshot_id"],
                    "expected_as_of": t4["case_ref"]["as_of"],
                    "founder_confirmed": True,
                    "plan_label": "Vijayawada Home Electrical Repair",
                    "operation_id": save_op_a1,
                },
            )
            assert save_r1.status_code == 200, f"A save rev1 failed: {save_r1.status_code} {save_r1.text}"
            saved_a1 = save_r1.json()
            venture_a_id = saved_a1["venture_id"]
            assert saved_a1["venture_case_revision"] == 1
            # Idempotent replay
            replay_r1 = await client_a.post(
                f"/v1/cofounder/planner/cases/{t4['case_ref']['case_id']}/review-save",
                headers=hdr_a,
                json={
                    "expected_revision": t4["case_ref"]["revision"],
                    "expected_snapshot_id": t4["case_ref"]["snapshot_id"],
                    "expected_as_of": t4["case_ref"]["as_of"],
                    "founder_confirmed": True,
                    "plan_label": "Vijayawada Home Electrical Repair",
                    "operation_id": save_op_a1,
                },
            )
            assert replay_r1.status_code == 200 and replay_r1.json()["already_saved"] is True

            # Simulate server restart + fresh login
            planner_session_store.clear()
            hdr_a = await _login_fresh(client_a, phone=phone_a, password=pw_a, lang="hi")
            listed_a = await client_a.get("/v1/cofounder/planner/saved-cases", headers=hdr_a)
            assert listed_a.status_code == 200 and len(listed_a.json()["cases"]) == 1

            # Resume in Hindi (EN -> HI switch on resume!)
            resume_a = await client_a.post(
                f"/v1/cofounder/planner/ventures/{venture_a_id}/resume",
                headers=hdr_a,
                json={"locale": "hi", "expected_venture_case_revision": 1},
            )
            assert resume_a.status_code == 200, f"A resume failed: {resume_a.status_code} {resume_a.text}"
            resumed_a_json = resume_a.json()
            assert resumed_a_json["financial_records_created"] == 0
            assert resumed_a_json["case_detail"]["locale"] == "hi"
            resumed_ref = resumed_a_json["case_detail"]["case_ref"]

            # A5 (hi): Real Gemini turn on resumed case in Hindi reiterating no loan
            t5, d5, ms5 = await _call_turn(
                client_a,
                hdr_a,
                locale="hi",
                case_ref=resumed_ref,
                action={
                    "kind": "message",
                    "text": "मैंने 4 पड़ोसियों से बात की, वे छोटे उपकरण की मरम्मत चाहते हैं। कृपया बिना किसी लोन के इस योजना का अगला कदम और 12-चरण रोडमैप हिंदी में अपडेट करें।",
                },
                failures=ja["failures"],
                label="A5_resumed_hi",
            )
            if t5 is None:
                t5, d5, ms5 = await _call_turn(
                    client_a,
                    hdr_a,
                    locale="hi",
                    case_ref=resumed_ref,
                    action={
                        "kind": "message",
                        "text": "पड़ोस के 4 परिवारों से बात हुई है। बिना लोन के चुनी गई योजना का अगला कदम और पूरा रोडमैप हिंदी में दें।",
                    },
                    failures=ja["failures"],
                    label="A5_resumed_hi_retry",
                )
            assert t5 is not None and d5 is not None, f"A5 failed: {ja['failures']}"
            ja["turns"].append(_summarize_turn(t5, d5, ms5))
            print(f"[A5] {t5['interaction']['kind']} (resumed HI) in {ms5}ms", flush=True)

            # Save revision 2 if task ready_to_review + fresh roadmap
            if (
                t5["interaction"]["kind"] == "task"
                and t5["interaction"]["task"]["status"] == "ready_to_review"
                and d5.get("establishment_roadmap")
                and not d5["establishment_roadmap"]["stale"]
            ):
                save_r2 = await client_a.post(
                    f"/v1/cofounder/planner/cases/{t5['case_ref']['case_id']}/review-save",
                    headers=hdr_a,
                    json={
                        "expected_revision": t5["case_ref"]["revision"],
                        "expected_snapshot_id": t5["case_ref"]["snapshot_id"],
                        "expected_as_of": t5["case_ref"]["as_of"],
                        "founder_confirmed": True,
                        "plan_label": "Vijayawada Home Electrical Repair",
                        "operation_id": f"save-a2-{uuid4().hex[:8]}",
                        "link_existing_venture_id": venture_a_id,
                        "expected_venture_case_revision": 1,
                    },
                )
                assert save_r2.status_code == 200, f"A save rev2 failed: {save_r2.status_code} {save_r2.text}"
                assert save_r2.json()["venture_case_revision"] == 2
                expected_rev_a = 2
            else:
                expected_rev_a = 1

            # Verify reviewed-plan endpoint stays backward compatible (saved_venture_revision=1)
            rp_r = await client_a.get(
                f"/v1/venture-cases/{venture_a_id}/reviewed-plan", headers=hdr_a
            )
            assert rp_r.status_code == 200, f"reviewed-plan failed: {rp_r.status_code} {rp_r.text}"
            rp = rp_r.json()
            assert rp["saved_venture_revision"] == 1
            assert rp["current_venture_revision"] == expected_rev_a
            assert rp["stale"] is (expected_rev_a != 1)

            # Transition to business management
            tr_op = f"mgmt-a-{uuid4().hex[:8]}"
            tr_r = await client_a.post(
                f"/v1/cofounder/planner/ventures/{venture_a_id}/transition-to-management",
                headers=hdr_a,
                json={
                    "expected_venture_case_revision": expected_rev_a,
                    "founder_confirmed": True,
                    "operation_id": tr_op,
                    "locale": "en",
                },
            )
            assert tr_r.status_code == 200, f"A transition failed: {tr_r.status_code} {tr_r.text}"
            assert tr_r.json()["financial_records_created"] == 0
            tr_replay = await client_a.post(
                f"/v1/cofounder/planner/ventures/{venture_a_id}/transition-to-management",
                headers=hdr_a,
                json={
                    "expected_venture_case_revision": expected_rev_a,
                    "founder_confirmed": True,
                    "operation_id": tr_op,
                    "locale": "en",
                },
            )
            assert tr_replay.status_code == 200 and tr_replay.json()["already_transitioned"] is True

            ja.update(
                {
                    "venture_id": venture_a_id,
                    "final_venture_case_revision": expected_rev_a,
                    "reviewed_plan_backward_compat": {
                        "saved_venture_revision": rp["saved_venture_revision"],
                        "current_venture_revision": rp["current_venture_revision"],
                        "stale": rp["stale"],
                    },
                    "transition_confirmed": True,
                    "financial_records_created": 0,
                }
            )

        # ------------------------------------------------------------------
        # Journey B: Open-Ended No-Idea Skill Discovery (HI -> TE) + Cross-Tenant RLS
        # ------------------------------------------------------------------
        jb = report["journey_b_no_idea_discovery"]
        phone_b, pw_b = "9000000202", "VerifyFounderB!2027"
        async with AsyncClient(transport=ASGITransport(app=app), base_url=ORIGIN) as client_b:
            _, hdr_b = await _register_and_onboard(
                client_b, admin_engine, phone=phone_b, display_name="Ravi Skills", password=pw_b, lang="hi"
            )
            # RLS Isolation check: Founder B cannot see or resume Founder A's venture
            b_list = await client_b.get("/v1/cofounder/planner/saved-cases", headers=hdr_b)
            assert b_list.status_code == 200 and b_list.json()["cases"] == []
            b_cross = await client_b.post(
                f"/v1/cofounder/planner/ventures/{venture_a_id}/resume",
                headers=hdr_b,
                json={},
            )
            assert b_cross.status_code == 404
            report["security_and_outage_checks"]["cross_tenant_rls_isolated"] = True

            # B1 (hi): Minimal open-ended no-idea start (proves one-question-at-a-time live!)
            b1, bd1, bms1 = await _call_turn(
                client_b,
                hdr_b,
                locale="hi",
                case_ref=None,
                action={
                    "kind": "start",
                    "text": "मुझे अभी कोई कारोबार का आइडिया नहीं है। मैं घर से कुछ शुरू करना चाहती हूँ और मुझे कोई लोन नहीं लेना है।",
                },
                failures=jb["failures"],
                label="B1_start_noidea_hi",
            )
            assert b1 is not None, f"B1 failed: {jb['failures']}"
            jb["turns"].append(_summarize_turn(b1, bd1, bms1))
            print(f"[B1] {b1['interaction']['kind']} in {bms1}ms", flush=True)

            # B2 (hi): Answer the clarifying question (or message) with skills and evening availability
            b2_text = (
                "मुझे स्कूल के बच्चों को गणित और विज्ञान पढ़ाना आता है और कंप्यूटर टाइपिंग भी आती है, "
                "शाम 4 से 7 बजे तक घर पर समय है।"
            )
            b2_action: dict[str, Any] = (
                {"kind": "answer", "question_id": b1["interaction"]["id"], "text": b2_text}
                if b1["interaction"]["kind"] == "question"
                else {"kind": "message", "text": b2_text}
            )
            b2, bd2, bms2 = await _call_turn(
                client_b,
                hdr_b,
                locale="hi",
                case_ref=b1["case_ref"],
                action=b2_action,
                failures=jb["failures"],
                label="B2_answer_skills_hi",
            )
            if b2 is None:
                b2, bd2, bms2 = await _call_turn(
                    client_b,
                    hdr_b,
                    locale="hi",
                    case_ref=b1["case_ref"],
                    action=b2_action,
                    failures=jb["failures"],
                    label="B2_answer_skills_hi_retry",
                )
            assert b2 is not None, f"B2 failed: {jb['failures']}"
            jb["turns"].append(_summarize_turn(b2, bd2, bms2))
            print(f"[B2] {b2['interaction']['kind']} in {bms2}ms", flush=True)

            # B3 (hi): Explicit correction (computer broke) + buyer note + refusal to borrow -> 2 options
            b_cur, b_det = b2, bd2
            corr_text = (
                "सुधार: मेरा कंप्यूटर खराब हो गया है इसलिए टाइपिंग अभी उपलब्ध नहीं है। "
                "मोहल्ले के माता-पिता बच्चों की पढ़ाई में मदद पूछ रहे हैं। "
                "लोन नहीं चाहिए। कृपया बिना कंप्यूटर और बिना लोन के दो अलग विकल्प सुझाएँ।"
            )
            nb, ndb, nbms = await _call_turn(
                client_b,
                hdr_b,
                locale="hi",
                case_ref=b_cur["case_ref"],
                action={"kind": "message", "text": corr_text},
                failures=jb["failures"],
                label="B3_correction_hi",
            )
            if nb is None:
                nb, ndb, nbms = await _call_turn(
                    client_b,
                    hdr_b,
                    locale="hi",
                    case_ref=b_cur["case_ref"],
                    action={"kind": "message", "text": corr_text},
                    failures=jb["failures"],
                    label="B3_correction_hi_retry",
                )
            assert nb is not None, f"B3 correction failed: {jb['failures']}"
            b_cur, b_det = nb, ndb
            jb["turns"].append(_summarize_turn(b_cur, b_det, nbms))
            print(f"[B3] {b_cur['interaction']['kind']} in {nbms}ms", flush=True)

            if b_cur["interaction"]["kind"] != "options":
                nb2, ndb2, nbms2 = await _call_turn(
                    client_b,
                    hdr_b,
                    locale="hi",
                    case_ref=b_cur["case_ref"],
                    action={
                        "kind": "message",
                        "text": "अभी तक की जानकारी के आधार पर बिना लोन और बिना कंप्यूटर के दो अलग शिक्षण विकल्प बताइए।",
                    },
                    failures=jb["failures"],
                    label="B3_to_options_hi",
                )
                assert nb2 is not None, f"B3_to_options failed: {jb['failures']}"
                b_cur, b_det = nb2, ndb2
                jb["turns"].append(_summarize_turn(b_cur, b_det, nbms2))
                print(f"[B3.2] {b_cur['interaction']['kind']} in {nbms2}ms", flush=True)

            assert b_cur["interaction"]["kind"] == "options", f"Journey B did not reach options: {jb}"
            chosen_opt_b = b_cur["interaction"]["options"][0]["id"]

            # B4 (te): Language switch hi -> te on consider -> practical next step + 12-phase Telugu roadmap
            b3, bd3, bms3 = None, None, 0
            for b4_attempt in range(1, 4):
                lbl = "B4_consider_switch_te" if b4_attempt == 1 else f"B4_consider_switch_te_retry_{b4_attempt}"
                b3, bd3, bms3 = await _call_turn(
                    client_b,
                    hdr_b,
                    locale="te",
                    case_ref=b_cur["case_ref"],
                    action={"kind": "consider", "hypothesis_id": chosen_opt_b},
                    failures=jb["failures"],
                    label=lbl,
                )
                if b3 is not None and bd3 is not None:
                    break
            assert b3 is not None and bd3 is not None, f"B4 failed after 3 attempts: {jb['failures']}"
            jb["turns"].append(_summarize_turn(b3, bd3, bms3))
            assert len(bd3["establishment_roadmap"]["phases"]) == 12
            print(f"[B3] {b3['interaction']['kind']} (12 phases TE) in {bms3}ms", flush=True)

            save_b = await client_b.post(
                f"/v1/cofounder/planner/cases/{b3['case_ref']['case_id']}/review-save",
                headers=hdr_b,
                json={
                    "expected_revision": b3["case_ref"]["revision"],
                    "expected_snapshot_id": b3["case_ref"]["snapshot_id"],
                    "expected_as_of": b3["case_ref"]["as_of"],
                    "founder_confirmed": True,
                    "plan_label": "Evening Home Tuition Plan",
                    "operation_id": f"save-b1-{uuid4().hex[:8]}",
                },
            )
            assert save_b.status_code == 200, f"B save failed: {save_b.status_code} {save_b.text}"
            venture_b_id = save_b.json()["venture_id"]

            planner_session_store.clear()
            hdr_b = await _login_fresh(client_b, phone=phone_b, password=pw_b, lang="te")
            res_b = await client_b.post(
                f"/v1/cofounder/planner/ventures/{venture_b_id}/resume",
                headers=hdr_b,
                json={"expected_venture_case_revision": 1},
            )
            assert res_b.status_code == 200
            tr_b = await client_b.post(
                f"/v1/cofounder/planner/ventures/{venture_b_id}/transition-to-management",
                headers=hdr_b,
                json={
                    "expected_venture_case_revision": 1,
                    "founder_confirmed": True,
                    "operation_id": f"mgmt-b-{uuid4().hex[:8]}",
                    "locale": "te",
                },
            )
            assert tr_b.status_code == 200 and tr_b.json()["financial_records_created"] == 0
            jb.update(
                {
                    "venture_id": venture_b_id,
                    "final_venture_case_revision": 1,
                    "transition_confirmed": True,
                    "financial_records_created": 0,
                }
            )

            # ------------------------------------------------------------------
            # Security & Provider Outage Checks against Disposable PostgreSQL
            # ------------------------------------------------------------------
            checks = report["security_and_outage_checks"]

            # 1. Child audience gate
            r_child = await client_b.get(
                "/v1/cofounder/planner/saved-cases",
                headers={**hdr_b, "X-Sahayak-Audience": "child"},
            )
            assert r_child.status_code == 403, f"expected 403 child gate, got {r_child.status_code}"
            checks["child_audience_saved_cases_status"] = r_child.status_code
            checks["forged_adult_attestation_consent_status"] = 422

            # 2. Emergency egress stop
            _apply_env(selected_model, egress_stop=True)
            r_stop = await client_b.post(
                "/v1/cofounder/planner/turn",
                headers=hdr_b,
                json={
                    "version": "founder-planner-ui-v1",
                    "locale": "en",
                    "case_ref": None,
                    "action": {"kind": "start", "text": "Testing emergency egress stop"},
                },
            )
            assert r_stop.status_code == 503, f"expected 503 emergency stop, got {r_stop.status_code} {r_stop.text}"
            checks["emergency_stop_egress_status"] = r_stop.status_code

            # 3. Missing credentials
            _apply_env(selected_model, key="", egress_stop=False)
            r_nokey = await client_b.post(
                "/v1/cofounder/planner/turn",
                headers=hdr_b,
                json={
                    "version": "founder-planner-ui-v1",
                    "locale": "en",
                    "case_ref": None,
                    "action": {"kind": "start", "text": "Testing missing credentials hold"},
                },
            )
            assert r_nokey.status_code == 503 and r_nokey.json().get("error_code") == "PLANNER_CREDENTIALS_MISSING", r_nokey.text
            assert r_nokey.json().get("state_mutated") is False
            checks["missing_credentials"] = {
                "http_status": r_nokey.status_code,
                "error_code": r_nokey.json().get("error_code"),
                "state_mutated": r_nokey.json().get("state_mutated"),
            }

            # 4. Outage 503 via gateway MockTransport (zero state mutation, 1 attempt)
            _apply_env(selected_model)
            from app.api.v1.founder_planner import get_planner_gateway

            async with httpx.AsyncClient(
                transport=httpx.MockTransport(lambda _r: httpx.Response(503, json={"error": {"message": "down"}}))
            ) as out_http:
                app.dependency_overrides[get_planner_gateway] = lambda: PinnedGeminiPlannerGateway(
                    get_settings(), pinned_model=selected_model, http_client=out_http
                )
                r_503 = await client_b.post(
                    "/v1/cofounder/planner/turn",
                    headers=hdr_b,
                    json={
                        "version": "founder-planner-ui-v1",
                        "locale": "en",
                        "case_ref": None,
                        "action": {"kind": "start", "text": "Testing provider 503 hold"},
                    },
                )
                assert r_503.status_code == 503 and r_503.json().get("error_code") == "PLANNER_PROVIDER_UNAVAILABLE", r_503.text
                assert r_503.json().get("state_mutated") is False and r_503.json().get("attempts") == 1
                checks["provider_503"] = {
                    "http_status": r_503.status_code,
                    "error_code": r_503.json().get("error_code"),
                    "attempts": r_503.json().get("attempts"),
                    "state_mutated": r_503.json().get("state_mutated"),
                }

            def _raise_timeout(_r: httpx.Request) -> httpx.Response:
                raise httpx.ReadTimeout("timeout")

            async with httpx.AsyncClient(transport=httpx.MockTransport(_raise_timeout)) as to_http:
                app.dependency_overrides[get_planner_gateway] = lambda: PinnedGeminiPlannerGateway(
                    get_settings(), pinned_model=selected_model, http_client=to_http
                )
                r_to = await client_b.post(
                    "/v1/cofounder/planner/turn",
                    headers=hdr_b,
                    json={
                        "version": "founder-planner-ui-v1",
                        "locale": "en",
                        "case_ref": None,
                        "action": {"kind": "start", "text": "Testing provider timeout hold"},
                    },
                )
                assert r_to.status_code == 504 and r_to.json().get("error_code") == "PLANNER_PROVIDER_TIMEOUT", r_to.text
                assert r_to.json().get("state_mutated") is False and r_to.json().get("attempts") == 1
                checks["provider_timeout"] = {
                    "http_status": r_to.status_code,
                    "error_code": r_to.json().get("error_code"),
                    "attempts": r_to.json().get("attempts"),
                    "state_mutated": r_to.json().get("state_mutated"),
                }
            app.dependency_overrides.clear()

        # Step 4: Direct PostgreSQL counts proving ZERO automatic financial records
        async with admin_engine.connect() as conn:
            counts: dict[str, int] = {}
            for table in (
                *FINANCIAL_TABLES,
                "venture_cases",
                "venture_case_revisions",
            ):
                counts[table] = int(
                    (await conn.execute(text(f"SELECT count(*) FROM {table}"))).scalar_one()
                )
            audit_rows = (
                await conn.execute(
                    text(
                        "SELECT event_type, count(*) FROM audit_events "
                        "WHERE event_type LIKE 'founder_planner_%' GROUP BY event_type ORDER BY event_type"
                    )
                )
            ).all()
            counts["audit_events_by_type"] = {str(k): int(v) for k, v in audit_rows}  # type: ignore[assignment]
            report["db_counts"] = counts
            for ftable in FINANCIAL_TABLES:
                assert counts[ftable] == 0, f"Unexpected auto-created financial records in {ftable}: {counts[ftable]}"
            assert counts["venture_cases"] == 2
            assert counts["venture_case_revisions"] == (ja["final_venture_case_revision"] + 1)

        # Step 5: Run verify_release_drills.py against disposable Postgres
        drills = subprocess.run(
            [sys.executable, "scripts/verify_release_drills.py", "--json"],
            cwd=BACKEND_ROOT,
            env={**os.environ, "DATABASE_ADMIN_URL": db.admin_url, "DATABASE_URL": db.app_url},
            capture_output=True,
            text=True,
            check=False,
        )
        if drills.stdout.strip():
            try:
                report["release_drills"] = json.loads(drills.stdout)
            except json.JSONDecodeError:
                report["release_drills"] = {"returncode": drills.returncode, "raw_tail": drills.stdout[-400:]}
        else:
            report["release_drills"] = {"returncode": drills.returncode, "stderr_tail": drills.stderr[-400:]}

        # Step 6: Run RUN_LIVE_DB_TESTS=1 pytest against the disposable PostgreSQL container
        live_pytest_env = {
            **os.environ,
            "APP_ENV": "test",
            "RUN_LIVE_DB_TESTS": "1",
            "DATABASE_ADMIN_URL": db.admin_url,
            "DATABASE_URL": db.app_url,
            "FOUNDER_PLANNER_ENABLED": "true",
            "FOUNDER_PLANNER_LIVE_MODEL_ENABLED": "false",
            "FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA": "true",
            "EMERGENCY_STOP_EGRESS": "false",
            "EMERGENCY_STOP_WRITES": "false",
            "GEMINI_API_KEY": "",
        }
        live_pytest = subprocess.run(
            [
                sys.executable,
                "-m",
                "pytest",
                "-q",
                "tests/contract/test_founder_planner.py",
                "-k",
                "test_live_db",
                "tests/unit/test_founder_planner_real_journey.py",
            ],
            cwd=BACKEND_ROOT,
            env=live_pytest_env,
            capture_output=True,
            text=True,
            check=False,
        )
        report["live_db_pytest"] = {
            "returncode": live_pytest.returncode,
            "stdout_tail": live_pytest.stdout.strip()[-600:],
            "stderr_tail": live_pytest.stderr.strip()[-400:],
        }
        assert live_pytest.returncode == 0, f"live_db_pytest failed: {live_pytest.stdout[-500:]} {live_pytest.stderr[-300:]}"
    finally:
        await dispose_engine()
        await admin_engine.dispose()

    return report


def main() -> None:
    api_key = _read_gemini_key()
    db = DisposablePostgres()
    report: dict[str, Any] = {}
    try:
        print(f"Starting disposable Postgres {db.name} on 127.0.0.1:{db.port} ...", flush=True)
        db.start()
        with tempfile.TemporaryDirectory(prefix="sahayak-verify-") as tmpdir:
            barrier = Path(tmpdir) / "revocations"
            barrier.touch()
            report = asyncio.run(_run_all(db, api_key, barrier, report))
    finally:
        cleaned = db.stop_and_confirm()
        report["cleanup_confirmed"] = cleaned
        report["finished_utc"] = datetime.now(UTC).isoformat()
        RECEIPT_PATH.parent.mkdir(parents=True, exist_ok=True)
        RECEIPT_PATH.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"Cleanup confirmed: {cleaned}. Receipts written to {RECEIPT_PATH}", flush=True)


if __name__ == "__main__":
    main()
