"""The operator's alert for Plus payments waiting to be checked (D200). Counts, a time and a link
only: no names, references, codes or amounts (privacy inventory), because the message passes
through an email provider; the console shows the rest to admins."""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from app.providers.email import EmailMessage


def _ago(seconds: float) -> str:
    minutes = max(0, int(seconds // 60))
    if minutes < 120:
        return f"{minutes} minute{'' if minutes == 1 else 's'} ago"
    hours = minutes // 60
    return f"{hours} hours ago"


def payments_waiting(
    to: str, *, brand: str, site_url: str, count: int, oldest: datetime, now: datetime, tz: str
) -> EmailMessage:
    when = oldest.astimezone(ZoneInfo(tz)).strftime("%d %b, %H:%M").lstrip("0")
    one = count == 1
    return EmailMessage(
        to=to,
        subject=f"[{brand}] {count} Plus payment{'' if one else 's'} to check",
        text=(
            f"{count} {'member has' if one else 'members have'} paid for {brand} Plus by UPI and sent the "
            f"payment's reference. {'It waits' if one else 'They wait'} for you to find "
            f"{'it' if one else 'them'} in the bank account, then approve or reject.\n\n"
            f"The oldest was sent on {when} (India time), {_ago((now - oldest).total_seconds())}. "
            "The app tells members it usually takes less than a day.\n\n"
            f"Check them: {site_url}/admin/payments\n\n"
            "This message names no one and holds no payment details. It comes because "
            "MODERATION_ALERT_EMAIL is set on the server."
        ),
    )
