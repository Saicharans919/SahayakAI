"""Sprint 2 verification suite: DATA-04 cookies/CSRF, DATA-07 DPDP export/erasure,
DATA-02/CASE-01..04 multi-venture RLS isolation, REASON-01..04/EVID-04/05 Decision Receipt
& withdrawal invalidation, and LANG-01/VOICE-02 Roman/mixed-script deterministic parsing.
"""

from datetime import date
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import get_settings
from app.core.security import (
    CSRF_COOKIE_NAME,
    CSRF_HEADER_NAME,
    SESSION_COOKIE_NAME,
    reset_revocation_cache,
)
from app.services.cofounder.orchestrator import (
    extract_work_and_sell_places,
    is_negated_loan_request,
    run_cofounder_turn,
)
from app.services.compiler.pipeline import (
    build_drafts_from_llm_or_fallback,
    extract_spoken_drafts,
    is_cancel_utterance,
)
from tests.conftest import live_db_enabled

requires_live_db = pytest.mark.skipif(
    not live_db_enabled(),
    reason="Set RUN_LIVE_DB_TESTS=1 to run live PostgreSQL Sprint 2 tests.",
)


@pytest.fixture(autouse=True)
def _clean_revocation_state():
    reset_revocation_cache()
    yield
    reset_revocation_cache()


# ---------------------------------------------------------------------------
# 1. Pure Unit Tests: Deterministic Decision Receipt & Withdrawal (REASON-01..04, EVID-04/05)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_decision_receipt_kurnool_tile_moq_and_gap(api_client: AsyncClient) -> None:
    """22 m2 / 2 m2/box = 11 boxes, MOQ 12 * ₹200 + ₹120 delivery -> ₹2,520 total, ₹520 gap vs ₹2,000."""
    resp = await api_client.post(
        "/v1/decisions/receipt",
        json={
            "language_code": "en",
            "entry_mode": "challenge_idea",
            "business_category": "retail_vending",
            "case_revision": 1,
            "confirmed_facts": [
                {"key": "skills", "label": "Skills", "value": "Tile laying", "source": "founder_stated"},
                {"key": "buyer_notes", "label": "Buyer", "value": "One confirmed room job", "source": "founder_stated"},
            ],
            "written_quotes": [
                {
                    "quote_id": "q_tile_boxes",
                    "label": "Tile boxes (MOQ 12)",
                    "amount_paise": 240000,
                    "scope_district": "Kurnool",
                    "expires_on": "2099-12-31",
                    "status": "active",
                    "required": True,
                },
                {
                    "quote_id": "q_tile_delivery",
                    "label": "Local delivery",
                    "amount_paise": 12000,
                    "scope_district": "Kurnool",
                    "expires_on": "2099-12-31",
                    "status": "active",
                    "required": True,
                },
            ],
            "scenario": {
                "cash_ceiling": {
                    "pool": "business_only",
                    "total_paise": 200000,
                    "commitments_paise": 0,
                    "commitments_complete": True,
                },
                "bill_preview": {
                    "bill_paise": 252000,
                    "kind": "quote",
                },
                "moq_purchase": {
                    "required_quantity": "22",
                    "required_unit": "m2",
                    "coverage_per_pack": "2",
                    "pack_unit": "m2",
                    "price_per_pack_paise": 20000,
                    "moq_packs": 12,
                    "pack_increment": 1,
                },
            },
        },
    )
    assert resp.status_code == 200, resp.text
    assert resp.headers.get("cache-control") == "no-store"
    body = resp.json()
    assert body["saved"] is False
    assert body["receipt"]["verdict"] == "do_not_spend"
    assert body["scenario_result"]["moq_purchase"]["packs_needed_before_moq"] == 11
    assert body["scenario_result"]["moq_purchase"]["packs_to_order"] == 12
    assert body["scenario_result"]["moq_purchase"]["total_cost_paise"] == 240000
    assert body["scenario_result"]["bill_preview"]["gap_paise"] == 52000
    assert body["dependency_pin"]["active_quote_ids"] == ["q_tile_boxes", "q_tile_delivery"]


@pytest.mark.asyncio
async def test_decision_receipt_kurnool_dairy_dated_shortfall(api_client: AsyncClient) -> None:
    """₹600 opening, ₹300/day outflow, conditional day-4 inflow -> day-3 ₹300 shortfall."""
    resp = await api_client.post(
        "/v1/decisions/receipt",
        json={
            "language_code": "en",
            "entry_mode": "existing_operator",
            "business_category": "food",
            "scenario": {
                "dated_cash": {
                    "opening_cash_paise": 60000,
                    "events": [
                        {"day_index": 1, "label": "Day 1 milk", "kind": "outflow", "amount_paise": 30000},
                        {"day_index": 2, "label": "Day 2 milk", "kind": "outflow", "amount_paise": 30000},
                        {"day_index": 3, "label": "Day 3 milk", "kind": "outflow", "amount_paise": 30000},
                        {"day_index": 4, "label": "Expected collection", "kind": "inflow", "amount_paise": 120000},
                    ],
                }
            },
        },
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    dated = body["scenario_result"]["dated_cash"]
    assert dated["has_shortfall"] is True
    assert dated["first_shortfall_day"] == 3
    assert dated["first_shortfall_paise"] == 30000
    assert body["receipt"]["verdict"] == "do_not_spend"


@pytest.mark.asyncio
async def test_decision_withdrawal_invalidates_only_dependent_lines(api_client: AsyncClient) -> None:
    """Withdrawing tile quote invalidates cost/gap lines while keeping skills & buyer_notes intact."""
    resp = await api_client.post(
        "/v1/decisions/receipt/withdraw-check",
        json={
            "build_request": {
                "language_code": "en",
                "business_category": "retail_vending",
                "case_revision": 2,
                "confirmed_facts": [
                    {"key": "skills", "label": "Skills", "value": "Tile laying", "source": "founder_stated"},
                    {"key": "buyer_notes", "label": "Buyer", "value": "Regular contractor inquiry", "source": "founder_stated"},
                ],
                "written_quotes": [
                    {
                        "quote_id": "q_tile_boxes",
                        "label": "Tile boxes (MOQ 12)",
                        "amount_paise": 240000,
                        "expires_on": "2099-12-31",
                        "status": "active",
                        "required": True,
                    },
                    {
                        "quote_id": "q_independent_tool",
                        "label": "Hand trowel",
                        "amount_paise": 15000,
                        "expires_on": "2099-12-31",
                        "status": "active",
                        "required": False,
                    },
                ],
                "policy_rule_codes": ["UDYAM_MICRO_2025"],
                "scenario": {
                    "cash_ceiling": {
                        "pool": "business_only",
                        "total_paise": 200000,
                        "commitments_paise": 0,
                        "commitments_complete": True,
                    },
                    "bill_preview": {
                        "bill_paise": 240000,
                        "kind": "quote",
                    },
                },
            },
            "withdrawn_quote_ids": ["q_tile_boxes"],
            "withdrawn_rule_codes": ["UDYAM_MICRO_2025"],
            "as_of": date.today().isoformat(),
        },
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["saved"] is False
    assert body["dependency_pin"]["case_revision"] == 3
    assert body["invalidated_quote_ids"] == ["q_tile_boxes"]
    assert body["invalidated_rule_codes"] == ["UDYAM_MICRO_2025"]
    assert "skills" in body["preserved_fact_keys"]
    assert "buyer_notes" in body["preserved_fact_keys"]
    # Withdrawn quote and gap lines must have amount_paise=None
    calc_map = {c["label"]: c for c in body["receipt"]["calculations"]}
    assert calc_map["Quote: Tile boxes (MOQ 12)"]["amount_paise"] is None
    assert calc_map["Quote: Hand trowel"]["amount_paise"] == 15000
    assert calc_map["Bill cash gap"]["amount_paise"] is None
    # Verdict must NEVER be "go"
    assert body["receipt"]["verdict"] != "go"
    # Withdrawn rule citation marked stale_or_paused & unverified
    cits = {c["rule_or_source_code"]: c for c in body["receipt"]["evidence_citations"]}
    assert cits["UDYAM_MICRO_2025"]["status"] == "stale_or_paused"
    assert cits["UDYAM_MICRO_2025"]["provenance_verified"] is False


# ---------------------------------------------------------------------------
# 2. Pure Unit Tests: Roman & Mixed-Script Telugu/Hindi Parsing (LANG-01, VOICE-02)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "utterance,expected_amt,expected_item",
    [
        ("paalu 150 kaadu 120 rayi", Decimal("120.00"), "paalu"),
        ("doodh 150 nahi 120 likho", Decimal("120.00"), "doodh"),
        ("not 150, 120 for milk", Decimal("120.00"), "milk"),
        ("not 150, make it 120", Decimal("120.00"), None),
    ],
)
def test_inline_correction_emits_only_corrected_amount(
    utterance: str, expected_amt: Decimal, expected_item: str | None
) -> None:
    fid = uuid4()
    res = extract_spoken_drafts(transcript=utterance, founder_id=fid, business_category="food")
    assert res.status == "drafted"
    assert len(res.drafts) == 1
    assert res.drafts[0].amount_inr == expected_amt
    assert res.drafts[0].items[0]["correction_applied"] is True
    assert res.drafts[0].items[0]["superseded_amount_inr"] == "150.00"
    if expected_item:
        assert res.drafts[0].items[0]["item"] == expected_item

    # Live LLM payload must NOT override the deterministic inline correction
    llm_res = build_drafts_from_llm_or_fallback(
        llm_payload={"status": "drafted", "drafts": [{"action_type": "expense", "amount_inr": "270"}]},
        llm_model_version="gemini-test",
        transcript=utterance,
        founder_id=fid,
        business_category="food",
    )
    assert llm_res.status == "drafted"
    assert len(llm_res.drafts) == 1
    assert llm_res.drafts[0].amount_inr == expected_amt


@pytest.mark.parametrize(
    "cancel_text",
    [
        "mat likho 500 kharch",
        "500 kharch mat likho",
        "paalu 150 kaadu 120 rayi vaddu",
        "save cheyyoddu 300",
        "rayoddu",
        "don't record 200",
    ],
)
def test_roman_mixed_cancel_always_wins_with_zero_drafts(cancel_text: str) -> None:
    assert is_cancel_utterance(cancel_text) is True
    res = extract_spoken_drafts(transcript=cancel_text, founder_id=uuid4(), business_category="food")
    assert res.status == "needs_clarification"
    assert res.drafts == []
    assert "cancelled" in res.missing_clarifications


def test_inline_correction_conflicting_pairs_fail_closed() -> None:
    res = extract_spoken_drafts(
        transcript="paalu 150 kaadu 120 rayi and doodh 200 nahi 180 likho",
        founder_id=uuid4(),
        business_category="food",
    )
    assert res.status == "needs_clarification"
    assert res.drafts == []


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "message",
    [
        "not a loan; ask about my existing buyer",
        "loan vaddu, existing buyer gurinchi cheppu",
        "loan nahi chahiye, mere grahak ke baare mein poocho",
    ],
)
async def test_negated_loan_never_routes_to_schemes_or_loan_pdf(message: str) -> None:
    assert is_negated_loan_request(message) is True
    turn = await run_cofounder_turn(
        message=message,
        founder_id=uuid4(),
        language_code="en",
        llm_model="mock",
        _local_only=True,
    )
    assert turn.intent not in ("check_schemes", "generate_document", "cancel")
    assert turn.extracted_scope is not None
    assert turn.extracted_scope.negated_loan is True
    assert turn.extracted_scope.buyer_focus is True


def test_work_and_sell_places_remain_separate() -> None:
    te_scope = extract_work_and_sell_places("Kurnool lo prepare chesi Vijayawada lo sell chesta")
    assert te_scope is not None
    assert te_scope.work_place == "Kurnool"
    assert te_scope.sell_place == "Vijayawada"
    assert te_scope.cross_jurisdiction is True

    en_scope = extract_work_and_sell_places("work in Markapuram, sell in Hyderabad")
    assert en_scope is not None
    assert en_scope.work_place == "Markapuram"
    assert en_scope.sell_place == "Hyderabad"
    assert en_scope.cross_jurisdiction is True

    hi_scope = extract_work_and_sell_places("Warangal mein banakar Hyderabad mein bechna hai")
    assert hi_scope is not None
    assert hi_scope.work_place == "Warangal"
    assert hi_scope.sell_place == "Hyderabad"
    assert hi_scope.cross_jurisdiction is True


# ---------------------------------------------------------------------------
# 3. Live PostgreSQL Tests: Cookies/CSRF, DPDP Export/Erasure, Multi-Venture RLS
# ---------------------------------------------------------------------------


@requires_live_db
@pytest.mark.asyncio
async def test_cookie_csrf_double_submit_and_session_revocation(
    api_client: AsyncClient,
    register_test_founder,
) -> None:
    user = await register_test_founder(display_name="Cookie Founder")
    login_resp = await api_client.post(
        "/v1/auth/login",
        json={"phone": user["phone"], "password": user["password"]},
    )
    assert login_resp.status_code == 200, login_resp.text
    # Still returns Bearer JWT for backward compatibility
    assert login_resp.json()["access_token"]
    # Sets HttpOnly session cookie + readable CSRF cookie without Domain attribute
    set_cookie_headers = login_resp.headers.get_list("set-cookie")
    session_hdr = next(h for h in set_cookie_headers if h.startswith(f"{SESSION_COOKIE_NAME}="))
    csrf_hdr = next(h for h in set_cookie_headers if h.startswith(f"{CSRF_COOKIE_NAME}="))
    assert "httponly" in session_hdr.lower()
    assert "samesite=lax" in session_hdr.lower()
    assert "domain=" not in session_hdr.lower()
    assert "httponly" not in csrf_hdr.lower()

    session_tok = login_resp.cookies[SESSION_COOKIE_NAME]
    csrf_tok = login_resp.cookies[CSRF_COOKIE_NAME]
    cookies = {SESSION_COOKIE_NAME: session_tok, CSRF_COOKIE_NAME: csrf_tok}

    # Cookie-only GET succeeds (set cookies on client jar to avoid httpx deprecation warning)
    api_client.cookies.clear()
    try:
        api_client.cookies.update(cookies)
        sess_resp = await api_client.get("/v1/auth/session")
        assert sess_resp.status_code == 200, sess_resp.text
        assert sess_resp.json()["auth_mode"] == "cookie"
        assert sess_resp.json()["founder_id"] == str(user["founder_id"])

        # Mutating cookie request WITHOUT X-CSRF-Token fails closed (403)
        bad_no_csrf = await api_client.patch(
            "/v1/auth/preferences",
            json={"practice_mode_enabled": True},
        )
        assert bad_no_csrf.status_code == 403
        assert bad_no_csrf.json()["error"]["code"] == "CSRF_VALIDATION_FAILED"

        # Mutating cookie request with WRONG X-CSRF-Token fails closed (403)
        bad_wrong_csrf = await api_client.patch(
            "/v1/auth/preferences",
            json={"practice_mode_enabled": True},
            headers={CSRF_HEADER_NAME: "wrong-token"},
        )
        assert bad_wrong_csrf.status_code == 403

        # Mutating cookie request with disallowed Origin fails closed (403)
        bad_origin = await api_client.patch(
            "/v1/auth/preferences",
            json={"practice_mode_enabled": True},
            headers={CSRF_HEADER_NAME: csrf_tok, "Origin": "https://evil.example"},
        )
        assert bad_origin.status_code == 403

        # Valid double-submit CSRF + allowed Origin succeeds
        ok_pref = await api_client.patch(
            "/v1/auth/preferences",
            json={"practice_mode_enabled": True},
            headers={CSRF_HEADER_NAME: csrf_tok, "Origin": "http://localhost:5173"},
        )
        assert ok_pref.status_code == 200, ok_pref.text
        assert ok_pref.json()["practice_mode_enabled"] is True

        # Logout revokes server-side session
        logout_resp = await api_client.post(
            "/v1/auth/logout",
            headers={CSRF_HEADER_NAME: csrf_tok},
        )
        assert logout_resp.status_code == 200
        assert logout_resp.json()["logged_out"] is True

        # Reusing revoked cookie immediately fails with 401
        api_client.cookies.update(cookies)
        after_logout = await api_client.get("/v1/auth/me")
        assert after_logout.status_code == 401
    finally:
        api_client.cookies.clear()


@requires_live_db
@pytest.mark.asyncio
async def test_dpdp_export_and_erasure_preserves_append_only_ledger(
    api_client: AsyncClient,
    register_test_founder,
) -> None:
    user = await register_test_founder(display_name="Kavitha Private")
    headers = user["headers"]
    fid: UUID = user["founder_id"]

    # Create consent, venture case, and an append-only transaction via direct order/expense
    c_resp = await api_client.post(
        "/v1/consents",
        json={"purpose": "business_analytics", "action": "grant"},
        headers=headers,
    )
    assert c_resp.status_code == 201

    vc_resp = await api_client.post(
        "/v1/venture-cases",
        json={
            "label": "Kurnool Tailoring",
            "work_place": "Kurnool",
            "sell_place": "Hyderabad",
            "authored_text": "Private tailoring note",
            "confirmed_facts": {"skills": ["blouse stitching"]},
        },
        headers=headers,
    )
    assert vc_resp.status_code == 201

    # Seed an order + append-only transaction using admin URL
    settings = get_settings()
    order_id = uuid4()
    txn_id = uuid4()
    admin_engine = create_async_engine(settings.database_admin_url)
    try:
        async with admin_engine.begin() as conn:
            await conn.execute(
                text(
                    "INSERT INTO orders (id, founder_id, customer_label, customer_phone_hint, "
                    "items_json, total_amount, advance_paid, amount_paid, udhaar_due, status, "
                    "record_version, business_category, unit_label, created_at, updated_at) "
                    "VALUES (:oid, :fid, 'Sita Buyer', '9876', '[]'::jsonb, 500.00, 0, 500.00, 0, "
                    "'completed', 1, 'tailoring', 'blouse', now(), now())"
                ),
                {"oid": order_id, "fid": fid},
            )
            await conn.execute(
                text(
                    "INSERT INTO transactions (id, founder_id, operation_id, txn_type, amount, "
                    "currency, committed_status, order_id, is_udhaar, created_at) "
                    "VALUES (:tid, :fid, :op, 'sale', 500.00, 'INR', 'committed', :oid, false, now())"
                ),
                {"tid": txn_id, "fid": fid, "op": f"dpdp_test_{uuid4().hex[:12]}", "oid": order_id},
            )
    finally:
        await admin_engine.dispose()

    # 1. Export bundle
    exp = await api_client.get("/v1/consents/export", headers=headers)
    assert exp.status_code == 200, exp.text
    assert exp.headers.get("cache-control") == "private, no-store"
    data = exp.json()
    assert data["export_schema_version"] == "dpdp_export.v1"
    assert data["profile"]["display_name"] == "Kavitha Private"
    assert "password_hash" not in data["profile"]
    assert "pin_hash" not in data["profile"]
    assert "phone_hash" not in data["profile"]
    assert len(data["venture_cases"]) == 1
    assert len(data["transactions_summary"]) == 1

    # 2. Erasure guards
    no_confirm = await api_client.post(
        "/v1/consents/erase",
        json={"password": user["password"], "confirm_erasure": False},
        headers=headers,
    )
    assert no_confirm.status_code == 400

    bad_pw = await api_client.post(
        "/v1/consents/erase",
        json={"password": "wrongPassword99", "confirm_erasure": True},
        headers=headers,
    )
    assert bad_pw.status_code == 401

    # 3. Real DPDP erasure succeeds under PostgreSQL append-only triggers
    erase_resp = await api_client.post(
        "/v1/consents/erase",
        json={"password": user["password"], "confirm_erasure": True, "reason": "user_request"},
        headers=headers,
    )
    assert erase_resp.status_code == 200, erase_resp.text
    erased = erase_resp.json()
    assert erased["erased"] is True
    assert erased["anonymized_orders_count"] == 1
    assert erased["anonymized_ventures_count"] == 1
    assert erased["append_only_ledger_retained"] is True

    # Subsequent login and Bearer access fail closed
    login_after = await api_client.post(
        "/v1/auth/login",
        json={"phone": user["phone"], "password": user["password"]},
    )
    assert login_after.status_code == 401

    me_after = await api_client.get("/v1/auth/me", headers=headers)
    assert me_after.status_code == 401

    # Verify DB state: PII erased/anonymized, append-only transaction preserved
    admin_engine = create_async_engine(settings.database_admin_url)
    try:
        async with admin_engine.begin() as conn:
            f_row = (
                await conn.execute(
                    text("SELECT display_name, phone_hash, erased_at FROM founders WHERE id = :fid"),
                    {"fid": fid},
                )
            ).mappings().one()
            assert f_row["erased_at"] is not None
            assert f_row["phone_hash"].startswith("erased:")
            assert "Kavitha" not in f_row["display_name"]

            o_row = (
                await conn.execute(
                    text("SELECT customer_label, customer_phone_hint FROM orders WHERE id = :oid"),
                    {"oid": order_id},
                )
            ).mappings().one()
            assert o_row["customer_label"] == "ERASED_CUSTOMER"
            assert o_row["customer_phone_hint"] is None

            t_count = (
                await conn.execute(
                    text("SELECT count(*) FROM transactions WHERE id = :tid"),
                    {"tid": txn_id},
                )
            ).scalar_one()
            assert t_count == 1
    finally:
        await admin_engine.dispose()


@requires_live_db
@pytest.mark.asyncio
async def test_multi_venture_case_isolation_revisions_and_triggers(
    api_client: AsyncClient,
    register_test_founder,
) -> None:
    owner_a = await register_test_founder(display_name="Owner A")
    owner_b = await register_test_founder(display_name="Owner B")

    create_v1 = await api_client.post(
        "/v1/venture-cases",
        json={
            "label": "Tailoring Shop",
            "entry_mode": "challenge_idea",
            "business_category": "tailoring",
            "work_place": "Kurnool",
            "sell_place": "Vijayawada",
            "confirmed_facts": {"skills": ["alterations"], "buyer_notes": "2 regular shops"},
        },
        headers=owner_a["headers"],
    )
    assert create_v1.status_code == 201, create_v1.text
    v1 = create_v1.json()
    vid = v1["venture_id"]
    assert v1["case_revision"] == 1

    # Owner B cannot read, update, or revoke Owner A's venture
    assert (
        await api_client.get(f"/v1/venture-cases/{vid}", headers=owner_b["headers"])
    ).status_code == 404
    assert (
        await api_client.patch(
            f"/v1/venture-cases/{vid}",
            json={"expected_case_revision": 1, "label": "Hijacked"},
            headers=owner_b["headers"],
        )
    ).status_code == 404

    # Optimistic update preserves unrelated confirmed facts
    patch_ok = await api_client.patch(
        f"/v1/venture-cases/{vid}",
        json={
            "expected_case_revision": 1,
            "sell_place": "Hyderabad",
            "confirmed_facts_patch": {"tools": "borrowed sewing machine"},
        },
        headers=owner_a["headers"],
    )
    assert patch_ok.status_code == 200, patch_ok.text
    v1_v2 = patch_ok.json()
    assert v1_v2["case_revision"] == 2
    assert v1_v2["sell_place"] == "Hyderabad"
    assert v1_v2["work_place"] == "Kurnool"
    assert v1_v2["confirmed_facts"]["skills"] == ["alterations"]
    assert v1_v2["confirmed_facts"]["buyer_notes"] == "2 regular shops"
    assert v1_v2["confirmed_facts"]["tools"] == "borrowed sewing machine"

    # Stale revision returns 409
    stale = await api_client.patch(
        f"/v1/venture-cases/{vid}",
        json={"expected_case_revision": 1, "label": "Stale Edit"},
        headers=owner_a["headers"],
    )
    assert stale.status_code == 409

    # Scope revocation preserves skills & buyer notes
    rev = await api_client.post(
        f"/v1/venture-cases/{vid}/revoke-scope",
        json={
            "expected_case_revision": 2,
            "withdrawn_dependency_ids": ["quote_old_1"],
            "reason": "delivery_zone_changed",
            "next_status": "paused",
        },
        headers=owner_a["headers"],
    )
    assert rev.status_code == 200, rev.text
    v1_v3 = rev.json()
    assert v1_v3["case_revision"] == 3
    assert v1_v3["status"] == "paused"
    assert v1_v3["confirmed_facts"]["skills"] == ["alterations"]
    assert v1_v3["confirmed_facts"]["buyer_notes"] == "2 regular shops"

    # Verify venture_case_revisions is append-only for sahayak_app AND reversal self-check enforced
    settings = get_settings()
    app_engine = create_async_engine(settings.database_url)
    try:
        async with app_engine.begin() as conn:
            await conn.execute(
                text("SELECT set_config('app.current_founder_id', :fid, true)"),
                {"fid": str(owner_a["founder_id"])},
            )
            with pytest.raises(DBAPIError):
                await conn.execute(
                    text("DELETE FROM venture_case_revisions WHERE venture_id = :vid"),
                    {"vid": UUID(vid)},
                )
        # Check transaction self-reversal CHECK constraint
        self_id = uuid4()
        async with app_engine.begin() as conn:
            await conn.execute(
                text("SELECT set_config('app.current_founder_id', :fid, true)"),
                {"fid": str(owner_a["founder_id"])},
            )
            with pytest.raises(IntegrityError):
                await conn.execute(
                    text(
                        "INSERT INTO transactions (id, founder_id, operation_id, txn_type, amount, "
                        "currency, committed_status, reverses_txn_id, is_udhaar, created_at) "
                        "VALUES (:id, :fid, :op, 'reversal', 100.00, 'INR', 'reversed', :id, false, now())"
                    ),
                    {"id": self_id, "fid": owner_a["founder_id"], "op": f"self_{uuid4().hex[:8]}"},
                )
    finally:
        await app_engine.dispose()
