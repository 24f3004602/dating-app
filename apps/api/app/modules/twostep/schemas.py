"""Request and response models for members' two-step sign-in (stage 30c, D181)."""

from __future__ import annotations

from datetime import datetime

from pydantic import Field

from app.schemas import ApiModel


class TwoStepOut(ApiModel):
    """Where two-step sign-in stands for this account."""

    # False for an account that signs in only with Google (D134): Google's own 2-Step
    # Verification protects it; ours needs a password to stand beside.
    available: bool
    on: bool
    on_since: datetime | None = None
    recovery_codes_left: int = 0


class PasswordIn(ApiModel):
    # Asked again, so a phone left signed in can't change how the account signs in.
    password: str = Field(min_length=1, max_length=1024, repr=False)


class SetupOut(ApiModel):
    """A new authenticator key, until a first code from it confirms it. `otpauth_uri` opens an
    authenticator app on the phone; `secret` is the same key, to type into one elsewhere."""

    secret: str = Field(repr=False)
    otpauth_uri: str = Field(repr=False)
    account: str


class CodeIn(ApiModel):
    """A 6-digit code from the authenticator, or (signing in) one of the recovery codes."""

    code: str = Field(min_length=6, max_length=32, repr=False)


class RecoveryCodesOut(ApiModel):
    """Ten single-use codes, shown once: each signs in once without the authenticator."""

    recovery_codes: list[str] = Field(repr=False)


class SecondStepIn(CodeIn):
    ticket: str = Field(min_length=20, max_length=256, repr=False)
