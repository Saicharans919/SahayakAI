"""Inactive ordinary selected-expense authority after reviewed 0008."""
from alembic import context,op
from app.services.blueprint import venture_expense_authority_stage as stage

revision="0009_venture_expense_authority"
down_revision="0008_venture_selection_authority"
branch_labels=None
depends_on=None


def upgrade():
    stage.install(op,context)


def downgrade():
    stage.refuse_downgrade()
