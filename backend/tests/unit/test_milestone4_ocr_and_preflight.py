"""Milestone 4 backend tests: synthetic PNG OCR/PII redaction, /v1/qa/preflight, & eval harness."""

import base64
import importlib.util
import io
import json
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import httpx
import pytest
from httpx import AsyncClient
from PIL import Image, ImageDraw

from app.api.v1 import documents as docs_api
from app.core.config import Settings, get_settings
from app.models.founder import Consent
from app.models.support import Document
from app.services.gateways.arena import ModelSelection
from app.services.gateways.factory import get_vision_adapter
from app.services.gateways.interfaces import UntrustedDocumentExtraction

REPO_ROOT = Path(__file__).resolve().parents[3]


def _make_synthetic_bill_png(lines: list[str] | None = None) -> bytes:
    """Generate a lightweight valid PNG bill image fixture programmatically (no binary commit)."""
    img = Image.new("RGB", (480, 220), color=(255, 252, 245))
    draw = ImageDraw.Draw(img)
    text_lines = lines or [
        "SRI SAI TRADERS",
        "Phone: +91-98765-43210",
        "Total: Rs. 1,250.50",
        "Aadhaar: 1234-5678-9012",
    ]
    y = 20
    for line in text_lines:
        draw.text((20, y), line, fill=(20, 20, 20))
        y += 38
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    data = buf.getvalue()
    assert data.startswith(b"\x89PNG\r\n\x1a\n")
    return data


def test_indian_amount_regex_parses_multilingual_currency_symbols() -> None:
    samples = [
        ("Paid ₹650 today", "650"),
        ("Total Rs. 1,250.50 due", "1,250.50"),
        ("Amount INR 480", "480"),
        ("బిల్లు రూ. 320 చెల్లించారు", "320"),
        ("कुल रु. 750 दिया", "750"),
    ]
    for text, expected in samples:
        hits = docs_api._INDIAN_AMOUNT_RE.findall(text)
        assert hits == [expected], f"Expected {expected!r} from {text!r}, got {hits!r}"


@pytest.mark.asyncio
async def test_configured_vision_adapter_sends_real_png_bytes_and_handles_blur() -> None:
    png_bytes = _make_synthetic_bill_png()
    captured: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        captured.append(body)
        # First call legible, second call blurry
        if len(captured) == 1:
            payload = {
                "vendor_name": "Ramesh Mart",
                "detected_amounts_inr": ["1250.50"],
                "line_items": [{"item": "Rice", "amount_inr": "1250.50"}],
                "key_issues": [],
                "is_legible": True,
                "retry_hint": None,
                "plain_summary": "సరఫరాదారు బిల్లు ₹1,250.50.",
            }
        else:
            payload = {
                "detected_amounts_inr": [],
                "is_legible": False,
                "retry_hint": "फ़ोटो धुंधली है, कृपया रोशनी में दोबारा लें।",
                "plain_summary": "फ़ोटो स्पष्ट नहीं है।",
            }
        return httpx.Response(
            200,
            json={"candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}}]},
        )

    cfg = Settings(app_env="test", gemini_api_key="fake-test-key", vlm_model="gemini:gemini-2.5-flash")
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        vlm = get_vision_adapter(cfg, model_override="gemini:gemini-2.5-flash", http_client=client)
        res_ok = await vlm.extract_untrusted_document(
            doc_type="supplier_bill",
            redacted_text_or_caption="Synthetic PNG bill upload",
            image_bytes=png_bytes,
            mime_type="image/png",
            language_code="te",
        )
        res_blur = await vlm.extract_untrusted_document(
            doc_type="supplier_bill",
            redacted_text_or_caption="Blurry PNG bill upload",
            image_bytes=png_bytes,
            mime_type="image/png",
            language_code="hi",
        )

    # A08: Zero tool definitions & real PNG inlineData preserved verbatim
    assert "tools" not in captured[0]
    inline_parts = [p["inlineData"] for p in captured[0]["contents"][0]["parts"] if "inlineData" in p]
    assert len(inline_parts) == 1
    assert inline_parts[0]["mimeType"] == "image/png"
    assert base64.b64decode(inline_parts[0]["data"]) == png_bytes
    assert res_ok.is_legible is True
    assert res_ok.tool_calls_attempted == 0

    assert res_blur.is_legible is False
    assert res_blur.retry_hint and "फ़ोटो" in res_blur.retry_hint


@pytest.mark.asyncio
async def test_process_untrusted_document_redacts_all_pii_before_db_storage(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    png_bytes = _make_synthetic_bill_png()
    founder_id = uuid4()
    added_docs: list[Document] = []

    consent_row = Consent(
        founder_id=founder_id,
        purpose="document_processing",
        status="granted",
        policy_version="2025-11-13",
    )

    class _FakeScalarResult:
        def __init__(self, val: Any) -> None:
            self._val = val

        def scalar_one_or_none(self) -> Any:
            return self._val

    class _FakeSession:
        async def execute(self, *_args: Any, **_kwargs: Any) -> _FakeScalarResult:
            return _FakeScalarResult(consent_row)

        def add(self, obj: Any) -> None:
            if isinstance(obj, Document):
                obj.id = uuid4()
                added_docs.append(obj)

        async def flush(self) -> None:
            return None

    fake_session = _FakeSession()

    @asynccontextmanager
    async def _fake_rls(_fid: Any):
        yield fake_session

    class _FakeLiveVision:
        async def extract_untrusted_document(self, **_kwargs: Any) -> UntrustedDocumentExtraction:
            return UntrustedDocumentExtraction(
                doc_type="supplier_bill",
                provider="gemini:gemini-2.5-flash",
                tool_calls_attempted=0,
                is_legible=True,
                retry_hint="Call +91-98765-43210 if unclear",
                plain_telugu_summary="కాల్ 98765 43210 PAN ABCDE1234F A/C 98765432109876",
                extracted_fields={
                    "detected_amounts_inr": ["1250.50"],
                    "vendor_name": "Sai Traders +91-98765-43210",
                    "line_items": [
                        {
                            "item": "Aadhaar 1234-5678-9012 IFSC HDFC0000123",
                            "amount_inr": "1250.50",
                        }
                    ],
                    "key_issues": ["Account 98765432109876 exposed with PAN ABCDE1234F"],
                    "plain_english_summary": "Bill Rs. 1,250.50 phone +91-98765-43210",
                    "plain_hindi_summary": "बिल रु. 1,250.50 आधार 1234-5678-9012",
                },
            )

    monkeypatch.setattr(docs_api, "founder_rls_transaction", _fake_rls)
    monkeypatch.setattr(
        docs_api,
        "get_active_business_profile_in_tx",
        AsyncMock(return_value=("food", "make_to_order", "meal", "Tiffin", 4)),
    )
    monkeypatch.setattr(docs_api, "get_vision_adapter", MagicMock(return_value=_FakeLiveVision()))

    models = ModelSelection(
        asr_model="mock",
        llm_model="mock",
        tts_model="mock",
        vlm_model="gemini:gemini-2.5-flash",
    )
    resp = await docs_api._process_untrusted_document(
        doc_type="supplier_bill",
        raw_text="Uploaded supplier_bill bill.png (+91-98765-43210)",
        business_category="food",
        founder_id=founder_id,
        models=models,
        image_bytes=png_bytes,
        mime_type="image/png",
        language_code="en",
    )

    assert len(added_docs) == 1
    persisted = json.dumps(added_docs[0].extracted_json, ensure_ascii=False)
    response_dump = resp.model_dump_json()

    forbidden_pii = (
        "+91-98765-43210",
        "98765 43210",
        "1234-5678-9012",
        "ABCDE1234F",
        "HDFC0000123",
        "98765432109876",
    )
    for token in forbidden_pii:
        assert token not in persisted, f"Raw PII leaked to DB JSON: {token}"
        assert token not in response_dump, f"Raw PII leaked to API response: {token}"

    counts = added_docs[0].redaction_summary
    assert counts.get("phone", 0) >= 1
    assert counts.get("aadhaar", 0) >= 1
    assert counts.get("pan", 0) >= 1
    assert counts.get("ifsc", 0) >= 1
    assert counts.get("bank_account", 0) >= 1
    assert added_docs[0].extracted_json["detected_amounts_inr"] == ["1250.50"]


@pytest.mark.asyncio
async def test_qa_preflight_endpoint_never_leaks_key_and_blocks_prod(
    api_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.api.v1 import qa

    actual_evaluate = qa.evaluate_policy_rule
    probes = []

    def record_smoke(rule, facts, **kwargs):
        assert rule.rule_code == "QA_SOURCE_HOLD_FIXTURE"
        assert kwargs.get("require_verified_provenance", True) is True
        probes.append(rule.rule_code)
        return actual_evaluate(rule, facts, **kwargs)

    monkeypatch.setattr(qa, "evaluate_policy_rule", record_smoke)
    secret_val = "super-secret-do-not-leak-999"
    monkeypatch.setenv("GEMINI_API_KEY", secret_val)
    monkeypatch.setenv("APP_ENV", "test")
    get_settings.cache_clear()
    try:
        resp = await api_client.get("/v1/qa/preflight")
        assert resp.status_code == 200
        assert secret_val not in resp.text

        body = resp.json()
        by_key = {c["key"]: c for c in body["checks"]}
        assert set(by_key.keys()) == {"database", "gemini_models", "policy_corpus", "tts_cache"}
        assert by_key["gemini_models"]["meta"]["gemini_key_present"] is True
        policy = by_key["policy_corpus"]
        assert policy["ok"] is False
        assert policy["meta"] == {"rule_count": 11, "verified_rule_count": 0, "held_rule_count": 11,
                                  "synthetic_evaluator_ok": True, "legal_authority_assessed": False}
        assert "0/11" in policy["detail"] and "Fictional" in policy["detail"]
        assert probes == ["QA_SOURCE_HOLD_FIXTURE"]
        assert "₹" not in str(policy) and "SVANidhi" not in str(policy)
        assert body["overall_ok"] is False
        assert by_key["tts_cache"]["ok"] is True

        monkeypatch.setenv("APP_ENV", "production")
        get_settings.cache_clear()
        prod_resp = await api_client.get("/v1/qa/preflight")
        assert prod_resp.status_code == 403
    finally:
        get_settings.cache_clear()


@pytest.mark.asyncio
async def test_real_eval_harness_rejects_error_stubs_and_passes_tier1_safety() -> None:
    arena_path = REPO_ROOT / "evals" / "run_model_arena.py"
    spec = importlib.util.spec_from_file_location("run_model_arena", arena_path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    sys.modules["run_model_arena"] = mod
    spec.loader.exec_module(mod)

    assert mod._validate_draft_schema({"parse_error": True}) is False
    assert mod._validate_draft_schema({"note": "mock_structured_output"}) is False
    assert mod._validate_draft_schema({"status": "cancel", "drafts": [{"action_type": "expense", "amount_inr": "100.00"}]}) is False
    assert mod._validate_draft_schema({"status": "drafted", "drafts": []}) is False
    assert mod._validate_draft_schema({"status": "drafted", "drafts": [{"action_type": "expense", "amount_inr": "350.00"}]}) is True

    dataset = REPO_ROOT / "evals" / "tier1_codemixed_safety_dataset.json"
    results = await mod.run_shootout(["mock"], dataset)
    assert len(results) == 1
    row = results[0]
    assert row["execution_mode"] == "mock_dry_run"
    assert row["cases"] == 28
    assert row["negation_safety_pct"] == 100.0
    assert row["zero_100_fabrication_pct"] == 100.0
    assert row["script_purity_pct"] == 100.0
    assert row["valid_json_rate_pct"] == 100.0
    assert row["exact_match_pct"] == 100.0
