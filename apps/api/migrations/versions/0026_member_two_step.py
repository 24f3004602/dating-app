"""Members' optional two-step sign-in (stage 30c, D181): the authenticator's secret, encrypted,
and recovery codes, HMAC'd; both go with the account.

Revision ID: 0026
Revises: 0025
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from migrations.helpers import runtime_role

revision: str = "0026"
down_revision: str | None = "0025"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "member_two_step",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("secret_enc", sa.LargeBinary(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_step", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
        sa.PrimaryKeyConstraint("user_id", name="pk_member_two_step"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_member_two_step_user_id_users", ondelete="CASCADE"),
        sa.CheckConstraint(
            "octet_length(secret_enc) BETWEEN 40 AND 128", name=op.f("ck_member_two_step_secret_enc_length")
        ),
    )
    op.create_table(
        "member_recovery_codes",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("code_hash", sa.LargeBinary(), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_member_recovery_codes"),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="fk_member_recovery_codes_user_id_users", ondelete="CASCADE"
        ),
        sa.UniqueConstraint("code_hash", name="uq_member_recovery_codes_code_hash"),
        sa.CheckConstraint("octet_length(code_hash) = 32", name=op.f("ck_member_recovery_codes_code_hash_length")),
    )
    op.create_index("ix_member_recovery_codes_user_id", "member_recovery_codes", ["user_id"])
    op.execute(f'GRANT SELECT, INSERT, UPDATE, DELETE ON member_two_step, member_recovery_codes TO "{runtime_role()}"')


def downgrade() -> None:
    op.drop_table("member_recovery_codes")
    op.drop_table("member_two_step")
