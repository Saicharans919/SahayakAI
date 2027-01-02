"""Owned capital & new-venture boundaries against synthetic DB and app inputs only."""

from contextlib import asynccontextmanager
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app.api.v1 import cofounder as api
from app.schemas.domain import (
    CoFounderActiveBusinessInput,
    CoFounderApplyRequest,
    CoFounderContextInput,
)
from app.services.cofounder.orchestrator import VerifiedCapitalContext, run_cofounder_turn

OWNER = UUID(int=117)
CAP = {"total_savings_inr": "10000", "household_reserve_inr": "6000", "business_limit_inr": "4000"}


def isolate(monkeypatch, row=None):
    class Session:
        async def execute(self, statement):
            return SimpleNamespace(scalar_one_or_none=lambda: row)

    @asynccontextmanager
    async def transaction(owner):
        assert owner == OWNER
        yield Session()

    async def read_profile(*args):
        return "food", "make_to_order", "meal", "Tiffin", "start_new"

    async def spent(*args, **kwargs):
        return Decimal("0")

    async def forbid_write(*args, **kwargs):
        pytest.fail("A stale plan must not write a profile, ledger or capital settings")

    monkeypatch.setattr(api, "founder_rls_transaction", transaction)
    monkeypatch.setattr(api, "get_active_business_profile_in_tx", read_profile)
    monkeypatch.setattr(api, "compute_net_expense_spent_inr", spent)
    monkeypatch.setattr(api, "_upsert_context_fact_in_tx", forbid_write)
    monkeypatch.setattr(api, "ensure_founder_exists_in_tx", forbid_write)


async def test_verified_db_protects_old_default_triple_even_against_explicit_client_override(
    monkeypatch,
):
    isolate(monkeypatch, SimpleNamespace(fact_value=CAP))
    stale = CoFounderContextInput(
        total_savings_inr="55000", household_reserve_inr="0", business_limit_inr="55000"
    )
    hydrated, spent = await api._hydrate_context_for_founder(OWNER, stale, "en")
    assert isinstance(hydrated, VerifiedCapitalContext)
    assert (
        hydrated.total_savings_inr,
        hydrated.household_reserve_inr,
        hydrated.business_limit_inr,
    ) == (10000, 6000, 4000)
    result = await run_cofounder_turn(
        message="I can cook. Help me start with ₹15,000.",
        language_code="en",
        llm_model="mock",
        founder_id=OWNER,
        founder_context=hydrated,
        spent_so_far_inr=spent,
        active_business=CoFounderActiveBusinessInput(
            startup_budget_inr="55000", safe_reserve_inr="0", total_savings_inr="55000"
        ),
        _local_only=True,
    )
    assert (
        result.proposal.business_options
        and "illustrative only" not in result.proposal.title.casefold()
    )
    assert all(
        o.recommended_business_budget_inr <= 4000 and o.recommended_home_reserve_inr >= 6000
        for o in result.proposal.business_options
    )


async def test_stale_confirmed_setup_rejected_before_any_write(monkeypatch):
    isolate(monkeypatch, SimpleNamespace(fact_value=CAP))
    payload = CoFounderApplyRequest.model_validate(
        {
            "apply_type": "business_setup",
            "language_code": "en",
            "business_setup": {
                "business_category": "tuition",
                "offering_name": "Math classes",
                "total_savings_inr": "55000",
                "household_reserve_inr": "0",
            },
        }
    )
    with pytest.raises(HTTPException) as e:
        await api.apply_cofounder_proposal(payload, OWNER, "en",
            request=Request({"type": "http", "headers": [(b"x-sahayak-audience", b"adult")]}))
    assert e.value.status_code == 409


@pytest.mark.parametrize(
    ("lang", "message"),
    [
        ("en", "I want to start teaching maths. Which schemes and licences should I check?"),
        ("te", "ఇప్పుడు కుట్టు వ్యాపారం మొదలుపెట్టాలి. ఏ పథకాలు వర్తిస్తాయి?"),
        ("hi", "अब मैं घर पर ट्यूशन पढ़ाना चाहती हूँ। कौन सी योजना लागू हो सकती है?"),
    ],
)
async def test_new_nonfood_business_not_contaminated_by_prior_food_profile(
    api_client, lang, message
):
    import json

    old = {"business_key": "home_tiffin", "business_category": "food", "title": "Home tiffin"}
    result = await api_client.post(
        "/v1/cofounder/stream",
        json={"message": message, "language_code": lang, "active_business": old},
    )
    frames = [json.loads(s[6:]) for s in result.text.splitlines() if s.startswith("data: ")]
    data = frames[-1]["payload"]
    assert data["error"] is None
    cards = [data["turn"]["proposal"], *data["proposals"]]
    schemes = [s for card in cards if card for s in card["schemes"]]
    assert schemes and all(s["rule_code"] != "FSSAI_REG_2026" for s in schemes)
    assert data["founder_case"]["business_key"] != "home_tiffin"
    assert not any(r["record_id"].startswith("foscos") for r in data.get("research_resources", []))


async def test_verified_public_evidence_never_exposed_when_hidden(api_client):
    import json

    for hide in (False, True):
        r = await api_client.post(
            "/v1/cofounder/stream",
            json={
                "message": "I teach maths. Which registration or scheme should I check?",
                "language_code": "en",
                "hide_amounts": hide,
            },
        )
        final = [json.loads(s[6:]) for s in r.text.splitlines() if s.startswith("data: ")][-1][
            "payload"
        ]
        records = final["research_resources"]
        if hide:
            assert not records
        else:
            assert records and all(item["source_url"].startswith("https://") for item in records)
            assert all(
                item["jurisdiction"] == "IN"
                and item["locale"] == "en"
                and not item["locale_fallback"]
                for item in records
            )
