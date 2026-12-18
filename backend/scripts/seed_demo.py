"""Idempotent cross-platform demo seed/reset CLI for Windows PowerShell & Linux/macOS.

Seeds all 9 auditable policy rules, 5 district support resources, and 3 demo personas:
  - lakshmi (Home Food, te-IN, phone 9000000001)
  - anitha  (Home Tailoring, kn-IN, phone 9000000002)
  - ramesh  (Kirana / Retail, hi-IN, phone 9000000003)

Usage:
    uv run python scripts/seed_demo.py
    uv run python scripts/seed_demo.py --reset
    uv run python scripts/seed_demo.py --reset --persona anitha
"""

import argparse
import asyncio
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.services.demo_seed import DEMO_PASSWORD, DEMO_PIN, run_demo_seed  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed or reset SahayakAI demo data.")
    parser.add_argument(
        "--persona",
        choices=("all", "lakshmi", "anitha", "ramesh"),
        default="all",
        help="Target demo persona (default: all)",
    )
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Delete and recreate target demo persona(s) cleanly.",
    )
    args = parser.parse_args()

    result = asyncio.run(run_demo_seed(persona=args.persona, reset=args.reset))
    print(
        f"Seeded/updated {result['rules_upserted']} policy rules, "
        f"{result['resources_inserted']} new support resources."
    )
    for item in result["personas"]:
        status_word = "reset/created" if item["created"] else "exists (skipped; use --reset)"
        print(
            f"  - {item['persona']}: {item['display_name']} | phone={item['phone']} | "
            f"category={item['business_category']} ({item['economic_archetype']}) | "
            f"entry={item['entry_mode']} | lang={item['preferred_language']} [{status_word}]"
        )
    print(f"Demo login password: {DEMO_PASSWORD} | PIN: {DEMO_PIN}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
