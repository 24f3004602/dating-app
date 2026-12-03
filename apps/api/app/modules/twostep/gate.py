"""The second step's place in every sign-in (stage 30c, D181).

Every way into an existing account (the password, `/restore`, Google, a Google sign-up finished
twice) asks `required` before it opens a session. For an account with two-step sign-in on, the
answer is a ticket in a 401 `second_step_required` problem instead of a session: the app asks
for a code and finishes at `POST /v1/auth/second-step`. An app from before two-step sign-in
shows the problem's words, which say to update it.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.errors import ApiError
from app.modules.twostep.models import MemberTwoStep
from app.modules.twostep.tickets import TTL_S, SecondStepTickets


async def is_on(session: AsyncSession, user_id: uuid.UUID) -> bool:
    """Two-step sign-in set up and confirmed (one still being set up asks nothing yet)."""
    stmt = select(MemberTwoStep.user_id).where(
        MemberTwoStep.user_id == user_id, MemberTwoStep.confirmed_at.is_not(None)
    )
    return (await session.execute(stmt)).scalar_one_or_none() is not None


async def required(
    tickets: SecondStepTickets, user_id: uuid.UUID, *, restore: bool, via: str, now: datetime
) -> ApiError:
    """The problem to raise: a ticket for the code, good for five minutes."""
    ticket = await tickets.create(user_id, restore=restore, via=via)
    return ApiError(
        401, "second_step_required",
        "Enter the code from your authenticator app. If the app doesn't ask for one, update it first.",
        extra={"ticket": ticket, "expires_at": (now + timedelta(seconds=TTL_S)).isoformat()},
    )  # fmt: skip
