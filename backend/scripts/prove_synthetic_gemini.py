"""Opt-in local operator proof through canonical HTTP/ASGI; never a server or UI replay."""
from __future__ import annotations

import argparse
import asyncio
import getpass
import json
import logging
import os
import re
import secrets
import subprocess
import sys
import tempfile
import time
import warnings
from pathlib import Path
from uuid import UUID, uuid4

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

MODEL = "gemini-3.5-flash-lite"
SCENARIO = "kirana_hi_hinglish"
ORIGIN = "http://127.0.0.1"
BASE = "/v1/cofounder/planner"
LEASE = "X-Sahayak-Synthetic-Session-Id"
OWNER = UUID("a1000000-0000-4000-8000-000000000001")
PHONE = "0000000001"
CAP = 3
IMAGE = "pgvector/pgvector:pg16"
DOCKER = ("docker", "--host", "npipe:////./pipe/dockerDesktopLinuxEngine" if os.name == "nt"
          else "unix:///var/run/docker.sock")
DB_NAME = "sahayakai"
BUSINESS = {"venture_cases", "venture_case_revisions", "financial_scenarios", "transactions",
            "orders", "venture_written_quotes", "venture_case_links", "order_ledger_events"}


class Held(RuntimeError):
    """Only closed local diagnostic codes; do not expose underlying errors."""


def require(condition, code: str):
    if not condition:
        raise Held(code)


def local_process_env() -> dict[str, str]:
    # No ambient app settings, proxy, provider credentials, Docker context or Python imports.
    require(os.environ.get("APP_ENV", "").strip().lower() in {"", "development", "test"}
            and os.environ.get("EMERGENCY_STOP_EGRESS", "").strip().lower() in {"", "false", "0", "off", "no"}
            and not any(os.environ.get(k) for k in ("RENDER", "RENDER_SERVICE_ID", "GITHUB_ACTIONS")),
            "not_local_or_egress_stopped")
    keys = ("PATH", "HOME", "LANG", "LC_ALL", "TMPDIR", "TEMP", "TMP", "SYSTEMROOT", "USERPROFILE",
            "LOCALAPPDATA", "APPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "DISPLAY", "WAYLAND_DISPLAY", "XDG_RUNTIME_DIR")
    return {k: os.environ[k] for k in keys if k in os.environ}


def isolated_env() -> dict[str, str]:
    env = local_process_env()
    require(not any(os.path.lexists(p) for p in (BACKEND / ".env", BACKEND.parent / ".env")), "dotenv_present")
    return env


def command(args, env, *, data=None, timeout=90) -> str:
    result = subprocess.run(args, cwd=BACKEND, env=env, input=data, text=True, encoding="utf-8",
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=timeout, check=False)
    require(result.returncode == 0, "local_command_failed")
    return result.stdout.strip()


def config(env, port, admin_password, runtime_password, barrier, *, database_name=DB_NAME, origin=ORIGIN):
    base = f"127.0.0.1:{port}/{database_name}"
    return {**env, "APP_ENV": "test", "PYTHONIOENCODING": "utf-8",
            "DATABASE_ADMIN_URL": f"postgresql+asyncpg://postgres:{admin_password}@{base}",
            "DATABASE_URL": f"postgresql+asyncpg://sahayak_app:{runtime_password}@{base}",
            "JWT_SECRET_KEY": secrets.token_urlsafe(48), "CORS_ORIGINS": origin,
            "REQUIRE_COOKIE_SESSION_AUTH": "true", "REQUIRE_EXPLICIT_AUDIENCE_GATE": "true",
            "REVOCATION_BARRIER_REQUIRED": "true", "REVOCATION_BARRIER_PATH": str(barrier),
            "FOUNDER_PLANNER_ENABLED": "true", "FOUNDER_PLANNER_LIVE_MODEL_ENABLED": "true",
            "FOUNDER_PLANNER_PINNED_MODEL": MODEL, "FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA": "false",
            "FOUNDER_PLANNER_MAX_ATTEMPTS_PER_CASE": str(CAP), "FOUNDER_PLANNER_MAX_ATTEMPTS_PER_OWNER_HOUR": str(CAP),
            "EMERGENCY_STOP_EGRESS": "false", "EMERGENCY_STOP_WRITES": "true",
            "ASR_MODEL": "mock", "TTS_MODEL": "mock", "LLM_MODEL": "mock", "VLM_MODEL": "mock",
            "EMBEDDING_MODEL": "mock", "ARENA_ALLOW_HEADER_OVERRIDE": "false",
            "OPENAI_API_KEY": "", "GEMINI_API_KEY": "", "SARVAM_API_KEY": "", "BHASHINI_API_KEY": ""}


class DisposableDatabase:
    """Own exactly one newly-created local container; never accept external DB URLs."""

    def __init__(self, env, *, voice=False, browser=False, offline=False):
        from scripts.local_synthetic_voice import VOICE_ORIGIN
        require(all(type(x) is bool for x in (voice, browser, offline)) and (browser or not offline), "voice_mode_invalid")
        self.voice = voice
        self.browser = browser
        self.offline = offline
        self.database_name = ("sahayak_private_voice_browser_" + secrets.token_hex(12) if browser
                              else "sahayak_private_voice_" + secrets.token_hex(12) if voice else DB_NAME)
        self.origin = VOICE_ORIGIN if voice or browser else ORIGIN
        self.env = env
        self.container = None
        self.image_id = None
        self.mapping = None
        self._settings = None
        self.private = None
        self.admin_password = secrets.token_hex(24)
        self.runtime_password = secrets.token_hex(24)

    def docker(self, *args, **kwargs):
        return command([*DOCKER, *args], self.env, **kwargs)

    def create(self, barrier):
        self.private = barrier.parent.resolve(strict=True)
        image_id = self.docker("image", "inspect", "--format={{.Id}}", IMAGE)
        require(re.fullmatch(r"sha256:[a-f0-9]{64}", image_id), "image_identity")
        self.image_id = image_id
        name = "sahayak-local-synthetic-" + secrets.token_hex(12)
        # Generated DB password only, not the Gemini key. No volumes from host,
        # no remote Docker context, no pulling images, ephemeral loopback port.
        cidfile = barrier.parent / "created-container"
        require(not cidfile.exists(), "container_identity")
        try:
            result = command([*DOCKER, "create", "--pull=never", "--name", name, "--cidfile", str(cidfile),
                              "--publish", "127.0.0.1::5432", "--env", "POSTGRES_USER=postgres",
                              "--env", "POSTGRES_DB=" + DB_NAME, "--env", "POSTGRES_PASSWORD", self.image_id],
                             {**self.env, "POSTGRES_PASSWORD": self.admin_password})
        finally:
            # Docker's cidfile is under this run's mode-0700 temporary directory,
            # including when create was interrupted after the engine returned.
            if cidfile.is_file():
                cid = cidfile.read_text(encoding="ascii").strip()
                if re.fullmatch(r"[a-f0-9]{64}", cid):
                    self.container = cid
        require(self.container is not None and result == self.container, "container_identity")
        print("Created disposable local container:", self.container, flush=True)
        self.docker("start", self.container)
        # Probe over TCP, not temporary init-only Unix socket.
        for _ in range(60):
            try:
                self.docker("exec", self.container, "pg_isready", "-h", "127.0.0.1", "-U", "postgres",
                            "-d", DB_NAME, timeout=5)
                break
            except Held:
                time.sleep(1)
        else:
            raise Held("database_not_ready")
        self.mapping = self.docker("port", self.container, "5432/tcp")
        match = re.fullmatch(r"127\.0\.0\.1:([0-9]{1,5})", self.mapping)
        require(match and 1024 <= int(match[1]) <= 65535, "database_not_loopback")
        require(int(match[1]) != 5432, "voice_database_port")
        self._settings = config(self.env, match[1], self.admin_password, self.runtime_password, barrier,
                                database_name=self.database_name, origin=self.origin)
        if self.offline:
            self._settings["FOUNDER_PLANNER_LIVE_MODEL_ENABLED"] = "false"
        self.assert_owned(self._settings)
        # Run the repository's exact bootstrap SQL only inside our container.
        sql = (BACKEND / "docker/init-db.sql").read_text(encoding="utf-8")
        sql += f"\nALTER ROLE sahayak_app PASSWORD '{self.runtime_password}';\n"
        self.docker("exec", "-i", self.container, "psql", "-X", "-v", "ON_ERROR_STOP=1",
                    "-U", "postgres", "-d", DB_NAME, data=sql)
        if self.voice or self.browser:
            # Existing private fixture requires this distinct name. Rename only
            # the newly created DB inside our exact owned container, never a user DB.
            require(re.fullmatch(r"sahayak_private_voice_(?:browser_)?[a-f0-9]{24}", self.database_name), "voice_database_name")
            self.docker("exec", "-i", self.container, "psql", "-X", "-v", "ON_ERROR_STOP=1",
                        "-U", "postgres", "-d", "postgres",
                        data=f'ALTER DATABASE "{DB_NAME}" RENAME TO "{self.database_name}";')
        # No model key inherited by Docker, migrations or hardening.
        command([sys.executable, "-m", "alembic", "upgrade", "head"], self._settings)
        command([sys.executable, "scripts/apply_hardening_sql.py"], self._settings)
        return self._settings.copy()

    def assert_owned(self, settings):
        require(self.container is not None and self.image_id is not None and self.mapping is not None
                and self._settings is not None and settings == self._settings, "owned_db_required")
        observed = self.docker("inspect", "--format={{.Id}} {{.Image}} {{.State.Running}}", self.container)
        require(observed == f"{self.container} {self.image_id} true"
                and self.docker("port", self.container, "5432/tcp") == self.mapping, "owned_db_changed")

    def clean(self):
        if self.container is not None:
            # Cleanup by the exact ID returned by our successful create, never by
            # database name, container-name lookup, current context or volume prune.
            try:
                self.docker("rm", "-f", "-v", self.container)
            except Exception:
                print("Cleanup unconfirmed for this run's exact local container:", self.container, file=sys.stderr)
                raise Held("container_cleanup_unconfirmed") from None
            self.container = None
            print("Exact disposable local container removed.", flush=True)


class ClosedIngress:
    """No listening socket. Even in-process requests cannot reach writes or other gateways."""

    def __init__(self, app, *, voice=False, cash=False, react=False):
        self.app = app
        self.voice = voice is True
        self.cash = cash is True
        self.react = react is True

    async def __call__(self, scope, receive, send):
        from starlette.responses import Response

        method, path = scope.get("method"), scope.get("path", "")
        allowed = ((method == "POST" and path in {"/v1/auth/login", BASE + "/synthetic-session", BASE + "/turn"})
                   or (method == "GET" and (path in {"/v1/auth/session", BASE + "/status",
                                                     BASE + "/synthetic-session-status"}
                                            or re.fullmatch(BASE + r"/cases/[A-Za-z0-9._:-]{1,120}", path)))
                   or (method == "DELETE" and path == BASE + "/synthetic-session"))
        if self.react:
            # Only the separate private React operator window needs these
            # canonical account bootstrap/read and single-session logout paths.
            allowed = allowed or (method == "GET" and path in {
                "/v1/config/bootstrap", "/v1/auth/me", "/v1/context/business-profile",
                "/v1/context/capital-firewall", "/v1/consents",
            }) or (method == "POST" and path == "/v1/auth/logout" and not scope.get("query_string"))
        if self.voice and method == "POST":
            from scripts.local_synthetic_voice import PREFIX
            allowed = allowed or path in {PREFIX + "/transcribe", PREFIX + "/listen", PREFIX + "/revoke"}
        if self.cash and method == "POST":
            from tests.fixtures.private_planner_cash import PATH
            allowed = allowed or path == PATH
        if scope.get("type") != "http" or not allowed:
            return await Response(status_code=403, headers={"Cache-Control": "private, no-store"})(scope, receive, send)
        return await self.app(scope, receive, send)


class Proof:
    def __init__(self, client, *, offline=False, console=True):
        self.offline = offline
        self.console = console
        self.client = client
        self.lease = None
        self.ref = None
        self.history = []
        self.used_text = set()
        self.authored = []
        self.dispatched = 0
        self.closed = False
        self.hold = None
        self.wire_capture = None  # private React bridge only, never persisted

    async def request(self, method, path, *, expected=200, schema=None, body=None, scoped=False, response_limit=524288):
        from app.services.gateways.interfaces import strict_founder_json

        headers = {LEASE: self.lease} if scoped else {}
        require(not scoped or self.lease is not None, "missing_lease")
        if method != "GET" and path != "/v1/auth/login":
            csrf = self.client.cookies.get("sahayak_csrf")
            require(bool(csrf), "csrf_missing")
            headers["X-CSRF-Token"] = csrf
        started = time.monotonic()
        response = await self.client.request(method, path, headers=headers, json=body)
        if path == BASE + "/turn" and response.status_code != expected:
            from app.services.cofounder.planner.gateway import (
                PROVIDER_REJECTION_REASONS,
                VALIDATION_REJECTION_CATEGORIES,
            )
            # Admit only closed diagnostics from the canonical error envelope.
            # Never persist provider messages, exception strings or raw payloads.
            self.hold = {"http_status": response.status_code, "attempt": self.dispatched,
                         "request_ms": round((time.monotonic() - started) * 1000)}
            try:
                error = strict_founder_json(response.content, 16384)
                if type(error) is dict and error.get("status") == "hold":
                    reason, status = error.get("rejection_reason"), error.get("provider_status")
                    if type(reason) is str and reason in PROVIDER_REJECTION_REASONS:
                        self.hold["reason"] = reason
                    if type(status) is int and 100 <= status <= 599:
                        self.hold["provider_status"] = status
                    diags = error.get("diagnostics")
                    if type(diags) is dict:
                        cat = diags.get("validation_category")
                        if type(cat) is str and cat in VALIDATION_REJECTION_CATEGORIES:
                            self.hold["validation_category"] = cat
                    if error.get("state_mutated") is False:
                        self.hold["state_mutated"] = False
            except (ValueError, UnicodeError, RecursionError):
                pass
            print(json.dumps({"planner_hold": self.hold}), flush=True)
        require(response.status_code == expected,
                f"http_{response.status_code}" if 100 <= response.status_code <= 599 else "http_invalid")
        require(response.headers.get("Cache-Control") == "private, no-store", "cache_contract")
        require(response.headers.get("Content-Type", "").split(";")[0] == "application/json", "content_contract")
        parsed = strict_founder_json(response.content, response_limit)
        result = schema.model_validate_json(response.content, strict=True) if schema else parsed
        if self.wire_capture is not None:
            self.wire_capture(method, path, response)
        return result

    async def login(self, password):
        result = await self.request("POST", "/v1/auth/login", body={"phone": PHONE, "password": password})
        require(result.get("founder_id") == str(OWNER) and result.get("permission_epoch") == 1
                and bool(self.client.cookies.get("sahayak_session")), "identity")
        await self.auth()

    async def auth(self):
        result = await self.request("GET", "/v1/auth/session")
        require(result.get("authenticated") is True and result.get("founder_id") == str(OWNER)
                and result.get("auth_mode") == "cookie" and result.get("permission_epoch") == 1
                and bool(self.client.cookies.get("sahayak_csrf"))
                and result.get("csrf_token") == self.client.cookies.get("sahayak_csrf"), "identity")

    async def counters(self, expected):
        from app.schemas.founder_planner import FounderPlannerStatusResponse
        s = await self.request("GET", BASE + "/status", schema=FounderPlannerStatusResponse)
        require(s.planner_enabled and s.live_model_enabled is not self.offline and not s.real_founder_data_allowed
                and not s.emergency_stop_egress and s.emergency_stop_writes and s.pinned_model == MODEL
                and (s.real_calls_observed, s.mock_calls_observed, s.failed_calls_observed)
                == ((0, expected, 0) if self.offline else (expected, 0, 0)),
                "live_counter_mismatch")

    def scope(self, s, n, *, closed=False):
        require(s.auth_mode == "cookie" and s.permission_epoch == 1 and s.pinned_model == MODEL
                and s.active_model_route == ("mock_injected" if self.offline else "live_gemini_synthetic_only")
                and s.live_model_enabled is not self.offline
                and not s.real_founder_data_allowed and s.synthetic_only_enforced
                and s.adult_audience_verified and s.egress_consent_granted and SCENARIO in s.approved_synthetic_scenario_ids,
                "synthetic_authority")
        lease = s.synthetic_session
        require(lease is not None and re.fullmatch(r"synth-[a-f0-9]{16}", lease.synthetic_session_id)
                and (self.lease is None or lease.synthetic_session_id == self.lease)
                and lease.scenario_id == SCENARIO and lease.locale == "hi" and lease.max_attempts == CAP
                and lease.attempts_used == n and lease.attempts_remaining == CAP - n
                and lease.status == ("revoked" if closed else "budget_exhausted" if n == CAP else "active")
                and (closed or 0 < lease.remaining_seconds <= 900), "lease_contract")
        require(s.turns_recorded == n and (s.live_gemini_turns, s.mock_injected_turns)
                == ((0, n) if self.offline else (n, 0))
                and s.actual_live_gemini_verified is (bool(n) and not self.offline), "live_attestation")
        if n:
            require(s.case_bound and s.case_ref == self.ref and s.synthetic_approved is True
                    and s.synthetic_scenario_id == SCENARIO
                    and (lease.bound_case_id, lease.bound_case_revision, lease.bound_snapshot_id, lease.bound_as_of)
                    == (self.ref.case_id, self.ref.revision, self.ref.snapshot_id, self.ref.as_of), "case_binding")
        else:
            require(not s.case_bound and s.case_ref is None and s.last_turn is None
                    and all(x is None for x in (lease.bound_case_id, lease.bound_case_revision,
                                                lease.bound_snapshot_id, lease.bound_as_of))
                    and (s.total_input_tokens, s.total_output_tokens, s.total_thoughts_tokens, s.total_tokens)
                    == (0, 0, 0, 0), "unbound_expected")
        if closed or n == CAP:
            require(not s.allowed_next_turn.can_advance and not s.allowed_next_turn.allowed_actions, "terminal_action")
        return lease.synthetic_session_id

    async def status(self, n):
        from app.schemas.founder_planner import FounderPlannerSyntheticSessionStatusResponse
        path = BASE + "/synthetic-session-status"
        if self.ref:
            path += "?case_id=" + self.ref.case_id
        s = await self.request("GET", path, schema=FounderPlannerSyntheticSessionStatusResponse, scoped=True)
        self.scope(s, n)
        if n:
            self.usage(s, self.history)
        return s

    async def open(self):
        from app.schemas.founder_planner import FounderPlannerSyntheticSessionStatusResponse
        await self.auth()
        await self.counters(0)
        s = await self.request("POST", BASE + "/synthetic-session", expected=201,
                               schema=FounderPlannerSyntheticSessionStatusResponse,
                               body={"scenario_id": SCENARIO, "ttl_seconds": 900, "max_attempts": CAP})
        self.lease = self.scope(s, 0)

    def choices(self, s):
        from app.services.cofounder.planner.synthetic_corpus import (
            APPROVED_SYNTHETIC_SCENARIOS_BY_ID,
        )

        next_turn = s.allowed_next_turn
        if not next_turn.can_advance:
            return []
        require(next_turn.blocked_reason == "none" and next_turn.expected_locale == "hi"
                and next_turn.expected_case_ref == self.ref, "action_scope")
        scenario = APPROVED_SYNTHETIC_SCENARIOS_BY_ID[SCENARIO]
        choices = []
        if not self.history:
            require(len(next_turn.allowed_actions) == 1, "start_scope")
            a = next_turn.allowed_actions[0]
            require(a.kind == "start" and a.allowed_texts == [scenario.start_utterance], "start_scope")
            choices.append((scenario.start_utterance, {"kind": "start", "text": scenario.start_utterance}))
        else:
            inter = self.last.interaction
            if inter.kind == "task":
                return []  # never mark suggested work reviewed/completed
            for a in next_turn.allowed_actions:
                if inter.kind == "question":
                    require(a.kind == "answer" and a.question_id == inter.id and a.allowed_texts
                            and set(a.allowed_texts) <= scenario.allowed_followups - self.used_text, "answer_scope")
                    choices.extend((x, {"kind": "answer", "question_id": inter.id, "text": x}) for x in a.allowed_texts)
                elif inter.kind == "options":
                    match = next((o for o in inter.options if o.id == a.hypothesis_id), None)
                    require(a.kind == "consider" and match is not None and a.label == match.title
                            and not a.allowed_texts, "consider_scope")
                    choices.append((match.title, {"kind": "consider", "hypothesis_id": match.id}))
                else:
                    raise Held("action_scope")
        require(len(choices) <= 8 and len({json.dumps(a, sort_keys=True) for _, a in choices}) == len(choices), "choice_count")
        return choices

    def usage(self, status, history):
        last = status.last_turn
        require(last is not None and last == history[-1] and all(
            r.requested_model_id == MODEL and (r.execution_mode, r.actual_model_id)
            == (("mock_injected", "mock-cash-planner") if self.offline else ("live_gemini", MODEL))
            and r.finish_reason == "STOP" and r.attempts == 1 and r.validation_passed
            and 0 < r.input_tokens <= 65536 and 0 < r.output_tokens <= 4096 and 0 <= r.thoughts_tokens <= 16384
            and r.total_tokens == r.input_tokens + r.output_tokens + r.thoughts_tokens for r in history
        ) and (status.total_input_tokens, status.total_output_tokens, status.total_thoughts_tokens, status.total_tokens)
            == tuple(sum(getattr(r, key) for r in history) for key in
                     ("input_tokens", "output_tokens", "thoughts_tokens", "total_tokens")), "usage_contract")

    async def advance(self, action):
        from app.schemas.founder_planner import (
            ROADMAP_PHASE_KEYS,
            FounderPlannerCaseDetail,
            PlannerTurn,
        )

        n = len(self.history)
        require(n == self.dispatched < CAP, "local_cap")
        # Fresh authority/status after the human decision; exact previously
        # offered action, not a client-selected lease or arbitrary utterance.
        await self.auth()
        s = await self.status(n)
        require(action in [a for _, a in self.choices(s)], "action_changed")
        self.dispatched += 1  # consume before POST; never retry a hold
        if "text" in action:
            self.used_text.add(action["text"])
            self.authored.append((action["text"], n + 1))
        turn = await self.request("POST", BASE + "/turn", schema=PlannerTurn, scoped=True,
                                  body={"version": "founder-planner-ui-v1", "locale": "hi",
                                        "case_ref": self.ref.model_dump() if self.ref else None, "action": action})
        require(turn.locale == "hi" and turn.case_ref.revision == n + 1
                and (self.ref is None or (turn.case_ref.case_id == self.ref.case_id
                                         and turn.case_ref.as_of == self.ref.as_of
                                         and turn.case_ref.snapshot_id != self.ref.snapshot_id))
                and turn.turn_id not in {r.turn_id for r in self.history}, "turn_binding")
        self.ref = turn.case_ref
        from app.schemas.founder_planner import FounderPlannerSyntheticSessionStatusResponse
        status = await self.request("GET", BASE + "/synthetic-session-status?case_id=" + self.ref.case_id,
                                    schema=FounderPlannerSyntheticSessionStatusResponse, scoped=True)
        self.scope(status, n + 1)
        self.usage(status, [*self.history, status.last_turn])
        detail = await self.request("GET", BASE + "/cases/" + self.ref.case_id,
                                    schema=FounderPlannerCaseDetail, scoped=True)
        require(detail.case_ref == self.ref and detail.latest_turn == turn and detail.locale == "hi"
                and detail.status == "active" and detail.stage == turn.stage
                and detail.entry_mode == "discover_skill" and detail.business_category == "custom"
                and detail.persisted_venture_id is None and detail.confirmed_dated_cash_schedule is None
                and not detail.checked_calculations and len(detail.telemetry) == n + 1, "detail_contract")
        require(all(d.status in {"unconfirmed_model_suggestion", "superseded"}
                    for d in detail.proposed_fact_extractions), "draft_authority")
        receipt = detail.decision_receipt
        require(receipt is not None and receipt.approval_required and receipt.language_code == "hi"
                and receipt.verdict in {"needs_more_facts", "caution", "hold"}
                and not receipt.confirmed_facts and not receipt.calculations, "receipt_authority")
        require(len(detail.founder_statements) == len(self.authored), "founder_statements")
        for i, (fact, (words, revision)) in enumerate(zip(detail.founder_statements, self.authored, strict=True)):
            require(fact.field == "authored_utterance" and fact.value == words
                    and fact.reported_at_revision == revision and fact.provenance == "founder_verbatim"
                    and not fact.is_unknown and fact.paise_value is None
                    and fact.status == ("current" if i == len(self.authored) - 1 else "superseded"),
                    "founder_statements")
        roadmap = None
        if action["kind"] == "consider" and turn.interaction.kind == "task":
            chosen = next(o for o in self.last.interaction.options if o.id == action["hypothesis_id"])
            r = detail.establishment_roadmap
            require(r is not None and not r.stale and r.generated_at_revision == self.ref.revision
                    and r.chosen_hypothesis_id == chosen.id and r.chosen_model_title == chosen.title
                    and tuple(p.phase_key for p in r.phases) == ROADMAP_PHASE_KEYS, "roadmap_scope")
            # Model status and evidence claims are NOT founder review or approval.
            roadmap = {"founder_reviewed": 0, "phases": [
                {"title": p.title, "guidance": p.guidance, "unknowns": p.unknowns,
                 "status": "blocked" if p.status == "blocked" else "provisional"} for p in r.phases
            ]}
        for row, usage in zip(detail.telemetry, [*self.history, status.last_turn], strict=True):
            require(row.model_dump(exclude={"repair_attempted"}) == usage.model_dump(
                exclude={"thoughts_tokens", "total_tokens", "final_text_thought_signature_present"})
                and row.repair_attempted is False, "detail_telemetry")
        require(status.last_turn.turn_id == turn.turn_id, "turn_attestation")
        await self.auth()
        await self.counters(n + 1)
        self.history.append(status.last_turn)
        self.last = turn
        # Render only validated, admitted projection, not raw provider or case DTO.
        self.detail = detail
        self.projection = {"mode": status.last_turn.execution_mode, "turn": n + 1,
                          "stage": turn.stage, "reply": turn.reply, "interaction": turn.interaction.model_dump(),
                          "unknowns": turn.unknowns, "model": status.last_turn.actual_model_id, "finish": "STOP",
                          "input_tokens": status.last_turn.input_tokens, "output_tokens": status.last_turn.output_tokens,
                          "thoughts_tokens": status.last_turn.thoughts_tokens, "latency_ms": status.last_turn.latency_ms,
                          "suggestion_only": True, "roadmap": roadmap}
        if self.console:
            print(json.dumps({**self.projection, "mode": "offline_fixture" if self.offline else "actual_canonical_local_asgi"},
                             ensure_ascii=False), flush=True)

    async def close(self):
        if self.lease is None:
            return
        from app.schemas.founder_planner import FounderPlannerSyntheticSessionStatusResponse
        await self.auth()
        s = await self.request("DELETE", BASE + "/synthetic-session", scoped=True,
                               schema=FounderPlannerSyntheticSessionStatusResponse)
        require(s.synthetic_session is not None and s.synthetic_session.synthetic_session_id == self.lease
                and s.synthetic_session.status == "revoked" and not s.allowed_next_turn.can_advance
                and not s.allowed_next_turn.allowed_actions, "close_unconfirmed")
        self.closed = True


async def run_proof(db: DisposableDatabase, settings, password, *, voice=None, browser=None):
    from scripts.local_synthetic_voice import LocalVoiceProof
    require(type(db) is DisposableDatabase, "owned_db_required")
    db.assert_owned(settings)
    react = bool(browser is not None and getattr(browser, "react_session", False))
    if react:
        from scripts.founder_react_browser import ReactBrowser
        require(type(browser) is ReactBrowser and not db.voice and voice is None, "react_mode_invalid")
    require(db.browser == (browser is not None) and (not db.offline or db.browser), "browser_mode_invalid")
    require((voice is None and not db.voice) or (type(voice) is LocalVoiceProof and db.voice), "voice_mode_invalid")
    if voice is not None:
        voice.bind_owned(db, settings)
    import httpx
    from sqlalchemy import text
    from sqlalchemy.ext.asyncio import create_async_engine

    from app.core.config import get_settings
    from app.core.database import dispose_engine
    from app.core.security import hash_phone, hash_secret
    from app.main import app
    from app.services.cofounder.planner.authority import (
        AUDIENCE_ATTESTED_PURPOSE,
        PLANNER_EGRESS_PURPOSE,
    )
    from app.services.cofounder.planner.budget import ATTEMPT_AUDIT_EVENT
    from app.services.cofounder.planner.gateway import get_planner_counters

    cfg = get_settings()
    # The cached settings object is sufficient for the gateway. No child needs
    # this key, even if a future subprocess forgets its explicit environment.
    os.environ.pop("GEMINI_API_KEY", None)
    require(cfg.database_admin_url == settings["DATABASE_ADMIN_URL"]
            and cfg.database_url == settings["DATABASE_URL"] and cfg.cors_origins_list == [db.origin],
            "owned_db_settings_changed")
    require(cfg.app_env == "test" and cfg.require_cookie_session_auth and cfg.require_explicit_audience_gate
            and cfg.revocation_barrier_required and cfg.emergency_stop_writes and not cfg.emergency_stop_egress
            and cfg.founder_planner_enabled and cfg.founder_planner_live_model_enabled is not db.offline
            and not cfg.founder_planner_allow_real_founder_data and cfg.founder_planner_pinned_model == MODEL
            and cfg.founder_planner_max_attempts_per_case == cfg.founder_planner_max_attempts_per_owner_hour == CAP
            and cfg.resolved_llm_model == cfg.resolved_asr_model == cfg.resolved_tts_model == cfg.resolved_vlm_model == "mock"
            and not cfg.arena_allow_header_override and not cfg.openai_api_key and not cfg.sarvam_api_key
            and not cfg.bhashini_api_key and bool(cfg.gemini_api_key) is not db.offline
            and not app.dependency_overrides, "runtime_config")
    admin = create_async_engine(cfg.database_admin_url)
    runtime = create_async_engine(cfg.database_url)
    proof = None
    baseline = None

    async def counts(conn):
        tables = (await conn.execute(text("SELECT tablename FROM pg_tables WHERE schemaname='public'"))).scalars().all()
        require(BUSINESS <= set(tables), "database_schema")
        result = {}
        for name in tables:
            require(re.fullmatch(r"[a-z_][a-z0-9_]*", name), "database_schema")
            result[name] = (await conn.execute(text(f'SELECT count(*) FROM public."{name}"'))).scalar_one()
        return result

    try:
        async with runtime.connect() as conn:
            require((await conn.execute(text("SELECT current_database(),current_user,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole "
                                             "FROM pg_roles WHERE rolname=current_user"))).one()
                    == (db.database_name, "sahayak_app", False, False, False, False), "runtime_db_identity")
        async with admin.begin() as conn:
            require((await conn.execute(text("SELECT current_database(),current_user"))).one()
                    == (db.database_name, "postgres"), "admin_db_identity")
            version = (await conn.execute(text("SHOW server_version_num"))).scalar_one()
            require(160000 <= int(version) < 170000, "pg16_required")
            require((await conn.execute(text("SELECT version_num FROM alembic_version"))).scalar_one() == "0006_written_quotes_and_barriers",
                    "schema_head")
            baseline = await counts(conn)
            require(all(baseline.get(x) == 0 for x in BUSINESS | {"founders", "auth_sessions", "consents", "audit_events"}),
                    "nonempty_database")
            await conn.execute(text("""INSERT INTO founders
                (id,phone_hash,display_name,preferred_language,password_hash,permission_epoch,practice_mode_enabled,
                 pin_failed_attempts,inactivity_timeout_sec,created_at)
                VALUES (:id,:phone,'Synthetic test founder','hi',:password,1,false,0,300,now())"""),
                               {"id": OWNER, "phone": hash_phone(PHONE), "password": hash_secret(password)})
            for purpose in (AUDIENCE_ATTESTED_PURPOSE, PLANNER_EGRESS_PURPOSE):
                await conn.execute(text("""INSERT INTO consents
                    (id,founder_id,purpose,policy_version,status,granted_at,created_at)
                    VALUES (:id,:fid,:purpose,'v1','granted',now(),now())"""),
                                   {"id": uuid4(), "fid": OWNER, "purpose": purpose})
        if db.offline:
            browser.install_mock_fixtures(app, db, voice)
        elif voice is not None:
            voice.prepare(app, db, settings, cfg)
        if browser is not None:
            browser.mount_cash(app, db, voice)
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=ClosedIngress(app, voice=db.voice, cash=db.browser, react=react), raise_app_exceptions=False),
                                         base_url=db.origin, trust_env=False, follow_redirects=False,
                                         headers={"Origin": db.origin, "X-Sahayak-Audience": "adult"}) as client:
                proof = Proof(client, offline=db.offline, console=not db.browser)
                try:
                    if react:
                        await browser.run_react(proof, admin, password)
                    else:
                        await proof.login(password)
                        await proof.open()
                    if browser is not None and not react:
                        try:
                            await browser.run(proof, admin, voice)
                        finally:
                            if voice is not None:
                                await voice.stop(proof, OWNER)
                    elif voice is not None:
                        from scripts.local_synthetic_voice import run_voice_once
                        await run_voice_once(voice, proof, admin, OWNER)
                    while browser is None and len(proof.history) < CAP:
                        s = await proof.status(len(proof.history))
                        choices = proof.choices(s)
                        if not choices:
                            break
                        print("Choose only a relevant synthetic answer/option. 0 = stop; no free text.")
                        for i, (label, _) in enumerate(choices, 1):
                            print(f"{i}: {json.dumps(label, ensure_ascii=False)}")
                        selection = input("Send one model attempt (number): ").strip()
                        if selection == "0":
                            break
                        require(selection in {str(i) for i in range(1, len(choices) + 1)}, "operator_selection")
                        await proof.advance(choices[int(selection) - 1][1])
                except BaseException:
                    try:
                        if not proof.closed:
                            await proof.close()
                    except Exception:
                        print("Synthetic close unconfirmed; local process/container cleanup follows.", file=sys.stderr)
                    raise
                else:
                    if not proof.closed:
                        await proof.close()
    finally:
        voice_failure = None
        already_held = sys.exc_info()[0] is not None
        if voice is not None:
            try:
                voice.retire_marker()
                # No successful voice claim without exact reservation/retirement
                # witness, including when the planner/provider held.
                speech_summary = voice.witness()
                if browser is not None:
                    browser.report["speech_cleanup"] = speech_summary
            except Exception as exc:
                # Still verify business/audit rows and dispose engines. Preserve
                # the original provider/authority failure when already held.
                print("Voice retirement or reservation witness held.", file=sys.stderr)
                voice_failure = exc
        try:
            if baseline is not None:
                async with admin.connect() as conn:
                    after = await counts(conn)
                    # Only our synthetic owner, consent, login and attempt audit
                    # rows may change. No business/money/operation data anywhere.
                    require(set(after) == set(baseline) and all(after[x] == baseline[x] for x in baseline
                            if x not in {"founders", "auth_sessions", "consents", "audit_events"}), "unexpected_write")
                    events = (await conn.execute(text("SELECT founder_id,event_type,model_version,payload_json "
                                                      "FROM audit_events"))).all()
                    require(all(row.founder_id == OWNER and row.event_type in
                                ({"founder_logged_in", ATTEMPT_AUDIT_EVENT, "founder_logged_out"} if react
                                 else {"founder_logged_in", ATTEMPT_AUDIT_EVENT}) for row in events), "unexpected_audit")
                    attempts = [row for row in events if row.event_type == ATTEMPT_AUDIT_EVENT]
                    reserved = len(attempts)
                    require(reserved <= CAP and (proof is None or reserved <= proof.dispatched), "durable_cap")
                    if proof is not None:
                        require(reserved >= len(proof.history), "missing_reservation")
                        require(all(row.model_version == MODEL and row.payload_json.get("synthetic_session_id") == proof.lease
                                    and row.payload_json.get("max_per_synthetic_session") == CAP
                                    for row in attempts)
                                and sorted(row.payload_json.get("synthetic_session_attempt") for row in attempts)
                                == list(range(1, reserved + 1)), "reservation_scope")
                    require(after["founders"] in (0, 1) and after["auth_sessions"] <= 1
                            and after["consents"] in (0, 2), "unexpected_identity_write")
                    counters = get_planner_counters()
                    calls = counters["mock_calls" if db.offline else "real_calls"]
                    require(counters["real_calls" if db.offline else "mock_calls"] == 0
                            and counters["failed_calls"] <= calls <= reserved
                            and (proof is None or len(proof.history) <= calls), "gateway_counter_witness")
                    witness = {"admitted_turns": len(proof.history) if proof else 0,
                               "durable_attempt_reservations": reserved, "gateway_counters": counters,
                               "business_writes": 0, "closed": bool(proof and proof.closed)}
                    print(json.dumps(witness), flush=True)
                    if browser is not None:
                        browser.report["database"] = witness
                        if proof and proof.hold:
                            browser.report["planner_hold"] = proof.hold
        finally:
            await dispose_engine()
            await runtime.dispose()
            await admin.dispose()
        if voice_failure is not None and not already_held:
            raise voice_failure
    if react and db.offline:
        require(proof is not None and proof.lease is None and not proof.history and proof.dispatched == 0
                and browser.report.get("offline_live_gate_held") is True
                and browser.report.get("logout_verified") is True, "react_offline_gate")
    else:
        require(proof is not None and bool(proof.history) and proof.closed, "no_admitted_actual_turn")
        if react:
            require(len(proof.history) == CAP and browser.report.get("ui_admitted_turns") == CAP
                    and proof.projection.get("roadmap") and browser.report.get("logout_verified") is True,
                    "react_actual_journey_incomplete")


def add_provider_options(parser):
    parser.add_argument("--actual-synthetic-gemini", action="store_true")
    parser.add_argument("--actual-synthetic-voice", action="store_true")
    parser.add_argument("--reviewed-voice-wav", type=Path)
    parser.add_argument("--reviewed-voice-sha256")


def authorize(args, *, browser=False):
    require(args.actual_synthetic_gemini and sys.stdin.isatty() and sys.stdout.isatty() and sys.stderr.isatty(), "explicit_interactive_opt_in")
    from scripts.local_synthetic_voice import VOICE_OPENING, reviewed_clip
    require((not args.actual_synthetic_voice and args.reviewed_voice_wav is None and args.reviewed_voice_sha256 is None)
            or (args.actual_synthetic_voice and args.reviewed_voice_wav is not None and args.reviewed_voice_sha256 is not None),
            "explicit_voice_manifest_required")
    isolated_env()
    print("LOCAL TEST ONLY: fixed fictional Hindi/Hinglish kirana scenario. Up to 3 genuine Gemini calls. "
          "Synthetic text goes to Google; confirm you are an adult operator, have permission to use your key, "
          "and have checked its current free quota/spending limit. The attempt cap does not guarantee pricing. "
          "No hosted use, real data, save, or spending action. A new local PostgreSQL container will be removed afterwards.")
    print("Local browser controls only." if browser else "No browser proof.")
    print("Optional voice: one fixed reviewed synthetic STT and one checked-reply TTS per run." if args.actual_synthetic_voice
          else "Planner text only; no speech.")
    require(input("Type APPROVE SYNTHETIC EGRESS to continue: ") == "APPROVE SYNTHETIC EGRESS", "operator_declined")
    raw = None
    if args.actual_synthetic_voice:
        print("Only a separately reviewed synthetic recording of this exact opening is permitted:", VOICE_OPENING)
        require(re.fullmatch(r"[a-f0-9]{64}", args.reviewed_voice_sha256), "explicit_voice_manifest_required")
        print("Approved recording SHA-256:", args.reviewed_voice_sha256)
        require(input("Confirm you listened to this exact synthetic WAV, no real speaker/data, and approve one STT/TTS: type APPROVE SYNTHETIC VOICE: ")
                == "APPROVE SYNTHETIC VOICE", "operator_voice_declined")
        raw = reviewed_clip(args.reviewed_voice_wav, args.reviewed_voice_sha256)
    return raw


def install_environment(settings, *, live, key_source=None):
    isolated_env()
    key = ""
    if live:
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            key = (key_source() if key_source else getpass.getpass("Approved Gemini API key (hidden; never stored): ")).strip()
        require(16 <= len(key) <= 256 and not any(c.isspace() for c in key), "key_missing_or_invalid")
    os.environ.clear()
    os.environ.update(settings, GEMINI_API_KEY=key)
    os.chdir(BACKEND)
    isolated_env()


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    add_provider_options(parser)
    args = parser.parse_args()
    raw = authorize(args)
    env = isolated_env()
    from scripts.local_synthetic_voice import LocalVoiceProof
    logging.disable(logging.CRITICAL)
    db = DisposableDatabase(env, voice=args.actual_synthetic_voice)
    try:
        with tempfile.TemporaryDirectory(prefix="sahayak-local-synthetic-") as private:
            barrier = Path(private) / "revocations"
            barrier.touch(mode=0o600)
            settings = db.create(barrier)
            # Reject files again after setup, and never read ambient .env.
            install_environment(settings, live=True)
            voice = LocalVoiceProof(raw, args.reviewed_voice_sha256, Path(private), env) if args.actual_synthetic_voice else None
            asyncio.run(run_proof(db, settings, secrets.token_urlsafe(24), voice=voice))
    finally:
        db.clean()
    print("Local synthetic proof finished; exact disposable container removed. No hosted/browser claim.")


if __name__ == "__main__":
    try:
        main()
    except (Exception, KeyboardInterrupt) as exc:
        from scripts.local_synthetic_voice import VoiceHeld
        code = str(exc) if isinstance(exc, (Held, VoiceHeld)) else "local_failure"
        print(f"HELD ({code}); no automatic retry or success claim.", file=sys.stderr)
        raise SystemExit(1) from None
