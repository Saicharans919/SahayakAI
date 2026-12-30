"""Disposable, explicitly mounted synthetic cash-preview guard.

Never imported by app.main. For a single-worker, isolated, test-only run,
admit one reviewed exact synthetic schedule to the existing deterministic
finance route. No new calculator, provider, public endpoint or domain write.
"""

from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlparse
from uuid import UUID

from fastapi import FastAPI, Request
from starlette.datastructures import Headers
from starlette.responses import JSONResponse

from app.core.config import get_settings
from app.core.guardrails import require_adult_audience
from app.core.security import get_current_founder_id
from app.schemas.founder_planner import PlannerTaskInteraction
from app.services.cofounder.planner.authority import PostgresPlannerAuthorityVerifier
from app.services.cofounder.planner.store import (
    planner_session_store,
    synthetic_test_session_store,
    trusted_ist_today,
)
from app.services.cofounder.planner.synthetic_corpus import validate_synthetic_case_context
from app.services.gateways.interfaces import strict_founder_json
from tests.fixtures.private_planner_voice import (
    LEASE_HEADER,
    SCENARIO,
    FixtureHold,
    PrivateRunGate,
)

PATH = "/v1/finance/scenario-estimate"
MAX_BODY_BYTES = 1024
MAX_RESULT_BYTES = 32_768
# Same closed label emitted by cashEventLabel('hi', 'outflow', i).
_HI_PAYMENT = "\u092c\u093e\u0915\u0940 \u092d\u0941\u0917\u0924\u093e\u0928"
_CASE_HEADERS = {
    "x-sahayak-cash-case-id": 0,
    "x-sahayak-cash-snapshot-id": 1,
    "x-sahayak-cash-revision": 2,
    "x-sahayak-cash-as-of": 3,
}
Ref = tuple[str, str, int, str]


def approved_cash_body() -> dict:
    """Invented, independently entered and reviewed; never model-extracted.

    Possible day-four receipt of INR900 is excluded from the request.
    """
    return {
        "dated_cash": {
            "opening_cash_paise": 200_000,
            "events": [
                {
                    "day_index": 1,
                    "label": f"{_HI_PAYMENT} 1",
                    "kind": "outflow",
                    "amount_paise": 180_000,
                    "sequence": 0,
                },
                {
                    "day_index": 2,
                    "label": f"{_HI_PAYMENT} 2",
                    "kind": "outflow",
                    "amount_paise": 70_000,
                    "sequence": 1,
                },
            ],
            "outflows_before_inflows": True,
        }
    }


def _need(ok: bool, code: str, status: int = 409) -> None:
    if not ok:
        raise FixtureHold(code, status)


def _one(headers: Headers, name: str, expected: str) -> bool:
    return headers.getlist(name) == [expected]


def _ref(value) -> Ref:
    return (value.case_id, value.snapshot_id, value.revision, value.as_of)


def _hold(code: str, status: int):
    return JSONResponse(
        {"error_code": code},
        status_code=status,
        headers={"Cache-Control": "private, no-store", "Pragma": "no-cache"},
    )


@dataclass(frozen=True, slots=True)
class PrivateCashGrant:
    """Trusted fixture-owner issuance, not a permission granted by a header."""

    owner_id: UUID
    session_id: str
    epoch: int
    run_id: str
    case_ref: Ref
    turn_id: str
    expires_at: datetime


class PrivateCashFixture:
    def __init__(
        self, *, origin: str, db_name: str, db_port: int, journal_dir: Path, gate: PrivateRunGate
    ):
        u = urlparse(origin)
        _need(
            u.scheme == "http"
            and u.hostname == "127.0.0.1"
            and u.port is not None
            and origin == f"http://127.0.0.1:{u.port}",
            "cash_fixture_origin",
            403,
        )
        self.origin = origin
        self.host = u.netloc
        self.db_name = db_name
        self.db_port = db_port
        self.journal_dir = journal_dir
        self.gate = gate
        self.authority = PostgresPlannerAuthorityVerifier()
        self._grant: PrivateCashGrant | None = None
        self._attempted = False
        self._environment()
        _need(journal_dir.is_dir(), "cash_fixture_journal", 403)

    def _environment(self):
        cfg = get_settings()
        _need(
            cfg.app_env == "test"
            and cfg.require_cookie_session_auth
            and cfg.emergency_stop_writes
            and cfg.founder_planner_enabled
            and not cfg.founder_planner_allow_real_founder_data
            and type(self.db_port) is int
            and 1024 < self.db_port < 65_536
            and self.db_port != 5432
            # The joined disposable browser run also meets the speech permit's
            # distinct database-name contract. Never accept a generic voice DB.
            and re.fullmatch(r"sahayak_private_(?:cash_[a-z0-9_]+_synthetic|voice_browser_[a-f0-9]{24})", self.db_name)
            is not None,
            "cash_fixture_environment",
            403,
        )
        for val, user in ((cfg.database_url, "sahayak_app"), (cfg.database_admin_url, "postgres")):
            u = urlparse(val)
            _need(
                u.scheme == "postgresql+asyncpg"
                and u.hostname == "127.0.0.1"
                and u.port == self.db_port
                and u.path == "/" + self.db_name
                and u.username == user
                and not u.query
                and not u.fragment,
                "cash_fixture_db_target",
                403,
            )

    def _current_case(self, grant: PrivateCashGrant):
        self._environment()
        now = datetime.now(UTC)
        run = synthetic_test_session_store.get(grant.owner_id, grant.session_id, grant.epoch)
        _need(
            run is not None
            and not run.revoked
            and run.in_flight is None
            and run.synthetic_session_id == grant.run_id
            and run.scenario_id == SCENARIO
            and run.locale == "hi"
            and run.max_attempts == 3
            and now < grant.expires_at <= run.expires_at
            and (run.bound_case_id, run.bound_snapshot_id, run.bound_case_revision, run.bound_as_of)
            == grant.case_ref
            and grant.case_ref[3] == trusted_ist_today().isoformat(),
            "cash_fixture_stale_run",
        )
        st = planner_session_store.get(
            grant.owner_id,
            grant.case_ref[0],
            session_id=grant.session_id,
            permission_epoch=grant.epoch,
        )
        _need(
            st is not None
            and st.synthetic_approved
            and st.synthetic_scenario_id == SCENARIO
            and st.synthetic_session_id == grant.run_id
            and st.status == "active"
            and st.locale == "hi"
            and _ref(st.current_case_ref()) == grant.case_ref
            and st.latest_turn is not None
            and st.latest_turn.turn_id == grant.turn_id
            and isinstance(st.latest_turn.interaction, PlannerTaskInteraction)
            and st.chosen_hypothesis_id is not None
            and st.establishment_roadmap is not None
            and not st.establishment_roadmap.stale
            and st.establishment_roadmap.generated_at_revision == grant.case_ref[2]
            and st.establishment_roadmap.chosen_hypothesis_id == st.chosen_hypothesis_id
            and len(st.establishment_roadmap.phases) == 12
            and st.persisted_venture_id is None
            and st.confirmed_dated_cash_schedule is None
            and not st.checked_calculations
            and validate_synthetic_case_context(state=st),
            "cash_fixture_stale_case",
        )
        # No model dispatch is requested. A still-current lease at cap3 is valid
        # for this independently scoped deterministic preview, not another turn.
        return st

    def install_grant(self, grant: PrivateCashGrant) -> None:
        _need(
            self._grant is None
            and not self._attempted
            and type(grant) is PrivateCashGrant
            and grant.epoch >= 1
            and isinstance(grant.owner_id, UUID)
            and grant.session_id.startswith("cookie:")
            and re.fullmatch(r"synth-[a-f0-9]{16}", grant.run_id) is not None,
            "cash_fixture_grant_invalid",
            403,
        )
        self._current_case(grant)
        self._grant = grant

    def _headers(self, request: Request, grant: PrivateCashGrant):
        h = request.headers
        _need(
            request.method == "POST"
            and request.client is not None
            and request.client.host == "127.0.0.1"
            and request.scope.get("raw_path", PATH.encode()) == PATH.encode()
            and not request.url.query
            and _one(h, "host", self.host)
            and _one(h, "origin", self.origin)
            and not h.getlist("authorization")
            and _one(h, "content-type", "application/json")
            and _one(h, "x-sahayak-audience", "adult")
            and _one(h, LEASE_HEADER, grant.run_id)
            and _one(h, "x-sahayak-cash-confirmed", "true")
            and _one(h, "x-sahayak-cash-turn-id", grant.turn_id)
            and len(h.getlist("x-csrf-token")) == 1
            and bool(h.get("x-csrf-token"))
            and all(_one(h, k, str(grant.case_ref[i])) for k, i in _CASE_HEADERS.items()),
            "cash_fixture_scope",
            403,
        )

    async def _verify(self, request: Request, grant: PrivateCashGrant, claim: tuple[str, str]):
        self._headers(request, grant)
        self._environment()
        owner = await get_current_founder_id(request, None)
        _need(
            owner == grant.owner_id
            and getattr(request.state, "auth_mode", None) == "cookie"
            and f"cookie:{getattr(request.state, 'session_id', '')}" == grant.session_id
            and getattr(request.state, "permission_epoch", None) == grant.epoch
            and bool(getattr(request.state, "session_token_hash", None)),
            "cash_fixture_cookie_authority",
            403,
        )
        require_adult_audience(request)
        await self.authority.verify_planner_access(
            founder_id=owner,
            session_id=grant.session_id,
            permission_epoch=grant.epoch,
            session_token_hash=request.state.session_token_hash,
            require_egress_grant=True,
        )
        _need(self._grant is grant and self.gate.matches(claim), "cash_fixture_claim_retired")
        self._current_case(grant)

    async def _body(self, request: Request) -> bytes:
        h = request.headers
        lengths = h.getlist("content-length")
        _need(
            len(lengths) == 1
            and lengths[0].isascii()
            and lengths[0].isdigit()
            and len(lengths[0]) <= 4
            and 0 < int(lengths[0]) <= MAX_BODY_BYTES
            and not h.getlist("transfer-encoding"),
            "cash_fixture_body_bound",
            422,
        )
        buf = bytearray()
        async for part in request.stream():
            _need(len(part) <= MAX_BODY_BYTES - len(buf), "cash_fixture_body_bound", 422)
            buf.extend(part)
        _need(len(buf) == int(lengths[0]), "cash_fixture_body_bound", 422)
        try:
            body = strict_founder_json(bytes(buf), MAX_BODY_BYTES)
            # Canonical structural/type equality, not Python bool/int or float/int equality.
            same = json.dumps(
                body, sort_keys=True, ensure_ascii=True, allow_nan=False
            ) == json.dumps(
                approved_cash_body(), sort_keys=True, ensure_ascii=True, allow_nan=False
            )
        except (ValueError, TypeError, UnicodeError, RecursionError):
            same = False
        _need(same, "cash_fixture_exact_reviewed_body", 422)
        return bytes(buf)

    def _reserve(self, grant: PrivateCashGrant):
        _need(not self._attempted, "cash_fixture_already_attempted")
        self._attempted = True
        path = self.journal_dir / f"{grant.run_id}-cash-preview.reserve"
        try:
            with path.open("xb") as f:
                f.write(b'{"purpose":"unsaved_synthetic_cash_preview","attempt":1}\n')
                f.flush()
                os.fsync(f.fileno())
        except OSError:
            raise FixtureHold("cash_fixture_reservation_held") from None

    async def dispatch(self, app, scope, receive, send):
        if scope["type"] != "http" or scope.get("path") != PATH:
            return await app(scope, receive, send)
        request = Request(scope, receive)
        grant = self._grant
        claim = None
        try:
            _need(grant is not None and not self._attempted, "cash_fixture_grant_or_cap", 403)
            self._headers(request, grant)
            raw = await self._body(request)
            claim = self.gate.acquire("cash_preview")
            await self._verify(request, grant, claim)
            self._reserve(grant)
            sent = False

            async def replay():
                nonlocal sent
                if not sent:
                    sent = True
                    return {"type": "http.request", "body": raw, "more_body": False}
                return await receive()

            messages = []
            length = 0

            async def capture(message):
                nonlocal length
                kind = message["type"]
                _need(
                    kind in ("http.response.start", "http.response.body") and len(messages) < 12,
                    "cash_fixture_result_bound",
                )
                if kind == "http.response.body":
                    length += len(message.get("body", b""))
                    _need(length <= MAX_RESULT_BYTES, "cash_fixture_result_bound")
                messages.append(message)

            # Run the real existing endpoint, buffering the bounded response
            # until post-flight scope revalidation succeeds. No replacement math.
            await app(scope, replay, capture)
            await self._verify(request, grant, claim)
            _need(
                bool(messages)
                and messages[0]["type"] == "http.response.start"
                and messages[0]["status"] == 200
                and messages[-1]["type"] == "http.response.body"
                and not messages[-1].get("more_body", False),
                "cash_fixture_route_hold",
            )
            h = Headers(raw=messages[0]["headers"])
            _need(
                "no-store" in [v.strip().lower() for v in h.get("cache-control", "").split(",")]
                and h.get("content-type", "").split(";")[0] == "application/json",
                "cash_fixture_result_headers",
            )
            body = strict_founder_json(
                b"".join(m.get("body", b"") for m in messages[1:]), MAX_RESULT_BYTES
            )
            _need(
                set(body)
                == {
                    "saved",
                    "cash_ceiling",
                    "bill_preview",
                    "sales_summary",
                    "dated_cash",
                    "moq_purchase",
                    "missing_facts",
                }
                and body["saved"] is False
                and type(body["dated_cash"]) is dict
                and all(
                    body[k] is None
                    for k in ("cash_ceiling", "bill_preview", "sales_summary", "moq_purchase")
                )
                and body["missing_facts"] == [],
                "cash_fixture_result_not_unsaved",
            )
        except FixtureHold as exc:
            return await _hold(exc.code, exc.status)(scope, receive, send)
        except Exception:
            # Authentication and processing failure details are never echoed.
            return await _hold("cash_fixture_authority_or_processing_hold", 403)(
                scope, receive, send
            )
        finally:
            if claim is not None:
                self.gate.release(claim)
        for message in messages:
            await send(message)


class _CashMiddleware:
    def __init__(self, app, *, fixture: PrivateCashFixture):
        self.app, self.fixture = app, fixture

    async def __call__(self, scope, receive, send):
        await self.fixture.dispatch(self.app, scope, receive, send)


def mount_private_cash_fixture(app: FastAPI, fixture: PrivateCashFixture) -> None:
    """Add one route guard to a disposable app; outer test harness still allowlists."""
    app.add_middleware(_CashMiddleware, fixture=fixture)
