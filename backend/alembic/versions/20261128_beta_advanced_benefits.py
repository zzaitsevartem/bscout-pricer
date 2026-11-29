import sqlalchemy as sa
from alembic import op

revision = "20261128_beta_advanced_benefits"
down_revision = "20261128_beta_campaign_invites"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("beta_seats", sa.Column("benefits_version", sa.String(32), nullable=True))
    op.add_column(
        "beta_seats", sa.Column("first_payment_discount_percent", sa.Integer(), nullable=True)
    )
    op.add_column("beta_seats", sa.Column("gift_month_after_payments", sa.Integer(), nullable=True))
    op.execute(
        """
        UPDATE beta_seats
        SET benefits_version = 'advanced-beta-v1',
            first_payment_discount_percent = 70,
            gift_month_after_payments = 11
        WHERE accepted_at IS NOT NULL
        """
    )
    op.create_check_constraint(
        "ck_beta_seats_discount_percent",
        "beta_seats",
        "first_payment_discount_percent IS NULL OR "
        "first_payment_discount_percent BETWEEN 0 AND 100",
    )
    op.create_check_constraint(
        "ck_beta_seats_gift_payment_count",
        "beta_seats",
        "gift_month_after_payments IS NULL OR gift_month_after_payments > 0",
    )


def downgrade() -> None:
    op.drop_constraint("ck_beta_seats_gift_payment_count", "beta_seats", type_="check")
    op.drop_constraint("ck_beta_seats_discount_percent", "beta_seats", type_="check")
    op.drop_column("beta_seats", "gift_month_after_payments")
    op.drop_column("beta_seats", "first_payment_discount_percent")
    op.drop_column("beta_seats", "benefits_version")
