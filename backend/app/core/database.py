"""Async SQLAlchemy 2.0 database engine, session lifecycle, and RLS-bound helper."""

import os
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from uuid import UUID

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.core.rls import set_founder_rls

_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def get_engine() -> AsyncEngine:
    global _engine
    if _engine is None:
        settings = get_settings()
        use_null_pool = settings.app_env == "test" or bool(os.getenv("PYTEST_CURRENT_TEST"))
        engine_kwargs: dict[str, object] = {"echo": False}
        if use_null_pool:
            engine_kwargs["poolclass"] = NullPool
        else:
            engine_kwargs["pool_pre_ping"] = True
        _engine = create_async_engine(settings.database_url, **engine_kwargs)
    return _engine


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    global _session_factory
    if _session_factory is None:
        _session_factory = async_sessionmaker(
            bind=get_engine(),
            class_=AsyncSession,
            expire_on_commit=False,
            autoflush=False,
        )
    return _session_factory


async def dispose_engine() -> None:
    global _engine, _session_factory
    if _engine is not None:
        await _engine.dispose()
        _engine = None
        _session_factory = None


async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    factory = get_session_factory()
    async with factory() as session:
        yield session


@asynccontextmanager
async def founder_rls_transaction(founder_id: UUID) -> AsyncGenerator[AsyncSession, None]:
    """Open an atomic transaction bound strictly to founder_id via PostgreSQL RLS."""
    factory = get_session_factory()
    async with factory() as session:
        async with session.begin():
            await set_founder_rls(session, founder_id)
            yield session
