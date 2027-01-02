"""The legacy result can explicitly hold area classification without widening input scope."""
import pytest
from pydantic import ValidationError

from app.schemas.domain import (
    CoFounderContextInput,
    CoFounderOfficeLocatorProposal,
    CoFounderTurnResponse,
)
from app.services.location import pincode_router

TURN = {
    "turn_id": "fixture-area", "transcript": "", "language_code": "en", "intent": "clarify",
    "assistant_reply": "Please confirm your work location.", "spoken_reply": "",
}
OFFICE = {
    "pincode": "518001", "locality": "Kurnool", "district": "Kurnool",
    "state": "Andhra Pradesh", "source": "postal_prefix_fallback", "gst_threshold_note": "",
}


@pytest.mark.parametrize("area", ["metro", "rural_aspirational", "unknown"])
def test_area_result_retains_closed_classification(area):
    turn = CoFounderTurnResponse(**TURN, resolved_area_type=area)
    office = CoFounderOfficeLocatorProposal(**OFFICE, area_type=area)
    assert turn.model_dump()["resolved_area_type"] == area
    assert office.model_dump()["area_type"] == area


def test_missing_output_is_unknown_and_input_area_remains_narrow():
    assert CoFounderTurnResponse(**TURN).resolved_area_type == "unknown"
    assert CoFounderOfficeLocatorProposal(**OFFICE).area_type == "unknown"
    assert CoFounderContextInput(area_type=None).area_type is None
    with pytest.raises(ValidationError):
        CoFounderContextInput(area_type="unknown")
    with pytest.raises(ValidationError):
        CoFounderTurnResponse(**TURN, resolved_area_type="urban")


@pytest.mark.asyncio
async def test_locator_unknown_kurnool_and_confirmed_metro_or_rural(monkeypatch):
    async def no_postal_service(_):
        return None

    monkeypatch.setattr(pincode_router, "_lookup_india_post", no_postal_service)
    unknown = await pincode_router.resolve_pincode_offices(
        pincode="518001", business_category="food", language_code="en",
    )
    assert unknown.area_type == unknown.area_classification == "unknown"
    assert unknown.candidate_only is True
    assert unknown.catchment_disambiguation_required is True
    for pin, expected in (("500020", "metro"), ("504293", "rural_aspirational")):
        known = await pincode_router.resolve_pincode_offices(pincode=pin, language_code="en")
        assert known.area_type == known.area_classification == expected
        assert known.candidate_only is False
