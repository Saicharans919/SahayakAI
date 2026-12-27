"""Export all 17 normalized domain models + operational TelemetryEvent."""

from app.models.audit import AuditEvent, TelemetryEvent
from app.models.base import Base
from app.models.finance import FinancialScenario, Transaction
from app.models.founder import AuthSession, Consent, Founder, FounderContext
from app.models.ops import DailyAction, InventoryStock, Order, OrderLedgerEvent
from app.models.pilot import CompetitorObservation, PilotEvidence, PilotExperiment
from app.models.support import Document, PolicyChunk, Referral, SchemeRule, SupportResource
from app.models.venture_case import (
    VentureCase,
    VentureCaseLink,
    VentureCaseRevision,
    VentureWrittenQuote,
)

DOMAIN_TABLES: tuple[str, ...] = (
    "founders",
    "founder_context",
    "competitor_observations",
    "pilot_experiments",
    "pilot_evidence",
    "financial_scenarios",
    "orders",
    "inventory_stock",
    "transactions",
    "documents",
    "scheme_rules",
    "policy_chunks",
    "support_resources",
    "referrals",
    "daily_actions",
    "consents",
    "audit_events",
)

OPERATIONAL_TABLES: tuple[str, ...] = (
    "telemetry_events",
    "auth_sessions",
    "venture_cases",
    "venture_case_revisions",
    "venture_case_links",
    "venture_written_quotes",
    "order_ledger_events",
)

__all__ = [
    "AuditEvent",
    "AuthSession",
    "Base",
    "CompetitorObservation",
    "Consent",
    "DOMAIN_TABLES",
    "DailyAction",
    "Document",
    "FinancialScenario",
    "Founder",
    "FounderContext",
    "InventoryStock",
    "OPERATIONAL_TABLES",
    "Order",
    "OrderLedgerEvent",
    "PilotEvidence",
    "PilotExperiment",
    "PolicyChunk",
    "Referral",
    "SchemeRule",
    "SupportResource",
    "TelemetryEvent",
    "Transaction",
    "VentureCase",
    "VentureCaseLink",
    "VentureCaseRevision",
    "VentureWrittenQuote",
]
