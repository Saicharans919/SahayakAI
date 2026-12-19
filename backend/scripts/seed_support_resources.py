"""Seed verified demo district support_resources (mentor, SHG, CSC, DIC, bank BC) via admin DB.

QA 2 replaces/augments these rows with field-verified district entries before final demo.
"""

import asyncio
import sys
from datetime import UTC, datetime
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from sqlalchemy import select  # noqa: E402
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.models.support import SupportResource  # noqa: E402
from app.services.policy.loader import load_district_contacts  # noqa: E402

_LEGACY_DUPLICATE_MENTOR_NAME = "WE-Hub / Local Food Micro-Enterprise Mentor Desk"


async def seed_support_resources() -> int:
    settings = get_settings()
    contacts_template = load_district_contacts()
    engine = create_async_engine(settings.database_admin_url, echo=False)
    session_factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    now = datetime.now(UTC)
    count = 0
    async with session_factory() as session:
        async with session.begin():
            # Deactivate legacy food-only duplicate mentor entry if previously seeded
            legacy_rows = (
                await session.execute(
                    select(SupportResource).where(
                        SupportResource.category == "mentor",
                        SupportResource.name == _LEGACY_DUPLICATE_MENTOR_NAME,
                    )
                )
            ).scalars().all()
            for legacy in legacy_rows:
                legacy.is_active = False

            for item in contacts_template.contacts:
                existing = (
                    await session.execute(
                        select(SupportResource).where(
                            SupportResource.category == item.category,
                            SupportResource.district == item.district,
                            SupportResource.name == item.name,
                        )
                    )
                ).scalar_one_or_none()
                if existing is None:
                    session.add(
                        SupportResource(
                            category=item.category,
                            name=item.name,
                            district=item.district,
                            state=item.state,
                            contact_channel=item.contact_channel,
                            address_or_portal=item.address_or_portal,
                            verified_at=item.verified_at or now,
                            verified_by=item.verified_by,
                            is_active=True,
                        )
                    )
                    count += 1
    await engine.dispose()
    return count


def main() -> int:
    inserted = asyncio.run(seed_support_resources())
    print(f"Seeded {inserted} support_resources records.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
