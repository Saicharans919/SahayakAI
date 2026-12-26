"""Inactive exact two-routine definer boundary after staged 0009."""
from alembic import context,op
from app.services.blueprint import venture_definer_boundary_stage as stage

revision="0009a_venture_definer_boundary"
down_revision="0009_venture_expense_authority"
branch_labels=None
depends_on=None


def upgrade():
    stage.install(op,context)


def downgrade():
    stage.refuse_downgrade()
