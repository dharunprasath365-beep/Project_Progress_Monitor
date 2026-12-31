from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from urllib.parse import urlsplit

from fastapi import HTTPException, Request, status

_LOCK = threading.Lock()
_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def sanitize_http_url(raw: str | None, field_name: str = "URL") -> str:
    """Allow only empty strings or http/https URLs (blocks javascript:, data:, vbscript:)."""
    if raw is None:
        return ""
    value = raw.strip()
    if not value:
        return ""
    parts = urlsplit(value)
    if parts.scheme.lower() not in {"http", "https"} or not parts.netloc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{field_name} must be a valid http:// or https:// URL",
        )
    return value


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def check_rate_limit(bucket_key: str, *, max_requests: int, window_seconds: int) -> None:
    """Simple thread-safe sliding-window rate limiter returning HTTP 429 when exceeded."""
    now = time.monotonic()
    cutoff = now - window_seconds
    with _LOCK:
        q = _BUCKETS[bucket_key]
        while q and q[0] < cutoff:
            q.popleft()
        if len(q) >= max_requests:
            retry_after = max(1, int(window_seconds - (now - q[0])))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please slow down and try again shortly.",
                headers={"Retry-After": str(retry_after)},
            )
        q.append(now)


def reset_rate_limits() -> None:
    """Clear in-memory rate-limit buckets (used by automated tests)."""
    with _LOCK:
        _BUCKETS.clear()
