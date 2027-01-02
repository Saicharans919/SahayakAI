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
            "customer_label": label, "items": [{"name": "Pack", "qty": 1, "unit": "pack"}],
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
    detail_path = path + "/order-workspace/" + own["id"]
    assert (await api_client.get(detail_path, headers=headers)).status_code == 404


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
    detail = await api_client.get(detail_path, headers=headers)
    assert detail.status_code == 200 and "no-store" in detail.headers["Cache-Control"]
    first_detail = detail.json()
    assert first_detail["order"]["order_id"] == own["id"] and first_detail["case_revision"] == 1
    assert first_detail["ledger_basis"] == "event_ledger" and first_detail["projection"]["event_count"] == 0
    assert first_detail["material_lines"] == [{"line_index": 0, "item": "Pack", "unit": "pack", "quantity": "1"}]
    assert (await api_client.get(path2 + "/order-workspace/" + own["id"], headers=headers)).status_code == 404
    assert (await api_client.get(path + "/order-workspace/" + foreign["id"], headers=headers)).status_code == 404
    assert (await api_client.get(foreign_path + "/order-workspace/" + foreign["id"], headers=headers)).status_code == 404

    # A real read-only material recipe works before handover.
    inventory = await api_client.post("/v1/ops/inventory", headers=headers, json={
        "ingredient_name": "Test input", "unit": "kg", "stock_on_hand": "3",
        "per_meal_qty": "0", "unit_cost_inr": "10",
    })
    assert inventory.status_code == 201, inventory.text
    stock = inventory.json()
    recipe = {"basis": "reviewed_material_v1", "order_id": own["id"],
        "order_version": own["record_version"], "line_index": 0, "stock_id": stock["id"],
        "stock_version": stock["record_version"], "work_day": own["scheduled_for"],
        "recipe": {"output_quantity": "1", "output_unit": "pack", "material_quantity": "2",
                   "material_unit": "kg", "confirmed_same_output_material_and_site": True}}
    before_prep = await api_client.post("/v1/ops/shopping-list", headers=headers, json=recipe)
    assert before_prep.status_code == 200 and before_prep.json()["required_material"] == "2"
    events = "/v1/ops/orders/" + own["id"] + "/events"
    advance = await api_client.post(events, headers=headers, json={"operation_id": "op-" + str(uuid4()),
        "event_type": "advance", "amount_paise": 5000, "payment_channel": "cash"})
    assert advance.status_code == 201, advance.text
    after_advance = (await api_client.get(detail_path, headers=headers)).json()
    assert after_advance["projection"]["physical_cash_received_paise"] == 5000
    assert after_advance["projection"]["handover_completed"] is False
    assert after_advance["projection"]["outstanding_credit_paise"] == 0
    handover = await api_client.post(events, headers=headers, json={"operation_id": "op-" + str(uuid4()),
        "event_type": "handover_settlement", "amount_paise": 30000, "payment_channel": "mixed",
        "allocation": {"advance_applied_paise": 5000, "cash_paise": 10000, "digital_paise": 0,
                       "credit_paise": 15000}})
    assert handover.status_code == 201, handover.text
    after_handover = (await api_client.get(detail_path, headers=headers)).json()
    # Ordinary handover leaves the legacy order 'confirmed' in the current
    # runtime. The canonical linked context must still refuse preparation.
    assert after_handover["order"]["order_status"] == "confirmed"
    assert after_handover["projection"]["physical_cash_received_paise"] == 15000
    assert after_handover["projection"]["outstanding_credit_paise"] == 15000
    assert after_handover["projection"]["handover_completed"] is True and after_handover["material_lines"] == []
    assert (await api_client.post("/v1/ops/shopping-list", headers=headers, json=recipe)).status_code == 409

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


@pytest.mark.parametrize("legacy", [False, True])
def test_link_detail_distinguishes_canonical_credit_advance_and_legacy_overlap(legacy):
    from datetime import date
    from decimal import Decimal
    from types import SimpleNamespace

    from app.api.v1.venture_cases import _linked_order_detail
    oid, vid = uuid4(), uuid4()
    order = SimpleNamespace(id=oid, customer_label="Test buyer", status="confirmed", record_version=1,
        scheduled_for=date(2027, 1, 2), advance_paid=Decimal("10") if legacy else Decimal(0),
        amount_paid=Decimal(0), udhaar_due=Decimal(0), total_amount=Decimal("300"),
        items_json=[{"name": "Pack", "unit": "pack", "qty": 2}, {"name": "Bad", "unit": "pack", "qty": 0.5},
                    {"name": "Bad", "unit": "kg", "qty": True}, {"name": "Grain", "unit": "kg", "qty": "1.250"}])
    link = SimpleNamespace(case_revision=1)
    ev = SimpleNamespace(id=uuid4(), event_type="advance", amount_paise=5000, payment_channel="cash",
                         allocation_json={}, linked_event_id=None)
    detail = _linked_order_detail(order, link, [ev], vid, 2)
    if legacy:
        assert detail.ledger_basis == "legacy_payment_fields_held" and detail.projection is None
        assert detail.material_lines == []
        return
    assert detail.ledger_basis == "event_ledger" and detail.projection.physical_cash_received_paise == 5000
    assert not detail.projection.handover_completed
    assert [line.line_index for line in detail.material_lines] == [0, 3]
    handed = SimpleNamespace(id=uuid4(), event_type="handover_settlement", amount_paise=30000,
        payment_channel="mixed", linked_event_id=None,
        allocation_json={"advance_applied_paise": 5000, "cash_paise": 10000, "digital_paise": 0, "credit_paise": 15000})
    detail = _linked_order_detail(order, link, [ev, handed], vid, 2)
    assert detail.projection.physical_cash_received_paise == 15000
    assert detail.projection.outstanding_credit_paise == 15000
    assert detail.projection.handover_completed and detail.material_lines == []


@pytest.mark.asyncio
async def test_link_detail_query_requires_composite_link_even_for_owned_order(monkeypatch):
    from contextlib import asynccontextmanager
    from types import SimpleNamespace
    from unittest.mock import AsyncMock

    from fastapi import Response

    from app.api.v1 import venture_cases as route
    from app.core.exceptions import SahayakError

    owner, case, order, sid = [uuid4() for _ in range(4)]
    req = SimpleNamespace(state=SimpleNamespace(auth_mode="cookie", session_id=sid,
        session_token_hash="a"*64, permission_epoch=1))
    monkeypatch.setattr(route, "require_adult_audience", lambda _: None)
    monkeypatch.setattr(route, "_current_reviewed_plan_scope", AsyncMock(return_value=(1, "active")))
    query = []
    async def execute(stmt):
        query.append(stmt)
        return SimpleNamespace(all=lambda: [])
    @asynccontextmanager
    async def tx(o, c):
        assert (o, c) == (owner, case)
        yield SimpleNamespace(execute=execute)
    monkeypatch.setattr(route, "founder_venture_rls_transaction", tx)
    with pytest.raises(SahayakError) as exc:
        await route.get_venture_linked_order_detail(case, order, req, Response(), owner)
    assert exc.value.status_code == 404
    assert len(query) == 1
    sql = str(query[0])
    assert "venture_case_links.venture_id" in sql and "venture_case_links.founder_id" in sql
    assert "orders.founder_id" in sql and "order_ledger_events.founder_id" in sql
    assert {owner, case, order, "order"} <= set(query[0].compile().params.values())
