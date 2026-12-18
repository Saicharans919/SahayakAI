"""Add dynamic business archetypes, entry mode, and Udhaar tracking columns.

Revision ID: 0003_archetypes_and_udhaar
Revises: 0002_public_storefront_fn
Create Date: 2026-12-17 00:00:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0003_archetypes_and_udhaar"
down_revision: str | None = "0002_public_storefront_fn"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. founder_context: dynamic business category, archetype, unit label, offering & entry mode
    op.add_column(
        "founder_context",
        sa.Column("business_category", sa.String(40), nullable=False, server_default="food"),
    )
    op.add_column(
        "founder_context",
        sa.Column(
            "economic_archetype",
            sa.String(24),
            nullable=False,
            server_default="make_to_order",
        ),
    )
    op.add_column(
        "founder_context",
        sa.Column("unit_label", sa.String(40), nullable=False, server_default="meal"),
    )
    op.add_column(
        "founder_context",
        sa.Column("offering_name", sa.String(160), nullable=True),
    )
    op.add_column(
        "founder_context",
        sa.Column("entry_mode", sa.String(24), nullable=False, server_default="start_new"),
    )
    op.create_index(
        "ix_founder_context_category",
        "founder_context",
        ["founder_id", "business_category"],
    )

    # 2. financial_scenarios: dynamic archetype metadata
    op.add_column(
        "financial_scenarios",
        sa.Column("business_category", sa.String(40), nullable=False, server_default="food"),
    )
    op.add_column(
        "financial_scenarios",
        sa.Column(
            "economic_archetype",
            sa.String(24),
            nullable=False,
            server_default="make_to_order",
        ),
    )
    op.add_column(
        "financial_scenarios",
        sa.Column("unit_label", sa.String(40), nullable=False, server_default="meal"),
    )
    op.add_column(
        "financial_scenarios",
        sa.Column("offering_name", sa.String(160), nullable=True),
    )
    op.add_column(
        "financial_scenarios",
        sa.Column("entry_mode", sa.String(24), nullable=False, server_default="start_new"),
    )

    # 3. orders: multi-domain category/unit + Udhaar due tracking
    op.add_column(
        "orders",
        sa.Column("business_category", sa.String(40), nullable=False, server_default="food"),
    )
    op.add_column(
        "orders",
        sa.Column("unit_label", sa.String(40), nullable=False, server_default="meal"),
    )
    op.add_column(
        "orders",
        sa.Column("amount_paid", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
    )
    op.add_column(
        "orders",
        sa.Column("udhaar_due", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
    )
    op.add_column(
        "orders",
        sa.Column("udhaar_due_date", sa.Date(), nullable=True),
    )
    op.add_column(
        "orders",
        sa.Column("customer_phone_hint", sa.String(32), nullable=True),
    )

    # 4. transactions: append-only Udhaar tracking & settlement linkage
    op.add_column(
        "transactions",
        sa.Column("is_udhaar", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "transactions",
        sa.Column("counterparty_label", sa.String(120), nullable=True),
    )
    op.add_column(
        "transactions",
        sa.Column(
            "udhaar_settled_for_txn_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("transactions.id"),
            nullable=True,
        ),
    )
    op.create_index(
        "ix_transactions_founder_udhaar",
        "transactions",
        ["founder_id", "is_udhaar"],
    )


def downgrade() -> None:
    op.drop_index("ix_transactions_founder_udhaar", table_name="transactions")
    op.drop_column("transactions", "udhaar_settled_for_txn_id")
    op.drop_column("transactions", "counterparty_label")
    op.drop_column("transactions", "is_udhaar")

    op.drop_column("orders", "customer_phone_hint")
    op.drop_column("orders", "udhaar_due_date")
    op.drop_column("orders", "udhaar_due")
    op.drop_column("orders", "amount_paid")
    op.drop_column("orders", "unit_label")
    op.drop_column("orders", "business_category")

    op.drop_column("financial_scenarios", "entry_mode")
    op.drop_column("financial_scenarios", "offering_name")
    op.drop_column("financial_scenarios", "unit_label")
    op.drop_column("financial_scenarios", "economic_archetype")
    op.drop_column("financial_scenarios", "business_category")

    op.drop_index("ix_founder_context_category", table_name="founder_context")
    op.drop_column("founder_context", "entry_mode")
    op.drop_column("founder_context", "offering_name")
    op.drop_column("founder_context", "unit_label")
    op.drop_column("founder_context", "economic_archetype")
    op.drop_column("founder_context", "business_category")
