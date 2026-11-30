"""Live's nudity check (stage 29c, D167): which calls it runs in, its flags, and its reports' frames.

- `calls.checked`: the check runs in this call (strangers only, never members with an open match).
- `live_check_flags`: each firing on someone's video: a warning, or the hold after one.
- `reports.source`: a member's report, or the check's.
- `report_frames`: up to 3 still frames the check kept for a hold (admins only; deleted 30 days
  after the decision, 90 days after they were taken at the latest).

Revision ID: 0024
Revises: 0023
Create Date: 2026-11-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from migrations.helpers import runtime_role

revision: str = "0024"
down_revision: str | None = "0023"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("calls", sa.Column("checked", sa.Boolean(), nullable=False, server_default=sa.text("false")))
    op.add_column("reports", sa.Column("source", sa.String(16), nullable=False, server_default=sa.text("'member'")))
    op.create_check_constraint(op.f("ck_reports_source"), "reports", "source IN ('member', 'live_check')")

    op.create_table(
        "live_check_flags",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("call_id", sa.Uuid(), nullable=False),
        sa.Column("subject_id", sa.Uuid(), nullable=False),
        sa.Column("reporter_id", sa.Uuid(), nullable=True),
        sa.Column("outcome", sa.String(16), nullable=False),
        sa.Column("score", sa.Float(), nullable=False),
        sa.Column("report_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_live_check_flags"),
        sa.UniqueConstraint("call_id", "subject_id", "outcome", name="uq_live_check_flags_call_id_subject_id_outcome"),
        sa.ForeignKeyConstraint(
            ["call_id"], ["calls.id"], name="fk_live_check_flags_call_id_calls", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["subject_id"], ["users.id"], name="fk_live_check_flags_subject_id_users", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["reporter_id"], ["users.id"], name="fk_live_check_flags_reporter_id_users", ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["report_id"], ["reports.id"], name="fk_live_check_flags_report_id_reports", ondelete="SET NULL"
        ),
        sa.CheckConstraint("outcome IN ('warned', 'held')", name=op.f("ck_live_check_flags_outcome")),
        sa.CheckConstraint("score >= 0 AND score <= 1", name=op.f("ck_live_check_flags_score_range")),
        sa.CheckConstraint(
            "outcome = 'held' OR report_id IS NULL", name=op.f("ck_live_check_flags_report_only_when_held")
        ),
    )
    op.create_index("ix_live_check_flags_subject_id_created_at", "live_check_flags", ["subject_id", "created_at"])
    op.create_index("ix_live_check_flags_reporter_id", "live_check_flags", ["reporter_id"])
    op.create_index("ix_live_check_flags_report_id", "live_check_flags", ["report_id"])

    op.create_table(
        "report_frames",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("report_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False),
        sa.Column("storage_key", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_report_frames"),
        sa.UniqueConstraint("report_id", "position", name="uq_report_frames_report_id_position"),
        sa.UniqueConstraint("storage_key", name="uq_report_frames_storage_key"),
        sa.ForeignKeyConstraint(
            ["report_id"], ["reports.id"], name="fk_report_frames_report_id_reports", ondelete="CASCADE"
        ),
        sa.CheckConstraint("position BETWEEN 1 AND 3", name=op.f("ck_report_frames_position_range")),
    )
    role = runtime_role()
    op.execute(f'GRANT SELECT, INSERT, UPDATE, DELETE ON live_check_flags TO "{role}"')
    op.execute(f'GRANT SELECT, INSERT, UPDATE, DELETE ON report_frames TO "{role}"')


def downgrade() -> None:
    op.drop_table("report_frames")
    op.drop_table("live_check_flags")
    op.drop_constraint(op.f("ck_reports_source"), "reports", type_="check")
    op.drop_column("reports", "source")
    op.drop_column("calls", "checked")
