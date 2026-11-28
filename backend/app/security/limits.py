"""In-process rate and concurrency limits for paid analysis runs.

Limits are per server instance; serverless platforms may run several instances.
"""

from __future__ import annotations

import time
from collections import deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import HTTPException, Request

from app.config import settings


def client_key(request: Request) -> str:
    """Vercel sets x-real-ip / x-forwarded-for at its edge; fall back to the socket peer."""
    real_ip = request.headers.get("x-real-ip")
    if real_ip:
        return real_ip.strip()
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


class RunLimiter:
    def __init__(self) -> None:
        self._active = 0
        self._hits: dict[str, deque[float]] = {}

    @property
    def active(self) -> int:
        return self._active

    def reset(self) -> None:
        self._active = 0
        self._hits.clear()

    @asynccontextmanager
    async def slot(self, key: str) -> AsyncIterator[None]:
        now = time.monotonic()
        window = settings.rate_limit_window_seconds
        hits = self._hits.setdefault(key, deque())
        while hits and now - hits[0] > window:
            hits.popleft()
        if len(hits) >= settings.max_runs_per_client_per_window:
            retry_after = int(window - (now - hits[0])) + 1
            raise HTTPException(
                status_code=429,
                detail=(
                    f"Analysis limit reached ({settings.max_runs_per_client_per_window} runs per "
                    f"{window // 60} minutes). Try again in about {max(1, retry_after // 60)} minute(s)."
                ),
                headers={"Retry-After": str(retry_after)},
            )
        if self._active >= settings.max_concurrent_runs:
            raise HTTPException(
                status_code=429,
                detail="Too many analyses are running right now. Try again in a minute.",
                headers={"Retry-After": "60"},
            )
        hits.append(now)
        self._active += 1
        try:
            yield
        finally:
            self._active -= 1
            if not hits:
                self._hits.pop(key, None)


run_limiter = RunLimiter()
