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
    decisions,
    documents,
    finance,
    founder_planner,
    integrations,
    ops,
    pilot,
    policy,
    qa,
    reviewed_discovery,
    sync,
    telemetry,
    venture_cases,
    venture_creation,
    venture_expenses,
    ventures,
)

v1_router = APIRouter(prefix="/v1")

for sub_router in (
    auth.router,
    config.router,
    consents.router,
    context.router,
    pilot.router,
    finance.router,
    decisions.router,
    integrations.router,
    compiler.router,
    cofounder.router,
    founder_planner.router,
    reviewed_discovery.router,
    ops.router,
    documents.router,
    policy.router,
    connect.router,
    sync.router,
    telemetry.router,
    qa.router,
    ventures.router,
    venture_cases.router,
    venture_creation.router,
    venture_expenses.router,
):
    v1_router.include_router(sub_router)
