"""Command line: `datingapp-api serve | worker | seed-dev | staff-enrollment | invite | waitlist | delete-account |
review-account | two-step-off`."""

from __future__ import annotations

import argparse
import asyncio
import sys
import uuid
from collections.abc import Callable, Coroutine
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Any

import uvicorn
from sqlalchemy import func, insert, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.db import create_engine, create_session_factory
from app.fixtures import PROFILES, seed_discovery_fixtures
from app.modules.accounts.models import UNUSABLE_PASSWORD, User, UserRole, UserStatus
from app.modules.audit.models import AuditLog
from app.modules.auth.crypto import derive_key
from app.providers.storage import ObjectStorage, create_storage

# RFC 2606 reserves `.invalid`: these addresses can never receive mail.
FIXTURE_EMAIL_DOMAIN = "fixture.invalid"


@dataclass(frozen=True)
class Fixture:
    handle: str
    role: UserRole
    status: UserStatus
    birthdate: date

    @property
    def email(self) -> str:
        return f"{self.handle}@{FIXTURE_EMAIL_DOMAIN}"


# Development fixtures only. Every one is labelled by its handle and its
# undeliverable domain, and none can log in (unusable password).
FIXTURES: tuple[Fixture, ...] = (
    Fixture("fixture-member-01", UserRole.member, UserStatus.active, date(1996, 5, 14)),
    Fixture("fixture-member-02", UserRole.member, UserStatus.active, date(1999, 11, 2)),
    Fixture("fixture-member-03", UserRole.member, UserStatus.pending, date(2001, 1, 20)),
    Fixture("fixture-member-04", UserRole.member, UserStatus.suspended, date(1993, 8, 30)),
    Fixture("fixture-moderator-01", UserRole.moderator, UserStatus.active, date(1990, 3, 3)),
    Fixture("fixture-admin-01", UserRole.admin, UserStatus.active, date(1988, 12, 12)),
)


class SeedRefusedError(RuntimeError):
    pass


async def seed_dev(session: AsyncSession, settings: Settings, storage: ObjectStorage) -> int:
    """Create the labelled fixtures. Idempotent. Returns how many accounts were new."""
    if settings.is_deployed:
        raise SeedRefusedError(f"refusing to seed fixtures in {settings.app_env}")
    now = datetime.now(UTC)
    created = 0
    for f in FIXTURES:
        stmt = (
            pg_insert(User)
            .values(
                email_normalized=f.email,
                password_hash=UNUSABLE_PASSWORD,
                birthdate=f.birthdate,
                status=f.status,
                role=f.role,
                email_verified_at=now if f.status is not UserStatus.pending else None,
            )
            .on_conflict_do_nothing(index_elements=[User.email_normalized])
            .returning(User.id)
        )
        if (await session.execute(stmt)).scalar_one_or_none() is not None:
            created += 1
    created += await seed_discovery_fixtures(session, storage, now)
    await session.execute(
        insert(AuditLog).values(
            action="dev.seed", details={"created": created, "fixtures": len(FIXTURES) + len(PROFILES)}
        )
    )
    await session.commit()
    return created


async def count_fixtures(session: AsyncSession) -> int:
    stmt = select(func.count()).select_from(User).where(User.email_normalized.like(f"%@{FIXTURE_EMAIL_DOMAIN}"))
    return int((await session.execute(stmt)).scalar_one())


def run_async[T](factory: Callable[[], Coroutine[Any, Any, T]]) -> T:
    # psycopg's async mode cannot use Windows' default Proactor loop.
    loop_factory = asyncio.SelectorEventLoop if sys.platform == "win32" else None
    return asyncio.run(factory(), loop_factory=loop_factory)


def _seed_command(_: argparse.Namespace) -> int:
    settings = get_settings()

    async def go() -> int:
        engine = create_engine(settings)
        storage = create_storage(settings, derive_key(settings.app_secret_key.get_secret_value(), "media-url"))
        try:
            async with create_session_factory(engine)() as session:
                return await seed_dev(session, settings, storage)
        finally:
            await engine.dispose()

    try:
        created = run_async(go)
    except SeedRefusedError as exc:
        print(f"seed-dev: {exc}", file=sys.stderr)
        return 2
    total = len(FIXTURES) + len(PROFILES)
    print(f"seed-dev: {created} new fixture account(s); {total} defined (all @{FIXTURE_EMAIL_DOMAIN}).")
    return 0


def _staff_enrollment_command(args: argparse.Namespace) -> int:
    """Bootstrap or recovery: an enrolment token for a staff account, printed once
    to whoever runs this on the server (D090). It resets that person's authenticator."""
    from sqlalchemy import select  # noqa: PLC0415 - command-only imports

    from app.clock import system_clock  # noqa: PLC0415
    from app.errors import ApiError  # noqa: PLC0415
    from app.modules.staff.service import issue_enrollment  # noqa: PLC0415

    settings = get_settings()
    email = str(args.email).strip().lower()

    async def go() -> tuple[str, datetime] | None:
        engine = create_engine(settings)
        try:
            async with create_session_factory(engine)() as session:
                found = await session.execute(select(User.id).where(User.email_normalized == email))
                user_id = found.scalar_one_or_none()
                if user_id is None:
                    return None
                return await issue_enrollment(session, settings, None, user_id, system_clock())
        finally:
            await engine.dispose()

    try:
        issued = run_async(go)
    except ApiError as exc:
        print(f"staff-enrollment: refused ({exc.code})", file=sys.stderr)
        return 2
    if issued is None:
        print("staff-enrollment: no account with that email", file=sys.stderr)
        return 2
    token, expires = issued
    print(f"staff-enrollment: one-time token (valid until {expires.isoformat()}); give it to them in person:")
    print(token)
    return 0


def _invite_command(args: argparse.Namespace) -> int:
    """The beta's invite list (D096): add, remove or count. Emails are stored as
    keyed hashes only, so the list can't be printed; keep your own copy."""
    from app.clock import system_clock  # noqa: PLC0415 - command-only imports
    from app.modules.auth import service  # noqa: PLC0415
    from app.modules.auth.schemas import normalize_email  # noqa: PLC0415

    settings = get_settings()
    try:
        emails = [normalize_email(e) for e in args.emails]
    except ValueError as exc:
        print(f"invite: {exc}", file=sys.stderr)
        return 2
    if args.action != "count" and not emails:
        print("invite: give at least one email", file=sys.stderr)
        return 2

    async def go() -> str:
        engine = create_engine(settings)
        try:
            async with create_session_factory(engine)() as session:
                now = system_clock()
                if args.action == "add":
                    n = await service.add_invites(session, settings, emails, now)
                    return f"invite: {n} invited for {settings.invite_days} days"
                if args.action == "remove":
                    n = await service.remove_invites(session, settings, emails)
                    return f"invite: {n} removed"
                return f"invite: {await service.live_invites(session, now)} open invite(s)"
        finally:
            await engine.dispose()

    print(run_async(go))
    if not settings.signup_invite_only:
        print("invite: note: SIGNUP_INVITE_ONLY is off, so anyone can sign up here", file=sys.stderr)
    return 0


def _waitlist_command(_: argparse.Namespace) -> int:
    """How many are on the waitlist (D101): counts only, never the addresses."""
    from app.modules.waitlist import service  # noqa: PLC0415 - command-only imports

    settings = get_settings()

    async def go() -> tuple[int, int]:
        engine = create_engine(settings)
        try:
            async with create_session_factory(engine)() as session:
                return await service.counts(session)
        finally:
            await engine.dispose()

    confirmed, waiting = run_async(go)
    print(f"waitlist: {confirmed} confirmed, {waiting} waiting for confirmation")
    return 0


def _review_account_command(args: argparse.Namespace) -> int:
    """An app store's review account (stage 27d, D178): never shown to anyone, its likes never
    announced, never paired in Live. Prints its password once, for Play Console's "App access"
    form; nothing else keeps it. Delete it after the review with `delete-account`."""
    from app.clock import system_clock  # noqa: PLC0415 - command-only imports
    from app.modules.accounts.review import ReviewAccountExistsError, create_review_account  # noqa: PLC0415
    from app.modules.auth.passwords import Passwords  # noqa: PLC0415
    from app.modules.auth.schemas import normalize_email  # noqa: PLC0415

    try:
        email = normalize_email(args.email)
    except ValueError as exc:
        print(f"review-account: {exc}", file=sys.stderr)
        return 2
    settings = get_settings()

    async def go() -> str:
        engine = create_engine(settings)
        storage = create_storage(settings, derive_key(settings.app_secret_key.get_secret_value(), "media-url"))
        try:
            async with create_session_factory(engine)() as session:
                made = await create_review_account(
                    session,
                    settings,
                    storage,
                    Passwords(settings.password_hash_profile),
                    email=email,
                    now=system_clock(),
                )
            return made.password
        finally:
            await engine.dispose()

    try:
        password = run_async(go)
    except ReviewAccountExistsError:
        print(f"review-account: an account already uses {email}; choose another address", file=sys.stderr)
        return 1
    print(f"review-account: made {email}, hidden from every member (D178)")
    print(f"password (shown once; put it in Play Console's App access form): {password}")
    return 0


def _delete_account_command(args: argparse.Namespace) -> int:
    """A deletion request that came by email (D150), from a member who can't sign in.
    Only after confirming it came from the account's own address (deploy.md, "A
    deletion request by email"). Without --yes it only says what it would do."""
    from redis.asyncio import Redis  # noqa: PLC0415 - command-only imports

    from app.clock import system_clock  # noqa: PLC0415
    from app.jobs import JobQueue, get_job_app  # noqa: PLC0415
    from app.modules.auth.schemas import normalize_email  # noqa: PLC0415
    from app.modules.privacy.service import (  # noqa: PLC0415
        OperatorOutcome,
        OperatorRequest,
        announce,
        request_deletion_by_operator,
    )
    from app.realtime import RealtimeHub  # noqa: PLC0415

    try:
        email = normalize_email(args.email)
    except ValueError as exc:
        print(f"delete-account: {exc}", file=sys.stderr)
        return 2
    settings = get_settings()

    async def go() -> OperatorRequest:
        engine = create_engine(settings)
        redis = Redis.from_url(
            settings.redis_url.get_secret_value(),
            socket_connect_timeout=settings.redis_timeout_s,
            socket_timeout=settings.redis_timeout_s,
        )
        try:
            async with create_session_factory(engine)() as session:
                done = await request_deletion_by_operator(
                    session, JobQueue(get_job_app()), email, system_clock(), apply=args.yes
                )
            if done.outcome is OperatorOutcome.requested and done.user_id is not None:
                # As the member's own request does: their connections close, chats close live.
                await announce(RealtimeHub(redis, settings.rate_limit_prefix), done.user_id, done.closed)
            return done
        finally:
            await redis.aclose()
            await engine.dispose()

    done = run_async(go)

    def day(when: datetime | None) -> str:
        local = when.astimezone(settings.tz) if when else None
        return f"{local.day} {local:%B %Y}" if local else "?"

    held = (
        f" {done.open_reports} open report(s) about it can hold the deletion until handled, at most 30 days more."
        if done.open_reports
        else ""
    )
    status = done.status.value if done.status else "?"
    messages = {
        OperatorOutcome.no_account: "no account with that email",
        OperatorOutcome.staff: f"{done.user_id} is a staff account: an admin closes those, not this command",
        OperatorOutcome.unconfirmed: (
            f"{done.user_id} never confirmed its email, so it can't be used; it is deleted"
            f" automatically after {day(done.deleted_after)} (India date). Nothing changed."
        ),
        OperatorOutcome.already_waiting: (
            f"{done.user_id} is already waiting to be deleted: after {day(done.deleted_after)} (India date).{held}"
        ),
        OperatorOutcome.would_delete: (
            f"{done.user_id} ({status}) would be hidden and signed out now, and deleted after"
            f" {day(done.deleted_after)} (India date).{held} Nothing changed: add --yes to do it."
        ),
        OperatorOutcome.requested: (
            f"{done.user_id} ({status}) is hidden and signed out, and is deleted after"
            f" {day(done.deleted_after)} (India date).{held} Reply to their email with that date."
        ),
    }
    failed = done.outcome in (OperatorOutcome.no_account, OperatorOutcome.staff)
    print(f"delete-account: {messages[done.outcome]}", file=sys.stderr if failed else sys.stdout)
    return 2 if failed else 0


def _two_step_off_command(args: argparse.Namespace) -> int:
    """Two-step sign-in off for a member who lost both the authenticator and the recovery codes
    (D181). Only after confirming the request came from the account's own address (deploy.md,
    "Two-step sign-in, lost"). Without --yes it only says what it would do."""
    from app.clock import system_clock  # noqa: PLC0415 - command-only imports
    from app.jobs import JobQueue, get_job_app  # noqa: PLC0415
    from app.modules.auth.schemas import normalize_email  # noqa: PLC0415
    from app.modules.twostep.service import OperatorOutcome, turn_off_by_operator  # noqa: PLC0415

    try:
        email = normalize_email(args.email)
    except ValueError as exc:
        print(f"two-step-off: {exc}", file=sys.stderr)
        return 2
    settings = get_settings()

    async def go() -> tuple[OperatorOutcome, uuid.UUID | None]:
        engine = create_engine(settings)
        try:
            async with create_session_factory(engine)() as session:
                return await turn_off_by_operator(
                    session, JobQueue(get_job_app()), email, system_clock(), apply=args.yes
                )
        finally:
            await engine.dispose()

    outcome, user_id = run_async(go)
    messages = {
        OperatorOutcome.no_account: "no account with that email",
        OperatorOutcome.already_off: f"{user_id} doesn't use two-step sign-in: nothing to do",
        OperatorOutcome.would_turn_off: (
            f"{user_id} would have two-step sign-in turned off, every device signed out and an email sent."
            " Nothing changed: add --yes to do it."
        ),
        OperatorOutcome.turned_off: (
            f"{user_id}: two-step sign-in is off, every device is signed out, and the member was emailed."
            " They sign in with the password now, and can set it up again."
        ),
    }
    failed = outcome is OperatorOutcome.no_account
    print(f"two-step-off: {messages[outcome]}", file=sys.stderr if failed else sys.stdout)
    return 2 if failed else 0


def _worker_command(_: argparse.Namespace) -> int:
    from app.clock import system_clock  # noqa: PLC0415 - worker-only imports
    from app.jobs import WorkerContext, get_job_app, open_worker_pool, set_worker_context  # noqa: PLC0415
    from app.logs import configure_logging  # noqa: PLC0415
    from app.modules.auth.crypto import derive_key  # noqa: PLC0415
    from app.providers.email import create_email_sender  # noqa: PLC0415
    from app.providers.payments import create_payments  # noqa: PLC0415
    from app.providers.push import create_push_sender  # noqa: PLC0415
    from app.providers.storage import create_storage  # noqa: PLC0415

    settings = get_settings()
    configure_logging(settings.log_level, settings.log_json)

    async def go() -> None:
        engine = create_engine(settings)
        set_worker_context(
            WorkerContext(
                settings=settings,
                session_factory=create_session_factory(engine),
                email_sender=create_email_sender(settings),
                clock=system_clock,
                storage=create_storage(settings, derive_key(settings.app_secret_key.get_secret_value(), "media-url")),
                push=create_push_sender(settings),
                payments=create_payments(settings),
            )
        )
        job_app = get_job_app()
        pool = await open_worker_pool(settings)
        try:
            async with job_app.open_async(pool=pool):
                # Signal handlers need loop.add_signal_handler, which Windows lacks.
                await job_app.run_worker_async(
                    install_signal_handlers=sys.platform != "win32", delete_jobs="successful"
                )
        finally:
            set_worker_context(None)
            await pool.close()
            await engine.dispose()

    run_async(go)
    return 0


def server_config(
    app: Any, *, host: str, port: int, trusted_proxies: list[str] | None = None, **kw: Any
) -> uvicorn.Config:
    """The uvicorn settings the API runs with (the tests use them too).

    Forwarded headers count only from `trusted_proxies` (TRUSTED_PROXIES); with
    none, the client IP is the socket's, so nobody can pick their own IP to
    dodge the per-IP rate limits.
    """
    return uvicorn.Config(
        app,
        host=host,
        port=port,
        access_log=False,  # our middleware writes a privacy-safe access log
        log_config=None,  # keep our logging configuration
        proxy_headers=bool(trusted_proxies),
        forwarded_allow_ips=list(trusted_proxies) if trusted_proxies else [],
        # Realtime (D074): clients only ever send tiny frames; hints are tiny
        # too, so compression buys nothing. Protocol pings drop dead clients.
        ws="websockets-sansio",
        ws_max_size=4096,
        ws_per_message_deflate=False,
        ws_ping_interval=20.0,
        ws_ping_timeout=20.0,
        **kw,
    )


def _serve_command(args: argparse.Namespace) -> int:
    config = server_config(
        "app.main:create_app",
        host=args.host,
        port=args.port,
        factory=True,
        trusted_proxies=get_settings().trusted_proxies,
    )
    run_async(uvicorn.Server(config).serve)
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="datingapp-api")
    sub = parser.add_subparsers(dest="command", required=True)
    serve = sub.add_parser("serve", help="run the API (development)")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8000)
    serve.set_defaults(func=_serve_command)
    worker = sub.add_parser("worker", help="run the background job worker")
    worker.set_defaults(func=_worker_command)
    seed = sub.add_parser("seed-dev", help="create labelled development fixtures")
    seed.set_defaults(func=_seed_command)
    enrol = sub.add_parser("staff-enrollment", help="issue a one-time authenticator enrolment token (staff)")
    enrol.add_argument("email")
    enrol.set_defaults(func=_staff_enrollment_command)
    invite = sub.add_parser("invite", help="manage the invite list for invite-only sign-up (beta)")
    invite.add_argument("action", choices=["add", "remove", "count"])
    invite.add_argument("emails", nargs="*")
    invite.set_defaults(func=_invite_command)
    waitlist = sub.add_parser("waitlist", help="count the waitlist (confirmed and waiting)")
    waitlist.set_defaults(func=_waitlist_command)
    erase = sub.add_parser(
        "delete-account", help="a member's deletion request that came by email (confirm it's theirs first)"
    )
    erase.add_argument("email")
    erase.add_argument("--yes", action="store_true", help="do it (without this, only say what would happen)")
    erase.set_defaults(func=_delete_account_command)
    review = sub.add_parser(
        "review-account", help="an account for app store reviewers, hidden from every member; prints its password once"
    )
    review.add_argument("email")
    review.set_defaults(func=_review_account_command)
    two_step = sub.add_parser(
        "two-step-off", help="a member lost their authenticator and recovery codes (confirm it's theirs first)"
    )
    two_step.add_argument("email")
    two_step.add_argument("--yes", action="store_true", help="do it (without this, only say what would happen)")
    two_step.set_defaults(func=_two_step_off_command)
    args = parser.parse_args(argv)
    result: int = args.func(args)
    return result


if __name__ == "__main__":
    raise SystemExit(main())
