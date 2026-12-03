"""Members' two-step sign-in (stage 30c, D181): `/v1/me/two-step` to set it up, turn it off and
make new recovery codes; `/v1/auth/second-step` to finish a sign-in with a code."""

from __future__ import annotations

from fastapi import APIRouter, Request, Response, status

from app.modules.auth import cookies
from app.modules.auth.deps import AuthCtx, CurrentSession, DbSession
from app.modules.auth.router import SessionCookie, tickets
from app.modules.auth.schemas import SessionOut
from app.modules.twostep import service
from app.modules.twostep.schemas import CodeIn, PasswordIn, RecoveryCodesOut, SecondStepIn, SetupOut, TwoStepOut
from app.openapi import problems
from app.realtime import RealtimeHub

router = APIRouter(prefix="/v1/me/two-step", tags=["account"], responses=problems(401, 422, 429))
auth_router = APIRouter(prefix="/v1/auth", tags=["auth"], responses=problems(422, 429, 503))


@router.get("", summary="Whether two-step sign-in is on, and how many recovery codes are left")
async def get_two_step(auth: CurrentSession, db: DbSession) -> TwoStepOut:
    return await service.status(db, auth.user)


@router.post(
    "/setup",
    status_code=status.HTTP_201_CREATED,
    responses=problems(403, 409),
    summary="Start setting up two-step sign-in (the password again): a new authenticator key",
)
async def start_two_step(body: PasswordIn, auth: CurrentSession, ctx: AuthCtx, db: DbSession) -> SetupOut:
    return await service.start(ctx, db, auth.user, body.password)


@router.post(
    "/confirm",
    responses=problems(400, 409),
    summary="A first code from the new key turns two-step sign-in on; ten recovery codes, shown once",
)
async def confirm_two_step(
    body: CodeIn, request: Request, auth: CurrentSession, ctx: AuthCtx, db: DbSession
) -> RecoveryCodesOut:
    out, others = await service.confirm(ctx, db, auth.user, auth.session.id, body.code)
    hub: RealtimeHub = request.app.state.realtime
    for session_id in others:  # the devices it signed out lose their realtime connections too
        await hub.revoke(auth.user.id, session_id)
    return out


@router.post(
    "/recovery-codes",
    responses=problems(403, 409),
    summary="Ten new recovery codes (the password again); the old ones stop working",
)
async def new_recovery_codes(body: PasswordIn, auth: CurrentSession, ctx: AuthCtx, db: DbSession) -> RecoveryCodesOut:
    return await service.new_codes(ctx, db, auth.user, body.password)


@router.post(
    "/off",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=problems(403, 409),
    summary="Turn two-step sign-in off (the password again)",
)
async def turn_off_two_step(body: PasswordIn, auth: CurrentSession, ctx: AuthCtx, db: DbSession) -> Response:
    await service.turn_off(ctx, db, auth.user, body.password)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@auth_router.post(
    "/second-step",
    responses=problems(400, 403),
    summary="Finish a sign-in with a code from the authenticator app or a recovery code; opens a session",
)
async def second_step(
    body: SecondStepIn,
    request: Request,
    response: Response,
    *,
    ctx: AuthCtx,
    db: DbSession,
    cookie: SessionCookie = None,
) -> SessionOut:
    out = await service.complete(ctx, db, tickets(request), body, request.headers.get("user-agent"))
    return cookies.deliver(out, response, cookie, ctx.clock())
