"""Free-text founder places must not establish a reviewed civil jurisdiction."""
from datetime import date
from uuid import uuid4

import pytest

from app.schemas.founder_planner import FounderStatementRecord
from app.services.cofounder.planner.grounding import build_grounding_packet
from app.services.cofounder.planner.store import PlannerCaseState

DAY = date(2026, 12, 29)


@pytest.mark.parametrize("locale", ["en", "te", "hi"])
@pytest.mark.parametrize("places", [
    [("work_place", "Hyderabad"), ("sell_place", "Telangana")],
    [("work_place", "Hyderabad, Telangana metro")],
    [("work_place", "Hyderabad district, Telangana")],
    [("sell_place", "Hyderabad district, Telangana")],
    [("work_place", "Kurnool, Andhra Pradesh")],
    [],
])
def test_founder_place_text_never_admits_district_guidance(locale, places):
    state = PlannerCaseState(
        owner_id=uuid4(), session_id="s-test", permission_epoch=1,
        case_id="plan-test", as_of=DAY.isoformat(), entry_mode="challenge_idea",
        business_category="retail_vending", locale=locale, stage="establish",
        status="active", revision=2, current_snapshot_id="snap-test",
        founder_statements=[
            FounderStatementRecord(fact_id=f"fact-{i}", field=field,
                                   value=value, reported_at_revision=2)
            for i, (field, value) in enumerate(places)
        ],
    )
    packet = build_grounding_packet(state, as_of=DAY)
    guidance = [v for v in packet.verified_evidence if v.source_kind == "reviewed_guidance"]
    assert {v.source_ref for v in guidance} == {"udyam_portal", "champions_support"}
    assert all(v.scope_note == "IN" for v in guidance)
    assert all(v.source_ref != "hyderabad_dic_contact" for v in packet.evidence_catalog)
    assert "hyderabad_dic_contact" not in str(packet.to_prompt_dict())
