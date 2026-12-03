"""Members' optional two-step sign-in (stage 30c, D181).

- `member_two_step`: the authenticator's secret, encrypted as staff secrets are (AES-256-GCM, a
  key derived from APP_SECRET_KEY under its own label, the user ID as associated data); pending
  until the member enters a first code from it (`confirmed_at`), and the last time step accepted,
  so a code never works twice.
- `member_recovery_codes`: ten single-use codes per set, HMAC'd under their own key.

Both go with the account (ON DELETE CASCADE).
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, ForeignKey, LargeBinary, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, CreatedAtMixin


class MemberTwoStep(Base):
    __tablename__ = "member_two_step"
    __table_args__ = (CheckConstraint("octet_length(secret_enc) BETWEEN 40 AND 128", name="secret_enc_length"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    secret_enc: Mapped[bytes] = mapped_column(LargeBinary)
    started_at: Mapped[datetime]
    # NULL while the member is setting it up: sign-in asks for a code only once it's confirmed.
    confirmed_at: Mapped[datetime | None]
    # The highest TOTP time step accepted (30-second steps since the epoch).
    last_step: Mapped[int] = mapped_column(BigInteger, server_default=text("0"))


class MemberRecoveryCode(CreatedAtMixin, Base):
    __tablename__ = "member_recovery_codes"
    __table_args__ = (CheckConstraint("octet_length(code_hash) = 32", name="code_hash_length"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    code_hash: Mapped[bytes] = mapped_column(LargeBinary, unique=True)
    used_at: Mapped[datetime | None]
