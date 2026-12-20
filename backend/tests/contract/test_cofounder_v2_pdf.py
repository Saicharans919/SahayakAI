"""Offline one-page packet tests. Data and identifiers are synthetic."""

import re
import zlib

import pytest


def inflated_streams(data):
    streams = []
    for match in re.finditer(rb"\bstream\r?\n(.*?)\r?\nendstream", data, re.S):
        raw = match[1]
        try:
            raw = zlib.decompress(raw)
        except zlib.error:
            pass
        streams.append(raw)
    return streams


@pytest.mark.parametrize(
    ("lang", "doc_type", "mode"),
    [
        ("te", "loan_project_note", "explicit"),
        ("hi", "registration_prep_kit", "explicit"),
        ("en", "loan_project_note", "sparse"),
        ("en", "registration_prep_kit", "uncurated"),
        ("te", "loan_project_note", "fallback"),
    ],
)
async def test_one_page_packet_protects_budget_privacy_and_discloses_shaping(
    api_client, monkeypatch, lang, doc_type, mode
):
    from app.services.docs import action_packet_pdf as docs
    from app.services.docs import packet_layout as layout

    if mode == "fallback":
        monkeypatch.setattr(layout, "_font_for", lambda _: None)
    face = layout._font_for(lang)
    if mode == "uncurated":

        def no_lookup(*args, **kwargs):
            pytest.fail("Uncurated PIN must not make a live request to render a PDF")

        monkeypatch.setattr(docs, "resolve_pincode_offices", no_lookup)
    pan = "ZZZPZ" + str(9000 + 123) + "Z"
    other = "1379" + "2468" + "0246"
    payload = {
        "doc_type": doc_type,
        "language_code": lang,
        "business_title": "Tuition " + pan,
        "business_category": "tuition",
        "business_key": "home_tuition",
        "founder_name": other,
        "counter_script": "Reference " + pan,
        "pincode": "765432" if mode == "uncurated" else "504293",
    }
    if mode != "sparse":
        payload.update(
            startup_budget_inr="15000",
            safe_reserve_inr="6000",
            total_savings_inr="10000",
            selling_price_per_unit_inr="12.50",
            unit_cost_inr="0.50",
            units_per_day=20,
        )
    r = await api_client.post("/v1/cofounder/document-pdf", json=payload)
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf"
    assert r.headers["cache-control"] == "no-store"
    assert r.headers["content-disposition"].endswith(f'{doc_type}_{payload["pincode"]}.pdf"')
    pdf = r.content
    assert pdf.startswith(b"%PDF-") and len(re.findall(rb"/Type\s*/Page\b", pdf)) == 1
    box = re.search(rb"/MediaBox\s*\[\s*0(?:\.0+)?\s+0(?:\.0+)?\s+([\d.]+)\s+([\d.]+)", pdf)
    assert box and abs(float(box[1]) - 595.28) < 1 and abs(float(box[2]) - 841.89) < 1
    streams = inflated_streams(pdf)
    content = b"\n".join([pdf, *streams])
    assert (
        docs.PLACEHOLDER.encode() in content
        and pan.encode() not in content
        and other.encode() not in content
    )
    assert b"foscos" not in content.lower() and b"fssai" not in content.lower()
    if mode == "sparse":
        assert (
            b"Not calculated" in content
            and b"4,000.00" not in content
            and b"6,000.00" not in content
        )
    else:
        assert all(
            f"Rs. {s}".encode() in content for s in ("4,000.00", "6,000.00", "12.50", "0.50")
        )
        assert b"Rs. 15,000.00" not in content
    if mode == "uncurated":
        assert b"not verified" in content
    if face:
        assert b"/FontFile2" in pdf and b"/ToUnicode" in pdf
        # The embedded Unicode map must include a character from the requested script.
        cmap = next(x for x in streams if b"begincmap" in x and b"beginbfchar" in x)
        code_map = re.findall(rb"<[0-9A-Fa-f]+>\s*<([0-9A-Fa-f]{4,})>", cmap)
        lo, hi = (0x0C00, 0x0C7F) if lang == "te" else (0x0900, 0x097F)
        assert any(
            any(lo <= int(c[j : j + 4], 16) <= hi for j in range(0, len(c) - 3, 4))
            for c in code_map
        )
    elif lang in {"hi", "te"}:
        assert b"English print copy" in content and b"/FontFile2" not in pdf
