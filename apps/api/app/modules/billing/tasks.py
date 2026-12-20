"""Billing jobs, registered under the `billing` namespace (D094)."""

from __future__ import annotations

import procrastinate

from app.jobs import worker_context
from app.modules.billing import passes
from app.providers.payments import PaymentsUnavailableError

blueprint = procrastinate.Blueprint()
RETRY = procrastinate.RetryStrategy(max_attempts=8, exponential_wait=60, retry_exceptions={PaymentsUnavailableError})
ALERT_RETRY = procrastinate.RetryStrategy(max_attempts=5, exponential_wait=10)


# Deferred by name: passes.ALERT_PAYMENTS. One waits at a time (D200).
@blueprint.task(name="alert_payments", retry=ALERT_RETRY, queueing_lock="billing:alert_payments")
async def alert_payments() -> None:
    ctx = worker_context()
    async with ctx.session_factory() as session:
        await passes.alert_waiting(session, ctx.settings, ctx.email_sender, now=ctx.clock())


@blueprint.task(name="cancel_for_deletion", retry=RETRY)
async def cancel_for_deletion(subscription_id: str) -> None:
    """Someone asked to delete their account: stop charging them now."""
    await worker_context().payments.cancel(subscription_id, at_cycle_end=False)
