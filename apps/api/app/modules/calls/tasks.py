"""Live jobs, registered under the `calls` namespace (stage 29c, D167)."""

from __future__ import annotations

import procrastinate

from app.jobs import JobQueue, get_job_app, worker_context
from app.modules.calls import check

blueprint = procrastinate.Blueprint()
RETRY = procrastinate.RetryStrategy(max_attempts=3, exponential_wait=60)

EXPIRE_FRAMES_CRON = "53 * * * *"  # hourly


@blueprint.periodic(cron=EXPIRE_FRAMES_CRON)
@blueprint.task(name="expire_frames", retry=RETRY, queueing_lock="calls:expire_frames")
async def expire_frames(timestamp: int) -> None:
    """The nudity check's frames, 30 days after the decision (90 after they were taken at the latest)."""
    ctx = worker_context()
    async with ctx.session_factory() as session:
        await check.expire_frames(session, JobQueue(get_job_app()), ctx.clock())
