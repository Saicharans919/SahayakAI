"""Apply idempotent PostgreSQL append-only triggers & privilege revokes using DATABASE_ADMIN_URL."""

import asyncio
import sys
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import get_settings  # noqa: E402

_SQL_PATH = BACKEND_ROOT / "docker" / "hardening_triggers.sql"


async def main() -> None:
    settings = get_settings()
    sql = _SQL_PATH.read_text(encoding="utf-8")
    engine = create_async_engine(settings.database_admin_url)
    try:
        async with engine.begin() as conn:
            # asyncpg executes multi-statement DDL scripts cleanly via raw driver connection
            raw = await conn.get_raw_connection()
            await raw.driver_connection.execute(sql)
            check = (
                await conn.execute(
                    text(
                        "SELECT tgname FROM pg_trigger WHERE tgname LIKE 'trg_%_append_only' "
                        "ORDER BY tgname"
                    )
                )
            ).scalars().all()
            print(f"Applied hardening_triggers.sql — active triggers: {list(check)}")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
