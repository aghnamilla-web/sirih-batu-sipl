"""Rate limit for /inspect (NF-07) and the JSON access log (NF-08)."""
from __future__ import annotations

import json
import logging
import threading
import time
from collections import deque

from fastapi import Request
from fastapi.responses import JSONResponse

from app.core.errors import error_body

access_log = logging.getLogger("sirih_batu.access")


class SlidingWindowLimiter:
    """At most ``limit`` requests per ``window`` seconds per key (client IP)."""

    def __init__(self, limit: int, window: float = 1.0, max_keys: int = 10_000):
        self.limit = limit
        self.window = window
        self.max_keys = max_keys
        self._hits: dict[str, deque] = {}
        self._lock = threading.Lock()

    def allow(self, key: str, now: float | None = None) -> tuple[bool, float]:
        """Return (allowed, retry_after_seconds)."""
        if self.limit <= 0:
            return True, 0.0
        now = time.monotonic() if now is None else now
        with self._lock:
            q = self._hits.get(key)
            if q is None:
                if len(self._hits) >= self.max_keys:
                    self._prune(now)
                q = self._hits[key] = deque()
            while q and now - q[0] >= self.window:
                q.popleft()
            if len(q) >= self.limit:
                return False, max(0.0, self.window - (now - q[0]))
            q.append(now)
            return True, 0.0

    def _prune(self, now: float) -> None:
        for k in [k for k, q in self._hits.items() if not q or now - q[-1] >= self.window]:
            del self._hits[k]


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def install(app, limiter: SlidingWindowLimiter, log_enabled: bool) -> None:
    @app.middleware("http")
    async def _middleware(request: Request, call_next):
        t0 = time.perf_counter()
        path = request.url.path
        if path.endswith("/api/v1/inspect"):
            ok, retry = limiter.allow(client_ip(request))
            if not ok:
                resp = JSONResponse(error_body("RATE_LIMITED", "Terlalu banyak permintaan inspeksi. Coba lagi sebentar.",
                                               {"limit_per_second": limiter.limit}),
                                    status_code=429,
                                    headers={"Retry-After": str(max(1, round(retry + 0.5))),
                                             "Cache-Control": "no-store"})
                _log(log_enabled, request, 429, t0)
                return resp
        response = await call_next(request)
        ms = (time.perf_counter() - t0) * 1000
        response.headers["Server-Timing"] = f"app;dur={ms:.1f}"
        _log(log_enabled, request, response.status_code, t0)
        return response


def _log(enabled: bool, request: Request, status: int, t0: float) -> None:
    if not enabled:
        return
    access_log.info(json.dumps({
        "ts": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "method": request.method,
        "endpoint": request.url.path,
        "query": request.url.query or None,
        "status": status,
        "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
        "client": client_ip(request),
    }, ensure_ascii=False))
