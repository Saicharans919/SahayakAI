"""Inactive, separately reviewed venture catalogue/selection authority. Never register automatically."""
from alembic import context, op
from app.services.blueprint import venture_selection_authority_stage as stage

revision = "0008_venture_selection_authority"
down_revision = "0007_reversal_owner_integrity"
branch_labels = None
depends_on = None


def upgrade():
    stage.install(op, context)


def downgrade():
    stage.refuse_downgrade()
