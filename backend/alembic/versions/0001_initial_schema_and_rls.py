"""Initial SahayakAI schema (17 normalized domain tables + telemetry_events) and RLS policies.

Revision ID: 0001_initial_schema_and_rls
Revises: None
Create Date: 2026-04-15 00:00:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from pgvector.sqlalchemy import Vector
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0001_initial_schema_and_rls"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

FOUNDER_OWNED_TABLES: tuple[str, ...] = (
    "founder_context",
    "competitor_observations",
    "pilot_experiments",
    "pilot_evidence",
    "financial_scenarios",
    "orders",
    "inventory_stock",
    "transactions",
    "documents",
    "referrals",
    "daily_actions",
    "consents",
    "audit_events",
)

SHARED_READONLY_TABLES: tuple[str, ...] = (
    "scheme_rules",
    "policy_chunks",
    "support_resources",
)

APPEND_ONLY_TABLES: tuple[str, ...] = (
    "transactions",
    "audit_events",
    "telemetry_events",
)


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    op.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto")

    # 1. founders
    op.create_table(
        "founders",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("phone_hash", sa.String(128), nullable=False, unique=True),
        sa.Column("display_name", sa.String(120), nullable=False),
        sa.Column("preferred_language", sa.String(10), nullable=False, server_default="te"),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("pin_hash", sa.Text(), nullable=True),
        sa.Column("pin_failed_attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("pin_locked_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("inactivity_timeout_sec", sa.Integer(), nullable=False, server_default="300"),
        sa.Column("practice_mode_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("storefront_slug", sa.String(80), nullable=True, unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_founders_phone_hash", "founders", ["phone_hash"])
    op.create_index("ix_founders_storefront_slug", "founders", ["storefront_slug"])

    # 2. founder_context
    op.create_table(
        "founder_context",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("fact_key", sa.String(80), nullable=False),
        sa.Column("fact_value", postgresql.JSONB(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="proposed"),
        sa.Column("provenance", sa.String(60), nullable=False),
        sa.Column("source_ref", sa.String(120), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column(
            "superseded_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founder_context.id"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_founder_context_founder_fact",
        "founder_context",
        ["founder_id", "fact_key"],
    )

    # 3. competitor_observations
    op.create_table(
        "competitor_observations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("competitor_label", sa.String(120), nullable=False),
        sa.Column("item_name", sa.String(120), nullable=False),
        sa.Column("observed_price", sa.Numeric(12, 2), nullable=False),
        sa.Column("service_radius_km", sa.Numeric(12, 2), nullable=False),
        sa.Column("reachable_customers", sa.Integer(), nullable=False),
        sa.Column("daily_capacity_bound", sa.Integer(), nullable=False),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_competitor_obs_founder", "competitor_observations", ["founder_id"])

    # 4. pilot_experiments
    op.create_table(
        "pilot_experiments",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("option_title", sa.String(160), nullable=False),
        sa.Column("duration_days", sa.Integer(), nullable=False, server_default="7"),
        sa.Column("spend_cap", sa.Numeric(12, 2), nullable=False),
        sa.Column("stop_rule_json", postgresql.JSONB(), nullable=False),
        sa.Column("menu_card_payload", postgresql.JSONB(), nullable=False),
        sa.Column("outreach_script_te", sa.Text(), nullable=False),
        sa.Column("survey_payload", postgresql.JSONB(), nullable=False),
        sa.Column("status", sa.String(24), nullable=False, server_default="draft"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_pilot_experiments_founder", "pilot_experiments", ["founder_id"])

    # 5. pilot_evidence
    op.create_table(
        "pilot_evidence",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "pilot_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("pilot_experiments.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("response_uid", sa.String(120), nullable=False),
        sa.Column("relationship_tag", sa.String(30), nullable=True),
        sa.Column("offered_price", sa.Numeric(12, 2), nullable=False),
        sa.Column("amount_received", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("payment_status", sa.String(24), nullable=False, server_default="unpaid"),
        sa.Column("fulfilment_status", sa.String(24), nullable=False, server_default="pending"),
        sa.Column("refund_status", sa.String(24), nullable=False, server_default="none"),
        sa.Column("evidence_source", sa.String(24), nullable=False, server_default="self_reported"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("pilot_id", "response_uid", name="uq_pilot_evidence_pilot_response"),
    )
    op.create_index("ix_pilot_evidence_founder", "pilot_evidence", ["founder_id"])

    # 6. financial_scenarios
    op.create_table(
        "financial_scenarios",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("scenario_name", sa.String(160), nullable=False),
        sa.Column("scenario_type", sa.String(40), nullable=False),
        sa.Column("inputs_json", postgresql.JSONB(), nullable=False),
        sa.Column("outputs_json", postgresql.JSONB(), nullable=False),
        sa.Column("engine_version", sa.String(24), nullable=False, server_default="1.0.0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_financial_scenarios_founder", "financial_scenarios", ["founder_id"])

    # 7. orders
    op.create_table(
        "orders",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("customer_label", sa.String(120), nullable=False),
        sa.Column("items_json", postgresql.JSONB(), nullable=False),
        sa.Column("total_amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("advance_paid", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("status", sa.String(24), nullable=False, server_default="draft"),
        sa.Column("record_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("scheduled_for", sa.Date(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_orders_founder_status", "orders", ["founder_id", "status"])

    # 8. inventory_stock
    op.create_table(
        "inventory_stock",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("ingredient_name", sa.String(120), nullable=False),
        sa.Column("unit", sa.String(30), nullable=False),
        sa.Column("stock_on_hand", sa.Numeric(12, 3), nullable=False, server_default="0.000"),
        sa.Column("per_meal_qty", sa.Numeric(12, 3), nullable=False, server_default="0.000"),
        sa.Column("unit_cost", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("record_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_inventory_stock_founder", "inventory_stock", ["founder_id"])

    # 9. transactions (append-only)
    op.create_table(
        "transactions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("operation_id", sa.String(120), nullable=False),
        sa.Column("txn_type", sa.String(24), nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False, server_default="INR"),
        sa.Column("committed_status", sa.String(24), nullable=False, server_default="committed"),
        sa.Column(
            "reverses_txn_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("transactions.id"),
            nullable=True,
        ),
        sa.Column(
            "order_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("orders.id"),
            nullable=True,
        ),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("founder_id", "operation_id", name="uq_transactions_founder_operation"),
    )
    op.create_index("ix_transactions_founder_created", "transactions", ["founder_id", "created_at"])

    # 10. documents
    op.create_table(
        "documents",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("doc_type", sa.String(40), nullable=False),
        sa.Column("redacted_storage_key", sa.String(255), nullable=False),
        sa.Column("extracted_json", postgresql.JSONB(), nullable=False),
        sa.Column("redaction_summary", postgresql.JSONB(), nullable=False),
        sa.Column(
            "confirmation_status",
            sa.String(24),
            nullable=False,
            server_default="unconfirmed",
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_documents_founder", "documents", ["founder_id"])

    # 11. scheme_rules (shared read-only)
    op.create_table(
        "scheme_rules",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("rule_code", sa.String(64), nullable=False, unique=True),
        sa.Column("scheme_name", sa.String(200), nullable=False),
        sa.Column("authority", sa.String(200), nullable=False),
        sa.Column("document_id", sa.String(120), nullable=False),
        sa.Column("clause", sa.Text(), nullable=False),
        sa.Column("source_url", sa.Text(), nullable=False),
        sa.Column("source_sha256", sa.String(128), nullable=False),
        sa.Column("jurisdiction", sa.String(64), nullable=False),
        sa.Column("effective_from", sa.Date(), nullable=False),
        sa.Column("effective_to", sa.Date(), nullable=True),
        sa.Column("retrieved_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reviewer", sa.String(120), nullable=True),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("required_facts", postgresql.JSONB(), nullable=False),
        sa.Column("conditions_json", postgresql.JSONB(), nullable=False),
        sa.Column("guardrail_text", sa.Text(), nullable=False),
        sa.Column("fallback_rule_codes", postgresql.JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_scheme_rules_rule_code", "scheme_rules", ["rule_code"])

    # 12. policy_chunks (shared read-only pgvector)
    op.create_table(
        "policy_chunks",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "rule_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("scheme_rules.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("chunk_index", sa.Integer(), nullable=False),
        sa.Column("content_en", sa.Text(), nullable=False),
        sa.Column("content_te", sa.Text(), nullable=True),
        sa.Column("citation_ref", sa.String(160), nullable=False),
        sa.Column("embedding", Vector(768), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.execute(
        "CREATE INDEX ix_policy_chunks_embedding_hnsw "
        "ON policy_chunks USING hnsw (embedding vector_cosine_ops)"
    )

    # 13. support_resources (shared read-only)
    op.create_table(
        "support_resources",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("category", sa.String(24), nullable=False),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("district", sa.String(100), nullable=False),
        sa.Column("state", sa.String(80), nullable=False),
        sa.Column("contact_channel", sa.String(160), nullable=False),
        sa.Column("address_or_portal", sa.Text(), nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("verified_by", sa.String(80), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_support_resources_cat_dist", "support_resources", ["category", "district"])

    # 16. consents (created before referrals due to FK)
    op.create_table(
        "consents",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("purpose", sa.String(80), nullable=False),
        sa.Column("policy_version", sa.String(40), nullable=False),
        sa.Column("status", sa.String(30), nullable=False, server_default="granted"),
        sa.Column("granted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("withdrawn_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_consents_founder_purpose", "consents", ["founder_id", "purpose"])

    # 14. referrals
    op.create_table(
        "referrals",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "resource_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("support_resources.id"),
            nullable=False,
        ),
        sa.Column(
            "fallback_resource_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("support_resources.id"),
            nullable=True,
        ),
        sa.Column(
            "consent_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("consents.id"),
            nullable=True,
        ),
        sa.Column("status", sa.String(30), nullable=False, server_default="prepared"),
        sa.Column("summary_payload", postgresql.JSONB(), nullable=False),
        sa.Column("questions_te", postgresql.JSONB(), nullable=False),
        sa.Column("outcome_notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_referrals_founder", "referrals", ["founder_id"])

    # 15. daily_actions
    op.create_table(
        "daily_actions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("action_date", sa.Date(), nullable=False),
        sa.Column("rank", sa.Integer(), nullable=False),
        sa.Column("title_te", sa.Text(), nullable=False),
        sa.Column("title_en", sa.Text(), nullable=False),
        sa.Column("trigger_event", sa.String(80), nullable=True),
        sa.Column("status", sa.String(24), nullable=False, server_default="pending"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_daily_actions_founder_date", "daily_actions", ["founder_id", "action_date"])

    # 17. audit_events (append-only)
    op.create_table(
        "audit_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("event_type", sa.String(64), nullable=False),
        sa.Column("entity_type", sa.String(64), nullable=False),
        sa.Column("entity_id", sa.String(120), nullable=True),
        sa.Column("operation_id", sa.String(120), nullable=True),
        sa.Column("model_version", sa.String(80), nullable=True),
        sa.Column("prompt_version", sa.String(80), nullable=True),
        sa.Column("payload_json", postgresql.JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_audit_events_founder_type", "audit_events", ["founder_id", "event_type"])

    # 18. telemetry_events (operational metrics, append-only, zero PII/audio)
    op.create_table(
        "telemetry_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "founder_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("founders.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("session_id", sa.String(120), nullable=True),
        sa.Column("layer", sa.String(24), nullable=False),
        sa.Column("provider", sa.String(64), nullable=False),
        sa.Column("latency_ms", sa.Integer(), nullable=False),
        sa.Column("units_consumed", postgresql.JSONB(), nullable=False),
        sa.Column("estimated_cost_inr", sa.Numeric(10, 4), nullable=False, server_default="0.0000"),
        sa.Column("retry_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_telemetry_events_layer_created",
        "telemetry_events",
        ["layer", "created_at"],
    )

    # -------------------------------------------------------------------------
    # Row-Level Security (RLS) — Enforced via non-superuser sahayak_app role
    # -------------------------------------------------------------------------
    op.execute("ALTER TABLE founders ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE founders FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY founders_self_isolation ON founders
            USING (id = NULLIF(current_setting('app.current_founder_id', true), '')::uuid)
            WITH CHECK (id = NULLIF(current_setting('app.current_founder_id', true), '')::uuid)
        """
    )

    for table in FOUNDER_OWNED_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(
            f"""
            CREATE POLICY {table}_tenant_isolation ON {table}
                USING (
                    founder_id = NULLIF(current_setting('app.current_founder_id', true), '')::uuid
                )
                WITH CHECK (
                    founder_id = NULLIF(current_setting('app.current_founder_id', true), '')::uuid
                )
            """
        )

    for table in SHARED_READONLY_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(f"CREATE POLICY {table}_public_read ON {table} FOR SELECT USING (true)")

    op.execute("ALTER TABLE telemetry_events ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE telemetry_events FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY telemetry_events_insert_select ON telemetry_events
            FOR ALL
            USING (
                founder_id IS NULL
                OR founder_id = NULLIF(current_setting('app.current_founder_id', true), '')::uuid
            )
            WITH CHECK (
                founder_id IS NULL
                OR founder_id = NULLIF(current_setting('app.current_founder_id', true), '')::uuid
            )
        """
    )

    # SECURITY DEFINER helper so login can verify phone_hash without opening raw SELECT on founders
    op.execute(
        """
        CREATE OR REPLACE FUNCTION auth_lookup_founder_by_phone_hash(p_phone_hash TEXT)
        RETURNS TABLE (
            id UUID,
            display_name VARCHAR(120),
            preferred_language VARCHAR(10),
            password_hash TEXT,
            pin_hash TEXT,
            pin_failed_attempts INTEGER,
            pin_locked_until TIMESTAMPTZ,
            practice_mode_enabled BOOLEAN
        )
        LANGUAGE sql
        SECURITY DEFINER
        SET search_path = public
        AS $$
            SELECT
                f.id,
                f.display_name,
                f.preferred_language,
                f.password_hash,
                f.pin_hash,
                f.pin_failed_attempts,
                f.pin_locked_until,
                f.practice_mode_enabled
            FROM public.founders f
            WHERE f.phone_hash = p_phone_hash
            LIMIT 1;
        $$;
        """
    )

    # Role grants for non-superuser sahayak_app (append-only privileges enforced at DB level)
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sahayak_app') THEN
                GRANT USAGE ON SCHEMA public TO sahayak_app;

                GRANT SELECT, INSERT, UPDATE, DELETE ON
                    founders,
                    founder_context,
                    competitor_observations,
                    pilot_experiments,
                    pilot_evidence,
                    financial_scenarios,
                    orders,
                    inventory_stock,
                    documents,
                    referrals,
                    daily_actions,
                    consents
                TO sahayak_app;

                -- Strictly append-only ledger, audit log, and telemetry
                GRANT SELECT, INSERT ON
                    transactions,
                    audit_events,
                    telemetry_events
                TO sahayak_app;
                REVOKE UPDATE, DELETE ON
                    transactions,
                    audit_events,
                    telemetry_events
                FROM sahayak_app;

                -- Strictly read-only verified policy corpus and district directory
                GRANT SELECT ON
                    scheme_rules,
                    policy_chunks,
                    support_resources
                TO sahayak_app;
                REVOKE INSERT, UPDATE, DELETE ON
                    scheme_rules,
                    policy_chunks,
                    support_resources
                FROM sahayak_app;

                GRANT EXECUTE ON FUNCTION auth_lookup_founder_by_phone_hash(TEXT) TO sahayak_app;
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    op.execute("DROP FUNCTION IF EXISTS auth_lookup_founder_by_phone_hash(TEXT)")
    for table in (
        "telemetry_events",
        "audit_events",
        "daily_actions",
        "referrals",
        "consents",
        "support_resources",
        "policy_chunks",
        "scheme_rules",
        "documents",
        "transactions",
        "inventory_stock",
        "orders",
        "financial_scenarios",
        "pilot_evidence",
        "pilot_experiments",
        "competitor_observations",
        "founder_context",
        "founders",
    ):
        op.drop_table(table)
