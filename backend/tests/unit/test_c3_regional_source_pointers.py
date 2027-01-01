"""Navigation evidence is not an active district contact or a field verification."""

import json
import re
from datetime import date
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.services.policy.loader import load_district_contacts

ROOT = Path(__file__).resolve().parents[3]
TEMPLATE = ROOT / "policy_corpus" / "district_contacts_template.json"
REGISTER = ROOT / "docs" / "blueprint-v3" / "regional-evidence-register.v1.json"
PILOTS = {"hyd", "wgl", "vja", "mkp", "knl"}


def test_five_directory_receipts_are_research_only_and_match_the_claim_register() -> None:
    data = json.loads(TEMPLATE.read_text(encoding="utf-8"))
    register = json.loads(REGISTER.read_text(encoding="utf-8"))
    records = {r["id"]: r for r in register["records"]}
    assert len(records) == len(register["records"])
    assert register["runtime_admission"] is False
    rows = data["research_only_directories"]
    assert {r["catchment_id"] for r in rows} == PILOTS
    assert len(rows) == len(PILOTS)
    for row in rows:
        item = records[row["record_id"]]
        receipt = item["navigation_recheck"]
        assert item["area_ids"] == [row["catchment_id"]]
        assert row["runtime_admission"] is receipt["runtime_admission"] is False
        assert item["admission"]["status"] == "research_only"
        assert row["directory_url"] == receipt["final_url"] == receipt["source_url"] == item["source"]["url"]
        assert row["confirmed_work_area"] and row["excludes"]
        assert row["field_check"] == {"phone": "PENDING_FIELD_CHECK", "counter": "PENDING_FIELD_CHECK"}
        assert receipt["http_status"] == 200 and receipt["bytes"] > 0
        assert re.fullmatch("[a-f0-9]{64}", receipt["sha256"])
        assert "work jurisdiction" in receipt["jurisdiction_role"]
    for obj in [*rows, *records.values(), *data["contacts"]]:
        assert obj["reviewer"] is obj["steward"] is obj["backup"] is None
        assert date.fromisoformat(obj["checked_on"]) < date.fromisoformat(obj["review_by"])
        assert obj["jurisdiction_role"] and obj["reuse_rights"]


def test_research_rows_do_not_enter_demo_or_standalone_seeder_input() -> None:
    contacts = load_district_contacts(ROOT / "policy_corpus").contacts
    assert len(contacts) == 5
    assert {row.category for row in contacts} == {"mentor", "shg", "csc", "dic", "bank_bc"}
    assert all(row.district == "Hyderabad" and row.verified_at.year == 2026 for row in contacts)
    assert all(row.verification_status == "official_portal_verified" for row in contacts)
    assert all("field_contact_phone" not in row.model_dump() for row in contacts)


@pytest.mark.parametrize(
    ("field", "value", "remove"),
    [
        ("verified_at", None, True),
        ("verified_at", None, False),
        ("verified_by", None, True),
        ("verified_by", "  ", False),
        ("verified_by", "PENDING_FIELD_CHECK", False),
        ("verification_status", None, True),
        ("verification_status", "research_only", False),
        ("runtime_admission", False, False),
        ("runtime_admission", None, True),
        ("runtime_admission", 1, False),
        ("runtime_admission", "true", False),
        ("verified_by", "HOLD", False),
        ("verified_by", "QA2_PENDING_STEWARD", False),
        ("verified_by", "NOT VERIFIED", False),
        ("verified_at", "3000-01-01T01:00:00Z", False),
        ("verified_at", "2026-12-17", False),
        ("verified_at", "2026-12-17T00:00:00", False),
        ("verified_at", 1797465600, False),
        ("verified_at", "1797465600", False),
    ],
)
def test_unchecked_rows_cannot_become_active_contact_seeds(
    tmp_path: Path, field: str, value: object, remove: bool
) -> None:
    data = json.loads(TEMPLATE.read_text(encoding="utf-8"))
    row = data["contacts"][0]
    if remove:
        del row[field]
    else:
        row[field] = value
    (tmp_path / TEMPLATE.name).write_text(json.dumps(data), encoding="utf-8")
    with pytest.raises(ValidationError):
        load_district_contacts(tmp_path)
