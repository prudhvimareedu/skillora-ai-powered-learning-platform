import time
from collections import defaultdict, deque
from typing import Deque, Dict

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.api.deps import get_client_ip
from app.core.config import settings


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Lightweight sliding-window per-client-IP rate limiter (proxy-aware)."""

    def __init__(self, app, max_requests_per_minute: int = 120):
        super().__init__(app)
        self.max_requests = max_requests_per_minute
        self.window = 60.0
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._last_prune: float = time.monotonic()

    async def dispatch(self, request: Request, call_next):
        if request.method == "OPTIONS":
            return await call_next(request)
        if request.url.path in ("/api/health", "/", "/docs", "/openapi.json"):
            return await call_next(request)
        if settings.APP_ENV == "test":
            return await call_next(request)

        client_ip = get_client_ip(request)
        now = time.monotonic()
        dq = self._hits[client_ip]
        while dq and (now - dq[0]) > self.window:
            dq.popleft()

        if len(dq) >= self.max_requests:
            return JSONResponse(
                status_code=429,
                content={"detail": "Too many requests. Please slow down and try again shortly."},
            )
        dq.append(now)

        # Periodically prune idle IP buckets to keep memory bounded in long-lived deployments
        if now - self._last_prune > 300.0:
            stale_ips = [ip for ip, times in self._hits.items() if not times or (now - times[-1]) > self.window]
            for ip in stale_ips:
                self._hits.pop(ip, None)
            self._last_prune = now

        return await call_next(request)
