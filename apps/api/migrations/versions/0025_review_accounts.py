"""Review accounts (stage 27d, D178): an account an app store's reviewers sign in with.

- `users.review_account`: never shown to anyone (introductions, likes, Live), its likes never
  announced, never paired in Live. Made by `datingapp-api review-account`; deleted like any account.

Revision ID: 0025
Revises: 0024
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0025"
down_revision: str | None = "0024"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("review_account", sa.Boolean(), nullable=False, server_default=sa.text("false")))


def downgrade() -> None:
    op.drop_column("users", "review_account")
