"""Proposed inactive revision: attest the existing exact concurrently built index.

Deliberately outside Alembic's active versions directory. No upgrade here until
separately approved activation and independent preflight.
"""
from alembic import op, context
from app.services.blueprint import venture_migration_stage as stage

revision = "0004_venture_owner_tx_index"
down_revision = "0003_archetypes_and_udhaar"
branch_labels = None
depends_on = None


def upgrade():
    stage.verify_existing_index(op, context)


def downgrade():
    stage.refuse_downgrade()
