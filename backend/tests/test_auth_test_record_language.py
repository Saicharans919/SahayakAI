"""Synthetic test label language gate, no live account or database."""

from datetime import date

from app.core.auth_test_records import _label, validate


def test_admits_ordinary_priority_language_test_labels():
    for text in ("Test Retail", "Test కుట్టు పని", "Test सिलाई", "Test బట్టలు 12", "Test ग्राहक"):
        assert _label(text)
        assert validate("case", {"label": text, "confirmed_facts": {"founder_skill": text}})
    assert validate(
        "order",
        {
            "customer_label": "Test Customer కుట్టు పని",
            "items": [{"name": "Test pack", "qty": 2, "unit": "pack"}],
            "total_amount_inr": "500.00",
            "scheduled_for": date.today().isoformat(),
            "operation_id": "op-12345678-1234-4123-8123-123456789abc",
            "business_category": "retail_vending",
            "unit_label": "pack",
            "status": "confirmed",
        },
    )


def test_holds_unbounded_non_test_contact_like_or_orphan_marks():
    for text in (
        "కుట్టు పని",
        "Test ",
        "Test https://example.invalid",
        "Test www.example",
        "Test 1234567890",
        "Test ౧౨౩౪౫౬౭",
        "Test १२३४५६७",
        "Test \u200d",
        "Test \nfoo",
        "Test \u0c3f",
        "Ｔest Retail",
        "Tеst Retail",
        "Test \u202eX",
        "Test x\u093f",
        "Test e\u0301",
        "Test १\u093f",
        "Test A\u0301",
        "Test " + ("a" * 73),
    ):
        assert not _label(text)
        assert not validate("case", {"label": text})
