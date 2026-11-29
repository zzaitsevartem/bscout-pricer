import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "20261128_beta_campaign_invites"
down_revision = "20261121_payment_periods"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "beta_campaigns",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("capacity", sa.Integer(), nullable=False, server_default="400"),
        sa.Column("beta_ends_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("capacity > 0", name="ck_beta_campaign_capacity_positive"),
    )
    op.execute("INSERT INTO beta_campaigns (id, capacity) VALUES (1, 400)")
    op.create_table(
        "beta_seats",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("email", postgresql.CITEXT(), nullable=False),
        sa.Column("accepted_user_id", sa.Integer(), nullable=True),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("access_revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["accepted_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("email", name="uq_beta_seats_email"),
    )
    op.create_index("ix_beta_seats_accepted_user_id", "beta_seats", ["accepted_user_id"])
    op.create_table(
        "beta_invitations",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("seat_id", sa.Integer(), nullable=False),
        sa.Column("token_digest", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["seat_id"], ["beta_seats.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_digest", name="uq_beta_invitations_token_digest"),
    )
    op.create_index("ix_beta_invitations_seat_id", "beta_invitations", ["seat_id"])
    op.create_table(
        "beta_campaign_events",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("seat_id", sa.Integer(), nullable=False),
        sa.Column("invitation_id", sa.Integer(), nullable=True),
        sa.Column("actor_user_id", sa.Integer(), nullable=True),
        sa.Column("event_type", sa.String(length=32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["seat_id"], ["beta_seats.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["invitation_id"], ["beta_invitations.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_beta_campaign_events_seat_id", "beta_campaign_events", ["seat_id"])


def downgrade() -> None:
    op.drop_index("ix_beta_campaign_events_seat_id", table_name="beta_campaign_events")
    op.drop_table("beta_campaign_events")
    op.drop_index("ix_beta_invitations_seat_id", table_name="beta_invitations")
    op.drop_table("beta_invitations")
    op.drop_index("ix_beta_seats_accepted_user_id", table_name="beta_seats")
    op.drop_table("beta_seats")
    op.drop_table("beta_campaigns")
