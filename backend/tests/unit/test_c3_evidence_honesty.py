"""Offline evidence controls. No actual DB, provider request, microphone or device."""

import hashlib
import importlib.util
import json
import re
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

import pytest

ROOT = Path(__file__).resolve().parents[3]


def _load(path):
    spec = importlib.util.spec_from_file_location(path.stem, path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_no_measurements_in_uncaptured_benchmark_and_voice_gate_matches():
    bench = json.loads((ROOT / "evals/telugu_benchmark_template.json").read_text(encoding="utf-8"))
    rows = bench["utterances"]
    by_id = {r["id"]: r for r in rows}
    assert len(rows) == len(by_id) and 40 <= len(rows) <= 60
    assert set(bench["evaluation_metrics"].values()) == {None}
    for row in rows:
        assert row["status"] == "pending_audio_capture"
        assert row["provider_results"] == {} and row["wer"] is None and row["latency_ms"] is None
        assert bool(row.get("operator_action")) != bool(row["reference_transcript_te_en"])
        assert row["expected_outcome"] and row["expected_entities"]
    source = (ROOT / "docs/blueprint-v3/VOICE_GATE.md").read_text(encoding="utf-8")
    gates = re.findall(r"^\| (V\d\d) / [^|]+? \| (.*?) \| (.*?) \|$", source, re.M)
    assert len(gates) == 12
    for code, prompt, expected in gates:
        row = by_id[code]
        assert (row.get("operator_action") or row["reference_transcript_te_en"]) == prompt
        assert row["expected_outcome"] == expected.replace("`", "")
    assert by_id["V11"]["reference_transcript_te_en"] is None
    assert by_id["V12"]["reference_transcript_te_en"] is None


def test_published_report_is_mock_only_and_refs_graded_input():
    text = (ROOT / "evals/arena_report.md").read_text(encoding="utf-8")
    data = (ROOT / "evals/tier1_codemixed_safety_dataset.json").read_bytes()
    assert hashlib.sha256(data).hexdigest() in text
    artifact = json.loads(text.split("```json\n", 1)[1].split("\n```", 1)[0])
    (row,) = artifact["arena_results"]
    assert (row["model_slot"], row["execution_mode"]) == ("mock", "mock_dry_run")
    cases = json.loads(data)["cases"]
    assert row["cases"] == len(cases)
    assert row["denominators"] == {
        "exact_match": len(cases),
        "draft_shape": len(cases),
        "negation": sum(
            c["category"] == "negation" or c["expected_status"] == "cancel" for c in cases
        ),
        "no_spurious_100": sum(bool(c.get("forbid_100_fabrication")) for c in cases),
        "readback_enum_check": sum(bool(c.get("check_script_purity")) for c in cases),
    }


async def test_no_pooled_modes_or_empty_score(monkeypatch):
    arena = _load(ROOT / "evals/run_model_arena.py")
    cases = json.loads((ROOT / "evals/tier1_codemixed_safety_dataset.json").read_bytes())["cases"]
    modes = iter(["mock", "synthetic_provider_response"])

    class Fake:
        async def generate_structured(self, **kwargs):
            return SimpleNamespace(
                model_version=next(modes), structured_payload={"status": "cancel", "drafts": []}
            )

    monkeypatch.setattr(arena, "get_llm_gateway", lambda **kwargs: Fake())
    with pytest.raises(ValueError, match="Mixed"):
        await arena.evaluate_model_slot("synthetic_test", cases[:2])
    with pytest.raises(ValueError, match="No cases"):
        await arena.evaluate_model_slot("synthetic_test", [])


async def test_private_qa_export_is_aggregate_nonoverwriting_and_outside_checkout(
    tmp_path, monkeypatch
):
    export = _load(ROOT / "backend/scripts/export_qa2_readiness_report.py")
    fake = dict(rules=11, chunks=0, resources=2, events=0, cost_estimate=None)
    calls = []

    async def fake_counts():
        calls.append(1)
        return fake

    monkeypatch.setattr(export, "_aggregate_counts", fake_counts)
    outside = tmp_path / "private.md"
    with pytest.raises(ValueError):
        await export.generate_report(ROOT / "evals/qa2_readiness_report.md")
    with pytest.raises(ValueError):
        await export.generate_report(Path("relative.md"))
    assert calls == []
    report = await export.generate_report(outside)
    assert "not measured" in report and "not field-verified" in report
    assert outside.read_text(encoding="utf-8") == report
    assert "0.15" not in report and "key presence" not in report
    if __import__("os").name == "posix":
        assert (outside.stat().st_mode & 0o077) == 0
    with pytest.raises(ValueError, match="new"):
        await export.generate_report(outside)
    assert len(calls) == 1
    assert "0.1500" in export._render({**fake, "events": 6, "cost_estimate": Decimal("0.1500")})


@pytest.mark.parametrize(
    ("profile", "host", "ok"),
    [
        ("test", "127.0.0.1", True),
        ("test", "[::1]", True),
        ("test", "localhost", True),
        ("development", "127.0.0.1", False),
        ("production", "localhost", False),
        ("test", "public.invalid", False),
        ("test", "localhost/db?sslmode=require", False),
    ],
)
def test_db_gate_before_engine_creation(profile, host, ok):
    export = _load(ROOT / "backend/scripts/export_qa2_readiness_report.py")
    url = f"postgresql+asyncpg://{host}/fixture"
    if ok:
        export._check_test_profile(profile, url)
    else:
        with pytest.raises(ValueError, match="disposable"):
            export._check_test_profile(profile, url)
