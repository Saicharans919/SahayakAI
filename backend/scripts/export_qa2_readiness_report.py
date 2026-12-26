"""Export auditable QA 2 readiness, policy provenance, & telemetry cost/latency report."""

import asyncio
import math
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from sqlalchemy import func, select  # noqa: E402
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.models.audit import TelemetryEvent  # noqa: E402
from app.models.support import PolicyChunk, SchemeRule, SupportResource  # noqa: E402


def _pct(sorted_vals: list[int], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = max(0, min(len(sorted_vals) - 1, math.ceil((pct / 100.0) * len(sorted_vals)) - 1))
    return float(sorted_vals[idx])


async def generate_report(output_path: Path) -> str:
    settings = get_settings()
    engine = create_async_engine(settings.database_admin_url, echo=False)
    session_factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    async with session_factory() as session:
        rules = (
            await session.execute(select(SchemeRule).order_by(SchemeRule.rule_code))
        ).scalars().all()
        chunk_count = (await session.execute(select(func.count(PolicyChunk.id)))).scalar_one()
        resources = (
            await session.execute(
                select(SupportResource)
                .where(SupportResource.is_active.is_(True))
                .order_by(SupportResource.category)
            )
        ).scalars().all()
        telemetry_rows = (
            await session.execute(select(TelemetryEvent).order_by(TelemetryEvent.latency_ms))
        ).scalars().all()

    await engine.dispose()

    latencies = [int(r.latency_ms) for r in telemetry_rows]
    total_llm_tokens = sum(
        int(
            r.units_consumed.get("llm_tokens", 0)
            or (
                int(r.units_consumed.get("input_tokens", 0) or 0)
                + int(r.units_consumed.get("output_tokens", 0) or 0)
            )
        )
        for r in telemetry_rows
    )
    total_tts_chars = sum(int(r.units_consumed.get("tts_chars", 0) or 0) for r in telemetry_rows)
    total_cost = sum(float(r.estimated_cost_inr) for r in telemetry_rows)

    lines = [
        "# SahayakAI QA 2 Readiness & Policy Provenance Report",
        "",
        "## 1. Environment & Adapter Configuration (Secrets Redacted)",
        f"- `APP_ENV`: `{settings.app_env}`",
        f"- Active defaults: `asr={settings.resolved_asr_model}`, `llm={settings.resolved_llm_model}`, "
        f"`tts={settings.resolved_tts_model}`, `vlm={settings.resolved_vlm_model}`",
        f"- Optional key presence: Sarvam=`{bool(settings.sarvam_api_key)}`, "
        f"Gemini=`{bool(settings.gemini_api_key)}`, OpenAI=`{bool(settings.openai_api_key)}`, "
        f"BHASHINI=`{bool(settings.bhashini_api_key)}`",
        "",
        f"## 2. Auditable Policy Corpus (`{len(rules)}` Rules, `{chunk_count}` Vector Chunks)",
        "| Rule Code | Authority | Status | Effective From | Document ID | Source SHA-256 Prefix |",
        "|---|---|---|---|---|---|",
    ]
    for r in rules:
        lines.append(
            f"| `{r.rule_code}` | {r.authority} | `{r.status}` | {r.effective_from} | "
            f"`{r.document_id}` | `{r.source_sha256[:12]}...` |"
        )

    lines.extend(
        [
            "",
            f"## 3. Verified Support Directory (`{len(resources)}` Entries)",
            "| Category | Name | District | Verified By | Portal |",
            "|---|---|---|---|---|",
        ]
    )
    for res in resources:
        lines.append(
            f"| `{res.category}` | {res.name} | {res.district}, {res.state} | "
            f"`{res.verified_by}` | {res.address_or_portal} |"
        )

    lines.extend(
        [
            "",
            "## 4. Measured Operational Telemetry (`telemetry_events`)",
            f"- Recorded events: **{len(telemetry_rows)}**",
            f"- Latency p50 / p95: **{_pct(latencies, 50):.1f} ms / {_pct(latencies, 95):.1f} ms**",
            f"- Total LLM tokens: **{total_llm_tokens}** · Total TTS chars: **{total_tts_chars}**",
            f"- Cumulative measured cost: **₹{total_cost:.4f}**",
            "",
            "## 5. Remaining Human / Field QA 2 Sign-Off Checklist",
            "- [ ] Record real speaker voice clips across 6 languages if calibrating cloud ASR.",
            "- [ ] Confirm municipal desk telephone numbers for local support centers.",
            "- [ ] Verify Android budget-phone airplane mode & shared-phone logout UX.",
            "- [ ] Complete 3-5 user comparative study & record 3-minute demo video.",
            "",
        ]
    )

    report = "\n".join(lines)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(report, encoding="utf-8")
    return report


def main() -> int:
    target = REPO_ROOT / "evals" / "qa2_readiness_report.md"
    asyncio.run(generate_report(target))
    print(f"Exported QA 2 readiness & provenance report to {target}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
