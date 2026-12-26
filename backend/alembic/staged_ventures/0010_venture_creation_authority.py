"""Inactive successor to exact staged 0009a definer boundary. Do not register automatically."""
from alembic import context, op
from app.services.blueprint import venture_creation_authority_stage as stage

revision = "0010_venture_creation_authority"
down_revision = "0009a_venture_definer_boundary"
branch_labels = None
depends_on = None


def upgrade():
    stage.install(op, context)


def downgrade():
    stage.refuse_downgrade()
