from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, Field, StringConstraints, model_validator

from app.modules.accounts.models import UserStatus
from app.modules.auth.schemas import Email
from app.modules.profiles.schemas import PhotoOut, PhotoUrls, PromptAnswerOut
from app.modules.safety.models import ActionKind, ReportReason, ReportSource, ReportStatus
from app.schemas import ApiModel
from app.text import clean_text


def _note(v: str) -> str:
    text = clean_text(v, max_lines=10)
    if len(text) > 500:
        raise ValueError("at most 500 characters")
    return text


Note = Annotated[str, Field(min_length=1, max_length=550), AfterValidator(_note)]


class SubjectBrief(ApiModel):
    user_id: uuid.UUID
    display_name: str | None
    account_status: UserStatus


class QueueItem(ApiModel):
    id: uuid.UUID
    reason: ReportReason
    priority: int = Field(description="1 first (underage), 2 harm, 3 the rest")
    status: ReportStatus
    about: Literal["profile", "message", "photo", "call"]
    created_at: datetime
    subject: SubjectBrief | None = Field(description="None if the account has gone")
    assignee_id: uuid.UUID | None
    open_reports_on_subject: int
    source: ReportSource = Field(description="live_check: made by Live's nudity check; only an admin can open it")


class ActionOut(ApiModel):
    id: uuid.UUID
    action: ActionKind
    moderator_id: uuid.UUID
    target_user_id: uuid.UUID | None
    report_id: uuid.UUID | None
    note: str | None
    created_at: datetime


class SubjectDetail(ApiModel):
    """What members could see of them, plus the account state. Never their
    email, birthdate, location or conversations."""

    user_id: uuid.UUID
    display_name: str | None
    age: int
    account_status: UserStatus
    joined: date
    bio: str | None
    prompts: list[PromptAnswerOut]
    photos: list[PhotoOut] = Field(description="Every photo, any moderation state")
    reports_on_subject: int


class CheckFrameOut(ApiModel):
    """A still frame Live's nudity check kept (D167). Admins only."""

    position: int
    urls: PhotoUrls
    urls_expire_at: datetime
    taken_at: datetime


class CheckFlagOut(ApiModel):
    """One time Live's nudity check fired on the member's video (D167)."""

    at: datetime
    outcome: Literal["warned", "held"]
    score: float = Field(description="The check's highest score, as the device reported it (0 to 1)")
    call_id: uuid.UUID


class ReporterCheckRecord(ApiModel):
    """How the device behind one of the check's reports has fired (D167): a device whose holds keep being
    dismissed may be making mistakes, or sending pictures that weren't from its calls."""

    flags: int = Field(description="Firings this member's device reported in the last 90 days")
    dismissed: int = Field(description="Holds from their device that our team dismissed (while still linked to them)")


class ReportDetail(ApiModel):
    id: uuid.UUID
    reason: ReportReason
    details: str | None
    status: ReportStatus
    priority: int
    created_at: datetime
    reporter_id: uuid.UUID | None = Field(description="Pseudonymous: an ID, never the reporter's profile")
    assignee_id: uuid.UUID | None
    evidence_text: str | None = Field(description="A copy of the reported message: the only message text staff see")
    message_removed: bool
    photo: PhotoOut | None
    photo_held: bool = Field(
        description="The photo is held, hidden from members, until you decide (D157): removing it rejects it, "
        "dismissing the report gives it back"
    )
    call_started_at: datetime | None = Field(description="For a report from a Live call, if its record is kept")
    call_seconds: int | None = Field(description="How long that call ran once connected")
    subject: SubjectDetail | None
    history: list[ActionOut] = Field(description="Earlier actions on this account")
    source: ReportSource = Field(description="live_check: made by Live's nudity check after a warning (D167)")
    frames: list[CheckFrameOut] | None = Field(
        description="The check's still frames (admins only, so None for anyone else): compare them with the "
        "member's photos before deciding; a modified app could send frames that weren't from the call"
    )
    check_flags: list[CheckFlagOut] = Field(
        description="Each time Live's nudity check fired on the member in the last 90 days, newest first"
    )
    reporter_check_record: ReporterCheckRecord | None = Field(
        description="For the check's reports: how the device that sent the frames has fired (None otherwise)"
    )


class ReportActionIn(ApiModel):
    action: Literal["dismiss", "warn", "remove_photo", "remove_message", "suspend", "ban"]
    note: Note | None = None


class PendingPhoto(ApiModel):
    user_id: uuid.UUID
    display_name: str | None
    photo: PhotoOut
    held: bool = Field(description="Held after a report of sexual content or impersonation (D157): decide it first")


class PhotoDecisionIn(ApiModel):
    decision: Literal["approve", "reject"]
    note: Note | None = None


class MemberSearchIn(ApiModel):
    """Find the member an emailed complaint is about (stage 28e-2, D158): by their address, or by the
    first name and age their profile shows. In the body, never the URL: a search term is personal data."""

    email: Email | None = Field(default=None, repr=False)
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)] | None = Field(
        default=None, repr=False
    )
    age: int | None = Field(default=None, ge=18, le=120)

    @model_validator(mode="after")
    def _one_way(self) -> MemberSearchIn:
        by_name = self.name is not None or self.age is not None
        if (self.email is not None) == by_name or (by_name and (self.name is None or self.age is None)):
            raise ValueError("search by email, or by first name and age")
        return self


class AccountActionIn(ApiModel):
    action: Literal["suspend", "ban", "reinstate"]
    note: Note = Field(description="Required: why")


class AuditEntryOut(ApiModel):
    id: uuid.UUID
    actor_id: uuid.UUID | None
    action: str
    target_type: str | None
    target_id: uuid.UUID | None
    request_id: str | None
    details: dict[str, Any]
    created_at: datetime
