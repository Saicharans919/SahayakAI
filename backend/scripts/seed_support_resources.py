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

_DEMO_RESOURCES = (
    {
        "category": "csc",
        "name": "Digital Seva Common Service Centre (CSC)",
        "district": "Hyderabad",
        "state": "Telangana",
        "contact_channel": "Official CSC Locator Portal",
        "address_or_portal": "https://locator.csccloud.in/",
        "verified_by": "QA2_OFFICIAL_PORTAL_SEED",
    },
    {
        "category": "dic",
        "name": "District Industries Centre (DIC) — MSME Helpdesk",
        "district": "Hyderabad",
        "state": "Telangana",
        "contact_channel": "TS-iPASS / MoMSME Portal",
        "address_or_portal": "https://udyamregistration.gov.in/",
        "verified_by": "QA2_OFFICIAL_PORTAL_SEED",
    },
    {
        "category": "shg",
        "name": "MEPMA / SERP Urban Women SHG Federation Desk",
        "district": "Hyderabad",
        "state": "Telangana",
        "contact_channel": "Municipal Ward SHG Resource Centre",
        "address_or_portal": "https://tmepma.cgg.gov.in/",
        "verified_by": "QA2_OFFICIAL_PORTAL_SEED",
    },
    {
        "category": "bank_bc",
        "name": "JanSamarth / Public Sector Bank BC Micro-Credit Desk",
        "district": "Hyderabad",
        "state": "Telangana",
        "contact_channel": "JanSamarth PMMY Helpdesk",
        "address_or_portal": "https://www.jansamarth.in/",
        "verified_by": "QA2_OFFICIAL_PORTAL_SEED",
    },
    {
        "category": "mentor",
        "name": "WE-Hub / Local Food Micro-Enterprise Mentor Desk",
        "district": "Hyderabad",
        "state": "Telangana",
        "contact_channel": "WE-Hub Women Entrepreneurship Desk",
        "address_or_portal": "https://wehub.telangana.gov.in/",
        "verified_by": "QA2_OFFICIAL_PORTAL_SEED",
    },
)


async def seed_support_resources() -> int:
    settings = get_settings()
    engine = create_async_engine(settings.database_admin_url, echo=False)
    session_factory = async_sessionmaker(bind=engine, expire_on_commit=False)

    now = datetime.now(UTC)
    count = 0
    async with session_factory() as session:
        async with session.begin():
            for item in _DEMO_RESOURCES:
                existing = (
                    await session.execute(
                        select(SupportResource).where(
                            SupportResource.category == item["category"],
                            SupportResource.name == item["name"],
                        )
                    )
                ).scalar_one_or_none()
                if existing is None:
                    session.add(
                        SupportResource(
                            category=item["category"],
                            name=item["name"],
                            district=item["district"],
                            state=item["state"],
                            contact_channel=item["contact_channel"],
                            address_or_portal=item["address_or_portal"],
                            verified_at=now,
                            verified_by=item["verified_by"],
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
