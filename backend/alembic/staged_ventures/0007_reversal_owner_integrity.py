"""Proposed inactive reversal-integrity revision. Do not register or run."""
from alembic import op, context
from app.services.blueprint import reversal_migration_stage as stage

revision = "0007_reversal_owner_integrity"
down_revision = "0006_reversal_target_index"
branch_labels = None
depends_on = None


def upgrade():
    stage.install_reversal_integrity(op, context)


def downgrade():
    stage.refuse_downgrade()
