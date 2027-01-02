"""Owner-scoped association of a recorded order with a saved venture case.

The live-DB test is gated like the existing canonical contract tests. No
provider calls or live hosted service; use only a disposable migrated PG DB.
"""
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.core.config import get_settings
from app.schemas.venture_cases import VentureOrderLinkRequest
from tests.conftest import live_db_enabled


@pytest.mark.parametrize("field,invalid", [
    ("expected_case_revision", True), ("expected_order_version", "1"),
    ("expected_case_revision", 0), ("founder_confirmed", "true"), ("founder_confirmed", 1),
])
def test_strict_order_link_payload(field, invalid):
    raw = {"order_id": str(uuid4()), "expected_case_revision": 1,
           "expected_order_version": 1, "founder_confirmed": True}
    with pytest.raises(ValidationError):
        VentureOrderLinkRequest.model_validate({**raw, field: invalid})
    with pytest.raises(ValidationError):
        VentureOrderLinkRequest.model_validate({**raw, "venture_id": str(uuid4())})


@pytest.mark.skipif(not live_db_enabled(), reason="requires disposable migrated PostgreSQL")
@pytest.mark.asyncio
async def test_saved_case_order_link_roundtrip_isolated_and_replay(api_client, register_test_founder):
    assert get_settings().database_url.split("@")[-1].startswith(("localhost:", "127.0.0.1:")), (
        "Run this write test on disposable local PostgreSQL only"
    )
    adult = {"X-Sahayak-Audience": "adult"}
    a = await register_test_founder(display_name="Association A")
    b = await register_test_founder(display_name="Association B")

    async def create_case(user, label):
        response = await api_client.post("/v1/venture-cases", headers={**adult, **user["headers"]}, json={
            "label": label, "entry_mode": "challenge_idea", "business_category": "custom",
        })
        assert response.status_code == 201, response.text
        return response.json()

    async def create_order(user, label):
        response = await api_client.post("/v1/ops/orders", headers={**adult, **user["headers"]}, json={
            "customer_label": label, "items": [{"name": "Pack", "qty": 1}],
            "total_amount_inr": "300.00", "status": "confirmed",
            "business_category": "retail_vending", "unit_label": "pack",
            "operation_id": "op-" + str(uuid4()),
        })
        assert response.status_code == 201, response.text
        return response.json()

    first = await create_case(a, "Test plan A")
    second = await create_case(a, "Test plan B")
    other_case = await create_case(b, "Test other owner")
    own = await create_order(a, "Test buyer A")
    foreign = await create_order(b, "Test buyer B")
    original_order_list = await api_client.get("/v1/ops/orders", headers=a["headers"])
    assert original_order_list.status_code == 200

    login = await api_client.post("/v1/auth/login", json={"phone": a["phone"], "password": a["password"]})
    assert login.status_code == 200, login.text
    headers = {**adult, "X-CSRF-Token": login.json()["csrf_token"], "Origin": "http://localhost:5173"}
    path = "/v1/venture-cases/" + first["venture_id"]
    path2 = "/v1/venture-cases/" + second["venture_id"]
    foreign_path = "/v1/venture-cases/" + other_case["venture_id"]
    link = {"order_id": own["id"], "expected_case_revision": 1,
            "expected_order_version": own["record_version"], "founder_confirmed": True}

    read = await api_client.get(path + "/order-workspace", headers=headers)
    assert read.status_code == 200, read.text
    assert "no-store" in read.headers["Cache-Control"]
    assert read.json()["linked_orders"] == []
    assert [o["order_id"] for o in read.json()["available_orders"]] == [own["id"]]
    assert (await api_client.get(foreign_path + "/order-workspace", headers=headers)).status_code == 404
    assert (await api_client.post(path + "/order-links", headers=adult, json=link)).status_code == 403
    assert (await api_client.post(path + "/order-links", headers=headers, json={**link, "founder_confirmed": False})).status_code == 409
    assert (await api_client.post(path + "/order-links", headers=headers, json={**link, "expected_case_revision": 2})).status_code == 409
    assert (await api_client.post(path + "/order-links", headers=headers, json={**link, "expected_order_version": 999})).status_code == 409
    assert (await api_client.post(path + "/order-links", headers=headers, json={**link, "order_id": foreign["id"]})).status_code == 404
    assert (await api_client.post(foreign_path + "/order-links", headers=headers, json=link)).status_code == 404
    assert (await api_client.get(path + "/order-workspace", headers=headers)).json()["linked_orders"] == []

    result = await api_client.post(path + "/order-links", headers=headers, json=link)
    assert result.status_code == 200, result.text
    assert result.json() == {"venture_id": first["venture_id"], "order_id": own["id"],
                             "linked_case_revision": 1, "already_linked": False}
    replay = await api_client.post(path + "/order-links", headers=headers, json=link)
    assert replay.status_code == 200 and replay.json()["already_linked"] is True
    assert (await api_client.post(path2 + "/order-links", headers=headers, json=link)).status_code == 409
    after = await api_client.get(path + "/order-workspace", headers=headers)
    assert after.status_code == 200
    assert [o["order_id"] for o in after.json()["linked_orders"]] == [own["id"]]
    assert after.json()["available_orders"] == []
    assert (await api_client.get(path2 + "/order-workspace", headers=headers)).json()["available_orders"] == []
    assert (await api_client.get("/v1/ops/orders", headers=headers)).json() == original_order_list.json()
    rev = await api_client.patch(path, headers=headers, json={"expected_case_revision": 1, "status": "paused"})
    assert rev.status_code == 200, rev.text
    assert (await api_client.post(path + "/order-links", headers=headers, json={**link, "expected_case_revision": 2})).status_code == 409

    # A fresh cookie for the same owner can restore the persisted association
    # after the case is explicitly resumed. No new write or adoption required.
    rev = await api_client.patch(path, headers=headers, json={"expected_case_revision": 2, "status": "active"})
    assert rev.status_code == 200, rev.text
    api_client.cookies.clear()
    login2 = await api_client.post("/v1/auth/login", json={"phone": a["phone"], "password": a["password"]})
    assert login2.status_code == 200
    restored = await api_client.get(path + "/order-workspace", headers=adult)
    assert restored.status_code == 200 and restored.json()["case_revision"] == 3
    assert restored.json()["linked_orders"][0]["linked_case_revision"] == 1
    api_client.cookies.clear()


@pytest.mark.asyncio
@pytest.mark.parametrize("mode", ["unconfirmed", "stale_case", "foreign_order", "stale_order", "foreign_link", "recorded", "replayed"])
async def test_route_transaction_and_case_order_identity(monkeypatch, mode):
    """The offline route oracle exercises actual SQLAlchemy statements and
    confirm/hold paths, distinct from the disposable-DB integration above."""
    from contextlib import asynccontextmanager
    from types import SimpleNamespace
    from unittest.mock import AsyncMock

    from fastapi import Response

    from app.api.v1 import venture_cases as route
    from app.core.exceptions import SahayakError

    founder, venture, order, sid, link_id = (uuid4() for _ in range(5))
    req = SimpleNamespace(state=SimpleNamespace(auth_mode="cookie", session_id=sid,
        permission_epoch=1, session_token_hash="a" * 64))
    body = VentureOrderLinkRequest(order_id=order, expected_case_revision=2, expected_order_version=3,
                                   founder_confirmed=mode != "unconfirmed")
    monkeypatch.setattr(route, "require_adult_audience", lambda req: None)
    monkeypatch.setattr(route, "require_writes_allowed", lambda req, fid: None)
    lock = AsyncMock()
    monkeypatch.setattr(route, "lock_owner_ledger", lock)
    scope = AsyncMock(return_value=(1 if mode == "stale_case" else 2, "active"))
    monkeypatch.setattr(route, "_current_reviewed_plan_scope", scope)

    values = [founder, sid, SimpleNamespace(case_revision=2)]
    if mode != "stale_case":
        values.append(None if mode == "foreign_order" else SimpleNamespace(
            id=order, record_version=999 if mode == "stale_order" else 3, status="confirmed"))
        if mode not in ("foreign_order", "stale_order"):
            values.extend([link_id if mode == "recorded" else None,
                None if mode == "foreign_link" else SimpleNamespace(id=link_id, case_revision=2)])
    statements = []
    async def execute(stmt):
        statements.append(stmt)
        value = values.pop(0)
        return SimpleNamespace(scalar_one_or_none=lambda: value)
    added = []
    db = SimpleNamespace(execute=execute, add=added.append, flush=AsyncMock())
    @asynccontextmanager
    async def transaction(fid, vid):
        assert (fid, vid) == (founder, venture)
        yield db
    monkeypatch.setattr(route, "founder_venture_rls_transaction", transaction)
    if mode in ("recorded", "replayed"):
        result = await route.link_venture_order(venture, body, req, Response(), founder)
        assert result.venture_id == venture and result.order_id == order
        assert result.already_linked is (mode == "replayed")
        assert len(added) == (1 if mode == "recorded" else 0)
        assert scope.await_count == 2
    else:
        with pytest.raises(SahayakError) as e:
            await route.link_venture_order(venture, body, req, Response(), founder)
        assert e.value.status_code == (404 if mode == "foreign_order" else 409)
        assert not added
    if mode == "unconfirmed":
        assert not statements and lock.await_count == 0
    else:
        lock.assert_awaited_once_with(db, founder)
        # Every selected case and order row is constrained by authenticated
        # owner, never a caller-supplied owner field.
        case = statements[2].compile()
        assert {founder, venture} <= set(case.params.values())
        if len(statements) >= 4:
            assert {founder, order} <= set(statements[3].compile().params.values())
        if len(statements) >= 5:
            statement = statements[4]
            assert "ON CONFLICT ON CONSTRAINT uq_venture_case_links_entity DO NOTHING" in str(statement)
            assert statement.table.name == "venture_case_links"
            params = statement.compile().params
            assert params["founder_id"] == founder and params["venture_id"] == venture
            assert params["entity_id"] == order and params["entity_type"] == "order"
