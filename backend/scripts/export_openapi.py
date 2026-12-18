"""Export or verify frozen backend/openapi.json (cross-platform: Windows/Linux/macOS).

Usage:
    uv run python scripts/export_openapi.py          # write backend/openapi.json
    uv run python scripts/export_openapi.py --check  # fail if contract drifted
"""

import argparse
import json
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.main import create_app  # noqa: E402

OPENAPI_PATH = BACKEND_ROOT / "openapi.json"


def build_canonical_openapi_text() -> str:
    schema = create_app().openapi()
    return json.dumps(schema, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Export or verify SahayakAI OpenAPI contract.")
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify backend/openapi.json matches the live FastAPI app without modifying it.",
    )
    args = parser.parse_args()

    rendered = build_canonical_openapi_text()

    if args.check:
        if not OPENAPI_PATH.exists():
            print(f"ERROR: Missing {OPENAPI_PATH}. Run export_openapi.py first.", file=sys.stderr)
            return 1
        existing = OPENAPI_PATH.read_text(encoding="utf-8")
        if existing != rendered:
            print(
                "ERROR: backend/openapi.json is out of sync with FastAPI routes/schemas. "
                "Run `uv run python scripts/export_openapi.py` and commit the updated contract.",
                file=sys.stderr,
            )
            return 1
        print(f"OK: {OPENAPI_PATH} is in sync.")
        return 0

    OPENAPI_PATH.write_text(rendered, encoding="utf-8", newline="\n")
    print(f"Exported canonical OpenAPI contract to {OPENAPI_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
