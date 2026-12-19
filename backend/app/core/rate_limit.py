"""Lightweight per-IP sliding-window in-memory rate limiter for Guest Mode endpoints."""

import math
import time
from collections import defaultdict, deque
from collections.abc import Callable

from fastapi import Request, status

from app.core.config import get_settings
from app.core.exceptions import SahayakError

_BUCKETS: dict[tuple[str, str], deque[float]] = defaultdict(deque)


def reset_rate_limits() -> None:
    """Clear all in-memory rate limit buckets (for test isolation)."""
    _BUCKETS.clear()


def _extract_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first_hop = forwarded.split(",", 1)[0].strip()
        if first_hop:
            return first_hop
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def rate_limit_dependency(
    bucket: str,
    *,
    max_requests: int,
    window_seconds: int = 60,
) -> Callable[[Request], None]:
    """Return a FastAPI dependency enforcing per-IP sliding-window request limits."""

    def _enforce(request: Request) -> None:
        if not get_settings().rate_limit_enabled:
            return
        now = time.monotonic()
        cutoff = now - window_seconds
        key = (bucket, _extract_client_ip(request))
        hits = _BUCKETS[key]
        while hits and hits[0] <= cutoff:
            hits.popleft()
        if len(hits) >= max_requests:
            retry_after = max(1, math.ceil(window_seconds - (now - hits[0])))
            raise SahayakError(
                code="RATE_LIMIT_EXCEEDED",
                message_en="Too many requests. Please wait a moment and try again.",
                message_te="చాలా ఎక్కువ అభ్యర్థనలు వచ్చాయి. కొద్దిసేపు ఆగి మళ్లీ ప్రయత్నించండి.",
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                details={"retry_after_sec": retry_after, "bucket": bucket},
            )
        hits.append(now)

    return _enforce
