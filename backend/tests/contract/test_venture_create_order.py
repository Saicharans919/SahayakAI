"""New case-bound order creation is ordinary-owner only, reviewed and atomic."""
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.core.config import get_settings
from app.schemas.venture_cases import VentureOrderCreateRequest
from tests.conftest import live_db_enabled


def payload():
    return {"expected_case_revision": 1, "founder_confirmed": True, "operation_id": str(uuid4()),
            "customer_label": "Test office buyer", "item": "Lunch box", "quantity": 2, "unit": "pack",
            "total_paise": 30000, "scheduled_for": "2027-01-02"}


@pytest.mark.parametrize("changes", [
    {"quantity": True}, {"quantity": "2"}, {"quantity": 0}, {"quantity": 501},
    {"total_paise": "30000"}, {"total_paise": False}, {"total_paise": 0},
    {"expected_case_revision": "1"}, {"founder_confirmed": "true"},
    {"amount_paid_inr": "100"}, {"status": "fulfilled"}, {"founder_id": str(uuid4())},
])
def test_closed_payload(changes):
    with pytest.raises(ValidationError):
        VentureOrderCreateRequest.model_validate({**payload(), **changes})


def test_new_create_scope_locks_owner_before_any_other_db_access():
    import ast
    import inspect

    from app.api.v1 import venture_cases as route

    tree = ast.parse(inspect.getsource(route.create_linked_venture_order))
    tx, = [n for n in ast.walk(tree) if isinstance(n, ast.AsyncWith)
           and "founder_venture_rls_transaction" in ast.unparse(n.items[0].context_expr)]
    assert ast.unparse(tx.body[0]) == "await lock_owner_ledger(session, founder_id)"
    assert sum(isinstance(n, ast.Call) and ast.unparse(n.func) == "lock_owner_ledger"
               for n in ast.walk(tree)) == 1
    shared, = [n for n in ast.walk(tx) if isinstance(n, ast.Call) and ast.unparse(n.func) == "_create_order_in_tx"]
    assert any(k.arg == "owner_ledger_locked" and isinstance(k.value, ast.Constant) and k.value.value is True
               for k in shared.keywords)


@pytest.mark.skipif(not live_db_enabled(), reason="requires disposable migrated PostgreSQL")
@pytest.mark.asyncio
async def test_create_linked_order_atomic_owner_replay_and_rollback(api_client, register_test_founder, monkeypatch):
    from app.api.v1 import venture_cases as route

    assert get_settings().database_url.split("@")[-1].startswith(("localhost:", "127.0.0.1:"))
    adult = {"X-Sahayak-Audience": "adult"}
    a = await register_test_founder(display_name="Atomic Order A")
    b = await register_test_founder(display_name="Atomic Order B")

    async def case(u, label):
        result = await api_client.post("/v1/venture-cases", headers={**adult, **u["headers"]},
            json={"label": label, "entry_mode": "challenge_idea", "business_category": "food"})
        assert result.status_code == 201, result.text
        return "/v1/venture-cases/" + result.json()["venture_id"]

    first = await case(a, "Test lunch plan")
    second = await case(a, "Test second plan")
    other = await case(b, "Test other owner")
    login = await api_client.post("/v1/auth/login", json={"phone": a["phone"], "password": a["password"]})
    assert login.status_code == 200
    headers = {**adult, "X-CSRF-Token": login.json()["csrf_token"], "Origin": "http://localhost:5173"}
    body = payload()

    for path, bad, code in [
        (first, {**body, "founder_confirmed": False}, 409),
        (first, {**body, "expected_case_revision": 2}, 409),
        (other, body, 404),
        (first, {**body, "customer_label": "1234567890"}, 409),
    ]:
        assert (await api_client.post(path + "/orders", headers=headers, json=bad)).status_code == code
    assert (await api_client.get("/v1/ops/orders", headers=headers)).json() == []

    # Force the real transaction to fail AFTER the canonical Order row was
    # flushed, before the link INSERT. The complete create must roll back.
    def cannot_insert(*args, **kwargs):
        raise route._order_link_conflict()

    failed_link = payload()
    with monkeypatch.context() as m:
        m.setattr(route, "insert", cannot_insert)
        r = await api_client.post(first + "/orders", headers=headers, json=failed_link)
        assert r.status_code == 409
    assert (await api_client.get("/v1/ops/orders", headers=headers)).json() == []
    assert (await api_client.get(first + "/order-workspace", headers=headers)).json()["linked_orders"] == []
    assert (await api_client.post(first + "/orders", headers=headers, json=failed_link)).status_code == 201

    out = await api_client.post(first + "/orders", headers=headers, json=body)
    assert out.status_code == 201, out.text
    saved = out.json()
    assert saved["venture_id"] == first.rsplit("/", 1)[1] and saved["linked_case_revision"] == 1
    order = saved["order"]
    assert not saved["already_linked"] and order["business_category"] == "food"
    assert order["status"] == "confirmed" and order["record_version"] == 1
    assert order["items"] == [{"name": "Lunch box", "qty": 2, "unit": "pack"}]
    assert float(order["total_amount_inr"]) == 300
    assert float(order["advance_paid_inr"]) == float(order["amount_paid_inr"]) == float(order["udhaar_due_inr"]) == 0

    replay = await api_client.post(first + "/orders", headers=headers, json=body)
    assert replay.status_code == 201 and replay.json()["already_linked"] and replay.json()["order"]["id"] == order["id"]
    assert (await api_client.post(first + "/orders", headers=headers, json={**body, "quantity": 4})).status_code == 409
    assert (await api_client.post(second + "/orders", headers=headers, json=body)).status_code == 409
    orders = (await api_client.get("/v1/ops/orders", headers=headers)).json()
    assert len(orders) == 2
    ws = (await api_client.get(first + "/order-workspace", headers=headers)).json()
    assert len(ws["linked_orders"]) == 2 and ws["available_orders"] == []
    assert (await api_client.get(second + "/order-workspace", headers=headers)).json()["linked_orders"] == []
    detail = await api_client.get(first + "/order-workspace/" + order["id"], headers=headers)
    assert detail.status_code == 200
    assert detail.json()["projection"]["event_count"] == 0
    assert detail.json()["projection"]["physical_cash_received_paise"] == 0
    assert detail.json()["material_lines"] == [{"line_index": 0, "item": "Lunch box", "unit": "pack", "quantity": "2"}]

    updated = await api_client.patch(first, headers=headers, json={"expected_case_revision": 1, "sell_place": "Test changed"})
    assert updated.status_code == 200
    assert (await api_client.post(first + "/orders", headers=headers, json=payload())).status_code == 409
    assert (await api_client.post(first + "/orders", headers=headers, json={**body, "expected_case_revision": 2})).status_code == 409
    assert len((await api_client.get("/v1/ops/orders", headers=headers)).json()) == 2
    api_client.cookies.clear()
