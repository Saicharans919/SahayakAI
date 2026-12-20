"""Aggregates all versioned SahayakAI v1 API routers."""

from fastapi import APIRouter

from app.api.v1 import (
    auth,
    cofounder,
    compiler,
    config,
    connect,
    consents,
    context,
    documents,
    finance,
    integrations,
    ops,
    pilot,
    policy,
    qa,
    sync,
    telemetry,
)

v1_router = APIRouter(prefix="/v1")

for sub_router in (
    auth.router,
    config.router,
    consents.router,
    context.router,
    pilot.router,
    finance.router,
    integrations.router,
    compiler.router,
    cofounder.router,
    ops.router,
    documents.router,
    policy.router,
    connect.router,
    sync.router,
    telemetry.router,
    qa.router,
):
    v1_router.include_router(sub_router)
