"""Money facts must remain bound to the founder's own clause across all three entry points."""
import json
from decimal import Decimal
from uuid import UUID

import pytest

from app.services.cofounder.orchestrator import run_cofounder_turn
from app.services.compiler.pipeline import build_drafts_from_llm_or_fallback, extract_spoken_drafts

FOUNDER = UUID("12345678-1234-4321-8123-123456789012")
EXAMPLES = [
    ("పది టిఫిన్లు అమ్మాను, మొత్తం వంద రూపాయలు", "te", [("sale", "100")]),
    ("పది టిఫిన్లు ఒక్కోటి వంద రూపాయలకు అమ్మాను", "te", [("sale", "1000")]),
    ("నేను ౧౦ టిఫిన్లు అమ్మాను, మొత్తం ₹౧౦౦", "te", [("sale", "100")]),
    ("मैंने दस टिफिन बेचे, कुल सौ रुपये", "hi", [("sale", "100")]),
    ("मैंने दस टिफिन सौ रुपये प्रति पीस बेचे", "hi", [("sale", "1000")]),
    ("मैंने १० टिफिन बेचे, कुल ₹१००", "hi", [("sale", "100")]),
    ("I sold ten tiffins for one hundred rupees", "en", [("sale", "100")]),
    ("I sold ten tiffins for ₹100 each, total ₹950", "en", [("sale", "950")]),
    ("I sold ten tiffins for ₹12.25 each", "en", [("sale", "122.50")]),
    ("I sold two tiffins on credit for ₹120", "en", [("udhaar_sale", "120")]),
    ("I sold two tiffins and spent ₹120 on ingredients", "en", [("expense", "120")]),
    ("I spent ₹120 on ingredients and sold two tiffins for ₹250", "en", [("expense", "120"), ("sale", "250")]),
    ("I sold two tiffins for ₹250 and spent ₹120 on ingredients", "en", [("sale", "250"), ("expense", "120")]),
    ("పది టిఫిన్లు అమ్మాను వంద రూపాయలు", "te", []),
    ("मैंने दस टिफिन बेचे सौ रुपये", "hi", []),
    ("I sold ten tiffins ₹100", "en", []),
    ("I sold two tiffins for ₹1.2k", "en", []),
    ("I sold two tiffins for ₹1L", "en", []),
    ("I sold two tiffins for ₹1.257", "en", []),
    ("I sold two bicycles ₹120", "en", []),
    ("I was paid ₹120 for teaching", "en", []),
    ("I sold two tiffins and my customer paid ₹120", "en", []),
    ("I sold ten tiffins for ₹120 per kilogram", "en", []),
    ("I sold two tiffins for -₹120", "en", []),
    ("If I sold ten tiffins for ₹100 each", "en", []),
    ("I sold two tiffins for ₹100. Don't save.", "en", []),
]


@pytest.mark.parametrize("message,lang,expected", EXAMPLES)
def test_compiler_grounds_explicit_values_even_with_disagreeing_provider(message, lang, expected):
    del lang
    local = extract_spoken_drafts(transcript=message, founder_id=FOUNDER)
    contradictory = build_drafts_from_llm_or_fallback(
        transcript=message, founder_id=FOUNDER, llm_model_version="synthetic",
        llm_payload={"status": "drafted", "drafts": [{"action_type": "sale", "amount_inr": "7000.00"}]},
    )
    for result in [local, contradictory]:
        assert [(d.action_type, d.amount_inr) for d in result.drafts] == [(k, Decimal(v)) for k, v in expected]
        assert len({d.action_id for d in result.drafts}) == len(result.drafts)


@pytest.mark.asyncio
@pytest.mark.parametrize("message,lang,expected", EXAMPLES)
async def test_chat_and_sse_report_the_same_explicit_money(api_client, message, lang, expected):
    payload = {"message": message, "language_code": lang}
    first = await api_client.post("/v1/cofounder/turn", json=payload)
    response = await api_client.post("/v1/cofounder/stream", json=payload)
    assert first.status_code == response.status_code == 200
    events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]
    assert events[-1]["type"] == "final_turn"
    final = events[-1]["payload"]
    for turn in [first.json(), final["turn"]]:
        rows = (turn["proposal"] or {}).get("money_drafts", [])
        assert [(d["action_type"], Decimal(d["amount_inr"])) for d in rows] == [(k, Decimal(v)) for k,v in expected]
        assert len({d["action_id"] for d in rows}) == len(rows)
        assert not turn["completed_stages"]
        if message == "I sold two tiffins and spent ₹120 on ingredients":
            assert "total for the sale?" in turn["assistant_reply"] and rows[0]["item"] == "ingredients"
        if message == "పది టిఫిన్లు అమ్మాను వంద రూపాయలు":
            assert turn["intent"] == "clarify" and "మొత్తం" in turn["assistant_reply"]
    if final["founder_case"]:
        assert final["founder_case"]["completed_stages"] == []


@pytest.mark.asyncio
@pytest.mark.parametrize("message,intent", [
    ("At PIN 500081 I sold two tiffins for ₹120", "record_money"),
    ("At 500081 I can teach maths; help me start a business", "explore_business"),
    ("Which schemes can help my tailoring business at PIN 500081?", "check_schemes"),
    ("Where is the DIC office for 500081?", "locate_office"),
])
async def test_pin_is_context_unless_an_office_is_requested(api_client, message, intent):
    for suffix in ["turn", "stream"]:
        response = await api_client.post(f"/v1/cofounder/{suffix}", json={"message": message, "language_code": "en"})
        assert response.status_code == 200
        if suffix == "stream":
            final = [json.loads(x[6:]) for x in response.text.splitlines() if x.startswith("data: ")][-1]["payload"]
            assert final["founder_case"]["pincode"] == "500081"
            result = final["turn"]
        else:
            result = response.json()
        assert result["intent"] == intent
        if intent == "record_money":
            assert Decimal(result["proposal"]["money_drafts"][0]["amount_inr"]) == 120


@pytest.mark.asyncio
async def test_each_confirmable_row_has_its_own_server_bound_identity():
    result = await run_cofounder_turn(message="I sold two tiffins for ₹250 and spent ₹120 on milk",
                                      language_code="en", founder_id=FOUNDER, llm_model="mock")
    one, two = result.proposal.money_drafts
    assert one.action_id != two.action_id and one.preview_hash and two.preview_hash
    assert one.preview_hash != two.preview_hash
