"""Idempotently seed policy_corpus/rules_seed.json & pgvector chunks into PostgreSQL.

Runs using DATABASE_ADMIN_URL (owner role) because sahayak_app has read-only access
to scheme_rules and policy_chunks.
"""

import asyncio
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.services.demo_seed import seed_policy_and_resources_in_session  # noqa: E402


async def seed_policy_rules() -> int:
    settings = get_settings()
    engine = create_async_engine(settings.database_admin_url, echo=False)
    session_factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    async with session_factory() as session:
        async with session.begin():
            rules_count, _ = await seed_policy_and_resources_in_session(session)
    await engine.dispose()
    return rules_count


def main() -> int:
    count = asyncio.run(seed_policy_rules())
    print(f"Seeded/updated {count} auditable policy rules and pgvector chunks.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
