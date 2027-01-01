"""Export counts from an explicitly selected disposable test DB, not release evidence.

The curated public QA2 report is separate. Never export directory records,
credential presence, raw telemetry or individual identifiers into the checkout.
"""

import argparse
import asyncio
import os
import sys
from collections.abc import Mapping
from pathlib import Path
from urllib.parse import urlsplit

BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))


def _destination(path: Path) -> Path:
    target = path.resolve()
    if not path.is_absolute() or target.is_relative_to(REPO_ROOT) or not target.parent.is_dir():
        raise ValueError(
            "Choose a new absolute file in an existing private directory outside the checkout."
        )
    if path.is_symlink() or target.exists():
        raise ValueError("Destination must be new; an existing file is not overwritten.")
    return target


def _check_test_profile(app_env: str, database_url: str) -> None:
    parsed = urlsplit(database_url)
    if (
        app_env != "test"
        or parsed.scheme != "postgresql+asyncpg"
        or parsed.hostname not in {"127.0.0.1", "::1", "localhost"}
        or parsed.query
        or parsed.fragment
    ):
        raise ValueError("Only a disposable loopback database in the test profile is supported.")


async def _aggregate_counts() -> dict:
    from sqlalchemy import func, select
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

    from app.core.config import get_settings
    from app.models.audit import TelemetryEvent
    from app.models.support import PolicyChunk, SchemeRule, SupportResource

    settings = get_settings()
    _check_test_profile(settings.app_env, settings.database_admin_url)

    engine = create_async_engine(settings.database_admin_url, echo=False)
    try:
        async with async_sessionmaker(engine)() as session:
            values = {}
            for name, model in (
                ("rules", SchemeRule),
                ("chunks", PolicyChunk),
                ("resources", SupportResource),
                ("events", TelemetryEvent),
            ):
                values[name] = await session.scalar(select(func.count(model.id)))
            values["cost_estimate"] = await session.scalar(
                select(func.sum(TelemetryEvent.estimated_cost_inr))
            )
            return values
    finally:
        await engine.dispose()


def _render(values: Mapping) -> str:
    cost = values["cost_estimate"]
    return (
        "# Private disposable test database: aggregate counters\n\n"
        "These row counts do not establish policy provenance, support-desk availability, "
        "a live provider call or billed cost. No claim of field readiness.\n\n"
        f"- Stored rule rows: {values['rules']}; stored chunks: {values['chunks']}\n"
        f"- Support resource rows (not field-verified here): {values['resources']}\n"
        f"- Recorded telemetry rows: {values['events']}\n"
        f"- Sum of stored cost estimates (INR; not billing): {cost if cost is not None else 'not measured'}\n"
    )


async def generate_report(output_path: Path) -> str:
    target = _destination(output_path)
    report = _render(await _aggregate_counts())
    with open(
        target, "x", encoding="utf-8", opener=lambda name, flags: os.open(name, flags, 0o600)
    ) as stream:
        stream.write(report)
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output",
        required=True,
        type=Path,
        help="New private absolute path outside this checkout.",
    )
    parser.add_argument(
        "--disposable-test-db",
        required=True,
        action="store_true",
        help="Confirm the configured database contains only disposable synthetic test records.",
    )
    args = parser.parse_args()
    asyncio.run(generate_report(args.output))
    print("Exported aggregate counters to the selected private destination.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
