import os
import time

from redis.exceptions import RedisError

WINDOW_SECONDS = 60


def _limit() -> int:
    try:
        return int(os.environ.get("RATE_LIMIT_PER_MIN", "600"))
    except ValueError:
        return 600


def rate_limit_retry_after(r, project_id, now=None) -> int:
    """Return 0 if the request is allowed, else seconds to wait before retrying.

    Fixed one-minute window per project. A limit of 0 or less disables it.
    If Redis is unavailable, allow the request (fail open); the queue write
    will report its own 503.
    """
    limit = _limit()
    if limit <= 0:
        return 0

    now = time.time() if now is None else now
    window = int(now // WINDOW_SECONDS)
    key = f"ratelimit:{project_id}:{window}"

    try:
        count = r.incr(key)
        if count == 1:
            r.expire(key, WINDOW_SECONDS * 2)
    except RedisError:
        return 0

    if count > limit:
        return max(1, int((window + 1) * WINDOW_SECONDS - now))

    return 0
