"""REVIEW-1..5 (stage 27d, D178): an app store's review account.

Nobody sees it (REVIEW-1 is a row of test_discovery's exclusions; here, likes and Live), its likes
are never announced and never reach anyone, Live never pairs it either way, it still sees members
as any member does, and `datingapp-api review-account` makes a complete account whose password
signs in.
"""

from __future__ import annotations

from datetime import datetime

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import func, select

from app.modules.accounts.models import Consent, User
from app.modules.accounts.review import ReviewAccountExistsError, create_review_account
from app.modules.audit.models import AuditLog
from app.modules.auth.passwords import Passwords
from app.modules.media.models import ModerationState, Photo
from app.modules.profiles.models import Profile
from app.providers.ice import DirectIce
from tests.chat import Db
from tests.members import make_member
from tests.support import FrozenClock, JobRunner
from tests.test_calls import join, man, woman
from tests.test_notifications import queued
from tests.test_safety import introduce


@pytest.fixture(autouse=True)
def direct(app: FastAPI) -> None:
    app.state.ice = DirectIce()  # Live needs a relay setting; the tests' calls connect directly


@pytest.fixture
def now(clock: FrozenClock) -> datetime:
    clock.now = datetime.fromisoformat("2026-11-18T09:00:00+00:00")  # 14:30 in India
    return clock.now


async def test_a_review_accounts_like_reaches_nobody(
    app: FastAPI, client: AsyncClient, db: Db, jobs: JobRunner, now: datetime
) -> None:  # REVIEW-2
    asha = await make_member(db, app.state.storage, now, gender="woman", interested_in=("man",), name="Asha")
    review = await make_member(
        db, app.state.storage, now, gender="man", interested_in=("woman",), name="App review", review_account=True
    )
    await introduce(app, db, now, review, asha)
    r = await client.post("/v1/interactions", json={"target_id": str(asha.id), "kind": "like"}, headers=review.headers)
    assert r.status_code == 201, r.text
    assert await queued(jobs) == []  # no "someone likes you" from no one
    assert (await client.get("/v1/likes/received", headers=asha.headers)).json() == []
    # And Asha can't reach the account to like it back, so no match can follow.
    r = await client.post("/v1/interactions", json={"target_id": str(review.id), "kind": "like"}, headers=asha.headers)
    assert r.status_code == 404


async def test_a_review_account_still_sees_members(app: FastAPI, client: AsyncClient, db: Db, now: datetime) -> None:
    # REVIEW-3: the reviewers see the app as a member does.
    review = await make_member(db, app.state.storage, now, intent="marriage", review_account=True)
    asha = await make_member(
        db, app.state.storage, now, gender="woman", interested_in=("man",), intent="marriage", name="Asha"
    )
    r = await client.get("/v1/discovery/today", headers=review.headers)
    assert r.status_code == 200, r.text
    assert str(asha.id) in [c["user_id"] for c in r.json()["cards"]]


async def test_live_never_pairs_a_review_account_either_way(
    app: FastAPI, client: AsyncClient, db: Db, now: datetime
) -> None:  # REVIEW-4
    meera = await woman(app, db, now)
    review = await man(app, db, now, review_account=True)
    assert (await join(client, meera, "device-meera")).json()["state"] == "waiting"
    joined = await join(client, review, "device-review")  # a member is waiting: the reviewer still isn't paired
    assert joined.json().get("state") == "waiting", joined.text
    kabir = await man(app, db, now)
    assert (await join(client, kabir, "device-kabir")).json()["state"] == "paired"  # Meera meets a member
    priya = await woman(app, db, now)
    assert (await join(client, priya, "device-priya")).json()["state"] == "waiting"  # a reviewer waits: skipped


async def test_the_command_makes_a_complete_account_that_signs_in(
    app: FastAPI, client: AsyncClient, db: Db, now: datetime
) -> None:  # REVIEW-5
    settings = app.state.settings
    async with db() as s:
        made = await create_review_account(
            s, settings, app.state.storage, Passwords("test"), email="review@example.com", now=now
        )
    assert len(made.password) == 24
    async with db() as s:
        user = (await s.execute(select(User).where(User.id == made.user_id))).scalar_one()
        assert user.review_account
        assert user.status.value == "active"
        assert user.email_verified_at == now
        profile = await s.get(Profile, made.user_id)
        assert profile is not None
        assert not profile.discovery_paused
        photos = (await s.execute(select(Photo).where(Photo.user_id == made.user_id))).scalars().all()
        assert [p.moderation_state for p in photos] == [ModerationState.approved] * 2
        consents = (await s.execute(select(Consent).where(Consent.user_id == made.user_id))).scalars()
        versions = {(c.kind.value, c.version) for c in consents}
        assert versions == {("terms", settings.terms_version), ("privacy", settings.privacy_version)}
        made_it = (AuditLog.action == "account.review_created", AuditLog.target_id == made.user_id)
        audit = await s.execute(select(func.count()).where(*made_it))
        assert audit.scalar_one() == 1
    r = await client.post("/v1/auth/login", json={"email": "review@example.com", "password": made.password})
    assert r.status_code == 200, r.text
    async with db() as s:
        with pytest.raises(ReviewAccountExistsError):
            await create_review_account(
                s, settings, app.state.storage, Passwords("test"), email="review@example.com", now=now
            )
