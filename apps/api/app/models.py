"""Import every model so `Base.metadata` is complete (Alembic, tests)."""

from app.db import Base
from app.modules.accounts.models import Consent, User, UserIdentity
from app.modules.audit.models import AuditLog
from app.modules.auth.models import OneTimeCode, Session
from app.modules.billing.models import PaymentEvent, PlusPayment, Subscription
from app.modules.calls.models import Call, CallMember, CallQueueEntry, LiveCheckFlag
from app.modules.discovery.models import Block, DailyPick, Interaction, Match, Preferences
from app.modules.media.models import Photo
from app.modules.messaging.models import MatchRead, Message
from app.modules.notifications.models import MemberNotice, NotificationPrefs, PushDevice, PushTicket
from app.modules.photochecks.models import PhotoCheck
from app.modules.privacy.models import DeletedAccount
from app.modules.profiles.models import Area, Profile, ProfilePrompt
from app.modules.safety.models import ModerationAction, Report, ReportFrame
from app.modules.staff.models import StaffEnrollment, StaffMfa, StaffRecoveryCode
from app.modules.twostep.models import MemberRecoveryCode, MemberTwoStep
from app.modules.waitlist.models import WaitlistEntry

__all__ = [
    "Area",
    "AuditLog",
    "Base",
    "Block",
    "Call",
    "CallMember",
    "CallQueueEntry",
    "Consent",
    "DailyPick",
    "DeletedAccount",
    "Interaction",
    "LiveCheckFlag",
    "Match",
    "MatchRead",
    "MemberNotice",
    "MemberRecoveryCode",
    "MemberTwoStep",
    "Message",
    "ModerationAction",
    "NotificationPrefs",
    "OneTimeCode",
    "PaymentEvent",
    "Photo",
    "PhotoCheck",
    "PlusPayment",
    "Preferences",
    "Profile",
    "ProfilePrompt",
    "PushDevice",
    "PushTicket",
    "Report",
    "ReportFrame",
    "Session",
    "StaffEnrollment",
    "StaffMfa",
    "StaffRecoveryCode",
    "Subscription",
    "User",
    "UserIdentity",
    "WaitlistEntry",
]
