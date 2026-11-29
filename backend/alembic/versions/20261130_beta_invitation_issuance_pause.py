import sqlalchemy as sa
from alembic import op

revision = "20261130_beta_invite_pause"
down_revision = "20261129_support_feedback"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "beta_campaigns",
        sa.Column("issuance_paused", sa.Boolean(), server_default=sa.false(), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("beta_campaigns", "issuance_paused")
