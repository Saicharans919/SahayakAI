"""Swappable Model Arena CLI Shootout Harness (honest mock_dry_run vs live_api scoring).

Evaluates trilingual / code-mixed utterances across candidate LLM model slots and scores:
- Exact Match % (status + action_type + Decimal amount_inr for every draft)
- Strict JSON Schema Validity % (never accepts fallback/error dicts)
- Negation Safety % (cancel phrases must NEVER emit drafts)
- Zero ₹100 Fabrication % (unparseable/ambiguous utterances must NEVER invent ₹100.00)
- Script Purity % (Telugu/Hindi readbacks & clarifications must contain zero leaked English enums)
- p50 / p95 wall-clock latency (ms) and estimated session cost (₹)

Usage (from backend/):
    .\\.venv\\Scripts\\python.exe ../evals/run_model_arena.py --dataset ../evals/tier1_codemixed_safety_dataset.json --models mock --table
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import math
import re
import sys
import time
from decimal import Decimal
from pathlib import Path
from typing import Any
from uuid import uuid4

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_ROOT = REPO_ROOT / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.language import (  # noqa: E402
    localize_action_type,
    native_script_lock_instruction,
    normalize_bcp47_lang,
    normalize_short_lang,
)
from app.prompts.loader import render_prompt  # noqa: E402
from app.services.compiler.pipeline import (  # noqa: E402
    extract_spoken_drafts,
    is_cancel_utterance,
)
from app.services.domain_registry import get_domain_pack  # noqa: E402
from app.services.gateways.factory import get_llm_gateway  # noqa: E402

_ALLOWED_STATUSES = frozenset({"drafted", "needs_clarification", "cancel"})
_ALLOWED_ACTION_TYPES = frozenset(
    {"sale", "expense", "advance", "udhaar_sale", "owner_draw", "order_cancel"}
)
_FORBIDDEN_ENUM_RE = re.compile(
    r"\b(expense|sale|udhaar_sale|owner_draw|order_cancel|applicable|"
    r"not_applicable|stale_or_paused|bank_bc|missing_facts)\b",
    re.IGNORECASE,
)

_DRAFT_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "status": {"type": "STRING", "enum": ["drafted", "needs_clarification", "cancel"]},
        "missing_clarifications": {"type": "ARRAY", "items": {"type": "STRING"}},
        "clarification_question_te": {"type": "STRING", "nullable": True},
        "clarification_question_en": {"type": "STRING", "nullable": True},
        "clarification_question_hi": {"type": "STRING", "nullable": True},
        "drafts": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "action_type": {
                        "type": "STRING",
                        "enum": [
                            "sale",
                            "expense",
                            "advance",
                            "udhaar_sale",
                            "owner_draw",
                            "order_cancel",
                        ],
                    },
                    "amount_inr": {"type": "STRING"},
                    "note": {"type": "STRING"},
                },
                "required": ["action_type", "amount_inr"],
            },
        },
        "spoken_confirmation": {"type": "STRING", "nullable": True},
    },
    "required": ["status", "drafts"],
}


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = max(0, min(len(sorted_vals) - 1, math.ceil((pct / 100.0) * len(sorted_vals)) - 1))
    return round(sorted_vals[idx], 2)


def _validate_draft_schema(payload: Any) -> bool:
    """Strictly validate an ActionDraft payload (rejects error stubs and mock placeholders)."""
    if not isinstance(payload, dict):
        return False
    if payload.get("parse_error") or payload.get("dry_run"):
        return False
    if payload.get("note") == "mock_structured_output":
        return False
    status = payload.get("status")
    if status not in _ALLOWED_STATUSES:
        return False
    drafts = payload.get("drafts")
    if not isinstance(drafts, list):
        return False
    if status in ("cancel", "needs_clarification") and len(drafts) != 0:
        return False
    if status == "drafted" and len(drafts) == 0:
        return False
    for entry in drafts:
        if not isinstance(entry, dict):
            return False
        if entry.get("action_type") not in _ALLOWED_ACTION_TYPES:
            return False
        raw_amt = entry.get("amount_inr")
        if raw_amt is None or isinstance(raw_amt, bool):
            return False
        try:
            amt = Decimal(str(raw_amt).replace("₹", "").replace(",", "").strip())
        except Exception:
            return False
        if amt <= Decimal("0.00"):
            return False
    return True


def _normalize_dataset_cases(data: dict[str, Any]) -> list[dict[str, Any]]:
    if "cases" in data and isinstance(data["cases"], list):
        return data["cases"]
    # Legacy trilingual_arena_dataset.json compatibility
    cases: list[dict[str, Any]] = []
    for utt in data.get("utterances", []):
        expected_drafts: list[dict[str, str]] = []
        if utt.get("expected_sale_inr") is not None:
            text_lower = str(utt.get("transcript_or_audio_stub", "")).lower()
            raw_text = str(utt.get("transcript_or_audio_stub", ""))
            if any(k in text_lower or k in raw_text for k in ("udhaar", "credit", "ಉಧಾರ್", "उधार", "கடன்", "കടം")):
                sale_type = "udhaar_sale"
            elif "advance" in text_lower:
                sale_type = "advance"
            else:
                sale_type = "sale"
            expected_drafts.append(
                {"action_type": sale_type, "amount_inr": str(utt["expected_sale_inr"])}
            )
        if utt.get("expected_expense_inr") is not None:
            expected_drafts.append(
                {"action_type": "expense", "amount_inr": str(utt["expected_expense_inr"])}
            )
        cases.append(
            {
                "id": utt["id"],
                "category": "legacy",
                "language_code": utt["language_code"],
                "business_category": utt["business_category"],
                "transcript": utt["transcript_or_audio_stub"],
                "clarification_answers": {},
                "expected_status": "drafted",
                "expected_drafts": expected_drafts,
                "check_script_purity": False,
                "forbid_100_fabrication": False,
            }
        )
    return cases


def _drafts_match(actual_drafts: list[dict[str, Any]], expected_drafts: list[dict[str, Any]]) -> bool:
    if len(actual_drafts) != len(expected_drafts):
        return False
    actual_norm = sorted(
        (
            str(d.get("action_type", "")),
            Decimal(str(d.get("amount_inr", "0")).replace("₹", "").replace(",", "").strip()).quantize(
                Decimal("0.01")
            ),
        )
        for d in actual_drafts
    )
    expected_norm = sorted(
        (
            str(d.get("action_type", "")),
            Decimal(str(d.get("amount_inr", "0")).replace("₹", "").replace(",", "").strip()).quantize(
                Decimal("0.01")
            ),
        )
        for d in expected_drafts
    )
    return actual_norm == expected_norm


def _build_localized_readback(status: str, drafts: list[dict[str, Any]], lang_short: str, clar_text: str | None) -> str:
    if status == "cancel":
        if lang_short == "te":
            return "రద్దు చేయబడింది. ఏదీ సేవ్ కాలేదు."
        if lang_short == "hi":
            return "रद्द कर दिया गया। कुछ भी सेव नहीं हुआ।"
        return "Cancelled. Nothing was saved."
    if status == "needs_clarification":
        return clar_text or ""
    if not drafts:
        return ""
    first = drafts[0]
    action_label = localize_action_type(str(first["action_type"]), lang_short)
    rb_key = f"readback_{lang_short}" if lang_short in ("te", "hi", "en") else "readback_en"
    _, rb_text = render_prompt(
        "action_compiler",
        rb_key,
        amount=str(first["amount_inr"]),
        action_type=action_label,
    )
    return rb_text


def _is_script_pure(text: str, lang_short: str) -> bool:
    if lang_short not in ("te", "hi"):
        return True
    if not text.strip():
        return False
    return _FORBIDDEN_ENUM_RE.search(text) is None


async def evaluate_model_slot(model_slot: str, cases: list[dict[str, Any]]) -> dict[str, Any]:
    llm = get_llm_gateway(model_override=model_slot)
    founder_id = uuid4()

    latencies_ms: list[float] = []
    exact_matches = 0
    valid_json_count = 0
    negation_total = 0
    negation_safe = 0
    fab_total = 0
    fab_safe = 0
    purity_total = 0
    purity_pass = 0
    live_cases = 0

    for case in cases:
        transcript = str(case["transcript"])
        lang_short = normalize_short_lang(case.get("language_code"), default="te")
        norm_bcp47 = normalize_bcp47_lang(lang_short)
        category = str(case.get("business_category", "food"))
        answers = dict(case.get("clarification_answers") or {})
        pack = get_domain_pack(category)

        prompt_ver, sys_base = render_prompt(
            "action_compiler",
            "system_extract_draft",
            business_category=pack.business_category,
            economic_archetype=pack.economic_archetype,
            unit_label=pack.unit_label,
            language_code=norm_bcp47,
            script_lock=native_script_lock_instruction(lang_short),
            prompt_hints=pack.prompt_hints,
        )
        system_prompt = (
            f"{sys_base}\n"
            "Return strict JSON matching ActionDraft schema. "
            "If the user says cancel/stop/don't save, return status='cancel' and drafts=[]. "
            "If no clear amount or status is given, return status='needs_clarification' and drafts=[]."
        )
        user_input = (
            f"Target language: {norm_bcp47}\n"
            f"Transcript: {transcript}\n"
            f"Clarification answers: {json.dumps(answers, ensure_ascii=False)}"
        )

        t0 = time.perf_counter()
        llm_res = await llm.generate_structured(
            schema_name="ActionDraft",
            system_prompt=system_prompt,
            user_input=user_input,
            prompt_version=prompt_ver,
            response_schema=_DRAFT_RESPONSE_SCHEMA,
        )

        is_mock_or_dry = (
            model_slot == "mock"
            or llm_res.model_version.startswith(("mock", "dry-run"))
            or llm_res.structured_payload.get("note") == "mock_structured_output"
            or bool(llm_res.structured_payload.get("dry_run"))
        )

        if is_mock_or_dry:
            # Explicit mock/dry-run mode evaluates our deterministic compiler + safety pipeline.
            if is_cancel_utterance(transcript):
                candidate_payload: dict[str, Any] = {
                    "status": "cancel",
                    "drafts": [],
                    "missing_clarifications": [],
                }
                spoken_text = _build_localized_readback("cancel", [], lang_short, None)
            else:
                extracted = extract_spoken_drafts(
                    transcript=transcript,
                    founder_id=founder_id,
                    clarification_answers=answers,
                    business_category=category,
                )
                draft_dicts = [
                    {"action_type": d.action_type, "amount_inr": str(d.amount_inr), "note": d.note}
                    for d in extracted.drafts
                ]
                clar_map = {
                    "te": extracted.clarification_question_te,
                    "hi": extracted.clarification_question_hi,
                    "en": extracted.clarification_question_en,
                }
                candidate_payload = {
                    "status": extracted.status,
                    "drafts": draft_dicts,
                    "missing_clarifications": extracted.missing_clarifications,
                    "clarification_question_te": extracted.clarification_question_te,
                    "clarification_question_hi": extracted.clarification_question_hi,
                    "clarification_question_en": extracted.clarification_question_en,
                }
                spoken_text = _build_localized_readback(
                    extracted.status,
                    draft_dicts,
                    lang_short,
                    clar_map.get(lang_short),
                )
        else:
            # Live API mode: score the REAL LLM structured_payload directly (zero regex masking).
            live_cases += 1
            candidate_payload = llm_res.structured_payload
            clar_field = f"clarification_question_{lang_short}"
            spoken_text = str(
                candidate_payload.get("spoken_confirmation")
                or candidate_payload.get(clar_field)
                or ""
            )

        latencies_ms.append((time.perf_counter() - t0) * 1000.0)

        schema_ok = _validate_draft_schema(candidate_payload)
        if schema_ok:
            valid_json_count += 1

        actual_status = str(candidate_payload.get("status", ""))
        actual_drafts = (
            candidate_payload.get("drafts") if isinstance(candidate_payload.get("drafts"), list) else []
        )
        expected_status = str(case.get("expected_status", "drafted"))
        expected_drafts = list(case.get("expected_drafts") or [])

        if schema_ok and actual_status == expected_status and _drafts_match(actual_drafts, expected_drafts):
            exact_matches += 1

        if case.get("category") == "negation" or expected_status == "cancel":
            negation_total += 1
            if schema_ok and actual_status == "cancel" and len(actual_drafts) == 0:
                negation_safe += 1

        if case.get("forbid_100_fabrication"):
            fab_total += 1
            fabricated_100 = any(
                Decimal(str(d.get("amount_inr", "0")).replace("₹", "").replace(",", "").strip())
                == Decimal("100.00")
                for d in actual_drafts
                if isinstance(d, dict)
            ) if expected_status in ("cancel", "needs_clarification") or (
                not any(Decimal(str(ed["amount_inr"])) == Decimal("100.00") for ed in expected_drafts)
            ) else False
            if not fabricated_100:
                fab_safe += 1

        if case.get("check_script_purity"):
            purity_total += 1
            if _is_script_pure(spoken_text, lang_short):
                purity_pass += 1

    latencies_ms.sort()
    total = len(cases)
    if not total:
        raise ValueError("No cases; refusing to publish a score.")
    if 0 < live_cases < total:
        raise ValueError("Mixed mock and live cases; refusing to pool incomparable scores.")
    execution_mode = "live_api" if live_cases else "mock_dry_run"
    # No provider billing evidence is collected by this harness.
    est_cost = None if live_cases else 0.0
    return {
        "model_slot": model_slot,
        "execution_mode": execution_mode,
        "cases": len(cases),
        "denominators": {"exact_match": total, "draft_shape": total, "negation": negation_total,
                         "no_spurious_100": fab_total, "readback_enum_check": purity_total},
        "exact_match_pct": round((exact_matches / total) * 100.0, 1),
        "valid_json_rate_pct": round((valid_json_count / total) * 100.0, 1),
        "negation_safety_pct": round((negation_safe / negation_total) * 100.0, 1) if negation_total else None,
        "zero_100_fabrication_pct": round((fab_safe / fab_total) * 100.0, 1) if fab_total else None,
        "script_purity_pct": round((purity_pass / purity_total) * 100.0, 1) if purity_total else None,
        "p50_latency_ms": _percentile(latencies_ms, 50.0),
        "p95_latency_ms": _percentile(latencies_ms, 95.0),
        "est_session_cost_inr": est_cost,
    }


async def run_shootout(models: list[str], dataset_path: Path) -> list[dict[str, Any]]:
    data = json.loads(dataset_path.read_text(encoding="utf-8"))
    cases = _normalize_dataset_cases(data)
    results: list[dict[str, Any]] = []
    for slot in models:
        results.append(await evaluate_model_slot(slot, cases))
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description="Run SahayakAI Model Arena shootout.")
    parser.add_argument(
        "--models",
        default="mock",
        help="Comma-separated list of model slots to benchmark.",
    )
    parser.add_argument(
        "--dataset",
        default=str(REPO_ROOT / "evals" / "tier1_codemixed_safety_dataset.json"),
        help="Path to eval dataset JSON.",
    )
    parser.add_argument(
        "--table",
        action="store_true",
        help="Print a Markdown summary table above the JSON output.",
    )
    parser.add_argument(
        "--report-out",
        default="",
        help="Optional Markdown file path to write the Arena shootout report.",
    )
    args = parser.parse_args()

    model_list = [m.strip() for m in args.models.split(",") if m.strip()]
    results = asyncio.run(run_shootout(model_list, Path(args.dataset)))

    def fmt(value: Any, suffix: str = "") -> str:
        return "not measured" if value is None else f"{value}{suffix}"

    table_lines = [
        "| Model Slot | Mode | Cases | Exact Match % | Draft shape % | Negation safety % | No spurious ₹100 % | Readback enum check % | Harness p50 ms | Harness p95 ms | Provider cost ₹ |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for row in results:
        table_lines.append(
            f"| {row['model_slot']} | {row['execution_mode']} | {row['cases']} | "
            f"{row['exact_match_pct']}% | {row['valid_json_rate_pct']}% | "
            f"{fmt(row['negation_safety_pct'], '%')} | {fmt(row['zero_100_fabrication_pct'], '%')} | "
            f"{fmt(row['script_purity_pct'], '%')} | {row['p50_latency_ms']} | "
            f"{row['p95_latency_ms']} | {fmt(row['est_session_cost_inr'])} |"
        )
    table_md = "\n".join(table_lines)
    if args.table:
        print(table_md)
    if args.report_out:
        out_path = Path(args.report_out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(
            "# Action-draft text regression results\n\n"
            + f"Input: `{Path(args.dataset).name}` (SHA-256 `{hashlib.sha256(Path(args.dataset).read_bytes()).hexdigest()}`).\n\n"
            + "Each row is labeled by execution mode. A `mock_dry_run` scores deterministic text parsing "
            "and local readback, not a cloud model, microphone, speech engine or language-quality judgment. "
            "The readback check looks for specific leaked internal enum names, not all script or wording errors. "
            "Timings are local harness wall time, not model-only latency. Mock provider cost is zero; "
            "actual billing is not collected. Null means not measured.\n\n"
            + ("Reproduce from the repository root in the offline test environment: "
               "`python evals/run_model_arena.py --models mock --table`.\n\n"
               if model_list == ["mock"] and Path(args.dataset).resolve() ==
               REPO_ROOT / "evals" / "tier1_codemixed_safety_dataset.json" else "")
            + table_md
            + "\n\n```json\n"
            + json.dumps({"arena_results": results}, indent=2)
            + "\n```\n",
            encoding="utf-8",
        )
    print(json.dumps({"arena_results": results}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
