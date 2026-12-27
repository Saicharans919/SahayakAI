"""PostgreSQL Row-Level Security (RLS) transaction-local session context helpers."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

RLS_SETTING_KEY = "app.current_founder_id"
VENTURE_RLS_SETTING_KEY = "app.current_venture_id"


async def set_founder_rls(session: AsyncSession, founder_id: UUID) -> None:
    """Bind the authenticated founder_id strictly to the current transaction.

    Uses `set_config(..., is_local => true)` so pooled connections can never leak
    tenant identity across requests.
    """
    await session.execute(
        text("SELECT set_config(:setting_key, :founder_id, true)"),
        {"setting_key": RLS_SETTING_KEY, "founder_id": str(founder_id)},
    )


async def set_venture_rls(session: AsyncSession, founder_id: UUID, venture_id: UUID) -> None:
    """Bind both founder_id and venture_id strictly to the current transaction."""
    await session.execute(
        text(
            "SELECT set_config(:founder_key, :founder_id, true), "
            "set_config(:venture_key, :venture_id, true)"
        ),
        {
            "founder_key": RLS_SETTING_KEY,
            "founder_id": str(founder_id),
            "venture_key": VENTURE_RLS_SETTING_KEY,
            "venture_id": str(venture_id),
        },
    )
