import logging
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Optional
from urllib.parse import urlencode, urlparse
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger(__name__)

_LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "0.0.0.0", "::1"}


def _normalize_origin(raw_url: Optional[str]) -> Optional[str]:
    if not raw_url:
        return None
    candidate = raw_url.strip().rstrip("/")
    if not candidate:
        return None
    parsed = urlparse(candidate)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return None
    if parsed.username or parsed.password:
        return None
    host = f"[{parsed.hostname}]" if ":" in parsed.hostname else parsed.hostname
    netloc = f"{host}:{parsed.port}" if parsed.port else host
    return f"{parsed.scheme}://{netloc}"


def _is_loopback_url(url: str) -> bool:
    parsed = urlparse(url)
    return (parsed.hostname or "").lower() in _LOOPBACK_HOSTS


BACKEND_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_ENV: str = "development"
    APP_NAME: str = "Skillora"
    APP_VERSION: str = "1.0.0"

    DATABASE_URL: str = "sqlite:///./skillora_dev.db"

    JWT_SECRET_KEY: str = "dev-insecure-secret-change-in-production-min-32-chars"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    REMEMBER_ME_REFRESH_DAYS: int = 30
    PASSWORD_RESET_EXPIRE_MINUTES: int = 30
    EMAIL_VERIFY_EXPIRE_MINUTES: int = 60
    LOGIN_MAX_ATTEMPTS: int = 5
    LOGIN_LOCKOUT_MINUTES: int = 15

    ADMIN_BOOTSTRAP_NAME: str = "Skillora Admin"
    ADMIN_BOOTSTRAP_EMAIL: str = ""
    ADMIN_BOOTSTRAP_PASSWORD: str = ""

    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    GEMINI_FALLBACK_MODELS: str = "gemini-flash-lite-latest,gemini-3.1-flash-lite,gemini-3.5-flash"

    # Email delivery provider: "auto" (prefers Resend HTTPS API, falls back to SMTP), "resend", or "smtp"
    EMAIL_PROVIDER: str = "auto"
    EMAIL_FROM_NAME: str = "Skillora"
    EMAIL_REPLY_TO: str = ""

    # Resend HTTPS Email API (works over port 443 on Render Free where SMTP ports 25/465/587 are blocked)
    RESEND_API_KEY: str = ""
    RESEND_FROM_EMAIL: str = ""

    # Gmail SMTP (optional; works locally and on paid hosts that allow outbound ports 465/587)
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 465
    SMTP_USE_SSL: bool = True
    SMTP_SENDER_EMAIL: str = "prudhvimareedu89@gmail.com"
    SMTP_APP_PASSWORD: str = ""

    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:5173/auth/google/callback"

    FRONTEND_URL: str = "http://localhost:5173"
    BACKEND_URL: str = "http://localhost:8000"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    UPLOAD_DIR: str = "./uploads"
    MAX_UPLOAD_SIZE_MB: int = 10

    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: str = "lax"

    RATE_LIMIT_REQUESTS_PER_MINUTE: int = 120

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    def resolve_frontend_url(self, request_origin: Optional[str] = None) -> str:
        """Return a safe, cross-device reachable frontend origin for emailed links.

        Security: only trusts `request_origin` if it is explicitly listed in CORS_ORIGINS
        (prevents Host/Origin header poisoning attacks).
        Cross-device: prefers non-loopback origins (public HTTPS or LAN IP) so reset links
        clicked on mobile phones and other laptops do not point to 127.0.0.1/localhost.
        """
        configured = _normalize_origin(self.FRONTEND_URL) or self.FRONTEND_URL.strip().rstrip("/")
        allowlist = {
            norm
            for o in self.cors_origins_list
            if (norm := _normalize_origin(o)) is not None
        }
        origin = _normalize_origin(request_origin)

        # 1. Exact match from trusted non-loopback Origin (e.g. live domain or LAN IP)
        if origin and origin in allowlist and not _is_loopback_url(origin):
            return origin

        # 2. Explicit non-loopback FRONTEND_URL (works even when triggered from laptop localhost)
        if configured and not _is_loopback_url(configured):
            return configured

        # 3. Fallback when FRONTEND_URL is mistakenly loopback: pick a non-loopback CORS origin
        non_loopback = sorted(
            (o for o in allowlist if not _is_loopback_url(o)),
            key=lambda u: (0 if u.startswith("https://") else 1, u),
        )
        if non_loopback:
            logger.warning(
                "FRONTEND_URL (%s) is loopback; using non-loopback origin %s for emailed link.",
                configured,
                non_loopback[0],
            )
            return non_loopback[0]

        if self.APP_ENV == "production":
            logger.error(
                "FRONTEND_URL (%s) points to loopback in production; emailed links will fail on mobile/other laptops.",
                configured,
            )
        return configured

    def build_frontend_url(
        self,
        path: str,
        params: Optional[Dict[str, str]] = None,
        request_origin: Optional[str] = None,
    ) -> str:
        base = self.resolve_frontend_url(request_origin).rstrip("/")
        clean_path = "/" + path.lstrip("/")
        if params:
            return f"{base}{clean_path}?{urlencode(params)}"
        return f"{base}{clean_path}"

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    @property
    def normalized_database_url(self) -> str:
        url = self.DATABASE_URL.strip()
        # Normalize legacy postgres:// URLs for SQLAlchemy 2.x
        if url.startswith("postgres://"):
            return "postgresql+psycopg2://" + url[len("postgres://") :]
        if url.startswith("postgresql://") and "+psycopg2" not in url:
            return "postgresql+psycopg2://" + url[len("postgresql://") :]
        return url


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
