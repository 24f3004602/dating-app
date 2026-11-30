"""Live's nudity check (stage 29c, D167): what happens when it fires.

The check runs on the device of the person who sees the video (the web app first, the Android
app later), on the other person's video: whoever shows nudity can't switch it off, and nothing
leaves a device unless it fires. Then the device covers the video at once and sends the check's
highest score with up to 3 still frames. The other person in the call is the one flagged: a
device can't name anyone else.

- The first time (no warning in `CHECK_WARNING`, or none since our team last cleared the check's
  holds on them): a warning. They are told in the call; the frames are checked as images and
  dropped, never stored.
- Again, at least `FLAG_GAP` after that warning (sooner, it's the same firing sent again):
  held. A report of the check's own (reason explicit, the call named) keeps the frames,
  re-encoded without metadata in private storage under random keys; the call ends, and any other
  call of theirs, and they leave the queue; the operator is alerted (an urgent report); Live
  pauses for them (an open report from a call) and their profile is shown to nobody new
  (`discovery.service.held_by_live_check`) until our team decides. Only admins see the frames or
  decide: a confirmed case is banned, and dismissing it ends the hold and clears the warnings
  before it.

Only calls with strangers are checked (`Call.checked`), never a call between members with an open
match. Flags count once the call has connected, while it runs or for `FLAG_GRACE` after it ended
(a device may still be sending when someone hangs up). Each person's flags are serialised on
their user row, so two firings can't both be taken for the first.
"""

from __future__ import annotations

import asyncio
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.errors import ApiError
from app.jobs import JobQueue
from app.modules.accounts.models import User
from app.modules.audit.service import record
from app.modules.calls import service
from app.modules.calls.models import CallEndReason, CallState, FlagOutcome, LiveCheckFlag
from app.modules.calls.schemas import FlagOut
from app.modules.discovery.service import held_by_live_check
from app.modules.media.images import ImageRejectedError, ProcessedImage, process_image
from app.modules.media.service import DELETE_OBJECTS
from app.modules.privacy import retention
from app.modules.safety.models import Report, ReportFrame, ReportReason, ReportSource, ReportStatus
from app.modules.safety.service import PRIORITY, queue_urgent_alert
from app.providers.storage import ObjectStorage, new_photo_base, photo_keys
from app.ratelimit import Limit

# Far above anyone's real use: a member whose device fires this often is worth a look.
FLAG_LIMIT = Limit("call_flags", 10, 86400)
FLAG_GAP = timedelta(seconds=15)
FLAG_GRACE = timedelta(seconds=60)
# A frame of a call's video (640 x 480 or so): small, but large enough to judge.
FRAME_MAX_BYTES = 2 * 1024 * 1024
FRAME_MAX_PIXELS = 4_000_000
FRAME_MIN_SIDE = 120
MAX_FRAMES = 3


def _process(frames: list[bytes]) -> list[ProcessedImage]:
    try:
        return [
            process_image(data, max_bytes=FRAME_MAX_BYTES, max_pixels=FRAME_MAX_PIXELS, min_side=FRAME_MIN_SIDE)
            for data in frames
        ]
    except ImageRejectedError as exc:
        raise ApiError(422, "invalid_frame", "A frame couldn't be read as an image.") from exc


async def is_held(session: AsyncSession, user_id: uuid.UUID) -> bool:
    return bool((await session.execute(select(held_by_live_check(user_id)))).scalar_one())


@dataclass(frozen=True)
class Flagged:
    out: FlagOut
    notify: list[uuid.UUID]


async def flag(
    session: AsyncSession,
    settings: Settings,
    storage: ObjectStorage,
    jobs: JobQueue,
    *,
    call_id: uuid.UUID,
    me: uuid.UUID,
    score: float,
    frames: list[bytes],
    now: datetime,
) -> Flagged:
    """The check on `me`'s device fired on the other person's video in this call."""
    call = await service._mine(session, settings, call_id, me, now)  # locked, its time applied
    if not call.checked:
        raise ApiError(409, "call_not_checked", "The check doesn't run in this call.")
    if call.connected_at is None:
        raise ApiError(409, "call_not_connected", "This call hasn't connected.")
    if call.ended_at is not None and call.ended_at < now - FLAG_GRACE:
        raise ApiError(409, "call_ended", "This call has ended.")
    if not 1 <= len(frames) <= MAX_FRAMES:  # the form's own limits, for callers that skip it
        raise ApiError(422, "invalid_frame", "Send 1 to 3 frames.")
    processed = await asyncio.to_thread(_process, frames)
    subject = service.other(call, me)
    await session.execute(select(User.id).where(User.id == subject).with_for_update(key_share=True))

    outcome = await _decide(session, subject, now)
    notify: list[uuid.UUID] = []
    stored: list[str] = []  # a hold's frame files, deleted again if the transaction fails
    try:
        if outcome is FlagOutcome.warned and not await service.warned_in(session, call.id, subject):
            session.add(
                LiveCheckFlag(call_id=call.id, subject_id=subject, reporter_id=me, outcome=FlagOutcome.warned,
                              score=score, created_at=now)
            )  # fmt: skip
            record(session, "live_check.warned", actor=me, target_type="user", target_id=subject, call=str(call.id))
            notify = [subject]
        elif outcome is FlagOutcome.held and not await is_held(session, subject):
            await _hold(session, storage, jobs, call_id=call.id, me=me, subject=subject, score=score,
                        frames=processed, stored=stored, now=now)  # fmt: skip
            if call.state is not CallState.ended:
                service._end(call, CallEndReason.report, now)
            # Live pauses for them now: any other call of theirs ends, and they leave the queue.
            notify = [subject, *await service.end_all_for(session, subject, now)]
        out = FlagOut(outcome=outcome.value, call=await service.call_out(session, settings, call, me, now))
        await session.commit()
    except BaseException:
        for key in stored:
            await storage.delete(key)
        raise
    return Flagged(out, notify)


async def _decide(session: AsyncSession, subject: uuid.UUID, now: datetime) -> FlagOutcome:
    if await is_held(session, subject):
        return FlagOutcome.held
    warning = await service.latest_warning(session, subject, now)
    # Within FLAG_GAP of the warning, it's the same firing sent again (a retry).
    return FlagOutcome.held if warning is not None and warning <= now - FLAG_GAP else FlagOutcome.warned


async def _hold(
    session: AsyncSession,
    storage: ObjectStorage,
    jobs: JobQueue,
    *,
    call_id: uuid.UUID,
    me: uuid.UUID,
    subject: uuid.UUID,
    score: float,
    frames: list[ProcessedImage],
    stored: list[str],
    now: datetime,
) -> None:
    """Within the caller's transaction: the report, its frames, the flag. Each stored file's key goes
    into `stored`, for the caller to delete if the transaction fails."""
    report = Report(
        reporter_id=me, subject_id=subject, reason=ReportReason.explicit, details=None, call_id=call_id,
        priority=PRIORITY[ReportReason.explicit], status=ReportStatus.open, source=ReportSource.live_check,
        created_at=now,
    )  # fmt: skip
    session.add(report)
    await session.flush()
    for position, frame in enumerate(frames, start=1):
        base = new_photo_base()
        keys = photo_keys(base)
        await storage.put(keys["large"], frame.large, "image/jpeg")
        stored.append(keys["large"])
        await storage.put(keys["small"], frame.small, "image/jpeg")
        stored.append(keys["small"])
        session.add(ReportFrame(report_id=report.id, position=position, storage_key=base, created_at=now))
    session.add(
        LiveCheckFlag(call_id=call_id, subject_id=subject, reporter_id=me, outcome=FlagOutcome.held,
                      score=score, report_id=report.id, created_at=now)
    )  # fmt: skip
    record(
        session, "live_check.held", actor=me, target_type="report", target_id=report.id, call=str(call_id),
        frames=len(frames),
    )  # fmt: skip
    await queue_urgent_alert(session, jobs)
    await session.flush()


async def expire_frames(session: AsyncSession, jobs: JobQueue, now: datetime) -> int:
    """The frames whose time is up: `CHECK_FRAMES` after the decision, `CHECK_FRAMES_MAX` after they
    were taken. Their files go in the same transaction (a queued job). Commits."""
    due = (
        (
            await session.execute(
                select(ReportFrame)
                .join(Report, Report.id == ReportFrame.report_id)
                .where(
                    (Report.resolved_at < now - retention.CHECK_FRAMES)
                    | (ReportFrame.created_at < now - retention.CHECK_FRAMES_MAX)
                )
                .with_for_update(of=ReportFrame, skip_locked=True)
            )
        )
        .scalars()
        .all()
    )
    keys = [key for frame in due for key in photo_keys(frame.storage_key).values()]
    for frame in due:
        await session.delete(frame)
    if keys:
        await jobs.defer(session, DELETE_OBJECTS, keys=keys)
        record(session, "live_check.frames_deleted", actor=None, frames=len(due))
    await session.commit()
    return len(due)
