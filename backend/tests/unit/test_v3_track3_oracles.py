"""Consume C3 synthetic fixture data through real deterministic surfaces, without provider or DB."""
import json
from datetime import date
from decimal import Decimal
from pathlib import Path
from uuid import UUID

import pytest

from app.schemas.founder_planner import ConfirmedDatedCashSchedule
from app.services.cofounder.orchestrator import extract_work_and_sell_places, run_cofounder_turn
from app.services.cofounder.planner.grounding import build_grounding_packet
from app.services.cofounder.planner.store import PlannerCaseState
from app.services.compiler.pipeline import extract_spoken_drafts
from app.services.finance.dated_cash import compute_moq_purchase_plan
from app.services.ops.order_ledger import (
    LedgerEventRecord,
    OrderLedgerRuleError,
    project_order_ledger,
    validate_new_order_event,
)

FIXTURES = Path(__file__).resolve().parents[3] / "contracts/blueprint-v3/fixtures"


def read_fixture(name):
    value = json.loads((FIXTURES / f"{name}.json").read_text("utf-8"))
    assert value["version"] == name
    assert value["classification"] == "synthetic_offline_only"
    return value


CARDS = read_fixture("kurnool_four_proof_cards.v1")["cards"]
ROWS = read_fixture("roman_mixed_scope_oracles.v1")["cases"]
AUTHORITY = read_fixture("withdrawal_and_supersession.v1")["cases"]
SYNTHETIC_OWNER = UUID(int=1)


@pytest.mark.parametrize("row", AUTHORITY, ids=lambda r: r["id"])
async def test_authority_route(row, api_client):
    response = await api_client.post("/v1/policy/authority-admit", json={
        "as_of": row["as_of"], "claims": row["claims"],
    })
    assert response.status_code == 200
    actual = response.json()
    for k, expected in row["expect"].items():
        assert (sorted(actual[k]) if isinstance(expected, list) else actual[k]) == expected


@pytest.mark.parametrize("name", ["dairy", "kirana"])
def test_confirmed_schedule_keeps_expected_collection_in_memo_only(name):
    s = CARDS[name]["schedule"]
    day = s["start_date"]
    schedule = ConfirmedDatedCashSchedule(
        schedule_revision=1, confirmed_at_case_revision=1, confirmed_as_of=day,
        start_date=day, opening_cash_paise=s["opening_cash_paise"], events=s["events"],
    )
    state = PlannerCaseState(
        owner_id=SYNTHETIC_OWNER, session_id="test", permission_epoch=1,
        case_id="test", as_of=day, entry_mode="existing_operator", business_category="custom",
        locale="en", stage="discover", status="active", revision=1, current_snapshot_id="test",
        confirmed_dated_cash_schedule=schedule,
    )
    packet = build_grounding_packet(state, as_of=date.fromisoformat(day))
    dated = next(x for x in packet.checked_calculations if x.engine_source == "dated_cash")
    assert {k: getattr(dated, k) for k in s["expect"]} == s["expect"]
    assert all(x.inflow_authority != "expected" for x in dated.daily_steps)
    assert dated.projected_with_expected_inflows.ending_balance_paise == s["memo_ending_paise"]


@pytest.mark.parametrize("variant", CARDS["tile"]["variants"], ids=lambda v: v["id"])
async def test_tile_quote_retires_only_affected_line_and_gap(variant, api_client):
    c = CARDS["tile"]
    exp = c["expect"]
    plan = compute_moq_purchase_plan(**c["operands"])
    assert plan.packs_needed_before_moq == exp["packs_needed_before_moq"]
    assert plan.packs_to_order == exp["packs_to_order"]
    assert plan.total_cost_paise == exp["box_subtotal_paise"]
    bill = plan.total_cost_paise + c["delivery_quote_paise"] + c["other_confirmed_charges_paise"]
    assert bill == exp["total_delivered_paise"]
    req = {
        "language_code": "en", "entry_mode": "challenge_idea", "business_category": "retail_vending",
        "as_of": "2099-11-01",
        "confirmed_facts": [
            {"key": k, "label": k, "value": value, "source": "founder_stated"}
            for k, value in [("skills", "Tile laying"), ("buyer_notes", "Room job enquiry")]
        ],
        "written_quotes": [
            {"quote_id": i, "label": i, "amount_paise": amount, "scope_district": "Kurnool",
             "expires_on": expires, "status": "active", "required": True}
            for i, amount, expires in [("boxes", plan.total_cost_paise, "2099-12-31"),
                                       ("freight", c["delivery_quote_paise"], "2099-11-01")]
        ],
        "scenario": {
            "cash_ceiling": {"pool": "business_only", "total_paise": c["business_only_cash_paise"],
                             "commitments_paise": 0, "commitments_complete": True},
            "bill_preview": {"bill_paise": bill, "kind": "quote"},
        },
    }
    r = await api_client.post("/v1/decisions/receipt", json=req)
    assert r.status_code == 200
    assert r.json()["saved"] is False
    assert r.json()["scenario_result"]["bill_preview"]["gap_paise"] == exp["gap_paise"]
    expired = variant["status"] == "expired"
    changed = await api_client.post("/v1/decisions/receipt/withdraw-check", json={
        "build_request": req, "as_of": "2099-11-02" if expired else "2099-11-01",
        "withdrawn_quote_ids": [] if expired else ["freight"],
    })
    assert changed.status_code == 200
    data = changed.json()
    assert data["saved"] is False and data["invalidated_quote_ids"] == ["freight"]
    assert set(data["preserved_fact_keys"]) == set(variant["preserved"])
    lines = {x["label"]: x["amount_paise"] for x in data["receipt"]["calculations"]}
    assert lines["Quote: boxes"] == variant["known_boxes_paise"]
    assert lines["Quote: freight"] is variant["delivery_line_paise"] is None
    assert lines["Bill cash gap"] is variant["gap_paise"] is None


def test_kirana_five_steps_with_in_memory_authoritative_order_projector():
    c = CARDS["kirana"]
    records, ids = [], {}
    def balances():
        return project_order_ledger(order_total_paise=c["order_total_paise"], events=records)
    for i, row in enumerate(c["journal"], 1):
        allocation = row.get("allocation", {})
        link = ids.get(row.get("links_to"))
        kwargs = dict(event_type=row["event_type"], amount_paise=row["amount_paise"],
                      payment_channel=row["payment_channel"], linked_event_id=link)
        def validate(kwargs=kwargs, allocation=allocation):
            validate_new_order_event(projection=balances(), existing_events=records,
                                     allocation=allocation, **kwargs)
        if "error" in row:
            with pytest.raises(OrderLedgerRuleError) as exc:
                validate()
            assert exc.value.code == row["error"]
        else:
            validate()
            ids[row["id"]] = UUID(int=i)
            records.append(LedgerEventRecord(id=ids[row["id"]], allocation_json=allocation, **kwargs))
        actual = balances()
        assert {k: getattr(actual, k) for k in row["expect"]} == row["expect"]


def test_roman_dataset_covers_promised_lanes_without_measuring_unintegrated_tasks():
    assert len(ROWS) >= 30
    assert len({r["id"] for r in ROWS}) == len({r["utterance"] for r in ROWS}) == len(ROWS)
    assert {r["language"] for r in ROWS} == {"te", "hi"}
    assert all(r["fields"] and r["withhold"] for r in ROWS)
    assert {r["adapter"] for r in ROWS} == {
        "work_sell", "negated_loan", "correction", "cancel", "ambiguous_correction",
        "semantic_review_pending",
    }


@pytest.mark.parametrize("row", [r for r in ROWS if r["adapter"] != "semantic_review_pending"],
                         ids=lambda r: r["id"])
async def test_selected_deterministic_roman_fields(row):
    adapter, text, truth = row["adapter"], row["utterance"], row["fields"]
    if adapter == "work_sell":
        result = extract_work_and_sell_places(text)
        assert result is not None
        assert {k: getattr(result, k) for k in truth} == truth
    elif adapter == "negated_loan":
        turn = await run_cofounder_turn(message=text, founder_id=SYNTHETIC_OWNER,
                                        language_code=row["language"], llm_model="mock", _local_only=True)
        assert turn.intent not in ("check_schemes", "generate_document", "cancel")
        assert {k: getattr(turn.extracted_scope, k) for k in truth} == truth
    else:
        r = extract_spoken_drafts(transcript=text, founder_id=SYNTHETIC_OWNER, business_category="custom")
        if adapter == "correction":
            assert r.status == "drafted" and len(r.drafts) == 1
            draft = r.drafts[0]
            assert draft.amount_inr * 100 == truth["proposed_paise"]
            item, = draft.items
            assert item["item"] == truth["item"] and item["correction_applied"] is True
            assert Decimal(item["superseded_amount_inr"]) * 100 == truth["superseded_paise"]
        else:
            assert r.status == "needs_clarification" and len(r.drafts) == truth["draft_count"] == 0
            if adapter == "cancel":
                assert truth["clarification"] in r.missing_clarifications
