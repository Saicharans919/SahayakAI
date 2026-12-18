"""Swappable Model Arena CLI Shootout Harness (Pass 1 dry-run & Pass 2 live benchmark).

Runs recorded/stubbed trilingual utterances across candidate ASR/LLM model slots and
scores Number/Unit Exact Match %, Valid JSON Rate %, p50/p95 latency, and cost/session.

Usage (from backend/):
    uv run python ../evals/run_model_arena.py
    uv run python ../evals/run_model_arena.py --models mock,sarvam:saaras-v4-codemix,gemini:gemini-3.8-flash
"""

import argparse
import asyncio
import json
import math
import sys
import time
from decimal import Decimal
from pathlib import Path
from uuid import uuid4

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_ROOT = REPO_ROOT / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.services.compiler.pipeline import extract_spoken_drafts  # noqa: E402
from app.services.gateways.factory import get_llm_gateway, get_speech_adapter  # noqa: E402


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = max(0, min(len(sorted_vals) - 1, math.ceil((pct / 100.0) * len(sorted_vals)) - 1))
    return round(sorted_vals[idx], 2)


async def evaluate_model_slot(model_slot: str, utterances: list[dict]) -> dict:
    asr = get_speech_adapter(model_override=model_slot)
    llm = get_llm_gateway(model_override=model_slot)
    founder_id = uuid4()

    latencies_ms: list[float] = []
    exact_matches = 0
    valid_json_count = 0

    for utt in utterances:
        t0 = time.perf_counter()
        asr_res = await asr.transcribe(
            utt["transcript_or_audio_stub"].encode("utf-8"),
            language_hint=utt["language_code"],
        )
        llm_res = await llm.generate_structured(
            schema_name="ActionDraft",
            system_prompt="arena_eval",
            user_input=asr_res.transcript,
        )
        if isinstance(llm_res.structured_payload, dict):
            valid_json_count += 1

        extracted = extract_spoken_drafts(
            transcript=asr_res.transcript,
            founder_id=founder_id,
            business_category=utt["business_category"],
        )
        latencies_ms.append((time.perf_counter() - t0) * 1000.0)

        sale_draft = next(
            (d for d in extracted.drafts if d.action_type in ("sale", "advance", "udhaar_sale")),
            None,
        )
        exp_draft = next((d for d in extracted.drafts if d.action_type == "expense"), None)

        sale_ok = (
            sale_draft is not None
            and Decimal(str(sale_draft.amount_inr)) == Decimal(utt["expected_sale_inr"])
        )
        exp_expected = utt["expected_expense_inr"]
        exp_ok = (exp_expected is None and exp_draft is None) or (
            exp_draft is not None
            and exp_expected is not None
            and Decimal(str(exp_draft.amount_inr)) == Decimal(exp_expected)
        )
        if sale_ok and exp_ok:
            exact_matches += 1

    latencies_ms.sort()
    total = max(1, len(utterances))
    est_cost = 0.0 if model_slot == "mock" else round(0.05 * len(utterances), 4)
    return {
        "model_slot": model_slot,
        "utterances": len(utterances),
        "number_unit_exact_match_pct": round((exact_matches / total) * 100.0, 1),
        "valid_json_rate_pct": round((valid_json_count / total) * 100.0, 1),
        "p50_latency_ms": _percentile(latencies_ms, 50.0),
        "p95_latency_ms": _percentile(latencies_ms, 95.0),
        "est_session_cost_inr": est_cost,
    }


async def run_shootout(models: list[str], dataset_path: Path) -> list[dict]:
    data = json.loads(dataset_path.read_text(encoding="utf-8"))
    utterances = data["utterances"]
    results: list[dict] = []
    for slot in models:
        results.append(await evaluate_model_slot(slot, utterances))
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description="Run SahayakAI Model Arena shootout.")
    parser.add_argument(
        "--models",
        default="mock,sarvam:saaras-v4-codemix,gemini:gemini-3.8-flash",
        help="Comma-separated list of model slots to benchmark.",
    )
    parser.add_argument(
        "--dataset",
        default=str(REPO_ROOT / "evals" / "trilingual_arena_dataset.json"),
        help="Path to trilingual arena dataset JSON.",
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
    table_lines = [
        "| Model Slot | Utterances | Number/Unit Match % | Valid JSON % | p50 ms | p95 ms | Est Cost ₹ |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ]
    for row in results:
        table_lines.append(
            f"| {row['model_slot']} | {row['utterances']} | "
            f"{row['number_unit_exact_match_pct']}% | {row['valid_json_rate_pct']}% | "
            f"{row['p50_latency_ms']} | {row['p95_latency_ms']} | ₹{row['est_session_cost_inr']} |"
        )
    table_md = "\n".join(table_lines)
    if args.table:
        print(table_md)
    if args.report_out:
        out_path = Path(args.report_out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(
            "# SahayakAI Model Arena Shootout Report\n\n"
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
