"""Fixed-window rate limiter.

Uses Redis when REDIS_URL is configured (shared across workers); otherwise an in-process dictionary, which is
correct for a single API process (the local dev setup).
"""

import threading
import time
from collections.abc import Callable

from fastapi import HTTPException, Request, status

from app.core.config import get_settings

_lock = threading.Lock()
_counters: dict[str, tuple[int, float]] = {}


def _hit_memory(key: str, window: int) -> int:
    now = time.monotonic()
    with _lock:
        count, start = _counters.get(key, (0, now))
        if now - start >= window:
            count, start = 0, now
        count += 1
        _counters[key] = (count, start)
        return count


def _hit_redis(url: str, key: str, window: int) -> int:
    import redis

    client = redis.Redis.from_url(url, socket_timeout=1)
    pipe = client.pipeline()
    pipe.incr(key)
    pipe.expire(key, window, nx=True)
    return int(pipe.execute()[0])


def reset() -> None:
    with _lock:
        _counters.clear()


def rate_limit(scope: str, limit: int | None = None, window_seconds: int = 60) -> Callable[[Request], None]:
    def dependency(request: Request) -> None:
        settings = get_settings()
        if not settings.rate_limit_enabled:
            return
        max_hits = limit or settings.rate_limit_auth_per_minute
        client = request.client.host if request.client else "unknown"
        key = f"rl:{scope}:{client}"
        try:
            count = _hit_redis(settings.redis_url, key, window_seconds) if settings.redis_url else _hit_memory(key, window_seconds)
        except Exception:
            count = _hit_memory(key, window_seconds)
        if count > max_hits:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please wait and try again.",
                headers={"Retry-After": str(window_seconds)},
            )

    return dependency
