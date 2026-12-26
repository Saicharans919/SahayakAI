"""Proposed inactive revision: three additive venture sidecar tables only.

No business rows, backfill, writer permissions or activation.
"""
from alembic import op, context
from app.services.blueprint import venture_migration_stage as stage

revision = "0005_venture_scope_tables"
down_revision = "0004_venture_owner_tx_index"
branch_labels = None
depends_on = None


def upgrade():
    stage.install_sidecars(op, context)


def downgrade():
    stage.refuse_downgrade()
