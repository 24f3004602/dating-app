"""Members' optional two-step sign-in (stage 30c, D181; the owner's request, 2026-12-03).

1. **Set up** (signed in, the password asked again): a new authenticator key, kept encrypted and
   pending; the first code from it confirms it and returns ten recovery codes, once. Other
   devices are signed out (they signed in without a code), and the member is emailed.
2. **Sign in**: every way into the account (password, `/restore`, Google) ends in a ticket rather
   than a session (gate.py); `complete` takes the ticket and a code from the authenticator (each
   works once) or a recovery code (each works once) and opens the session.
3. **Turn off** or **new recovery codes**: the password asked again; the member is emailed.

Wrong codes count per ticket (5) and per account (10 a day); the tenth emails the member, since
someone has their password. Forgotten everything? Email support from the account's address; the
operator checks and turns it off (`datingapp-api two-step-off`, deploy.md). Accounts that sign in
only with Google have no password to stand beside: Google's own 2-Step Verification protects them.
"""

from __future__ import annotations

import enum
import uuid
from datetime import datetime

from cryptography.exceptions import InvalidTag
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.errors import ApiError
from app.jobs import JobQueue
from app.modules.accounts.models import UNUSABLE_PASSWORD, User
from app.modules.audit.service import record
from app.modules.auth.models import Session
from app.modules.auth.schemas import SessionOut
from app.modules.auth.service import (
    SEND_NOTICE,
    AuthContext,
    Notice,
    may_sign_in,
    open_session,
    restore_account,
    revoke_all_sessions,
)
from app.modules.staff import crypto
from app.modules.twostep.models import MemberRecoveryCode, MemberTwoStep
from app.modules.twostep.schemas import RecoveryCodesOut, SecondStepIn, SetupOut, TwoStepOut
from app.modules.twostep.tickets import SecondStepTickets
from app.ratelimit import Limit

SECRET_LABEL = "member-totp-secret"  # noqa: S105 - a key-derivation label, not a secret
RECOVERY_LABEL = "member-recovery-code"
PASSWORD_ATTEMPTS = Limit("two_step_password", 10, 3600)
CONFIRM_ATTEMPTS = Limit("two_step_confirm", 10, 900)
SECOND_STEP_FAILURES = Limit("second_step_failures", 10, 86_400)


def _app_secret(ctx: AuthContext) -> str:
    return ctx.settings.app_secret_key.get_secret_value()


def _audit(session: AsyncSession, action: str, user_id: uuid.UUID, *, actor: uuid.UUID | None) -> None:
    record(session, action, actor=actor, target_type="user", target_id=user_id)


async def _notify(ctx: AuthContext, session: AsyncSession, user_id: uuid.UUID, notice: Notice) -> None:
    await ctx.jobs.defer(session, SEND_NOTICE, user_id=str(user_id), kind=notice.value)


async def _row(session: AsyncSession, user_id: uuid.UUID, *, lock: bool = False) -> MemberTwoStep | None:
    stmt = select(MemberTwoStep).where(MemberTwoStep.user_id == user_id)
    return (await session.execute(stmt.with_for_update() if lock else stmt)).scalar_one_or_none()


async def _codes_left(session: AsyncSession, user_id: uuid.UUID) -> int:
    stmt = select(func.count()).where(MemberRecoveryCode.user_id == user_id, MemberRecoveryCode.used_at.is_(None))
    return int((await session.execute(stmt)).scalar_one())


def _has_password(user: User) -> bool:
    return user.password_hash != UNUSABLE_PASSWORD


async def _password_again(ctx: AuthContext, session: AsyncSession, user: User, password: str) -> None:
    """The password asked again before anything changes how the account signs in."""
    await ctx.limiter.hit(PASSWORD_ATTEMPTS, str(user.id))
    if not _has_password(user):
        raise ApiError(
            409, "two_step_needs_password",
            "This account signs in with Google. Turn on 2-Step Verification in your Google account instead.",
        )  # fmt: skip
    if not ctx.passwords.verify(user.password_hash, password):
        _audit(session, "two_step.password_failed", user.id, actor=user.id)
        await session.commit()
        raise ApiError(403, "password_incorrect", "That password isn't right.")


async def _new_recovery_codes(ctx: AuthContext, session: AsyncSession, user_id: uuid.UUID) -> list[str]:
    await session.execute(delete(MemberRecoveryCode).where(MemberRecoveryCode.user_id == user_id))
    codes = crypto.new_recovery_codes()
    for code in codes:
        digest = crypto.recovery_code_hash(_app_secret(ctx), user_id, code, label=RECOVERY_LABEL)
        session.add(MemberRecoveryCode(user_id=user_id, code_hash=digest))
    return codes


# --- where it stands ---------------------------------------------------------------


async def status(session: AsyncSession, user: User) -> TwoStepOut:
    row = await _row(session, user.id)
    on = row is not None and row.confirmed_at is not None
    return TwoStepOut(
        available=_has_password(user),
        on=on,
        on_since=row.confirmed_at if row is not None else None,
        recovery_codes_left=await _codes_left(session, user.id) if on else 0,
    )


# --- 1. setting it up ----------------------------------------------------------------


async def start(ctx: AuthContext, session: AsyncSession, user: User, password: str) -> SetupOut:
    """A new key, pending until a code from it arrives (a second start replaces it)."""
    now = ctx.clock()
    await _password_again(ctx, session, user, password)
    row = await _row(session, user.id, lock=True)
    if row is not None and row.confirmed_at is not None:
        raise ApiError(409, "two_step_on", "Two-step sign-in is already on.")
    secret = crypto.new_totp_secret()
    blob = crypto.encrypt_secret(_app_secret(ctx), user.id, secret, label=SECRET_LABEL)
    if row is None:
        session.add(MemberTwoStep(user_id=user.id, secret_enc=blob, started_at=now, last_step=0))
    else:
        row.secret_enc, row.started_at, row.last_step = blob, now, 0
    _audit(session, "two_step.started", user.id, actor=user.id)
    account = user.email_normalized
    await session.commit()
    uri = crypto.provisioning_uri(secret, account, ctx.settings.brand_name)
    return SetupOut(secret=secret, otpauth_uri=uri, account=account)


async def confirm(
    ctx: AuthContext, session: AsyncSession, user: User, current: uuid.UUID, code: str
) -> tuple[RecoveryCodesOut, list[uuid.UUID]]:
    """The first code from the new key turns two-step sign-in on. Returns the recovery codes and
    the other sessions it signed out (for their realtime connections)."""
    now = ctx.clock()
    await ctx.limiter.hit(CONFIRM_ATTEMPTS, str(user.id))
    row = await _row(session, user.id, lock=True)
    if row is None:
        raise ApiError(409, "two_step_not_started", "Start setting up two-step sign-in first.")
    if row.confirmed_at is not None:
        raise ApiError(409, "two_step_on", "Two-step sign-in is already on.")
    try:
        secret = crypto.decrypt_secret(_app_secret(ctx), user.id, row.secret_enc, label=SECRET_LABEL)
    except InvalidTag as exc:
        raise ApiError(409, "two_step_not_started", "Start setting up two-step sign-in again.") from exc
    step = crypto.matching_step(secret, code, now, 0)
    if step is None:
        _audit(session, "two_step.confirm_failed", user.id, actor=user.id)
        await session.commit()
        raise ApiError(400, "code_invalid", "That code didn't work. Check the time on your phone and try the next one.")
    row.confirmed_at, row.last_step = now, step
    codes = await _new_recovery_codes(ctx, session, user.id)
    others = (
        (
            await session.execute(
                update(Session)
                .where(Session.user_id == user.id, Session.id != current, Session.revoked_at.is_(None))
                .values(revoked_at=now)
                .returning(Session.id)
            )
        )
        .scalars()
        .all()
    )
    _audit(session, "two_step.on", user.id, actor=user.id)
    await _notify(ctx, session, user.id, Notice.two_step_on)
    await session.commit()
    return RecoveryCodesOut(recovery_codes=codes), list(others)


# --- 3. turning it off, new recovery codes -------------------------------------------


async def turn_off(ctx: AuthContext, session: AsyncSession, user: User, password: str) -> None:
    await _password_again(ctx, session, user, password)
    row = await _row(session, user.id, lock=True)
    if row is None:
        return  # already off: nothing to do, nothing to tell
    was_on = row.confirmed_at is not None
    await session.delete(row)
    await session.execute(delete(MemberRecoveryCode).where(MemberRecoveryCode.user_id == user.id))
    if was_on:
        _audit(session, "two_step.off", user.id, actor=user.id)
        await _notify(ctx, session, user.id, Notice.two_step_off)
    await session.commit()


async def new_codes(ctx: AuthContext, session: AsyncSession, user: User, password: str) -> RecoveryCodesOut:
    await _password_again(ctx, session, user, password)
    row = await _row(session, user.id, lock=True)
    if row is None or row.confirmed_at is None:
        raise ApiError(409, "two_step_off", "Two-step sign-in is off.")
    codes = await _new_recovery_codes(ctx, session, user.id)
    _audit(session, "two_step.recovery_codes_new", user.id, actor=user.id)
    await _notify(ctx, session, user.id, Notice.recovery_codes_new)
    await session.commit()
    return RecoveryCodesOut(recovery_codes=codes)


# --- 2. signing in ---------------------------------------------------------------------


def _ticket_invalid() -> ApiError:
    return ApiError(400, "ticket_invalid", "This sign-in has expired. Sign in again.")


async def _code_ok(ctx: AuthContext, session: AsyncSession, row: MemberTwoStep, code: str, now: datetime) -> bool:
    """A code from the authenticator, later than the last one used, or an unused recovery code."""
    if code.isdigit():
        try:
            secret = crypto.decrypt_secret(_app_secret(ctx), row.user_id, row.secret_enc, label=SECRET_LABEL)
        except InvalidTag:
            return False
        step = crypto.matching_step(secret, code, now, row.last_step)
        if step is None:
            return False
        row.last_step = step
        return True
    digest = crypto.recovery_code_hash(_app_secret(ctx), row.user_id, code, label=RECOVERY_LABEL)
    used = (
        await session.execute(
            select(MemberRecoveryCode)
            .where(
                MemberRecoveryCode.user_id == row.user_id,
                MemberRecoveryCode.code_hash == digest,
                MemberRecoveryCode.used_at.is_(None),
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if used is None:
        return False
    used.used_at = now
    _audit(session, "two_step.recovery_code_used", row.user_id, actor=row.user_id)
    return True


async def complete(
    ctx: AuthContext, session: AsyncSession, tickets: SecondStepTickets, data: SecondStepIn, user_agent: str | None
) -> SessionOut:
    now = ctx.clock()
    ticket = await tickets.get(data.ticket)
    if ticket is None:
        raise _ticket_invalid()
    failures = str(ticket.user_id)
    await ctx.limiter.check(SECOND_STEP_FAILURES, failures)
    user = (
        await session.execute(select(User).where(User.id == ticket.user_id).with_for_update(key_share=True))
    ).scalar_one_or_none()
    row = await _row(session, ticket.user_id, lock=True)
    if user is None or row is None or row.confirmed_at is None:
        await tickets.consume(data.ticket)  # deleted, or two-step turned off since: sign in again
        raise _ticket_invalid()
    restoring = may_sign_in(user, restore=ticket.restore)  # suspended or deleted since the password

    if not await _code_ok(ctx, session, row, data.code, now):
        _audit(session, "two_step.failed", user.id, actor=None)
        await session.commit()
        await ctx.limiter.record(SECOND_STEP_FAILURES, failures)
        await tickets.failed(data.ticket)
        try:
            await ctx.limiter.check(SECOND_STEP_FAILURES, failures)
        except ApiError:
            # That was the tenth: someone has the password. Tell the member, once a window.
            _audit(session, "two_step.paused", user.id, actor=None)
            await _notify(ctx, session, user.id, Notice.second_step_failing)
            await session.commit()
        raise ApiError(
            400, "code_invalid", "That code didn't work. Check the time on your phone, or use a recovery code."
        )

    if restoring:
        restore_account(session, user)
    out = open_session(ctx, session, user, now, user_agent)
    _audit(session, "auth.google_login" if ticket.via == "google" else "auth.login", user.id, actor=user.id)
    await session.commit()
    await tickets.consume(data.ticket)
    return out


# --- the operator, for a member who lost both the authenticator and the codes -----------


class OperatorOutcome(enum.StrEnum):
    no_account = "no_account"
    already_off = "already_off"
    would_turn_off = "would_turn_off"
    turned_off = "turned_off"


async def turn_off_by_operator(
    session: AsyncSession, jobs: JobQueue, email: str, now: datetime, *, apply: bool
) -> tuple[OperatorOutcome, uuid.UUID | None]:
    """`datingapp-api two-step-off`: only after the operator has checked the request came from
    the account's own address (deploy.md). Signs the account out everywhere and emails it, so a
    request that wasn't theirs is noticed. Without `apply`, only says what it would do."""
    user = (await session.execute(select(User).where(User.email_normalized == email))).scalar_one_or_none()
    if user is None:
        return OperatorOutcome.no_account, None
    row = await _row(session, user.id, lock=True)
    if row is None or row.confirmed_at is None:
        return OperatorOutcome.already_off, user.id
    if not apply:
        return OperatorOutcome.would_turn_off, user.id
    await session.delete(row)
    await session.execute(delete(MemberRecoveryCode).where(MemberRecoveryCode.user_id == user.id))
    await revoke_all_sessions(session, user.id, now)
    record(session, "two_step.off", actor=None, target_type="user", target_id=user.id, via="operator")
    await jobs.defer(session, SEND_NOTICE, user_id=str(user.id), kind=Notice.two_step_off.value)
    await session.commit()
    return OperatorOutcome.turned_off, user.id
