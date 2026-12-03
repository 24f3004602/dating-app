"""TWO-STEP-1..12 (stage 30c, D181): members' optional two-step sign-in.

Set up with the password again and a first code; every sign-in (password, /restore, Google)
then ends in a ticket, finished with a code that works once or a recovery code that works once;
wrong codes count per ticket and per account; turning it off and new recovery codes ask for the
password; accounts that sign in only with Google are pointed to Google's own.
"""

from __future__ import annotations

import dataclasses
import uuid
from datetime import datetime, timedelta
from typing import Any

import httpx
import pyotp
import pytest
from cryptography.exceptions import InvalidTag
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import func, select, update

from app.modules.accounts.models import User, UserIdentity, UserStatus
from app.modules.audit.models import AuditLog
from app.modules.auth.models import Session
from app.modules.staff import crypto
from app.modules.twostep import service
from app.modules.twostep.models import MemberRecoveryCode, MemberTwoStep
from tests.chat import Db
from tests.members import make_member
from tests.support import OTHER_PASSWORD, PASSWORD, FrozenClock, JobRunner, bearer, signup
from tests.test_google import FakeGoogleServer, google, token  # noqa: F401 - google is a fixture

EMAIL = "asha@gmail.com"  # Google vouches for Gmail addresses, so Google sign-in links to it


@pytest.fixture
def now(clock: FrozenClock) -> datetime:
    clock.now = datetime.fromisoformat("2026-12-03T09:00:00+00:00")
    return clock.now


async def login(
    client: AsyncClient, email: str = EMAIL, password: str = PASSWORD, path: str = "login"
) -> httpx.Response:
    client.cookies.clear()
    return await client.post(f"/v1/auth/{path}", json={"email": email, "password": password})


async def second_step(client: AsyncClient, ticket: str, code: str, **headers: str) -> httpx.Response:
    return await client.post("/v1/auth/second-step", json={"ticket": ticket, "code": code}, headers=headers)


async def turn_on(client: AsyncClient, token_: str, clock: FrozenClock) -> tuple[str, list[str]]:
    """Two-step sign-in on for the member signed in with `token_`: the secret and the recovery codes."""
    r = await client.post("/v1/me/two-step/setup", json={"password": PASSWORD}, headers=bearer(token_))
    assert r.status_code == 201, r.text
    secret = r.json()["secret"]
    r = await client.post(
        "/v1/me/two-step/confirm", json={"code": pyotp.TOTP(secret).at(clock())}, headers=bearer(token_)
    )
    assert r.status_code == 200, r.text
    return secret, r.json()["recovery_codes"]


def ticket_of(r: httpx.Response) -> str:
    assert (r.status_code, r.json()["code"]) == (401, "second_step_required"), r.text
    assert "token" not in r.json()
    return str(r.json()["ticket"])


async def count(db: Db, model: Any, *where: Any) -> int:
    async with db() as s:
        return int((await s.execute(select(func.count()).select_from(model).where(*where))).scalar_one())


async def notices(jobs: JobRunner) -> list[str]:
    await jobs.run()
    return [m.subject for m in jobs.mail_to(EMAIL)]


async def test_setting_it_up_asks_for_the_password_then_a_first_code(
    client: AsyncClient, jobs: JobRunner, db: Db, clock: FrozenClock, now: datetime
) -> None:
    """TWO-STEP-1"""
    me = (await signup(client, jobs, EMAIL))["token"]
    other = (await login(client)).json()["token"]  # another device, signed in before
    r = await client.get("/v1/me/two-step", headers=bearer(me))
    assert r.json() == {"available": True, "on": False, "on_since": None, "recovery_codes_left": 0}

    wrong = await client.post("/v1/me/two-step/setup", json={"password": OTHER_PASSWORD}, headers=bearer(me))
    assert (wrong.status_code, wrong.json()["code"]) == (403, "password_incorrect")
    r = await client.post("/v1/me/two-step/setup", json={"password": PASSWORD}, headers=bearer(me))
    assert r.status_code == 201
    setup = r.json()
    assert setup["account"] == EMAIL
    assert setup["otpauth_uri"].startswith("otpauth://totp/")
    assert "issuer=" in setup["otpauth_uri"]
    assert len(setup["secret"]) == 32
    # Pending: sign-in doesn't ask for a code until a first one confirms the key.
    assert (await client.get("/v1/me/two-step", headers=bearer(me))).json()["on"] is False
    assert (await login(client)).status_code == 200
    async with db() as s:
        row = (await s.execute(select(MemberTwoStep))).scalar_one()
        assert setup["secret"].encode() not in row.secret_enc  # kept encrypted

    bad = await client.post("/v1/me/two-step/confirm", json={"code": "000000"}, headers=bearer(me))
    assert (bad.status_code, bad.json()["code"]) == (400, "code_invalid")
    code = pyotp.TOTP(setup["secret"]).at(clock())
    r = await client.post("/v1/me/two-step/confirm", json={"code": code}, headers=bearer(me))
    assert r.status_code == 200, r.text
    codes = r.json()["recovery_codes"]
    assert len(codes) == len(set(codes)) == 10
    status = (await client.get("/v1/me/two-step", headers=bearer(me))).json()
    assert status == {"available": True, "on": True, "on_since": now.isoformat().replace("+00:00", "Z"),
                      "recovery_codes_left": 10}  # fmt: skip
    # This device stays signed in; the others signed in without a code, so they're signed out.
    assert (await client.get("/v1/me", headers=bearer(me))).status_code == 200
    assert (await client.get("/v1/me", headers=bearer(other))).status_code == 401
    again = await client.post("/v1/me/two-step/setup", json={"password": PASSWORD}, headers=bearer(me))
    assert (again.status_code, again.json()["code"]) == (409, "two_step_on")
    assert f"Two-step sign-in is on for your {jobs.settings.brand_name} account" in await notices(jobs)


async def test_signing_in_takes_a_code_that_works_once(
    client: AsyncClient, jobs: JobRunner, db: Db, clock: FrozenClock, now: datetime
) -> None:
    """TWO-STEP-2"""
    me = (await signup(client, jobs, EMAIL))["token"]
    secret, _ = await turn_on(client, me, clock)
    sessions = await count(db, Session)
    first = await login(client)
    ticket = ticket_of(first)
    assert await count(db, Session) == sessions  # no session before the code
    wrong = await second_step(client, ticket, "123456")
    assert (wrong.status_code, wrong.json()["code"]) == (400, "code_invalid")
    # The code that confirmed the setup was used: it doesn't work again.
    used = await second_step(client, ticket, pyotp.TOTP(secret).at(clock()))
    assert used.status_code == 400
    clock.now = now + timedelta(seconds=30)
    code = pyotp.TOTP(secret).at(clock())
    r = await second_step(client, ticket, code)
    assert r.status_code == 200, r.text
    assert (await client.get("/v1/me", headers=bearer(r.json()["token"]))).status_code == 200
    # The ticket is spent, and the code works once.
    assert (await second_step(client, ticket, code)).json()["code"] == "ticket_invalid"
    assert (await second_step(client, ticket_of(await login(client)), code)).status_code == 400
    async with db() as s:
        actions = (await s.execute(select(AuditLog.action).order_by(AuditLog.id))).scalars().all()
    assert actions.count("auth.password_ok") == 2
    assert "two_step.failed" in actions


async def test_a_recovery_code_signs_in_once(
    client: AsyncClient, jobs: JobRunner, clock: FrozenClock, now: datetime
) -> None:
    """TWO-STEP-3: typed as people type them (capitals, spaces, no dashes)."""
    me = (await signup(client, jobs, EMAIL))["token"]
    _, codes = await turn_on(client, me, clock)
    typed = " " + codes[3].replace("-", " ").upper() + " "
    r = await second_step(client, ticket_of(await login(client)), typed)
    assert r.status_code == 200, r.text
    assert (await second_step(client, ticket_of(await login(client)), codes[3])).status_code == 400
    left = (await client.get("/v1/me/two-step", headers=bearer(r.json()["token"]))).json()["recovery_codes_left"]
    assert left == 9


async def test_a_ticket_takes_five_wrong_codes_and_is_never_a_session(
    client: AsyncClient, jobs: JobRunner, clock: FrozenClock, now: datetime
) -> None:
    """TWO-STEP-4"""
    me = (await signup(client, jobs, EMAIL))["token"]
    secret, _ = await turn_on(client, me, clock)
    clock.now = now + timedelta(seconds=30)
    ticket = ticket_of(await login(client))
    for _ in range(5):
        assert (await second_step(client, ticket, "999999")).json()["code"] == "code_invalid"
    gone = await second_step(client, ticket, pyotp.TOTP(secret).at(clock()))
    assert (gone.status_code, gone.json()["code"]) == (400, "ticket_invalid")
    made_up = await second_step(client, "x" * 43, pyotp.TOTP(secret).at(clock()))
    assert made_up.json()["code"] == "ticket_invalid"
    # A ticket isn't a session.
    assert (await client.get("/v1/me", headers=bearer(ticket))).status_code == 401


async def test_ten_wrong_codes_a_day_pause_sign_in_and_tell_the_member(
    client: AsyncClient, jobs: JobRunner, clock: FrozenClock, now: datetime
) -> None:
    """TWO-STEP-5: someone has the password."""
    me = (await signup(client, jobs, EMAIL))["token"]
    secret, _ = await turn_on(client, me, clock)
    await notices(jobs)
    jobs.mail.outbox.clear()
    clock.now = now + timedelta(seconds=30)
    for i in range(10):
        if i % 5 == 0:
            ticket = ticket_of(await login(client))
        assert (await second_step(client, ticket, "999999")).status_code == 400
    assert [s for s in await notices(jobs) if "password" in s] == [
        f"Someone has your {jobs.settings.brand_name} password"
    ]
    ticket = ticket_of(await login(client))
    paused = await second_step(client, ticket, pyotp.TOTP(secret).at(clock()))
    assert paused.status_code == 429  # even the right code, for the rest of the day


async def test_google_sign_in_asks_for_the_code_too(  # noqa: PLR0917 - fixtures
    client: AsyncClient,
    jobs: JobRunner,
    db: Db,
    clock: FrozenClock,
    now: datetime,
    google: FakeGoogleServer,  # noqa: F811 - the fixture
) -> None:
    """TWO-STEP-6: and links the Google account only once the code is right."""
    me = (await signup(client, jobs, EMAIL))["token"]
    secret, _ = await turn_on(client, me, clock)
    r = await client.post("/v1/auth/google", json={"id_token": token(datetime.now().astimezone(), email=EMAIL)})
    ticket = ticket_of(r)
    assert await count(db, UserIdentity) == 0
    clock.now = now + timedelta(seconds=30)
    done = await second_step(client, ticket, pyotp.TOTP(secret).at(clock()))
    assert done.status_code == 200, done.text
    async with db() as s:
        assert "auth.google_login" in (await s.execute(select(AuditLog.action))).scalars().all()


async def test_keeping_an_account_waiting_for_deletion_waits_for_the_code(
    client: AsyncClient, jobs: JobRunner, db: Db, clock: FrozenClock, now: datetime
) -> None:
    """TWO-STEP-7"""
    me = (await signup(client, jobs, EMAIL))["token"]
    secret, _ = await turn_on(client, me, clock)
    assert (await client.post("/v1/me/deletion", json={"password": PASSWORD}, headers=bearer(me))).status_code == 202
    assert (await login(client)).json()["code"] == "deletion_scheduled"  # told before any code, as before
    ticket = ticket_of(await login(client, path="restore"))
    async with db() as s:
        assert (await s.execute(select(User.status).where(User.email_normalized == EMAIL))).scalar_one() is (
            UserStatus.deactivated
        )
    clock.now = now + timedelta(seconds=30)
    assert (await second_step(client, ticket, pyotp.TOTP(secret).at(clock()))).status_code == 200
    async with db() as s:
        user = (await s.execute(select(User).where(User.email_normalized == EMAIL))).scalar_one()
        assert (user.status, user.deletion_requested_at) == (UserStatus.active, None)


async def test_an_account_suspended_after_the_password_gets_no_session(
    client: AsyncClient, jobs: JobRunner, db: Db, clock: FrozenClock, now: datetime
) -> None:
    """TWO-STEP-8"""
    me = (await signup(client, jobs, EMAIL))["token"]
    secret, _ = await turn_on(client, me, clock)
    ticket = ticket_of(await login(client))
    async with db() as s:
        await s.execute(update(User).where(User.email_normalized == EMAIL).values(status=UserStatus.suspended))
        await s.commit()
    clock.now = now + timedelta(seconds=30)
    r = await second_step(client, ticket, pyotp.TOTP(secret).at(clock()))
    assert (r.status_code, r.json()["code"]) == (403, "account_suspended")


async def test_turning_it_off_and_new_codes_ask_for_the_password(
    client: AsyncClient, jobs: JobRunner, db: Db, clock: FrozenClock, now: datetime
) -> None:
    """TWO-STEP-9"""
    me = (await signup(client, jobs, EMAIL))["token"]
    _, old = await turn_on(client, me, clock)
    bad = await client.post("/v1/me/two-step/recovery-codes", json={"password": OTHER_PASSWORD}, headers=bearer(me))
    assert bad.status_code == 403
    r = await client.post("/v1/me/two-step/recovery-codes", json={"password": PASSWORD}, headers=bearer(me))
    new = r.json()["recovery_codes"]
    assert len(new) == 10
    assert not set(new) & set(old)
    assert (await second_step(client, ticket_of(await login(client)), old[0])).status_code == 400
    assert (await second_step(client, ticket_of(await login(client)), new[0])).status_code == 200

    bad = await client.post("/v1/me/two-step/off", json={"password": OTHER_PASSWORD}, headers=bearer(me))
    assert bad.status_code == 403
    assert (
        await client.post("/v1/me/two-step/off", json={"password": PASSWORD}, headers=bearer(me))
    ).status_code == 204
    assert (await login(client)).status_code == 200  # the password alone again
    assert await count(db, MemberTwoStep) == await count(db, MemberRecoveryCode) == 0
    subjects = await notices(jobs)
    assert any("New recovery codes" in s for s in subjects)
    assert any("Two-step sign-in is off" in s for s in subjects)


async def test_an_account_without_a_password_is_pointed_to_google(
    app: FastAPI, client: AsyncClient, db: Db, now: datetime
) -> None:
    """TWO-STEP-10: made with Google, no password to stand beside (D134)."""
    member = await make_member(db, app.state.storage, now)  # fixture members have no password, as Google's
    r = await client.get("/v1/me/two-step", headers=member.headers)
    assert r.json()["available"] is False
    r = await client.post("/v1/me/two-step/setup", json={"password": "anything at all"}, headers=member.headers)
    assert (r.status_code, r.json()["code"]) == (409, "two_step_needs_password")


async def test_the_web_app_gets_its_cookie_from_the_second_step(
    app: FastAPI, client: AsyncClient, jobs: JobRunner, clock: FrozenClock, now: datetime
) -> None:
    """TWO-STEP-11 (D152): no token in the body, the session in the HttpOnly cookie."""
    origin = "https://app.example.test"
    settings = app.state.auth.settings.model_copy(update={"cors_origins": [origin]})
    app.state.auth = dataclasses.replace(app.state.auth, settings=settings)
    me = (await signup(client, jobs, EMAIL))["token"]
    secret, _ = await turn_on(client, me, clock)
    ticket = ticket_of(await login(client))
    clock.now = now + timedelta(seconds=30)
    r = await second_step(
        client, ticket, pyotp.TOTP(secret).at(clock()), **{"X-Session-Cookie": "persistent", "origin": origin}
    )
    assert r.status_code == 200, r.text
    assert r.json()["token"] is None
    assert any(h.startswith("__Host-session=") and "httponly" in h.lower() for h in r.headers.get_list("set-cookie"))


def test_member_and_staff_keys_never_read_each_other() -> None:
    """TWO-STEP-12: the same primitives under keys of their own."""
    user = uuid.uuid4()
    app_secret = "s" * 64
    secret = crypto.new_totp_secret()
    staff = crypto.encrypt_secret(app_secret, user, secret)
    member = crypto.encrypt_secret(app_secret, user, secret, label=service.SECRET_LABEL)
    assert crypto.decrypt_secret(app_secret, user, member, label=service.SECRET_LABEL) == secret
    with pytest.raises(InvalidTag):
        crypto.decrypt_secret(app_secret, user, staff, label=service.SECRET_LABEL)
    with pytest.raises(InvalidTag):
        crypto.decrypt_secret(app_secret, user, member)
    code = crypto.new_recovery_codes()[0]
    assert crypto.recovery_code_hash(app_secret, user, code) != crypto.recovery_code_hash(
        app_secret, user, code, label=service.RECOVERY_LABEL
    )


async def test_the_operator_turns_it_off_for_a_member_who_lost_everything(  # noqa: PLR0917 - fixtures
    app: FastAPI, client: AsyncClient, jobs: JobRunner, db: Db, clock: FrozenClock, now: datetime
) -> None:
    """TWO-STEP-13: `datingapp-api two-step-off`, after checking the request is the member's."""
    me = (await signup(client, jobs, EMAIL))["token"]
    await turn_on(client, me, clock)
    queue = app.state.auth.jobs
    async with db() as s:
        looked = await service.turn_off_by_operator(s, queue, EMAIL, now, apply=False)
    assert looked[0] is service.OperatorOutcome.would_turn_off
    assert await count(db, MemberTwoStep) == 1  # only looked
    async with db() as s:
        nobody = await service.turn_off_by_operator(s, queue, "nobody@example.com", now, apply=True)
    assert nobody == (service.OperatorOutcome.no_account, None)
    async with db() as s:
        done = await service.turn_off_by_operator(s, queue, EMAIL, now, apply=True)
    assert done[0] is service.OperatorOutcome.turned_off
    assert await count(db, MemberTwoStep) == await count(db, MemberRecoveryCode) == 0
    assert (await client.get("/v1/me", headers=bearer(me))).status_code == 401  # signed out everywhere
    assert (await login(client)).status_code == 200  # the password alone again
    assert f"Two-step sign-in is off for your {jobs.settings.brand_name} account" in await notices(jobs)
    async with db() as s:
        again = await service.turn_off_by_operator(s, queue, EMAIL, now, apply=True)
    assert again[0] is service.OperatorOutcome.already_off


async def test_a_ticket_from_before_two_step_was_turned_off_signs_in_again(
    client: AsyncClient, jobs: JobRunner, clock: FrozenClock, now: datetime
) -> None:
    """TWO-STEP-14: the sign-in starts over with the password alone."""
    me = (await signup(client, jobs, EMAIL))["token"]
    secret, _ = await turn_on(client, me, clock)
    ticket = ticket_of(await login(client))
    assert (
        await client.post("/v1/me/two-step/off", json={"password": PASSWORD}, headers=bearer(me))
    ).status_code == 204
    clock.now = now + timedelta(seconds=30)
    r = await second_step(client, ticket, pyotp.TOTP(secret).at(clock()))
    assert (r.status_code, r.json()["code"]) == (400, "ticket_invalid")
    assert (await login(client)).status_code == 200
