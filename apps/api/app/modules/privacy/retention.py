"""Retention periods: the privacy inventory's rules, in one place (D084).

Every period here appears in `replica/privacy-data-inventory.md`; change both
together. Periods marked (R) there need a lawyer's confirmation before launch.
The audit trail and moderation records (3 years) are purged by a database
function with the period fixed inside it (migration 0009), so the app cannot
delete recent records.
"""

from __future__ import annotations

from datetime import timedelta

# Account deletion (D083).
ACCOUNT_GRACE = timedelta(days=7)  # hidden at once; purged after this
REPORT_HOLD_MAX = timedelta(days=30)  # an open report about the account delays the purge, at most this long
BANNED_ACCOUNT = timedelta(days=90)  # (R) a banned account is purged this long after the ban
DELETED_ACCOUNT_RECORD = timedelta(days=365)  # (R) consent proof and, for bans, the email hash
UNVERIFIED_ACCOUNT = timedelta(days=7)  # sign-ups whose email was never confirmed

# Conversations and discovery.
CLOSED_CONVERSATION = timedelta(days=30)  # after unmatch, block, ban or deletion (reports keep their copy)
DAILY_PICKS_DAYS = 7

# Live calls (stage 23, D123): who called whom, when, how long and how it ended.
# Kept for safety reviews and the free-call count's disputes; a record an open
# report names is kept until the report is resolved.
CALL_RECORD = timedelta(days=90)  # (R)
STALE_QUEUE_ENTRY = timedelta(hours=1)  # a waiting member who stopped sending heartbeats

# The Plus pass (D127): attempts nobody paid for go after a month; payment
# records are accounting records, kept for the accounting period (tax law asks
# for about eight years), without the link to a deleted account.
UNPAID_PLUS_PAYMENT = timedelta(days=30)
PLUS_PAYMENT_RECORD = timedelta(days=8 * 365)  # (R)

# Authentication.
ENDED_SESSION = timedelta(days=30)  # after expiry or revocation
EXPIRED_CODE = timedelta(days=1)
ENDED_ENROLLMENT = timedelta(days=30)  # staff enrolment tokens, after use or expiry
# Waitlist (stage 20c, D101): an unconfirmed entry goes when its link expires
# (7 days, or 7 days after joining if no link was sent yet).
WAITLIST_UNSENT = timedelta(days=7)
WAITLIST_AFTER_OPENING = timedelta(days=30)  # after the one opening email
WAITLIST_MAX = timedelta(days=365)  # (R) every entry, whatever its state

# Safety.
REPORTER_LINK = timedelta(days=90)  # (R) after resolution, the report no longer names its reporter
RESOLVED_REPORT = timedelta(days=730)  # (R) after resolution, the report is deleted

# Background jobs: finished or failed job rows (IDs and kinds only).
FINISHED_JOB_HOURS = 30 * 24

# A selfie for the blue tick that nobody decided on (D164); decided ones go at the decision.
UNDECIDED_SELFIE = timedelta(days=14)

# Live's nudity check (D167): the still frames kept for a hold go this long after staff
# decide, and this long after they were taken whatever happens. A warning keeps no frames;
# its record goes with the call's (CALL_RECORD), and only warnings this recent count.
CHECK_FRAMES = timedelta(days=30)
CHECK_FRAMES_MAX = timedelta(days=90)
CHECK_WARNING = timedelta(days=90)
