from copy import deepcopy
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.api.v1 import venture_cases as route
from app.core.config import get_settings
from app.core.exceptions import SahayakError
from app.schemas.founder_planner import ROADMAP_PHASE_KEYS
from app.schemas.venture_reviewed_plan import VentureReviewedPlanResponse


def sample() -> dict:
    return {"venture_id":str(uuid4()), "saved_venture_revision":1, "current_venture_revision":1,
            "planner_ref":{"case_id":"case1","snapshot_id":"snap3","revision":3,"as_of":"2026-12-28"},
            "locale":"en", "status":"provisional", "stale":False, "chosen_model_title":"Kirana corner",
            "phases":[{"phase_key":k,"title":"Review this step","guidance":"Ask customers first", "status":"ready_to_review","unknowns":["Demand unknown"]} for k in ROADMAP_PHASE_KEYS],
            "next_task":{"id":"task1","title":"Talk to buyers","reason":"Check demand","status":"ready_to_review","unknowns":["Demand unknown"]},
            "action_authorized":False}


def test_reviewed_plan_separate_bounded_provisional_wire():
    raw=sample()
    admitted=VentureReviewedPlanResponse.model_validate(raw)
    assert admitted.model_dump(mode="json")==raw
    assert VentureReviewedPlanResponse.model_validate({**raw,"current_venture_revision":2,"stale":True}).stale
    for bad in ({**raw,"status":"reviewed"},{**raw,"current_venture_revision":2},
                {**raw,"action_authorized":True},{**raw,"phases":raw["phases"][:-1]},
                {**raw,"phases":list(reversed(raw["phases"]))},{**raw,"extra":"hidden"}):
        with pytest.raises(ValidationError):
            VentureReviewedPlanResponse.model_validate(bad)
    for key,value in (("status","reviewed"),("guidance","Test ABCDE1234F")):
        changed=deepcopy(raw);changed["phases"][0][key]=value
        with pytest.raises(ValidationError):
            VentureReviewedPlanResponse.model_validate(changed)

def test_reviewed_plan_cookie_scope_rejects_bearer_and_coerced_identity():
    sid = uuid4()
    state = {"auth_mode": "cookie", "session_id": sid, "session_token_hash": "a" * 64,
             "permission_epoch": 2}
    assert route._reviewed_plan_cookie_scope(SimpleNamespace(state=SimpleNamespace(**state))) == (sid, "a" * 64, 2)
    for changed in ({"auth_mode": "bearer"}, {"session_id": str(sid)}, {"permission_epoch": True},
                    {"session_token_hash": "not-a-hash"}):
        with pytest.raises(SahayakError):
            route._reviewed_plan_cookie_scope(SimpleNamespace(state=SimpleNamespace(**{**state, **changed})))


@pytest.mark.asyncio
async def test_final_reviewed_read_holds_revoked_expired_erased_practice_and_epoch():
    founder, venture, sid = uuid4(), uuid4(), uuid4()
    now = datetime.now(UTC)
    valid = (1, "active", None, False, 2, None, now + timedelta(minutes=1), 2)
    scope = (sid, "a" * 64, 2)
    db = SimpleNamespace(execute=AsyncMock(return_value=None))
    for index, value in [(1, "revoked"), (2, now), (3, True), (4, 3), (5, now), (6, now), (7, 3)]:
        changed = list(valid)
        changed[index] = value
        db.execute.return_value = SimpleNamespace(one_or_none=lambda changed=tuple(changed): changed)
        with pytest.raises(SahayakError) as caught:
            await route._current_reviewed_plan_scope(db, founder, venture, scope)
        assert caught.value.status_code == 404
    db.execute.return_value = SimpleNamespace(one_or_none=lambda: None)
    with pytest.raises(SahayakError):
        await route._current_reviewed_plan_scope(db, founder, venture, scope)


@pytest.mark.asyncio
async def test_final_reviewed_read_exact_current_scope_and_required_barrier(tmp_path, monkeypatch):
    founder, venture, sid = uuid4(), uuid4(), uuid4()
    digest = "b" * 64
    scope = (sid, digest, 2)
    barrier = tmp_path / "read-fence.jsonl"
    barrier.write_text("", encoding="utf-8")
    monkeypatch.setenv("REVOCATION_BARRIER_REQUIRED", "true")
    monkeypatch.setenv("REVOCATION_BARRIER_PATH", str(barrier))
    get_settings.cache_clear()
    db = SimpleNamespace(execute=AsyncMock(return_value=SimpleNamespace(
        one_or_none=lambda: (2, "active", None, False, 2, None, datetime.now(UTC) + timedelta(minutes=1), 2))))
    try:
        assert await route._current_reviewed_plan_scope(db, founder, venture, scope) == (2, "active")
        stmt = db.execute.call_args.args[0]
        assert {founder, venture, sid, digest} <= set(stmt.compile().params.values())
        # The initial auth already completed. Missing now must not mean an
        # empty revocation file, even if no cached revocation exists.
        barrier.unlink()
        with pytest.raises(SahayakError) as caught:
            await route._current_reviewed_plan_scope(db, founder, venture, scope)
        assert caught.value.status_code == 503
        barrier.write_text('{"kind":"revoked_session_hash","token_hash":"' + digest + '"}\n', encoding="utf-8")
        with pytest.raises(SahayakError) as caught:
            await route._current_reviewed_plan_scope(db, founder, venture, scope)
        assert caught.value.status_code == 404
    finally:
        get_settings.cache_clear()
