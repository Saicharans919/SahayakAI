"""Proposed inactive reversal-integrity revision. Do not register or run."""
from alembic import op, context
from app.services.blueprint import reversal_migration_stage as stage

revision = "0006_reversal_target_index"
down_revision = "0005_venture_scope_tables"
branch_labels = None
depends_on = None


def upgrade():
    stage.verify_reversal_index(op, context)


def downgrade():
    stage.refuse_downgrade()
