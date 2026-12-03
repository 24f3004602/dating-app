"""Review accounts (stage 27d, D178): an account an app store's reviewers sign in with.

Google Play's reviewers need to sign in to see the app. The account they get is a full one (an
adult birthdate, a finished profile with two photos marked REVIEW ACCOUNT, the current documents
accepted, its email treated as confirmed), so every screen works. But it is never shown to anyone:
`base_available_to` leaves it out of introductions, likes and Live; its likes are never announced;
Live never pairs it. So no member ever sees it as a person, and nothing it does reaches a member.

`datingapp-api review-account <email>` makes one and prints its password once, for Play Console's
"App access" form. Delete it after the review like any account: `datingapp-api delete-account`.
"""

from __future__ import annotations

import io
import secrets
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from PIL import Image, ImageDraw
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.modules.accounts.models import Consent, ConsentKind, User, UserStatus
from app.modules.audit.service import record
from app.modules.auth.passwords import Passwords
from app.modules.media.models import ModerationState, Photo
from app.modules.profiles.models import Gender, Intent, Profile, Visibility
from app.providers.storage import ObjectStorage, new_photo_base, photo_keys

NAME = "App review"
BIO = "An account for app store reviewers. Nobody sees it, and it doesn't reach anyone."
AREA = "delhi.saket"
AGE = 30
PHOTOS = (("#3b4a5c", (1080, 1350)), ("#5c4a3b", (1080, 1350)))
PASSWORD_BYTES = 18  # 24 characters from the URL-safe alphabet


class ReviewAccountExistsError(Exception):
    """An account already uses this address."""


@dataclass(frozen=True)
class ReviewAccount:
    user_id: uuid.UUID
    email: str
    password: str


def _born(today: date) -> date:
    d = today - timedelta(days=120)
    return d.replace(year=d.year - AGE)


def review_photo(colour: str, index: int, size: tuple[int, int]) -> bytes:
    """A plain picture saying what it is: never a person."""
    img = Image.new("RGB", size, colour)
    draw = ImageDraw.Draw(img)
    scale = max(1, size[0] // 200)
    draw.text((size[0] // 10, size[1] // 3), f"REVIEW ACCOUNT\nphoto {index + 1}", fill="#ffffff", font_size=18 * scale)
    out = io.BytesIO()
    img.save(out, "JPEG", quality=80)
    return out.getvalue()


async def create_review_account(
    session: AsyncSession,
    settings: Settings,
    storage: ObjectStorage,
    passwords: Passwords,
    *,
    email: str,
    now: datetime,
) -> ReviewAccount:
    """Make the account (commits). `email` must be normalized. Its password is random and only returned."""
    if (await session.execute(select(User.id).where(User.email_normalized == email))).scalar_one_or_none():
        raise ReviewAccountExistsError(email)
    password = secrets.token_urlsafe(PASSWORD_BYTES)
    user = User(
        email_normalized=email, password_hash=passwords.hash(password), birthdate=_born(now.date()),
        status=UserStatus.active, email_verified_at=now, last_active_at=now, review_account=True,
        created_at=now, updated_at=now,
    )  # fmt: skip
    session.add(user)
    await session.flush()
    session.add(
        Profile(
            user_id=user.id, display_name=NAME, gender=Gender.woman,
            interested_in=[Gender.man.value, Gender.woman.value, Gender.nonbinary.value], intent=Intent.long_term,
            bio=BIO, area_id=AREA, area_changed_at=now - timedelta(days=2), visibility=Visibility.everyone,
            discovery_paused=False, created_at=now,
        )
    )  # fmt: skip
    for kind, version in ((ConsentKind.terms, settings.terms_version), (ConsentKind.privacy, settings.privacy_version)):
        session.add(Consent(user_id=user.id, kind=kind, version=version, granted_at=now))
    await session.flush()
    for i, (colour, size) in enumerate(PHOTOS):
        base = new_photo_base()
        keys = photo_keys(base)
        await storage.put(keys["large"], review_photo(colour, i, size), "image/jpeg")
        await storage.put(keys["small"], review_photo(colour, i, (400, 500)), "image/jpeg")
        session.add(
            Photo(
                user_id=user.id, position=i, storage_key=base, width=size[0], height=size[1],
                sha256=secrets.token_bytes(32), moderation_state=ModerationState.approved, reviewed_at=now,
                created_at=now,
            )
        )  # fmt: skip
    record(session, "account.review_created", actor=None, target_type="user", target_id=user.id)
    await session.commit()
    return ReviewAccount(user_id=user.id, email=email, password=password)
