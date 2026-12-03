"""Sign-ins waiting for the second step, in Redis (stage 30c, D181).

The right password (or Google) for an account with two-step sign-in gives a ticket instead of a
session: a random value stored only as its SHA-256, for five minutes, good for five wrong codes,
which remembers whether the sign-in was keeping an account waiting to be deleted. The code (or a
recovery code) is checked against it, and a success deletes it. Like the rate limits, this fails
closed: no Redis, no sign-in.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.errors import ApiError
from app.modules.staff.crypto import challenge_digest, new_challenge

TTL_S = 300
MAX_ATTEMPTS = 5


@dataclass(frozen=True)
class Ticket:
    user_id: uuid.UUID
    restore: bool
    via: str  # "password" or "google", for the audit log


def _unavailable() -> ApiError:
    return ApiError(503, "rate_limit_unavailable", "Please try again shortly.", headers={"Retry-After": "30"})


def _text(v: bytes | str) -> str:
    return v.decode() if isinstance(v, bytes) else v


class SecondStepTickets:
    def __init__(self, redis: Redis, prefix: str) -> None:
        self._redis = redis
        self._prefix = prefix

    def _key(self, value: str) -> str:
        return f"{self._prefix}:member:second_step:{challenge_digest(value)}"

    async def create(self, user_id: uuid.UUID, *, restore: bool, via: str) -> str:
        value, _ = new_challenge()
        try:
            async with self._redis.pipeline(transaction=True) as pipe:
                pipe.hset(
                    self._key(value),
                    mapping={"user_id": str(user_id), "attempts": 0, "restore": int(restore), "via": via},
                )
                pipe.expire(self._key(value), TTL_S)
                await pipe.execute()
        except (RedisError, OSError) as exc:
            raise _unavailable() from exc
        return value

    async def get(self, value: str) -> Ticket | None:
        try:
            data = await self._redis.hgetall(self._key(value))
        except (RedisError, OSError) as exc:
            raise _unavailable() from exc
        if not data:
            return None
        fields = {_text(k): _text(v) for k, v in data.items()}
        return Ticket(user_id=uuid.UUID(fields["user_id"]), restore=fields.get("restore") == "1",
                      via=fields.get("via", "password"))  # fmt: skip

    async def failed(self, value: str) -> None:
        """Count a wrong code; the ticket goes after the fifth."""
        key = self._key(value)
        try:
            if await self._redis.hincrby(key, "attempts", 1) >= MAX_ATTEMPTS:
                await self._redis.delete(key)
        except (RedisError, OSError) as exc:
            raise _unavailable() from exc

    async def consume(self, value: str) -> None:
        try:
            await self._redis.delete(self._key(value))
        except (RedisError, OSError) as exc:
            raise _unavailable() from exc
