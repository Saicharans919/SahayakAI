"""C2 independently callable endpoint regression; fake model transport only."""
import pytest

from app.services.cofounder.planner.budget import InMemoryPlannerAttemptBudget
from app.services.cofounder.planner.financing_authority import effective_financing_authority
from app.services.cofounder.planner.store import planner_session_store
from tests.contract.test_founder_planner import (
    _auth_headers,
    _FakeAuthorityVerifier,
    _FakePlannerGateway,
    _make_unit_client,
)
from tests.unit.test_founder_planner_intelligence import _planner_env  # noqa: F401


@pytest.mark.asyncio
async def test_only_fresh_explicit_edit_restores_financing_authority() -> None:
    gw = _FakePlannerGateway([{
        "entry_mode": "challenge_idea", "business_category": "retail_vending",
        "stage": "discover", "reply": "Let us check your business.", 
        "interaction_kind": "question",
        "question": {"id": "q-1", "text": "Do you have a fixed space yet?", "target_field": "premises"},
        "unknowns": ["Space unknown"], "fact_updates": [],
    }])
    client = _make_unit_client(gw, fake_auth=_FakeAuthorityVerifier(), fake_budget=InMemoryPlannerAttemptBudget())
    _, headers = _auth_headers()
    try:
        resp = await client.post("/v1/cofounder/planner/turn", headers=headers, json={
            "version": "founder-planner-ui-v1", "locale": "en", "case_ref": None,
            "action": {"kind": "start", "text": "I want to start a kirana shop."},
        })
        assert resp.status_code == 200, resp.text
        case_ref = resp.json()["case_ref"]
        cid = case_ref["case_id"]
        for edit, expected in [
            ({"confirm_financing_requested": True}, (True, False)),
            ({"updates": [{"field":"financing_requested", "action":"mark_unknown"}]}, (False, False)),
            ({"updates": [{"field":"financing_requested", "action":"set", "value":"yes"}]}, (False, False)),
            ({"confirm_financing_requested": True}, (True, False)),
            ({"updates": [{"field":"financing_requested", "action":"withdraw"}]}, (False, False)),
            ({"confirm_financing_requested": True}, (True, False)),
            ({"confirm_financing_requested": False}, (False, True)),
            ({"confirm_financing_requested": True,
              "updates": [{"field":"financing_requested", "action":"mark_unknown"}]}, (False, False)),
            ({"confirm_financing_requested": True}, (True, False)),
        ]:
            r = await client.post(f"/v1/cofounder/planner/cases/{cid}/edit", headers=headers, json={
                "expected_revision": case_ref["revision"], "expected_snapshot_id": case_ref["snapshot_id"],
                "expected_as_of": case_ref["as_of"], "locale": "en", **edit,
            })
            assert r.status_code == 200, r.text
            case_ref = r.json()["case_ref"]
            state = planner_session_store.get(next(iter(planner_session_store._items))[0], cid,
                session_id=next(iter(planner_session_store._items.values())).session_id, permission_epoch=1)
            assert state is not None
            assert effective_financing_authority(state) == expected, (edit, expected)
        assert len(gw.calls) == 1
    finally:
        await client.aclose()
