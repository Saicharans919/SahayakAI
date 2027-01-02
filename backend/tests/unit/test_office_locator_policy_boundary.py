"""PIN routing exposes directions, not inferred tax brackets, waived fees or intake."""
import json

import pytest

from app.services.location import pincode_router as router

PUBLIC_CONTACTS = {
    "500020": ("RTC Cross Roads, Musheerabad Main Rd, Zamistanpur, Hyderabad – 500020", "040-29564228"),
    "500037": ("Beside SISI Complex, Narsapur X Road, Balanagar, Hyderabad – 500037", "040-23159799"),
    "500081": ("Room S-31, Integrated District Office Complex, Kongara Kalan, Rangareddy", "040-29550492"),
    "500060": ("Room S-31, Integrated District Office Complex, Kongara Kalan, Rangareddy", "040-29550492"),
}

MARKER = {"en": "official GST", "te": "అధికారిక జీఎస్‌టీ", "hi": "आधिकारिक जीएसटी"}


@pytest.mark.parametrize("lang", ["en", "te", "hi"])
@pytest.mark.parametrize(("pin", "category", "postal"), [
    ("500020", "retail_vending", None), ("504293", "custom", None),
    ("518001", "retail_vending", {"locality": "Kurnool", "district": "Kurnool", "state": "Andhra Pradesh"}),
    ("518001", "tailoring", None),
])
async def test_locator_api_only_refers_for_registration_and_costs(api_client, monkeypatch, lang, pin, category, postal):
    async def fake_lookup(_):
        return postal

    monkeypatch.setattr(router, "_lookup_india_post", fake_lookup)
    res = await api_client.post("/v1/cofounder/turn", json={
        "message": f"Where is the DIC office for {pin}?", "language_code": lang,
        "founder_context": {"business_category": category},
    })
    assert res.status_code == 200
    body = res.json()
    assert body["intent"] == "locate_office"
    prop = body["proposal"]
    assert prop["can_approve"] is False
    loc = prop["office_locator"]
    assert loc["pincode"] == pin
    note = loc["gst_threshold_note"]
    assert prop["summary"] == note and MARKER[lang] in note
    assert not any(ch.isdigit() for ch in note) and "₹" not in note
    assert any(x["url"] == "https://gstcouncil.gov.in/node/4096" for x in loc["official_portals"])
    assert any(x["url"] == "https://udyamregistration.gov.in/" for x in loc["official_portals"])
    rendered = json.dumps([note, loc["official_portals"], loc["counter_script"],
                           [x["purpose_match"] for x in loc["offices"]]], ensure_ascii=False).casefold()
    assert all(term not in rendered for term in ("free ", "मुफ़्त", "मुफ्त", "ఉచిత", "₹"))
    if pin == "518001":
        assert loc["source"] == ("india_post_api" if postal else "postal_prefix_fallback")
        assert loc["candidate_only"] and loc["catchment_disambiguation_required"]
    if pin == "504293":
        assert any(o["office_type"] == "rseti" for o in loc["offices"])


@pytest.mark.parametrize("pin", PUBLIC_CONTACTS)
async def test_preserves_approved_public_office_contacts_and_map(pin):
    loc = await router.resolve_pincode_offices(pincode=pin, language_code="en")
    offices = {o.office_type: o for o in loc.offices}
    address, phone = PUBLIC_CONTACTS[pin]
    assert offices["dic"].address == address and offices["lead_bank"].phone == phone
    assert offices["dic"].google_maps_url.startswith("https://")
    assert not loc.candidate_only


@pytest.mark.parametrize("pin", ["110001", "400001", "504293", "271831", "823001", "999999"])
async def test_keeps_unknown_phones_unknown_and_search_available(pin, monkeypatch):
    async def offline(_):
        return None

    monkeypatch.setattr(router, "_lookup_india_post", offline)
    loc = await router.resolve_pincode_offices(pincode=pin, language_code="en")
    assert all(not o.phone and o.google_maps_url.startswith("https://") for o in loc.offices)


@pytest.mark.parametrize("lang", ["en", "te", "hi"])
async def test_kurnool_offline_pin_is_candidate_only_with_official_city_and_district_sources(monkeypatch, lang):
    async def offline(_):
        return None

    monkeypatch.setattr(router, "_lookup_india_post", offline)
    loc = await router.resolve_pincode_offices(pincode="518001", language_code=lang)
    assert loc.source == "postal_prefix_fallback"
    assert loc.candidate_only and loc.area_classification == "unknown"
    assert loc.catchment_disambiguation_required
    assert loc.jurisdiction_warning_code == "KURNOOL_CITY_MANDAL_BOUNDARY"
    offices = {o.office_type: o for o in loc.offices}
    assert offices["dic"].portal_url == "https://kurnool.ap.gov.in/industries/"
    assert offices["municipal"].portal_url == "https://kurnool.cdma.ap.gov.in/ulbprofile/kurnool/services/"
    assert all(not o.phone and o.google_maps_url.startswith("https://") for o in loc.offices)
    assert "518001" not in router.CURATED_PINCODES
