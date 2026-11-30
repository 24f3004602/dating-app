"""Browser tests only: a staff account that can sign in, and something to moderate.

Creates a labelled e2e admin with the password given on the command line (the
seeded fixtures use an undeliverable domain and can never sign in), issues it
a one-time enrolment token, files a labelled report between two seeded fixture
profiles, a Plus pass payment from a fixture waiting for an admin (D127), a
photo check from another fixture waiting for review (D164), and a hold by Live's
nudity check (D167): a call between two more fixtures, the warning, and the
report with 3 still frames (plain coloured pictures, nothing else).
The report names the subject's first photo and holds it, as the API does for a
report of impersonation (D157), so the console shows the hold and its release.
Prints JSON: {"email", "enrollment_token", "report_id", "payment_utr", "check_name",
"live_check_report_id"}.

Refuses any database whose name does not end in `_e2e_test`, and production.
Run after `seed-dev` (the e2e global setup does both).
"""

from __future__ import annotations

import argparse
import io
import json
import sys
from datetime import date, timedelta

from PIL import Image
from sqlalchemy import select
from sqlalchemy.engine import make_url

import app.models  # noqa: F401 - every table, so foreign keys resolve
from app.cli import run_async
from app.clock import system_clock
from app.config import get_settings
from app.db import create_engine, create_session_factory
from app.fixtures import PROFILES
from app.modules.accounts.models import User, UserRole, UserStatus
from app.modules.auth.crypto import derive_key
from app.modules.auth.passwords import Passwords
from app.modules.billing.models import PlusPayment, PlusPaymentStatus
from app.modules.calls.models import Call, CallEndReason, CallState, FlagOutcome, LiveCheckFlag
from app.modules.media.models import ModerationState, Photo
from app.modules.photochecks.models import CheckState, Gesture, PhotoCheck
from app.modules.safety.models import Report, ReportFrame, ReportReason, ReportSource, ReportStatus
from app.modules.staff.service import issue_enrollment
from app.providers.storage import create_storage, new_photo_base, photo_keys


def _selfie(size: tuple[int, int], colour: str = "#2f6b62") -> bytes:
    out = io.BytesIO()
    Image.new("RGB", size, colour).save(out, "JPEG", quality=80)
    return out.getvalue()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--password", required=True)
    args = parser.parse_args()
    settings = get_settings()
    name = make_url(settings.database_url.get_secret_value()).database or ""
    if settings.is_production or not name.endswith("_e2e_test"):
        print(f"refusing to touch {name!r}: e2e database names end in _e2e_test", file=sys.stderr)
        return 2
    admin_email = "e2e-admin@example.com"
    payment_utr = "600000000017"  # made up: nothing is paid in the e2e run
    reporter_email, subject_email = PROFILES[3].email, PROFILES[0].email
    checked = PROFILES[1]
    viewer, shown = PROFILES[7], PROFILES[2]  # Live's nudity check: Diya's device, Rohan's video

    async def go() -> dict[str, str]:
        engine = create_engine(settings)
        try:
            async with create_session_factory(engine)() as session:
                now = system_clock()
                session.add(
                    User(
                        email_normalized=admin_email, birthdate=date(1990, 1, 1), role=UserRole.admin,
                        status=UserStatus.active, email_verified_at=now, created_at=now, updated_at=now,
                        password_hash=Passwords(settings.password_hash_profile).hash(args.password),
                    )
                )  # fmt: skip
                await session.flush()
                ids = dict(
                    (await session.execute(
                        select(User.email_normalized, User.id).where(
                            User.email_normalized.in_(
                                [admin_email, reporter_email, subject_email, checked.email, viewer.email, shown.email]
                            )
                        )
                    )).tuples().all()
                )  # fmt: skip
                photo = (
                    await session.execute(
                        select(Photo).where(Photo.user_id == ids[subject_email]).order_by(Photo.position).limit(1)
                    )
                ).scalar_one()
                photo.moderation_state, photo.held_at = ModerationState.pending, now  # held (D157)
                report = Report(
                    reporter_id=ids[reporter_email], subject_id=ids[subject_email], reason=ReportReason.fake,
                    details="E2E test report between two labelled fixtures.", status=ReportStatus.open, priority=3,
                    photo_id=photo.id,
                )  # fmt: skip
                session.add(report)
                session.add(
                    PlusPayment(
                        user_id=ids[reporter_email], code="E2EPAYZZ", amount=29900, currency="INR", days=30,
                        status=PlusPaymentStatus.submitted, utr=payment_utr, submitted_at=now, created_at=now,
                    )
                )  # fmt: skip
                storage = create_storage(settings, derive_key(settings.app_secret_key.get_secret_value(), "media-url"))
                base = new_photo_base()
                keys = photo_keys(base)
                await storage.put(keys["large"], _selfie((1080, 1350)), "image/jpeg")
                await storage.put(keys["small"], _selfie((400, 500)), "image/jpeg")
                session.add(
                    PhotoCheck(
                        user_id=ids[checked.email], gesture=Gesture.thumbs_up, state=CheckState.pending,
                        storage_key=base, created_at=now, submitted_at=now,
                    )
                )  # fmt: skip
                # Live's nudity check (D167): warned, then held, in one call; the frames are plain colours.
                call = Call(
                    user_a_id=ids[viewer.email], user_b_id=ids[shown.email], client_a="e2e-viewer-device",
                    client_b="e2e-shown-device", state=CallState.ended, limit_s=60, free_a=True, free_b=True,
                    connected_at=now - timedelta(seconds=90), ends_at=now - timedelta(seconds=30),
                    ended_at=now - timedelta(seconds=50), end_reason=CallEndReason.report, checked=True,
                    created_at=now - timedelta(seconds=100),
                )  # fmt: skip
                session.add(call)
                await session.flush()
                held = Report(
                    reporter_id=ids[viewer.email], subject_id=ids[shown.email], reason=ReportReason.explicit,
                    status=ReportStatus.open, priority=2, call_id=call.id, source=ReportSource.live_check,
                    created_at=now - timedelta(seconds=50),
                )  # fmt: skip
                session.add(held)
                await session.flush()
                session.add_all([
                    LiveCheckFlag(call_id=call.id, subject_id=ids[shown.email], reporter_id=ids[viewer.email],
                                  outcome=FlagOutcome.warned, score=0.93, created_at=now - timedelta(seconds=70)),
                    LiveCheckFlag(call_id=call.id, subject_id=ids[shown.email], reporter_id=ids[viewer.email],
                                  outcome=FlagOutcome.held, score=0.97, report_id=held.id,
                                  created_at=now - timedelta(seconds=50)),
                ])  # fmt: skip
                for position, colour in enumerate(("#4a6c3f", "#3d5a80", "#7a4b2f"), start=1):
                    frame = new_photo_base()
                    frame_keys = photo_keys(frame)
                    await storage.put(frame_keys["large"], _selfie((640, 480), colour), "image/jpeg")
                    await storage.put(frame_keys["small"], _selfie((400, 300), colour), "image/jpeg")
                    session.add(ReportFrame(report_id=held.id, position=position, storage_key=frame,
                                            created_at=now - timedelta(seconds=50)))  # fmt: skip
                await session.commit()
                token, _ = await issue_enrollment(session, settings, None, ids[admin_email], system_clock())
                return {
                    "email": admin_email, "enrollment_token": token, "report_id": str(report.id),
                    "payment_utr": payment_utr, "check_name": checked.name, "live_check_report_id": str(held.id),
                }  # fmt: skip
        finally:
            await engine.dispose()

    print(json.dumps(run_async(go)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
