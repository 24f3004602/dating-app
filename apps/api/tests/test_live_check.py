"""Live's nudity check (stage 29c, D167): a warning first; then a hold with up to 3 still frames
that only admins see; never in calls between matches; the held member shown to nobody new until
our team decides; frames deleted 30 days after the decision (90 days after they were taken at
the latest)."""

from __future__ import annotations

import dataclasses
import io
import uuid
from datetime import datetime, timedelta
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from PIL import Image
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError

from app.modules.accounts.models import User, UserStatus
from app.modules.audit.models import AuditLog
from app.modules.calls import check
from app.modules.calls import service as calls_service
from app.modules.calls.models import CallMember, FlagOutcome, LiveCheckFlag
from app.modules.calls.service import RULES_VERSION, RULES_VERSION_CHECKED
from app.modules.discovery.models import Match
from app.modules.safety.models import Report, ReportFrame, ReportReason, ReportSource, ReportStatus
from app.modules.safety.service import ALERT_URGENT
from app.providers.ice import DirectIce
from app.providers.storage import photo_keys
from tests import images
from tests.chat import Db
from tests.members import Member, add, make_member
from tests.support import FrozenClock, JobRunner

# The Live helpers (pairing, connecting) are test_calls'.
from tests.test_calls import connect, join, man, paired, woman


@pytest.fixture
def now(clock: FrozenClock) -> datetime:
    clock.now = datetime.fromisoformat("2026-11-30T09:00:00+00:00")  # 14:30 in India
    return clock.now


@pytest.fixture(autouse=True)
def direct(app: FastAPI) -> None:
    app.state.ice = DirectIce()


@pytest.fixture(autouse=True)
def checking(app: FastAPI) -> None:
    """The server's switch on (LIVE_CHECK): it's off by default."""
    app.state.auth = dataclasses.replace(
        app.state.auth, settings=app.state.auth.settings.model_copy(update={"live_check": True})
    )


@pytest.fixture
def published(app: FastAPI, monkeypatch: pytest.MonkeyPatch) -> list[tuple[set[uuid.UUID], dict[str, Any]]]:
    sent: list[tuple[set[uuid.UUID], dict[str, Any]]] = []

    async def record(to: Any, event: dict[str, Any]) -> None:
        sent.append((set(to), event))

    monkeypatch.setattr(app.state.realtime, "publish", record)
    return sent


def frames(n: int = 3, **kw: Any) -> list[tuple[str, tuple[str, bytes, str]]]:
    return [("frames", (f"frame-{i}.jpg", images.jpeg((640, 480), **kw), "image/jpeg")) for i in range(n)]


async def flag(
    client: AsyncClient, who: Member, call_id: str, *, n: int = 3, score: float = 0.97, **kw: Any
) -> httpx.Response:
    return await client.post(
        f"/v1/calls/{call_id}/flag", data={"score": str(score)}, files=frames(n, **kw), headers=who.headers
    )


async def live_call(client: AsyncClient, viewer: Member, shown: Member) -> str:
    """A connected call: `viewer` waited (the offerer), `shown` joined."""
    cid: str = (await paired(client, viewer, shown))["id"]
    await connect(client, cid, viewer, shown)
    return cid


async def hold(client: AsyncClient, clock: FrozenClock, viewer: Member, shown: Member) -> str:
    """Warned, then held, in one call. Returns the call."""
    cid = await live_call(client, viewer, shown)
    assert (await flag(client, viewer, cid)).json()["outcome"] == "warned"
    clock.advance(seconds=16)
    res = await flag(client, viewer, cid)
    assert res.json()["outcome"] == "held", res.text
    return cid


async def count(db: Db, model: Any) -> int:
    async with db() as s:
        return int(await s.scalar(select(func.count()).select_from(model)) or 0)


async def audits(db: Db, action: str) -> list[AuditLog]:
    async with db() as s:
        return list((await s.execute(select(AuditLog).where(AuditLog.action == action))).scalars())


async def staff(app: FastAPI, db: Db, now: datetime, role: str) -> Member:
    return await make_member(db, app.state.storage, now, role=role, profile=False, session_client="web_admin")


async def check_report(db: Db, subject: Member) -> Report:
    async with db() as s:
        return (
            await s.execute(select(Report).where(Report.subject_id == subject.id, Report.status != "dismissed"))
        ).scalar_one()


# --- a warning, then a hold ------------------------------------------------------------------


async def test_the_first_firing_warns_and_keeps_nothing(
    app: FastAPI, client: AsyncClient, db: Db, *, now: datetime, clock: FrozenClock, published: list[Any]
) -> None:
    """LIVE-CHECK-1: a warning: recorded, the frames dropped unread; the person is told in the call
    and on Live's screen; a retry within 15 s is the same firing; the call goes on."""
    meera, kabir = await woman(app, db, now), await man(app, db, now)
    cid = await live_call(client, meera, kabir)
    assert (await client.get(f"/v1/calls/{cid}", headers=meera.headers)).json()["checked"] is True
    objects = len(app.state.storage.objects)
    before = len(published)

    res = await flag(client, meera, cid)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["outcome"] == "warned"
    assert (body["call"]["state"], body["call"]["warned"]) == ("live", False)  # it goes on; her video wasn't flagged
    assert published[before:] == [({kabir.id}, {"type": "call.updated", "call_id": cid})]  # he hears at once
    his = (await client.get(f"/v1/calls/{cid}", headers=kabir.headers)).json()
    assert (his["state"], his["warned"]) == ("live", True)
    live = (await client.get("/v1/live", headers=kabir.headers)).json()
    assert (live["check_warned_at"], live["check_hold"]) == (now.isoformat().replace("+00:00", "Z"), False)
    assert (await client.get("/v1/live", headers=meera.headers)).json()["check_warned_at"] is None

    # Nothing kept but the flag: no report, no frame, nothing stored.
    assert (await count(db, Report), await count(db, ReportFrame)) == (0, 0)
    assert len(app.state.storage.objects) == objects
    async with db() as s:
        rows = (await s.execute(select(LiveCheckFlag))).scalars().all()
    assert [(f.subject_id, f.reporter_id, f.outcome, f.score, f.report_id) for f in rows] == [
        (kabir.id, meera.id, FlagOutcome.warned, 0.97, None)
    ]

    # Sent again within 15 s: the same firing.
    clock.advance(seconds=10)
    assert (await flag(client, meera, cid)).json()["outcome"] == "warned"
    assert await count(db, LiveCheckFlag) == 1
    assert len(await audits(db, "live_check.warned")) == 1


async def test_after_a_warning_the_next_firing_holds(
    app: FastAPI, client: AsyncClient, db: Db, *, now: datetime, clock: FrozenClock, jobs: JobRunner
) -> None:
    """LIVE-CHECK-2: at least 15 s after a warning: a report of the check's own with the frames
    (re-encoded, without metadata), the call ended, the operator alerted, Live paused; another
    firing adds nothing; the viewer's own list of reports doesn't show it."""
    meera, kabir = await woman(app, db, now), await man(app, db, now)
    cid = await live_call(client, meera, kabir)
    assert (await flag(client, meera, cid)).json()["outcome"] == "warned"
    clock.advance(seconds=14)
    assert (await flag(client, meera, cid)).json()["outcome"] == "warned"  # still the same firing
    clock.advance(seconds=2)
    res = await flag(client, meera, cid, exif=images.gps_exif())
    assert res.status_code == 200, res.text
    assert res.json()["outcome"] == "held"
    assert (res.json()["call"]["state"], res.json()["call"]["end_reason"]) == ("ended", "report")

    report = await check_report(db, kabir)
    assert (report.source, report.reason, report.reporter_id, report.call_id, report.status, report.priority) == (
        ReportSource.live_check, ReportReason.explicit, meera.id, uuid.UUID(cid), ReportStatus.open, 2,
    )  # fmt: skip
    async with db() as s:
        kept = (await s.execute(select(ReportFrame).order_by(ReportFrame.position))).scalars().all()
    assert [f.position for f in kept] == [1, 2, 3]
    for frame in kept:
        for key in photo_keys(frame.storage_key).values():
            data = await app.state.storage.get(key)
            assert data is not None
            with Image.open(io.BytesIO(data)) as img:
                assert img.format == "JPEG"
                assert not img.getexif()  # no camera, no location

    # Live is paused for him, and he's told why.
    held = await join(client, kabir)
    assert (held.status_code, held.json()["code"]) == (409, "live_on_hold")
    live = (await client.get("/v1/live", headers=kabir.headers)).json()
    assert (live["ready"], live["check_hold"]) == ("on_hold", True)
    assert ALERT_URGENT in [name for _, name, _ in await jobs.pending()]

    # Another firing adds nothing; the check's report isn't one Meera made.
    clock.advance(seconds=20)
    assert (await flag(client, meera, cid)).json()["outcome"] == "held"
    assert (await count(db, Report), await count(db, ReportFrame)) == (1, 3)
    assert len(await audits(db, "live_check.held")) == 1
    assert (await client.get("/v1/reports/mine", headers=meera.headers)).json() == []


async def test_a_hold_that_fails_leaves_no_files(
    app: FastAPI, client: AsyncClient, db: Db, *, now: datetime, clock: FrozenClock, monkeypatch: pytest.MonkeyPatch
) -> None:
    """LIVE-CHECK-9: if the hold's transaction fails after its frames were stored, the files go too."""
    meera, kabir = await woman(app, db, now), await man(app, db, now)
    cid = await live_call(client, meera, kabir)
    assert (await flag(client, meera, cid)).json()["outcome"] == "warned"
    objects = len(app.state.storage.objects)

    async def broken(*_args: Any) -> list[uuid.UUID]:
        raise RuntimeError("the database went away")

    monkeypatch.setattr(calls_service, "end_all_for", broken)
    clock.advance(seconds=16)
    assert (await flag(client, meera, cid)).status_code == 500
    assert len(app.state.storage.objects) == objects
    assert await count(db, Report) == 0


async def test_a_warning_counts_in_later_calls_and_a_hold_hides_the_profile(
    app: FastAPI, client: AsyncClient, db: Db, now: datetime, clock: FrozenClock
) -> None:
    """LIVE-CHECK-3: warned in one call, held in the next (someone else's device); while held he
    is shown to nobody new: his like waits unseen and can't be returned; other calls of his end."""
    asha, kabir = await woman(app, db, now), await man(app, db, now)
    met = await live_call(client, asha, kabir)
    await client.post(f"/v1/calls/{met}/end", json={"reason": "hangup"}, headers=kabir.headers)
    liked = await client.post(
        "/v1/interactions", json={"target_id": str(asha.id), "kind": "like"}, headers=kabir.headers
    )
    assert liked.status_code == 201, liked.text

    async def likes() -> list[str]:
        got = await client.get("/v1/likes/received", headers=asha.headers)
        return [item["person"]["user_id"] for item in got.json()]

    assert await likes() == [str(kabir.id)]

    meera = await woman(app, db, now)
    first = await live_call(client, meera, kabir)
    assert (await flag(client, meera, first)).json()["outcome"] == "warned"
    await client.post(f"/v1/calls/{first}/end", json={"reason": "next"}, headers=meera.headers)
    clock.advance(minutes=2)
    riya = await woman(app, db, now)
    second = await live_call(client, riya, kabir)
    assert (await flag(client, riya, second)).json()["outcome"] == "held"

    assert await likes() == []
    back = await client.post(
        "/v1/interactions", json={"target_id": str(kabir.id), "kind": "like"}, headers=asha.headers
    )
    assert back.status_code == 404


async def test_a_warning_counts_for_90_days_and_a_late_firing_still_holds(
    app: FastAPI, client: AsyncClient, db: Db, *, now: datetime, clock: FrozenClock
) -> None:
    """LIVE-CHECK-8: a warning older than 90 days no longer counts; a firing sent just after the
    call ended still holds, and takes the member out of the queue he had joined meanwhile."""
    meera, kabir = await woman(app, db, now), await man(app, db, now)
    old = await live_call(client, meera, kabir)
    assert (await flag(client, meera, old)).json()["outcome"] == "warned"
    await client.post(f"/v1/calls/{old}/end", json={"reason": "hangup"}, headers=kabir.headers)
    async with db() as s:  # 90 days ago and a second (sessions don't last that long, so the record moves)
        await s.execute(update(LiveCheckFlag).values(created_at=now - timedelta(days=90, seconds=1)))
        await s.commit()
    assert (await client.get("/v1/live", headers=kabir.headers)).json()["check_warned_at"] is None
    clock.advance(minutes=1)
    asha = await woman(app, db, clock.now)
    cid = await live_call(client, asha, kabir)
    assert (await flag(client, asha, cid)).json()["outcome"] == "warned"  # a fresh warning, not a hold

    # She ends the call as her device fires again; he's already waiting for the next person.
    await client.post(f"/v1/calls/{cid}/end", json={"reason": "hangup"}, headers=asha.headers)
    clock.advance(seconds=20)
    assert (await join(client, kabir)).json()["state"] == "waiting"
    assert (await flag(client, asha, cid)).json()["outcome"] == "held"
    assert (await client.get("/v1/live", headers=kabir.headers)).json()["waiting"] is False
    riya = await woman(app, db, clock.now)
    assert (await join(client, riya)).json()["state"] == "waiting"  # not paired with him


async def test_the_live_rules_follow_the_switch(app: FastAPI, client: AsyncClient, db: Db, now: datetime) -> None:
    """LIVE-CHECK-10: while the check runs, Live at a glance says so and asks for the rules that
    describe it; members who accepted the rules without it accept again, from an app that showed the
    check's rule (an older one can't); off, the old rules."""
    earlier = await woman(app, db, now, rules=False)
    await add(db, CallMember(user_id=earlier.id, rules_version=RULES_VERSION, rules_accepted_at=now))
    live = (await client.get("/v1/live", headers=earlier.headers)).json()
    assert (live["check"], live["rules_version"], live["rules_accepted"], live["ready"]) == (
        True, RULES_VERSION_CHECKED, False, "rules",
    )  # fmt: skip
    stale = await client.put("/v1/live/rules", json={"version": RULES_VERSION}, headers=earlier.headers)
    assert (stale.status_code, stale.json()["code"]) == (409, "live_rules_changed")
    assert (await join(client, earlier)).json()["code"] == "live_rules"
    # An app built before the check's rule echoes the version without showing that rule.
    unseen = await client.put("/v1/live/rules", json={"version": RULES_VERSION_CHECKED}, headers=earlier.headers)
    assert (unseen.status_code, unseen.json()["code"]) == (409, "live_app_update")
    ok = await client.put(
        "/v1/live/rules", json={"version": RULES_VERSION_CHECKED, "check_rule": True}, headers=earlier.headers
    )
    assert (ok.json()["ready"], ok.json()["rules_accepted"]) == ("ok", True)

    app.state.auth = dataclasses.replace(
        app.state.auth, settings=app.state.auth.settings.model_copy(update={"live_check": False})
    )
    live = (await client.get("/v1/live", headers=earlier.headers)).json()
    assert (live["check"], live["rules_version"], live["ready"]) == (False, RULES_VERSION, "rules")


async def test_what_the_check_refuses(
    app: FastAPI, client: AsyncClient, db: Db, now: datetime, clock: FrozenClock
) -> None:
    """LIVE-CHECK-4: never while the server's switch is off, nor between members with an open match;
    only once connected, and until a minute after the end; only the two in the call; 1 to 3 real
    images and a score from 0 to 1; at most 10 a day."""
    # With the server's switch off, no call is checked.
    app.state.auth = dataclasses.replace(
        app.state.auth, settings=app.state.auth.settings.model_copy(update={"live_check": False})
    )
    riya, dev = await woman(app, db, now), await man(app, db, now)
    unchecked = await live_call(client, riya, dev)
    assert (await client.get(f"/v1/calls/{unchecked}", headers=riya.headers)).json()["checked"] is False
    res = await flag(client, riya, unchecked)
    assert (res.status_code, res.json()["code"]) == (409, "call_not_checked")
    await client.post(f"/v1/calls/{unchecked}/end", json={"reason": "hangup"}, headers=riya.headers)
    app.state.auth = dataclasses.replace(
        app.state.auth, settings=app.state.auth.settings.model_copy(update={"live_check": True})
    )

    meera, kabir = await woman(app, db, now), await man(app, db, now)
    lo, hi = sorted((meera.id, kabir.id))
    await add(db, Match(user_a_id=lo, user_b_id=hi, created_at=now))
    matched = await live_call(client, meera, kabir)
    assert (await client.get(f"/v1/calls/{matched}", headers=meera.headers)).json()["checked"] is False
    res = await flag(client, meera, matched)
    assert (res.status_code, res.json()["code"]) == (409, "call_not_checked")

    asha, raj = await woman(app, db, now), await man(app, db, now)
    cid = (await paired(client, asha, raj))["id"]
    res = await flag(client, asha, cid)
    assert (res.status_code, res.json()["code"]) == (409, "call_not_connected")
    await connect(client, cid, asha, raj)
    outsider = await man(app, db, now)
    assert (await flag(client, outsider, cid)).status_code == 404

    bad: list[tuple[str, Any]] = [
        ("0.9", frames(4)),
        ("0.9", None),
        ("1.5", frames(1)),
        ("0.9", [("frames", ("x.jpg", b"not an image", "image/jpeg"))]),
        ("0.9", [("frames", ("big.jpg", images.jpeg((4000, 3000)), "image/jpeg"))]),  # 12 megapixels
    ]
    for score, files in bad:
        res = await client.post(f"/v1/calls/{cid}/flag", data={"score": score}, files=files, headers=asha.headers)
        assert res.status_code == 422, (score, res.text)
    assert await count(db, LiveCheckFlag) == 0

    # A minute's grace after the end: a device may still be sending.
    await client.post(f"/v1/calls/{cid}/end", json={"reason": "hangup"}, headers=raj.headers)
    clock.advance(seconds=59)
    assert (await flag(client, asha, cid)).json()["outcome"] == "warned"
    clock.advance(seconds=2)
    res = await flag(client, asha, cid)
    assert (res.status_code, res.json()["code"]) == (409, "call_ended")

    # Ten a day (the attempts above count too).
    for _ in range(10):
        if (await flag(client, outsider, cid)).status_code == 429:
            break
    else:
        pytest.fail("no limit")
    assert (await flag(client, outsider, cid)).status_code == 429


# --- our team -------------------------------------------------------------------------------


async def test_only_admins_see_the_frames_and_decide(
    app: FastAPI, client: AsyncClient, db: Db, now: datetime, clock: FrozenClock
) -> None:
    """LIVE-CHECK-5: moderators see the check's report in the queue but can't open or decide it;
    admins see its frames (each view audited) and the member's firings; dismissing ends the hold
    and clears the warnings before it; a confirmed case is banned."""
    moderator, admin = await staff(app, db, now, "moderator"), await staff(app, db, now, "admin")
    meera, kabir = await woman(app, db, now), await man(app, db, now)
    await hold(client, clock, meera, kabir)
    report = await check_report(db, kabir)

    queue = (await client.get("/v1/admin/reports", headers=moderator.headers)).json()
    assert [(item["id"], item["source"], item["about"]) for item in queue] == [(str(report.id), "live_check", "call")]
    for res in (
        await client.get(f"/v1/admin/reports/{report.id}", headers=moderator.headers),
        await client.post(
            f"/v1/admin/reports/{report.id}/actions", json={"action": "dismiss"}, headers=moderator.headers
        ),
    ):
        assert (res.status_code, res.json()["code"]) == (403, "admin_only")

    detail = (await client.get(f"/v1/admin/reports/{report.id}", headers=admin.headers)).json()
    assert detail["source"] == "live_check"
    assert [f["position"] for f in detail["frames"]] == [1, 2, 3]
    shown = await client.get(detail["frames"][0]["urls"]["large"])
    assert (shown.status_code, shown.headers["content-type"]) == (200, "image/jpeg")
    assert [(f["outcome"], f["score"]) for f in detail["check_flags"]] == [("held", 0.97), ("warned", 0.97)]
    assert detail["reporter_check_record"] == {"flags": 2, "dismissed": 0}  # Meera's device so far
    assert [a.details.get("frames") for a in await audits(db, "admin.report_viewed")] == [3]

    # A member's report shows the firings too, but never frames.
    other = (
        await client.post(
            "/v1/reports", json={"subject_id": str(kabir.id), "reason": "harassment"}, headers=meera.headers
        )
    ).json()
    theirs = (await client.get(f"/v1/admin/reports/{other['id']}", headers=moderator.headers)).json()
    assert (theirs["source"], theirs["frames"], len(theirs["check_flags"])) == ("member", None, 2)
    assert theirs["reporter_check_record"] is None  # a member's report: no device behind it
    await client.post(f"/v1/admin/reports/{other['id']}/actions", json={"action": "dismiss"}, headers=moderator.headers)

    # Dismissed: the hold ends, and the warning before it no longer counts.
    done = await client.post(
        f"/v1/admin/reports/{report.id}/actions", json={"action": "dismiss"}, headers=admin.headers
    )
    assert done.status_code == 201, done.text
    live = (await client.get("/v1/live", headers=kabir.headers)).json()
    assert (live["ready"], live["check_hold"], live["check_warned_at"]) == ("ok", False, None)
    clock.advance(minutes=1)
    asha = await woman(app, db, now)
    cid = await live_call(client, asha, kabir)
    assert (await flag(client, asha, cid)).json()["outcome"] == "warned"

    # Meera's device, held once and dismissed, holds someone else: the admin sees its record.
    raj = await man(app, db, now)
    other_call = await live_call(client, meera, raj)
    assert (await flag(client, meera, other_call)).json()["outcome"] == "warned"
    clock.advance(seconds=16)
    assert (await flag(client, meera, other_call)).json()["outcome"] == "held"
    raj_report = await check_report(db, raj)
    record = (await client.get(f"/v1/admin/reports/{raj_report.id}", headers=admin.headers)).json()
    assert record["reporter_check_record"] == {"flags": 4, "dismissed": 1}

    # Kabir again, and confirmed: banned.
    assert (await flag(client, asha, cid)).json()["outcome"] == "held"
    again = await check_report(db, kabir)
    banned = await client.post(
        f"/v1/admin/reports/{again.id}/actions", json={"action": "ban", "note": "Nudity on Live"}, headers=admin.headers
    )
    assert banned.status_code == 201, banned.text
    async with db() as s:
        assert (await s.get(User, kabir.id)).status is UserStatus.banned  # type: ignore[union-attr]


# --- retention ------------------------------------------------------------------------------


async def test_frames_go_30_days_after_the_decision_or_90_after_they_were_taken(
    app: FastAPI, client: AsyncClient, db: Db, *, now: datetime, clock: FrozenClock, jobs: JobRunner
) -> None:
    """LIVE-CHECK-6: decided: frames and files deleted 30 days later; undecided: 90 days after
    they were taken; the reports themselves stay (their own retention)."""
    admin = await staff(app, db, now, "admin")
    meera, kabir = await woman(app, db, now), await man(app, db, now)
    asha, raj = await woman(app, db, now), await man(app, db, now)
    await hold(client, clock, meera, kabir)
    await hold(client, clock, asha, raj)
    decided = await check_report(db, kabir)
    async with db() as s:
        rows = (await s.execute(select(ReportFrame.report_id, ReportFrame.storage_key))).all()
    first = [key for report_id, base in rows if report_id == decided.id for key in photo_keys(base).values()]
    assert len(first) == 6
    await client.post(
        f"/v1/admin/reports/{decided.id}/actions", json={"action": "ban", "note": "Confirmed"}, headers=admin.headers
    )
    await jobs.run()

    clock.advance(days=29)
    async with db() as s:
        assert await check.expire_frames(s, app.state.auth.jobs, clock()) == 0
    clock.advance(days=2)
    async with db() as s:
        assert await check.expire_frames(s, app.state.auth.jobs, clock()) == 3
    await jobs.run()
    assert [await app.state.storage.get(k) for k in first] == [None] * len(first)
    async with db() as s:
        left = {f.report_id for f in (await s.execute(select(ReportFrame))).scalars()}
    assert decided.id not in left
    assert len(left) == 1  # Raj's, undecided

    clock.advance(days=60)  # 91 days after they were taken
    async with db() as s:
        assert await check.expire_frames(s, app.state.auth.jobs, clock()) == 3
    await jobs.run()
    assert (await count(db, ReportFrame), await count(db, Report)) == (0, 2)
    assert [a.details for a in await audits(db, "live_check.frames_deleted")] == [{"frames": 3}, {"frames": 3}]


async def test_the_database_holds_the_checks_rules(app: FastAPI, client: AsyncClient, db: Db, now: datetime) -> None:
    """LIVE-CHECK-7: a warning never names a report; one warning and one hold a call for each
    person; scores from 0 to 1; at most 3 frames, numbered 1 to 3."""
    meera, kabir = await woman(app, db, now), await man(app, db, now)
    cid = uuid.UUID(await live_call(client, meera, kabir))
    report = Report(subject_id=kabir.id, reason=ReportReason.explicit, priority=2, created_at=now)
    await add(db, report)

    def flag_row(**kw: Any) -> LiveCheckFlag:
        values: dict[str, Any] = {"call_id": cid, "subject_id": kabir.id, "reporter_id": meera.id,
                                  "outcome": FlagOutcome.warned, "score": 0.9, "created_at": now, **kw}  # fmt: skip
        return LiveCheckFlag(**values)

    for bad in (
        flag_row(report_id=report.id),
        flag_row(score=1.5),
        flag_row(score=-0.1),
    ):
        with pytest.raises(IntegrityError):
            await add(db, bad)
    await add(db, flag_row())
    with pytest.raises(IntegrityError):
        await add(db, flag_row(created_at=now + timedelta(minutes=1)))  # a second warning in the call
    await add(db, flag_row(outcome=FlagOutcome.held, report_id=report.id))
    for position in (0, 4):
        with pytest.raises(IntegrityError):
            await add(db, ReportFrame(report_id=report.id, position=position, storage_key=f"k{position}" * 8,
                                      created_at=now))  # fmt: skip
    await add(db, ReportFrame(report_id=report.id, position=1, storage_key="a" * 32, created_at=now))
    with pytest.raises(IntegrityError):
        await add(db, ReportFrame(report_id=report.id, position=1, storage_key="b" * 32, created_at=now))
